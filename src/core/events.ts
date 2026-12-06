// The dev-events types this publisher can observe in VS Code. MESSAGE-FORMAT.md
// defines more; see the README for why the others are not emitted.
export const EVENT_TYPES = [
  'devevents.task.started',
  'devevents.task.succeeded',
  'devevents.task.failed',
  'devevents.test.started',
  'devevents.test.succeeded',
  'devevents.test.failed',
  'devevents.file.saved',
  'devevents.file.opened',
  'devevents.file.closed',
  'devevents.breakpoint.hit',
  'devevents.vcs.committed',
  'devevents.vcs.branch.changed',
  'devevents.editor.focus.gained',
  'devevents.editor.focus.lost'
] as const

export type EventType = (typeof EVENT_TYPES)[number]
export type EventMode = 'OFF' | 'REDACTED' | 'FULL'
export type PublishMode = Exclude<EventMode, 'OFF'>
export type EventData = Record<string, string | number>

// Setting key under `devEvents.events.` for each event type.
export const EVENT_SETTING_KEYS: Readonly<Record<EventType, string>> = {
  'devevents.task.started': 'taskStarted',
  'devevents.task.succeeded': 'taskSucceeded',
  'devevents.task.failed': 'taskFailed',
  'devevents.test.started': 'testStarted',
  'devevents.test.succeeded': 'testSucceeded',
  'devevents.test.failed': 'testFailed',
  'devevents.file.saved': 'fileSaved',
  'devevents.file.opened': 'fileOpened',
  'devevents.file.closed': 'fileClosed',
  'devevents.breakpoint.hit': 'breakpointHit',
  'devevents.vcs.committed': 'vcsCommitted',
  'devevents.vcs.branch.changed': 'vcsBranchChanged',
  'devevents.editor.focus.gained': 'editorFocusGained',
  'devevents.editor.focus.lost': 'editorFocusLost'
}

export function isEventMode(value: unknown): value is EventMode {
  return value === 'OFF' || value === 'REDACTED' || value === 'FULL'
}
