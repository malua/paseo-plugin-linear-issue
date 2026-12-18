Linear issue shows the Linear issue a workspace is about, read from the workspace's title or linked
by hand. A workspace titled "Venue filter in messaging tool EC-2588" gets a pill above each of its
chats with **EC-2588 · In Progress**, the status dot in Linear's color. Pressing the pill opens the
issue in a tab, as Linear shows it: title, status, priority, assignee, project and labels, the
description with its images, linked pull requests with their state and other links, and every
comment with its replies. The tab fetches the issue again every minute while it's open, and on
**Refresh**.

In the tab, the status chip changes the issue's status, with the team's workflow states in Linear's
order, and the assignee chip assigns the issue to you or unassigns it. The pill shows the change at
once. The box at the end of the activity comments on the issue, and **Reply** under a thread
answers in it, in Linear's markdown; Cmd or Ctrl+Enter sends. A comment shows right away and stays
dimmed until Linear has it; one Linear refuses goes back into its box.

## How an issue is found

An issue linked by hand comes first. Otherwise the first identifier in the workspace's title links
it, like `EC-2588` anywhere in "Venue filter EC-2588" or "EC-2588 Venue filter". Only identifiers of
teams in your Linear workspace count, so `UTF-8` or `ISO-9001` never link.

A workspace without an issue shows a **Link issue** pill. It opens a search over your Linear issues,
listing the open ones assigned to you until you type. The link icon in the tab's header links
another issue or unlinks this one; an unlinked workspace shows no issue even when its title names
one. The New workspace screen has a **Linear issue** field too: the picked issue is linked to the
new workspace, and a new worktree's branch takes Linear's branch name for the issue, so pull
requests from it show up on the issue. A branch you typed yourself is kept.

## Setup

Make a personal API key in Linear under **Settings → Account → Security & access** and save it under
**Settings → Plugins → Linear issue**. The plugin checks it with Linear before saving it. Without a
saved key it uses `LINEAR_API_KEY` from the daemon's environment, if there is one. Comments and
changes are made as the key's account, so they need a key that may write; a read-only key shows
issues only.

**Open the issue** decides where the tab goes: as a tab next to the chat (the default) or in a split
pane beside it. On a phone it opens over the chat. **Open it on its own**, off by default, adds the
issue tab in the background the first time a workspace with an issue shows a chat, once per
workspace: a tab you close stays closed. **Offer to link an issue**, on by default, shows the Link
issue pill. The Command Center's **Open this workspace's Linear issue** opens the tab any time.

It needs Paseo 0.20.2 or later.

## Data and limits

The key is stored in `plugin-data/linear-issue/key.json` under Paseo's home directory, readable only
by the user running the daemon. Apps never get it back. The plugin talks only to `api.linear.app`.
Images stored by Linear are shown through links Linear signs for one hour, so the app needs no key
to load them. A link made by hand is stored on the workspace, as its `linear-issue.identifier`
metadata, so every device sees it. The workspaces whose tab was opened on its own are remembered in
`plugin-data/linear-issue/auto-opened.json`.

- Comments can't be edited or deleted here, mention people, or attach files.
- One issue per workspace.
- A comment shows its replies one level deep.
