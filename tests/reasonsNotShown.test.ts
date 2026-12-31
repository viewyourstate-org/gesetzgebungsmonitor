import { describe, expect, it } from 'vitest'
import { reasonsNotShownDe } from '../app/utils/reasonsNotShown'

describe('the Begründungen a page shows nowhere', () => {
  it('counts those at no §, beside the ones that have their place', () => {
    expect(reasonsNotShownDe({ placed: 9, unplaced: 14, shown: true })).toBe('Nicht im Monitor: 14 Begründungen, die sich keinem einzelnen Paragraphen zuordnen ließen. Sie stehen im Dokument.')
    expect(reasonsNotShownDe({ placed: 9, unplaced: 1, shown: true })).toBe('Nicht im Monitor: eine Begründung, die sich keinem einzelnen Paragraphen zuordnen ließ. Sie steht im Dokument.')
    expect(reasonsNotShownDe({ placed: 9, unplaced: 0, shown: true })).toBeNull()
  })

  it('says that all are missing where the page has no comparison to set them at', () => {
    const all = 'Nicht im Monitor: die Begründungen zu den einzelnen Bestimmungen. Der Monitor zeigt sie nur neben einer Textgegenüberstellung, und hier zeigt er keine. Sie stehen im Dokument.'
    expect(reasonsNotShownDe({ placed: 9, unplaced: 0, shown: false })).toBe(all)
    // „14 Begründungen" would leave the reader looking for the other nine.
    expect(reasonsNotShownDe({ placed: 9, unplaced: 14, shown: false })).toBe(all)
    // Where none names a §, a comparison would not have helped.
    expect(reasonsNotShownDe({ placed: 0, unplaced: 2, shown: false })).toContain('2 Begründungen, die sich keinem')
  })

  it('claims nothing while the page does not know whether a new law\'s text carries them', () => {
    expect(reasonsNotShownDe({ placed: 9, unplaced: 2, shown: null })).toBeNull()
  })
})
