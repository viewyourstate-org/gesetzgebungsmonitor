/**
 * What the service makes of the Cellar's silence (`directiveHeadFromCellar`):
 * a directive that is not there and a Cellar that did not answer are two
 * answers, since only the first may become a 404.
 */
import { describe, expect, it, vi } from 'vitest'
import type * as Cellar from '../server/utils/eu/cellar'

const fetchTranspositionAnswer = vi.hoisted(() => vi.fn())
vi.mock('../server/utils/eu/cellar', async (actual) => ({ ...(await actual<typeof Cellar>()), fetchTranspositionAnswer }))
vi.stubGlobal('defineCachedFunction', <A extends unknown[], R>(fn: (...args: A) => R) => fn)
const { directiveHeadFromCellar } = await import('../server/utils/eu/cellarService')

const TITLE = 'Richtlinie (EU) 2024/1069 des Europäischen Parlaments und des Rates vom 11. April 2024 über den Schutz von Personen'

describe('directiveHeadFromCellar', () => {
  it('has the head of a directive the Cellar knows', async () => {
    fetchTranspositionAnswer.mockResolvedValueOnce({ results: { bindings: [{ title: { value: TITLE } }] } })
    expect(await directiveHeadFromCellar('32024L1069')).toMatchObject({ state: 'gelesen', act: { celex: '32024L1069', title: TITLE } })
  })

  it('tells a directive that does not exist from a Cellar that did not answer', async () => {
    fetchTranspositionAnswer.mockResolvedValueOnce({ results: { bindings: [] } })
    expect(await directiveHeadFromCellar('32024L9999')).toEqual({ state: 'unbekannt' })
    fetchTranspositionAnswer.mockRejectedValueOnce(new Error('timeout'))
    expect(await directiveHeadFromCellar('32024L1069')).toEqual({ state: 'ungelesen' })
  })

  it('does not ask for an act that is no directive', async () => {
    fetchTranspositionAnswer.mockClear()
    expect(await directiveHeadFromCellar('32024R1624')).toEqual({ state: 'unbekannt' })
    expect(fetchTranspositionAnswer).not.toHaveBeenCalled()
  })
})
