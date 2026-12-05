import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { SheetSpentCell } from './sheet-spent-cell.component';

describe('SheetSpentCell', () => {
  it('shows the duration as text when the time panel cannot be opened', () => {
    const fixture: ComponentFixture<SheetSpentCell> = TestBed.createComponent(SheetSpentCell);
    fixture.componentRef.setInput('openLabel', null);
    fixture.componentRef.setInput('minutes', 90);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(element.textContent.trim()).toBe('1 h 30');
    expect(element.querySelector('button')).toBeNull();
  });

  it('opens the time panel and keeps retry separate from opening', () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
    const fixture: ComponentFixture<SheetSpentCell> = TestBed.createComponent(SheetSpentCell);
    fixture.componentRef.setInput('openLabel', 'Time spent on CAD-482');
    fixture.componentRef.setInput('retryLabel', 'Retry time for CAD-482');
    fixture.componentRef.setInput('minutes', 90);
    fixture.componentRef.setInput('estimate', 60);
    const opened: Mock<() => void> = vi.fn<() => void>();
    const retried: Mock<() => void> = vi.fn<() => void>();
    fixture.componentInstance.openRequested.subscribe(opened);
    fixture.componentInstance.retried.subscribe(retried);
    fixture.detectChanges();

    const element: HTMLElement = fixture.nativeElement as HTMLElement;
    const time: HTMLButtonElement | null = element.querySelector(
      'button[aria-label="Time spent on CAD-482"]',
    );
    expect(time?.textContent.trim()).toBe('1 h 30');
    time?.click();
    expect(opened).toHaveBeenCalledOnce();
    expect(retried).not.toHaveBeenCalled();

    fixture.componentRef.setInput('failed', true);
    fixture.detectChanges();
    const retry: HTMLButtonElement | null = element.querySelector(
      'button[aria-label="Retry time for CAD-482"]',
    );
    retry?.click();
    expect(retried).toHaveBeenCalledOnce();
    expect(opened).toHaveBeenCalledOnce();
  });
});
