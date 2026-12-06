import { describe, expect, test } from 'vitest'
import { TabTracker } from '../../../src/core/trackers/tabs'

describe('TabTracker', () => {
  test('the first snapshot is a baseline', () => {
    const tracker = new TabTracker()
    expect(tracker.sync(['file:///a', 'file:///b'])).toEqual({ opened: [], closed: [] })
  })

  test('reports newly shown and no longer shown resources', () => {
    const tracker = new TabTracker()
    tracker.sync(['file:///a'])
    expect(tracker.sync(['file:///a', 'file:///b'])).toEqual({ opened: ['file:///b'], closed: [] })
    expect(tracker.sync(['file:///b'])).toEqual({ opened: [], closed: ['file:///a'] })
  })

  test('a resource in two groups opens once and closes with its last tab', () => {
    const tracker = new TabTracker()
    tracker.sync([])
    expect(tracker.sync(['file:///a'])).toEqual({ opened: ['file:///a'], closed: [] })
    expect(tracker.sync(['file:///a', 'file:///a'])).toEqual({ opened: [], closed: [] })
    expect(tracker.sync(['file:///a'])).toEqual({ opened: [], closed: [] })
    expect(tracker.sync([])).toEqual({ opened: [], closed: ['file:///a'] })
  })

  test('a preview tab replaced in place closes one file and opens another', () => {
    const tracker = new TabTracker()
    tracker.sync(['file:///a'])
    expect(tracker.sync(['file:///b'])).toEqual({ opened: ['file:///b'], closed: ['file:///a'] })
  })
})
