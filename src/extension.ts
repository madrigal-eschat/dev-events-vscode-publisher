import { connect } from 'mqtt'
import type * as vscode from 'vscode'
import { createNodePlatform } from './platform/node'
import { activateWith, type DevEventsApi, deactivateRuntime } from './vscode/activate'

// Desktop and remote extension hosts (Node.js).
export function activate(context: vscode.ExtensionContext): Promise<DevEventsApi> {
  return activateWith(context, createNodePlatform(), (url, options) => connect(url, options))
}

export function deactivate(): Promise<void> {
  return deactivateRuntime()
}
