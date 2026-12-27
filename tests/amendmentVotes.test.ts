/**
 * How a committee and the plenary voted on the Abänderungsanträge to a bill
 * (27.12.2026): the committee's from its report
 * (`server/utils/parliament/committeeAmendments.ts`; the plenary's reader,
 * `findPlenaryAmendments`, in `detailJson.test.ts`) and the rows both make
 * (`app/utils/amendmentVotes.ts`). The records under `fixtures/vorlage/` are
 * Parliament's own, cut to the fields read, a mover's name replaced by „N. N.".
 */
import { describe, expect, it } from 'vitest'
import { committeeAmendmentsRow, plenaryAmendmentsRow, type AmendmentsRow } from '../app/utils/amendmentVotes'
import { committeeAmendmentsOf, committeeChangedTextOf } from '../server/utils/parliament/committeeAmendments'
import { findPlenaryAmendments } from '../server/utils/parliament/detailJson'
import severalUnnumbered from './fixtures/vorlage/XXVIII-I-100.json'
import numbered from './fixtures/vorlage/XXVIII-I-319.json'
import twoRefused from './fixtures/vorlage/XXVIII-I-91.json'
import type { PlenaryAmendment } from '../shared/types'

const text = (row: AmendmentsRow | null) => row?.lines.map((line) => line.map((p) => p.text).join(''))
const gaps = (row: AmendmentsRow | null) => row?.gaps.map((g) => `[${g.kind}] ${g.text}`)
const stage = (said: string) => ({ date: '04.05.2020', text: `Budgetausschuss: Abänderungsantrag ${said}` })
const UNREAD = 'Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.'

describe('the committee\'s votes on Abänderungsanträge', () => {
  it('are read with the motion\'s number and record where the stage carries them (319 d.B. XXVIII)', () => {
    const read = committeeAmendmentsOf(numbered.content.stages, [])
    expect(read).toEqual({
      motions: [{ adopted: false, motion: { label: '18/AAA', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/AAA/18' }, votes: [{ infavor: ['FPÖ', 'GRÜNE'], against: ['ÖVP', 'SPÖ', 'NEOS'] }] }],
      untold: false,
    })
    expect(text(committeeAmendmentsRow(read))).toEqual(['Abgelehnt: Abänderungsantrag 18/AAA. Für den Abänderungsantrag: FPÖ und GRÜNE. Gegen den Abänderungsantrag: ÖVP, SPÖ und NEOS.'])
    expect(gaps(committeeAmendmentsRow(read))).toEqual([])
  })

  // One adopted, four refused, none numbered: the one is „ein Abänderungsantrag", the four cannot be told apart.
  it('without a number belong to the only one of its outcome, and the page says where there are several (100 d.B. XXVIII)', () => {
    const read = committeeAmendmentsOf(severalUnnumbered.content.stages, [])
    expect(read).toEqual({ motions: [{ adopted: true, motion: null, votes: [{ infavor: ['ÖVP', 'SPÖ', 'NEOS'], against: ['FPÖ', 'GRÜNE'] }] }], untold: true })
    expect(text(committeeAmendmentsRow(read))).toEqual(['Angenommen: ein Abänderungsantrag. ÖVP, SPÖ und NEOS dafür, FPÖ und GRÜNE dagegen.'])
    expect(gaps(committeeAmendmentsRow(read))).toEqual(['[unreadable] zu welchem Abänderungsantrag weitere Abstimmungen im Ausschuss gehören. Im Verlauf des Berichts stehen sie ohne Nummer.'])
  })

  // 350 d.B. XXVIII: a numbered one and an unnumbered one with the same vote, perhaps the same motion twice.
  it('an unnumbered one beside a numbered one of its outcome is not shown', () => {
    const read = committeeAmendmentsOf([
      { text: 'Ausschuss für Arbeit und Soziales: Abänderungsantrag der Abgeordneten N. N., Kolleginnen und Kollegen (<a href="/gegenstand/XXVIII/AAA/28">28/AAA</a>)<br><b>angenommen</b><br>Dafür: ÖVP, SPÖ, NEOS, GRÜNE, dagegen: FPÖ' },
      stage('<b>angenommen</b><br>Dafür: ÖVP, SPÖ, NEOS, GRÜNE, dagegen: FPÖ'),
    ], [])
    expect(read?.motions.map((m) => m.motion?.label)).toEqual(['28/AAA'])
    expect(read?.untold).toBe(true)
  })

  it('name each result of a vote in parts (112 d.B. XXVII)', () => {
    const read = committeeAmendmentsOf([stage('angenommen<br>wechselnde Mehrheiten (dafür: V, G, dagegen: S, F, N bzw. einstimmig)')], [])
    expect(text(committeeAmendmentsRow(read))).toEqual(['Angenommen: ein Abänderungsantrag. Über Teile getrennt abgestimmt, mit diesen Ergebnissen: ÖVP und GRÜNE dafür, SPÖ, FPÖ und NEOS dagegen; einstimmig. Welches Ergebnis zu welchem Teil gehört, nennt das Parlament nicht.'])
  })

  describe('a refused one is held against the report\'s sentence', () => {
    const refused = stage('abgelehnt<br>Dafür: SPÖ, FPÖ, NEOS, dagegen: ÖVP, GRÜNE')
    const sentence = (end: string) => `Ein im Zuge der Debatte von den Abgeordneten N. N., Kolleginnen und Kollegen eingebrachter Abänderungsantrag fand ${end}.`

    it.each([
      ['102 d.B. XXVII', 'keine Mehrheit (für den Antrag: S, F, N, dagegen: V, G)'],
      ['„dafür" for „für den Antrag"', 'keine Mehrheit (dafür: S, F, N, dagegen: V, G)'],
      ['1112 d.B. XXVII', 'nicht die Zustimmung der Ausschussmehrheit (für den Antrag : S, F, N, dagegen: V, G)'],
    ])('which says the same (%s)', (_, end) => {
      expect(committeeAmendmentsOf([refused], [sentence(end)])?.motions[0]?.votes).toEqual([{ infavor: ['SPÖ', 'FPÖ', 'NEOS'], against: ['ÖVP', 'GRÜNE'] }])
    })

    // 112 d.B. XXVII: the stage has the sides turned round.
    it('which contradicts it: no vote, and why', () => {
      const read = committeeAmendmentsOf([refused], [sentence('keine Mehrheit (für den Antrag: V, G, dagegen: S, F, N)')])
      expect(read?.motions).toEqual([{ adopted: false, motion: null, votes: null, unread: 'contradiction' }])
      expect(text(committeeAmendmentsRow(read))).toEqual(['Abgelehnt: ein Abänderungsantrag.'])
      expect(gaps(committeeAmendmentsRow(read))).toEqual(['[unreadable] wie der Ausschuss über den abgelehnten Abänderungsantrag abgestimmt hat. Das Parlament nennt auf der Seite des Berichts ein anderes Ergebnis als im Text des Berichts.'])
    })

    it('which it cannot be matched to where there are more sentences than stages', () => {
      expect(committeeAmendmentsOf([refused], [sentence('keine Mehrheit (dafür: S, dagegen: V, G, F, N)'), sentence('keine Mehrheit (dafür: F, dagegen: V, G, S, N)')])?.motions[0]?.votes).toHaveLength(1)
    })
  })

  it.each([
    ['1312 d.B. XXVII', 'angenommen<br>mehrstimmig ((dafür: V, S, G, teilw. N, dagegen: F, teilw. N))', 'Angenommen', 'den angenommenen'],
    ['183 d.B. XXVII', 'angenommen<br>Dafür: ÖVP, GRÜNE, dagegen: SPÖ, FPÖ, NEOS (zum Text des Bundesfinanzgesetzes 2020)', 'Angenommen', 'den angenommenen'],
    ['1697 d.B. XXVII', 'angenommen', 'Angenommen', 'den angenommenen'],
    ['„einstimmig" beside a refusal', 'abgelehnt<br>einstimmig', 'Abgelehnt', 'den abgelehnten'],
  ])('are not read from another wording: %s', (_, said, outcome, which) => {
    const row = committeeAmendmentsRow(committeeAmendmentsOf([stage(said)], []))
    expect(text(row)).toEqual([`${outcome}: ein Abänderungsantrag.`])
    expect(gaps(row)).toEqual([`[unreadable] wie der Ausschuss über ${which} Abänderungsantrag abgestimmt hat. ${UNREAD}`])
  })

  it('make no row where the report states none (1917 d.B. XXVII names one without an outcome)', () => {
    expect(committeeAmendmentsOf([{ text: 'Abänderungsantrag enthält Verfassungsbestimmungen' }], [])).toBeNull()
    expect(committeeAmendmentsOf(null, [])).toBeNull()
    expect(committeeAmendmentsRow(null)).toBeNull()
  })
})

describe('whether the committee changed the text', () => {
  const motion = (what: string) => ({ text: `Budgetausschuss: Antrag auf ${what}<br>Dafür: ÖVP, dagegen: SPÖ` })
  it('is in the words of the report\'s motion', () => {
    expect(committeeChangedTextOf(severalUnnumbered.content.stages)).toBe(true)
    expect(committeeChangedTextOf(numbered.content.stages)).toBe(false)
    expect(committeeChangedTextOf([motion('Annahme des unveränderten Gesetzesvorschlags'), motion('Annahme des veränderten Gesetzesvorschlags - Verfassungsbestimmungen')])).toBe(true)
    // A treaty, a refusing report, no stage: not known.
    expect(committeeChangedTextOf([motion('Genehmigung des Abschlusses')])).toBeNull()
    expect(committeeChangedTextOf([motion('Kenntnisnahme eines ablehnenden Ausschussberichts')])).toBeNull()
    expect(committeeChangedTextOf(null)).toBeNull()
  })
})

describe('the plenary\'s row', () => {
  const session = { label: '35. Sitzung des Nationalrates', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/NRSITZ/35' }
  const motion = (nr: number, moverClubs?: string[] | null, vote: PlenaryAmendment['vote'] = { infavor: ['ÖVP', 'SPÖ', 'NEOS'], against: ['FPÖ', 'GRÜNE'] }): PlenaryAmendment =>
    ({ label: `AA-${nr}`, url: `https://www.parlament.gv.at/gegenstand/XXVIII/AA/${nr}`, moverClubs, vote })

  it('names each motion with its movers\' Klubs and its vote, the adopted first, and the session (91 d.B. XXVIII)', () => {
    const row = plenaryAmendmentsRow(findPlenaryAmendments(twoRefused.content.phase))
    expect(text(row)).toEqual([
      'Angenommen: Abänderungsantrag AA-15. ÖVP, SPÖ, NEOS und GRÜNE dafür, FPÖ dagegen.',
      'Abgelehnt: Abänderungsantrag AA-13. Für den Abänderungsantrag: GRÜNE. Gegen den Abänderungsantrag: FPÖ, ÖVP, SPÖ und NEOS.',
      'Abgelehnt: Abänderungsantrag AA-14. Für den Abänderungsantrag: GRÜNE. Gegen den Abänderungsantrag: FPÖ, ÖVP, SPÖ und NEOS.',
      'Abgestimmt in der 27. Sitzung des Nationalrates.',
    ])
    expect(row?.lines.flat().filter((p) => p.href).map((p) => p.text)).toEqual(['AA-15', 'AA-13', 'AA-14', '27. Sitzung des Nationalrates'])
    expect(row?.gaps).toEqual([])
  })

  it('names a motion without Klubs where they could not be named', () => {
    expect(text(plenaryAmendmentsRow({ session, amendments: [motion(19, ['ÖVP', 'SPÖ', 'NEOS']), motion(21, null)], refused: [motion(20, ['GRÜNE'], { infavor: ['GRÜNE'], against: ['ÖVP'] })] }))).toEqual([
      'Angenommen: Abänderungsantrag AA-19 von ÖVP, SPÖ und NEOS. ÖVP, SPÖ und NEOS dafür, FPÖ und GRÜNE dagegen.',
      'Angenommen: Abänderungsantrag AA-21. ÖVP, SPÖ und NEOS dafür, FPÖ und GRÜNE dagegen.',
      'Abgelehnt: Abänderungsantrag AA-20 von GRÜNE. Für den Abänderungsantrag: GRÜNE. Gegen den Abänderungsantrag: ÖVP.',
      'Abgestimmt in der 35. Sitzung des Nationalrates.',
    ])
  })

  it('begins its sentence with a capital where nobody was against', () => {
    expect(text(plenaryAmendmentsRow({ session: null, amendments: [motion(19, ['ÖVP'], { infavor: ['ÖVP', 'SPÖ'], against: [] })], refused: [] }))).toEqual(['Angenommen: Abänderungsantrag AA-19 von ÖVP. Alle Klubs dafür.'])
  })

  it('says once which votes were not read', () => {
    const row = plenaryAmendmentsRow({ session: null, amendments: [motion(5, ['ÖVP'], null)], refused: [motion(6, null, null)] })
    expect(text(row)).toEqual(['Angenommen: Abänderungsantrag AA-5 von ÖVP.', 'Abgelehnt: Abänderungsantrag AA-6.'])
    expect(gaps(row)).toEqual(['[unreadable] wie der Nationalrat über AA-5 und AA-6 abgestimmt hat. Im Verlauf des Parlaments steht es nicht in einer Form, die der Monitor liest.'])
  })

  it('is missing where none was voted on', () => {
    expect(plenaryAmendmentsRow({ session, amendments: [], refused: [] })).toBeNull()
    expect(plenaryAmendmentsRow(null)).toBeNull()
  })
})
