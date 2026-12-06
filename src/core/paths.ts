export type PathOptions = { ignoreCase?: boolean }

function normalise(path: string): string {
  const slashed = path.replace(/\\/g, '/')
  return slashed.length > 1 ? slashed.replace(/\/+$/, '') : slashed
}

// Returns the part of `path` below `root` (without a leading slash), '' for
// the root itself, or undefined when `path` is outside `root`.
function below(path: string, root: string, options: PathOptions): string | undefined {
  const fold = (value: string) => (options.ignoreCase === true ? value.toLowerCase() : value)
  const p = normalise(path)
  const r = normalise(root)
  if (fold(p) === fold(r)) {
    return ''
  }
  if (fold(p).startsWith(`${fold(r)}/`)) {
    return p.slice(r.length + 1)
  }
  return undefined
}

// MESSAGE-FORMAT.md: home-relative (`~/projects/app`), or absolute outside home.
export function homeRelative(
  path: string,
  home: string | undefined,
  options: PathOptions = {}
): string {
  const rest = home === undefined ? undefined : below(path, home, options)
  if (rest === undefined) {
    return normalise(path)
  }
  return rest === '' ? '~' : `~/${rest}`
}

// Workspace-relative inside the owning workspace folder, else home-relative.
export function displayFilePath(
  filePath: string,
  workspaceFolder: string | undefined,
  home: string | undefined,
  options: PathOptions = {}
): string {
  const rest = workspaceFolder === undefined ? undefined : below(filePath, workspaceFolder, options)
  if (rest !== undefined && rest !== '') {
    return rest
  }
  return homeRelative(filePath, home, options)
}
