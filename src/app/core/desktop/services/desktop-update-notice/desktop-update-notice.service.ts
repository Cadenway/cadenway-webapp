import { DestroyRef, inject, Service } from '@angular/core';
import { CwToastService } from '@cadenway/ui/components/toast';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import type { DesktopUpdate } from '../../models/desktop-update/desktop-update.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';

/**
 * Service DesktopUpdateNotice
 *
 * @description
 * Tells the person that a new version of Cadenway Desktop is ready (mockup `Bureau.dc.html`,
 * screen `mise à jour`): once `listen()` runs in a shell that offers `update.on-ready`, each ready
 * update shows the toast `Update ready` with `Restart` (`restartToUpdate`, when the shell offers
 * `update.restart`) and the close button, in the toaster of the shell on screen. It stays until
 * the person answers; a newer update replaces it. The listener is registered once for the
 * application and removed when the application is destroyed. In a browser it does nothing.
 */
@Service()
export class DesktopUpdateNotice {
  // #region Properties
  /**
   * Property bridge
   *
   * @description
   * The port to the desktop shell.
   *
   * @type {DesktopBridge}
   * @readonly
   */
  private readonly bridge: DesktopBridge = inject(DESKTOP_BRIDGE);

  /**
   * Property toasts
   *
   * @description
   * The application's toasts.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property destroyRef
   *
   * @description
   * The application's lifetime, which ends the listening.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property listening
   *
   * @description
   * Whether the listener is registered.
   *
   * @type {boolean}
   */
  private listening: boolean = false;

  /**
   * Property shown
   *
   * @description
   * The id of the notice on screen, or null.
   *
   * @type {string | null}
   */
  private shown: string | null = null;
  // #endregion

  // #region Methods
  /**
   * Method listen
   *
   * @description
   * Registers the listener once, when the shell offers `update.on-ready`.
   */
  public listen(): void {
    if (this.listening || !this.bridge.supports('update.on-ready')) return;
    this.listening = true;
    const stop: () => void = this.bridge.onUpdateReady((update: DesktopUpdate): void => {
      this.show(update.version);
    });
    this.destroyRef.onDestroy(stop);
  }

  /**
   * Method show
   *
   * @description
   * Shows the notice of a ready version, in place of an earlier one.
   *
   * @param {string} version - The version that will be installed.
   */
  private show(version: string): void {
    if (this.shown !== null) this.toasts.dismiss(this.shown);
    const restartable: boolean = this.bridge.supports('update.restart');
    this.shown = this.toasts.show($localize`:@@core.desktop.update.title:Update ready`, {
      description: $localize`:@@core.desktop.update.description:Cadenway Desktop ${version}:version: will be installed at the next restart.`,
      icon: 'phosphorDownloadSimpleBold',
      duration: Number.POSITIVE_INFINITY,
      closable: true,
      ...(restartable
        ? {
            action: {
              label: $localize`:@@core.desktop.update.restart:Restart`,
              run: (): void => {
                this.shown = null;
                this.bridge.restartToUpdate().catch((): void => undefined);
              },
            },
          }
        : {}),
    });
  }
  // #endregion
}
