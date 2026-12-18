import type { PluginTheme } from "@getpaseo/plugin";
import {
  openExternalUrl,
  type PluginClientContext,
  type PluginScreenProps,
  type PluginSidebarItemProps,
  useSettings,
} from "@getpaseo/plugin/client";
import { FlatList, Icon, Markdown, ScrollView, SidebarRow, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { preferences } from "../shared/contracts";
import {
  applyFilter,
  CATEGORIES,
  categoryLabel,
  countBy,
  inboxPreferences,
  NO_FILTER,
  sentence,
  snoozeUntil,
  type InboxFilter,
  type InboxItem,
  type InboxPreferences,
  type InboxView,
} from "../shared/inbox";
import { errorMessage, useConnection, useReadOnly } from "./data";
import { ago } from "./format";
import { useInbox, useInboxAction, useIssueWorkspaces, useUnreadCount, type ActionInput } from "./inbox-data";
import { openIssueTab } from "./open";
import { IssueDetail } from "./panel";
import { ChoiceModal, type Choice } from "./search";

export const INBOX_SCREEN = "inbox";

const VIEWS: { view: InboxView; label: string }[] = [
  { view: "inbox", label: "Inbox" },
  { view: "unread", label: "Unread" },
  { view: "snoozed", label: "Snoozed" },
  { view: "archived", label: "Archive" },
];

const KIND_ICONS: Record<string, string> = {
  project: "Box",
  initiative: "Target",
  document: "FileText",
  pullRequest: "GitPullRequest",
  customer: "Building2",
  post: "Megaphone",
  other: "Bell",
};

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(theme: PluginTheme, compact: boolean) {
  const c = theme.colors;
  return {
    screen: { flex: 1, backgroundColor: c.surface0 },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    wrap: { flexDirection: "row" as const, flexWrap: "wrap" as const, alignItems: "center" as const, gap: 6 },
    toolbar: {
      paddingHorizontal: compact ? 12 : 16,
      paddingVertical: 10,
      gap: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    text: { color: c.foreground, fontSize: 14 },
    strong: { color: c.foreground, fontSize: 14, fontWeight: "600" as const },
    muted: { color: c.foregroundMuted, fontSize: 13 },
    small: { color: c.foregroundMuted, fontSize: 12 },
    title: { color: c.foreground, fontSize: compact ? 18 : 20, fontWeight: "600" as const },
    chip: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
    },
    chipOn: { backgroundColor: c.accent, borderColor: c.accent },
    chipText: { color: c.foreground, fontSize: 12 },
    chipTextOn: { color: c.accentForeground, fontSize: 12 },
    iconButton: { padding: 6, borderRadius: 6 },
    input: {
      color: c.foreground,
      backgroundColor: c.surface1,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 7,
      fontSize: 14,
      flex: 1,
      minWidth: 160,
    },
    item: {
      flexDirection: "row" as const,
      gap: 10,
      paddingHorizontal: compact ? 12 : 14,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    card: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
      backgroundColor: c.surface1,
      padding: 12,
      gap: 8,
    },
    center: { flex: 1, alignItems: "center" as const, justifyContent: "center" as const, padding: 24, gap: 12 },
    divider: { height: 1, backgroundColor: c.border },
  };
}

function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

function Avatar({ item, theme, size = 24 }: { item: InboxItem; theme: PluginTheme; size?: number }) {
  const style = { width: size, height: size, borderRadius: size / 2, backgroundColor: theme.colors.surface2 };
  if (item.actor?.avatarUrl) return <Image source={{ uri: item.actor.avatarUrl }} style={style} />;
  return (
    <View style={[style, { alignItems: "center", justifyContent: "center" }]}>
      {item.actor ? (
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: size * 0.45, fontWeight: "600" }}>
          {item.actor.name.slice(0, 1).toUpperCase()}
        </Text>
      ) : (
        <Icon name="Bell" size={size * 0.55} color={theme.colors.foregroundMuted} />
      )}
    </View>
  );
}

/** The issue's status dot, or an icon for what else it is about. */
function SubjectMark({ item, theme }: { item: InboxItem; theme: PluginTheme }) {
  const { state, kind, color } = item.subject;
  if (state) return <Dot color={state.color} />;
  return <Icon name={KIND_ICONS[kind] ?? "Bell"} size={13} color={color ?? theme.colors.foregroundMuted} />;
}

function Toggle({
  styles,
  on,
  label,
  icon,
  theme,
  onPress,
}: {
  styles: Styles;
  on: boolean;
  label: string;
  icon?: string;
  theme: PluginTheme;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.chip,
        on ? styles.chipOn : hovered ? { backgroundColor: theme.colors.surface2 } : null,
      ]}
    >
      {icon ? <Icon name={icon} size={12} color={on ? theme.colors.accentForeground : theme.colors.foregroundMuted} /> : null}
      <Text style={on ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </Pressable>
  );
}

function IconButton({
  styles,
  theme,
  icon,
  label,
  disabled,
  onPress,
}: {
  styles: Styles;
  theme: PluginTheme;
  icon: string;
  label: string;
  disabled?: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.iconButton,
        hovered && !disabled ? { backgroundColor: theme.colors.surface2 } : null,
      ]}
    >
      <Icon name={icon} size={16} color={disabled ? theme.colors.border : theme.colors.foregroundMuted} />
    </Pressable>
  );
}

/** A labelled button for the reading pane's actions. */
function ActionButton({
  styles,
  theme,
  icon,
  label,
  onPress,
}: {
  styles: Styles;
  theme: PluginTheme;
  icon: string;
  label: string;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.chip,
        hovered ? { backgroundColor: theme.colors.surface2 } : null,
      ]}
    >
      <Icon name={icon} size={13} color={theme.colors.foregroundMuted} />
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const at = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });

function Row({
  item,
  view,
  selected,
  styles,
  theme,
  onPress,
}: {
  item: InboxItem;
  view: InboxView;
  selected: boolean;
  styles: Styles;
  theme: PluginTheme;
  onPress(): void;
}) {
  const unread = !item.readAt;
  const { identifier, title } = item.subject;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread. " : ""}${identifier ?? ""} ${title}. ${sentence(item)}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.item,
        { backgroundColor: selected ? theme.colors.surface2 : hovered ? theme.colors.surface1 : "transparent" },
      ]}
    >
      <View style={{ width: 6, paddingTop: 9 }}>{unread ? <Dot color={theme.colors.accent} size={6} /> : null}</View>
      <Avatar item={item} theme={theme} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={styles.row}>
          <SubjectMark item={item} theme={theme} />
          {identifier ? <Text style={styles.small}>{identifier}</Text> : null}
          <Text style={[unread ? styles.strong : styles.text, { flex: 1, fontSize: 13 }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
        <Text style={styles.muted} numberOfLines={1}>
          {sentence(item)}
        </Text>
      </View>
      <Text style={styles.small}>
        {view === "snoozed" && item.snoozedUntilAt ? `until ${at(item.snoozedUntilAt)}` : ago(item.createdAt)}
      </Text>
    </Pressable>
  );
}

/** What happened, what it is about, and what can be done about it. */
function Detail({
  client,
  item,
  view,
  hostId,
  styles,
  theme,
  compact,
  act,
  readOnly,
  openWorkspace,
}: {
  client: PluginClientContext;
  item: InboxItem;
  view: InboxView;
  hostId: string;
  styles: Styles;
  theme: PluginTheme;
  compact: boolean;
  act(input: ActionInput): void;
  /** Read-only is on: nothing that changes Linear is offered. */
  readOnly: boolean;
  openWorkspace?: (workspaceId: string) => void;
}) {
  const toast = useToast();
  const [menu, setMenu] = useState<"snooze" | "workspaces" | null>(null);
  const identifier = item.subject.identifier;
  const workspaces = useIssueWorkspaces(hostId, !!identifier && !!openWorkspace).data?.get(identifier ?? "") ?? [];
  const settings = useSettings(preferences);
  const placement = settings.status === "ready" ? settings.values.placement : "tab";
  const open = (url: string) => void openExternalUrl(url).catch((error) => toast.error(errorMessage(error)));

  const goTo = (workspaceId: string) => {
    if (!openWorkspace || !identifier) return;
    openWorkspace(workspaceId);
    try {
      openIssueTab(client, workspaceId, identifier, { placement });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const snoozeChoices: Choice[] = (
    [
      ["hour", "In an hour"],
      ["evening", "This evening"],
      ["tomorrow", "Tomorrow"],
      ["week", "Next week"],
    ] as const
  ).map(([preset, label]) => {
    const until = snoozeUntil(preset);
    return {
      key: preset,
      label: `${label} · ${at(until.toISOString())}`,
      icon: "Clock",
      onPress: () => act({ action: "snooze", items: [item], until }),
    };
  });

  return (
    <View style={{ gap: 0 }}>
      <View style={{ padding: compact ? 16 : 24, paddingBottom: 8, gap: 12, maxWidth: 860, width: "100%", alignSelf: "center" }}>
        <View style={[styles.row, { justifyContent: "space-between" }]}>
          <View style={[styles.row, { flex: 1 }]}>
            <SubjectMark item={item} theme={theme} />
            <Text style={styles.muted} numberOfLines={1}>
              {item.subject.identifier ?? item.subject.kind[0].toUpperCase() + item.subject.kind.slice(1)}
              {" · "}
              {categoryLabel(item.category)}
            </Text>
          </View>
          <IconButton styles={styles} theme={theme} icon="ExternalLink" label="Open in Linear" onPress={() => open(item.subject.url)} />
        </View>
        {item.subject.kind !== "issue" ? <Text style={styles.title}>{item.subject.title}</Text> : null}

        <View style={styles.wrap}>
          {readOnly ? null : item.readAt ? (
            <ActionButton styles={styles} theme={theme} icon="CircleDot" label="Mark unread" onPress={() => act({ action: "unread", items: [item] })} />
          ) : (
            <ActionButton styles={styles} theme={theme} icon="CircleCheck" label="Mark read" onPress={() => act({ action: "read", items: [item] })} />
          )}
          {readOnly ? null : view === "snoozed" ? (
            <ActionButton styles={styles} theme={theme} icon="AlarmClockOff" label="Unsnooze" onPress={() => act({ action: "unsnooze", items: [item] })} />
          ) : view !== "archived" ? (
            <ActionButton styles={styles} theme={theme} icon="Clock" label="Snooze" onPress={() => setMenu("snooze")} />
          ) : null}
          {readOnly ? null : view === "archived" ? (
            <ActionButton styles={styles} theme={theme} icon="ArchiveRestore" label="Unarchive" onPress={() => act({ action: "unarchive", items: [item] })} />
          ) : (
            <ActionButton styles={styles} theme={theme} icon="Archive" label="Archive" onPress={() => act({ action: "archive", items: [item] })} />
          )}
          {item.subject.issueId && !readOnly ? (
            <ActionButton
              styles={styles}
              theme={theme}
              icon="BellOff"
              label="Unsubscribe"
              onPress={() => act({ action: "unsubscribe", items: [item] })}
            />
          ) : null}
          {workspaces.length ? (
            <ActionButton
              styles={styles}
              theme={theme}
              icon="SquareArrowOutUpRight"
              label={workspaces.length === 1 ? `Open in ${workspaces[0].title}` : `Open in a workspace (${workspaces.length})`}
              onPress={() => (workspaces.length === 1 ? goTo(workspaces[0].id) : setMenu("workspaces"))}
            />
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Avatar item={item} theme={theme} size={20} />
            <Text style={[styles.text, { flex: 1 }]}>{sentence(item)}</Text>
            <Text style={styles.small}>{ago(item.createdAt)}</Text>
          </View>
          {item.body ? <Markdown>{item.body}</Markdown> : null}
          {item.snoozedUntilAt && view === "snoozed" ? (
            <Text style={styles.small}>Snoozed until {at(item.snoozedUntilAt)}</Text>
          ) : null}
          {item.bodyUrl ? (
            <Pressable accessibilityRole="link" onPress={() => open(item.bodyUrl!)}>
              <Text style={{ color: theme.colors.accent, fontSize: 13 }}>View in Linear</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {identifier ? <IssueDetail hostId={hostId} identifier={identifier} theme={theme} compact={compact} /> : null}

      <ChoiceModal theme={theme} title="Snooze until" open={menu === "snooze"} onClose={() => setMenu(null)} choices={snoozeChoices} />
      <ChoiceModal
        theme={theme}
        title={`Workspaces about ${identifier ?? ""}`}
        open={menu === "workspaces"}
        onClose={() => setMenu(null)}
        choices={workspaces.map((workspace) => ({
          key: workspace.id,
          label: workspace.title,
          icon: "SquareTerminal",
          onPress: () => goTo(workspace.id),
        }))}
      />
    </View>
  );
}

function Filters({
  styles,
  theme,
  items,
  filter,
  setFilter,
}: {
  styles: Styles;
  theme: PluginTheme;
  items: InboxItem[];
  filter: InboxFilter;
  setFilter(change: (filter: InboxFilter) => InboxFilter): void;
}) {
  const categories = countBy(items, (item) => item.category);
  const ordered = [
    ...Object.keys(CATEGORIES).filter((category) => categories.has(category)),
    ...[...categories.keys()].filter((category) => !(category in CATEGORIES)),
  ];
  // a category picked before the list changed stays visible, so it can be turned off
  for (const category of filter.categories) if (!ordered.includes(category)) ordered.push(category);
  const teams = countBy(items, (item) => item.subject.team);
  const teamKeys = [...new Set([...teams.keys(), ...filter.teams])].sort();
  const toggle = (list: readonly string[], value: string) =>
    list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
  const active = filter.categories.length || filter.teams.length || filter.text;
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.wrap}>
        {ordered.map((category) => (
          <Toggle
            key={category}
            styles={styles}
            theme={theme}
            on={filter.categories.includes(category)}
            label={`${categoryLabel(category)} ${categories.get(category) ?? 0}`}
            onPress={() => setFilter((current) => ({ ...current, categories: toggle(current.categories, category) }))}
          />
        ))}
      </View>
      {teamKeys.length > 1 ? (
        <View style={styles.wrap}>
          <Text style={styles.small}>Team</Text>
          {teamKeys.map((team) => (
            <Toggle
              key={team}
              styles={styles}
              theme={theme}
              on={filter.teams.includes(team)}
              label={`${team} ${teams.get(team) ?? 0}`}
              onPress={() => setFilter((current) => ({ ...current, teams: toggle(current.teams, team) }))}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.wrap}>
        <Toggle
          styles={styles}
          theme={theme}
          on={filter.order === "oldest"}
          icon="ArrowUpDown"
          label={filter.order === "newest" ? "Newest first" : "Oldest first"}
          onPress={() => setFilter((current) => ({ ...current, order: current.order === "newest" ? "oldest" : "newest" }))}
        />
        <Toggle
          styles={styles}
          theme={theme}
          on={filter.unreadFirst}
          icon="ListOrdered"
          label="Unread first"
          onPress={() => setFilter((current) => ({ ...current, unreadFirst: !current.unreadFirst }))}
        />
        {active ? (
          <Pressable accessibilityRole="button" onPress={() => setFilter((current) => ({ ...NO_FILTER, order: current.order, unreadFirst: current.unreadFirst }))}>
            <Text style={{ color: theme.colors.accent, fontSize: 12 }}>Clear filters</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Linear's inbox: notifications to read, filter, snooze, archive, and the issue beside each. */
export function inboxScreen(client: PluginClientContext) {
  return function InboxScreen({ theme, layout, host, params, navigation }: PluginScreenProps) {
    const compact = layout.compact;
    const styles = useMemo(() => makeStyles(theme, compact), [theme, compact]);
    const toast = useToast();
    const connection = useConnection(host.id);
    const [view, setView] = useState<InboxView>("inbox");
    const [filter, setFilter] = useState<InboxFilter>(NO_FILTER);
    const [showFilters, setShowFilters] = useState(!compact);
    const [selectedId, setSelectedId] = useState<string | null>(params.id ?? null);
    const [confirm, setConfirm] = useState<"archiveRead" | null>(null);
    const snapshot = useRef<InboxItem | null>(null);
    const inbox = useInbox(host.id, view, !!connection.data?.source);
    const action = useInboxAction(host.id);
    const readOnly = useReadOnly();

    // the view and filters outlast closing the inbox, on each device
    const remembered = useSettings(inboxPreferences);
    const [restored, setRestored] = useState(false);
    useEffect(() => {
      if (restored || remembered.status === "loading") return;
      if (remembered.status === "ready") {
        const { view: savedView, ...saved } = remembered.values;
        // a push notification's tap asked for the inbox
        if (!params.id) setView(savedView);
        setFilter((current) => ({ ...current, ...saved }));
      }
      setRestored(true);
    }, [remembered.status]);
    const kept: InboxPreferences = {
      view,
      categories: [...filter.categories],
      teams: [...filter.teams],
      order: filter.order,
      unreadFirst: filter.unreadFirst,
    };
    const keptJson = JSON.stringify(kept);
    const revision = remembered.status === "ready" ? remembered.revision : null;
    useEffect(() => {
      // waits for a save under way, then saves again if something changed meanwhile
      if (!restored || remembered.status !== "ready" || remembered.saving) return;
      if (JSON.stringify(remembered.values) === keptJson) return;
      void remembered.save(kept, remembered.revision);
    }, [restored, keptJson, revision, remembered.saving]);

    // a push notification's tap opens the inbox at its notification
    useEffect(() => {
      if (params.id) {
        setView("inbox");
        setSelectedId(params.id);
      }
    }, [params.id]);

    const all = inbox.data?.items ?? [];
    const items = useMemo(() => applyFilter(all, filter), [all, filter]);
    const found = selectedId ? all.find((item) => item.id === selectedId) : undefined;
    // a read notification leaves the Unread list on the next fetch: the pane keeps showing it
    if (found) snapshot.current = found;
    const selected = found ?? (snapshot.current?.id === selectedId ? snapshot.current : null);

    const act = (input: ActionInput) => {
      if (input.action === "archive" || input.action === "snooze" || input.action === "unsnooze" || input.action === "unarchive") {
        // on to the next one, as Linear does
        const index = items.findIndex((item) => item.id === selectedId);
        const leaving = new Set(input.items.map((item) => item.id));
        if (selectedId && leaving.has(selectedId)) {
          const rest = items.filter((item) => !leaving.has(item.id));
          const next = rest[Math.min(Math.max(index, 0), rest.length - 1)];
          setSelectedId(compact ? null : (next?.id ?? null));
        }
      }
      action.mutate(input, {
        onSuccess: ({ failed }) => {
          if (failed) toast.error(`Linear didn't change ${failed} of them`);
          else if (input.action === "unsubscribe") toast.show("Unsubscribed: no more notifications about this issue");
        },
        onError: (error) => toast.error(errorMessage(error)),
      });
    };

    // reading a notification marks it read, as in Linear
    const marked = useRef<string | null>(null);
    useEffect(() => {
      if (readOnly || !selected || selected.readAt || marked.current === selected.id) return;
      marked.current = selected.id;
      act({ action: "read", items: [selected] });
    }, [selected?.id, selected?.readAt, readOnly]);

    const unreadVisible = items.filter((item) => !item.readAt);
    const readVisible = items.filter((item) => item.readAt);

    if (connection.data && !connection.data.source)
      return (
        <View style={[styles.screen, styles.center]}>
          <Icon name="Inbox" size={28} color={theme.colors.foregroundMuted} />
          <Text style={[styles.muted, { textAlign: "center" }]}>
            Add a Linear API key to see your Linear inbox here.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => client.openSettings("account")}>
            <Text style={{ color: theme.colors.accent }}>Open the plugin's settings</Text>
          </Pressable>
        </View>
      );

    const openWorkspace = navigation
      ? (workspaceId: string) => navigation.openWorkspace({ workspaceId, serverId: host.id })
      : undefined;

    const detail = selected ? (
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
        {compact ? (
          <Pressable accessibilityRole="button" onPress={() => setSelectedId(null)} style={[styles.row, { padding: 12 }]}>
            <Icon name="ChevronLeft" size={16} color={theme.colors.foregroundMuted} />
            <Text style={styles.muted}>Inbox</Text>
          </Pressable>
        ) : null}
        <Detail
          key={selected.id}
          client={client}
          item={selected}
          view={view}
          hostId={host.id}
          styles={styles}
          theme={theme}
          compact={compact}
          act={act}
          readOnly={readOnly}
          openWorkspace={openWorkspace}
        />
      </ScrollView>
    ) : (
      <View style={styles.center}>
        <Icon name="Inbox" size={28} color={theme.colors.border} />
        <Text style={styles.muted}>{items.length ? "Pick a notification to read it here." : ""}</Text>
      </View>
    );

    const list = (
      <View style={{ flex: 1, minHeight: 0 }}>
        <View style={styles.toolbar}>
          <View style={[styles.row, { justifyContent: "space-between" }]}>
            <View style={[styles.row, { flexWrap: "wrap", flex: 1 }]}>
              {VIEWS.map(({ view: option, label }) => (
                <Toggle
                  key={option}
                  styles={styles}
                  theme={theme}
                  on={view === option}
                  label={label}
                  onPress={() => {
                    setView(option);
                    if (!compact) setSelectedId(null);
                  }}
                />
              ))}
            </View>
            <View style={styles.row}>
              <IconButton
                styles={styles}
                theme={theme}
                icon="ListFilter"
                label={showFilters ? "Hide filters" : "Show filters"}
                onPress={() => setShowFilters((shown) => !shown)}
              />
              {!readOnly && (view === "inbox" || view === "unread") ? (
                <>
                  <IconButton
                    styles={styles}
                    theme={theme}
                    icon="CheckCheck"
                    label={`Mark ${unreadVisible.length} shown as read`}
                    disabled={!unreadVisible.length}
                    onPress={() => act({ action: "read", items: unreadVisible })}
                  />
                  <IconButton
                    styles={styles}
                    theme={theme}
                    icon="ArchiveX"
                    label={`Archive ${readVisible.length} read`}
                    disabled={!readVisible.length}
                    onPress={() => setConfirm("archiveRead")}
                  />
                </>
              ) : null}
              <IconButton
                styles={styles}
                theme={theme}
                icon="RefreshCw"
                label="Refresh"
                disabled={inbox.isFetching}
                onPress={() => void inbox.refetch()}
              />
            </View>
          </View>
          <TextInput
            value={filter.text}
            onChangeText={(text) => setFilter((current) => ({ ...current, text }))}
            placeholder="Filter by issue, title, person or text"
            placeholderTextColor={theme.colors.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Filter notifications"
            style={styles.input}
          />
          {showFilters ? <Filters styles={styles} theme={theme} items={all} filter={filter} setFilter={setFilter} /> : null}
        </View>
        {inbox.isPending && connection.data?.source ? (
          <View style={styles.center}>
            <ActivityIndicator color={theme.colors.foregroundMuted} />
          </View>
        ) : inbox.isError ? (
          <View style={styles.center}>
            <Text style={{ color: theme.colors.statusDanger, fontSize: 13, textAlign: "center" }}>
              {errorMessage(inbox.error)}
            </Text>
            <Pressable accessibilityRole="button" onPress={() => void inbox.refetch()}>
              <Text style={{ color: theme.colors.accent }}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            style={{ flex: 1 }}
            data={items}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <Row
                item={item}
                view={view}
                selected={item.id === selectedId}
                styles={styles}
                theme={theme}
                onPress={() => setSelectedId(item.id)}
              />
            )}
            ListEmptyComponent={
              <View style={[styles.center, { paddingVertical: 48 }]}>
                <Text style={styles.muted}>
                  {all.length
                    ? "No notifications match the filters."
                    : view === "unread"
                      ? "No unread notifications."
                      : view === "snoozed"
                        ? "Nothing snoozed."
                        : view === "archived"
                          ? "Nothing archived in the last 30 days."
                          : "Your inbox is empty."}
                </Text>
              </View>
            }
            ListFooterComponent={
              inbox.data?.truncated ? (
                <Pressable
                  accessibilityRole="link"
                  onPress={() => void openExternalUrl(inbox.data!.inboxUrl)}
                  style={{ padding: 12 }}
                >
                  <Text style={styles.small}>Older notifications are in Linear's inbox.</Text>
                </Pressable>
              ) : null
            }
          />
        )}
        <ChoiceModal
          theme={theme}
          title={`Archive ${readVisible.length} read notifications?`}
          open={confirm === "archiveRead"}
          onClose={() => setConfirm(null)}
          choices={[
            {
              key: "archive",
              label: `Archive ${readVisible.length} read`,
              icon: "Archive",
              onPress: () => act({ action: "archive", items: readVisible }),
            },
          ]}
        />
      </View>
    );

    if (compact) return <View style={styles.screen}>{selected ? detail : list}</View>;
    return (
      <View style={[styles.screen, { flexDirection: "row" }]}>
        <View style={{ width: 420, maxWidth: "45%", borderRightWidth: 1, borderRightColor: theme.colors.border }}>{list}</View>
        <View style={{ flex: 1, minWidth: 0 }}>{detail}</View>
      </View>
    );
  };
}

/** The sidebar row: Linear inbox, with the number of unread notifications. */
export function InboxSidebarItem({ theme, host, currentScreen, openScreen }: PluginSidebarItemProps) {
  const unread = useUnreadCount(host.id).data;
  const count = unread?.count ?? 0;
  return (
    <SidebarRow
      icon="Inbox"
      label="Linear inbox"
      active={currentScreen?.screenId === INBOX_SCREEN}
      onPress={() => openScreen({ screenId: INBOX_SCREEN })}
      trailing={
        count ? (
          <View
            accessibilityLabel={`${count}${unread?.more ? "+" : ""} unread`}
            style={{
              minWidth: 18,
              paddingHorizontal: 5,
              paddingVertical: 1,
              borderRadius: 9,
              backgroundColor: theme.colors.accent,
              alignItems: "center",
            }}
          >
            <Text style={{ color: theme.colors.accentForeground, fontSize: 11, fontWeight: "600" }}>
              {count > 99 || unread?.more ? "99+" : count}
            </Text>
          </View>
        ) : null
      }
    />
  );
}
