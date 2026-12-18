import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  type PluginPopoverProps,
  useRpc,
  useSettings,
} from "@getpaseo/plugin/client";
import { ComposerPill, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef } from "react";
import { Text, View } from "react-native";
import { claimAutoOpenRpc, preferences } from "../shared/contracts";
import { errorMessage, useConnection, useIssue, useSetLink, useWorkspaceIssue } from "./data";
import { hasIssueTab, openIssueTab } from "./open";
import { IssueSearch } from "./search";

/** The issue's status as a dot in its Linear color, the way Linear shows it. */
function statusDot(color: string) {
  return function StatusDot({ size }: { size: number }) {
    const dot = Math.round(size * 0.6);
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
      </View>
    );
  };
}

/** The popover of the Link issue pill: search, pick, and the workspace is linked. */
function linkPopover(workspaceId: string) {
  return function LinkPopover({ theme, host, layout, close }: PluginPopoverProps) {
    const setLink = useSetLink(workspaceId);
    return (
      <View style={{ flex: 1, minHeight: 0, padding: 12, gap: 8 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "600" }}>
          Link a Linear issue
        </Text>
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
          <IssueSearch
            theme={theme}
            hostId={host.id}
            autoFocus={!layout.compact}
            onPick={async (issue) => {
              await setLink(issue.identifier);
              close();
            }}
          />
        </ScrollView>
      </View>
    );
  };
}

/**
 * The pill above each chat of a workspace whose title names a Linear issue, like
 * "Venue filter EC-2588": its identifier and status. Pressing it opens the issue tab.
 */
export function issuePill(client: PluginClientContext) {
  return function IssuePill({ host, workspaceId, openPopover }: PluginComposerPillItemProps) {
    const { identifier } = useWorkspaceIssue(host.id, workspaceId);
    const connected = !!useConnection(host.id).data?.teamKeys.length;
    const LinkPopover = useMemo(() => linkPopover(workspaceId), [workspaceId]);
    const { data: issue } = useIssue(host.id, identifier);
    const settings = useSettings(preferences);
    const ready = settings.status === "ready";
    const autoOpen = ready && settings.values.autoOpen;
    const linkPill = !ready || settings.values.linkPill;
    const placement = ready ? settings.values.placement : "tab";
    const claim = useRpc(claimAutoOpenRpc);
    const toast = useToast();
    const icon = useMemo(() => (issue ? statusDot(issue.state.color) : "SquareKanban"), [issue?.state.color]);

    // The first time a workspace with an issue shows a chat, its issue tab opens in the background,
    // once: the daemon remembers the workspace, so a tab you closed stays closed, also on other
    // clients.
    const tried = useRef<string | null>(null);
    useEffect(() => {
      if (!autoOpen || !identifier || tried.current === workspaceId) return;
      tried.current = workspaceId;
      void claim({ workspaceId })
        .then(({ first }) => {
          if (first && !hasIssueTab(client, workspaceId))
            openIssueTab(client, workspaceId, identifier, { placement, intent: "background" });
        })
        .catch((error) => console.error("opening the issue tab failed:", error));
    }, [autoOpen, identifier, workspaceId, claim, placement]);

    if (!identifier) {
      if (!connected || !linkPill) return null;
      return (
        <ComposerPill
          icon="Link2"
          label="Link issue"
          title="Link this workspace to a Linear issue"
          onPress={() => openPopover(LinkPopover)}
        />
      );
    }
    const label = issue ? `${identifier} · ${issue.state.name}` : identifier;
    return (
      <ComposerPill
        icon={icon}
        label={label}
        title={issue ? `${identifier}: ${issue.title}` : `Linear issue ${identifier}`}
        onPress={() => {
          try {
            openIssueTab(client, workspaceId, identifier, { placement });
          } catch (error) {
            toast.error(errorMessage(error));
          }
        }}
      />
    );
  };
}
