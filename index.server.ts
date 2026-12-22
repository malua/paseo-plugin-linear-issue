import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  claimAutoOpenRpc,
  commentRpc,
  connectionRpc,
  issueRpc,
  membersRpc,
  preferences,
  reactRpc,
  removeKeyRpc,
  saveKeyRpc,
  searchRpc,
  updateIssueRpc,
  uploadRpc,
  type Connection,
  type Member,
} from "./shared/contracts";
import { MAX_UPLOAD_BYTES, unframe } from "./shared/upload";
import { inboxActionRpc, inboxRpc, unreadCountRpc } from "./shared/inbox";
import { inbox } from "./server/inbox";
import { linear, type Viewer } from "./server/linear";
import { startNotifier } from "./server/notify";
import { jsonFile } from "./server/store";

/** How long the account and its team keys are trusted before Linear is asked again. */
const VIEWER_TTL_MS = 10 * 60_000;
/** Workspaces remembered for auto-open; the oldest are forgotten first. */
const MAX_AUTO_OPENED = 2000;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(preferences);

  const keyFile = jsonFile<{ apiKey: string | null }>("key.json", () => ({ apiKey: null }));
  const autoOpened = jsonFile<string[]>("auto-opened.json", () => []);

  async function currentKey(): Promise<{ apiKey: string; source: "saved" | "environment" } | null> {
    const { apiKey } = await keyFile.read();
    if (apiKey) return { apiKey, source: "saved" };
    const env = process.env.LINEAR_API_KEY?.trim();
    return env ? { apiKey: env, source: "environment" } : null;
  }

  let cached: { apiKey: string; at: number; viewer: Promise<Viewer> } | null = null;
  function viewerFor(apiKey: string): Promise<Viewer> {
    if (!cached || cached.apiKey !== apiKey || Date.now() - cached.at > VIEWER_TTL_MS) {
      const viewer = linear(apiKey).viewer();
      cached = { apiKey, at: Date.now(), viewer };
      // a failure is asked again next time
      viewer.catch(() => {
        if (cached?.viewer === viewer) cached = null;
      });
    }
    return cached.viewer;
  }

  async function connection(): Promise<Connection> {
    const key = await currentKey();
    if (!key) return { source: null, viewer: null, teamKeys: [], error: null };
    try {
      const { teamKeys, name, email, workspace } = await viewerFor(key.apiKey);
      return { source: key.source, viewer: { name, email, workspace }, teamKeys, error: null };
    } catch (error) {
      return { source: key.source, viewer: null, teamKeys: [], error: message(error) };
    }
  }

  server.handle(connectionRpc, connection);

  server.handle(saveKeyRpc, async ({ apiKey }) => {
    const key = apiKey.trim();
    // Linear checks it first: a wrong key fails here with Linear's reason and isn't saved
    await linear(key).viewer();
    await keyFile.change(() => ({ value: { apiKey: key }, result: undefined }));
    cached = null;
    return connection();
  });

  server.handle(removeKeyRpc, async () => {
    await keyFile.change(() => ({ value: { apiKey: null }, result: undefined }));
    cached = null;
    return connection();
  });

  async function requireKey(): Promise<string> {
    const key = await currentKey();
    if (!key) throw new Error("Add a Linear API key in Settings, Plugins, Linear issue.");
    return key.apiKey;
  }

  /** Refuses every change in Linear while Read-only is on, whatever the client shows. */
  async function requireWritable(): Promise<void> {
    const state = await settings.read();
    // settings that don't validate count as read-only: the safe side
    if (state.status !== "ready" || state.values.readOnly)
      throw new Error("Read-only is on: Settings, Plugins, Linear issue. Nothing was changed in Linear.");
  }

  let members: { apiKey: string; at: number; list: Promise<Member[]> } | null = null;
  server.handle(membersRpc, async () => {
    const apiKey = await requireKey();
    if (!members || members.apiKey !== apiKey || Date.now() - members.at > VIEWER_TTL_MS) {
      const list = linear(apiKey).members();
      members = { apiKey, at: Date.now(), list };
      list.catch(() => {
        if (members?.list === list) members = null;
      });
    }
    return { members: await members.list };
  });

  server.handle(uploadRpc, async (data) => {
    const apiKey = await requireKey();
    await requireWritable();
    const { meta, bytes } = unframe(data);
    if (!bytes.length) throw new Error(`${meta.filename} is empty`);
    if (bytes.length > MAX_UPLOAD_BYTES)
      throw new Error(`${meta.filename} is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
    return { url: await linear(apiKey).upload(meta, bytes) };
  });

  server.handle(issueRpc, async ({ identifier }) => ({
    issue: await linear(await requireKey()).issue(identifier.toUpperCase()),
  }));

  server.handle(updateIssueRpc, async ({ identifier, stateId, assignee }) => {
    const apiKey = await requireKey();
    await requireWritable();
    const viewer = await viewerFor(apiKey);
    const input: { stateId?: string; assigneeId?: string | null } = {};
    if (stateId) input.stateId = stateId;
    if (assignee === "me") input.assigneeId = viewer.id;
    if (assignee === null) input.assigneeId = null;
    if (!Object.keys(input).length) throw new Error("Nothing to change");
    return { issue: await linear(apiKey).update(identifier.toUpperCase(), input, viewer.id) };
  });

  server.handle(commentRpc, async ({ identifier, body, parentId }) => {
    const client = linear(await requireKey());
    await requireWritable();
    const id = identifier.toUpperCase();
    await client.comment(id, body, parentId);
    return { issue: await client.issue(id) };
  });

  server.handle(reactRpc, async ({ identifier, commentId, emoji, on }) => {
    const client = linear(await requireKey());
    await requireWritable();
    await client.react(commentId, emoji, on);
    return { issue: await client.issue(identifier.toUpperCase()) };
  });

  server.handle(searchRpc, async ({ query }) => ({
    issues: await linear(await requireKey()).search(query),
  }));

  server.handle(claimAutoOpenRpc, ({ workspaceId }) =>
    autoOpened.change<{ first: boolean }>((ids) =>
      ids.includes(workspaceId)
        ? { value: ids, result: { first: false } }
        : { value: [...ids, workspaceId].slice(-MAX_AUTO_OPENED), result: { first: true } },
    ),
  );

  server.handle(inboxRpc, async ({ view }) => inbox(await requireKey()).list(view));

  server.handle(unreadCountRpc, async () => {
    const key = await currentKey();
    return key ? inbox(key.apiKey).unreadCount() : { count: 0, more: false };
  });

  server.handle(inboxActionRpc, async ({ action, ids, issueIds, until }) => {
    await requireWritable();
    const client = inbox(await requireKey());
    if (action === "unsubscribe") return client.act(action, issueIds);
    return client.act(action, ids, { until });
  });

  const stopNotifier = startNotifier({
    enabled: async () => {
      const state = await settings.read();
      return state.status === "ready" && state.values.inboxNotify;
    },
    apiKey: async () => (await currentKey())?.apiKey ?? null,
    notifications: server.notifications,
  });

  return () => stopNotifier();
}
