/**
 * The strip, the name of the station its yellow dot marks and the chip „Neu"
 * (`standLineOf`), at the top left of a list's row (`EntryPathLine`); the Stand
 * box at the row's right holds none of them (`EntryState`).
 *
 * The list's rule says what is new and the page rail's which dot is marked,
 * and they are two rules. So every pair the adapters can bring together is
 * read by hand once, here, with the sentence that makes it true; a pair
 * nobody has read fails.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type {
  AntragRow,
  ClosedOutcome,
  DraftChain,
  DraftSummary,
  FederalLaw,
  LandAntrag,
  LandCode,
  LandConsultation,
  LandLaw,
  LandStage,
  OpenVorlage,
  RisConsultation,
  TreatyRow,
} from '../shared/types'
import { todayIso } from '../shared/utils/format'
import { LAND_CODES } from '../shared/utils/laender'
import { type NewMark, standLineOf } from '../app/utils/entryNew'
import type { EntryPath } from '../app/utils/entryPath'
import { RAIL_DOT_SMALL } from '../app/utils/railMarks'
import {
  type EntryView,
  viewOfAntrag,
  viewOfDraft,
  viewOfLand,
  viewOfLandAntrag,
  viewOfLandLaw,
  viewOfLaw,
  viewOfRis,
  viewOfTreaty,
  viewOfVorlage,
} from '../app/utils/entryView'
import { hitOfEntry } from '../app/utils/siteSearch'
import { draftSummary, risConsultation } from './helpers/builders'

const TODAY = todayIso()
const PARLIAMENT = 'https://www.parlament.gv.at/gegenstand'
const BGBL = 'Bundesgesetzblatt I Nr. 69/2026'

/* ------------------------------------------------------------------ *
 * Every row an adapter can make new, each dated today
 * ------------------------------------------------------------------ */

const draft = (over: Partial<DraftSummary> = {}): DraftSummary =>
  draftSummary({ gp: 'XXVIII', arrivedAt: '2026-05-04', deadline: '2026-06-15', active: false, ...over })
const chain = (over: Partial<DraftChain>): DraftChain =>
  ({ station: 'rv', rvCitation: '594 d.B.', rvDate: '2026-08-05', bgblNumber: null, filingOpen: false, ...over })

const draftRowsNew = (): EntryView[] => {
  const none = chain({ station: 'begutachtung', rvCitation: null, rvDate: null })
  const closed = [
    chain({ rvDate: TODAY }),
    chain({ rvDate: TODAY, filingOpen: true }),
    chain({ rvDate: TODAY, rvGpEnded: true }),
    chain({ station: 'parlament', decidedAt: TODAY }),
    chain({ station: 'parlament', decidedAt: TODAY, filingOpen: true, bundesratArrivedAt: TODAY }),
    ...(['pending', 'lapsed', 'upheld'] as const).map((outcome) =>
      chain({ station: 'parlament', decidedAt: TODAY, bundesratObjection: { outcome, date: TODAY } } as unknown as Partial<DraftChain>)),
    chain({ station: 'parlament', decidedAt: TODAY, notPromulgated: { date: TODAY, reason: 'formfehler', successorAntrag: null } } as unknown as Partial<DraftChain>),
    chain({ station: 'bgbl', bgblNumber: BGBL, bgblDate: TODAY }),
    chain({ station: 'bgbl', rvCitation: null, rvDate: null, bgblNumber: BGBL, bgblDate: TODAY, motionCitation: '1065/A' }),
  ]
  const outcomes = [
    { rvCitation: '594 d.B.', rvDate: TODAY, bgblNumber: null },
    { rvCitation: '594 d.B.', rvDate: '2026-08-05', bgblNumber: BGBL, bgblDate: TODAY },
    { rvCitation: null, rvDate: null, bgblNumber: BGBL, bgblDate: TODAY },
  ] as unknown as ClosedOutcome[]
  return [
    ...[undefined, none, chain({})].map((c) => viewOfDraft(draft({ active: true, arrivedAt: TODAY, deadline: '2099-01-01', ...(c ? { chain: c } : {}) }))),
    ...closed.map((c) => viewOfDraft(draft({ chain: c }))),
    ...outcomes.map((o) => viewOfDraft(draft(), o)),
  ]
}

const risRowsNew = (): EntryView[] => [
  ...(['gesetz', 'verordnung'] as const).map((kind) => viewOfRis(risConsultation({ kind, active: true, startedAt: TODAY, deadline: '2099-01-01' }))),
  // A Verordnung's only: the search for a Kundmachung reads Teil II and skips every other record (`getBgblOutcomesForGp`).
  viewOfRis(risConsultation({ kind: 'verordnung', active: false, outcome: { state: 'kundgemacht', nummer: 'BGBl. II Nr. 50/2026', datum: TODAY, url: null, days: 12 } as RisConsultation['outcome'] })),
]

const vorlageRowsNew = (): EntryView[] => (['regierungsvorlage', 'ausschussantrag', 'bundesratsantrag'] as const).flatMap((kind) =>
  (['none', 'committee', 'unknown', 'draft'] as const).flatMap((c) => ([undefined, 'rv', 'parlament'] as const).map((station) => viewOfVorlage({
    kind, citation: '589 d.B.', title: 'Gesetz', date: TODAY, parliamentUrl: `${PARLIAMENT}/XXVIII/I/589`, statementCount: 1, station,
    consultation: { kind: c, ...(c === 'draft' ? { citation: '97/ME', path: '/bund/entwuerfe/XXVIII/97' } : {}) } as OpenVorlage['consultation'],
  }))))

const law = (kind: FederalLaw['item']['kind'], consultation: FederalLaw['consultation'] = 'none'): FederalLaw => ({
  bgblNumber: 'BGBl. I Nr. 56/2026', bgblDate: TODAY, title: 'Gesetz', consultation, committee: null, decidedAt: '2026-10-10',
  item: { kind, gp: 'XXVIII', inr: 408, citation: '408', parliamentUrl: `${PARLIAMENT}/XXVIII/A/408` },
})
const lawRowsNew = (): EntryView[] => (['rv', 'antrag'] as const).flatMap((kind) =>
  (['none', 'committee', 'exempt', 'unknown'] as const).map((c) => viewOfLaw(law(kind, c))))

const ANTRAG_STATES = ['open', 'pending', 'pending-unverified', 'rejected', 'withdrawn', 'merged', 'decided', 'promulgated', 'lapsed', 'ended'] as const
const antragRowsNew = (): EntryView[] => (['initiativantrag', 'ausschussantrag'] as const).flatMap((kind) => ANTRAG_STATES.flatMap((state) => {
  const a = {
    kind, gp: 'XXVIII', inr: 408, citation: '408/A', title: 'Gesetz', moverClubs: null, date: TODAY, parliamentUrl: `${PARLIAMENT}/XXVIII/A/408`, state,
    bgbl: state === 'promulgated' ? { number: 'BGBl. I Nr. 56/2026', date: TODAY } : null, mergedWith: null, statementCount: null, statementCountState: 'unasked',
  } as AntragRow
  return [viewOfAntrag(a), ...(state === 'promulgated' ? [viewOfAntrag(a, law('antrag'))] : [])]
}))

const treatyRowsNew = (): EntryView[] => (['pending', 'approved', 'unlisted', 'lapsed', 'promulgated'] as const).map((state) => viewOfTreaty({
  gp: 'XXVIII', inr: 119, citation: '119 d.B.', title: 'Abkommen', date: TODAY, parliamentUrl: `${PARLIAMENT}/XXVIII/I/119`, treatyKind: 'staatsvertrag', state,
  bgbl: state === 'promulgated' ? { number: 'BGBl. III Nr. 66/2026', date: TODAY } : null,
} as TreatyRow))

const land = (code: LandCode, over: Partial<LandConsultation>): LandConsultation => ({
  id: 'x', land: code, kind: 'gesetz', title: 'Gesetz', url: 'https://example.invalid', active: false, startedAt: '2026-01-05', deadline: '2026-02-16', documents: [], ...over,
} as LandConsultation)
/** How each station can stand in a record: joined by our own search, refused by the Landtag, a Kundmachung found by our search. */
const STAGE_VARIANTS: Record<LandStage['station'], Partial<LandStage>[]> = {
  rv: [{}, { joined: true }, { refused: true }],
  parlament: [{}, { joined: true }],
  bgbl: [{}, { via: 'suche' }, { via: 'suche', certainBy: 'vorlage' }, { via: 'suche', certainBy: 'beschluss' }],
}
const landRowsNew = (): EntryView[] => LAND_CODES.flatMap((code) => (['gesetz', 'verordnung'] as const).flatMap((kind) => [
  // A Begutachtung that began this week, by what the Land's record follows.
  ...([undefined, null, 'unknown'] as const).map((stage) => viewOfLand(land(code, { kind, active: true, startedAt: TODAY, deadline: '2099-01-01', stage }))),
  // A station reached this week, after the Frist and, for a Vorlage that came early, inside it.
  ...[false, true].flatMap((active) => (['rv', 'parlament', 'bgbl'] as const).flatMap((station) => STAGE_VARIANTS[station]
    .map((s) => viewOfLand(land(code, { kind, active, stage: { station, label: '', detail: station === 'bgbl' ? 'LGBl. Nr. 1/2026' : null, date: TODAY, ...s } as LandStage }))))),
]))

const landLawRowsNew = (): EntryView[] => ([{ kind: 'vorlage', number: '12', url: null }, { kind: 'antrag', number: '80', url: null }, null] as LandLaw['route'][]).flatMap((route) =>
  ([{ kind: 'none' }, { kind: 'consulted', by: 'heading' }, { kind: 'silent', reason: 'unsupported' }, { kind: 'silent', reason: 'pending' }] as LandLaw['begutachtung'][]).map((begutachtung) => viewOfLandLaw({
    land: 'sbg', nr: 'LGBl. Nr. 144/2026', year: 2026, number: 144, typ: 'Landesgesetz', title: 'Gesetz', shortTitle: null, date: TODAY, decidedAt: '2026-10-10',
    url: null, route, begutachtung, registerCovers: true,
  } as LandLaw)))

const landAntragRowsNew = (): EntryView[] => (['open', 'committee', 'decided', 'rejected', 'withdrawn', 'ended', 'promulgated', 'unknown'] as const).map((state) => viewOfLandAntrag({
  land: 'stmk', id: '1784-1', number: 'EZ 1784/1', period: 'XIX. GP', title: 'Gesetz', date: TODAY, clubs: ['KPÖ'], state, stateLabel: '', stateDate: TODAY,
  committee: null, url: 'https://example.invalid', lgbl: null,
} as LandAntrag))

const NEW_ROWS: Record<string, () => EntryView[]> = {
  viewOfDraft: draftRowsNew,
  viewOfRis: risRowsNew,
  viewOfVorlage: vorlageRowsNew,
  viewOfLaw: lawRowsNew,
  viewOfAntrag: antragRowsNew,
  viewOfTreaty: treatyRowsNew,
  viewOfLand: landRowsNew,
  viewOfLandLaw: landLawRowsNew,
  viewOfLandAntrag: landAntragRowsNew,
}

/** What is new → the station the dot marks. */
const pairOf = (v: EntryView) => `${v.newMark!.word} → ${v.path!.find((d) => d.marked)!.name}`

/** Read one by one on 27.12.2026: „Neu: <Station>" is a true sentence, because … */
const TRUE_PAIRS: Record<string, string> = {
  'Begutachtung → Begutachtung': 'the Begutachtung began this week and runs',
  'Regierungsvorlage → Parlament': 'the day is the Vorlage\'s Einlangen im Nationalrat: that day it entered Parliament',
  'Regierungsvorlage → Regierungsvorlage': 'the Vorlage came this week and its period ended with it: it is the last station it reached',
  'Parlament → Parlament': 'the day is the Nationalrat\'s Beschluss: the station is reached, as the strip says it („Erreicht: … Parlament"); the line below names the Beschluss',
  'Bundesgesetzblatt → Bundesgesetzblatt': 'the day is the Kundmachung\'s issue day',
  'Ausschussantrag → Parlament': 'a committee\'s motion is in the house from the day it is moved',
  'Gesetzesantrag des Bundesrates → Parlament': 'the day is its Einlangen im Nationalrat',
  'Initiativantrag → Parlament': 'a motion is in the house from the day it is brought in',
  'Regierungsvorlage → Landtag': 'the day is the Vorlage\'s arrival in the Landtag; a refused one\'s is the Landtag\'s Beschluss on it, which the line below names',
  'Initiativantrag → Landtag': 'a motion is in the Landtag from the day it is brought in',
  'Landesgesetzblatt → Landesgesetzblatt': 'the day is the Kundmachung\'s issue day',
  'Landtag → Landtag': 'the Landtag passed it this week and the row cannot say what came after (our own join ends at the Beschluss, or the search for the Landesgesetzblatt did not answer): the dot stays on the Landtag, the last station proven',
}

/** „Neu" would be false of the marked name, so the chip says its own word. */
const FALSE_PAIRS: Record<string, string> = {
  'Landtag → Landesgesetzblatt': 'the Landtag passed it this week; the dot stands on the Landesgesetzblatt it waits for („bisher keine Kundmachung")',
  'Regierungsvorlage → Begutachtung': 'the Vorlage came while the Frist runs, and the Begutachtung did not begin this week',
  'Landtag → Begutachtung': 'as above, for a Beschluss inside the Frist',
  'Landesgesetzblatt → Begutachtung': 'as above, for a Kundmachung inside the Frist',
}

describe('„Neu" beside the name of the marked station', () => {
  const rows = Object.entries(NEW_ROWS).map(([adapter, make]) => ({ adapter, rows: make().filter((v) => v.newMark) }))
  const drawn = rows.flatMap((a) => a.rows).filter((v) => v.path)

  it('has a new row of every adapter in the walk, with a strip', () => {
    for (const a of rows) expect(a.rows.filter((v) => v.path).length, a.adapter).toBeGreaterThan(0)
  })

  it('brings together only pairs somebody has read, and every pair listed occurs', () => {
    expect([...new Set(drawn.map(pairOf))].sort()).toEqual([...Object.keys(TRUE_PAIRS), ...Object.keys(FALSE_PAIRS)].sort())
  })

  it('is the bare word where it is true, and keeps its own word where it is not', () => {
    for (const v of drawn) {
      const pair = pairOf(v)
      const name = v.path!.find((d) => d.marked)!.name
      expect(standLineOf(v.path, v.newMark), pair).toEqual({ chip: pair in TRUE_PAIRS ? 'Neu' : `Neu: ${v.newMark!.word}`, name, isNameNew: pair in TRUE_PAIRS })
    }
  })

  it('stands beside its own word on a row without a strip', () => {
    const bare = rows.flatMap((a) => a.rows).filter((v) => !v.path)
    expect(bare.length).toBeGreaterThan(0)
    for (const v of bare) expect(standLineOf(v.path, v.newMark)).toEqual({ chip: 'Neu', name: v.newMark!.word, isNameNew: true })
    // A „Gesetzesentwurf" of RIS has a rail on its page (`risLawStations`) and so a strip; without it here, by hand.
    expect(standLineOf(null, viewOfRis(risConsultation({ kind: 'gesetz', active: true, startedAt: TODAY, deadline: '2099-01-01' })).newMark)).toEqual({ chip: 'Neu', name: 'Begutachtung', isNameNew: true })
  })

  it('is heard as one sentence with the name it speaks of, and as its own where it does not, by the line and not by its wording', () => {
    const way = readFileSync(new URL('../app/components/entry/EntryPathLine.vue', import.meta.url), 'utf8').split('<template>')[1]!
    expect(way).toContain(`{{ line.isNameNew ? ': ' : '. ' }}`)
    expect(way).not.toMatch(/line\.chip ===/)
  })
})

describe('the line on a row that is not new', () => {
  it('names the marked station, and is absent without a strip', () => {
    const v = viewOfLaw({ ...law('rv'), bgblDate: '2026-01-05' })
    expect(v.newMark).toBeNull()
    expect(standLineOf(v.path, v.newMark)).toEqual({ chip: null, name: 'Bundesgesetzblatt', isNameNew: false })
    expect(standLineOf(null, null)).toBeNull()
    expect(standLineOf(undefined, undefined)).toBeNull()
  })

  it('never says „Neu" of a dot that marks nothing', () => {
    const nowhere: EntryPath = [{ id: 'parlament', name: 'Parlament', state: 'never', marked: false }]
    const mark: NewMark = { station: 'bgbl', word: 'Bundesgesetzblatt' }
    expect(standLineOf(nowhere, null)).toEqual({ chip: null, name: null, isNameNew: false })
    expect(standLineOf(nowhere, mark)).toEqual({ chip: 'Neu', name: 'Bundesgesetzblatt', isNameNew: true })
  })
})

describe('where a row says it', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

  it('is the way at the row\'s top left alone, on the list, and never the box; a hit of the search carries the way and no „Neu"', () => {
    const v = viewOfLaw(law('rv'))
    expect(v.newMark).not.toBeNull()
    expect(hitOfEntry(v)).toMatchObject({ path: v.path })
    expect(hitOfEntry(v)).not.toHaveProperty('newMark')
    const template = read('app/components/entry/EntryItem.vue').split('<template>').slice(1).join('')
    expect(template.match(/newMark/g)).toHaveLength(1)
    expect(template).toMatch(/<EntryPathLine [^>]*:new-mark=/)
    expect(template).toMatch(/<EntryState :state="entry\.state" \/>/)
    // Neither as a prop nor in the template; the comment may name the line that has them (`EntryPathLine`).
    expect(read('app/components/entry/EntryState.vue')).not.toMatch(/\bpath\b|new-?mark/i)
    const hits = read('app/components/search/SearchHitList.vue')
    expect(hits).toMatch(/<EntryPathLine :path="row\.hit\.path"/)
    expect(hits).not.toMatch(/new-?mark/i)
  })
})

/* ------------------------------------------------------------------ *
 * On every ground of the row
 * ------------------------------------------------------------------ */

describe('contrast of the chip and the name, computed from the tokens', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const theme = read('app/assets/css/theme.css')
  const way = read('app/components/entry/EntryPathLine.vue')

  // As in `entryPath.test.ts`, which computes the strip's marks.
  type Rgb = readonly [number, number, number]
  const token = (name: string): Rgb => {
    const hex = new RegExp(`--color-${name}: #([0-9a-f]{6});`).exec(theme)?.[1]
    if (!hex) throw new Error(`no hex token --color-${name}`)
    return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb
  }
  const over = (top: Rgb, alpha: number, ground: Rgb): Rgb => top.map((c, i) => c * alpha + ground[i]! * (1 - alpha)) as unknown as Rgb
  const luminance = (c: Rgb) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as unknown as Rgb
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: Rgb, b: Rgb) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
    return (hi + 0.05) / (lo + 0.05)
  }

  /** The row's own ground (`EntryPathLine`): a white row or the page, at rest and hovered. */
  const hover = Number(/--color-hover: color-mix\(in srgb, var\(--color-ink\) (\d+)%/.exec(theme)![1]) / 100
  const grounds = [['surface', token('surface')] as const, ['page', token('page')] as const]
    .flatMap(([name, rgb]) => [{ name, rgb }, { name: `${name}, hovered`, rgb: over(token('ink'), hover, rgb) }])
  const chip = /<span v-if="line\.chip" class="([^"]+)"/.exec(way)![1]!.split(' ')
  const line = /<div v-if="line" class="([^"]+)"/.exec(way)![1]!.split(' ')
  const colour = (prefix: 'bg' | 'text', classes: string[]) =>
    token(classes.map((c) => new RegExp(`^${prefix}-(ink|ink-secondary|mark|mark-wash|surface)$`).exec(c)?.[1]).find((c) => c)!)

  it('reads the word in the chip at 7:1 and the name on every ground at 7:1', () => {
    const ink = colour('text', line)
    expect(contrast(ink, colour('bg', chip))).toBeGreaterThanOrEqual(7)
    expect(grounds).toHaveLength(4)
    for (const g of grounds) expect(contrast(ink, g.rgb), g.name).toBeGreaterThanOrEqual(7)
  })

  it('is a highlight in the marked dot\'s own yellow, without an edge', () => {
    expect(colour('bg', chip)).toEqual(colour('bg', RAIL_DOT_SMALL.marked.split(' ')))
    expect(chip.filter((c) => c.startsWith('border'))).toEqual([])
  })
})
