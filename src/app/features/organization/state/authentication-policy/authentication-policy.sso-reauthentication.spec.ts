import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@cadenway/api-client';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ReauthenticationService } from '@features/account/reauthentication';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { AuthenticationPolicyApi } from '../../data-access/services/authentication-policy-api/authentication-policy-api.service';
import type {
  AuthenticationPolicy,
  AuthenticationPolicyChange,
  AuthenticationPolicySaveOutcome,
} from '../../models/authentication-policy/authentication-policy.interface';
import { AuthenticationPolicyStore } from './authentication-policy.store';

/**
 * Constant ATELIER_NORD
 *
 * @description
 * The policy of Atelier Nord: administrators required, 12 hours, version 2.
 *
 * @type {AuthenticationPolicy}
 */
const ATELIER_NORD: AuthenticationPolicy = {
  twoStepRequiredFor: 'admins',
  sessionTimeoutMinutes: 720,
  membersWithoutTwoStep: { admins: 0, everyone: 7 },
  version: 2,
};

/**
 * Constant AUTHORIZATION_URL
 *
 * @description
 * The address of Atelier Nord's identity provider the start answers.
 *
 * @type {string}
 */
const AUTHORIZATION_URL: string = 'https://sso.ateliernord.example/saml/sso?SAMLRequest=abc';

/**
 * Constant ATTEMPT_COOKIE
 *
 * @description
 * The cookie naming the latest attempt of the browser.
 *
 * @type {string}
 */
const ATTEMPT_COOKIE: string = 'cw_sso_reauth_attempt';

/**
 * Constant STRANGER
 *
 * @description
 * A well-formed attempt id no tab of these specs started.
 *
 * @type {string}
 */
const STRANGER: string = '99999999-9999-4999-8999-999999999999';

/**
 * Function grantInTurn
 *
 * @description
 * The `navigator.locks.request` of a browser whose tabs share the session lock: it grants the
 * lock to one operation at a time, in the order of the requests.
 *
 * @returns {(name: string, options: LockOptions, run: () => Promise<unknown>) => Promise<unknown>}
 * The `request` method.
 */
function grantInTurn(): (
  name: string,
  options: LockOptions,
  run: () => Promise<unknown>,
) => Promise<unknown> {
  let released: Promise<unknown> = Promise.resolve();
  return (_name: string, _options: LockOptions, run: () => Promise<unknown>): Promise<unknown> => {
    const granted: Promise<unknown> = released.then(run);
    released = granted.catch((): undefined => undefined);
    return granted;
  };
}

/**
 * Class HubChannel
 *
 * @description
 * A same-origin `BroadcastChannel`: a message posted on one channel reaches every other open
 * channel of the same name, as between the tabs and the provider's window.
 */
class HubChannel {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * The channels not closed yet.
   *
   * @type {HubChannel[]}
   */
  public static open: HubChannel[] = [];

  /**
   * Property origin
   *
   * @description
   * The origin messages carry.
   *
   * @type {string}
   */
  public static origin: string = '';

  /**
   * Property name
   *
   * @description
   * The channel's name.
   *
   * @type {string}
   * @readonly
   */
  public readonly name: string;

  /**
   * Property onmessage
   *
   * @description
   * The listener of the channel.
   *
   * @type {((event: MessageEvent<unknown>) => void) | null}
   */
  public onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Joins the hub.
   *
   * @param {string} name - The channel's name.
   * @constructor
   */
  public constructor(name: string) {
    this.name = name;
    HubChannel.open.push(this);
  }
  // #endregion

  // #region Methods
  /**
   * Method postMessage
   *
   * @description
   * Delivers a message to the other open channels of this name.
   *
   * @param {unknown} data - The message.
   */
  public postMessage(data: unknown): void {
    for (const other of [...HubChannel.open]) {
      if (other !== this && other.name === this.name) {
        other.onmessage?.(new MessageEvent('message', { data, origin: HubChannel.origin }));
      }
    }
  }

  /**
   * Method close
   *
   * @description
   * Leaves the hub.
   */
  public close(): void {
    HubChannel.open = HubChannel.open.filter((channel: HubChannel) => channel !== this);
  }
  // #endregion
}

/**
 * Interface Tab
 *
 * @description
 * A page whose operation waits for a confirmation at the company SSO.
 */
interface Tab {
  // #region Properties
  /**
   * Property reauthentication
   *
   * @description
   * The page's reauthentication service.
   *
   * @type {ReauthenticationService}
   * @readonly
   */
  readonly reauthentication: ReauthenticationService;

  /**
   * Property result
   *
   * @description
   * What its operation settles with.
   *
   * @type {Promise<string>}
   * @readonly
   */
  readonly result: Promise<string>;
  // #endregion
}

describe('AuthenticationPolicyStore with a confirmation at the company SSO', () => {
  let update: Mock<
    (change: AuthenticationPolicyChange, version: number) => Promise<AuthenticationPolicy>
  >;
  let startSsoReauthentication: Mock;
  let finishSsoReauthentication: Mock;
  let popup: { closed: boolean; close: Mock; location: { href: string } };
  let storageRead: Mock;
  let storage: PropertyDescriptor | undefined;
  let document: Document;
  let view: Window;

  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', HubChannel);
    vi.stubGlobal('navigator', { locks: { request: grantInTurn() } });
    HubChannel.open = [];
    update = vi
      .fn<(change: AuthenticationPolicyChange, version: number) => Promise<AuthenticationPolicy>>()
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 403,
          error: { code: 'auth.reauthentication-required', details: { methods: ['sso'] } },
        }),
      )
      .mockImplementation((change: AuthenticationPolicyChange) =>
        Promise.resolve({ ...ATELIER_NORD, ...change, version: 3 }),
      );
    startSsoReauthentication = vi.fn(() => of({ authorizationUrl: AUTHORIZATION_URL }));
    finishSsoReauthentication = vi.fn(() =>
      of({ authenticatedAt: '2026-11-09T13:12:00Z', expiresAt: '2026-11-09T13:22:00Z' }),
    );
    let href: string = 'about:blank';
    popup = {
      closed: false,
      close: vi.fn(),
      location: {
        get href(): string {
          return href;
        },
        set href(url: string) {
          // A provider that sends Cross-Origin-Opener-Policy severs the reference at once.
          href = url;
          popup.closed = true;
        },
      },
    };
    storageRead = vi.fn(() => {
      throw new DOMException('Storage is disabled.', 'SecurityError');
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        AuthenticationPolicyStore,
        ReauthenticationService,
        {
          provide: AuthenticationPolicyApi,
          useValue: { policy: () => Promise.resolve(ATELIER_NORD), update },
        },
        { provide: AuthService, useValue: { startSsoReauthentication, finishSsoReauthentication } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            organization: signal({
              id: 'org-nord',
              slug: 'atelier-nord',
              name: 'Atelier Nord',
              initials: 'AN',
              role: 'owner',
              plan: 'team',
            }),
          },
        },
      ],
    });
    document = TestBed.inject(DOCUMENT);
    const defaultView: Window | null = document.defaultView;
    if (defaultView === null) throw new Error('Expected a window.');
    view = defaultView;
    HubChannel.origin = view.location.origin;
    vi.spyOn(view, 'open').mockReturnValue(popup as unknown as Window);
    storage = Object.getOwnPropertyDescriptor(view, 'sessionStorage');
    Object.defineProperty(view, 'sessionStorage', { configurable: true, get: storageRead });
  });

  afterEach(() => {
    if (storage === undefined) Reflect.deleteProperty(view, 'sessionStorage');
    else Object.defineProperty(view, 'sessionStorage', storage);
    document.cookie = `${ATTEMPT_COOKIE}=; Path=/; Max-Age=0`;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  /**
   * Function attemptCookie
   *
   * @description
   * The attempt the cookie names.
   *
   * @returns {string | undefined} The attempt id, undefined without the cookie.
   */
  function attemptCookie(): string | undefined {
    return document.cookie
      .split(';')
      .map((part: string): string => part.trim())
      .find((part: string): boolean => part.startsWith(`${ATTEMPT_COOKIE}=`))
      ?.slice(ATTEMPT_COOKIE.length + 1);
  }

  /**
   * Function returnFromProvider
   *
   * @description
   * Plays the continuation page in the provider's window once the gateway returned there: it
   * posts the return of the attempt the cookie names, and nothing without the cookie, as
   * `SsoReauthenticationWindows.signalReturn` does.
   */
  function returnFromProvider(): void {
    const attempt: string | undefined = attemptCookie();
    if (attempt !== undefined) postReturn(attempt);
  }

  /**
   * Function postReturn
   *
   * @description
   * Posts a return as a continuation page that read the given attempt would.
   *
   * @param {string} attempt - The attempt id the message carries.
   */
  function postReturn(attempt: string): void {
    const page: HubChannel = new HubChannel('cadenway-sso-reauthentication');
    page.postMessage({ type: 'sso-reauthentication-returned', attempt });
    page.close();
  }

  /**
   * Function openTab
   *
   * @description
   * Opens a page with its own reauthentication service whose operation the gateway refuses once
   * for the company SSO, and waits for its dialog.
   *
   * @param {ReauthenticationService} reauthentication - The page's service.
   * @returns {Promise<Tab>} The page.
   */
  async function openTab(reauthentication: ReauthenticationService): Promise<Tab> {
    const operation: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 403,
          error: { code: 'auth.reauthentication-required', details: { methods: ['sso'] } },
        }),
      )
      .mockResolvedValue('saved');
    const result: Promise<string> = reauthentication.run(operation);
    void result.catch(() => undefined);
    await vi.waitFor(() => {
      expect(reauthentication.prompt()?.method).toBe('sso');
    });
    return { reauthentication, result };
  }

  /**
   * Function anotherTab
   *
   * @description
   * A second page of the same browser: its own reauthentication service, sharing cookies and the
   * channel.
   *
   * @returns {ReauthenticationService} Its service.
   */
  function anotherTab(): ReauthenticationService {
    return TestBed.runInInjectionContext(
      (): ReauthenticationService => new ReauthenticationService(),
    );
  }

  it('saves the waiting draft once the company SSO confirmed, with a severed window and no storage', async () => {
    const store: InstanceType<typeof AuthenticationPolicyStore> =
      TestBed.inject(AuthenticationPolicyStore);
    const reauthentication: ReauthenticationService = TestBed.inject(ReauthenticationService);
    await TestBed.inject(ApplicationRef).whenStable();
    const draft: AuthenticationPolicyChange = {
      twoStepRequiredFor: 'everyone',
      sessionTimeoutMinutes: 60,
    };

    const outcome: Promise<AuthenticationPolicySaveOutcome> = store.save(draft);
    await vi.waitFor(() => {
      expect(reauthentication.prompt()?.method).toBe('sso');
    });
    await reauthentication.continueWithSso();

    expect(popup.location.href).toBe(AUTHORIZATION_URL);
    expect(popup.closed).toBe(true);
    expect(attemptCookie()).toMatch(/^[0-9a-f-]{36}$/u);
    expect(reauthentication.prompt()).toMatchObject({ ssoStage: 'waiting', failure: null });

    returnFromProvider();

    await expect(outcome).resolves.toBe('saved');
    expect(finishSsoReauthentication).toHaveBeenCalledExactlyOnceWith({});
    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenNthCalledWith(1, draft, 2);
    expect(update).toHaveBeenNthCalledWith(2, draft, 2);
    expect(store.current()).toMatchObject({
      twoStepRequiredFor: 'everyone',
      sessionTimeoutMinutes: 60,
      version: 3,
    });
    expect(popup.close).not.toHaveBeenCalled();
    expect(storageRead).not.toHaveBeenCalled();
    expect(attemptCookie()).toBeUndefined();
    expect(reauthentication.prompt()).toBeNull();
  });

  it('lets only the latest of two tabs finish, the other stepping aside without finishing', async () => {
    const first: Tab = await openTab(TestBed.inject(ReauthenticationService));
    const second: Tab = await openTab(anotherTab());

    await first.reauthentication.continueWithSso();
    const firstAttempt: string | undefined = attemptCookie();
    await second.reauthentication.continueWithSso();

    expect(attemptCookie()).not.toBe(firstAttempt);
    expect(first.reauthentication.prompt()).toMatchObject({
      pending: false,
      ssoStage: 'superseded',
    });
    expect(second.reauthentication.prompt()?.ssoStage).toBe('waiting');

    returnFromProvider();

    await expect(second.result).resolves.toBe('saved');
    expect(finishSsoReauthentication).toHaveBeenCalledOnce();
    expect(first.reauthentication.prompt()?.ssoStage).toBe('superseded');
    expect(attemptCookie()).toBeUndefined();

    first.reauthentication.cancel();
    await expect(first.result).rejects.toThrow();
    expect(finishSsoReauthentication).toHaveBeenCalledOnce();
  });

  it('announces the second of two tabs starting at once only after the first start answered', async () => {
    const firstAnswer: Subject<{ authorizationUrl: string }> = new Subject<{
      authorizationUrl: string;
    }>();
    startSsoReauthentication.mockReturnValueOnce(firstAnswer);
    const first: Tab = await openTab(TestBed.inject(ReauthenticationService));
    const second: Tab = await openTab(anotherTab());

    const firstStarted: Promise<void> = first.reauthentication.continueWithSso();
    await vi.waitFor(() => {
      expect(startSsoReauthentication).toHaveBeenCalledOnce();
    });
    const firstAttempt: string | undefined = attemptCookie();
    const secondStarted: Promise<void> = second.reauthentication.continueWithSso();
    await Promise.resolve();

    expect(attemptCookie()).toBe(firstAttempt);
    expect(startSsoReauthentication).toHaveBeenCalledOnce();

    firstAnswer.next({ authorizationUrl: AUTHORIZATION_URL });
    firstAnswer.complete();
    await Promise.all([firstStarted, secondStarted]);

    expect(startSsoReauthentication).toHaveBeenCalledTimes(2);
    expect(attemptCookie()).not.toBe(firstAttempt);
    expect(first.reauthentication.prompt()?.ssoStage).toBe('superseded');
    expect(second.reauthentication.prompt()?.ssoStage).toBe('waiting');

    returnFromProvider();

    await expect(second.result).resolves.toBe('saved');
    expect(finishSsoReauthentication).toHaveBeenCalledOnce();
    first.reauthentication.cancel();
    await expect(first.result).rejects.toThrow();
  });

  it('offers a new attempt at once after the continuation page is opened directly, then saves on the real return', async () => {
    finishSsoReauthentication.mockReturnValueOnce(
      throwError(
        (): HttpErrorResponse =>
          new HttpErrorResponse({
            status: 422,
            error: { code: 'auth.sso-reauthentication-expired', details: {} },
          }),
      ),
    );
    const tab: Tab = await openTab(TestBed.inject(ReauthenticationService));
    await tab.reauthentication.continueWithSso();
    const attempt: string | undefined = attemptCookie();

    returnFromProvider();
    await vi.waitFor(() => {
      expect(finishSsoReauthentication).toHaveBeenCalledOnce();
      expect(tab.reauthentication.prompt()).toMatchObject({
        pending: false,
        failure: 'sso-expired',
        ssoStage: 'waiting',
      });
    });
    expect(attemptCookie()).toBe(attempt);

    returnFromProvider();

    await expect(tab.result).resolves.toBe('saved');
    expect(finishSsoReauthentication).toHaveBeenCalledTimes(2);
    expect(attemptCookie()).toBeUndefined();
  });

  it('ignores the return of the window opened before a reopen, then finishes with the new one', async () => {
    const tab: Tab = await openTab(TestBed.inject(ReauthenticationService));
    await tab.reauthentication.continueWithSso();
    const earlier: string | undefined = attemptCookie();

    await tab.reauthentication.reopenSso();
    postReturn(earlier ?? '');

    expect(finishSsoReauthentication).not.toHaveBeenCalled();
    expect(tab.reauthentication.prompt()?.ssoStage).toBe('waiting');

    returnFromProvider();

    await expect(tab.result).resolves.toBe('saved');
    expect(finishSsoReauthentication).toHaveBeenCalledOnce();
  });

  it('ignores a return without the attempt cookie or with an attempt of nobody', async () => {
    const tab: Tab = await openTab(TestBed.inject(ReauthenticationService));
    await tab.reauthentication.continueWithSso();
    const attempt: string | undefined = attemptCookie();

    document.cookie = `${ATTEMPT_COOKIE}=; Path=/; Max-Age=0`;
    returnFromProvider();
    postReturn(STRANGER);

    expect(finishSsoReauthentication).not.toHaveBeenCalled();
    expect(tab.reauthentication.prompt()?.ssoStage).toBe('waiting');

    document.cookie = `${ATTEMPT_COOKIE}=${attempt ?? ''}; Path=/`;
    returnFromProvider();

    await expect(tab.result).resolves.toBe('saved');
  });

  it('clears the attempt cookie when the person cancels', async () => {
    const tab: Tab = await openTab(TestBed.inject(ReauthenticationService));
    await tab.reauthentication.continueWithSso();
    expect(attemptCookie()).toBeDefined();

    tab.reauthentication.cancel();

    await expect(tab.result).rejects.toThrow();
    expect(attemptCookie()).toBeUndefined();
  });
});
