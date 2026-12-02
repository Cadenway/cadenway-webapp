import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { GoalProgress } from './goal-progress.component';

/**
 * Function render
 *
 * @description
 * Renders the progress of a goal of Atelier Nord at a share of the quarter elapsed.
 *
 * @param {number} percent - Progress of the goal.
 * @param {number} expected - Expected progress at this date.
 * @returns {Promise<HTMLElement>} The rendered element.
 */
async function render(percent: number, expected: number): Promise<HTMLElement> {
  const fixture: ComponentFixture<GoalProgress> = TestBed.createComponent(GoalProgress);
  fixture.componentRef.setInput('health', 'on-track');
  fixture.componentRef.setInput('percent', percent);
  fixture.componentRef.setInput('expected', expected);
  fixture.detectChanges();
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('GoalProgress', () => {
  it('reads the progress and the expected progress its tick draws', async () => {
    const host: HTMLElement = await render(45, 60);
    const bar: HTMLElement | null = host.querySelector('[role="progressbar"]');

    expect(bar?.getAttribute('aria-label')).toBe('Progress');
    expect(bar?.getAttribute('aria-valuenow')).toBe('45');
    expect(bar?.getAttribute('aria-valuetext')).toBe('45%, expected 60%');
    expect(host.querySelector('[data-testid="goal-percent"]')?.textContent.trim()).toBe('45%');
  });
});
