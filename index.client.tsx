import type { PluginClientContext } from "@getpaseo/plugin/client";
import { panelParams, IssuePanel } from "./client/panel";
import { issuePill } from "./client/pill";
import { AccountSettings } from "./client/settings";
import { PANEL_ID, openIssueTab } from "./client/open";
import { connectionRpc } from "./shared/contracts";
import { firstIdentifier } from "./shared/identifier";

export default function contribute(client: PluginClientContext) {
  const removers = [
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
        const { teamKeys } = await rpc(connectionRpc, {});
        const identifier = firstIdentifier(workspace.title || workspace.name, teamKeys);
        // without one, the tab says how to name it
        if (identifier) openIssueTab(client, workspace.id, identifier);
        else
          client.workspaceLayout(workspace.id).open({ panelId: PANEL_ID }, { placement: { type: "beside" } });
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
