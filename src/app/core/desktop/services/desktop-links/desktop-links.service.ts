import { DestroyRef, DOCUMENT, inject, Service } from '@angular/core';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';
import { externalUrlOf } from '../../utils/external-url/external-url.util';

/**
 * Service DesktopLinks
 *
 * @description
 * Keeps the desktop window on the application: once `listen()` runs in a shell that offers
 * `shell.open-external`, a click (main or middle button) on a link that leaves the application
 * (another origin, `target="_blank"` or `mailto:`) is cancelled and, when the address is allowed
 * (`https:`, `mailto:`), handed to the person's browser through the bridge; any other scheme is
 * blocked, opened nowhere. Links within the application are left to the router. In a browser it
 * does nothing. The listener runs in the capture phase, so a handler that stops the event's
 * propagation cannot let a link open inside the window.
 */
@Service()
export class DesktopLinks {
  // #region Properties
  /**
   * Property document
   *
   * @description
   * The document whose clicks are watched and whose origin is the application's.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);

  /**
   * Property bridge
   *
   * @description
   * The port that opens allowed addresses in the browser.
   *
   * @type {DesktopBridge}
   * @readonly
   */
  private readonly bridge: DesktopBridge = inject(DESKTOP_BRIDGE);

  /**
   * Property destroyRef
   *
   * @description
   * The root injector's lifetime, which removes the listener when the application is destroyed.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property listening
   *
   * @description
   * Whether the listener is installed, so a second `listen()` adds none.
   *
   * @type {boolean}
   */
  private listening: boolean = false;
  // #endregion

  // #region Methods
  /**
   * Method listen
   *
   * @description
   * Installs the document listener once, only in a shell that offers `shell.open-external`.
   */
  public listen(): void {
    if (this.listening || !this.bridge.supports('shell.open-external')) return;
    this.listening = true;
    const handle: (event: MouseEvent) => void = (event: MouseEvent): void => {
      this.handle(event);
    };
    this.document.addEventListener('click', handle, true);
    this.document.addEventListener('auxclick', handle, true);
    this.destroyRef.onDestroy((): void => {
      this.document.removeEventListener('click', handle, true);
      this.document.removeEventListener('auxclick', handle, true);
    });
  }

  /**
   * Method handle
   *
   * @description
   * Cancels a click on a link that leaves the application and opens it in the browser when its
   * address is allowed.
   *
   * @param {MouseEvent} event - The click.
   */
  private handle(event: MouseEvent): void {
    if (event.defaultPrevented) return;
    const link: HTMLAnchorElement | HTMLAreaElement | null = this.linkOf(event);
    if (link === null) return;
    let url: URL;
    try {
      url = new URL(link.href, this.document.baseURI);
    } catch {
      return;
    }
    const leaves: boolean =
      url.protocol === 'mailto:' ||
      url.origin !== this.document.location.origin ||
      link.target === '_blank';
    if (!leaves) return;
    event.preventDefault();
    const allowed: string | null = externalUrlOf(url.href);
    if (allowed === null) return;
    this.bridge.openExternal(allowed).catch((): void => undefined);
  }

  /**
   * Method linkOf
   *
   * @description
   * The link a click landed in, through shadow roots, when it has an address.
   *
   * @param {MouseEvent} event - The click.
   * @returns {HTMLAnchorElement | HTMLAreaElement | null} The link, or null.
   */
  private linkOf(event: MouseEvent): HTMLAnchorElement | HTMLAreaElement | null {
    for (const target of event.composedPath()) {
      if (
        (target instanceof HTMLAnchorElement || target instanceof HTMLAreaElement) &&
        target.hasAttribute('href')
      ) {
        return target;
      }
    }
    return null;
  }
  // #endregion
}
