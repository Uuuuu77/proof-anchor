// Builds the app icons from the single icon source: src/app/icon.svg.
// Usage: node scripts/build-icons.mjs
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const source = path.join(process.cwd(), 'src/app/icon.svg')
const targets = [
  { file: 'src/app/apple-icon.png', size: 180 },
  { file: 'public/icons/icon-192.png', size: 192 },
  { file: 'public/icons/icon-512.png', size: 512 },
  { file: 'public/icons/icon-maskable-512.png', size: 512, maskable: true },
]

const svg = fs.readFileSync(source)
fs.mkdirSync(path.join(process.cwd(), 'public/icons'), { recursive: true })

for (const target of targets) {
  const out = path.join(process.cwd(), target.file)
  if (target.maskable) {
    // Keep the B inside the 80% safe zone by scaling the drawing to 68%.
    const inner = 64 * 0.68
    const offset = (64 - inner) / 2
    const padded = Buffer.from(
      svg
        .toString('utf8')
        .replace('<rect width="64" height="64" rx="14"', '<rect width="64" height="64" rx="0"')
        .replace(/(<path [^>]*\/>)/, `<g transform="translate(${offset} ${offset}) scale(0.68)">$1</g>`),
    )
    await sharp(padded).resize(target.size, target.size).png().toFile(out)
  } else {
    await sharp(svg).resize(target.size, target.size).png().toFile(out)
  }
  console.log(`wrote ${target.file}`)
}
