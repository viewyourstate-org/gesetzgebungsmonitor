/**
 * The Erläuterungen of a draft, read from the RIS XML (docs/api-exploration.md,
 * „Begut").
 *
 * PURE MODULE — relative imports only, so vitest runs it directly.
 *
 * WHY THIS EXISTS. The relevance check a reader performs on a new draft starts
 * at the Allgemeiner Teil of the Erläuterungen — what is this law supposed to
 * do — and only then goes to the text itself. Until now the page offered that
 * document as a PDF link and nothing more, while Parliament's own
 * Kurzbeschreibung stood above it under „Worum geht es?". The two are not
 * substitutes: the Kurzbeschreibung is written for the parliamentary record,
 * the Erläuterungen are the ministry's own reasoning, and a Verordnungsentwurf
 * has no Kurzbeschreibung at all because it never reaches Parliament.
 *
 * WHAT RIS GIVES US. The Erläuterungen are their own document of the Begut
 * record (`ContentReference` named "Erläuterungen") and the XML is typed, not
 * merely styled: `<ueberschrift typ="erlz">` carries the part headings
 * ("Allgemeiner Teil", "Besonderer Teil", and inside the latter the per-Artikel
 * headings), `<ueberschrift typ="erll">` the passage headings — which in the
 * Besonderer Teil read „Zu Z 4 (§ 54c Abs. 1a und 1b):", i.e. the same
 * Novellierungsanordnung-plus-§ address `annex/annexDraft.ts` already
 * computes for the Textgegenüberstellung.
 *
 * FOUR TRAPS, every one of them found by measuring the corpus rather than by
 * reading one document (`pnpm corpus:erlaeuterungen`):
 *
 *  1. **A document named "Erläuterungen" is not always Erläuterungen.** Some
 *     ressorts put the Vorblatt and the wirkungsorientierte Folgenabschätzung
 *     into the same file: its parts are then titled „Ziel(e)", „Inhalt",
 *     „Maßnahmen", „Problemanalyse", „Abschätzung der Auswirkungen". Printing
 *     those under the promise „die Begründung des Ministeriums" would show a
 *     form-sheet in place of the reasoning — so a WFA part is recognised and
 *     never stands in for the Allgemeiner Teil.
 *  2. **The part heading is numbered in the wild** („I. Allgemeiner Teil",
 *     „A. Allgemeiner Teil", „B. Besonderer Teil") **and letter-spaced**
 *     („E r l ä u t e r u n g e n", 5 documents in the 2024+ window). RIS
 *     normalises runs of whitespace to one space, so word boundaries are
 *     gone by the time the text arrives here: the headings are therefore
 *     matched with whitespace squeezed out entirely.
 *  3. **A scan is not an empty document.** Where the ressort delivered images,
 *     the XML is nothing but `<absatz typ="abbobj">` with the GIF path in it —
 *     and a path is text, so the first "paragraph" of the Budgetbegleitgesetz
 *     2027-2028 came out as „/Dokumente/Begut/…0001.gif". Figures are dropped
 *     from the prose, which lets `hasReadableText` see the scan for what it is
 *     (the same distinction `isScanned` draws for the Textgegenüberstellung).
 *  4. **Some documents name no Allgemeiner Teil** — 42 of 529 in the window
 *     from 2024 (01.01.2027), and their prose is ordinary reasoning („Um den technischen
 *     Entwicklungen im Bereich der Kleinbadeteiche Rechnung zu tragen …"),
 *     not a form-sheet. Refusing those outright would cost a twelfth of the
 *     corpus for a tidier rule, so the reasoning before the Besonderer Teil
 *     stands in — but only where the document holds no WFA part, and the
 *     result is marked `generalInferred`, because a section that the ministry
 *     did not head „Allgemeiner Teil" must not be labelled as if it had.
 */
import { normalizeText } from '../lawtext/normalize'
import { outsideBrackets } from '../text/brackets'
import { articleNumberKey } from '../text/designation'
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'
import { parseRisXml } from '../lawtext/risXml'

/**
 * Which part of the Erläuterungen a section is.
 *
 * `wfa` is the form-sheet half (Vorblatt, wirkungsorientierte
 * Folgenabschätzung); `other` is everything a ressort invents. Both are
 * carried rather than dropped, so a measurement can see what is in there
 * without a second parser — and so the presence of a `wfa` part can veto the
 * inference below.
 */
export type ExplanationsPartKind = 'general' | 'special' | 'wfa' | 'other'

/** One passage: an `erll` heading and the prose under it. */
export interface ExplanationsPassage {
  /**
   * The heading as printed, e.g. „Zu Z 1 (§ 12 Abs. 3):" — null before the
   * first one. Where the ressort wrote the reasoning on the heading line, only
   * its address: the prose is the first paragraph of `text` (`splitHeading`).
   */
  heading: string | null
  /**
   * The Artikel heading in force above this passage inside the Besonderer
   * Teil, e.g. „Zu Art. 1 (Änderung des Audiovisuelle Mediendienste-Gesetzes)".
   * Null in the Allgemeiner Teil and in single-law drafts, which carry none.
   */
  article: string | null
  /** §§ named in the heading, normalised to „§ 12", in printed order, deduped. */
  paragraphs: string[]
  /** Novellierungsanordnung numbers named in the heading, normalised to „Z 4". */
  items: string[]
  /** Prose paragraphs, in printed order. */
  text: string[]
}

export interface ExplanationsPart {
  kind: ExplanationsPartKind
  /** The `erlz` heading as printed, null for prose before the first one. */
  heading: string | null
  passages: ExplanationsPassage[]
  /** Characters of prose in this part — the cheap size signal for the page. */
  chars: number
  /**
   * Blocks dropped from `text` because they are table cells or figures. The
   * page must not claim completeness where this is non-zero; it links the
   * document for exactly that reason.
   */
  dropped: number
}

export interface ExplanationsDocument {
  parts: ExplanationsPart[]
  /** The Allgemeiner Teil — labelled by the ministry, or inferred (trap 4). */
  general: ExplanationsPart | null
  /**
   * Whether `general` is the inference rather than a part the ministry headed
   * „Allgemeiner Teil". The page has to say which of the two it is showing:
   * one is a named part of a document, the other is our reading of it.
   */
  generalInferred: boolean
  /** The Besonderer Teil — labelled by the ministry, or divided off (see `divide`). */
  special: ExplanationsPart | null
  /** Whether `special` is the division rather than a part the ministry headed. */
  specialInferred: boolean
  /** Prose characters over the whole document — 0 means a scan or an empty parse. */
  chars: number
}

/**
 * Headings are matched with all whitespace removed — see trap 2. Everything
 * below therefore reads as one run-on word: `allgemeinerteil`.
 */
function squeeze(heading: string): string {
  return heading.toLowerCase().replace(/\s+/g, '')
}

/**
 * Part headings, with the numbering ressorts put in front of them.
 *
 * Deliberately anchored: „Zu Artikel 1 (Änderung des Allgemeinen …)" must not
 * be read as the Allgemeiner Teil, and „Besonderer Teil" occurs inside passage
 * prose often enough that a loose search would open a part mid-sentence.
 */
const PART_PREFIX = String.raw`(?:[ivxlc]+|[a-h]|\d+)?[.)]?`
// „Allgemeinter Teil" (529A9F4B, 30.12.2026): one letter more hid the
// Begründung of all 60 §§ — the ending is read as whatever the ressort typed.
const GENERAL_RE = new RegExp(`^${PART_PREFIX}allgemein[a-z]{1,3}teil`)
const SPECIAL_RE = new RegExp(`^${PART_PREFIX}besonder[a-z]{1,3}teil`)

/**
 * The document's own title line („Erläuterungen", „ERLÄUTERUNGEN",
 * „Erläuterungen zur Verordnung, mit der …"). It opens nothing; without this
 * it would open an `other` part that swallows the prose of a document whose
 * Allgemeiner Teil is unlabelled — and that prose would then look like a part
 * we had recognised.
 */
const DOC_TITLE_RE = /^erl(ä|ae|a)uterungen/

/**
 * The form-sheet vocabulary: the standard headings of the Vorblatt and of the
 * wirkungsorientierte Folgenabschätzung, which some ressorts deliver inside
 * the Erläuterungen document (trap 1).
 *
 * A prefix list rather than a full-text match, because the long ones vary
 * („Auswirkungen auf die Gleichstellung von Frauen und Männern",
 * „Abschätzung der Auswirkungen auf …"). It is used for two things only:
 * labelling a part, and vetoing the inference — never for hiding anything, so
 * a false positive costs a fallback, not a document.
 */
const WFA_PREFIXES = [
  'vorblatt',
  'ziel',
  'inhalt',
  'maßnahmen',
  'massnahmen',
  'problemanalyse',
  'problemdefinition',
  'abschätzungderauswirkungen',
  'auswirkungenauf',
  'wirkungsorientiertefolgenabschätzung',
  'wfa',
  'interneevaluierung',
  'verhältniszudenrechtsvorschriftender',
]

/**
 * The path of a delivered image, which reaches the parser as ordinary text
 * because the `<src>` of a `<binary>` is a text node (trap 3). Typed blocks
 * catch nearly all of them; this catches the ressort that wrapped one in
 * something else.
 */
const IMAGE_PATH_RE = /^\/?Dokumente\/[\w-]+\/[\w.-]+\.(?:gif|png|jpe?g)$/i

/**
 * „§ 54c", „§§ 12 und 13", „§ 5 Abs. 1" — every § named in a passage heading.
 * The letter stands alone: „§ 31Abs. 3" and „§ 92AKG", printed without the
 * space, are § 31 and § 92, not § 31a and § 92a (02.10.2026, 14 headings in
 * the Erläuterungen of GP XXVI–XXVIII); „§ 243ba" keeps both its letters.
 * „§ 1.01" of a Verordnung numbered by Kapitel is read whole, as the rows'
 * key reads it (`explanationParaId`): cut to „§ 1", every passage of Kapitel 1
 * shared one key, and once the rows read „1.01" none found its § block
 * (707EA278, 81 of 108, 26.10.2026). Only a digit behind the point continues
 * the number — and „§ 6.01a", „§ 103z4" stay whole, as every reader reads a §
 * number (`PARAGRAPH_NUMBER`).
 */
const PARA_RE = new RegExp(String.raw`§+\s*(${PARAGRAPH_NUMBER})`, 'gi')
/**
 * One Ziffer a heading names — the Novellierungsanordnung the passage
 * explains — and the Artikel the heading itself names for it, or null.
 */
export interface HeadingZiffer {
  /** „4", „12a" — the number of „Z 4", lowercased. */
  ziffer: string
  /** „2" for „Zu Art. 2 Z 1 (§ 7)", as `articleNumberKey` writes it; null where the heading names none before it. */
  article: string | null
}

/** A finite verb right behind the Ziffern: the heading is the first words of a sentence. */
const PROSE_VERB_RE = /^(?:ist|sind|wird|werden|wurde|wurden|darf|soll|sollen|kann|können|bleibt|bleiben|gilt|gelten)$/i
/** Ziffer ranges longer than this are not expanded — the longest measured is far below. */
const MAX_ZIFFER_RANGE = 80

/**
 * Every Ziffer a passage heading names, in the order printed, read as the
 * Novellierungsanordnung it is (01.10.2026):
 * „Zu Z 4 (§ 54c Abs. 1a):", „Zu Art. 2 Z 1 (§ 7):", „Zu Z 1 bis 3:",
 * „Zu Z 1, 3 und 5 (…)", „Zu Z 2 (…) und 3 (…)", „Zu Art. 1 Z 5 sowie zu
 * Art. 13 Z 1 bis 3".
 *
 * A „Z" counts only where it stands at the start of the address, behind an
 * Artikel or inside a running list of Ziffern. Behind a §, an Absatz or an
 * Anlage it is a sub-item of the law („Zu § 4 Z 1:", „Zu Abs. 11 Z 1:",
 * „(§ 30 Abs. 1 Z 9b)") — measured over 688 Parliament Erläuterungen, 215
 * passages head „Zu § N Z N:" and 138 „Zu § N Abs. N Z N:", and each of them
 * is a new law's numbered item, not an instruction. So the brackets go
 * first, and what follows the first colon is prose, not address.
 *
 * A range expands only between plain numbers — „Z 5a bis 5c" would need the
 * letters in between invented, which is what `PARA_RANGE_RE` refuses too.
 * „lit. a" behind a Ziffer is part of that Ziffer and adds none.
 *
 * **A heading that runs on into prose names no instruction.** „Zu Z 4: Diese
 * Definition ergeht in Umsetzung …" and „Zu Z 5 ist festzuhalten, dass …"
 * explain the numbered items of a § — a definitions list, an Anhang — not a
 * Novellierungsanordnung; of 14.246 Ziffer headings over the corpus, 169 run
 * on behind the colon, and every one read is such an item. Those give none.
 */
export function ziffernOf(heading: string): HeadingZiffer[] {
  const [address = '', ...rest] = outsideBrackets(normalizeText(heading)).split(':')
  if (/[A-Za-zÄÖÜäöüß]/.test(rest.join(':'))) return []
  const tokens = address.match(/§+|\d+[a-z]?(?![a-z])|[A-Za-zÄÖÜäöüß]+\.?|,|–|-/g) ?? []
  const out: HeadingZiffer[] = []
  const seen = new Set<string>()
  const add = (ziffer: string, article: string | null) => {
    const key = `${article ?? ''}|${ziffer}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ ziffer, article })
  }

  /**
   * `address`: a Ziffer may come next (after „Zu", after an Artikel, after a
   * list joiner). `list`: a Ziffer was just read, so a bare number after a
   * joiner is another one. `range`: „bis" was read inside a list. `off`:
   * something else was read — a §, an Absatz, a word — and a „Z" is a
   * sub-item until a new „zu" or Artikel opens an address again.
   */
  let state: 'address' | 'list' | 'joined' | 'range' | 'expectNumber' | 'off' | 'article' = 'off'
  let article: string | null = null
  let last: string | null = null
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    const lower = t.toLowerCase()
    if (lower === 'zu') {
      state = 'address'
      continue
    }
    if (/^art(?:ikel|\.)?$/i.test(t) && (state === 'address' || state === 'joined')) {
      const key = articleNumberKey(tokens[i + 1] ?? '')
      if (key) {
        article = key
        i++
        state = 'article'
        continue
      }
      state = 'off'
      continue
    }
    if (t === 'Z' && (state === 'address' || state === 'article' || state === 'joined')) {
      state = 'expectNumber'
      continue
    }
    if (/^\d/.test(t)) {
      if (state === 'expectNumber' || state === 'joined') {
        add(t.toLowerCase(), article)
        last = t.toLowerCase()
        state = 'list'
        continue
      }
      if (state === 'range' && last) {
        const from = Number(last)
        const to = Number(t)
        if (/^\d+$/.test(last) && /^\d+$/.test(t) && to > from && to - from <= MAX_ZIFFER_RANGE) {
          for (let n = from + 1; n <= to; n++) add(String(n), article)
        } else add(t.toLowerCase(), article)
        last = t.toLowerCase()
        state = 'list'
        continue
      }
      // A number where none was expected: an Artikel's „Art. 12 Abs. 1" or
      // the year of a law title — whatever it is, not a Ziffer.
      if (state !== 'off') state = 'off'
      continue
    }
    if (state === 'list') {
      if (t === ',' || lower === 'und' || lower === 'sowie') {
        state = 'joined'
        continue
      }
      if (lower === 'bis' || t === '–' || t === '-') {
        state = 'range'
        continue
      }
      // „Z 16 lit. a", „Z 1 lit. b und Z 4": the letter belongs to the Ziffer.
      if (lower === 'lit.' || lower === 'lit') {
        if (/^[a-z]{1,2}$/.test(tokens[i + 1] ?? '')) i++
        continue
      }
      // „Zu Z 5 ist festzuhalten, dass …": a sentence, not an address.
      if (PROSE_VERB_RE.test(t)) return []
      state = 'off'
      continue
    }
    if (state === 'range' && t === 'Z') continue
    if (state === 'joined' && t === 'Z') {
      state = 'expectNumber'
      continue
    }
    state = 'off'
  }
  return out
}
/**
 * „§§ 23 bis 25" — a range, where only the first § carries the symbol.
 *
 * Without this the passage „Zu Z 3 bis 6 (§§ 23 bis 25 NO)" reaches § 23 and
 * leaves §§ 24 and 25 unexplained although the ressort explained them in the
 * same breath. Only the last run of digits is counted (`rangeBetween`): „§§
 * 99e1 bis 99e4" of the BWG are four §§, „§§ 6.01 bis 6.04" of a Verordnung
 * numbered by Kapitel too — read with their own pattern, both reached their
 * first § alone (26.10.2026). „§§ 140a bis 140i" would need us to invent the
 * letters in between, and inventing designations is exactly what this
 * module does not do.
 */
const PARA_RANGE_RE = new RegExp(String.raw`§§\s*(${PARAGRAPH_NUMBER})\s*(?:bis|–|-)\s*(${PARAGRAPH_NUMBER})`, 'gi')
/**
 * „§§ 12 und 13", „§§ 4, 5 und 6" — an enumeration in which only the first
 * Paragraph carries the sign.
 *
 * The same gap as for the range above, and filled for the same reason: the
 * ressort explains both Paragraphen in one breath, and without the expression
 * only the first one gets the Begründung. Unlike the range, nothing is
 * invented here — every number stands in the text.
 */
const PARA_LIST_RE = new RegExp(String.raw`§§\s*(${PARAGRAPH_NUMBER}(?:\s*,\s*${PARAGRAPH_NUMBER})*)\s*(?:und|sowie)\s*(${PARAGRAPH_NUMBER})\b`, 'gi')
/**
 * „§§ 20 Abs. 5 und 193 Abs. 5", „§§ 43, 44, 46 Abs. 2 und 47 Abs. 1", „§§ 12
 * samt Überschrift und 13" — an enumeration whose items carry an Absatz or a
 * „samt" (19.11.2026). `PARA_LIST_RE` reads bare numbers only, so such a list
 * gave its first § alone: 119 of the 227 passage headings of GP XXVIII with a
 * „§§" list lost at least one §, 232 in all, and 58/ME's „Zu den Z 19, 21, …,
 * 187 und 188 (§§ 19, 48 Abs. 13, … 380 Abs. 1 …)" was turned away at Z 187
 * as a passage about § 19 alone.
 *
 * The run goes up to a bracket, a colon, a semicolon or the next „§". In it, a
 * number followed by „Abs." or „samt" opens a § whatever stood before it — an
 * Absatz is never followed by an Absatz of its own. A bare number, or one
 * followed by „Z" or „lit.", is a § only while no Absatz, Ziffer or litera
 * runs: „§§ 46 Abs. 2, 47 und 48" may be Absätze 47 and 48 of § 46 as well as
 * §§ 47 and 48, and „§§ 1 Z 5, 6 und 7" are Ziffern; what the line does not
 * say is not read. A number after „bis" is the end of a range, read by
 * `PARA_RANGE_RE` where it is one of §§.
 *
 * Not inside quotes: in an instruction („… wird der Ausdruck "§§ 12 Abs. 2,
 * 15b oder 15c" durch den Ausdruck "§§ 15b, 15c oder 15d" ersetzt", 74/ME
 * XXVIII Z 69) the list is the citation being replaced, not what the
 * instruction amends (`unitParagraphIds` reads its head with this function).
 */
const PARA_LIST_RUN_RE = /§§\s*([^():;§„“”"«»]*)/g
/** A quoted span, or an opened one the line cuts off. */
const QUOTED_RE = /„[^“”"]*(?:[“”"]|$)|"[^"]*(?:"|$)|»[^«]*(?:«|$)|«[^»]*(?:»|$)/g
const LIST_NUMBER_RE = new RegExp(String.raw`^${PARAGRAPH_NUMBER}$`)
/** What opens a § item whatever stood before. */
const LIST_OPENS_PARAGRAPH_RE = /^(?:abs\.?|absatz|samt)$/i
/** What sets the numbers after it under the § before: an Absatz, a Ziffer, a litera. */
const LIST_SUB_RE = /^(?:abs\.?|absatz|z|lit\.?)$/i

function listedParagraphs(run: string): string[] {
  // Words as printed, and „31Abs." — printed without the space, as
  // `PARA_RE` knows it — as the § and the Absatz it is; „Abs.2" as the
  // Absatz and its number, or the bare number after it read as a §.
  const tokens = run
    .replace(/(\d)(abs\b|z\b|lit\b)/gi, '$1 $2')
    .replace(/\b(abs\.|z|lit\.)(?=\d)/gi, '$1 ')
    .replace(/,/g, ' , ')
    .split(/\s+/)
    .filter(Boolean)
  const out: string[] = []
  /** Inside an Absatz, Ziffer or litera run of the § before. */
  let sub = false
  /** What the next number is: an item of the list, the number of an Absatz (or a range's end), or neither. */
  let expect: 'item' | 'sub' | 'none' = 'item'
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!
    if (LIST_NUMBER_RE.test(token)) {
      const next = tokens[i + 1] ?? ''
      if (expect === 'item' && (LIST_OPENS_PARAGRAPH_RE.test(next) || (!sub && !/^(?:bis|–|-)$/i.test(next)))) out.push(token.toLowerCase())
      expect = 'none'
    } else if (token === ',' || /^(?:und|sowie)$/i.test(token)) {
      expect = 'item'
    } else if (LIST_SUB_RE.test(token)) {
      sub = true
      expect = 'sub'
    } else if (/^bis$/i.test(token)) {
      expect = 'sub'
    } else if (/^samt$/i.test(token)) {
      sub = false
      expect = 'none'
    } else if (/^Überschrift(?:en)?$/.test(token) && /^samt$/i.test(tokens[i - 1] ?? '')) {
      expect = 'none'
    } else {
      // Any other word ends the list as the line names it: „§§ 12, 13 sowie
      // Art. 2 und 3", „§§ 5 und 6 Anlagen 2 und 3" — a number after it is
      // no § unless „Abs." or „samt" says so, as under an Absatz (19.11.2026).
      sub = true
      expect = 'none'
    }
  }
  return out
}
/** A range longer than this is a citation habit, not an address — 45 of 45 measured ranges are far below. */
const MAX_RANGE = 50

function uniq(values: string[]): string[] {
  return [...new Set(values)]
}

/**
 * The §§ from `from` to `to` where the two differ only in their last run of
 * digits, that run counted as printed („6.01" … „6.04" keeps its zero);
 * null for anything else, and for a range longer than `MAX_RANGE`.
 */
function rangeBetween(from: string, to: string): string[] | null {
  const a = /^(.*?)(\d+)$/.exec(from)
  const b = /^(.*?)(\d+)$/.exec(to)
  if (!a || !b || a[1] !== b[1]) return null
  const [low, high] = [Number(a[2]), Number(b[2])]
  if (high <= low || high - low > MAX_RANGE) return null
  const width = a[2]!.startsWith('0') && a[2]!.length === b[2]!.length ? a[2]!.length : 0
  return Array.from({ length: high - low + 1 }, (_, i) => `${a[1]}${String(low + i).padStart(width, '0')}`)
}

/**
 * Exported since 22.09.2026: the Regierungsvorlage's Erläuterungen exist only
 * as Parliament's Word HTML, not as typed RIS XML, and a second expression
 * for the same address would be a second chance to hang a passage on the
 * wrong Paragraph (`explanations/explanationsHtml.ts`).
 *
 * Called `addressOf` until 26.10.2026, a name `diff/instructionPlace.ts` exports too:
 * Nitro auto-imports every export of server/utils, and the build warned of
 * the clash on every run.
 */
export function headingAddress(printed: string): { paragraphs: string[]; items: string[] } {
  // „Zu den § 1 und 2:" says several with one sign (221/ME XXVII).
  const heading = printed.replace(/\b(zu\s+den\s+)§(?!§)/gi, '$1§§')
  const paragraphs = [...heading.matchAll(PARA_RE)].map((m) => `§ ${m[1]!.toLowerCase()}`)
  for (const m of heading.matchAll(PARA_RANGE_RE)) {
    for (const n of rangeBetween(m[1]!.toLowerCase(), m[2]!.toLowerCase()) ?? []) paragraphs.push(`§ ${n}`)
  }
  for (const m of heading.matchAll(PARA_LIST_RE)) {
    for (const part of m[1]!.split(',')) paragraphs.push(`§ ${part.trim().toLowerCase()}`)
    paragraphs.push(`§ ${m[2]!.toLowerCase()}`)
  }
  for (const m of heading.replace(QUOTED_RE, ' ').matchAll(PARA_LIST_RUN_RE)) {
    for (const n of listedParagraphs(m[1]!)) paragraphs.push(`§ ${n}`)
  }
  return {
    paragraphs: uniq(paragraphs),
    items: uniq(ziffernOf(heading).map((z) => `Z ${z.ziffer}`)),
  }
}

/** „Zu Z 2:", „Zu Z 2 - Wiederholung eines Pflichtgegenstandes" — one Ziffer, and no § behind it. */
const NUMBERED_ITEM_RE = /^zu\s+z\s*(\d+)\s*(?::|$|[-–]\s)/i

/**
 * The passages that explain the numbered items of the § above them, by their
 * place in the list (30.12.2026).
 *
 * „Zu Z 28 (§ 113a):" of 215/ME XXVII is followed by „Zu Z 1:" and „Zu Z 2:",
 * the items of the new § 113a, and then by „Zu Z 29 …". Read as
 * Novellierungsanordnungen, they were compared at Z 1 and Z 2 of the law, and
 * at § 113a they were missing. 186/ME, the Maklergesetz, showed the reasons
 * for § 17a Abs. 3 at its commencement clause that way.
 *
 * Taken for items only where the law's own Z 1 already has its passage, the
 * numbering starts again at 1 under an instruction that names its §, and the
 * law's numbering goes on above that instruction behind the run. The run ends
 * where the next number does not follow.
 */
export function numberedItems(passages: readonly { heading: string | null; article: string | null; paragraphs: readonly string[]; ziffern: readonly string[] }[]): Set<number> {
  const out = new Set<number>()
  const highest = (ziffern: readonly string[]) => Math.max(...ziffern.map((z) => Number.parseInt(z, 10)))
  /** The highest Ziffer of the instruction above that names its §; 0 where none stands above. */
  let above = 0
  /** Whether the law's own Z 1 has had its passage, and the number the run asks for next (0: no run). */
  let explained = false
  let next = 0
  for (const [i, p] of passages.entries()) {
    if (i > 0 && p.article !== passages[i - 1]!.article) {
      above = next = 0
      explained = false
    }
    const item = p.paragraphs.length ? null : NUMBERED_ITEM_RE.exec(p.heading ?? '')
    if (item && above > 0) {
      const n = Number(item[1])
      if (n === 1 && explained) {
        const goesOn = passages.slice(i + 1).find((q) => q.article !== p.article || (q.ziffern.length > 0 && q.paragraphs.length > 0))
        next = !goesOn || goesOn.article !== p.article || highest(goesOn.ziffern) > above ? 1 : 0
      }
      if (n === next) {
        out.add(i)
        next++
        continue
      }
    }
    if (p.ziffern.length) {
      explained ||= p.ziffern.includes('1')
      above = p.paragraphs.length ? highest(p.ziffern) : 0
    }
    if (p.ziffern.length || p.paragraphs.length) next = 0
  }
  return out
}

/**
 * Below an address without a §, a title is short („Zu Z 5: Nebenwirkungen",
 * a Verordnung in RIS), and the three unclosed sentences of the cached
 * Parliament corpus run 8, 28 and 39 words (`splitHeading`, 02.10.2026).
 */
const TITLE_MAX_WORDS = 7
const SENTENCE_END_RE = /[.!?;:]["'»)\]]*$/
/** The words an address is made of — what may stand in „Zu § 6 Abs. 4 und 5 erster Satz". */
export const ADDRESS_WORD_RE = /^(?:zu|den|abs\.?|lit\.?|satz|z|und|sowie|bis|bzw\.?|sublit\.?|erster|zweiter|dritter|vierter|letzter|[a-z])[,;]?$/i

/** Whether a word belongs to an address: a §, a number, a bracket, or one of `ADDRESS_WORD_RE`. */
function isAddressWord(word: string): boolean {
  return /^[§\d(),.–-]/.test(word) || ADDRESS_WORD_RE.test(word)
}

/**
 * A heading's own address, without the sentence it runs on into. „Zu § 77a
 * Abs. 9 vertritt die Kommission die Auffassung … § 40 …" (55/ME XXVIII) is
 * prose the parser opened as a passage; its address is „Zu § 77a Abs. 9",
 * and the § 40 cited in the sentence must not break the run under „Zu Z 1
 * (§ 77a Abs. 9) und Z 4 (§ 356b Abs. 7):" — on both sides it did, and the
 * Ziffer was compared on its one line of text alone.
 */
export function leadingAddress(heading: string): string {
  const out: string[] = []
  for (const word of (heading.split(':')[0] ?? heading).split(/\s+/)) {
    if (isAddressWord(word)) out.push(word)
    else break
  }
  return out.join(' ')
}

/**
 * The finite verbs a heading without a colon runs on with into its sentence
 * — „Zu Abs. 3 ist festzuhalten, dass …", „Zu § 280 Abs. 1 und 2 wird
 * festgehalten …", „Zu § 77a Abs. 9 vertritt die Kommission …", „Zu Abs. 3
 * siehe die Erläuterungen zu § 12b GTelG 2012." Read off the corpus
 * (02.10.2026), not guessed: every colon-less heading of GP XXVI–XXVIII whose
 * address is followed by one of these is prose. What else follows an address
 * there is not: a title („Zu § 16 Abs. 2 allgemein und zur neuen Systematik
 * des § 16", „Zu Abs. 6 Z 4 - staatliche Lizenzen …") or an address that
 * goes on into another act („Zu Art. 7 Abs. 4 der RL Prozesskostenhilfe …").
 */
const RUN_ON_VERB_RE = /^(?:ist|sind|wird|werden|darf|sei|siehe|vertritt)$/

/** The words of the remainder, for `TITLE_MAX_WORDS`. */
function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

/** A passage heading, cut where its address ends — see `splitHeading`. */
export interface SplitHeading {
  /** „Zu Z 5 (Aggregierung):" — the heading up to and including the colon; the whole heading where nothing is cut. */
  address: string
  /** „Durch die Wortfolge … soll …" — the reasoning the ressort set on the heading line, or null. */
  prose: string | null
}

/**
 * A passage heading cut where its address ends, and the reasoning the
 * ressort wrote on the same line behind it — „Zu Z 5 (Aggregierung): Durch
 * die Wortfolge … soll zum Ausdruck gebracht werden …" (32/ME XXVIII) is the
 * address „Zu Z 5 (Aggregierung):" and the first paragraph of the passage
 * (02.10.2026). Left in the heading, that prose
 * was in no passage's text: 803 headings in 66 of 688 Parliament
 * Erläuterungen, most of them the sub-headings of a new law's § („Zu Abs. 3:
 * …", a definition's „Zu Z 4: Diese Definition …").
 *
 * The address ends where `ziffernOf` ends it: at the first colon outside the
 * brackets. Cut only where what follows is prose, not more heading:
 *  - it has letters (`ziffernOf`'s own test for a heading that runs on);
 *  - it is no address of its own (`isAddressHeading`) and no bracketed
 *    continuation of the address („(§ …") — unless the address names its §
 *    and the one behind it runs on into its reasoning: „Zu den §§ 59 und 229:
 *    Zu Abs. 1: Die Bekanntmachung … (siehe § 2 Z 23a) …" (302 d.B. XXVIII)
 *    stood at § 2 as well while the whole line was the address (31.12.2026);
 *  - the address is no Artikel heading of the package — „Zu Artikel 1:
 *    Elektrizitätswirtschaftsgesetz" names the law, not a reason;
 *  - and it ends a sentence. „Zu § 1: Ziel", „Zu § 5: Qualitätsanforderungen
 *    an Tierarzneimittel" (the TAMG, draft and Vorlage alike) and „Zu §§ 6 bis 10:
 *    Allgemeine Anforderungen, Sachkundige Person, …" (a Verordnung in RIS)
 *    title the §, and a title moved into the text would make a retitled §
 *    read as a changed Begründung. Below an address without a §, a remainder
 *    longer than any title measured counts too: „Zu Abs. 5: Daten sind …
 *    zur Verfügung zu stellen-" (32/ME XXVIII) is a sentence the ressort did
 *    not close, and its Vorlage did — cut on one side only, the pair would
 *    read „geändert".
 */
export function splitHeading(heading: string): SplitHeading {
  const at = outsideBrackets(heading).indexOf(':')
  if (at === -1) return splitRunOn(heading)
  const address = heading.slice(0, at + 1).trim()
  const rest = heading.slice(at + 1).trim()
  if (!/[A-Za-zÄÖÜäöüß]/.test(rest)) return { address: heading, prose: null }
  const own = headingAddress(address)
  if (isAddressHeading(rest) && own.paragraphs.length > 0 && splitHeading(rest).prose !== null) return { address, prose: rest }
  if (isAddressHeading(rest) || /^\(\s*§/.test(rest)) return { address: heading, prose: null }
  if (ARTICLE_HEADING_RE.test(address) && !own.paragraphs.length && !own.items.length) return { address: heading, prose: null }
  if (!SENTENCE_END_RE.test(rest) && (own.paragraphs.length > 0 || wordCount(rest) <= TITLE_MAX_WORDS)) return { address: heading, prose: null }
  return { address, prose: rest }
}

/**
 * A heading without a colon that runs straight on into its sentence („Zu
 * Abs. 3 ist festzuhalten, dass …"): the address is the words before the
 * verb (`RUN_ON_VERB_RE`), and the whole line is the passage's first
 * paragraph. Whole, not cut at the verb: here the address is part of the
 * sentence — the subject of „Zu Abs. 3 ist festzuhalten" —, and „ist
 * festzuhalten, dass …" alone would be no sentence. Only where it ends one,
 * as in `splitHeading`.
 */
function splitRunOn(heading: string): SplitHeading {
  const words = heading.trim().split(/\s+/)
  let k = 0
  while (k < words.length && isAddressWord(words[k]!)) k++
  if (k < 2 || !RUN_ON_VERB_RE.test(words[k] ?? '') || !SENTENCE_END_RE.test(heading.trim())) return { address: heading, prose: null }
  return { address: words.slice(0, k).join(' '), prose: heading.trim() }
}

/**
 * „Zu Art. 1 (Änderung der Notariatsordnung)" and the bare „Artikel 1" — the
 * Artikel heading of the Besonderer Teil, in the forms ressorts type when they
 * type it as a passage rather than as an `erlz`.
 *
 * Both were measured, not guessed. Without the first, the Berufsrechts-
 * Änderungsgesetz 2024 left all 31 of its passages without a law; without the
 * second, the EU-Batterienverordnung Begleitgesetz left all 56 of its
 * passages without one, because it prints „Artikel 1" and the law's name as
 * two separate lines — the same shape `draftArticles` reads in the draft
 * text itself.
 *
 * Only where the heading names no § of its own: „Zu Art. 2 Z 1 (§ 7)" is a
 * passage about § 7, not a division of the package.
 */
export const ARTICLE_HEADING_RE = /^(?:zu\s+)?art(?:ikel)?\.?\s*(?:[0-9]+[a-z]?|[ivxlc]+)\b/i

/**
 * What stands after the number when the Artikel is a provision of another act
 * — „Zu Art. 7 Abs. 4 der RL Prozesskostenhilfe …" (Vorlage to 162/ME XXVI),
 * „Art. 13 der Verordnung (EU) Nr. 1151/2012 sieht vor …", „Art. 22 EMFG
 * verpflichtet …", „Zu Art. 79 Abs. 2 Z 2:" of a B-VG amendment: an Absatz,
 * a „der"/„des", or the act's abbreviation (two capitals, „RL", „B-VG").
 * A package's own Artikel is followed by its law in brackets, a Ziffer, a §,
 * a colon or nothing (02.10.2026).
 */
const CITATION_WORD_RE = /^(?:abs|absatz|uabs|unterabs|lit|satz|buchst|der|des)\b/i
const ACT_ABBREVIATION_RE = /^[A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]*[A-ZÄÖÜ]/

export function isCitation(next: string): boolean {
  return CITATION_WORD_RE.test(next) || ACT_ABBREVIATION_RE.test(next)
}

/** Whether a heading's leading „Art. N" cites another act rather than naming this package's Artikel. */
export function isCitedArticle(heading: string): boolean {
  const m = /^(?:zu\s+)?art(?:ikel)?\.?\s*(?:[0-9]+[a-z]?|[ivxlcdm]+)(?![0-9a-z])\s*(\S*)/i.exec(heading)
  return m !== null && isCitation(m[1]!)
}

/** „Zu Art. X1 (Änderung des …)" — the placeholder number of a part of a Sammelnovelle (22/ME XXVIII); the law stands in the brackets. */
const PLACEHOLDER_ARTICLE_RE = /^(?:zu\s+)?art(?:ikel)?\.?\s*x\d+\s*\(/i

/**
 * „Zu Artikel 4 (Änderung der Verordnung … gemäß § 107 Abs. 8 EStG 1988 …)":
 * the brackets hold the law's title, and the § in it is no address
 * (30.12.2026). Read as one, the heading divided nothing, and the Begründung
 * of Artikel 4 stood at the §§ of Artikel 3 (D19D1A6E, four Artikel).
 */
const TITLED_ARTICLE_RE = /^(?:zu\s+)?art(?:ikel)?\.?\s*(?:[0-9]+[a-z]?|[ivxlc]+)\s*\((?:Änderung|Aufhebung|Erlassung|Bundesgesetz|Verordnung|Novelle)\b[^§]*[a-zäöüß]\s+§[^:]*\)?:?$/i

/** Whether a heading divides the package rather than explaining a provision: an Artikel of its own, no § and no other act's. */
function isArticleHeading(heading: string): boolean {
  return (ARTICLE_HEADING_RE.test(heading) || PLACEHOLDER_ARTICLE_RE.test(heading)) && !isCitedArticle(heading) && (!headingAddress(heading).paragraphs.length || TITLED_ARTICLE_RE.test(heading))
}

/** „Besonderer Teil (Artikel II):" — the Artikel a part heading names for what stands under it. */
const PART_ARTICLE_RE = /\(\s*(?:zu\s+)?(art(?:ikel|\.)\s*(?:[0-9]+[a-z]?|[ivxlc]+))\b[^)]*\)/i

/** Passages read without a „Besonderer Teil" above them, each under the Artikel heading before it — which such a part takes as a passage. */
function underArticles(passages: readonly ExplanationsPassage[], article: string | null = null): ExplanationsPassage[] {
  return passages.flatMap((p) => {
    if (p.heading === null || !isArticleHeading(p.heading)) return [{ ...p, article }]
    article = p.heading
    return p.text.length ? [{ ...p, heading: null, article, paragraphs: [], items: [] }] : []
  })
}

/** Whether a heading opens the Allgemeiner or the Besonderer Teil, numbered or not — shared with `explanations/explanationsHtml.ts`. */
export function headedPart(heading: string): 'general' | 'special' | null {
  const squeezed = squeeze(heading)
  return GENERAL_RE.test(squeezed) ? 'general' : SPECIAL_RE.test(squeezed) ? 'special' : null
}

/**
 * „Zu Z 19 (§ 10):", „Zu Artikel 2: Änderung des Kraftfahrgesetzes 1967",
 * „Zu § 68a: Entspricht ein Eintragungsantrag …" — an address a ressort typed
 * as body text among its headings, cut from the reasoning behind it
 * (30.12.2026). Read as text, the Begründung of one § stood at the § before
 * it (217ED740, 0DEA26E3), and that of one law at another's (9EE78158).
 *
 * Only an Artikel, or a § the passage it stands in does not name: „Zu § 7:"
 * under „Zu Z 8 (§ 7 und § 8):" is read in its place, at both. A line without
 * a colon counts where nothing follows its address, so „Zu § 8a wird
 * klargestellt, dass …" and „Zu Artikel 3 ist anzumerken, dass …" stay the
 * sentences they are. Behind „Zu Artikel 3:" stands the law's name, or a
 * sentence of the reasoning.
 */
function addressInText(text: string, above: readonly string[]): { address: string; rest: string } | null {
  if (!addressHeading(text) || isCitedArticle(text)) return null
  const flat = outsideBrackets(text)
  const at = flat.indexOf(':')
  const address = at === -1 ? text : text.slice(0, at + 1)
  if (at === -1 && (SENTENCE_END_RE.test(text) || flat.split(/\s+/).some((word) => RUN_ON_VERB_RE.test(word)))) return null
  const rest = text.slice(address.length).trim()
  if (isArticleHeading(address)) return SENTENCE_END_RE.test(rest) ? { address, rest } : { address: text, rest: '' }
  return headingAddress(address).paragraphs.some((para) => !above.includes(para)) ? { address, rest } : null
}

function kindOf(heading: string): ExplanationsPartKind {
  const squeezed = squeeze(heading)
  const headed = headedPart(heading)
  if (headed) return headed
  if (WFA_PREFIXES.some((p) => squeezed.startsWith(p))) return 'wfa'
  return 'other'
}

/**
 * RIS Erläuterungen XML → parts and passages.
 *
 * The block stream comes from `parseRisXml`, the same reader the draft text
 * and the ME→RV comparison use, so the text normalisation is identical and a
 * `<kzinhalt>` page header is already gone. Table cells and figures arrive
 * with a `table:` prefix or without text at all; they are counted, not
 * printed (`dropped`).
 */
export function parseExplanations(xml: string): ExplanationsDocument {
  const blocks = parseRisXml(xml)
  /**
   * A part is open from the first block on, and an empty one is dropped at the
   * end. The alternative — opening parts lazily — makes every access below
   * nullable for one document shape that occurs anyway: prose before any
   * heading, which is how the unlabelled fifth of the corpus arrives.
   */
  let part: ExplanationsPart = { kind: 'other', heading: null, passages: [], chars: 0, dropped: 0 }
  const parts: ExplanationsPart[] = [part]
  let passage: ExplanationsPassage | null = null
  /** The Artikel heading in force — an `erlz` inside the Besonderer Teil. */
  let article: string | null = null
  /** No heading says where the Besonderer Teil begins. */
  const unlabelled = !blocks.some((b) => b.cls.startsWith('ueberschrift') && headedPart(b.text) === 'special')
  /** The heading read last, while nothing stands under it yet. */
  let bare: string | null = null

  const newPassage = (heading: string | null): ExplanationsPassage => {
    if (!heading) return { heading, article, paragraphs: [], items: [], text: [] }
    // The reasoning on the heading line is the passage's first paragraph, and
    // its §§ are citations, not the address (`splitHeading`). The Ziffern stay
    // read from the whole line: one that runs on names none (`ziffernOf`).
    const { line, printed, prose, paragraphs } = addressHeading(heading) ?? { line: heading, printed: heading, prose: null, paragraphs: headingAddress(heading).paragraphs }
    if (prose) part.chars += prose.length
    return { heading: printed, article, paragraphs, items: headingAddress(line).items, text: prose ? [prose] : [] }
  }

  for (const block of blocks) {
    const [tag, typ = ''] = block.cls.replace(/^table:/, '').split('/')
    const inTable = block.cls.startsWith('table:')
    const text = block.text.trim()
    // „Entwurf" (`ueberschrift/entwurf`) is a stamp over the document, no heading in it.
    if (!text || typ === 'entwurf') continue

    const above = bare
    bare = tag === 'ueberschrift' ? text : null
    if (tag === 'ueberschrift') {
      const kind = kindOf(text)
      // Inside the Besonderer Teil, an `erlz` is the heading of one Artikel —
      // „Zu Art. 2 (Änderung des KommAustria-Gesetzes)" — not a new part.
      if (typ === 'erlz' && part.kind === 'special' && kind === 'other') {
        article = text
        passage = null
        continue
      }
      /**
       * A part heading is normally an `erlz`. Some ressorts type the division
       * one level down instead — „Allgemeiner Teil:" and „Besonderer Teil:" as
       * `erll` (Studienbeitragsverordnung, seen on the page) — and reading
       * those as passages was wrong twice over: the document counted as
       * ungegliedert although it says exactly how it is divided, and its
       * general part then ended on an empty „Besonderer Teil:" heading.
       *
       * Only those two names are promoted. Every other `erll` stays a passage,
       * or every „Kompetenzgrundlage:" would become a part of its own.
       */
      if (typ === 'erlz' || kind === 'general' || kind === 'special') {
        // The document's own title opens nothing, wherever it stands:
        // „Erläuterungen" as a part name would be a part we claim to have
        // recognised.
        if (DOC_TITLE_RE.test(squeeze(text))) continue
        /**
         * The Artikel printed right above „Besonderer Teil", or in its own
         * brackets, heads what follows (30.12.2026): „Zu Art. 1 (…)", then
         * „Besonderer Teil", in B1484CC2, whose ten §§ of the new law had no
         * Begründung, for in a package a passage without a law is left out.
         * And 6E101FAC and 0F9A8F06 print the pair once per Artikel: it is one
         * Besonderer Teil, and everything under the second was lost.
         */
        const own = kind === 'special' ? (PART_ARTICLE_RE.exec(text)?.[1] ?? (above && isArticleHeading(above) ? above : null)) : null
        if (own === above && part.passages.at(-1)?.heading === above && !part.passages.at(-1)!.text.length) part.passages.pop()
        const open = kind === 'special' ? parts.find((p) => p.kind === 'special') : undefined
        part = open ?? { kind, heading: text, passages: [], chars: 0, dropped: 0 }
        if (!open) parts.push(part)
        passage = null
        article = own
        continue
      }
      // Inside the Besonderer Teil, the Artikel heading may arrive as an
      // ordinary passage heading too — then it divides the package rather
      // than explaining a provision.
      if (part.kind === 'special' && isArticleHeading(text)) {
        article = text
        passage = null
        continue
      }
      // `erll` and everything else a ressort typed as a heading (`art`, `g1`,
      // `g1min`): a passage opens under it.
      passage = newPassage(text)
      part.passages.push(passage)
      continue
    }
    const inText = part.kind === 'special' || (unlabelled && part.kind !== 'wfa') ? addressInText(text, passage?.paragraphs ?? []) : null
    if (inText && !inTable) {
      const law = part.kind === 'special' && isArticleHeading(inText.address)
      if (law) {
        article = inText.address
        passage = null
        if (!inText.rest) continue
      }
      passage = newPassage(law ? null : inText.address)
      part.passages.push(passage)
      if (!inText.rest) continue
      passage.text.push(inText.rest)
      part.chars += inText.rest.length
      continue
    }
    // Prose. A part that starts without a heading gets an anonymous passage,
    // which is how „Hauptgesichtspunkte" prose before the first `erll` reaches
    // the page at all.
    if (!passage) {
      passage = newPassage(null)
      part.passages.push(passage)
    }
    // A figure carries the GIF path as its text (trap 3), a table cell carries
    // a fragment of a layout. Neither is a sentence of the reasoning.
    if (inTable || typ === 'abbobj' || IMAGE_PATH_RE.test(text)) {
      part.dropped++
      continue
    }
    passage.text.push(text)
    part.chars += text.length
  }

  // The eager first part, where the document opened with a heading after all.
  if (!parts[0]!.passages.length && !parts[0]!.dropped) parts.shift()

  const first = (kind: ExplanationsPartKind): ExplanationsPart | null => parts.find((p) => p.kind === kind) ?? null
  const labelled = first('general')
  const inferred = labelled ? null : inferGeneral(parts)
  const general = labelled ?? inferred
  const special = first('special')
  // Where the ministry typed no „Besonderer Teil", the passages say where it
  // begins — see `divide`.
  const divided = special || !general ? null : divide(general)
  const specialOfOurs = special ? null : (divided?.special ?? addressedParts(parts))
  const addressed = special ?? specialOfOurs
  return {
    parts,
    general: divided?.general ?? general,
    generalInferred: !labelled && inferred !== null,
    special: addressed && { ...addressed, passages: sentencesAsText(addressed.passages) },
    specialInferred: specialOfOurs !== null,
    chars: parts.reduce((sum, p) => sum + p.chars, 0),
  }
}

/**
 * „Zu § 1:", „Zu Z 4 (§ 54c Abs. 1a):", „Zu Artikel 1: Erneuerbaren-Ausbau-…"
 * — a passage heading that is an address rather than a topic.
 *
 * Anchored on „Zu" plus a real address, so „Zum Verhältnis zu § 5" and any
 * other prose heading that happens to cite a § stays in the general part.
 */
const ADDRESS_HEADING_RE = /^zu\s+(?:§|z\s*\d|art\b|artikel\b|abs\b|anlage\b)/i

/** Whether a line stands in the form of an address; every form a passage opens with: `addressHeading`. */
export function isAddressHeading(heading: string): boolean {
  return ADDRESS_HEADING_RE.test(normalizeText(heading).trim())
}

/** A line that opens a passage, read (`addressHeading`). */
export interface AddressHeading {
  /** The whole line in the form the address rules read (`plainAddress`) */
  line: string
  /** Its address, as the ministry printed it */
  printed: string
  /** The reasoning behind the address on the same line (`splitHeading`) */
  prose: string | null
  /** The §§ the passage is about */
  paragraphs: string[]
}

/**
 * A heading line read, for the RIS reader and Parliament's
 * (`explanations/explanationsHtml.ts`) alike — null where the line opens no
 * passage. One function for both: each had its own list of forms until
 * 31.12.2026, and „Zum Entfall des § 20a:" opened a passage in one only.
 */
export function addressHeading(text: string): AddressHeading | null {
  const line = plainAddress(text) ?? text
  if (!isAddressHeading(line)) return null
  const { address, prose } = splitHeading(line)
  return {
    line,
    printed: line === text ? address : text.slice(0, text.length - (line.length - address.length)),
    prose,
    paragraphs: ABSATZ_SENTENCE_RE.test(address) ? [] : headingAddress(address).paragraphs,
  }
}

/**
 * A heading typed in another form than „Zu § 1:" or „Zu Z 4 (…):", as that
 * form — what it prints stays the ministry's line. Null where it is none.
 */
function plainAddress(text: string): string | null {
  return zuDenZiffern(text) ?? zuDenParagraphen(text) ?? zumEntfall(text) ?? zuNummer(text)
}

/**
 * „Zu den Z 22 und 102 (§§ 20 Abs. 5 und 193 Abs. 5):", „Zu den Art. 1 Z 5,
 * 10 und 15 sowie Art. 4 Z 1 …:" — the plural heading over several Ziffern,
 * read as the singular „Zu Z 22 und 102 (…)" (14.11.2026), or null.
 *
 * The address test (`isAddressHeading`) wants an address right behind „Zu",
 * so these lines were text of the passage before them: 58/ME XXVIII's Z 102
 * and 137 had no Begründung, and the page called it absent. Only a Ziffer
 * list the grammar reads (`ziffernOf`: numbers, ranges, „und") opens a
 * passage this way (for §§: `zuDenParagraphen`); „Zu den Abs. …" and „Zu den
 * Änderungen des …" stay what they were — an Absatz heading under a § passage
 * belongs to it, and the rest is prose. Which change a passage explains is
 * then decided as for every Ziffer heading: by its number, held to the §§
 * (`fitsParagraphs`, `misnumbered`).
 */
function zuDenZiffern(text: string): string | null {
  const m = /^Zu\s+den\s+(?=Z\s*\d|Art(?:ikel|\.)?\s*\S+\s+Z\s*\d)/i.exec(text)
  if (!m) return null
  const line = `Zu ${text.slice(m[0].length)}`
  return ziffernOf(line).length ? line : null
}

/**
 * „Zu den §§ 26 bis 31 UbG:", „Zu den § 1 und 2:" — the same over several §§,
 * read as „Zu §§ 26 bis 31 UbG:" (30.12.2026), or null.
 *
 * Until then they stayed text: the Begründung of §§ 1 and 2 stood nowhere and
 * the page said the ressort gave none (221/ME XXVII), and that of §§ 8 to 10
 * was compared as § 7's (32/ME XXVIII). A line that says anything but an
 * address and a law's name before its colon or its dash is a sentence: „Zu den
 * §§ 78 Abs. 1 Z 2 und 249 Abs. 1 Z 2 siehe die Erläuterungen oben …" (58/ME).
 */
function zuDenParagraphen(text: string): string | null {
  const m = /^Zu\s+den\s+§+\s*/i.exec(text)
  if (!m) return null
  const line = `Zu §§ ${text.slice(m[0].length)}`
  const address = outsideBrackets(line).split(/:|\s[-–]\s/)[0]!.trim().split(/\s+/)
  return address.every((word) => /^[§\dA-ZÄÖÜ]/.test(word) || ADDRESS_WORD_RE.test(word) || word === 'allgemein') ? line : null
}

/**
 * „Zum Entfall des § 20a:", „Zu Entfall § 14 Abs. 3:" — the heading of a §
 * that goes, read as „Zu § 20a:" (30.12.2026), or null. As text it stood
 * under the § before, and the page said the ressort had given no Begründung
 * for the repeal (48/ME XXVI, 176/ME XXVII). Only a line that ends in its one
 * colon: „Zum Entfall des bisherigen § 265 siehe die Erläuterungen …"
 * (58/ME XXVIII) is a sentence, and „Zum Entfall des Abs. 2 Z 2:" names no §.
 */
function zumEntfall(text: string): string | null {
  const m = /^Zum?\s+Entfall\s+(?:(?:des|der|von)\s+)?(?=§[^:]{1,200}:$)/i.exec(text)
  return m ? `Zu ${text.slice(m[0].length)}` : null
}

/** „1 und 3", „21 bis 24", „15a": the numbers of a Ziffer heading. */
const NUMBER_LIST = String.raw`\d+[a-z]?(?:\s*(?:,|und|bis|sowie)\s*\d+[a-z]?)*`
const SPELLED_ZIFFER_RE = new RegExp(String.raw`^Zu\s+(?:Ziffern?\s+(?=${NUMBER_LIST}\s*(?:\(|:|$))|(?=${NUMBER_LIST}\s*\(\s*§))`, 'i')

/**
 * „Zu 24 (§ 306):" and „Zu Ziffern 2 und 3 (§§ 31 Abs. 1a und 37 Z 3 ARHG)" —
 * Ziffer headings without the „Z", read as „Zu Z 24 (§ 306):" (30.12.2026), or
 * null. As text the Begründung stood in the passage before it: 138/ME XXVII
 * compared § 299 with the reasoning for §§ 306 and 316, and 2/ME XXVII had
 * none for four of its laws. A bare number counts only before its § in
 * brackets.
 */
function zuNummer(text: string): string | null {
  const m = SPELLED_ZIFFER_RE.exec(text)
  if (!m) return null
  const line = `Zu Z ${text.slice(m[0].length)}`
  return ziffernOf(line).length ? line : null
}

/**
 * „Zu Abs. 3 vgl. die Erläuterungen zu § 344 Abs. 4." — a sentence on an
 * Absatz of the § above; the § in it is where the reader is sent, and the
 * passage stood there (69 d.B. XXVI, seven of them, 30.12.2026).
 */
const ABSATZ_SENTENCE_RE = /^Zu\s+(?:Abs\.?|lit\.?)\s[^:]*\s(?:vgl\.|siehe|ist|sind|kann|können|wird|werden)\s/i

/** A colon ends a title of this length at most: „Zugangs-VO:", „Zur Novellierung der §§ 7 und 8:". */
const COLON_TITLE_MAX_WORDS = 7

/**
 * Whether a line typed as a heading is a sentence of the reasoning: it ends
 * like one, or it runs on to a list („… laut Art. 10 Abs. 5 um:"), and says
 * more outside its brackets than an address does.
 */
function isSentenceHeading(heading: string): boolean {
  const outside = outsideBrackets(heading).split(/\s+/).filter(Boolean)
  if (addressHeading(heading) || outside.every(isAddressWord)) return false
  if (/[.!?;]["'“”»«)\]]*$/.test(heading)) return true
  return heading.endsWith(':') && !/^zu[mr]?\s/i.test(heading) && outside.length > COLON_TITLE_MAX_WORDS
}

/** „… zu ermöglichen. Zu § 20 (Sonstige Drittstaatsangehörige)": an address typed onto the end of such a sentence. */
const ADDRESS_AFTER_SENTENCE_RE = /^(.*[.!?])\s*(Zu\s+(?:§|Z\s*\d)(?:[^.]|Abs\.)*)$/

/**
 * The sentences a ressort typed as a heading put back into the passage they
 * stand in (30.12.2026). Each opened a passage of its own, addressed by the
 * §§ it cites: „… gem. § 109 Abs. 10 SchFG erfolgt eine Begriffsanpassung …"
 * was kept from the Ziffer it explains (C9055EC9), and „Abs. 3 stellt klar
 * … gemäß § 6 …" stood at § 6 instead of § 18 (C6C19BE4). Before the first
 * address such a sentence explains no § and names none.
 */
function sentencesAsText(passages: readonly ExplanationsPassage[]): ExplanationsPassage[] {
  const out: ExplanationsPassage[] = []
  const append = (text: readonly string[], article: string | null) => {
    const last = out.at(-1)
    if (last && last.article === article) out[out.length - 1] = { ...last, text: [...last.text, ...text] }
    else out.push({ heading: null, article, paragraphs: [], items: [], text: [...text] })
  }
  for (const p of passages) {
    const [, sentence, address] = (p.heading !== null && !addressHeading(p.heading) && ADDRESS_AFTER_SENTENCE_RE.exec(p.heading)) || []
    if (sentence && address) {
      append([sentence], p.article)
      out.push({ ...p, heading: address, ...headingAddress(address) })
    } else if (p.heading !== null && isSentenceHeading(p.heading)) append([p.heading, ...p.text], p.article)
    else out.push(p)
  }
  return out
}

/**
 * The boundary inside a document that never typed „Besonderer Teil".
 *
 * A fifth of the drafts head their general prose („Allgemeiner Teil" or
 * nothing at all) and then simply start „Zu § 1:", without a divider in
 * between: the Erneuerbaren-Ausbau-Beschleunigungsgesetz runs 106.262
 * characters that way, 57 passages of which all but three are per-§ commentary.
 * Printing that as „what is this law meant to do" would be the opposite of a
 * triage aid.
 *
 * The Legistische Richtlinien' own convention supplies the cut: the Besonderer
 * Teil is exactly the run of addressed passages. So the part is divided at the
 * first one — and the halves are marked as inferred, because the ministry drew
 * no such line itself.
 */
function divide(general: ExplanationsPart): { general: ExplanationsPart; special: ExplanationsPart } | null {
  let at = general.passages.findIndex((p) => p.heading !== null && (ADDRESS_HEADING_RE.test(p.heading) || isArticleHeading(p.heading)))
  if (at === -1) return null
  // A heading with nothing under it belongs to what follows, not to what
  // precedes: „Zu den einzelnen Bestimmungen:" standing alone at the end of
  // the general part announces the Besonderer Teil rather than closing the
  // general one.
  while (at > 0 && !general.passages[at - 1]!.text.length) at--
  const special = specialOf(underArticles(general.passages.slice(at)))
  // Nothing before the first address: the document is its Besonderer Teil
  // (B171591E, 9A3C6C25, BACDB992, 30.12.2026). It stays printed as a whole,
  // and its passages stand at their §§ all the same.
  if (at === 0) return { general, special }
  const passages = general.passages.slice(0, at)
  return { general: { kind: 'general', heading: general.heading, passages, chars: charsOf(passages), dropped: 0 }, special }
}

function charsOf(passages: readonly ExplanationsPassage[]): number {
  return passages.reduce((sum, p) => sum + p.text.reduce((n, t) => n + t.length, 0), 0)
}

/** A Besonderer Teil of our own delimiting: no heading, for the ministry printed none. */
function specialOf(passages: ExplanationsPassage[]): ExplanationsPart {
  return { kind: 'special', heading: null, passages, chars: charsOf(passages), dropped: 0 }
}

/**
 * The Besonderer Teil under another name — „Zu den einzelnen Bestimmungen"
 * (FE49FAAD, 25 passages), „Zum X. Abschnitt (Familie und Jugend):"
 * (851FA896), „Zu Artikel 1 (Änderung des Umsatzsteuergesetz 1994)"
 * (00E461DA) — in a document that heads no part „Besonderer Teil": the parts
 * that hold addressed passages (30.12.2026). Until then none of them stood at
 * its §.
 */
function addressedParts(parts: readonly ExplanationsPart[]): ExplanationsPart | null {
  const held = parts.filter((p) => p.kind === 'other' && p.passages.some((q) => q.heading !== null && ADDRESS_HEADING_RE.test(q.heading)))
  return held.length ? specialOf(held.flatMap((p) => underArticles(p.passages, p.heading !== null && isArticleHeading(p.heading) ? p.heading : null))) : null
}

/**
 * The reasoning of a document that never says „Allgemeiner Teil" (trap 4):
 * everything before the Besonderer Teil, as one part.
 *
 * Two conditions, and both are refusals rather than guesses. A document that
 * carries a WFA part is out — there the unlabelled prose is as likely to be
 * form-sheet as reasoning, and this function cannot tell. A document whose
 * leading parts carry headings of their own is out too: a ressort that names
 * its parts and does not name one „Allgemeiner Teil" has said something, and
 * overruling it would put „Zu den einzelnen Bestimmungen" under the promise of
 * a general part.
 */
function inferGeneral(parts: ExplanationsPart[]): ExplanationsPart | null {
  if (parts.some((p) => p.kind === 'wfa')) return null
  const specialAt = parts.findIndex((p) => p.kind === 'special')
  const leading = (specialAt === -1 ? parts : parts.slice(0, specialAt)).filter((p) => p.chars > 0)
  if (!leading.length || leading.some((p) => p.heading !== null)) return null
  return {
    kind: 'general',
    heading: null,
    passages: leading.flatMap((p) => p.passages),
    chars: leading.reduce((sum, p) => sum + p.chars, 0),
    dropped: leading.reduce((sum, p) => sum + p.dropped, 0),
  }
}

/**
 * Whether the parse found prose at all.
 *
 * The same failure the Textgegenüberstellung has (`isScanned`): RIS carries
 * some older documents as images with an XML shell around them. There the
 * answer is "we cannot read this one", never an empty section that looks like
 * a draft without reasoning.
 */
export function hasReadableText(doc: ExplanationsDocument): boolean {
  return doc.chars > 0
}
