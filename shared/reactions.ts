import type { Reaction } from "./contracts";
import { emoji } from "./emoji";

/** Whether two names, or a name and an emoji, are the same reaction: `+1`, `thumbsup` and 👍 are. */
export const sameEmoji = (a: string, b: string) => emoji(a) === emoji(b);

export const isMine = (reaction: Reaction) => reaction.by.some((person) => person.isMe);

/** One entry per emoji with everyone who used it, in the order the emoji came first. */
export function groupReactions(single: { emoji: string; name: string; isMe: boolean }[]): Reaction[] {
  const groups: Reaction[] = [];
  for (const { emoji: used, name, isMe } of single) {
    const group = groups.find((candidate) => sameEmoji(candidate.emoji, used));
    if (group) group.by.push({ name, isMe });
    else groups.push({ emoji: used, by: [{ name, isMe }] });
  }
  return groups;
}

/** The reactions after the account called `me` adds this one, or takes it back. */
export function withReaction(reactions: Reaction[], used: string, on: boolean, me: string): Reaction[] {
  const mine = { name: me, isMe: true };
  const found = reactions.some((reaction) => sameEmoji(reaction.emoji, used));
  if (!found) return on ? [...reactions, { emoji: used, by: [mine] }] : reactions;
  return reactions
    .map((reaction) => {
      if (!sameEmoji(reaction.emoji, used) || isMine(reaction) === on) return reaction;
      return { ...reaction, by: on ? [...reaction.by, mine] : reaction.by.filter((person) => !person.isMe) };
    })
    .filter((reaction) => reaction.by.length);
}
