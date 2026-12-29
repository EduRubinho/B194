import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parse } from 'yaml'

const config = parse(await readFile(new URL('../electron-builder.yml', import.meta.url), 'utf8'))
const workflow = parse(
  await readFile(new URL('../.github/workflows/windows.yml', import.meta.url), 'utf8')
)

test('distribución conserva identidad, datos y lista explícita de archivos permitidos', () => {
  assert.equal(config.appId, 'pe.bomberos.asistencia')
  assert.equal(config.win.executableName, 'sistema-asistencia')
  assert.deepEqual(config.files, ['out/**', 'package.json'])
  assert.equal(config.nsis.deleteAppDataOnUninstall, false)
  assert.equal(config.nsis.perMachine, false)
  assert.equal(config.nsis.runAfterFinish, false)
  assert.equal(config.publish, undefined)
  assert.deepEqual(config.win.target, [{ target: 'nsis', arch: ['x64'] }])
})

test('CI compila en Windows con permisos de lectura, dependencias fijadas y pruebas antes de subir el instalador', () => {
  assert.deepEqual(workflow.permissions, { contents: 'read' })
  const job = workflow.jobs.windows
  assert.equal(job['runs-on'], 'windows-2022')
  const steps = job.steps
  const index = (run) => steps.findIndex((step) => step.run === run)
  assert.ok(index('npm ci') >= 0)
  assert.ok(index('npm run release:checks') < index('npm run build:win'))
  assert.ok(index('npm run build:win') < index('./scripts/test-windows-installer.ps1'))
  const upload = steps.findIndex((step) => step.uses?.startsWith('actions/upload-artifact@'))
  assert.ok(index('./scripts/test-windows-installer.ps1') < upload)
  assert.equal(steps[upload].with['if-no-files-found'], 'error')
  for (const step of steps.filter((step) => step.uses)) assert.match(step.uses, /@[0-9a-f]{40}$/)
  assert.equal(
    steps.find((step) => step.uses?.startsWith('actions/checkout@')).with['persist-credentials'],
    false
  )
})

test('icono de Windows contiene tamaños reales hasta 256 y no el recurso de la plantilla', async () => {
  const ico = await readFile(new URL('../build/icon.ico', import.meta.url))
  assert.equal(ico.readUInt16LE(0), 0)
  assert.equal(ico.readUInt16LE(2), 1)
  const count = ico.readUInt16LE(4)
  assert.ok(count >= 6)
  let has256 = false
  for (let i = 0; i < count; i++) {
    const entry = 6 + i * 16
    const size = ico.readUInt32LE(entry + 8),
      start = ico.readUInt32LE(entry + 12)
    assert.ok(start + size <= ico.length)
    assert.equal(ico.subarray(start + 1, start + 4).toString(), 'PNG')
    if (ico[entry] === 0) has256 = true
  }
  assert.equal(has256, true)
})
