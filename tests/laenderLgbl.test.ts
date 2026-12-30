import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { LandConsultation } from '../shared/types'
import type { LgblLawMeta } from '../server/utils/laender/landLaws'
import { type LgblEntry, lgblWords, matchLgbl, namesOtherYear, shortTitled, textDecisionDate } from '../server/utils/laender/lgblSearch'

const TODAY = '2026-10-22'

const draft = (o: Partial<LandConsultation>): LandConsultation => ({
  id: 'sbg-1',
  land: 'sbg',
  kind: 'gesetz',
  title: '',
  startedAt: '2025-01-10',
  deadline: null,
  url: 'https://service.salzburg.gv.at/pub/get/1',
  documents: [],
  active: false,
  ...o,
})
const lgbl = (o: Partial<LgblEntry>): LgblEntry => ({ nr: 'LGBl. Nr. 1/2025', typ: 'Landesgesetz', titel: '', datum: '2025-03-01', url: null, ...o })
/* The index as RIS holds it: it begins in 2015, so a miss after that is a
   miss and not „vor RIS". */
const FIRST_IN_RIS = lgbl({ nr: 'LGBl. Nr. 1/2015', typ: 'Sonstiges', titel: 'Kundmachung', datum: '2015-01-09' })
const match = (drafts: LandConsultation[], entries: LgblEntry[]) => matchLgbl(drafts, [FIRST_IN_RIS, ...entries], TODAY)
/** A law's RIS fields, of which the date rule reads the Beschluss only. */
const passed = (beschluss: string): LgblLawMeta => ({
  kurztitel: null, beschluss, periode: null, vorlage: null, vorlageUrl: null, antrag: null, antragUrl: null,
  ausschuss: null, ausschussUrl: null, materialien: null, materialienUrl: null,
})

describe('matchLgbl — the oracle', () => {
  /* The 83 Oberösterreich Gesetze whose Landtag record names the LGBl,
     matched blind. Measured on 22.10.2026: 77 right, 2 wrong, 4 not found
     — and the same through this module.
     The two wrong are one class — the same law amended twice inside the
     window — and the test holds the line there, not at zero. Each law
     carries RIS's BeschlussDatum (294 of 300), so the date rule runs. */
  const oracle = JSON.parse(readFileSync(new URL('./fixtures/laender/lgbl-oracle-ooe-2026-10-22.json', import.meta.url), 'utf8')) as {
    drafts: { id: string; kind: 'gesetz'; title: string; startedAt: string | null; deadline: string | null; lgbl: string }[]
    lgbl: (Omit<LgblEntry, 'url' | 'meta'> & { beschluss?: string })[]
  }
  const entries: LgblEntry[] = oracle.lgbl.map(({ beschluss, ...e }) => ({ ...e, url: null, ...(beschluss ? { meta: passed(beschluss) } : {}) }))

  it('finds 77 of 83 and is wrong at most twice', () => {
    const drafts = oracle.drafts.map((d) => draft({ id: d.id, land: 'ooe', kind: d.kind, title: d.title, startedAt: d.startedAt, deadline: d.deadline }))
    const results = matchLgbl(drafts, entries, TODAY)
    let right = 0
    let wrong = 0
    for (const d of oracle.drafts) {
      const r = results.get(d.id)
      if (r?.state !== 'gefunden') continue
      if (r.stage.detail === d.lgbl) right++
      else wrong++
    }
    expect(right).toBeGreaterThanOrEqual(77)
    expect(wrong).toBeLessThanOrEqual(2)
  })

  it('knows no right law passed on or before its draft’s Frist: the date rule stands on it', () => {
    // 83 of 83, the nearest 13 days after (ooe-2022-16023, LGBl. Nr. 88/2022).
    const decided = new Map(oracle.lgbl.map((e) => [e.nr, e.beschluss]))
    const margins = oracle.drafts.map((d) => (Date.parse(decided.get(d.lgbl)!) - Date.parse(d.deadline!)) / 86_400_000)
    expect(margins).toHaveLength(83)
    expect(Math.min(...margins)).toBe(13)
  })
})

describe('matchLgbl — the rule', () => {
  it('compares the distinctive words, not the template', () => {
    expect([...lgblWords('Gesetz vom 3. Juli 2019, mit dem das Salzburger Landwirtschaftskammergesetz 2000 geändert wird')])
      .toEqual(['landwirtschaftskammergesetz'])
    const r = match(
      [draft({ title: 'Gesetz, mit dem das Salzburger Wettunternehmergesetz – S.WuG geändert wird' })],
      [lgbl({ titel: 'Gesetz vom 3. Juli 2019, mit dem das Salzburger Landwirtschaftskammergesetz 2000 geändert wird' })],
    )
    expect(r.get('sbg-1')).toEqual({ state: 'nicht-gefunden' })
  })

  it('finds the Kundmachung and links it, marked as our finding', () => {
    const r = match(
      [draft({ title: 'Gesetz, mit dem das Fiakergesetz geändert wird' })],
      [lgbl({ nr: 'LGBl. Nr. 42/2026', titel: 'Gesetz vom 29. April 2026, mit dem das Fiakergesetz geändert wird', datum: '2026-05-13', url: 'https://www.ris.bka.gv.at/eli/lgbl/SA/2026/42' })],
    )
    expect(r.get('sbg-1')).toEqual({
      state: 'gefunden',
      stage: { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 42/2026', date: '2026-05-13', url: 'https://www.ris.bka.gv.at/eli/lgbl/SA/2026/42', via: 'suche', unique: true },
    })
  })

  it('takes the earliest of equal titles: the next year’s novella is not this one', () => {
    const title = 'Gesetz, mit dem das Salzburger Tourismusgesetz geändert wird'
    const r = match([draft({ title })], [
      lgbl({ nr: 'LGBl. Nr. 9/2026', titel: title, datum: '2026-02-01' }),
      lgbl({ nr: 'LGBl. Nr. 30/2025', titel: title, datum: '2025-05-01' }),
    ])
    expect(r.get('sbg-1')).toMatchObject({ stage: { detail: 'LGBl. Nr. 30/2025' } })
    // Two candidates: a find, but not certain enough to compare against.
    expect(r.get('sbg-1')).toMatchObject({ stage: { unique: false } })
  })

  it('takes for a year\'s Verordnung the Landesgesetzblatt of that year, never the next one\'s', () => {
    const of = (nr: string, rest: string, datum: string) => lgbl({ nr, typ: 'Kundmachung', titel: `Kundmachung über die Höhe der Mindeststandards der Bedarfsorientierten Mindestsicherung und von prozentuellen Beträgen davon ${rest}`, datum })
    const mindest = (year: number) => draft({ id: `sbg-${year}`, kind: 'verordnung', startedAt: `${year - 1}-10-21`, title: `Verordnung der Salzburger Landesregierung über die Höhe der Mindeststandards der Bedarfsorientierten Mindestsicherung und von prozentuelle Beträgen davon im Jahr ${year}` })
    // As RIS holds them: the older collection writes „- 2014", without the word.
    const r = match([mindest(2018), mindest(2019)], [
      of('LGBl. Nr. 97/2017', '- 2018', '2017-12-20'),
      of('LGBl. Nr. 94/2018', 'im Jahr 2019', '2018-12-23'),
    ])
    expect(r.get('sbg-2018')).toMatchObject({ stage: { detail: 'LGBl. Nr. 97/2017', unique: true } })
    expect(r.get('sbg-2019')).toMatchObject({ stage: { detail: 'LGBl. Nr. 94/2018' } })
    expect(match([mindest(2018)], [of('LGBl. Nr. 94/2018', 'im Jahr 2019', '2018-12-23')]).get('sbg-2018')).toEqual({ state: 'nicht-gefunden' })
    // A title that names no year is no other year's, and its own date is none.
    const plain = draft({ kind: 'verordnung', title: 'Kundmachung über die im Jahr 2025 an den SAGES zu leistenden Landes- und Gemeindebeiträge' })
    const sages = lgbl({ nr: 'LGBl. Nr. 7/2026', typ: 'Kundmachung', titel: 'Kundmachung der Salzburger Landesregierung vom 2. Jänner 2026 über die an den SAGES zu leistenden Landes- und Gemeindebeiträge', datum: '2026-01-02' })
    expect(match([plain], [sages]).get('sbg-1')).toMatchObject({ stage: { detail: 'LGBl. Nr. 7/2026' } })
  })

  it('reads no year into a law\'s name: a later novella drops it, another keeps it', () => {
    const r = match([draft({ kind: 'verordnung', title: 'Verordnung, mit der die Öffnungszeitenverordnung 2008 geändert wird' })], [
      lgbl({ nr: 'LGBl. Nr. 77/2025', typ: 'Verordnung', titel: 'Änderung Öffnungszeitenverordnung', datum: '2025-03-03' }),
      lgbl({ nr: 'LGBl. Nr. 21/2026', typ: 'Verordnung', titel: 'Verordnung, mit der Öffnungszeitenverordnung 2008 geändert wird', datum: '2026-02-20' }),
    ])
    expect(r.get('sbg-1')).toMatchObject({ stage: { detail: 'LGBl. Nr. 77/2025' } })
  })

  it('looks only after the start and within two years, and only at the right type', () => {
    const title = 'Verordnung, mit der die Seenschutzverordnung geändert wird'
    const r = match([draft({ kind: 'verordnung', title })], [
      lgbl({ typ: 'Verordnung', titel: title, datum: '2024-12-01' }),
      lgbl({ typ: 'Verordnung', titel: title, datum: '2027-03-01' }),
      lgbl({ typ: 'Landesgesetz', titel: title, datum: '2025-03-01' }),
    ])
    expect(r.get('sbg-1')).toEqual({ state: 'nicht-gefunden' })
  })

  it('reads past an abbreviation behind a dash, which the Kundmachung leaves out', () => {
    const find = (title: string, titel: string) => match([draft({ title })], [lgbl({ titel })]).get('sbg-1')?.state
    expect(find('Gesetz, mit dem das Salzburger Wettunternehmergesetz – S.WuG geändert wird', 'Gesetz vom 5. Februar 2025, mit dem das Salzburger Wettunternehmergesetz geändert wird')).toBe('gefunden')
    expect(find('Gesetz, mit dem das Salzburger Kinderbildungs- und -betreuungsgesetz 2019 – S. KBBG geändert wird', 'Gesetz vom 5. Februar 2025, mit dem das Salzburger Kinderbildungs- und -betreuungsgesetz 2019 geändert wird')).toBe('gefunden')
    expect(find('Entwurf eines Gesetzes, mit dem das Steiermärkische Kinderbetreuungsförderungsgesetz 2019 - StKBFG 2019 geändert wird', 'Gesetz vom 5. Februar 2025, mit dem das Steiermärkische Kinderbetreuungsförderungsgesetz geändert wird')).toBe('gefunden')
    // A word of the title behind a dash is no abbreviation, and a name of no law alone is not enough.
    expect(find('Gesetz, mit dem das Jagdgesetz geändert wird – EU-Anpassung', 'Gesetz vom 5. Februar 2025, mit dem das Jagdgesetz geändert wird')).toBe('nicht-gefunden')
    expect(find('Gesetz über den Bergsport – StBSpG', 'Gesetz vom 5. Februar 2025 über Bergführer und Bergsport')).toBe('nicht-gefunden')
  })

  it('reads a name through its hyphens where the Kundmachung sets them elsewhere', () => {
    const find = (title: string, titel: string) => match([draft({ kind: 'verordnung', title })], [lgbl({ typ: 'Verordnung', titel })]).get('sbg-1')?.state
    expect(find('Verordnung der Salzburger Landesregierung, mit der die Trumerseen-Naturschutzgebietsverordnung geändert wird', 'Verordnung der Salzburger Landesregierung vom 6. Februar 2025, mit der die Trumerseen-Naturschutzgebiets-Verordnung geändert wird')).toBe('gefunden')
    // RIS breaks a name behind its hyphen.
    expect(find('Verordnung, mit der die Landes- und Gemeindeverwaltungsabgabenverordnung 2005 geändert wird', 'Verordnung mit der die Landes- und Gemeinde- Verwaltungsabgabenverordnung 2005 geändert wird')).toBe('gefunden')
    // A law of its own is no other's part.
    expect(find('Verordnung, mit der die Gemeinde-Bezügeverordnung geändert wird', 'Verordnung, mit der die Bezügeverordnung geändert wird')).toBe('nicht-gefunden')
  })

  it('finds a Verlautbarung, which RIS files as „Sonstiges", and no agreement filed there too', () => {
    const verlautbarung = (year: number, start: string) => draft({ kind: 'verordnung', startedAt: start, title: `Verlautbarung der Salzburger Landesregierung über die Höhe der Kostenbeiträge gemäß § 62 Abs 1 des Salzburger Krankenanstaltengesetzes 2000 für das Jahr ${year}` })
    const r = match([verlautbarung(2025, '2024-12-10')], [
      lgbl({ nr: 'LGBl. Nr. 116/2024', typ: 'Sonstiges', datum: '2024-12-19', titel: 'Verlautbarung der Salzburger Landesregierung vom 18. Dezember 2024 über die Höhe der Kostenbeiträge gemäß § 62 Abs 1 des Salzburger Krankenanstaltengesetzes 2000 für das Jahr 2025' }),
      lgbl({ nr: 'LGBl. Nr. 115/2025', typ: 'Sonstiges', datum: '2025-12-12', titel: 'Verlautbarung der Salzburger Landesregierung vom 11. Dezember 2025, über die Höhe der Kostenbeiträge gemäß § 62 Abs 1 des Salzburger Krankenanstaltengesetzes 2000 für das Jahr 2026' }),
    ])
    expect(r.get('sbg-1')).toMatchObject({ state: 'gefunden', stage: { detail: 'LGBl. Nr. 116/2024', unique: true } })
    const agreement = 'Vereinbarung gemäß Art 15a B-VG über die Pflege'
    expect(match([draft({ kind: 'verordnung', title: agreement })], [lgbl({ typ: 'Sonstiges', titel: agreement })]).get('sbg-1')?.state).toBe('nicht-gefunden')
  })

  it('finds a short-named law under the title that lists every law it amends', () => {
    const r = match(
      [draft({ land: 'ooe', title: 'Oö. Deregulierungsgesetz 2025' })],
      [lgbl({ titel: 'Landesgesetz, mit dem das Oö. Abgabengesetz, die Oö. Bauordnung 1994, das Oö. EAP-Gesetz und das Oö. Tourismusgesetz 2018 geändert werden (Oö. Deregulierungsgesetz 2025)' })],
    )
    expect(r.get('sbg-1')?.state).toBe('gefunden')
  })

  it('lets a second Begutachtung of the same law share the first one’s Kundmachung', () => {
    const title = 'Landesgesetz, mit dem das Oö. Feuerwehrgesetz 2015 geändert wird'
    const r = match([
      draft({ id: 'ooe-1', land: 'ooe', title, startedAt: null, deadline: '2023-04-25' }),
      draft({ id: 'ooe-2', land: 'ooe', title, startedAt: null, deadline: '2024-03-25' }),
    ], [lgbl({ nr: 'LGBl. Nr. 95/2024', titel: title, datum: '2024-11-14' })])
    expect(r.get('ooe-1')).toMatchObject({ stage: { detail: 'LGBl. Nr. 95/2024' } })
    expect(r.get('ooe-2')).toMatchObject({ stage: { detail: 'LGBl. Nr. 95/2024' } })
  })

  describe('one Landesgesetzblatt, one Verordnungsentwurf (Oberösterreich)', () => {
    const vo = (id: string, title: string, deadline: string, o: Partial<LandConsultation> = {}) => draft({ id, land: 'ooe', kind: 'verordnung', title, startedAt: null, deadline, ...o })
    const voLgbl = (nr: string, titel: string, datum: string) => lgbl({ nr: `LGBl. Nr. ${nr}`, typ: 'Verordnung', titel, datum })
    const found = (r: ReturnType<typeof matchLgbl>, id: string) => {
      const x = r.get(id)
      return x?.state === 'gefunden' ? [x.stage.detail, x.stage.unique] : x?.state
    }

    it('leaves it to the draft whose title fits better, and the other finds its own', () => {
      // 214025 and 230892, measured on 26.12.2026.
      const leitenbach = 'Verordnung der Oö. Landesregierung mit der das Gebiet „Leitenbach“ als Europaschutzgebiet bezeichnet und mit der ein Landschaftspflegeplan für dieses Gebiet erlassen wird'
      const r = match([
        vo('ooe-v214025', 'Verordnung der Oö. Landesregierung, mit der der "Teichlboden" als Europaschutzgebiet bezeichnet und mit der ein Landschaftspflegeplan für dieses Gebiet erlassen wird', '2019-03-16'),
        vo('ooe-v230892', leitenbach, '2020-03-20'),
      ], [
        voLgbl('58/2020', leitenbach, '2020-07-10'),
        voLgbl('59/2019', 'Verordnung der Oö. Landesregierung, mit der der „Teichlboden“ in der Gemeinde Spital am Pyhrn als Europaschutzgebiet bezeichnet und mit der ein Landschaftspflegeplan für dieses Gebiet erlassen wird', '2019-07-31'),
      ])
      expect([found(r, 'ooe-v214025')?.[0], found(r, 'ooe-v230892')?.[0]]).toEqual(['LGBl. Nr. 59/2019', 'LGBl. Nr. 58/2020'])
    })

    const title = 'Verordnung der Oö. Landesregierung, mit der die Oö. Artenschutzverordnung geändert wird'
    const both = [vo('ooe-v216825', title, '2019-05-29'), vo('ooe-v229765', title, '2020-02-27')]

    it('at a tie leaves it to the nearer Frist; the other finds the next, and never as the only candidate', () => {
      const r = match(both, [
        voLgbl('31/2020', title, '2020-03-31'),
        voLgbl('68/2019', `${title} und weitere Verordnungen angepasst werden`, '2019-08-29'),
      ])
      expect(found(r, 'ooe-v229765')).toEqual(['LGBl. Nr. 31/2020', true])
      expect(found(r, 'ooe-v216825')).toEqual(['LGBl. Nr. 68/2019', false])
    })

    it('never keeps the doubtful one: without another the search says it found none, and a tie on the same day leaves it to neither', () => {
      expect(found(match(both, [voLgbl('31/2020', title, '2020-03-31')]), 'ooe-v216825')).toBe('nicht-gefunden')
      const sameDay = match([both[0]!, { ...both[1]!, deadline: both[0]!.deadline }], [voLgbl('31/2020', title, '2020-03-31')])
      expect([found(sameDay, 'ooe-v216825'), found(sameDay, 'ooe-v229765')]).toEqual(['nicht-gefunden', 'nicht-gefunden'])
    })

    it('holds for no other Land and for no Gesetz', () => {
      const shared = (o: Partial<LandConsultation>, typ: string) => {
        const r = match(both.map((d) => ({ ...d, ...o })), [{ ...voLgbl('31/2020', title, '2020-03-31'), typ }])
        return both.map((d) => found(r, d.id)?.[0])
      }
      expect(shared({ land: 'bgld' }, 'Verordnung')).toEqual(['LGBl. Nr. 31/2020', 'LGBl. Nr. 31/2020'])
      expect(shared({ kind: 'gesetz' }, 'Landesgesetz')).toEqual(['LGBl. Nr. 31/2020', 'LGBl. Nr. 31/2020'])
    })
  })

  describe('the later of two Verordnungsentwürfe months apart holds the Landesgesetzblatt (Salzburg)', () => {
    const vo = (n: number, title: string, startedAt: string, o: Partial<LandConsultation> = {}) => draft({ id: `sbg-${n}`, kind: 'verordnung', title, startedAt, ...o })
    const voLgbl = (nr: string, titel: string, datum: string) => lgbl({ nr: `LGBl. Nr. ${nr}`, typ: 'Verordnung', titel, datum })
    const said = (r: ReturnType<typeof matchLgbl>, n: number) => {
      const x = r.get(`sbg-${n}`)
      return x?.state === 'gefunden' ? x.stage.detail : x?.state
    }
    const kehrtarif = 'Verordnung des Landeshauptmannes von Salzburg zur Änderung des Kehrtarifs'
    const of2021 = voLgbl('89/2021', 'Verordnung des Landeshauptmannes von Salzburg vom 15. November 2021 zur Änderung des Kehrtarifs', '2021-11-15')

    it('says of last year\'s that none was found, never this year\'s', () => {
      const r = match([vo(22825, kehrtarif, '2020-09-08'), vo(25030, kehrtarif, '2021-10-07')], [of2021])
      expect([said(r, 22825), said(r, 25030)]).toEqual(['nicht-gefunden', 'LGBl. Nr. 89/2021'])
    })

    it('finds the earlier one its own, under a title that fits less well', () => {
      const r = match([
        vo(28460, 'Verordnung der Salzburger Landesregierung, mit der die Bau-Delegierungsverordnung 1998 für den Bezirk Zell am See und die Bau-Delegierungsverordnung für den politischen Bezirk Zell am See geändert werden', '2023-07-03'),
        vo(29498, 'Verordnung der Salzburger Landesregierung, mit der die Bau-Delegierungsverordnung für den politischen Bezirk Zell am See geändert wird', '2024-01-22'),
      ], [
        voLgbl('29/2024', 'Verordnung der Salzburger Landesregierung vom 5. März 2024, mit der die Bau-Delegierungsverordnung für den politischen Bezirk Zell am See geändert wird', '2024-03-11'),
        voLgbl('65/2023', 'Verordnung der Salzburger Landesregierung vom 21. September 2023, mit der die Bau-Delegierungsverordnung 1998 für den Bezirk Zell am See – Pinzgau und die Bau-Delegierungsverordnung für den politischen Bezirk Zell am See geändert werden', '2023-09-27'),
      ])
      expect([said(r, 28460), said(r, 29498)]).toEqual(['LGBl. Nr. 65/2023', 'LGBl. Nr. 29/2024'])
    })

    it('leaves it to both where one draft was filed twice, and to two Gesetzesentwürfe, whose Vorlage tells', () => {
      const twice = match([vo(1, kehrtarif, '2021-09-27'), vo(2, kehrtarif, '2021-10-07')], [of2021])
      expect([said(twice, 1), said(twice, 2)]).toEqual(['LGBl. Nr. 89/2021', 'LGBl. Nr. 89/2021'])
      const laws = match([vo(1, kehrtarif, '2020-09-08', { kind: 'gesetz' }), vo(2, kehrtarif, '2021-10-07', { kind: 'gesetz' })], [{ ...of2021, typ: 'Landesgesetz' }])
      expect([said(laws, 1), said(laws, 2)]).toEqual(['LGBl. Nr. 89/2021', 'LGBl. Nr. 89/2021'])
    })

    it('knows a number checked once and for all: that draft holds it, and nothing its title found', () => {
      const drafts = [vo(1, kehrtarif, '2020-09-08'), vo(2, kehrtarif, '2021-10-07')]
      const next = voLgbl('73/2022', kehrtarif, '2022-09-15')
      // The later draft became the next one: the earlier keeps its find, and the later's answer stays the title's.
      const r = matchLgbl(drafts, [FIRST_IN_RIS, of2021, next], TODAY, { 'sbg-2': 'LGBl. Nr. 73/2022' })
      expect([said(r, 1), said(r, 2)]).toEqual(['LGBl. Nr. 89/2021', 'LGBl. Nr. 89/2021'])
      const earlier = matchLgbl(drafts, [FIRST_IN_RIS, of2021], TODAY, { 'sbg-1': 'LGBl. Nr. 89/2021' })
      expect([said(earlier, 1), said(earlier, 2)]).toEqual(['LGBl. Nr. 89/2021', 'nicht-gefunden'])
    })
  })

  it('gives a draft no Landesgesetzblatt the Land itself names at another', () => {
    const verordnung = (o: Partial<LandConsultation>) => draft({ land: 'bgld', kind: 'verordnung', startedAt: null, ...o })
    const of2024 = verordnung({ id: 'bgld-2024', deadline: '2024-06-05', title: 'Entwurf einer Verordnung, mit der die Bemessungsgrundlage für die Berechnung der Windkraft- und Photovoltaikabgabe festgelegt wird' })
    const of2025 = verordnung({
      id: 'bgld-2025', deadline: '2025-07-04',
      title: 'Entwurf einer Verordnung, mit der die Verordnung, mit der die Bemessungsgrundlage für die Berechnung der Windkraft- und Photovoltaikabgabe festgelegt wird, geändert wird',
      stage: { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 76/2025', date: '2025-10-10', url: null },
    })
    const amendment = lgbl({
      nr: 'LGBl. Nr. 76/2025', typ: 'Verordnung', datum: '2025-10-10',
      titel: 'Verordnung der Burgenländischen Landesregierung vom 7. Oktober 2025, mit der die Verordnung, mit der die Bemessungsgrundlage für die Berechnung der Windkraft- und Photovoltaikabgabe festgelegt wird, geändert wird',
    })
    expect(match([of2024, of2025], [amendment]).get('bgld-2024')).toEqual({ state: 'nicht-gefunden' })
    // Where the Land names none, the find stands.
    expect(match([of2024, { ...of2025, stage: undefined }], [amendment]).get('bgld-2024')).toMatchObject({ stage: { detail: 'LGBl. Nr. 76/2025' } })
  })

  it('takes no law the Landtag passed before the draft’s Begutachtung ended', () => {
    // Steiermark, measured 04.12.2026: LGBl. Nr. 53/2026 was passed four days
    // after its draft's Begutachtung opened; 116/2025 16 days before it closed.
    const r = match([
      draft({
        id: 'stmk-1', land: 'stmk', title: 'Entwurf eines Gesetzes, mit dem das Steiermärkische Landesverwaltungsgerichtsgesetz geändert wird',
        startedAt: '2026-05-15', deadline: '2026-06-12',
      }),
      draft({ id: 'stmk-2', land: 'stmk', title: 'Entwurf eines Gesetzes, mit dem das Steiermärkische Wohnunterstützungsgesetz geändert wird', startedAt: '2025-10-09', deadline: '2025-11-06' }),
    ], [
      lgbl({
        nr: 'LGBl. Nr. 53/2026', datum: '2026-06-12',
        titel: 'Gesetz vom 19. Mai 2026, mit dem das Gesetz über das Dienst- und Besoldungsrecht der Bediensteten des Landes Steiermark, das Steiermärkische Zuweisungsgesetz, das Steiermärkische Landesverwaltungsgerichtsgesetz, das Steiermärkische Bedienstetenschutzgesetz 2000 und das Stmk. Landespersonalvertretungsgesetz 1999 geändert werden',
      }),
      lgbl({ nr: 'LGBl. Nr. 116/2025', datum: '2025-12-22', titel: 'Gesetz vom 21. Oktober 2025, mit dem das Steiermärkische Wohnunterstützungsgesetz geändert wird' }),
      lgbl({ nr: 'LGBl. Nr. 26/2026', datum: '2026-03-20', titel: 'Gesetz vom 20. Jänner 2026, mit dem das Steiermärkische Wohnunterstützungsgesetz geändert wird' }),
    ])
    expect(r.get('stmk-1')).toEqual({ state: 'nicht-gefunden' })
    // The next one stands, now as the only candidate.
    expect(r.get('stmk-2')).toMatchObject({ stage: { detail: 'LGBl. Nr. 26/2026', unique: true } })
  })

  it('reads the Beschluss from RIS where the title carries no date', () => {
    const title = 'Gesetz, mit dem das Wiener Pflanzenschutzmittelgesetz geändert wird'
    const wien = draft({ id: 'w-1', land: 'w', title, startedAt: '2026-03-20', deadline: '2026-04-27' })
    expect(match([wien], [lgbl({ titel: title, datum: '2026-05-06', meta: passed('2026-04-22') })]).get('w-1')).toEqual({ state: 'nicht-gefunden' })
    expect(match([wien], [lgbl({ titel: title, datum: '2026-10-21', meta: passed('2026-10-20') })]).get('w-1')?.state).toBe('gefunden')
  })

  it('searches no looser once the date rule took the whole title’s match', () => {
    // Without its brackets the title keeps one word, a law's name, and that
    // looser search would take a later, other amendment of the same law.
    const r = match([
      draft({ id: 'stmk-1', land: 'stmk', title: 'Entwurf eines Gesetzes, mit dem das Steiermärkische Wohnunterstützungsgesetz geändert wird (Heizkostenzuschuss)', startedAt: '2026-05-15', deadline: '2026-06-12' }),
    ], [
      lgbl({ nr: 'LGBl. Nr. 50/2026', datum: '2026-06-20', titel: 'Gesetz vom 19. Mai 2026, mit dem das Steiermärkische Wohnunterstützungsgesetz geändert wird (Heizkostenzuschuss)' }),
      lgbl({ nr: 'LGBl. Nr. 90/2026', datum: '2026-10-01', titel: 'Gesetz vom 16. September 2026, mit dem das Steiermärkische Wohnunterstützungsgesetz geändert wird' }),
    ])
    expect(r.get('stmk-1')).toEqual({ state: 'nicht-gefunden' })
  })

  it('keeps the finds the date rule would lose: no Frist, a Verordnung', () => {
    const r = match([
      // Salzburg's register dates this draft two weeks after its law's
      // Beschluss; its Regierungsvorlage holds the draft (production, 04.12.2026).
      draft({ id: 'sbg-18223', title: 'Gesetz, mit dem das Salzburger Landarbeiterkammergesetz 2000 geändert wird', startedAt: '2015-07-22', deadline: null }),
      // Burgenland issued it a week before its own Frist ended.
      draft({ id: 'bgld-1', land: 'bgld', kind: 'verordnung', title: 'Entwurf einer Verordnung über die Einteilung der Gemeinden in Ortsklassen', startedAt: null, deadline: '2015-03-31' }),
    ], [
      lgbl({ nr: 'LGBl. Nr. 64/2015', datum: '2015-07-31', titel: 'Gesetz vom 8. Juli 2015, mit dem das Salzburger Landarbeiterkammergesetz 2000 geändert wird' }),
      lgbl({ nr: 'LGBl. Nr. 20/2015', typ: 'Verordnung', datum: '2015-03-31', titel: 'Verordnung der Burgenländischen Landesregierung vom 24. März 2015 über die Einteilung der Gemeinden in Ortsklassen' }),
    ])
    expect(r.get('sbg-18223')).toMatchObject({ stage: { detail: 'LGBl. Nr. 64/2015' } })
    expect(r.get('bgld-1')).toMatchObject({ stage: { detail: 'LGBl. Nr. 20/2015' } })
  })

  it('says „vor RIS" for a draft older than the Land’s gazette in RIS', () => {
    const r = matchLgbl([draft({ title: 'Gesetz X', startedAt: '2012-05-01' })], [lgbl({ titel: 'Gesetz Y', datum: '2015-01-09' })], TODAY)
    expect(r.get('sbg-1')).toEqual({ state: 'vor-ris' })
  })

  it('marks a find of the older collection, which nothing is compared with', () => {
    const title = 'Gesetz, mit dem das Salzburger Bautechnikgesetz geändert wird'
    const stage = (o: Partial<LgblEntry>) => {
      const r = matchLgbl([draft({ title, startedAt: '2013-05-01' })], [lgbl({ nr: 'LGBl. Nr. 1/2012', titel: 'Gesetz Y', datum: '2012-01-09' }), lgbl({ nr: 'LGBl. Nr. 92/2013', titel: title, datum: '2013-11-29', ...o })], TODAY).get('sbg-1')
      return r?.state === 'gefunden' ? r.stage : null
    }
    expect(stage({ older: true })).toMatchObject({ detail: 'LGBl. Nr. 92/2013', older: true })
    expect(stage({})).not.toHaveProperty('older')
  })

  it('leaves out running drafts and those the Land records itself', () => {
    const title = 'Gesetz, mit dem das Fiakergesetz geändert wird'
    const r = match([
      draft({ id: 'sbg-1', title, deadline: '2026-11-01' }),
      draft({ id: 'ooe-2', land: 'ooe', title, stage: null }),
    ], [lgbl({ titel: title, datum: '2026-05-13' })])
    expect(r.size).toBe(0)
  })
})

describe('textDecisionDate — the Beschluss a Landesgesetzblatt\'s text opens with', () => {
  it('takes the first law\'s day, past the number and the Stück', () => {
    expect(textDecisionDate('92. Gesetz vom 30. Oktober 2013, mit dem das Gesetz vom 3. Juli 2013 geändert wird', '2013-11-29')).toBe('2013-10-30')
    expect(textDecisionDate('Landesverfassungsgesetz vom 9. Februar 2010, mit dem', '2010-04-30')).toBe('2010-02-09')
  })

  it('takes none that cannot be this law\'s: after its Kundmachung, or more than a year before', () => {
    expect(textDecisionDate('Gesetz vom 30. Oktober 2014, mit dem', '2013-11-29')).toBeNull()
    expect(textDecisionDate('Gesetz, mit dem das Gesetz vom 3. Juli 1998 geändert wird', '2013-11-29')).toBeNull()
    expect(textDecisionDate('Verordnung der Landesregierung vom 3. Juli 2013', '2013-11-29')).toBeNull()
  })
})

describe('shortTitled — a short title of RIS\'s older collection, held by the draft\'s (30.12.2026)', () => {
  const older = (nr: string, titel: string, o: Partial<LgblEntry> = {}) => lgbl({ nr: `LGBl. Nr. ${nr}`, typ: 'Verordnung', titel, datum: '2010-03-01', older: true, ...o })
  const nrsFor = (o: Partial<LandConsultation>, entries: LgblEntry[]) => shortTitled(draft({ kind: 'verordnung', startedAt: '2010-01-10', ...o }), entries).map((e) => e.nr.slice(10))

  it('finds the name in brackets that the title search passes over', () => {
    const title = 'Verordnung der Salzburger Landesregierung zur Bekämpfung des Maiswurzelbohrers (Maiswurzelbohrer-Verordnung)'
    const entries = [older('69/2010', 'Maiswurzelbohrer-Verordnung'), older('70/2010', 'Tierzuchtverordnung')]
    const before = older('1/2009', 'Pflanzenschutzverordnung', { datum: '2009-01-09' })
    expect(matchLgbl([draft({ kind: 'verordnung', title, startedAt: '2010-01-10' })], [before, ...entries], TODAY).get('sbg-1')).toEqual({ state: 'nicht-gefunden' })
    expect(nrsFor({ title }, entries)).toEqual(['69/2010'])
  })

  it('reads a name through its hyphens', () => {
    const title = 'Verordnung der Landeshauptfrau von Salzburg, mit der die Tierkörper-Beseitigungsverordnung 2004 geändert wird'
    expect(nrsFor({ title }, [older('8/2010', 'Verordnung mit der die Tierkörperbeseitigungs-Verordnung 2004 geändert wird')])).toEqual(['8/2010'])
  })

  it('takes the older collection only, within the draft\'s two years, whatever type RIS files it as', () => {
    const title = 'Verordnung über die im Land Salzburg bestehenden Sportarten (Sportartenverordnung 2006)'
    const named = (nr: string, o: Partial<LgblEntry>) => older(nr, 'Sportartenverordnung 2006', o)
    expect(nrsFor({ title }, [named('1/2010', { older: undefined }), named('2/2010', { typ: 'Landesgesetz' }), named('3/2009', { datum: '2009-12-30' }), named('4/2012', { datum: '2012-02-01' }), named('5/2011', { datum: '2011-12-30' })])).toEqual(['2/2010', '5/2011'])
  })

  it('takes no title too short to tell, no law passed before the Frist ended, and no other year\'s where the draft names its own', () => {
    const law = draft({ title: 'Gesetz, mit dem das Jagdgesetz 1993 geändert wird', startedAt: '2010-01-10', deadline: '2010-02-20' })
    expect(shortTitled(law, [older('1/2010', 'Gesetz – Novelle', { typ: 'Landesgesetz' }), older('2/2010', 'Gesetz vom 3. Februar 2010, mit dem das Jagdgesetz 1993 geändert wird', { typ: 'Landesgesetz' })])).toEqual([])
    expect(nrsFor({ title: 'Verordnung über den höchstzulässigen Wohnungsaufwand für das Jahr 2010' }, [older('33/2011', 'Verordnung über den Wohnungsaufwand 2011'), older('19/2010', 'Verordnung über den Wohnungsaufwand 2010')])).toEqual(['19/2010'])
  })

  it('tells another year\'s by the title, its own date left out', () => {
    const title = 'Verordnung, mit der pensionsrechtliche Bestimmungen erlassen werden (Pensionsverordnung 2013)'
    expect(['Pensionsverordnung 2013', 'Verordnung vom 3. Februar 2014 (Pensionsverordnung 2013)', 'Pensionsverordnung', 'Pensionsverordnung 2014'].map((t) => namesOtherYear(title, t))).toEqual([false, false, false, true])
    expect(namesOtherYear('Verordnung über die Richtsätze in der Sozialhilfe', 'Richtsätze in der Sozialhilfe 2007')).toBe(false)
  })
})
