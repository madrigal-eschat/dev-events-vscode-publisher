import type { EventData, EventType, PublishMode } from '../events'
import { emptyData, taskEndedData, taskStartedData, testEndedData } from '../payloads'

export type TaskInfo = {
  name: string
  // The task is in the Test group, so it maps to devevents.test.*.
  isTest: boolean
  // Only shell and process tasks have an exit code; CustomExecution tasks
  // cannot be told apart as success or failure, so they are not mapped.
  hasProcess: boolean
  // Workspace folder path the task belongs to, for the event subject.
  folderPath: string | undefined
}

export type MappedEvent = {
  type: EventType
  build: (mode: PublishMode) => EventData
  folderPath: string | undefined
}

type Running = { info: TaskInfo; startedAt: number; exitCode?: number | undefined; exited: boolean }

// Correlates tasks.onDidStartTask, onDidEndTaskProcess and onDidEndTask for
// one TaskExecution (the key).
export class TaskTracker<K> {
  readonly #now: () => number
  readonly #running = new Map<K, Running>()

  constructor(now: () => number = Date.now) {
    this.#now = now
  }

  started(key: K, info: TaskInfo): MappedEvent | undefined {
    if (!info.hasProcess) {
      return undefined
    }
    this.#running.set(key, { info, startedAt: this.#now(), exited: false })
    if (info.isTest) {
      return { type: 'devevents.test.started', build: emptyData, folderPath: info.folderPath }
    }
    return {
      type: 'devevents.task.started',
      build: (mode) => taskStartedData(mode, info.name),
      folderPath: info.folderPath
    }
  }

  processEnded(key: K, exitCode: number | undefined): void {
    const running = this.#running.get(key)
    if (running !== undefined) {
      running.exitCode = exitCode
      running.exited = true
    }
  }

  ended(key: K): MappedEvent | undefined {
    const running = this.#running.get(key)
    if (running === undefined) {
      return undefined
    }
    this.#running.delete(key)
    const { info, exitCode } = running
    const durationMs = this.#now() - running.startedAt
    // A process task ended without an exit code was terminated: a failure.
    const succeeded = exitCode === 0
    if (info.isTest) {
      return {
        type: succeeded ? 'devevents.test.succeeded' : 'devevents.test.failed',
        build: () => testEndedData(durationMs, succeeded),
        folderPath: info.folderPath
      }
    }
    return {
      type: succeeded ? 'devevents.task.succeeded' : 'devevents.task.failed',
      build: (mode) => taskEndedData(mode, durationMs, info.name, exitCode),
      folderPath: info.folderPath
    }
  }

  get size(): number {
    return this.#running.size
  }
}
