import type { PluginClientContext } from "@getpaseo/plugin/client";
import { panelParams, IssuePanel } from "./client/panel";
import { issuePill } from "./client/pill";
import { AccountSettings } from "./client/settings";
import { PANEL_ID, openIssueTab } from "./client/open";
import { settingsRpc } from "@getpaseo/plugin";
import { connectionRpc, preferences } from "./shared/contracts";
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
        const [{ teamKeys }, placement] = await Promise.all([
          rpc(connectionRpc, {}),
          rpc(settingsRpc(preferences.id).read, {}).then(
            (stored) =>
              preferences.schema.safeParse(stored.status === "ready" ? stored.values : {}).data?.placement ??
              "tab",
            () => "tab" as const,
          ),
        ]);
        // without an identifier the tab says how to name one
        const identifier = firstIdentifier(workspace.title || workspace.name, teamKeys) ?? undefined;
        openIssueTab(client, workspace.id, identifier, { placement });
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
