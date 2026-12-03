import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationPin } from '@core/api';
import { NAVIGATION_REFRESH } from '@features/spaces/ports/navigation-refresh';
import type { LookColor } from '@features/spaces/utils/space-look';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
  type WorkspaceRole,
} from '@features/workspace/ports/workspace-context';

import { OnboardingApi } from '../../data-access/services/onboarding-api/onboarding-api.service';
import type {
  OnboardingInvitationOutcome,
  OnboardingProgress,
  OnboardingSpace,
} from '../../models/onboarding/onboarding.interface';
import type { OnboardingStep } from '../../models/onboarding/onboarding.type';
import type {
  OnboardingImportFinish,
  OnboardingImportRestored,
  OnboardingImportRun,
} from '../../models/onboarding-import/onboarding-import.interface';
import type {
  OnboardingImportEnd,
  OnboardingImportStage,
  OnboardingImportTool,
} from '../../models/onboarding-import/onboarding-import.type';
import { OnboardingImportStore } from '../onboarding-import/onboarding-import.store';
import { OnboardingWriteDroppedError } from '../onboarding/onboarding-write-dropped.error';
import { OnboardingStore } from '../onboarding/onboarding.store';
import { OnboardingWizardStore } from './onboarding-wizard.store';

/**
 * Interface ImporterFake
 *
 * @description
 * The `Import` step's store as the assistant sees it.
 */
interface ImporterFake {
  // #region Properties
  /**
   * Property tool
   *
   * @description
   * The tool chosen, null for `Later`.
   *
   * @type {WritableSignal<OnboardingImportTool | null>}
   * @readonly
   */
  readonly tool: WritableSignal<OnboardingImportTool | null>;

  /**
   * Property pending
   *
   * @description
   * Whether a tool is chosen and its file uploaded.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly pending: WritableSignal<boolean>;

  /**
   * Property stage
   *
   * @description
   * Where the import stands.
   *
   * @type {WritableSignal<OnboardingImportStage>}
   * @readonly
   */
  readonly stage: WritableSignal<OnboardingImportStage>;

  /**
   * Property run
   *
   * @description
   * The import as last read.
   *
   * @type {WritableSignal<OnboardingImportRun | null>}
   * @readonly
   */
  readonly run: WritableSignal<OnboardingImportRun | null>;

  /**
   * Property prepare
   *
   * @description
   * Creates, analyzes and starts the import.
   *
   * @type {Mock}
   * @readonly
   */
  readonly prepare: Mock;

  /**
   * Property follow
   *
   * @description
   * Follows the started import.
   *
   * @type {Mock}
   * @readonly
   */
  readonly follow: Mock;

  /**
   * Property retry
   *
   * @description
   * Resumes a paused import.
   *
   * @type {Mock}
   * @readonly
   */
  readonly retry: Mock;

  /**
   * Property downloadReport
   *
   * @description
   * Saves a report.
   *
   * @type {Mock}
   * @readonly
   */
  readonly downloadReport: Mock;

  /**
   * Property hold
   *
   * @description
   * Takes the uploaded file at `Create the space`; answers whether one is pending.
   *
   * @type {Mock}
   * @readonly
   */
  readonly hold: Mock;

  /**
   * Property release
   *
   * @description
   * Gives the held file back.
   *
   * @type {Mock}
   * @readonly
   */
  readonly release: Mock;

  /**
   * Property rememberFinish
   *
   * @description
   * Keeps the record of the held file before the finish goes out.
   *
   * @type {Mock}
   * @readonly
   */
  readonly rememberFinish: Mock;

  /**
   * Property abandon
   *
   * @description
   * Drops a file restored with an unconfirmed finish.
   *
   * @type {Mock}
   * @readonly
   */
  readonly abandon: Mock;

  /**
   * Property restore
   *
   * @description
   * Takes the kept import record; null without one.
   *
   * @type {Mock}
   * @readonly
   */
  readonly restore: Mock;

  /**
   * Property recover
   *
   * @description
   * Resumes the restored import.
   *
   * @type {Mock}
   * @readonly
   */
  readonly recover: Mock;

  /**
   * Property startReady
   *
   * @description
   * Starts a restored import found ready.
   *
   * @type {Mock}
   * @readonly
   */
  readonly startReady: Mock;

  /**
   * Property discard
   *
   * @description
   * Cancels a restored import found ready.
   *
   * @type {Mock}
   * @readonly
   */
  readonly discard: Mock;
  // #endregion
}

/**
 * Function importer
 *
 * @description
 * A faked `Import` step with `Later` checked.
 *
 * @returns {ImporterFake} The fake.
 */
function importer(): ImporterFake {
  const pending: WritableSignal<boolean> = signal<boolean>(false);
  return {
    tool: signal<OnboardingImportTool | null>(null),
    pending,
    stage: signal<OnboardingImportStage>('idle'),
    run: signal<OnboardingImportRun | null>(null),
    prepare: vi.fn((): Promise<OnboardingImportEnd> => Promise.resolve('started')),
    follow: vi.fn((): Promise<OnboardingImportEnd> => Promise.resolve('completed')),
    retry: vi.fn((): Promise<OnboardingImportEnd> => Promise.resolve('started')),
    downloadReport: vi.fn(() => Promise.resolve()),
    hold: vi.fn((): boolean => pending()),
    release: vi.fn(),
    rememberFinish: vi.fn(),
    abandon: vi.fn(),
    restore: vi.fn((): OnboardingImportRestored | null => null),
    recover: vi.fn((): Promise<OnboardingImportEnd> => Promise.resolve('started')),
    startReady: vi.fn((): Promise<OnboardingImportEnd> => Promise.resolve('started')),
    discard: vi.fn((): Promise<boolean> => Promise.resolve(true)),
  };
}

/**
 * Constant ATELIER_NORD
 *
 * @description
 * The organization of the mockup.
 *
 * @type {WorkspaceOrganization}
 */
const ATELIER_NORD: WorkspaceOrganization = {
  id: 'o-atelier',
  slug: 'atelier-nord',
  name: 'Atelier Nord',
  initials: 'AN',
  role: 'owner',
  plan: 'team',
};

/**
 * Constant STUDIO_PIXEL
 *
 * @description
 * Another organization the person belongs to.
 *
 * @type {WorkspaceOrganization}
 */
const STUDIO_PIXEL: WorkspaceOrganization = {
  ...ATELIER_NORD,
  id: 'o-studio',
  slug: 'studio-pixel',
  name: 'Studio Pixel',
  initials: 'SP',
};

/**
 * Interface Deferred
 *
 * @description
 * A promise settled by the test.
 */
interface Deferred<T> {
  // #region Properties
  /**
   * Property promise
   *
   * @description
   * The promise.
   *
   * @type {Promise<T>}
   * @readonly
   */
  readonly promise: Promise<T>;

  /**
   * Property resolve
   *
   * @description
   * Resolves the promise.
   *
   * @type {(value: T) => void}
   * @readonly
   */
  readonly resolve: (value: T) => void;
  // #endregion
}

/**
 * Function deferred
 *
 * @description
 * A promise the test resolves.
 *
 * @template T
 * @returns {Deferred<T>} The promise and its resolver.
 */
function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = (): void => undefined;
  const promise: Promise<T> = new Promise<T>((yes: (value: T) => void) => {
    resolve = yes;
  });
  return { promise, resolve };
}

/**
 * Function rejected
 *
 * @description
 * A promise rejected with a client failure, as the generated client rejects.
 *
 * @param {unknown} error - The failure.
 * @returns {Promise<never>} The rejected promise.
 */
async function rejected(error: unknown): Promise<never> {
  await Promise.resolve();
  throw error;
}

/**
 * Function order
 *
 * @description
 * Whether each fake was first called after the previous one.
 *
 * @param {...Mock} fakes - The fakes, in the expected order.
 * @returns {boolean} Whether they were called in that order.
 */
function order(...fakes: Mock[]): boolean {
  const firsts: number[] = fakes.map(
    (fake: Mock): number => fake.mock.invocationCallOrder[0] ?? Number.NaN,
  );
  return firsts.every(
    (first: number, index: number): boolean => index === 0 || first > (firsts[index - 1] ?? 0),
  );
}

/**
 * Constant RANKS
 *
 * @description
 * Rank of each role, for the faked `can()`.
 *
 * @type {Readonly<Record<WorkspaceRole, number>>}
 */
const RANKS: Readonly<Record<WorkspaceRole, number>> = { guest: 0, member: 1, admin: 2, owner: 3 };

/**
 * Function progress
 *
 * @description
 * An onboarding progress at a version.
 *
 * @param {number} version - The version.
 * @param {Partial<OnboardingProgress['wizard']>} [wizard] - Draft members to change.
 * @param {boolean} [provisioned] - Whether the space exists.
 * @returns {OnboardingProgress} The progress.
 */
function progress(
  version: number,
  wizard: Partial<OnboardingProgress['wizard']> = {},
  provisioned: boolean = false,
): OnboardingProgress {
  return {
    version,
    wizard: {
      status: provisioned ? 'finished' : 'in-progress',
      step: 'space',
      preset: 'dev',
      name: null,
      prefix: null,
      color: 'violet',
      ...wizard,
    },
    provisioning: provisioned ? { spaceId: 'sp-product', firstListId: 'l-backlog' } : null,
    checklist: {
      presentation: 'expanded',
      firstTaskCreated: false,
      invitationSent: false,
      boardTried: false,
    },
  };
}

/**
 * Function problem
 *
 * @description
 * A gateway refusal.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @returns {HttpErrorResponse} The error.
 */
function problem(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code } });
}

/**
 * Function keyedLimit
 *
 * @description
 * `429 invitation.keyed-batch-limit-reached`, as `inviteMembers` answers once the organization's
 * replay record budget is used up.
 *
 * @param {Record<string, unknown>} [details] - The problem's `details`.
 * @returns {HttpErrorResponse} The refusal.
 */
function keyedLimit(details?: Record<string, unknown>): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 429,
    error: { code: 'invitation.keyed-batch-limit-reached', ...(details ? { details } : {}) },
  });
}

/**
 * Interface Fakes
 *
 * @description
 * The collaborators the store sees.
 */
interface Fakes {
  // #region Properties
  /**
   * Property progress
   *
   * @description
   * The shared store's progress.
   *
   * @type {WritableSignal<OnboardingProgress | null>}
   * @readonly
   */
  readonly progress: WritableSignal<OnboardingProgress | null>;

  /**
   * Property role
   *
   * @description
   * The person's role.
   *
   * @type {WritableSignal<WorkspaceRole>}
   * @readonly
   */
  readonly role: WritableSignal<WorkspaceRole>;

  /**
   * Property organization
   *
   * @description
   * The workspace's organization.
   *
   * @type {WritableSignal<WorkspaceOrganization>}
   * @readonly
   */
  readonly organization: WritableSignal<WorkspaceOrganization>;

  /**
   * Property pin
   *
   * @description
   * The organization pin's organization.
   *
   * @type {WritableSignal<string | null>}
   * @readonly
   */
  readonly pin: WritableSignal<string | null>;

  /**
   * Property failed
   *
   * @description
   * The shared store's failed first read.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly failed: WritableSignal<boolean>;

  /**
   * Property saveDraft
   *
   * @description
   * The shared store's draft save.
   *
   * @type {Mock}
   * @readonly
   */
  readonly saveDraft: Mock;

  /**
   * Property dismiss
   *
   * @description
   * The shared store's dismissal.
   *
   * @type {Mock}
   * @readonly
   */
  readonly dismiss: Mock;

  /**
   * Property finish
   *
   * @description
   * The shared store's finish.
   *
   * @type {Mock}
   * @readonly
   */
  readonly finish: Mock;

  /**
   * Property recordInvitation
   *
   * @description
   * The shared store's invitation marker.
   *
   * @type {Mock}
   * @readonly
   */
  readonly recordInvitation: Mock;

  /**
   * Property retryOwedInvitation
   *
   * @description
   * The shared store's owed marker retry.
   *
   * @type {Mock}
   * @readonly
   */
  readonly retryOwedInvitation: Mock;

  /**
   * Property invite
   *
   * @description
   * The API's invitation batch.
   *
   * @type {Mock}
   * @readonly
   */
  readonly invite: Mock;

  /**
   * Property navigate
   *
   * @description
   * The router's navigation.
   *
   * @type {Mock}
   * @readonly
   */
  readonly navigate: Mock;

  /**
   * Property refresh
   *
   * @description
   * The sidebar refresh.
   *
   * @type {Mock}
   * @readonly
   */
  readonly refresh: Mock;

  /**
   * Property show
   *
   * @description
   * The neutral toast.
   *
   * @type {Mock}
   * @readonly
   */
  readonly show: Mock;

  /**
   * Property error
   *
   * @description
   * The failure toast.
   *
   * @type {Mock}
   * @readonly
   */
  readonly error: Mock;

  /**
   * Property importer
   *
   * @description
   * The `Import` step's store.
   *
   * @type {ImporterFake}
   * @readonly
   */
  readonly importer: ImporterFake;
  // #endregion
}

/**
 * Interface Setup
 *
 * @description
 * The store under test and its fakes.
 */
interface Setup {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The assistant's store.
   *
   * @type {OnboardingWizardStore}
   * @readonly
   */
  readonly store: OnboardingWizardStore;

  /**
   * Property fakes
   *
   * @description
   * Its faked collaborators.
   *
   * @type {Fakes}
   * @readonly
   */
  readonly fakes: Fakes;
  // #endregion
}

/**
 * Function setup
 *
 * @description
 * Provides the assistant's store over faked collaborators, with a read progress.
 *
 * @param {OnboardingProgress | null} [initial] - The progress shown.
 * @param {(fakes: Fakes) => void} [arrange] - Arranges the fakes before the store is created, as
 *   an import record a previous page kept.
 * @returns {Setup} The store and its fakes.
 */
function setup(
  initial: OnboardingProgress | null = progress(1),
  arrange?: (fakes: Fakes) => void,
): Setup {
  const role: WritableSignal<WorkspaceRole> = signal<WorkspaceRole>('owner');
  const fakes: Fakes = {
    progress: signal<OnboardingProgress | null>(initial),
    role,
    organization: signal<WorkspaceOrganization>(ATELIER_NORD),
    pin: signal<string | null>(ATELIER_NORD.id),
    failed: signal<boolean>(false),
    saveDraft: vi.fn(() => Promise.resolve(progress(2))),
    dismiss: vi.fn(() => Promise.resolve(progress(2, { status: 'dismissed' }))),
    finish: vi.fn(() => Promise.resolve(progress(3, {}, true))),
    recordInvitation: vi.fn(() => Promise.resolve()),
    retryOwedInvitation: vi.fn(() => Promise.resolve()),
    invite: vi.fn((emails: readonly string[]): Promise<OnboardingInvitationOutcome> =>
      Promise.resolve({ invited: emails.length, skipped: 0, alreadyInvited: 0 }),
    ),
    navigate: vi.fn(() => Promise.resolve(true)),
    refresh: vi.fn(),
    show: vi.fn(),
    error: vi.fn(),
    importer: importer(),
  };
  arrange?.(fakes);
  TestBed.configureTestingModule({
    providers: [
      OnboardingWizardStore,
      { provide: OnboardingImportStore, useValue: fakes.importer },
      {
        provide: OnboardingStore,
        useValue: {
          progress: fakes.progress,
          failed: fakes.failed,
          load: vi.fn(),
          saveDraft: fakes.saveDraft,
          dismiss: fakes.dismiss,
          finish: fakes.finish,
          recordInvitation: fakes.recordInvitation,
          retryOwedInvitation: fakes.retryOwedInvitation,
        },
      },
      { provide: OnboardingApi, useValue: { invite: fakes.invite } },
      { provide: OrganizationPin, useValue: { current: fakes.pin } },
      {
        provide: WORKSPACE_CONTEXT,
        useValue: {
          organization: fakes.organization,
          role,
          can: (needed: WorkspaceRole): boolean => RANKS[role()] >= RANKS[needed],
        },
      },
      { provide: NAVIGATION_REFRESH, useValue: { refresh: fakes.refresh, refreshCounts: vi.fn() } },
      { provide: Router, useValue: { navigate: fakes.navigate } },
      { provide: CwToastService, useValue: { show: fakes.show, error: fakes.error } },
    ],
  });
  const store: OnboardingWizardStore = TestBed.inject(OnboardingWizardStore);
  TestBed.tick();
  return { store, fakes };
}

/**
 * Function reloaded
 *
 * @description
 * Arranges an import record a previous page kept for the provisioned space, which the `Import`
 * step restores with its tool, and how its resumption ends.
 *
 * @param {Promise<OnboardingImportEnd>} ended - How `recover` ends.
 * @param {() => void} [meanwhile] - Run when `recover` is called, as the import's read.
 * @returns {(fakes: Fakes) => void} The arrangement.
 */
function reloaded(
  ended: Promise<OnboardingImportEnd>,
  meanwhile?: () => void,
): (fakes: Fakes) => void {
  return (fakes: Fakes): void => {
    fakes.importer.tool.set('trello');
    fakes.importer.restore.mockReturnValue({
      kind: 'import',
      target: { spaceId: 'sp-product', firstListId: 'l-backlog' },
    });
    fakes.importer.recover.mockImplementation(() => {
      meanwhile?.();
      return ended;
    });
  };
}

/**
 * Constant FINISH
 *
 * @description
 * A `Create the space` of the `Product` space a previous page sent with a Trello import, its
 * answer lost.
 *
 * @type {OnboardingImportFinish}
 */
const FINISH: OnboardingImportFinish = {
  space: { name: 'Product', prefix: 'PRO', preset: 'dev', color: 'violet', language: 'en' },
  key: 'k-finish',
  rank: 0,
};

/**
 * Function unconfirmed
 *
 * @description
 * Arranges an import record a previous page kept while its `Create the space` was pending.
 *
 * @param {Fakes} fakes - The fakes.
 */
function unconfirmed(fakes: Fakes): void {
  fakes.importer.tool.set('trello');
  fakes.importer.pending.set(true);
  fakes.importer.restore.mockReturnValue({ kind: 'finish', finish: FINISH });
}

/**
 * Function moveTo
 *
 * @description
 * Continues until the screen is shown.
 *
 * @param {OnboardingWizardStore} store - The store.
 * @param {OnboardingStep} step - The screen.
 * @returns {Promise<void>} Resolves once shown.
 */
async function moveTo(store: OnboardingWizardStore, step: OnboardingStep): Promise<void> {
  while (store.step() !== step) await store.next();
}

/**
 * Function sentSpaces
 *
 * @description
 * The finish bodies sent, in order.
 *
 * @param {Mock} finish - The faked finish.
 * @returns {OnboardingSpace[]} The bodies.
 */
function sentSpaces(finish: Mock): OnboardingSpace[] {
  return finish.mock.calls.map((call: unknown[]): OnboardingSpace => call[0] as OnboardingSpace);
}

/**
 * Function sentKeys
 *
 * @description
 * The idempotency keys sent, in order.
 *
 * @param {Mock} finish - The faked finish.
 * @returns {string[]} The keys.
 */
function sentKeys(finish: Mock): string[] {
  return finish.mock.calls.map((call: unknown[]): string => call[1] as string);
}

describe('OnboardingWizardStore', () => {
  let keys: number;

  beforeEach(() => {
    keys = 0;
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
      keys += 1;
      return `00000000-0000-4000-8000-${String(keys).padStart(12, '0')}`;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('takes the draft from the progress once, with the default name and a swatch color', () => {
    const { store, fakes }: Setup = setup(progress(1, { color: 'gris' as LookColor }));

    expect(store.seeded()).toBe(true);
    expect(store.step()).toBe('space');
    expect(store.name()).toBe('Product');
    expect(store.color()).toBe('violet');
    expect(store.preset()).toBe('dev');

    store.rename('Design');
    fakes.progress.set(progress(4, { name: 'Other', step: 'team' }));
    TestBed.tick();

    expect(store.name()).toBe('Design');
    expect(store.step()).toBe('space');
  });

  it('resumes a saved draft at its screen', () => {
    const { store }: Setup = setup(
      progress(3, { step: 'team', name: 'Design', color: 'azur', preset: 'agency' }),
    );

    expect(store.step()).toBe('team');
    expect(store.stepIndex()).toBe(2);
    expect(store.name()).toBe('Design');
    expect(store.color()).toBe('azur');
    expect(store.preset()).toBe('agency');
  });

  it('waits for the progress before showing the screens', () => {
    const { store, fakes }: Setup = setup(null);

    expect(store.seeded()).toBe(false);
    fakes.progress.set(progress(1));
    TestBed.tick();

    expect(store.seeded()).toBe(true);
  });

  it('moves between screens and saves the whole draft after each move', async () => {
    const { store, fakes }: Setup = setup();

    store.pickColor('azur');
    await store.next();
    expect(store.step()).toBe('preset');
    store.pickPreset('mkt');
    await store.next();
    store.back();

    expect(store.step()).toBe('preset');
    expect(fakes.saveDraft.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { step: 'preset', name: 'Product', prefix: 'PRO', color: 'azur', preset: 'dev' },
      { step: 'team', name: 'Product', prefix: 'PRO', color: 'azur', preset: 'mkt' },
      { step: 'preset', name: 'Product', prefix: 'PRO', color: 'azur', preset: 'mkt' },
    ]);
  });

  it('does not leave the first screen while the name is blank, nor go back from it', async () => {
    const { store, fakes }: Setup = setup();

    store.rename('   ');
    expect(store.nameBlank()).toBe(true);
    await store.next();
    store.back();

    expect(store.step()).toBe('space');
    expect(fakes.saveDraft).not.toHaveBeenCalled();
  });

  it('keeps the screen shown when a draft save fails', async () => {
    const { store, fakes }: Setup = setup();
    fakes.saveDraft.mockRejectedValue(new HttpErrorResponse({ status: 503 }));

    await store.next();
    await Promise.resolve();

    expect(store.step()).toBe('preset');
    expect(store.closed()).toBe(false);
  });

  it('opens the first list when a draft save finds the assistant finished in another tab', async () => {
    const { store, fakes }: Setup = setup();
    fakes.progress.set(progress(5, {}, true));
    fakes.saveDraft.mockRejectedValue(problem(409, 'onboarding.wizard-closed'));

    await store.next();
    await vi.waitFor(() => {
      expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-backlog']);
    });
    expect(fakes.refresh).toHaveBeenCalled();
    expect(store.closed()).toBe(true);
  });

  it('offers Skip on the team screen without invitations, then Create the space', async () => {
    const { store }: Setup = setup();

    await moveTo(store, 'team');
    expect(store.nextAction()).toBe('skip');
    store.changeEmails(['ines.robert@ateliernord.fr']);
    expect(store.nextAction()).toBe('continue');
    await store.next();

    expect(store.step()).toBe('import');
    expect(store.nextAction()).toBe('create');
  });

  it('invites on leaving the team screen, then saves the step; the finish only records and toasts', async () => {
    const { store, fakes }: Setup = setup();
    await moveTo(store, 'team');
    fakes.saveDraft.mockClear();
    store.changeEmails(['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr']);

    await store.next();

    expect(fakes.invite).toHaveBeenCalledWith(
      ['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr'],
      expect.any(String),
    );
    expect(fakes.saveDraft).toHaveBeenCalledWith(expect.objectContaining({ step: 'import' }));
    expect(order(fakes.invite, fakes.saveDraft)).toBe(true);
    expect(store.step()).toBe('import');
    expect(store.inviting()).toBe(false);

    await store.next();

    expect(fakes.invite).toHaveBeenCalledTimes(1);
    expect(sentSpaces(fakes.finish)).toEqual([
      { name: 'Product', prefix: 'PRO', preset: 'dev', color: 'violet', language: 'en' },
    ]);
    expect(fakes.recordInvitation).toHaveBeenCalledTimes(1);
    expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-backlog']);
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '3 lists · 2 invitations sent',
    });
    expect(order(fakes.invite, fakes.recordInvitation, fakes.finish)).toBe(true);
    expect(
      order(fakes.finish, fakes.retryOwedInvitation, fakes.refresh, fakes.navigate, fakes.show),
    ).toBe(true);
    expect(fakes.error).not.toHaveBeenCalled();
    expect(store.closed()).toBe(true);
    expect(store.finishing()).toBe(false);
  });

  it('shows the team screen as busy while the invitations are sent', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    const pending: Deferred<OnboardingInvitationOutcome> = deferred<OnboardingInvitationOutcome>();
    fakes.invite.mockReturnValueOnce(pending.promise);
    store.changeEmails(['ines.robert@ateliernord.fr']);

    const moving: Promise<void> = store.next();
    expect(store.inviting()).toBe(true);
    store.back();
    await store.next();
    pending.resolve({ invited: 1, skipped: 0, alreadyInvited: 0 });
    await moving;

    expect(fakes.invite).toHaveBeenCalledTimes(1);
    expect(store.inviting()).toBe(false);
    expect(store.step()).toBe('import');
  });

  it('sends no invitation on a reload resuming past the team screen, and invents none', async () => {
    const { store, fakes }: Setup = setup(progress(4, { step: 'import', name: 'Product' }));

    await store.next();

    expect(fakes.invite).not.toHaveBeenCalled();
    expect(fakes.recordInvitation).not.toHaveBeenCalled();
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '3 lists',
    });
  });

  it('keeps sent addresses after going back to the team screen, and does not send them again', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    store.changeEmails(['ines.robert@ateliernord.fr']);
    await store.next();
    store.back();

    expect(store.emails()).toEqual(['ines.robert@ateliernord.fr']);
    store.changeEmails(['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr']);
    await store.next();

    expect(fakes.invite.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      ['ines.robert@ateliernord.fr'],
      ['marc.roux@ateliernord.fr'],
    ]);
  });

  it('names the template content in French in the French build', async () => {
    $localize.locale = 'fr';
    try {
      const { store, fakes }: Setup = setup();

      await store.finish();

      expect(sentSpaces(fakes.finish)).toEqual([expect.objectContaining({ language: 'fr' })]);
    } finally {
      $localize.locale = 'en';
    }
  });

  it('sends nothing more while a finish runs', async () => {
    const { store, fakes }: Setup = setup();
    const pending: Deferred<OnboardingProgress> = deferred<OnboardingProgress>();
    fakes.finish.mockReturnValueOnce(pending.promise);

    const first: Promise<void> = store.finish();
    await vi.waitFor(() => {
      expect(fakes.finish).toHaveBeenCalledTimes(1);
    });
    await store.finish();
    await store.next();
    store.back();
    pending.resolve(progress(3, {}, true));
    await first;

    expect(fakes.finish).toHaveBeenCalledTimes(1);
    expect(fakes.saveDraft).not.toHaveBeenCalled();
    expect(store.closed()).toBe(true);
  });

  it('counts only the invited addresses and records nothing when none was invited', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite.mockResolvedValue({ invited: 0, skipped: 1, alreadyInvited: 0 });
    store.pickPreset('blank');
    store.changeEmails(['ines.robert@ateliernord.fr']);

    await store.next();
    await store.finish();

    expect(fakes.recordInvitation).not.toHaveBeenCalled();
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '1 list',
    });
  });

  it('records the invitation marker for an address already invited, without counting it as sent', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite.mockResolvedValue({ invited: 0, skipped: 1, alreadyInvited: 1 });
    store.changeEmails(['ines.robert@ateliernord.fr']);

    await store.next();
    await store.finish();

    expect(fakes.recordInvitation).toHaveBeenCalledTimes(1);
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '3 lists',
    });
  });

  it('saves the initial draft of a launch at version 1 only', async () => {
    const { store, fakes }: Setup = setup(progress(1, { color: 'gris' as LookColor }));

    await store.saveStart();

    expect(fakes.saveDraft).toHaveBeenCalledWith({
      step: 'space',
      name: 'Product',
      prefix: 'PRO',
      color: 'violet',
      preset: 'dev',
    });

    fakes.progress.set(progress(2));
    fakes.saveDraft.mockClear();
    await store.saveStart();
    fakes.saveDraft.mockRejectedValueOnce(new OnboardingWriteDroppedError());
    fakes.progress.set(progress(1));
    await expect(store.saveStart()).resolves.toBeUndefined();

    expect(fakes.saveDraft).toHaveBeenCalledTimes(1);
  });

  it('sends more than 50 addresses in batches of 50', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    const emails: string[] = Array.from(
      { length: 120 },
      (_email: unknown, index: number) => `member${String(index)}@ateliernord.fr`,
    );
    store.changeEmails(emails);

    await store.next();
    await store.finish();

    expect(fakes.invite.mock.calls.map((call: unknown[]) => (call[0] as string[]).length)).toEqual([
      50, 50, 20,
    ]);
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '3 lists · 120 invitations sent',
    });
  });

  describe('a batch of unknown outcome sent again', () => {
    const emails: string[] = Array.from(
      { length: 100 },
      (_email: unknown, index: number) => `member${String(index)}@ateliernord.fr`,
    );

    it('replays it with its body and key, and sends a leftover address apart', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      fakes.invite
        .mockResolvedValueOnce({
          invited: 49,
          skipped: 0,
          alreadyInvited: 0,
          notSent: ['member0@ateliernord.fr'],
        })
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
      store.changeEmails(emails);

      await store.next();
      expect(store.step()).toBe('team');
      await store.next();

      const calls: unknown[][] = fakes.invite.mock.calls;
      expect(calls).toHaveLength(4);
      expect(calls[2]).toEqual([emails.slice(50), calls[1]?.[1]]);
      expect(calls[3]?.[0]).toEqual(['member0@ateliernord.fr']);
      expect(new Set([calls[0]?.[1], calls[1]?.[1], calls[3]?.[1]]).size).toBe(3);
      expect(store.step()).toBe('import');
    });

    it('takes a new key for that batch only once one of its addresses was edited', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      fakes.invite
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      store.changeEmails(emails);

      await store.next();
      const edited: string[] = emails.map((email: string) =>
        email === 'member3@ateliernord.fr' ? 'lea.petit@ateliernord.fr' : email,
      );
      store.changeEmails(edited);
      await store.next();

      const calls: unknown[][] = fakes.invite.mock.calls;
      expect(calls).toHaveLength(4);
      expect(calls[2]).toEqual([emails.slice(50), calls[1]?.[1]]);
      expect(calls[3]?.[0]).toEqual(edited.slice(0, 50));
      expect(calls[3]?.[1]).not.toBe(calls[0]?.[1]);
      expect(calls[3]?.[1]).not.toBe(calls[1]?.[1]);
    });
  });

  it('sends each batch of 50 under its own key', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    store.changeEmails(
      Array.from(
        { length: 120 },
        (_email: unknown, index: number) => `member${String(index)}@ateliernord.fr`,
      ),
    );

    await store.next();

    const keys: unknown[] = fakes.invite.mock.calls.map((call: unknown[]) => call[1]);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(3);
    for (const key of keys) expect(typeof key).toBe('string');
  });

  const unknownOutcomes: readonly [string, unknown][] = [
    ['no answer', new HttpErrorResponse({ status: 0 })],
    ['a timeout', problem(408, 'request.timeout')],
    ['a release that cannot replay keyed batches yet', problem(503, 'upstream.unavailable')],
    ['the same request still in progress', problem(409, 'idempotency.request-in-progress')],
  ];

  for (const [name, error] of unknownOutcomes) {
    it(`sends the same batch under the same key after ${name}`, async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      fakes.invite
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce({ invited: 1, skipped: 0, alreadyInvited: 0 });
      store.changeEmails(['ines.robert@ateliernord.fr']);

      await store.next();
      expect(store.step()).toBe('team');
      await store.next();

      expect(store.step()).toBe('import');
      expect(fakes.invite.mock.calls[1]?.[1]).toBe(fakes.invite.mock.calls[0]?.[1]);
    });
  }

  it('keeps the team screen after a reused key, never as a refusal, and renews the key', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite
      .mockRejectedValueOnce(problem(422, 'idempotency.key-reused'))
      .mockResolvedValueOnce({ invited: 1, skipped: 0, alreadyInvited: 0 });
    store.changeEmails(['ines.robert@ateliernord.fr']);

    await store.next();

    expect(store.step()).toBe('team');
    expect(fakes.error).toHaveBeenCalledTimes(1);
    expect(fakes.error).toHaveBeenCalledWith('The invitations may not have been sent', {
      description: 'Press Continue to send them again: it is safe.',
    });

    await store.next();

    expect(store.step()).toBe('import');
    expect(fakes.invite.mock.calls[1]?.[1]).not.toBe(fakes.invite.mock.calls[0]?.[1]);
  });

  it('renews the key of a batch after a definite answer', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite
      .mockRejectedValueOnce(problem(403, 'organization.role-forbidden'))
      .mockResolvedValueOnce({ invited: 1, skipped: 0, alreadyInvited: 0 });
    store.changeEmails(['ines.robert@ateliernord.fr']);

    await store.next();
    expect(store.step()).toBe('import');
    store.back();
    await store.next();

    expect(fakes.invite).toHaveBeenCalledTimes(2);
    expect(fakes.invite.mock.calls[1]?.[1]).not.toBe(fakes.invite.mock.calls[0]?.[1]);
  });

  it('moves on when the invitations are refused, and says so', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite.mockRejectedValue(problem(429, 'invitation.daily-limit-reached'));
    store.changeEmails(['ines.robert@ateliernord.fr']);

    await store.next();

    expect(fakes.error).toHaveBeenCalledWith('The invitations could not be sent', {
      description: 'You can invite your team later.',
    });
    expect(store.step()).toBe('import');

    await store.finish();

    expect(fakes.finish).toHaveBeenCalledTimes(1);
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '3 lists',
    });
    expect(fakes.recordInvitation).not.toHaveBeenCalled();
    expect(store.closed()).toBe(true);
  });

  describe('a batch refused by the replay record budget', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('moves on saying when to try again, then sends the batch again under its key', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 8, 8, 40));
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      fakes.invite
        .mockRejectedValueOnce(
          keyedLimit({ nextAvailableAt: new Date(2026, 10, 8, 9, 15).toISOString() }),
        )
        .mockResolvedValueOnce({ invited: 1, skipped: 0, alreadyInvited: 0 });
      store.changeEmails(['ines.robert@ateliernord.fr']);

      await store.next();

      expect(fakes.error).toHaveBeenCalledTimes(1);
      expect(fakes.error).toHaveBeenCalledWith('The invitations could not be sent', {
        description: 'Your organization sent many invitations recently: try again at 9:15 AM.',
      });
      expect(store.step()).toBe('import');
      expect(store.emails()).toEqual(['ines.robert@ateliernord.fr']);

      store.back();
      await store.next();

      expect(fakes.invite).toHaveBeenCalledTimes(2);
      expect(fakes.invite.mock.calls[1]?.[0]).toEqual(['ines.robert@ateliernord.fr']);
      expect(fakes.invite.mock.calls[1]?.[1]).toBe(fakes.invite.mock.calls[0]?.[1]);
    });

    it('says tomorrow when the moment falls on the next day', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 8, 22, 40));
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      fakes.invite.mockRejectedValueOnce(
        keyedLimit({ nextAvailableAt: new Date(2026, 10, 9, 8, 0).toISOString() }),
      );
      store.changeEmails(['ines.robert@ateliernord.fr']);

      await store.next();

      expect(fakes.error).toHaveBeenCalledWith('The invitations could not be sent', {
        description:
          'Your organization sent many invitations recently: try again tomorrow at 8:00 AM.',
      });
    });

    it('says to try again later without nextAvailableAt, after the batches already invited', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      const emails: string[] = Array.from(
        { length: 60 },
        (_email: unknown, index: number) => `member${String(index)}@ateliernord.fr`,
      );
      fakes.invite
        .mockResolvedValueOnce({ invited: 50, skipped: 0, alreadyInvited: 0 })
        .mockRejectedValueOnce(keyedLimit());
      store.changeEmails(emails);

      await store.next();

      expect(fakes.invite).toHaveBeenCalledTimes(2);
      expect(fakes.error).toHaveBeenCalledTimes(1);
      expect(fakes.error).toHaveBeenCalledWith('The invitations could not be sent', {
        description: 'Your organization sent many invitations recently: try again later.',
      });
      expect(store.step()).toBe('import');
    });

    it('says when to try again in the warning of a send mixed with an unknown outcome', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 8, 8, 40));
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      const emails: string[] = Array.from(
        { length: 60 },
        (_email: unknown, index: number) => `member${String(index)}@ateliernord.fr`,
      );
      fakes.invite
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockRejectedValueOnce(
          keyedLimit({ nextAvailableAt: new Date(2026, 10, 8, 9, 15).toISOString() }),
        )
        .mockResolvedValueOnce({ invited: 50, skipped: 0, alreadyInvited: 0 })
        .mockResolvedValueOnce({ invited: 10, skipped: 0, alreadyInvited: 0 });
      store.changeEmails(emails);

      await store.next();

      expect(store.step()).toBe('team');
      expect(fakes.error).toHaveBeenCalledTimes(1);
      expect(fakes.error).toHaveBeenCalledWith('The invitations may not have been sent', {
        description:
          'Your organization sent many invitations recently: try again at 9:15 AM. Press Continue to send them again: it is safe.',
      });

      await store.next();

      expect(store.step()).toBe('import');
      expect(fakes.invite.mock.calls[2]?.[1]).toBe(fakes.invite.mock.calls[0]?.[1]);
      expect(fakes.invite.mock.calls[3]?.[1]).toBe(fakes.invite.mock.calls[1]?.[1]);
    });

    it('keeps the unknown-outcome warning alone without a budget refusal', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
      fakes.invite.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
      store.changeEmails(['ines.robert@ateliernord.fr']);

      await store.next();

      expect(fakes.error).toHaveBeenCalledWith('The invitations may not have been sent', {
        description: 'Press Continue to send them again: it is safe.',
      });
    });
  });

  it('keeps the team screen after an unknown outcome, then sends only the unsent addresses again', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    const emails: string[] = Array.from(
      { length: 60 },
      (_email: unknown, index: number) => `member${String(index)}@ateliernord.fr`,
    );
    fakes.invite
      .mockResolvedValueOnce({ invited: 50, skipped: 0, alreadyInvited: 0 })
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce({ invited: 0, skipped: 10, alreadyInvited: 10 });
    store.changeEmails(emails);

    await store.next();

    expect(store.step()).toBe('team');
    expect(fakes.saveDraft).not.toHaveBeenCalled();
    expect(fakes.error).toHaveBeenCalledWith('The invitations may not have been sent', {
      description: 'Press Continue to send them again: it is safe.',
    });

    await store.next();

    expect(store.step()).toBe('import');
    expect(fakes.invite.mock.calls.map((call: unknown[]) => (call[0] as string[]).length)).toEqual([
      50, 10, 10,
    ]);
    expect(fakes.invite.mock.calls[2]?.[0]).toEqual(emails.slice(50));
    expect(fakes.invite.mock.calls[2]?.[1]).toBe(fakes.invite.mock.calls[1]?.[1]);
    expect(fakes.invite.mock.calls[1]?.[1]).not.toBe(fakes.invite.mock.calls[0]?.[1]);

    await store.finish();

    expect(fakes.recordInvitation).toHaveBeenCalledTimes(2);
    expect(fakes.retryOwedInvitation).toHaveBeenCalledTimes(1);
    expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
      icon: 'phosphorPlusCircleBold',
      description: '3 lists · 50 invitations sent',
    });
  });

  it('keeps an address with an unknown outcome unsent, says so, moves on, and sends only it again', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite
      .mockResolvedValueOnce({
        invited: 1,
        skipped: 1,
        alreadyInvited: 0,
        notSent: ['Marc.Roux@ateliernord.fr'],
      })
      .mockResolvedValueOnce({ invited: 1, skipped: 0, alreadyInvited: 0, notSent: [] });
    store.changeEmails(['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr']);

    await store.next();

    expect(fakes.error).toHaveBeenCalledWith('1 address could not be invited', {
      description: 'You can invite your team later.',
    });
    expect(store.step()).toBe('import');

    store.back();
    await store.next();

    expect(fakes.invite.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      ['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr'],
      ['marc.roux@ateliernord.fr'],
    ]);
    expect(fakes.error).toHaveBeenCalledTimes(1);
  });

  it('counts the addresses left unsent in the toast', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.invite.mockResolvedValueOnce({
      invited: 0,
      skipped: 2,
      alreadyInvited: 0,
      notSent: ['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr'],
    });
    store.changeEmails(['ines.robert@ateliernord.fr', 'marc.roux@ateliernord.fr']);

    await store.next();

    expect(fakes.error).toHaveBeenCalledWith('2 addresses could not be invited', {
      description: 'You can invite your team later.',
    });
    expect(fakes.recordInvitation).not.toHaveBeenCalled();
  });

  it('records the invitation marker as soon as a batch reaches an address, and keeps going if it fails', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.recordInvitation.mockRejectedValueOnce(problem(409, 'onboarding.checklist-unavailable'));
    store.changeEmails(['ines.robert@ateliernord.fr']);

    await store.next();

    expect(fakes.recordInvitation).toHaveBeenCalledTimes(1);
    expect(store.step()).toBe('import');

    await store.finish();

    expect(fakes.retryOwedInvitation).toHaveBeenCalledTimes(1);
    expect(store.closed()).toBe(true);
  });

  it('only retries an owed marker when finishing after a reload', async () => {
    const { store, fakes }: Setup = setup(progress(4, { step: 'import', name: 'Product' }));

    await expect(store.finish()).resolves.toBeUndefined();

    expect(fakes.recordInvitation).not.toHaveBeenCalled();
    expect(fakes.retryOwedInvitation).toHaveBeenCalledTimes(1);
    expect(store.closed()).toBe(true);
  });

  it('sends no invitation for a person who may not invite', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    fakes.role.set('member');
    store.changeEmails(['ines.robert@ateliernord.fr']);

    expect(store.canInvite()).toBe(false);
    await store.next();
    await store.finish();

    expect(fakes.invite).not.toHaveBeenCalled();
    expect(store.step()).toBe('import');
  });

  it('sends the same key again after an unknown outcome', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await store.finish();

    expect(store.failure()).toBe('unknown');
    expect(store.finishing()).toBe(false);
    expect(store.closed()).toBe(false);
    expect(fakes.show).not.toHaveBeenCalled();

    await store.finish();

    expect(sentKeys(fakes.finish)).toHaveLength(2);
    expect(sentKeys(fakes.finish)[1]).toBe(sentKeys(fakes.finish)[0]);
    expect(sentSpaces(fakes.finish)[1]).toEqual(sentSpaces(fakes.finish)[0]);
    expect(store.failure()).toBeNull();
    expect(store.closed()).toBe(true);
  });

  it('takes a new key once the body changed after an unknown outcome', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    await store.finish();
    store.rename('Design');
    await store.finish();

    expect(sentKeys(fakes.finish)[1]).not.toBe(sentKeys(fakes.finish)[0]);
    expect(sentSpaces(fakes.finish)[1]).toMatchObject({ name: 'Design', prefix: 'DES' });
  });

  it('takes a new key after a definite refusal', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValueOnce(problem(429, 'request.rate-limited'));

    await store.finish();

    expect(store.failure()).toBe('refused');
    expect(fakes.finish).toHaveBeenCalledTimes(1);

    await store.finish();

    expect(sentKeys(fakes.finish)[1]).not.toBe(sentKeys(fakes.finish)[0]);
    expect(store.closed()).toBe(true);
  });

  it('tries the next prefix with a new key when the prefix is taken', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish
      .mockRejectedValueOnce(problem(409, 'space.prefix-taken'))
      .mockRejectedValueOnce(problem(409, 'space.prefix-taken'));

    await store.finish();

    expect(sentSpaces(fakes.finish).map((space: OnboardingSpace) => space.prefix)).toEqual([
      'PRO',
      'PRA',
      'PRB',
    ]);
    expect(new Set(sentKeys(fakes.finish)).size).toBe(3);
    expect(store.failure()).toBeNull();
    expect(store.closed()).toBe(true);
  });

  it('tries each fallback prefix once, skips the base, then asks for another name', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValue(problem(409, 'space.prefix-taken'));
    store.rename('Abx');

    await store.finish();

    const prefixes: string[] = sentSpaces(fakes.finish).map(
      (space: OnboardingSpace) => space.prefix,
    );
    expect(prefixes).toHaveLength(26);
    expect(new Set(prefixes).size).toBe(26);
    expect(prefixes[0]).toBe('ABX');
    expect(prefixes.at(-1)).toBe('ABZ');
    expect(store.failure()).toBe('prefix');
    expect(store.finishing()).toBe(false);
  });

  it('retries once with a new key after a stale version', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish
      .mockRejectedValueOnce(problem(412, 'request.version-mismatch'))
      .mockRejectedValueOnce(problem(412, 'request.version-mismatch'));

    await store.finish();

    expect(fakes.finish).toHaveBeenCalledTimes(2);
    expect(sentKeys(fakes.finish)[1]).not.toBe(sentKeys(fakes.finish)[0]);
    expect(store.failure()).toBe('refused');
  });

  it('says a guest may not create the space', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValueOnce(problem(403, 'organization.role-forbidden'));

    await store.finish();

    expect(store.failure()).toBe('forbidden');
  });

  it('shows nothing for a dropped finish', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValueOnce(new OnboardingWriteDroppedError());

    await store.finish();

    expect(store.failure()).toBeNull();
    expect(store.finishing()).toBe(false);
    expect(fakes.show).not.toHaveBeenCalled();
    expect(fakes.error).not.toHaveBeenCalled();
    expect(fakes.navigate).not.toHaveBeenCalled();
  });

  it('applies nothing of a finish once the organization changed, and starts over', async () => {
    const { store, fakes }: Setup = setup();
    const pending: Deferred<OnboardingProgress> = deferred<OnboardingProgress>();
    fakes.finish.mockReturnValueOnce(pending.promise);
    await moveTo(store, 'team');
    store.changeEmails(['ines.robert@ateliernord.fr']);

    const running: Promise<void> = store.finish();
    await vi.waitFor(() => {
      expect(fakes.finish).toHaveBeenCalledTimes(1);
    });
    fakes.organization.set(STUDIO_PIXEL);
    fakes.pin.set(STUDIO_PIXEL.id);
    TestBed.tick();
    pending.resolve(progress(3, {}, true));
    await running;

    expect(fakes.recordInvitation).not.toHaveBeenCalled();
    expect(fakes.refresh).not.toHaveBeenCalled();
    expect(fakes.navigate).not.toHaveBeenCalled();
    expect(fakes.show).not.toHaveBeenCalled();
    expect(store.step()).toBe('space');
    expect(store.emails()).toEqual([]);
    expect(store.finishing()).toBe(false);
    expect(store.closed()).toBe(false);
  });

  it('applies nothing once the pin moved to another organization', async () => {
    const { store, fakes }: Setup = setup();
    const pending: Deferred<OnboardingProgress> = deferred<OnboardingProgress>();
    fakes.finish.mockReturnValueOnce(pending.promise);

    const running: Promise<void> = store.finish();
    await vi.waitFor(() => {
      expect(fakes.finish).toHaveBeenCalledTimes(1);
    });
    fakes.pin.set(STUDIO_PIXEL.id);
    pending.resolve(progress(3, {}, true));
    await running;

    expect(fakes.navigate).not.toHaveBeenCalled();
    expect(fakes.show).not.toHaveBeenCalled();
  });

  it('saves, refreshes, navigates and toasts nothing once destroyed while inviting', async () => {
    const { store, fakes }: Setup = setup(progress(2, { step: 'team' }));
    const pending: Deferred<OnboardingInvitationOutcome> = deferred<OnboardingInvitationOutcome>();
    fakes.invite.mockReturnValueOnce(pending.promise);
    store.changeEmails(['ines.robert@ateliernord.fr']);

    const running: Promise<void> = store.next();
    await vi.waitFor(() => {
      expect(fakes.invite).toHaveBeenCalledTimes(1);
    });
    TestBed.resetTestingModule();
    pending.resolve({ invited: 1, skipped: 0, alreadyInvited: 0 });
    await running;

    expect(fakes.saveDraft).not.toHaveBeenCalled();
    expect(fakes.finish).not.toHaveBeenCalled();
    expect(fakes.refresh).not.toHaveBeenCalled();
    expect(fakes.navigate).not.toHaveBeenCalled();
    expect(fakes.show).not.toHaveBeenCalled();
    expect(fakes.error).not.toHaveBeenCalled();
  });

  it('opens the space another tab created when the assistant is already closed', async () => {
    const { store, fakes }: Setup = setup();
    fakes.progress.set(progress(6, {}, true));
    fakes.finish.mockRejectedValueOnce(problem(409, 'onboarding.wizard-closed'));

    await store.finish();

    expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-backlog']);
    expect(fakes.show).not.toHaveBeenCalled();
    expect(store.closed()).toBe(true);
  });

  it('closes at once and dismisses for good on Set up later', async () => {
    const { store, fakes }: Setup = setup();

    const skipped: Promise<void> = store.skip();

    expect(store.closed()).toBe(true);
    await skipped;
    expect(fakes.dismiss).toHaveBeenCalledTimes(1);
    expect(fakes.error).not.toHaveBeenCalled();
    expect(fakes.navigate).not.toHaveBeenCalled();
  });

  it('waits for the read in flight, then dismisses, on Set up later during the skeleton', async () => {
    const { store, fakes }: Setup = setup(null);

    await store.skip();

    expect(store.closed()).toBe(true);
    expect(fakes.dismiss).toHaveBeenCalledTimes(1);
    expect(fakes.error).not.toHaveBeenCalled();
  });

  it('says the choice was not saved when the read in flight fails after Set up later', async () => {
    const { store, fakes }: Setup = setup(null);
    fakes.dismiss.mockImplementationOnce(() => {
      fakes.failed.set(true);
      return rejected(new HttpErrorResponse({ status: 503 }));
    });

    await store.skip();

    expect(store.closed()).toBe(true);
    expect(fakes.error).toHaveBeenCalledWith('Your choice could not be saved', {
      description: 'The setup assistant may come back on your next visit.',
    });
  });

  it('only closes on Set up later when the progress read failed, saying the choice was not saved', async () => {
    const { store, fakes }: Setup = setup(null);
    fakes.failed.set(true);

    await store.skip();

    expect(store.closed()).toBe(true);
    expect(fakes.dismiss).not.toHaveBeenCalled();
    expect(fakes.error).toHaveBeenCalledWith('Your choice could not be saved', {
      description: 'The setup assistant may come back on your next visit.',
    });
  });

  it('says the choice was not saved when the dismissal is refused', async () => {
    const { store, fakes }: Setup = setup();
    fakes.dismiss.mockRejectedValueOnce(problem(412, 'request.version-mismatch'));

    await store.skip();

    expect(store.closed()).toBe(true);
    expect(fakes.error).toHaveBeenCalledWith('Your choice could not be saved', {
      description: 'The setup assistant may come back on your next visit.',
    });
  });

  it('says the choice was not saved when an unknown dismissal still reads in progress', async () => {
    const { store, fakes }: Setup = setup();
    fakes.dismiss.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    await store.skip();

    expect(fakes.error).toHaveBeenCalledWith('Your choice could not be saved', {
      description: 'The setup assistant may come back on your next visit.',
    });
  });

  it('says nothing when an unknown dismissal reads the assistant closed, or is dropped', async () => {
    const { store, fakes }: Setup = setup();
    fakes.dismiss.mockImplementationOnce(() => {
      fakes.progress.set(progress(3, { status: 'dismissed' }));
      return rejected(new HttpErrorResponse({ status: 503 }));
    });

    await store.skip();

    expect(fakes.error).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const again: Setup = setup();
    again.fakes.dismiss.mockRejectedValueOnce(new OnboardingWriteDroppedError());

    await again.store.skip();

    expect(again.fakes.error).not.toHaveBeenCalled();
  });

  it('opens the space an unknown finish created when Set up later follows', async () => {
    const { store, fakes }: Setup = setup();
    fakes.finish.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    fakes.dismiss.mockImplementationOnce(() => {
      fakes.progress.set(progress(4, {}, true));
      return rejected(problem(409, 'onboarding.wizard-closed'));
    });

    await store.finish();
    expect(store.failure()).toBe('unknown');
    await store.skip();

    expect(fakes.error).not.toHaveBeenCalled();
    expect(fakes.refresh).toHaveBeenCalledTimes(1);
    expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-backlog']);
    expect(store.closed()).toBe(true);
  });

  describe('the import of the provisioned space', () => {
    it('blocks Create the space while the chosen tool has no uploaded file', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import' }));
      fakes.importer.tool.set('trello');

      expect(store.nextBlocked()).toBe(true);
      await store.next();
      expect(fakes.finish).not.toHaveBeenCalled();

      fakes.importer.pending.set(true);
      expect(store.nextBlocked()).toBe(false);
    });

    it('stays open through a paused import, then shows the toasts and opens the imported list', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import' }));
      fakes.importer.tool.set('jira');
      fakes.importer.pending.set(true);
      fakes.importer.prepare.mockResolvedValueOnce('paused');

      await store.next();

      expect(fakes.importer.prepare).toHaveBeenCalledWith({
        spaceId: 'sp-product',
        firstListId: 'l-backlog',
      });
      expect(store.importing()).toBe(true);
      expect(store.provisioned()).toBe(true);
      expect(store.closed()).toBe(false);
      expect(fakes.navigate).not.toHaveBeenCalled();
      await store.skip();
      expect(fakes.dismiss).not.toHaveBeenCalled();

      fakes.importer.run.set({
        id: 'i-1',
        source: 'jira',
        status: 'completed',
        people: [],
        progress: null,
        result: { firstListId: 'l-imported', tasksCreated: 1, skippedCount: 0, adjustedCount: 0 },
        failure: null,
      });
      await store.retryImport();

      expect(fakes.importer.follow).toHaveBeenCalledTimes(1);
      expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-imported']);
      expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
        icon: 'phosphorPlusCircleBold',
        description: '3 lists · Jira import started',
      });
      expect(fakes.show).toHaveBeenCalledWith('Import finished', {
        icon: 'phosphorTrayArrowDownBold',
        description: '1 task imported',
      });
      expect(store.importing()).toBe(false);
      expect(store.closed()).toBe(true);
    });

    it('opens the space without the import part once a stopped import is left', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import' }));
      fakes.importer.tool.set('csv');
      fakes.importer.pending.set(true);
      fakes.importer.prepare.mockImplementationOnce(() => {
        fakes.importer.stage.set('stopped');
        return Promise.resolve('stopped');
      });

      await store.next();
      expect(store.nextAction()).toBe('import');
      await store.leaveWithoutImport();

      expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-backlog']);
      expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
        icon: 'phosphorPlusCircleBold',
        description: '3 lists',
      });
      expect(store.closed()).toBe(true);
      expect(fakes.finish).toHaveBeenCalledTimes(1);
    });

    it('imports the file taken at Create the space even if the screen drops it meanwhile', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import' }));
      fakes.importer.tool.set('trello');
      fakes.importer.pending.set(true);
      const finished: Deferred<OnboardingProgress> = deferred<OnboardingProgress>();
      fakes.finish.mockReturnValueOnce(finished.promise);

      const settled: Promise<void> = store.next();
      expect(fakes.importer.hold).toHaveBeenCalledTimes(1);
      fakes.importer.pending.set(false);
      finished.resolve(progress(3, {}, true));
      await settled;

      expect(fakes.importer.prepare).toHaveBeenCalledWith({
        spaceId: 'sp-product',
        firstListId: 'l-backlog',
      });
      expect(fakes.importer.release).not.toHaveBeenCalled();
    });

    it('gives the held file back when Create the space fails', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import' }));
      fakes.importer.tool.set('trello');
      fakes.importer.pending.set(true);
      fakes.finish.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

      await store.next();

      expect(store.failure()).toBe('unknown');
      expect(fakes.importer.release).toHaveBeenCalledExactlyOnceWith(true);
      expect(fakes.importer.prepare).not.toHaveBeenCalled();
    });

    it('keeps the record with the finish body and key before Create the space goes out', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import', name: 'Product' }));
      fakes.importer.tool.set('trello');
      fakes.importer.pending.set(true);
      fakes.finish.mockRejectedValueOnce(problem(409, 'space.prefix-taken'));

      await store.next();

      expect(fakes.importer.rememberFinish.mock.calls).toEqual([
        [
          {
            space: {
              name: 'Product',
              prefix: 'PRO',
              preset: 'dev',
              color: 'violet',
              language: 'en',
            },
            key: '00000000-0000-4000-8000-000000000001',
            rank: 0,
          },
        ],
        [
          {
            space: {
              name: 'Product',
              prefix: 'PRA',
              preset: 'dev',
              color: 'violet',
              language: 'en',
            },
            key: '00000000-0000-4000-8000-000000000002',
            rank: 1,
          },
        ],
      ]);
      expect(order(fakes.importer.rememberFinish, fakes.finish)).toBe(true);
    });

    it('records no finish when no file is imported', async () => {
      const { store, fakes }: Setup = setup(progress(2, { step: 'import' }));

      await store.next();

      expect(fakes.finish).toHaveBeenCalledTimes(1);
      expect(fakes.importer.rememberFinish).not.toHaveBeenCalled();
    });

    it('reopens on the import a reload left, and closes on the imported list once done', async () => {
      const { store, fakes }: Setup = setup(progress(3, {}, true), (arranged: Fakes): void => {
        reloaded(Promise.resolve('completed'), () => {
          arranged.importer.run.set({
            id: 'i-1',
            source: 'trello',
            status: 'completed',
            people: [],
            progress: null,
            result: {
              firstListId: 'l-imported',
              tasksCreated: 9,
              skippedCount: 0,
              adjustedCount: 0,
            },
            failure: null,
          });
        })(arranged);
      });

      await vi.waitFor(() => {
        expect(store.closed()).toBe(true);
      });
      expect(fakes.importer.recover).toHaveBeenCalledTimes(1);
      expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-imported']);
      expect(fakes.show).toHaveBeenCalledTimes(1);
      expect(fakes.show).toHaveBeenCalledWith('Import finished', {
        icon: 'phosphorTrayArrowDownBold',
        description: '9 tasks imported',
      });
    });

    it('reopens on the import screen at once while a reloaded import goes on', () => {
      const { store, fakes }: Setup = setup(
        progress(3, {}, true),
        reloaded(new Promise<OnboardingImportEnd>(() => undefined)),
      );

      expect(fakes.importer.recover).toHaveBeenCalledTimes(1);
      expect(store.importing()).toBe(true);
      expect(store.step()).toBe('import');
      expect(store.seeded()).toBe(true);
      expect(store.provisioned()).toBe(true);
      expect(store.closed()).toBe(false);
    });

    it('opens nothing without a kept import', () => {
      const { store, fakes }: Setup = setup(progress(3, {}, true));

      expect(fakes.importer.restore).toHaveBeenCalledTimes(1);
      expect(fakes.importer.recover).not.toHaveBeenCalled();
      expect(store.importing()).toBe(false);
    });

    it('starts or discards an import a reload found ready', async () => {
      const { store, fakes }: Setup = setup(
        progress(3, {}, true),
        reloaded(Promise.resolve('ready')),
      );
      fakes.importer.stage.set('ready');
      fakes.importer.startReady.mockResolvedValueOnce('paused');

      await store.startImport();
      expect(fakes.importer.startReady).toHaveBeenCalledTimes(1);
      expect(store.closed()).toBe(false);

      fakes.importer.discard.mockImplementationOnce(() => {
        fakes.importer.stage.set('stopped');
        return Promise.resolve(true);
      });
      await store.discardImport();

      expect(fakes.navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'l', 'l-backlog']);
      expect(fakes.show).not.toHaveBeenCalled();
      expect(store.closed()).toBe(true);
    });

    it('stays on a ready import whose discard failed', async () => {
      const { store, fakes }: Setup = setup(
        progress(3, {}, true),
        reloaded(Promise.resolve('ready')),
      );
      fakes.importer.stage.set('ready');
      fakes.importer.discard.mockResolvedValueOnce(false);

      await store.discardImport();

      expect(fakes.navigate).not.toHaveBeenCalled();
      expect(store.closed()).toBe(false);
      expect(store.importing()).toBe(true);
    });
    describe('a reload while Create the space was pending', () => {
      it('imports the kept file into the space the progress shows provisioned', async () => {
        const { store, fakes }: Setup = setup(progress(3, {}, true), unconfirmed);

        await vi.waitFor(() => {
          expect(store.closed()).toBe(true);
        });
        expect(fakes.finish).not.toHaveBeenCalled();
        expect(fakes.importer.prepare).toHaveBeenCalledExactlyOnceWith({
          spaceId: 'sp-product',
          firstListId: 'l-backlog',
        });
        expect(fakes.show).toHaveBeenCalledWith('Space “Product” created', {
          icon: 'phosphorPlusCircleBold',
          description: '3 lists · Trello import started',
        });
      });

      it('waits for the progress before deciding', () => {
        const { store, fakes }: Setup = setup(null, unconfirmed);
        fakes.importer.prepare.mockReturnValue(new Promise<OnboardingImportEnd>(() => undefined));

        expect(fakes.importer.prepare).not.toHaveBeenCalled();
        expect(fakes.importer.release).not.toHaveBeenCalled();

        fakes.progress.set(progress(3, {}, true));
        TestBed.tick();

        expect(fakes.importer.prepare).toHaveBeenCalledTimes(1);
        expect(store.importing()).toBe(true);
        expect(store.restored()).toBe(true);
      });

      it('opens at once while the progress is read, and stays open when that read fails', () => {
        const { store, fakes }: Setup = setup(null, (arranged: Fakes): void => {
          unconfirmed(arranged);
          arranged.failed.set(true);
        });

        expect(store.restored()).toBe(true);
        expect(store.closed()).toBe(false);
        expect(store.seeded()).toBe(false);
        expect(fakes.importer.prepare).not.toHaveBeenCalled();
        expect(fakes.importer.release).not.toHaveBeenCalled();

        fakes.failed.set(false);
        fakes.progress.set(progress(3, {}, true));
        TestBed.tick();

        expect(fakes.importer.prepare).toHaveBeenCalledTimes(1);
      });
      it('gives the file back when the space was not provisioned, and Retry sends the same key', async () => {
        const { store, fakes }: Setup = setup(
          progress(4, { step: 'import', name: 'Product', prefix: 'PRO' }),
          unconfirmed,
        );

        expect(fakes.importer.release).toHaveBeenCalledExactlyOnceWith(true);
        expect(store.restored()).toBe(true);
        expect(store.closed()).toBe(false);
        expect(store.step()).toBe('import');
        expect(store.failure()).toBe('unknown');
        expect(store.importing()).toBe(false);

        await store.finish();

        expect(sentSpaces(fakes.finish)).toEqual([FINISH.space]);
        expect(sentKeys(fakes.finish)).toEqual(['k-finish']);
        expect(fakes.importer.prepare).toHaveBeenCalledTimes(1);
      });

      it('replays a finish the other locale kept with its stored body and key', async () => {
        const kept: OnboardingImportFinish = {
          ...FINISH,
          space: { ...FINISH.space, language: 'fr' },
        };
        const { store, fakes }: Setup = setup(
          progress(4, { step: 'import', name: 'Product', prefix: 'PRO' }),
          (arranged: Fakes): void => {
            unconfirmed(arranged);
            arranged.importer.restore.mockReturnValue({ kind: 'finish', finish: kept });
          },
        );

        await store.finish();

        expect(sentSpaces(fakes.finish)).toEqual([kept.space]);
        expect(sentKeys(fakes.finish)).toEqual(['k-finish']);
      });

      it('replays a finish kept before the body carried a language exactly as kept', async () => {
        const legacy: OnboardingImportFinish = {
          space: { name: 'Product', prefix: 'PRO', preset: 'dev', color: 'violet' },
          key: 'k-finish',
          rank: 0,
        };
        const { store, fakes }: Setup = setup(
          progress(4, { step: 'import', name: 'Product', prefix: 'PRO' }),
          (arranged: Fakes): void => {
            unconfirmed(arranged);
            arranged.importer.restore.mockReturnValue({ kind: 'finish', finish: legacy });
          },
        );

        await store.finish();

        expect(sentSpaces(fakes.finish)).toEqual([legacy.space]);
        expect(sentSpaces(fakes.finish)[0]).not.toHaveProperty('language');
        expect(sentKeys(fakes.finish)).toEqual(['k-finish']);
      });

      it('imports into the space a replay finds provisioned by its first send', async () => {
        const { store, fakes }: Setup = setup(
          progress(4, { step: 'import', name: 'Product', prefix: 'PRO' }),
          unconfirmed,
        );
        fakes.finish.mockImplementationOnce(() => {
          fakes.progress.set(progress(5, {}, true));
          return rejected(problem(409, 'onboarding.wizard-closed'));
        });

        await store.finish();

        expect(sentKeys(fakes.finish)).toEqual(['k-finish']);
        expect(fakes.importer.prepare).toHaveBeenCalledExactlyOnceWith({
          spaceId: 'sp-product',
          firstListId: 'l-backlog',
        });
        expect(fakes.importer.release).not.toHaveBeenCalledWith(false);
      });

      it('keeps the import and the finish when a replay is refused but the progress is not read again', async () => {
        const { store, fakes }: Setup = setup(
          progress(4, { step: 'import', name: 'Product', prefix: 'PRO' }),
          unconfirmed,
        );
        fakes.importer.release.mockClear();
        fakes.finish.mockRejectedValueOnce(problem(409, 'onboarding.wizard-closed'));

        await store.finish();

        expect(fakes.importer.release).toHaveBeenCalledExactlyOnceWith(true);
        expect(fakes.importer.prepare).not.toHaveBeenCalled();
        expect(store.failure()).toBe('unknown');
        expect(store.closed()).toBe(false);
      });

      it('drops the kept file when the assistant was closed without a space', () => {
        const { store, fakes }: Setup = setup(progress(4, { status: 'dismissed' }), unconfirmed);

        expect(fakes.importer.abandon).toHaveBeenCalledTimes(1);
        expect(fakes.importer.prepare).not.toHaveBeenCalled();
        expect(store.restored()).toBe(false);
      });
    });
  });
});
