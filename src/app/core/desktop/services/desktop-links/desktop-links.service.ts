import { DestroyRef, DOCUMENT, inject, Service } from '@angular/core';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';
import { externalUrlOf } from '../../utils/external-url/external-url.util';

/**
 * Constant SVG_NAMESPACE
 *
 * @description
 * The SVG namespace, whose `a` elements are links too.
 *
 * @type {string}
 */
const SVG_NAMESPACE: string = 'http://www.w3.org/2000/svg';

/**
 * Constant XLINK_NAMESPACE
 *
 * @description
 * The XLink namespace of the older `xlink:href` of an SVG link.
 *
 * @type {string}
 */
const XLINK_NAMESPACE: string = 'http://www.w3.org/1999/xlink';

/**
 * Interface LeavingLink
 *
 * @description
 * What decides whether a clicked link leaves the application.
 */
interface LeavingLink {
  // #region Properties
  /**
   * Property href
   *
   * @description
   * The address as written on the link.
   *
   * @type {string}
   * @readonly
   */
  readonly href: string;

  /**
   * Property baseURI
   *
   * @description
   * The base the address resolves against.
   *
   * @type {string}
   * @readonly
   */
  readonly baseURI: string;

  /**
   * Property target
   *
   * @description
   * The link's target, or the document's `<base target>` without one.
   *
   * @type {string}
   * @readonly
   */
  readonly target: string;
  // #endregion
}

/**
 * Service DesktopLinks
 *
 * @description
 * Keeps the desktop window on the application: once `listen()` runs in a shell that offers
 * `shell.open-external`, a main-button `click` or middle-button `auxclick` on a link (HTML or SVG)
 * that leaves the application (another origin, a `_blank` target, its own or the document's
 * `<base target>`, in any case, or `mailto:`) is cancelled and, when the address is allowed
 * (`https:`, `mailto:`), handed to the person's browser through the bridge; any other scheme is
 * blocked, opened nowhere. A right click is left to the context menu. Links within the
 * application are left to the router. In a browser it does nothing. The listener runs in the
 * capture phase, so a handler that stops the event's propagation cannot let a link open inside
 * the window.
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
   * Cancels a primary click (`click`, button 0) or a middle click (`auxclick`, button 1) on a link
   * that leaves the application and opens it in the browser when its address is allowed. A
   * right click (the context menu) is left alone.
   *
   * @param {MouseEvent} event - The click.
   */
  private handle(event: MouseEvent): void {
    if (event.defaultPrevented) return;
    const button: number = event.type === 'auxclick' ? 1 : 0;
    if (event.button !== button) return;
    const link: LeavingLink | null = this.linkOf(event);
    if (link === null) return;
    let url: URL;
    try {
      url = new URL(link.href, link.baseURI);
    } catch {
      return;
    }
    const leaves: boolean =
      url.protocol === 'mailto:' ||
      url.origin !== this.document.location.origin ||
      link.target.toLowerCase() === '_blank';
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
   * The link a click landed in, through shadow roots, when it has an address: an HTML anchor or
   * area, or an SVG `a` (its `href`, or the older `xlink:href`). A link without `target` takes the
   * document's `<base target>`.
   *
   * @param {MouseEvent} event - The click.
   * @returns {LeavingLink | null} The link's address, base and target, or null.
   */
  private linkOf(event: MouseEvent): LeavingLink | null {
    for (const element of event.composedPath()) {
      if (element instanceof HTMLAnchorElement || element instanceof HTMLAreaElement) {
        if (!element.hasAttribute('href')) continue;
        return this.described(element.getAttribute('href') ?? '', element, element.target);
      }
      if (
        element instanceof Element &&
        element.namespaceURI === SVG_NAMESPACE &&
        element.localName === 'a'
      ) {
        // `SVGAElement.href.baseVal` is this attribute's value; reading the attribute also works
        // where `SVGAElement` is not defined.
        const href: string | null =
          element.getAttribute('href') ?? element.getAttributeNS(XLINK_NAMESPACE, 'href');
        if (href === null) continue;
        return this.described(href, element, element.getAttribute('target') ?? '');
      }
    }
    return null;
  }

  /**
   * Method described
   *
   * @description
   * A link's address, the base it resolves against and its effective target.
   *
   * @param {string} href - The address as written.
   * @param {Element} element - The link.
   * @param {string} target - Its own target, possibly empty.
   * @returns {LeavingLink} The description.
   */
  private described(href: string, element: Element, target: string): LeavingLink {
    const base: HTMLBaseElement | null = this.document.querySelector('base[target]');
    return {
      href,
      baseURI: element.baseURI,
      target: target === '' ? (base?.target ?? '') : target,
    };
  }
  // #endregion
}
