/**
 * „In 523 d.B. enthalten" — a Ministerialentwurf that Parliament links to
 * no Regierungsvorlage, whose Gesetzestext stands word for word in the
 * Vorlage of another draft (31.12.2026). The second witness beside the
 * title one (`namedInRv.ts`), and the stronger claim: the title says the
 * Vorlage speaks of the draft, the wording that its text is in there.
 *
 * WHY. 104/ME XXVIII (the Paketsteuer) read „Bisher keine Regierungsvorlage"
 * while 83 % of its text stood in the Budgetbegleitgesetz, 523 d.B., which
 * Parliament links to 116/ME alone. Six drafts of GP XXVI went into 108
 * d.B. together, which is linked to none.
 *
 * THE RULE, all five or nothing:
 *  1. closed, no linked Vorlage, a period whose links exist, no motion that
 *     carries the draft (`mayBeHeld`). Two things that keep the title
 *     witness out do not: a later draft of the same title, for „Schul-
 *     organisationsgesetz, Schulunterrichtsgesetz u.a., Änderung" is every
 *     second Schul-Novelle's (7/ME XXVI, whose text is in 107 d.B.), and a
 *     motion with a part of the text (27/ME XXVI: a quarter in 262/A, 81 %
 *     in 108 d.B.);
 *  2. a text of at least `MIN_JUDGED_SHINGLES`, and a Vorlage of the same
 *     period that arrived on the day the Begutachtung began or later;
 *  3. at least `STRONG_SHARE` of the DRAFT stands in the Vorlage. The other
 *     direction, a small Vorlage out of a large draft, is not judged: it
 *     would carry a part, and the state would say more than that;
 *  4. a passage of `SHARED_PASSAGE` words both share, as for the motions
 *     (`routeMatch.ts`), so a yearly law on one template is no match;
 *  5. the Vorlage does not have that text from a SIBLING (`isSibling`): a
 *     draft Parliament links it to, whose Begutachtung had begun before
 *     this one's was over, and which holds the text too. 3/ME XXVII
 *     (Bilanzbuchhaltungsgesetz) stands at 60 % in 107 d.B., the Vorlage
 *     of 1/ME (Wirtschaftstreuhandberufsgesetz): two laws on one model,
 *     and until its own Vorlage came the page would have sent the reader
 *     to the wrong law. A linked draft that began LATER is no sibling: the
 *     text went on through it (57/ME XXVII → 83/ME → 849 d.B.).
 * The Vorlage that holds the most of the draft is the one; of two that hold
 * the same, the earlier.
 *
 * NO WINDOW AFTER THE FRIST, unlike the title's: there the window keeps a
 * law's name from being taken for a draft's, here the wording is the proof.
 *
 * WHAT IT DOES NOT CLAIM is the title witness's list too: no § comparison
 * (the Vorlage holds other drafts' text), no later station, no part in the
 * base rates.
 *
 * Measured over GP XXVI to XXVIII (`pnpm corpus:rv-enthalten`): what it
 * accepts and rejects is in the script's report, each accepted draft read
 * by hand.
 *
 * PURE MODULE — relative imports only: the server's index
 * (`namedInRvIndex.ts`) and the corpus script run the same functions.
 */
import type { ChainCoverage, HeldInRv, MotionPath, NamedInRv } from '../../../shared/types'
import { HELD_IN_RV } from '../../../shared/utils/heldInRvTable'
import { carriesDraft } from '../../../shared/utils/motionPath'
import { FLOOR_SHARE, MIN_JUDGED_SHINGLES, SHARED_PASSAGE, STRONG_SHARE, longestSharedPassage, sharesOf, type LawTextShingles } from '../lawtext/textMatch'
import { mapWithConcurrency } from '../pool'
import type { LinkedDraft, WitnessVorlage } from './namedInRv'

/** Which drafts of a period another draft's Vorlage names, and which it holds; each half null where its own scan was not whole. */
export interface OtherRvIndex {
  named: Record<number, NamedInRv> | null
  /** The running period's; empty for a closed one, whose table answers (`heldInRvOf`). */
  held: Record<number, HeldInRv> | null
}

/** A draft whose text is looked for. */
export interface HeldCandidate {
  gp: string
  inr: number
  /** The day the Begutachtung began, ISO. */
  start: string
  /** The Fristende, ISO, or null. */
  deadline: string | null
}

/** A draft's Gesetzestext; `text` null where none can be read for good. */
export interface ReadDraftText {
  text: LawTextShingles | null
  /** Read from RIS, Parliament having it as a PDF alone. */
  fromRis: boolean
}

export interface HeldIndexInput {
  candidates: readonly HeldCandidate[]
  /** List 101 of the period. */
  vorlagen: readonly WitnessVorlage[]
  /** Throws on a failed fetch: a fact about the moment, never about the text. */
  readDraft: (gp: string, inr: number) => Promise<ReadDraftText>
  /** The Vorlage's Gesetzestext (null: none to read) and whom Parliament links it to. Throws on a failed fetch. */
  readVorlage: (v: WitnessVorlage) => Promise<{ text: LawTextShingles | null; linkedDrafts: LinkedDraft[] }>
  /** The day a linked draft's Begutachtung began; null where the period's list does not hold it. */
  startOf: (l: LinkedDraft) => string | null
  /** Vorlagen read at once; each text is let go once it is compared. */
  limit: number
}

export interface HeldIndexResult {
  /** Draft `inr` → its state. */
  held: Record<number, HeldInRv>
  /** False where a text could not be fetched: a further draft, or a fuller Vorlage, may be missing. */
  complete: boolean
  /** Matches a sibling explains (condition 5) — for the corpus. */
  siblings: { inr: number; vorlage: string; draftShare: number; sibling: string }[]
  /** Vorlagen without a Gesetzestext to read — for the corpus. */
  unread: string[]
}

/** Condition 1, as far as the page knows it — every input a fact of the draft's own record. */
export function mayBeHeld(d: { active: boolean; hasRv: boolean; coverage: ChainCoverage; motionPath: MotionPath | null | undefined }): boolean {
  return !d.active && !d.hasRv && d.coverage === 'linked' && !carriesDraft(d.motionPath)
}

/** The share of the draft's text that stands in the Vorlage, where conditions 2 to 4 hold for the texts; else null. */
export function heldShare(draft: LawTextShingles, vorlage: LawTextShingles): number | null {
  if (draft.shingles.length < MIN_JUDGED_SHINGLES) return null
  const share = sharesOf(draft.shingles, vorlage.shingles).aInB
  if (share < STRONG_SHARE) return null
  return longestSharedPassage(draft.sequence, vorlage.shinglesWithFormulae) >= SHARED_PASSAGE ? share : null
}

/**
 * Condition 5: does the linked draft explain what the Vorlage shares with
 * this one? Only one whose Begutachtung had begun by the end of this
 * draft's, and which holds the text beyond the floor of every match. What
 * cannot be known counts as a sibling: a linked draft whose text or start
 * is not readable, a draft without a Frist.
 */
export function isSibling(draft: HeldCandidate & { text: LawTextShingles }, linked: { start: string | null; text: LawTextShingles | null }): boolean {
  if (linked.start !== null && draft.deadline !== null && linked.start > draft.deadline) return false
  if (!linked.text) return true
  return sharesOf(draft.text.shingles, linked.text.shingles).aInB >= FLOOR_SHARE
}

interface Match { draft: HeldCandidate & ReadDraftText; vorlage: WitnessVorlage; linkedDrafts: LinkedDraft[]; draftShare: number }

/** The better of two Vorlagen that hold one draft: the one that holds more of it, then the earlier. Never the order they were read in. */
function better(a: Match, b: Match): Match {
  if (a.draftShare !== b.draftShare) return a.draftShare > b.draftShare ? a : b
  return (a.vorlage.date.localeCompare(b.vorlage.date) || a.vorlage.inr - b.vorlage.inr) <= 0 ? a : b
}

/** Which of the candidates stand in which Vorlage of the period. */
export async function buildHeldIndex(input: HeldIndexInput): Promise<HeldIndexResult> {
  const out: HeldIndexResult = { held: {}, complete: true, siblings: [], unread: [] }
  const drafts: (HeldCandidate & { text: LawTextShingles; fromRis: boolean })[] = []
  await mapWithConcurrency(input.candidates, input.limit, async (c) => {
    try {
      const read = await input.readDraft(c.gp, c.inr)
      if (read.text && read.text.shingles.length >= MIN_JUDGED_SHINGLES) drafts.push({ ...c, text: read.text, fromRis: read.fromRis })
    } catch {
      out.complete = false
    }
  })
  if (!drafts.length) return out
  const from = drafts.reduce((min, d) => (d.start < min ? d.start : min), drafts[0]!.start)

  const best = new Map<number, Match>()
  await mapWithConcurrency(input.vorlagen.filter((v) => v.date >= from), input.limit, async (v) => {
    try {
      const { text, linkedDrafts } = await input.readVorlage(v)
      if (!text) {
        out.unread.push(v.citation)
        return
      }
      for (const draft of drafts) {
        if (v.date < draft.start || linkedDrafts.some((l) => l.gp === draft.gp && l.inr === draft.inr)) continue
        const draftShare = heldShare(draft.text, text)
        if (draftShare === null) continue
        // Read only for a match: a period's Vorlagen are linked to most of its drafts.
        let sibling: LinkedDraft | null = null
        for (const l of linkedDrafts) {
          if (isSibling(draft, { start: input.startOf(l), text: (await input.readDraft(l.gp, l.inr)).text })) {
            sibling = l
            break
          }
        }
        if (sibling) {
          out.siblings.push({ inr: draft.inr, vorlage: v.citation, draftShare: round2(draftShare), sibling: sibling.citation })
          continue
        }
        const match: Match = { draft, vorlage: v, linkedDrafts, draftShare }
        const held = best.get(draft.inr)
        best.set(draft.inr, held ? better(held, match) : match)
      }
    } catch {
      out.complete = false
    }
  })
  for (const [inr, m] of best) {
    out.held[inr] = {
      rv: { gp: m.vorlage.gp, inr: m.vorlage.inr, citation: m.vorlage.citation, url: m.vorlage.url, date: m.vorlage.date },
      draftShare: round2(m.draftShare),
      linkedDrafts: m.linkedDrafts,
      ...(m.draft.fromRis ? { draftSource: 'ris' as const } : {}),
    }
  }
  return out
}

const round2 = (x: number): number => Math.round(x * 100) / 100

/**
 * The Vorlage that holds one draft: the running period's index where it was
 * read, else the measured table (`heldInRvTable.ts`), which is the closed
 * periods' whole answer and the running one's floor — as the motions'
 * table is (`routePathsService.ts`). Whether the state applies at all is for
 * the draft's own record to say (`mayBeHeld`).
 */
export function heldInRvOf(gp: string, inr: number, live: Readonly<Record<number, HeldInRv>> | null | undefined): HeldInRv | null {
  return live?.[inr] ?? HELD_IN_RV[gp]?.[inr] ?? null
}

/** Every entry of a period, the measured ones and the running index's over them. */
const heldOfPeriod = (gp: string, live: OtherRvIndex['held'] | undefined): Readonly<Record<number, HeldInRv>> => ({ ...HELD_IN_RV[gp], ...live })

/**
 * The same finding from the Vorlage's side: the drafts whose text it holds
 * without Parliament linking the two, by number. Such a Vorlage is never „ohne
 * Begutachtung" (367 d.B. XXVI holds 94/ME); and since the share is the
 * DRAFT's, nothing says that all of the Vorlage was consulted.
 */
export function draftsHeldIn(gp: string, rvInr: number, live: OtherRvIndex['held'] | undefined): { gp: string; inr: number; draftShare: number }[] {
  return Object.entries(heldOfPeriod(gp, live)).flatMap(([inr, h]) => (h.rv.gp === gp && h.rv.inr === rvInr ? [{ gp, inr: Number(inr), draftShare: h.draftShare }] : []))
}

/** The numbers of the period's Vorlagen that hold a draft so. */
export function vorlagenHolding(gp: string, live: OtherRvIndex['held'] | undefined): ReadonlySet<number> {
  return new Set(Object.values(heldOfPeriod(gp, live)).flatMap((h) => (h.rv.gp === gp ? [h.rv.inr] : [])))
}

/** Whether a Vorlage names this draft or holds its text: then nobody may say of it „ohne Regierungsvorlage". */
export function standsInOtherRv(gp: string, inr: number, index: OtherRvIndex | null): boolean {
  return Boolean(index?.named?.[inr]) || heldInRvOf(gp, inr, index?.held) !== null
}
