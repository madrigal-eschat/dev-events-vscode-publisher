import { EVENT_TYPES, type EventData, type EventType } from './events'

export type CloudEvent = {
  specversion: '1.0'
  id: string
  type: EventType
  source: string
  sourcetype: 'editor'
  subject?: string
  time: string
  data: EventData
}

export type EnvelopeInput = {
  type: EventType
  data: EventData
  source: string
  subject?: string | undefined
  time: Date
  id: string
}

export function buildEnvelope(input: EnvelopeInput): CloudEvent {
  if (!EVENT_TYPES.includes(input.type)) {
    throw new TypeError(`Unsupported dev-events type: ${input.type}`)
  }
  const event: CloudEvent = {
    specversion: '1.0',
    id: input.id,
    type: input.type,
    source: input.source,
    sourcetype: 'editor',
    time: input.time.toISOString(),
    data: input.data
  }
  if (input.subject !== undefined && input.subject !== '') {
    event.subject = input.subject
  }
  return event
}

// editor/{host}/{family}/{specific}; this publisher's family is always vscode.
export function buildSource(hostLabel: string, specific: string | undefined): string {
  return specific === undefined
    ? `editor/${hostLabel}/vscode`
    : `editor/${hostLabel}/vscode/${specific}`
}

export function buildTopic(topicPrefix: string, hostLabel: string, includeHost: boolean): string {
  return includeHost ? `${topicPrefix}/${hostLabel}` : topicPrefix
}

// First label of the hostname (`jeff.local` -> `jeff`), made safe for a URI
// path segment and an MQTT topic level.
export function hostLabelFromHostname(hostname: string | undefined): string | undefined {
  const first = (hostname ?? '').split('.')[0] as string
  const label = first.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  return label === '' ? undefined : label
}
