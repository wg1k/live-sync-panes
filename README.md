# live-sync-panes

A [Herdr](https://herdr.dev) plugin with two modes for acting across every
pane in a tab at once:

- **Broadcast** (`prefix+a`) — type a command once, it runs in every other
  pane in the tab.
- **Live sync** (`prefix+y`) — a dedicated overlay that mirrors every
  keystroke you type into it, live, to every sibling pane — the tmux
  `synchronize-panes` experience (Enter, Ctrl-C, arrow keys, all relayed as
  you type).

> **Why a dedicated pane instead of hooking an existing one:** Herdr's plugin
> API has no key-input hook — there's no way to intercept keystrokes typed
> into a pane that already exists. Live sync works around that by giving you
> a companion pane to type into instead, which fans every keystroke out via
> `herdr pane send-text` as it arrives.

## Requirements (to run the plugin)

- Herdr **>= 0.7.0** (the `herdr plugin` command must exist).
- **One** JS runtime on `PATH` — either works, no configuration needed:
  - **Bun** (any recent version), or
  - **Node.js >= 23.6**.

The plugin's TypeScript sources (`src/*.ts`) run directly on either runtime —
no build step, no bundler, and no npm install required just to run it.
`bin/run` (used by every command in `herdr-plugin.toml`) auto-detects Bun
first and falls back to Node; force one explicitly with
`LIVE_SYNC_PANES_RUNTIME=node` or `=bun`.

Check what you have:

```bash
herdr --version
bun --version || node --version
```

> Installing and *contributing to* the plugin (typecheck, tests) is a
> separate, Node+npm-only step — see [Development](#development) below. You
> don't need npm at all just to use the plugin day to day.

## Install

### Local development

```bash
herdr plugin link /path/to/live-sync-panes
herdr plugin list          # confirm "live-sync-panes" is registered
```

With a link, edits to `src/*.ts` take effect on the next run (no re-link
needed). After editing `herdr-plugin.toml`, run `herdr plugin link` again to
re-read the manifest.

### From GitHub

```bash
herdr plugin install wg1k/live-sync-panes
herdr plugin list
```

Pin a specific tag/branch/commit with `--ref`.

### Keybinding

Manifest keybindings are only picked up when a client **attaches** — a
running session won't see them after `plugin link`. To bind the keys on a
live session, add them to `~/.config/herdr/config.toml` and reload:

```toml
[[keys.command]]
key = "prefix+a"
type = "plugin_action"
command = "live-sync-panes.broadcast"
description = "broadcast a command to all panes in this tab"

[[keys.command]]
key = "prefix+y"
type = "plugin_action"
command = "live-sync-panes.sync"
description = "live-sync keystrokes to all panes in this tab"
```

```bash
herdr server reload-config
```

> Note: `plugin_pane` is **not** a valid keybinding `type`. Keys can only
> target actions, which is why each binding points at an action that opens
> the corresponding overlay pane.

## Usage

Make sure the tab you're in has more than one pane (split it first):

```bash
herdr pane split --current --direction right
herdr pane split --current --direction down
```

### Broadcast vs. live sync — when to use which

Live sync relays *every* keystroke, so it's tempting to wonder why broadcast
exists at all. They solve different problems:

- **Broadcast** validates before it sends anything. You edit the command
  locally (backspace, retype, whatever) and only the final, complete line
  ever reaches the target panes, submitted as one atomic command. A typo
  you correct before pressing Enter never touches any target pane.
- **Live sync** relays raw input with no buffering or undo — every
  keystroke, including a mistaken one, lands on every target pane
  immediately. That's required for genuinely interactive things (`vim`,
  `git rebase -i`, a REPL, answering an interactive prompt), where
  line-at-a-time dispatch can't work at all — but it also means there's no
  safety net for a typo.

Rule of thumb: reach for **broadcast** when it's "run this exact command
everywhere," and **live sync** when it's "drive an interactive program the
same way in multiple places."

### Broadcast (one-shot)

Open with **`prefix+a`**, or manually:

```bash
herdr plugin action invoke live-sync-panes.broadcast
```

This opens as a **split** alongside your existing panes (not a full-screen
overlay), so you can see them the whole time:

```
Broadcast to 2 pane(s) in tab w2:t1 — command:
```

Type a command and press Enter — it runs in every one of them at once. Press
Enter again on an empty prompt to close without doing anything.

### Live sync (continuous)

Open with **`prefix+y`**, or manually:

```bash
herdr plugin action invoke live-sync-panes.sync
```

This opens as a **split** alongside your existing panes, so you can watch
them react as you type:

```
LIVE SYNC — typing here mirrors to 2 pane(s) in tab w2:t1.
Press Ctrl-] to stop syncing and close.
```

> **Why this pane can't be hidden or auto-sized smaller:** Herdr's plugin
> API (v1) has no headless/hidden pane concept — every plugin pane is a
> visible tile, and `plugin pane open` has no ratio/size option (only the
> unrelated `herdr pane split` does). A follow-up resize call could shrink
> it after opening, but that call would be touching your live pane layout
> unattended, which is exactly the kind of automated layout manipulation
> that should not happen without you driving it. If you want it smaller,
> resize it yourself with Herdr's own resize mode (`prefix+r`, arrow keys)
> — that's you controlling your layout, not this plugin doing it for you.

Press **`prefix+y` again** to stop (it's a toggle, same as pressing it to
start — no need to reach for Ctrl-]), or **Ctrl-]** directly from inside the
pane.

Everything you type from here on — including Enter and Ctrl-C — is relayed
to every target pane as you type it, same as tmux's `synchronize-panes`.
This pane does **not** echo what you type: watch the target panes
themselves to see it land.

> **No visual indicator on target panes.** An earlier version of this plugin
> tried to badge target panes via `herdr pane report-metadata
> --custom-status`, matching the same command Herdr's own agent-status
> sidebar entries use. That badge only renders inside Herdr's sidebar agent
> panel, which (by design — confirmed by reading Herdr's own source,
> `src/workspace/aggregate.rs`) only lists panes running a *detected agent*
> (Claude, Pi, Codex, etc.); a plain shell pane never gets a sidebar row at
> all, so the badge was silently invisible for the plugin's most common use
> case. Removed rather than kept as dead code — the split placement (you can
> already see every target pane on screen) is the actual visual feedback.

## How it works

- `src/lib.ts` has the shared plumbing: `herdr pane list` (JSON) filtered
  down to the current tab (via `HERDR_TAB_ID`, falling back to the focused
  pane's tab), excluding this overlay's own pane (`HERDR_PANE_ID`). IO
  (spawning `herdr`) is separated from pure logic (parsing/filtering), so the
  logic is unit-tested without a real `herdr` binary — see `test/lib.test.ts`.
- `src/broadcast.ts` prompts once, then runs `herdr pane run <pane_id>
  <command>` per target pane (submits the command plus Enter atomically).
- `src/live.ts` puts its own stdin into raw mode and, per input chunk, calls
  `herdr pane send-text <pane_id> <text>` for every target pane, with no
  local echo of its own (see the note under Live sync above for why).
- `src/open.ts` is the action bridge that opens either overlay pane, since
  keybindings can only target actions.
- `bin/run` is the runtime shim every command in `herdr-plugin.toml` goes
  through: it execs Bun if found on `PATH`, else Node.

## Development

Typecheck and tests are Node+npm-only tooling, independent of which runtime
end users run the plugin with:

```bash
npm install       # dev-only deps: typescript, @types/node
npm run typecheck # tsc --noEmit, strict mode
npm test          # node --test — pure logic in lib.ts, no herdr binary needed
```

## Uninstall

```bash
herdr plugin uninstall live-sync-panes   # if installed from GitHub
herdr plugin unlink live-sync-panes      # if linked for local development
```

## License

[MIT](./LICENSE)
