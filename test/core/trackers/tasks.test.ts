import { beforeEach, describe, expect, test } from 'vitest'
import { type TaskInfo, TaskTracker } from '../../../src/core/trackers/tasks'

let clock: number
let tracker: TaskTracker<object>

const build: TaskInfo = { name: 'build', isTest: false, hasProcess: true, folderPath: '/w/app' }
const tests: TaskInfo = { name: 'test', isTest: true, hasProcess: true, folderPath: '/w/app' }

beforeEach(() => {
  clock = 1000
  tracker = new TaskTracker(() => clock)
})

describe('TaskTracker for ordinary tasks', () => {
  test('maps start to task.started with the name in FULL only', () => {
    const event = tracker.started({}, build)
    expect(event?.type).toBe('devevents.task.started')
    expect(event?.folderPath).toBe('/w/app')
    expect(event?.build('FULL')).toEqual({ name: 'build' })
    expect(event?.build('REDACTED')).toEqual({})
  })

  test('exit code 0 is task.succeeded with the duration', () => {
    const key = {}
    tracker.started(key, build)
    clock = 3500
    tracker.processEnded(key, 0)
    const event = tracker.ended(key)
    expect(event?.type).toBe('devevents.task.succeeded')
    expect(event?.build('FULL')).toEqual({ duration_ms: 2500, name: 'build' })
    expect(event?.build('REDACTED')).toEqual({ duration_ms: 2500 })
    expect(tracker.size).toBe(0)
  })

  test('a non-zero exit code is task.failed with exit_code in FULL', () => {
    const key = {}
    tracker.started(key, build)
    clock = 1100
    tracker.processEnded(key, 2)
    const event = tracker.ended(key)
    expect(event?.type).toBe('devevents.task.failed')
    expect(event?.build('FULL')).toEqual({ duration_ms: 100, name: 'build', exit_code: 2 })
    expect(event?.build('REDACTED')).toEqual({ duration_ms: 100 })
  })

  test('a terminated task without an exit code is task.failed without exit_code', () => {
    const key = {}
    tracker.started(key, build)
    const event = tracker.ended(key)
    expect(event?.type).toBe('devevents.task.failed')
    expect(event?.build('FULL')).toEqual({ duration_ms: 0, name: 'build' })
  })

  test('tracks concurrent executions separately', () => {
    const first = {}
    const second = {}
    tracker.started(first, build)
    tracker.started(second, { ...build, name: 'lint' })
    tracker.processEnded(second, 1)
    tracker.processEnded(first, 0)
    expect(tracker.ended(second)?.type).toBe('devevents.task.failed')
    expect(tracker.ended(first)?.type).toBe('devevents.task.succeeded')
  })
})

describe('TaskTracker for Test-group tasks', () => {
  test('maps to test.* with normalised counts in every mode', () => {
    const key = {}
    const started = tracker.started(key, tests)
    expect(started?.type).toBe('devevents.test.started')
    expect(started?.build('FULL')).toEqual({})
    clock = 1900
    tracker.processEnded(key, 0)
    const ended = tracker.ended(key)
    expect(ended?.type).toBe('devevents.test.succeeded')
    expect(ended?.build('FULL')).toEqual({ duration_ms: 900, passed: 1, failed: 0, skipped: 0 })
    expect(ended?.build('REDACTED')).toEqual({
      duration_ms: 900,
      passed: 1,
      failed: 0,
      skipped: 0
    })
  })

  test('a failing test task is test.failed', () => {
    const key = {}
    tracker.started(key, tests)
    tracker.processEnded(key, 1)
    const ended = tracker.ended(key)
    expect(ended?.type).toBe('devevents.test.failed')
    expect(ended?.build('FULL')).toEqual({ duration_ms: 0, passed: 0, failed: 1, skipped: 0 })
  })
})

describe('TaskTracker ignores what it cannot map', () => {
  test('CustomExecution tasks emit nothing at start or end', () => {
    const key = {}
    expect(tracker.started(key, { ...build, hasProcess: false })).toBeUndefined()
    tracker.processEnded(key, 0)
    expect(tracker.ended(key)).toBeUndefined()
  })

  test('ends of tasks that started before activation emit nothing', () => {
    const key = {}
    tracker.processEnded(key, 0)
    expect(tracker.ended(key)).toBeUndefined()
  })

  test('uses Date.now by default', () => {
    const real = new TaskTracker<object>()
    const key = {}
    real.started(key, build)
    real.processEnded(key, 0)
    const data = real.ended(key)?.build('REDACTED')
    expect(data?.duration_ms).toBeGreaterThanOrEqual(0)
  })
})
