import type { PluginNotifications } from "@getpaseo/plugin/server";
import { sentence, type InboxItem } from "../shared/inbox";
import { inbox } from "./inbox";

/** How often Linear is asked for new notifications while notifying is on. */
const POLL_MS = 60_000;
/** More new ones than this at once come as one summary. */
const MAX_SINGLE = 3;
export const INBOX_SCREEN = "inbox";

const excerpt = (markdown: string, length = 180) => {
  const plain = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > length ? `${plain.slice(0, length - 1)}…` : plain;
};

/** The push notification for one Linear notification. */
export function pushFor(item: InboxItem) {
  const { identifier, title } = item.subject;
  const what = sentence(item);
  return {
    title: identifier ? `${identifier} ${title}` : title,
    body: item.body ? `${what}: ${excerpt(item.body)}` : what,
    key: `linear-${item.id}`,
    open: { type: "screen" as const, screenId: INBOX_SCREEN, params: { id: item.id } },
  };
}

/** One push notification for several new ones. */
export function summaryFor(items: InboxItem[]) {
  return {
    title: `${items.length} new Linear notifications`,
    body: items
      .slice(0, MAX_SINGLE)
      .map((item) => `${item.subject.identifier ?? item.subject.title}: ${sentence(item)}`)
      .join("\n"),
    key: `linear-summary-${items[0].id}`,
    open: { type: "screen" as const, screenId: INBOX_SCREEN },
  };
}

/**
 * Picks the unread notifications that came after `since`, and moves `since` to the newest seen.
 * With no `since` yet, nothing is new: turning notifications on doesn't announce the backlog.
 */
export function pickNew(items: InboxItem[], since: string | null): { fresh: InboxItem[]; since: string } {
  const newest = items.reduce((latest, item) => (item.createdAt > latest ? item.createdAt : latest), since ?? "");
  if (since === null) return { fresh: [], since: newest || new Date().toISOString() };
  const fresh = items
    .filter((item) => item.createdAt > since && !item.readAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { fresh, since: newest };
}

/**
 * While `enabled()` says so, asks Linear every minute for unread notifications and pushes the new
 * ones through Paseo, which opens the inbox screen on tap. Returns the cleanup.
 */
export function startNotifier({
  enabled,
  apiKey,
  notifications,
}: {
  enabled(): Promise<boolean>;
  apiKey(): Promise<string | null>;
  notifications: PluginNotifications;
}): () => void {
  let since: string | null = null;
  let lastError: string | null = null;
  let running = false;

  async function tick() {
    if (running) return;
    running = true;
    try {
      const key = (await enabled()) ? await apiKey() : null;
      if (!key) {
        // off, or no key: start over without a backlog when it comes back
        since = null;
        return;
      }
      const picked = pickNew(await inbox(key).latestUnread(), since);
      since = picked.since;
      lastError = null;
      if (!picked.fresh.length) return;
      if (picked.fresh.length > MAX_SINGLE) await notifications.send(summaryFor(picked.fresh));
      else for (const item of picked.fresh) await notifications.send(pushFor(item));
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      // once per new problem, not every minute
      if (text !== lastError) console.error("checking Linear for new notifications failed:", text);
      lastError = text;
    } finally {
      running = false;
    }
  }

  void tick();
  const timer = setInterval(() => void tick(), POLL_MS);
  return () => clearInterval(timer);
}
