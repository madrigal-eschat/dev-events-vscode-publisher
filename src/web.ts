import { connect } from 'mqtt'
import type * as vscode from 'vscode'
import { createWebPlatform } from './platform/web'
import { activateWith, type DevEventsApi, deactivateRuntime } from './vscode/activate'

// Web extension host (browser worker): mqtt.js over WebSockets only.
export function activate(context: vscode.ExtensionContext): Promise<DevEventsApi> {
  return activateWith(context, createWebPlatform(), (url, options) => connect(url, options))
}

export function deactivate(): Promise<void> {
  return deactivateRuntime()
}
