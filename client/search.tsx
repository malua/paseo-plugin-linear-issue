import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { FoundIssue } from "../shared/contracts";
import { errorMessage, useSearch } from "./data";

const DEBOUNCE_MS = 250;

function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

/**
 * A search box over Linear's issues with its results below. Empty, it lists the open issues
 * assigned to you. `current` is marked; picking one calls `onPick`.
 */
export function IssueSearch({
  theme,
  hostId,
  current,
  autoFocus,
  onPick,
}: {
  theme: PluginTheme;
  hostId: string;
  current?: string | null;
  autoFocus?: boolean;
  onPick(issue: FoundIssue): Promise<void> | void;
}) {
  const c = theme.colors;
  const toast = useToast();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const results = useSearch(hostId, query);

  const pick = async (issue: FoundIssue) => {
    setPicking(issue.identifier);
    try {
      await onPick(issue);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPicking(null);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <TextInput
        value={text}
        onChangeText={setText}
        autoFocus={autoFocus}
        placeholder="Search issues, or type an identifier like EC-1234"
        placeholderTextColor={c.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel="Search Linear issues"
        style={{
          color: c.foreground,
          backgroundColor: c.surface1,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 6,
          paddingHorizontal: 10,
          paddingVertical: 8,
          fontSize: 14,
        }}
      />
      <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>
        {query ? "Results" : "Open issues assigned to you"}
        {results.isFetching ? " · searching…" : ""}
      </Text>
      {results.isError ? (
        <Text style={{ color: c.statusDanger, fontSize: 13 }}>{errorMessage(results.error)}</Text>
      ) : results.data && !results.data.length ? (
        <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>No issues found.</Text>
      ) : null}
      <View style={{ gap: 2 }}>
        {(results.data ?? []).map((issue) => {
          const selected = issue.identifier === current;
          return (
            <Pressable
              key={issue.identifier}
              accessibilityRole="button"
              accessibilityLabel={`${issue.identifier} ${issue.title}, ${issue.state.name}`}
              accessibilityState={{ selected, busy: picking === issue.identifier }}
              disabled={!!picking}
              onPress={() => void pick(issue)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 8,
                paddingVertical: 7,
                borderRadius: 6,
                backgroundColor: pressed || hovered || selected ? c.surface2 : "transparent",
              })}
            >
              <Dot color={issue.state.color} />
              <Text style={{ color: c.foregroundMuted, fontSize: 13, minWidth: 64 }}>{issue.identifier}</Text>
              <Text style={{ color: c.foreground, fontSize: 13, flex: 1 }} numberOfLines={1}>
                {issue.title}
              </Text>
              {picking === issue.identifier ? (
                <ActivityIndicator size="small" color={c.foregroundMuted} />
              ) : selected ? (
                <Icon name="Check" size={14} color={c.foregroundMuted} />
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export interface Choice {
  key: string;
  label: string;
  color?: string;
  icon?: string;
  selected?: boolean;
  onPress(): void;
}

/** A short list to pick one from, in a dialog: a status, or what to do with the assignee. */
export function ChoiceModal({
  theme,
  title,
  open,
  onClose,
  choices,
}: {
  theme: PluginTheme;
  title: string;
  open: boolean;
  onClose(): void;
  choices: Choice[];
}) {
  const c = theme.colors;
  return (
    <Modal title={title} open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <Modal.Content contentContainerStyle={{ padding: 8, gap: 2 }}>
        {choices.map((choice) => (
          <Pressable
            key={choice.key}
            accessibilityRole="button"
            accessibilityState={{ selected: !!choice.selected }}
            onPress={() => {
              onClose();
              choice.onPress();
            }}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 6,
              backgroundColor: pressed || hovered ? c.surface2 : "transparent",
            })}
          >
            {choice.color ? <Dot color={choice.color} size={10} /> : null}
            {choice.icon ? <Icon name={choice.icon} size={16} color={c.foregroundMuted} /> : null}
            <Text style={{ color: c.foreground, fontSize: 14, flex: 1 }}>{choice.label}</Text>
            {choice.selected ? <Icon name="Check" size={16} color={c.foregroundMuted} /> : null}
          </Pressable>
        ))}
      </Modal.Content>
    </Modal>
  );
}
