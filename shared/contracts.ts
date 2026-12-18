import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Who the API key signs in as. The key itself never leaves the daemon. */
const connection = z.object({
  /** Where the key comes from: saved in Settings, or `LINEAR_API_KEY` in the daemon's environment. */
  source: z.enum(["saved", "environment"]).nullable(),
  viewer: z
    .object({
      name: z.string(),
      email: z.string(),
      workspace: z.string(),
    })
    .nullable(),
  /** Team keys of the workspace, like `EC`: only identifiers with one of them are linked. */
  teamKeys: z.array(z.string()),
  /** Why the key doesn't work, when it doesn't. */
  error: z.string().nullable(),
});
export type Connection = z.infer<typeof connection>;

export const connectionRpc = defineRpc({
  name: "linear-issue.connection",
  input: z.object({}),
  output: connection,
});

export const saveKeyRpc = defineRpc({
  name: "linear-issue.key.save",
  input: z.object({ apiKey: z.string().min(1) }),
  output: connection,
});

export const removeKeyRpc = defineRpc({
  name: "linear-issue.key.remove",
  input: z.object({}),
  output: connection,
});

const user = z.object({ name: z.string(), avatarUrl: z.string().nullable() });

const comment = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
  /** A person, an integration ("GitHub") or nobody for a deleted user. */
  author: user.nullable(),
  /** The comment this one answers, for threads. */
  parentId: z.string().nullable(),
});
export type IssueComment = z.infer<typeof comment>;

const issue = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  url: z.string(),
  /** Markdown. Images in Linear's storage come with links that work without a key for an hour. */
  description: z.string().nullable(),
  state: z.object({ name: z.string(), color: z.string(), type: z.string() }),
  priority: z.number(),
  priorityLabel: z.string(),
  team: z.object({ key: z.string(), name: z.string() }),
  assignee: user.nullable(),
  creator: user.nullable(),
  project: z.object({ name: z.string(), url: z.string() }).nullable(),
  parent: z.object({ identifier: z.string(), title: z.string(), url: z.string() }).nullable(),
  labels: z.array(z.object({ name: z.string(), color: z.string() })),
  attachments: z.array(
    z.object({
      title: z.string(),
      subtitle: z.string().nullable(),
      url: z.string(),
      sourceType: z.string().nullable(),
      /** A pull request's state: `draft`, `open`, `merged` or `closed`. */
      status: z.string().nullable(),
    }),
  ),
  comments: z.array(comment),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Issue = z.infer<typeof issue>;

export const issueRpc = defineRpc({
  name: "linear-issue.issue",
  input: z.object({ identifier: z.string().min(1) }),
  output: z.object({ issue: issue.nullable() }),
});

/**
 * Records that the issue tab was opened on its own in this workspace, so it opens once: closing it
 * keeps it closed. `first` is true only for the call that recorded it.
 */
export const claimAutoOpenRpc = defineRpc({
  name: "linear-issue.auto-open.claim",
  input: z.object({ workspaceId: z.string().min(1) }),
  output: z.object({ first: z.boolean() }),
});

export const preferences = defineSettings({
  id: "preferences",
  scope: "host",
  version: 1,
  schema: z.object({
    /**
     * Where the issue tab opens, from the pill and on its own: `tab` beside the chat's tab in the
     * same pane, `split` in a pane beside the chat. On a phone both open over the chat.
     */
    placement: z.enum(["tab", "split"]).default("tab"),
    /**
     * Open the issue tab in the background the first time a workspace with an issue shows a chat,
     * once per workspace.
     */
    autoOpen: z.boolean().default(false),
  }),
});
export type Preferences = z.output<typeof preferences.schema>;
