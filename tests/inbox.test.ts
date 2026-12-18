import assert from "node:assert/strict";
import { test } from "node:test";
import { inbox, mutation, newestPerSubject, toItem, type RawNotification } from "../server/inbox";
import { pickNew, pushFor, summaryFor } from "../server/notify";
import { applyFilter, inboxPreferences, NO_FILTER, sentence, snoozeUntil, type InboxItem } from "../shared/inbox";

const INBOX = "https://linear.app/acme/inbox";

const raw = (overrides: Partial<RawNotification> = {}): RawNotification => ({
  __typename: "IssueNotification",
  id: "n1",
  type: "issueNewComment",
  category: "commentsAndReplies",
  createdAt: "2026-12-18T10:00:00.000Z",
  readAt: null,
  snoozedUntilAt: null,
  archivedAt: null,
  actor: { name: "Ada", avatarUrl: null },
  botActor: null,
  externalUserActor: null,
  reactionEmoji: null,
  issue: {
    id: "i1",
    identifier: "EC-1",
    title: "Venue filter",
    url: "https://linear.app/acme/issue/EC-1",
    priority: 2,
    state: { name: "In Progress", color: "#f2c94c", type: "started" },
    team: { key: "EC" },
  },
  comment: { body: "Looks good", url: "https://linear.app/acme/issue/EC-1#comment-1" },
  ...overrides,
});

const item = (overrides: Partial<RawNotification> = {}): InboxItem => toItem(raw(overrides), INBOX);

test("an issue notification carries the issue, the comment and who wrote it", () => {
  const converted = item();
  assert.equal(converted.subject.kind, "issue");
  assert.equal(converted.subject.identifier, "EC-1");
  assert.equal(converted.subject.team, "EC");
  assert.equal(converted.body, "Looks good");
  assert.equal(sentence(converted), "Ada commented");
});

test("a bot or an integration counts as the actor; without one the event is said on its own", () => {
  assert.equal(
    sentence(item({ actor: null, botActor: { name: "Release automation", avatarUrl: null }, type: "issueReopened" })),
    "Release automation reopened the issue",
  );
  assert.equal(sentence(item({ actor: null, type: "issueDue", comment: null })), "The issue is due");
  assert.equal(
    sentence(item({ type: "issueCommentReaction", reactionEmoji: "pray" })),
    "Ada reacted 🙏 to your comment",
  );
  assert.equal(sentence(item({ type: "issueCommentReaction", reactionEmoji: "llama" })), "Ada reacted :llama: to your comment");
  assert.equal(sentence(item({ type: "someFutureEventType" })), "Ada some future event type");
});

test("pull request and document notifications without details open Linear's inbox", () => {
  const pr = toItem(
    raw({ __typename: "PullRequestNotification", issue: undefined, comment: undefined, pullRequestId: "p1", type: "pullRequestChangesRequested" }),
    INBOX,
  );
  assert.equal(pr.subject.kind, "pullRequest");
  assert.equal(pr.subject.url, INBOX);
  assert.equal(sentence(pr), "Ada requested changes on the pull request");
  const documents = new Map([["d1", { title: "Spec", url: "https://linear.app/acme/document/spec" }]]);
  const doc = toItem(raw({ issue: undefined, comment: undefined, documentId: "d1", type: "documentMention" }), INBOX, documents);
  assert.deepEqual([doc.subject.kind, doc.subject.title, sentence(doc)], ["document", "Spec", "Ada mentioned you"]);
});

test("filters by category, team and words, newest or oldest first, unread first", () => {
  const items = [
    item({ id: "a", createdAt: "2026-12-18T10:00:00Z", readAt: "2026-12-18T11:00:00Z" }),
    item({ id: "b", createdAt: "2026-12-18T09:00:00Z", category: "mentions", type: "issueMention" }),
    item({ id: "c", createdAt: "2026-12-18T08:00:00Z", issue: { ...raw().issue!, identifier: "OPS-3", team: { key: "OPS" } } }),
  ];
  const ids = (list: InboxItem[]) => list.map((entry) => entry.id);
  assert.deepEqual(ids(applyFilter(items, NO_FILTER)), ["a", "b", "c"]);
  assert.deepEqual(ids(applyFilter(items, { ...NO_FILTER, order: "oldest" })), ["c", "b", "a"]);
  assert.deepEqual(ids(applyFilter(items, { ...NO_FILTER, unreadFirst: true })), ["b", "c", "a"]);
  assert.deepEqual(ids(applyFilter(items, { ...NO_FILTER, categories: ["mentions"] })), ["b"]);
  assert.deepEqual(ids(applyFilter(items, { ...NO_FILTER, teams: ["OPS"] })), ["c"]);
  assert.deepEqual(ids(applyFilter(items, { ...NO_FILTER, text: "ops-3 venue" })), ["c"]);
  assert.deepEqual(ids(applyFilter(items, { ...NO_FILTER, text: "mentioned" })), ["b"]);
});

test("snoozes end in an hour, at six tonight, tomorrow at nine, or next Monday at nine", () => {
  const wednesday = new Date(2026, 11, 16, 14, 30);
  assert.equal(snoozeUntil("hour", wednesday).getTime(), wednesday.getTime() + 3600_000);
  assert.deepEqual(snoozeUntil("evening", wednesday), new Date(2026, 11, 16, 18, 0));
  assert.deepEqual(snoozeUntil("evening", new Date(2026, 11, 16, 19, 0)), new Date(2026, 11, 17, 18, 0));
  assert.deepEqual(snoozeUntil("tomorrow", wednesday), new Date(2026, 11, 17, 9, 0));
  assert.deepEqual(snoozeUntil("week", wednesday), new Date(2026, 11, 21, 9, 0));
  assert.deepEqual(snoozeUntil("week", new Date(2026, 11, 21, 8, 0)), new Date(2026, 11, 28, 9, 0));
});

test("snoozed and archived lists show each issue once, its newest notification", () => {
  const kept = newestPerSubject([
    item({ id: "old", createdAt: "2026-12-18T08:00:00Z" }),
    item({ id: "new", createdAt: "2026-12-18T09:00:00Z" }),
    item({ id: "other", issue: { ...raw().issue!, id: "i2" } }),
  ]);
  assert.deepEqual(kept.map((entry) => entry.id).sort(), ["new", "other"]);
});

test("one request changes many notifications, each its own aliased mutation", () => {
  const { query, variables } = mutation("read", ["x", "y"], { now: "2026-12-18T10:00:00Z" });
  assert.match(query, /^mutation\(\$id0: String!, \$id1: String!, \$at: DateTime!\)/);
  assert.match(query, /m0: notificationMarkReadAll\(input: \{ id: \$id0 \}, readAt: \$at\)/);
  assert.match(query, /m1: notificationMarkReadAll/);
  assert.deepEqual(variables, { id0: "x", id1: "y", at: "2026-12-18T10:00:00Z" });
  const snooze = mutation("snooze", ["x"], { until: "2026-12-19T09:00:00Z", now: "2026-12-18T10:00:00Z" });
  assert.equal(snooze.variables.at, "2026-12-19T09:00:00Z");
  assert.match(mutation("unarchive", ["x"], { now: "" }).query, /notificationUnarchive\(id: \$id0\)/);
  assert.match(mutation("unsubscribe", ["i1"], { now: "" }).query, /issueUnsubscribe\(id: \$id0\)/);
});

test("push notifications: nothing for the backlog, then each new one, several as a summary", () => {
  const first = pickNew([item({ id: "a", createdAt: "2026-12-18T10:00:00Z" })], null);
  assert.deepEqual(first, { fresh: [], since: "2026-12-18T10:00:00Z" });
  const next = pickNew(
    [item({ id: "b", createdAt: "2026-12-18T10:05:00Z" }), item({ id: "a", createdAt: "2026-12-18T10:00:00Z" })],
    first.since,
  );
  assert.deepEqual(next.fresh.map((entry) => entry.id), ["b"]);
  assert.equal(next.since, "2026-12-18T10:05:00Z");
  assert.deepEqual(pushFor(next.fresh[0]), {
    title: "EC-1 Venue filter",
    body: "Ada commented: Looks good",
    key: "linear-b",
    open: { type: "screen", screenId: "inbox", params: { id: "b" } },
  });
  const summary = summaryFor([item({ id: "1" }), item({ id: "2" }), item({ id: "3" }), item({ id: "4" })]);
  assert.equal(summary.title, "4 new Linear notifications");
  assert.equal(summary.body.split("\n").length, 3);
});

test("a batch where Linear refuses some still counts the ones it changed", async () => {
  const answer = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });
  const partly = inbox("key", answer({
    data: { m0: { success: true }, m1: null, m2: { success: true } },
    errors: [{ message: "Entity not found" }],
  }) as typeof fetch);
  assert.deepEqual(await partly.act("archive", ["a", "b", "c"]), { changed: 2, failed: 1 });
  const none = inbox("key", answer({ data: null, errors: [{ message: "Entity not found" }] }) as typeof fetch);
  await assert.rejects(none.act("archive", ["a"]), /Entity not found/);
});

test("the remembered view and filters come back, and broken values fall back to the defaults", () => {
  const kept = { view: "unread", categories: ["mentions"], teams: ["EC"], order: "oldest", unreadFirst: true };
  assert.deepEqual(inboxPreferences.schema.parse(kept), kept);
  assert.deepEqual(inboxPreferences.schema.parse({}), {
    view: "inbox",
    categories: [],
    teams: [],
    order: "newest",
    unreadFirst: false,
  });
  assert.deepEqual(inboxPreferences.schema.parse({ view: "gone", order: 3, categories: "mentions" }), {
    view: "inbox",
    categories: [],
    teams: [],
    order: "newest",
    unreadFirst: false,
  });
});
