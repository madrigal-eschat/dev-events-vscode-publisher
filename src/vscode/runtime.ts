import * as vscode from 'vscode'
import type { EventData, EventMode, EventType, PublishMode } from '../core/events'
import { type MqttConnect, MqttPublisher } from '../core/publisher'
import { allEventsOff, readSettings, SettingsError } from '../core/settings'
import { type Diagnostics, statusView } from '../core/status'
import type { Platform } from '../platform/platform'

const SECTION = 'devEvents'
const PASSWORD_KEY = 'devEvents.brokerPassword'
const CLIENT_ID_KEY = 'devEvents.generatedClientId'

export type RuntimeState =
  | { kind: 'off' }
  | { kind: 'invalid'; code: string }
  | { kind: 'publishing'; diagnostics: Diagnostics }

// Owns the publisher: (re)builds it from user settings and the stored
// password, and reflects its state in the status bar and log.
export class PublisherRuntime implements vscode.Disposable {
  readonly #context: vscode.ExtensionContext
  readonly #platform: Platform
  readonly #connect: MqttConnect
  readonly #specific: string | undefined
  readonly #log: vscode.LogOutputChannel
  readonly #status: vscode.StatusBarItem
  #publisher: MqttPublisher | undefined
  #state: RuntimeState = { kind: 'off' }
  #queue: Promise<void> = Promise.resolve()
  #disposed = false

  constructor(options: {
    context: vscode.ExtensionContext
    platform: Platform
    connect: MqttConnect
    specific: string | undefined
    log: vscode.LogOutputChannel
  }) {
    this.#context = options.context
    this.#platform = options.platform
    this.#connect = options.connect
    this.#specific = options.specific
    this.#log = options.log
    this.#status = vscode.window.createStatusBarItem(
      'devEvents.status',
      vscode.StatusBarAlignment.Right,
      0
    )
    this.#status.name = 'Dev Events MQTT'
    this.#status.command = 'devEvents.showLog'
  }

  get state(): RuntimeState {
    return this.#state
  }

  modeOf(type: EventType): EventMode {
    return this.#publisher?.modeOf(type) ?? 'OFF'
  }

  publish(type: EventType, build: (mode: PublishMode) => EventData, subject?: string): void {
    try {
      this.#publisher?.publish(type, build, subject)
    } catch {
      // Publishing must never disturb the editor.
      this.#log.warn(`Could not publish ${type}`)
    }
  }

  // Serialised so overlapping configuration and password changes apply in order.
  reload(): Promise<void> {
    this.#queue = this.#queue
      .then(() => this.#rebuild())
      .catch(() => this.#log.error('Reload failed'))
    return this.#queue
  }

  async setPassword(password: string): Promise<void> {
    await this.#context.secrets.store(PASSWORD_KEY, password)
  }

  async clearPassword(): Promise<void> {
    await this.#context.secrets.delete(PASSWORD_KEY)
  }

  isPasswordKey(key: string): boolean {
    return key === PASSWORD_KEY
  }

  async dispose(): Promise<void> {
    this.#disposed = true
    await this.#queue
    await this.#publisher?.close()
    this.#publisher = undefined
    this.#status.dispose()
  }

  async #rebuild(): Promise<void> {
    const previous = this.#publisher
    this.#publisher = undefined
    await previous?.close()
    if (this.#disposed) {
      return
    }

    const config = vscode.workspace.getConfiguration(SECTION)
    let settings: ReturnType<typeof readSettings>
    try {
      // Only user (global) values count: settings are application-scoped, and
      // a workspace must not redirect or enable publishing.
      settings = readSettings((key) => config.inspect(key)?.globalValue, this.#platform.protocols)
    } catch (error) {
      const code = error instanceof SettingsError ? error.message : 'Invalid settings'
      this.#log.error(code)
      this.#setState({ kind: 'invalid', code })
      return
    }

    if (allEventsOff(settings)) {
      this.#log.info('All events are OFF; not connecting to the MQTT broker')
      this.#setState({ kind: 'off' })
      return
    }

    const password = await this.#context.secrets.get(PASSWORD_KEY)
    const clientId = settings.clientId || (await this.#generatedClientId())
    this.#publisher = new MqttPublisher({
      settings: { ...settings, clientId },
      password,
      specific: this.#specific,
      host: this.#platform,
      connect: this.#connect,
      log: (message) => this.#log.info(message),
      onDiagnostics: (diagnostics) => this.#setState({ kind: 'publishing', diagnostics })
    })
  }

  async #generatedClientId(): Promise<string> {
    // globalState is machine-local unless marked for sync, so two machines
    // never share a client ID through Settings Sync.
    const existing = this.#context.globalState.get<string>(CLIENT_ID_KEY)
    if (existing !== undefined && existing !== '') {
      return existing
    }
    const generated = `dev-events-vscode-${globalThis.crypto.randomUUID()}`
    await this.#context.globalState.update(CLIENT_ID_KEY, generated)
    return generated
  }

  #setState(state: RuntimeState): void {
    this.#state = state
    if (state.kind === 'off') {
      this.#status.text = '$(circle-slash) MQTT: Off'
      this.#status.tooltip = 'Dev Events: all events are OFF, so nothing is published.'
      this.#status.backgroundColor = undefined
    } else if (state.kind === 'invalid') {
      this.#status.text = '$(error) MQTT: Invalid settings'
      this.#status.tooltip = state.code
      this.#status.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground')
    } else {
      const view = statusView(state.diagnostics, false)
      this.#status.text = view.text
      this.#status.tooltip = view.tooltip
      this.#status.backgroundColor =
        view.severity === 'error'
          ? new vscode.ThemeColor('statusBarItem.errorBackground')
          : view.severity === 'warning'
            ? new vscode.ThemeColor('statusBarItem.warningBackground')
            : undefined
    }
    this.#status.show()
  }
}
