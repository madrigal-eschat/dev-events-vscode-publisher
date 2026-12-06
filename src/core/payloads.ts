import type { EventData, PublishMode } from './events'

// Every payload is built here from an allowlist of fields. REDACTED keeps the
// required fields and drops every optional one; FULL adds optional fields that
// are known. Absent optional fields are omitted, never null.

function duration(ms: number): number {
  return Math.max(0, Math.round(ms))
}

export function emptyData(): EventData {
  return {}
}

export function taskStartedData(mode: PublishMode, name: string | undefined): EventData {
  const data: EventData = {}
  if (mode === 'FULL' && name !== undefined && name !== '') {
    data.name = name
  }
  return data
}

export function taskEndedData(
  mode: PublishMode,
  durationMs: number,
  name: string | undefined,
  exitCode: number | undefined
): EventData {
  const data: EventData = { duration_ms: duration(durationMs), ...taskStartedData(mode, name) }
  if (mode === 'FULL' && exitCode !== undefined && exitCode !== 0) {
    data.exit_code = exitCode
  }
  return data
}

// VS Code exposes no test counts to other extensions, so test results always
// use the protocol's normalised counts.
export function testEndedData(durationMs: number, succeeded: boolean): EventData {
  return {
    duration_ms: duration(durationMs),
    passed: succeeded ? 1 : 0,
    failed: succeeded ? 0 : 1,
    skipped: 0
  }
}

export function fileData(mode: PublishMode, filePath: string | undefined): EventData {
  return mode === 'FULL' && filePath !== undefined ? { file_path: filePath } : {}
}

export type BreakpointLocation = { filePath: string; line: number }

export function breakpointData(
  mode: PublishMode,
  location: BreakpointLocation | undefined
): EventData {
  if (mode !== 'FULL' || location === undefined) {
    return {}
  }
  if (!Number.isInteger(location.line) || location.line < 1) {
    return {}
  }
  return { file_path: location.filePath, line: location.line }
}

export function branchData(mode: PublishMode, branch: string | undefined): EventData {
  return mode === 'FULL' && branch !== undefined ? { branch } : {}
}
