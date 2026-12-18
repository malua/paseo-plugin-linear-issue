import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, type TextInput as NativeTextInput, View } from "react-native";
import type { Member } from "../shared/contracts";
import { insertMention, matchMembers, mentionAt } from "../shared/mention";
import { errorMessage, useMembers, useUpload } from "./data";
import { Avatar, type Styles } from "./styles";
import { canAttachFiles, listenForFiles, pickFiles, type PickedFile } from "./web";

/** How long a lost focus waits, so a press on a suggestion lands before the list goes. */
const BLUR_MS = 200;

let uploadCount = 0;

/**
 * A comment box. `@` suggests people to mention; on the desktop app and in browsers, files can be
 * attached with the button, pasted or dropped. Cmd or Ctrl+Enter sends on a keyboard.
 */
export function Composer({
  theme,
  styles,
  hostId,
  value,
  onChange,
  placeholder,
  autoFocus,
  submit,
  cancel,
}: {
  theme: PluginTheme;
  styles: Styles;
  hostId: string;
  value: string;
  onChange(text: string): void;
  placeholder: string;
  autoFocus?: boolean;
  submit(): void;
  cancel?(): void;
}) {
  const c = theme.colors;
  const toast = useToast();
  const input = useRef<NativeTextInput>(null);
  const [cursor, setCursor] = useState(value.length);
  const [focused, setFocused] = useState(!!autoFocus);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // set for one render to move the cursor after a mention
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>();
  const [highlight, setHighlight] = useState(0);
  // Escape closes the suggestions for the mention being typed
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [uploads, setUploads] = useState<{ id: number; name: string }[]>([]);

  const typed = focused ? mentionAt(value, cursor) : null;
  const mention = typed && typed.start !== dismissed ? typed : null;
  const members = useMembers(hostId, !!mention);
  const suggestions = mention && members.data ? matchMembers(members.data, mention.query) : [];
  useEffect(() => setHighlight(0), [mention?.start, mention?.query]);
  useEffect(() => {
    if (!selection) return;
    const timer = setTimeout(() => setSelection(undefined), 0);
    return () => clearTimeout(timer);
  }, [selection]);
  useEffect(() => () => void (blurTimer.current && clearTimeout(blurTimer.current)), []);

  const pick = (member: Member) => {
    if (!mention) return;
    const next = insertMention(value, mention, member);
    onChange(next.text);
    setCursor(next.cursor);
    setSelection({ start: next.cursor, end: next.cursor });
    input.current?.focus();
  };

  // uploads finish later: they read the box as it is then
  const latest = useRef({ value, cursor, onChange, toast });
  latest.current = { value, cursor, onChange, toast };
  const upload = useUpload();
  const uploadRef = useRef(upload);
  uploadRef.current = upload;
  const attach = useCallback((files: PickedFile[]) => {
    for (const file of files) {
      const id = ++uploadCount;
      setUploads((current) => [...current, { id, name: file.name }]);
      uploadRef
        .current(file)
        .then((markdown) => {
          const { value: text, cursor: at, onChange: change } = latest.current;
          const position = Math.min(at, text.length);
          const before = text.slice(0, position);
          const gap = before && !before.endsWith("\n") ? "\n" : "";
          change(`${before}${gap}${markdown}\n${text.slice(position)}`);
        })
        .catch((error) => latest.current.toast.error(errorMessage(error)))
        .finally(() => setUploads((current) => current.filter((item) => item.id !== id)));
    }
  }, []);
  useEffect(() => listenForFiles(input.current, attach), [attach]);

  const empty = !value.trim();
  const busy = uploads.length > 0;
  return (
    <View style={{ gap: 8 }}>
      <TextInput
        ref={input}
        value={value}
        selection={selection}
        onChangeText={(text) => {
          // until the selection event comes, the cursor keeps its distance from the end
          setCursor((at) => Math.max(0, text.length - (value.length - at)));
          setDismissed(null);
          onChange(text);
        }}
        onSelectionChange={(event) => setCursor(event.nativeEvent.selection.end)}
        onFocus={() => {
          if (blurTimer.current) clearTimeout(blurTimer.current);
          setFocused(true);
        }}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setFocused(false), BLUR_MS);
        }}
        placeholder={placeholder}
        placeholderTextColor={c.foregroundMuted}
        autoFocus={autoFocus}
        multiline
        accessibilityLabel={placeholder}
        onKeyPress={(event) => {
          const key = event.nativeEvent as { key: string; metaKey?: boolean; ctrlKey?: boolean };
          const handled = () => event.preventDefault?.();
          if (suggestions.length) {
            if (key.key === "ArrowDown" || key.key === "ArrowUp") {
              handled();
              const step = key.key === "ArrowDown" ? 1 : -1;
              setHighlight((index) => (index + step + suggestions.length) % suggestions.length);
              return;
            }
            if ((key.key === "Enter" && !key.metaKey && !key.ctrlKey) || key.key === "Tab") {
              handled();
              pick(suggestions[Math.min(highlight, suggestions.length - 1)]);
              return;
            }
            if (key.key === "Escape" && mention) {
              handled();
              setDismissed(mention.start);
              return;
            }
          }
          if (key.key === "Enter" && (key.metaKey || key.ctrlKey)) {
            handled();
            if (!empty && !busy) submit();
          }
        }}
        style={{
          minHeight: 64,
          maxHeight: 240,
          color: c.foreground,
          backgroundColor: c.surface0,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 6,
          paddingHorizontal: 10,
          paddingVertical: 8,
          fontSize: 14,
          textAlignVertical: "top",
        }}
      />
      {mention && (suggestions.length || members.isPending) ? (
        <View
          accessibilityRole="menu"
          style={{
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: 6,
            backgroundColor: c.surface1,
            paddingVertical: 4,
          }}
        >
          {members.isPending ? (
            <Text style={[styles.muted, { paddingHorizontal: 10, paddingVertical: 6 }]}>Loading people…</Text>
          ) : (
            suggestions.map((member, index) => (
              <Pressable
                key={member.id}
                accessibilityRole="menuitem"
                accessibilityLabel={`Mention ${member.name}`}
                onPress={() => pick(member)}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.row,
                  { paddingHorizontal: 10, paddingVertical: 6 },
                  (index === highlight || pressed || hovered) && { backgroundColor: c.surface2 },
                ]}
              >
                <Avatar styles={styles} url={member.avatarUrl} name={member.name} />
                <Text style={styles.text} numberOfLines={1}>
                  {member.name}
                </Text>
                <Text style={styles.muted} numberOfLines={1}>
                  @{member.displayName}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
      {uploads.length ? (
        <View style={styles.wrap}>
          {uploads.map((item) => (
            <View key={item.id} style={styles.chip}>
              <Icon name="Loader" size={12} color={c.foregroundMuted} />
              <Text style={styles.chipText} numberOfLines={1}>
                Uploading {item.name}…
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.row}>
        {canAttachFiles() ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Attach files"
            style={styles.iconButton}
            onPress={() => void pickFiles().then((files) => files.length && attach(files))}
          >
            <Icon name="Paperclip" size={16} color={c.foregroundMuted} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }} />
        {cancel ? (
          <Pressable accessibilityRole="button" style={styles.chip} onPress={cancel}>
            <Text style={styles.chipText}>Cancel</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: empty || busy }}
          disabled={empty || busy}
          onPress={submit}
          style={[
            styles.chip,
            { backgroundColor: c.accent, borderColor: c.accent },
            (empty || busy) && { opacity: 0.5 },
          ]}
        >
          <Icon name="Send" size={12} color={c.accentForeground} />
          <Text style={[styles.chipText, { color: c.accentForeground }]}>{cancel ? "Reply" : "Comment"}</Text>
        </Pressable>
      </View>
    </View>
  );
}
