/**
 * Draws a picture of `picture.ts` as PNG.
 *
 * `resvg` as WebAssembly, not its native build: `.output/` is built on one
 * machine and copied to another (`deploy/README.md`), and a binary for the
 * first does not start on the second. A picture takes about 10 ms, so it is
 * drawn when it is asked for and not kept.
 *
 * WHAT IS DRAWN IS FREED BY HAND. The picture lies in WebAssembly's memory,
 * which the garbage collector does not see: without `free()` 300 pictures
 * held over 1 GB, with it the process stayed level (29.12.2026).
 */
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { Resvg, initWasm } from '@resvg/resvg-wasm'
import { PICTURE_FONT } from './picture'

let ready: Promise<void> | undefined

/** @param font The face as TrueType: `resvg` does not read the WOFF2 the site serves. */
export async function drawPng(svg: string, font: Uint8Array): Promise<Uint8Array> {
  // The file is copied into the build by `nitro.externals.traceInclude` (`nuxt.config.ts`).
  ready ??= readFile(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm')).then((wasm) => initWasm(wasm))
  await ready
  const drawing = new Resvg(svg, { font: { fontBuffers: [font], defaultFontFamily: PICTURE_FONT } })
  try {
    const image = drawing.render()
    try {
      return image.asPng()
    } finally {
      image.free()
    }
  } finally {
    drawing.free()
  }
}
