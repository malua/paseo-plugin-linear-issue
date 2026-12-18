import type { InboxAction, InboxItem, InboxSubject, InboxView } from "../shared/inbox";
import { graphqlClient, LinearError } from "./linear";

/** Inbox pages asked for at most: 3 × 100 groups. */
const MAX_PAGES = 3;
const PAGE = 100;
/** Mutations sent in one request. */
const BATCH = 25;
/** How far back the archive goes. */
const ARCHIVE_PERIOD = "-P30D";

const PERSON = "name avatarUrl";
const STATE = "state { name color type }";
const ISSUE = `id identifier title url priority ${STATE} team { key }`;
const FIELDS = `
  __typename id type category createdAt readAt snoozedUntilAt archivedAt
  actor { ${PERSON} } botActor { ${PERSON} } externalUserActor { ${PERSON} }
  ... on IssueNotification {
    reactionEmoji issue { ${ISSUE} } comment { body url } parentComment { body url }
  }
  ... on ProjectNotification {
    reactionEmoji project { name url color } projectUpdate { body url } comment { body url }
  }
  ... on InitiativeNotification {
    reactionEmoji initiative { name url color } initiativeUpdate { body url } comment { body url }
  }
  ... on DocumentNotification { reactionEmoji documentId }
  ... on PullRequestNotification { pullRequestId }
  ... on PostNotification { reactionEmoji postId }
  ... on CustomerNotification { customer { name url } }
  ... on CustomerNeedNotification { customerNeed { body url } relatedIssue { ${ISSUE} } }
`;

interface RawPerson {
  name: string | null;
  avatarUrl: string | null;
}

interface RawIssue {
  id: string;
  identifier: string;
  title: string;
  url: string;
  priority: number;
  state: { name: string; color: string; type: string };
  team: { key: string };
}

interface RawBody {
  body: string | null;
  url: string | null;
}

export interface RawNotification {
  __typename: string;
  id: string;
  type: string;
  category: string;
  createdAt: string;
  readAt: string | null;
  snoozedUntilAt: string | null;
  archivedAt: string | null;
  actor: RawPerson | null;
  botActor: RawPerson | null;
  externalUserActor: RawPerson | null;
  reactionEmoji?: string | null;
  issue?: RawIssue | null;
  relatedIssue?: RawIssue | null;
  comment?: RawBody | null;
  parentComment?: RawBody | null;
  project?: { name: string; url: string; color: string } | null;
  projectUpdate?: RawBody | null;
  initiative?: { name: string; url: string; color: string | null } | null;
  initiativeUpdate?: RawBody | null;
  documentId?: string;
  pullRequestId?: string;
  postId?: string;
  customer?: { name: string; url: string } | null;
  customerNeed?: RawBody | null;
}

interface Connection {
  nodes: RawNotification[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

type Documents = Map<string, { title: string; url: string }>;

const PAGE_INFO = "pageInfo { hasNextPage endCursor }";

/** Who caused it: a person, else a bot, else someone from an integration. */
function actorOf(raw: RawNotification): InboxItem["actor"] {
  for (const candidate of [raw.actor, raw.botActor, raw.externalUserActor])
    if (candidate?.name) return { name: candidate.name, avatarUrl: candidate.avatarUrl ?? null };
  return null;
}

function subjectOf(raw: RawNotification, inboxUrl: string, documents: Documents): InboxSubject {
  const none = {
    identifier: null,
    issueId: null,
    state: null,
    team: null,
    priority: null,
    color: null,
  };
  const issue = raw.issue ?? raw.relatedIssue;
  if (issue)
    return {
      ...none,
      kind: "issue",
      identifier: issue.identifier,
      issueId: issue.id,
      title: issue.title,
      url: issue.url,
      state: issue.state,
      team: issue.team.key,
      priority: issue.priority,
    };
  if (raw.project) return { ...none, kind: "project", title: raw.project.name, url: raw.project.url, color: raw.project.color };
  if (raw.initiative)
    return { ...none, kind: "initiative", title: raw.initiative.name, url: raw.initiative.url, color: raw.initiative.color };
  if (raw.customer) return { ...none, kind: "customer", title: raw.customer.name, url: raw.customer.url };
  if (raw.documentId) {
    const document = documents.get(raw.documentId);
    return { ...none, kind: "document", title: document?.title ?? "A document", url: document?.url ?? inboxUrl };
  }
  // Linear's API has no pull requests or posts to look up: their notification opens the inbox
  if (raw.pullRequestId) return { ...none, kind: "pullRequest", title: "Pull request", url: inboxUrl };
  if (raw.postId) return { ...none, kind: "post", title: "Post", url: inboxUrl };
  return { ...none, kind: "other", title: "Linear", url: inboxUrl };
}

/** A notification as the inbox shows it. */
export function toItem(raw: RawNotification, inboxUrl: string, documents: Documents = new Map()): InboxItem {
  const body = raw.comment ?? raw.projectUpdate ?? raw.initiativeUpdate ?? raw.customerNeed ?? null;
  return {
    id: raw.id,
    type: raw.type,
    category: raw.category,
    createdAt: raw.createdAt,
    readAt: raw.readAt,
    snoozedUntilAt: raw.snoozedUntilAt,
    archivedAt: raw.archivedAt,
    actor: actorOf(raw),
    subject: subjectOf(raw, inboxUrl, documents),
    body: body?.body?.trim() ? body.body : null,
    bodyUrl: body?.url ?? null,
    reactionEmoji: raw.reactionEmoji ?? null,
  };
}

/**
 * One per subject, the newest: `notifications` lists every notification, where the inbox lists one
 * per group, so a snoozed issue with three comments would show three times.
 */
export function newestPerSubject(items: InboxItem[]): InboxItem[] {
  const seen = new Set<string>();
  const kept: InboxItem[] = [];
  for (const item of [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const key = item.subject.issueId ?? (item.subject.kind === "other" ? item.id : `${item.subject.kind}:${item.subject.url}:${item.subject.title}`);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(item);
  }
  return kept;
}

export function inbox(apiKey: string, request: typeof fetch = fetch) {
  const graphql = graphqlClient(apiKey, request);

  async function documentsOf(raws: RawNotification[]): Promise<Documents> {
    const ids = [...new Set(raws.map((raw) => raw.documentId).filter((id): id is string => !!id))];
    if (!ids.length) return new Map();
    const data = await graphql<{ documents: { nodes: { id: string; title: string; url: string }[] } }>(
      `query($ids: [ID!]) { documents(first: 100, filter: { id: { in: $ids } }) { nodes { id title url } } }`,
      { ids },
    ).catch(() => ({ documents: { nodes: [] } }));
    return new Map(data.documents.nodes.map((document) => [document.id, document]));
  }

  return {
    async list(view: InboxView): Promise<{ items: InboxItem[]; truncated: boolean; inboxUrl: string }> {
      const raws: RawNotification[] = [];
      let truncated = false;
      let urlKey = "";
      if (view === "inbox" || view === "unread") {
        let after: string | null = null;
        for (let page = 0; page < MAX_PAGES; page++) {
          const data: { inboxNotifications: Connection; organization: { urlKey: string } } = await graphql(
            `query($after: String, $unread: Boolean) {
              organization { urlKey }
              inboxNotifications(first: ${PAGE}, after: $after, unreadOnly: $unread) {
                nodes { ${FIELDS} } ${PAGE_INFO}
              }
            }`,
            { after, unread: view === "unread" },
          );
          urlKey = data.organization.urlKey;
          raws.push(...data.inboxNotifications.nodes);
          truncated = data.inboxNotifications.pageInfo.hasNextPage;
          after = data.inboxNotifications.pageInfo.endCursor;
          if (!truncated || !after) break;
        }
      } else {
        // Linear's API can't filter by snooze: the latest changed notifications are looked at
        const data: { notifications: Connection; organization: { urlKey: string } } = await graphql(
          view === "snoozed"
            ? `query { organization { urlKey }
                notifications(first: 250, orderBy: updatedAt) { nodes { ${FIELDS} } ${PAGE_INFO} } }`
            : `query { organization { urlKey }
                notifications(first: 250, orderBy: updatedAt, includeArchived: true,
                  filter: { archivedAt: { gte: "${ARCHIVE_PERIOD}" } }) { nodes { ${FIELDS} } ${PAGE_INFO} } }`,
        );
        urlKey = data.organization.urlKey;
        const now = new Date().toISOString();
        raws.push(
          ...data.notifications.nodes.filter((raw) =>
            view === "snoozed"
              ? !raw.archivedAt && !!raw.snoozedUntilAt && raw.snoozedUntilAt > now
              : !!raw.archivedAt,
          ),
        );
        truncated = data.notifications.pageInfo.hasNextPage;
      }
      const inboxUrl = `https://linear.app/${urlKey}/inbox`;
      const documents = await documentsOf(raws);
      const items = raws.map((raw) => toItem(raw, inboxUrl, documents));
      return { items: view === "snoozed" || view === "archived" ? newestPerSubject(items) : items, truncated, inboxUrl };
    },

    async unreadCount(): Promise<{ count: number; more: boolean }> {
      const data = await graphql<{ inboxNotifications: { nodes: { id: string }[]; pageInfo: { hasNextPage: boolean } } }>(
        `query { inboxNotifications(first: 100, unreadOnly: true) { nodes { id } pageInfo { hasNextPage } } }`,
      );
      return { count: data.inboxNotifications.nodes.length, more: data.inboxNotifications.pageInfo.hasNextPage };
    },

    /** The newest unread notifications in the inbox, for push notifications. */
    async latestUnread(first = 20): Promise<InboxItem[]> {
      const data = await graphql<{ inboxNotifications: { nodes: RawNotification[] }; organization: { urlKey: string } }>(
        `query { organization { urlKey } inboxNotifications(first: ${first}, unreadOnly: true) { nodes { ${FIELDS} } } }`,
      );
      const inboxUrl = `https://linear.app/${data.organization.urlKey}/inbox`;
      const documents = await documentsOf(data.inboxNotifications.nodes);
      return data.inboxNotifications.nodes.map((raw) => toItem(raw, inboxUrl, documents));
    },

    /**
     * Applies the action to each id, a batch of them per request. A refused one counts as failed;
     * the rest still change.
     */
    async act(
      action: InboxAction,
      ids: string[],
      { until, now = new Date() }: { until?: string; now?: Date } = {},
    ): Promise<{ changed: number; failed: number }> {
      if (action === "snooze" && !until) throw new LinearError("Say until when to snooze");
      const unique = [...new Set(ids)];
      let changed = 0;
      for (let start = 0; start < unique.length; start += BATCH) {
        const chunk = unique.slice(start, start + BATCH);
        const { query, variables } = mutation(action, chunk, { until, now: now.toISOString() });
        const data = await graphql<Record<string, { success: boolean } | null>>(query, variables, { partial: true });
        changed += Object.values(data).filter((result) => result?.success).length;
      }
      return { changed, failed: unique.length - changed };
    },
  };
}

/** One request that applies `action` to every id, each as its own aliased mutation. */
export function mutation(
  action: InboxAction,
  ids: string[],
  { until, now }: { until?: string; now: string },
): { query: string; variables: Record<string, unknown> } {
  const variables: Record<string, unknown> = {};
  const declarations: string[] = [];
  const fields = ids.map((id, index) => {
    variables[`id${index}`] = id;
    declarations.push(`$id${index}: String!`);
    const ref = `$id${index}`;
    switch (action) {
      case "read":
        return `m${index}: notificationMarkReadAll(input: { id: ${ref} }, readAt: $at) { success }`;
      case "unread":
        return `m${index}: notificationMarkUnreadAll(input: { id: ${ref} }) { success }`;
      case "archive":
        return `m${index}: notificationArchiveAll(input: { id: ${ref} }) { success }`;
      case "unarchive":
        return `m${index}: notificationUnarchive(id: ${ref}) { success }`;
      case "snooze":
        return `m${index}: notificationSnoozeAll(input: { id: ${ref} }, snoozedUntilAt: $at) { success }`;
      case "unsnooze":
        return `m${index}: notificationUnsnoozeAll(input: { id: ${ref} }, unsnoozedAt: $at) { success }`;
      case "unsubscribe":
        return `m${index}: issueUnsubscribe(id: ${ref}) { success }`;
    }
  });
  if (action === "read" || action === "unsnooze") {
    variables.at = now;
    declarations.push("$at: DateTime!");
  }
  if (action === "snooze") {
    variables.at = until;
    declarations.push("$at: DateTime!");
  }
  return { query: `mutation(${declarations.join(", ")}) { ${fields.join(" ")} }`, variables };
}
