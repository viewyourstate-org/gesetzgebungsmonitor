/**
 * The motions to change a law's text, as Salzburg's committee reports record
 * them (27.12.2026; read over the 418 reports on disk, 2015–2026): those moved
 * in the committee stand in the report's body, those of the plenary in the
 * Landtag's Beschluss at its end.
 *
 * The report is running text about deputies who are named in every sentence.
 * What leaves this module is made of fixed words, Klubs, numbers of §§ and
 * names of laws only, never a passage of the report; whoever moved a motion
 * is named by Klub, and only where the report says it was the Klub's
 * (docs/decisions/legal.md, „A holder of public office is named …").
 *
 * Left out is a motion that asks the Landesregierung for something: it changes
 * no text, whatever the report calls it („Zusatzantrag"), as an
 * Entschließungsantrag does not.
 *
 * What is not read stays open: a motion without its outcome, or without the
 * §§ it is about, is one, and the page says what is missing
 * (`app/utils/landAmendmentRows.ts`). The §§ are those its instructions name:
 * a point of the draft it drops by its number alone („die Z 6 entfällt") is
 * not among them (1 of 62 motions, LGBl. Nr. 54/2021).
 *
 * PURE MODULE.
 */
import type { LandAmendedPlace, LandAmendment, RecordedVote } from '#shared/types'
import { romanToInt } from '#shared/utils/gp'
import { placesNamed } from '../../diff/instructionPlace'
import { klubOf, voteOf } from './salzburgVote'

const KIND = String.raw`(?:Abänderungs|Zusatz)(?:antrag|anträge)`
/** Running text up to the sentence's end; a full stop behind an abbreviation or a number is none. */
const IN_SENTENCE = String.raw`(?:[^.:]|(?<=\b(?:Abg|KV|Mag|Mag\.a|Dr|Dr\.in|Ing|Art|Nr|Abs|Z|\d{1,3}))\.)`
/* „bringt für die ÖVP folgenden Abänderungsantrag zu Ziffer 1.2. der Regierungsvorlage ein" */
const COMMITTEE_MOTION_RE = new RegExp(String.raw`\bbring(?:t|e|en)\s+(?<before>${IN_SENTENCE}{0,160}?)(?<!\p{L})(?<kind>(?:\S+-\s?)?${KIND})(?<after>${IN_SENTENCE}{0,160}?)\s+ein(?=[:,.\s])`, 'gu')
/* „wurde von der FPÖ folgender Abänderungsantrag eingebracht", „wurde ein Fünf-Parteien-Abänderungsantrag eingebracht" */
const PLENARY_MOTION_RE = new RegExp(String.raw`\bwurden?\s+(?<before>${IN_SENTENCE}{0,80}?)(?<!\p{L})(?<kind>(?:\S+-\s?)?${KIND})(?<after>\s+gemeinsam)?\s+eingebracht\b`, 'gu')
/** No motion on the text: it asks the government for something, stands as a motion of its own, or only takes note of a report; or it is announced here and brought further down. */
const NOT_ON_THE_TEXT_RE = /^(?:,[^:]{0,160}:|[\s:,]*)\s*(?:Der Salzburger Landtag wolle beschließen:\s*)?(?:wonach\s+)?[Dd]ie\s+(?:Salzburger\s+)?Landesregierung\s+(?:wird|solle?|beauftragt)\b|^,\s+der als selbständiger\b|^,\s+den Bericht\b|^\.\s+\([^)]*weiter unten\b/

/**
 * Whose motion it is: „für die GRÜNEN", „von der FPÖ", „SPÖ-Abänderungsantrag",
 * „Abänderungsantrag der ÖVP"; null for one of several Klubs. Before the
 * motion only where no other noun stands between: „nach der von der SPÖ
 * beantragten Unterbrechung folgenden Abänderungsantrag" is not the SPÖ's.
 */
function moverOf(before: string, kind: string, after: string): string | null {
  const by = /(?:^|\s)(?:für|namens|von)\s+(?:die|den|der)\s+(\S+)(?:\s+PLUS)?(?:\s+\p{Ll}+)*\s*$/u.exec(before)?.[1]
  const of = /^\s+der\s+(\S+?)(?=\s*(?:$|zu\b|zur\b|in\b))/.exec(after)?.[1]
  return klubOf(by) ?? klubOf(/^(\S+?)-/.exec(kind)?.[1]) ?? klubOf(of)
}

const VERDICT = 'angenommen|abgelehnt|zum Beschluss erhoben'
const VOTE = String.raw`${IN_SENTENCE}{0,400}?`
/* „Dieser Abänderungsantrag wird mit den Stimmen … abgelehnt", „Der Abänderungsantrag der GRÜNEN zu Artikel 3 wird …" */
const BY_NAME = new RegExp(String.raw`(?<which>Diese[rs]?|Der|Die)\s+(?:\S+-)?${KIND}(?<of>\s+der\s+\S+)?${IN_SENTENCE}{0,40}?\s+(?:wird|werden|wurde|wurden)\s+(?<vote>${VOTE})\s*(?<verdict>${VERDICT})\b`, 'g')
/* „… wird der Abänderungsantrag sowie die dadurch veränderte Vorlage einstimmig angenommen" */
const WITH_THE_ITEM = new RegExp(String.raw`\bwird\s+der\s+${KIND}(?<of>\s+der\s+\S+)?(?<vote>${VOTE})\s*(?<verdict>${VERDICT})\b`, 'g')
/* Behind the motion itself: „…, der mehrheitlich zum Beschluss erhoben wird", „…, welche in der Folge einstimmig …" */
const BEHIND_IT = new RegExp(String.raw`^,\s+(?:der|die|welche[rs]?)\s+(?<vote>${VOTE})\s*(?<verdict>${VERDICT})\s+(?:wird|wurde|werden|wurden)\b`, 'g')
/* What it changed, adopted with it: „in der durch den Abänderungsantrag der ÖVP modifizierten Fassung einstimmig angenommen", „in der Fassung des Abänderungsantrages …" */
const AS_AMENDED = new RegExp(String.raw`in der (?:durch den\s+(?:\S+-)?${KIND}(?<of>\s+der\s+\S+)?\s+(?:modifizierten|geänderten|ergänzten)\s+(?:Fassung|Form)|Fassung des Abänderungsantrage?s)(?<vote>${VOTE})\s*(?<verdict>${VERDICT})\b`, 'g')
/** How a report says what became of a motion, the plainest first. */
const OUTCOMES = [BY_NAME, WITH_THE_ITEM, BEHIND_IT, AS_AMENDED]
const WITHDRAWN_RE = new RegExp(String.raw`${KIND}(?:(?!${VERDICT})[^.]){0,80}?\bzurückgezogen\b|\bzieht\b[^.]{0,80}?${KIND}[^.]{0,20}?\bzurück\b`)

/** `text`: the motion itself, up to the sentence that says what became of it, or behind it. */
type Outcome = Pick<LandAmendment, 'outcome' | 'vote' | 'voteText' | 'votedAsAmended'> & { mover: string | null; text: string }

/**
 * What became of the motion, in the report's text behind it. Where the report
 * records several, only a sentence that says which one it means is taken:
 * „Dieser …", or the Klub whose motion it is.
 */
function outcomeOf(after: string, by: string | null, alone: boolean): Outcome {
  for (const re of OUTCOMES) {
    const said = [...after.matchAll(re)].filter((m) => {
      const of = klubOf(m.groups!.of?.trim().replace(/^der\s+/, ''))
      return re === BEHIND_IT || m.groups!.which?.startsWith('Diese') || (of ? of === by || (alone && !by) : alone)
    }).map((m) => ({
      outcome: m.groups!.verdict === 'abgelehnt' ? 'refused' as const : 'adopted' as const,
      text: motionVoteOf(`${m.groups!.vote} `),
      mover: klubOf(m.groups!.of?.trim().replace(/^der\s+/, '')),
      motion: re === BEHIND_IT ? after.slice(m[0].length) : after.slice(0, m.index),
    }))
    if (!said.length) continue
    const [first] = said
    // Its own sentence speaks of it once. The amended parts are each voted on: said only where all went one way.
    const all = re === AS_AMENDED ? said : [first!]
    if (all.some((s) => s.outcome !== first!.outcome)) continue
    const text = all.every((s) => s.text === first!.text) ? first!.text : null
    const vote = text ? klubVoteOf(text, first!.outcome === 'refused') : null
    return { outcome: first!.outcome, vote, voteText: vote ? null : text, ...(re === AS_AMENDED ? { votedAsAmended: true as const } : {}), mover: first!.mover, text: first!.motion }
  }
  const withdrawn = WITHDRAWN_RE.exec(after)
  return { outcome: withdrawn ? 'withdrawn' : null, vote: null, voteText: null, mover: null, text: after.slice(0, withdrawn?.index) }
}

/** The vote in the report's words (`voteOf`), with the older reports' „mehrheitlich". */
const motionVoteOf = (sentence: string): string | null => voteOf(sentence) ?? (/\bmehrheitlich\b/.test(sentence) ? 'Mehrheitlich' : null)

/**
 * The vote Klub by Klub, on the MOTION: a motion refused „mit den Stimmen von
 * ÖVP" had the ÖVP against it. Null where a side holds more than Klubs, a
 * single vote or a deputy without one: then the report's words stand.
 */
function klubVoteOf(text: string, refused: boolean): RecordedVote | null {
  if (text === 'Einstimmig') return { einstimmig: true }
  const said = /^Mehrstimmig, mit (?:den )?Stimmen (.+?) gegen die Stimmen? (.+)$/.exec(text)
  if (!said) return null
  const sides = said.slice(1).map((side) => side!.replace(/^(?:von|der|des)\s+/, '').replace(/KPÖ PLUS/g, 'KPÖ').split(/,\s*|\s+und\s+/).map((k) => (/^\S+$/.test(k) ? klubOf(k) : null)))
  if (sides.some((side) => side.includes(null))) return null
  const [first, second] = sides as string[][]
  return refused ? { infavor: second!, against: first! } : { infavor: first!, against: second! }
}

const ARTIKEL = String.raw`\bArt(?:ikel[ns]?|\.)?\s+(?<artikel>[IVXL]+|\d+[a-z]?)\b`
/**
 * A law by the shape of its name, since the page prints it as the report has
 * it: one word that ends as a law's does, before it „Salzburger", an
 * adjective or the first half of a compound („Stiftungs- und"), behind it its
 * abbreviation. Anything else in the brackets is free text, where a person
 * may be named.
 */
const LAW_NAME = String.raw`(?:(?:Änderung(?:en)?|Aufhebung)\s+de[sr]\s+)?(?:(?:Salzburger|Allgemeine[ns]?|[Ll]andwirtschaftliche[ns]?|forstwirtschaftliche[ns]?|und|\p{L}[\p{L}-]*-)\s+)*(?:S\.)?\p{L}[\p{L}-]{2,}(?:gesetz(?:es)?|ordnung|G)(?:\s+\d{4})?(?:\s+–\s+(?:S\.|\p{L}+-)?\p{L}*G(?:\s+\d{4})?)?`
/* „Artikel 1 Ziffer 13 (Raumordnungsgesetz 2009)", „Artikel I (Änderung des Gemeinde-Vertragsbedienstetengesetzes 2001)" */
const ARTIKEL_LAW_RE = new RegExp(String.raw`${ARTIKEL}(?:\s+(?:Z|Ziffer|Z\.)\s*[\d.]+[a-z]?|\s+der Vorlage Nr\.? \d+)?\s*\((?<law>${LAW_NAME})\)`, 'gu')

/** The law each Artikel of the package changes, where the report names it in brackets, by the Artikel's number. */
export function artikelLaws(report: string): ReadonlyMap<string, string> {
  return new Map([...report.matchAll(ARTIKEL_LAW_RE)].map((m) => [m.groups!.artikel!, m.groups!.law!]))
}

/** An instruction as the new text of another: „13.3. [§ 20] Abs 3 entfällt." Its places are the motion's too. */
const NESTED_RE = /^(?:(?:Z\s*\d+[a-z]*\s+)?\d+[a-z]*(?:\.\d+[a-z]*)*\.\s+(?:Im|In|Nach|Vor|Am|Zu|Die|Der|Das|Abs|\(?\[?§)|I[mn]\s)/
/** A new § at the head of what is put in, behind its title: „eingefügt: ‚§ 27a Wiedereingliederungsteilzeit'". */
const NEW_UNIT_RE = /((?:ein|an)gefügt:)\s*([„‚"]?)([^§„"(]{0,120}?)(§\s*\d+[a-z]+)(?=\s)/g
const INSTRUCTION_RE = /\b(?:laute[nt]|eingefügt|angefügt|ersetz(?:t|en)|ergänzt|entfallen|entfällt|erhält|erhalten|bezeichnet|abzuändern|vorgenommen|geändert|gestrichen|betrifft|erhöht|aufgenommen)\b/
/** How a motion opens before its instructions. */
const PREAMBLE_RE = /^(?:Abänderungsantrag zu|Zusatzantrag zu|[Dd]er Salzburger Landtag|Das in der|Das beiliegende|Die Vorlage|Z \d+\S* §)/
/** Someone speaks, or the committee votes: the motion is over. */
const SPOKEN_RE = /\b(?:Abg|HR|Klub\S*|Land(?:es|tags)\S*in|Landesrat|Landeshauptmann|Experte)\b|\b(?:sei|habe|seien|hätten|würden?|werde|meldet|Wortmeldung\S*|angenommen|abgelehnt)\b/

/** Behind a closing mark: the motion's next point or its end, so every quotation is closed here, also one whose own mark the report leaves out. */
const POINT_ENDS_RE = /^\s*(?:\d{1,3}\s+)?(?:$|\d+\.\s+[\p{Lu}§]|(?:Abg|Klub|HR|Land|Diese|Der Ab|In der Spez))/u

/** The motion's instructions without the text they quote; null where its quotation marks do not add up. `nested`: one left open runs to the end. */
function instructions(text: string, nested = false): string | null {
  let out = ''
  let quoted = ''
  const open: string[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    // The straight mark says by its place which of the two it is; a closing mark right before a word opens (LGBl. Nr. 59/2018).
    const opens = c === '„' || (c === '"' ? /[\s(]"\S/.test(` ${text}`.slice(i, i + 3)) : c === '“' && !open.length && /^\p{Lu}/u.test(text.slice(i + 1)))
    const closes = !opens && (c === '“' || c === '”' || c === '"')
    if (closes && !nested && POINT_ENDS_RE.test(text.slice(i + 1))) open.length = Math.min(open.length, 1)
    if (opens && !open.length) quoted = ''
    if (open.length && !(closes && open.length === 1)) quoted += c
    else if (!opens && !closes) out += c
    if (opens) open.push(c)
    else if (closes && open.length) {
      open.pop()
      if (!open.length) out += NESTED_RE.test(quoted) && INSTRUCTION_RE.test(quoted) ? ` ${instructions(quoted, true)} ` : ' … '
    }
  }
  return open.length && !nested ? null : out
}

/** The motion's own sentences, from the first to the last that gives an instruction. */
function ownSentences(text: string): string {
  const sentences = text.replace(/^[\s:.,]+/, '').split(/(?<!\b(?:Abs|Art|Nr|Z|S|lit|BlgLT|Sess|GP|\d+[a-z]?))\.\s+(?=\p{Lu}|\d)|(?<=…\s?)\s+(?=\d+\.\s|\p{Lu})/u)
  const end = sentences.findIndex((s) => !PREAMBLE_RE.test(s.trim()) && (!INSTRUCTION_RE.test(s) || SPOKEN_RE.test(s)))
  return (end < 0 ? sentences : sentences.slice(0, end)).join('. ')
}

/**
 * A § the motion names and does not change: where a new one goes („nach § 2
 * eingefügt", but „nach § 2 Abs 1" is inside § 2; „der den § 47 betreffenden
 * Zeile" of the table of contents), and one of a law of the Bund („des § 2a
 * des Bundesfinanzierungsgesetzes").
 */
const BESIDE_RE = /\bden\s+§\s*\d+[a-z]*\s+betreffenden|\b(?:[Nn]ach|[Vv]or)\s+(?:dem\s+)?§\s*\d+[a-z]*(?!\s*(?:Abs|Z|lit)|[a-z\d])|§\s*\d+[a-z]*(?:\s+(?:Abs|Z)\.?\s*\d+)*\s+de[sr]\s+Bundes/g
/** „Zu Z 30.1 (§ 178 Abs 1)", „[§ 20] Abs 3": the § a point of the draft changes; behind a noun it is what a text refers to („Aufwandsentschädigung (§ 189)"). */
const BRACKETED_RE = /(?<!(?!\bI[mn]\s)\p{Lu}\p{L}+\s?)[([]\s*=?\s*((?:§|Anlage)[^()[\]]*)[)\]]/gu
/** „zur Anlage 2 in Art I": the Artikel first, as everywhere else. */
const UNIT_IN_ARTIKEL_RE = new RegExp(String.raw`((?:§|Anlage)\s*\d+[a-z]*(?:\s+(?:Abs|Z)\.?\s*\d+)*)\s+in\s+(${ARTIKEL})`, 'gu')
const unitNumber = (unit: string) => Number(/\d+/.exec(unit)?.[0] ?? 0)
const artikelNumber = (artikel: string | null) => (artikel ? Number(/^\d+/.exec(artikel)?.[0] ?? romanToInt(artikel)) : 0)

/** New text the report sets without quotation marks: from the colon to the motion's next point. */
const UNQUOTED_RE = /((?:laute[nt]|gefügt)\b[^:….]{0,60}:)\s+(?![\s…„]|Z\s*\d|\d+[a-z]*\.|I[mn]\s).*?(?=\s\d+\.\s+(?:Im|In|Nach|Vor|Am|Zu|Die|Der|Das|§)\s|$)/g

/** The §§ and Anlagen a text names, by the Artikel they stand in, in the law's order. */
function placesIn(text: string, laws: ReadonlyMap<string, string>, inArtikel: string | null): LandAmendedPlace[] {
  const clean = text
    .replace(BRACKETED_RE, ' $1 ')
    .replace(UNIT_IN_ARTIKEL_RE, '$2 $1')
    .replace(BESIDE_RE, ' ')
    .replace(/\b(Abs|lit)\s+(?=[\da-z])/g, '$1. ')
  const parts = [{ artikel: inArtikel, from: 0 }, ...[...clean.matchAll(new RegExp(ARTIKEL, 'gu'))].map((m) => ({ artikel: m.groups!.artikel!, from: m.index }))]
  const places = new Map<string | null, Set<string>>()
  parts.forEach(({ artikel, from }, i) => {
    const units = [...placesNamed(clean.slice(from, parts[i + 1]?.from)).places].flatMap((p) => /^(?:§|Anlage) \S+/.exec(p)?.[0] ?? [])
    if (!units.length && i === 0) return
    const known = places.get(artikel) ?? places.set(artikel, new Set()).get(artikel)!
    for (const unit of units) known.add(unit)
  })
  return [...places].sort(([a], [b]) => artikelNumber(a) - artikelNumber(b)).map(([artikel, units]) => ({
    artikel,
    law: (artikel && laws.get(artikel)) || null,
    units: [...units].sort((a, b) => Number(a.startsWith('Anlage')) - Number(b.startsWith('Anlage')) || unitNumber(a) - unitNumber(b) || a.localeCompare(b)),
  }))
}

/** The §§ a motion is about, from its instructions; `inArtikel` where the sentence that brings it names one. */
export function amendedPlaces(motion: string, laws: ReadonlyMap<string, string>, inArtikel: string | null = null): LandAmendedPlace[] {
  const own = motion
    .replace(/^[:,\s]*„(?=(?:1\.|I[mn]|Nach|Vor|§)\s)/, '')
    .replace(NEW_UNIT_RE, '$4 $1 $2$3$4')
  const outside = instructions(own)
  return outside === null ? [] : placesIn(ownSentences(outside).replace(UNQUOTED_RE, '$1 … '), laws, inArtikel)
}

/** One entry per motion; several „jeweils" voted on are one per Artikel, which is how the report tells them apart. */
function motionsOf(text: string, re: RegExp, where: LandAmendment['where'], laws: ReadonlyMap<string, string>): LandAmendment[] {
  const intros = [...text.matchAll(re)]
  return intros.flatMap((m, i): LandAmendment[] => {
    const { before = '', kind = '', after = '' } = m.groups!
    const behind = text.slice(m.index + m[0].length, intros[i + 1]?.index)
    if (NOT_ON_THE_TEXT_RE.test(behind) || /Entschließungsantr|Vorschlag für/.test(before + after)) return []
    const by = moverOf(before, kind, after)
    const { text: motion, mover, ...outcome } = outcomeOf(behind, by, intros.length === 1)
    // „bringt zu Artikel 3 folgenden …": where the motion itself names no place, the sentence that brings it may.
    const brought = placesIn(` ${before} ${after} `, laws, null)
    const own = amendedPlaces(motion, laws, brought.length === 1 ? brought[0]!.artikel : null)
    const places = own.length ? own : brought
    const one = { where, mover: by ?? mover, ...outcome }
    return /anträge$/.test(kind) && places.length > 1 ? places.map((place) => ({ ...one, places: [place] })) : [{ ...one, places }]
  })
}

/** The motions to change the text a report records, the committee's first; `beschlussAt`: where the Landtag's Beschluss begins, or -1. */
export function reportMotions(report: string, beschlussAt: number): LandAmendment[] {
  const laws = artikelLaws(report)
  const body = beschlussAt < 0 ? report : report.slice(0, beschlussAt)
  return [
    ...motionsOf(body, COMMITTEE_MOTION_RE, 'ausschuss', laws),
    ...(beschlussAt < 0 ? [] : motionsOf(report.slice(beschlussAt), PLENARY_MOTION_RE, 'landtag', laws)),
  ]
}
