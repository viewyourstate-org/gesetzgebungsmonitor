import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DOSSIER_QUERY_VERSION, OBSERVATORY_FIRST_YEAR, OBSERVATORY_TYPES, adoptedByOf, dossierHasGaps, dossierQuery, dossierUrl, observatoryUrlOf, parseDossierAnswer, procedureReference } from '../server/utils/eu/cellarDossier'
import type { SparqlAnswer } from '../server/utils/eu/cellar'
import { EU_EVENTS } from '../shared/utils/euEvents'

/*
 * Nineteen answers of the Cellar to `dossierQuery`, as the SPARQL endpoint
 * sent them (15.11.2026, four of them 02.01.2027): every procedure type on the map's acts (OLP, COD,
 * CNS, SYN, NLE, APP), two dossiers on one act (2000/29/EG), a proposal in
 * parts (2001/110/EG), a dossier with no procedure number (76/207/EWG),
 * Commission acts with and without a dossier, a regulation of the Council
 * with none (1182/71), an act whose dossier does not name it (2024/825), one
 * act answered whole and with gaps (2024/1760), the AI Act's staged application, a Beschluss that takes
 * effect instead of entering into force (2017/131) and a directive whose
 * partial day is typed „MA/PART" itself (2009/138). No test touches the
 * network.
 */
const FIXTURES = join(import.meta.dirname, 'fixtures', 'eu-dossier')
const answer = (celex: string) => JSON.parse(readFileSync(join(FIXTURES, `${celex}.json`), 'utf8')) as SparqlAnswer
const rail = (celex: string) => parseDossierAnswer(answer(celex))
const codes = (celex: string) => rail(celex).procedure!.events.map((e) => e.code)

describe('dossierQuery', () => {
  it('puts only a validated CELEX into the query, and asks all six kinds of row at once', () => {
    const q = dossierQuery('32024L1069')
    expect(q).toContain('<http://publications.europa.eu/resource/celex/32024L1069>')
    expect(q).toContain('SELECT DISTINCT ?k ?a ?b ?c ?d ?e ?f WHERE')
    for (const k of ['author', 'force', 'adopts', 'dossier', 'proposal', 'event']) expect(q).toContain(`BIND("${k}" AS ?k)`)
    expect(dossierUrl('32024L1069')).toMatch(/^https:\/\/publications\.europa\.eu\/webapi\/rdf\/sparql\?query=/)
    // Every link between act and dossier, in each of the three branches that need the dossier: no state has them all.
    for (const k of ['dossier', 'proposal', 'event']) {
      const branch = q.slice(q.indexOf(`BIND("${k}" AS ?k)`)).split(/BIND\("/)[1]!
      for (const link of ['?a cdm:dossier_produces_resource_legal ?w', '?w cdm:resource_legal_produced_by_dossier ?a', '?w cdm:work_part_of_dossier ?a . ?a cdm:dossier_adopted-proposal ?flag']) expect(branch, `${k}: ${link}`).toContain(link)
    }
    expect(q).toContain('cdm:resource_legal_adopts_resource_legal')
    expect(DOSSIER_QUERY_VERSION).toBe(2)
    for (const bad of ['32024L1069> . ?x ?y ?z', '52022PC0177', '2024L1069', '']) expect(() => dossierQuery(bad), bad).toThrow()
  })
})

describe('parseDossierAnswer — the ordinary procedure of today (2024/1069)', () => {
  const r = rail('32024L1069')

  it('reads who adopted it, the procedure, the proposal and the dates', () => {
    expect(r.adoptedBy).toBe('parlament-rat')
    expect(r.procedure).toMatchObject({
      reference: '2022/0117(COD)',
      type: 'OLP',
      observatoryUrl: 'https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2022%2F0117(COD)',
    })
    expect(r.procedure!.proposals).toEqual([
      { reference: 'COM(2022) 177', celex: '52022PC0177', date: '2022-04-27', eurLexUrl: 'https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:52022PC0177' },
    ])
    expect(r.inForce).toBe('2024-05-06')
    expect(r.effective).toBeNull()
    expect(r.applies).toBeNull()
    expect(r.partialApplication).toEqual([])
  })

  it('keeps the decisions, in date order, and counts the rest by event', () => {
    const events = r.procedure!.events
    for (const [code, date] of [
      ['ADP_byCOM', '2022-04-28'],
      ['OPI_byEESC', '2022-10-26'],
      ['AMEND_byEP', '2023-07-11'],
      ['ADP_R1_POS_byEP', '2024-02-27'],
      ['APR_R1_byCONSIL', '2024-03-19'],
      ['SIGN_byEP_CONSIL', '2024-04-11'],
      ['PUB_OJ', '2024-04-16'],
    ]) expect(events, code).toContainEqual({ code, date })
    expect(events.some((e) => e.code === 'DIS_byCONSIL')).toBe(false)
    const days = events.map((e) => e.date)
    expect(days).toEqual([...days].sort())
    // Counted by hand from the fixture: ten DIS_byCONSIL, two OPI_R1_byEP_CMT,
    // and one each of ADP_REP_byEP_CMT, APR_AGRPROV_CONSIL_byEP_CMT,
    // REF_OF_byEP, REF_toCMT_NGTINST_byEP_PLEN — sixteen distinct events
    // (AMEND_byEP is read since 15.11.2026).
    expect(r.procedure!.otherEvents).toBe(16)
  })
})

describe('parseDossierAnswer — dates of entry into force and application', () => {
  it('splits a staged application into the general day and the partial ones (AI Act)', () => {
    expect(rail('32024R1689')).toMatchObject({ inForce: '2024-08-01', applies: '2026-08-02', partialApplication: ['2025-02-02', '2025-08-02', '2027-08-02'] })
  })

  it('reads a Commission act without a dossier, with its day of application', () => {
    expect(rail('32022R0931')).toMatchObject({ adoptedBy: 'kommission', procedure: null, inForce: '2022-07-07', applies: '2023-01-01' })
  })

  it('reads the day a Beschluss takes effect, typed „PE", and no entry into force (2017/131)', () => {
    expect(rail('32017D0131')).toMatchObject({ adoptedBy: 'kommission', inForce: null, effective: '2017-01-25', applies: null, partialApplication: [] })
  })

  it('reads a date typed „MA/PART" itself as a partial day (2009/138)', () => {
    expect(rail('32009L0138')).toMatchObject({ inForce: '2010-01-06', effective: null, applies: null, partialApplication: ['2016-01-01'] })
  })

  it('takes the Cellar\'s placeholder 1001-01-01 for no day (32010L0075, 32023R1542)', () => {
    const force = (day: string, type: string, comment = '') => ({ k: { value: 'force' }, a: { value: day }, b: { value: `{${type}|http://publications.europa.eu/resource/authority/fd_335/${type}}` }, c: { value: comment } })
    const r = parseDossierAnswer({ results: { bindings: [force('2023-08-17', 'EV'), force('1001-01-01', 'MA'), force('1001-01-01', 'MA', 'MA/PART'), force('2024-08-18', 'MA', 'MA/PART')] } })
    expect([r.inForce, r.applies, r.partialApplication]).toEqual(['2023-08-17', null, ['2024-08-18']])
  })

  it('takes a partial day for no general one (2024/1499)', () => {
    expect(rail('32024L1499')).toMatchObject({ adoptedBy: 'rat', inForce: '2024-06-18', applies: null, partialApplication: ['2026-06-19'] })
    expect(rail('32024L1499').procedure!.type).toBe('APP')
    // Parliament's consent, read since 15.11.2026.
    expect(rail('32024L1499').procedure!.events).toContainEqual({ code: 'DEC_byEP', date: '2024-04-10' })
  })
})

describe('parseDossierAnswer — who adopted it and which procedure', () => {
  it('reads a Commission act\'s dossier without number or proposal as such, a DG beside the Commission changing nothing', () => {
    const r = rail('32017R1926')
    expect(r.adoptedBy).toBe('kommission')
    expect(r.procedure).not.toBeNull()
    expect(r.procedure).toMatchObject({ reference: null, type: null, observatoryUrl: null, proposals: [] })
  })

  it('reads the Council\'s procedures: consultation, cooperation, non-legislative', () => {
    expect(rail('32000L0078')).toMatchObject({ adoptedBy: 'rat', procedure: { reference: '1999/0225(CNS)', type: 'CNS' } })
    expect(rail('31992L0013')).toMatchObject({ adoptedBy: 'rat', procedure: { reference: '1990/0292(SYN)', type: 'SYN' } })
    expect(rail('32013L0059')).toMatchObject({ adoptedBy: 'rat', procedure: { reference: '2011/0254(NLE)', type: 'NLE' } })
  })

  it('reads co-decision in the old vocabulary (94/22/EG), and builds no Observatory link before 1994', () => {
    const r = rail('31994L0022')
    expect(r).toMatchObject({ adoptedBy: 'parlament-rat', procedure: { reference: '1992/0412(COD)', type: 'COD', observatoryUrl: null } })
    const read = codes('31994L0022')
    for (const code of ['AMEND_R1_byEP', 'OPI_R1_byEP', 'ADP_R1_POS_byEP', 'ADP_COMPOS_byCONSIL', 'AMEND_R2_byEP', 'OPI_R2_byEP', 'APR_R2_byCONSIL', 'SIGN_byEP_CONSIL']) {
      expect(read, code).toContain(code)
    }
  })

  it('names an act of the Council and one of the Commission without a dossier as having no procedure', () => {
    expect(rail('31971R1182')).toMatchObject({ adoptedBy: 'rat', procedure: null })
    expect(rail('32009L0106')).toMatchObject({ adoptedBy: 'kommission', procedure: null })
  })

  it('reads who adopted it from the authors alone', () => {
    expect(adoptedByOf(new Set(['EP', 'CONSIL']))).toBe('parlament-rat')
    expect(adoptedByOf(new Set(['CONSIL', 'COM']))).toBe('rat')
    expect(adoptedByOf(new Set(['COM', 'MOVE']))).toBe('kommission')
    expect(adoptedByOf(new Set(['EP', 'COM']))).toBe('unbekannt')
    expect(adoptedByOf(new Set())).toBe('unbekannt')
  })

  it('links the Observatory only where a page can be expected: from 1994, for COD, CNS and APP', () => {
    expect(OBSERVATORY_FIRST_YEAR).toBe(1994)
    expect(OBSERVATORY_TYPES).toEqual(['COD', 'CNS', 'APP'])
    expect(observatoryUrlOf('1993/0450(COD)')).toBeNull()
    expect(observatoryUrlOf('1994/0001(COD)')).toBe('https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=1994%2F0001(COD)')
    expect(observatoryUrlOf('2013/0033(NLE)')).toBeNull()
    expect(observatoryUrlOf('2022/0401(APP)')).toBe('https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2022%2F0401(APP)')
    expect(observatoryUrlOf(null)).toBeNull()
    // A split procedure: the link names the file the act came out of.
    expect(observatoryUrlOf('2016/0224(COD)', '32024R1348')).toBe('https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2016%2F0224A(COD)')
    expect(observatoryUrlOf('2023/0077(COD)', '32024L1711')).toBe('https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2023%2F0077B(COD)')
    expect(observatoryUrlOf('2022/0117(COD)', '32024L1069')).toBe('https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2022%2F0117(COD)')
    expect(rail('32013L0059').procedure!.observatoryUrl).toBeNull()
    expect(rail('32000L0078').procedure!.observatoryUrl).toBe('https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=1999%2F0225(CNS)')
  })

  it('writes the procedure number as cited, and nothing for another shape', () => {
    expect(procedureReference('2022/0117/COD')).toBe('2022/0117(COD)')
    expect(procedureReference('2022/0117(COD)')).toBeNull()
    expect(procedureReference(null)).toBeNull()
  })
})

describe('parseDossierAnswer — proposals', () => {
  it('reads a proposal in parts, its CELEX percent-encoded as encodeURIComponent leaves it (2001/110/EG)', () => {
    // encodeURIComponent keeps parentheses: the link carries „(03)" as it is.
    expect(rail('32001L0110').procedure!.proposals).toEqual([
      { reference: 'COM(1995) 722 - 3', celex: '51995PC0722(03)', date: '1996-04-17', eurLexUrl: 'https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:51995PC0722(03)' },
    ])
  })

  it('keeps both proposals of an act on two dossiers, and the number of the later procedure (2000/29/EG)', () => {
    const p = rail('32000L0029').procedure!
    expect(p.reference).toBe('1997/0338(CNS)')
    expect(p.proposals.map((x) => x.reference)).toEqual(['COM(1995) 239', 'COM(1997) 651'])
  })

  it('reads a COM reference without a CELEX or a date, and a dossier without a procedure number (76/207/EWG)', () => {
    const r = rail('31976L0207')
    expect(r.adoptedBy).toBe('rat')
    expect(r.procedure!.reference).toBeNull()
    expect(r.procedure!.proposals).toEqual([{ reference: 'COM(1975) 36 - 2', celex: null, date: null, eurLexUrl: null }])
  })
})

describe('the Cellar\'s lesser state', () => {
  const row = (k: string, a: string, b?: string, c?: string) => ({ k: { value: k }, a: { value: a }, ...(b ? { b: { value: b } } : {}), ...(c ? { c: { value: c } } : {}) })
  const PROPOSAL = { reference: 'COM(2022) 71', celex: '52022PC0071', date: '2022-02-23', eurLexUrl: 'https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:52022PC0071' }

  it('names the same proposal, read from the act itself, and the same steps; the procedure\'s number it lacks', () => {
    const whole = rail('32024L1760').procedure!
    const gaps = rail('32024L1760-lueckenhaft').procedure!
    expect(whole).toMatchObject({ reference: '2022/0051(COD)', type: 'OLP', proposals: [PROPOSAL] })
    expect(gaps).toMatchObject({ reference: null, type: null, observatoryUrl: null, proposals: [PROPOSAL] })
    expect(gaps.events).toEqual(whole.events)
    expect(gaps.otherEvents).toBe(whole.otherEvents)
  })

  it('reads the dossier the act says it is part of, where the dossier does not name the act (2024/825)', () => {
    expect(rail('32024L0825').procedure).toMatchObject({ reference: '2022/0092(COD)', proposals: [{ reference: 'COM(2022) 143', date: '2022-03-30' }] })
  })

  it('is told by the missing number, which an act of the Commission never has and an unknown act does not lack', () => {
    const files = ['32024L1760', '32024L1760-lueckenhaft', '32024L0825', '32000L0029', '31971R1182', '31976L0207', '32017R1926', '32009L0106']
    expect(files.filter((f) => dossierHasGaps(answer(f)))).toEqual(['32024L1760-lueckenhaft', '31971R1182', '31976L0207'])
    expect(dossierHasGaps({ results: { bindings: [] } })).toBe(false)
  })

  it('is told by one dossier without its number beside one that has it', () => {
    const council = { k: { value: 'author' }, a: { value: 'http://publications.europa.eu/resource/authority/corporate-body/CONSIL' } }
    const dossiers = (...numbers: (string | undefined)[]) => dossierHasGaps({ results: { bindings: [council, ...numbers.map((n, i) => row('dossier', `http://x/d${i}`, n))] } })
    expect([dossiers('1995/0140/CNS', '1997/0338/CNS'), dossiers('1995/0140/CNS', undefined)]).toEqual([false, true])
  })

  const proposalsOf = (...rows: ReturnType<typeof row>[]) => parseDossierAnswer({ results: { bindings: [row('dossier', 'http://x/d1'), ...rows] } }).procedure!.proposals.map((p) => p.reference)

  it('takes the number from the CELEX alone: the Cellar\'s other identifiers can carry another (2014/24/EU)', () => {
    expect(proposalsOf(...['com:COM_2011_918', 'comnat:COM_2011_0896_FIN', 'celex:52011PC0896'].map((id) => row('adopts', 'http://x/p1', id, '2011-12-20')))).toEqual(['COM(2011) 896'])
    expect(proposalsOf(row('adopts', 'http://x/p1', 'com:COM_2011_918'))).toEqual([])
    expect(proposalsOf(row('adopts', 'http://x/p1', 'celex:51995PC0722(03)'))).toEqual(['COM(1995) 722 - 3'])
  })

  it('takes the earliest of several: the others amended it (2000/60/EG)', () => {
    expect(proposalsOf(row('adopts', 'http://x/p2', 'celex:51998PC0076', '1998-02-17'), row('adopts', 'http://x/p1', 'celex:51997PC0049', '1997-02-26'))).toEqual(['COM(1997) 49'])
  })

  it('takes the number from the CELEX where the dossier names the proposal without it (2024/2823)', () => {
    expect(proposalsOf(row('proposal', 'http://x/d1', 'celex:52022PC0667', '2022-11-28'))).toEqual(['COM(2022) 667'])
  })
})

describe('parseDossierAnswer — no answer and broken answers', () => {
  it('reads an act the Cellar does not know as all unknown', () => {
    expect(parseDossierAnswer({ results: { bindings: [] } })).toEqual({ adoptedBy: 'unbekannt', procedure: null, inForce: null, effective: null, applies: null, partialApplication: [] })
  })

  it('throws on a malformed answer', () => {
    expect(() => parseDossierAnswer({} as SparqlAnswer)).toThrow()
    expect(() => parseDossierAnswer({ results: {} })).toThrow()
  })

  it('ignores dates without a type and steps without a date', () => {
    const r = parseDossierAnswer({ results: { bindings: [
      { k: { value: 'force' }, a: { value: '2024-01-01' } },
      { k: { value: 'dossier' }, a: { value: 'http://x/d1' } },
      { k: { value: 'event' }, a: { value: 'http://x/d1' }, b: { value: 'http://x/e1' }, c: { value: 'http://x/event/PUB_OJ' } },
    ] } })
    expect(r.inForce).toBeNull()
    expect(r.procedure).toMatchObject({ events: [], otherEvents: 0, proposals: [] })
  })

  it('never puts a step the monitor does not read into a rail, over every fixture', () => {
    const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.json'))
    expect(files.length).toBe(19)
    for (const f of files) {
      for (const e of rail(f.replace(/\.json$/, '')).procedure?.events ?? []) expect(Object.hasOwn(EU_EVENTS, e.code), `${f} ${e.code}`).toBe(true)
    }
  })
})
