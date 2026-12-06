# dev-events VS Code publisher: design

Status: written 2026-12-06 by the builder from the coordinator's brief.
**[decided]** marks a decision from the brief (the project owner's words);
**[call]** marks a decision the builder made on the owner's behalf that the
owner has not reviewed yet; **[open]** marks a question the owner must answer.

## Intent

A VS Code extension that publishes editor activity as dev-events messages,
built to the same quality bar and with a similar CI setup as
`dev-events-jetbrains-publisher` and `dev-events-orca-publisher`. **[decided]**
It must also run in VS Code forks: Cursor, Windsurf, VSCodium and Kiro.
**[decided]**

## Wire format

`dev-events-mqtt/MESSAGE-FORMAT.md` (version 1.2) is normative. **[decided]**

- CloudEvents 1.0, structured JSON, `sourcetype: "editor"`, QoS 0,
  fire-and-forget. Optional fields are omitted, never `null`.
- `source`: `editor/{host}/vscode/{specific}`. **[decided]** `host` is the
  first label of the hostname, overridable by the `hostLabel` setting.
  `specific` derives from `vscode.env.appName`: **[call]**

  | `appName` | `specific` |
  |---|---|
  | `Visual Studio Code` | `vscode` |
  | `Visual Studio Code - Insiders` | `vscode-insiders` |
  | `Visual Studio Code - Exploration` | `vscode-exploration` |
  | `Code - OSS` / `Code - OSS Dev` | `code-oss` |
  | `VSCodium` / `VSCodium - Insiders` | `vscodium` / `vscodium-insiders` |
  | `Cursor` | `cursor` |
  | `Windsurf` / `Windsurf - Next` | `windsurf` / `windsurf-next` |
  | `Kiro` | `kiro` |
  | anything else | lower-case slug of `appName` (`[a-z0-9-]`), or omitted when empty |

- `subject`: workspace folder that owns the event, home-relative (`~/...`) or
  absolute outside home. Toggled by `includeProject`. **[decided]**
- Topic: `{topicPrefix}/{host}` when `includeHost` is on, else `{topicPrefix}`;
  default prefix `dev-events`, as in both siblings.
- Only event types defined in MESSAGE-FORMAT.md are emitted. **[decided]**

## Event mapping

| dev-events type | VS Code hook | Notes |
|---|---|---|
| `task.started` | `tasks.onDidStartTask` | Only `ShellExecution`/`ProcessExecution` tasks not in the Test group. `name` only in FULL. |
| `task.succeeded` / `task.failed` | `tasks.onDidEndTaskProcess` (exit code) then `tasks.onDidEndTask` | Exit code 0 is success, anything else failure. A process task ended without an exit code (terminated) is `failed` without `exit_code`. `exit_code` only in FULL. **[call]** |
| `test.started` | `onDidStartTask` for a task whose `group` is `TaskGroup.Test` | See "Tests" below. |
| `test.succeeded` / `test.failed` | end of a Test-group task | Always normalised counts (`1/0/0`, `0/1/0`), because VS Code exposes no counts. |
| `file.saved` | `workspace.onDidSaveTextDocument`, `workspace.onDidSaveNotebookDocument` | `file_path` only in FULL. |
| `file.opened` / `file.closed` | `window.tabGroups.onDidChangeTabs` | First tab for a resource opens it, last tab closing closes it. **[call]** see below. |
| `breakpoint.hit` | debug adapter tracker (`debug.registerDebugAdapterTrackerFactory('*')`), DAP `stopped` event | Reasons `breakpoint`, `function breakpoint`, `data breakpoint`, `instruction breakpoint`. FULL adds `file_path`/`line` from the first frame of the `stackTrace` response VS Code itself requests. |
| `vcs.committed` | built-in git extension API `Repository.onDidCommit` | Data is always `{}`. |
| `vcs.branch.changed` | git `Repository.state.onDidChange`, comparing `HEAD.name` | The first state seen for a repository is a baseline, not a change. `branch` only in FULL; omitted for detached HEAD. |
| `editor.focus.gained` / `lost` | `window.onDidChangeWindowState` | Emitted on transitions only. |

### File opened/closed: tabs, not documents **[call]**

`workspace.onDidOpenTextDocument` fires whenever any extension or language
server loads a document (hover previews, git diffs, `openTextDocument` calls),
and `onDidCloseTextDocument` fires when the document is disposed, which can be
minutes after its editor closed. Neither matches "the user opened/closed a file
in the editor". The Tabs API (`window.tabGroups`, stable since 1.67) does: a tab
is exactly an editor. The publisher reference-counts tabs per resource URI
across all groups, so a file split into two groups is one open and one close,
matching the JetBrains `fileOpened`/`fileClosed` behaviour. Tabs whose input is
`TabInputText`, `TabInputNotebook` or `TabInputCustom` count; diff, terminal,
webview and settings tabs do not. Tabs already open at activation are a
baseline and do not emit `file.opened`.

### Tests: what is observable **[decided: say honestly]**

The Testing API does not let one extension observe another's runs: a
`TestRun` belongs to the `TestController` that created it, and the read-only
observer API (`tests.testResults`, `tests.onDidChangeTestResults`, proposal
`testObserver`) has never been finalised, so Marketplace and Open VSX
extensions cannot use it. Runs from the Test Explorer, CodeLens "Run Test" and
test-framework extensions are therefore invisible to this publisher.

What is observable is a task in the Test group (`"group": "test"` in
`tasks.json`, or a provider such as npm's `test` script task). Its start and
process exit code map onto `test.started` and `test.succeeded`/`test.failed`.
Counts are not available, so the publisher always emits the protocol's
normalised counts, in REDACTED and FULL alike. Test-group tasks emit `test.*`
and not `task.*`, so a consumer does not count one run twice. **[call]**

### Not emitted

- `devevents.keypresses`: VS Code has no keypress API. `onDidChangeTextDocument`
  counts edits, not keys: a paste, an undo, a formatter, a refactoring,
  auto-closing brackets, inline completion acceptance and edits by AI agents
  all arrive as content changes, and navigation keys and shortcuts produce
  none. Overriding the `type` command would see typed characters, but only one
  extension can own it (it would break Vim emulation) and it slows typing. The
  publisher skips the event. **[decided: skip unless it honestly maps]**
- `devevents.vcs.pushed`: the git extension API has no push event
  (`onDidPublish` covers only publishing a new branch). Skipped.
- `devevents.vcs.pullrequest.*`, `devevents.agent.*`: no editor-neutral hook.
- `CustomExecution` tasks: they have no process and no exit code, so success
  cannot be told from failure. Skipped entirely, start included. **[call]**

## Settings and privacy **[decided: same model as the siblings]**

All settings are under `devEvents.*` in `contributes.configuration` with
`"scope": "application"`, so only user settings can change them. A workspace's
`.vscode/settings.json` cannot redirect events to another broker or turn an
event on. **[call]**

| Setting | Default | |
|---|---|---|
| `brokerUrl` | `tcp://localhost:1883` | `mqtt`, `mqtts`, `tcp`, `ssl`, `ws`, `wss`; no credentials in the URL. |
| `username` | empty | |
| `clientId` | empty | Empty: generate a UUID once and keep it in `globalState` (not settings, so Settings Sync never copies one client ID to two machines). |
| `topicPrefix` | `dev-events` | |
| `includeHost` | `true` | |
| `hostLabel` | empty | Overrides the hostname label in `source` and topic. |
| `homeSubnet` | empty | IPv4 CIDR; publish only when a local IPv4 address matches. Blank: always. |
| `includeProject` | `true` | Include `subject`. |
| `events.<name>` | `OFF` | One `OFF`/`REDACTED`/`FULL` enum per supported event. |

- Password: SecretStorage (`context.secrets`) through the commands
  **Dev Events: Set MQTT Password** and **Dev Events: Clear MQTT Password**.
  Never in settings, logs or the status bar.
- REDACTED keeps required fields and drops optional ones (`name`, `exit_code`,
  `file_path`, `line`, `branch`). Events without optional fields (focus,
  commit, test started) send the same data in REDACTED and FULL, as the
  JetBrains `FULL_ONLY_EVENTS`. Test results are always normalised.
- Payloads are built from an allowlist per event, never by copying a VS Code
  or DAP object. No file contents, terminal output, commit messages or
  credentials are read for payloads. Logs carry state names and diagnostic
  codes, not URLs with credentials, paths or payloads.
- An information message at activation when every event is OFF, with an
  "Open Settings" action, mirroring the JetBrains startup notifier.
- A status bar item shows the MQTT connection state; its tooltip shows the
  latest diagnostic code (the Orca publisher's codes).
- Any `devEvents` configuration change or password change rebuilds the
  publisher.

## Hosts **[decided: pure-JS MQTT, as many hosts as feasible]**

| Host | Support |
|---|---|
| Desktop VS Code and forks (Node extension host) | Full. `mqtt`, `mqtts`, `ws`, `wss`. |
| Remote (SSH, WSL, Dev Containers, Codespaces) | Runs as a workspace extension next to the git extension, so the broker must be reachable from the remote machine and the home-subnet gate checks the remote machine's addresses. **[open]** |
| Web extension host (vscode.dev, github.dev, code-server web) | `browser` entry point built from the same core. Browsers have no TCP, so only `ws`/`wss` broker URLs work. No hostname: `hostLabel` is used, else `web`. No local addresses: a set `homeSubnet` blocks publishing (fails closed). No git extension API, so VCS events are absent. Built and unit-tested, not run in a browser. |

mqtt.js 5 is pure JavaScript and runs in both. The core (`src/core/`) imports
neither `vscode` nor Node built-ins; host differences sit behind a small
`Platform` interface (`src/platform/node.ts`, `src/platform/web.ts`).

## Engines and forks

`engines.vscode` is `^1.90.0` (`debug.onDidChangeActiveStackItem` era; tabs,
SecretStorage and LogOutputChannel are older). Current Cursor, Windsurf,
VSCodium and Kiro builds report a 1.9x or later engine. **[call]** The git
`onDidCommit` event arrived in the git extension's API in early 2024; when a
fork's git extension lacks it, `vcs.committed` is not emitted rather than
guessed from HEAD changes.

## Architecture

```text
src/core/        pure TypeScript, unit-tested with Vitest, 100% diff coverage
  events.ts       supported event list, setting keys, modes
  settings.ts     parse and validate raw settings
  envelope.ts     CloudEvents envelope, source, topic
  editor-id.ts    appName -> specific
  paths.ts        subject and file_path formatting
  payloads.ts     allowlisted data builders per event and mode
  subnet.ts       IPv4 CIDR gate without node:net
  status.ts       diagnostic codes and status text
  publisher.ts    MQTT publisher (injected connect)
  trackers/       tasks, tabs, breakpoints (DAP), git branch state machines
src/platform/    node.ts and web.ts: hostname, home directory, IPv4 addresses
src/vscode/      thin adapters from VS Code events to trackers and publisher
src/extension.ts activate/deactivate (node), src/web.ts (browser)
```

The adapters are excluded from Vitest coverage, as the Orca publisher excludes
its panel, and are exercised by the extension-host suite instead.

## Testing **[decided]**

- Vitest unit tests for every `src/core` and `src/platform` module, plus a
  contract test validating every emitted message against the protocol schema
  (`schemas/devevents.schema.json`, copied from dev-events-mqtt).
- MQTT integration test against a throwaway loopback Mosquitto
  (`docker-compose.yml`, `mosquitto/`, `scripts/integration-test.sh`), as in
  the siblings.
- Extension-host tests with `@vscode/test-cli` + `@vscode/test-electron`
  (Mocha). They activate the extension and check contributions; when
  `MQTT_INTEGRATION_URL` is set they save a file and run tasks with events set
  to FULL and assert on what the broker receives. CI runs them under `xvfb-run`.

## CI and release

Same shape as the Orca publisher: the shared `_node-ci.yml` (lint, typecheck,
tests with coverage, diff-cover 100% on PRs), `_gitleaks.yml`,
`_commitlint.yml`, `_markdown-lint.yml`, `_prose-lint.yml` and `_semrel.yml`,
pinned to the released `ci-workflows` commit. Added for this toolchain:

- `extension-host`: build, Mosquitto via Docker Compose, `xvfb-run -a`
  extension-host tests.
- `package`: `vsce package`, upload the VSIX as a workflow artifact.
- After semantic-release reports a release: build the VSIX from the release
  tag and attach it to the GitHub release. Marketplace and Open VSX publishing
  steps (`vsce publish --packagePath`, `ovsx publish`) exist in that job but
  only run when the repository variable `PUBLISH_EXTENSIONS` is `true` and the
  `VSCE_PAT` / `OVSX_PAT` secrets exist. **[decided: designed, not run]**

semantic-release bumps `package.json`, writes `CHANGELOG.md` and tags; the
version lands in the VSIX from `package.json`.

## Open questions for the owner

1. Remote development: keep the extension on the workspace side (git events
   work, broker must be reachable from the remote) or prefer the UI side
   (`extensionKind: ["ui", "workspace"]`: local broker and home network, but
   no git events in remotes)?
2. Should Test-group tasks also emit `task.*`, in addition to `test.*`?
3. Marketplace publisher ID (`madrigal-eschat` is assumed) and Open VSX
   namespace ownership.
4. Proposed protocol addition, not emitted: none required. A possible future
   `devevents.editor.edits` (edit-count, distinct from keypresses) would let
   VS Code-family editors report typing activity honestly.
5. Should Insiders/Exploration builds report `vscode` rather than
   `vscode-insiders`?
