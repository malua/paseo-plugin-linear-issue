Linear issue shows the Linear issue a workspace is about, read from the workspace's title. A
workspace titled "Venue filter in messaging tool EC-2588" gets a pill above each of its chats with
**EC-2588 · In Progress**, the status dot in Linear's color. Pressing the pill opens the issue in a
tab, as Linear shows it: title, status, priority, assignee, project and labels, the description
with its images, linked pull requests with their state and other links, and every comment with its
replies. The tab fetches the issue again every minute while it's open, and on **Refresh**.

## How an issue is found

The first identifier in the workspace's title links it, like `EC-2588` anywhere in "Venue filter
EC-2588" or "EC-2588 Venue filter". Only identifiers of teams in your Linear workspace count, so
`UTF-8` or `ISO-9001` never link. A workspace whose title names no issue shows no pill. Renaming the
workspace changes its issue.

## Setup

Make a personal API key in Linear under **Settings → Account → Security & access** and save it under
**Settings → Plugins → Linear issue**. The plugin checks it with Linear before saving it. Without a
saved key it uses `LINEAR_API_KEY` from the daemon's environment, if there is one.

**Open the issue** decides where the tab goes: as a tab next to the chat (the default) or in a split
pane beside it. On a phone it opens over the chat. **Open it on its own**, off by default, adds the
issue tab in the background the first time a workspace with an issue shows a chat, once per
workspace: a tab you close stays closed. The Command Center's **Open this workspace's Linear issue**
opens it any time.

It needs Paseo 0.20.2 or later.

## Data and limits

The key is stored in `plugin-data/linear-issue/key.json` under Paseo's home directory, readable only
by the user running the daemon. Apps never get it back. The plugin talks only to `api.linear.app`.
Images stored by Linear are shown through links Linear signs for one hour, so the app needs no key
to load them. The workspaces whose tab was opened on its own are remembered in
`plugin-data/linear-issue/auto-opened.json`.

- The tab is read-only: commenting and changing the status happen in Linear for now.
- One issue per workspace: the first identifier in the title.
- A comment shows its replies one level deep.
