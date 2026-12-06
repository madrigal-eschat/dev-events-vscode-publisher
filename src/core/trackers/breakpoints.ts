// Debug Adapter Protocol observer for one debug session. VS Code's public API
// reports neither which breakpoint was hit nor where, so this watches the DAP
// traffic a DebugAdapterTracker sees: a `stopped` event with a breakpoint
// reason is a hit, and the first frame of the `stackTrace` response VS Code
// requests for that thread right afterwards gives its location.

export type RawLocation = { path: string; line: number }

const BREAKPOINT_REASONS = new Set([
  'breakpoint',
  'function breakpoint',
  'data breakpoint',
  'instruction breakpoint'
])

const ANY_THREAD = 'any'
type ThreadKey = number | typeof ANY_THREAD

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : undefined
}

function threadKey(body: Record<string, unknown> | undefined): ThreadKey {
  const threadId = body?.threadId
  return typeof threadId === 'number' ? threadId : ANY_THREAD
}

function firstFrameLocation(body: Record<string, unknown> | undefined): RawLocation | undefined {
  const frames = body?.stackFrames
  const frame = Array.isArray(frames) ? record(frames[0]) : undefined
  const path = record(frame?.source)?.path
  const line = frame?.line
  if (typeof path !== 'string' || path === '' || typeof line !== 'number') {
    return undefined
  }
  return { path, line }
}

export class DapBreakpointTracker {
  readonly #onHit: (location: RawLocation | undefined) => void
  readonly #wantsLocation: () => boolean
  readonly #pending = new Set<ThreadKey>()
  readonly #stackRequests = new Map<number, ThreadKey>()

  constructor(onHit: (location: RawLocation | undefined) => void, wantsLocation: () => boolean) {
    this.#onHit = onHit
    this.#wantsLocation = wantsLocation
  }

  // Messages from VS Code to the debug adapter.
  willReceive(message: unknown): void {
    const m = record(message)
    if (m?.type !== 'request' || m.command !== 'stackTrace' || typeof m.seq !== 'number') {
      return
    }
    const args = record(m.arguments)
    const startFrame = args?.startFrame
    if (startFrame !== undefined && startFrame !== 0) {
      return
    }
    const key = threadKey(args)
    if (this.#pending.has(key) || this.#pending.has(ANY_THREAD)) {
      this.#stackRequests.set(m.seq, this.#pending.has(key) ? key : ANY_THREAD)
    }
  }

  // Messages from the debug adapter to VS Code.
  didSend(message: unknown): void {
    const m = record(message)
    if (m?.type === 'event') {
      this.#onEvent(m.event, record(m.body))
    } else if (m?.type === 'response' && m.command === 'stackTrace') {
      this.#onStackTrace(m)
    }
  }

  // The session ended: report pending hits without a location.
  stop(): void {
    this.#flush(undefined)
  }

  #onEvent(event: unknown, body: Record<string, unknown> | undefined): void {
    switch (event) {
      case 'stopped': {
        if (typeof body?.reason !== 'string' || !BREAKPOINT_REASONS.has(body.reason)) {
          return
        }
        if (this.#wantsLocation()) {
          this.#pending.add(threadKey(body))
        } else {
          this.#onHit(undefined)
        }
        return
      }
      case 'continued':
        this.#flush(body?.allThreadsContinued === true ? undefined : threadKey(body))
        return
      case 'terminated':
      case 'exited':
        this.#flush(undefined)
        return
    }
  }

  #onStackTrace(response: Record<string, unknown>): void {
    const seq = response.request_seq
    const key = typeof seq === 'number' ? this.#stackRequests.get(seq) : undefined
    if (key === undefined) {
      return
    }
    this.#stackRequests.delete(seq as number)
    if (!this.#pending.delete(key)) {
      return
    }
    this.#onHit(response.success === true ? firstFrameLocation(record(response.body)) : undefined)
  }

  // Reports pending hits for one thread (or all) without a location.
  #flush(key: ThreadKey | undefined): void {
    for (const pending of [...this.#pending]) {
      if (key === undefined || key === ANY_THREAD || pending === key || pending === ANY_THREAD) {
        this.#pending.delete(pending)
        this.#onHit(undefined)
      }
    }
    if (this.#pending.size === 0) {
      this.#stackRequests.clear()
    }
  }
}
