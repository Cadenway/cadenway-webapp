import type {
  OnboardingDirectoryMember,
  OnboardingImportPair,
  OnboardingImportPerson,
} from '../../models/onboarding-import/onboarding-import.interface';

/**
 * Function proposeMemberPairs
 *
 * @description
 * Proposes a member for each source person of an import, as the contract asks of the web
 * application (`ImportSourceMember`): the member with the same e-mail address first (the
 * person's `email`, else a `value` that is an address, compared without regard to case), then the
 * only member whose name equals the person's `displayName` (else its `value`) exactly, once
 * trimmed. A name two members share pairs no one. A person without a pair stays unassigned
 * (`member-unmatched`). The directory holds members other than guests only, since the gateway
 * refuses a guest (`422 import.member-invalid`).
 *
 * @param {readonly OnboardingImportPerson[]} people - The analysis's people.
 * @param {readonly OnboardingDirectoryMember[]} directory - The members other than guests.
 * @returns {OnboardingImportPair[]} The pairs, in the people's order.
 */
export function proposeMemberPairs(
  people: readonly OnboardingImportPerson[],
  directory: readonly OnboardingDirectoryMember[],
): OnboardingImportPair[] {
  const byEmail: Map<string, string> = new Map<string, string>();
  for (const member of directory) byEmail.set(member.email.trim().toLowerCase(), member.userId);
  const byName: Map<string, string | null> = new Map<string, string | null>();
  for (const member of directory) {
    const name: string = member.name.trim();
    if (name === '') continue;
    byName.set(name, byName.has(name) ? null : member.userId);
  }
  const pairs: OnboardingImportPair[] = [];
  for (const person of people) {
    const address: string = (person.email ?? (person.value.includes('@') ? person.value : ''))
      .trim()
      .toLowerCase();
    const name: string = (person.displayName ?? person.value).trim();
    const userId: string | null | undefined =
      (address === '' ? undefined : byEmail.get(address)) ?? byName.get(name);
    if (userId) pairs.push({ value: person.value, userId });
  }
  return pairs;
}
