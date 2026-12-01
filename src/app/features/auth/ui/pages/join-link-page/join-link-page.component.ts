import { formatDate } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  LOCALE_ID,
  type OnInit,
  type Signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import { initialsOf } from '@shared/initials';

import type { InvitationLinkPreview } from '../../../models/organization/organization.interface';
import type { SignedInAccount } from '../../../models/session/session.interface';
import {
  JOIN_LINK_PATH,
  type JoinLinkFailure,
  JoinLinkStore,
  type JoinLinkStoreInstance,
} from '../../../state/join-link/join-link.store';

/**
 * Interface FailureCopy
 *
 * @description
 * The wording of a link that cannot be joined.
 */
interface FailureCopy {
  // #region Properties
  /**
   * Property title
   *
   * @description
   * The heading.
   *
   * @type {string}
   * @readonly
   */
  readonly title: string;

  /**
   * Property text
   *
   * @description
   * What to do.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property retry
   *
   * @description
   * Whether trying again may help.
   *
   * @type {boolean}
   * @readonly
   */
  readonly retry: boolean;
  // #endregion
}

/**
 * Component JoinLinkPage
 *
 * @description
 * The join page of a reusable invitation link (`/invite/link#token=<token>`), which the mockup
 * does not draw; it follows the chooser's invitation row (`Organisations.dc.html`) and the
 * invitation e-mail's `Join <organization>` (`Emails.dc.html`). On opening, the token is read from
 * the fragment, kept for the tab and removed from the address bar with a replacing navigation to
 * `/invite/link`; it reaches the API in bodies only.
 *
 * It shows the organization of the link (its initials, name, member count and description), the
 * role it grants and the domain it is kept to. Signed out, it offers `Sign in to join` and
 * `Create an account`, which come back here once the session opens. Signed in, it names the
 * account and offers `Join <organization>`; an address outside the link's domain is told before
 * trying. Joining (a member already in it joins as they are) moves the session to the
 * organization and opens it; when the move fails, the chooser opens.
 *
 * A link that does not work, expired, is kept to another domain, or whose organization has no
 * seat left shows why; too many reads from this address and an unavailable gateway offer `Retry`.
 */
@Component({
  selector: 'cw-join-link-page',
  imports: [CwAlert, CwAlertDescription, CwButton, CwCard, CwSkeleton, NgIcon, RouterLink],
  providers: [JoinLinkStore],
  templateUrl: './join-link-page.component.html',
})
export class JoinLinkPage implements OnInit {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * State of the page.
   *
   * @type {JoinLinkStoreInstance}
   * @readonly
   */
  protected readonly store: JoinLinkStoreInstance = inject(JoinLinkStore);

  /**
   * Property route
   *
   * @description
   * The page's route, for its fragment.
   *
   * @type {ActivatedRoute}
   * @readonly
   */
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  /**
   * Property router
   *
   * @description
   * Removes the token from the address bar and opens the organization joined.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property destroyRef
   *
   * @description
   * Tells whether the page is gone, after which a join answered late opens nothing.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property locale
   *
   * @description
   * Locale of the build, for dates.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property preview
   *
   * @description
   * The organization of the link, or null.
   *
   * @type {Signal<InvitationLinkPreview | null>}
   * @readonly
   */
  protected readonly preview: Signal<InvitationLinkPreview | null> = computed(
    (): InvitationLinkPreview | null =>
      this.store.preview.hasValue() ? this.store.preview.value() : null,
  );

  /**
   * Property account
   *
   * @description
   * The signed-in account, null when signed out or not read yet.
   *
   * @type {Signal<SignedInAccount | null>}
   * @readonly
   */
  protected readonly account: Signal<SignedInAccount | null> = computed(
    (): SignedInAccount | null =>
      this.store.account.hasValue() ? (this.store.account.value() ?? null) : null,
  );

  /**
   * Property failure
   *
   * @description
   * The wording of a link that cannot be shown, or null.
   *
   * @type {Signal<FailureCopy | null>}
   * @readonly
   */
  protected readonly failure: Signal<FailureCopy | null> = computed((): FailureCopy | null => {
    const failure: JoinLinkFailure | null = this.store.previewFailure();
    return failure === null ? null : this.copyOf(failure, this.store.expiredAt(), null);
  });

  /**
   * Property joinFailure
   *
   * @description
   * Why the last join failed, worded, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly joinFailure: Signal<string | null> = computed((): string | null => {
    const failure: JoinLinkFailure | null = this.store.joinFailure();
    if (failure === null) return null;
    const copy: FailureCopy = this.copyOf(failure, null, this.store.refusedDomain());
    return `${copy.title}. ${copy.text}`;
  });

  /**
   * Property details
   *
   * @description
   * The member count and the role the link grants.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly details: Signal<string> = computed((): string => {
    const count: number = this.preview()?.memberCount ?? 0;
    const members: string =
      new Intl.PluralRules($localize.locale).select(count) === 'one'
        ? $localize`:@@auth.join-link.member-count-one:${count}:count: member`
        : $localize`:@@auth.join-link.member-count:${count}:count: members`;
    const role: string =
      this.preview()?.role === 'member'
        ? $localize`:@@auth.join-link.role-member:Member`
        : (this.preview()?.role ?? '');
    return $localize`:@@auth.join-link.details:${members}:members: · you join as ${role}:role:`;
  });

  /**
   * Property domainNote
   *
   * @description
   * The domain the link is kept to, worded, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly domainNote: Signal<string | null> = computed((): string | null => {
    const domain: string | null | undefined = this.preview()?.allowedEmailDomain;
    return domain
      ? $localize`:@@auth.join-link.domain:Reserved for @${domain}:domain: addresses.`
      : null;
  });

  /**
   * Property mismatchNote
   *
   * @description
   * The warning of a signed-in address outside the link's domain, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly mismatchNote: Signal<string | null> = computed((): string | null => {
    const domain: string | null | undefined = this.preview()?.allowedEmailDomain;
    const email: string | undefined = this.account()?.email;
    if (!this.store.domainMismatch() || !domain || email === undefined) return null;
    return $localize`:@@auth.join-link.domain-mismatch:You are signed in as ${email}:email:: this link is reserved for @${domain}:domain: addresses.`;
  });

  /**
   * Property joinLabel
   *
   * @description
   * `Join <organization>`, as the invitation e-mail's button.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly joinLabel: Signal<string> = computed((): string => {
    const name: string = this.preview()?.organizationName ?? '';
    return $localize`:@@auth.join-link.join:Join ${name}:organization:`;
  });
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Reads the token from the fragment, then removes it from the address bar.
   */
  public ngOnInit(): void {
    const fragment: string | null = this.route.snapshot.fragment;
    this.store.start(fragment);
    if (fragment !== null && fragment !== '') {
      void this.router.navigateByUrl(JOIN_LINK_PATH, { replaceUrl: true });
    }
  }

  /**
   * Method initials
   *
   * @description
   * The organization's initials.
   *
   * @param {string} name - The organization's name.
   * @returns {string} The initials.
   */
  protected initials(name: string): string {
    return initialsOf(name);
  }

  /**
   * Method signIn
   *
   * @description
   * Opens the sign-in or sign-up screen, which come back here once the session opens: the sign-in
   * screen keeps its `?next=` (and forgets a path kept without it), the sign-up screen the path
   * kept for the tab.
   *
   * @param {'/login' | '/signup'} path - The screen.
   * @returns {Promise<void>} Resolves once navigated.
   */
  protected async signIn(path: '/login' | '/signup'): Promise<void> {
    this.store.keepForSignIn();
    if (path === '/login') {
      await this.router.navigate(['/login'], { queryParams: { next: JOIN_LINK_PATH } });
    } else {
      await this.router.navigateByUrl(path);
    }
  }

  /**
   * Method join
   *
   * @description
   * `Join <organization>`: joins and opens the organization.
   *
   * @returns {Promise<void>} Resolves once settled.
   */
  protected async join(): Promise<void> {
    const path: string | null = await this.store.join();
    if (path !== null && !this.destroyRef.destroyed) await this.router.navigateByUrl(path);
  }

  /**
   * Method copyOf
   *
   * @description
   * The wording of a failure.
   *
   * @param {JoinLinkFailure} failure - The failure.
   * @param {string | null} expiredAt - When an expired link stopped working, if known.
   * @param {string | null} domain - The domain a refused join named, if any.
   * @returns {FailureCopy} The wording.
   */
  private copyOf(
    failure: JoinLinkFailure,
    expiredAt: string | null,
    domain: string | null,
  ): FailureCopy {
    switch (failure) {
      case 'not-found':
        return {
          title: $localize`:@@auth.join-link.not-found:This invitation link no longer works`,
          text: $localize`:@@auth.join-link.not-found-text:Ask an administrator of the organization for a new link.`,
          retry: false,
        };
      case 'expired': {
        if (expiredAt === null) {
          return {
            title: $localize`:@@auth.join-link.expired:This invitation link has expired`,
            text: $localize`:@@auth.join-link.expired-text:Ask an administrator of the organization for a new link.`,
            retry: false,
          };
        }
        const date: string = formatDate(expiredAt, 'mediumDate', this.locale);
        return {
          title: $localize`:@@auth.join-link.expired:This invitation link has expired`,
          text: $localize`:@@auth.join-link.expired-on:It expired on ${date}:date:. Ask an administrator of the organization for a new link.`,
          retry: false,
        };
      }
      case 'domain': {
        const kept: string = domain ?? this.preview()?.allowedEmailDomain ?? '';
        return {
          title: $localize`:@@auth.join-link.domain-refused:This link is not for your address`,
          text: $localize`:@@auth.join-link.domain-refused-text:It is reserved for verified @${kept}:domain: addresses. Sign in with such an address, or ask an administrator for an invitation.`,
          retry: false,
        };
      }
      case 'seats':
        return {
          title: $localize`:@@auth.join-link.seats:The organization has no seat left`,
          text: $localize`:@@auth.join-link.seats-text:Ask an administrator of the organization to add seats, then try again.`,
          retry: false,
        };
      case 'limited':
        return {
          title: $localize`:@@auth.join-link.limited:Too many attempts`,
          text: $localize`:@@auth.join-link.limited-text:Wait a moment, then try again.`,
          retry: true,
        };
      default:
        return {
          title: $localize`:@@auth.join-link.unavailable:The invitation could not be loaded`,
          text: $localize`:@@auth.join-link.unavailable-text:The server did not answer in time. Try again in a moment.`,
          retry: true,
        };
    }
  }
  // #endregion
}
