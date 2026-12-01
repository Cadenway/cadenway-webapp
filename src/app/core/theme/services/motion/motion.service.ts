import { DOCUMENT } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  Service,
  signal,
  type Signal,
  type WritableSignal,
} from '@angular/core';

/**
 * Constant REDUCED_MOTION_ATTRIBUTE
 *
 * @description
 * Attribute set on `<html>` while the account asks for reduced motion whatever the device's
 * setting. `styles.css` honors it as it honors `prefers-reduced-motion: reduce`: the
 * `motion-reduce:` and `motion-safe:` variants follow it and every animation and transition stops.
 *
 * @type {string}
 */
export const REDUCED_MOTION_ATTRIBUTE: string = 'data-reduced-motion';

/**
 * Service MotionService
 *
 * @description
 * Whether the interface animates. Motion is reduced when the device asks for it
 * (`prefers-reduced-motion: reduce`, followed live) or when the account's `Reduce motion` is on
 * (`setReducedMotion`), which overrides the device: the document then carries
 * `REDUCED_MOTION_ATTRIBUTE`. Turning the account setting off follows the device again. Code that
 * decides in script whether to animate reads `reduced()` rather than the media query.
 */
@Service()
export class MotionService {
  // #region Properties
  /**
   * Property document
   *
   * @description
   * Document whose root carries the override.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);

  /**
   * Property media
   *
   * @description
   * The device's reduced-motion query.
   *
   * @type {MediaQueryList | undefined}
   * @readonly
   */
  private readonly media: MediaQueryList | undefined =
    typeof this.document.defaultView?.matchMedia === 'function'
      ? this.document.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
      : undefined;

  /**
   * Property device
   *
   * @description
   * Whether the device asks for reduced motion.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  private readonly device: WritableSignal<boolean> = signal(this.media?.matches ?? false);

  /**
   * Property account
   *
   * @description
   * Whether the account's `Reduce motion` is on.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  private readonly account: WritableSignal<boolean> = signal(false);

  /**
   * Property reduced
   *
   * @description
   * Whether the interface must not animate: the account's override, else the device's setting.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  public readonly reduced: Signal<boolean> = computed(
    (): boolean => this.account() || this.device(),
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Follows the device's setting while the service lives.
   *
   * @constructor
   */
  public constructor() {
    const media: MediaQueryList | undefined = this.media;
    if (typeof media?.addEventListener !== 'function') return;
    const follow: (event: MediaQueryListEvent) => void = (event: MediaQueryListEvent): void => {
      this.device.set(event.matches);
    };
    media.addEventListener('change', follow);
    inject(DestroyRef).onDestroy((): void => {
      media.removeEventListener('change', follow);
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method setReducedMotion
   *
   * @description
   * Applies the account's `Reduce motion`: on, the interface stops animating whatever the device;
   * off, the device's setting applies again.
   *
   * @param {boolean} enabled - Whether the account asks for reduced motion.
   */
  public setReducedMotion(enabled: boolean): void {
    this.account.set(enabled);
    this.document.documentElement.toggleAttribute(REDUCED_MOTION_ATTRIBUTE, enabled);
  }
  // #endregion
}
