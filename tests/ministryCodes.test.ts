import { describe, expect, it } from 'vitest'
import { ministryCodeOf, ministryScore } from '../server/utils/ris/ministryCodes'
import { ministryNameOf } from '../shared/utils/searchHaystack'

describe('ministry codes', () => {
  it('extracts the RIS ministry code and maps the two long-name variants', () => {
    expect(ministryCodeOf('BKA (Bundeskanzleramt)')).toBe('BKA')
    expect(ministryCodeOf('Bundesministerin für EU und Verfassung im Bundeskanzleramt')).toBe('BMEUV')
  })

  /* The other half of the same "CODE (long name)" string, read by the
   * RIS-only list and by the full-text search's ministry tokens. */
  it('extracts the long name, and falls back to the whole string', () => {
    expect(ministryNameOf('BMLUK (Bundesministerium für Land- und Forstwirtschaft)')).toBe(
      'Bundesministerium für Land- und Forstwirtschaft',
    )
    expect(ministryNameOf('Bundesministerium für Finanzen')).toBe('Bundesministerium für Finanzen')
    expect(ministryNameOf(null)).toBe('')
  })

  it('scores exact code 1, lineage 0.5, spelling variants as exact', () => {
    expect(ministryScore(new Set(['BMKÖS']), 'BMKOES')).toBe(1)
    expect(ministryScore(new Set(['BMK']), 'BMVIT')).toBe(0.5)
    expect(ministryScore(new Set(['BMF']), 'BMK')).toBe(0)
  })

  // The draft → BGBl. II join passes two RIS codes: both sides carry the
  // spelling without the umlaut, and a ministry is its own (BGBl. II
  // Nr. 214/2024, 215/2024 were refused as a foreign Ressort's).
  it('spells both sides alike before comparing', () => {
    expect(ministryScore(new Set(['BMKOES']), 'BMKOES')).toBe(1)
    expect(ministryScore(new Set(['BMKOES']), 'BMKÖS')).toBe(1)
    expect(ministryScore(new Set(['BMKOES']), 'BKA')).toBe(0.5)
  })

  // Parliament's code and RIS's for one Ministerium. Read as two, 14/ME XXV
  // (Marktordnungsgesetz 2007) and 36 more drafts of GP XXII–XXV stood
  // without their RIS record.
  it.each([
    ['BMLFU', 'BMLFUW'],
    ['BMSGK', 'BMSG'],
    ['BMWUA', 'BMWA'],
    ['BMÖDS', 'BMOEDS'],
  ])('reads %s and %s as one Ministerium', (parliament, ris) => {
    expect(ministryScore(new Set([parliament]), ris)).toBe(1)
    expect(ministryScore(new Set([ris]), ris)).toBe(1)
  })

  // Energy moved from the BMK to the BMWET in March 2025 (BGBl. II
  // Nr. 76/2025); the BMWET is no kin of the BMK's other successors.
  it('knows the BMK → BMWET move, and only that pair', () => {
    expect(ministryScore(new Set(['BMK']), 'BMWET')).toBe(0.5)
    expect(ministryScore(new Set(['BMWET']), 'BMK')).toBe(0.5)
    expect(ministryScore(new Set(['BMLUK']), 'BMWET')).toBe(0)
  })

  // The changes of 2016 and 2018 were missing here, and the drafts they caught
  // under way read „keine Kundmachung gefunden" (BGBl. II Nr. 230/2016,
  // 86/2018, 24/2018, 93/2018, 9/2018).
  it.each([
    ['BMBF', 'BMB'],
    ['BMG', 'BMGF'],
    ['BMGF', 'BMASGK'],
    ['BMASGK', 'BMGF'],
    ['BMLFUW', 'BMNT'],
    ['BMWFW', 'BMBWF'],
    ['BMWFW', 'BMDW'],
    ['BMLVS', 'BMLV'],
    // 2007, 2009 and 2014 (BGBl. II Nr. 100/2007, 258/2007, 135/2007, 40/2009,
    // 105/2009, 50/2014, 46/2014, 91/2014).
    ['BMGF', 'BMGFJ'],
    ['BMBWK', 'BMUKK'],
    ['BMSG', 'BMSK'],
    ['BMGFJ', 'BMG'],
    ['BMSK', 'BMASK'],
    ['BMUKK', 'BMBF'],
    ['BMWF', 'BMWFW'],
    ['BMWFJ', 'BMWFW'],
  ])('knows that %s was followed by %s', (draft, kundmachung) => {
    expect(ministryScore(new Set([draft]), kundmachung)).toBe(0.5)
  })

  it('makes no kin of two Ministerien that only share a predecessor', () => {
    expect(ministryScore(new Set(['BMB']), 'BMGF')).toBe(0)
    expect(ministryScore(new Set(['BMBWF']), 'BMDW')).toBe(0)
    expect(ministryScore(new Set(['BMG']), 'BMASGK')).toBe(0)
    expect(ministryScore(new Set(['BMGF']), 'BMG')).toBe(0.5)
    expect(ministryScore(new Set(['BMGFJ']), 'BMASGK')).toBe(0)
    expect(ministryScore(new Set(['BMUKK']), 'BMWF')).toBe(0)
  })
})
