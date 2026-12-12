import {
  Component,
  DestroyRef,
  inject,
  type OnInit,
  signal,
  type WritableSignal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwSpinner } from '@cadenway/ui/components/spinner';
import { NgIcon } from '@ng-icons/core';

import { type DesktopBridge, DESKTOP_BRIDGE } from '@core/desktop';

import { AuthFlowStore, type DesktopCompletion } from '../../../state/auth-flow/auth-flow.store';
import {
  DESKTOP_REDEEM_WAIT,
  type DesktopRedeemWait,
} from '../../../state/desktop-handoff/desktop-redeem-wait.token';
import {
  handoffCodeFromFragment,
  isCodeVerifier,
} from '../../../utils/desktop-handoff/desktop-handoff.util';

/**
 * Type DesktopCompleteState
 *
 * @description
 * What the completion page shows: the session opening, an expired or refused code, or a
 * redemption that could not be made.
 *
 * @type {'progress' | 'expired' | 'unavailable'}
 */
type DesktopCompleteState = 'progress' | 'expired' | 'unavailable';

/**
 * Constant COMPLETE_PATH
 *
 * @description
 * The page's path, without the fragment that carried the code.
 *
 * @type {string}
 */
const COMPLETE_PATH: string = '/auth/desktop/complete';

/**
 * Constant MAX_RATE_LIMIT_WAIT_MS
 *
 * @description
 * The longest `Retry-After` the page waits out: a handoff code lives 120 seconds.
 *
 * @type {number}
 */
const MAX_RATE_LIMIT_WAIT_MS: number = 60_000;

/**
 * Constant DEFAULT_RATE_LIMIT_WAIT_MS
 *
 * @description
 * The wait after a `429` without `Retry-After`.
 *
 * @type {number}
 */
const DEFAULT_RATE_LIMIT_WAIT_MS: number = 2_000;

/**
 * Constant MAX_RATE_LIMIT_RESENDS
 *
 * @description
 * How many times a rate-limited redemption is sent again.
 *
 * @type {number}
 */
const MAX_RATE_LIMIT_RESENDS: number = 3;

/**
 * Class DesktopCompletePage
 *
 * @description
 * `/auth/desktop/complete#code=…`, in the Cadenway Desktop window: the shell opens it with the
 * code the browser handed over. The page takes the code from the fragment, removes the fragment
 * from the address and the history before any request, takes the verifier from the shell, and
 * redeems both to open the session. Only an answer given before the code reached
 * identity-service (`429 rate-limit.exceeded`, waited out, or one `403 auth.csrf-rejected`) sends
 * the same code again; any other outcome never does.
 */
@Component({
  selector: 'cw-desktop-complete-page',
  imports: [CwButton, CwCard, CwSpinner, NgIcon, RouterLink],
  templateUrl: './desktop-complete-page.component.html',
})
export class DesktopCompletePage implements OnInit {
  // #region Properties
  /**
   * Property flow
   *
   * @description
   * Sign-in flow, which redeems the code and picks the destination.
   *
   * @type {AuthFlowStore}
   * @readonly
   */
  private readonly flow: AuthFlowStore = inject(AuthFlowStore);

  /**
   * Property bridge
   *
   * @description
   * The desktop port, which holds the verifier.
   *
   * @type {DesktopBridge}
   * @readonly
   */
  private readonly bridge: DesktopBridge = inject(DESKTOP_BRIDGE);

  /**
   * Property route
   *
   * @description
   * The page's route, for the fragment.
   *
   * @type {ActivatedRoute}
   * @readonly
   */
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  /**
   * Property router
   *
   * @description
   * Application router.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property wait
   *
   * @description
   * Waits out a rate limit.
   *
   * @type {DesktopRedeemWait}
   * @readonly
   */
  private readonly wait: DesktopRedeemWait = inject(DESKTOP_REDEEM_WAIT);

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
   * Property state
   *
   * @description
   * What the page shows.
   *
   * @type {WritableSignal<DesktopCompleteState>}
   * @readonly
   */
  protected readonly state: WritableSignal<DesktopCompleteState> = signal('progress');
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Starts the completion.
   */
  public ngOnInit(): void {
    void this.complete();
  }

  /**
   * Method complete
   *
   * @description
   * Reads and hides the code, takes the verifier, then redeems. When the address keeps the code
   * (the navigation that clears it fails or is cancelled), the page shows `expired` and takes and
   * sends nothing.
   */
  private async complete(): Promise<void> {
    const fragment: string | null = this.route.snapshot.fragment;
    const code: string | null = handoffCodeFromFragment(fragment);
    if (fragment !== null) {
      // The code must leave the address before it is redeemed: when the router does not clear it,
      // nothing is taken nor sent.
      const cleared: boolean = await this.router.navigateByUrl(COMPLETE_PATH, { replaceUrl: true });
      if (this.left()) return;
      if (!cleared) {
        this.state.set('expired');
        return;
      }
    }
    if (code === null || !this.bridge.supports('auth.take-verifier')) {
      this.state.set('expired');
      return;
    }
    const verifier: string | null = await this.bridge.takeVerifier();
    if (this.left()) return;
    if (!isCodeVerifier(verifier)) {
      this.state.set('expired');
      return;
    }
    await this.redeem(code, verifier);
  }

  /**
   * Method left
   *
   * @description
   * Whether the page is gone.
   *
   * @returns {boolean} True once destroyed.
   */
  private left(): boolean {
    return this.destroyRef.destroyed;
  }

  /**
   * Method redeem
   *
   * @description
   * Sends the code and the verifier, again only after a rate limit or one cross-site refusal.
   *
   * @param {string} code - The handoff code.
   * @param {string} verifier - The verifier.
   */
  private async redeem(code: string, verifier: string): Promise<void> {
    let rateLimited: number = 0;
    let crossSiteResent: boolean = false;
    for (;;) {
      const result: DesktopCompletion = await this.flow.redeemDesktopHandoff(code, verifier);
      if (this.left()) return;
      switch (result.kind) {
        case 'signed-in':
          await this.router.navigateByUrl(result.destination, { replaceUrl: true });
          return;
        case 'refused':
          this.state.set('expired');
          return;
        case 'rate-limited': {
          const delay: number = result.retryAfterMs ?? DEFAULT_RATE_LIMIT_WAIT_MS;
          if (rateLimited >= MAX_RATE_LIMIT_RESENDS || delay > MAX_RATE_LIMIT_WAIT_MS) {
            this.state.set('unavailable');
            return;
          }
          rateLimited += 1;
          await this.wait(delay);
          if (this.left()) return;
          break;
        }
        case 'cross-site-refused':
          if (crossSiteResent) {
            this.state.set('unavailable');
            return;
          }
          crossSiteResent = true;
          break;
        case 'failed':
          this.state.set('unavailable');
          return;
      }
    }
  }
  // #endregion
}
