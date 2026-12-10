import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  compareVersions,
  declaredWebappMinimum,
  websiteProblem,
} from '../../.github/workflows/deploy-website-gate.mjs';

const gate = fileURLToPath(
  new URL('../../.github/workflows/deploy-website-gate.mjs', import.meta.url),
);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const website = (declaration) => `# Header\n${declaration}\nservices:\n  website:\n    image: x\n`;
const requiring = website('# cadenway.requires-webapp: 0.2.0');
const silent = website('# nothing declared');

test('versions compare as semver, a prerelease being older than its release', () => {
  assert.ok(compareVersions('0.1.0', '0.2.0') < 0);
  assert.ok(compareVersions('0.10.0', '0.2.0') > 0, 'numbers, not text');
  assert.ok(compareVersions('1.0.0', '0.99.99') > 0);
  assert.equal(compareVersions('0.2.0', '0.2.0'), 0);
  assert.ok(compareVersions('0.2.0-rc.1', '0.2.0') < 0);
  assert.ok(compareVersions('0.2.0-rc.2', '0.2.0-rc.10') < 0);
  assert.ok(compareVersions('0.2.0-rc.1', '0.2.0-rc.1.1') < 0);
  assert.ok(compareVersions('0.2.0-1', '0.2.0-rc') < 0, 'numeric identifiers are lower');
  assert.ok(compareVersions('0.2.1', '0.2.0-rc.1') > 0);
  assert.throws(() => compareVersions('latest', '0.2.0'), /not a version/);
});

test('a website definition declares its webapp floor in a comment, and none means no requirement', () => {
  assert.equal(declaredWebappMinimum(requiring), '0.2.0');
  assert.equal(declaredWebappMinimum(website('#cadenway.requires-webapp:   1.4.0  ')), '1.4.0');
  assert.equal(declaredWebappMinimum(website('# cadenway.requires-webapp: 0.2.0\r')), '0.2.0');
  assert.equal(declaredWebappMinimum(silent), null);
  assert.equal(declaredWebappMinimum(website('  # cadenway.requires-webapp: 0.2.0')), null);
});

test('an environment without a website, or with one that declares nothing, takes any version', () => {
  for (const version of ['0.1.0', '0.2.0', '1.0.0', '0.2.0-rc.1']) {
    assert.equal(websiteProblem(version, null), null, version);
    assert.equal(websiteProblem(version, silent), null, version);
  }
});

test('a website that declares a floor accepts a webapp from it and refuses one below it', () => {
  for (const version of ['0.2.0', '0.3.1', '1.0.0']) {
    assert.equal(websiteProblem(version, requiring), null, version);
  }
  assert.match(
    websiteProblem('0.1.0', requiring),
    /^cadenway-webapp 0\.1\.0 is older than 0\.2\.0/,
  );
  assert.match(websiteProblem('0.1.9', requiring), /older than 0\.2\.0/);
  assert.match(
    websiteProblem('0.2.0-rc.1', requiring),
    /older than 0\.2\.0/,
    'a prerelease is older',
  );
  // The floor is the one of the website deployed, which a later release may raise.
  assert.match(
    websiteProblem('0.2.0', website('# cadenway.requires-webapp: 0.3.0')),
    /older than 0\.3\.0/,
  );
  assert.match(
    websiteProblem('0.2.0', website('# cadenway.requires-webapp: soon')),
    /declares a cadenway\.requires-webapp that is not a version/,
  );
  assert.match(websiteProblem('latest', requiring), /webapp version to deploy is not a version/);
});

test('the command exits 1 with an error annotation below the floor, and 0 otherwise', () => {
  const directory = mkdtempSync(join(tmpdir(), 'website-gate-'));
  try {
    const file = join(directory, 'website.yaml');
    const run = (version, definition) => {
      writeFileSync(file, definition);
      return spawnSync(process.execPath, [gate, version, file], { encoding: 'utf8' });
    };
    const old = run('0.1.0', `${requiring}# SECRET_LIKE=hunter2\n`);
    assert.equal(old.status, 1);
    assert.match(old.stderr, /^::error::cadenway-webapp 0\.1\.0 is older than 0\.2\.0/);
    assert.ok(!old.stdout.includes('hunter2') && !old.stderr.includes('hunter2'), 'versions only');

    const current = run('0.2.0', requiring);
    assert.equal(current.status, 0);
    assert.equal(
      current.stdout.trim(),
      'cadenway-webapp 0.2.0 is at least 0.2.0, the floor of the website of the environment',
    );
    assert.equal(run('0.1.0', silent).status, 0, 'a website that needs nothing');

    const missing = spawnSync(process.execPath, [gate, '0.1.0', join(directory, 'absent.yaml')], {
      encoding: 'utf8',
    });
    assert.equal(missing.status, 0, 'no website in the environment');
    const unreadable = spawnSync(process.execPath, [gate, '0.1.0', directory], {
      encoding: 'utf8',
    });
    assert.equal(unreadable.status, 2, 'a file that cannot be read stops the deploy');
    assert.equal(spawnSync(process.execPath, [gate], { encoding: 'utf8' }).status, 2);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('the deploy gate runs inside the retry loop of the deploy job, on the snapshot about to be written', () => {
  const workflow = read('.github/workflows/deploy.yml');
  assert.match(
    workflow,
    /ref: \$\{\{ github\.sha \}\}\n\s+sparse-checkout: \.github\/workflows\/deploy-website-gate\.mjs/,
    'the script comes from the workflow commit, never from the released tag',
  );
  assert.equal(
    workflow.match(/sparse-checkout: \.github\/workflows\/deploy-website-gate\.mjs/g)?.length,
    1,
    'the single deploy job checks the gate out once',
  );
  const run =
    /name: Write the definition and version\n[\s\S]*?run: \|\n([\s\S]*)$/.exec(workflow)?.[1] ?? '';
  const loop = run.indexOf('for attempt in');
  const fetched = run.indexOf('git reset --quiet --hard origin/main', loop);
  const gateAt = run.indexOf(
    'deploy-website-gate.mjs "$VERSION" "environments/$ENVIRONMENT/services/website.yaml" || exit 1',
  );
  const writeAt = run.indexOf('\n            write\n');
  assert.ok(loop > 0 && fetched > loop, 'the loop fetches and resets ops');
  assert.ok(gateAt > fetched && gateAt < writeAt, 'the gate sits between the reset and write');
  assert.equal(
    run.match(/deploy-website-gate\.mjs/g)?.length,
    1,
    'one gate, none outside the loop',
  );
  assert.match(
    workflow,
    /ENVIRONMENT: \$\{\{ inputs\.environment == 'production' && 'prod' \|\| 'staging' \}\}\n/,
    'production writes environments/prod, staging environments/staging',
  );
});
