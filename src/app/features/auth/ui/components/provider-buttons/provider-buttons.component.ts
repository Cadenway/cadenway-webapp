import {
  Component,
  computed,
  input,
  type InputSignal,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import { NgIcon } from '@ng-icons/core';

import type { FederatedProvider } from '../../../models/session/session.interface';

/**
 * Interface ProviderButton
 *
 * @description
 * A provider button: the provider, its brand name and its svgl icon.
 */
interface ProviderButton {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * The provider.
   *
   * @type {FederatedProvider}
   * @readonly
   */
  readonly id: FederatedProvider;

  /**
   * Property label
   *
   * @description
   * Its brand name, not translated.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;

  /**
   * Property icon
   *
   * @description
   * Its brand icon.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;
  // #endregion
}

/**
 * Constant PROVIDER_BUTTONS
 *
 * @description
 * Providers in mockup order with their brand icon (`Main.dc.html`); brand names are not
 * translated.
 *
 * @type {readonly ProviderButton[]}
 */
const PROVIDER_BUTTONS: readonly ProviderButton[] = [
  { id: 'google', label: 'Google', icon: 'svglGoogle' },
  { id: 'github', label: 'GitHub', icon: 'svglGithubLight' },
  { id: 'microsoft', label: 'Microsoft', icon: 'svglMicrosoft' },
  { id: 'gitlab', label: 'GitLab', icon: 'svglGitlab' },
];

/**
 * Component ProviderButtons
 *
 * @description
 * The two-column grid of social providers of `Main.dc.html` (Google, GitHub, Microsoft,
 * GitLab), limited to the `providers` the deployment configures and always in the mockup's
 * order; it renders nothing for none. It emits the chosen provider; the page starts the
 * redirect. While `busy`, the buttons are disabled.
 */
@Component({
  selector: 'cw-provider-buttons',
  imports: [CwButton, NgIcon],
  template: `
    @if (shown().length > 0) {
      <div class="grid grid-cols-2 gap-2" data-testid="provider-buttons">
        @for (provider of shown(); track provider.id) {
          <button
            cwButton
            type="button"
            variant="outline"
            [disabled]="busy()"
            (click)="selected.emit(provider.id)"
          >
            <ng-icon [name]="provider.icon" aria-hidden="true" />
            <span class="leading-none [text-box:trim-both_cap_alphabetic]">{{
              provider.label
            }}</span>
          </button>
        }
      </div>
    }
  `,
})
export class ProviderButtons {
  // #region Properties
  /**
   * Property providers
   *
   * @description
   * The providers the deployment configures (`listEnabledSignInProviders`).
   *
   * @type {InputSignal<readonly FederatedProvider[]>}
   * @readonly
   */
  public readonly providers: InputSignal<readonly FederatedProvider[]> =
    input.required<readonly FederatedProvider[]>();

  /**
   * Property busy
   *
   * @description
   * Disables the buttons while a sign-in is being prepared.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly busy: InputSignal<boolean> = input(false);

  /**
   * Property selected
   *
   * @description
   * The provider the person chose.
   *
   * @type {OutputEmitterRef<FederatedProvider>}
   * @readonly
   */
  public readonly selected: OutputEmitterRef<FederatedProvider> = output<FederatedProvider>();

  /**
   * Property shown
   *
   * @description
   * The buttons of the configured providers, in the mockup's order.
   *
   * @type {Signal<readonly ProviderButton[]>}
   * @readonly
   */
  protected readonly shown: Signal<readonly ProviderButton[]> = computed(
    (): readonly ProviderButton[] => {
      const enabled: ReadonlySet<FederatedProvider> = new Set(this.providers());
      return PROVIDER_BUTTONS.filter((button: ProviderButton): boolean => enabled.has(button.id));
    },
  );
  // #endregion
}
