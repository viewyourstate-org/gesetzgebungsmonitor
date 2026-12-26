import { describe, expect, it, vi } from 'vitest'
import { landDraftUnits } from '../server/utils/laender/landLawDiff'
import type { LandTextStation } from '../shared/types'
import { unitDesignation, unitMovedFrom } from '../shared/utils/unitName'
import { nitroCachedFunction } from './helpers/nitroCache'

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.stubGlobal('DERIVED_CACHE', 'derived')
const { compareReadTexts } = await import('../server/utils/laender/landLawDiffService')

/* What one text says in one instruction and the other in two (27.12.2026),
   each case after a Verordnung or Gesetz of Burgenland. */
const read = (lines: string[]) => {
  const pages = [['Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', ...lines].join('\n')]
  return { units: landDraftUnits(pages)!, pages, text: pages.join('\n') } as never
}
const document = { label: 'Text', url: 'https://example.org/x.pdf' } as never
const compared = (before: string[], after: string[], to: LandTextStation = 'lgbl') =>
  compareReadTexts('entwurf', to, [read(before), read(after)], [document, document]).units
const marks = (u: ReturnType<typeof compared>[number]) => (u.segments ?? []).filter((s) => s.type !== 'equal').map((s) => `${s.type === 'removed' ? '-' : '+'}${s.text.trim()}`)

const FLAECHE = '(2) Die Fläche des Europaschutzgebietes wurde über Koordinaten erstellt und ist im Koordinatenverzeichnis ausgewiesen.'
const PLAN = '(3) In Anlage 2 erfolgt in einem Übersichtsplan die deklarative Darstellung der Ausdehnungsfläche des Europaschutzgebietes.'

describe('one instruction in one text, two in the other', () => {
  it('stands as one, though the Landesgesetzblatt made two of it (LGBl. Nr. 32/2025)', () => {
    const units = compared(
      ['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`, '2. § 2 entfällt.'],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 1 wird folgender Abs. 3 angefügt:', `„${PLAN}“`, '3. § 2 entfällt.'],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1', 'Z 1 und Z 2', 'changed'], ['Z 2', 'Z 3', 'unchanged']])
    // The Absatz both texts hold is marked as neither gone nor new.
    expect(marks(units[0]!).join(' ')).not.toContain('Übersichtsplan')
    expect(units[0]!.toText).toContain('Dem § 1 wird folgender Abs. 3 angefügt')
  })

  it('stands as one, though the Landesgesetzblatt made one of two (LGBl. Nr. 58/2015, §§ 11b and 11c)', () => {
    const b = '(1) Personen, die in Ausbildungseinrichtungen ausgebildet werden, haben für jeden Standort einen Vertrauensrat zu wählen. Der Vertrauensrat hat die wirtschaftlichen, sozialen und kulturellen Interessen der Auszubildenden wahrzunehmen.'
    const c = '(1) Die Zeit der Teilnahme an internationalen Ausbildungsprogrammen ist bis zu vier Monaten pro Lehrjahr auf die Lehrzeit anzurechnen.'
    const units = compared(
      ['1. Nach § 11a wird folgender § 11b eingefügt:', '„§ 11b', 'Vertrauensrat', `${b}“`, '2. Nach § 11b wird folgender § 11c eingefügt:', '„§ 11c', 'Teilnahme', `${c}“`],
      ['1. Nach § 11a werden folgende §§ 11b und 11c eingefügt:', '„§ 11b', 'Vertrauensrat', b, '§ 11c', 'Teilnahme', `${c}“`],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1 und Z 2', 'Z 1', 'changed']])
    expect(marks(units[0]!).join(' ')).not.toContain('Lehrjahr')
  })

  it('leaves an instruction new whose words the other text does not hold, or holds at another §', () => {
    const other = '(3) Die Landesregierung kann durch Verordnung nähere Bestimmungen über die Betreuung des Gebietes erlassen und Ausnahmen vorsehen.'
    expect(compared(['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 1 wird folgender Abs. 3 angefügt:', `„${other}“`]).map((u) => u.change)).toEqual(['changed', 'inserted'])
    expect(compared(['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 9 wird folgender Abs. 3 angefügt:', `„${PLAN}“`]).map((u) => u.change)).toEqual(['changed', 'inserted'])
  })

  it('keeps the two apart towards the Vorlage, whose Begründung is joined to each by its number', () => {
    expect(compared(['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 1 wird folgender Abs. 3 angefügt:', `„${PLAN}“`], 'rv').map((u) => u.change)).toEqual(['changed', 'inserted'])
  })
})
