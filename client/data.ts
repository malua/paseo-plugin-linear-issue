import { useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { connectionRpc, issueRpc } from "../shared/contracts";
import { firstIdentifier } from "../shared/identifier";

// The app shares one query cache between its plugins and hosts: keys start with the host.
export const keys = {
  connection: (hostId: string) => [hostId, "linear-issue", "connection"],
  issue: (hostId: string, identifier: string) => [hostId, "linear-issue", "issue", identifier],
};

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
 * The issue a workspace is about: the first identifier in its title whose team exists in the
 * connected Linear workspace. Null without a key, before the teams are known, or without one.
 */
export function useWorkspaceIssue(hostId: string, workspaceId: string): string | null {
  const title = useWorkspace(workspaceId, (workspace) => workspace.title || workspace.name);
  const { data } = useConnection(hostId);
  if (!data?.teamKeys.length) return null;
  return firstIdentifier(title, data.teamKeys);
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
