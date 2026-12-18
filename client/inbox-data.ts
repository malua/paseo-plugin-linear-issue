import { usePaseo, useRpc } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { LINK_KEY } from "../shared/contracts";
import { workspaceIssue } from "../shared/identifier";
import {
  inboxActionRpc,
  inboxRpc,
  unreadCountRpc,
  type InboxAction,
  type InboxItem,
  type InboxView,
} from "../shared/inbox";
import { useConnection } from "./data";

/** How often the open inbox, and the sidebar's unread count, ask Linear again. */
const POLL_MS = 60_000;

export const inboxKeys = {
  all: (hostId: string) => [hostId, "linear-issue", "inbox"],
  view: (hostId: string, view: InboxView) => [hostId, "linear-issue", "inbox", view],
  unread: (hostId: string) => [hostId, "linear-issue", "inbox-unread"],
  workspaces: (hostId: string) => [hostId, "linear-issue", "workspaces"],
};

type InboxData = { items: InboxItem[]; truncated: boolean; inboxUrl: string };

export function useInbox(hostId: string, view: InboxView, enabled: boolean) {
  const list = useRpc(inboxRpc);
  return useQuery({
    queryKey: inboxKeys.view(hostId, view),
    queryFn: () => list({ view }),
    enabled,
    staleTime: 20_000,
    refetchInterval: POLL_MS,
  });
}

/** Unread groups in the inbox; nothing without a key. */
export function useUnreadCount(hostId: string) {
  const count = useRpc(unreadCountRpc);
  const connected = !!useConnection(hostId).data?.source;
  return useQuery({
    queryKey: inboxKeys.unread(hostId),
    queryFn: () => count({}),
    enabled: connected,
    staleTime: 20_000,
    refetchInterval: POLL_MS,
  });
}

export interface ActionInput {
  action: InboxAction;
  items: InboxItem[];
  /** When a snooze ends. */
  until?: Date;
}

/** How an action changes a cached view at once, before Linear answers. */
function patch(view: InboxView, data: InboxData, { action, items }: ActionInput, now: string): InboxData {
  const ids = new Set(items.map((item) => item.id));
  const hit = (item: InboxItem) => ids.has(item.id);
  const drop = (keep: (item: InboxItem) => boolean) => ({ ...data, items: data.items.filter(keep) });
  switch (action) {
    case "read":
      return { ...data, items: data.items.map((item) => (hit(item) ? { ...item, readAt: item.readAt ?? now } : item)) };
    case "unread":
      return { ...data, items: data.items.map((item) => (hit(item) ? { ...item, readAt: null } : item)) };
    case "archive":
      return view === "archived" ? data : drop((item) => !hit(item));
    case "snooze":
      return view === "inbox" || view === "unread" ? drop((item) => !hit(item)) : data;
    case "unsnooze":
      return view === "snoozed" ? drop((item) => !hit(item)) : data;
    case "unarchive":
      return view === "archived" ? drop((item) => !hit(item)) : data;
    case "unsubscribe":
      return data;
  }
}

function patchAll(queries: QueryClient, hostId: string, input: ActionInput) {
  const now = new Date().toISOString();
  for (const view of ["inbox", "unread", "snoozed", "archived"] as const)
    queries.setQueryData<InboxData>(inboxKeys.view(hostId, view), (data) => (data ? patch(view, data, input, now) : data));
  const unreadHit = input.items.filter((item) => !item.readAt).length;
  const change =
    input.action === "read" || input.action === "archive" || input.action === "snooze"
      ? -unreadHit
      : input.action === "unread"
        ? input.items.filter((item) => item.readAt).length
        : 0;
  if (change)
    queries.setQueryData<{ count: number; more: boolean }>(inboxKeys.unread(hostId), (data) =>
      data ? { ...data, count: Math.max(0, data.count + change) } : data,
    );
}

/**
 * Reads, archives, snoozes or unsubscribes. The inbox shows the change at once; Linear's lists
 * replace it afterwards, also when Linear refused.
 */
export function useInboxAction(hostId: string) {
  const act = useRpc(inboxActionRpc);
  const queries = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, items, until }: ActionInput) => {
      if (action === "unsubscribe") {
        const issueIds = [...new Set(items.map((item) => item.subject.issueId).filter((id): id is string => !!id))];
        return act({ action, issueIds });
      }
      return act({ action, ids: items.map((item) => item.id), until: until?.toISOString() });
    },
    onMutate: async (input) => {
      await queries.cancelQueries({ queryKey: inboxKeys.all(hostId) });
      patchAll(queries, hostId, input);
    },
    onSettled: () => {
      void queries.invalidateQueries({ queryKey: inboxKeys.all(hostId) });
      void queries.invalidateQueries({ queryKey: inboxKeys.unread(hostId) });
    },
  });
}

export interface LinkedWorkspace {
  id: string;
  title: string;
}

/**
 * The workspaces on this host about each issue: linked by hand, or named in their title, the way
 * the pill finds them. Keyed by identifier.
 */
export function useIssueWorkspaces(hostId: string, enabled: boolean) {
  const paseo = usePaseo();
  const teamKeys = useConnection(hostId).data?.teamKeys;
  return useQuery({
    queryKey: [...inboxKeys.workspaces(hostId), teamKeys?.join(",") ?? ""],
    enabled: enabled && !!teamKeys?.length,
    staleTime: 60_000,
    queryFn: async () => {
      const { entries } = await paseo.workspaces.list();
      const byIssue = new Map<string, LinkedWorkspace[]>();
      for (const workspace of entries) {
        if (workspace.archivingAt) continue;
        const title = workspace.title || workspace.name;
        const { identifier } = workspaceIssue(title, workspace.metadata?.[LINK_KEY], teamKeys!);
        if (!identifier) continue;
        byIssue.set(identifier, [...(byIssue.get(identifier) ?? []), { id: workspace.id, title }]);
      }
      return byIssue;
    },
  });
}
