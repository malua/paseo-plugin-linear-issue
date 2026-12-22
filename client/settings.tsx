import { type PluginSurfaceProps, useRpc, useSettings } from "@getpaseo/plugin/client";
import {
  ExternalLink,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  type SettingsInputHandle,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  preferences,
  removeKeyRpc,
  saveKeyRpc,
  type Connection,
  type Preferences,
} from "../shared/contracts";
import { errorMessage, keys, useConnection } from "./data";

const KEYS_URL = "https://linear.app/settings/account/security";

export function AccountSettings({ theme, host }: PluginSurfaceProps) {
  const connection = useConnection(host.id);
  const queryClient = useQueryClient();
  const saveKey = useRpc(saveKeyRpc);
  const removeKey = useRpc(removeKeyRpc);
  const input = useRef<SettingsInputHandle>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const settings = useSettings(preferences);

  const save = (change: Partial<Preferences>) => {
    if (settings.status === "ready") void settings.save({ ...settings.values, ...change }, settings.revision);
  };

  async function change(run: () => Promise<Connection>) {
    setBusy(true);
    setError(null);
    try {
      const next = await run();
      queryClient.setQueryData(keys.connection(host.id), next);
      // what the key can see changed
      await queryClient.invalidateQueries({ queryKey: [host.id, "linear-issue", "issue"] });
      input.current?.replaceText("");
      setDraft("");
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const data = connection.data;
  const connectedAs = data?.viewer
    ? `${data.viewer.name} (${data.viewer.email}) in ${data.viewer.workspace}`
    : data?.error
      ? `Not working: ${data.error}`
      : connection.isPending
        ? "Checking…"
        : "No key";
  const muted = { color: theme.colors.foregroundMuted, fontSize: 13 };

  return (
    <View style={{ gap: 24 }}>
      <SettingsSection title="Linear account">
        <SettingsCard>
          <SettingsRow
            label="Connected as"
            hint={
              data?.source === "environment"
                ? "From LINEAR_API_KEY in the daemon's environment. A key saved here takes precedence."
                : undefined
            }
          >
            <Text style={{ color: theme.colors.foreground }}>{connectedAs}</Text>
          </SettingsRow>
          {data?.teamKeys.length ? (
            <SettingsRow label="Teams" hint="Workspace titles link issues of these teams.">
              <Text style={{ color: theme.colors.foreground }}>{data.teamKeys.join(", ")}</Text>
            </SettingsRow>
          ) : null}
          <SettingsInput
            ref={input}
            label={data?.source === "saved" ? "Replace API key" : "Personal API key"}
            hint="Stored on this host only, readable by the daemon's user. Apps never get it back."
            placeholder="lin_api_…"
            secureTextEntry
            onChangeText={setDraft}
            disabled={busy}
            error={error}
          />
          <SettingsAction
            label="Check and save the key"
            actionLabel={busy ? "Checking…" : "Save"}
            disabled={busy || !draft.trim()}
            onPress={() => void change(() => saveKey({ apiKey: draft }))}
          />
          {data?.source === "saved" ? (
            <SettingsAction
              label="Remove the saved key"
              actionLabel="Remove"
              disabled={busy}
              onPress={() => void change(() => removeKey({}))}
            />
          ) : null}
        </SettingsCard>
        <View style={{ paddingTop: 8 }}>
          <ExternalLink href={KEYS_URL}>
            <Text style={muted}>Make a key in Linear under Settings › Account › Security & access.</Text>
          </ExternalLink>
        </View>
      </SettingsSection>

      <SettingsSection title="Issue tab">
        <SettingsCard>
          <SettingsSelect
            label="Open the issue"
            hint="From the pill, the Command Center and on its own. On a phone it always opens over the chat."
            value={settings.status === "ready" ? settings.values.placement : "tab"}
            options={[
              { label: "As a tab next to the chat", value: "tab" },
              { label: "In a split pane beside the chat", value: "split" },
            ]}
            disabled={settings.status !== "ready" || settings.saving}
            onValueChange={(placement) => save({ placement })}
          />
          <SettingsSwitch
            label="Open it on its own"
            hint="In the background, the first time a workspace with an issue shows a chat. Once per workspace: a tab you close stays closed."
            value={settings.status === "ready" && settings.values.autoOpen}
            disabled={settings.status !== "ready" || settings.saving}
            onValueChange={(autoOpen) => save({ autoOpen })}
          />
          <SettingsSwitch
            label="Offer to link an issue"
            hint="A Link issue pill above the chats of workspaces without an issue, to pick one by search."
            value={settings.status !== "ready" || settings.values.linkPill}
            disabled={settings.status !== "ready" || settings.saving}
            error={settings.saveError}
            onValueChange={(linkPill) => save({ linkPill })}
          />
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title="Changes in Linear">
        <SettingsCard>
          <SettingsSwitch
            label="Read-only"
            hint="Never change anything in Linear: no status or assignee changes, comments, reactions or files. The daemon refuses them for every app connected to it. Use it when the key is shared, for example with agents."
            value={settings.status !== "ready" || settings.values.readOnly}
            disabled={settings.status !== "ready" || settings.saving}
            error={settings.saveError}
            onValueChange={(readOnly) => save({ readOnly })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Linear inbox">
        <SettingsCard>
          <SettingsSwitch
            label="Notify me of new notifications"
            hint="A Paseo notification for each new unread notification in your Linear inbox; tapping it opens the inbox. The daemon asks Linear every minute while this is on. Paseo's own notification settings apply."
            value={settings.status === "ready" && settings.values.inboxNotify}
            disabled={settings.status !== "ready" || settings.saving}
            onValueChange={(inboxNotify) => save({ inboxNotify })}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
