import { Component, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it } from 'vitest';

import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';
import { leaveWhenCreationSettled } from './creation-pending.guard';

/**
 * Component Blank
 *
 * @description
 * An empty routed page.
 */
@Component({ template: '' })
class Blank {}

describe('leaveWhenCreationSettled', () => {
  it('refuses to leave the creation while its request runs, and allows it once settled', async () => {
    const creating: WritableSignal<boolean> = signal(false);
    const signingOut: WritableSignal<boolean> = signal(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'organizations/new',
            providers: [{ provide: OrganizationCreateStore, useValue: { creating, signingOut } }],
            children: [{ path: '', component: Blank, canDeactivate: [leaveWhenCreationSettled] }],
          },
          { path: 'organizations', component: Blank },
        ]),
      ],
    });
    const router: Router = TestBed.inject(Router);
    await router.navigateByUrl('/organizations/new');

    creating.set(true);
    await expect(router.navigateByUrl('/organizations')).resolves.toBe(false);
    expect(router.url).toBe('/organizations/new');

    creating.set(false);
    await expect(router.navigateByUrl('/organizations')).resolves.toBe(true);
    expect(router.url).toBe('/organizations');
  });

  it('refuses to leave the creation while its header sign-out runs, and allows it once settled', async () => {
    const signingOut: WritableSignal<boolean> = signal(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'organizations/new',
            providers: [
              {
                provide: OrganizationCreateStore,
                useValue: { creating: signal(false), signingOut },
              },
            ],
            children: [{ path: '', component: Blank, canDeactivate: [leaveWhenCreationSettled] }],
          },
          { path: 'logged-out', component: Blank },
        ]),
      ],
    });
    const router: Router = TestBed.inject(Router);
    await router.navigateByUrl('/organizations/new');

    await expect(router.navigateByUrl('/logged-out')).resolves.toBe(false);
    expect(router.url).toBe('/organizations/new');

    signingOut.set(false);
    await expect(router.navigateByUrl('/logged-out')).resolves.toBe(true);
  });
});
