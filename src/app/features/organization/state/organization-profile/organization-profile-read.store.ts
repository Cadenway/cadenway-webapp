import {
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  resource,
  type ResourceLoaderParams,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
import { signalStore, withProps } from '@ngrx/signals';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { OrganizationProfile } from '../../models/organization/organization-profile.interface';

/**
 * Interface OrganizationProfileReadStoreInstance
 *
 * @description
 * Shares the confirmed organization and its image between the settings shell and profile page.
 */
interface OrganizationProfileReadStoreInstance {
  // #region Properties
  /**
   * Property organization
   *
   * @description
   * Current profile. The profile page sets the response of a successful save or reread here.
   *
   * @type {ResourceRef<OrganizationProfile | undefined>}
   * @readonly
   */
  readonly organization: ResourceRef<OrganizationProfile | undefined>;

  /**
   * Property logo
   *
   * @description
   * Logo image for the ID in the confirmed profile. A new ID cancels the previous read.
   *
   * @type {ResourceRef<Blob | undefined>}
   * @readonly
   */
  readonly logo: ResourceRef<Blob | undefined>;

  /**
   * Property logoUrl
   *
   * @description
   * The shared image URL, or null until the current organization's logo is available.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly logoUrl: Signal<string | null>;
  // #endregion
}

/**
 * Constant OrganizationProfileReadStore
 *
 * @description
 * The profile and logo reads for the current workspace, owned by its route so settings slots and
 * pages reuse each request. Keeping the same logo ID avoids downloading the image again. The
 * shared object URL is revoked when the displayed image changes or the workspace is destroyed.
 *
 * @type {Type<OrganizationProfileReadStoreInstance>}
 */
export const OrganizationProfileReadStore: Type<OrganizationProfileReadStoreInstance> = signalStore(
  withProps(() => {
    const api: OrganizationApi = inject(OrganizationApi);
    const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
    const organization: ResourceRef<OrganizationProfile | undefined> = resource({
      params: (): string => workspace.organization().id,
      loader: (): Promise<OrganizationProfile> => api.current(),
    });
    const logoKey: Signal<string | undefined> = computed((): string | undefined => {
      if (!organization.hasValue()) return undefined;
      const { id, logoId }: OrganizationProfile = organization.value();
      return id === workspace.organization().id && logoId !== null ? `${id}:${logoId}` : undefined;
    });
    const logo: ResourceRef<Blob | undefined> = resource<Blob, string | undefined>({
      params: logoKey,
      loader: async ({ abortSignal }: ResourceLoaderParams<string | undefined>): Promise<Blob> => {
        const image: Blob = await api.logo(abortSignal);
        abortSignal.throwIfAborted();
        return image;
      },
    });
    const image: Signal<Blob | null> = computed((): Blob | null =>
      logoKey() !== undefined && logo.hasValue() ? logo.value() : null,
    );

    let shownUrl: string | null = null;
    const logoUrl: Signal<string | null> = linkedSignal<Blob | null, string | null>({
      source: image,
      computation: (next: Blob | null): string | null => {
        if (shownUrl !== null) URL.revokeObjectURL(shownUrl);
        shownUrl = next === null ? null : URL.createObjectURL(next);
        return shownUrl;
      },
    });
    inject(DestroyRef).onDestroy((): void => {
      if (shownUrl !== null) URL.revokeObjectURL(shownUrl);
      shownUrl = null;
    });

    return { organization, logo, logoUrl };
  }),
);
