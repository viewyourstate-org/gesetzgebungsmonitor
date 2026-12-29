import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation, LandDraftDetail } from '../shared/types'
import { landVoteGapDe } from '../shared/utils/laender'
import { BGLD_PERIODS, type BgldRow } from '../server/utils/laender/antraege/burgenland'
import {
  bgldChainOf,
  bgldFindsByTitle,
  bgldLawOfVorlage,
  bgldListStages,
  bgldReportKey,
  bgldTitleKey,
  bgldUnreadGap,
  bgldVorlageOfLaw,
  bgldVoteOf,
  bgldWayOf,
  isBgldLawRow,
  parseBgldVorlage,
  readBgldVorlagen,
  type BgldRegister,
  type BgldRegisterReads,
  type BgldVorlage,
} from '../server/utils/laender/bgldLandtag'
import { bgldItemAgeMs, bgldStoredReads } from '../server/utils/laender/bgldLandtagStore'
import { LandEntryError } from '../server/utils/laender/gate'
import type { LgblEntry } from '../server/utils/laender/lgblSearch'
import type { LandDraftRecord } from '../server/utils/laender/texts/stations'
import { UpstreamHttpError } from '../server/utils/upstream/fetch'

// The Landesgesetzblatt's index is a cached Nitro function; no Kundmachung is read here.
vi.mock('../server/utils/laender/lgblIndex', () => ({ lgblRecord: vi.fn() }))
const { comparisonsOf, textSources } = await import('../server/utils/laender/texts/stations')

/* Fetched once on 27.12.2026 through scripts/lib/http.ts (`pnpm harness:bgld-landtag`). */
const item = (number: string) => readFileSync(resolve(__dirname, 'fixtures/landtag-antraege/bgld', `item-${number.replace(' - ', '-')}.html`), 'utf8')
const row = (number: string, betreff: string): BgldRow => ({ number, kind: 'Regierungsvorlage', betreff, unid: number.replace(/\D/g, '').padStart(32, '0') })
const read = (number: string, period = number.startsWith('22') ? 'XXII' : 'XXIII', betreff = 'Gesetzentwurf, mit dem ein Gesetz geändert wird') => parseBgldVorlage(item(number), row(number, betreff), period)

describe('a draft\'s page while the register is not read', () => {
  const enacted = { from: 'ris' } as unknown as NonNullable<LandDraftDetail['enacted']>
  const landtag = (date: string) => ({ decision: { date, vote: null } }) as unknown as LandDraftDetail['landtag']

  const ended = (deadline: string | null) => ({ draft: { deadline } })

  it('says it at the vote where RIS draws the way, at the Vorlage where nothing does', () => {
    expect(bgldUnreadGap({ ...ended('2022-01-31'), enacted, landtag: landtag('2022-04-07') }).chainGap).toMatchObject({ station: 'parlament', kind: 'unavailable' })
    expect(bgldUnreadGap({ ...ended('2026-05-11'), landtag: null }).chainGap).toMatchObject({ station: 'rv', kind: 'unavailable' })
    expect(bgldUnreadGap({ ...ended(null), landtag: null }).chainGap).toMatchObject({ station: 'rv', kind: 'unavailable' })
    expect(landVoteGapDe('bgld', { report: null, decision: { date: '2022-04-07', vote: null } }, 'ris', true)).toMatch(/^Gerade nicht abrufbar: das Register des Burgenländischen Landtags/)
  })

  it('says nothing of a law passed before the register\'s new form: its vote is not read later either', () => {
    expect(bgldUnreadGap({ ...ended('2021-10-01'), enacted, landtag: landtag('2021-12-09') })).toEqual({})
    expect(bgldUnreadGap({ ...ended('2021-10-01'), enacted, landtag: null })).toEqual({})
  })

  it('says of a draft from before the register\'s new form what it says once the register is read', () => {
    const { chainGap } = bgldUnreadGap({ ...ended('2021-05-11'), landtag: null })
    expect(chainGap).toEqual({ station: 'rv', kind: 'notSearched', text: 'Nicht im Monitor: die Regierungsvorlage zu diesem Entwurf. Der Monitor liest das Register des Burgenländischen Landtags ab 25.01.2022.' })
    const old = draft({ deadline: '2021-05-11' })
    expect(bgldWayOf(old, register(), bgldFindsByTitle([old], register()), []).gap).toEqual(chainGap)
  })
})

describe('a Regierungsvorlage of the register', () => {
  it('has its text, committee, report, vote and the motion the plenary voted down', () => {
    const v = read('2100-0343')
    expect(v.text?.label).toMatch(/\(Vert\.?\)\.pdf/)
    expect(v.committee).toBeTruthy()
    expect(v.report?.nr).toMatch(/^\d+$/)
    expect(v.motions).toEqual([expect.objectContaining({ club: 'FPÖ', outcome: 'mehrheitlich abgelehnt', date: '2025-12-11' })])
    expect(v.decision).toMatchObject({ date: '2025-12-11', accepted: true, text: null })
    expect(v.decision?.vote).toMatch(/^Angenommen \(dafür: /)
  })

  it('names the Anlage beside the text, on both sides', () => {
    const v = read('22 - 1230')
    expect(v.annexes.map((a) => a.name)).toEqual(['Anlage 1'])
    // „Gesetz und Anlagen (fertig).pdf" is the text as passed, with its Anlagen in it.
    expect(v.decision?.text?.label).toMatch(/\(fertig\)\.pdf/)
    expect(v.decision?.annexes).toEqual([])
  })

  it('has no Beschluss where the register shows none', () => {
    expect(read('2100-0491').decision).toBeNull()
  })

  it('says of a postponement that it was one, and never the committee\'s words', () => {
    const steps = read('22 - 1990').steps
    expect(steps.at(-1)?.label).toBe('Im Ausschuss vertagt')
    expect(JSON.stringify(steps)).not.toMatch(/Vertagungsgrund/)
  })

  it('refuses another item\'s page', () => {
    expect(() => parseBgldVorlage(item('2100-0343'), row('2100-0491', 'x'), 'XXIII')).toThrow(LandEntryError)
  })

  it('is one of a law only where its Betreff opens with one', () => {
    expect(isBgldLawRow({ betreff: 'Gesetzesentwurf, mit dem …' })).toBe(true)
    expect(isBgldLawRow({ betreff: 'Beschlussantrag, mit dem der Tätigkeitsbericht 2025 nach dem Objektivierungsgesetz zur Kenntnis genommen wird' })).toBe(false)
  })
})

describe('bgldVoteOf', () => {
  const vote = (text: string) => bgldVoteOf({ text })

  it('gives the Klubs, and the deputy without one by name', () => {
    expect(vote('Abstimmungsergebnis: angenommen (dafür: SPÖ ; GRÜNE , dagegen: FPÖ ; ÖVP ) 2100-0343.pdf')).toBe('Angenommen (dafür: SPÖ, GRÜNE; dagegen: FPÖ, ÖVP)')
    // The register writes „Grüne ; Molnár" here, and says the same as elsewhere.
    expect(read('22 - 1230').decision?.vote).toBe('Angenommen (dafür: SPÖ, ÖVP, FPÖ, GRÜNE, Géza Molnár)')
    expect(vote('Abstimmungsergebnis: angenommen (dafür: einstimmig ) x.pdf')).toBe('Einstimmig angenommen')
  })

  it('passes no vote that names a deputy with a Klub: three of the FPÖ\'s, beside Géza Molnár', () => {
    expect(item('22 - 936')).toMatch(/dafür:[^)]*Géza Molnár/)
    expect(read('22 - 936').decision).toMatchObject({ accepted: true, vote: null })
  })

  it('gives each part of a split vote', () => {
    const v = read('22 - 1807').decision!.vote!
    expect(v.split('; ').length).toBeGreaterThan(2)
    expect(v).toMatch(/Gesetz als Ganzes angenommen \(dafür: /)
  })

  it('passes nothing where one word is not known', () => {
    expect(vote('Abstimmungsergebnis: angenommen (dafür: SPÖ ; Liste Burgenland , dagegen: ÖVP )')).toBeNull()
    expect(vote('Abstimmungsergebnis: angenommen (dafür: SPÖ , enthalten: ÖVP )')).toBeNull()
    expect(vote('Getrennte Abstimmung Teil 1 - eine Bemerkung von jemandem: angenommen (dafür: SPÖ )')).toBeNull()
    expect(vote('')).toBeNull()
  })
})

const vorlage = (over: Partial<BgldVorlage>): BgldVorlage => ({
  unid: '0'.repeat(32), number: '2100-0100', period: 'XXIII', title: 'Gesetzesentwurf, mit dem das Burgenländische Jagdgesetz 2017 geändert wird', filed: '2026-05-20',
  text: { label: 'x (Vert.).pdf', url: 'https://ltmobil.bgld-landtag.at/v.pdf' }, annexes: [], committee: 'Rechtsausschuss', report: { nr: '700', date: '2026-06-10', url: 'https://ltmobil.bgld-landtag.at/ab.pdf' }, motions: [],
  decision: { date: '2026-06-25', accepted: true, vote: 'Einstimmig angenommen', text: { label: 'x (fertig).pdf', url: 'https://ltmobil.bgld-landtag.at/f.pdf' }, annexes: [] },
  steps: [{ date: '2026-05-20', label: 'Einbringung', url: null }, { date: '2026-06-25', label: 'Beschluss', url: null }], ...over,
})
const law = (over: Partial<LgblEntry> & { periode?: string | null; ausschuss?: string | null; beschluss?: string } = {}): LgblEntry => ({
  nr: 'LGBl. Nr. 50/2026', typ: 'Landesgesetz', titel: 'Gesetz vom 25. Juni 2026, mit dem das Burgenländische Jagdgesetz 2017 geändert wird', datum: '2026-07-20', url: 'https://ris.example/50',
  meta: { periode: over.periode === undefined ? 'XXIII.' : over.periode, ausschuss: over.ausschuss === undefined ? '0700' : over.ausschuss, beschluss: over.beschluss ?? '2026-06-25' } as LgblEntry['meta'], ...over,
})
const draft = (over: Partial<LandConsultation> = {}): LandConsultation => ({
  id: 'bgld-a', land: 'bgld', kind: 'gesetz', title: 'Entwurf eines Gesetzes, mit dem das Burgenländische Jagdgesetz 2017 geändert wird', startedAt: null, deadline: '2026-05-11', url: 'u', documents: [], active: false, stage: null, ...over,
})
const register = (...vorlagen: BgldVorlage[]): BgldRegister => ({ vorlagen, unread: [], completeFrom: '2022-01-25' })

describe('the join', () => {
  it('has one key for RIS\'s and the register\'s way to name a report', () => {
    expect(bgldReportKey('XXIII.', '0065')).toBe(bgldReportKey('XXIII', '65'))
    expect(bgldReportKey('XXIII', null)).toBeNull()
  })

  it('has one key for the title of a draft and of its Vorlage', () => {
    expect(bgldTitleKey('Entwurf eines Gesetzes, mit welchem das X-Gesetz geändert wird')).toBe(bgldTitleKey('Gesetzesentwurf, mit dem das X-Gesetz geändert wird'))
    expect(bgldTitleKey('Entwurf eines Gesetzes über das Y')).toBe(bgldTitleKey('Gesetzentwurf über das Y'))
  })

  it('ties a law by the committee\'s report, and by nothing else where both name one', () => {
    const v = vorlage({})
    expect(bgldVorlageOfLaw(law(), register(v))).toBe(v)
    expect(bgldVorlageOfLaw(law({ ausschuss: '0701' }), register(v))).toBeNull()
    // The report's numbers begin anew with each period.
    expect(bgldVorlageOfLaw(law({ periode: 'XXII.' }), register(v))).toBeNull()
  })

  it('ties by the day and the title where one side names no report (LGBl. Nr. 100/2024)', () => {
    const v = vorlage({})
    expect(bgldLawOfVorlage(v, [law({ ausschuss: null })])?.nr).toBe('LGBl. Nr. 50/2026')
    expect(bgldLawOfVorlage(v, [law({ ausschuss: null, beschluss: '2026-06-24' })])).toBeNull()
    expect(bgldLawOfVorlage(v, [law({ ausschuss: null, titel: 'Gesetz vom 25. Juni 2026, mit dem das Burgenländische Baugesetz 1997 geändert wird' })])).toBeNull()
  })

  it('finds a Vorlage by the title around the end of the Frist, and leaves it to a later draft of the same title', () => {
    const find = (filed: string, others: LandConsultation[] = []) => bgldFindsByTitle([draft(), ...others], register(vorlage({ filed }))).get('bgld-a')?.state
    expect(find('2026-05-20')).toBe('gefunden')
    expect(find('2026-04-15')).toBe('gefunden')
    // 22 - 1139 came 250 days after the draft of 22 - 908: the next amendment.
    expect(find('2026-10-20')).toBe('keine')
    expect(find('2026-08-20', [draft({ id: 'bgld-b', deadline: '2026-08-10' })])).toBe('keine')
  })

  it('takes none of two near titles, and says why a draft has none', () => {
    const near = (n: number) => vorlage({ number: `2100-010${n}`, title: `Gesetzesentwurf, mit dem das Burgenländische Jagdgesetz 2017 und Wildgesetz geändert werden (${n})` })
    const state = (r: BgldRegister, d = draft({ title: 'Entwurf eines Gesetzes, mit dem das Burgenländische Jagdgesetz 2017 und Wildgesetz geändert werden' })) => bgldFindsByTitle([d], r).get('bgld-a')
    expect(state(register(near(1), near(2)))).toEqual({ state: 'mehrere', numbers: ['2100-0101', '2100-0102'] })
    expect(state(register(), draft())?.state).toBe('keine')
    expect(state(register(), draft({ deadline: '2021-05-11' }))?.state).toBe('vorher')
    expect(state({ ...register(), unread: [{ number: '2100-0103', title: 'Gesetzesentwurf, mit dem das Burgenländische Jagdgesetz 2017 geändert wird' }] }, draft())).toEqual({ state: 'ungelesen', numbers: ['2100-0103'] })
  })
})

describe('one Vorlage, one draft', () => {
  const title = (rest: string) => `Entwurf eines Gesetzes, mit dem das Burgenländische Jagdgesetz 2017${rest}`
  const states = (drafts: LandConsultation[], v: BgldVorlage) => Object.fromEntries([...bgldFindsByTitle(drafts, register(v))].map(([id, f]) => [id, f.state]))

  it('goes to the draft of the same title, not to a near one beside it', () => {
    const near = draft({ id: 'bgld-b', title: title(' und Wildgesetz geändert wird') })
    const v = vorlage({})
    expect(states([near], vorlage({ title: 'Gesetzesentwurf, mit dem das Burgenländische Jagdgesetz 2017 und das Wildgesetz geändert wird' }))).toEqual({ 'bgld-b': 'gefunden' })
    expect(states([draft(), near], v)).toEqual({ 'bgld-a': 'gefunden', 'bgld-b': 'keine' })
  })

  it('goes to nobody where two drafts have it by a near title', () => {
    const laws = ', das Fischereigesetz, das Naturschutzgesetz, das Tourismusgesetz und das Raumplanungsgesetz geändert werden'
    const one = draft({ title: title(`${laws}, Novelle`) })
    const two = draft({ id: 'bgld-b', title: title(`${laws}, Neufassung`) })
    const v = vorlage({ title: `Gesetzesentwurf, mit dem das Burgenländische Jagdgesetz 2017${laws}` })
    expect(states([one], v)).toEqual({ 'bgld-a': 'gefunden' })
    expect(states([one, two], v)).toEqual({ 'bgld-a': 'keine', 'bgld-b': 'keine' })
    // Also where the second draft has another near one besides: it still claims this one.
    const beside = vorlage({ number: '2100-0199', title: `Gesetzesentwurf, mit dem das Burgenländische Jagdgesetz 2017${laws}, Neufassung, Begleitregelungen` })
    const finds = bgldFindsByTitle([one, two], register(v, beside))
    expect([finds.get('bgld-a')?.state, finds.get('bgld-b')?.state]).toEqual(['keine', 'mehrere'])
  })
})

describe('the way', () => {
  const wayOf = (d: LandConsultation, r: BgldRegister, index: LgblEntry[] = []) => bgldWayOf(d, r, bgldFindsByTitle([d], r), index)

  it('keeps the Land\'s Landesgesetzblatt and adds the register\'s steps', () => {
    const stage = { station: 'bgbl' as const, label: 'Kundgemacht', detail: 'LGBl. Nr. 50/2026', date: '2026-07-20' }
    const { chain } = wayOf(draft({ stage }), register(vorlage({ title: 'Gesetzesentwurf über etwas anderes' })), [law()])
    expect(chain?.stage).toBe(stage)
    expect(chain?.procedure.map((s) => [s.station, s.label])).toEqual([
      ['rv', 'Regierungsvorlage, Zahl 2100-0100, eingebracht'], ['parlament', 'Beschluss, einstimmig angenommen'], ['bgbl', 'Kundmachung, LGBl. Nr. 50/2026'],
    ])
    expect(chain?.landtag).toMatchObject({ committee: 'Rechtsausschuss', decision: { date: '2026-06-25', vote: 'Einstimmig angenommen' } })
  })

  it('leaves a number the monitor replaced as it is', () => {
    const stage = { station: 'bgbl' as const, label: 'Kundgemacht', detail: 'LGBl. Nr. 50/2026', date: '2026-07-20', via: 'suche' as const, named: 'LGBl. Nr. 51/2026' }
    expect(wayOf(draft({ stage }), register(vorlage({})), [law()])).toEqual({ chain: null, gap: null })
  })

  it('goes on from the title to the Landesgesetzblatt, over another one the title search found', () => {
    const stage = { station: 'bgbl' as const, label: 'Kundgemacht', detail: 'LGBl. Nr. 9/2026', date: '2026-02-01', via: 'suche' as const }
    expect(wayOf(draft({ stage }), register(vorlage({})), [law()]).chain?.stage).toMatchObject({ station: 'bgbl', detail: 'LGBl. Nr. 50/2026', certainBy: 'ausschussbericht', searched: 'LGBl. Nr. 9/2026' })
    // Without a law of its own the Vorlage's station stands, and the search's find is another draft's.
    expect(wayOf(draft({ stage }), register(vorlage({}))).chain?.stage).toMatchObject({ station: 'parlament', joined: true })
  })

  it('takes RIS\'s day, without a vote, where the register shows no Beschluss yet (2100-0491)', () => {
    const { chain } = wayOf(draft(), register(vorlage({ decision: null, steps: [{ date: '2026-05-20', label: 'Einbringung', url: null }] })), [law()])
    expect(chain?.landtag).toMatchObject({ decision: { date: '2026-06-25', vote: null }, decisionFrom: 'ris' })
    expect(chain?.procedure.find((s) => s.station === 'parlament')?.label).toBe('Beschluss des Landtags, laut Landesgesetzblatt')
  })

  it('says that the Landtag voted a Vorlage down, and gives it no station past the Vorlage', () => {
    const refused = vorlage({ decision: { ...vorlage({}).decision!, accepted: false, vote: 'Abgelehnt (dafür: SPÖ; dagegen: ÖVP, FPÖ, GRÜNE)' } })
    const { chain } = wayOf(draft(), register(refused))
    expect(chain?.stage).toEqual({ station: 'rv', label: 'Im Landtag abgelehnt', detail: null, date: '2026-06-25', refused: true })
    expect(chain?.landtag?.decision).toEqual({ date: '2026-06-25', vote: 'Abgelehnt (dafür: SPÖ; dagegen: ÖVP, FPÖ, GRÜNE)', refused: true })
    expect(chain?.procedure.at(-1)).toEqual({ date: '2026-06-25', label: 'Beschluss, abgelehnt (dafür: SPÖ; dagegen: ÖVP, FPÖ, GRÜNE)', url: null })
    // What the Landtag voted down is no text it passed.
    const record = { draft: { documents: [], stage: chain!.stage }, procedure: chain!.procedure, landtag: chain!.landtag } as unknown as LandDraftRecord
    expect(comparisonsOf('bgld', record, false)).toEqual([])
  })

  it('words a motion as every Land\'s: the Klub moved it', () => {
    const { chain } = bgldChainOf(read('2100-0343'), null, null, null)
    expect(chain?.landtag?.motions.map((m) => m.label)).toEqual(['Abänderungsantrag der FPÖ im Landtag, mehrheitlich abgelehnt'])
  })

  it('says „in Behandlung" of the running period only', () => {
    const open = { decision: null, steps: [{ date: '2026-05-20', label: 'Einbringung', url: null }, { date: '2026-05-21', label: 'Zuweisung an Ausschuss: Rechtsausschuss', url: null }] }
    const running = bgldChainOf(vorlage(open), null, null, null)
    expect(running.chain?.stage).toEqual({ station: 'rv', label: 'Regierungsvorlage', detail: 'Zahl 2100-0100', date: '2026-05-20' })
    expect(running.gap).toBeNull()
    const over = bgldChainOf(vorlage({ ...open, period: 'XXII' }), null, null, null)
    expect(over.chain).toMatchObject({ stage: { joined: true }, landtag: null })
    expect(over.chain?.procedure).toHaveLength(1)
    expect(over.gap).toMatchObject({ station: 'parlament', kind: 'notFound' })
  })

  it('holds the Vorlage against the text as passed, each named without the vote', () => {
    const decided = parseBgldVorlage(item('22 - 1230'), row('22 - 1230', 'Gesetzentwurf, mit dem ein Gesetz geändert wird'), 'XXII')
    const { chain } = bgldChainOf(decided, null, null, null)
    const record = { draft: { documents: [], stage: chain!.stage }, procedure: chain!.procedure, landtag: chain!.landtag } as unknown as LandDraftRecord
    expect(comparisonsOf('bgld', record, false)).toEqual([['rv', 'plenum']])
    const { rv, plenum } = textSources('bgld', record)
    expect([rv?.document.label, plenum?.document.label]).toEqual(['Regierungsvorlage, Zahl 22 - 1230', 'Beschluss vom 26.01.2023'])
  })

  it('gives a list\'s row its station, and leaves the Land\'s own and the running ones', () => {
    const r = register(vorlage({}))
    const named = draft({ id: 'bgld-n', stage: { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 1/2025', date: null } })
    const rows = [draft(), named, draft({ id: 'bgld-r', active: true })]
    const out = bgldListStages(rows, r, bgldFindsByTitle([rows[0]!], r), [])
    expect(out.map((d) => (d.stage && d.stage !== 'unknown' ? d.stage.station : null))).toEqual(['parlament', 'bgbl', null])
  })
})

describe('reading the register', () => {
  const [xxii, xxiii] = BGLD_PERIODS as [(typeof BGLD_PERIODS)[number], (typeof BGLD_PERIODS)[number]]
  const rows = (...numbers: string[]) => numbers.map((n) => row(n, 'Gesetzesentwurf, mit dem ein Gesetz geändert wird'))
  /** `answers`: what an item gives; an Error is thrown. */
  function site(answers: Record<string, BgldVorlage | 'alt' | Error>, asked: string[] = []): BgldRegisterReads {
    return {
      async* pages(period) {
        asked.push(period.name)
        yield Object.keys(answers).filter((n) => n.startsWith('22 ') === (period === xxii)).flatMap((n) => rows(n))
      },
      async item(_, r) {
        asked.push(r.number)
        const a = answers[r.number]!
        if (a instanceof Error) throw a
        return a
      },
    }
  }

  it('ends at the first item in the old page form and says from which day it is whole', async () => {
    const r = await readBgldVorlagen(site({ '2100-0002': vorlage({ filed: '2026-05-20' }), '22 - 900': vorlage({ filed: '2022-01-24' }), '22 - 820': 'alt', '22 - 819': vorlage({}) }))
    expect(r.vorlagen).toHaveLength(2)
    expect(r.completeFrom).toBe('2022-01-25')
  })

  it('names one item it cannot read, and throws at three in a row or a block', async () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const bad = () => new LandEntryError('bgld', 'x')
    const r = await readBgldVorlagen(site({ '2100-0003': vorlage({}), '2100-0002': bad(), '2100-0001': vorlage({}) }))
    expect(r.unread.map((u) => u.number)).toEqual(['2100-0002'])
    await expect(readBgldVorlagen(site({ '2100-0003': bad(), '2100-0002': new UpstreamHttpError(500, 'u'), '2100-0001': bad() }))).rejects.toThrow()
    await expect(readBgldVorlagen(site({ '2100-0003': vorlage({}), '2100-0002': new UpstreamHttpError(403, 'u') }))).rejects.toThrow('403')
    quiet.mockRestore()
  })

  describe('over the store', () => {
    let dir: string
    let before: string | undefined
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'bgld-'))
      before = process.env.BM_STATE_DIR
      process.env.BM_STATE_DIR = dir
    })
    afterEach(() => {
      if (before === undefined) delete process.env.BM_STATE_DIR
      else process.env.BM_STATE_DIR = before
      rmSync(dir, { recursive: true, force: true })
    })

    it('asks a closed period once, of the running one what still moves, and nothing after a restart', async () => {
      let hour = 0
      const now = () => Date.parse('2026-12-27T00:00:00Z') + hour * 3_600_000
      const answers = { '2100-0002': vorlage({ decision: null }), '2100-0001': vorlage({}), '22 - 900': vorlage({ period: 'XXII', filed: '2022-01-24' }), '22 - 820': 'alt' as const }
      const first: string[] = []
      const one = await readBgldVorlagen(bgldStoredReads(site(answers, first), undefined, now))
      expect(first).toEqual(['XXIII', '2100-0002', '2100-0001', 'XXII', '22 - 900', '22 - 820'])
      for (const [after, asked] of [[1, []], [6, ['XXIII', '2100-0002']]] as const) {
        hour = after
        const again: string[] = []
        expect(await readBgldVorlagen(bgldStoredReads(site(answers, again), undefined, now))).toEqual(one)
        expect(again).toEqual(asked)
      }
    })

    it('trusts an item by what it says', () => {
      const now = Date.parse('2026-12-27')
      const passed = (date: string) => vorlage({ decision: { ...vorlage({}).decision!, date } })
      expect(bgldItemAgeMs(vorlage({ decision: null }), '0', now)).toBe(5 * 3_600_000)
      expect(bgldItemAgeMs(vorlage({ decision: null, period: xxii.name }), '0', now)).toBe(Infinity)
      expect(bgldItemAgeMs(passed('2026-12-17'), '0', now)).toBe(2 * 86_400_000)
      expect(bgldItemAgeMs(passed('2026-06-25'), '0', now)).toBe(90 * 86_400_000)
      expect(xxiii.name).toBe('XXIII')
    })
  })
})
