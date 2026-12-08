import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { AuthApi } from '../../data-access/services/auth-api/auth-api.service';
import { SignOut } from './sign-out.service';

describe('SignOut', () => {
  let signOut: Mock<() => Promise<void>>;
  let navigateByUrl: Mock<(url: string) => Promise<boolean>>;

  beforeEach(() => {
    signOut = vi.fn(() => Promise.resolve());
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthApi, useValue: { signOut } },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
  });

  it('closes the session, forgets the recent tasks, then opens the signed-out screen', async () => {
    localStorage.setItem('cadenway-recent-tasks:u1:o1', '[]');
    localStorage.setItem('cadenway-remembered-accounts', '[]');

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(true);

    expect(localStorage.getItem('cadenway-recent-tasks:u1:o1')).toBeNull();
    expect(localStorage.getItem('cadenway-remembered-accounts')).toBe('[]');
    localStorage.clear();

    expect(signOut).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledWith('/logged-out?reason=signed-out', {
      replaceUrl: true,
    });
  });

  it('forgets the organization the tab kept as created but not opened, and its lost logo', async () => {
    sessionStorage.setItem('cadenway-created-organization', '{}');
    sessionStorage.setItem('cadenway-created-logo-lost', '{}');
    sessionStorage.setItem('cadenway-sign-in-return', '/atelier-nord');

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(true);

    expect(sessionStorage.getItem('cadenway-created-organization')).toBeNull();
    expect(sessionStorage.getItem('cadenway-created-logo-lost')).toBeNull();
    expect(sessionStorage.getItem('cadenway-sign-in-return')).toBe('/atelier-nord');
    sessionStorage.clear();
  });

  it('forgets the pending keyed creations and the proof of replay protection', async () => {
    sessionStorage.setItem('cadenway-organization-creations', '[]');
    sessionStorage.setItem('cadenway-organization-creation-proof', '{}');

    await TestBed.inject(SignOut).leaveLocally();

    expect(sessionStorage.getItem('cadenway-organization-creations')).toBeNull();
    expect(sessionStorage.getItem('cadenway-organization-creation-proof')).toBeNull();
    sessionStorage.clear();
  });

  it('stays on the page when the gateway refuses', async () => {
    signOut.mockRejectedValueOnce(new Error('unavailable'));
    localStorage.setItem('cadenway-recent-tasks:u1:o1', '[]');
    sessionStorage.setItem('cadenway-created-organization', '{}');

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(false);
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(localStorage.getItem('cadenway-recent-tasks:u1:o1')).toBe('[]');
    expect(sessionStorage.getItem('cadenway-created-organization')).toBe('{}');
    localStorage.clear();
    sessionStorage.clear();
  });

  it('leaves locally without asking the gateway: forgets the recent tasks and opens the signed-out screen', async () => {
    localStorage.setItem('cadenway-recent-tasks:u1:o1', '[]');
    localStorage.setItem('cadenway-remembered-accounts', '[]');
    sessionStorage.setItem('cadenway-created-organization', '{}');

    await TestBed.inject(SignOut).leaveLocally();

    expect(sessionStorage.getItem('cadenway-created-organization')).toBeNull();
    expect(localStorage.getItem('cadenway-recent-tasks:u1:o1')).toBeNull();
    expect(localStorage.getItem('cadenway-remembered-accounts')).toBe('[]');
    localStorage.clear();
    expect(signOut).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/logged-out?reason=signed-out', {
      replaceUrl: true,
    });
  });
});
