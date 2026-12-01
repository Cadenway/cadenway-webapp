import {
  computed,
  createEnvironmentInjector,
  EnvironmentInjector,
  ErrorHandler,
  signal,
  type WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ShortcutsService } from '@core/shortcuts';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceUser,
} from '@features/workspace/ports/workspace-context';

import { AccountPreferencesApi } from '../../data-access/services/account-preferences-api/account-preferences-api.service';
import {
  type AccountPreferencesSettings,
  DEFAULT_ACCOUNT_PREFERENCES,
} from '../../models/account-preferences/account-preferences.interface';
import { provideAccountPreferences } from './account-preferences.provider';

/**
 * Constant CAMILLE
 *
 * @description
 * Camille Martin, whose account turned the single-key shortcuts off.
 *
 * @type {WorkspaceUser}
 */
const CAMILLE: WorkspaceUser = {
  id: 'u-camille',
  name: 'Camille Martin',
  firstName: 'Camille',
  displayName: null,
  email: 'camille.martin@ateliernord.fr',
  initials: 'CM',
};

describe('provideAccountPreferences', () => {
  let committed: WritableSignal<WorkspaceUser | null>;
  let read: Mock<(userId: string) => Promise<AccountPreferencesSettings>>;
  let errors: Mock;
  let route: EnvironmentInjector;

  beforeEach(() => {
    committed = signal<WorkspaceUser | null>(null);
    read = vi.fn(() =>
      Promise.resolve({
        preferences: { ...DEFAULT_ACCOUNT_PREFERENCES, singleKeyShortcuts: false },
        version: 7,
      }),
    );
    errors = vi.fn();
    const workspace: Pick<WorkspaceContextPort, 'user'> = {
      user: computed((): WorkspaceUser => {
        const user: WorkspaceUser | null = committed();
        if (user === null) throw new Error('The workspace context is read before it is committed.');
        return user;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AccountPreferencesApi, useValue: { read, write: vi.fn() } },
        {
          provide: CwToastService,
          useValue: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
        },
        { provide: ErrorHandler, useValue: { handleError: errors } },
      ],
    });
    route = createEnvironmentInjector(
      [{ provide: WORKSPACE_CONTEXT, useValue: workspace }, ...provideAccountPreferences()],
      TestBed.inject(EnvironmentInjector),
    );
  });

  afterEach(() => {
    route.destroy();
  });

  it('applies the saved single-key shortcuts once the workspace starts, with no page open', async () => {
    TestBed.tick();
    expect(read).not.toHaveBeenCalled();

    committed.set(CAMILLE);
    TestBed.tick();

    await vi.waitFor(() => {
      TestBed.tick();
      expect(TestBed.inject(ShortcutsService).singleKeyShortcutsEnabled()).toBe(false);
    });
    expect(read).toHaveBeenCalledExactlyOnceWith('u-camille');
    expect(errors).not.toHaveBeenCalled();
  });
});
