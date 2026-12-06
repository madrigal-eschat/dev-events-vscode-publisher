import * as vscode from 'vscode'
import { editorSpecific } from '../core/editor-id'
import type { MqttConnect } from '../core/publisher'
import type { Platform } from '../platform/platform'
import {
  registerDebugListeners,
  registerFileListeners,
  registerFocusListener,
  registerGitListeners,
  registerTaskListeners
} from './listeners'
import { Locations } from './locations'
import { PublisherRuntime, type RuntimeState } from './runtime'

// Returned from activate() so the extension-host tests can observe state.
export type DevEventsApi = {
  readonly state: RuntimeState
  // Resolves once settings and the password have been applied.
  reloaded(): Promise<void>
}

let runtime: PublisherRuntime | undefined

export async function activateWith(
  context: vscode.ExtensionContext,
  platform: Platform,
  connect: MqttConnect
): Promise<DevEventsApi> {
  const log = vscode.window.createOutputChannel('Dev Events', { log: true })
  const specific = editorSpecific(vscode.env.appName)
  log.info(`Starting on ${platform.kind} host; source family vscode/${specific ?? '(none)'}`)

  const current = new PublisherRuntime({ context, platform, connect, specific, log })
  runtime = current
  const locations = new Locations(platform)
  let pending = current.reload()
  const reload = () => {
    pending = current.reload()
  }

  context.subscriptions.push(
    log,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('devEvents')) {
        reload()
      }
    }),
    context.secrets.onDidChange((event) => {
      if (current.isPasswordKey(event.key)) {
        reload()
      }
    }),
    vscode.commands.registerCommand('devEvents.setPassword', async () => {
      const password = await vscode.window.showInputBox({
        title: 'Dev Events: MQTT password',
        prompt: 'Stored in the editor secret storage. Leave empty to cancel.',
        password: true,
        ignoreFocusOut: true
      })
      if (password !== undefined && password !== '') {
        await current.setPassword(password)
        void vscode.window.showInformationMessage('Dev Events: MQTT password saved.')
      }
    }),
    vscode.commands.registerCommand('devEvents.clearPassword', async () => {
      await current.clearPassword()
      void vscode.window.showInformationMessage('Dev Events: MQTT password cleared.')
    }),
    vscode.commands.registerCommand('devEvents.showLog', () => log.show()),
    vscode.commands.registerCommand('devEvents.openSettings', () =>
      vscode.commands.executeCommand('workbench.action.openSettings', 'devEvents')
    )
  )

  registerTaskListeners(current, locations, context.subscriptions)
  registerFileListeners(current, locations, context.subscriptions)
  registerDebugListeners(current, locations, context.subscriptions)
  registerFocusListener(current, locations, context.subscriptions)
  void registerGitListeners(current, locations, context.subscriptions, log)

  await pending
  if (current.state.kind === 'off') {
    void vscode.window
      .showInformationMessage(
        'Dev Events: every event is OFF, so nothing is published.',
        'Open Settings'
      )
      .then((choice) => {
        if (choice === 'Open Settings') {
          void vscode.commands.executeCommand('devEvents.openSettings')
        }
      })
  }

  return {
    get state() {
      return current.state
    },
    reloaded: () => pending
  }
}

export async function deactivateRuntime(): Promise<void> {
  await runtime?.dispose()
  runtime = undefined
}
