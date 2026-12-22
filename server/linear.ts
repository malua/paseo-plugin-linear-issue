import type { FoundIssue, Issue, IssueState, Member } from "../shared/contracts";
import { groupReactions, sameEmoji } from "../shared/reactions";
import type { UploadMeta } from "../shared/upload";

const ENDPOINT = "https://api.linear.app/graphql";
/** How long links to images in Linear's storage work without a key. */
const SIGNED_URL_SECONDS = 3600;
const TIMEOUT_MS = 15_000;
/** Sending a file to Linear's storage may take longer than a query. */
const UPLOAD_TIMEOUT_MS = 120_000;

export class LinearError extends Error {}

function httpMessage(status: number): string {
  if (status === 401 || status === 403) return "Linear didn't accept the API key";
  if (status === 429) return "Linear's rate limit was reached. Try again in a minute";
  return `Linear answered HTTP ${status}`;
}

const USER = "name avatarUrl";
const ISSUE_FIELDS = `
  id identifier title url description priority priorityLabel branchName createdAt updatedAt
  state { id name color type }
  team { key name states(first: 100) { nodes { id name color type position } } }
  assignee { id ${USER} }
  creator { ${USER} }
  project { name url }
  parent { identifier title url }
  labels(first: 50) { nodes { name color } }
  attachments(first: 100) { nodes { title subtitle url sourceType metadata } }
  comments(first: 250) {
    nodes {
      id body createdAt editedAt user { ${USER} } botActor { name avatarUrl } parent { id }
      reactions { emoji createdAt user { id name } externalUser { name } }
    }
  }
`;

interface RawUser {
  name: string;
  avatarUrl: string | null;
}

interface RawAttachment {
  title: string;
  subtitle: string | null;
  url: string;
  sourceType: string | null;
  metadata: Record<string, unknown> | null;
}

interface RawReaction {
  emoji: string;
  createdAt: string;
  user: { id: string; name: string } | null;
  /** Someone who reacted from another app, like Slack. */
  externalUser: { name: string } | null;
}

interface RawIssue extends Omit<Issue, "team" | "assignee" | "labels" | "attachments" | "comments"> {
  team: { key: string; name: string; states: { nodes: RawState[] } };
  assignee: (RawUser & { id: string }) | null;
  labels: { nodes: Issue["labels"] };
  attachments: { nodes: RawAttachment[] };
  comments: {
    nodes: {
      id: string;
      body: string;
      createdAt: string;
      editedAt: string | null;
      user: RawUser | null;
      botActor: RawUser | null;
      parent: { id: string } | null;
      reactions: RawReaction[];
    }[];
  };
}

interface RawState extends IssueState {
  position: number;
}

/** Linear's order of state types, as its status menu lists them. */
const STATE_TYPES = ["triage", "backlog", "unstarted", "started", "completed", "canceled", "duplicate"];

export interface Viewer {
  id: string;
  name: string;
  email: string;
  workspace: string;
  teamKeys: string[];
}

/**
 * Runs Linear GraphQL with the key, and turns its errors into readable `LinearError`s. With
 * `partial`, an answer that has data despite errors is returned as it is: in a request of several
 * mutations, a failed one is null and the others still count.
 */
export function graphqlClient(apiKey: string, request: typeof fetch = fetch) {
  return async function graphql<T>(
    query: string,
    variables: Record<string, unknown> = {},
    { partial = false }: { partial?: boolean } = {},
  ): Promise<T> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    const response = await request(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
        "public-file-urls-expire-in": String(SIGNED_URL_SECONDS),
      },
      body: JSON.stringify({ query, variables }),
      signal: abort.signal,
    }).finally(() => clearTimeout(timer));
    // GraphQL errors come with a 400 too: read them first
    const body = (await response.json().catch(() => null)) as {
      data?: T;
      errors?: { message: string; extensions?: { code?: string } }[];
    } | null;
    if (partial && body?.data && Object.values(body.data).some((value) => value !== null)) return body.data;
    if (body?.errors?.length) {
      const text = body.errors.map((error) => error.message).join("; ");
      throw new LinearError(/authenticat/i.test(text) ? httpMessage(401) : text);
    }
    if (!response.ok || !body?.data) throw new LinearError(httpMessage(response.status));
    return body.data;
  };
}

export function linear(apiKey: string, request: typeof fetch = fetch) {
  const graphql = graphqlClient(apiKey, request);

  return {
    async viewer(): Promise<Viewer> {
      const data = await graphql<{
        viewer: { id: string; name: string; email: string };
        organization: { name: string };
        teams: { nodes: { key: string }[] };
      }>("query { viewer { id name email } organization { name } teams(first: 250) { nodes { key } } }");
      return {
        id: data.viewer.id,
        name: data.viewer.name,
        email: data.viewer.email,
        workspace: data.organization.name,
        teamKeys: data.teams.nodes.map((team) => team.key).sort(),
      };
    },

    /** The issue with this identifier, or null when this account can't see one. */
    async issue(identifier: string): Promise<Issue | null> {
      const data = await graphql<{ issue: RawIssue | null; viewer: { id: string } }>(
        `query($id: String!) { issue(id: $id) { ${ISSUE_FIELDS} } viewer { id } }`,
        { id: identifier },
      ).catch((error) => {
        if (error instanceof LinearError && /not found|entity/i.test(error.message))
          return { issue: null, viewer: { id: "" } };
        throw error;
      });
      return data.issue ? toIssue(data.issue, data.viewer.id) : null;
    },

    /**
     * Changes the issue's status, assignee or both. `assigneeId: null` unassigns. Returns the issue
     * as it is afterwards.
     */
    async update(
      identifier: string,
      input: { stateId?: string; assigneeId?: string | null },
      viewerId: string,
    ): Promise<Issue> {
      const data = await graphql<{ issueUpdate: { success: boolean; issue: RawIssue | null } }>(
        `mutation($id: String!, $input: IssueUpdateInput!) {
          issueUpdate(id: $id, input: $input) { success issue { ${ISSUE_FIELDS} } }
        }`,
        { id: identifier, input },
      );
      if (!data.issueUpdate.success || !data.issueUpdate.issue)
        throw new LinearError("Linear didn't save the change");
      return toIssue(data.issueUpdate.issue, viewerId);
    },

    /** Adds a comment, or a reply when `parentId` names the thread's first comment. */
    async comment(identifier: string, body: string, parentId?: string): Promise<void> {
      const data = await graphql<{ commentCreate: { success: boolean } }>(
        `
          mutation ($input: CommentCreateInput!) {
            commentCreate(input: $input) {
              success
            }
          }
        `,
        { input: { issueId: identifier, body, ...(parentId ? { parentId } : {}) } },
      );
      if (!data.commentCreate.success) throw new LinearError("Linear didn't save the comment");
    },

    /**
     * Reacts to a comment, or takes the account's own reaction back. Linear keeps one reaction per
     * person and emoji, so adding it twice is fine, and one that is already gone needs nothing.
     */
    async react(commentId: string, emoji: string, on: boolean): Promise<void> {
      if (on) {
        const data = await graphql<{ reactionCreate: { success: boolean } }>(
          "mutation($input: ReactionCreateInput!) { reactionCreate(input: $input) { success } }",
          { input: { commentId, emoji } },
        );
        if (!data.reactionCreate.success) throw new LinearError("Linear didn't save the reaction");
        return;
      }
      const { comment, viewer } = await graphql<{
        comment: { reactions: { id: string; emoji: string; user: { id: string } | null }[] };
        viewer: { id: string };
      }>("query($id: String!) { comment(id: $id) { reactions { id emoji user { id } } } viewer { id } }", {
        id: commentId,
      });
      // an admin's key could delete other people's reactions too: only the account's own go
      const own = comment.reactions.filter(
        (reaction) => reaction.user?.id === viewer.id && sameEmoji(reaction.emoji, emoji),
      );
      for (const { id } of own) {
        const data = await graphql<{ reactionDelete: { success: boolean } }>(
          "mutation($id: String!) { reactionDelete(id: $id) { success } }",
          { id },
        );
        if (!data.reactionDelete.success) throw new LinearError("Linear didn't remove the reaction");
      }
    },

    /** The workspace's active people, without integrations, by name. */
    async members(): Promise<Member[]> {
      const data = await graphql<{
        users: { nodes: (Member & { app: boolean })[] };
      }>("query { users(first: 250, filter: { active: { eq: true } }) { nodes { id name displayName avatarUrl app } } }");
      return data.users.nodes
        .filter((user) => !user.app)
        .map(({ id, name, displayName, avatarUrl }) => ({ id, name, displayName, avatarUrl }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    /**
     * Stores a file in Linear's storage: Linear hands out an address to send it to, then the file
     * goes there. Returns the address to put in a comment.
     */
    async upload(meta: UploadMeta, bytes: Uint8Array): Promise<string> {
      const data = await graphql<{
        fileUpload: {
          success: boolean;
          uploadFile: { uploadUrl: string; assetUrl: string; headers: { key: string; value: string }[] } | null;
        };
      }>(
        `mutation($contentType: String!, $filename: String!, $size: Int!) {
          fileUpload(contentType: $contentType, filename: $filename, size: $size) {
            success uploadFile { uploadUrl assetUrl headers { key value } }
          }
        }`,
        { contentType: meta.contentType, filename: meta.filename, size: bytes.length },
      );
      const file = data.fileUpload.uploadFile;
      if (!data.fileUpload.success || !file) throw new LinearError("Linear didn't accept the file");
      const headers: Record<string, string> = {
        "Content-Type": meta.contentType,
        "Cache-Control": "public, max-age=31536000",
      };
      for (const { key, value } of file.headers) headers[key] = value;
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), UPLOAD_TIMEOUT_MS);
      const response = await request(file.uploadUrl, {
        method: "PUT",
        headers,
        body: bytes,
        signal: abort.signal,
      }).finally(() => clearTimeout(timer));
      if (!response.ok) throw new LinearError(`Linear's storage refused the file (HTTP ${response.status})`);
      return file.assetUrl;
    },

    /** Issues matching `term`; with an empty term, the open ones assigned to the account. */
    async search(term: string): Promise<FoundIssue[]> {
      const fields = "nodes { identifier title branchName state { name color type } }";
      if (!term.trim()) {
        const data = await graphql<{ viewer: { assignedIssues: { nodes: FoundIssue[] } } }>(
          `query { viewer { assignedIssues(first: 20, orderBy: updatedAt,
            filter: { state: { type: { nin: ["completed", "canceled", "duplicate"] } } }) { ${fields} } } }`,
        );
        return data.viewer.assignedIssues.nodes;
      }
      const data = await graphql<{ searchIssues: { nodes: FoundIssue[] } }>(
        `query($term: String!) { searchIssues(term: $term, first: 20) { ${fields} } }`,
        { term: term.trim() },
      );
      return data.searchIssues.nodes;
    },
  };
}

export function sortStates(states: RawState[]): IssueState[] {
  const rank = (type: string) => {
    const index = STATE_TYPES.indexOf(type);
    return index < 0 ? STATE_TYPES.length : index;
  };
  return [...states]
    .sort((a, b) => rank(a.type) - rank(b.type) || a.position - b.position)
    .map(({ id, name, color, type }) => ({ id, name, color, type }));
}

export function toIssue(raw: RawIssue, viewerId: string): Issue {
  const { assignee } = raw;
  return {
    ...raw,
    team: { key: raw.team.key, name: raw.team.name, states: sortStates(raw.team.states.nodes) },
    assignee: assignee
      ? { name: assignee.name, avatarUrl: assignee.avatarUrl, isMe: !!viewerId && assignee.id === viewerId }
      : null,
    labels: raw.labels.nodes,
    attachments: links(raw.attachments.nodes),
    comments: raw.comments.nodes
      .filter((comment) => comment.body.trim())
      .map((comment) => ({
        id: comment.id,
        body: comment.body,
        createdAt: comment.createdAt,
        editedAt: comment.editedAt,
        author: comment.user ?? comment.botActor,
        parentId: comment.parent?.id ?? null,
        reactions: groupReactions(
          [...comment.reactions]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .map(({ emoji, user, externalUser }) => ({
              emoji,
              name: user?.name ?? externalUser?.name ?? "Deleted user",
              isMe: !!viewerId && user?.id === viewerId,
            })),
        ),
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  };
}

/**
 * The issue's links as Linear's sidebar lists them: pull requests and other links, each once.
 * GitHub's integration also attaches every commit pushed to the branch, each with the pull
 * request's title, which read as duplicates: those are left out.
 */
export function links(attachments: RawAttachment[]): Issue["attachments"] {
  const seen = new Set<string>();
  const kept: Issue["attachments"] = [];
  for (const { title, subtitle, url, sourceType, metadata } of attachments) {
    if (sourceType && /commit$/i.test(sourceType)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    const status = typeof metadata?.status === "string" ? metadata.status : null;
    kept.push({ title, subtitle, url, sourceType, status });
  }
  return kept;
}
