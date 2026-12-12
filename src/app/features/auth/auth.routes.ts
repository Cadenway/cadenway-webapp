import type { Type } from '@angular/core';
import type { Routes } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { provideCwInputOtpLabels } from '@cadenway/ui/components/input-otp';
import { provideCwPasswordStrengthLabels } from '@cadenway/ui/components/password-strength';
import { provideAuthLayoutSlots } from '@layouts/auth-layout/providers';

import { provideCadenwayUiLabels } from '@core/ui-labels';

import { leaveWhenCreationSettled } from './http/guards/creation-pending/creation-pending.guard';
import {
  leaveDesktopWindow,
  matchDesktopSignIn,
  stayInBrowser,
} from './http/guards/desktop-window/desktop-window.guard';
import { openInvitation } from './http/guards/invitation/invitation.guard';
import { requireSession } from './http/guards/session/session.guard';
import {
  withCreationSignOut,
  withLegalLinks,
  withThemeToggle,
} from './providers/auth-layout-slots/auth-layout-slots.provider';
import { AuthFlowStore } from './state/auth-flow/auth-flow.store';
import { OrganizationCreateStore } from './state/organization-create/organization-create.store';

/**
 * Function loadAuthLayout
 *
 * @description
 * Loads the common sign-in frame for the standard and organization creation branches.
 *
 * @returns {Promise<Type<unknown>>} The auth layout component.
 */
async function loadAuthLayout(): Promise<Type<unknown>> {
  return (await import('@layouts/auth-layout')).AuthLayout;
}

/**
 * Constant AUTH_ROUTES
 *
 * @description
 * The public entry screens, mounted at `''` by `APP_ROUTES`. The root route provides the icons,
 * the application-wide brick labels (`provideCadenwayUiLabels`), the English labels of the code
 * and password-strength bricks, and the `AuthFlowStore` the screens share. Two branches load the
 * sign-in frame (`AuthLayout`) and bind its slots, since a child route cannot add to a slot:
 * `organizations/new` binds `Sign out` and the theme button, and provides the
 * `OrganizationCreateStore` its page and `Sign out` share; the other screens bind the theme
 * button. Both bind the footer legal links. A path neither branch matches falls through to the
 * next application route (the workspace under `/:org`). Paths are the ones e-mails and the gateway
 * link to. In a Cadenway Desktop window that signs in through the browser, `/login` matches its
 * desktop variant and the steps that need WebAuthn or an identity provider redirect to it; the
 * `auth/desktop/*` pages confirm a desktop sign-in in the browser and complete it in the window.
 * The join page of an invitation link, `invite/link`, is declared before the e-mail
 * invitations' `invite/:invitationId`, whose id is a UUID that `link` never is.
 *
 * @type {Routes}
 */
export const AUTH_ROUTES: Routes = [
  {
    path: '',
    providers: [
      provideCadenwayIcons(),
      provideCadenwayUiLabels(),
      provideCwInputOtpLabels(() => ({
        ariaLabel: $localize`:@@auth.code.aria-label:One-time code`,
      })),
      provideCwPasswordStrengthLabels(() => ({
        meter: $localize`:@@auth.password.meter:Password strength`,
        levels: [
          $localize`:@@auth.password.level-0:Too short`,
          $localize`:@@auth.password.level-1:Weak`,
          $localize`:@@auth.password.level-2:Fair`,
          $localize`:@@auth.password.level-3:Good`,
          $localize`:@@auth.password.level-4:Excellent`,
        ],
        met: $localize`:@@auth.password.met:: met`,
        unmet: $localize`:@@auth.password.unmet:: not met`,
        minLength: (count: number): string =>
          $localize`:@@auth.password.min-length:${count}:count: characters minimum`,
        mixedCase: $localize`:@@auth.password.mixed-case:Upper and lower case`,
        digit: $localize`:@@auth.password.digit:At least one digit`,
        symbol: $localize`:@@auth.password.symbol:At least one symbol`,
      })),
      AuthFlowStore,
    ],
    children: [
      {
        path: 'organizations/new',
        loadComponent: loadAuthLayout,
        providers: [
          provideAuthLayoutSlots({
            headerActions: [withCreationSignOut(), withThemeToggle()],
            footerLinks: [withLegalLinks()],
          }),
          OrganizationCreateStore,
        ],
        children: [
          {
            path: '',
            title: $localize`:@@auth.organization-create.title:Organizations`,
            canActivate: [requireSession],
            canDeactivate: [leaveWhenCreationSettled],
            loadComponent: async (): Promise<Type<unknown>> =>
              (
                await import('./ui/pages/organization-create-page/organization-create-page.component')
              ).OrganizationCreatePage,
          },
        ],
      },
      {
        path: '',
        loadComponent: loadAuthLayout,
        providers: [
          provideAuthLayoutSlots({
            headerActions: [withThemeToggle()],
            footerLinks: [withLegalLinks()],
          }),
        ],
        children: [
          {
            path: 'login',
            title: $localize`:@@auth.login.title:Sign in`,
            canMatch: [matchDesktopSignIn],
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/desktop-login-page/desktop-login-page.component'))
                .DesktopLoginPage,
          },
          {
            path: 'login',
            title: $localize`:@@auth.login.title:Sign in`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/login-page/login-page.component')).LoginPage,
          },
          {
            path: 'login/sso',
            canActivate: [leaveDesktopWindow],
            title: $localize`:@@auth.sso.title:SSO sign-in`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/sso-page/sso-page.component')).SsoPage,
          },
          {
            path: 'login/code',
            canActivate: [leaveDesktopWindow],
            title: $localize`:@@auth.code-sign-in.title:One-time code`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/code-sign-in-page/code-sign-in-page.component'))
                .CodeSignInPage,
          },
          {
            path: 'login/two-step',
            canActivate: [leaveDesktopWindow],
            title: $localize`:@@auth.two-step.title:Two-step verification`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/two-step-page/two-step-page.component')).TwoStepPage,
          },
          {
            path: 'signup',
            canActivate: [leaveDesktopWindow],
            title: $localize`:@@auth.signup.title:Sign up`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/signup-page/signup-page.component')).SignupPage,
          },
          {
            path: 'signup/verify',
            canActivate: [leaveDesktopWindow],
            title: $localize`:@@auth.signup-verify.title:One-time code`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/signup-verify-page/signup-verify-page.component'))
                .SignupVerifyPage,
          },
          {
            path: 'forgot',
            title: $localize`:@@auth.forgot.title:Forgot password`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/forgot-page/forgot-page.component')).ForgotPage,
          },
          {
            path: 'reset',
            title: $localize`:@@auth.reset.title:New password`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/reset-page/reset-page.component')).ResetPage,
          },
          {
            path: 'logged-out',
            title: $localize`:@@auth.logged-out.route-title:Signed out`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/logged-out-page/logged-out-page.component')).LoggedOutPage,
          },
          {
            path: 'organizations',
            title: $localize`:@@auth.organizations.title:Organizations`,
            canActivate: [requireSession],
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/organizations-page/organizations-page.component'))
                .OrganizationsPage,
          },
          {
            path: 'invite/link',
            title: $localize`:@@auth.join-link.title:Join an organization`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/join-link-page/join-link-page.component')).JoinLinkPage,
          },
          {
            path: 'invite/:invitationId',
            canActivate: [openInvitation],
            children: [],
          },
          {
            path: 'auth/federated/continue',
            title: $localize`:@@auth.federated.title:Signing in`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/federated-continue-page/federated-continue-page.component'))
                .FederatedContinuePage,
          },
          {
            path: 'auth/desktop/sign-in',
            title: $localize`:@@auth.desktop.title:Cadenway Desktop`,
            canActivate: [stayInBrowser, requireSession],
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/desktop-sign-in-page/desktop-sign-in-page.component'))
                .DesktopSignInPage,
          },
          {
            path: 'auth/desktop/approve/continue',
            title: $localize`:@@auth.desktop.title:Cadenway Desktop`,
            canActivate: [stayInBrowser, requireSession],
            loadComponent: async (): Promise<Type<unknown>> =>
              (
                await import('./ui/pages/desktop-approval-continue-page/desktop-approval-continue-page.component')
              ).DesktopApprovalContinuePage,
          },
          {
            path: 'auth/desktop/complete',
            title: $localize`:@@auth.desktop.title:Cadenway Desktop`,
            loadComponent: async (): Promise<Type<unknown>> =>
              (await import('./ui/pages/desktop-complete-page/desktop-complete-page.component'))
                .DesktopCompletePage,
          },
        ],
      },
    ],
  },
];
