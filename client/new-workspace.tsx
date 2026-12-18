import { type PluginNewWorkspaceItemProps, useNewWorkspace, useRpc } from "@getpaseo/plugin/client";
import { Combobox, type ComboboxItem } from "@getpaseo/plugin/client/ui";
import { useRef, useState } from "react";
import { LINK_KEY, searchRpc } from "../shared/contracts";
import { useConnection } from "./data";

interface Item extends ComboboxItem {
  /** Linear's branch name for the issue; empty for "No issue". */
  branchName: string;
}

const NONE: Item = { id: "", label: "No issue", branchName: "" };

/**
 * A Linear issue field on the New workspace screen. The picked issue is linked to the workspace it
 * creates, and a new worktree's branch takes Linear's name for the issue, so a pull request from it
 * shows up on the issue. A branch you typed yourself is kept.
 */
export function NewWorkspaceIssue({ host }: PluginNewWorkspaceItemProps) {
  const newWorkspace = useNewWorkspace();
  const search = useRpc(searchRpc);
  const connected = !!useConnection(host.id).data?.teamKeys.length;
  const [picked, setPicked] = useState<Item | null>(null);
  // the branch this field set, so picking another issue may replace it
  const ourBranch = useRef<string | null>(null);
  if (!connected) return null;

  const link = newWorkspace.metadata[LINK_KEY];
  const value = typeof link === "string" ? (picked?.id === link ? picked : { id: link, label: link }) : null;

  return (
    <Combobox<Item>
      title="Linear issue"
      icon="SquareKanban"
      value={value}
      search={async ({ query }) => {
        const { issues } = await search({ query });
        const items = issues.map((issue) => ({
          id: issue.identifier,
          label: `${issue.identifier} ${issue.title}`,
          description: issue.state.name,
          branchName: issue.branchName,
        }));
        return value && !query ? [NONE, ...items] : items;
      }}
      onSelect={async ({ item }) => {
        await newWorkspace.setMetadata({ [LINK_KEY]: item.id || null });
        setPicked(item.id ? item : null);
        const { branch } = newWorkspace;
        if (branch === null || branch === ourBranch.current) {
          const next = item.branchName || null;
          await newWorkspace.setBranch(next);
          ourBranch.current = next;
        }
      }}
    />
  );
}
