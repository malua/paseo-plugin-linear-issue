import type { PluginTheme } from "@getpaseo/plugin";
import { openExternalUrl, type PluginWorkspacePanelProps } from "@getpaseo/plugin/client";
import { Icon, Loading, Markdown, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import { z } from "zod";
import type { Issue, IssueComment } from "../shared/contracts";
import { splitImages } from "../shared/markdown";
import {
  errorMessage,
  PENDING,
  useAddComment,
  useConnection,
  useIssue,
  useReact,
  useReadOnly,
  useSetLink,
  useUpdateIssue,
  useWorkspaceIssue,
} from "./data";
import { Composer } from "./composer";
import { COMMENT, useDrafts, useLocalDrafts, type Drafts } from "./drafts";
import { ago } from "./format";
import { Reactions } from "./reactions";
import { ChoiceModal, IssueSearch } from "./search";
import { Avatar, makeStyles, type Styles } from "./styles";

export const panelParams = z.object({ identifier: z.string().optional() });
type Params = z.infer<typeof panelParams>;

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

/** Adds a reaction to a comment, or takes yours back. */
type ReactTo = (commentId: string, emoji: string, on: boolean) => void;

function Comment({
  comment,
  styles,
  theme,
  react,
}: {
  comment: IssueComment;
  styles: Styles;
  theme: PluginTheme;
  /** Without it, the reactions only show. */
  react?: ReactTo;
}) {
  const name = comment.author?.name ?? "Deleted user";
  const pending = comment.id.startsWith(PENDING);
  return (
    <View style={[{ gap: 8 }, pending && { opacity: 0.6 }]}>
      <View style={styles.row}>
        <Avatar styles={styles} url={comment.author?.avatarUrl ?? null} name={name} />
        <Text style={[styles.text, { fontWeight: "600" }]}>{name}</Text>
        <Text style={styles.muted}>
          {pending ? "sending…" : ago(comment.createdAt)}
          {comment.editedAt ? " · edited" : ""}
        </Text>
      </View>
      <Body markdown={comment.body} theme={theme} />
      <Reactions
        reactions={comment.reactions}
        styles={styles}
        theme={theme}
        react={react && !pending ? (emoji, on) => react(comment.id, emoji, on) : undefined}
      />
    </View>
  );
}

/** A comment with its replies, and a box to reply in the thread. */
function Thread({
  root,
  replies,
  styles,
  theme,
  hostId,
  drafts,
  readOnly,
  send,
  react,
}: {
  root: IssueComment;
  replies: IssueComment[];
  styles: Styles;
  theme: PluginTheme;
  hostId: string;
  drafts: Drafts;
  readOnly: boolean;
  send(body: string, parentId: string, restore: (body: string) => void): void;
  react?: ReactTo;
}) {
  // the reply box is open while it has a draft, even an empty one
  const reply = drafts.get(root.id);
  const canReply = !readOnly && !root.id.startsWith(PENDING);
  return (
    <View style={styles.card}>
      <Comment comment={root} styles={styles} theme={theme} react={react} />
      {replies.length ? (
        <View style={{ gap: 12, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: theme.colors.border }}>
          {replies.map((comment) => (
            <Comment key={comment.id} comment={comment} styles={styles} theme={theme} react={react} />
          ))}
        </View>
      ) : null}
      {canReply && reply !== undefined ? (
        <Composer
          theme={theme}
          styles={styles}
          hostId={hostId}
          value={reply}
          onChange={(text) => drafts.set(root.id, text)}
          placeholder="Reply…"
          autoFocus
          cancel={() => drafts.set(root.id, undefined)}
          submit={() => {
            const body = reply.trim();
            drafts.set(root.id, undefined);
            // a failed reply comes back into a reopened box
            send(body, root.id, (failed) => drafts.restore(root.id, failed));
          }}
        />
      ) : canReply ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => drafts.set(root.id, "")}
          style={{ alignSelf: "flex-start" }}
        >
          <Text style={[styles.muted, { color: theme.colors.accent }]}>Reply</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Comments({
  issue,
  hostId,
  styles,
  theme,
  drafts,
  readOnly,
}: {
  issue: Issue;
  hostId: string;
  styles: Styles;
  theme: PluginTheme;
  drafts: Drafts;
  readOnly: boolean;
}) {
  const toast = useToast();
  const add = useAddComment(hostId, issue);
  const reaction = useReact(hostId, issue);
  // each reaction reports its own failure: callbacks given to `mutate` only run for the last one
  const react: ReactTo = (commentId, emoji, on) =>
    void reaction.mutateAsync({ commentId, emoji, on }).catch((error) => toast.error(errorMessage(error)));
  const draft = drafts.get(COMMENT) ?? "";
  const ids = new Set(issue.comments.map((comment) => comment.id));
  // a reply to a comment that isn't listed shows as a comment of its own
  const roots = issue.comments.filter((comment) => !comment.parentId || !ids.has(comment.parentId));
  const repliesTo = (id: string) => issue.comments.filter((comment) => comment.parentId === id);
  const send = (body: string, parentId: string | undefined, restore: (body: string) => void) =>
    add.mutate(
      { body, parentId },
      {
        onError: (error) => {
          toast.error(errorMessage(error));
          restore(body);
        },
      },
    );
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.heading}>Activity · {issue.comments.length} comments</Text>
      {roots.length ? (
        roots.map((comment) => (
          <Thread
            key={comment.id}
            root={comment}
            replies={repliesTo(comment.id)}
            styles={styles}
            theme={theme}
            hostId={hostId}
            drafts={drafts}
            readOnly={readOnly}
            send={send}
            react={readOnly ? undefined : react}
          />
        ))
      ) : (
        <Text style={styles.muted}>No comments yet.</Text>
      )}
      {readOnly ? (
        <Text style={styles.muted}>Read-only is on in Settings: comments and changes are turned off.</Text>
      ) : (
        <Composer
          theme={theme}
          styles={styles}
          hostId={hostId}
          value={draft}
          onChange={(text) => drafts.set(COMMENT, text || undefined)}
          placeholder="Leave a comment… (@ to mention)"
          submit={() => {
            const body = draft.trim();
            drafts.set(COMMENT, undefined);
            send(body, undefined, (failed) => drafts.restore(COMMENT, failed));
          }}
        />
      )}
    </View>
  );
}

function IssueView({
  issue,
  hostId,
  styles,
  theme,
  drafts,
  refreshing,
  refresh,
  changeLink,
}: {
  issue: Issue;
  hostId: string;
  styles: Styles;
  theme: PluginTheme;
  drafts: Drafts;
  refreshing: boolean;
  refresh(): void;
  /** Without it, the tab offers no linking: the inbox shows issues outside any workspace. */
  changeLink?(): void;
}) {
  const toast = useToast();
  const open = (url: string) => void openExternalUrl(url).catch((error) => toast.error(errorMessage(error)));
  const update = useUpdateIssue(hostId, issue);
  const readOnly = useReadOnly();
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
  const assigneeLabel = issue.assignee
    ? issue.assignee.isMe
      ? `${issue.assignee.name} (you)`
      : issue.assignee.name
    : "Unassigned";
  return (
    <View style={styles.content}>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={styles.identifier}>
          {issue.team.name} › {issue.identifier}
        </Text>
        <View style={styles.row}>
          {changeLink ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Link another issue, or unlink this one"
              style={styles.iconButton}
              onPress={changeLink}
            >
              <Icon name="Link2" size={16} color={theme.colors.foregroundMuted} />
            </Pressable>
          ) : null}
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
        {readOnly ? (
          <Chip styles={styles} color={issue.state.color}>
            {issue.state.name}
          </Chip>
        ) : (
          <MenuChip
            styles={styles}
            theme={theme}
            color={issue.state.color}
            label={issue.state.name}
            hint="Change the status"
            busy={update.isPending}
            onPress={() => setMenu("status")}
          />
        )}
        {issue.priority ? <Chip styles={styles}>{issue.priorityLabel}</Chip> : null}
        {readOnly ? (
          <Chip styles={styles}>{assigneeLabel}</Chip>
        ) : (
          <MenuChip
            styles={styles}
            theme={theme}
            label={assigneeLabel}
            hint="Change the assignee"
            busy={update.isPending}
            onPress={() => setMenu("assignee")}
          />
        )}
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
      <Comments
        issue={issue}
        hostId={hostId}
        styles={styles}
        theme={theme}
        drafts={drafts}
        readOnly={readOnly}
      />
      <ChoiceModal
        theme={theme}
        title="Status"
        open={!readOnly && menu === "status"}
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
        open={!readOnly && menu === "assignee"}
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
  const drafts = useDrafts(tab, identifier ?? "");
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
    <ScrollView style={styles.screen} keyboardShouldPersistTaps="handled">
      <IssueView
        issue={query.data}
        hostId={host.id}
        styles={styles}
        theme={theme}
        drafts={drafts}
        refreshing={query.isFetching}
        refresh={() => void query.refetch()}
        changeLink={() => setChanging(true)}
      />
    </ScrollView>
  );
}

/**
 * The issue as the tab shows it, with its status, assignee and comments, for places outside a
 * workspace like the inbox. Fetched again every minute while shown.
 */
export function IssueDetail({
  hostId,
  identifier,
  theme,
  compact,
}: {
  hostId: string;
  identifier: string;
  theme: PluginTheme;
  compact: boolean;
}) {
  const query = useIssue(hostId, identifier, { poll: true });
  const drafts = useLocalDrafts();
  const styles = useMemo(() => makeStyles(theme, compact), [theme, compact]);
  if (query.isPending)
    return (
      <View style={{ padding: 24, alignItems: "center" }}>
        <ActivityIndicator color={theme.colors.foregroundMuted} />
      </View>
    );
  if (query.isError)
    return (
      <View style={styles.content}>
        <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{errorMessage(query.error)}</Text>
      </View>
    );
  if (!query.data)
    return (
      <View style={styles.content}>
        <Text style={styles.muted}>Linear has no issue {identifier}, or this API key can't see it.</Text>
      </View>
    );
  return (
    <IssueView
      issue={query.data}
      hostId={hostId}
      styles={styles}
      theme={theme}
      drafts={drafts}
      refreshing={query.isFetching}
      refresh={() => void query.refetch()}
    />
  );
}
