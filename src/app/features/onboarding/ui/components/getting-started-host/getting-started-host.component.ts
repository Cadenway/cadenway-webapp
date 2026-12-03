import { BreakpointObserver, type BreakpointState } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  type Signal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ShellBottomInset } from '@shared/layout-slot';
import { map } from 'rxjs';

import { GettingStartedStore } from '../../../state/getting-started/getting-started.store';
import { OnboardingInviteDialog } from '../../dialogs/onboarding-invite-dialog/onboarding-invite-dialog.component';
import { GettingStartedPanel } from '../getting-started-panel/getting-started-panel.component';

/**
 * Constant PHONE_QUERY
 *
 * @description
 * Media query of the widths below Tailwind's `md` breakpoint (768 px), where the shell shows its
 * bottom tab bar.
 *
 * @type {string}
 */
const PHONE_QUERY: string = '(max-width: 767.98px)';

/**
 * Component GettingStartedHost
 *
 * @description
 * Host of the `Getting started` checklist in the application shell's `overlays` slot (order 40),
 * acting as its page: it provides `GettingStartedStore`, which asks the route's `OnboardingStore`
 * to load. The panel floats over the shell once the assistant provisioned the first space, while
 * the checklist is not dismissed and the assistant does not cover the shell; nothing renders while
 * the progress is unread or when its read failed. The panel loads in its own chunk; the small
 * invite dialog does not, so a chunk that fails to load can never leave its `ShellOverlay` held.
 * After `Hide “Getting started”`, the focus moves to the page's `main` landmark rather than
 * falling back to the document body with the removed panel.
 *
 * Below 768 px the panel shows its header alone above the tab bar, whatever the saved
 * presentation, so it never covers half the screen; its toggle opens and closes the list for this
 * visit only, without saving the presentation the wider screens use. While the panel shows, the
 * host claims the corner it holds through `ShellBottomInset`, so the shell lifts its toasts above
 * it, and releases the claim once the panel is gone.
 */
@Component({
  selector: 'cw-getting-started-host',
  imports: [GettingStartedPanel, OnboardingInviteDialog],
  providers: [GettingStartedStore],
  host: { 'data-testid': 'getting-started-host' },
  template: `
    @if (store.visible()) {
      @defer (on immediate) {
        <cw-getting-started-panel
          [items]="store.items()"
          [expanded]="expanded()"
          (toggled)="toggle()"
          (insetChanged)="bottomInset.claim(insetId, $event)"
          (dismissed)="hide()"
          (picked)="store.start($event)"
        />
      }
    }
    <cw-onboarding-invite-dialog
      [open]="store.inviteOpen()"
      (openChange)="store.setInviteOpen($event)"
      [pending]="store.inviting()"
      [kept]="store.inviteKept()"
      (submitted)="store.invite($event)"
    />
  `,
})
export class GettingStartedHost {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The checklist's state.
   *
   * @type {GettingStartedStore}
   * @readonly
   */
  protected readonly store: GettingStartedStore = inject(GettingStartedStore);

  /**
   * Property bottomInset
   *
   * @description
   * The shell's record of the bottom-right corner the panel holds.
   *
   * @type {ShellBottomInset}
   * @readonly
   */
  protected readonly bottomInset: ShellBottomInset = inject(ShellBottomInset);

  /**
   * Property insetId
   *
   * @description
   * Id of the panel's claim on the corner.
   *
   * @type {string}
   * @readonly
   */
  protected readonly insetId: string = 'getting-started';

  /**
   * Property phone
   *
   * @description
   * Whether the viewport is narrower than 768 px, where the tab bar replaces the rail.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  private readonly phone: Signal<boolean> = toSignal(
    inject(BreakpointObserver)
      .observe(PHONE_QUERY)
      .pipe(map((state: BreakpointState): boolean => state.matches)),
    { initialValue: false },
  );

  /**
   * Property phoneExpanded
   *
   * @description
   * Whether the person opened the list below 768 px during this visit; never saved.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  private readonly phoneExpanded: WritableSignal<boolean> = signal(false);

  /**
   * Property expanded
   *
   * @description
   * Whether the panel shows its list: the saved presentation from 768 px, the visit's own choice
   * below, collapsed at first.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly expanded: Signal<boolean> = computed((): boolean =>
    this.phone() ? this.phoneExpanded() : this.store.expanded(),
  );

  /**
   * Property document
   *
   * @description
   * The document, to find the `main` landmark.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);

  /**
   * Property injector
   *
   * @description
   * Injector of the host, to move the focus once the panel is gone.
   *
   * @type {Injector}
   * @readonly
   */
  private readonly injector: Injector = inject(Injector);
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Releases the panel's claim on the corner whenever the panel does not show, and when the host
   * is destroyed.
   *
   * @constructor
   */
  public constructor() {
    effect((): void => {
      if (this.store.visible()) return;
      untracked((): void => {
        this.bottomInset.release(this.insetId);
      });
    });
    inject(DestroyRef).onDestroy((): void => {
      this.bottomInset.release(this.insetId);
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method toggle
   *
   * @description
   * Opens or closes the list: for this visit only below 768 px, through the store (which saves the
   * presentation) from 768 px.
   */
  protected toggle(): void {
    if (this.phone()) {
      this.phoneExpanded.update((expanded: boolean): boolean => !expanded);
      return;
    }
    void this.store.toggle();
  }

  /**
   * Method hide
   *
   * @description
   * Dismisses the checklist, then moves the focus to the `main` landmark, made focusable by script
   * only (`tabindex="-1"`) when it is not already, once the panel has left.
   */
  protected hide(): void {
    void this.store.dismiss();
    afterNextRender(
      (): void => {
        const main: HTMLElement | null = this.document.querySelector<HTMLElement>('main');
        if (main === null) return;
        if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
        main.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
  // #endregion
}
