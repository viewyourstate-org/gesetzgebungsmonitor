/**
 * What the service does with a Cellar that answers the same query now whole,
 * now with gaps (`cellarDossier.ts`, „ONE ADDRESS, SEVERAL STATES"): it asks
 * again at once, keeps the fuller answer, and keeps one with gaps for hours
 * instead of a month. A Cellar that stops answering is left alone.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Dossier from '../server/utils/eu/cellarDossier'
import type * as Vorschlag from '../server/utils/eu/cellarVorschlag'
import { clearNitroCache, nitroCachedFunction } from './helpers/nitroCache'

const fetchDossierAnswer = vi.hoisted(() => vi.fn())
const fetchProposalAnswer = vi.hoisted(() => vi.fn())
vi.mock('../server/utils/eu/cellarDossier', async (actual) => ({ ...(await actual<typeof Dossier>()), fetchDossierAnswer }))
vi.mock('../server/utils/eu/cellarVorschlag', async (actual) => ({ ...(await actual<typeof Vorschlag>()), fetchProposalAnswer }))
vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
const { proposalOf, railOf } = await import('../server/utils/eu/cellarService')

const fixture = (path: string): unknown => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', `${path}.json`), 'utf8'))
const WHOLE = fixture('eu-dossier/32024L1760')
const GAPS = fixture('eu-dossier/32024L1760-lueckenhaft')
const HOUR = 60 * 60 * 1000
const numberOf = async () => (await railOf('32024L1760'))?.procedure?.reference

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime('2027-01-02T12:00:00Z')
  clearNitroCache()
  vi.resetAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('an answer with gaps', () => {
  it('is asked for again at once, and a whole one is then kept for weeks', async () => {
    fetchDossierAnswer.mockResolvedValueOnce(GAPS).mockResolvedValueOnce(WHOLE)
    expect(await numberOf()).toBe('2022/0051(COD)')
    vi.advanceTimersByTime(20 * 24 * HOUR)
    expect(await numberOf()).toBe('2022/0051(COD)')
    expect(fetchDossierAnswer).toHaveBeenCalledTimes(2)
  })

  it('stands for hours when five in a row have them, with what it does hold', async () => {
    fetchDossierAnswer.mockResolvedValue(GAPS)
    expect((await railOf('32024L1760'))!.procedure).toMatchObject({ reference: null, proposals: [{ reference: 'COM(2022) 71' }] })
    await numberOf()
    expect(fetchDossierAnswer).toHaveBeenCalledTimes(5)
    vi.advanceTimersByTime(6 * HOUR)
    fetchDossierAnswer.mockResolvedValue(WHOLE)
    expect(await numberOf()).toBe('2022/0051(COD)')
    expect(fetchDossierAnswer).toHaveBeenCalledTimes(6)
  })

  it('is the answer where the next question fails or brings no SPARQL answer, and nothing more is asked', async () => {
    for (const fails of [() => Promise.reject(new Error('timeout')), () => Promise.resolve({ error: 'busy' })]) {
      clearNitroCache()
      fetchDossierAnswer.mockReset().mockResolvedValueOnce(GAPS).mockImplementation(fails)
      expect((await railOf('32024L1760'))!.procedure!.proposals).toHaveLength(1)
      expect(fetchDossierAnswer).toHaveBeenCalledTimes(2)
    }
  })

  it('is asked for again without retries and without a long wait', async () => {
    fetchDossierAnswer.mockResolvedValueOnce(GAPS).mockResolvedValueOnce(WHOLE)
    await numberOf()
    const [first, again] = fetchDossierAnswer.mock.calls.map((call) => call[1])
    expect(again).toMatchObject({ retries: 0, timeoutMs: 2_000 })
    expect(first.timeoutMs).toBeGreaterThan(again.timeoutMs)
  })

  it('never replaces a fuller one', async () => {
    fetchDossierAnswer.mockResolvedValueOnce(GAPS).mockResolvedValue({ results: { bindings: [] } })
    expect((await railOf('32024L1760'))!.procedure!.events).toHaveLength(8)
  })

  it('is asked for again for a proposal too', async () => {
    fetchProposalAnswer.mockResolvedValueOnce(fixture('eu-vorschlag/vorschlag-52023PC0148-lueckenhaft')).mockResolvedValueOnce(fixture('eu-vorschlag/vorschlag-52023PC0148'))
    expect(await proposalOf('52023PC0148')).toMatchObject({ state: 'gelesen', record: { dossiers: [{ acts: ['32024L1711', '32024R1747'] }] } })
    expect(fetchProposalAnswer).toHaveBeenCalledTimes(2)
  })
})

describe('no answer', () => {
  it('is not kept, whether the question fails or brings no SPARQL answer', async () => {
    fetchDossierAnswer.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({ error: 'busy' }).mockResolvedValueOnce(WHOLE)
    expect([await numberOf(), await numberOf(), await numberOf()]).toEqual([undefined, undefined, '2022/0051(COD)'])
  })

  it('is not what an act or a proposal the Cellar does not know has: one question is enough', async () => {
    const UNKNOWN = { results: { bindings: [] } }
    fetchDossierAnswer.mockResolvedValue(UNKNOWN)
    fetchProposalAnswer.mockResolvedValue(UNKNOWN)
    await railOf('32024L1760')
    expect(await proposalOf('52026PC9999')).toMatchObject({ state: 'unbekannt' })
    expect([fetchDossierAnswer, fetchProposalAnswer].map((f) => f.mock.calls.length)).toEqual([1, 1])
  })
})
