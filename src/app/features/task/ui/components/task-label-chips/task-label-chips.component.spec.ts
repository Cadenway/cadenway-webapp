import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { TaskLabelChips } from './task-label-chips.component';

describe('TaskLabelChips', () => {
  it('shows two labels then `+n` naming the others', async () => {
    const fixture: ComponentFixture<TaskLabelChips> = TestBed.createComponent(TaskLabelChips);
    fixture.componentRef.setInput('labels', ['Front', 'Auth', 'Security', 'Bug']);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;

    expect(host.textContent).toContain('Front');
    expect(host.textContent).toContain('Auth');
    const overflow: HTMLElement | null = host.querySelector('[title="Security, Bug"]');
    expect(overflow?.querySelector('[aria-hidden="true"]')?.textContent).toBe('+2');
    const spoken: string = Array.from(overflow?.childNodes ?? [])
      .filter(
        (node: ChildNode) =>
          !(node instanceof Element && node.getAttribute('aria-hidden') === 'true'),
      )
      .map((node: ChildNode) => node.textContent)
      .join('')
      .trim();
    expect(spoken).toBe('Security, Bug');
  });

  it('shows no counter for two labels or fewer', async () => {
    const fixture: ComponentFixture<TaskLabelChips> = TestBed.createComponent(TaskLabelChips);
    fixture.componentRef.setInput('labels', ['Front']);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('+');
  });
});
