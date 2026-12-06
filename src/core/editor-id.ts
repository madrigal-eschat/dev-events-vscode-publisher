// Maps `vscode.env.appName` to the `specific` part of the event source.
const KNOWN: ReadonlyArray<readonly [RegExp, string]> = [
  [/^Visual Studio Code$/, 'vscode'],
  [/^Visual Studio Code - Insiders$/, 'vscode-insiders'],
  [/^Visual Studio Code - Exploration$/, 'vscode-exploration'],
  [/^Code - OSS( Dev)?$/, 'code-oss']
]

export function editorSpecific(appName: string): string | undefined {
  for (const [pattern, specific] of KNOWN) {
    if (pattern.test(appName)) {
      return specific
    }
  }
  // Forks such as Cursor, Windsurf, VSCodium and Kiro report their own name.
  const slug = appName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug === '' ? undefined : slug
}
