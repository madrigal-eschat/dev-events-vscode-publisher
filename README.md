# dev-events VS Code Publisher

The extension publishes editor activity as dev-events messages: CloudEvents 1.0
over MQTT, as defined by the dev-events protocol (`MESSAGE-FORMAT.md` in
`dev-events-mqtt`, version 1.2). It runs in VS Code and in the VS Code forks
Cursor, Windsurf, VSCodium and Kiro. It publishes only the protocol events that
the editor API lets it observe reliably.

## Install

The extension is not yet on the Visual Studio Marketplace or Open VSX. Build
the package from a checkout and install it:

```sh
npm ci
npm run package
code --install-extension dev-events-vscode-publisher.vsix
```

Forks take the same file: `cursor --install-extension`, `windsurf
--install-extension`, `codium --install-extension`, or **Install from VSIX...**
in the Extensions view.

## Event mapping

| dev-events event                         | Editor hook                                                            | Data (FULL)                        | Data (REDACTED)   |
| ---------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------- | ----------------- |
| `devevents.task.started`                 | `tasks.onDidStartTask`, shell and process tasks outside the Test group | `name`                             | `{}`              |
| `devevents.task.succeeded`               | the task's process exits with code 0                                   | `duration_ms`, `name`              | `duration_ms`     |
| `devevents.task.failed`                  | the task's process exits with another code, or is terminated           | `duration_ms`, `name`, `exit_code` | `duration_ms`     |
| `devevents.test.started`                 | a task in the Test group starts                                        | `{}`                               | `{}`              |
| `devevents.test.succeeded` / `failed`    | a Test-group task ends                                                 | normalised counts                  | normalised counts |
| `devevents.file.saved`                   | `workspace.onDidSaveTextDocument` and `onDidSaveNotebookDocument`      | `file_path`                        | `{}`              |
| `devevents.file.opened`                  | the first editor tab for a file opens                                  | `file_path`                        | `{}`              |
| `devevents.file.closed`                  | the last editor tab for a file closes                                  | `file_path`                        | `{}`              |
| `devevents.breakpoint.hit`               | debug adapter `stopped` event for a breakpoint                         | `file_path`, `line`                | `{}`              |
| `devevents.vcs.committed`                | built-in git extension `Repository.onDidCommit`                        | `{}`                               | `{}`              |
| `devevents.vcs.branch.changed`           | git repository state, when the checked-out branch changes              | `branch`                           | `{}`              |
| `devevents.editor.focus.gained` / `lost` | `window.onDidChangeWindowState`                                        | `{}`                               | `{}`              |

- `file_path` is relative to the workspace folder that contains the file,
  `~/...` for other files in the home directory, and absolute otherwise.
- File events follow editor tabs, not documents. Extensions and language
  servers open documents that no editor shows, and a document closes some time
  after its last editor. A file shown in two editor groups opens and closes
  once. Tabs that are open when the extension starts don't produce events.
- Normalised test counts are `passed: 1, failed: 0, skipped: 0` on success and
  `passed: 0, failed: 1, skipped: 0` when the run fails.
- The breakpoint location comes from the top frame of the stack that the
  editor requests after the stop. Reasons `breakpoint`, `function breakpoint`,
  `data breakpoint` and `instruction breakpoint` count as hits. Steps,
  exceptions and pauses don't.

## Unsupported signals

- **Tests run from the Testing view.** An extension sees only the test runs of
  its own test controller. The API that lets one extension observe another's
  results (`tests.testResults`) is a proposal that published extensions can't
  use. Test events therefore come only from tasks in the Test group, such as
  `"group": "test"` in `tasks.json` or npm's `test` script task, and carry
  normalised counts because tasks don't report counts.
- **`devevents.keypresses`.** The editor API has no keypress event. Counting
  document changes would also count pastes, undo, formatting, refactorings and
  edits made by AI agents, and would miss navigation keys and shortcuts.
  Replacing the `type` command would break Vim emulation extensions.
- **`devevents.vcs.pushed`.** The git extension API has no push event.
- **Custom tasks** (`CustomExecution`) have no process or exit code, so the
  extension can't tell a passing run from a failing one. It publishes nothing for them.
- **`devevents.vcs.pullrequest.*` and `devevents.agent.*`.** The editor has no
  general event for these.

## Settings

Open **Settings** and search for `devEvents`, or run **Dev Events: Open
Settings**. All settings are application-scoped: only user settings count, so
a repository's `.vscode/settings.json` can't redirect events or turn one on.

| Setting                    | Default                | Description                                                                                |
| -------------------------- | ---------------------- | ------------------------------------------------------------------------------------------ |
| `devEvents.brokerUrl`      | `tcp://localhost:1883` | `tcp`, `mqtt`, `ssl`, `mqtts`, `ws` or `wss`. Don't put a username or password in the URL. |
| `devEvents.username`       | Empty                  | MQTT username.                                                                             |
| `devEvents.clientId`       | Empty                  | Empty means an ID generated once per machine and kept out of Settings Sync.                |
| `devEvents.topicPrefix`    | `dev-events`           | MQTT topic prefix.                                                                         |
| `devEvents.includeHost`    | `true`                 | Publish to `{topicPrefix}/{host}` instead of `{topicPrefix}`.                              |
| `devEvents.hostLabel`      | Empty                  | Host label in the source and topic. Empty means the first label of the hostname.           |
| `devEvents.homeSubnet`     | Empty                  | IPv4 CIDR. When set, publish only while a local IPv4 address is in it.                     |
| `devEvents.includeProject` | `true`                 | Include the workspace folder as the event `subject`, such as `~/projects/app`.             |
| `devEvents.events.*`       | `OFF`                  | One `OFF`, `REDACTED` or `FULL` setting per event in the mapping table.                    |

The event source is `editor/{host}/vscode/{specific}`. `specific` comes from
the editor's application name: `vscode`, `vscode-insiders`, `code-oss`,
`vscodium`, `cursor`, `windsurf`, `kiro`, or a lower-case form of any other
fork's name.

While every event is `OFF` the extension doesn't connect to the broker, and it
shows a notice when it starts. A configuration change reconnects with the new
settings.

### MQTT password

Run **Dev Events: Set MQTT Password** to store the broker password in the
editor's secret storage (the OS keychain on desktop), and **Dev Events: Clear
MQTT Password** to remove it. The password never appears in settings, logs or
the status bar.

### Status and logs

The **MQTT** status bar item shows the connection state, and its tooltip shows
the latest diagnostic code, for example `connection_refused` or
`broker_auth_failed`. Selecting the status bar item, or running **Dev Events:
Show Log**, opens the **Dev Events** output channel. The log shows the broker
scheme and hostname on each connection attempt and says whether credentials are
used. It never shows the password, event payloads or file paths.

## Event data and privacy

- Every event is `OFF` by default.
- Each payload is built from an allowlist of fields. The extension never
  forwards an editor, task or debug adapter object.
- REDACTED keeps required fields and drops every optional one. For events
  without optional fields, REDACTED and FULL send the same data.
- `includeProject` removes `subject`, and `hostLabel` replaces the hostname.
- The extension doesn't read file contents, terminal output, commit messages,
  debug variables or credentials for payloads.
- Events raised while disconnected or off the home subnet are dropped, not
  queued.

## Where it runs

| Host                                          | Support                                                                                                                                                                                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop (VS Code and forks)                   | All mapped events, over every broker transport.                                                                                                                                                                                          |
| Remote (SSH, WSL, Dev Containers, Codespaces) | The extension runs on the remote machine, next to the git extension. The broker must be reachable from there, and the home subnet is checked against the remote machine's addresses.                                                     |
| Web (vscode.dev, github.dev)                  | Built from the same code, but untested in a browser. Only `ws` and `wss` brokers work. The host label defaults to `web`. A set home subnet blocks publishing because the browser can't list local addresses. VCS events are unavailable. |

The minimum engine is VS Code 1.90. When a fork's git extension has no commit
event, the extension logs a warning and doesn't publish `vcs.committed`.

## Local maintainer checks

Run `npm ci`, `npm run lint`, `npm run typecheck` and `npm test -- --coverage`.
For the MQTT integration test, run `./scripts/integration-test.sh` with Docker
Compose, or set `MQTT_INTEGRATION_URL` to a throwaway loopback broker.

`npm run test:vscode` runs the extension-host suite in a downloaded VS Code.
`./scripts/integration-test.sh --vscode` runs it against the throwaway
broker, which adds the file, task and test event checks. Set
`VSCODE_TEST_VERSION=1.146.0` to test the minimum engine. On Linux without a
display, run it under `xvfb-run -a`.

`npm run package` builds `dev-events-vscode-publisher.vsix`.

GitHub Actions runs lint, typecheck, unit tests with 100% diff coverage,
gitleaks, commitlint, Markdown and prose lint, the extension-host suite under
Xvfb against Mosquitto on the current and minimum engines, and `vsce package`.

## Release

Semantic-release runs on `main`. It sets the version in `package.json`,
updates the changelog, tags the release and creates the GitHub release. A
follow-up job builds the VSIX from the release tag and attaches it to the
release.

Publishing to the Visual Studio Marketplace (`vsce publish`) and Open VSX
(`ovsx publish`) happens in the same job only when the repository variable
`PUBLISH_EXTENSIONS` is `true`. Before that, create the `madrigal-eschat`
publisher on the Marketplace and claim the namespace on Open VSX, then add the
`VSCE_PAT` and `OVSX_PAT` secrets. To publish a release by hand:

```sh
npx vsce publish --packagePath dev-events-vscode-publisher.vsix
npx ovsx publish dev-events-vscode-publisher.vsix
```
