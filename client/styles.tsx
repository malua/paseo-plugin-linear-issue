import type { PluginTheme } from "@getpaseo/plugin";
import { Image, Text, View } from "react-native";

export type Styles = ReturnType<typeof makeStyles>;

export function makeStyles(theme: PluginTheme, compact: boolean) {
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

export function Avatar({ styles, url, name }: { styles: Styles; url: string | null; name: string }) {
  if (url) return <Image source={{ uri: url }} style={styles.avatar} accessibilityLabel={name} />;
  return (
    <View style={[styles.avatar, { alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ fontSize: 10, color: "#fff" }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

