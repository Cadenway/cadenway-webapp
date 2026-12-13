import { TestBed } from '@angular/core/testing';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import type { DesktopCapability } from '../../models/desktop-bridge/desktop-capability.type';
import type { DesktopUpdate } from '../../models/desktop-update/desktop-update.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';
import { browserBridge } from '../../utils/desktop-bridge/desktop-bridge.util';
import { DesktopUpdateNotice } from './desktop-update-notice.service';

/**
 * Interface Fakes
 *
 * @description
 * The faked shell and toasts.
 */
interface Fakes {
  // #region Properties
  /**
   * Property ready
   *
   * @description
   * Announces a ready update to the registered listener.
   *
   * @type {(update: DesktopUpdate) => void}
   */
  ready: (update: DesktopUpdate) => void;

  /**
   * Property onUpdateReady
   *
   * @description
   * The faked subscription.
   *
   * @type {Mock}
   */
  onUpdateReady: Mock;

  /**
   * Property stop
   *
   * @description
   * The faked unsubscribe.
   *
   * @type {Mock}
   */
  stop: Mock;

  /**
   * Property restartToUpdate
   *
   * @description
   * The faked restart.
   *
   * @type {Mock}
   */
  restartToUpdate: Mock;

  /**
   * Property show
   *
   * @description
   * The faked toast.
   *
   * @type {Mock}
   */
  show: Mock;

  /**
   * Property dismiss
   *
   * @description
   * The faked toast dismissal.
   *
   * @type {Mock}
   */
  dismiss: Mock;
  // #endregion
}

/**
 * Function setUp
 *
 * @description
 * The notice over a faked shell offering the given capabilities.
 *
 * @param {readonly DesktopCapability[]} capabilities - What the shell offers.
 * @returns {Fakes} The fakes.
 */
function setUp(
  capabilities: readonly DesktopCapability[] = ['update.on-ready', 'update.restart'],
): Fakes {
  const fakes: Fakes = {
    ready: (): void => undefined,
    onUpdateReady: vi.fn(),
    stop: vi.fn(),
    restartToUpdate: vi.fn(() => Promise.resolve()),
    show: vi.fn(() => `toast-${String(fakes.show.mock.calls.length)}`),
    dismiss: vi.fn(),
  };
  fakes.onUpdateReady.mockImplementation((listener: (update: DesktopUpdate) => void) => {
    fakes.ready = listener;
    return fakes.stop;
  });
  const bridge: Partial<DesktopBridge> = {
    isDesktop: true,
    supports: (capability: DesktopCapability): boolean => capabilities.includes(capability),
    onUpdateReady: fakes.onUpdateReady,
    restartToUpdate: fakes.restartToUpdate,
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: DESKTOP_BRIDGE, useValue: bridge },
      { provide: CwToastService, useValue: { show: fakes.show, dismiss: fakes.dismiss } },
    ],
  });
  return fakes;
}

describe('DesktopUpdateNotice', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('listens once and shows the notice with Restart, which restarts the shell', () => {
    const fakes: Fakes = setUp();
    const notice: DesktopUpdateNotice = TestBed.inject(DesktopUpdateNotice);

    notice.listen();
    notice.listen();
    fakes.ready({ version: '1.3.0' });

    expect(fakes.onUpdateReady).toHaveBeenCalledOnce();
    expect(fakes.show).toHaveBeenCalledExactlyOnceWith(
      'Update ready',
      expect.objectContaining({
        description: 'Cadenway Desktop 1.3.0 will be installed at the next restart.',
        duration: Number.POSITIVE_INFINITY,
        closable: true,
        icon: 'phosphorDownloadSimpleBold',
      }),
    );
    const options: { action: { label: string; run: () => void } } = fakes.show.mock
      .calls[0]?.[1] as { action: { label: string; run: () => void } };
    expect(options.action.label).toBe('Restart');
    options.action.run();
    expect(fakes.restartToUpdate).toHaveBeenCalledOnce();
  });

  it('replaces the notice of an earlier version', () => {
    const fakes: Fakes = setUp();
    TestBed.inject(DesktopUpdateNotice).listen();

    fakes.ready({ version: '1.3.0' });
    fakes.ready({ version: '1.4.0' });

    expect(fakes.dismiss).toHaveBeenCalledExactlyOnceWith('toast-1');
    expect(fakes.show).toHaveBeenCalledTimes(2);
  });

  it('offers no Restart when the shell cannot restart', () => {
    const fakes: Fakes = setUp(['update.on-ready']);
    TestBed.inject(DesktopUpdateNotice).listen();

    fakes.ready({ version: '1.3.0' });

    expect(fakes.show.mock.calls[0]?.[1]).not.toHaveProperty('action');
  });

  it('unsubscribes when the application is destroyed', () => {
    const fakes: Fakes = setUp();
    TestBed.inject(DesktopUpdateNotice).listen();

    TestBed.resetTestingModule();

    expect(fakes.stop).toHaveBeenCalledOnce();
  });

  it('does nothing in a browser', () => {
    const show: Mock = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DESKTOP_BRIDGE, useValue: browserBridge(null) },
        { provide: CwToastService, useValue: { show } },
      ],
    });

    TestBed.inject(DesktopUpdateNotice).listen();

    expect(show).not.toHaveBeenCalled();
  });
});
