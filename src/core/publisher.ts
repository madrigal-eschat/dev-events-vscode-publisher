import { buildEnvelope, buildSource, buildTopic, hostLabelFromHostname } from './envelope'
import type { EventData, EventMode, EventType, PublishMode } from './events'
import type { PublisherSettings } from './settings'
import { connectionFailure, type Diagnostics } from './status'
import { isInHomeSubnet } from './subnet'

export type MqttConnectionOptions = {
  clientId: string
  username?: string
  password?: string
  reconnectPeriod: number
  queueQoSZero: false
}

export interface MqttClientLike {
  on(event: 'connect' | 'reconnect' | 'close', listener: () => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  end(force?: boolean, callback?: () => void): unknown
  publish(
    topic: string,
    message: string,
    options: { qos: 0 },
    callback: (error?: Error | null) => void
  ): unknown
}

export type MqttConnect = (brokerUrl: string, options: MqttConnectionOptions) => MqttClientLike

export type HostInfo = {
  hostname(): string | undefined
  // undefined when the host cannot list local addresses (web extension host).
  localIpv4Addresses(): string[] | undefined
}

export type PublisherOptions = {
  settings: PublisherSettings
  password?: string | undefined
  specific: string | undefined
  host: HostInfo
  connect: MqttConnect
  now?: () => Date
  id?: () => string
  log?: (message: string) => void
  onDiagnostics?: (diagnostics: Diagnostics) => void
}

const RECONNECT_PERIOD_MS = 5000

// Fire-and-forget QoS 0 publisher. Events raised while disconnected, off the
// home network or with mode OFF are dropped, never queued.
export class MqttPublisher {
  readonly #settings: PublisherSettings
  readonly #host: HostInfo
  readonly #source: string
  readonly #topic: string
  readonly #now: () => Date
  readonly #id: () => string
  readonly #log: (message: string) => void
  readonly #onDiagnostics: (diagnostics: Diagnostics) => void
  #client: MqttClientLike | undefined
  #closed = false
  #closePromise: Promise<void> | undefined
  #diagnostics: Diagnostics = { connectionState: 'connecting', lastError: null }

  constructor(options: PublisherOptions) {
    this.#settings = options.settings
    this.#host = options.host
    this.#now = options.now ?? (() => new Date())
    this.#id = options.id ?? (() => globalThis.crypto.randomUUID())
    this.#log = options.log ?? (() => {})
    this.#onDiagnostics = options.onDiagnostics ?? (() => {})

    const hostLabel =
      this.#settings.hostLabel || hostLabelFromHostname(this.#host.hostname()) || 'unknown'
    this.#source = buildSource(hostLabel, options.specific)
    this.#topic = buildTopic(this.#settings.topicPrefix, hostLabel, this.#settings.includeHost)
    this.#notify()

    const connectionOptions: MqttConnectionOptions = {
      clientId: this.#settings.clientId,
      reconnectPeriod: RECONNECT_PERIOD_MS,
      queueQoSZero: false
    }
    if (this.#settings.username !== '') {
      connectionOptions.username = this.#settings.username
    }
    if (options.password !== undefined && options.password !== '') {
      connectionOptions.password = options.password
    }

    this.#logAttempt(connectionOptions)
    try {
      const client = options.connect(this.#settings.brokerUrl, connectionOptions)
      this.#client = client
      client.on('connect', () => this.#update('connected', null))
      client.on('reconnect', () => {
        this.#logAttempt(connectionOptions)
        this.#update('connecting')
      })
      client.on('close', () => this.#update('disconnected'))
      client.on('error', (error) => this.#update('error', connectionFailure(error)))
    } catch (error) {
      this.#update('error', connectionFailure(error))
    }
  }

  get diagnostics(): Diagnostics {
    return { ...this.#diagnostics }
  }

  modeOf(type: EventType): EventMode {
    return this.#settings.eventModes[type]
  }

  // Builds the payload only when the event is enabled; returns whether the
  // event was handed to the MQTT client.
  publish(
    type: EventType,
    build: (mode: PublishMode) => EventData,
    subject?: string | undefined
  ): boolean {
    const mode = this.#settings.eventModes[type]
    if (
      mode === 'OFF' ||
      this.#closed ||
      this.#client === undefined ||
      this.#diagnostics.connectionState !== 'connected'
    ) {
      return false
    }

    let home: boolean
    try {
      home = isInHomeSubnet(this.#host.localIpv4Addresses(), this.#settings.homeSubnet)
    } catch {
      this.#update('error', 'invalid_home_subnet')
      return false
    }
    if (!home) {
      return false
    }

    const envelope = buildEnvelope({
      type,
      data: build(mode),
      source: this.#source,
      subject: this.#settings.includeProject ? subject : undefined,
      time: this.#now(),
      id: this.#id()
    })

    try {
      this.#client.publish(this.#topic, JSON.stringify(envelope), { qos: 0 }, (error) => {
        if (error) {
          this.#update('error', 'publish_failed')
        }
      })
    } catch {
      this.#update('error', 'publish_failed')
      return false
    }
    return true
  }

  close(): Promise<void> {
    if (this.#closePromise !== undefined) {
      return this.#closePromise
    }
    this.#closed = true
    const client = this.#client
    this.#closePromise = new Promise((resolve) => {
      let done = false
      const finish = () => {
        if (!done) {
          done = true
          this.#update('disconnected')
          resolve()
        }
      }
      if (client === undefined) {
        finish()
        return
      }
      try {
        client.end(false, finish)
      } catch {
        finish()
      }
    })
    return this.#closePromise
  }

  #logAttempt(options: MqttConnectionOptions): void {
    try {
      const { protocol, host } = new URL(this.#settings.brokerUrl)
      this.#log(`MQTT connection attempt: ${protocol}//${host}`)
      if (options.username !== undefined || options.password !== undefined) {
        this.#log('MQTT login attempt: using configured credentials')
      }
    } catch {
      // Diagnostics must not interrupt connection attempts.
    }
  }

  #update(
    connectionState: Diagnostics['connectionState'],
    lastError = this.#diagnostics.lastError
  ) {
    if (
      this.#diagnostics.connectionState === connectionState &&
      this.#diagnostics.lastError === lastError
    ) {
      return
    }
    if (this.#diagnostics.connectionState !== connectionState) {
      this.#log(`MQTT connection state: ${connectionState}`)
    }
    if (lastError !== null && lastError !== this.#diagnostics.lastError) {
      this.#log(`MQTT latest error: ${lastError}`)
    }
    this.#diagnostics = { connectionState, lastError }
    this.#notify()
  }

  #notify(): void {
    try {
      this.#onDiagnostics(this.diagnostics)
    } catch {
      // Status reporting must not interrupt publishing.
    }
  }
}
