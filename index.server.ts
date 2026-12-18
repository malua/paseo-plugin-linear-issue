import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  claimAutoOpenRpc,
  commentRpc,
  connectionRpc,
  issueRpc,
  preferences,
  removeKeyRpc,
  saveKeyRpc,
  searchRpc,
  updateIssueRpc,
  type Connection,
} from "./shared/contracts";
import { linear, type Viewer } from "./server/linear";
import { jsonFile } from "./server/store";

/** How long the account and its team keys are trusted before Linear is asked again. */
const VIEWER_TTL_MS = 10 * 60_000;
/** Workspaces remembered for auto-open; the oldest are forgotten first. */
const MAX_AUTO_OPENED = 2000;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function contribute(server: PluginServerContext) {
  server.registerSettings(preferences);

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

  server.handle(issueRpc, async ({ identifier }) => ({
    issue: await linear(await requireKey()).issue(identifier.toUpperCase()),
  }));

  server.handle(updateIssueRpc, async ({ identifier, stateId, assignee }) => {
    const apiKey = await requireKey();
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
    const id = identifier.toUpperCase();
    await client.comment(id, body, parentId);
    return { issue: await client.issue(id) };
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

  return () => {};
}
