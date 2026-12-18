import type { PluginClientContext } from "@getpaseo/plugin/client";

export const PANEL_ID = "issue";

/**
 * Opens the workspace's issue tab beside the chat; on a phone, over it. `background` leaves the
 * focus where it is. One issue tab per workspace: opening another issue retargets it.
 */
export function openIssueTab(
  client: PluginClientContext,
  workspaceId: string,
  identifier: string,
  intent: "reveal" | "background" = "reveal",
) {
  return client
    .workspaceLayout(workspaceId)
    .open({ panelId: PANEL_ID, params: { identifier } }, { placement: { type: "beside" }, intent });
}

/** Whether this workspace has its issue tab open on this client. */
export function hasIssueTab(client: PluginClientContext, workspaceId: string): boolean {
  return client
    .workspaceLayout(workspaceId)
    .get()
    .tabs.some((tab) => tab.panelId.endsWith(`/${PANEL_ID}`));
}
