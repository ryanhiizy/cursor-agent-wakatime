# cursor-agent-wakatime

WakaTime heartbeats for Cursor Agent on macOS, native Linux, Windows, and WSL.

> This package tracks Cursor Agent activity through Cursor hooks. It is not a replacement for the official WakaTime editor plugin for normal typing/editing time.

## What It Does

- Installs Cursor `beforeSubmitPrompt`, `afterAgentResponse`, `afterFileEdit`, `postToolUse`, and `stop` hooks.
- Records files edited by Cursor Agent file-edit and write-tool events during a turn.
- Sends a WakaTime heartbeat after completed Cursor Agent responses.
- Attributes activity to the edited files when Cursor exposes them through hook payloads.
- Falls back to project-level app activity when no file path is available.
- Counts the whole agent run, not just the moments a hook fired (see [Agent Run Time](#agent-run-time)).

> All Cursor Agent activity is tracked. When there is no detected file edit, WakaTime may show that activity as project-level `Other` time.

## Agent Run Time

A long agent turn (thinking, running tools, waiting on a build) used to show up as a few minutes, because WakaTime only saw heartbeats when a response or edit landed and drops gaps over 15 minutes.

- `beforeSubmitPrompt` records the turn's start in `~/.wakatime/cursor-agent-wakatime-spans/<conversation_id>.json`.
- `afterAgentResponse` and `stop` send one `ai coding` app heartbeat every 2 minutes from the start to now, backdated with `--time`, in a single `--extra-heartbeats` call. `afterAgentResponse` moves the start up, `stop` clears it, so nothing is sent twice.
- A new turn in the same chat that starts 5 minutes or less after the last one ended fills that gap too.
- A start older than 6 hours is treated as stale (crash, force quit) and dropped. Span files are per conversation, so parallel chats never share state.
- Git worktrees roll up to the main repo's project name.

WakaTime gives each moment to one project, so parallel agents in different projects split that time between them on the dashboard.

## Prerequisites

- Node.js 18 or newer.
- Cursor with hook support.
- WakaTime installed and configured before installing this package.
- A working WakaTime config at `~/.wakatime.cfg` or `C:\Users\<user>\.wakatime.cfg`.

WakaTime CLI lookup:

| Environment | CLI path |
| --- | --- |
| Windows + WSL | `WAKATIME_CLI_PATH` or `/mnt/c/Users/<user>/.wakatime/wakatime-cli-windows-amd64.exe` |
| macOS | `WAKATIME_CLI_PATH`, `wakatime-cli` on `PATH`, Homebrew paths, then `~/.wakatime/wakatime-cli*` fallbacks |
| Native Linux | `WAKATIME_CLI_PATH`, `wakatime-cli` on `PATH`, then `~/.wakatime/wakatime-cli` or `~/.wakatime/wakatime-cli-linux-<arch>` (`amd64`, `arm64`, `386`, or `arm`) |

> For Cursor installed on Windows but working on a project inside WSL, install and configure WakaTime on Windows. The hook runs from WSL but sends heartbeats through the Windows WakaTime CLI.

## Install

```bash
npm install -g cursor-agent-wakatime
cursor-agent-wakatime install
```

On native Linux, install and configure a Linux WakaTime CLI with a local `~/.wakatime.cfg`; Windows mounts and WSL are not required. Then run:

```bash
cursor-agent-wakatime install
cursor-agent-wakatime doctor
cursor-agent-wakatime test
```

For explicit paths, use `--wakatime-cli /path/to/wakatime-cli` and `--wakatime-config /path/to/.wakatime.cfg`. Native installed hooks retain both paths so they also work when Cursor has a different environment. The `hook-wsl` command name is retained for compatibility and runs natively on Linux and macOS.

Restart Cursor after installing or changing hooks.

### Existing Hooks

Install keeps existing hooks from other tools, replaces any previous `cursor-agent-wakatime` entry, and backs up previous hook files to `hooks.json.bak`. On Windows + WSL, it installs both WSL and Windows Cursor hooks.

## Commands

| Command | Purpose |
| --- | --- |
| `cursor-agent-wakatime install` | Add Cursor `beforeSubmitPrompt`, `afterAgentResponse`, `afterFileEdit`, `postToolUse`, and `stop` hooks. |
| `cursor-agent-wakatime uninstall` | Remove only this package's Cursor hook entries. |
| `cursor-agent-wakatime status` | Print hook, log, state, WakaTime CLI, and installed command paths. |
| `cursor-agent-wakatime doctor` | Check that WakaTime CLI/config paths are available. |
| `cursor-agent-wakatime test` | Send one project heartbeat for the current directory. |
| `cursor-agent-wakatime test-wsl` | Compatibility alias for WSL installs. |
| `cursor-agent-wakatime test-windows` | Send one test heartbeat through the Windows hook path when available. |
| `cursor-agent-wakatime send-span --start <unix> --end <unix> --cwd <dir> [--dry-run]` | Send one finished span the way the hooks do, and wait for it. For backfilling turns the hooks missed. Repeat sends don't add time. Spans over 6 hours are refused, so split them. `--dry-run` prints the project and beat count. |

## Files Written

macOS/native Linux:

| File | Purpose |
| --- | --- |
| `~/.cursor/hooks.json` | Cursor hook configuration. |
| `~/.cursor/cursor-agent-wakatime.log` | Hook debug log, only written when debug logging is enabled. |
| `~/.wakatime/cursor-agent-wakatime.config.json` | Package config. |
| `~/.wakatime/cursor-agent-wakatime.json` | Stores the last heartbeat timestamp/signature so repeated hook runs do not spam duplicate WakaTime heartbeats. |
| `~/.wakatime/cursor-agent-wakatime-turns/*.jsonl` | Temporary edited-file queue log used to keep edit hooks lightweight. |
| `~/.wakatime/cursor-agent-wakatime-spans/<conversation_id>.json` | Open agent turn start and last end, for span heartbeats. Pruned after 6 hours. |

Windows Cursor working on a WSL project:

| File | Purpose |
| --- | --- |
| `~/.cursor/hooks.json` | WSL Cursor hook configuration. |
| `~/.cursor/cursor-agent-wakatime.log` | WSL hook debug log, only written when debug logging is enabled. |
| `~/.wakatime/cursor-agent-wakatime.config.json` | WSL package config. |
| `/mnt/c/Users/<user>/.cursor/hooks.json` | Windows Cursor hook configuration. |
| `/mnt/c/Users/<user>/.cursor/cursor-agent-wakatime.log` | Windows hook debug log, only written when debug logging is enabled. |
| `/mnt/c/Users/<user>/.wakatime/cursor-agent-wakatime.config.json` | Windows package config. |
| `/mnt/c/Users/<user>/.wakatime/cursor-agent-wakatime.json` | Stores the last heartbeat timestamp/signature so repeated hook runs do not spam duplicate WakaTime heartbeats. |
| `~/.wakatime/cursor-agent-wakatime-turns/events.jsonl` | WSL temporary edited-file queue log used to keep edit hooks lightweight without writing through `/mnt/c` on every edit. |
| `/mnt/c/Users/<user>/.wakatime/cursor-agent-wakatime-turns/events.jsonl` | Windows temporary edited-file queue log for the Windows hook. |

## Config

Install creates the config file at `~/.wakatime/cursor-agent-wakatime.config.json`:

```json
{
  "debug": false,
  "maxFileHeartbeats": 30
}
```

- `debug`: set to `true` to write hook debug logs. It is `false` by default.
- `maxFileHeartbeats`: caps how many edited-file heartbeats are sent per completed response. The default is `30`.

## Troubleshooting

```bash
cursor-agent-wakatime status
cursor-agent-wakatime test
```

If `test` reports `missing_wakatime_cli`, install or initialize WakaTime first, or set:

```bash
export WAKATIME_CLI_PATH=/absolute/path/to/wakatime-cli
```

On WSL, set this if Windows profile detection picks the wrong user:

```bash
export WAKATIME_WINDOWS_HOME='C:\Users\YourName'
```
