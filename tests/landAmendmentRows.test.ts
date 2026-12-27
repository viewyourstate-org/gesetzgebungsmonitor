import { describe, expect, it } from 'vitest'
import type { LandAmendment } from '../shared/types'
import { landAmendmentsRow } from '../app/utils/landAmendmentRows'
import { amendedPlacesDe } from '../shared/utils/landAmendments'

const motion = (of: Partial<LandAmendment>): LandAmendment => ({ where: 'ausschuss', mover: null, outcome: 'adopted', vote: { einstimmig: true }, voteText: null, places: [{ artikel: null, law: null, units: ['§ 4'] }], ...of })
/** The row with its bound spaces plain, as the expectations below are written. */
const rowOf = (amendments: LandAmendment[] | undefined, where: LandAmendment['where']) => {
  const row = landAmendmentsRow(amendments, where)
  const plain = (text: string) => text.replace(/\u00a0/g, ' ')
  return row && { ...row, lines: row.lines.map(plain), gaps: row.gaps.map((g) => ({ ...g, text: plain(g.text) })) }
}
const at = (artikel: string | null, law: string | null, ...units: string[]) => [{ artikel, law, units }]

describe('a Land\'s motions to change the text, one line each', () => {
  it('says of three on one law what each was about, the adopted one first', () => {
    const refused = { outcome: 'refused' as const, vote: { infavor: ['KPÖ PLUS', 'GRÜNE'], against: ['ÖVP', 'FPÖ', 'SPÖ'] } }
    expect(rowOf([
      motion({ ...refused, places: at('4', 'Bautechnikgesetz', '§ 31') }),
      motion({ ...refused, mover: 'GRÜNE', places: at('1', 'Raumordnungsgesetz 2009', '§ 50') }),
      motion({ places: at('1', null, '§ 21', '§ 88') }),
      motion({ where: 'landtag' }),
    ], 'ausschuss')).toEqual({
      key: 'abaenderungsantraege-ausschuss',
      title: 'Abänderungsanträge im Ausschuss',
      lines: [
        'Angenommen: Abänderungsantrag zu den §§ 21 und 88 in Artikel 1. Einstimmig.',
        'Abgelehnt: Abänderungsantrag zu § 31 in Artikel 4 (Bautechnikgesetz). Für den Abänderungsantrag: KPÖ PLUS und GRÜNE. Gegen den Abänderungsantrag: ÖVP, FPÖ und SPÖ.',
        'Abgelehnt: Abänderungsantrag der GRÜNEN zu § 50 in Artikel 1 (Raumordnungsgesetz 2009). Für den Abänderungsantrag: KPÖ PLUS und GRÜNE. Gegen den Abänderungsantrag: ÖVP, FPÖ und SPÖ.',
      ],
      gaps: [],
    })
  })

  it('names what was voted on, where that was the changed text', () => {
    const line = (of: Partial<LandAmendment>) => rowOf([motion({ votedAsAmended: true, ...of })], 'ausschuss')!.lines[0]
    expect(line({ vote: { infavor: ['ÖVP', 'FPÖ'], against: ['SPÖ'] } })).toBe('Angenommen: Abänderungsantrag zu § 4. Abgestimmt über den geänderten Text: ÖVP und FPÖ dafür, SPÖ dagegen.')
    expect(line({ vote: null, voteText: 'Mehrheitlich' })).toBe('Angenommen: Abänderungsantrag zu § 4. Abgestimmt über den geänderten Text: mehrheitlich.')
  })

  it('says what is not known of a motion, once per row', () => {
    const open = { outcome: null, vote: null }
    const row = (...of: Partial<LandAmendment>[]) => rowOf(of.map(motion), 'ausschuss')!
    expect(row(open)).toMatchObject({
      lines: ['Eingebracht: Abänderungsantrag zu § 4.'],
      gaps: [{ kind: 'unreadable', text: 'wie der Ausschuss über den Abänderungsantrag abgestimmt hat. Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.' }],
    })
    expect(row({ places: [] }).gaps.map((g) => g.text)).toEqual(['was der Abänderungsantrag ändern sollte. Im Bericht des Ausschusses fand der Monitor keinen Paragraphen dazu.'])
    expect(row({ ...open, mover: 'SPÖ' }, { ...open, places: [] }).gaps.map((g) => g.text)).toEqual([
      'wie der Ausschuss über den Abänderungsantrag der SPÖ zu § 4 abgestimmt hat. Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.',
      'was ein weiterer Abänderungsantrag ändern sollte und wie der Ausschuss darüber abgestimmt hat. Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.',
    ])
    // A withdrawn one was never voted on.
    expect(row({ outcome: 'withdrawn', vote: null })).toMatchObject({ lines: ['Zurückgezogen: Abänderungsantrag zu § 4.'], gaps: [] })
  })

  it('keeps a number on the line of its §', () => {
    expect(landAmendmentsRow([motion({ places: at('1', null, '§ 21', '§ 88') })], 'ausschuss')!.lines[0]).toContain('zu den §§\u00a021 und 88 in Artikel\u00a01.')
  })

  it('is no row where the report records none there', () => {
    expect(rowOf(undefined, 'ausschuss')).toBeNull()
    expect(rowOf([motion({})], 'landtag')).toBeNull()
  })

  it('names places across a package', () => {
    expect(amendedPlacesDe([...at('I', null, '§ 26'), ...at('II', null, '§ 27', '§ 113')])).toBe('§ 26 in Artikel I sowie den §§ 27 und 113 in Artikel II')
    expect(amendedPlacesDe(at(null, null, '§ 178', 'Anlage 3'))).toBe('§ 178 sowie Anlage 3')
    expect(amendedPlacesDe(at('III', null))).toBe('Artikel III')
    expect(amendedPlacesDe([])).toBeNull()
  })
})
