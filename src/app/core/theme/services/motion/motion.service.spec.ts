import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { MotionService, REDUCED_MOTION_ATTRIBUTE } from './motion.service';

describe('MotionService', () => {
  let device: { matches: boolean; addEventListener: Mock; removeEventListener: Mock };

  beforeEach(() => {
    device = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => device),
    );
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute(REDUCED_MOTION_ATTRIBUTE);
  });

  it('reduces motion for the account whatever the device, marking the document', () => {
    const motion: MotionService = TestBed.inject(MotionService);
    expect(motion.reduced()).toBe(false);

    motion.setReducedMotion(true);

    expect(motion.reduced()).toBe(true);
    expect(document.documentElement.hasAttribute(REDUCED_MOTION_ATTRIBUTE)).toBe(true);
  });

  it('follows the device again once the account turns it off', () => {
    const motion: MotionService = TestBed.inject(MotionService);
    motion.setReducedMotion(true);

    motion.setReducedMotion(false);

    expect(motion.reduced()).toBe(false);
    expect(document.documentElement.hasAttribute(REDUCED_MOTION_ATTRIBUTE)).toBe(false);
    const listener: (event: MediaQueryListEvent) => void = device.addEventListener.mock
      .calls[0]?.[1] as (event: MediaQueryListEvent) => void;
    listener({ matches: true } as MediaQueryListEvent);
    expect(motion.reduced()).toBe(true);
  });
});
