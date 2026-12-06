import { describe, expect, test } from 'vitest'
import {
  branchData,
  breakpointData,
  emptyData,
  fileData,
  taskEndedData,
  taskStartedData,
  testEndedData
} from '../../src/core/payloads'

describe('task payloads', () => {
  test('FULL includes the task name', () => {
    expect(taskStartedData('FULL', 'build')).toEqual({ name: 'build' })
  })

  test('REDACTED and a missing name omit it', () => {
    expect(taskStartedData('REDACTED', 'build')).toEqual({})
    expect(taskStartedData('FULL', undefined)).toEqual({})
    expect(taskStartedData('FULL', '')).toEqual({})
  })

  test('succeeded carries the duration and, in FULL, the name', () => {
    expect(taskEndedData('FULL', 1234, 'build', 0)).toEqual({ duration_ms: 1234, name: 'build' })
    expect(taskEndedData('REDACTED', 1234, 'build', 0)).toEqual({ duration_ms: 1234 })
  })

  test('failed adds the exit code in FULL only', () => {
    expect(taskEndedData('FULL', 5, 'build', 2)).toEqual({
      duration_ms: 5,
      name: 'build',
      exit_code: 2
    })
    expect(taskEndedData('REDACTED', 5, 'build', 2)).toEqual({ duration_ms: 5 })
    expect(taskEndedData('FULL', 5, 'build', undefined)).toEqual({ duration_ms: 5, name: 'build' })
  })

  test('durations are non-negative integers', () => {
    expect(taskEndedData('FULL', 12.7, undefined, 0)).toEqual({ duration_ms: 13 })
    expect(taskEndedData('FULL', -3, undefined, 0)).toEqual({ duration_ms: 0 })
  })
})

describe('testEndedData', () => {
  test('always uses the normalised counts', () => {
    expect(testEndedData(900, true)).toEqual({ duration_ms: 900, passed: 1, failed: 0, skipped: 0 })
    expect(testEndedData(900, false)).toEqual({
      duration_ms: 900,
      passed: 0,
      failed: 1,
      skipped: 0
    })
  })
})

describe('fileData', () => {
  test('includes the path only in FULL', () => {
    expect(fileData('FULL', 'src/a.ts')).toEqual({ file_path: 'src/a.ts' })
    expect(fileData('REDACTED', 'src/a.ts')).toEqual({})
    expect(fileData('FULL', undefined)).toEqual({})
  })
})

describe('breakpointData', () => {
  test('includes the location only in FULL and only when complete', () => {
    expect(breakpointData('FULL', { filePath: 'src/a.ts', line: 42 })).toEqual({
      file_path: 'src/a.ts',
      line: 42
    })
    expect(breakpointData('REDACTED', { filePath: 'src/a.ts', line: 42 })).toEqual({})
    expect(breakpointData('FULL', undefined)).toEqual({})
    expect(breakpointData('FULL', { filePath: 'src/a.ts', line: 0 })).toEqual({})
    expect(breakpointData('FULL', { filePath: 'src/a.ts', line: 1.5 })).toEqual({})
  })
})

describe('branchData', () => {
  test('includes the branch only in FULL', () => {
    expect(branchData('FULL', 'main')).toEqual({ branch: 'main' })
    expect(branchData('REDACTED', 'main')).toEqual({})
    expect(branchData('FULL', undefined)).toEqual({})
  })
})

describe('emptyData', () => {
  test('returns a fresh empty object', () => {
    const first = emptyData()
    expect(first).toEqual({})
    expect(emptyData()).not.toBe(first)
  })
})
