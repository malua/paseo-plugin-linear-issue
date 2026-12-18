import type { Member } from "./contracts";

/**
 * The mention being typed where the cursor is: `@` at the start or after a space, then the name so
 * far. Linear turns `@displayName` in a comment into a mention that notifies the person.
 */
export function mentionAt(text: string, cursor: number): { start: number; query: string } | null {
  const match = /(^|\s)@([\w.\-]*)$/.exec(text.slice(0, cursor));
  if (!match) return null;
  return { start: cursor - match[2].length - 1, query: match[2] };
}

/** People whose user name or full name starts with the query, then those that contain it. */
export function matchMembers(members: Member[], query: string, limit = 6): Member[] {
  const q = query.toLowerCase();
  const starts: Member[] = [];
  const contains: Member[] = [];
  for (const member of members) {
    const names = [member.displayName.toLowerCase(), ...member.name.toLowerCase().split(/\s+/)];
    if (names.some((name) => name.startsWith(q))) starts.push(member);
    else if (member.displayName.toLowerCase().includes(q) || member.name.toLowerCase().includes(q))
      contains.push(member);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** Replaces the typed `@query` with the person's mention and a space; returns the text and cursor. */
export function insertMention(
  text: string,
  mention: { start: number; query: string },
  member: Member,
): { text: string; cursor: number } {
  const end = mention.start + 1 + mention.query.length;
  const inserted = `@${member.displayName} `;
  const rest = text.slice(end).replace(/^ /, "");
  return { text: text.slice(0, mention.start) + inserted + rest, cursor: mention.start + inserted.length };
}
