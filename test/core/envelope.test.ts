import { describe, expect, test } from 'vitest'
import {
  buildEnvelope,
  buildSource,
  buildTopic,
  hostLabelFromHostname
} from '../../src/core/envelope'

const TIME = new Date('2026-12-06T10:00:00.000Z')
const ID = '550e8400-e29b-41d4-a716-446655440000'

describe('buildEnvelope', () => {
  test('builds a CloudEvents 1.0 structured envelope', () => {
    expect(
      buildEnvelope({
        type: 'devevents.file.saved',
        data: { file_path: 'src/a.ts' },
        source: 'editor/jeff/vscode/cursor',
        subject: '~/projects/app',
        time: TIME,
        id: ID
      })
    ).toEqual({
      specversion: '1.0',
      id: ID,
      type: 'devevents.file.saved',
      source: 'editor/jeff/vscode/cursor',
      sourcetype: 'editor',
      subject: '~/projects/app',
      time: '2026-12-06T10:00:00.000Z',
      data: { file_path: 'src/a.ts' }
    })
  })

  test('omits an absent or empty subject entirely', () => {
    for (const subject of [undefined, '']) {
      const envelope = buildEnvelope({
        type: 'devevents.editor.focus.gained',
        data: {},
        source: 'editor/jeff/vscode/vscode',
        subject,
        time: TIME,
        id: ID
      })
      expect(Object.hasOwn(envelope, 'subject')).toBe(false)
    }
  })

  test('rejects an event type this publisher does not support', () => {
    expect(() =>
      buildEnvelope({
        type: 'devevents.keypresses' as never,
        data: {},
        source: 'editor/jeff/vscode',
        time: TIME,
        id: ID
      })
    ).toThrow('Unsupported dev-events type')
  })
})

describe('buildSource', () => {
  test('uses the vscode family and the editor-specific identifier', () => {
    expect(buildSource('jeff', 'windsurf')).toBe('editor/jeff/vscode/windsurf')
  })

  test('omits an unknown specific identifier', () => {
    expect(buildSource('jeff', undefined)).toBe('editor/jeff/vscode')
  })
})

describe('buildTopic', () => {
  test('appends the host label when enabled', () => {
    expect(buildTopic('dev-events', 'jeff', true)).toBe('dev-events/jeff')
    expect(buildTopic('dev-events', 'jeff', false)).toBe('dev-events')
  })
})

describe('hostLabelFromHostname', () => {
  test.each([
    ['jeff.local', 'jeff'],
    ['JEFF', 'JEFF'],
    ['my box.lan', 'my-box'],
    ['', undefined],
    [undefined, undefined],
    ['.local', undefined],
    ['é', undefined]
  ])('%j becomes %j', (hostname, label) => {
    expect(hostLabelFromHostname(hostname)).toBe(label)
  })
})
