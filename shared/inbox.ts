import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Which notifications to list, as Linear's inbox splits them: the inbox (one per group of related
 * activity, without snoozed ones), its unread part, the snoozed ones, and the ones archived in the
 * last 30 days.
 */
export const inboxView = z.enum(["inbox", "unread", "snoozed", "archived"]);
export type InboxView = z.infer<typeof inboxView>;

const person = z.object({ name: z.string(), avatarUrl: z.string().nullable() });

/** What a notification is about. */
const subject = z.object({
  kind: z.enum(["issue", "project", "initiative", "document", "pullRequest", "customer", "post", "other"]),
  /** The issue's identifier, like `EC-2588`, when it is about an issue. */
  identifier: z.string().nullable(),
  /** The issue's UUID, for unsubscribing. */
  issueId: z.string().nullable(),
  title: z.string(),
  /** Where it opens in Linear; the inbox when Linear's API doesn't say. */
  url: z.string(),
  /** The issue's status as it is now. */
  state: z.object({ name: z.string(), color: z.string(), type: z.string() }).nullable(),
  /** The issue's team key, like `EC`. */
  team: z.string().nullable(),
  /** The issue's priority: 0 none, 1 urgent … 4 low. */
  priority: z.number().nullable(),
  /** The project's or initiative's color. */
  color: z.string().nullable(),
});
export type InboxSubject = z.infer<typeof subject>;

const item = z.object({
  id: z.string(),
  /** Linear's event type, like `issueNewComment` or `issueAssignedToYou`. */
  type: z.string(),
  /** Linear's category, like `mentions` or `assignments`: what the inbox filters by. */
  category: z.string(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
  snoozedUntilAt: z.string().nullable(),
  archivedAt: z.string().nullable(),
  /** Who caused it: a person, a bot, or someone from an integration. Null for Linear itself. */
  actor: person.nullable(),
  subject,
  /** The comment, update or request it is about, in Linear's markdown. */
  body: z.string().nullable(),
  /** Where `body` opens in Linear, when it has its own link. */
  bodyUrl: z.string().nullable(),
  /** A reaction's emoji name, like `thumbsup`. */
  reactionEmoji: z.string().nullable(),
});
export type InboxItem = z.infer<typeof item>;

export const inboxRpc = defineRpc({
  name: "linear-issue.inbox",
  input: z.object({ view: inboxView }),
  output: z.object({
    items: z.array(item),
    /** More notifications than the inbox lists exist. */
    truncated: z.boolean(),
    /** Linear's inbox on the web, for this workspace. */
    inboxUrl: z.string(),
  }),
});

/** Unread groups in the inbox, as the sidebar counts them. `more` when there are more than `count`. */
export const unreadCountRpc = defineRpc({
  name: "linear-issue.inbox.unread",
  input: z.object({}),
  output: z.object({ count: z.number(), more: z.boolean() }),
});

export const inboxAction = z.enum([
  "read",
  "unread",
  "archive",
  "unarchive",
  "snooze",
  "unsnooze",
  "unsubscribe",
]);
export type InboxAction = z.infer<typeof inboxAction>;

/**
 * Changes notifications as Linear's inbox does. `read`, `unread`, `archive`, `snooze` and
 * `unsnooze` change each notification's whole group; `unarchive` restores the one notification;
 * `unsubscribe` takes `issueIds` and stops notifications about those issues.
 */
export const inboxActionRpc = defineRpc({
  name: "linear-issue.inbox.action",
  input: z.object({
    action: inboxAction,
    ids: z.array(z.string()).max(500).default([]),
    issueIds: z.array(z.string()).max(500).default([]),
    /** When a snooze ends, in ISO time. */
    until: z.string().optional(),
  }),
  output: z.object({ changed: z.number(), failed: z.number() }),
});

/** Linear's notification categories, in the order its inbox filter lists them. */
export const CATEGORIES: Record<string, string> = {
  mentions: "Mentions",
  assignments: "Assignments",
  commentsAndReplies: "Comments & replies",
  statusChanges: "Status changes",
  reviews: "Reviews",
  triage: "Triage",
  reactions: "Reactions",
  reminders: "Reminders",
  subscriptions: "Subscriptions",
  documentChanges: "Document changes",
  postsAndUpdates: "Posts & updates",
  customers: "Customers",
  appsAndIntegrations: "Apps & integrations",
  feed: "Feed",
  loops: "Loops",
  billing: "Billing",
  system: "System",
};

export function categoryLabel(category: string): string {
  return CATEGORIES[category] ?? humanize(category);
}

/** "issueStatusChanged" → "issue status changed". */
function humanize(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim();
}

const EMOJI: Record<string, string> = {
  thumbsup: "👍",
  "+1": "👍",
  thumbsdown: "👎",
  "-1": "👎",
  heart: "❤️",
  tada: "🎉",
  pray: "🙏",
  eyes: "👀",
  rocket: "🚀",
  fire: "🔥",
  joy: "😂",
  smile: "😄",
  grinning: "😀",
  laughing: "😆",
  sweat_smile: "😅",
  thinking_face: "🤔",
  face_with_peeking_eye: "🫣",
  clap: "👏",
  raised_hands: "🙌",
  ok_hand: "👌",
  white_check_mark: "✅",
  heavy_check_mark: "✔️",
  x: "❌",
  warning: "⚠️",
  100: "💯",
  muscle: "💪",
  wave: "👋",
  slightly_smiling_face: "🙂",
  upside_down_face: "🙃",
  cry: "😢",
  sob: "😭",
  scream: "😱",
  sunglasses: "😎",
  star: "⭐",
  sparkles: "✨",
  bug: "🐛",
  zap: "⚡",
  point_up: "☝️",
  saluting_face: "🫡",
  melting_face: "🫠",
  heart_eyes: "😍",
  partying_face: "🥳",
  see_no_evil: "🙈",
  skull: "💀",
  rotating_light: "🚨",
};

/** A reaction's emoji, or its `:name:` when it isn't one of the common ones. */
export function emoji(name: string | null): string {
  if (!name) return "";
  return EMOJI[name] ?? `:${name}:`;
}

/** Rules from the most specific to the most general; the first match describes the event. */
const RULES: [RegExp, (item: InboxItem) => string][] = [
  [/^issueAssignedToYou$/, () => "assigned the issue to you"],
  [/^issueUnassignedFromYou$/, () => "unassigned you from the issue"],
  [/^issueCommentMention$/, () => "mentioned you in a comment"],
  [/^issueMention$/, () => "mentioned you in the issue"],
  [/^issueNewComment$/, (item) => (item.body ? "commented" : "commented on the issue")],
  [/^issueCommentReaction$/, (item) => `reacted ${emoji(item.reactionEmoji)} to your comment`],
  [/^issueEmojiReaction$/, (item) => `reacted ${emoji(item.reactionEmoji)} to the issue`],
  [/^issueStatusChanged(All)?$/, (item) => `changed the status${item.subject.state ? ` to ${item.subject.state.name}` : ""}`],
  [/^issueCreated$/, () => "created the issue"],
  [/^issueReopened$/, () => "reopened the issue"],
  [/^issueUnblocked$/, () => "unblocked the issue"],
  [/^issueBlocking$/, () => "marked the issue as blocking"],
  [/^issueDue$/, () => "the issue is due"],
  [/^issuePriorityUrgent$/, () => "marked the issue urgent"],
  [/^issueSlaBreached$/, () => "the issue breached its SLA"],
  [/^issueSlaHighRisk$/, () => "the issue's SLA is at high risk"],
  [/AddedToTriage$/, () => "added the issue to triage"],
  [/^issueAddedToView$/, () => "added the issue to a view you follow"],
  [/^issueSubscribed$/, () => "subscribed you to the issue"],
  [/^issueUnsubscribed$/, () => "unsubscribed you from the issue"],
  [/^pullRequestReviewRequested$/, () => "requested your review"],
  [/^pullRequestReviewRerequested$/, () => "requested your review again"],
  [/^pullRequestApproved$/, () => "approved the pull request"],
  [/^pullRequestChangesRequested$/, () => "requested changes on the pull request"],
  [/^pullRequestCommented$/, () => "commented on the pull request"],
  [/^pullRequestChecksFailed$/, () => "checks failed on the pull request"],
  [/^pullRequestRemovedFromMergeQueue$/, () => "removed the pull request from the merge queue"],
  [/UpdatePrompt$/, () => "asked for an update"],
  [/UpdateCreated$/, () => "posted an update"],
  [/(Update)?(Comment)?Reaction$/, (item) => `reacted ${emoji(item.reactionEmoji)}`.trim()],
  [/CommentMention$|Mention$/, () => "mentioned you"],
  [/NewComment$|Commented$/, () => "commented"],
  [/ThreadResolved$/, () => "resolved a thread"],
  [/Reminder$/, () => "reminder"],
  [/AddedAsLead$/, () => "added you as lead"],
  [/AddedAsMember$/, () => "added you as a member"],
  [/AddedAsOwner$/, () => "added you as owner"],
  [/RemovedAsOwner$/, () => "removed you as owner"],
  [/ContentChange$/, () => "made changes"],
  [/SharedWithYou$/, () => "shared it with you"],
  [/^documentCreated$/, () => "created the document"],
  [/^documentDeleted$/, () => "deleted the document"],
  [/^documentRestored$/, () => "restored the document"],
  [/^documentMoved$/, () => "moved the document"],
  [/^customerNeedCreated$/, () => "added a customer request"],
  [/^customerNeedResolved$/, () => "resolved a customer request"],
  [/^customerNeedMarkedAsImportant$/, () => "marked a customer request as important"],
];

/** What happened, said after the actor's name: "commented", "assigned the issue to you". */
export function describe(item: InboxItem): string {
  for (const [pattern, phrase] of RULES) if (pattern.test(item.type)) return phrase(item);
  return humanize(item.type);
}

/** The whole line, "Gabriel commented", or "Reminder" when nobody caused it. */
export function sentence(item: InboxItem): string {
  const phrase = describe(item);
  if (item.actor) return `${item.actor.name} ${phrase}`;
  return phrase[0].toUpperCase() + phrase.slice(1);
}

export interface InboxFilter {
  /** Categories to show; none shows all. */
  categories: readonly string[];
  /** Team keys to show; none shows all. Notifications without a team pass only when none is set. */
  teams: readonly string[];
  /** Words that all must appear in the identifier, title, actor, event or body. */
  text: string;
  order: "newest" | "oldest";
  /** Unread first, newest or oldest within each part. */
  unreadFirst: boolean;
}

export const NO_FILTER: InboxFilter = { categories: [], teams: [], text: "", order: "newest", unreadFirst: false };

/**
 * The view and filters the inbox opens with, kept on each device so a phone and a desktop can
 * differ. The search text isn't kept.
 */
export const inboxPreferences = defineSettings({
  id: "inbox",
  scope: "device",
  version: 1,
  schema: z.object({
    view: inboxView.catch("inbox").default("inbox"),
    categories: z.array(z.string()).catch([]).default([]),
    teams: z.array(z.string()).catch([]).default([]),
    order: z.enum(["newest", "oldest"]).catch("newest").default("newest"),
    unreadFirst: z.boolean().catch(false).default(false),
  }),
});
export type InboxPreferences = z.output<typeof inboxPreferences.schema>;

export function applyFilter(items: readonly InboxItem[], filter: InboxFilter): InboxItem[] {
  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean);
  const kept = items.filter((item) => {
    if (filter.categories.length && !filter.categories.includes(item.category)) return false;
    if (filter.teams.length && !(item.subject.team && filter.teams.includes(item.subject.team))) return false;
    if (!words.length) return true;
    const haystack = [
      item.subject.identifier,
      item.subject.title,
      item.actor?.name,
      sentence(item),
      categoryLabel(item.category),
      item.body,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  const direction = filter.order === "newest" ? -1 : 1;
  return kept.sort(
    (a, b) =>
      (filter.unreadFirst ? Number(!!a.readAt) - Number(!!b.readAt) : 0) ||
      direction * a.createdAt.localeCompare(b.createdAt),
  );
}

/** How many of `items` fall in each value of `key`, for the filter chips. */
export function countBy(items: readonly InboxItem[], key: (item: InboxItem) => string | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = key(item);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** When a snooze preset ends, from `now`: in hours, tomorrow at 9, or next Monday at 9, local time. */
export function snoozeUntil(preset: "hour" | "evening" | "tomorrow" | "week", now = new Date()): Date {
  const at = new Date(now);
  if (preset === "hour") return new Date(now.getTime() + 3600_000);
  if (preset === "evening") {
    at.setHours(18, 0, 0, 0);
    // past six, the evening of tomorrow
    if (at <= now) at.setDate(at.getDate() + 1);
    return at;
  }
  at.setHours(9, 0, 0, 0);
  if (preset === "tomorrow") {
    at.setDate(at.getDate() + 1);
    return at;
  }
  // next Monday, a week from today when today is Monday
  const days = (8 - at.getDay()) % 7 || 7;
  at.setDate(at.getDate() + days);
  return at;
}
