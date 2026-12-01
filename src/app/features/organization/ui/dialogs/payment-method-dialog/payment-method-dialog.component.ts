import {
  Component,
  input,
  type InputSignal,
  model,
  type ModelSignal,
  output,
  type OutputEmitterRef,
} from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogClose,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
} from '@cadenway/ui/components/dialog';
import { NgIcon } from '@ng-icons/core';

/**
 * Component PaymentMethodDialog
 *
 * @description
 * `Change the payment method` of `Organisation.dc.html` lines 724-738: the entry happens on the
 * payment provider's secure page, the current method with the invoice it is charged for, the bank
 * confirmation and the return, then `Change on the secure page`, which opens the Stripe Billing
 * Portal on the change of payment method.
 *
 * Presentational: the button emits `confirmed`; the page opens the portal.
 */
@Component({
  selector: 'cw-payment-method-dialog',
  imports: [
    CwButton,
    CwDialog,
    CwDialogClose,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    NgIcon,
  ],
  templateUrl: './payment-method-dialog.component.html',
})
export class PaymentMethodDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog is open.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property method
   *
   * @description
   * The current method as the plan card shows it (`Visa •••• 4242`), or null without one.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly method: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property charged
   *
   * @description
   * The line under the method (`Current method, charged for the invoice of <date>`), or null.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly charged: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property pending
   *
   * @description
   * Whether the portal is being opened.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property confirmed
   *
   * @description
   * Emitted by `Change on the secure page`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly confirmed: OutputEmitterRef<void> = output();
  // #endregion
}
