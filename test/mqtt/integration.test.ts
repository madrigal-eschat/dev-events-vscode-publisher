import { connect, type MqttClient } from 'mqtt'
import { describe, expect, test } from 'vitest'
import { fileData } from '../../src/core/payloads'
import { MqttPublisher } from '../../src/core/publisher'
import { NODE_PROTOCOLS, readSettings } from '../../src/core/settings'

const brokerUrl = process.env.MQTT_INTEGRATION_URL

function waitFor(client: MqttClient): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('MQTT integration connection timed out')), 8000)
    client.once('connect', () => {
      clearTimeout(timer)
      resolve()
    })
    client.once('error', () => {
      clearTimeout(timer)
      reject(new Error('MQTT integration connection failed'))
    })
  })
}

describe('Mosquitto MQTT integration', () => {
  test.skipIf(!brokerUrl)(
    'the publisher delivers a CloudEvent on the expected topic through mqtt.js',
    async () => {
      const subscriber = connect(brokerUrl as string, {
        clientId: `vscode-publisher-subscriber-${crypto.randomUUID()}`,
        clean: true,
        connectTimeout: 5000,
        reconnectPeriod: 0
      })
      const settings = {
        ...readSettings(
          (key) =>
            ({
              brokerUrl,
              clientId: `vscode-publisher-it-${crypto.randomUUID()}`,
              hostLabel: 'integration',
              'events.fileSaved': 'FULL'
            })[key],
          NODE_PROTOCOLS
        )
      }
      let publisher: MqttPublisher | undefined
      try {
        await waitFor(subscriber)
        await subscriber.subscribeAsync('dev-events/integration', { qos: 0 })
        const received = new Promise<{ topic: string; payload: Buffer }>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Mosquitto did not deliver')), 8000)
          subscriber.on('message', (topic, payload) => {
            clearTimeout(timer)
            resolve({ topic, payload })
          })
        })

        const connected = new Promise<void>((resolve) => {
          publisher = new MqttPublisher({
            settings,
            specific: 'vscode',
            host: { hostname: () => 'ignored', localIpv4Addresses: () => [] },
            connect: (url, options) => connect(url, options),
            onDiagnostics: (diagnostics) => {
              if (diagnostics.connectionState === 'connected') {
                resolve()
              }
            }
          })
        })
        await connected
        expect(
          publisher?.publish('devevents.file.saved', (mode) => fileData(mode, 'src/a.ts'), '~/app')
        ).toBe(true)

        const message = await received
        expect(message.topic).toBe('dev-events/integration')
        expect(JSON.parse(message.payload.toString())).toMatchObject({
          specversion: '1.0',
          type: 'devevents.file.saved',
          source: 'editor/integration/vscode/vscode',
          sourcetype: 'editor',
          subject: '~/app',
          data: { file_path: 'src/a.ts' }
        })
      } finally {
        await publisher?.close()
        await subscriber.endAsync(true)
      }
    }
  )
})
