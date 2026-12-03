import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import type { PresenceStatus } from '@core/realtime';

import { PresenceDot } from './presence-dot.component';

/**
 * Interface ExpectedDot
 *
 * @description
 * How the mockup draws one presence in the status menu (`App.dc.html`, `USER_STATUSES` and the
 * `Status` submenu near line 110).
 */
interface ExpectedDot {
  // #region Properties
  /**
   * Property status
   *
   * @description
   * The presence.
   *
   * @type {PresenceStatus}
   * @readonly
   */
  readonly status: PresenceStatus;

  /**
   * Property fill
   *
   * @description
   * The filled colour of the dot.
   *
   * @type {string}
   * @readonly
   */
  readonly fill: string;

  /**
   * Property bar
   *
   * @description
   * Whether the dot carries the white `Do not disturb` bar.
   *
   * @type {boolean}
   * @readonly
   */
  readonly bar: boolean;
  // #endregion
}

/**
 * Constant EXPECTED
 *
 * @description
 * Every presence a person can choose, with the mockup's filled dot: no icon and no hollow ring.
 *
 * @type {readonly ExpectedDot[]}
 */
const EXPECTED: readonly ExpectedDot[] = [
  { status: 'online', fill: 'bg-jade', bar: false },
  { status: 'do-not-disturb', fill: 'bg-grenat', bar: true },
  { status: 'away', fill: 'bg-balise', bar: false },
  { status: 'invisible', fill: 'bg-ink-muted/50', bar: false },
];

/**
 * Constant FILLS
 *
 * @description
 * Every fill the dot may use, so a test can check that exactly one applies.
 *
 * @type {readonly string[]}
 */
const FILLS: readonly string[] = EXPECTED.map((expected: ExpectedDot) => expected.fill);

/**
 * Function render
 *
 * @description
 * Renders the dot of a presence.
 *
 * @param {PresenceStatus} status - The presence.
 * @returns {Promise<HTMLElement>} The dot's host.
 */
async function render(status: PresenceStatus): Promise<HTMLElement> {
  const fixture: ComponentFixture<PresenceDot> = TestBed.createComponent(PresenceDot);
  fixture.componentRef.setInput('status', status);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('PresenceDot', () => {
  it.each(EXPECTED)(
    'draws $status as a filled $fill dot, with the bar only for do not disturb',
    async ({ status, fill, bar }: ExpectedDot) => {
      const dot: HTMLElement = await render(status);

      expect(dot.dataset['status']).toBe(status);
      expect(dot.getAttribute('aria-hidden')).toBe('true');
      expect(dot.classList.contains('rounded-full')).toBe(true);
      expect(FILLS.filter((candidate: string) => dot.classList.contains(candidate))).toEqual([
        fill,
      ]);
      expect(dot.classList.contains('border')).toBe(false);
      expect(dot.querySelector('ng-icon, svg')).toBeNull();
      expect(dot.children.length).toBe(bar ? 1 : 0);
    },
  );
});
