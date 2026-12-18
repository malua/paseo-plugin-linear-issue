import type { PluginTab } from "@getpaseo/plugin/client";
import { useTabState } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";

/**
 * Unsent text per issue: `comment` for the box at the end, a comment's id for the reply box under
 * its thread. An open reply box is kept even while empty.
 */
const schema = z.object({ drafts: z.record(z.string(), z.record(z.string(), z.string())) });
type State = z.infer<typeof schema>;
const EMPTY: State = { drafts: {} };

/** How long typing pauses before the drafts are saved with the tab. */
const SAVE_MS = 400;

export const COMMENT = "comment";

export interface Drafts {
  get(key: string): string | undefined;
  /** `undefined` drops the draft, and closes a reply box. */
  set(key: string, text: string | undefined): void;
  /** Puts back text that couldn't be sent, unless something new was typed meanwhile. */
  restore(key: string, text: string): void;
}

/**
 * Drafts kept with the tab, so they outlast switching tabs and restarting the app. While any holds
 * text, the tab shows its unsaved dot and asks before it closes.
 */
export function useDrafts(tab: PluginTab, identifier: string): Drafts {
  const [saved, save] = useTabState(tab, schema, EMPTY);
  const [state, setState] = useState(saved);
  const latest = useRef(state);
  latest.current = state;
  const dirty = useRef(false);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      dirty.current = false;
      saveRef.current(prune(latest.current));
    }, SAVE_MS);
    return () => clearTimeout(timer);
  }, [state]);
  // closing the tab or switching away saves what is typed at once
  useEffect(
    () => () => {
      if (dirty.current) saveRef.current(prune(latest.current));
    },
    [],
  );

  const { setModified } = tab;
  const unsent = Object.values(state.drafts).some((drafts) => Object.values(drafts).some((text) => text.trim()));
  useEffect(() => {
    setModified(unsent);
  }, [unsent, setModified]);

  const get = useCallback((key: string) => state.drafts[identifier]?.[key], [state, identifier]);
  const change = useCallback(
    (key: string, edit: (text: string | undefined) => string | undefined) => {
      dirty.current = true;
      setState((current) => {
        const own = { ...current.drafts[identifier] };
        const text = edit(own[key]);
        if (text === undefined) delete own[key];
        else own[key] = text;
        return { drafts: { ...current.drafts, [identifier]: own } };
      });
    },
    [identifier],
  );
  const set = useCallback((key: string, text: string | undefined) => change(key, () => text), [change]);
  const restore = useCallback(
    (key: string, text: string) => change(key, (current) => (current?.trim() ? current : text)),
    [change],
  );
  return { get, set, restore };
}

/** Leaves out issues with nothing left. */
function prune(state: State): State {
  const drafts: State["drafts"] = {};
  for (const [identifier, own] of Object.entries(state.drafts))
    if (Object.keys(own).length) drafts[identifier] = own;
  return { drafts };
}

/**
 * Drafts kept while the issue is shown, for places without a tab like the inbox's reading pane:
 * they go when another notification is picked.
 */
export function useLocalDrafts(): Drafts {
  const [state, setState] = useState<Record<string, string>>({});
  const change = useCallback((key: string, edit: (text: string | undefined) => string | undefined) => {
    setState((current) => {
      const next = { ...current };
      const text = edit(current[key]);
      if (text === undefined) delete next[key];
      else next[key] = text;
      return next;
    });
  }, []);
  const get = useCallback((key: string) => state[key], [state]);
  const set = useCallback((key: string, text: string | undefined) => change(key, () => text), [change]);
  const restore = useCallback(
    (key: string, text: string) => change(key, (current) => (current?.trim() ? current : text)),
    [change],
  );
  return { get, set, restore };
}
