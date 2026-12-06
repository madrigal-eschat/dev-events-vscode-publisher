// Bundles the extension for the Node.js and web extension hosts, and with
// --tests the extension-host test suite.
import { readdirSync, rmSync } from 'node:fs'
import { build } from 'esbuild'

const production = process.argv.includes('--production')
const withTests = process.argv.includes('--tests')

// Start clean so a production build never ships a stale development source map.
rmSync('dist', { recursive: true, force: true })
rmSync('out', { recursive: true, force: true })

const common = {
  bundle: true,
  format: 'cjs',
  external: ['vscode'],
  sourcemap: !production,
  minify: production,
  logLevel: 'warning'
}

await build({
  ...common,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  platform: 'node',
  target: 'node20'
})

await build({
  ...common,
  entryPoints: ['src/web.ts'],
  outfile: 'dist/web/extension.js',
  platform: 'browser',
  target: 'es2022',
  mainFields: ['browser', 'module', 'main'],
  define: { global: 'globalThis' }
})

if (withTests) {
  const tests = readdirSync('test/vscode')
    .filter((name) => name.endsWith('.test.ts'))
    .map((name) => `test/vscode/${name}`)
  await build({
    ...common,
    entryPoints: tests,
    outdir: 'out/test/vscode',
    platform: 'node',
    target: 'node20',
    external: ['vscode', 'mocha']
  })
}
