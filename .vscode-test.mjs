import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig } from '@vscode/test-cli'

// A short, fresh user data directory: VS Code's IPC socket path inside it must
// stay under 104 characters, and every run starts from default settings.
const userDataDir = mkdtempSync(join(tmpdir(), 'devev-'))

// VSCODE_TEST_VERSION selects the editor build: `stable` by default, or the
// minimum supported engine (`1.90.0`) in CI.
export default defineConfig({
  files: 'out/test/vscode/**/*.test.js',
  version: process.env.VSCODE_TEST_VERSION ?? 'stable',
  workspaceFolder: 'test/fixtures/workspace',
  launchArgs: ['--disable-workspace-trust', '--user-data-dir', userDataDir],
  mocha: {
    ui: 'bdd',
    timeout: 60000
  }
})
