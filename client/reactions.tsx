import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { Reaction } from "../shared/contracts";
import { emoji, PICKER } from "../shared/emoji";
import { isMine, sameEmoji } from "../shared/reactions";
import type { Styles } from "./styles";

/**
 * A comment's reactions with their counts. Pressing one adds yours or takes it back, and the last
 * button picks another emoji. Hovering or holding one says who reacted. Without `react` they only
 * show.
 */
export function Reactions({
  reactions,
  styles,
  theme,
  react,
}: {
  reactions: Reaction[];
  styles: Styles;
  theme: PluginTheme;
  react?(emoji: string, on: boolean): void;
}) {
  const c = theme.colors;
  const [picking, setPicking] = useState(false);
  // the reaction whose people are named, and whether a finger holds it rather than a pointer
  const [named, setNamed] = useState<{ emoji: string; held: boolean } | null>(null);
  const people = named && reactions.find((reaction) => sameEmoji(reaction.emoji, named.emoji));
  if (!reactions.length && !react) return null;
  return (
    <View style={styles.wrap}>
      {reactions.map((reaction) => {
        const mine = isMine(reaction);
        const names = reaction.by.map((person) => person.name).join(", ");
        return (
          <Pressable
            key={emoji(reaction.emoji)}
            accessibilityRole="button"
            accessibilityLabel={`${emoji(reaction.emoji)} ${reaction.by.length}, ${names}`}
            accessibilityHint={react ? (mine ? "Takes your reaction back" : "Adds your reaction") : undefined}
            accessibilityState={{ selected: mine }}
            onPress={() => react?.(reaction.emoji, !mine)}
            onHoverIn={() => setNamed({ emoji: reaction.emoji, held: false })}
            onHoverOut={() => setNamed(null)}
            onLongPress={() => setNamed({ emoji: reaction.emoji, held: true })}
            onPressOut={() => setNamed((current) => (current?.held ? null : current))}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
              styles.chip,
              mine && { borderColor: c.accent },
              !!react && (pressed || hovered) && { backgroundColor: c.surface2 },
            ]}
          >
            <Text style={styles.chipText}>{emoji(reaction.emoji)}</Text>
            <Text style={[styles.chipText, { color: mine ? c.accent : c.foregroundMuted }]}>
              {reaction.by.length}
            </Text>
          </Pressable>
        );
      })}
      {react ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add a reaction"
          hitSlop={6}
          onPress={() => setPicking(true)}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
            styles.chip,
            (pressed || hovered) && { backgroundColor: c.surface2 },
          ]}
        >
          <Icon name="SmilePlus" size={14} color={c.foregroundMuted} />
        </Pressable>
      ) : null}
      {people ? (
        <Text style={[styles.muted, { flexShrink: 1 }]} numberOfLines={1}>
          {people.by.map((person) => person.name).join(", ")}
        </Text>
      ) : null}
      {react ? (
        <Modal title="Add a reaction" open={picking} onOpenChange={setPicking}>
          <Modal.Content contentContainerStyle={{ padding: 12, flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            {PICKER.map((choice) => {
              const mine = reactions.some((reaction) => sameEmoji(reaction.emoji, choice) && isMine(reaction));
              return (
                <Pressable
                  key={choice}
                  accessibilityRole="button"
                  accessibilityLabel={choice}
                  accessibilityState={{ selected: mine }}
                  onPress={() => {
                    setPicking(false);
                    react(choice, !mine);
                  }}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                    width: 44,
                    height: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: mine ? c.accent : "transparent",
                    backgroundColor: pressed || hovered ? c.surface2 : "transparent",
                  })}
                >
                  <Text style={{ fontSize: 22 }}>{choice}</Text>
                </Pressable>
              );
            })}
          </Modal.Content>
        </Modal>
      ) : null}
    </View>
  );
}
