/**
 * The sections after a Land's Begutachtung and the rail's links into them
 * (`app/utils/landStationView.ts`), on the draft's page and the law's page
 * alike: a row of the rail links into a section of its own name, never
 * into another station's section, and a station the rail marks reached has
 * its section, with a gap sentence where the record gives nothing for it.
 */
import { describe, expect, it } from 'vitest'
import type { LandConsultation, LandEnacted, LandLaw, LandProcedureStep, LandStage } from '../shared/types'
import { landStationAnchors, landStationView } from '../app/utils/landStationView'
import { landFirstTextToLgbl, landLawStations, landStations, landStatusDe } from '../app/utils/spine'
import { landRouteNumberDe } from '../shared/utils/laender'

const rv: LandProcedureStep = { date: '2026-04-22', label: 'Regierungsvorlage, GZ 135/2026, eingebracht', documentName: { label: 'Regierungsvorlage, GZ 135/2026', number: 'GZ 135/2026' }, url: 'https://example.org/rv.pdf', station: 'rv' }
const committee: LandProcedureStep = { date: '2026-05-06', label: 'Sitzung des Ausschusses', url: null }
const plenary: LandProcedureStep = { date: '2026-05-20', label: 'Annahme im Landtag', url: null, station: 'parlament' }
const lgblStep: LandProcedureStep = { date: '2026-05-22', label: 'Kundmachung im Landesgesetzblatt LGBl. Nr. 39/2026', url: 'https://example.org/lgbl', station: 'bgbl' }
const kundgemacht: LandStage = { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 39/2026', date: '2026-05-22', url: 'https://example.org/lgbl' }

function draft(stage: LandConsultation['stage']): Pick<LandConsultation, 'land' | 'kind' | 'active' | 'startedAt' | 'deadline' | 'stage' | 'lgblSearch' | 'lgblRefuted' | 'fristUnknown'> {
  return { land: 't', kind: 'gesetz', active: false, startedAt: '2026-01-10', deadline: '2026-02-20', stage }
}

const DRAFT_CASES: { name: string; procedure: LandProcedureStep[] | null; stage: LandConsultation['stage']; enacted?: LandEnacted; wayUnread?: true }[] = [
  { name: 'the whole record (Tirol)', procedure: [rv, committee, plenary, lgblStep], stage: kundgemacht },
  { name: 'a Vorlage alone', procedure: [rv], stage: { station: 'rv', label: 'Regierungsvorlage', detail: null, date: '2026-04-22' } },
  { name: 'a Beschluss in a record without its entry step (Oberösterreich)', procedure: [committee, { ...plenary, label: 'Antrag angenommen - einstimmig' }], stage: { station: 'parlament', label: 'Im Landtag beschlossen', detail: 'einstimmig', date: '2026-05-20' } },
  { name: 'a record without a Vorlage step (Tirol, not filed as one)', procedure: [committee, plenary, lgblStep], stage: kundgemacht },
  { name: 'a record with only the Vorlage and the Kundmachung', procedure: [rv, lgblStep], stage: kundgemacht },
  { name: 'a Kundmachung whose number the record does not give (Oberösterreich)', procedure: [rv, committee, plenary, { ...lgblStep, label: 'Kundmachung im Landesgesetzblatt' }], stage: { ...kundgemacht, detail: null, url: null } },
  { name: 'a Kundmachung the title search found', procedure: [lgblStep], stage: { ...kundgemacht, via: 'suche' }, enacted: { from: 'ris', by: 'landtag', decidedAt: null, route: null } },
  { name: 'the same, while RIS does not answer for its way', procedure: null, stage: { ...kundgemacht, via: 'suche' }, wayUnread: true },
  { name: 'the same, and RIS names its Vorlage', procedure: [rv, plenary, lgblStep], stage: { ...kundgemacht, via: 'suche' }, enacted: { from: 'ris', by: 'landtag', decidedAt: '2026-05-20', route: { kind: 'vorlage', number: '1', url: null } } },
  { name: 'a search find beside a Vorlage of the Landtag\'s register (Steiermark)', procedure: [rv, lgblStep], stage: { ...kundgemacht, via: 'suche' } },
  { name: 'a search find RIS links to the Vorlage (Salzburg)', procedure: [rv, plenary, lgblStep], stage: { ...kundgemacht, via: 'suche', certainBy: 'vorlage' } },
  { name: 'nothing after the Begutachtung', procedure: null, stage: null },
  { name: 'a stage that could not be told', procedure: null, stage: 'unknown' },
]

describe('a Land draft page', () => {
  it.each(DRAFT_CASES)('links a reached station into its own section: $name', ({ procedure, stage, enacted, wayUnread }) => {
    const view = landStationView({ procedure, stage, enacted, wayUnread })
    const anchors = landStationAnchors(view)
    for (const s of landStations(draft(stage), { steps: procedure, enacted })) {
      const reached = s.state === 'done' || s.state === 'current'
      if (s.id === 'rv') expect(!!anchors.rv, 'Regierungsvorlage').toBe(reached && s.state === 'done')
      if (s.id === 'parlament' && s.state === 'done') expect(anchors.parlament, 'Landtag').toBe('#landtag')
      if (s.id === 'bgbl' && s.state === 'done') expect(anchors.bgbl, 'Landesgesetzblatt').toBe('#landesgesetzblatt')
    }
    expect(anchors.rv ?? '#regierungsvorlage').toBe('#regierungsvorlage')
    expect(anchors.parlament ?? '#landtag').toBe('#landtag')
  })

  it('gives a Vorlage the rail marks reached but the record does not list a section that says so', () => {
    const view = landStationView({ procedure: [committee, plenary, lgblStep], stage: kundgemacht })
    expect(view.rv).toEqual({ step: null })
  })

  it('gives a draft nobody can place the chapters its page has steps for, and „Im Landesgesetzblatt" for the reason', () => {
    const view = landStationView({ procedure: [rv, plenary], stage: 'unknown', stageGap: 'noLaw', recordFrom: 'project' })
    expect(view).toMatchObject({ rv: { step: rv }, landtag: true, landtagDecided: false, lgbl: { kundmachung: null, date: null, gap: 'noLaw' } })
    expect(landStationAnchors(view).bgbl).toBe('#landesgesetzblatt')
    // A source that failed is said on the rail alone.
    expect(landStationView({ procedure: null, stage: 'unknown' }).lgbl).toBeNull()
  })

  it('folds the whole record under „Im Landtag", the Vorlage and the Kundmachung with it', () => {
    const view = landStationView({ procedure: [rv, committee, plenary, lgblStep], stage: kundgemacht })
    expect(view.record).toHaveLength(4)
    expect(view.landtag).toBe(true)
  })

  it('gives the Landtag a section where a Kundmachung proves its Beschluss and the record lists no step of it', () => {
    const view = landStationView({ procedure: [rv, lgblStep], stage: kundgemacht })
    expect(view).toMatchObject({ landtag: true, landtagDecided: true })
  })

  it('has no Landtag section while only the Vorlage is in', () => {
    expect(landStationView({ procedure: [rv], stage: { station: 'rv', label: 'Regierungsvorlage', detail: null, date: '2026-04-22' } })).toMatchObject({ landtag: false, landtagDecided: false })
  })

  it('links the station where the monitor\'s join stopped into the chapter that says why (Steiermark)', () => {
    const view = landStationView({ procedure: [rv], stage: { station: 'rv', label: 'Regierungsvorlage', detail: null, date: '2026-04-22', joined: true } })
    expect(landStationAnchors(view)).toEqual({ rv: '#regierungsvorlage' })
    expect(landStationAnchors(view, { station: 'parlament' })).toEqual({ rv: '#regierungsvorlage', parlament: '#landtag' })
    // No Vorlage found: the rail then has no such row, and the link waits for one.
    expect(landStationAnchors(landStationView({ procedure: null, stage: null }), { station: 'rv' })).toEqual({ rv: '#regierungsvorlage' })
  })

  it('gives a Kundmachung without its number a section that says so, with its day', () => {
    const view = landStationView({ procedure: [rv, plenary, lgblStep], stage: { ...kundgemacht, detail: null, url: null } })
    expect(view.lgbl).toEqual({ kundmachung: null, date: '2026-05-22' })
  })
})

const law = (route: LandLaw['route']): Pick<LandLaw, 'land' | 'route' | 'decidedAt' | 'nr' | 'date' | 'begutachtung' | 'registerCovers'> => ({
  land: 'sbg', route, decidedAt: '2017-10-04', nr: 'LGBl. Nr. 96/2017', date: '2017-10-25', begutachtung: { kind: 'consulted', by: 'heading' }, registerCovers: false,
})
const lawStage: LandStage = { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 96/2017', date: '2017-10-25', url: 'https://example.org/lgbl' }

describe('a Land law page', () => {
  it('gives the Vorlage its own section, as the draft page does (Salzburg, LGBl. Nr. 96/2017)', () => {
    const procedure: LandProcedureStep[] = [
      { date: null, label: 'Regierungsvorlage, Nr 36 der Beilagen (6. Session der 15. GP)', documentName: { label: 'Regierungsvorlage, Nr 36 der Beilagen (6. Session der 15. GP)', number: 'Nr 36 der Beilagen', citable: true }, url: 'https://example.org/036.pdf', station: 'rv' },
      { date: '2017-10-04', label: 'Ausschussbericht, Nr 59 der Beilagen (6. Session der 15. GP)', url: 'https://example.org/059.pdf' },
      { date: '2017-10-04', label: 'Beschluss des Salzburger Landtages, mehrstimmig', url: null, station: 'parlament' },
      { date: '2017-10-25', label: 'Kundmachung, LGBl. Nr. 96/2017', url: 'https://example.org/lgbl', station: 'bgbl' },
    ]
    const view = landStationView({ procedure, stage: lawStage, page: 'law', recordFrom: 'landtag' })
    expect(landStationAnchors(view)).toEqual({ rv: '#regierungsvorlage', parlament: '#landtag', bgbl: '#landesgesetzblatt' })
    expect(view.record).toHaveLength(4)
    const rail = landLawStations(law({ kind: 'vorlage', number: '36', url: 'https://example.org/036.pdf' }), procedure)
    // The Landtag's number for the Vorlage, not RIS's.
    expect(rail.find((s) => s.id === 'rv')?.facts).toEqual(['Nr 36 der Beilagen'])
  })

  it('keeps an Initiativantrag under „Im Landtag": no section of its own, so its row does not link', () => {
    const procedure: LandProcedureStep[] = [
      { date: null, label: 'Initiativantrag, Nr. 547', documentName: { label: 'Initiativantrag, Nr. 547', number: 'Nr. 547' }, url: null, kind: 'antrag' },
      { date: '2017-10-25', label: 'Kundmachung, LGBl. Nr. 96/2017', url: 'https://example.org/lgbl', station: 'bgbl' },
    ]
    const view = landStationView({ procedure, stage: lawStage, page: 'law', recordFrom: 'ris' })
    expect(landStationAnchors(view)).toEqual({ parlament: '#landtag', bgbl: '#landesgesetzblatt' })
  })

  it('has „Im Landtag" where RIS names no step of the Landtag, and folds no record built from RIS', () => {
    const procedure: LandProcedureStep[] = [{ date: '2017-10-25', label: 'Kundmachung, LGBl. Nr. 96/2017', url: 'https://example.org/lgbl', station: 'bgbl' }]
    const view = landStationView({ procedure, stage: lawStage, page: 'law', recordFrom: 'ris' })
    expect(view.landtag).toBe(true)
    expect(view.record).toEqual([])
    expect(view.rv).toBeNull()
  })
})

describe('what the rail and the sections share', () => {
  it('cites a route number as the rail does: „EZ" as it stands, a bare number as „Nr."', () => {
    expect(landRouteNumberDe('EZ 1409/1')).toBe('EZ 1409/1')
    expect(landRouteNumberDe('36')).toBe('Nr. 36')
  })

  it('finds the first text compared with the Kundmachung: the Vorlage, or a law\'s Initiativantrag', () => {
    expect(landFirstTextToLgbl([['entwurf', 'rv'], ['rv', 'lgbl']])).toBe('rv')
    expect(landFirstTextToLgbl([['vorher', 'nachher'], ['antrag', 'lgbl']])).toBe('antrag')
    expect(landFirstTextToLgbl([['entwurf', 'lgbl']])).toBeNull()
  })

  it('carries the page and the record\'s source, so the sections never read them from a second prop', () => {
    expect(landStationView({ procedure: null, stage: null })).toMatchObject({ page: 'draft', recordFrom: 'landtag' })
    expect(landStationView({ procedure: null, stage: lawStage, page: 'law', recordFrom: 'ris' })).toMatchObject({ page: 'law', recordFrom: 'ris' })
  })
})

describe('files that bundle Stellungnahmen (Steiermark, 14.12.2026)', () => {
  const d = { ...draft(undefined), active: false }
  const begutachtung = (statements: number | null, bundles: number) => landStations(d, { statementCount: statements, bundleCount: bundles })[1]!.facts
  it('are named beside the count, never added to it, and are no „keine"', () => {
    expect(begutachtung(1, 8)).toContain('1 Stellungnahme und 8 Sammeldateien veröffentlicht')
    expect(begutachtung(0, 1)).toContain('1 Sammeldatei veröffentlicht')
    expect(begutachtung(3, 0)).toContain('3 Stellungnahmen veröffentlicht')
    expect(begutachtung(0, 0)).toContain('keine Stellungnahmen veröffentlicht')
  })
})

describe('a draft without a Frist', () => {
  const base = { ...draft(undefined), active: false, deadline: null }
  it('where the Land publishes none (Tirol): in Begutachtung, the step current', () => {
    const d = { ...base, fristUnknown: 'notPublished' as const }
    expect(landStatusDe({ ...d, kind: 'verordnung' })).toBe('In Begutachtung, Frist unbekannt')
    expect(landStations(d)[1]).toMatchObject({ id: 'begutachtung', state: 'current' })
  })
  it('where the Land publishes one the monitor cannot read (Steiermark): no claim that it runs', () => {
    const d = { ...base, fristUnknown: 'outOfScope' as const }
    expect(landStatusDe({ ...d, kind: 'gesetz' })).toBe('Frist unbekannt')
    expect(landStations(d)[1]).toMatchObject({ id: 'begutachtung', state: 'done', facts: expect.arrayContaining(['Frist unbekannt']) })
  })
  it('has „noch keine" Stellungnahmen, as the list further down the page: the Begutachtung may still run', () => {
    for (const fristUnknown of ['notPublished', 'outOfScope'] as const) {
      expect(landStations({ ...base, fristUnknown }, { statementCount: 0 })[1]!.facts).toEqual(['Frist unbekannt', 'noch keine Stellungnahmen veröffentlicht'])
    }
  })
})
