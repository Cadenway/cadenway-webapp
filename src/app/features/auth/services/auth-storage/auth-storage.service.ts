import { DOCUMENT } from '@angular/common';
import { inject, Service } from '@angular/core';

import type {
  CreationProof,
  PendingCreation,
} from '../../models/organization-creation/organization-creation.interface';
import {
  keptPendingCreations,
  pendingCreationsText,
  readCreationProof,
  readPendingCreations,
} from '../../utils/pending-creation/pending-creation.util';

/**
 * Constant CHALLENGE_KEY
 *
 * @description
 * `sessionStorage` key of the pending two-step challenge token.
 *
 * @type {string}
 */
const CHALLENGE_KEY: string = 'cadenway-sign-in-challenge';

/**
 * Constant RETURN_KEY
 *
 * @description
 * `sessionStorage` key of the path to open after sign-in.
 *
 * @type {string}
 */
const RETURN_KEY: string = 'cadenway-sign-in-return';

/**
 * Constant LINK_TOKEN_KEY
 *
 * @description
 * `sessionStorage` key of the token of the invitation link being joined.
 *
 * @type {string}
 */
const LINK_TOKEN_KEY: string = 'cadenway-invitation-link-token';

/**
 * Constant CREATED_ORGANIZATION_KEY
 *
 * @description
 * `sessionStorage` key of the organization created while the session could not move to it.
 *
 * @type {string}
 */
const CREATED_ORGANIZATION_KEY: string = 'cadenway-created-organization';

/**
 * Constant LOST_LOGO_KEY
 *
 * @description
 * `sessionStorage` key of the created organization whose chosen logo could not be uploaded.
 *
 * @type {string}
 */
const LOST_LOGO_KEY: string = 'cadenway-created-logo-lost';

/**
 * Constant PENDING_CREATIONS_KEY
 *
 * @description
 * `sessionStorage` key of the keyed organization creations whose outcome is not known yet, at most
 * one per account.
 *
 * @type {string}
 */
const PENDING_CREATIONS_KEY: string = 'cadenway-organization-creations';

/**
 * Constant CREATION_PROOF_KEY
 *
 * @description
 * `sessionStorage` key of the proof of replay protection of organization creations.
 *
 * @type {string}
 */
const CREATION_PROOF_KEY: string = 'cadenway-organization-creation-proof';

/**
 * Service AuthStorageService
 *
 * @description
 * What a sign-in must keep across a reload or a provider redirect, in this tab only
 * (`sessionStorage`, never a URL): the two-step challenge token, as the contract recommends, and
 * the path to open once signed in. Both are cleared when the session opens or the person starts
 * over. It also keeps the organization created while the session could not move to it, until
 * the chooser lists it, it expires or the person signs out, and a logo lost by a creation, until
 * the chooser has said so once. It keeps the keyed organization creations whose outcome is not
 * known yet and the proof of replay protection, until they resolve or the person signs out.
 * Storage the browser refuses leaves nothing behind.
 */
@Service()
export class AuthStorageService {
  // #region Properties
  /**
   * Property storage
   *
   * @description
   * The tab storage, or null when the browser refuses it.
   *
   * @type {Storage | null}
   * @readonly
   */
  private readonly storage: Storage | null = ((): Storage | null => {
    try {
      return inject(DOCUMENT).defaultView?.sessionStorage ?? null;
    } catch {
      return null;
    }
  })();
  // #endregion

  // #region Methods
  /**
   * Method challengeToken
   *
   * @description
   * Reads the pending challenge token.
   *
   * @returns {string | null} The token, or null.
   */
  public challengeToken(): string | null {
    return this.get(CHALLENGE_KEY);
  }

  /**
   * Method keepChallengeToken
   *
   * @description
   * Keeps or clears the pending challenge token.
   *
   * @param {string | null} token - The token, or null to clear it.
   */
  public keepChallengeToken(token: string | null): void {
    this.set(CHALLENGE_KEY, token);
  }

  /**
   * Method returnUrl
   *
   * @description
   * Reads the path to open after sign-in.
   *
   * @returns {string | null} The path, or null.
   */
  public returnUrl(): string | null {
    return this.get(RETURN_KEY);
  }

  /**
   * Method keepReturnUrl
   *
   * @description
   * Keeps or clears the path to open after sign-in.
   *
   * @param {string | null} path - An application path checked by the caller, or null.
   */
  public keepReturnUrl(path: string | null): void {
    this.set(RETURN_KEY, path);
  }

  /**
   * Method invitationLinkToken
   *
   * @description
   * The token of the invitation link the person opened in this tab, kept while they sign in or
   * sign up, so the join page finds it again once `/invite/link` opens without its fragment.
   *
   * @returns {string | null} The token, or null.
   */
  public invitationLinkToken(): string | null {
    return this.get(LINK_TOKEN_KEY);
  }

  /**
   * Method keepInvitationLinkToken
   *
   * @description
   * Keeps or clears the token of the invitation link being joined.
   *
   * @param {string | null} token - The token, or null.
   */
  public keepInvitationLinkToken(token: string | null): void {
    this.set(LINK_TOKEN_KEY, token);
  }

  /**
   * Method createdOrganization
   *
   * @description
   * The record of an organization created in this tab while the session could not move to it
   * (see `storedCreatedOrganization`), kept so that a reload or a later visit of the chooser
   * still offers it instead of the first organization form.
   *
   * @returns {string | null} The record, or null.
   */
  public createdOrganization(): string | null {
    return this.get(CREATED_ORGANIZATION_KEY);
  }

  /**
   * Method keepCreatedOrganization
   *
   * @description
   * Keeps or forgets the record of the created organization; a sign-out forgets it.
   *
   * @param {string | null} record - The record, or null to forget it.
   */
  public keepCreatedOrganization(record: string | null): void {
    this.set(CREATED_ORGANIZATION_KEY, record);
  }

  /**
   * Method lostLogo
   *
   * @description
   * The record of an organization created in this tab whose chosen logo could not be uploaded
   * (see `storedLostLogo`), kept until the chooser has said so once.
   *
   * @returns {string | null} The record, or null.
   */
  public lostLogo(): string | null {
    return this.get(LOST_LOGO_KEY);
  }

  /**
   * Method keepLostLogo
   *
   * @description
   * Keeps or forgets the record of a lost logo; a sign-out forgets it.
   *
   * @param {string | null} record - The record, or null to forget it.
   */
  public keepLostLogo(record: string | null): void {
    this.set(LOST_LOGO_KEY, record);
  }

  /**
   * Method forgetCreatedOrganization
   *
   * @description
   * Forgets what the tab keeps of a creation: its recovery and its lost logo (a sign-out).
   */
  public forgetCreatedOrganization(): void {
    this.set(CREATED_ORGANIZATION_KEY, null);
    this.set(LOST_LOGO_KEY, null);
  }

  /**
   * Method pendingCreations
   *
   * @description
   * The keyed organization creations of the tab whose outcome is not known yet, at most one per
   * account; an unreadable record reads as none.
   *
   * @returns {PendingCreation[]} The entries.
   */
  public pendingCreations(): PendingCreation[] {
    return readPendingCreations(this.get(PENDING_CREATIONS_KEY));
  }

  /**
   * Method keepPendingCreation
   *
   * @description
   * Keeps an entry in place of the one of its account. The record stays bounded
   * (`keptPendingCreations`): entries older than 24 hours are dropped, and at most five entries of
   * other accounts are kept, the most recent. The write is read back: a storage that is
   * unavailable, full or refused reports that the entry was not kept, since a reload would then
   * lose its key.
   *
   * @param {PendingCreation} entry - The entry.
   * @returns {boolean} Whether the tab's storage now holds the entry as given.
   */
  public keepPendingCreation(entry: PendingCreation): boolean {
    this.set(
      PENDING_CREATIONS_KEY,
      pendingCreationsText(keptPendingCreations(this.pendingCreations(), entry, Date.now())),
    );
    const kept: PendingCreation | undefined = this.pendingCreations().find(
      (stored: PendingCreation) => stored.accountId === entry.accountId,
    );
    return kept?.key === entry.key && kept.sendings === entry.sendings;
  }

  /**
   * Method forgetPendingCreation
   *
   * @description
   * Deletes the entry of a key once its outcome is known or can no longer be learnt.
   *
   * @param {string} key - The entry's `Idempotency-Key`.
   */
  public forgetPendingCreation(key: string): void {
    this.set(
      PENDING_CREATIONS_KEY,
      pendingCreationsText(
        this.pendingCreations().filter((stored: PendingCreation) => stored.key !== key),
      ),
    );
  }

  /**
   * Method creationProof
   *
   * @description
   * The proof of replay protection of organization creations, or null.
   *
   * @returns {CreationProof | null} The proof, or null.
   */
  public creationProof(): CreationProof | null {
    return readCreationProof(this.get(CREATION_PROOF_KEY));
  }

  /**
   * Method keepCreationProof
   *
   * @description
   * Keeps the proof of replay protection.
   *
   * @param {CreationProof} proof - The proof.
   */
  public keepCreationProof(proof: CreationProof): void {
    this.set(CREATION_PROOF_KEY, JSON.stringify(proof));
  }

  /**
   * Method forgetPendingCreations
   *
   * @description
   * Forgets every pending creation and the proof (an explicit sign-out): their outcome stays
   * unknown, and the person finds a created organization in their list at the next sign-in.
   */
  public forgetPendingCreations(): void {
    this.set(PENDING_CREATIONS_KEY, null);
    this.set(CREATION_PROOF_KEY, null);
  }

  /**
   * Method get
   *
   * @description
   * Reads a key, tolerating a refused storage.
   *
   * @param {string} key - Storage key.
   * @returns {string | null} The value, or null.
   */
  private get(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Method set
   *
   * @description
   * Writes or removes a key, tolerating a refused storage.
   *
   * @param {string} key - Storage key.
   * @param {string | null} value - The value, or null to remove it.
   */
  private set(key: string, value: string | null): void {
    try {
      if (value === null) this.storage?.removeItem(key);
      else this.storage?.setItem(key, value);
    } catch {
      /* A refused storage keeps nothing across a reload. */
    }
  }
  // #endregion
}
