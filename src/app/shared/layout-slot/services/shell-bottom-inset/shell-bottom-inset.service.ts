import { computed, Service, signal, type Signal, type WritableSignal } from '@angular/core';

/**
 * Service ShellBottomInset
 *
 * @description
 * Tells the shell how much of the bottom-right corner a floating panel of a shell overlay holds
 * (the `Getting started` checklist), so the shell lifts its toasts above it instead of drawing
 * them over it. Each panel claims, under a stable id, the distance in CSS pixels from the bottom
 * of the viewport to its top edge, and releases it when it leaves; `occupied` is the largest
 * claim, 0 without one. It holds no user or organization data.
 */
@Service()
export class ShellBottomInset {
  // #region Properties
  /**
   * Property claims
   *
   * @description
   * The height each panel claims, by id.
   *
   * @type {WritableSignal<ReadonlyMap<string, number>>}
   * @readonly
   */
  private readonly claims: WritableSignal<ReadonlyMap<string, number>> = signal<
    ReadonlyMap<string, number>
  >(new Map<string, number>());

  /**
   * Property occupied
   *
   * @description
   * Distance in CSS pixels from the bottom of the viewport to the top of the highest panel that
   * claims the corner; 0 when none does.
   *
   * @type {Signal<number>}
   * @readonly
   */
  public readonly occupied: Signal<number> = computed((): number =>
    Math.max(0, ...this.claims().values()),
  );
  // #endregion

  // #region Methods
  /**
   * Method claim
   *
   * @description
   * Records the height a panel holds from the bottom of the viewport; a height that is not a
   * positive finite number releases the claim.
   *
   * @param {string} id - Stable id of the panel.
   * @param {number} height - Distance in CSS pixels from the bottom of the viewport to its top.
   */
  public claim(id: string, height: number): void {
    if (!Number.isFinite(height) || height <= 0) {
      this.release(id);
      return;
    }
    const rounded: number = Math.ceil(height);
    if (this.claims().get(id) === rounded) return;
    this.claims.update((claims: ReadonlyMap<string, number>): ReadonlyMap<string, number> =>
      new Map<string, number>(claims).set(id, rounded),
    );
  }

  /**
   * Method release
   *
   * @description
   * Forgets a panel's claim; releasing an id without a claim does nothing.
   *
   * @param {string} id - Stable id of the panel.
   */
  public release(id: string): void {
    if (!this.claims().has(id)) return;
    this.claims.update((claims: ReadonlyMap<string, number>): ReadonlyMap<string, number> => {
      const next: Map<string, number> = new Map<string, number>(claims);
      next.delete(id);
      return next;
    });
  }
  // #endregion
}
