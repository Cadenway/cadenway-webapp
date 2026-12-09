// Gate of the deploy workflow: the website of an environment may need a minimum cadenway-webapp (its
// sign-in links open <app>/<locale>/login, routes of webapp 0.2.0 and later), so a deploy or a
// rollback must not set a webapp version below it. The website declares that floor in its own
// deploy/compose.yaml with a line `# cadenway.requires-webapp: 0.2.0`, and its deploy workflow copies
// the file into cadenway-ops as environments/<env>/services/website.yaml: that copy is the website
// the environment runs. No such file, or no such line, means no requirement. Usage:
//   node deploy-website-gate.mjs <webapp version> <website.yaml of the environment>
// It prints versions only.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

/**
 * Parses a semantic version (1.4.0 or 1.4.0-rc.1).
 *
 * @param {string} version
 * @returns {{ core: number[], pre: string[] } | null} Null when the text is not a version.
 */
function parse(version) {
  const match = SEMVER.exec(version);
  if (match === null) {
    return null;
  }
  return { core: [match[1], match[2], match[3]].map(Number), pre: match[4]?.split('.') ?? [] };
}

/**
 * Compares two prerelease identifier lists the way semver orders them.
 *
 * @param {string[]} a
 * @param {string[]} b
 * @returns {number} Negative, zero or positive.
 */
function comparePre(a, b) {
  if (a.length === 0 || b.length === 0) {
    // A release is greater than any of its prereleases.
    return b.length - a.length;
  }
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const x = a[i];
    const y = b[i];
    if (x !== y) {
      const xNumeric = /^\d+$/.test(x);
      const yNumeric = /^\d+$/.test(y);
      if (xNumeric && yNumeric) {
        return Number(x) - Number(y);
      }
      if (xNumeric !== yNumeric) {
        // A numeric identifier is lower than an alphanumeric one.
        return xNumeric ? -1 : 1;
      }
      return x < y ? -1 : 1;
    }
  }
  return a.length - b.length;
}

/**
 * Compares two semantic versions.
 *
 * @param {string} left
 * @param {string} right
 * @returns {number} Negative when left is older than right, zero when equal, positive when newer.
 */
export function compareVersions(left, right) {
  const a = parse(left);
  const b = parse(right);
  if (a === null || b === null) {
    throw new Error('not a version');
  }
  for (let i = 0; i < 3; i += 1) {
    if (a.core[i] !== b.core[i]) {
      return a.core[i] - b.core[i];
    }
  }
  return comparePre(a.pre, b.pre);
}

/**
 * Reads the webapp floor a website definition declares.
 *
 * @param {string} text Content of the website definition (deploy/compose.yaml, or its copy in ops).
 * @returns {string | null} The declared text, or null when the definition declares none.
 */
export function declaredWebappMinimum(text) {
  const line = text.split(/\r?\n/).find((entry) => /^#\s*cadenway\.requires-webapp:/.test(entry));
  return line === undefined ? null : line.slice(line.indexOf(':') + 1).trim();
}

/**
 * Checks a webapp version against what the website deployed in the environment declares.
 *
 * @param {string} version The webapp version about to be written.
 * @param {string | null} websiteText Content of the environment's website definition, or null when
 *   the environment has none.
 * @returns {string | null} Why the version may not be deployed, or null when it may.
 */
export function websiteProblem(version, websiteText) {
  const minimum = websiteText === null ? null : declaredWebappMinimum(websiteText);
  if (minimum === null) {
    return null;
  }
  if (parse(minimum) === null) {
    return 'the website of the environment declares a cadenway.requires-webapp that is not a version';
  }
  if (parse(version) === null) {
    return 'the webapp version to deploy is not a version (1.4.0)';
  }
  if (compareVersions(version, minimum) < 0) {
    return `cadenway-webapp ${version} is older than ${minimum}, which the website of the environment needs (its sign-in links open /<locale>/login): deploy a website release that does not need it first`;
  }
  return null;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [version, websiteFile] = process.argv.slice(2);
  if (version === undefined || websiteFile === undefined) {
    console.error('::error::usage: deploy-website-gate.mjs <webapp version> <website.yaml>');
    process.exit(2);
  }
  let website = null;
  try {
    website = readFileSync(websiteFile, 'utf8');
  } catch (error) {
    // An environment without a website has nothing to protect; any other failure stops the deploy.
    if (error?.code !== 'ENOENT') {
      console.error('::error::the website definition of the environment cannot be read');
      process.exit(2);
    }
  }
  const problem = websiteProblem(version, website);
  if (problem !== null) {
    console.error(`::error::${problem}`);
    process.exit(1);
  }
  const minimum = website === null ? null : declaredWebappMinimum(website);
  console.log(
    minimum === null
      ? 'the website of the environment declares no cadenway-webapp requirement'
      : `cadenway-webapp ${version} is at least ${minimum}, the floor of the website of the environment`,
  );
}
