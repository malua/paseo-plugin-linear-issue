import type { PluginClientContext } from "@getpaseo/plugin/client";
import type { Preferences } from "../shared/contracts";

export const PANEL_ID = "issue";

/**
 * Opens the workspace's issue tab: next to the chat's tab, or in a pane beside it, as Settings say;
 * on a phone, over the chat. `background` adds it without switching to it. One issue tab per
 * workspace: an open one stays where it is and shows this issue.
 */
export function openIssueTab(
  client: PluginClientContext,
  workspaceId: string,
  identifier: string | undefined,
  { placement, intent = "reveal" }: { placement: Preferences["placement"]; intent?: "reveal" | "background" },
) {
  return client
    .workspaceLayout(workspaceId)
    .open(
      { panelId: PANEL_ID, params: { identifier } },
      { placement: { type: placement === "split" ? "beside" : "focused" }, intent },
    );
}

/** Whether this workspace has its issue tab open on this client. */
export function hasIssueTab(client: PluginClientContext, workspaceId: string): boolean {
  return client
    .workspaceLayout(workspaceId)
    .get()
    .tabs.some((tab) => tab.panelId.endsWith(`/${PANEL_ID}`));
}
