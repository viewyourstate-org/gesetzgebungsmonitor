import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocumentNotCached, DocumentNotThere, landDocuments } from '../scripts/lib/landDocuments'
import { UpstreamHttpError } from '../server/utils/upstream/fetch'

const KEEP = '.harness-cache/land-guard-docs'
const OTHER = '.harness-cache/land-stations-docs'
const URL_BGLD = 'https://www.example.at/beschluss.pdf'
const URL_VBG = 'https://vorarlberg.at/documents/1/2/Entwurf.pdf'
const name = (url: string) => `${createHash('sha1').update(url).digest('hex')}.pdf`

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'land-documents-'))
  for (const dir of [KEEP, OTHER]) mkdirSync(join(root, dir), { recursive: true })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const put = (dir: string, url: string, text: string) => writeFileSync(join(root, dir, name(url)), text)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
/** A fetch that answers with `body`, or throws it. */
const fetching = (body: string | Error) => vi.fn(async () => {
  if (body instanceof Error) throw body
  return new TextEncoder().encode(body)
})

describe('landDocuments', () => {
  it('fetches once and keeps the document', async () => {
    const fetchBytes = fetching('Beschluss')
    const documents = landDocuments({ keepIn: KEEP, cachedOnly: false, fetchBytes, root })
    expect(text(await documents.bytesOf(URL_BGLD))).toBe('Beschluss')
    expect(text(await documents.bytesOf(URL_BGLD))).toBe('Beschluss')
    expect(fetchBytes).toHaveBeenCalledTimes(1)
    expect(documents.fetched).toEqual([URL_BGLD])
    expect(readFileSync(join(root, KEEP, name(URL_BGLD)), 'utf8')).toBe('Beschluss')
  })

  it('reads the full copy of one folder past the empty copy of another', async () => {
    put(KEEP, URL_BGLD, '')
    put(OTHER, URL_BGLD, 'Beschluss')
    const documents = landDocuments({ keepIn: KEEP, cachedOnly: true, root })
    expect(documents.has(URL_BGLD)).toBe(true)
    expect(text(await documents.bytesOf(URL_BGLD))).toBe('Beschluss')
  })

  it('says of an empty file that the Land has no document there, and asks again when it may', async () => {
    put(KEEP, URL_BGLD, '')
    const offline = landDocuments({ keepIn: KEEP, cachedOnly: true, root })
    expect(offline.has(URL_BGLD)).toBe(false)
    await expect(offline.bytesOf(URL_BGLD)).rejects.toBeInstanceOf(DocumentNotThere)
    // The Land's gap, not the run's.
    expect(offline.missing).toEqual([])
    const online = landDocuments({ keepIn: KEEP, cachedOnly: false, fetchBytes: fetching('Beschluss'), root })
    expect(text(await online.bytesOf(URL_BGLD))).toBe('Beschluss')
  })

  it('remembers a 404 for the runs without network', async () => {
    const online = landDocuments({ keepIn: KEEP, cachedOnly: false, fetchBytes: fetching(new UpstreamHttpError(404, URL_BGLD)), root })
    await expect(online.bytesOf(URL_BGLD)).rejects.toBeInstanceOf(DocumentNotThere)
    const offline = landDocuments({ keepIn: OTHER, cachedOnly: true, root })
    await expect(offline.bytesOf(URL_BGLD)).rejects.toThrow(/^404 am \d{4}-\d{2}-\d{2}: /)
    expect(offline.missing).toEqual([])
  })

  it('takes no other failure for a document that is not there', async () => {
    const online = landDocuments({ keepIn: KEEP, cachedOnly: false, fetchBytes: fetching(new UpstreamHttpError(503, URL_BGLD)), root })
    await expect(online.bytesOf(URL_BGLD)).rejects.toBeInstanceOf(UpstreamHttpError)
    const offline = landDocuments({ keepIn: KEEP, cachedOnly: true, root })
    await expect(offline.bytesOf(URL_BGLD)).rejects.toBeInstanceOf(DocumentNotCached)
    expect(offline.missing).toEqual([URL_BGLD])
  })

  it('fetches Vorarlberg\'s documents only where an answer of this run links them', async () => {
    const fetchBytes = fetching('Entwurf')
    const linkedNow = new Set<string>()
    const documents = landDocuments({ keepIn: KEEP, cachedOnly: false, linkedNow, fetchBytes, root })
    await expect(documents.bytesOf(URL_VBG)).rejects.toBeInstanceOf(DocumentNotCached)
    expect(fetchBytes).not.toHaveBeenCalled()
    expect([...documents.notLinkedNow]).toEqual([URL_VBG])
    linkedNow.add(URL_VBG)
    expect(text(await documents.bytesOf(URL_VBG))).toBe('Entwurf')
  })
})
