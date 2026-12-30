/**
 * A Land document's bytes for the harnesses over the Länder: from the
 * folders earlier runs filled, else fetched through the product's door
 * (`landPdfBytes`) at one request per second and kept.
 *
 * One module since 30.12.2026. Until then each harness had its own: one knew
 * an address that answers 404, the other a file with nothing in it, and only
 * one held to the condition Vorarlberg allows its documents on.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { landPdfBytes } from '../../server/utils/laender/texts/read'
import { UpstreamHttpError } from '../../server/utils/upstream/fetch'

const FOLDERS = ['.cache/eu-laender/docs', '.harness-cache/land-guard-docs', '.harness-cache/land-stations-docs', '.harness-cache/bgld-archive/docs', '.cache/laender-ohne-begutachtung/docs']
/** The addresses that answered 404, each with the day. A run with network asks them again. */
const GONE = '.harness-cache/land-stations-docs/gone.json'
const PAUSE_MS = 1_000

/**
 * Hosts whose documents are fetched only while the Land links them:
 * Vorarlberg allows `/documents/` on that condition, for scripts too
 * (`docs/decisions/foundations.md`, 11.12.2026). A stored answer of an
 * earlier run may link a version the Land has since replaced.
 */
const LINKED_NOW_ONLY = new Set(['vorarlberg.at', 'www.vorarlberg.at'])
export const linkedNowOnly = (url: string): boolean => LINKED_NOW_ONLY.has(new URL(url).hostname)

/** The publisher has no document at its own link: a 404, or a file with nothing in it. The page says „Gerade nicht abrufbar". */
export class DocumentNotThere extends Error {}
/** On no disk and not fetched: offline, or no answer of this run links it. The run's gap, not the publisher's. */
export class DocumentNotCached extends Error {}

export interface LandDocuments {
  bytesOf: (url: string) => Promise<Uint8Array>
  /** Whether a copy with something in it is on disk. */
  has: (url: string) => boolean
  fetched: string[]
  missing: string[]
  /** …of the missing, those not fetched because no answer of this run links them. */
  notLinkedNow: Set<string>
}

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')

/** `keepIn`: where a fetched document is kept. `linkedNow`: the document URLs of the draft answers fetched in this run. */
export function landDocuments(options: { keepIn: string; cachedOnly: boolean; linkedNow?: ReadonlySet<string>; fetchBytes?: (url: string) => Promise<Uint8Array>; root?: string }): LandDocuments {
  const { cachedOnly, linkedNow = new Set<string>(), fetchBytes = landPdfBytes, root = '.' } = options
  const keepIn = `${root}/${options.keepIn}`
  const goneFile = `${root}/${GONE}`
  mkdirSync(keepIn, { recursive: true })
  mkdirSync(goneFile.slice(0, goneFile.lastIndexOf('/')), { recursive: true })
  const gone: Record<string, string> = existsSync(goneFile) ? JSON.parse(readFileSync(goneFile, 'utf8')) : {}
  const fetched: string[] = []
  const missing: string[] = []
  const notLinkedNow = new Set<string>()
  let lastFetch = 0

  const copies = (url: string) => [...new Set([...FOLDERS.map((f) => `${root}/${f}`), keepIn])].map((dir) => `${dir}/${sha1(url)}.pdf`).filter((file) => existsSync(file))
  // An empty copy counts as none: a full one in a later folder is newer.
  const full = (url: string) => copies(url).find((file) => statSync(file).size > 0)
  const notCached = (url: string, why: string) => {
    missing.push(url)
    return new DocumentNotCached(`${why}: ${url}`)
  }

  async function bytesOf(url: string): Promise<Uint8Array> {
    const file = full(url)
    if (file) return new Uint8Array(readFileSync(file))
    const mayFetch = !cachedOnly && (!linkedNowOnly(url) || linkedNow.has(url))
    if (!mayFetch) {
      if (copies(url).length) throw new DocumentNotThere(`leere Datei: ${url}`)
      if (gone[url]) throw new DocumentNotThere(`404 am ${gone[url]}: ${url}`)
      if (cachedOnly) throw notCached(url, 'nicht im Cache')
      notLinkedNow.add(url)
      throw notCached(url, 'nicht abgerufen, kein Entwurf dieses Laufs verlinkt die Adresse')
    }
    const wait = lastFetch + PAUSE_MS - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastFetch = Date.now()
    const bytes = await fetchBytes(url).catch((err) => {
      if (!(err instanceof UpstreamHttpError && err.status === 404)) throw err
      gone[url] = new Date().toISOString().slice(0, 10)
      writeFileSync(goneFile, JSON.stringify(gone, null, 1))
      throw new DocumentNotThere(`404 am ${gone[url]}: ${url}`)
    })
    writeFileSync(`${keepIn}/${sha1(url)}.pdf`, bytes)
    if (!bytes.length) throw new DocumentNotThere(`leere Datei: ${url}`)
    fetched.push(url)
    return bytes
  }

  return { bytesOf, has: (url) => full(url) !== undefined, fetched, missing, notLinkedNow }
}
