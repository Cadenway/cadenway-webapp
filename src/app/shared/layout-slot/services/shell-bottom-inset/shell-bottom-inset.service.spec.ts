import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ShellBottomInset } from './shell-bottom-inset.service';

describe('ShellBottomInset', () => {
  it('holds the highest claim, rounded up, and nothing once every panel released it', () => {
    const inset: ShellBottomInset = TestBed.inject(ShellBottomInset);
    expect(inset.occupied()).toBe(0);

    inset.claim('checklist', 120.2);
    inset.claim('other', 80);
    expect(inset.occupied()).toBe(121);

    inset.release('checklist');
    expect(inset.occupied()).toBe(80);
    inset.release('missing');
    expect(inset.occupied()).toBe(80);
  });

  it('treats a claim that is not a positive finite height as a release', () => {
    const inset: ShellBottomInset = TestBed.inject(ShellBottomInset);
    inset.claim('checklist', 96);

    inset.claim('checklist', 0);
    expect(inset.occupied()).toBe(0);
    inset.claim('checklist', Number.NaN);
    expect(inset.occupied()).toBe(0);
  });
});
