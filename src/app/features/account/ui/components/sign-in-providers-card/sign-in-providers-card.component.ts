import { Component, input, type InputSignal, output, type OutputEmitterRef } from '@angular/core';
import {
  CwAlert,
  CwAlertActions,
  CwAlertDescription,
  CwAlertTitle,
} from '@cadenway/ui/components/alert';
import { CwBadge } from '@cadenway/ui/components/badge';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard, CwCardDescription, CwCardHeader } from '@cadenway/ui/components/card';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import type {
  SignInProvider,
  SignInProviderRow,
  SignInProvidersOverview,
} from '../../../models/sign-in-provider/sign-in-provider.interface';
import type { SignInProviderAction } from '../../../state/sign-in-providers/sign-in-providers.store';

/**
 * Interface SignInProvidersNotice
 *
 * @description
 * A notice the card shows above its rows until it is closed: why a link did not happen, or that
 * it could not be confirmed.
 */
export interface SignInProvidersNotice {
  // #region Properties
  /**
   * Property variant
   *
   * @description
   * `destructive` for a refusal, `warning` for an outcome the gateway did not confirm.
   *
   * @type {'destructive' | 'warning'}
   * @readonly
   */
  readonly variant: 'destructive' | 'warning';

  /**
   * Property title
   *
   * @description
   * Its title.
   *
   * @type {string}
   * @readonly
   */
  readonly title: string;

  /**
   * Property description
   *
   * @description
   * Its sentence.
   *
   * @type {string}
   * @readonly
   */
  readonly description: string;
  // #endregion
}

/**
 * Component SignInProvidersCard
 *
 * @description
 * The `Sign-in providers` card of the `Security and sign-in` section (`Compte.dc.html` lines
 * 316-327 and 1632-1640): its lead, then one row per provider with its brand icon and name,
 * `Linked · <account>` (`Linked` when the provider named no account) or `Not linked`, and
 * `Unlink` (destructive) or `Link` (outlined). A link whose provider the deployment no longer
 * configures carries an `Unavailable` badge and offers only `Unlink`. The card's read is a
 * secondary read: skeleton rows while it loads, an inline error with `Retry` when it fails, and
 * `No sign-in provider is available.` for a deployment without providers and an account without
 * links. A `notice` shows above the rows. Rows wrap below 768 px. It only emits: `linkRequested`
 * and `unlinkRequested` with the provider, `retryRequested`, `noticeClosed`.
 */
@Component({
  selector: 'cw-sign-in-providers-card',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwAlertTitle,
    CwBadge,
    CwButton,
    CwCard,
    CwCardDescription,
    CwCardHeader,
    CwSkeleton,
    NgIcon,
  ],
  templateUrl: './sign-in-providers-card.component.html',
})
export class SignInProvidersCard {
  // #region Properties
  /**
   * Property overview
   *
   * @description
   * The card's data, undefined while it is read or after a failed read.
   *
   * @type {InputSignal<SignInProvidersOverview | undefined>}
   * @readonly
   */
  public readonly overview: InputSignal<SignInProvidersOverview | undefined> = input<
    SignInProvidersOverview | undefined
  >();

  /**
   * Property failed
   *
   * @description
   * Whether the card's read failed.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property busy
   *
   * @description
   * The write a row runs, or null.
   *
   * @type {InputSignal<SignInProviderAction | null>}
   * @readonly
   */
  public readonly busy: InputSignal<SignInProviderAction | null> =
    input<SignInProviderAction | null>(null);

  /**
   * Property busyProvider
   *
   * @description
   * The provider whose button spins, or null.
   *
   * @type {InputSignal<SignInProvider | null>}
   * @readonly
   */
  public readonly busyProvider: InputSignal<SignInProvider | null> = input<SignInProvider | null>(
    null,
  );

  /**
   * Property disabled
   *
   * @description
   * Disables every row's button (another write of the section runs).
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly disabled: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property notice
   *
   * @description
   * The notice shown above the rows, or null.
   *
   * @type {InputSignal<SignInProvidersNotice | null>}
   * @readonly
   */
  public readonly notice: InputSignal<SignInProvidersNotice | null> =
    input<SignInProvidersNotice | null>(null);

  /**
   * Property linkRequested
   *
   * @description
   * `Link` was chosen for a provider.
   *
   * @type {OutputEmitterRef<SignInProvider>}
   * @readonly
   */
  public readonly linkRequested: OutputEmitterRef<SignInProvider> = output<SignInProvider>();

  /**
   * Property unlinkRequested
   *
   * @description
   * `Unlink` was chosen for a provider.
   *
   * @type {OutputEmitterRef<SignInProvider>}
   * @readonly
   */
  public readonly unlinkRequested: OutputEmitterRef<SignInProvider> = output<SignInProvider>();

  /**
   * Property retryRequested
   *
   * @description
   * `Retry` was chosen after a failed read.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retryRequested: OutputEmitterRef<void> = output();

  /**
   * Property noticeClosed
   *
   * @description
   * The notice was closed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly noticeClosed: OutputEmitterRef<void> = output();
  // #endregion

  // #region Methods
  /**
   * Method linkLabel
   *
   * @description
   * The accessible name of a row's `Link`, naming its provider.
   *
   * @param {SignInProviderRow} row - The row.
   * @returns {string} The name.
   */
  protected linkLabel(row: SignInProviderRow): string {
    const name: string = row.name;
    return $localize`:@@account.security.provider-link-label:Link ${name}:name:`;
  }

  /**
   * Method unlinkLabel
   *
   * @description
   * The accessible name of a row's `Unlink`, naming its provider.
   *
   * @param {SignInProviderRow} row - The row.
   * @returns {string} The name.
   */
  protected unlinkLabel(row: SignInProviderRow): string {
    const name: string = row.name;
    return $localize`:@@account.security.provider-unlink-label:Unlink ${name}:name:`;
  }

  /**
   * Method spinning
   *
   * @description
   * Whether a row's button spins.
   *
   * @param {SignInProviderRow} row - The row.
   * @returns {boolean} Whether its write runs.
   */
  protected spinning(row: SignInProviderRow): boolean {
    return this.busyProvider() === row.provider && this.busy() !== null;
  }
  // #endregion
}
