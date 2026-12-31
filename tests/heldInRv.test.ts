import { describe, expect, it } from 'vitest'
import {
  buildHeldIndex,
  draftsHeldIn,
  heldInRvOf,
  heldShare,
  isSibling,
  mayBeHeld,
  standsInOtherRv,
  vorlagenHolding,
  type HeldCandidate,
  type HeldIndexInput,
} from '../server/utils/parliament/heldInRv'
import type { LinkedDraft, WitnessVorlage } from '../server/utils/parliament/namedInRv'
import { lawTextShingles, type LawTextShingles } from '../server/utils/lawtext/textMatch'
import { HELD_IN_RV } from '../shared/utils/heldInRvTable'
import type { HeldInRv, MotionPath, NamedInRv } from '../shared/types'

/**
 * „In 523 d.B. enthalten" (`server/utils/parliament/heldInRv.ts`): each
 * condition of the rule, on texts made of numbered words, named after the
 * real pair that motivated it (`pnpm corpus:rv-enthalten`, 31.12.2026).
 */

/** `n` words of a text of its own, `from` where in it they start. */
const words = (of: string, n: number, from = 0): string => Array.from({ length: n }, (_, i) => `${of}${from + i}`).join(' ')
const read = (text: string): LawTextShingles => lawTextShingles(text)

const rv = (inr: number, date: string): WitnessVorlage => ({ gp: 'XXVIII', inr, citation: `${inr} d.B.`, date, url: `https://www.parlament.gv.at/gegenstand/XXVIII/I/${inr}` })
const me = (inr: number, start = '2026-05-01', deadline: string | null = '2026-05-20'): HeldCandidate => ({ gp: 'XXVIII', inr, start, deadline })
const link = (inr: number): LinkedDraft => ({ gp: 'XXVIII', inr, citation: `${inr}/ME`, title: `Entwurf ${inr}` })

const PAKETSTEUER = words('paket', 200)
const BUDGET = words('budget', 800)

/** An index over given texts: `texts` the drafts', `vorlagen` each with its text and links, `starts` the linked drafts' first days. */
function index(over: {
  candidates?: HeldCandidate[]
  texts: Record<number, string | null>
  vorlagen: { v: WitnessVorlage; text: string | null; linked?: LinkedDraft[] }[]
  starts?: Record<number, string>
  fromRis?: number[]
  fails?: { draft?: number; vorlage?: number }
}) {
  const input: HeldIndexInput = {
    candidates: over.candidates ?? [me(104)],
    vorlagen: over.vorlagen.map((x) => x.v),
    readDraft: async (_gp, inr) => {
      if (over.fails?.draft === inr) throw new Error('503')
      const text = over.texts[inr]
      return { text: text == null ? null : read(text), fromRis: over.fromRis?.includes(inr) ?? false }
    },
    readVorlage: async (v) => {
      if (over.fails?.vorlage === v.inr) throw new Error('503')
      const x = over.vorlagen.find((o) => o.v.inr === v.inr)!
      return { text: x.text === null ? null : read(x.text), linkedDrafts: x.linked ?? [] }
    },
    startOf: (l) => over.starts?.[l.inr] ?? null,
    limit: 2,
  }
  return buildHeldIndex(input)
}

describe('the share a Vorlage holds of a draft', () => {
  it('is the draft\'s, not the Vorlage\'s: 104/ME in the far longer 523 d.B.', () => {
    expect(heldShare(read(PAKETSTEUER), read(`${BUDGET} ${PAKETSTEUER}`))).toBe(1)
    // The other direction carries a part of the draft only.
    expect(heldShare(read(`${BUDGET} ${PAKETSTEUER}`), read(PAKETSTEUER))).toBeNull()
  })

  it('counts from more than half, and says nothing below', () => {
    const three = `${words('paket', 130)} ${words('neu', 70)}`
    expect(heldShare(read(PAKETSTEUER), read(three))).toBeGreaterThan(0.55)
    expect(heldShare(read(PAKETSTEUER), read(`${words('paket', 90)} ${words('neu', 110)}`))).toBeNull()
  })

  it('needs one longer passage: a yearly law on the last one\'s template shares its phrases only', () => {
    // Every fortieth word another one: most five-word runs agree, no passage does.
    const template = Array.from({ length: 400 }, (_, i) => (i % 40 === 0 ? `jahr${i}` : `paket${i}`)).join(' ')
    expect(heldShare(read(words('paket', 400)), read(template))).toBeNull()
  })

  it('judges no text of a few words', () => {
    expect(heldShare(read(words('paket', 50)), read(PAKETSTEUER))).toBeNull()
  })
})

describe('which drafts may be „enthalten" at all', () => {
  const closed = { active: false, hasRv: false, coverage: 'linked' as const, motionPath: null }
  const motion = (draftShare: number) => ({ motion: { gp: 'XXVI', inr: 262, citation: '262/A' }, draftShare, motionShare: 0.9 }) as unknown as MotionPath
  it('a closed one without a Vorlage, in a period whose links exist', () => {
    expect(mayBeHeld(closed)).toBe(true)
    expect(mayBeHeld({ ...closed, active: true })).toBe(false)
    expect(mayBeHeld({ ...closed, hasRv: true })).toBe(false)
    expect(mayBeHeld({ ...closed, coverage: 'unknown' })).toBe(false)
  })
  it('27/ME XXVI, a quarter of which went into 262/A, but none a motion carries', () => {
    expect(mayBeHeld({ ...closed, motionPath: motion(0.25) })).toBe(true)
    expect(mayBeHeld({ ...closed, motionPath: motion(0.95) })).toBe(false)
  })
})

describe('the sibling: a linked draft that explains the text', () => {
  const text = read(PAKETSTEUER)
  it('is one begun by the end of this Begutachtung that holds the text too (1/ME and 3/ME XXVII)', () => {
    expect(isSibling({ ...me(3), text }, { start: '2026-05-05', text })).toBe(true)
    expect(isSibling({ ...me(3), text }, { start: '2026-05-05', text: read(BUDGET) })).toBe(false)
  })
  it('is none that began later: the text went on through it (57/ME → 83/ME XXVII)', () => {
    expect(isSibling({ ...me(57), text }, { start: '2026-05-21', text })).toBe(false)
  })
  it('is assumed where that cannot be known', () => {
    expect(isSibling({ ...me(3), text }, { start: '2026-05-05', text: null })).toBe(true)
    expect(isSibling({ ...me(3), text }, { start: null, text })).toBe(true)
    expect(isSibling({ ...me(3, '2026-05-01', null), text }, { start: '2027-01-01', text })).toBe(true)
  })
})

describe('the period\'s index', () => {
  const budget = { v: rv(523, '2026-06-10'), text: `${BUDGET} ${PAKETSTEUER}`, linked: [link(116)] }
  const texts = { 104: PAKETSTEUER, 116: BUDGET }
  const starts = { 116: '2026-05-02' }

  it('names the Vorlage, the share, whom Parliament links it to, and where the text was read', async () => {
    expect((await index({ texts, starts, vorlagen: [budget] })).held[104]).toEqual({
      rv: { gp: 'XXVIII', inr: 523, citation: '523 d.B.', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/523', date: '2026-06-10' },
      draftShare: 1,
      linkedDrafts: [link(116)],
    })
    expect((await index({ texts, starts, vorlagen: [budget], fromRis: [104] })).held[104]?.draftSource).toBe('ris')
  })

  it('takes a Vorlage linked to no draft (108 d.B. XXVI)', async () => {
    expect((await index({ texts, vorlagen: [{ ...budget, linked: [] }] })).held[104]?.linkedDrafts).toEqual([])
  })

  it('names none whose text the Vorlage has from a sibling, and reports it', async () => {
    const r = await index({ texts: { ...texts, 116: PAKETSTEUER }, starts, vorlagen: [budget] })
    expect(r.held).toEqual({})
    expect(r.siblings).toEqual([{ inr: 104, vorlage: '523 d.B.', draftShare: 1, sibling: '116/ME' }])
  })

  it('passes over a Vorlage older than the Begutachtung, and the draft\'s own', async () => {
    expect((await index({ texts, starts, vorlagen: [{ ...budget, v: rv(523, '2026-04-30') }] })).held).toEqual({})
    expect((await index({ texts, starts, vorlagen: [{ ...budget, linked: [link(116), link(104)] }] })).held).toEqual({})
  })

  it('takes the Vorlage that holds more, and of two alike the earlier, whatever the order', async () => {
    const part = { v: rv(500, '2026-05-30'), text: words('paket', 150), linked: [] }
    const again = { v: rv(600, '2026-07-10'), text: PAKETSTEUER, linked: [] }
    for (const vorlagen of [[budget, part, again], [again, part, budget]]) {
      expect((await index({ texts, starts, vorlagen })).held[104]?.rv.citation).toBe('523 d.B.')
    }
  })

  it('is not whole where a text could not be fetched, and names the Vorlagen without one', async () => {
    expect((await index({ texts, starts, vorlagen: [budget] })).complete).toBe(true)
    expect((await index({ texts, starts, vorlagen: [budget], fails: { draft: 104 } })).complete).toBe(false)
    expect((await index({ texts, starts, vorlagen: [budget], fails: { vorlage: 523 } })).complete).toBe(false)
    const none = await index({ texts, starts, vorlagen: [{ ...budget, text: null }] })
    expect(none).toMatchObject({ held: {}, complete: true, unread: ['523 d.B.'] })
  })
})

describe('the measured table behind the index', () => {
  it('holds 104/ME and 110/ME XXVIII in 523 d.B.', () => {
    expect(HELD_IN_RV.XXVIII?.[104]).toMatchObject({ rv: { citation: '523 d.B.' }, linkedDrafts: [{ citation: '116/ME' }] })
    expect(HELD_IN_RV.XXVIII?.[110]?.rv.citation).toBe('523 d.B.')
  })
  it('holds no draft that Parliament links to that Vorlage, and no share below the rule', () => {
    for (const [gp, rows] of Object.entries(HELD_IN_RV)) {
      for (const [inr, h] of Object.entries(rows)) {
        expect(h.linkedDrafts.some((l) => l.gp === gp && l.inr === Number(inr)), `${inr}/ME ${gp}`).toBe(false)
        expect(h.draftShare, `${inr}/ME ${gp}`).toBeGreaterThanOrEqual(0.55)
      }
    }
  })
  it('answers where the index does not, and the index comes first', () => {
    expect(heldInRvOf('XXVI', 27, null)?.rv.citation).toBe('108 d.B.')
    expect(heldInRvOf('XXVI', 27, {})?.rv.citation).toBe('108 d.B.')
    expect(heldInRvOf('XXVI', 1, null)).toBeNull()
    const live = { ...HELD_IN_RV.XXVIII![104]!, draftShare: 0.9 } satisfies HeldInRv
    expect(heldInRvOf('XXVIII', 104, { 104: live })).toBe(live)
  })
})

/* The same finding from the Vorlage's side (31.12.2026): 367 d.B. XXVI read
 * „kein Ministerialentwurf" beside a draft page that said 73 % of 94/ME
 * stands in it. */
describe('what the Vorlage\'s side and a later draft read of it', () => {
  const live = { 200: { ...HELD_IN_RV.XXVIII![104]!, rv: { ...HELD_IN_RV.XXVIII![104]!.rv, inr: 900, citation: '900 d.B.' } } }

  it('is every draft a Vorlage holds, by number, from the table and the running index', () => {
    expect(draftsHeldIn('XXVI', 367, null).map((d) => d.inr)).toEqual([94])
    expect(draftsHeldIn('XXVI', 108, null).map((d) => d.inr)).toEqual([27, 28, 30, 31, 32, 33])
    expect(draftsHeldIn('XXVIII', 900, live)).toEqual([{ gp: 'XXVIII', inr: 200, draftShare: HELD_IN_RV.XXVIII![104]!.draftShare }])
    expect(draftsHeldIn('XXVIII', 900, null)).toEqual([])
    // The same number in another period is another Vorlage.
    expect(draftsHeldIn('XXVII', 367, null)).toEqual([])
  })
  it('is the set of the period\'s Vorlagen that hold one', () => {
    expect(vorlagenHolding('XXVI', null).has(108)).toBe(true)
    expect(vorlagenHolding('XXVI', null).has(109)).toBe(false)
    expect([...vorlagenHolding('XXVIII', live)].sort()).toEqual([523, 900])
    expect(vorlagenHolding('XXV', null).size).toBe(0)
  })
  it('keeps a predecessor from being called „ohne Regierungsvorlage", named or held (7/ME XXVI)', () => {
    expect(standsInOtherRv('XXVI', 7, null)).toBe(true)
    expect(standsInOtherRv('XXVI', 1, null)).toBe(false)
    expect(standsInOtherRv('XXVI', 1, { named: { 1: {} as NamedInRv }, held: null })).toBe(true)
    expect(standsInOtherRv('XXVIII', 200, { named: null, held: live })).toBe(true)
  })
})
