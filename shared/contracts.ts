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

const state = z.object({ id: z.string(), name: z.string(), color: z.string(), type: z.string() });
export type IssueState = z.infer<typeof state>;

/** An emoji on a comment and everyone who reacted with it. */
const reaction = z.object({
  /** Linear's name for it, like `+1`, or that of an emoji the workspace added. */
  emoji: z.string(),
  /** `isMe` marks the API key's account. */
  by: z.array(z.object({ name: z.string(), isMe: z.boolean() })),
});
export type Reaction = z.infer<typeof reaction>;

const comment = z.object({
  id: z.string(),
  body: z.string(),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
  /** A person, an integration ("GitHub") or nobody for a deleted user. */
  author: user.nullable(),
  /** The comment this one answers, for threads. */
  parentId: z.string().nullable(),
  reactions: z.array(reaction),
});
export type IssueComment = z.infer<typeof comment>;

const issue = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  url: z.string(),
  /** Markdown. Images in Linear's storage come with links that work without a key for an hour. */
  description: z.string().nullable(),
  state,
  priority: z.number(),
  priorityLabel: z.string(),
  /** The branch name Linear suggests, which links a pull request on it to the issue. */
  branchName: z.string(),
  team: z.object({
    key: z.string(),
    name: z.string(),
    /** The team's workflow states in Linear's order: triage, backlog, todo, started, done, canceled. */
    states: z.array(state),
  }),
  /** `isMe` when the API key's account is the assignee. */
  assignee: user.extend({ isMe: z.boolean() }).nullable(),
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

/** Changes the issue's status or assignee, and returns it as it is now. */
export const updateIssueRpc = defineRpc({
  name: "linear-issue.issue.update",
  input: z.object({
    identifier: z.string().min(1),
    stateId: z.string().optional(),
    /** `me` assigns the API key's account, `null` unassigns. */
    assignee: z.literal("me").nullable().optional(),
  }),
  output: z.object({ issue: issue.nullable() }),
});

/**
 * Comments on the issue as the API key's account, or replies in a thread when `parentId` names
 * its first comment. Returns the issue as it is afterwards.
 */
export const commentRpc = defineRpc({
  name: "linear-issue.comment",
  input: z.object({
    identifier: z.string().min(1),
    body: z.string().trim().min(1),
    parentId: z.string().optional(),
  }),
  output: z.object({ issue: issue.nullable() }),
});

/**
 * Reacts to a comment as the API key's account, or takes its reaction back when `on` is false.
 * Returns the issue as it is afterwards.
 */
export const reactRpc = defineRpc({
  name: "linear-issue.comment.react",
  input: z.object({
    identifier: z.string().min(1),
    commentId: z.string().min(1),
    /** Linear's name for the emoji, or the emoji itself. */
    emoji: z.string().min(1),
    on: z.boolean(),
  }),
  output: z.object({ issue: issue.nullable() }),
});

const member = z.object({
  id: z.string(),
  name: z.string(),
  /** What follows the @ of a mention, like `m.deutsch`. */
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
});
export type Member = z.infer<typeof member>;

/** The active people of the Linear workspace, to mention in comments. */
export const membersRpc = defineRpc({
  name: "linear-issue.members",
  input: z.object({}),
  output: z.object({ members: z.array(member) }),
});

/**
 * Stores a file in Linear's storage for a comment. The input is one framed `Uint8Array`
 * (`shared/upload.ts`): binary only crosses as the whole input. Returns the file's address, which
 * works only in Linear content and with a key.
 */
export const uploadRpc = defineRpc({
  name: "linear-issue.upload",
  input: z.instanceof(Uint8Array),
  output: z.object({ url: z.string() }),
});

const found = z.object({
  identifier: z.string(),
  title: z.string(),
  state: state.omit({ id: true }),
  branchName: z.string(),
});
export type FoundIssue = z.infer<typeof found>;

/**
 * Issues whose title, description or identifier match `query`. An empty query lists the open
 * issues assigned to the API key's account, most recently updated first.
 */
export const searchRpc = defineRpc({
  name: "linear-issue.search",
  input: z.object({ query: z.string() }),
  output: z.object({ issues: z.array(found) }),
});

/**
 * The workspace metadata key that links a workspace to an issue by hand. An identifier wins over
 * the title; `false` means no issue, even when the title names one.
 */
export const LINK_KEY = "linear-issue.identifier";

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
    /** Show a Link issue pill above the chats of workspaces without an issue. */
    linkPill: z.boolean().default(true),
    /**
     * Never change anything in Linear: no status or assignee changes, comments, reactions or
     * uploads. The daemon refuses them, whatever a client sends.
     */
    readOnly: z.boolean().default(false),
    /**
     * Push a Paseo notification for each new unread Linear notification. The daemon asks Linear
     * every minute while this is on.
     */
    inboxNotify: z.boolean().default(false),
  }),
});
export type Preferences = z.output<typeof preferences.schema>;
