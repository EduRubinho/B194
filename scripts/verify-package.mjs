import { listPackage, statFile, extractFile } from '@electron/asar'
import { readFile, stat } from 'node:fs/promises'
import { resolve, join, normalize } from 'node:path'
import assert from 'node:assert/strict'

const archive = resolve(
  process.argv[2] ??
    (process.platform === 'darwin'
      ? 'dist/mac-arm64/Control de Asistencia.app/Contents/Resources/app.asar'
      : 'dist/win-unpacked/resources/app.asar')
)
const entries = listPackage(archive).map((name) => name.replaceAll('\\', '/').replace(/^\//, ''))
const files = entries.filter((name) => !statFile(archive, normalize(name)).files)
for (const name of files) {
  assert.ok(
    name === 'package.json' || name.startsWith('out/') || name.startsWith('node_modules/'),
    `Archivo inesperado: ${name}`
  )
  assert.ok(!/\.(?:sqlite(?:-.*)?|db(?:-.*)?)$/i.test(name), `Base de datos empaquetada: ${name}`)
  assert.ok(
    !/(?:^|\/)(?:\.env(?:\.|$)|credentials(?:\/|\.json$))/.test(name),
    `Configuración privada: ${name}`
  )
  if (/\.(?:json|js|mjs|cjs|pem|key|txt)$/.test(name)) {
    const value = extractFile(archive, normalize(name)).toString('utf8')
    assert.ok(
      !/-{5}BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-{5}/.test(value),
      `Clave privada en el paquete: ${name}`
    )
    if (name.endsWith('.json')) {
      let data
      try {
        data = JSON.parse(value)
      } catch {
        continue
      }
      assert.ok(
        data.type !== 'service_account' && !data.private_key && !data.refresh_token,
        `Credencial empaquetada: ${name}`
      )
    }
  }
}
for (const name of ['out/main/index.js', 'out/preload/index.js', 'out/renderer/index.html'])
  assert.ok(files.includes(name), `Falta ${name}`)
for (const dependency of ['better-sqlite3', 'bcryptjs', 'exceljs', 'google-auth-library'])
  assert.ok(files.includes(`node_modules/${dependency}/package.json`), `Falta ${dependency}`)
const native = files.filter(
  (name) => name.startsWith('node_modules/better-sqlite3/') && name.endsWith('.node')
)
assert.ok(native.length > 0, 'Falta el módulo nativo de SQLite')
for (const name of native) {
  assert.equal(
    statFile(archive, normalize(name)).unpacked,
    true,
    `Binario nativo dentro del ASAR: ${name}`
  )
  assert.ok((await stat(join(archive + '.unpacked', name))).size > 0)
}
const sourcePackage = JSON.parse(await readFile('package.json', 'utf8'))
const packaged = JSON.parse(extractFile(archive, 'package.json').toString('utf8'))
assert.equal(packaged.version, sourcePackage.version)
assert.equal(packaged.name, 'sistema-asistencia')
console.log(
  JSON.stringify({
    verified: true,
    files: files.length,
    nativeModules: native.length,
    version: packaged.version,
    archive
  })
)
