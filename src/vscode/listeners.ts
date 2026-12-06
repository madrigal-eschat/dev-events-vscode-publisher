import * as vscode from 'vscode'
import { branchData, breakpointData, emptyData, fileData } from '../core/payloads'
import { DapBreakpointTracker } from '../core/trackers/breakpoints'
import { FocusTracker } from '../core/trackers/focus'
import { BranchTracker } from '../core/trackers/git'
import { TabTracker } from '../core/trackers/tabs'
import { type MappedEvent, TaskTracker } from '../core/trackers/tasks'
import type { GitExtension, Repository } from './git-api'
import { isFileResource, type Locations } from './locations'
import type { PublisherRuntime } from './runtime'

type Subscriptions = vscode.Disposable[]

export function registerTaskListeners(
  runtime: PublisherRuntime,
  locations: Locations,
  subscriptions: Subscriptions
): void {
  const tracker = new TaskTracker<vscode.TaskExecution>()
  const emit = (event: MappedEvent | undefined) => {
    if (event !== undefined) {
      runtime.publish(event.type, event.build, event.subject)
    }
  }
  subscriptions.push(
    vscode.tasks.onDidStartTask(({ execution }) => {
      const { task } = execution
      const scope = task.scope
      const folder = typeof scope === 'object' ? scope : locations.folderFor(undefined)
      emit(
        tracker.started(execution, {
          name: task.name,
          isTest: task.group?.id === vscode.TaskGroup.Test.id,
          hasProcess:
            task.execution instanceof vscode.ShellExecution ||
            task.execution instanceof vscode.ProcessExecution,
          subject: locations.subjectForFolder(folder)
        })
      )
    }),
    vscode.tasks.onDidEndTaskProcess(({ execution, exitCode }) => {
      tracker.processEnded(execution, exitCode)
    }),
    vscode.tasks.onDidEndTask(({ execution }) => emit(tracker.ended(execution)))
  )
}

export function registerFileListeners(
  runtime: PublisherRuntime,
  locations: Locations,
  subscriptions: Subscriptions
): void {
  const fileEvent = (
    type: 'devevents.file.saved' | 'devevents.file.opened' | 'devevents.file.closed',
    uri: vscode.Uri
  ) => {
    if (isFileResource(uri)) {
      runtime.publish(
        type,
        (mode) => fileData(mode, locations.filePathFor(uri)),
        locations.subjectFor(uri)
      )
    }
  }

  // Editor tabs, not documents: onDidOpenTextDocument also fires for
  // documents no editor shows, and onDidCloseTextDocument fires late.
  const tabs = new TabTracker()
  const uris = new Map<string, vscode.Uri>()
  const snapshot = (): string[] => {
    const keys: string[] = []
    for (const group of vscode.window.tabGroups.all) {
      for (const tab of group.tabs) {
        const input = tab.input
        if (
          input instanceof vscode.TabInputText ||
          input instanceof vscode.TabInputNotebook ||
          input instanceof vscode.TabInputCustom
        ) {
          const key = input.uri.toString()
          uris.set(key, input.uri)
          keys.push(key)
        }
      }
    }
    return keys
  }
  tabs.sync(snapshot())

  subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) =>
      fileEvent('devevents.file.saved', document.uri)
    ),
    vscode.workspace.onDidSaveNotebookDocument((notebook) =>
      fileEvent('devevents.file.saved', notebook.uri)
    ),
    vscode.window.tabGroups.onDidChangeTabs(() => {
      const changes = tabs.sync(snapshot())
      for (const key of changes.opened) {
        fileEvent('devevents.file.opened', uris.get(key) as vscode.Uri)
      }
      for (const key of changes.closed) {
        fileEvent('devevents.file.closed', uris.get(key) as vscode.Uri)
        uris.delete(key)
      }
    })
  )
}

export function registerDebugListeners(
  runtime: PublisherRuntime,
  locations: Locations,
  subscriptions: Subscriptions
): void {
  subscriptions.push(
    vscode.debug.registerDebugAdapterTrackerFactory('*', {
      createDebugAdapterTracker(session) {
        const folder = session.workspaceFolder ?? locations.folderFor(undefined)
        const tracker = new DapBreakpointTracker(
          (location) =>
            runtime.publish(
              'devevents.breakpoint.hit',
              (mode) =>
                breakpointData(
                  mode,
                  location === undefined
                    ? undefined
                    : {
                        filePath: locations.debugPathFor(location.path, folder),
                        line: location.line
                      }
                ),
              locations.subjectForFolder(folder)
            ),
          () => runtime.modeOf('devevents.breakpoint.hit') === 'FULL'
        )
        return {
          onWillReceiveMessage: (message) => tracker.willReceive(message),
          onDidSendMessage: (message) => tracker.didSend(message),
          onWillStopSession: () => tracker.stop()
        }
      }
    })
  )
}

export function registerFocusListener(
  runtime: PublisherRuntime,
  locations: Locations,
  subscriptions: Subscriptions
): void {
  const tracker = new FocusTracker(vscode.window.state.focused)
  subscriptions.push(
    vscode.window.onDidChangeWindowState((state) => {
      const type = tracker.update(state.focused)
      if (type !== undefined) {
        runtime.publish(type, emptyData, locations.subjectFor(undefined))
      }
    })
  )
}

// The built-in git extension is absent in the web host and can be disabled.
export async function registerGitListeners(
  runtime: PublisherRuntime,
  locations: Locations,
  subscriptions: Subscriptions,
  log: vscode.LogOutputChannel
): Promise<void> {
  const extension = vscode.extensions.getExtension<GitExtension>('vscode.git')
  if (extension === undefined) {
    log.info('Built-in git extension not available; VCS events are disabled')
    return
  }
  let git: GitExtension
  try {
    git = extension.isActive ? extension.exports : await extension.activate()
  } catch {
    log.warn('Built-in git extension failed to activate; VCS events are disabled')
    return
  }

  const branches = new BranchTracker<string>()
  const watched = new Map<string, vscode.Disposable[]>()
  let warnedNoCommitEvent = false

  const watch = (repository: Repository) => {
    const key = repository.rootUri.toString()
    if (watched.has(key)) {
      return
    }
    const subject = () => locations.subjectFor(repository.rootUri)
    const observe = () => {
      const head = repository.state.HEAD
      const change = branches.observe(
        key,
        head === undefined ? { loaded: false } : { loaded: true, branch: head.name }
      )
      if (change !== undefined) {
        runtime.publish(
          'devevents.vcs.branch.changed',
          (mode) => branchData(mode, change.branch),
          subject()
        )
      }
    }
    const disposables = [repository.state.onDidChange(observe)]
    if (repository.onDidCommit !== undefined) {
      disposables.push(
        repository.onDidCommit(() =>
          runtime.publish('devevents.vcs.committed', emptyData, subject())
        )
      )
    } else if (!warnedNoCommitEvent) {
      warnedNoCommitEvent = true
      log.warn('This git extension has no commit event; devevents.vcs.committed is disabled')
    }
    watched.set(key, disposables)
    observe()
  }

  const unwatch = (repository: Repository) => {
    const key = repository.rootUri.toString()
    for (const disposable of watched.get(key) ?? []) {
      disposable.dispose()
    }
    watched.delete(key)
    branches.forget(key)
  }

  const attach = () => {
    if (!git.enabled) {
      return
    }
    const api = git.getAPI(1)
    subscriptions.push(api.onDidOpenRepository(watch), api.onDidCloseRepository(unwatch))
    for (const repository of api.repositories) {
      watch(repository)
    }
  }

  subscriptions.push(
    git.onDidChangeEnablement((enabled) => {
      if (enabled) {
        attach()
      }
    }),
    {
      dispose: () => {
        for (const disposables of watched.values()) {
          for (const disposable of disposables) {
            disposable.dispose()
          }
        }
        watched.clear()
      }
    }
  )
  attach()
}
