import { usePaseo, useRpc, useSettings, useWorkspace } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  commentRpc,
  connectionRpc,
  issueRpc,
  LINK_KEY,
  membersRpc,
  preferences,
  reactRpc,
  searchRpc,
  updateIssueRpc,
  uploadRpc,
  type Issue,
} from "../shared/contracts";
import { withReaction } from "../shared/reactions";
import { fileMarkdown, frame, MAX_UPLOAD_BYTES } from "../shared/upload";
import type { PickedFile } from "./web";
import { workspaceIssue, type WorkspaceIssue } from "../shared/identifier";

// The app shares one query cache between its plugins and hosts: keys start with the host.
export const keys = {
  connection: (hostId: string) => [hostId, "linear-issue", "connection"],
  // the 2 leaves behind issues an open app cached before comments had reactions
  issue: (hostId: string, identifier: string) => [hostId, "linear-issue", "issue", 2, identifier],
  search: (hostId: string, query: string) => [hostId, "linear-issue", "search", query],
  members: (hostId: string) => [hostId, "linear-issue", "members"],
};

/**
 * True while Read-only is on, and until the setting is known: the controls that change Linear stay
 * hidden rather than flash. The daemon refuses changes on its own too.
 */
export function useReadOnly(): boolean {
  const settings = useSettings(preferences);
  return settings.status !== "ready" || settings.values.readOnly;
}

/** The people to mention, fetched the first time someone types an @. */
export function useMembers(hostId: string, enabled: boolean) {
  const read = useRpc(membersRpc);
  return useQuery({
    queryKey: keys.members(hostId),
    queryFn: async () => (await read({})).members,
    enabled,
    staleTime: 10 * 60_000,
  });
}

/** Stores a file in Linear and returns the markdown that shows it in a comment. */
export function useUpload() {
  const upload = useRpc(uploadRpc);
  return useCallback(
    async (file: PickedFile) => {
      if (file.size > MAX_UPLOAD_BYTES)
        throw new Error(`${file.name} is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
      const meta = { filename: file.name, contentType: file.type };
      const { url } = await upload(frame(meta, await file.bytes()));
      return fileMarkdown(meta, url);
    },
    [upload],
  );
}

/** How often an open issue is fetched again. */
const ISSUE_POLL_MS = 60_000;

export function useConnection(hostId: string) {
  const read = useRpc(connectionRpc);
  return useQuery({
    queryKey: keys.connection(hostId),
    queryFn: () => read({}),
    staleTime: 5 * 60_000,
  });
}

export function useIssue(hostId: string, identifier: string | null, options: { poll?: boolean } = {}) {
  const read = useRpc(issueRpc);
  return useQuery({
    queryKey: keys.issue(hostId, identifier ?? ""),
    queryFn: async () => (await read({ identifier: identifier! })).issue,
    enabled: !!identifier,
    staleTime: 30_000,
    refetchInterval: options.poll ? ISSUE_POLL_MS : false,
  });
}

/**
 * The issue a workspace is about: the one linked by hand, else the first identifier in its title
 * whose team exists in the connected Linear workspace. None without a key or before the teams are
 * known.
 */
export function useWorkspaceIssue(hostId: string, workspaceId: string): WorkspaceIssue {
  const title = useWorkspace(workspaceId, (workspace) => workspace.title || workspace.name);
  const link = useWorkspace(workspaceId, (workspace) => workspace.metadata?.[LINK_KEY]);
  const { data } = useConnection(hostId);
  if (!data?.teamKeys.length) return { identifier: null, source: null };
  return workspaceIssue(title, link, data.teamKeys);
}

/**
 * Links the workspace to an issue by hand: an identifier, `false` for none even when the title
 * names one. The link is stored on the workspace, so every client sees it.
 */
export function useSetLink(workspaceId: string) {
  const paseo = usePaseo();
  return useCallback(
    (identifier: string | false) => paseo.workspaces.ref(workspaceId).setMetadata({ [LINK_KEY]: identifier }),
    [paseo, workspaceId],
  );
}

export function useSearch(hostId: string, query: string) {
  const search = useRpc(searchRpc);
  return useQuery({
    queryKey: keys.search(hostId, query),
    queryFn: async () => (await search({ query })).issues,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

type Change = { stateId: string } | { assignee: "me" | null };

/**
 * Changes the issue's status or assignee. The pill and the tab show the change at once; Linear's
 * answer replaces it, and a failure puts the issue back.
 */
export function useUpdateIssue(hostId: string, issue: Issue) {
  const update = useRpc(updateIssueRpc);
  const queries = useQueryClient();
  const me = useConnection(hostId).data?.viewer?.name ?? "You";
  const key = keys.issue(hostId, issue.identifier);
  return useMutation({
    mutationFn: async (change: Change) => (await update({ identifier: issue.identifier, ...change })).issue,
    onMutate: async (change) => {
      await queries.cancelQueries({ queryKey: key });
      const before = queries.getQueryData<Issue | null>(key);
      if (before) queries.setQueryData<Issue>(key, optimistic(before, change, me));
      return { before };
    },
    onError: (_error, _change, context) => {
      if (context?.before) queries.setQueryData(key, context.before);
    },
    onSuccess: (updated) => {
      if (updated) queries.setQueryData(key, updated);
    },
  });
}

function optimistic(issue: Issue, change: Change, me: string): Issue {
  if ("stateId" in change) {
    const state = issue.team.states.find((candidate) => candidate.id === change.stateId);
    return state ? { ...issue, state } : issue;
  }
  if (change.assignee === null) return { ...issue, assignee: null };
  return issue.assignee?.isMe ? issue : { ...issue, assignee: { name: me, avatarUrl: null, isMe: true } };
}

/** Ids of comments shown before Linear has them start with this. */
export const PENDING = "pending:";
let pendingCount = 0;

/**
 * Comments on the issue, or replies in a thread when `parentId` names its first comment. The
 * comment shows at once, dimmed, until Linear's answer replaces it; a failure takes it out again.
 */
export function useAddComment(hostId: string, issue: Issue) {
  const add = useRpc(commentRpc);
  const queries = useQueryClient();
  const me = useConnection(hostId).data?.viewer?.name ?? "You";
  const key = keys.issue(hostId, issue.identifier);
  return useMutation({
    mutationFn: async ({ body, parentId }: { body: string; parentId?: string }) =>
      (await add({ identifier: issue.identifier, body, parentId })).issue,
    onMutate: async ({ body, parentId }) => {
      await queries.cancelQueries({ queryKey: key });
      const id = `${PENDING}${++pendingCount}`;
      queries.setQueryData<Issue | null>(key, (current) =>
        current
          ? {
              ...current,
              comments: [
                ...current.comments,
                {
                  id,
                  body,
                  createdAt: new Date().toISOString(),
                  editedAt: null,
                  author: { name: me, avatarUrl: null },
                  parentId: parentId ?? null,
                  reactions: [],
                },
              ],
            }
          : current,
      );
      return { id };
    },
    onError: (_error, _input, context) => {
      queries.setQueryData<Issue | null>(key, (current) =>
        current
          ? { ...current, comments: current.comments.filter((comment) => comment.id !== context?.id) }
          : current,
      );
    },
    onSuccess: (updated) => {
      if (updated) queries.setQueryData(key, updated);
    },
  });
}

/**
 * Adds a reaction to a comment, or takes yours back. It shows at once; a failure undoes only that
 * reaction. Several in a row reach Linear one after the other, and only the last answer is shown,
 * since the earlier ones don't have the later reactions yet.
 */
export function useReact(hostId: string, issue: Issue) {
  const send = useRpc(reactRpc);
  const queries = useQueryClient();
  const me = useConnection(hostId).data?.viewer?.name ?? "You";
  const key = keys.issue(hostId, issue.identifier);
  const mutationKey = [...key, "react"];
  const show = (commentId: string, emoji: string, on: boolean) =>
    queries.setQueryData<Issue | null>(key, (current) =>
      current
        ? {
            ...current,
            comments: current.comments.map((comment) =>
              comment.id === commentId
                ? { ...comment, reactions: withReaction(comment.reactions, emoji, on, me) }
                : comment,
            ),
          }
        : current,
    );
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join("/") },
    mutationFn: async (input: { commentId: string; emoji: string; on: boolean }) =>
      (await send({ identifier: issue.identifier, ...input })).issue,
    onMutate: async ({ commentId, emoji, on }) => {
      await queries.cancelQueries({ queryKey: key });
      show(commentId, emoji, on);
    },
    onError: (_error, { commentId, emoji, on }) => show(commentId, emoji, !on),
    onSuccess: (updated) => {
      if (updated && queries.isMutating({ mutationKey }) === 1) queries.setQueryData(key, updated);
    },
  });
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
