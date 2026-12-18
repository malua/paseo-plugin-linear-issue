import type { Issue } from "../shared/contracts";

const ENDPOINT = "https://api.linear.app/graphql";
/** How long links to images in Linear's storage work without a key. */
const SIGNED_URL_SECONDS = 3600;
const TIMEOUT_MS = 15_000;

export class LinearError extends Error {}

function httpMessage(status: number): string {
  if (status === 401 || status === 403) return "Linear didn't accept the API key";
  if (status === 429) return "Linear's rate limit was reached. Try again in a minute";
  return `Linear answered HTTP ${status}`;
}

const USER = "name avatarUrl";
const ISSUE_FIELDS = `
  id identifier title url description priority priorityLabel createdAt updatedAt
  state { name color type }
  team { key name }
  assignee { ${USER} }
  creator { ${USER} }
  project { name url }
  parent { identifier title url }
  labels(first: 50) { nodes { name color } }
  attachments(first: 100) { nodes { title subtitle url sourceType metadata } }
  comments(first: 250) {
    nodes { id body createdAt editedAt user { ${USER} } botActor { name avatarUrl } parent { id } }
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

interface RawIssue extends Omit<Issue, "labels" | "attachments" | "comments"> {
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
    }[];
  };
}

export interface Viewer {
  name: string;
  email: string;
  workspace: string;
  teamKeys: string[];
}

export function linear(apiKey: string, request: typeof fetch = fetch) {
  async function graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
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
    if (body?.errors?.length) {
      const text = body.errors.map((error) => error.message).join("; ");
      throw new LinearError(/authenticat/i.test(text) ? httpMessage(401) : text);
    }
    if (!response.ok || !body?.data) throw new LinearError(httpMessage(response.status));
    return body.data;
  }

  return {
    async viewer(): Promise<Viewer> {
      const data = await graphql<{
        viewer: { name: string; email: string };
        organization: { name: string };
        teams: { nodes: { key: string }[] };
      }>("query { viewer { name email } organization { name } teams(first: 250) { nodes { key } } }");
      return {
        name: data.viewer.name,
        email: data.viewer.email,
        workspace: data.organization.name,
        teamKeys: data.teams.nodes.map((team) => team.key).sort(),
      };
    },

    /** The issue with this identifier, or null when this account can't see one. */
    async issue(identifier: string): Promise<Issue | null> {
      const data = await graphql<{ issue: RawIssue | null }>(
        `query($id: String!) { issue(id: $id) { ${ISSUE_FIELDS} } }`,
        { id: identifier },
      ).catch((error) => {
        if (error instanceof LinearError && /not found|entity/i.test(error.message)) return { issue: null };
        throw error;
      });
      return data.issue ? toIssue(data.issue) : null;
    },
  };
}

export function toIssue(raw: RawIssue): Issue {
  return {
    ...raw,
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
