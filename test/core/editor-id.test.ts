import { describe, expect, test } from 'vitest'
import { editorSpecific } from '../../src/core/editor-id'

describe('editorSpecific', () => {
  test.each([
    ['Visual Studio Code', 'vscode'],
    ['Visual Studio Code - Insiders', 'vscode-insiders'],
    ['Visual Studio Code - Exploration', 'vscode-exploration'],
    ['Code - OSS', 'code-oss'],
    ['Code - OSS Dev', 'code-oss'],
    ['VSCodium', 'vscodium'],
    ['VSCodium - Insiders', 'vscodium-insiders'],
    ['Cursor', 'cursor'],
    ['Windsurf', 'windsurf'],
    ['Windsurf - Next', 'windsurf-next'],
    ['Kiro', 'kiro'],
    ['Trae', 'trae'],
    ['Some  Future Fork!', 'some-future-fork'],
    ['', undefined],
    ['???', undefined]
  ])('%j becomes %j', (appName, specific) => {
    expect(editorSpecific(appName)).toBe(specific)
  })
})
