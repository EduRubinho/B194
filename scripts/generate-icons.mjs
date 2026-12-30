import { readFile, writeFile } from 'node:fs/promises'
import { Resvg } from '@resvg/resvg-js'

const emblem = await readFile(new URL('../resources/company-emblem.jpg', import.meta.url))
// Mantener las proporciones del escudo; el JPEG original queda intacto.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="white"/><image x="32" y="32" width="960" height="960" preserveAspectRatio="xMidYMid meet" href="data:image/jpeg;base64,${emblem.toString('base64')}"/></svg>`
await writeFile(new URL('../build/icon.svg', import.meta.url), svg)
const png = (width) => new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
await writeFile(new URL('../build/icon.png', import.meta.url), png(512))
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = sizes.map(png)
const header = Buffer.alloc(6 + sizes.length * 16)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let offset = header.length
for (let i = 0; i < sizes.length; i++) {
  const entry = 6 + i * 16
  header[entry] = sizes[i] === 256 ? 0 : sizes[i]
  header[entry + 1] = header[entry]
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(images[i].length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += images[i].length
}
await writeFile(new URL('../build/icon.ico', import.meta.url), Buffer.concat([header, ...images]))
const blocks = [
  [128, 'ic07'],
  [256, 'ic08'],
  [512, 'ic09'],
  [1024, 'ic10']
].map(([size, tag]) => {
  const image = png(size)
  const block = Buffer.alloc(8)
  block.write(tag)
  block.writeUInt32BE(image.length + 8, 4)
  return Buffer.concat([block, image])
})
const icns = Buffer.alloc(8)
icns.write('icns')
icns.writeUInt32BE(8 + blocks.reduce((sum, b) => sum + b.length, 0), 4)
await writeFile(new URL('../build/icon.icns', import.meta.url), Buffer.concat([icns, ...blocks]))
console.log('Iconos PNG, ICO e ICNS generados desde resources/company-emblem.jpg.')
