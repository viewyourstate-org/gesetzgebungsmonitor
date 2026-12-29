/**
 * Writes the pictures of shared links: `assets/og/<id>.svg`, drawn by
 * `template.ts`, and `public/og/<id>.png`, what the site serves.
 *
 * Usage: pnpm share:images
 *
 * Chrome turns the SVG into the PNG, because it reads the site's own font
 * file; rsvg-convert knows installed fonts only, and set the picture before
 * these in Georgia. Look at the PNGs afterwards: nothing here notices a
 * title that runs off the picture.
 */
import { execFile } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SHARE_IMAGE_HEIGHT, SHARE_IMAGE_IDS, SHARE_IMAGE_WIDTH, type ShareImageId } from '../../app/utils/shareImages'
import { shareSvg } from './template'

const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const FONT = pathToFileURL(join(ROOT, 'public/fonts/SourceSerif4-Semibold.woff2')).href

/** Width and height as the PNG's own header states them. */
const sizeOf = (png: Buffer) => `${png.readUInt32BE(16)}×${png.readUInt32BE(20)}`

async function render(id: ShareImageId, work: string): Promise<string> {
  const svg = shareSvg(id)
  writeFileSync(join(ROOT, `assets/og/${id}.svg`), svg)
  const page = join(work, `${id}.html`)
  const shot = join(work, `${id}.png`)
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>
    @font-face { font-family: 'Source Serif 4'; font-weight: 600; src: url('${FONT}'); }
    body { margin: 0 } svg { display: block }
  </style>${svg}`)
  await new Promise<void>((resolve, reject) => {
    execFile(CHROME, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--allow-file-access-from-files',
      '--force-device-scale-factor=1', `--window-size=${SHARE_IMAGE_WIDTH},${SHARE_IMAGE_HEIGHT}`,
      // A profile of its own per picture, so they are drawn at the same time.
      `--user-data-dir=${join(work, id)}`, '--virtual-time-budget=2000', `--screenshot=${shot}`, pathToFileURL(page).href,
    ], { timeout: 30_000 }, (error) => (error ? reject(error) : resolve()))
  })
  const png = readFileSync(shot)
  const expected = `${SHARE_IMAGE_WIDTH}×${SHARE_IMAGE_HEIGHT}`
  if (sizeOf(png) !== expected) throw new Error(`${id}: Chrome drew ${sizeOf(png)}, not ${expected}`)
  writeFileSync(join(ROOT, `public/og/${id}.png`), png)
  return `public/og/${id}.png  ${Math.round(png.length / 1024)} KB`
}

const work = mkdtempSync(join(tmpdir(), 'share-'))
try {
  for (const dir of ['assets/og', 'public/og']) mkdirSync(join(ROOT, dir), { recursive: true })
  console.log((await Promise.all(SHARE_IMAGE_IDS.map((id) => render(id, work)))).join('\n'))
} finally {
  // Chrome may still be writing its profiles as it ends.
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
