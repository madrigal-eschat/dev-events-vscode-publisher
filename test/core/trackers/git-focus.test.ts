import { describe, expect, test } from 'vitest'
import { FocusTracker } from '../../../src/core/trackers/focus'
import { BranchTracker } from '../../../src/core/trackers/git'

describe('BranchTracker', () => {
  test('the first loaded HEAD is a baseline and unloaded states are ignored', () => {
    const tracker = new BranchTracker<string>()
    expect(tracker.observe('repo', { loaded: false })).toBeUndefined()
    expect(tracker.observe('repo', { loaded: true, branch: 'main' })).toBeUndefined()
    expect(tracker.observe('repo', { loaded: false })).toBeUndefined()
  })

  test('reports a change of branch once', () => {
    const tracker = new BranchTracker<string>()
    tracker.observe('repo', { loaded: true, branch: 'main' })
    expect(tracker.observe('repo', { loaded: true, branch: 'feature' })).toEqual({
      branch: 'feature'
    })
    expect(tracker.observe('repo', { loaded: true, branch: 'feature' })).toBeUndefined()
  })

  test('reports a detached HEAD without a branch, and leaving it', () => {
    const tracker = new BranchTracker<string>()
    tracker.observe('repo', { loaded: true, branch: 'main' })
    expect(tracker.observe('repo', { loaded: true, branch: undefined })).toEqual({
      branch: undefined
    })
    expect(tracker.observe('repo', { loaded: true, branch: undefined })).toBeUndefined()
    expect(tracker.observe('repo', { loaded: true, branch: 'main' })).toEqual({ branch: 'main' })
  })

  test('tracks repositories separately and forgets closed ones', () => {
    const tracker = new BranchTracker<string>()
    tracker.observe('a', { loaded: true, branch: 'main' })
    tracker.observe('b', { loaded: true, branch: 'dev' })
    expect(tracker.observe('a', { loaded: true, branch: 'dev' })).toEqual({ branch: 'dev' })
    tracker.forget('b')
    expect(tracker.observe('b', { loaded: true, branch: 'main' })).toBeUndefined()
  })
})

describe('FocusTracker', () => {
  test('reports transitions only', () => {
    const tracker = new FocusTracker(true)
    expect(tracker.update(true)).toBeUndefined()
    expect(tracker.update(false)).toBe('devevents.editor.focus.lost')
    expect(tracker.update(false)).toBeUndefined()
    expect(tracker.update(true)).toBe('devevents.editor.focus.gained')
  })
})
