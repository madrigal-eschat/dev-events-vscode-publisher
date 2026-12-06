// The subset of the built-in git extension's API this publisher reads. The
// full, authoritative declaration is extensions/git/src/api/git.d.ts in the
// microsoft/vscode repository; only the members used here are declared, and
// newer ones are optional because forks may ship an older git extension.
import type { Event, Uri } from 'vscode'

export interface Branch {
  readonly name?: string
  readonly commit?: string
}

export interface RepositoryState {
  readonly HEAD: Branch | undefined
  readonly onDidChange: Event<void>
}

export interface Repository {
  readonly rootUri: Uri
  readonly state: RepositoryState
  // Added to the git extension API in 2024; absent in older forks.
  readonly onDidCommit?: Event<void>
}

export interface API {
  readonly repositories: Repository[]
  readonly onDidOpenRepository: Event<Repository>
  readonly onDidCloseRepository: Event<Repository>
}

export interface GitExtension {
  readonly enabled: boolean
  readonly onDidChangeEnablement: Event<boolean>
  getAPI(version: 1): API
}
