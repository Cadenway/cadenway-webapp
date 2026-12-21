import {
  DestroyRef,
  DOCUMENT,
  type EnvironmentProviders,
  inject,
  provideAppInitializer,
} from '@angular/core';

/**
 * Constant CANDIDATES
 *
 * @description
 * Include responsive utilities and menu labels with conditional truncation.
 *
 * @type {string}
 */
const CANDIDATES: string = '[class*="truncate"], [class*="text-ellipsis"], [class*="line-clamp-"]';

/**
 * Function clippedLabel
 *
 * @description
 * Resolve nested labels from the inside out. Only an active CSS rule can clip the
 * text. A scrolling container or a hidden responsive label is not a tooltip trigger.
 *
 * @param {Element} target - Element under the pointer.
 * @returns {HTMLElement | null} The clipped label, if any.
 */
function clippedLabel(target: Element): HTMLElement | null {
  let label: Element | null = target.closest(CANDIDATES);
  while (label instanceof HTMLElement) {
    if (label.clientWidth && label.clientHeight) {
      const style: CSSStyleDeclaration = getComputedStyle(label);
      if (
        (style.textOverflow === 'ellipsis' &&
          style.overflowX === 'hidden' &&
          label.scrollWidth > label.clientWidth) ||
        (Number.parseInt(style.webkitLineClamp, 10) > 0 && label.scrollHeight > label.clientHeight)
      )
        return label;
    }
    label = label.parentElement?.closest(CANDIDATES) ?? null;
  }
  return null;
}

/**
 * Function provideTruncatedTextTitles
 *
 * @description
 * Let the browser show the complete rendered label on hover, including in portalled
 * menus. Measure only the hovered label. Release the temporary title on exit so
 * virtual rows and later visits after a resize always read the current content.
 * Skips fields, explicit tooltip hosts and DS bricks that show their own tooltip
 * (cwBreadcrumbPage), so a clipped label never gets two.
 *
 * @returns {EnvironmentProviders} Application-wide pointer listeners.
 */
export function provideTruncatedTextTitles(): EnvironmentProviders {
  return provideAppInitializer(() => {
    const document: Document = inject(DOCUMENT);
    let active: HTMLElement | null = null;
    let title: string = '';

    const clear: () => void = (): void => {
      if (active?.title === title) active.removeAttribute('title');
      active = null;
      title = '';
    };

    const enter: (event: PointerEvent) => void = (event: PointerEvent): void => {
      const target: EventTarget | null = event.target;
      if (event.pointerType === 'touch' || !(target instanceof Element)) return;
      if (active?.contains(target)) return;
      clear();
      if (
        target.closest(
          'input, textarea, [contenteditable], [cwBreadcrumbPage], [data-custom-tooltip], [role="tooltip"]',
        )
      )
        return;
      const label: HTMLElement | null = clippedLabel(target);
      if (!label || label.hasAttribute('title')) return;
      const text: string = label.innerText.trim();
      if (!text) return;
      active = label;
      title = text;
      label.title = text;
    };

    const leave: (event: PointerEvent) => void = (event: PointerEvent): void => {
      if (event.relatedTarget instanceof Node && active?.contains(event.relatedTarget)) return;
      clear();
    };

    document.addEventListener('pointerover', enter, true);
    document.addEventListener('pointerout', leave, true);
    inject(DestroyRef).onDestroy(() => {
      clear();
      document.removeEventListener('pointerover', enter, true);
      document.removeEventListener('pointerout', leave, true);
    });
  });
}
