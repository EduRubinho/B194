import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDashboardHandler } from '../src/main/ipc/dashboardHandlers.js'

function setup(rendererUrl = 'file:///app/out/renderer/index.html') {
  const mainFrame = { url: rendererUrl }
  const window = { isDestroyed: () => false, webContents: { mainFrame } }
  const event = { sender: window.webContents, senderFrame: mainFrame }
  const handler = createDashboardHandler({
    getWindow: () => window,
    rendererUrl,
    dashboardRepository: { getSummary: () => ({ personnel: [], entriesToday: 0, exitsToday: 0 }) }
  })
  return { window, event, handler }
}

test('permite el resumen público únicamente desde la ventana y el frame principal previstos', () => {
  const { event, handler } = setup()
  assert.deepEqual(handler(event), {
    ok: true,
    data: { personnel: [], entriesToday: 0, exitsToday: 0 }
  })
  event.senderFrame.url += '#main-content'
  assert.equal(handler(event).ok, true)
  const dev = setup('http://localhost:5173/')
  assert.equal(dev.handler(dev.event).ok, true)
})

test('rechaza argumentos, otras ventanas, subframes, URLs ajenas y ventanas destruidas', () => {
  const { window, event, handler } = setup()
  assert.throws(() => handler(event, 'SELECT * FROM usuarios'), /no permitida/)
  assert.throws(() => handler({ ...event, sender: {} }), /no permitida/)
  assert.throws(
    () => handler({ ...event, senderFrame: { url: event.senderFrame.url } }),
    /no permitida/
  )
  assert.throws(() => handler({ ...event, senderFrame: null }), /no permitida/)
  event.senderFrame.url = 'https://example.com/'
  assert.throws(() => handler(event), /no permitida/)
  event.senderFrame.url = 'file:///app/out/renderer/index.html'
  window.isDestroyed = () => true
  assert.throws(() => handler(event), /no permitida/)
})

test('no revela rutas ni mensajes internos de SQLite al fallar una consulta', (context) => {
  const { window, event } = setup()
  const log = context.mock.method(console, 'error', () => {})
  const handler = createDashboardHandler({
    getWindow: () => window,
    rendererUrl: event.senderFrame.url,
    dashboardRepository: {
      getSummary() {
        throw new Error('/ruta/privada/asistencia.sqlite: SQLite internal error')
      }
    }
  })
  const response = handler(event)
  assert.equal(response.ok, false)
  assert.equal(response.data, undefined)
  assert.doesNotMatch(response.error, /ruta|SQLite internal/)
  assert.equal(log.mock.callCount(), 1)
})
