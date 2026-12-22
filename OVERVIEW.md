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

Emoji reactions show under each comment with their counts, yours outlined. Pressing one adds yours or
takes it back, and the smiley button picks another emoji; hovering over one, or holding it on a
phone, names who reacted.

Typing `@` in a comment box suggests people of your Linear workspace; the arrow keys and Enter or Tab
pick one, Escape closes the list. Linear notifies the person mentioned. On the desktop app and in
browsers, the paperclip attaches files, and files pasted into or dropped on the box are attached too:
each is stored in Linear and lands in the comment as a link, images as pictures. Unsent text stays
with the tab, per issue and per reply box, through tab switches and app restarts; while there is
some, the tab shows its unsaved dot and asks before it closes.

## Linear inbox

**Linear inbox** in the sidebar opens your Linear notifications, the way Linear's inbox groups them,
with the number of unread ones beside it. **Inbox**, **Unread**, **Snoozed** and **Archive** switch
between the inbox, its unread part, what you snoozed, and what you archived in the last 30 days. The
filters narrow the list by Linear's categories (mentions, assignments, comments and replies, status
changes, reviews, triage, reactions and the rest, each with its count) and by team, and the box above
them by issue, title, person or text. The list shows newest or oldest first, and unread first on
request. The inbox opens with the view and filters you left it with, kept on each device; the
search box starts empty. It fetches again every minute while it's open, and on **Refresh**.

Picking a notification marks it read, as Linear does, and shows what happened with the comment or
update it is about. A notification about an issue shows the whole issue below it, as the tab does, so
you can change its status or assignee and comment from the inbox. From there you can mark it unread,
snooze it (in an hour, this evening, tomorrow or next week), archive it, unarchive or unsnooze it,
unsubscribe from the issue, open it in Linear, or open the workspace about the issue with its tab.
The toolbar marks every notification shown as read, or archives the read ones shown. Read-only hides
all of these and leaves notifications unread.

**Notify me of new notifications**, off by default, sends a Paseo notification for each new unread
Linear notification; tapping it opens the inbox at it. Several at once come as one. The daemon asks
Linear every minute while this is on, and Paseo's own notification settings apply.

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
issue pill. **Read-only**, off by default, stops every change in Linear: no status or assignee
changes, comments, reactions or files. The daemon refuses them whichever app asks, so it also holds when the key
is shared, for example with agents. Linking a workspace to an issue still works, since that changes
only the workspace. The Command Center's **Open this workspace's Linear issue** opens the tab any time.

It needs Paseo 0.20.2 or later.

## Data and limits

The key is stored in `plugin-data/linear-issue/key.json` under Paseo's home directory, readable only
by the user running the daemon. Apps never get it back. The plugin talks to `api.linear.app`, and sends attached files to the
storage address Linear gives for each one.
Images stored by Linear are shown through links Linear signs for one hour, so the app needs no key
to load them. A link made by hand is stored on the workspace, as its `linear-issue.identifier`
metadata, so every device sees it. The workspaces whose tab was opened on its own are remembered in
`plugin-data/linear-issue/auto-opened.json`. Notifications aren't stored: the inbox asks Linear each
time.

- Comments can't be edited or deleted here.
- Emoji your Linear workspace added, and rare ones, show as their `:name:`. The picker has the common
  emoji only, and reactions on the issue itself aren't shown.
- Files can't be attached in the iOS and Android apps, and a file may be 20 MB at most.
- A mentioned person is notified only when the text after `@` is their Linear user name, which the
  suggestions fill in.
- The inbox lists the latest 300 groups; older ones are in Linear's inbox. Snoozed ones are found
  among the 250 notifications changed last, since Linear's API can't ask for snoozed ones directly.
- Notifications about pull requests and posts open Linear's inbox: Linear's API doesn't say which
  pull request or post they are about.
- One issue per workspace.
- A comment shows its replies one level deep.
