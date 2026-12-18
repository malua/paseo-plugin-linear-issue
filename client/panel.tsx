import type { PluginTheme } from "@getpaseo/plugin";
import { openExternalUrl, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Icon, Loading, Markdown, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { z } from "zod";
import type { Issue, IssueComment } from "../shared/contracts";
import { splitImages } from "../shared/markdown";
import { errorMessage, useConnection, useIssue, useSetLink, useUpdateIssue, useWorkspaceIssue } from "./data";
import { ago } from "./format";
import { ChoiceModal, IssueSearch } from "./search";

export const panelParams = z.object({ identifier: z.string().optional() });
type Params = z.infer<typeof panelParams>;

type Styles = ReturnType<typeof makeStyles>;

function makeStyles(theme: PluginTheme, compact: boolean) {
  const c = theme.colors;
  return {
    screen: { flex: 1, backgroundColor: c.surface0 },
    content: {
      padding: compact ? 16 : 24,
      gap: 16,
      maxWidth: 860,
      width: "100%" as const,
      alignSelf: "center" as const,
    },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 },
    wrap: { flexDirection: "row" as const, flexWrap: "wrap" as const, alignItems: "center" as const, gap: 6 },
    identifier: { color: c.foregroundMuted, fontSize: 13, fontWeight: "500" as const },
    title: { color: c.foreground, fontSize: compact ? 20 : 24, fontWeight: "600" as const },
    muted: { color: c.foregroundMuted, fontSize: 13 },
    text: { color: c.foreground, fontSize: 14 },
    heading: { color: c.foreground, fontSize: 15, fontWeight: "600" as const },
    chip: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
    },
    chipText: { color: c.foreground, fontSize: 12 },
    card: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 8,
      backgroundColor: c.surface1,
      padding: 12,
      gap: 8,
    },
    divider: { height: 1, backgroundColor: c.border },
    iconButton: { padding: 6, borderRadius: 6 },
    center: {
      flex: 1,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      padding: 24,
      gap: 12,
    },
    avatar: { width: 20, height: 20, borderRadius: 10, backgroundColor: c.surface2 },
  };
}

/** A pull request's state in the colors GitHub uses for it, from the theme. */
function prColor(status: string, theme: PluginTheme): string {
  if (status === "merged") return theme.colors.accent;
  if (status === "open") return theme.colors.statusSuccess;
  if (status === "closed") return theme.colors.statusDanger;
  return theme.colors.foregroundMuted;
}

function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

function Chip({ styles, color, children }: { styles: Styles; color?: string; children: string }) {
  return (
    <View style={styles.chip}>
      {color ? <Dot color={color} /> : null}
      <Text style={styles.chipText} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** A chip that opens a menu, with a chevron to say so. */
function MenuChip({
  styles,
  theme,
  color,
  label,
  hint,
  busy,
  onPress,
}: {
  styles: Styles;
  theme: PluginTheme;
  color?: string;
  label: string;
  hint: string;
  busy?: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${hint}`}
      accessibilityState={{ busy: !!busy }}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.chip,
        (pressed || hovered) && { backgroundColor: theme.colors.surface2 },
        busy && { opacity: 0.6 },
      ]}
    >
      {color ? <Dot color={color} /> : null}
      <Text style={styles.chipText} numberOfLines={1}>
        {label}
      </Text>
      <Icon name="ChevronDown" size={12} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

function Avatar({ styles, url, name }: { styles: Styles; url: string | null; name: string }) {
  if (url) return <Image source={{ uri: url }} style={styles.avatar} accessibilityLabel={name} />;
  return (
    <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ fontSize: 10, color: "#fff" }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

/** An image at its own aspect ratio, no wider than the text; pressing it opens it full size. */
function Picture({ url, alt, theme }: { url: string; alt: string; theme: PluginTheme }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Image.getSize(
      url,
      (width, height) => setRatio(width > 0 && height > 0 ? width / height : null),
      () => setFailed(true),
    );
  }, [url]);
  if (failed)
    return (
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
        {alt || "Image"} (couldn't load)
      </Text>
    );
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={alt || "Image"}
      onPress={() => void openExternalUrl(url)}
    >
      <Image
        source={{ uri: url }}
        resizeMode="contain"
        style={{
          width: "100%",
          aspectRatio: ratio ?? 16 / 9,
          borderRadius: 6,
          backgroundColor: theme.colors.surface1,
        }}
      />
    </Pressable>
  );
}

/** Linear markdown with its images drawn at their size. */
function Body({ markdown, theme }: { markdown: string; theme: PluginTheme }) {
  const blocks = useMemo(() => splitImages(markdown), [markdown]);
  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, index) =>
        block.kind === "text" ? (
          <Markdown key={index}>{block.text}</Markdown>
        ) : (
          <Picture key={index} url={block.url} alt={block.alt} theme={theme} />
        ),
      )}
    </View>
  );
}

function Comment({
  comment,
  replies,
  styles,
  theme,
}: {
  comment: IssueComment;
  replies: IssueComment[];
  styles: Styles;
  theme: PluginTheme;
}) {
  const name = comment.author?.name ?? "Deleted user";
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Avatar styles={styles} url={comment.author?.avatarUrl ?? null} name={name} />
        <Text style={[styles.text, { fontWeight: "600" }]}>{name}</Text>
        <Text style={styles.muted}>
          {ago(comment.createdAt)}
          {comment.editedAt ? " · edited" : ""}
        </Text>
      </View>
      <Body markdown={comment.body} theme={theme} />
      {replies.length ? (
        <View style={{ gap: 8, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: theme.colors.border }}>
          {replies.map((reply) => (
            <Comment key={reply.id} comment={reply} replies={[]} styles={styles} theme={theme} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Comments({ issue, styles, theme }: { issue: Issue; styles: Styles; theme: PluginTheme }) {
  const ids = new Set(issue.comments.map((comment) => comment.id));
  // a reply to a comment that isn't listed shows as a comment of its own
  const roots = issue.comments.filter((comment) => !comment.parentId || !ids.has(comment.parentId));
  const repliesTo = (id: string) => issue.comments.filter((comment) => comment.parentId === id);
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.heading}>Activity · {issue.comments.length} comments</Text>
      {roots.length ? (
        roots.map((comment) => (
          <Comment
            key={comment.id}
            comment={comment}
            replies={repliesTo(comment.id)}
            styles={styles}
            theme={theme}
          />
        ))
      ) : (
        <Text style={styles.muted}>No comments yet.</Text>
      )}
    </View>
  );
}

function IssueView({
  issue,
  hostId,
  styles,
  theme,
  refreshing,
  refresh,
  changeLink,
}: {
  issue: Issue;
  hostId: string;
  styles: Styles;
  theme: PluginTheme;
  refreshing: boolean;
  refresh(): void;
  changeLink(): void;
}) {
  const toast = useToast();
  const open = (url: string) => void openExternalUrl(url).catch((error) => toast.error(errorMessage(error)));
  const update = useUpdateIssue(hostId, issue);
  const [menu, setMenu] = useState<"status" | "assignee" | null>(null);
  const change = (input: Parameters<typeof update.mutate>[0]) =>
    update.mutate(input, { onError: (error) => toast.error(errorMessage(error)) });
  const assigneeChoices = [
    ...(issue.assignee?.isMe
      ? []
      : [{ key: "me", label: "Assign to me", icon: "UserCheck", onPress: () => change({ assignee: "me" }) }]),
    ...(issue.assignee
      ? [{ key: "none", label: "Unassign", icon: "UserX", onPress: () => change({ assignee: null }) }]
      : []),
  ];
  return (
    <View style={styles.content}>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={styles.identifier}>
          {issue.team.name} › {issue.identifier}
        </Text>
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Link another issue, or unlink this one"
            style={styles.iconButton}
            onPress={changeLink}
          >
            <Icon name="Link2" size={16} color={theme.colors.foregroundMuted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh"
            style={styles.iconButton}
            onPress={refresh}
            disabled={refreshing}
          >
            <Icon
              name="RefreshCw"
              size={16}
              color={refreshing ? theme.colors.border : theme.colors.foregroundMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Open in Linear"
            style={styles.iconButton}
            onPress={() => open(issue.url)}
          >
            <Icon name="ExternalLink" size={16} color={theme.colors.foregroundMuted} />
          </Pressable>
        </View>
      </View>

      <Text style={styles.title} selectable>
        {issue.title}
      </Text>

      <View style={styles.wrap}>
        <MenuChip
          styles={styles}
          theme={theme}
          color={issue.state.color}
          label={issue.state.name}
          hint="Change the status"
          busy={update.isPending}
          onPress={() => setMenu("status")}
        />
        {issue.priority ? <Chip styles={styles}>{issue.priorityLabel}</Chip> : null}
        <MenuChip
          styles={styles}
          theme={theme}
          label={
            issue.assignee
              ? issue.assignee.isMe
                ? `${issue.assignee.name} (you)`
                : issue.assignee.name
              : "Unassigned"
          }
          hint="Change the assignee"
          busy={update.isPending}
          onPress={() => setMenu("assignee")}
        />
        {issue.project ? <Chip styles={styles}>{issue.project.name}</Chip> : null}
        {issue.labels.map((label) => (
          <Chip key={label.name} styles={styles} color={label.color}>
            {label.name}
          </Chip>
        ))}
      </View>

      {issue.parent ? (
        <Pressable accessibilityRole="link" onPress={() => open(issue.parent!.url)}>
          <Text style={styles.muted}>
            Sub-issue of {issue.parent.identifier} {issue.parent.title}
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.divider} />

      {issue.description?.trim() ? (
        <Body markdown={issue.description} theme={theme} />
      ) : (
        <Text style={styles.muted}>No description.</Text>
      )}

      {issue.attachments.length ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.heading}>Links</Text>
          {issue.attachments.map((attachment) => (
            <Pressable
              key={attachment.url}
              accessibilityRole="link"
              style={[styles.card, styles.row]}
              onPress={() => open(attachment.url)}
            >
              <Icon
                name={attachment.sourceType === "github" ? "GitPullRequest" : "Link"}
                size={16}
                color={theme.colors.foregroundMuted}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.text} numberOfLines={1}>
                  {attachment.title}
                </Text>
                {attachment.subtitle ? (
                  <Text style={styles.muted} numberOfLines={1}>
                    {attachment.subtitle}
                  </Text>
                ) : null}
              </View>
              {attachment.status ? (
                <Chip styles={styles} color={prColor(attachment.status, theme)}>
                  {attachment.status[0].toUpperCase() + attachment.status.slice(1)}
                </Chip>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.divider} />
      <Comments issue={issue} styles={styles} theme={theme} />
      <ChoiceModal
        theme={theme}
        title="Status"
        open={menu === "status"}
        onClose={() => setMenu(null)}
        choices={issue.team.states.map((state) => ({
          key: state.id,
          label: state.name,
          color: state.color,
          selected: state.id === issue.state.id,
          onPress: () => {
            if (state.id !== issue.state.id) change({ stateId: state.id });
          },
        }))}
      />
      <ChoiceModal
        theme={theme}
        title="Assignee"
        open={menu === "assignee"}
        onClose={() => setMenu(null)}
        choices={assigneeChoices}
      />
      <Text style={styles.muted}>
        Created {ago(issue.createdAt)}
        {issue.creator ? ` by ${issue.creator.name}` : ""} · updated {ago(issue.updatedAt)}
      </Text>
    </View>
  );
}

/** A Linear issue as Linear shows it: title, status, description with images, links and comments. */
export function IssuePanel({
  theme,
  layout,
  host,
  workspaceId,
  params,
  tab,
  openScreen,
}: PluginWorkspacePanelProps<Params>) {
  const workspace = useWorkspaceIssue(host.id, workspaceId);
  // the workspace decides; the tab's own identifier only counts until the workspace's is known
  const identifier = workspace.source ? workspace.identifier : (params.identifier ?? null);
  const connection = useConnection(host.id);
  const query = useIssue(host.id, identifier, { poll: true });
  const setLink = useSetLink(workspaceId);
  const [changing, setChanging] = useState(false);
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const { setTitle } = tab;
  useEffect(() => {
    setTitle(identifier);
  }, [identifier, setTitle]);
  useEffect(() => setChanging(false), [identifier]);

  const toast = useToast();
  const message = (text: string, action?: { label: string; onPress(): void }) => (
    <View style={[styles.screen, styles.center]}>
      <Text style={[styles.muted, { textAlign: "center" }]}>{text}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={action.onPress}>
          <Text style={{ color: theme.colors.accent }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  if (connection.data && !connection.data.source)
    return message("Add a Linear API key in Settings › Plugins › Linear issue to see issues here.");
  if (connection.data?.source && (!identifier || changing))
    return (
      <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          <Text style={styles.heading}>
            {identifier ? `Link another issue instead of ${identifier}` : "Link a Linear issue"}
          </Text>
          <Text style={styles.muted}>
            {workspace.source === "link" && !identifier
              ? "This workspace was unlinked from its issue."
              : identifier
                ? "The link is kept with the workspace, for every device."
                : "This workspace's title names no Linear issue, like EC-1234. Pick the issue it is about; the link is kept with the workspace."}
          </Text>
          <View style={styles.row}>
            {identifier ? (
              <>
                <Pressable accessibilityRole="button" style={styles.chip} onPress={() => setChanging(false)}>
                  <Text style={styles.chipText}>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={styles.chip}
                  onPress={() => void setLink(false).catch((error) => toast.error(errorMessage(error)))}
                >
                  <Icon name="Unlink" size={12} color={theme.colors.foregroundMuted} />
                  <Text style={styles.chipText}>Unlink {identifier}</Text>
                </Pressable>
              </>
            ) : null}
          </View>
          <IssueSearch
            theme={theme}
            hostId={host.id}
            current={identifier}
            autoFocus={!layout.compact}
            onPick={async (picked) => {
              await setLink(picked.identifier);
              setChanging(false);
            }}
          />
        </View>
      </ScrollView>
    );
  if (!identifier) return message("This workspace's title names no Linear issue, like EC-1234.");
  if (query.isPending) return <Loading />;
  if (query.isError)
    return message(errorMessage(query.error), { label: "Try again", onPress: () => void query.refetch() });
  if (!query.data)
    return message(`Linear has no issue ${identifier}, or this API key can't see it.`, {
      label: "Link another issue",
      onPress: () => setChanging(true),
    });
  void openScreen;
  return (
    <ScrollView style={styles.screen}>
      <IssueView
        issue={query.data}
        hostId={host.id}
        styles={styles}
        theme={theme}
        refreshing={query.isFetching}
        refresh={() => void query.refetch()}
        changeLink={() => setChanging(true)}
      />
    </ScrollView>
  );
}
