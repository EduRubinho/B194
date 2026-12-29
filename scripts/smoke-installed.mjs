import { spawn } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { resolve, basename, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const executable = process.argv[2]
assert.ok(executable, 'Uso: node scripts/smoke-installed.mjs <ruta del ejecutable>')
const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE
delete env.NODE_OPTIONS
const child = spawn(resolve(executable), ['--diagnostico'], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true
})
let stdout = '',
  stderr = ''
const timeout = setTimeout(() => child.kill(), 90000)
child.stdout.on('data', (data) => {
  stdout = (stdout + data).slice(-262144)
})
child.stderr.on('data', (data) => {
  stderr = (stderr + data).slice(-32768)
})
try {
  const exitCode = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', resolve)
  })
  const line = stdout.split(/\r?\n/).find((value) => value.startsWith('ASISTENCIA_DIAGNOSTICO='))
  assert.equal(exitCode, 0, `La app terminó con ${exitCode}: ${stderr}`)
  assert.ok(line, `La app no confirmó el diagnóstico: ${stderr}`)
  const result = JSON.parse(line.slice('ASISTENCIA_DIAGNOSTICO='.length))
  assert.equal(result.ok, true)
  assert.equal(result.schema, 2)
  assert.ok(result.checks.length >= 7)
  const profile = resolve(result.temporaryProfile)
  assert.ok(basename(profile).startsWith('asistencia-diagnostico-'))
  assert.equal(dirname(profile), resolve(tmpdir()))
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
  delete result.temporaryProfile
  console.log(JSON.stringify(result, null, 2))
} finally {
  clearTimeout(timeout)
}
