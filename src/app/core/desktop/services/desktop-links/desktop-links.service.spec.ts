import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';
import { DesktopLinks } from './desktop-links.service';

/**
 * Function setUp
 *
 * @description
 * Installs the listener with a fake bridge that offers `shell.open-external` or not.
 *
 * @param {boolean} offersOpenExternal - Whether the shell offers the capability.
 * @returns {Mock} The bridge's `openExternal`.
 */
function setUp(offersOpenExternal: boolean = true): Mock {
  const openExternal: Mock = vi.fn(() => Promise.resolve());
  const bridge: Partial<DesktopBridge> = {
    isDesktop: true,
    supports: (): boolean => offersOpenExternal,
    openExternal,
  };
  TestBed.configureTestingModule({ providers: [{ provide: DESKTOP_BRIDGE, useValue: bridge }] });
  TestBed.inject(DesktopLinks).listen();
  return openExternal;
}

/**
 * Function clickLink
 *
 * @description
 * Adds a link to the document, clicks the element inside it and removes it. The link itself
 * records whether the capture listener cancelled the click, then cancels it so jsdom never
 * navigates.
 *
 * @param {string} href - The link's address.
 * @param {string} [target] - Its `target`, when any.
 * @returns {boolean} Whether the click's default action was cancelled.
 */
function clickLink(href: string, target?: string): boolean {
  const link: HTMLAnchorElement = document.createElement('a');
  link.setAttribute('href', href);
  if (target !== undefined) link.target = target;
  const label: HTMLSpanElement = document.createElement('span');
  link.append(label);
  document.body.append(link);
  let cancelled: boolean = false;
  link.addEventListener('click', (event: MouseEvent): void => {
    cancelled = event.defaultPrevented;
    event.preventDefault();
  });
  label.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  link.remove();
  return cancelled;
}

describe('DesktopLinks', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('opens a link to another origin in the browser', () => {
    const openExternal: Mock = setUp();

    expect(clickLink('https://cadenway.example/en/legal/terms')).toBe(true);
    expect(openExternal).toHaveBeenCalledWith('https://cadenway.example/en/legal/terms');
  });

  it('opens a mailto link and a same-origin link meant for a new tab in the browser', () => {
    const openExternal: Mock = setUp();

    expect(clickLink('mailto:support@cadenway.example')).toBe(true);
    expect(clickLink(`${location.origin}/en/help`, '_blank')).toBe(true);
    expect(openExternal).toHaveBeenCalledWith('mailto:support@cadenway.example');
  });

  it('leaves links within the application alone', () => {
    const openExternal: Mock = setUp();

    expect(clickLink('/en/login')).toBe(false);
    expect(clickLink(`${location.origin}/en/atelier-nord`)).toBe(false);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('blocks a link that leaves through a refused scheme without opening it', () => {
    const openExternal: Mock = setUp();

    expect(clickLink('http://cadenway.example/')).toBe(true);
    expect(clickLink('cadenway://auth/callback?code=x')).toBe(true);
    expect(clickLink('https://user:pass@cadenway.example/')).toBe(true);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('installs nothing when the shell cannot open addresses', () => {
    const openExternal: Mock = setUp(false);

    expect(clickLink('https://cadenway.example/')).toBe(false);
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('ignores a right click and opens a middle click in the browser', () => {
    const openExternal: Mock = setUp();
    const link: HTMLAnchorElement = document.createElement('a');
    link.setAttribute('href', 'https://cadenway.example/');
    document.body.append(link);
    const right: MouseEvent = new MouseEvent('auxclick', { button: 2, cancelable: true });
    const middle: MouseEvent = new MouseEvent('auxclick', { button: 1, cancelable: true });
    const secondary: MouseEvent = new MouseEvent('click', { button: 2, cancelable: true });

    link.dispatchEvent(right);
    link.dispatchEvent(secondary);
    expect(right.defaultPrevented).toBe(false);
    expect(secondary.defaultPrevented).toBe(false);
    expect(openExternal).not.toHaveBeenCalled();

    link.dispatchEvent(middle);
    link.remove();
    expect(middle.defaultPrevented).toBe(true);
    expect(openExternal).toHaveBeenCalledExactlyOnceWith('https://cadenway.example/');
  });

  it('opens an SVG link to another origin in the browser', () => {
    const openExternal: Mock = setUp();
    const svg: SVGSVGElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const link: SVGElement = document.createElementNS('http://www.w3.org/2000/svg', 'a');
    link.setAttribute('href', 'https://cadenway.example/chart');
    const shape: SVGRectElement = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    link.append(shape);
    svg.append(link);
    document.body.append(svg);
    const event: MouseEvent = new MouseEvent('click', { bubbles: true, cancelable: true });

    shape.dispatchEvent(event);
    svg.remove();

    expect(event.defaultPrevented).toBe(true);
    expect(openExternal).toHaveBeenCalledExactlyOnceWith('https://cadenway.example/chart');
  });

  it('reads a new-tab target in any case, and from the document base', () => {
    const openExternal: Mock = setUp();

    expect(clickLink(`${location.origin}/en/help`, '_BLANK')).toBe(true);
    const base: HTMLBaseElement = document.createElement('base');
    base.target = '_blank';
    document.head.append(base);
    try {
      expect(clickLink(`${location.origin}/en/help`)).toBe(true);
      expect(clickLink(`${location.origin}/en/atelier-nord`, '_self')).toBe(false);
    } finally {
      base.remove();
    }
    // The test page is served over http, which the browser hand-over refuses: cancelled only.
    expect(openExternal).not.toHaveBeenCalled();
  });
});
