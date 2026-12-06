import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // test/vscode runs inside the extension host through @vscode/test-cli.
    exclude: [...configDefaults.exclude, 'test/vscode/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.ts'],
      // The VS Code adapters need the extension host; test/vscode exercises them.
      exclude: ['src/extension.ts', 'src/web.ts', 'src/vscode/**']
    }
  }
})
