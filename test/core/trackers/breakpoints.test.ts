import { beforeEach, describe, expect, test } from 'vitest'
import { DapBreakpointTracker, type RawLocation } from '../../../src/core/trackers/breakpoints'

let hits: Array<RawLocation | undefined>
let wantsLocation: boolean
let tracker: DapBreakpointTracker

function stopped(reason: string, threadId: number | undefined = 1) {
  return { type: 'event', event: 'stopped', seq: 1, body: { reason, threadId } }
}

function stackRequest(seq: number, threadId: number | undefined, startFrame?: number) {
  return { type: 'request', command: 'stackTrace', seq, arguments: { threadId, startFrame } }
}

function stackResponse(requestSeq: number, frames: unknown[], success = true) {
  return {
    type: 'response',
    command: 'stackTrace',
    request_seq: requestSeq,
    success,
    body: { stackFrames: frames }
  }
}

const frame = { id: 1, name: 'main', line: 42, column: 1, source: { path: '/w/app/src/a.ts' } }

beforeEach(() => {
  hits = []
  wantsLocation = true
  tracker = new DapBreakpointTracker(
    (location) => hits.push(location),
    () => wantsLocation
  )
})

describe('DapBreakpointTracker', () => {
  test('reports the top frame of the stack VS Code fetches after a breakpoint stop', () => {
    tracker.didSend(stopped('breakpoint'))
    expect(hits).toEqual([])
    tracker.willReceive(stackRequest(7, 1, 0))
    tracker.didSend(stackResponse(7, [frame, { ...frame, line: 1 }]))
    expect(hits).toEqual([{ path: '/w/app/src/a.ts', line: 42 }])
  })

  test.each(['function breakpoint', 'data breakpoint', 'instruction breakpoint'])(
    'treats %s as a breakpoint hit',
    (reason) => {
      tracker.didSend(stopped(reason))
      tracker.willReceive(stackRequest(2, 1))
      tracker.didSend(stackResponse(2, [frame]))
      expect(hits).toHaveLength(1)
    }
  )

  test.each(['step', 'exception', 'pause', 'entry', 'goto', undefined])(
    'ignores stops for reason %j',
    (reason) => {
      tracker.didSend({ type: 'event', event: 'stopped', body: { reason, threadId: 1 } })
      tracker.willReceive(stackRequest(3, 1))
      tracker.didSend(stackResponse(3, [frame]))
      tracker.stop()
      expect(hits).toEqual([])
    }
  )

  test('reports immediately, without a location, when no location is wanted', () => {
    wantsLocation = false
    tracker.didSend(stopped('breakpoint'))
    expect(hits).toEqual([undefined])
  })

  test('ignores stack requests for later frames or other threads', () => {
    tracker.didSend(stopped('breakpoint', 1))
    tracker.willReceive(stackRequest(4, 1, 20))
    tracker.didSend(stackResponse(4, [frame]))
    tracker.willReceive(stackRequest(5, 2))
    tracker.didSend(stackResponse(5, [frame]))
    expect(hits).toEqual([])
    tracker.willReceive(stackRequest(6, 1))
    tracker.didSend(stackResponse(6, [frame]))
    expect(hits).toHaveLength(1)
  })

  test('a stop without a thread ID matches the next stack request of any thread', () => {
    tracker.didSend({ type: 'event', event: 'stopped', body: { reason: 'breakpoint' } })
    tracker.willReceive(stackRequest(8, 5))
    tracker.didSend(stackResponse(8, [frame]))
    expect(hits).toEqual([{ path: '/w/app/src/a.ts', line: 42 }])
  })

  test('a failed or location-less stack response reports the hit without a location', () => {
    tracker.didSend(stopped('breakpoint'))
    tracker.willReceive(stackRequest(9, 1))
    tracker.didSend(stackResponse(9, [frame], false))
    tracker.didSend(stopped('breakpoint'))
    tracker.willReceive(stackRequest(10, 1))
    tracker.didSend(stackResponse(10, [{ id: 1, line: 3, source: { sourceReference: 4 } }]))
    tracker.didSend(stopped('breakpoint'))
    tracker.willReceive(stackRequest(11, 1))
    tracker.didSend(stackResponse(11, []))
    tracker.didSend(stopped('breakpoint'))
    tracker.willReceive(stackRequest(12, 1))
    tracker.didSend({ type: 'response', command: 'stackTrace', request_seq: 12, success: true })
    expect(hits).toEqual([undefined, undefined, undefined, undefined])
  })

  test('responses to unknown requests are ignored', () => {
    tracker.didSend(stackResponse(99, [frame]))
    tracker.didSend({ type: 'response', command: 'stackTrace' })
    expect(hits).toEqual([])
  })

  test('a duplicate response for an answered request is ignored', () => {
    tracker.didSend(stopped('breakpoint'))
    tracker.willReceive(stackRequest(13, 1))
    tracker.willReceive(stackRequest(14, 1))
    tracker.didSend(stackResponse(13, [frame]))
    tracker.didSend(stackResponse(14, [frame]))
    expect(hits).toHaveLength(1)
  })

  test('continuing a pending thread reports the hit without a location', () => {
    tracker.didSend(stopped('breakpoint', 1))
    tracker.didSend(stopped('breakpoint', 2))
    tracker.didSend({ type: 'event', event: 'continued', body: { threadId: 3 } })
    expect(hits).toEqual([])
    tracker.didSend({ type: 'event', event: 'continued', body: { threadId: 1 } })
    expect(hits).toEqual([undefined])
    tracker.didSend({ type: 'event', event: 'continued', body: { allThreadsContinued: true } })
    expect(hits).toEqual([undefined, undefined])
  })

  test.each(['terminated', 'exited'])('%s flushes pending hits', (event) => {
    tracker.didSend(stopped('breakpoint'))
    tracker.didSend({ type: 'event', event })
    expect(hits).toEqual([undefined])
  })

  test('stop flushes pending hits once', () => {
    tracker.didSend(stopped('breakpoint'))
    tracker.stop()
    tracker.stop()
    expect(hits).toEqual([undefined])
  })

  test('ignores malformed and unrelated messages', () => {
    for (const message of [
      undefined,
      null,
      'text',
      { type: 'event', event: 'output', body: { output: 'secret' } },
      { type: 'request', command: 'next', seq: 1 },
      { type: 'request', command: 'stackTrace' },
      { type: 'response', command: 'threads', request_seq: 1 }
    ]) {
      tracker.willReceive(message)
      tracker.didSend(message)
    }
    expect(hits).toEqual([])
  })
})
