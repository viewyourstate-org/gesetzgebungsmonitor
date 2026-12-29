/**
 * Writes the pictures of the pages' shared links, `public/og/<id>.png`, from
 * `template.ts`. Look at them afterwards: nothing here notices a headline
 * that runs off the picture.
 *
 * Usage: pnpm share:images
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { drawPng } from '../../server/utils/share/draw'
import { SHARE_IMAGE_IDS } from '../../shared/utils/shareImages'
import { FONT, shareSvg } from './template'

const OUT = fileURLToPath(new URL('../../public/og/', import.meta.url))

mkdirSync(OUT, { recursive: true })
for (const id of SHARE_IMAGE_IDS) {
  const png = await drawPng(shareSvg(id), FONT)
  writeFileSync(`${OUT}${id}.png`, png)
  console.log(`public/og/${id}.png  ${Math.round(png.length / 1024)} KB`)
}
