import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'

const root = process.cwd()
const excluded = new Set(['.git', 'node_modules', 'out', 'dist'])
const problems = []
async function inspect(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, item.name),
      name = relative(root, full)
    if (item.isDirectory()) {
      if (!excluded.has(item.name)) await inspect(full)
      continue
    }
    if (item.isSymbolicLink()) {
      problems.push(`${name}: enlace simbólico fuera del paquete permitido`)
      continue
    }
    if (
      /\.(?:sqlite(?:-.*)?|db(?:-.*)?|pem|key|pfx|p12|jks|keystore)$/i.test(item.name) ||
      (/^\.env(?:\.|$)/.test(item.name) && item.name !== '.env.example')
    ) {
      problems.push(`${name}: datos o credenciales fuera del código fuente`)
      continue
    }
    if (!/\.(?:json|js|jsx|mjs|cjs|md|txt|ya?ml|svg|html|css|ps1)$/.test(item.name)) continue
    const value = await readFile(full, 'utf8')
    if (/-{5}BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-{5}/.test(value))
      problems.push(`${name}: clave privada detectada`)
    if (item.name.endsWith('.json')) {
      let data
      try {
        data = JSON.parse(value)
      } catch {
        problems.push(`${name}: JSON inválido`)
        continue
      }
      if (data.type === 'service_account' || data.private_key || data.refresh_token)
        problems.push(`${name}: credencial de Google detectada`)
    }
  }
}
await inspect(root)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
} else console.log('Código fuente revisado: sin bases, claves privadas ni credenciales JSON.')
