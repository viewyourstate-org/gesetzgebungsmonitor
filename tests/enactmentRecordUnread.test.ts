import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { EnactmentInfo } from '../shared/types'
import type { TextVersionsRead } from '../server/utils/parliament/textVersionsService'
import { nitroCachedFunction } from './helpers/nitroCache'

/**
 * What did not arrive, said by the enactment itself (`enactmentOfItem`).
 *
 * Where the Vorlage's record cannot be read (its catch, 08.12.2026), „Im
 * Parlament" shows one gap under „Stand" instead of a section that looks like
 * an item not yet debated. Where a record that says which versions the text
 * has is missing (27.12.2026), the page claims no „unverändert".
 */

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.stubGlobal('DERIVED_CACHE', '/derived')
vi.mock('../server/utils/parliament/drafts', async (original) => ({ ...(await original<object>()), getGegenstand: vi.fn() }))
vi.mock('../server/utils/parliament/committeeReportService', async (original) => ({ ...(await original<object>()), committeeReportOf: vi.fn() }))
// No Einspruch: its reader asks list 101, and RIS answers nothing.
vi.mock('../server/utils/parliament/bundesratObjection', async (original) => ({ ...(await original<object>()), readBundesratObjection: vi.fn(async () => null) }))
vi.stubGlobal('findBgblIForItem', vi.fn(async () => null))
const { getGegenstand } = vi.mocked(await import('../server/utils/parliament/drafts'))
const { committeeReportOf } = vi.mocked(await import('../server/utils/parliament/committeeReportService'))

/* By a computed path, as in `anliegenStatementsRoute.test.ts`: the module
 * names Nitro auto-imports the tools project does not declare. */
type EnactmentOfItem = (item: unknown, link: unknown, furtherRv: unknown[], currentGp: string, versionsRead?: Promise<TextVersionsRead>) => Promise<EnactmentInfo>
const MODULE: string = join(import.meta.dirname, '..', 'server', 'utils', 'parliament', 'draftDetail.ts')
const { enactmentOfItem } = (await import(/* @vite-ignore */ MODULE)) as { enactmentOfItem: EnactmentOfItem }

const LINK = { label: '495 d.B.', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/495', date: '2026-06-01' }

describe('a Vorlage whose record could not be read', () => {
  it('is marked, and keeps no debate or article', async () => {
    getGegenstand.mockRejectedValueOnce(new Error('503'))
    const e = await enactmentOfItem({ gp: 'XXVIII', ityp: 'I', inr: 495 }, LINK, [], 'XXVIII')
    expect(e.rvRecordUnread).toBe(true)
    expect(e.debates ?? []).toEqual([])
    expect(e.articles ?? []).toEqual([])
  })
})

describe('a Vorlage whose versions are not known just now', () => {
  const REPORT = { hearing: null, vote: null, amendments: null, changedText: null, unread: false }
  const enactment = async (versions: TextVersionsRead, report: Partial<typeof REPORT> = {}) => {
    getGegenstand.mockResolvedValue({ content: { ityp: 'I', inr: 495, doktyp: 'RV', stages: [], phase: [] } } as never)
    committeeReportOf.mockResolvedValue({ ...REPORT, ...report })
    return enactmentOfItem({ gp: 'XXVIII', ityp: 'I', inr: 495 }, LINK, [], 'XXVIII', Promise.resolve(versions))
  }
  const LISTED = (title: string) => ({ documents: [{ title, documents: [{ link: '/dokument/x.html', type: 'HTML' }] }], unread: false })

  it('takes over that the list did not arrive', async () => {
    expect(await enactment({ documents: null, unread: true })).toMatchObject({ amendedIn: null, textVersionsUnread: true })
  })

  // 67 d.B. XXVIII: its list leaves the committee's text out, and only the report says so.
  it('marks an empty list while the report is unread', async () => {
    expect(await enactment({ documents: [], unread: false }, { unread: true })).toMatchObject({ amendedIn: [], textVersionsUnread: true })
    expect((await enactment({ documents: [], unread: false })).textVersionsUnread).toBeUndefined()
    // The page says „geändert" then, and nothing of the committee.
    expect(await enactment(LISTED('Geändert im Plenum'), { unread: true })).toMatchObject({ amendedIn: ['plenum'] })
    expect((await enactment(LISTED('Geändert im Plenum'), { unread: true })).textVersionsUnread).toBeUndefined()
  })
})
