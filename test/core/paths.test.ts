import { describe, expect, test } from 'vitest'
import { displayFilePath, homeRelative } from '../../src/core/paths'

describe('homeRelative', () => {
  test('expresses paths inside home as ~/...', () => {
    expect(homeRelative('/Users/jeff/projects/app', '/Users/jeff')).toBe('~/projects/app')
    expect(homeRelative('/Users/jeff', '/Users/jeff/')).toBe('~')
  })

  test('keeps paths outside home absolute', () => {
    expect(homeRelative('/srv/app', '/Users/jeff')).toBe('/srv/app')
    expect(homeRelative('/Users/jeffrey/app', '/Users/jeff')).toBe('/Users/jeffrey/app')
  })

  test('keeps the path when home is unknown', () => {
    expect(homeRelative('/srv/app', undefined)).toBe('/srv/app')
  })

  test('uses forward slashes for Windows paths and matches case-insensitively', () => {
    expect(homeRelative('C:\\Users\\Jeff\\src\\app', 'c:\\users\\jeff', { ignoreCase: true })).toBe(
      '~/src/app'
    )
    expect(homeRelative('C:\\Users\\Jeff\\src', 'c:\\users\\jeff')).toBe('C:/Users/Jeff/src')
  })
})

describe('displayFilePath', () => {
  test('is relative to the workspace folder when inside it', () => {
    expect(displayFilePath('/Users/jeff/app/src/main.ts', '/Users/jeff/app', '/Users/jeff')).toBe(
      'src/main.ts'
    )
  })

  test('falls back to home-relative outside the workspace folder', () => {
    expect(displayFilePath('/Users/jeff/notes.md', '/Users/jeff/app', '/Users/jeff')).toBe(
      '~/notes.md'
    )
    expect(displayFilePath('/Users/jeff/notes.md', undefined, '/Users/jeff')).toBe('~/notes.md')
  })

  test('falls back to home-relative for the folder itself', () => {
    expect(displayFilePath('/Users/jeff/app', '/Users/jeff/app', '/Users/jeff')).toBe('~/app')
  })

  test('handles Windows paths case-insensitively when asked', () => {
    expect(
      displayFilePath('C:\\Work\\App\\src\\a.ts', 'c:\\work\\app', undefined, { ignoreCase: true })
    ).toBe('src/a.ts')
  })
})
