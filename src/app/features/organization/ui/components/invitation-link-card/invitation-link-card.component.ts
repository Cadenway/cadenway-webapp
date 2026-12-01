import { formatDate } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  type InputSignal,
  LOCALE_ID,
  output,
  type OutputEmitterRef,
  type Signal,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCheckbox } from '@cadenway/ui/components/checkbox';
import {
  CwInputGroup,
  CwInputGroupAddon,
  CwInputGroupButton,
  CwInputGroupInput,
} from '@cadenway/ui/components/input-group';
import { CwSelect, CwSelectOption } from '@cadenway/ui/components/select';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwSwitch } from '@cadenway/ui/components/switch';
import { NgIcon } from '@ng-icons/core';

import { injectAccountDatePattern } from '@features/account/ports/account-preferences';

import type {
  InvitationLinkSettings,
  InvitationLinkValidity,
  OrganizationInvitationLink,
} from '../../../models/invitation-link/invitation-link.interface';
import type { InvitationLinkAction } from '../../../state/invitation-link/invitation-link.store';

/**
 * Function validityLength
 *
 * @description
 * How long a link works, worded (`7 days`, `1 day`).
 *
 * @param {number} days - The days.
 * @returns {string} The wording.
 */
export function validityLength(days: number): string {
  return days === 1
    ? $localize`:@@organization.members.link-one-day:1 day`
    : $localize`:@@organization.members.link-days:${days}:count: days`;
}

/**
 * Function linkSummary
 *
 * @description
 * The mockup's hint of the link (`Restricted to @ateliernord.fr addresses, Member role, valid for
 * 7 days.`), or its wording for anybody holding the link.
 *
 * @param {number} days - How many days it works.
 * @param {string | null} domain - The domain it is kept to, or null.
 * @returns {string} The hint.
 */
export function linkSummary(days: number, domain: string | null): string {
  const length: string = validityLength(days);
  return domain === null
    ? $localize`:@@organization.members.link-hint-anyone:Anyone with the link, Member role, valid for ${length}:length:.`
    : $localize`:@@organization.members.link-hint:Restricted to @${domain}:domain: addresses, Member role, valid for ${length}:length:.`;
}

/**
 * Interface ValidityOption
 *
 * @description
 * One option of `Valid for`.
 */
interface ValidityOption {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The days.
   *
   * @type {InvitationLinkValidity}
   * @readonly
   */
  readonly value: InvitationLinkValidity;

  /**
   * Property label
   *
   * @description
   * The wording.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Component InvitationLinkCard
 *
 * @description
 * The `Invitation link` card of the Members section (`Organisation.dc.html` lines 300-316), for
 * the owner and administrators. Its switch turns the link on with the settings chosen below it
 * (`enabled`) or off (`disabled`); its hint states the settings of the link, or of the one to
 * create. While on it shows the link, read-only, with `Copy` (`copied`) and `Regenerate`
 * (`regenerated`), `Copy` disabled while a regeneration or a disabling runs, or while a change of
 * unknown outcome is not settled (`unsettled`, with a note), since the token shown may be about
 * to stop working; while a change is unsettled the switch and `Regenerate` are disabled too (one
 * uncertain change at a time), and once it is `unconfirmed` a notice, whether the link is shown
 * or not, offers `Reload` (`reloaded`) and `Try again` (`triedAgain`); an expired link says when it expired and that `Regenerate` makes it work
 * again. While off it offers `Valid for` (1, 7 or 30 days, 7 by default) and, when the person's
 * address has a domain, `Only addresses @<domain>` (checked by default, as the contract has the
 * application propose that domain); the role is `Member`, the only one a link grants. While the
 * link is read it shows a skeleton line; a failed read shows an inline error with `Retry`
 * (`retried`). Every control is disabled while a write runs, the one sent showing its spinner. The
 * switch shows the state being sent, so a refused write flips it back.
 */
@Component({
  selector: 'cw-invitation-link-card',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwCheckbox,
    CwInputGroup,
    CwInputGroupAddon,
    CwInputGroupButton,
    CwInputGroupInput,
    CwSelect,
    CwSelectOption,
    CwSkeleton,
    CwSwitch,
    NgIcon,
  ],
  templateUrl: './invitation-link-card.component.html',
})
export class InvitationLinkCard {
  // #region Properties
  /**
   * Property link
   *
   * @description
   * The link, null while off or unknown.
   *
   * @type {InputSignal<OrganizationInvitationLink | null>}
   * @readonly
   */
  public readonly link: InputSignal<OrganizationInvitationLink | null> =
    input.required<OrganizationInvitationLink | null>();

  /**
   * Property url
   *
   * @description
   * The address of the link to show and copy, null while off.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly url: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property loading
   *
   * @description
   * Whether the link is being read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly loading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property failed
   *
   * @description
   * Whether the read failed.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property pending
   *
   * @description
   * The write under way, or null.
   *
   * @type {InputSignal<InvitationLinkAction | null>}
   * @readonly
   */
  public readonly pending: InputSignal<InvitationLinkAction | null> =
    input<InvitationLinkAction | null>(null);

  /**
   * Property unsettled
   *
   * @description
   * Whether a change of the link has an unknown outcome: the link shown may be about to stop
   * working, so `Copy` is disabled and a note says why until the change is settled.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly unsettled: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property unconfirmed
   *
   * @description
   * Whether the reads after a change of unknown outcome could not confirm it: a notice says so
   * with `Reload` (`reloaded`), and `Copy` stays disabled.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly unconfirmed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property reloading
   *
   * @description
   * Whether `Reload` is reading the link.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly reloading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property reloaded
   *
   * @description
   * Emits when `Reload` of an unconfirmed change is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly reloaded: OutputEmitterRef<void> = output();

  /**
   * Property repeatable
   *
   * @description
   * Whether the unconfirmed change can be repeated (`Try again`).
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly repeatable: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property triedAgain
   *
   * @description
   * Emits when `Try again` of an unconfirmed change is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly triedAgain: OutputEmitterRef<void> = output();

  /**
   * Property domain
   *
   * @description
   * The domain of the person's address, proposed to keep the link to; null when none.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly domain: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property enabled
   *
   * @description
   * Emits the settings to turn the link on with.
   *
   * @type {OutputEmitterRef<InvitationLinkSettings>}
   * @readonly
   */
  public readonly enabled: OutputEmitterRef<InvitationLinkSettings> =
    output<InvitationLinkSettings>();

  /**
   * Property disabled
   *
   * @description
   * Emits when the switch turns the link off.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly disabled: OutputEmitterRef<void> = output();

  /**
   * Property regenerated
   *
   * @description
   * Emits when `Regenerate` is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly regenerated: OutputEmitterRef<void> = output();

  /**
   * Property copied
   *
   * @description
   * Emits when `Copy` is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly copied: OutputEmitterRef<void> = output();

  /**
   * Property retried
   *
   * @description
   * Emits when `Retry` of a failed read is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property validity
   *
   * @description
   * The days chosen for the link to create.
   *
   * @type {WritableSignal<InvitationLinkValidity>}
   * @readonly
   */
  protected readonly validity: WritableSignal<InvitationLinkValidity> =
    signal<InvitationLinkValidity>(7);

  /**
   * Property restricted
   *
   * @description
   * Whether the link to create is kept to the person's domain.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly restricted: WritableSignal<boolean> = signal<boolean>(true);

  /**
   * Property validities
   *
   * @description
   * The options of `Valid for`.
   *
   * @type {readonly ValidityOption[]}
   * @readonly
   */
  protected readonly validities: readonly ValidityOption[] = [1, 7, 30].map(
    (days: number): ValidityOption => ({
      value: days as InvitationLinkValidity,
      label: validityLength(days),
    }),
  );

  /**
   * Property on
   *
   * @description
   * What the switch shows: the state being sent while a write runs, else whether a link exists.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly on: Signal<boolean> = computed((): boolean => {
    switch (this.pending()) {
      case 'create':
        return true;
      case 'disable':
        return false;
      default:
        return this.link() !== null;
    }
  });

  /**
   * Property hint
   *
   * @description
   * The settings of the link shown, or of the one to create.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly hint: Signal<string> = computed((): string => {
    const link: OrganizationInvitationLink | null = this.link();
    return link === null
      ? linkSummary(this.validity(), this.chosenDomain())
      : linkSummary(link.validityDays, link.allowedEmailDomain);
  });

  /**
   * Property restrictLabel
   *
   * @description
   * The label of the domain checkbox.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly restrictLabel: Signal<string> = computed((): string => {
    const domain: string = this.domain() ?? '';
    return $localize`:@@organization.members.link-restrict:Only addresses @${domain}:domain:`;
  });

  /**
   * Property expiredText
   *
   * @description
   * The notice of an expired link, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly expiredText: Signal<string | null> = computed((): string | null => {
    const link: OrganizationInvitationLink | null = this.link();
    if (!link?.expired) return null;
    const date: string = formatDate(link.expiresAt, this.datePattern(), this.locale);
    return $localize`:@@organization.members.link-expired:Expired on ${date}:date:. Regenerate it to make it work again.`;
  });

  /**
   * Property locale
   *
   * @description
   * Locale of the build, for the expiry date.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property datePattern
   *
   * @description
   * The account's date format.
   *
   * @type {Signal<string>}
   * @readonly
   */
  private readonly datePattern: Signal<string> = injectAccountDatePattern('mediumDate');

  /**
   * Property switchControl
   *
   * @description
   * The switch, whose own state is put back to the link's after a click: the write in progress,
   * once the page shows it, moves it, so a write refused before the next render never leaves it
   * showing a state the link does not have.
   *
   * @type {Signal<CwSwitch | undefined>}
   * @readonly
   */
  private readonly switchControl: Signal<CwSwitch | undefined> = viewChild(CwSwitch);
  // #endregion

  // #region Methods
  /**
   * Method toggle
   *
   * @description
   * Turns the link on with the settings chosen, or off.
   *
   * @param {boolean} checked - The switch's new state.
   */
  protected toggle(checked: boolean): void {
    if (checked) {
      this.enabled.emit({
        validityDays: this.validity(),
        allowedEmailDomain: this.chosenDomain(),
      });
    } else {
      this.disabled.emit();
    }
    this.switchControl()?.checked.set(this.on());
  }

  /**
   * Method pickValidity
   *
   * @description
   * Keeps the days chosen.
   *
   * @param {InvitationLinkValidity | null} days - The option.
   */
  protected pickValidity(days: InvitationLinkValidity | null): void {
    if (days !== null) this.validity.set(days);
  }

  /**
   * Method chosenDomain
   *
   * @description
   * The domain the link to create is kept to, or null.
   *
   * @returns {string | null} The domain.
   */
  private chosenDomain(): string | null {
    const domain: string | null = this.domain();
    return domain !== null && this.restricted() ? domain : null;
  }
  // #endregion
}
