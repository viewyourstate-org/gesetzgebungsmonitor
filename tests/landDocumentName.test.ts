/**
 * The name of a Landtag document (`LandDocumentName`), set where the
 * document is read: what each Land's reader calls its Vorlage, its report
 * and the text the Landtag passed, and that the comparison, „Zitieren" and
 * the rail print that name, however the step's `label` is worded.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { LandEnacted, LandLawDetail, LandProcedureStep, LandStage } from '../shared/types'
import { landTextCiteDe } from '../shared/utils/citations'
import { landLawStations, landStations } from '../app/utils/spine'

/* Nitro globals the module graph wraps its cached readers in; nothing here fetches. */
vi.stubGlobal('defineCachedFunction', <A extends unknown[], T>(fn: (...args: A) => T) => fn)
const { ooeLandtagOf, parseOoeDetail } = await import('../server/utils/laender/oberoesterreich')
const { salzburgLandtag } = await import('../server/utils/laender/texts/salzburgLandtag')
const { parseTirolRecord, tirolRecordUrl } = await import('../server/utils/laender/tirol')
const { ktnChainOf } = await import('../server/utils/laender/kaernten')
const { vbgProcedure } = await import('../server/utils/laender/vbgVorhaben')
const { risLawRecord } = await import('../server/utils/laender/landLaws')
const { lawAsDraftDetail } = await import('../server/utils/laender/landLawsService')
const { textSources } = await import('../server/utils/laender/texts/stations')

const fixture = (name: string) => readFileSync(new URL(`./fixtures/laender/${name}`, import.meta.url), 'utf8')
const nameOf = (steps: readonly LandProcedureStep[] | null, station: LandStage['station']) => steps?.find((s) => s.station === station)?.documentName

describe('what a Land\'s reader calls its Landtag documents', () => {
  it('Oberösterreich: by the Beilage, without what happened to it', () => {
    const d = parseOoeDetail(fixture('ooe-detail-16121-2026-10-22.html'), 'https://www.land-oberoesterreich.gv.at/x')!
    expect(d.procedure.find((s) => s.station === 'rv')?.label).toBe('Einlangen Regierungsvorlage Beilage 1454/2026')
    expect(nameOf(d.procedure, 'rv')).toEqual({ label: 'Regierungsvorlage, Beilage 1454/2026', number: 'Beilage 1454/2026', citable: true })
    const step = (label: string) => ({ label, date: null, url: null })
    // The report's step is its name, in the record's words.
    expect(ooeLandtagOf([step('Ausschussbericht Beilage 1420/2026')])?.report?.documentName).toEqual({ label: 'Ausschussbericht Beilage 1420/2026', number: 'Beilage 1420/2026', citable: true })
    expect(ooeLandtagOf([step('Ausschussbericht')])?.report?.documentName).toEqual({ label: 'Ausschussbericht' })
  })

  it('Salzburg: by the Beilage with its session, which the number alone leaves out', async () => {
    const pdf = (nr: number) => `https://www.salzburg.gv.at/00201lpi/17Gesetzgebungsperiode/2Session/${nr}.pdf`
    const record = { nr: 'LGBl. Nr. 85/2024', datum: null, url: null, xmlUrl: null, annexes: [], beschluss: null, periode: '17.', session: '3', vorlageNr: '531', vorlageUrl: pdf(531), ausschussNr: null, ausschussUrl: null }
    expect(nameOf((await salzburgLandtag(record))!.procedure, 'rv')).toEqual({ label: 'Regierungsvorlage, Nr 531 der Beilagen (2. Session der 17. GP)', number: 'Nr 531 der Beilagen', citable: true })
    expect(nameOf((await salzburgLandtag({ ...record, vorlageNr: null }))!.procedure, 'rv')).toEqual({ label: 'Regierungsvorlage' })
  })

  it('Tirol: the Vorlage by its Geschäftszahl, the text passed by the document\'s own title', () => {
    const r = parseTirolRecord(fixture('tirol-landtag-2026-396-2026-10-23.html'), tirolRecordUrl('2026', '396'))
    expect(nameOf(r.procedure, 'rv')).toEqual({ label: 'Regierungsvorlage, GZ 396/2026', number: 'GZ 396/2026' })
    expect(nameOf(r.procedure, 'parlament')?.label).toMatch(/^Gesetz nach Beschlussfassung im Landtag am /)
  })

  it('Kärnten: the Vorlage alone, which the Landesregierung passes without a number', () => {
    const vorlage = { akt: '2275-2021', stueck: 40, date: '2021-09-01', sitting: '78. Regierungssitzung am 01.09.2021', title: 't', url: 'https://www.ktn.gv.at/40.pdf', documents: [] }
    const { procedure } = ktnChainOf({ akt: '2275-2021', stueck: 26, nextStueck: Infinity, title: 't' }, [vorlage], [], null)
    expect(procedure[0]!.label).toBe('Regierungsvorlage, beschlossen in der 78. Regierungssitzung am 01.09.2021')
    expect(nameOf(procedure, 'rv')).toEqual({ label: 'Regierungsvorlage' })
  })

  it('Vorarlberg: Vorlage and Gesetzesbeschluss by the number of the Beilage', () => {
    const project = { vorlage: { nr: '51/2026', text: 'https://vorarlberg.at/rv', bericht: null }, beschluss: { nr: '51/2026', url: 'https://vorarlberg.at/gb' } }
    const { procedure } = vbgProcedure({ project } as unknown as Parameters<typeof vbgProcedure>[0], null, null)
    expect(nameOf(procedure, 'rv')).toEqual({ label: 'Regierungsvorlage, Nr. 51/2026', number: 'Nr. 51/2026' })
    expect(nameOf(procedure, 'parlament')).toEqual({ label: 'Gesetzesbeschluss, Nr. 51/2026', number: 'Nr. 51/2026' })
  })

  it('from RIS\'s fields: a bare number as „Nr.", Steiermark\'s „EZ" as it stands, and the kind alone without one', () => {
    const law = (kind: 'vorlage' | 'antrag', number: string | null) =>
      risLawRecord({ route: { kind, number, url: null }, decidedAt: null, nr: 'LGBl. Nr. 1/2026', date: null, url: null }, null).procedure[0]!.documentName
    expect(law('vorlage', '1421')).toEqual({ label: 'Regierungsvorlage, Nr. 1421', number: 'Nr. 1421' })
    expect(law('vorlage', 'EZ 1409/1')).toEqual({ label: 'Regierungsvorlage, EZ 1409/1', number: 'EZ 1409/1' })
    expect(law('antrag', '80')).toEqual({ label: 'Initiativantrag, Nr. 80', number: 'Nr. 80' })
    expect(law('vorlage', null)).toEqual({ label: 'Regierungsvorlage' })
  })
})

describe('where the name is printed', () => {
  const documentName = { label: 'Regierungsvorlage, Beilage 980/2024', number: 'Beilage 980/2024', citable: true } as const
  const url = 'https://www.land-oberoesterreich.gv.at/x.pdf'
  // A label no pattern would find a number in: the name does not come from it.
  const reworded: LandProcedureStep = { date: null, label: 'Von der Landesregierung eingebracht', documentName, url, station: 'rv' }
  const detailOf = (procedure: LandProcedureStep[]) => ({ draft: { documents: [], stage: null }, procedure, landtag: null }) as unknown as Parameters<typeof textSources>[1]

  it('the comparison and „Zitieren" print the name, whatever the step\'s label says', () => {
    const { rv } = textSources('ooe', detailOf([reworded]))
    expect(rv?.document).toEqual({ label: 'Regierungsvorlage, Beilage 980/2024', citable: true, url, publisher: 'Oö. Landtag' })
    expect(landTextCiteDe('rv', rv?.document, 'Entwurf')).toEqual({ cited: 'Regierungsvorlage, Beilage 980/2024', url })
    const { rv: uncited } = textSources('ooe', detailOf([{ ...reworded, documentName: { label: 'Regierungsvorlage, Nr. 547', number: 'Nr. 547' } }]))
    expect(landTextCiteDe('rv', uncited?.document, 'Entwurf')).toBeNull()
  })

  it('a law\'s comparison names its first text by the law\'s own record (`firstText`)', () => {
    const firstText = { station: 'antrag', documentName: { label: 'Initiativantrag, Nr 547 der Beilagen (4. Session der 17. GP)', number: 'Nr 547 der Beilagen', citable: true }, url: 'https://www.salzburg.gv.at/547.pdf' } as const
    const law = { land: 'sbg', year: 2026, number: 1, nr: 'LGBl. Nr. 1/2026', title: 'Gesetz', date: '2026-01-01', url: null }
    const detail = lawAsDraftDetail({ law, procedure: [], landtag: null, comparisons: [], firstText } as unknown as LandLawDetail)
    expect(textSources('sbg', detail).antrag?.document).toEqual({ label: firstText.documentName.label, citable: true, url: firstText.url, publisher: 'Salzburger Landtag' })
  })

  it('the rail\'s undated Vorlage is known by its number', () => {
    const draft = { land: 'ooe', kind: 'gesetz', active: false, startedAt: null, deadline: null, stage: { station: 'rv', label: 'Regierungsvorlage', detail: null, date: null } } as const
    expect(landStations(draft, { steps: [reworded] }).find((s) => s.id === 'rv')?.facts).toEqual(['Beilage 980/2024'])
  })

  /* Burgenland's register numbers a Vorlage „Zahl 22 - 1992", RIS „1421" (27.12.2026). The rail of a draft whose
     Land names its Landesgesetzblatt tells the way from RIS (`LandEnacted`), the law's page from the Landtag's record. */
  it('the rail of an enacted draft keeps RIS\'s number, a law\'s page the Landtag\'s', () => {
    const register: LandProcedureStep[] = [{ date: '2024-05-08', label: 'Regierungsvorlage, Zahl 22 - 1992, eingebracht', documentName: { label: 'Regierungsvorlage, Zahl 22 - 1992', number: 'Zahl 22 - 1992' }, url: null, station: 'rv' }]
    const route = { kind: 'vorlage', number: '1421', url: null } as const
    const stage: LandStage = { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 39/2024', date: '2024-07-01', url: null }
    const enacted: LandEnacted = { from: 'ris', by: 'landtag', decidedAt: '2024-06-13', route }
    const draft = { land: 'bgld', kind: 'gesetz', active: false, startedAt: null, deadline: '2024-04-01', stage } as const
    expect(landStations(draft, { steps: register, enacted }).find((s) => s.id === 'rv')?.facts).toEqual(['Nr. 1421'])
    const law = { land: 'sbg', route, decidedAt: '2024-06-13', nr: 'LGBl. Nr. 39/2024', date: '2024-07-01', begutachtung: { kind: 'consulted', by: 'heading' }, registerCovers: false } as const
    expect(landLawStations(law, register).find((s) => s.id === 'rv')?.facts).toEqual(['Zahl 22 - 1992'])
    expect(landLawStations(law).find((s) => s.id === 'rv')?.facts).toEqual(['Nr. 1421'])
  })
})
