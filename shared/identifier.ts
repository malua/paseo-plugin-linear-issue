/**
 * Linear issue identifiers in free text, like `EC-2485` in "Venue filter EC-2485".
 *
 * Team keys are upper case, so the match is case-sensitive and needs no word boundary in front:
 * "updatesEC-2496" still yields `EC-2496`. A trailing digit or letter ends the match instead, so
 * `EC-2485a` is not an identifier.
 */
const PATTERN = /([A-Z][A-Z0-9]{0,9})-([1-9]\d{0,6})(?![A-Za-z0-9])/g;

/**
 * The identifiers in `text`, first one first, without duplicates. With `teamKeys`, only those
 * whose team exists, which drops look-alikes such as `UTF-8` or `ISO-9001`.
 */
export function findIdentifiers(text: string | null | undefined, teamKeys?: readonly string[]): string[] {
  if (!text) return [];
  const known = teamKeys ? new Set(teamKeys) : null;
  const found: string[] = [];
  for (const match of text.matchAll(PATTERN)) {
    // "ABEC-1" is not EC-1: a capital right in front makes it part of a longer key
    const key = trimKey(text, match.index, match[1], known);
    if (!key) continue;
    const identifier = `${key}-${match[2]}`;
    if (!found.includes(identifier)) found.push(identifier);
  }
  return found;
}

function trimKey(text: string, index: number, key: string, known: Set<string> | null): string | null {
  if (index > 0 && /[A-Z0-9]/.test(text[index - 1])) return null;
  if (!known) return key;
  return known.has(key) ? key : null;
}

/** The first identifier in `text`, or null. */
export const firstIdentifier = (text: string | null | undefined, teamKeys?: readonly string[]) =>
  findIdentifiers(text, teamKeys)[0] ?? null;
