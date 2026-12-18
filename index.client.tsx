import type { PluginClientContext } from "@getpaseo/plugin/client";
import { INBOX_SCREEN, InboxSidebarItem, inboxScreen } from "./client/inbox";
import { panelParams, IssuePanel } from "./client/panel";
import { issuePill } from "./client/pill";
import { AccountSettings } from "./client/settings";
import { NewWorkspaceIssue } from "./client/new-workspace";
import { PANEL_ID, openIssueTab } from "./client/open";
import { settingsRpc } from "@getpaseo/plugin";
import { connectionRpc, LINK_KEY, preferences } from "./shared/contracts";
import { workspaceIssue } from "./shared/identifier";

export default function contribute(client: PluginClientContext) {
  const removers = [
    client.addScreen({ id: INBOX_SCREEN, title: "Linear inbox", Component: inboxScreen(client) }),
    client.addSidebarHeaderItem({ id: INBOX_SCREEN, title: "Linear inbox", Component: InboxSidebarItem }),
    client.addCommandCenterItem({
      id: "open-inbox",
      title: "Open the Linear inbox",
      icon: "Inbox",
      keywords: ["linear", "inbox", "notifications"],
      context: "global",
      onSelect({ openScreen }) {
        openScreen({ screenId: INBOX_SCREEN });
      },
    }),
    client.addWorkspacePanel({
      id: PANEL_ID,
      title: "Linear issue",
      icon: "SquareKanban",
      params: panelParams,
      Component: IssuePanel,
    }),
    client.addComposerPillItem({ id: "issue", title: "Linear issue", Component: issuePill(client) }),
    client.addSettingsScreen({
      id: "account",
      title: "Linear issue",
      icon: "KeyRound",
      Component: AccountSettings,
    }),
    client.addCommandCenterItem({
      id: "open-issue",
      title: "Open this workspace's Linear issue",
      icon: "SquareKanban",
      keywords: ["linear", "issue", "ticket"],
      context: "workspace",
      async onSelect({ workspace, rpc }) {
        const [{ teamKeys }, placement] = await Promise.all([
          rpc(connectionRpc, {}),
          rpc(settingsRpc(preferences.id).read, {}).then(
            (stored) =>
              preferences.schema.safeParse(stored.status === "ready" ? stored.values : {}).data?.placement ??
              "tab",
            () => "tab" as const,
          ),
        ]);
        // without an issue the tab offers to link one
        const { identifier } = workspaceIssue(
          workspace.title || workspace.name,
          workspace.metadata?.[LINK_KEY],
          teamKeys,
        );
        openIssueTab(client, workspace.id, identifier ?? undefined, { placement });
      },
    }),
  ];
  // apps older than the New workspace items API go without the field
  if (typeof client.addNewWorkspaceItem === "function")
    removers.push(client.addNewWorkspaceItem({ id: "issue", Component: NewWorkspaceIssue }));
  return () => {
    for (const remove of removers) remove();
  };
}
