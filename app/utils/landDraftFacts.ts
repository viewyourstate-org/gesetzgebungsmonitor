/**
 * What a Land's draft page shows where the Land publishes a thing the
 * monitor does not read (08.12.2026, maintainer): a row of a facts frame
 * saying where it stands, with the link, not a „Nicht im Monitor" sentence
 * (`docs/decisions/ui.md`, „What exists elsewhere is a row of the facts
 * frame"). Decided here, not in the template, so the conditions are tested.
 *
 * Pure: no Nuxt auto-imports, so vitest reads it as it is.
 */
import type { LandCode, LandConsultation, LandDocument, LandDraftDetail, LandDraftKind, LandEnacted, LandKundmachungCertainty, LandLawOfDraft, LandStage, LandTextStation } from '#shared/types'
import { formatDateDe } from '#shared/utils/format'
import type { GapKind } from '#shared/utils/gaps'
import { listDe } from '#shared/utils/draftList/listDe'
import { LAND_STAGE_GAP_DE, landLawPath, landStageGapKind, LGBL_BY_REPORT_DE, lgblByBeschlussDe, stageLgbl } from '#shared/utils/laender'
import { DOCUMENT_REPLACED_DE, landReplaced } from '#shared/utils/landReplaced'
import { LAND_TEXT_IN, LAND_TEXT_LABEL } from '#shared/utils/landTextStations'

/** A facts frame's row; the page fills the value of a row without `text` (`FactList`). */
export interface LandFactRow {
  key: string
  title: string
  text?: string
}

/**
 * Steiermark's Frist where the interface the monitor reads gives none
 * (07.12.2026; it delivers it since 14.12.2026 at the latest): on the
 * Landtag's page, which is the draft's own here — while the
 * Begutachtung may run (`fristUnknown: 'outOfScope'`) and for a closed
 * period's draft with its start (`fristGap: 'outOfScope'`). A Frist the
 * page has, Tirol's register without one (`'notPublished'`) and a closed
 * draft whose Land names none stay as they are.
 */
export function landFristElsewhere(d: Pick<LandConsultation, 'deadline' | 'fristUnknown' | 'fristGap' | 'startedAt'>): boolean {
  if (d.deadline) return false
  if (d.fristUnknown) return d.fristUnknown === 'outOfScope'
  return !!d.startedAt && d.fristGap === 'outOfScope'
}

/** Its rows: the start where known, then the Frist, whose value the page links to the draft's page. */
export function landFristElsewhereRows(d: Pick<LandConsultation, 'startedAt'>): LandFactRow[] {
  return [
    ...(d.startedAt ? [{ key: 'beginn', title: 'Beginn der Begutachtung', text: `am ${formatDateDe(d.startedAt)}` }] : []),
    { key: 'frist', title: 'Begutachtungsfrist' },
  ]
}

/** A gap as a row's value: its lead word's kind (none for a sentence that proves no absence) and the sentence. */
export interface LandGap {
  kind?: GapKind
  text: string
}

/** A row whose value is a gap: what the Land does not name, in the row where it would stand (`GapNote`). */
export interface LandGapRow extends LandFactRow {
  gap?: LandGap
}

/** The words of the Länder pages' gap rows (12.12.2026), apart from the logic, so a second language can replace them. */
export const LAND_GAP_ROWS_DE = {
  frist: 'Begutachtungsfrist',
  published: 'Veröffentlicht',
  publishedOn: (d: string) => `am ${d} im Informationsregister`,
  start: 'Beginn der Begutachtung',
  on: (d: string) => `am ${d}`,
  runBy: 'Geführt von',
  runByLandtag: 'Landtag (Ausschuss), versandt vom Verfassungsdienst',
  placed: 'In Begutachtung geschickt',
  noFristInRegister: 'das Land nennt sie im Informationsregister nicht; wenn überhaupt, steht sie im Begutachtungsschreiben unter den Dokumenten. Ob der Entwurf noch offen ist, sagt der Monitor deshalb nicht.',
  noFristAnyMore: 'das Land nennt sie nicht mehr.',
  noStartNorFrist: 'das Land nennt weder Beginn noch Frist.',
  noStartNorFristListed: (byVorlage: boolean) => `das Land nennt weder Beginn noch Frist dieser Begutachtung${byVorlage ? '; in der Liste steht der Entwurf beim Datum seiner Regierungsvorlage' : ''}.`,
  /** A day of Salzburg's register that is no start (`fristGap: 'registerDay'`). */
  noStartNorFristRegister: (day: string) => `das Land nennt weder Beginn noch Frist dieser Begutachtung. In der Liste steht der Entwurf beim ${day}, unter dem ihn das Register des Landes führt.`,
  vorlageNotLinked: 'Die Regierungsvorlage ist im RIS nicht verlinkt.',
  vorlageTextNotFound: 'ihren Text fand der Monitor nicht; mit dem Entwurf vergleicht er sie deshalb nicht.',
  vorlageNotFound: 'der Monitor fand sie in den Unterlagen des Landes nicht; mit dem Entwurf vergleicht er sie deshalb nicht.',
  passedText: 'Beschlossener Text',
  passedTextNotFound: 'den Gesetzestext, den der Landtag beschlossen hat, fand der Monitor im Register des Landtags nicht; mit der Regierungsvorlage vergleicht er ihn deshalb nicht.',
  lgblNumberNotFound: 'die Nummer des Landesgesetzblatts fand der Monitor im Verzeichnis des Landtags nicht.',
  enacted: 'Erlassen',
  enactedBy: { landesregierung: 'von der Landesregierung', landeshauptmann: 'vom Landeshauptmann' },
  /** The day of a Beschluss that no source gives, or none that can be right. */
  decisionDayNotInRis: 'der Tag des Beschlusses. Das Rechtsinformationssystem nennt ihn für dieses Gesetz nicht.',
  decisionDayNotFound: 'der Tag des Beschlusses. Im Text des Landesgesetzblatts fand ihn der Monitor nicht.',
  decisionDayAfterLgbl: 'der Tag des Beschlusses. Das Land nennt einen, der nach der Kundmachung liegt.',
  /** A Landesgesetzblatt from before RIS's authentic ones (`LandStage.older`): `year` is the first of those. */
  routeNotInOlder: (year: string) => `ob das Gesetz als Regierungsvorlage oder als Initiativantrag in den Landtag kam. Bei Landesgesetzblättern von vor ${year} nennt es das Rechtsinformationssystem nicht.`,
  routeNotNamed: (land: LandCode) => `ob das Gesetz als Regierungsvorlage oder als Initiativantrag in den Landtag kam. Das Rechtsinformationssystem nennt es ${land === 'w' ? 'nur bei Initiativanträgen' : 'für dieses Gesetz nicht'}.`,
  olderNotCompared: (year: string) => `mit Landesgesetzblättern von vor ${year} vergleicht der Monitor nicht.`,
  /** A Landesgesetzblatt the Land names and RIS does not hold: what the page then lacks, each in its place. */
  routeNotInRis: 'ob das Gesetz als Regierungsvorlage oder als Initiativantrag in den Landtag kam. Der Monitor liest es im Rechtsinformationssystem, und dort steht dieses Landesgesetzblatt nicht.',
  lgblDayNotInRis: 'der Tag der Kundmachung. Der Monitor liest ihn im Rechtsinformationssystem, und dort steht dieses Landesgesetzblatt nicht.',
  lgblTextNotInRis: 'den Text eines Landesgesetzblatts liest der Monitor im Rechtsinformationssystem, und dort steht dieses nicht.',
  /** A find by the title that no text confirms. */
  lgblNotConfirmed: 'der Monitor vergleicht nur eine Kundmachung, deren Zuordnung die Texte bestätigen; diese ist nicht bestätigt.',
  /** Why the Landesgesetzblatt's text is not at hand while RIS does not answer. */
  lgblTextUnread: 'das Rechtsinformationssystem, in dem der Monitor den Text liest, hat nicht geantwortet.',
  decisionDay: 'Tag des Beschlusses',
  decisionDayUnread: 'der Tag des Beschlusses. Das Rechtsinformationssystem, in dem der Monitor ihn liest, hat nicht geantwortet.',
  documentReplaced: DOCUMENT_REPLACED_DE,
  note: 'Hinweis des Landes',
  /** A revised version of the draft (`LandDraftDetail.revision`). When the Land revised it is not said: nothing proves it. */
  revised: 'Überarbeitete Version',
  revisedNotCompared: 'der Vergleich mit dem ersten Entwurf. Das Land hat beide Fassungen veröffentlicht, sie stehen unter den Dokumenten.',
  draft: 'Entwurf',
  revisedAlone: 'die Fassung, die in Begutachtung war. Das Land führt in seinem Archiv nur die überarbeitete Version.',
  /** Documents of the Land's page the reader does not know (`LandDraftDetail.documentsUnread`): the row's title, and the sentence around the link to the page. */
  documentsUnread: 'Weitere Dokumente',
  documentsUnreadBefore: (n: number) => `${n === 1 ? 'ein weiteres Dokument' : `${n} weitere Dokumente`} auf der `,
  documentsUnreadPage: 'Seite des Gesetzesvorhabens',
  documentsUnreadAfter: (n: number) => `. Der Monitor kennt ${n === 1 ? 'seine Bezeichnung' : 'ihre Bezeichnungen'} nicht.`,
  /** The Frist stood on the page of the draft's first law, which the Land took off its list (Vorarlberg, `fristGap: 'firstLaw'`). */
  fristOnFirstLaw: (placed: boolean) => `sie stand auf der Seite des ersten Gesetzes aus diesem Entwurf, die das Land nicht mehr führt.${placed ? ' In der Liste steht der Entwurf beim Tag seiner Kundmachung.' : ''}`,
  /** Steiermark's archives to June 2015, where only the cover letter names the days (`fristGap: 'letterUnread' | 'noLetter'`). */
  fristInLetterUnread: 'Beginn und Frist konnte der Monitor aus dem Begutachtungsschreiben, das unter den Dokumenten steht, nicht auslesen.',
  fristWithoutLetter: 'Beginn und Frist. Das Register des Landtags nennt sie nicht, und ein Begutachtungsschreiben liegt dem Entwurf dort nicht bei.',
  listedByOnlyDay: ' In der Liste steht der Entwurf bei dem einzigen Tag, den das Register nennt.',
  stageUnknown: 'was aus dem Entwurf wurde.',
  /** The row that says why a Landesgesetzblatt is not held against the draft; its title names what is missing, its reasons (`olderNotCompared`, `lgblTextNotInRis`, `lgblNotConfirmed`, `lgblTextUnread`) do not repeat it. */
  comparison: 'Vergleich mit dem Entwurf',
  furtherLaw: 'Weiteres Gesetz aus diesem Entwurf',
  furtherLawNotCompared: 'der Vergleich mit diesem Gesetz. Der Monitor vergleicht den Entwurf nur mit dem ersten.',
  furtherLawStageUnknown: 'wie weit dieses Gesetz ist.',
  furtherLawLgblUnread: 'ob das Gesetz kundgemacht ist.',
  tguNotFound: 'der Monitor fand sie unter den Dokumenten zu diesem Entwurf nicht.',
  tguNotAttached: 'Das Land hat diesem Entwurf keine beigelegt.',
  statementsNotPublished: 'die Stellungnahmen zu diesem Entwurf.',
  /**
   * Files that bundle Stellungnahmen (`LandDraftDetail.statementBundles`): beside listed ones,
   * in the list's head after „Nicht im Monitor:"; alone, in the rows' place.
   */
  bundlesBeside: (n: number) => `${n === 1 ? 'eine Sammeldatei' : `${n} Sammeldateien`} des Landes mit weiteren Stellungnahmen; wie viele darin stehen und wer sie eingebracht hat, liest der Monitor nicht aus.`,
  bundlesAlone: (n: number) => `In ${n === 1 ? 'einer Sammeldatei' : `${n} Sammeldateien`} veröffentlicht`,
  bundlesAloneWhy: 'Wie viele Stellungnahmen darin stehen und wer sie eingebracht hat, liest der Monitor nicht aus.',
} as const
const DE = LAND_GAP_ROWS_DE

const VORLAGE_OF_LGBL_DE = 'Die Regierungsvorlage, die das Rechtsinformationssystem mit diesem Landesgesetzblatt verknüpft,'
const CONFIRMED_DE = 'Vom Monitor über den Titel im Rechtsinformationssystem gefunden und bestätigt:'
/** The two sentences on what a Landesgesetzblatt the monitor found rests: under the find itself, and as the reason why it is not the one the title search had. */
type LgblCertain = { found: string | ((land: LandCode) => string | null); instead: string }
const certainly = (because: string): LgblCertain => ({ found: `${CONFIRMED_DE} ${because}`, instead: because })
const LGBL_CERTAIN_DE: Record<Exclude<LandKundmachungCertainty, 'land'>, LgblCertain> = {
  vorlage: certainly(`${VORLAGE_OF_LGBL_DE} enthält den Text des Entwurfs.`),
  verweis: certainly(`${VORLAGE_OF_LGBL_DE} verweist auf die Stellungnahmen zu diesem Entwurf.`),
  wortlaut: { found: `${CONFIRMED_DE} Das Landesgesetzblatt enthält den Text des Entwurfs.`, instead: 'Dieses Landesgesetzblatt enthält den Text des Entwurfs.' },
  kette: certainly('Entwurf und Landesgesetzblatt nennen dieselbe letzte Änderung des Gesetzes.'),
  // The search's single candidate (`followsOn`): compared, and said on what it rests.
  treffer: { found: 'Vom Monitor über den Titel im Rechtsinformationssystem gefunden: der einzige Treffer der Suche, und nichts in den Texten spricht dagegen.', instead: 'In den Texten spricht nichts dagegen.' },
  // Kärnten (`ktnKundmachung`), Steiermark (`lgblOfBeschluss`), Burgenland (`bgldLawOfVorlage`), each by its own record.
  beschluss: { found: lgblByBeschlussDe, instead: 'Dieses Landesgesetzblatt trägt den Tag des Landtagsbeschlusses und den Titel seiner Regierungsvorlage.' },
  // Salzburg's drafts of before 2015, each held against every Landesgesetzblatt of its years (`server/utils/laender/lgblChecked.ts`).
  abgleich: { found: 'Vom Monitor im Rechtsinformationssystem gefunden: Von allen Landesgesetzblättern dieser Jahre passt dieses nach Titel und Text am besten zum Entwurf.', instead: 'Von allen Landesgesetzblättern dieser Jahre passt dieses nach Titel und Text am besten zum Entwurf.' },
  ausschussbericht: { found: LGBL_BY_REPORT_DE, instead: 'Dieses Landesgesetzblatt nennt den Bericht des Ausschusses zu seiner Regierungsvorlage.' },
}

/**
 * On what a Landesgesetzblatt rests that the monitor found itself and that
 * is certain (`LandStage.certainBy`); null where the title alone found it
 * (`landLgblFoundDe`).
 */
export function landLgblCertainDe(land: LandCode, k: Pick<LandStage, 'certainBy' | 'searched' | 'detail'>): string | null {
  const by = k.certainBy && k.certainBy !== 'land' ? LGBL_CERTAIN_DE[k.certainBy] : null
  if (!by) return null
  if (k.searched) return `Die Suche über den Titel fand ${k.searched}. Kundgemacht wurde dieser Entwurf aber als ${k.detail}: ${by.instead}`
  return typeof by.found === 'string' ? by.found : by.found(land)
}

const FOUND_ONCE_CHANGED_DE = (kind: LandDraftKind | undefined) => `Wurde ${kind === 'verordnung' ? 'dieselbe Verordnung' : 'dasselbe Gesetz'} kurz hintereinander zweimal geändert, kann die Zuordnung die frühere Änderung treffen.`
/**
 * Whose finding a Landesgesetzblatt is that the title search found and no
 * text confirmed, and why the Land does not say it itself: it names
 * another, whose title fits the draft less (`LandStage.named`); it names
 * one under its drafts, and none under this one (`LAND_NAMES_LGBL`); or it
 * records nothing after the Begutachtung.
 */
export function landLgblFoundDe(kundmachung: Pick<LandStage, 'named'>, landNamesIt: boolean, kind: LandDraftKind | undefined): string {
  if (kundmachung.named) return `Vom Monitor im Rechtsinformationssystem gefunden. Das Land nennt beim Entwurf ${kundmachung.named}, dessen Titel aber weniger gut zu diesem Entwurf passt.`
  if (landNamesIt) return `Vom Monitor über den Titel im Rechtsinformationssystem gefunden – das Land nennt beim Entwurf keine Kundmachung. ${FOUND_ONCE_CHANGED_DE(kind)}`
  return `Vom Monitor über den Titel im Rechtsinformationssystem gefunden – das Land selbst ordnet seine Entwürfe keiner Kundmachung zu. ${FOUND_ONCE_CHANGED_DE(kind)}`
}

/**
 * Who enacted a Verordnung and when, where the Land names it under the
 * draft (`LandEnacted`, Burgenland): the row before its Kundmachung, for a
 * Verordnung has no chapter of the Landtag. Null for a law.
 */
export function landEnactedRow(enacted: LandEnacted | null | undefined): LandGapRow | null {
  if (!enacted || enacted.by === 'landtag') return null
  const by = DE.enactedBy[enacted.by]
  return enacted.decidedAt
    ? { key: 'erlassen', title: DE.enacted, text: `${by} ${DE.on(formatDateDe(enacted.decidedAt))}` }
    : { key: 'erlassen', title: DE.enacted, text: by, gap: { kind: 'unreadable', text: DE.decisionDayAfterLgbl } }
}

/**
 * The Begutachtung's frame where the Land names no Frist and no other row
 * says where it stands (12.12.2026): what the Land does give, and the Frist's
 * row holding the gap — a gap is a row of its step's frame, never a sentence
 * beside it. Until then each case was a paragraph of its own. Null where a
 * Frist stands (`fristFact`) or stands elsewhere (`landFristElsewhereRows`).
 */
export function landFristGapRows(
  d: Pick<LandConsultation, 'deadline' | 'fristUnknown' | 'fristGap' | 'startedAt' | 'runBy' | 'placedAt'>,
): LandGapRow[] | null {
  if (d.deadline || landFristElsewhere(d)) return null
  if (d.fristGap === 'firstLaw') return [{ key: 'frist', title: DE.frist, gap: { kind: 'notPublished', text: DE.fristOnFirstLaw(!!d.placedAt) } }]
  const frist = (text: string, kind: GapKind = 'notPublished'): LandGapRow => ({ key: 'frist', title: DE.frist, gap: { kind, text } })
  const listed = d.placedAt ? DE.listedByOnlyDay : ''
  if (d.fristGap === 'letterUnread') return [frist(DE.fristInLetterUnread + listed, 'unreadable')]
  if (d.fristGap === 'noLetter') return [frist(DE.fristWithoutLetter + listed, 'outOfScope')]
  if (d.fristGap === 'registerDay' && d.placedAt) return [frist(DE.noStartNorFristRegister(formatDateDe(d.placedAt)))]
  // Tirol's Verordnungen: the register they are published in has no field for the Frist.
  if (d.fristUnknown) {
    return [
      ...(d.startedAt ? [{ key: 'veroeffentlicht', title: DE.published, text: DE.publishedOn(formatDateDe(d.startedAt)) }] : []),
      frist(DE.noFristInRegister),
    ]
  }
  // A closed draft read from a register keeps its start and not its Frist (Salzburg).
  if (d.startedAt) return [{ key: 'beginn', title: DE.start, text: DE.on(formatDateDe(d.startedAt)) }, frist(DE.noFristAnyMore)]
  // The Landtag's own Begutachtung (Kärnten, § 18a K-LTGO): who runs it and the day its committee sent the
  // Antrag out are facts, one row each (maintainer, 12.12.2026: no prose in the frame); the dates are the Land's gap.
  if (d.runBy === 'landtag') {
    return [
      { key: 'gefuehrt', title: DE.runBy, text: DE.runByLandtag },
      ...(d.placedAt ? [{ key: 'geschickt', title: DE.placed, text: DE.on(formatDateDe(d.placedAt)) }] : []),
      frist(DE.noStartNorFrist),
    ]
  }
  return [frist(DE.noStartNorFristListed(!!d.placedAt))]
}

/** What the Land adds to a draft, as rows after the Frist's: a revised version beside the first (`revision`), and its remark in its own words (`landNote`). */
export function landNoteRows(detail: Pick<LandDraftDetail, 'landNote' | 'revision'>): LandGapRow[] {
  return [
    ...(detail.revision === 'beside' ? [{ key: 'ueberarbeitet', title: DE.revised, gap: { kind: 'outOfScope' as const, text: DE.revisedNotCompared } }] : []),
    ...(detail.landNote ? [{ key: 'hinweis', title: DE.note, text: detail.landNote }] : []),
  ]
}

/** A row of `landDocumentGapRows`: its gap, and where the sentence leads to the Land's page, that link and what follows it. */
export interface LandDocumentGapRow extends LandFactRow {
  gap: Required<LandGap> & { link?: { label: string; href: string; after: string } }
}

/**
 * What the list of documents lacks, one row each beside it: a document
 * another draft's file has taken the place of (`landReplaced`, which leaves
 * the Erläuterungen to their own section where none are left), the version
 * of the Begutachtung where the Land keeps a revised one alone, and the
 * documents of the Land's page the reader does not know (`documentsUnread`),
 * counted.
 */
export function landDocumentGapRows(
  detail: Parameters<typeof landReplaced>[0] & Pick<LandDraftDetail, 'revision' | 'documentsUnread'> & { draft: Pick<LandConsultation, 'url'> },
): LandDocumentGapRow[] {
  const unread = detail.documentsUnread
  return [
    ...(detail.revision === 'alone' ? [{ key: 'erste-fassung', title: DE.draft, gap: { kind: 'notPublished' as const, text: DE.revisedAlone } }] : []),
    ...landReplaced(detail).rows.map((title, i) => ({ key: `ersetzt-${i}`, title, gap: { kind: 'notPublished' as const, text: DE.documentReplaced } })),
    ...(unread
      ? [{
          key: 'weitere',
          title: DE.documentsUnread,
          gap: {
            kind: 'unreadable' as const,
            text: DE.documentsUnreadBefore(unread),
            link: { label: DE.documentsUnreadPage, href: detail.draft.url, after: DE.documentsUnreadAfter(unread) },
          },
        }]
      : []),
  ]
}

/**
 * Why the row „Die Vorlage" has no link (12.12.2026: a sentence under the
 * frame until then), or null where it has one. A link RIS gives that does
 * not land on this Vorlage (Kärnten, Steiermark) is not offered, and
 * `withheld` says why: „nicht verlinkt" would be untrue there. A link RIS
 * does not give proves no absence: the sentence names what RIS lacks and
 * takes no lead word. A step without its text (Tirol lists the Vorlage's
 * document only some days after it): no comparison, and the row says why.
 */
export function landVorlageGap(o: { url: string | null; withheld: string | null; fromRis: boolean }): LandGap | null {
  if (o.url) return null
  if (o.withheld) return { kind: 'outOfScope', text: o.withheld }
  if (o.fromRis) return { text: DE.vorlageNotLinked }
  return { kind: 'unreadable', text: DE.vorlageTextNotFound }
}

/**
 * The Land's own Textgegenüberstellung among the draft's documents, by its
 * title (Kärnten, Tirol: 23.10.2026); a Regierungsvorlage's is not the
 * draft's. Null where the Land lists none.
 */
export function landTguDocument(documents: readonly LandDocument[]): LandDocument | null {
  return documents.find((d) => /gegenüberstellung|\bTGÜ/i.test(d.title) && !/^Regierungsvorlage\b/.test(d.title)) ?? null
}

/**
 * The Länder whose list names every Textgegenüberstellung they attach, and
 * from which Fristende on that is proven, so that a list without one proves
 * the gap theirs (27.12.2026, maintainer). Burgenland: read were 727 of the
 * draft files since 2014, and none holds one its list does not name.
 */
const LISTS_EVERY_TGU: Partial<Record<LandCode, string>> = { bgld: '2014-01-01' }

/** The row where `landTguDocument` finds none: the Land's gap where its list proves it, else the monitor's. */
export function landTguGap(draft: Pick<LandConsultation, 'land' | 'deadline'>): LandGap {
  const since = LISTS_EVERY_TGU[draft.land]
  return since && draft.deadline && draft.deadline >= since ? { kind: 'notPublished', text: DE.tguNotAttached } : { kind: 'unreadable', text: DE.tguNotFound }
}

/** What became of a draft where nobody can say, as the row under „Im Landesgesetzblatt" (`LandConsultation.stageGap`). */
export function landStageGapOf(gap: NonNullable<LandConsultation['stageGap']>): LandGap {
  const { kind, why } = LAND_STAGE_GAP_DE[gap]
  return { kind, text: [DE.stageUnknown, why].filter(Boolean).join(' ') }
}

/** A further law of the draft (`LandConsultation.furtherLaws`) as its section shows it. */
export interface LandFurtherLaw {
  /** Its section on the page. */
  id: string
  title: string
  /** The Land's page of it. */
  url: string
  /** Its Regierungsvorlage, „108/2025". */
  vorlage: string | null
  /** Where it stands, in the words of a row; null where nobody can say. */
  stand: string | null
  /**
   * Its Landesgesetzblatt. `path`: the monitor's page of the law; null where
   * RIS does not hold the number, then `file` is the Land's own.
   */
  lgbl: { nr: string; date: string | null; path: string | null; file: string | null } | null
  gap: LandGap | null
}

export function landFurtherLaws(land: LandCode, laws: readonly LandLawOfDraft[] = []): LandFurtherLaw[] {
  return laws.map(({ title, url, vorlage, stage, stageGap, lgblSearch }, i) => {
    const lgbl = stageLgbl(stage)
    const known = stage === 'unknown' ? null : stage
    const gap: LandGap | null = stage === 'unknown'
      ? { kind: landStageGapKind(stageGap), text: [DE.furtherLawStageUnknown, stageGap && LAND_STAGE_GAP_DE[stageGap].why].filter(Boolean).join(' ') }
      : !lgbl && lgblSearch === 'nicht-abrufbar' ? { kind: 'unavailable', text: DE.furtherLawLgblUnread } : null
    return {
      id: `weiteres-gesetz-${i + 1}`,
      title,
      url,
      vorlage,
      stand: stage === 'unknown' ? null : known?.label ?? 'Bisher keine Regierungsvorlage',
      lgbl: lgbl && {
        nr: lgbl.nr,
        date: known?.date ?? null,
        path: known?.from === 'land' ? null : landLawPath(land, lgbl),
        file: known?.from === 'land' ? known.url ?? null : null,
      },
      gap,
    }
  })
}

/**
 * A text only one of the two versions has (`LandLawDiffResponse.addedLaws`,
 * `droppedLaws`), over its provisions: a law of the package, or a Verordnung.
 */
export function landAddedTextDe(from: LandTextStation, kind: LandDraftKind): string {
  return kind === 'verordnung'
    ? `Diese Verordnung kommt ${LAND_TEXT_IN[from]} nicht vor; sie ist auf dem Weg hinzugekommen.`
    : `Dieses Gesetz kommt ${LAND_TEXT_IN[from]} nicht vor; es ist auf dem Weg hinzugekommen.`
}
export function landDroppedTextDe(from: LandTextStation, to: LandTextStation, kind: LandDraftKind): string {
  const [label, later] = [LAND_TEXT_LABEL[from], LAND_TEXT_LABEL[to]]
  const [text, it] = kind === 'verordnung' ? ['diese Verordnung', 'sie'] : ['dieses Gesetz', 'es']
  return `${from === 'entwurf' ? 'Der Entwurf' : `Die ${label}`} änderte ${text}; die ${later} ändert ${it} nicht mehr.`
}

/** An Artikel number of a comparison under which two texts stand (`LandLawDiffResponse.replacedArticles`): which of its provisions are whose. */
export function landReplacedArticleDe(from: LandTextStation, to: LandTextStation, kind: LandDraftKind): string {
  if (kind === 'verordnung') return `Unter dieser Nummer stehen zwei Verordnungen. Die eine steht nur ${LAND_TEXT_IN[from]}, ihre Bestimmungen erscheinen hier als entfallen. Die andere ist ${LAND_TEXT_IN[to]} an ihre Stelle nachgerückt.`
  return `Unter dieser Nummer stehen zwei Gesetze. Das eine steht nur ${LAND_TEXT_IN[from]}, seine Bestimmungen erscheinen hier als entfallen. Das andere ist ${LAND_TEXT_IN[to]} an seine Stelle nachgerückt.`
}

/** The sentence on a second law's page, around the link to the draft both came of (`LandLawDetail.secondOf`); whole without it too, for the short form on a phone. */
export function landSecondLawDe(o: { laws: number; others: readonly string[] }): { before: string; after: string } {
  const count = o.laws === 2 ? 'zwei' : o.laws === 3 ? 'drei' : String(o.laws)
  const with_ = o.others.length === o.laws - 1 ? listDe(['dieses', ...o.others]) : 'dieses ist eines davon'
  return { before: 'Aus dem Entwurf', after: ` gingen ${count} Gesetze hervor, ${with_}.` }
}
