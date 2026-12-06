import { readFileSync } from 'node:fs'
import Ajv from 'ajv'
import { describe, expect, test } from 'vitest'
import { buildEnvelope, buildSource } from '../../src/core/envelope'
import {
  EVENT_TYPES,
  type EventData,
  type EventType,
  type PublishMode
} from '../../src/core/events'
import {
  branchData,
  breakpointData,
  emptyData,
  fileData,
  taskEndedData,
  taskStartedData,
  testEndedData
} from '../../src/core/payloads'

const schema = JSON.parse(
  readFileSync(new URL('../../schemas/devevents.schema.json', import.meta.url), 'utf8')
) as object
// The schema uses `format`; this test checks structure, not formats.
const validate = new Ajv({ validateFormats: false }).compile(schema)
const TIME = new Date('2026-12-06T16:00:00.000Z')
const ID = '550e8400-e29b-41d4-a716-446655440000'

// Payloads exactly as the publisher builds them, for both publishing modes.
const builders: Record<EventType, (mode: PublishMode) => EventData> = {
  'devevents.task.started': (mode) => taskStartedData(mode, 'build'),
  'devevents.task.succeeded': (mode) => taskEndedData(mode, 1200, 'build', 0),
  'devevents.task.failed': (mode) => taskEndedData(mode, 1200, 'build', 2),
  'devevents.test.started': () => emptyData(),
  'devevents.test.succeeded': () => testEndedData(1200, true),
  'devevents.test.failed': () => testEndedData(1200, false),
  'devevents.file.saved': (mode) => fileData(mode, 'src/a.ts'),
  'devevents.file.opened': (mode) => fileData(mode, 'src/a.ts'),
  'devevents.file.closed': (mode) => fileData(mode, '~/notes.md'),
  'devevents.breakpoint.hit': (mode) => breakpointData(mode, { filePath: 'src/a.ts', line: 7 }),
  'devevents.vcs.committed': () => emptyData(),
  'devevents.vcs.branch.changed': (mode) => branchData(mode, 'main'),
  'devevents.editor.focus.gained': () => emptyData(),
  'devevents.editor.focus.lost': () => emptyData()
}

describe('dev-events envelope contract', () => {
  for (const mode of ['REDACTED', 'FULL'] as const) {
    test(`every supported event validates against the protocol schema in ${mode}`, () => {
      for (const type of EVENT_TYPES) {
        const message = buildEnvelope({
          type,
          data: builders[type](mode),
          source: buildSource('host1', 'vscode'),
          subject: '~/projects/app',
          time: TIME,
          id: ID
        })
        expect(validate(message), `${type}: ${JSON.stringify(validate.errors)}`).toBe(true)
        expect(JSON.stringify(message)).not.toContain('null')
      }
    })
  }

  test('a message without subject or specific also validates', () => {
    const message = buildEnvelope({
      type: 'devevents.editor.focus.lost',
      data: {},
      source: buildSource('host1', undefined),
      time: TIME,
      id: ID
    })
    expect(validate(message)).toBe(true)
  })

  test('REDACTED drops every optional field', () => {
    const optional = ['name', 'exit_code', 'file_path', 'line', 'branch']
    for (const type of EVENT_TYPES) {
      const keys = Object.keys(builders[type]('REDACTED'))
      expect(
        keys.filter((key) => optional.includes(key)),
        type
      ).toEqual([])
    }
  })
})
