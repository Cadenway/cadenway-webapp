import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@cadenway/api-client';
import { of } from 'rxjs';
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
 * Class HubChannel
 *
 * @description
 * A same-origin `BroadcastChannel`: a message posted on one channel reaches every other open
 * channel of the same name, as between the opener and the provider's window.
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
    for (const other of HubChannel.open) {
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

describe('AuthenticationPolicyStore with a confirmation at the company SSO', () => {
  let update: Mock<
    (change: AuthenticationPolicyChange, version: number) => Promise<AuthenticationPolicy>
  >;
  let startSsoReauthentication: Mock;
  let finishSsoReauthentication: Mock;
  let popup: { closed: boolean; close: Mock; location: { href: string } };
  let storageRead: Mock;
  let view: Window;

  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', HubChannel);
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
    const defaultView: Window | null = TestBed.inject(DOCUMENT).defaultView;
    if (defaultView === null) throw new Error('Expected a window.');
    view = defaultView;
    HubChannel.origin = view.location.origin;
    vi.spyOn(view, 'open').mockReturnValue(popup as unknown as Window);
    Object.defineProperty(view, 'sessionStorage', { configurable: true, get: storageRead });
  });

  afterEach(() => {
    Reflect.deleteProperty(view, 'sessionStorage');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  /**
   * Function returnFromProvider
   *
   * @description
   * Plays the continuation page in the provider's window once the gateway returned there: it
   * posts a return on the channel, as `SsoReauthenticationWindows.signalReturn` does.
   */
  function returnFromProvider(): void {
    const page: HubChannel = new HubChannel('cadenway-sso-reauthentication');
    page.postMessage({ type: 'sso-reauthentication-returned' });
    page.close();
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
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve, 50);
    });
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
    expect(reauthentication.prompt()).toBeNull();
  });
});
