// Runs inside a real VS Code extension host through @vscode/test-cli.
import * as assert from 'node:assert/strict'
import { connect, type MqttClient } from 'mqtt'
import * as vscode from 'vscode'
import { EVENT_SETTING_KEYS, EVENT_TYPES } from '../../src/core/events'
import type { DevEventsApi } from '../../src/vscode/activate'

const EXTENSION_ID = 'madrigal-eschat.dev-events-vscode-publisher'
const brokerUrl = process.env.MQTT_INTEGRATION_URL

type Message = { topic: string; event: Record<string, unknown> }

async function api(): Promise<DevEventsApi> {
  const extension = vscode.extensions.getExtension<DevEventsApi>(EXTENSION_ID)
  assert.ok(extension, 'extension is installed')
  return extension.isActive ? extension.exports : await extension.activate()
}

function config(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration('devEvents')
}

async function setUser(values: Record<string, unknown>): Promise<void> {
  for (const [key, value] of Object.entries(values)) {
    await config().update(key, value, vscode.ConfigurationTarget.Global)
  }
}

async function resetUser(): Promise<void> {
  const keys = [
    'brokerUrl',
    'clientId',
    'hostLabel',
    'homeSubnet',
    ...EVENT_TYPES.map((type) => `events.${EVENT_SETTING_KEYS[type]}`)
  ]
  await setUser(Object.fromEntries(keys.map((key) => [key, undefined])))
}

async function until(check: () => boolean, what: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

function workspaceFolder(): vscode.WorkspaceFolder {
  const folder = vscode.workspace.workspaceFolders?.[0]
  assert.ok(folder, 'the fixture workspace is open')
  return folder
}

describe('dev-events publisher extension', () => {
  afterEach(async () => {
    await resetUser()
    await (await api()).reloaded()
  })

  it('activates and contributes its commands', async () => {
    await api()
    const commands = await vscode.commands.getCommands(true)
    for (const command of [
      'devEvents.setPassword',
      'devEvents.clearPassword',
      'devEvents.showLog',
      'devEvents.openSettings'
    ]) {
      assert.ok(commands.includes(command), command)
    }
  })

  it('contributes one application-scoped OFF/REDACTED/FULL setting per event, default OFF', () => {
    const extension = vscode.extensions.getExtension(EXTENSION_ID)
    const sections = extension?.packageJSON.contributes.configuration as Array<{
      properties: Record<string, { default: unknown; enum?: string[]; scope?: string }>
    }>
    const properties = Object.assign({}, ...sections.map((section) => section.properties))
    for (const type of EVENT_TYPES) {
      const property = properties[`devEvents.events.${EVENT_SETTING_KEYS[type]}`]
      assert.ok(property, type)
      assert.equal(property.default, 'OFF')
      assert.deepEqual(property.enum, ['OFF', 'REDACTED', 'FULL'])
    }
    for (const [key, property] of Object.entries(properties)) {
      assert.equal((property as { scope?: string }).scope, 'application', key)
    }
  })

  it('stays off and does not connect while every event is OFF', async () => {
    const extension = await api()
    await extension.reloaded()
    assert.deepEqual(extension.state, { kind: 'off' })
  })

  it('reports invalid settings without publishing', async () => {
    await setUser({ 'events.fileSaved': 'FULL', brokerUrl: 'mqtt://user:secret@localhost' })
    const extension = await api()
    await until(() => extension.state.kind === 'invalid', 'invalid state')
    assert.deepEqual(extension.state, {
      kind: 'invalid',
      code: 'Invalid setting devEvents.brokerUrl: broker_url_has_credentials'
    })
  })

  it('ignores event modes set in workspace settings', async () => {
    const extension = await api()
    let rejected = false
    try {
      await config().update('events.fileSaved', 'FULL', vscode.ConfigurationTarget.Workspace)
    } catch {
      rejected = true
    }
    await extension.reloaded()
    assert.deepEqual(extension.state, { kind: 'off' })
    if (!rejected) {
      await config().update('events.fileSaved', undefined, vscode.ConfigurationTarget.Workspace)
    }
  })
})

describe('dev-events publisher against a Mosquitto broker', () => {
  let subscriber: MqttClient
  let messages: Message[]

  before(async function () {
    if (!brokerUrl) {
      this.skip()
    }
    subscriber = connect(brokerUrl as string, {
      clientId: `vscode-ext-subscriber-${crypto.randomUUID()}`,
      reconnectPeriod: 0
    })
    await new Promise<void>((resolve, reject) => {
      subscriber.once('connect', () => resolve())
      subscriber.once('error', reject)
    })
    await subscriber.subscribeAsync('dev-events/#', { qos: 0 })
    subscriber.on('message', (topic, payload) => {
      messages.push({ topic, event: JSON.parse(payload.toString()) })
    })
  })

  after(async () => {
    await subscriber?.endAsync(true)
  })

  beforeEach(async () => {
    messages = []
    const modes = Object.fromEntries(
      EVENT_TYPES.map((type) => [`events.${EVENT_SETTING_KEYS[type]}`, 'FULL'])
    )
    await setUser({ brokerUrl, hostLabel: 'exthost', ...modes })
    const extension = await api()
    await until(
      () =>
        extension.state.kind === 'publishing' &&
        extension.state.diagnostics.connectionState === 'connected',
      'MQTT connection'
    )
  })

  afterEach(async () => {
    await vscode.commands.executeCommand('workbench.action.closeAllEditors')
    await resetUser()
    await (await api()).reloaded()
  })

  function find(type: string): Message | undefined {
    return messages.find((message) => message.event.type === type)
  }

  async function received(type: string): Promise<Message> {
    await until(() => find(type) !== undefined, type)
    return find(type) as Message
  }

  it('publishes file.opened, file.saved and file.closed for editor tabs', async () => {
    const uri = vscode.Uri.joinPath(workspaceFolder().uri, 'src', 'sample.txt')
    const document = await vscode.workspace.openTextDocument(uri)
    await vscode.window.showTextDocument(document, { preview: false })
    const opened = await received('devevents.file.opened')
    assert.equal(opened.topic, 'dev-events/exthost')
    assert.deepEqual(opened.event.data, { file_path: 'src/sample.txt' })
    assert.match(String(opened.event.source), /^editor\/exthost\/vscode(\/[a-z0-9-]+)?$/)
    assert.equal(opened.event.sourcetype, 'editor')
    assert.match(String(opened.event.subject), /workspace$/)

    const edit = new vscode.WorkspaceEdit()
    edit.insert(uri, new vscode.Position(0, 0), 'x')
    await vscode.workspace.applyEdit(edit)
    assert.ok(await document.save(), 'the edited fixture saves')
    const saved = await received('devevents.file.saved')
    assert.deepEqual(saved.event.data, { file_path: 'src/sample.txt' })

    // Restore the fixture file.
    const undo = new vscode.WorkspaceEdit()
    undo.delete(uri, new vscode.Range(0, 0, 0, 1))
    await vscode.workspace.applyEdit(undo)
    await document.save()

    await vscode.commands.executeCommand('workbench.action.closeActiveEditor')
    const closed = await received('devevents.file.closed')
    assert.deepEqual(closed.event.data, { file_path: 'src/sample.txt' })
  })

  it('does not publish file.opened for documents no editor shows', async () => {
    const uri = vscode.Uri.joinPath(workspaceFolder().uri, 'src', 'other.txt')
    await vscode.workspace.openTextDocument(uri)
    await new Promise((resolve) => setTimeout(resolve, 500))
    assert.equal(find('devevents.file.opened'), undefined)
  })

  it('publishes task.started and task.failed with the exit code', async () => {
    const task = new vscode.Task(
      { type: 'shell' },
      workspaceFolder(),
      'it-failing-build',
      'dev-events-test',
      new vscode.ShellExecution('exit 3')
    )
    await vscode.tasks.executeTask(task)
    const started = await received('devevents.task.started')
    assert.deepEqual(started.event.data, { name: 'it-failing-build' })
    const failed = await received('devevents.task.failed')
    assert.equal((failed.event.data as Record<string, unknown>).exit_code, 3)
    assert.equal((failed.event.data as Record<string, unknown>).name, 'it-failing-build')
    assert.equal(typeof (failed.event.data as Record<string, unknown>).duration_ms, 'number')
  })

  it('publishes test.* with normalised counts for Test-group tasks', async () => {
    const task = new vscode.Task(
      { type: 'shell' },
      workspaceFolder(),
      'it-tests',
      'dev-events-test',
      new vscode.ShellExecution('exit 0')
    )
    task.group = vscode.TaskGroup.Test
    await vscode.tasks.executeTask(task)
    const started = await received('devevents.test.started')
    assert.deepEqual(started.event.data, {})
    const succeeded = await received('devevents.test.succeeded')
    const data = succeeded.event.data as Record<string, unknown>
    assert.deepEqual(
      { passed: data.passed, failed: data.failed, skipped: data.skipped },
      { passed: 1, failed: 0, skipped: 0 }
    )
    assert.equal(find('devevents.task.started'), undefined)
  })
})
