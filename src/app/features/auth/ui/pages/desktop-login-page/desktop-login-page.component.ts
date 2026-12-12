import {
  Component,
  DestroyRef,
  inject,
  input,
  type InputSignal,
  type OnInit,
  signal,
  type WritableSignal,
} from '@angular/core';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwSpinner } from '@cadenway/ui/components/spinner';
import { NgIcon } from '@ng-icons/core';

import { type DesktopBridge, DESKTOP_BRIDGE, type DesktopSignInStart } from '@core/desktop';
import { AppLinkService } from '@core/routing';

import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import {
  confirmationCodeOf,
  desktopSignInPath,
  isCodeChallenge,
  isHandoffState,
} from '../../../utils/desktop-handoff/desktop-handoff.util';

/**
 * Interface DesktopSignInWait
 *
 * @description
 * A sign-in started in the browser: the code to compare and the page to open again.
 */
interface DesktopSignInWait {
  // #region Properties
  /**
   * Property confirmationCode
   *
   * @description
   * The code the browser page must show.
   *
   * @type {string}
   * @readonly
   */
  readonly confirmationCode: string;

  /**
   * Property url
   *
   * @description
   * The browser page's address.
   *
   * @type {string}
   * @readonly
   */
  readonly url: string;
  // #endregion
}

/**
 * Type DesktopLoginFailure
 *
 * @description
 * Why the sign-in could not start: the shell refused to start it, or the browser did not open.
 *
 * @type {'start' | 'browser'}
 */
type DesktopLoginFailure = 'start' | 'browser';

/**
 * Class DesktopLoginPage
 *
 * @description
 * `/login` in a Cadenway Desktop window that signs in through the browser. The window's webview
 * has no WebAuthn and never shows an identity provider: the shell starts a sign-in (challenge and
 * state), the page opens the browser page that confirms it and shows the confirmation code to
 * compare while it waits. The shell opens `/auth/desktop/complete` once the browser hands the
 * code over. Account creation opens in the browser too.
 */
@Component({
  selector: 'cw-desktop-login-page',
  imports: [CwAlert, CwAlertDescription, CwButton, CwCard, CwSpinner, NgIcon],
  templateUrl: './desktop-login-page.component.html',
})
export class DesktopLoginPage implements OnInit {
  // #region Properties
  /**
   * Property next
   *
   * @description
   * The `?next=` path to open once the desktop window is signed in, checked by the flow store.
   *
   * @type {InputSignal<string | undefined>}
   * @readonly
   */
  public readonly next: InputSignal<string | undefined> = input<string | undefined>();

  /**
   * Property flow
   *
   * @description
   * Sign-in flow, which keeps the return path the completion page opens.
   *
   * @type {AuthFlowStore}
   * @readonly
   */
  private readonly flow: AuthFlowStore = inject(AuthFlowStore);

  /**
   * Property bridge
   *
   * @description
   * The desktop port.
   *
   * @type {DesktopBridge}
   * @readonly
   */
  private readonly bridge: DesktopBridge = inject(DESKTOP_BRIDGE);

  /**
   * Property links
   *
   * @description
   * Builds the absolute addresses the browser opens.
   *
   * @type {AppLinkService}
   * @readonly
   */
  private readonly links: AppLinkService = inject(AppLinkService);

  /**
   * Property destroyRef
   *
   * @description
   * The page's lifetime.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property waiting
   *
   * @description
   * The sign-in waiting for the browser, or null while idle.
   *
   * @type {WritableSignal<DesktopSignInWait | null>}
   * @readonly
   */
  protected readonly waiting: WritableSignal<DesktopSignInWait | null> = signal(null);

  /**
   * Property starting
   *
   * @description
   * Whether a sign-in is being started.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly starting: WritableSignal<boolean> = signal(false);

  /**
   * Property failure
   *
   * @description
   * Why the last action failed, or null.
   *
   * @type {WritableSignal<DesktopLoginFailure | null>}
   * @readonly
   */
  protected readonly failure: WritableSignal<DesktopLoginFailure | null> = signal(null);
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Keeps the `?next=` path for after sign-in, or forgets an older one, as the browser's sign-in
   * screen does: the completion page opens it once the window's session is open.
   */
  public ngOnInit(): void {
    this.flow.setReturnUrl(this.next());
  }

  /**
   * Method start
   *
   * @description
   * Asks the shell for a sign-in, then opens its browser page.
   */
  protected async start(): Promise<void> {
    if (this.starting()) return;
    this.starting.set(true);
    this.failure.set(null);
    let started: DesktopSignInWait;
    try {
      const { codeChallenge, state }: DesktopSignInStart = await this.bridge.beginSignIn();
      if (!isCodeChallenge(codeChallenge) || !isHandoffState(state)) {
        throw new Error('The desktop shell started a malformed sign-in.');
      }
      started = {
        confirmationCode: await confirmationCodeOf(codeChallenge),
        url: this.links.absolute(desktopSignInPath(codeChallenge, state)),
      };
    } catch {
      if (!this.destroyRef.destroyed) {
        this.starting.set(false);
        this.failure.set('start');
      }
      return;
    }
    if (this.destroyRef.destroyed) return;
    this.starting.set(false);
    this.waiting.set(started);
    await this.open(started.url);
  }

  /**
   * Method reopen
   *
   * @description
   * Opens the browser page of the waiting sign-in again.
   */
  protected async reopen(): Promise<void> {
    const started: DesktopSignInWait | null = this.waiting();
    if (started !== null) await this.open(started.url);
  }

  /**
   * Method cancel
   *
   * @description
   * Stops waiting and invalidates the pending attempt: a new `beginSignIn()`, whose answer is
   * discarded, replaces the shell's verifier and state, so a browser that finishes the cancelled
   * sign-in late hands over a state the shell no longer knows. A refusal changes nothing more.
   */
  protected cancel(): void {
    this.waiting.set(null);
    this.failure.set(null);
    void this.bridge.beginSignIn().catch((): void => undefined);
  }

  /**
   * Method createAccount
   *
   * @description
   * Opens account creation in the browser.
   */
  protected async createAccount(): Promise<void> {
    this.failure.set(null);
    await this.open(this.links.absolute('/signup'));
  }

  /**
   * Method open
   *
   * @description
   * Opens an address in the person's browser.
   *
   * @param {string} url - The address.
   */
  private async open(url: string): Promise<void> {
    try {
      await this.bridge.openExternal(url);
    } catch {
      if (!this.destroyRef.destroyed) this.failure.set('browser');
    }
  }
  // #endregion
}
