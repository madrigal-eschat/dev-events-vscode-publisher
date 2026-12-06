# Maintaining the VS Code publisher

Use the Node version in `.nvmrc` and install dependencies with `npm ci`.
Run `npm run lint`, `npm run typecheck`, and `npm test -- --coverage`.
Compare changed executable lines with `origin/main` using
`diff-cover coverage/lcov.info --compare-branch=origin/main --fail-under=100`.
For real MQTT delivery, run `./scripts/integration-test.sh` or set
`MQTT_INTEGRATION_URL` to a throwaway loopback Mosquitto broker.

Keep logic in `src/core/` (no `vscode` or Node built-in imports, so the web
bundle can use it) and cover it with Vitest under `test/core/`. Host details
live in `src/platform/` (`node.ts`, `web.ts`). `src/vscode/`, `src/extension.ts`
and `src/web.ts` are thin adapters: Vitest coverage excludes them, and the
Mocha suite in `test/vscode/` exercises them in a real extension host. Run it
with `npm run test:vscode`, or `./scripts/integration-test.sh --vscode` to add
the broker-backed checks. Use `xvfb-run -a` on Linux without a display, and
`VSCODE_TEST_VERSION=1.90.0` for the minimum engine.

`npm run build` bundles `dist/extension.js` (Node) and `dist/web/extension.js`
(browser) with esbuild. `npm run package` must keep producing a VSIX that
contains only `dist/`, `package.json`, `README.md`, `CHANGELOG.md` and the
license; `.vscodeignore` controls that.

Keep event mappings aligned with dev-events `MESSAGE-FORMAT.md`; emit only
event types it defines and record any new event as a proposal for the owner.
Build payloads from allowlists in `src/core/payloads.ts`, keep file contents,
terminal output, commit messages and credentials out of payloads and logs, and
log diagnostic codes rather than raw errors. Every event defaults to OFF.
Settings stay application-scoped so workspace settings cannot change them. The
broker password lives only in SecretStorage. A new event needs an entry in
`EVENT_TYPES`, `EVENT_SETTING_KEYS`, the `contributes.configuration` in
`package.json`, the contract test and the README mapping table.

The design and its open questions are in `docs/superpowers/specs/`. The README
covers installation, settings, the event mapping and what is not observable.

Keep shared workflow references pinned to released commits. Semantic-release
handles the version, changelog and GitHub release; the release job attaches
the VSIX. Marketplace and Open VSX publishing runs only when the repository
variable `PUBLISH_EXTENSIONS` is `true`; do not enable it without the owner.
