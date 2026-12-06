import * as vscode from 'vscode'
import { displayFilePath, homeRelative } from '../core/paths'
import type { Platform } from '../platform/platform'

// URI schemes that name a real file the user works on. Everything else
// (untitled, git, output, settings, notebook cells, ...) is not a file event.
const FILE_SCHEMES = new Set(['file', 'vscode-remote', 'vscode-vfs'])

export function isFileResource(uri: vscode.Uri): boolean {
  return FILE_SCHEMES.has(uri.scheme)
}

export class Locations {
  readonly #platform: Platform

  constructor(platform: Platform) {
    this.#platform = platform
  }

  folderFor(uri: vscode.Uri | undefined): vscode.WorkspaceFolder | undefined {
    const folder = uri === undefined ? undefined : vscode.workspace.getWorkspaceFolder(uri)
    return folder ?? vscode.workspace.workspaceFolders?.[0]
  }

  // The event subject: the owning workspace folder, home-relative. Only local
  // file-system folders have a path that means something to a consumer.
  subjectFor(uri: vscode.Uri | undefined): string | undefined {
    return this.subjectForFolder(this.folderFor(uri))
  }

  subjectForFolder(folder: vscode.WorkspaceFolder | undefined): string | undefined {
    if (folder === undefined || folder.uri.scheme !== 'file') {
      return undefined
    }
    return homeRelative(folder.uri.fsPath, this.#platform.homeDir(), this.#options())
  }

  // file_path: workspace-relative inside a workspace folder, else
  // home-relative for local files, else omitted.
  filePathFor(uri: vscode.Uri): string | undefined {
    const folder = vscode.workspace.getWorkspaceFolder(uri)
    if (uri.scheme === 'file') {
      return displayFilePath(
        uri.fsPath,
        folder?.uri.scheme === 'file' ? folder.uri.fsPath : undefined,
        this.#platform.homeDir(),
        this.#options()
      )
    }
    if (folder === undefined) {
      return undefined
    }
    const relative = displayFilePath(uri.path, folder.uri.path, undefined)
    return relative.startsWith('/') ? undefined : relative
  }

  // DAP reports absolute paths on the debuggee's file system.
  debugPathFor(path: string, folder: vscode.WorkspaceFolder | undefined): string {
    return displayFilePath(
      path,
      folder?.uri.scheme === 'file' ? folder.uri.fsPath : undefined,
      this.#platform.homeDir(),
      this.#options()
    )
  }

  #options() {
    return { ignoreCase: this.#platform.ignoreCase }
  }
}
