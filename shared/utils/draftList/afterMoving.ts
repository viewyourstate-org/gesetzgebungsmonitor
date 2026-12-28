/**
 * The words for what became of a motion's text after it was moved: an
 * Initiativantrag's (18.12.2026, maintainer's decision), a committee's own
 * motion's since 22.12.2026. The fact and its file:
 * `shared/utils/antragAfterMoving.ts`; the rule: `docs/decisions/lists.md`,
 * „Gesetzestext seit der Einbringung".
 *
 * In the comparison's own words: its pills and its noun for a unit
 * (`unitNoun` in `LawDiffSection`: a Novelle's „Änderungsanweisungen",
 * else „Paragraphen"). A fact of the procedure, never a verdict: the
 * pills' colours are the diff's direction, and no word says whether a
 * change is a new rule or a technical one, which the count cannot tell
 * (memo, 5.8). The row has two lines (27.12.2026, `afterMovingRowDe`), the
 * links of the page's chain: law in force → motion as moved, then motion →
 * latest text; which units they are, and at which step they changed, the
 * comparisons show on the page. Every counted row carries them, so no list
 * is filtered by them (28.12.2026). Who moved the units is never said (the
 * committee's report names persons, not Klubs; `framing.md`, „A Klub is
 * named where the source names it").
 */
import type { AntraegeResponse, AntragRow } from '../../types'
import type { AfterMoving } from '../antragAfterMoving'
import { AFTER_MOVING_PERIODS, AS_MOVED_PERIODS, unchangedSinceMoved } from '../antragAfterMoving'
import { countLabelDe } from '../format'
import { gapDe, splitGap, type GapKind } from '../gaps'
import { parliamentDocumentSource, risSource, type SourceEntry } from '../provenance'
import { periodsSpanDe } from './periodSpan'

/**
 * The list's former filter by its address values (`?nachher=`), which went
 * on 28.12.2026 when every counted row had come to say the fact itself:
 * the names of the rows `/zugriffe` still shows from the days it stood,
 * each under the name its value had while a reader could choose it.
 */
export const AFTER_MOVING_FORMER_FILTER_DE = {
  neu: 'Gesetzestext seit der Einbringung: mit neuen Bestimmungen (früherer Filter)',
  geaendert: 'Gesetzestext seit der Einbringung: nur geändert (früherer Filter)',
  unveraendert: 'Gesetzestext seit der Einbringung: unverändert (früherer Filter)',
} as const

/** The row's two lines as data: the words here, the pills' look in the app (`asMovedPills`, `afterMovingPills`). */
export interface AfterMovingRow {
  /** Line 1 with pills, where the Textgegenüberstellung was counted: its lead and the §§ as the page counts them; null → line 1 is `moved`. */
  asMoved: { lead: string; counts: { inserted: number; removed: number; changed: number; editorial: number }; withheld: number; unchecked: number; unconfirmed: number } | null
  /** Line 1 without pills: „Änderungsanweisungen bei der Einbringung: 3". */
  moved: string
  /** Line 2's lead, „Seit der Einbringung"; the row sets the colon. */
  since: string
  /** Line 2's counts, the comparison's kinds; all zero where nothing changed. */
  counts: { inserted: number; removed: number; changed: number; editorial: number }
  /** Nothing changed at all (`unchangedSinceMoved`): the row draws the one pill „unverändert". */
  unchanged: boolean
  /** Whole laws, in words after the pills: „1 Gesetz entfallen, 1 Gesetz hinzugekommen"; null where none. */
  laws: string | null
}

/**
 * The row's two lines (maintainer, 27.12.2026), each the pills of its
 * comparison on the motion's page, same words and colours, so list and page
 * say the same.
 *
 * LINE 1 is the first link of the page's chain, law in force → motion as
 * moved (28.12.2026): the motion's own Textgegenüberstellung as the legend
 * under „Was ändert der Entwurf?" counts it, in §§ of the law (`asMoved` on
 * the fact). Its counts carry the check's three marks: a count that left
 * them out would present §§ nobody verified as verified. Where no
 * Textgegenüberstellung was counted, line 1 is the units as moved, in the
 * comparison's own noun and whatever a unit does (amend, insert, drop).
 *
 * LINE 2 is the rest of the chain, motion as moved → latest text: what
 * happened since, counted in the motion's own units (Änderungsanweisungen,
 * else Paragraphen). The two lines count different things, so no figure of
 * one is held against the other.
 *
 * Where nothing changed the one pill „unverändert" stands alone, without a
 * number: „4, unverändert" read as four changes. No count of the later text
 * either: an arrow „6 → 6" hid units in and out that cancel.
 *
 * A whole law dropped or added is said in words, because its units are in
 * no pill of line 2: a dropped law's units are among the units as moved, an
 * added law's are not compared (537/A XXVII).
 *
 * The colours are the diff's direction, never a verdict, and no word says
 * whether a change is a new rule or a technical one, which the count cannot
 * tell.
 *
 * Null where the fact is no comparison: with no later text the row says
 * nothing about the text (`framing.md`, „Text unverändert beschlossen"
 * needs a text list), and a gap is no line of the row: the motion's page
 * names its reason, and the list and `/bund` count the gaps once over
 * their rows (`afterMovingGapNotes`).
 */
export function afterMovingRowDe(f: AfterMoving | null | undefined): AfterMovingRow | null {
  if (!f || f.kind !== 'compared') return null
  const laws = [
    f.lawsDropped ? `${countLabelDe(f.lawsDropped, 'Gesetz', 'Gesetze')} entfallen` : null,
    f.lawsAdded ? `${countLabelDe(f.lawsAdded, 'Gesetz', 'Gesetze')} hinzugekommen` : null,
  ].filter((s) => s !== null)
  const m = f.asMoved
  return {
    asMoved: m
      ? {
          lead: 'Bei der Einbringung',
          counts: { inserted: m.inserted, removed: m.removed, changed: m.changed, editorial: m.editorial },
          withheld: m.withheld,
          unchecked: m.unchecked,
          unconfirmed: m.unconfirmed,
        }
      : null,
    /* No break before the figure: on a phone a lone „3" would start a line. */
    moved: `${f.unit === 'anweisung' ? 'Änderungsanweisungen' : 'Paragraphen'} bei der Einbringung:\u00A0${f.unitsMoved}`,
    since: 'Seit der Einbringung',
    counts: { inserted: f.inserted, removed: f.removed, changed: f.changed, editorial: f.editorial },
    unchanged: unchangedSinceMoved(f),
    laws: laws.length ? laws.join(', ') : null,
  }
}

/**
 * Why decided or promulgated Anträge stand without the two lines, once for
 * the rows given: in the list over the Antrag rows it shows (`listNotesOf`;
 * maintainer, 28.12.2026, when the filter went under whose values alone the
 * list had said it), and under `/bund`'s block „Im Nationalrat beschlossen,
 * noch nicht kundgemacht" over its rows (`bundDecidedRows`). The motion's
 * page names its own reason.
 *
 * Each in the words of whose gap it is — the period not counted; decided
 * after the file's day and its live count not in this answer (not in time,
 * or a source failed: „Gerade nicht abrufbar", since 22.12.2026, when such
 * an Antrag began to be counted live); or the comparison itself refused (by
 * the lead word of the service's own reason). An Antrag decided without a
 * changed text published and not yet promulgated is no gap: there is no
 * later text yet, and it gets no note (maintainer, 19.12.2026: the notes
 * above the rows stay few). „Antrag" since 22.12.2026: the committee's
 * motions carry the lines too.
 */
export function afterMovingGapNotes(
  a: Pick<AntraegeResponse, 'gp' | 'afterMovingMeasured'> & { items: readonly Pick<AntragRow, 'state' | 'afterMoving'>[] } | null | undefined,
): string[] {
  if (!a) return []
  const decided = a.items.filter((r) => r.state === 'decided' || r.state === 'promulgated')
  if (!decided.length) return []
  if (!a.afterMovingMeasured) {
    return [gapDe('outOfScope', `was seit der Einbringung am Gesetzestext der Anträge der ${a.gp}. GP geändert wurde. Gezählt sind diese Änderungen für ${AFTER_MOVING_PERIODS_DE}; die Seite jedes Antrags vergleicht die Texte.`)]
  }
  const notes: string[] = []
  const pending = decided.filter((r) => r.afterMoving === null).length
  if (pending) notes.push(gapDe('unavailable', `bei ${countLabelDe(pending, 'beschlossenen Antrag', 'beschlossenen Anträgen')}, was seit der Einbringung am Gesetzestext geändert wurde. Die Seite jedes Antrags vergleicht die Texte.`))
  const byKind = new Map<GapKind, number>()
  for (const r of decided) {
    if (r.afterMoving?.kind !== 'gap') continue
    const kind = splitGap(r.afterMoving.reason)?.kind ?? 'unreadable'
    byKind.set(kind, (byKind.get(kind) ?? 0) + 1)
  }
  for (const [kind, n] of byKind) notes.push(gapDe(kind, `bei ${countLabelDe(n, 'beschlossenen Antrag', 'beschlossenen Anträgen')} der Vergleich des Gesetzestexts seit der Einbringung. Die Seite jedes Antrags nennt den Grund.`))
  return notes
}

/**
 * The day the credit line under rows with the lines names (`SectionCredits`'s
 * „Stand"): the newest count among the rows that carry a comparison — the
 * file's day (`measured`), or a live count's own (`afterMovingCountedOn`,
 * 22.12.2026). Null where no row carries one: then no credit for the count.
 */
export function afterMovingAsOfDay(
  measured: string | null | undefined,
  rows: readonly Pick<AntragRow, 'afterMoving' | 'afterMovingCountedOn'>[],
): string | null {
  let day: string | null = null
  for (const r of rows) {
    if (r.afterMoving?.kind !== 'compared') continue
    const d = r.afterMovingCountedOn ?? measured ?? null
    if (d && (!day || d > day)) day = d
  }
  return day
}

/**
 * The word „Trägerrakete" is never a label of ours (maintainer, 18.12.2026);
 * the Methode quotes it with its source, the Parliament's own analysis
 * (`docs/research/begutachtung-uebersprungen.md`, 4b).
 */
export const TRAEGERRAKETEN_SOURCE = {
  label: 'Wie haben sich Gesetzesinitiativen in der XXVII. GP verändert?',
  href: 'https://www.parlament.gv.at/fachinfos/rlw/Wie-haben-sich-Gesetzesinitiativen-in-der-XXVII.-GP-veraendert/',
} as const

/** Line 2's sources: the texts the comparison since the Einbringung holds against each other. */
const SINCE_SOURCES: readonly SourceEntry[] = [parliamentDocumentSource('Gesetzestexte des Antrags, des Ausschusses und des Nationalrates', 'antrag'), risSource('Bundesgesetzblatt')]
/** Line 1's document, a source of its own: Parliament's working copy, not a Gesetzestext. */
const AS_MOVED_SOURCE = parliamentDocumentSource('Textgegenüberstellung des Antrags', 'antrag')

/**
 * The count's sources, for the credit line under every section that shows
 * the lines: the list and the decided Anträge on `/bund`. The
 * Textgegenüberstellung is named only where one of `rows` carries its
 * counts: under a period it is not counted for, the credit would name a
 * document nothing on screen was read from.
 */
export function afterMovingSources(rows: readonly Pick<AntragRow, 'afterMoving'>[]): SourceEntry[] {
  const asMoved = rows.some((r) => r.afterMoving?.kind === 'compared' && r.afterMoving.asMoved)
  return asMoved ? [AS_MOVED_SOURCE, ...SINCE_SOURCES] : [...SINCE_SOURCES]
}

/** The periods the file holds, as running text („die XXVI. bis XXVIII. GP"). */
export const AFTER_MOVING_PERIODS_DE = periodsSpanDe(AFTER_MOVING_PERIODS)

/** The periods whose Textgegenüberstellungen are counted for the first line, as running text. */
export const AS_MOVED_PERIODS_DE = periodsSpanDe(AS_MOVED_PERIODS)
