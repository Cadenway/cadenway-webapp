import {
  Component,
  computed,
  ElementRef,
  input,
  type InputSignal,
  output,
  type OutputEmitterRef,
  type Signal,
  viewChild,
} from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import { CwButtonGroup } from '@cadenway/ui/components/button-group';
import {
  CwInputGroup,
  CwInputGroupAddon,
  CwInputGroupInput,
} from '@cadenway/ui/components/input-group';
import {
  CwMenu,
  CwMenuItemRadio,
  CwMenuRadioGroup,
  CwMenuTriggerFor,
} from '@cadenway/ui/components/menu';
import { NgIcon } from '@ng-icons/core';

import { takesSingular } from '../../../models/member/plural-form.util';
import type {
  MemberFilterOption,
  MemberPresenceFilter,
  MemberRoleCounts,
  MemberRoleFilter,
} from '../../../models/member/member.interface';

/**
 * Constant ROLE_FILTERS
 *
 * @description
 * Keys of the role choices, in the mockup's order.
 *
 * @type {readonly MemberRoleFilter[]}
 */
const ROLE_FILTERS: readonly MemberRoleFilter[] = ['all', 'admin', 'member', 'guest'];

/**
 * Constant PRESENCE_FILTERS
 *
 * @description
 * Keys of the presence choices, in the mockup's order.
 *
 * @type {readonly MemberPresenceFilter[]}
 */
const PRESENCE_FILTERS: readonly MemberPresenceFilter[] = ['all', 'online', 'offline'];

/**
 * Component MembersToolbar
 *
 * @description
 * The toolbar of the members section, on one row: the search field `Search for a member` (full
 * width on a phone, 256 px from `sm`), then two filter buttons instead of the mockup's two tab bars
 * (`Organisation.dc.html` lines 234-250), and `<n> online` at the end, announced politely. `Role`
 * opens a menu of radio choices (`All`, `Administrators` counting the owner, `Members`, `Guests`)
 * and `Presence` another (`All`, `Online` with a jade dot, `Offline`); each choice shows its count
 * and is named with the spoken count (`Administrators, 2 members`). Picking a choice closes the
 * menu. While a filter is set its button reads `Role: Administrators` and a `Clear the role filter`
 * button follows it, which resets the filter to `all` and gives the focus back to the filter button.
 * On a phone the filters wrap below the search. Presentational: the page owns the filters and
 * passes them in; each change is emitted.
 */
@Component({
  selector: 'cw-members-toolbar',
  imports: [
    CwButton,
    CwButtonGroup,
    CwInputGroup,
    CwInputGroupAddon,
    CwInputGroupInput,
    CwMenu,
    CwMenuItemRadio,
    CwMenuRadioGroup,
    CwMenuTriggerFor,
    NgIcon,
  ],
  host: { class: 'flex flex-wrap items-center gap-2' },
  templateUrl: './members-toolbar.component.html',
})
export class MembersToolbar {
  // #region Properties
  /**
   * Property search
   *
   * @description
   * Text of the search field.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly search: InputSignal<string> = input<string>('');

  /**
   * Property role
   *
   * @description
   * Active role choice.
   *
   * @type {InputSignal<MemberRoleFilter>}
   * @readonly
   */
  public readonly role: InputSignal<MemberRoleFilter> = input<MemberRoleFilter>('all');

  /**
   * Property presence
   *
   * @description
   * Active presence choice.
   *
   * @type {InputSignal<MemberPresenceFilter>}
   * @readonly
   */
  public readonly presence: InputSignal<MemberPresenceFilter> = input<MemberPresenceFilter>('all');

  /**
   * Property counts
   *
   * @description
   * Members by role, whatever the filters; null hides the counts.
   *
   * @type {InputSignal<MemberRoleCounts | null>}
   * @readonly
   */
  public readonly counts: InputSignal<MemberRoleCounts | null> = input<MemberRoleCounts | null>(
    null,
  );

  /**
   * Property onlineCount
   *
   * @description
   * Members online, away or not to be disturbed.
   *
   * @type {InputSignal<number>}
   * @readonly
   */
  public readonly onlineCount: InputSignal<number> = input<number>(0);

  /**
   * Property searchChanged
   *
   * @description
   * Emits the text of the search field on each input.
   *
   * @type {OutputEmitterRef<string>}
   * @readonly
   */
  public readonly searchChanged: OutputEmitterRef<string> = output<string>();

  /**
   * Property roleChanged
   *
   * @description
   * Emits the role choice picked, or `all` when the role filter is cleared.
   *
   * @type {OutputEmitterRef<MemberRoleFilter>}
   * @readonly
   */
  public readonly roleChanged: OutputEmitterRef<MemberRoleFilter> = output<MemberRoleFilter>();

  /**
   * Property presenceChanged
   *
   * @description
   * Emits the presence choice picked, or `all` when the presence filter is cleared.
   *
   * @type {OutputEmitterRef<MemberPresenceFilter>}
   * @readonly
   */
  public readonly presenceChanged: OutputEmitterRef<MemberPresenceFilter> =
    output<MemberPresenceFilter>();

  /**
   * Property everyone
   *
   * @description
   * Members of every role; null without counts.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  protected readonly everyone: Signal<number | null> = computed((): number | null => {
    const counts: MemberRoleCounts | null = this.counts();
    return counts === null ? null : counts.owner + counts.admin + counts.member + counts.guest;
  });

  /**
   * Property roleOptions
   *
   * @description
   * The choices of the role menu; `Administrators` counts the owner.
   *
   * @type {Signal<readonly MemberFilterOption<MemberRoleFilter>[]>}
   * @readonly
   */
  protected readonly roleOptions: Signal<readonly MemberFilterOption<MemberRoleFilter>[]> =
    computed((): readonly MemberFilterOption<MemberRoleFilter>[] => {
      const counts: MemberRoleCounts | null = this.counts();
      const byRole: Readonly<Record<MemberRoleFilter, number | undefined>> = {
        all: this.everyone() ?? undefined,
        admin: counts === null ? undefined : counts.owner + counts.admin,
        member: counts?.member,
        guest: counts?.guest,
      };
      return ROLE_FILTERS.map((value: MemberRoleFilter): MemberFilterOption<MemberRoleFilter> =>
        this.option(value, this.roleLabel(value), byRole[value]),
      );
    });

  /**
   * Property presenceOptions
   *
   * @description
   * The choices of the presence menu.
   *
   * @type {Signal<readonly MemberFilterOption<MemberPresenceFilter>[]>}
   * @readonly
   */
  protected readonly presenceOptions: Signal<readonly MemberFilterOption<MemberPresenceFilter>[]> =
    computed((): readonly MemberFilterOption<MemberPresenceFilter>[] => {
      const everyone: number | null = this.everyone();
      const byPresence: Readonly<Record<MemberPresenceFilter, number | undefined>> = {
        all: everyone ?? undefined,
        online: this.onlineCount(),
        offline: everyone === null ? undefined : Math.max(0, everyone - this.onlineCount()),
      };
      return PRESENCE_FILTERS.map(
        (value: MemberPresenceFilter): MemberFilterOption<MemberPresenceFilter> =>
          this.option(value, this.presenceLabel(value), byPresence[value]),
      );
    });

  /**
   * Property roleTriggerLabel
   *
   * @description
   * Text of the role filter button: `Role`, or `Role: Administrators` while a role is chosen.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly roleTriggerLabel: Signal<string> = computed((): string => {
    const role: MemberRoleFilter = this.role();
    if (role === 'all') return $localize`:@@organization.members.role-trigger:Role`;
    const choice: string = this.roleLabel(role);
    return $localize`:@@organization.members.role-trigger-active:Role: ${choice}:choice:`;
  });

  /**
   * Property presenceTriggerLabel
   *
   * @description
   * Text of the presence filter button: `Presence`, or `Presence: Online` while a presence is
   * chosen.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly presenceTriggerLabel: Signal<string> = computed((): string => {
    const presence: MemberPresenceFilter = this.presence();
    if (presence === 'all') return $localize`:@@organization.members.presence-trigger:Presence`;
    const choice: string = this.presenceLabel(presence);
    return $localize`:@@organization.members.presence-trigger-active:Presence: ${choice}:choice:`;
  });

  /**
   * Property onlineSummary
   *
   * @description
   * `<n> online`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly onlineSummary: Signal<string> = computed(
    (): string =>
      $localize`:@@organization.members.online-summary:${this.onlineCount()}:count: online`,
  );

  /**
   * Property searchField
   *
   * @description
   * The search field, focused after a removal emptied the table.
   *
   * @type {Signal<ElementRef<HTMLInputElement> | undefined>}
   * @readonly
   */
  private readonly searchField: Signal<ElementRef<HTMLInputElement> | undefined> =
    viewChild<ElementRef<HTMLInputElement>>('searchField');

  /**
   * Property roleTrigger
   *
   * @description
   * The `Role` button, focused when its clear button goes away.
   *
   * @type {Signal<ElementRef<HTMLButtonElement> | undefined>}
   * @readonly
   */
  private readonly roleTrigger: Signal<ElementRef<HTMLButtonElement> | undefined> = viewChild<
    string,
    ElementRef<HTMLButtonElement>
  >('roleTrigger', { read: ElementRef });

  /**
   * Property presenceTrigger
   *
   * @description
   * The `Presence` button, focused when its clear button goes away.
   *
   * @type {Signal<ElementRef<HTMLButtonElement> | undefined>}
   * @readonly
   */
  private readonly presenceTrigger: Signal<ElementRef<HTMLButtonElement> | undefined> = viewChild<
    string,
    ElementRef<HTMLButtonElement>
  >('presenceTrigger', { read: ElementRef });
  // #endregion

  // #region Methods
  /**
   * Method focusSearch
   *
   * @description
   * Focuses the search field, after a removal emptied the table.
   */
  public focusSearch(): void {
    this.searchField()?.nativeElement.focus();
  }

  /**
   * Method typed
   *
   * @description
   * Emits the text of the search field.
   *
   * @param {Event} event - Input event of the field.
   */
  protected typed(event: Event): void {
    this.searchChanged.emit((event.target as HTMLInputElement).value);
  }

  /**
   * Method pickRole
   *
   * @description
   * Emits a role choice picked in the menu, ignoring an unknown value.
   *
   * @param {string | undefined} value - Value of the choice.
   */
  protected pickRole(value: string | undefined): void {
    const role: MemberRoleFilter | undefined = ROLE_FILTERS.find(
      (key: MemberRoleFilter): boolean => key === value,
    );
    if (role !== undefined) this.roleChanged.emit(role);
  }

  /**
   * Method pickPresence
   *
   * @description
   * Emits a presence choice picked in the menu, ignoring an unknown value.
   *
   * @param {string | undefined} value - Value of the choice.
   */
  protected pickPresence(value: string | undefined): void {
    const presence: MemberPresenceFilter | undefined = PRESENCE_FILTERS.find(
      (key: MemberPresenceFilter): boolean => key === value,
    );
    if (presence !== undefined) this.presenceChanged.emit(presence);
  }

  /**
   * Method clearRole
   *
   * @description
   * Resets the role filter to `all`; the focus goes to the `Role` button, since the clear button
   * disappears.
   */
  protected clearRole(): void {
    this.roleTrigger()?.nativeElement.focus();
    this.roleChanged.emit('all');
  }

  /**
   * Method clearPresence
   *
   * @description
   * Resets the presence filter to `all`; the focus goes to the `Presence` button, since the clear
   * button disappears.
   */
  protected clearPresence(): void {
    this.presenceTrigger()?.nativeElement.focus();
    this.presenceChanged.emit('all');
  }

  /**
   * Method option
   *
   * @description
   * Builds a menu choice with its spoken name.
   *
   * @param {T} value - Filter value of the choice.
   * @param {string} label - Visible name of the choice.
   * @param {number | undefined} count - Members the choice keeps, undefined while unknown.
   * @returns {MemberFilterOption<T>} The choice.
   */
  private option<T extends string>(
    value: T,
    label: string,
    count: number | undefined,
  ): MemberFilterOption<T> {
    if (count === undefined) return { value, label, count, spoken: label };
    const members: string = takesSingular(count)
      ? $localize`:@@organization.members.tab-count-one:${count}:count: member`
      : $localize`:@@organization.members.tab-count-other:${count}:count: members`;
    return {
      value,
      label,
      count,
      spoken: $localize`:@@organization.members.filter-option:${label}:choice:, ${members}:count:`,
    };
  }

  /**
   * Method roleLabel
   *
   * @description
   * Visible name of a role choice.
   *
   * @param {MemberRoleFilter} role - The choice.
   * @returns {string} Its name.
   */
  private roleLabel(role: MemberRoleFilter): string {
    switch (role) {
      case 'all':
        return $localize`:@@organization.members.filter-all:All`;
      case 'admin':
        return $localize`:@@organization.members.filter-admins:Administrators`;
      case 'member':
        return $localize`:@@organization.members.filter-members:Members`;
      case 'guest':
        return $localize`:@@organization.members.filter-guests:Guests`;
    }
  }

  /**
   * Method presenceLabel
   *
   * @description
   * Visible name of a presence choice.
   *
   * @param {MemberPresenceFilter} presence - The choice.
   * @returns {string} Its name.
   */
  private presenceLabel(presence: MemberPresenceFilter): string {
    switch (presence) {
      case 'all':
        return $localize`:@@organization.members.filter-all:All`;
      case 'online':
        return $localize`:@@organization.members.filter-online:Online`;
      case 'offline':
        return $localize`:@@organization.members.filter-offline:Offline`;
    }
  }
  // #endregion
}
