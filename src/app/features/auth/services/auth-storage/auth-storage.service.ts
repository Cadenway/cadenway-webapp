import { DOCUMENT } from '@angular/common';
import { inject, Service } from '@angular/core';

import type {
  CreationProof,
  PendingCreation,
} from '../../models/organization-creation/organization-creation.interface';
import {
  creationOutcomesText,
  keptCreationOutcomes,
  keptLostLogosText,
  type LostLogo,
  lostLogosOf,
  readCreationOutcomes,
  type StoredCreationOutcome,
  type UnresolvedCreation,
} from '../../utils/created-organization/created-organization.util';
import {
  currentPendingCreations,
  evictedPendingCreations,
  keptPendingCreations,
  pendingCreationText,
  readCreationProof,
  readPendingCreation,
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
 * `sessionStorage` key prefix of the organization an account created while the session could not
 * move to it, one key per account (`<prefix>:<accountId>`).
 *
 * @type {string}
 */
const CREATED_ORGANIZATION_KEY: string = 'cadenway-created-organization';

/**
 * Constant LOST_LOGO_KEY
 *
 * @description
 * `sessionStorage` key prefix of the organizations an account created whose chosen logo could not
 * be uploaded, one key per account (`<prefix>:<accountId>`) holding one record per creation.
 *
 * @type {string}
 */
const LOST_LOGO_KEY: string = 'cadenway-created-logo-lost';

/**
 * Constant CREATION_OUTCOMES_KEY
 *
 * @description
 * `sessionStorage` key of the creations whose outcome stays unresolved (they may or may not exist,
 * or may exist twice), one record per creation key, each bound to its account and bounded to
 * `CREATION_OUTCOMES_MAX` in the tab.
 *
 * @type {string}
 */
const CREATION_OUTCOMES_KEY: string = 'cadenway-creation-outcomes';

/**
 * Constant OTHER_ACCOUNT_RECORDS_MAX
 *
 * @description
 * How many accounts other than the one being written keep a record of each kind in the tab: the
 * most recent ones (by `createdAt`); unreadable records go first.
 *
 * @type {number}
 */
const OTHER_ACCOUNT_RECORDS_MAX: number = 5;

/**
 * Constant PENDING_CREATION_KEY
 *
 * @description
 * `sessionStorage` key prefix of the keyed organization creations whose outcome is not known yet,
 * one key per entry (`<prefix>:<Idempotency-Key>`), the account named inside the entry: deleting an
 * entry removes its own key, which frees space and never touches another entry.
 *
 * @type {string}
 */
const PENDING_CREATION_KEY: string = 'cadenway-pending-creation';

/**
 * Constant SHARED_PENDING_CREATIONS_KEY
 *
 * @description
 * `sessionStorage` key of the list in which the previous version kept every pending creation; each
 * of its entries moves to its own key when read (see `migratePendingCreations`).
 *
 * @type {string}
 */
const SHARED_PENDING_CREATIONS_KEY: string = 'cadenway-organization-creations';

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
 * the chooser lists it or it expires, a logo lost by a creation, until the person dismisses its
 * notice, and the creations whose outcome stays unresolved, until the person dismisses them. It
 * keeps the keyed organization creations whose outcome is not known yet and the proof
 * of replay protection, until they resolve or their account signs out.
 * Every record of a creation belongs to one account and is read, written and forgotten for that
 * account only; a sign-out never drops a creation that may exist without recording it. Records the
 * previous version kept under one key for every account move to their account's key when read.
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
   * The record of an organization an account created in this tab while the session could not move
   * to it (see `storedCreatedOrganization`), kept so that a reload or a later visit of the chooser
   * still offers it instead of the first organization form.
   *
   * @param {string} accountId - The account.
   * @returns {string | null} The record, or null.
   */
  public createdOrganization(accountId: string): string | null {
    this.migrateUnsuffixed(CREATED_ORGANIZATION_KEY);
    return this.get(accountKey(CREATED_ORGANIZATION_KEY, accountId));
  }

  /**
   * Method keepCreatedOrganization
   *
   * @description
   * Keeps or forgets the record of an account's created organization, leaving the records of other
   * accounts as they are (bounded, see `keepForAccount`).
   *
   * @param {string} accountId - The account.
   * @param {string | null} record - The record, or null to forget it.
   */
  public keepCreatedOrganization(accountId: string, record: string | null): void {
    this.migrateUnsuffixed(CREATED_ORGANIZATION_KEY);
    this.keepForAccount(CREATED_ORGANIZATION_KEY, accountId, record);
  }

  /**
   * Method lostLogos
   *
   * @description
   * The organizations an account created in this tab whose chosen logo could not be uploaded, one
   * notice per creation, oldest first (see `storedLostLogo`), each kept until the person dismisses
   * it on the chooser. A record an earlier version kept alone is read as a list of one.
   *
   * @param {string} accountId - The account.
   * @returns {LostLogo[]} The notices.
   */
  public lostLogos(accountId: string): LostLogo[] {
    this.migrateUnsuffixed(LOST_LOGO_KEY);
    return lostLogosOf(this.get(accountKey(LOST_LOGO_KEY, accountId)), accountId);
  }

  /**
   * Method keepLostLogo
   *
   * @description
   * Keeps or forgets the lost logo notice of one created organization of an account; the notices
   * of its other creations stay as they are (see `keptLostLogosText`), and the records of other
   * accounts are bounded (see `keepForAccount`).
   *
   * @param {string} accountId - The account.
   * @param {string} organizationId - The created organization.
   * @param {string | null} record - Its record (`storedLostLogo`), or null to forget it.
   */
  public keepLostLogo(accountId: string, organizationId: string, record: string | null): void {
    this.migrateUnsuffixed(LOST_LOGO_KEY);
    this.keepForAccount(
      LOST_LOGO_KEY,
      accountId,
      keptLostLogosText(
        this.get(accountKey(LOST_LOGO_KEY, accountId)),
        accountId,
        organizationId,
        record,
      ),
    );
  }

  /**
   * Method creationOutcomes
   *
   * @description
   * The creations of an account whose outcome stays unresolved (see `readCreationOutcomes`), kept
   * until the person dismisses them (or the tab's bound drops the oldest), oldest first.
   *
   * @param {string} accountId - The account.
   * @returns {StoredCreationOutcome[]} Its records.
   */
  public creationOutcomes(accountId: string): StoredCreationOutcome[] {
    return this.allCreationOutcomes().filter(
      (record: StoredCreationOutcome) => record.accountId === accountId,
    );
  }

  /**
   * Method keepCreationOutcome
   *
   * @description
   * Records a creation whose outcome stays unresolved for its account, in place of the record of
   * its key, the tab keeping at most `CREATION_OUTCOMES_MAX` of them. The write is read back.
   *
   * @param {UnresolvedCreation} unresolved - The creation.
   * @returns {boolean} Whether the tab's storage now holds the record.
   */
  public keepCreationOutcome(unresolved: UnresolvedCreation): boolean {
    const record: StoredCreationOutcome = { ...unresolved, createdAt: Date.now() };
    this.set(
      CREATION_OUTCOMES_KEY,
      creationOutcomesText(keptCreationOutcomes(this.allCreationOutcomes(), record)),
    );
    return this.allCreationOutcomes().some(
      (stored: StoredCreationOutcome) =>
        stored.key === record.key &&
        stored.accountId === record.accountId &&
        stored.name === record.name &&
        stored.outcome === record.outcome,
    );
  }

  /**
   * Method forgetCreationOutcome
   *
   * @description
   * Forgets the record of an unresolved creation once the person dismissed it.
   *
   * @param {string} key - The creation's key.
   */
  public forgetCreationOutcome(key: string): void {
    this.set(
      CREATION_OUTCOMES_KEY,
      creationOutcomesText(
        this.allCreationOutcomes().filter((record: StoredCreationOutcome) => record.key !== key),
      ),
    );
  }

  /**
   * Method pendingCreations
   *
   * @description
   * The keyed organization creations of the tab whose outcome is not known yet, at most one per
   * account (`currentPendingCreations`). Entries the previous version kept in one list move to their
   * own keys first. An entry whose key has a durable outcome record is settled: it reads as gone, and
   * its own key is removed (see `storedPendingCreations`), so it is never sent again.
   *
   * @returns {PendingCreation[]} The entries.
   */
  public pendingCreations(): PendingCreation[] {
    return currentPendingCreations(this.storedPendingCreations());
  }

  /**
   * Method keepPendingCreation
   *
   * @description
   * Writes an entry under its own key, read back with every field compared: a storage that is
   * unavailable, full or refused reports that the entry was not kept, since a reload would then
   * lose its key or its pause. No other entry is rewritten. The entries stay bounded
   * (`keptPendingCreations`): entries of other accounts older than 24 hours, or beyond the five
   * most recent, are evicted first, each removed by its own key, and one sent at least once only
   * once an `unknown` outcome is recorded for its account (it stays otherwise). Once the entry is
   * kept, an earlier entry of its account under another key (a key renewed after a refusal) is
   * removed by its own key.
   *
   * @param {PendingCreation} entry - The entry.
   * @returns {boolean} Whether the tab's storage now holds the entry as given.
   */
  public keepPendingCreation(entry: PendingCreation): boolean {
    const stored: PendingCreation[] = this.pendingCreations();
    const kept: PendingCreation[] = keptPendingCreations(stored, entry, Date.now());
    for (const evicted of evictedPendingCreations(stored, kept, entry)) {
      if (this.settled(evicted)) this.forgetPendingCreation(evicted.key);
    }
    const own: string = pendingCreationKey(entry.key);
    this.set(own, pendingCreationText(entry));
    const written: PendingCreation | null = readPendingCreation(this.get(own));
    const expected: PendingCreation | null = readPendingCreation(pendingCreationText(entry));
    if (
      written === null ||
      expected === null ||
      pendingCreationText(written) !== pendingCreationText(expected)
    ) {
      return false;
    }
    for (const superseded of this.storedPendingCreations()) {
      if (superseded.accountId === entry.accountId && superseded.key !== entry.key) {
        this.forgetPendingCreation(superseded.key);
      }
    }
    return true;
  }

  /**
   * Method forgetPendingCreation
   *
   * @description
   * Deletes the entry of a key once its outcome is known or can no longer be learnt: its own key is
   * removed, which frees space and needs no write, and no other entry is touched. An entry still in
   * the previous version's shared list goes with that list, once every other entry of it has moved
   * to its own key. The deletion is read back.
   *
   * @param {string} key - The entry's `Idempotency-Key`.
   * @returns {boolean} Whether the entry is gone.
   */
  public forgetPendingCreation(key: string): boolean {
    this.set(pendingCreationKey(key), null);
    if (this.sharedPendingCreations().some((stored: PendingCreation) => stored.key === key)) {
      this.migratePendingCreations(key);
    }
    return (
      this.get(pendingCreationKey(key)) === null &&
      !this.sharedPendingCreations().some((stored: PendingCreation) => stored.key === key)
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
   * Method settleSignedOutCreations
   *
   * @description
   * What a sign-out leaves of an account's creations: its pending creation never goes silently.
   * One never sent is dropped; one sent at least once may have created its organization, so it is
   * turned into an `unknown` outcome record (read back) before it goes, and stays when that record
   * cannot be kept. Its proof of replay protection goes. Its created organization, lost logo and
   * unresolved outcomes stay, bound to it, so that it is told about them when it signs in again;
   * those of every other account stay for their owner.
   *
   * @param {string} accountId - The account that signed out.
   */
  public settleSignedOutCreations(accountId: string): void {
    const own: PendingCreation | undefined = this.pendingCreations().find(
      (entry: PendingCreation) => entry.accountId === accountId,
    );
    if (own !== undefined && this.settled(own)) this.forgetPendingCreation(own.key);
    if (this.creationProof()?.accountId === accountId) this.set(CREATION_PROOF_KEY, null);
  }

  /**
   * Method settleUnresolvedCreation
   *
   * @description
   * Ends, for the confirmed account, its pending creation that was sent but whose key was never
   * proven honoured: it is never sent again (the creation page would end it the same way without
   * sending it), so its `unknown` outcome is recorded, read back, and only then the entry goes.
   * When the record cannot be kept, the entry stays, and the unresolved creation is still returned,
   * so the chooser warns about it this visit.
   *
   * @param {string} accountId - The confirmed account.
   * @returns {UnresolvedCreation | null} The creation, or null when the account has none.
   */
  public settleUnresolvedCreation(accountId: string): UnresolvedCreation | null {
    const own: PendingCreation | undefined = this.pendingCreations().find(
      (entry: PendingCreation) =>
        entry.accountId === accountId && entry.sendings > 0 && !entry.protectedByReplay,
    );
    if (own === undefined) return null;
    if (this.settled(own)) this.forgetPendingCreation(own.key);
    return { key: own.key, accountId, name: own.body.name, outcome: 'unknown' };
  }

  /**
   * Method forgetUnresolvedCreation
   *
   * @description
   * Forgets an unresolved creation once the person dismissed its notice: the pending entry of its
   * key first, which a notice always ends, then its outcome record. While that entry cannot be
   * removed, the record stays, so the entry stays settled and is never sent again.
   *
   * @param {string} key - The creation's key.
   */
  public forgetUnresolvedCreation(key: string): void {
    if (this.forgetPendingCreation(key)) this.forgetCreationOutcome(key);
  }

  /**
   * Method settled
   *
   * @description
   * Whether a pending entry can go without losing its account's warning: never sent, or its
   * `unknown` outcome recorded and read back.
   *
   * @param {PendingCreation} entry - The entry.
   * @returns {boolean} Whether it can go.
   */
  private settled(entry: PendingCreation): boolean {
    return (
      entry.sendings === 0 ||
      this.keepCreationOutcome({
        key: entry.key,
        accountId: entry.accountId,
        name: entry.body.name,
        outcome: 'unknown',
      })
    );
  }

  /**
   * Method storedPendingCreations
   *
   * @description
   * Every entry the tab keeps, several per account when a superseded one could not be removed:
   * those under their own keys, then those of the previous version's shared list not moved yet. An
   * entry whose key has an outcome record for its account is settled: its own key is removed and it
   * is left out. An unreadable value, or one stored under another entry's key, is removed.
   *
   * @returns {PendingCreation[]} The entries.
   */
  private storedPendingCreations(): PendingCreation[] {
    this.migratePendingCreations(null);
    const outcomes: StoredCreationOutcome[] = this.allCreationOutcomes();
    const resolved: (entry: PendingCreation) => boolean = (entry: PendingCreation): boolean =>
      outcomes.some(
        (record: StoredCreationOutcome) =>
          record.key === entry.key && record.accountId === entry.accountId,
      );
    const entries: PendingCreation[] = [];
    for (const key of this.keys(`${PENDING_CREATION_KEY}:`)) {
      const entry: PendingCreation | null = readPendingCreation(this.get(key));
      if (entry === null || key !== pendingCreationKey(entry.key) || resolved(entry)) {
        this.set(key, null);
      } else {
        entries.push(entry);
      }
    }
    const unmoved: PendingCreation[] = this.sharedPendingCreations().filter(
      (shared: PendingCreation) =>
        !resolved(shared) && !entries.some((own: PendingCreation) => own.key === shared.key),
    );
    return [...entries, ...unmoved];
  }

  /**
   * Method sharedPendingCreations
   *
   * @description
   * The entries of the previous version's shared list still stored.
   *
   * @returns {PendingCreation[]} The entries.
   */
  private sharedPendingCreations(): PendingCreation[] {
    return readPendingCreations(this.get(SHARED_PENDING_CREATIONS_KEY));
  }

  /**
   * Method migratePendingCreations
   *
   * @description
   * Moves each readable entry of the previous version's shared list to its own key, read back; an
   * entry already under its own key keeps that newer copy, and an incomplete one is dropped. The
   * list is removed only once every entry it holds (but `skipped`) has moved; otherwise it stays for
   * the next read, and its entries not moved keep reading from it.
   *
   * @param {string | null} skipped - The key of an entry being deleted, never moved, or null.
   */
  private migratePendingCreations(skipped: string | null): void {
    if (this.get(SHARED_PENDING_CREATIONS_KEY) === null) return;
    const moved: boolean = this.sharedPendingCreations()
      .filter((entry: PendingCreation) => entry.key !== skipped)
      .every((entry: PendingCreation): boolean => {
        const own: string = pendingCreationKey(entry.key);
        if (readPendingCreation(this.get(own)) !== null) return true;
        this.set(own, pendingCreationText(entry));
        return this.get(own) === pendingCreationText(entry);
      });
    if (moved) this.set(SHARED_PENDING_CREATIONS_KEY, null);
  }

  /**
   * Method allCreationOutcomes
   *
   * @description
   * The unresolved creations of every account the tab keeps.
   *
   * @returns {StoredCreationOutcome[]} The records.
   */
  private allCreationOutcomes(): StoredCreationOutcome[] {
    return readCreationOutcomes(this.get(CREATION_OUTCOMES_KEY));
  }

  /**
   * Method keepForAccount
   *
   * @description
   * Writes or removes an account's record of a kind, then bounds the records of the other accounts
   * of that kind: an unreadable record is removed, and only the `OTHER_ACCOUNT_RECORDS_MAX` most
   * recent ones (by their `createdAt`) are kept.
   *
   * @param {string} prefix - The key prefix of the kind.
   * @param {string} accountId - The account.
   * @param {string | null} record - The record, or null to remove it.
   */
  private keepForAccount(prefix: string, accountId: string, record: string | null): void {
    const own: string = accountKey(prefix, accountId);
    this.set(own, record);
    if (record === null) return;
    const others: { readonly key: string; readonly createdAt: number }[] = [];
    for (const key of this.keys(`${prefix}:`)) {
      if (key === own) continue;
      const createdAt: number | null = recordTime(this.get(key));
      if (createdAt === null) this.set(key, null);
      else others.push({ key, createdAt });
    }
    others
      .sort(
        (first: { readonly createdAt: number }, second: { readonly createdAt: number }): number =>
          second.createdAt - first.createdAt,
      )
      .slice(OTHER_ACCOUNT_RECORDS_MAX)
      .forEach((stale: { readonly key: string }): void => {
        this.set(stale.key, null);
      });
  }

  /**
   * Method migrateUnsuffixed
   *
   * @description
   * Moves a record written by the previous version under the unsuffixed key of its kind
   * (`cadenway-created-organization`, `cadenway-created-logo-lost`) to the per-account key its
   * embedded `accountId` names, read back, then removes the old key; a record already kept for
   * that account wins. A record without a valid account id or creation time is dropped. When the
   * move cannot be kept, the old record stays for the next read.
   *
   * @param {string} prefix - The key of the kind, its per-account keys' prefix.
   */
  private migrateUnsuffixed(prefix: string): void {
    const stored: string | null = this.get(prefix);
    if (stored === null) return;
    const accountId: string | null = recordAccount(stored);
    if (accountId !== null && recordTime(stored) !== null) {
      const own: string = accountKey(prefix, accountId);
      if (this.get(own) === null) {
        this.keepForAccount(prefix, accountId, stored);
        if (this.get(own) !== stored) return;
      }
    }
    this.set(prefix, null);
  }

  /**
   * Method keys
   *
   * @description
   * The keys of the tab's storage that start with a prefix, tolerating a refused storage.
   *
   * @param {string} prefix - The prefix.
   * @returns {string[]} The keys.
   */
  private keys(prefix: string): string[] {
    const keys: string[] = [];
    try {
      const storage: Storage | null = this.storage;
      if (storage === null) return keys;
      for (let index: number = 0; index < storage.length; index += 1) {
        const key: string | null = storage.key(index);
        if (key?.startsWith(prefix) === true) keys.push(key);
      }
    } catch {
      return keys;
    }
    return keys;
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

/**
 * Function accountKey
 *
 * @description
 * The storage key of an account's record of a kind.
 *
 * @param {string} prefix - The key prefix of the kind.
 * @param {string} accountId - The account.
 * @returns {string} `<prefix>:<accountId>`.
 */
function accountKey(prefix: string, accountId: string): string {
  return `${prefix}:${accountId}`;
}

/**
 * Function pendingCreationKey
 *
 * @description
 * The storage key of a pending creation.
 *
 * @param {string} key - The entry's `Idempotency-Key`.
 * @returns {string} `<prefix>:<Idempotency-Key>`.
 */
function pendingCreationKey(key: string): string {
  return `${PENDING_CREATION_KEY}:${key}`;
}

/**
 * Function recordAccount
 *
 * @description
 * The `accountId` of a stored record of a creation, or null when the record is unreadable or names
 * no account.
 *
 * @param {string} stored - The stored record.
 * @returns {string | null} The account id, or null.
 */
function recordAccount(stored: string): string | null {
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) return null;
    const accountId: unknown = (value as Record<string, unknown>)['accountId'];
    return typeof accountId === 'string' && accountId !== '' ? accountId : null;
  } catch {
    return null;
  }
}

/**
 * Function recordTime
 *
 * @description
 * The `createdAt` of a stored record of a creation, the latest one for a list of records, or null
 * when the record is unreadable.
 *
 * @param {string | null} stored - The stored record.
 * @returns {number | null} The instant, in milliseconds since the epoch, or null.
 */
function recordTime(stored: string | null): number | null {
  if (stored === null) return null;
  try {
    const value: unknown = JSON.parse(stored);
    const items: readonly unknown[] = Array.isArray(value) ? value : [value];
    const times: number[] = items
      .map((item: unknown): unknown =>
        typeof item === 'object' && item !== null
          ? (item as Record<string, unknown>)['createdAt']
          : null,
      )
      .filter((createdAt: unknown): createdAt is number => typeof createdAt === 'number');
    return times.length === 0 ? null : Math.max(...times);
  } catch {
    return null;
  }
}
