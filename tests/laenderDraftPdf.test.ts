import { describe, expect, it } from 'vitest'
import { lawBlocksFromPdfPages, withoutLandtagStamp } from '../server/utils/laender/draftPdfLaw'
import { diffLandDraft, landDraftUnits, packageChanges } from '../server/utils/laender/landLawDiff'
import { pairsByAmendedLaw } from '../server/utils/laender/amendedLaw'
import { lgblUnits } from '../server/utils/laender/lgblUnits'
import { draftByContent, draftCandidates, draftDocument, draftExplanationsDocument, draftSource, isMailTitle, notADraft, repairMacRoman, repairMisreadFonts, type TextRun } from '../server/utils/laender/texts/read'

/* Pages as the PDF's text layer gives them: one string per page, a line per
   printed line, „Seite n" on top. The texts are built for the rules, each
   after a real draft. */
const page = (...lines: string[]) => lines.join('\n')
const ids = (pages: string[]) => landDraftUnits(pages)!.map((u) => `${(u.articleNumber ?? '').split(' ').slice(0, 2).join(' ')} ${u.id}`)

describe('lawBlocksFromPdfPages — a Land draft from its PDF', () => {
  it('starts at the enacting clause, past the explanations in front', () => {
    const pages = [
      page('Begutachtungsentwurf', 'A. Allgemeiner Teil', '1. Anlass: die Richtlinie wird umgesetzt.'),
      page('Seite 2', 'Landesgesetz, mit dem das Oö. X-Gesetz geändert wird', 'Der Oö. Landtag hat beschlossen:', 'Artikel I',
        'Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. § 2 lautet:', '„§ 2', '(1) Text.“'),
    ]
    expect(ids(pages)).toEqual(['Artikel I Z1'])
  })

  it('reads a Landtag\'s clause that runs over several lines, and the title above it (Steiermark, 08.06.2009)', () => {
    const blocks = lawBlocksFromPdfPages([page('Dienststelle FA1F Entwurf', 'Gesetz vom …, mit dem das X-Gesetz', 'geändert wird',
      'Der Landtag Steiermark hat – teilweise in Ausführung der Grundsatzbestimmungen des Krankenanstalten- und',
      'Kuranstaltengesetzes, BGBl. Nr. 1/1957, zuletzt in der Fassung BGBl. I Nr. 49/2008, - beschlossen:',
      'Das X-Gesetz, LGBl. Nr. 1/2000, wird wie folgt geändert:', '1. § 2 entfällt.')])!
    expect(blocks[0]).toMatchObject({ kind: 'title', text: 'Gesetz vom …, mit dem das X-Gesetz geändert wird' })
    expect(blocks.find((b) => b.kind === 'novao')?.text).toBe('1. § 2 entfällt.')
    // „beschlossen:" under no Landtag's clause is running text.
    expect(lawBlocksFromPdfPages([page('Die Landesregierung hat am 5. Mai', 'folgende Ziele beschlossen:', '1. § 2 entfällt.')])).toBeNull()
  })

  it('reads a law that opens with its amending clause, no head above it (Steiermark\'s Vorlagen till 2010, 29.12.2026)', () => {
    // EZ 2420/1: the page's number, then the clause over two lines.
    expect(ids([page('1', 'Das X-Gesetz, LGBl. Nr. 20/1990, zuletzt in der Fassung LGBl. Nr. 96/2005, wird wie', 'folgt geändert:', '1. § 2 Abs. 1 lautet:', '„(1) Text.“', '2. § 3 entfällt.')])).toEqual([' Z1', ' Z2'])
    // EZ 280/1: a package under its contents.
    expect(ids([page('Inhaltsverzeichnis', 'Artikel Titel', '1 Änderung des X-Gesetzes', '2 Änderung des Y-Gesetzes', 'Artikel 1', 'Änderung des X-Gesetzes', 'Das X-Gesetz, LGBl. Nr. 1/2000, wird wie folgt geändert:', '1. § 1 entfällt.',
      'Artikel 2', 'Änderung des Y-Gesetzes', 'Das Y-Gesetz, LGBl. Nr. 2/2000, wird wie folgt geändert:', '1. § 5 entfällt.')])).toEqual(['Artikel 1 Z1', 'Artikel 2 Z1'])
    // EZ 3780/1: „Artikel 1" above the title of the package's first law.
    expect(ids([page('Artikel 1', 'Gesetz vom … über den X-Fonds', '§ 1', 'Ziele', 'Text.', '§ 2', 'Mittel', 'Text.', 'Artikel 2', 'Änderung des Y-Gesetzes', 'Das Y-Gesetz, LGBl. Nr. 2/2000, wird wie folgt geändert:', '1. § 5 entfällt.')])).toEqual(['Artikel 1 §1', 'Artikel 1 §2', 'Artikel 2 Z1'])
    // EZ 1796/3: a package without its contents; its first law is named by a § of another.
    expect(ids([page('1', 'Artikel 1', 'Änderung des X-Gesetzes', 'Das gemäß § 2 Abs. 2 des Z-Gesetzes, LGBl. Nr. 124/1974 als Landesgesetz', 'geltende X-Gesetz, zuletzt in der Fassung LGBl. Nr. 44/2007, wird wie folgt geändert:', '1. § 1 entfällt.')])).toEqual(['Artikel 1 Z1'])
    // EZ 1290/4: a new law under its contents, the template's name over the first page.
    expect(ids([page('LegHB_VorA1_V2.0_10/2011 1', 'Inhaltsverzeichnis', '§ 1 Ziele', '§ 2 Mittel'), page('2', '§ 1', 'Ziele', 'Text.', '§ 2', 'Mittel', 'Text.')])).toEqual([' §1', ' §2'])
    expect(lawBlocksFromPdfPages([page('Inhaltsverzeichnis', '1. Allgemeines', '2. Zu § 1', 'Text.')])).toBeNull()
    // Not where another text stands above the clause, nor without the law's number in the Landesgesetzblatt.
    expect(lawBlocksFromPdfPages([page('Zu Artikel 1:', 'Das X-Gesetz, LGBl. Nr. 1/2000, wird wie folgt geändert:', '1. § 1 entfällt.')])).toBeNull()
    expect(lawBlocksFromPdfPages([page('Das Verfahren wird wie folgt geändert:', '1. § 1 entfällt.')])).toBeNull()
    expect(lawBlocksFromPdfPages([page('Inhaltsverzeichnis', '1 Allgemeines', 'Das X-Gesetz, LGBl. Nr. 1/2000, wird wie folgt geändert:', '1. § 1 entfällt.')])).toBeNull()
  })

  it('reads a second instruction where the draft numbers none of them (Wien 2026003, 30.12.2026)', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Wiener Landtag hat beschlossen:', 'Artikel I', 'Das X-Gesetz, LGBl. Nr. 18/1990, wird wie folgt geändert:',
      'Dem § 5 Abs. 2 werden folgende Sätze angefügt:', '„Aufzeichnungen sind nicht umzuwandeln.', 'Im Übrigen gilt § 7, der geändert wird, für', 'In § 6 genannte Mittel.“',
      'In § 11d Abs. 1 wird in der lit.d nach dem Zitat „S. 7“ der Punkt durch einen', 'Beistrich ersetzt und folgende lit.e angefügt:', '„e. Text.“', 'Artikel II', 'Dieses Gesetz tritt in Kraft.')])!
    expect(blocks.filter((b) => b.kind === 'novao').map((b) => b.text)).toEqual([
      'Dem § 5 Abs. 2 werden folgende Sätze angefügt:',
      'In § 11d Abs. 1 wird in der lit.d nach dem Zitat „S. 7“ der Punkt durch einen Beistrich ersetzt und folgende lit.e angefügt:',
    ])
    // Under a numbered instruction such a line is its text.
    expect(ids([page('Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 18/1990, wird wie folgt geändert:', '1. § 5 lautet:', '„(1) Text.“', 'In § 11d wird das Wort „a“ ersetzt.', '2. § 6 entfällt.')])).toEqual([' Z1', ' Z2'])
  })

  it('reads the Artikel title as part of its heading, and never the clause of an untitled one', () => {
    const titled = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Änderung des Oö. X-Gesetzes', 'Das Oö. X-Gesetz wird wie folgt geändert:', '1. § 1 entfällt.')])!
    expect(titled.find((b) => b.kind === 'article')!.text).toBe('Artikel I Änderung des Oö. X-Gesetzes')
    const untitled = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. Sozialberufegesetz (Oö. SBG), LGBl. Nr. 63/2008, in der Fassung des Landesgesetzes', 'LGBl. Nr. 49/2017, wird wie folgt geändert:', '1. § 1 entfällt.')])!
    expect(untitled.find((b) => b.kind === 'article')!.text).toBe('Artikel I')
  })

  it('drops the number Burgenland\'s Landtag stamps on the first page, at its head, its foot or behind its last word (27.12.2026)', () => {
    expect(withoutLandtagStamp(page('22 - 1914', 'Gesetz vom ……, mit dem …'))).toBe('Gesetz vom ……, mit dem …')
    expect(withoutLandtagStamp(page('2100-0030', 'Gesetz'))).toBe('Gesetz')
    expect(withoutLandtagStamp(page('… die Identität', '22 - 940'))).toBe('… die Identität\n')
    expect(withoutLandtagStamp(page('4. …', '§§ 8 bis 10.“22 - 1282'))).toBe('4. …\n§§ 8 bis 10.“')
    // Another number at the page's edge is the law's.
    for (const line of ['LGBl. Nr. 22 - 1282', '§§ 22 - 128', '12 bis 2100', '10–22 - 1282']) expect(withoutLandtagStamp(page('Text', line))).toBe(page('Text', line))
    const law = (first: string[], last: string[]) => [
      page(...first, 'Gesetz vom ……, mit dem das X-Gesetz geändert wird', 'Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. § 4 lautet: „Die Behörde', ...last),
      page('entscheidet.“'),
    ]
    expect(landDraftUnits(law([], ['22 - 940']))).toEqual(landDraftUnits(law([], [])))
    expect(landDraftUnits(law(['22 - 940'], []))).toEqual(landDraftUnits(law([], [])))
  })

  it('keeps a quoted list’s numbers in the payload', () => {
    const pages = [page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. § 3 lautet:', '„§ 3', '(1) Zu bestellen sind', '1. die Leiterin,', '2. die Stellvertreterin.“', '2. § 4 entfällt.')]
    expect(ids(pages)).toEqual(['Artikel I Z1', 'Artikel I Z2'])
  })

  it('survives a quote opened twice: the next number saying what it does (16120)', () => {
    const pages = [page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. § 4 erhält folgende Überschrift: „§ 4 „Auswahlverfahren“', '2. Im § 5 wird das Wort „a“ durch „b“ ersetzt.', '3. § 6 entfällt.')]
    expect(ids(pages)).toEqual(['Artikel I Z1', 'Artikel I Z2', 'Artikel I Z3'])
  })

  it('opens an instruction where the PDF dropped the space after its number (16120)', () => {
    const pages = [page('Der Oö. Landtag hat beschlossen:', 'Artikel II', 'Das Oö. Y-Gesetz wird wie folgt geändert:',
      '1. Die §§ 6 und 7 entfallen.', '2.Im § 8 wird das Wort „x“ gestrichen.')]
    expect(ids(pages)).toEqual(['Artikel II Z1', 'Artikel II Z2'])
  })

  it('takes no numbered table row of the payload for an instruction: the sequence must go on', () => {
    const pages = [page('Der Salzburger Landtag hat beschlossen:', 'Artikel I', 'Die Verordnung wird geändert wie folgt:',
      '1. In der Anlage lautet die Tabelle:', 'Modellfunktion Anforderung', '46. Operationstechnische Assistenz 1 hoch', '47. Operationstechnische Assistenz 2 mittel',
      '2. § 4 entfällt.', '3. § 5 entfällt.')]
    expect(ids(pages)).toEqual(['Artikel I Z1', 'Artikel I Z2', 'Artikel I Z3'])
  })

  it('keeps an instruction wrapped where its next line opens with a cited § or a date: the line above runs on (16118, 16120, Tirol 730; 21.11.2026)', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. Im § 2 Abs. 1, § 27 Abs. 3 Z 5, Abs. 4 und Abs. 7 Z 1,', '§ 29 Abs. 4 und § 31 Abs. 1 wird jeweils das Wort „Beeinträchtigungen“ durch das Wort „Behinderungen“ ersetzt.',
      '2. Im § 8 wird die Wortfolge „auf Grund des Geschlechts“ durch die Wortfolge „aus einem der im', '§ 3 Abs. 1 genannten Gründe“ ersetzt.',
      '3. Im § 42a Abs. 1 wird die Wortfolge „für den Zeitraum vom 1. September des Vorjahres bis zum', '31. August des aktuellen Jahres“ durch die Wortfolge „für das laufende Kalenderjahr“ ersetzt.',
      '4. § 5 lautet:', '„§ 5', '(1) Die Behörde entscheidet nach', '§ 3 Abs. 2.“')])!
    expect(blocks.filter((b) => b.kind !== 'article').map((b) => `${b.kind} ${b.text.slice(0, 12)}`)).toEqual([
      'ziff Der Oö. Land', 'ziff Das Oö. X-Ge', 'novao 1. Im § 2 Ab', 'novao 2. Im § 8 wi', 'novao 3. Im § 42a ', 'novao 4. § 5 laute', 'ziff „§ 5', 'ziff (1) Die Behö',
    ])
    expect(blocks.find((b) => b.text.startsWith('3.'))!.text).toContain('bis zum 31. August des aktuellen Jahres“ durch')
  })

  it('counts instructions on from a first one numbered „0." (Salzburg 35591; 21.11.2026)', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Salzburger Landtag hat beschlossen:', 'Das Salzburger Grundversorgungsgesetz wird wie folgt geändert:',
      '0. Im § 2 Abs 1 lautet die Z 2:', '„2. Personen mit besonderen Bedürfnissen,“', '1. Im § 4 werden folgende Änderungen vorgenommen:', '1.1. Die Z 1 lautet:', '„1. Fremde: Menschen;“', '2. § 5 entfällt.')])!
    expect(blocks.filter((b) => b.kind === 'novao').map((b) => b.text.slice(0, 2))).toEqual(['0.', '1.', '2.'])
  })

  it('still opens a numbered item after a line ending in „und" or a comma: a list goes on', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. § 3 lautet:', '„§ 3', '(1) Zu bestellen sind', '1. die Leiterin,', '2. die Stellvertreterin und', '3. der Kassier.“')])!
    expect(blocks.filter((b) => /^\d\. d/.test(b.text)).map((b) => b.text)).toEqual(['1. die Leiterin,', '2. die Stellvertreterin und', '3. der Kassier.“'])
  })

  it('takes a single unnumbered instruction under the clause as the first (16039)', () => {
    const pages = [page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. Feuerwehrgesetz 2015 wird wie folgt geändert:',
      '§ 6 Abs. 1 letzter Satz lautet:', '„Die Kosten trägt die Gemeinde.“', 'Artikel II', 'Inkrafttreten', 'Dieses Landesgesetz tritt in Kraft.')]
    expect(ids(pages)).toEqual(['Artikel I Z1'])
  })

  it('leaves out a quoted division heading and table-of-contents entries, as the RIS parser does', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. Im Inhaltsverzeichnis werden folgende Einträge eingefügt:', '„4. HAUPTSTÜCK FRÜHE FÖRDERUNG', '§ 50a Ziel', '§ 50b Leistungen der', 'Förderung“',
      '2. Nach § 7 wird folgender 4a. Abschnitt eingefügt:', '„4a. Abschnitt', 'Gleichbehandlungs-', 'stelle', '§ 7a', '(1) Text.“')])!
    const text = blocks.map((b) => b.text).join(' | ')
    expect(text).not.toMatch(/HAUPTSTÜCK|§ 50a|Förderung“|Abschnitt Gleich/)
    expect(text).toContain('§ 7a')
    // And the quote the dropped lines closed is closed: instruction 2 opened.
    expect(blocks.filter((b) => b.kind === 'novao')).toHaveLength(2)
  })

  it('takes a line opening with „lit." for text, not for a Roman division heading (ooe-2025-16101 § 12 Abs. 1, 12.11.2026)', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. Sozialhilfe-Ausführungsgesetz wird wie folgt geändert:',
      '1. § 12 Abs. 1 lautet:', '„(1) Voraussetzung für die Leistung der Sozialhilfe ist insbesondere',
      'b) die aktive Arbeitssuche durch Bewerbungen von sich aus unabhängig von den Pflichten nach',
      'lit. a,',
      'c) die Bereitschaft, die für die Vermittelbarkeit am österreichischen Arbeitsmarkt erforderlichen',
      'Sprachkenntnisse zu erwerben,',
      'd) die Teilnahme an Maßnahmen der Hilfe zur Arbeit gemäß § 18 Abs. 1 Oö. SHG 1998 sowie',
      'e) die Inanspruchnahme einer Begleitung.“',
      '2. § 13 entfällt.')])!
    const text = blocks.map((b) => b.text).join(' | ')
    expect(text).toContain('nach lit. a, c) die Bereitschaft')
    expect(text).toContain('e) die Inanspruchnahme einer Begleitung.“')
    expect(blocks.filter((b) => b.kind === 'novao')).toHaveLength(2)
  })

  it('keeps a wrapped cross-reference and a table row that open with a Roman numeral (Stmk. Baugesetz § 97, Salzburg 34402)', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', 'Artikel I', 'Das X-Gesetz wird wie folgt geändert:',
      '1. § 97 lautet:', '„§ 97', 'Für Gebäude hat die Behörde Erleichterungen gegenüber den Vorschriften des',
      'I. Teiles dieses Hauptstückes zuzulassen, wenn die Einhaltung dieser Vorschriften unter Berücksichtigung',
      'der Eigenart des Gebäudes entbehrlich ist.“',
      '2. Die Anlage lautet:', '„Gehaltsstufe Verwendungsgruppe D C B A', 'I. Dienstklasse', '1 2.221,40 2.287,90 - -', 'II. Dienstklasse', '1 2.370,60 2.490,40 2.490,40 -“')])!
    const text = blocks.map((b) => b.text).join(' | ')
    expect(text).toContain('des I. Teiles dieses Hauptstückes zuzulassen')
    expect(text).toContain('der Eigenart des Gebäudes entbehrlich ist.“')
    expect(text).toContain('I. Dienstklasse 1 2.221,40 2.287,90 - - II. Dienstklasse 1 2.370,60')
  })

  it('still leaves out a Roman division heading and its title: „IVa. Umsetzungshinweis, …", „VIIa. ABSCHNITT", „V. ABSCHNITT"', () => {
    // Salzburg's Benützungsgebührengesetz-Novelle, as its PDF prints it.
    const salzburg = lawBlocksFromPdfPages([page('Der Salzburger Landtag hat beschlossen:', 'Artikel I', 'Das Benützungsgebührengesetz wird geändert wie folgt:',
      '1. Der IVa. Abschnitt lautet:', '„IVa. Umsetzungshinweis, Verweisungen auf Unionsrecht, Verweisungen auf Bundesrecht',
      'Umsetzungshinweis, Verweisungen auf Unionsrecht', '§ 14c', '(1) Durch dieses Gesetz wird die Richtlinie umgesetzt.“', '2. § 15 entfällt.')])!
    const text = salzburg.map((b) => b.text).join(' | ')
    expect(text).not.toMatch(/IVa\. Umsetzungshinweis|\| Umsetzungshinweis, Verweisungen/)
    expect(text).toContain('§ 14c')
    expect(salzburg.filter((b) => b.kind === 'novao')).toHaveLength(2)
    for (const heading of ['„VIIa. ABSCHNITT', '„V. ABSCHNITT']) {
      const blocks = lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', 'Artikel I', 'Das X-Gesetz wird wie folgt geändert:',
        '1. Nach § 40 wird eingefügt:', heading, 'Sonderbestimmungen', '§ 41', '(1) Text.“')])!
      expect(blocks.map((b) => b.text).join(' | ')).not.toMatch(/ABSCHNITT|Sonderbestimmungen/)
    }
  })

  it('keeps a cross-reference to a division wrapped onto its own line: running text goes on in lower case (Tirol 2026-135 §§ 7, 86, 15.11.2026)', () => {
    const passed = lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', '§ 7', 'Ausschreibung',
      '(1) Die Ausschreibung darf keine Anmerkungen enthalten, die auf ein bestimmtes Geschlecht schließen lassen. Soweit jedoch Förderungsmaßnahmen nach dem',
      '4. Unterabschnitt geboten sind, ist in der Ausschreibung darauf hinzuweisen. Weiters sind in der',
      'Ausschreibung für höhere Verwendungen und Funktionen Frauen zur Bewerbung besonders zu ermuntern.',
      '(2) Text.')])!
    const text = passed.map((b) => b.text).join(' ')
    expect(text).toContain('nach dem 4. Unterabschnitt geboten sind, ist in der Ausschreibung darauf hinzuweisen.')
    expect(text).toContain('Frauen zur Bewerbung besonders zu ermuntern.')
    const vorlage = lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', '§ 86', 'Datenverarbeitung',
      '(1) Die Gemeinden dürfen folgende Daten verarbeiten, sofern diese Daten für die Erfüllung der ihnen nach dem',
      '2. Hauptstück dieses Gesetzes obliegenden Aufgaben jeweils erforderlich sind: Identifikationsdaten,',
      'Erreichbarkeitsdaten, Daten über Aus- und Weiterbildung.',
      '(2) Text.')])!
    expect(vorlage.map((b) => b.text).join(' ')).toContain('nach dem 2. Hauptstück dieses Gesetzes obliegenden Aufgaben jeweils erforderlich sind: Identifikationsdaten, Erreichbarkeitsdaten, Daten über Aus- und Weiterbildung.')
  })

  it('still leaves out a division heading — bare, titled, quoted, in capitals, without a space — and its title lines', () => {
    for (const heading of ['4. Abschnitt', '1. Abschnitt Dienstrecht und Organisationsrecht', '„2. Teil Gesundheitsbereich', 'V. ABSCHNITT', '2. ABSCHNITT 2. ABSCHNITT', '6.Abschnitt', '3. Hauptstück']) {
      const blocks = lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', '§ 1', 'Ziel', 'Dieses Gesetz regelt die Gleichbehandlung.',
        heading, 'Sonderbestimmungen', '§ 2', 'Geltung', '(1) Text.')])!
      const text = blocks.map((b) => b.text).join(' | ')
      expect(text, heading).not.toMatch(/Abschnitt|ABSCHNITT|Teil|Hauptstück|Sonderbestimmungen/)
      expect(text, heading).toContain('(1) Text.')
    }
  })

  it('ends the law at a Vorblatt after it, as at the Erläuterungen (Burgenland 85a6a5d5, 15.11.2026)', () => {
    for (const heading of ['Vorblatt', 'Vorblatt und Erläuterungen zur Änderung des Steiermärkischen X-Gesetzes']) {
      const blocks = lawBlocksFromPdfPages([page('Auf Grund des § 22e Bgld. RPG 2019 wird verordnet:',
        'Die Verordnung, LGBl. Nr. 47/2023, wird wie folgt geändert:', '1. § 1 lautet:', '„§ 1 Allgemeines',
        '(1) Die Abgabe beträgt 3 000 Euro.“', '2. § 2 entfällt.'),
      page(heading, 'Problem:', 'Die Abgabe betrifft die überörtliche Raumplanung.', 'Ziel:', 'Eine Bemessungsgrundlage.')])!
      const text = blocks.map((b) => b.text).join(' | ')
      expect(text, heading).toContain('2. § 2 entfällt.')
      expect(text, heading).not.toMatch(/Vorblatt|Problem|Raumplanung|Ziel/)
    }
  })

  it('reads on past the word „Vorblatt" in the law\'s own sentences', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', '§ 1', 'Kosten',
      '(1) Die Kosten sind wie im', 'Vorblatt zu beziffern; siehe Vorblatt.', '(2) Text.', '§ 2', 'Inkrafttreten', 'Dieses Gesetz tritt in Kraft.')])!
    const text = blocks.map((b) => b.text).join(' | ')
    expect(text).toContain('(1) Die Kosten sind wie im Vorblatt zu beziffern; siehe Vorblatt.')
    expect(text).toContain('Dieses Gesetz tritt in Kraft.')
  })

  it('reads the law past a Vorblatt in front of it', () => {
    const blocks = lawBlocksFromPdfPages([page('Vorblatt', 'Problem:', 'Die Abgabe betrifft die Raumplanung.'),
      page('Der Landtag hat beschlossen:', '§ 1', 'Ziel', 'Dieses Gesetz regelt die Abgabe.', '§ 2', 'Inkrafttreten', 'Dieses Gesetz tritt in Kraft.')])!
    const text = blocks.map((b) => b.text).join(' | ')
    expect(text).toContain('Dieses Gesetz regelt die Abgabe.')
    expect(text).toContain('Dieses Gesetz tritt in Kraft.')
    expect(text).not.toMatch(/Vorblatt|Problem/)
  })

  it('joins a word split at the line end, and keeps a compound and a suspended part', () => {
    const blocks = lawBlocksFromPdfPages([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. Im § 1 wird die Gleich-', 'behandlung im Oö. Agrarrecht-', 'Organisationsgesetz für die Land-', 'und Forstwirtschaft geregelt.')])!
    expect(blocks.at(-1)!.text).toBe('1. Im § 1 wird die Gleichbehandlung im Oö. Agrarrecht-Organisationsgesetz für die Land- und Forstwirtschaft geregelt.')
  })

  it('keeps a table value printed on a line of its own, and drops a bare number only at a page\'s edge (Salzburg 34234 § 130, 19.11.2026)', () => {
    const pages = [
      page('3', 'Der Salzburger Landtag hat beschlossen:', '§ 130', 'Zulagen', '(1) Die Zulage beträgt in Prozent:', 'Stufe A', '100', 'Stufe B', '60', 'Stufe C', '35', '4'),
      page('5', '(2) Text.'),
    ]
    const text = lawBlocksFromPdfPages(pages)!.map((b) => b.text).join(' | ')
    expect(text).toContain('Stufe A 100 Stufe B 60 Stufe C 35')
    expect(text).not.toMatch(/35 4|\| 5|^3 /)
    // Between two PDFs a changed cell is a change, not two values dropped alike.
    const other = [page(...pages[0]!.split('\n').map((l) => (l === '60' ? '80' : l))), pages[1]!]
    expect(diffLandDraft(landDraftUnits(pages)!, landDraftUnits(other)!).map((u) => u.change)).toEqual(['changed'])
  })

  it('drops the Zahl and the state of the draft printed over each page, and no day the law runs over the break with (30.12.2026)', () => {
    const law = (...head: string[]) => lawBlocksFromPdfPages([page('Der Landtag hat beschlossen:', '§ 1', 'Ladepunkte', '(1) Dies gilt, soweit es vertretbar ist, bis'), page(...head, '1. Jänner 2027', 'und im Stand: 1.1.2027.')])!.at(-1)!.text
    const whole = '(1) Dies gilt, soweit es vertretbar ist, bis 1. Jänner 2027 und im Stand: 1.1.2027.'
    expect(law()).toBe(whole)
    // Oberösterreich v560198 and v552070, Niederösterreich, Steiermark's template.
    for (const head of [['Beilage zu IKD-2024-115940/75', 'Stand: 19.08.2026'], ['Entwurf, Stand 16.12.2025 Seite 2 von 3'], ['2', 'Stand: Begutachtung'], ['LegHB_VorA2_V2.2_12/2024']]) {
      expect(law(...head, 'dem')).toBe(whole.replace('bis', 'bis dem'))
    }
    // Wien: 2026012, 2026003, 2026009.
    for (const head of [['GZ: 1083557-2026 1 von 4', 'Stand: 16. Dezember 2026'], ['MA58-1668854-2025', 'Stand: 18.03.2026'], ['Seite 1 von 2', '821297/2026', '15. September 2026']]) {
      expect(law(...head, 'dem')).toBe(whole.replace('bis', 'bis dem'))
    }
  })

  it('drops Salzburg\'s running head wrapped onto two lines, and on a network path (33547; a 2024 draft)', () => {
    const law = (...head: string[]) => lawBlocksFromPdfPages([page('Der Salzburger Landtag hat beschlossen:', '§ 1', 'Höchstsätze', '(1) Der Tagsatz beträgt 35,82 Euro.', ...head, '(2) Das Format .docx ist zulässig.')])!.map((b) => b.text).join(' | ')
    expect(law('Q:\\2003\\GESETZ-BEARBEITEN-AKTUELL\\L-Tarifobergrenzen-Verordnung für', '2026.docx \\ 27.11.2025 07:29:00')).not.toMatch(/GESETZ-BEARBEITEN|27\.11\.2025/)
    expect(law('\\\\land-sbg\\daten\\Desktop\\A-Volksbefragungsgesetz Nov 24.docx \\ 08.05.2024 09:34:00')).not.toMatch(/land-sbg|Volksbefragungsgesetz/)
    expect(law()).toContain('(2) Das Format .docx ist zulässig.')
  })

  it('drops Kärnten\'s session stamp at a page\'s head, from the Artikel\'s title and from an instruction (ktn-104907-2025-32, Vorlage pages 1–2 and 4–5, 20.11.2026)', () => {
    const vorlage = (stamp: string[]) => [
      page(...stamp, '1 von 20', 'Regierungsvorlage', 'Gesetz vom ………….…….., mit dem die Kärntner Landesverfassung,', 'Der Landtag von Kärnten hat beschlossen:', 'Artikel II', 'Änderung des Kärntner Dienstrechtsgesetzes 1994'),
      page(...stamp, '2 von 20', 'Das Kärntner Dienstrechtsgesetz 1994 – K-DRG 1994, LGBl. Nr. 71, zuletzt in der Fassung des',
        'Gesetzes LGBl. Nr. 43/2026, wird wie folgt geändert:', '1. In § 4 Abs. 1 wird jeweils das Zitat „§ 3 Abs. 2“ durch das Zitat', '„§ 3 Abs. 4“ ersetzt.',
        '2. In § 5 Abs. 2 wird der letzte Satz durch folgende Bestimmungen ersetzt:', '„§ 10f Abs. 1 bis 5 gelten sinngemäß.“'),
      page(...stamp, '3 von 20', '3. § 5 Abs. 4 lautet:', '„(4) § 10g Abs. 1 und 2, Abs. 3 letzter Satz, Abs. 4 bis 7 sowie § 10h gelten sinngemäß.“'),
    ]
    const units = landDraftUnits(vorlage(['REG.SITZG.']))!
    expect(units.map((u) => `${u.article} ${u.id} ${u.text}`).join(' | ')).not.toMatch(/SITZG/)
    expect(units).toEqual(landDraftUnits(vorlage([]))!)
    // The other two spellings the cached Vorlagen print.
    for (const stamp of ['REG.SITZG', 'REG-SITZG.']) expect(landDraftUnits(vorlage([stamp]))).toEqual(units)
    // Only at the head: the same line inside a page is not furniture by its place.
    const inside = lawBlocksFromPdfPages([page('Gesetz vom ………….…….., mit dem die Kärntner Landesverfassung,', 'Der Landtag von Kärnten hat beschlossen:', 'Artikel I', 'Das Gesetz wird wie folgt geändert:', '1. § 1 lautet:', 'REG.SITZG.', '„§ 1 Text.“')])!
    expect(inside.map((b) => b.text).join(' ')).toContain('REG.SITZG.')
  })

  // Tirol 2026-278 (12.12.2026): „zuletzt geändert durch" cites an earlier act; it does not
  // say what the paragraph does, so the quoted list's „4." stays an item of instruction 3.
  it('keeps a quoted list of laws, each cited with its last amendment, inside its instruction', () => {
    const pages = [page('Gesetz vom …, mit dem das Tiroler X-Gesetz geändert wird', 'Der Landtag hat beschlossen:', 'Artikel 1',
      'Das Tiroler X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:',
      '1. § 2 lautet:', '„§ 2', 'Text.“',
      '2. § 3 lautet:', '„§ 3', 'Text.“',
      '3. § 126a Abs. 2 hat zu lauten:', '„(2) Verweisungen beziehen sich auf die im Folgenden angeführte Fassung:',
      '1. Schulorganisationsgesetz, BGBl. Nr. 242/1962, zuletzt geändert durch das Gesetz BGBl. I', 'Nr. 2/2026,',
      '4. Schulpflichtgesetz 1985, BGBl. Nr. 76/1985, zuletzt geändert durch das Gesetz BGBl. I', 'Nr. 117/2025,',
      '5. Schulzeitgesetz 1985, BGBl. Nr. 77/1985, geändert durch das Gesetz BGBl. I Nr. 96/2022.“',
      '4. § 127 entfällt.')]
    expect(ids(pages)).toEqual(['Artikel 1 Z1', 'Artikel 1 Z2', 'Artikel 1 Z3', 'Artikel 1 Z4'])
    expect(landDraftUnits(pages)![2]!.text).toMatch(/5\. Schulzeitgesetz 1985.*96\/2022\.“$/)
  })

  it('says null where no enacting clause marks a legal text', () => {
    expect(lawBlocksFromPdfPages([page('Erläuterungen', 'Allgemeiner Teil')])).toBeNull()
  })

  it('reads a new law § by §, past a contents list that prints its §§ the same way (16053)', () => {
    const units = landDraftUnits([page('Landesgesetz über die Jagd', 'Der Oö. Landtag hat beschlossen:', 'INHALTSVERZEICHNIS',
      '§ 1', 'Ziel', '§ 2', 'Begriffe', '§ 1', 'Ziel', 'Dieses Landesgesetz regelt die Jagd.', '§ 2', 'Begriffe',
      '(1) Im Sinn dieses Landesgesetzes', 'bedeutet Wild: …')])!
    expect(units.map((u) => [u.id, u.heading, u.text])).toEqual([
      ['§1', 'Ziel', 'Dieses Landesgesetz regelt die Jagd.'],
      ['§2', 'Begriffe', '(1) Im Sinn dieses Landesgesetzes bedeutet Wild: …'],
    ])
    expect(units[0]!.article).toBe('Landesgesetz über die Jagd')
  })

  it('reads a § cited at a line\'s end and wrapped onto its own line as the sentence\'s end, not a § (Salzburg 34234 § 81, 19.11.2026)', () => {
    const lines = (...cut: string[]) => [page('Gesetz vom …… über das Dienstrecht', 'Der Salzburger Landtag hat beschlossen:', 'Dienstbeginn', '§ 81',
      '(1) Das Dienstverhältnis beginnt mit der erstmaligen Ernennung durch die Landesregierung.', ...cut,
      '(3) Im Ernennungsbescheid sind die Modellstelle und die Planstelle anzuführen.', 'Abweichungen', '§ 82', '(1) Für Beamtinnen gilt Abweichendes.')]
    const wrapped = landDraftUnits(lines('(2) Die Erfordernisse für die erstmalige Ernennung entsprechen den Aufnahmevoraussetzungen gemäß', '§ 8.'))!
    const whole = landDraftUnits(lines('(2) Die Erfordernisse für die erstmalige Ernennung entsprechen den Aufnahmevoraussetzungen gemäß § 8.'))!
    expect(wrapped.map((u) => u.id)).toEqual(['§81', '§82'])
    expect(wrapped.map((u) => u.text)).toEqual(whole.map((u) => u.text))
    expect(diffLandDraft(wrapped, whole).map((u) => `${u.id} ${u.change}`)).toEqual(['§81 unchanged', '§82 unchanged'])
    // Behind a list whose last item ends in a comma it is a §, with its title and its „(1)" below (Burgenland LGBl. Nr. 50/2021, § 5; 27.12.2026).
    expect(landDraftUnits([page('Der Landtag hat beschlossen:', '§ 4', 'Aufgaben', 'Der Ausschuss entscheidet über', '1. die Gültigkeit der Stimmzettel,', '2. die Zuweisung der Mandate an die wahlwerbenden Gruppen,',
      '§ 5', 'Wahlliste', '(1) Zum Zwecke der Wahl ist eine Liste zu führen.')])!.map((u) => [u.id, u.heading])).toEqual([['§4', 'Aufgaben'], ['§5', 'Wahlliste']])
    // A § title above its „§ 1" ends in a noun: still a §.
    expect(landDraftUnits([page('Der Salzburger Landtag hat beschlossen:', 'Ziel', '§ 1', 'Dieses Gesetz regelt das Dienstrecht.', 'Begriffsbestimmungen', '§ 2', '(1) Text.')])!.map((u) => u.id)).toEqual(['§1', '§2'])
  })
})

describe('a division heading without its full stop or with a colon', () => {
  it('is one all the same (Burgenland LGBl. Nr. 102/2019, „7 Abschnitt" above § 60; 27.12.2026)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', '6. Abschnitt', 'Konsolidierung', '§ 59', 'Bericht', 'Das Gleichgewicht ist zu erreichen.', '7 Abschnitt', 'Schlussbestimmungen', '§ 60', 'Inkrafttreten', 'Diese Verordnung tritt am 1. Jänner in Kraft.')])!
    expect(units.map((u) => [u.id, u.text])).toEqual([['§59', 'Das Gleichgewicht ist zu erreichen.'], ['§60', 'Diese Verordnung tritt am 1. Jänner in Kraft.']])
  })

  it('and with a colon behind it (LGBl. Nr. 60/2019, „14. Abschnitt:" above § 50)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', '§ 49', 'Bericht', 'Das Gleichgewicht ist zu erreichen.', '14. Abschnitt:', 'Nachweis der Kenntnisse durch Ablegung einer Prüfung', 'durch eine unabhängige Prüferin', '§ 50', 'Inkrafttreten', 'Diese Verordnung tritt am 1. Jänner in Kraft.')])!
    expect(units.map((u) => [u.id, u.text])).toEqual([['§49', 'Das Gleichgewicht ist zu erreichen.'], ['§50', 'Diese Verordnung tritt am 1. Jänner in Kraft.']])
  })

  const paragraphs = (...lines: string[]) => landDraftUnits([page('Der Landtag hat beschlossen:', '§ 1', 'Ziele', '(1) Ziel ist die Entwicklung des Landes.', ...lines)])!.map((u) => [u.id, u.heading, u.text])
  const [first, second] = [['§1', 'Ziele', '(1) Ziel ist die Entwicklung des Landes.'], ['§2', 'Grundsätze', '(1) Alle Räume sind gleichwertig.']]
  const below = ['§ 2', 'Grundsätze', '(1) Alle Räume sind gleichwertig.']

  it('and with its number behind it (LGBl. Nr. 69/2023, „Abschnitt 2" above § 3)', () => {
    expect(paragraphs('Abschnitt 2', 'Zielsetzungen', ...below)).toEqual([first, second])
    // A sentence that names one is text.
    expect(paragraphs('Abschnitt 2 ist nicht anzuwenden.', ...below)[0]![2]).toContain('Abschnitt 2 ist nicht anzuwenden.')
  })

  it('its title may go on with a date (LGBl. Nr. 34/2024, Z 18)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. Nach § 1 wird folgendes II. Hauptstück eingefügt:', '„II. HAUPTSTÜCK', 'Sonderbestimmungen für Leiterinnen und Leiter ab', '1. Jänner 2024', '§ 2', 'Anwendungsbereich', '(1) Dieses Hauptstück ist auf Leiterinnen anzuwenden.“')])!
    expect(units.map((u) => u.text)).toEqual(['Nach § 1 wird folgendes II. Hauptstück eingefügt: § 2 Anwendungsbereich (1) Dieses Hauptstück ist auf Leiterinnen anzuwenden.“'])
  })

  it('or be a heading without a number above a § that has its own title below (LGBl. Nr. 26/2017, § 4)', () => {
    expect(paragraphs('Maßnahmen beim Verkehr', ...below)).toEqual([first, second])
    // The last words of a sentence are none.
    expect(paragraphs('(2) Nicht berührt sind Vorhaben im', 'Nationalpark', ...below)[0]![2]).toContain('Nationalpark')
  })
})

describe('the bare headings of Anlagen behind the last §', () => {
  it('are no words of it, where nothing stands under them (Burgenland LGBl. Nr. 26/2017, § 12; 27.12.2026)', () => {
    const text = (...behind: string[]) => landDraftUnits([page('Der Landtag hat beschlossen:', '§ 1', 'Ziele', '(1) Ziel ist die Entwicklung.', '§ 2', 'Inkrafttreten', 'Dieses Gesetz tritt mit 1. Jänner 2017 in Kraft.', ...behind)])!.at(-1)!.text
    expect(text('Anlage 1', 'Anlage 2')).toBe('Dieses Gesetz tritt mit 1. Jänner 2017 in Kraft.')
    // An Anlage with its text keeps both.
    expect(text('Anlage 1', 'Anlage 2', 'Tarif je Stunde')).toContain('Anlage 1')
  })
})

describe('a draft that skips more than one number', () => {
  it('goes on where the line says what it does and where (Burgenland LGBl. Nr. 73/2021: „72." behind „69."; 27.12.2026)', () => {
    const ids = (line: string) => landDraftUnits([page('Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. § 1 entfällt.', '2. In § 47 Abs. 4 wird das Wort „der“ durch das Wort „die“ ersetzt.', line, '„§ 48 Neu.“', '6. § 49 entfällt.')])!.map((u) => u.id)
    expect(ids('5. § 48 lautet:')).toEqual(['Z1', 'Z2', 'Z5', 'Z6'])
    // An item of a list, and a number too far off, open none.
    expect(ids('5. Zeugnisse:')).toEqual(['Z1', 'Z2', 'Z6'])
    expect(ids('45. § 48 lautet:')).toEqual(['Z1', 'Z2', 'Z6'])
  })
})

describe('a table of contents whose heading is misspelt', () => {
  it('is no list of §§ of the law (the Vorlage to Salzburg LGBl. Nr. 95/2022)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', 'Artikel I', 'Gesetz über X', 'Inhaltsverzeicnis', '§ 1', 'Ziele', '§ 2', 'Mittel', '§ 1', 'Ziele', 'Text.', '§ 2', 'Mittel', 'Text.')])!
    expect(units.map((u) => [u.article, u.id, u.text])).toEqual([['Artikel I Gesetz über X', '§1', 'Text.'], ['Artikel I Gesetz über X', '§2', 'Text.']])
  })
})

describe('an Artikel whose numeral is typed with a small L', () => {
  it('opens its law (the Vorlage to Oberösterreich LGBl. Nr. 92/2018)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', 'Artikel I', 'Änderung des X-Gesetzes', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. § 1 entfällt.',
      'Artikel lI', 'Änderung des Y-Gesetzes', 'Das Y-Gesetz, LGBl. Nr. 2/2020, wird wie folgt geändert:', '1. § 5 entfällt.')])!
    expect(units.map((u) => [u.article, u.id])).toEqual([['Artikel I Änderung des X-Gesetzes', 'Z1'], ['Artikel II Änderung des Y-Gesetzes', 'Z1']])
  })
})

describe('a list of what comes into force that names the Inhaltsverzeichnis', () => {
  it('keeps the line that begins with a §, also where it says what falls away (Burgenland LGBl. Nr. 61/2025, Z 53; 27.12.2026)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. Dem § 29 wird folgender Abs. 6 angefügt:', '„(6) In der Fassung des Gesetzes LGBl. Nr. xx/xxxx treten in Kraft:', '1. der Titel, das Inhaltsverzeichnis und § 27 mit 1. Jänner 2024; gleichzeitig entfallen §§ 17 und 18,', '§ 20 Abs. 4, das 2. Hauptstück samt Überschrift sowie § 24 Z 5;', '2. § 5 Abs. 1 mit 1. Jänner 2025.“')])!
    expect(units.map((u) => u.id)).toEqual(['Z1'])
    expect(units[0]!.text).toContain('entfallen §§ 17 und 18, § 20 Abs. 4, das 2. Hauptstück samt Überschrift sowie § 24 Z 5;')
  })
})

describe('a cross-reference to a division, wrapped onto a line of its own', () => {
  it('is no heading where its title stands in brackets (Burgenland LGBl. Nr. 95/2019; 27.12.2026)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', '§ 1', 'Anwendung', 'Für Vertragsbedienstete gelten der 6. Abschnitt (Recht auf Erholungsurlaub), der', '7. Abschnitt (Dienstfreistellungen), der 8. Abschnitt (sonstige Urlaube) und der 9. Abschnitt (Recht auf', 'Karenz) sinngemäß.', '§ 2', 'Inkrafttreten', 'Diese Verordnung tritt am 1. Jänner in Kraft.')])!
    expect(units[0]!.text).toBe('Für Vertragsbedienstete gelten der 6. Abschnitt (Recht auf Erholungsurlaub), der 7. Abschnitt (Dienstfreistellungen), der 8. Abschnitt (sonstige Urlaube) und der 9. Abschnitt (Recht auf Karenz) sinngemäß.')
  })
})

describe('a suspended compound at the end of a line', () => {
  it('keeps its hyphen before „bzw." as before „und" (Burgenland LGBl. Nr. 65/2024, § 14; 27.12.2026)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', '§ 14', 'Dienstprüfung', '(1) Die Prüfung in einer niedrigeren Verwendungs-', 'bzw. Entlohnungsgruppe wird angerechnet.', '(2) Die Dienst-', 'prüfung entfällt.')])!
    expect(units[0]!.text).toContain('Verwendungs- bzw. Entlohnungsgruppe')
    expect(units[0]!.text).toContain('Die Dienstprüfung entfällt.')
  })
})

describe('the title of an Artikel that is the law\'s bare name', () => {
  it('is read, for the clause under it names the same law (Burgenland LGBl. Nr. 63/2018, Artikel II; 27.12.2026)', () => {
    const units = landDraftUnits([page('Der Landtag hat beschlossen:', 'Artikel I', 'Änderung des Bgld. Bodenschutzgesetzes', 'Das Bgld. Bodenschutzgesetz, LGBl. Nr. 87/1990, wird wie folgt geändert:', '1. § 14 entfällt.',
      'Artikel II', 'Flurverfassungs-Landesgesetz', 'Das Flurverfassungs-Landesgesetz, LGBl. Nr. 40/1970, wird wie folgt geändert:', '1. § 107a entfällt.')])!
    expect(units.map((u) => [u.article, u.id])).toEqual([['Artikel I Änderung des Bgld. Bodenschutzgesetzes', 'Z1'], ['Artikel II Flurverfassungs-Landesgesetz', 'Z1']])
  })
})

describe('diffLandDraft — the draft against the Landesgesetzblatt', () => {
  /* The Landesgesetzblatt's RIS XML as it sets one Novelle: the Artikel as
     `art`, the clause, instructions as `novao1`, the opening quote of a
     quoted § in an element of its own. */
  const xml = (...instructions: string[]) => `<?xml version="1.0" encoding="utf-8"?><risdok xmlns="http://www.bka.gv.at"><nutzdaten><abschnitt>
    <absatz typ="promkleinlsatz">Der Oö. Landtag hat beschlossen:</absatz>
    <ueberschrift typ="art" halign="c">Artikel I<br />Änderung des Oö. X-Gesetzes</ueberschrift>
    <absatz typ="promkleinlsatz">Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:</absatz>
    ${instructions.map((i) => `<absatz typ="novao1">${i}</absatz>`).join('')}
  </abschnitt></nutzdaten></risdok>`

  const draft = [page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Änderung des Oö. X-Gesetzes', 'Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:',
    '1. Im § 2 wird das Wort „zugleich Vorsitzende“ durch das Wort „Leiterin“ ersetzt.', '2. § 4 entfällt.', '3. Im § 5 wird das Wort „Median-', 'Entgelthöhe“ eingefügt.')]

  it('reports what changed, and nothing for a quote or a split compound', () => {
    const units = diffLandDraft(landDraftUnits(draft)!, lgblUnits(xml(
      '1. Im § 2 wird das Wort "zugleich Vorsitzende" durch das Wort "Leiterin" ersetzt.',
      '2. § 4 lautet: "§ 4 (1) Neu."',
      '3. Im § 5 wird das Wort "Median- Entgelthöhe" eingefügt.',
    )))
    // „§ 4 entfällt" against „§ 4 lautet: …": the same place, now one
    // changed instruction (the address pass).
    expect(units.map((u) => [u.id, u.change])).toEqual([['Z1', 'unchanged'], ['Z2', 'changed'], ['Z3', 'unchanged']])
  })

  /** One Verordnung or Gesetz as a draft and as the Landesgesetzblatt, line by line. */
  const changes = (before: string[], after: string[]) => diffLandDraft(
    landDraftUnits([page('Der Landtag hat beschlossen:', ...before)])!, landDraftUnits([page('Der Landtag hat beschlossen:', ...after)])!,
  ).map((u) => `${u.fromId ?? '–'}→${u.change === 'removed' ? '–' : u.id} ${u.change}`)
  const novelle = (...lines: string[]) => ['Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', ...lines]

  // Burgenland, 27.12.2026: each of these stood as gone and as new, though both texts hold it.
  it('holds one instruction against itself where the two texts name its place more and less closely', () => {
    // LGBl. Nr. 44/2026: „letzter Satz" stands before the verb in one text and behind it in the other.
    expect(changes(novelle('1. § 13 Abs. 1 letzter Satz entfällt.'), novelle('1. In § 13 Abs. 1 entfällt der letzte Satz.'))).toEqual(['Z1→Z1 changed'])
    // LGBl. Nr. 28/2025 and 11/2026: an Absatz added to the address, or left out of its middle.
    expect(changes(novelle('1. In § 5 wird das Zitat „LGBl. Nr. 89/2019“ durch das Zitat „LGBl. Nr. 70/2020“ ersetzt.'), novelle('1. In § 5 Abs. 1 wird das Zitat „LGBl. Nr. 89/2019“ durch das Zitat „LGBl. Nr. 70/2020“ ersetzt.'))).toEqual(['Z1→Z1 changed'])
    expect(changes(novelle('1. In § 3 Abs. 1 Z 10 entfällt die Wortfolge „und Nebenbeschäftigungen“.'), novelle('1. In § 3 Z 10 entfällt die Wortfolge „und Nebenbeschäftigungen“.'))).toEqual(['Z1→Z1 changed'])
    // LGBl. Nr. 49/2016: an Anhang's number, Roman in one text.
    expect(changes(novelle('1. In Anhang I (Schilder), Punkt 1.2, entfällt das Warnzeichen „Warnung vor Stoffen“.'), novelle('1. In Anhang 1 (Schilder), Punkt 1.2, entfällt das Warnzeichen „Warnung vor Stoffen“.'))).toEqual(['Z1→Z1 changed'])
  })

  it('knows a place that is no §, and the § an instruction inserts (27.12.2026)', () => {
    // LGBl. Nr. 28/2017 and 23/2022: the Inhaltsverzeichnis, whatever § its entry names.
    expect(changes(novelle('1. Das Inhaltsverzeichnis wird wie folgt geändert: Der Eintrag zu § 5 lautet „§ 5 (entfallen)“.'), novelle('1. Im Inhaltsverzeichnis lautet der Eintrag zu § 5 „§ 5 (entfallen)“.'))).toEqual(['Z1→Z1 changed'])
    // LGBl. Nr. 4/2020 and 9/2022: the Anlage, without a number and behind another's.
    expect(changes(novelle('1. Die Anlage der Verordnung über die Flächenwidmungspläne, LGBl. Nr. 2/2016, wird durch die Anlage der vorliegenden Verordnung ersetzt.'), novelle('1. Die Anlage in der Fassung der Verordnung LGBl. Nr. 2/2016 wird durch die Anlage zur vorliegenden Verordnung ersetzt.'))).toEqual(['Z1→Z1 changed'])
    expect(changes(novelle('1. Die Anlage 2 wird angefügt.'), novelle('1. Nach der Anlage 1 wird die Anlage 2 angefügt.'))).toEqual(['Z1→Z1 changed'])
    // LGBl. Nr. 23/2022: a division, by its numbers in either order.
    const title = '„Genehmigungs- und Anzeigeverfahren für die Errichtung von Anlagen“'
    expect(changes(novelle('1. Die Überschrift zum 2. Hauptstück Erzeugungsanlagen 1. Abschnitt lautet:', title), novelle('1. Die Überschrift zum 1. Abschnitt des 2. Hauptstückes lautet:', title))).toEqual(['Z1→Z1 changed'])
    // LGBl. Nr. 86/2016: „Nach § 2 wird folgender § 2a eingefügt" is about § 2a.
    expect(changes(novelle('1. § 2a wird eingefügt und lautet:', '„Der Regionalverband Leithaauen-Neusiedlersee wird aufgelöst.“'), novelle('1. Nach § 2 wird folgender § 2a eingefügt:', '„§ 2a', 'Der Regionalverband LEITHAAUEN Neusiedlersee wird aufgelöst.“'))).toEqual(['Z1→Z1 changed'])
  })

  it('reads a table\'s leader dots as the space they fill, however few they are (LGBl. Nr. 79/2020, § 3)', () => {
    const units = (dots: string, sum: string) => landDraftUnits([page('Der Landtag hat beschlossen:', '§ 1', 'Abgabe', '(1) Die Abgabe beträgt', `a) bei einer Fläche bis 70 m²${dots}120,52 Euro`, `b) darüber${dots}${sum} Euro.`)])!
    const [unit] = diffLandDraft(units(' ......... ', '156,49'), units(' ', '160,00'))
    expect(unit!.segments!.filter((x) => x.type !== 'equal').map((x) => x.text.trim())).toEqual(['156,49', '160,00'])
    // A last dot set off from the rest, as the Burgenland's Richtsätze print it (LGBl. Nr. 41/2020).
    expect(diffLandDraft(units(' ...................... . ', '688,00'), units(' ', '688,00')).map((x) => x.change)).toEqual(['unchanged'])
    expect(diffLandDraft(units(' ...................... . ', '688,00'), units(' ', '690,00')).map((x) => x.change)).toEqual(['changed'])
    // The blank a draft leaves in a date stays a blank (Salzburg 32001).
    const date = (day: string) => landDraftUnits([page('Der Landtag hat beschlossen:', '§ 1', 'Inkrafttreten', `Dieses Gesetz tritt mit ${day} in Kraft.`)])!
    expect(diffLandDraft(date('........2025'), date('1. September 2025'))[0]!.segments!.some((x) => x.type === 'removed' && x.text.includes('........'))).toBe(true)
  })

  it('takes, of several at one place, the two that are most alike', () => {
    // LGBl. Nr. 26/2016, § 290.
    expect(changes(
      novelle('1. In § 290 wird am Ende der Z 52 der Punkt durch einen Beistrich ersetzt und folgende Z 53 angefügt:', '„53. Bundespflegegeldgesetz-BPGG, BGBl. Nr. 110/1993, in der Fassung des Gesetzes BGBl. I Nr. 12/2015.“'),
      novelle('1. § 290 Abs. 1 Z 26 lautet:', '„26. Chemikaliengesetz 1996 - ChemG 1996, BGBl. I Nr. 53/1997, in der Fassung des Gesetzes BGBl. I Nr. 109/2015,“',
        '2. In § 290 Abs. 1 Z 52 wird der Satzpunkt durch einen Beistrich ersetzt und dem § 290 Abs. 1 werden folgende Z 53 und 54 angefügt:', '„53. Bundespflegegeldgesetz - BPGG, BGBl. Nr. 110/1993, in der Fassung des Gesetzes BGBl. I Nr. 12/2015, 54. Zustellgesetz - ZustG, BGBl. Nr. 200/1982, in der Fassung des Bundesgesetzes BGBl. I Nr. 33/2013.“'),
    )).toEqual(['–→Z1 inserted', 'Z1→Z2 changed'])
  })

  it('holds against itself an instruction whose Absatz the Landesgesetzblatt corrected (LGBl. Nr. 45/2026, § 20)', () => {
    const line = (abs: string) => `1. In § 20 Abs. ${abs} wird im ersten Satz nach der Wortfolge „schriftlichen Zustimmung“ die Wortfolge „des Amtes“ eingefügt.`
    expect(changes(novelle(line('9a')), novelle(line('9')))).toEqual(['Z1→Z1 changed'])
  })

  it('holds against itself an instruction that leaves out its §, as far as the Absatz agrees (LGBl. Nr. 22/2021, Z 6)', () => {
    const line = (place: string, zahl = '6') => `1. ${place} wird am Ende der Z 5 der Punkt durch einen Strichpunkt ersetzt und folgende Z ${zahl} angefügt: „Richtlinie 2010/31/EU über die Gesamtenergieeffizienz von Gebäuden.“`
    expect(changes(novelle(line('Im Abs. 1')), novelle(line('Im § 42 Abs. 1')))).toEqual(['Z1→Z1 changed'])
    expect(changes(novelle(line('Im Abs. 2')), novelle(line('Im § 42 Abs. 1')))).toEqual(['–→Z1 inserted', 'Z1→– removed'])
    // Half the words are not enough where no § is named.
    expect(changes(novelle('1. Im Abs. 1 wird am Ende der Z 5 der Punkt durch einen Beistrich ersetzt.'), novelle(line('Im § 42 Abs. 1')))).toEqual(['–→Z1 inserted', 'Z1→– removed'])
  })

  it('reads the § behind the Absatz: „In Abs. 2 Z 3 des § 5" is no instruction without one', () => {
    const line = (place: string, frist = 'zwei Wochen') => `1. ${place} wird die Wortfolge „binnen einer Woche“ durch die Wortfolge „binnen ${frist}“ ersetzt und der letzte Halbsatz entfällt.`
    for (const place of ['In Abs. 2 des § 5', 'Im Abs. 2 Z 3 und 4 des § 5', 'In Abs. 2 erster Satz des § 5']) {
      expect(changes(novelle(line(place)), novelle(line('In § 5 Abs. 2', 'drei Monaten')))).toEqual(['Z1→Z1 changed'])
      expect(changes(novelle(line(place)), novelle(line('In § 9 Abs. 2', 'drei Monaten')))).toEqual(['–→Z1 inserted', 'Z1→– removed'])
    }
  })

  it('does not take one swapped word for another in a different § (LGBl. Nr. 81/2025, § 24a and § 84)', () => {
    expect(changes(
      novelle('1. In § 24a Abs. 5 Z 3 wird das Wort „Hauptverband“ durch das Wort „Dachverband“ ersetzt.'),
      novelle('1. In § 84 Abs. 1 Z 10 wird das Wort „Verschwiegenheitspflicht“ durch das Wort „Geheimhaltungspflicht“ ersetzt.'),
    )).toEqual(['–→Z1 inserted', 'Z1→– removed'])
  })

  it('keeps two instructions apart whose places exclude each other', () => {
    expect(changes(
      novelle('1. In § 30 Abs. 5 wird die Zahl „4“ durch die Zahl „3“ und das Wort „Verschwiegenheitspflicht“ durch das Wort „Geheimhaltungspflicht“ ersetzt.'),
      novelle('1. In § 30 Abs. 3 wird die Wortfolge „Verpflichtung zur Verschwiegenheit“ durch das Wort „Geheimhaltungspflicht“ ersetzt.'),
    )).toEqual(['–→Z1 inserted', 'Z1→– removed'])
    expect(changes(novelle('1. § 13 Abs. 4 entfällt.'), novelle('1. § 14 entfällt.'))).toEqual(['–→Z1 inserted', 'Z1→– removed'])
  })

  it('finds an Absatz the draft appends in the sentence the law puts into the same § instead (LGBl. Nr. 83/2016, § 38)', () => {
    expect(changes(
      novelle('1. Dem § 38 wird folgender Abs. 5 angefügt:', '„(5) Zudem kann jede Gemeinderatspartei mit Zustimmung aller Mitglieder der Gemeinderatspartei einen Tagesordnungspunkt je Sitzung beantragen.“'),
      novelle('1. Dem § 38 Abs. 4 wird folgender Satz angefügt:', '„Zudem kann jede Gemeinderatspartei mit schriftlicher Zustimmung aller ihrer Mitglieder die Aufnahme eines Tagesordnungspunkts je Sitzung verlangen.“'),
    )).toEqual(['Z1→Z1 changed'])
  })

  it('holds a § of a new law against the one of its number where one text says more than the other', () => {
    // LGBl. Nr. 59/2025 § 5 and LGBl. Nr. 66/2015 § 2.
    expect(changes(['§ 5', 'Diese Verordnung tritt mit dem der Kundmachung folgenden Tag in Kraft.'],
      ['§ 5', '(1) Diese Verordnung tritt mit dem der Kundmachung folgenden Tag in Kraft.', '(2) Gleichzeitig tritt die Verordnung über die in die jeweiligen Tourismusverbände zu entsendenden Delegierten, LGBl. Nr. 12/2015, außer Kraft.'])).toEqual(['§5→§5 changed'])
    expect(changes(['§ 2', 'Der Tourismusverband Jennersdorf wird aufgelöst und die Verordnung der Burgenländischen Landesregierung vom 24. Juli 1992, LGBl. Nr. 79/1992, abgeändert, dass die Wortfolge „Jennersdorf“ entfällt.'],
      ['§ 2', 'Der Tourismusverband Jennersdorf wird aufgelöst.'])).toEqual(['§2→§2 changed'])
    // Another § put under the number says something else, and stays another (LGBl. Nr. 24/2017 § 146).
    expect(changes(['§ 5', 'Dieses Gesetz tritt am 1. Jänner 2017 in Kraft.'],
      ['§ 5', 'Wahlberechtigt zur Vornahme der Wahlen sind die in den Landesjagdtag entsendeten Delegierten.'])).toEqual(['–→§5 inserted', '§5→– removed'])
  })

  /** A Vorarlberg package: Artikel without a title, each amending one law. */
  const untitled = (...articles: string[][]) => landDraftUnits([page('Der Landtag hat beschlossen:', ...articles.flatMap((lines, i) =>
    [`Artikel ${['I', 'II', 'III', 'IV'][i]}`, 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', ...lines]))])!

  it('pairs untitled Artikel by what they say where one fell out and the later ones moved up (Vorarlberg 30112569, 26.12.2026)', () => {
    // The two neighbours address the same §§ by chance, so the numbers alone would hold them against each other.
    const texts = {
      a: ['1. Im § 3 Abs. 1 wird das Wort „Bescheid“ durch das Wort „Erkenntnis“ ersetzt.', '2. Der § 9 entfällt.'],
      b: ['1. Im § 3 Abs. 1 wird nach dem Wort „Gemeinde“ die Wortfolge „und das Land“ eingefügt.', '2. Der § 9 Abs. 5 entfällt.'],
      c: ['1. Im § 3 Abs. 1 wird das Wort „Akteneinsicht“ durch das Wort „Einsicht“ ersetzt.', '2. Im § 9 Abs. 2 wird das Wort „schriftlich“ durch die Wortfolge „in Textform“ ersetzt.'],
    }
    const units = diffLandDraft(untitled(texts.a, texts.b, texts.c), untitled(texts.a, texts.c))
    // The one dropped is gone; the one that moved up is held against itself, not against its neighbour.
    expect(units.map((u) => u.change)).toEqual(['unchanged', 'unchanged', 'removed', 'removed', 'unchanged', 'unchanged'])
    // Both stand under „Artikel II": the one dropped is no „dropped" Artikel of its own name, and is said all the same.
    expect(packageChanges(untitled(texts.a, texts.b, texts.c), untitled(texts.a, texts.c))).toEqual({ added: [], dropped: [], replaced: ['Artikel II'] })
  })

  it('pairs untitled Artikel by the Landesgesetzblatt their clauses cite, past a number that another law took (Salzburg 32573, 30.12.2026)', () => {
    const article = (n: string, law: string, ...instructions: string[]) => [`Artikel ${n}`, `Die ${law}, zuletzt geändert durch das Gesetz LGBl Nr 9/2020, wird geändert wie folgt:`, ...instructions]
    const law = (...lines: string[]) => landDraftUnits([page('Verordnung vom …, mit der Verordnungen geändert werden', 'Auf Grund des § 1 wird verordnet:', ...lines)])!
    const draft = law(...article('I', 'Nebengebührenverordnung, LGBl Nr 54/2016', '1. § 2 entfällt.'), ...article('II', 'Einreihungsverordnung, LGBl Nr 122/2015', '1. § 3 Abs 3 lautet:', '„(3) Alt.“', '2. Im § 38 wird angefügt:', '„(5) Alt.“'))
    const enacted = law(...article('I', 'Einreihungsverordnung - EinModV, LGBl Nr 122/2015', '1. § 3 Abs 3 lautet:', '„(3) Neu.“', '2. Im § 38 wird angefügt:', '„(9) Neu.“'),
      ...article('II', 'Zulagenverordnung 2022, LGBl Nr 109/2022', '1. Im IV. Teil der Anlage entfällt die Z 3.'), ...article('III', 'Nebengebührenverordnung, LGBl Nr 54/2016', '1. § 2 entfällt.'))
    expect(diffLandDraft(draft, enacted).map((u) => `${u.article} ${u.id} ${u.change}`)).toEqual(['Artikel I Z1 changed', 'Artikel I Z2 changed', 'Artikel II Z1 inserted', 'Artikel III Z1 unchanged'])
    expect(packageChanges(draft, enacted)).toMatchObject({ dropped: [] })
    // Two Artikel on one law: which of them is meant, the citation does not say.
    const twice = law(...article('I', 'Einreihungsverordnung, LGBl Nr 122/2015', '1. § 7 entfällt.'), ...article('II', 'Einreihungsverordnung, LGBl Nr 122/2015', '1. § 3 Abs 3 lautet:', '„(3) Alt.“', '2. Im § 38 wird angefügt:', '„(5) Alt.“'))
    expect(pairsByAmendedLaw(twice, enacted)).toEqual([])
  })

  it('names the one put in among untitled Artikel, under the number the next one left', () => {
    const [a, b, c, put] = ['Bescheid', 'Gemeinde', 'Akteneinsicht', 'Register'].map((word, i) => [`1. Im § ${i + 3} Abs. 1 entfällt das Wort „${word}“.`, `2. Im § ${i + 13} Abs. 2 wird nach dem Wort „${word}“ das Wort „schriftlich“ eingefügt.`])
    const draft = untitled(a!, b!, c!)
    const law = untitled(a!, put!, b!, c!)
    expect(diffLandDraft(draft, law).filter((u) => u.change !== 'unchanged').map((u) => [u.article, u.change])).toEqual([['Artikel II', 'inserted'], ['Artikel II', 'inserted']])
    expect(packageChanges(draft, law)).toEqual({ added: ['Artikel II'], dropped: [], replaced: [] })
    // The other way round the next one moves up to its number.
    expect(packageChanges(law, draft)).toEqual({ added: [], dropped: [], replaced: ['Artikel II'] })
  })

  it('leaves the numbers their pairs where a small Artikel\'s one instruction also stands in a large one', () => {
    const large = (last: string) => ['1. Der § 5 entfällt.', '2. Im § 6 wird das Wort „Bescheid“ durch das Wort „Erkenntnis“ ersetzt.', '3. Der § 7 Abs. 2 entfällt.',
      '4. Im § 8 wird das Wort „schriftlich“ durch die Wortfolge „in Textform“ ersetzt.', last]
    const units = diffLandDraft(
      untitled(['1. Der § 5 entfällt.'], large('5. Im § 9 wird die Zahl „30“ durch die Zahl „40“ ersetzt.')),
      untitled(['1. Der § 5 wird aufgehoben.'], large('5. Im § 9 wird die Zahl „30“ durch die Zahl „50“ ersetzt.')))
    expect(units.map((u) => [u.article, u.change])).toEqual([['Artikel I', 'changed'],
      ['Artikel II', 'unchanged'], ['Artikel II', 'unchanged'], ['Artikel II', 'unchanged'], ['Artikel II', 'unchanged'], ['Artikel II', 'changed']])
  })

  it('does not take an instruction\'s line for the law: „Der § 2 Abs. 1 lautet:" stands in any', () => {
    const units = diffLandDraft(
      untitled(['1. Der § 9 entfällt.'], ['1. Der § 2 Abs. 1 lautet:', '„(1) Die Gemeinde hat die Hunde zu erfassen.“']),
      untitled(['1. Der § 9 entfällt.'], ['1. Der § 2 Abs. 1 und 2 lautet:', '„(1) Die Gemeinde hat die Hunde zu erfassen. (2) Sie führt ein Verzeichnis.“'], ['1. Der § 2 Abs. 1 lautet:', '„(1) Der Campingplatz ist zu bewilligen.“']))
    expect(units.filter((u) => u.change === 'inserted').map((u) => u.article)).toEqual(['Artikel III'])
  })

  it('pairs „Artikel 1" of the PDF with „Artikel I" of the Landesgesetzblatt (Salzburg 32923)', () => {
    const arabic = landDraftUnits([page('Der Oö. Landtag hat beschlossen:', 'Artikel 1', 'Änderung des Oö. X-Gesetzes', 'Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:',
      '1. Im § 2 wird das Wort „zugleich Vorsitzende“ durch das Wort „Leiterin“ ersetzt.', '2. § 4 entfällt.')])!
    const units = diffLandDraft(arabic, lgblUnits(xml('1. Im § 2 wird das Wort "zugleich Vorsitzende" durch das Wort "Leiterin" ersetzt.', '2. § 4 entfällt.')))
    expect(units.map((u) => [u.id, u.change])).toEqual([['Z1', 'unchanged'], ['Z2', 'unchanged']])
  })

  it('pairs a draft of one law with the Artikel of the package that holds it word for word (Salzburg 33388)', () => {
    const single = landDraftUnits([page('Gesetz vom ........, mit dem das Oö. X-Gesetz geändert wird', 'Der Oö. Landtag hat beschlossen:',
      'Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. Im § 2 wird das Wort „zugleich Vorsitzende“ durch das Wort „Leiterin“ ersetzt.', '2. § 4 entfällt.')])!
    const kundmachung = lgblUnits(xml('1. Im § 2 wird das Wort "zugleich Vorsitzende" durch das Wort "Leiterin" ersetzt.', '2. § 4 entfällt.').replace('</abschnitt>',
      '<ueberschrift typ="art">Artikel II<br />Änderung des Oö. Y-Gesetzes</ueberschrift><absatz typ="promkleinlsatz">Das Oö. Y-Gesetz wird wie folgt geändert:</absatz><absatz typ="novao1">1. § 9 entfällt.</absatz></abschnitt>'))
    const units = diffLandDraft(single, kundmachung)
    expect(units.filter((u) => u.change === 'unchanged').map((u) => u.id)).toEqual(['Z1', 'Z2'])
    expect(packageChanges(single, kundmachung)).toEqual({ added: ['Artikel II Änderung des Oö. Y-Gesetzes'], dropped: [], replaced: [] })
  })

  // Kärnten 67907-2025-9, Steiermark's Wohnunterstützungsgesetz (21.11.2026):
  // the Landtag's name stands inside the clause, which went unread, and the
  // reader started at the title instead — so the law went unnamed.
  it('starts at Kärnten\'s and Steiermark\'s enacting clause, and names the law by its title above it', () => {
    for (const clause of ['Der Landtag von Kärnten hat beschlossen:', 'Der Landtag Steiermark hat beschlossen:']) {
      const units = landDraftUnits([page('Begutachtungsentwurf', 'Gesetz vom ………, mit dem das X-Gesetz geändert wird', clause,
        'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. § 20 Abs. 3 entfällt.')])!
      expect(units.map((u) => [u.article, u.id])).toEqual([['Gesetz vom ………, mit dem das X-Gesetz geändert wird', 'Z1']])
    }
  })

  // Niederösterreich (13.12.2026): the clause carries a blank date, and a
  // Verordnung's ends in „…, verordnet:" without „wird" — none of its ten
  // cached drafts had a law text.
  it('starts at Niederösterreich\'s dated clause and at its Verordnungen\' „…, verordnet:"', () => {
    for (const clause of ['Der Landtag von Niederösterreich hat am ……………………………… beschlossen:', 'Der Landtag von Niederösterreich hat am ...................................... beschlossen:']) {
      const blocks = lawBlocksFromPdfPages([page('Stand: Begutachtung', clause, 'Änderung des NÖ X-Gesetzes', 'Das NÖ X-Gesetz, LGBl. 6401, wird wie folgt geändert:', '1. § 1 entfällt.')])
      expect(blocks).not.toBeNull()
    }
    for (const last of ['BGBl. I Nr. 181/2023, verordnet:', 'Abs. 3 NÖ Landschaftsabgabegesetzes 2007, LGBl. 3630 in der Fassung LGBl. Nr. 81/2022 verordnet:']) {
      const units = landDraftUnits([page('Die Landeshauptfrau von Niederösterreich hat am …………… aufgrund der', last, 'Änderung der NÖ X-Verordnung', 'Die NÖ X-Verordnung, LGBl. Nr. 75/2016, wird wie folgt geändert:', '1. § 1 entfällt.')])!
      expect(units.map((u) => u.id)).toEqual(['Z1'])
    }
    // A clause's word inside the text is none: the line must end in it.
    expect(lawBlocksFromPdfPages([page('Die Behörde hat verordnet: das Folgende', '1. § 1 entfällt.')])).toBeNull()
    // A dated decision in prose, wrapped at its verb, is none: the dated clause ends in its colon.
    expect(lawBlocksFromPdfPages([page('Der Landtag hat am 5. Mai 2024 beschlossen', 'die Landesregierung aufzufordern, das Folgende zu prüfen.', '1. § 1 entfällt.')])).toBeNull()
  })

  // NÖ's tenth (13.12.2026, the Totenbeschau-Vergütungsverordnung): the PDF
  // wraps the clause before its last word. Read across the break by the same
  // rule, after a comma, a digit or „wird" (26.12.2026: eight Verordnungen of
  // Burgenland and four of Salzburg had no text for it).
  it('reads „verordnet:" wrapped onto its own line after a comma, a digit or „wird", and not after a sentence', () => {
    const wrapped = (before: string) => lawBlocksFromPdfPages([page('Die NÖ Landesregierung hat am ............ aufgrund des § 8 Abs. 2 des', before, 'verordnet:', 'NÖ X-Verordnung', '§ 1', 'Die Vergütung beträgt 158 Euro.')])
    expect(wrapped('NÖ Bestattungsgesetzes 2007, LGBl. 9480 in der Fassung LGBl. Nr. 104/2025,')).not.toBeNull()
    expect(wrapped('NÖ Bestattungsgesetzes 2007, LGBl. 9480 in der Fassung LGBl. Nr. 104/2025')).not.toBeNull()
    expect(wrapped('Auf Grund des § 2 Abs 3 des Landes-Sonderpensionengesetzes, LGBl Nr 63/2016, wird')).not.toBeNull()
    expect(wrapped('Die Behörde hat Folgendes')).toBeNull()
  })

  // Salzburg 33358 (19.11.2026): no „Artikel I" in the draft, and its new
  // texts differ from the Kundmachung in what the Kundmachung fills in. By
  // whole text they matched none, and stood as removed and inserted.
  it('pairs an unnamed Artikel by its instruction lines where the quoted texts differ in what the Kundmachung fills in', () => {
    const draftUnits = landDraftUnits([page('Verordnung der Landesregierung vom ……, mit der die X-Verordnung und die Y-Verordnung geändert werden', 'wird verordnet:',
      'Die X-Verordnung, LGBl Nr 1/2020, wird geändert wie folgt:', '1. Im § 2 wird die Zeile „Wolf 1.1. – 31.12.“ angefügt.', '2. Im § 3 wird angefügt:', '„(10) § 2 in der Fassung LGBl Nr …/2025 tritt in Kraft.“',
      'Artikel II', 'Die Y-Verordnung, LGBl Nr 2/2020, wird geändert wie folgt:', 'Im § 6 wird angefügt:', '„(22) Neu.“')])!
    const kundmachung = lgblUnits(xml('1. Im § 2 wird die Zeile "Wolf 1.1. - 31.12." angefügt.', '2. Im § 3 wird angefügt: "(10) § 2 in der Fassung LGBl Nr 126/2025 tritt in Kraft."').replace('</abschnitt>',
      '<ueberschrift typ="g1">Artikel II</ueberschrift><absatz typ="promkleinlsatz">Die Y-Verordnung, LGBl Nr 2/2020, wird geändert wie folgt:</absatz><absatz typ="novao1">Im § 6 wird angefügt: "(22) Neu."</absatz></abschnitt>'))
    const units = diffLandDraft(draftUnits, kundmachung)
    expect(units.filter((u) => u.change === 'inserted' || u.change === 'removed')).toEqual([])
    expect(units.map((u) => u.id)).toEqual(['Z1', 'Z2', 'Z1'])
  })

  it('reads a § whose one sentence was taken for its title, and stops at the Erläuterungen (Salzburg 33878)', () => {
    const units = landDraftUnits([page('Gesetz vom ........, mit dem das X-Gesetz 1998 aufgehoben wird', 'Der Salzburger Landtag hat beschlossen:',
      '§ 1', 'Das X-Gesetz 1998, LGBl Nr 47, wird mit Wirkung ab 1. Jänner 2027', 'aufgehoben.',
      '§ 2', 'Bis zum 31. Dezember 2026 gewährte Befrei-', 'ungen bleiben unberührt.'), page('Erläuterungen', '1. Allgemeines', 'Die Befreiung entfällt.')])!
    expect(units.map((u) => [u.id, u.text])).toEqual([
      ['§1', 'Das X-Gesetz 1998, LGBl Nr 47, wird mit Wirkung ab 1. Jänner 2027 aufgehoben.'],
      ['§2', 'Bis zum 31. Dezember 2026 gewährte Befreiungen bleiben unberührt.'],
    ])
  })

  it('does not name an Artikel after its „(Verfassungsbestimmung)" (LGBl. Nr. 76/2025)', () => {
    const units = lgblUnits('<abschnitt><ueberschrift typ="g1">Artikel 1</ueberschrift><ueberschrift typ="para">(Verfassungsbestimmung)</ueberschrift>' +
      '<absatz typ="promkleinlsatz">Das L-VG wird geändert wie folgt:</absatz><absatz typ="novao1">1. Art 28 entfällt.</absatz>' +
      '<ueberschrift typ="g1">Artikel 4</ueberschrift><ueberschrift typ="para">(Verfassungsbestimmung)</ueberschrift>' +
      '<absatz typ="promkleinlsatz">Das Stadtrecht wird geändert wie folgt:</absatz><absatz typ="novao1">1. § 4 entfällt.</absatz></abschnitt>')
    expect([...new Set(units.map((u) => u.article))]).toEqual(['Artikel 1', 'Artikel 4'])
  })

  it('pairs the Artikel by title, and names a law the Landtag added', () => {
    const kundmachung = lgblUnits(xml('1. Im § 2 wird das Wort "zugleich Vorsitzende" durch das Wort "Leiterin" ersetzt.').replace('</abschnitt>',
      '<ueberschrift typ="art">Artikel II<br />Änderung des Oö. Y-Gesetzes</ueberschrift><absatz typ="promkleinlsatz">Das Oö. Y-Gesetz wird wie folgt geändert:</absatz><absatz typ="novao1">1. § 9 entfällt.</absatz></abschnitt>'))
    expect(packageChanges(landDraftUnits(draft)!, kundmachung).added).toEqual(['Artikel II Änderung des Oö. Y-Gesetzes'])
  })

  it('joins Salzburg\'s sub-instructions of any depth and form to their instruction, on the Landesgesetzblatt\'s side as on the PDF\'s (32075, 19.11.2026)', () => {
    const lines = ['1. Im § 2 wird das Wort „alt“ durch das Wort „neu“ ersetzt.', '2. Im § 18 werden folgende Änderungen vorgenommen:', '2.1. Im Abs 1 werden geändert:',
      '2.1.1. In der Z 6 wird nach dem Wort „bereitstellt“ die Wortfolge „oder verwendet“ eingefügt.', '2.1a. Im Abs 2 wird die Z 16a angefügt.', '2.2 Abs 3 entfällt.',
      '3. Im § 77c werden folgende Änderungen vorgenommen:', '3.1.Nach Abs 1 wird eingefügt: „(1a) Text.“', '4. § 4 entfällt.']
    const lgbl = `<?xml version="1.0" encoding="utf-8"?><risdok xmlns="http://www.bka.gv.at"><nutzdaten><abschnitt>
      <absatz typ="promkleinlsatz">Der Salzburger Landtag hat beschlossen:</absatz>
      <ueberschrift typ="art" halign="c">Artikel I<br />Änderung des Salzburger X-Gesetzes</ueberschrift>
      <absatz typ="promkleinlsatz">Das Salzburger X-Gesetz, LGBl Nr 1/2020, wird geändert wie folgt:</absatz>
      ${lines.map((l) => `<absatz typ="${/^\d+\.\s/.test(l) ? 'novao1' : 'novao2'}">${l}</absatz>`).join('')}</abschnitt></nutzdaten></risdok>`
    const pdf = [page('Der Salzburger Landtag hat beschlossen:', 'Artikel I', 'Änderung des Salzburger X-Gesetzes', 'Das Salzburger X-Gesetz, LGBl Nr 1/2020, wird geändert wie folgt:', ...lines)]
    const kundmachung = lgblUnits(lgbl)
    expect(kundmachung.map((u) => u.id)).toEqual(['Z1', 'Z2', 'Z3', 'Z4'])
    // The instruction's own line stays, also where it is short.
    expect(kundmachung[2]!.text).toMatch(/^Im § 77c werden folgende Änderungen vorgenommen: 3\.1\.Nach Abs 1/)
    expect(diffLandDraft(landDraftUnits(pdf)!, kundmachung).map((u) => `${u.id} ${u.change}`)).toEqual(['Z1 unchanged', 'Z2 unchanged', 'Z3 unchanged', 'Z4 unchanged'])
  })

  it('keeps an instruction whose address opens with an ordinal division its own: „2. 3.Teil Z 16 lautet:" is no sub-instruction of 1 (review, 19.11.2026)', () => {
    const lgbl = `<risdok><nutzdaten><abschnitt><absatz typ="promkleinlsatz">Das Salzburger X-Gesetz, LGBl Nr 1/2020, wird geändert wie folgt:</absatz>
      <absatz typ="novao1">1. Im § 2 wird das Wort „alt“ durch das Wort „neu“ ersetzt.</absatz><absatz typ="novao1">2. 3.Teil Z 16 lautet:</absatz>
      <absatz typ="abs">„16. die Behörde;“</absatz><absatz typ="novao1">3. 2. Abschnitt entfällt.</absatz><absatz typ="novao1">4. § 4 entfällt.</absatz></abschnitt></nutzdaten></risdok>`
    expect(lgblUnits(lgbl).map((u) => u.id)).toEqual(['Z1', 'Z2', 'Z3', 'Z4'])
    const pdf = [page('Der Salzburger Landtag hat beschlossen:', 'Artikel I', 'Änderung des Salzburger X-Gesetzes', 'Das Salzburger X-Gesetz, LGBl Nr 1/2020, wird geändert wie folgt:',
      '1. Im § 2 wird das Wort „alt“ durch das Wort „neu“ ersetzt.', '2. 3.Teil Z 16 lautet:', '„16. die Behörde;“', '3. 2. Abschnitt entfällt.', '4. § 4 entfällt.')]
    expect(landDraftUnits(pdf)!.map((u) => u.id)).toEqual(['Z1', 'Z2', 'Z3', 'Z4'])
  })

  it('splits a package at Salzburg\'s Artikel, typed `g1`, so a new law in Artikel I keeps its §§', () => {
    // LGBl. Nr. 95/2022: unsplit, the instructions of Artikel II made the
    // whole document a Novelle, and the 73 §§ of the new law read as two units.
    const units = lgblUnits('<abschnitt><ueberschrift typ="g1">Artikel I</ueberschrift><ueberschrift typ="para">§ 1</ueberschrift><absatz typ="abs">(1) Erstens.</absatz>' +
      '<ueberschrift typ="para">§ 2</ueberschrift><absatz typ="abs">(1) Zweitens.</absatz>' +
      '<ueberschrift typ="g1">Artikel II</ueberschrift><absatz typ="promkleinlsatz">Das Y-Gesetz wird wie folgt geändert:</absatz><absatz typ="novao1">1. § 9 entfällt.</absatz></abschnitt>')
    expect(units.map((u) => u.id)).toEqual(['§1', '§2', 'Z1'])
  })

  it('pairs a reworded instruction at the same place as changed, and not two places of one §', () => {
    const draftAt = (...instructions: string[]) => landDraftUnits([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Änderung des Oö. X-Gesetzes',
      'Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', ...instructions)])!
    // 16101: the same Z 3a, worded anew.
    const same = diffLandDraft(
      draftAt('1. Im § 1 Abs. 2 wird folgende Z 3a eingefügt:', '„3a. Eltern dazu befähigen, ihren Kindern die bestmöglichen Chancen im Leben zu ermöglichen;“'),
      lgblUnits(xml('1. Im § 1 Abs. 2 wird nach Z 3 folgende Z 3a eingefügt: "3a. Eltern darin unterstützen, ihren Kindern die bestmöglichen Chancen für die Entwicklung zu ermöglichen;"')),
    )
    expect(same.map((u) => u.change)).toEqual(['changed'])
    // Too different for the engine's own pairing, close enough for the
    // address pass: paired at the same place, kept apart at Z 1 and Z 2.
    const before = '„1. die Gemeinde, in der der Hund überwiegend gehalten wird, sofern die Halterin dort wohnt;“'
    const after = 'die Bezirksverwaltungsbehörde, in deren Sprengel der Hund gehalten wird, sofern keine Gemeinde zuständig ist;"'
    const at = (z: string) => diffLandDraft(draftAt('1. § 22 Abs. 5 Z 1 lautet:', before), lgblUnits(xml(`1. § 22 Abs. 5 Z ${z} lautet: "${z}. ${after}`)))
    expect(at('1').map((u) => u.change)).toEqual(['changed'])
    expect(at('2').map((u) => u.change).sort()).toEqual(['inserted', 'removed'])
  })

  it('marks the changed words of a long instruction past the word diff\'s ceiling, as the Bund\'s comparison does (21.11.2026)', () => {
    // Two changes 1,800 words apart: the part left between them exceeds the
    // matrix's ceiling, where the words came out unmarked and the page said
    // „Texte dieser Länge vergleicht der Monitor nicht Wort für Wort"
    // (Kärnten 20258 Z 4, Oberösterreich 16110 § 2, Salzburg 32001 Z 7).
    const body = Array.from({ length: 1_800 }, (_, k) => `Wort${k}`).join(' ')
    const units = diffLandDraft(
      lgblUnits(xml(`1. § 4 lautet: "§ 4 (1) Die Behörde ${body} binnen 14 Tagen."`)),
      lgblUnits(xml(`1. § 4 lautet: "§ 4 (1) Das Amt ${body} binnen 15 Tagen."`)),
    )
    expect(units.map((u) => u.change)).toEqual(['changed'])
    expect(units[0]!.segments?.filter((s) => s.type !== 'equal').map((s) => `${s.type === 'inserted' ? '+' : '-'}${s.text}`)).toEqual(['-Die Behörde', '+Das Amt', '-14', '+15'])
  })
})

describe('what the Land files as the draft (26.10.2026)', () => {
  const read = (...pages: string[]) => notADraft({ units: landDraftUnits(pages), text: pages.join('\n') })
  const DRAFT = ['Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', '1. § 2 lautet:', '„§ 2', '(1) Text.“']

  // Salzburg 23088 files the Gemeindeverband's Stellungnahme as its „Entwurf".
  it('is none where it reads as a letter and prints no law text', () => {
    expect(read(page('Betrifft: Zahl: Datum:', 'Stellungnahme zu Do. Zl. 20031-VERF/107/192-2020', 'Sehr geehrte Damen und Herren!',
      'Bezugnehmend auf die oben bezeichneten Gesetzesentwürfe wird festgehalten, dass die genannten Änderungen positiv gesehen werden.', 'Mit freundlichen Grüßen'))).toBe(true)
  })

  // 18099 and 18140 file their Textgegenüberstellung so.
  it('is none where it opens as a Textgegenüberstellung', () => {
    expect(read(page('1 von 11', 'Textgegenüberstellung – Haushaltsrechts- und Verwaltungsabgabenreformgesetz 2018', 'Geltende Fassung Vorgeschlagene Fassung', '§ 5 Alter Text. § 5 Neuer Text.'))).toBe(true)
  })

  it('is one where it prints law text the reader does not divide, or sends a draft out with a letter', () => {
    expect(read(page('E n t w u r f', 'Gesetz vom …, mit dem das Gebrauchsabgabegesetz erlassen wird', '§ 1 Die Abgabe beträgt fünf Euro.'))).toBe(false)
    expect(read(page('Sehr geehrte Damen und Herren!', 'Wir ersuchen um Stellungnahme zum folgenden Entwurf.', 'Mit freundlichen Grüßen'), page(...DRAFT))).toBe(false)
    // A scan without a text layer says nothing either way.
    expect(read('')).toBe(false)
  })
})

describe('draftDocument', () => {
  it('reads a law on Anlagen as the draft where nothing else may be it (Steiermark, 29.12.2026)', () => {
    const titled = (...titles: string[]) => draftCandidates(titles.map((title) => ({ title, url: `https://example.org/${title}` }))).map((d) => d.title)
    expect(titled('Hebeanlagengesetz, Entwurf', 'Vorblatt und Erläuterungen', 'Versendschreiben')).toEqual(['Hebeanlagengesetz, Entwurf'])
    expect(titled('Versendeschreiben', 'IPPC-Anlagen-Gesetz, Entwurf', 'Textgegenüberstellung')).toEqual(['IPPC-Anlagen-Gesetz, Entwurf'])
    // An Anlage stays one, and beside another candidate nothing moves (Tirol files four Verordnungen in one entry).
    expect(titled('Ehrenzeichengesetz Novelle 2023 - Anlage 1', 'Anlagen 1-3', 'Bekanntmachung')).toEqual([])
    expect(titled('Tiroler Aufzugs- und Hebeanlagenverordnung', 'Bauunterlagenverordnung')).toEqual(['Bauunterlagenverordnung'])
  })

  // Kärnten v1065 and v1369: the letter that sends the Verordnung out stood in for it.
  it('passes over the Land\'s letter that sends the draft out', () => {
    expect(draftDocument([{ title: 'Anschreiben', url: 'a' }, { title: 'Verordnung', url: 'b' }, { title: 'Erläuterungen', url: 'c' }])?.title).toBe('Verordnung')
    expect(draftDocument([{ title: 'Begutachtung - Akt', url: 'a' }, { title: 'Begutachtung VOText', url: 'b' }])?.title).toBe('Begutachtung VOText')
  })

  // What a title says decides before a file is opened (05.12.2026,
  // docs/decisions/legal.md): a letter is no candidate, so `draftByContent`
  // never downloads it. Kärnten's „Begleitschreiben", Tirol's
  // „Begutachtungsschreiben extern" (`tirolVoOf` keeps it among the documents).
  it('takes no covering letter for a candidate, by any of the words the Länder title one with', () => {
    const letters = ['Anschreiben', 'Begleitschreiben', 'Begleitschreiben zur Verordnung', 'Versendeschreiben', 'Begutachtungsschreiben extern']
    const docs = [...letters, 'Verordnungsentwurf', 'Antwortschreiben-Verordnung', 'Rundschreiben'].map((title, i) => ({ title, url: `https://example.org/${i}` }))
    expect(draftCandidates(docs).map((d) => d.title)).toEqual(['Verordnungsentwurf', 'Antwortschreiben-Verordnung', 'Rundschreiben'])
  })
})

describe('draftByContent — the draft among several, by what it holds (14.11.2026)', () => {
  // Tirol t-v8bd158450… (Sillian, 19.10.2026): the covering letter carries
  // the draft's name, the Verordnung an abbreviation. The texts as the PDFs
  // give them, the letter shortened and the signature left out.
  const LETTER = page('Geschäftszahl – beim Antworten bitte angeben', 'RoBau-2-728/9/69-2026', 'Innsbruck, 19.10.2026',
    'Entwurf einer Verordnung der Landesregierung, mit der eine längere Frist für die zweite Fortschreibung des örtlichen Raumordnungskonzeptes der Marktgemeinde Sillian festgelegt wird; Begutachtung',
    'Sehr geehrte Damen und Herren!', 'Es wird ersucht, zum angeschlossenen Entwurf bis 16. November 2026 eine Stellungnahme abzugeben.', 'Mit freundlichen Grüßen')
  const VERORDNUNG = page('E n t w u r f', 'Verordnung der Landesregierung vom ………………, mit der eine längere Frist für die',
    'zweite Fortschreibung des örtlichen Raumordnungskonzeptes der Marktgemeinde Sillian', 'festgelegt wird',
    'Aufgrund des § 31d Abs. 1 des Tiroler Raumordnungsgesetzes 2022, LGBl. Nr. 43/2022, zuletzt', 'geändert durch das Gesetz LGBl. Nr. 51/2026, wird verordnet:',
    '§ 1', 'Fortschreibung, Fristen', '(1) Die Frist für die zweite Fortschreibung des örtlichen Raumordnungskonzeptes der Marktgemeinde', 'Sillian wird mit 13 Jahren festgelegt.',
    '§ 2', 'Inkrafttreten', 'Diese Verordnung tritt mit dem Ablauf des Tages der Kundmachung in Kraft.')
  const EB = page('1 von 2', 'Erläuternde Bemerkungen', 'zum Entwurf einer Verordnung der Landesregierung, mit der eine längere Frist für die zweite Fortschreibung festgelegt wird', 'Zu § 1:', 'Die Frist wird verlängert.')
  const docs = [
    { title: 'Entwurf einer Verordnung der Landesregierung, mit der eine längere Frist für die zweite Fortschreibung des örtlichen Raumordnungskonzeptes der Marktgemeinde Sillian festgelegt wird; Begutachtung', url: 'https://dokumente.tirol.gv.at/get/brief' },
    { title: 'FS ÖRK FV Sillian VO Begutachtung', url: 'https://dokumente.tirol.gv.at/get/vo' },
    { title: 'FS ÖRK FV Sillian EB Begutachtung', url: 'https://dokumente.tirol.gv.at/get/eb' },
  ]
  const texts: Record<string, string> = { brief: LETTER, vo: VERORDNUNG, eb: EB }
  const asked: string[] = []
  const pagesOf = async (url: string) => {
    asked.push(url)
    return [texts[url.split('/').at(-1)!]!]
  }

  it('takes the document with law text in it, not the letter titled as the draft', async () => {
    expect((await draftByContent(docs, pagesOf))?.doc.title).toBe('FS ÖRK FV Sillian VO Begutachtung')
    const read = await draftSource(docs, 'Land Tirol', pagesOf)!.read()
    expect(read.units?.map((u) => u.id)).toEqual(['§1', '§2'])
    expect(read.document?.label).toBe('FS ÖRK FV Sillian VO Begutachtung')
  })

  it('reads no further than the first with law text, and keeps the first where none holds any', async () => {
    asked.length = 0
    await draftByContent([docs[1]!, docs[0]!], pagesOf)
    expect(asked).toEqual(['https://dokumente.tirol.gv.at/get/vo'])
    expect((await draftByContent([docs[0]!, docs[2]!], pagesOf))?.doc.title).toBe(docs[0]!.title)
  })

  it('fails where a candidate it has to read fails — a document not read is not one without law text', async () => {
    const failing = async (url: string) => (url.endsWith('/vo') ? Promise.reject(new Error('503')) : pagesOf(url))
    await expect(draftByContent(docs, failing)).rejects.toThrow('503')
  })
})

// Tirol 2026-576 (20.11.2026): the Entwurf's text layer is Mac Roman, too
// short for the repair, and read no unit; the choice went on to „Leicht
// Lesen" and then to the „Regierungsvorlage" listed in the same record —
// Entwurf → Regierungsvorlage would have held the Vorlage against itself.
// Kärnten lists its Vorlage in the draft's record the same way.
describe('the draft is never read from another station\'s document', () => {
  const ENTWURF_576 = '1 von 1\nVD-1590/1/33-2026 Fassung vom 24. August 2026\nE n t w u r f\nGesetz vom …………, mit dem der Tiroler Landeswohnbaufonds aufgelˆst und das Gesetz\n¸ber die Errichtung eines Tiroler Landeswohnbaufonds aufgehoben werden\nDer Landtag hat beschlossen:\nß 1\nAuflˆsung\n(1) Der mit dem Gesetz ¸ber die Errichtung eines Tiroler Landeswohnbaufonds, LGBl. Nr. 27/1951,\nzuletzt ge‰ndert durch das Gesetz LGBl. Nr. 50/1970, errichtete Tiroler Landeswohnbaufonds wird mit\ndem Ablauf des 30. Dezember 2026 aufgelˆst.\n(2) Das Land Tirol tritt mit 31. Dezember 2026 in das Vermˆgen, die Forderungen und die\nVerbindlichkeiten dieses Fonds ein.\nß 2\nAufhebung\nDas Gesetz ¸ber die Errichtung eines Tiroler Landeswohnbaufonds, LGBl. Nr. 27/1951, zuletzt\nge‰ndert durch das Gesetz LGBl. Nr. 50/1970, wird aufgehoben.\nß 3\nInkrafttreten\n(1) Dieses Gesetz tritt mit dem Ablauf des Tages der Kundmachung in Kraft, soweit im Abs. 2 nichts\nanderes bestimmt ist.\n(2) ß 2 tritt mit 31. Dezember 2026 in Kraft.'
  const VORLAGE = page('Gesetz vom …, mit dem der Tiroler Landeswohnbaufonds aufgelöst wird', 'Der Landtag hat beschlossen:', '§ 1', 'Auflösung', '(1) Der Fonds wird aufgelöst.', '§ 2', 'Inkrafttreten', 'Dieses Gesetz tritt in Kraft.')
  const record = (n: string) => `https://lte.tirol.gv.at/public/ggs/risLink.xhtml?gn=576&gj=2026#dok=${n}`
  const docs = [
    { title: 'Entwurf', url: record('Begutachtungsentwurf') },
    { title: 'Erläuterungen', url: record('Begutachtungsentwurf%2FErl%C3%A4uternde%20Bemerkungen') },
    { title: 'Leicht Lesen', url: record('Begutachtungsentwurf%2FLeicht%20Lesen') },
    { title: 'Regierungsvorlage', url: record('Regierungsvorlage') },
    { title: 'Regierungsvorlage, Erläuterungen', url: record('Regierungsvorlage%2FErl%C3%A4uternde%20Bemerkungen') },
  ]

  it('admits neither the Vorlage nor the easy-language version as a candidate', () => {
    expect(draftCandidates(docs).map((d) => d.title)).toEqual(['Entwurf'])
    expect(draftCandidates([{ title: 'Entwurf', url: 'a' }, { title: 'Erläuterungen', url: 'b' }, { title: 'Regierungsvorlage', url: 'c' }]).map((d) => d.title)).toEqual(['Entwurf'])
  })

  it('reads the Entwurf where it holds no unit, and never the Vorlage in its place', async () => {
    const pagesOf = async (url: string) => [url.endsWith('#dok=Regierungsvorlage') ? VORLAGE : url.endsWith('#dok=Begutachtungsentwurf') ? '1 von 1\nE n t w u r f\nGesetz vom …' : 'Leicht Lesen']
    const read = await draftSource(docs, 'Land Tirol', pagesOf)!.read()
    expect(read.document).toBeUndefined()
    expect(read.units ?? []).toEqual([])
  })

  it('repairs a short text layer read as Mac Roman in which not one sign reads right', () => {
    const [repaired] = repairMacRoman([ENTWURF_576])
    expect(repaired).toContain('§ 1\nAuflösung')
    expect(repaired).toContain('über die Errichtung')
    expect(landDraftUnits([repaired!])?.map((u) => u.id)).toEqual(['§1', '§2', '§3'])
  })
})

// Tirol's Informationsregister lists a reply mail beside a Verordnungsentwurf
// (b2f33043…, read 23.11.2026): a mail is never opened to find the draft
// (05.12.2026, docs/decisions/legal.md).
describe('a reply or forwarded mail is never a candidate', () => {
  const doc = (title: string) => ({ title, url: `https://dokumente.tirol.gv.at/get/${encodeURIComponent(title)}` })
  const AW = 'AW: LW-LR-13/6/12-2026 - Verordnung der Landesregierung mit der die Verordnung über den Inhalt und die Form der nach dem Tiroler Grundverkehrsgesetz 1996 auszustellenden Bestätigungen und zu erbringenden Nachweisen geändert wird; Begutachtungsverfahren'

  it('drops every mark, case-insensitively, with or without a space before the colon', () => {
    const marks = [AW, 'WG: Begutachtung', 'RE: Entwurf', 'FW: Verordnung', 'Fwd: Entwurf einer Verordnung', 'Antwort: Begutachtung', 'aw : Entwurf', ' Wg:Entwurf']
    expect(draftCandidates([doc('Entwurf Verordnung der Landesregierung'), ...marks.map(doc)]).map((d) => d.title)).toEqual(['Entwurf Verordnung der Landesregierung'])
    for (const title of marks) expect(isMailTitle(title), title).toBe(true)
  })

  it('leaves a law whose title merely starts with those letters', () => {
    const laws = ['AWG-Novelle 2026', 'Reform der Tiroler Bauordnung', 'WG-Sanierungsverordnung', 'Fwd-Test', 'Antwortschreiben-Verordnung', 'Dokument']
    expect(draftCandidates(laws.map(doc)).map((d) => d.title)).toEqual(laws)
  })

  it('never takes a mail for the Erläuterungen either', () => {
    expect(draftExplanationsDocument([doc('AW: Erläuterungen zur Verordnung'), doc('Erläuternde Bemerkungen')])?.title).toBe('Erläuternde Bemerkungen')
    expect(draftExplanationsDocument([doc('AW: Erläuterungen zur Verordnung')])).toBeNull()
  })
})

// Tirol 575/2026 and 722/2026 (21.11.2026): the address of an instruction
// set in a misread font beside a quote set in a sound one.
describe('repairMacRoman — a „§" read as „ß"', () => {
  it('turns „ß" before a number back into „§" in a line the repair leaves alone for a real „§" beside it', () => {
    expect(repairMacRoman(['15. Im ß 16b Abs. 1 wird das Zitat „§ 2 Abs. 2a,“ aufgehoben.'])).toEqual(['15. Im § 16b Abs. 1 wird das Zitat „§ 2 Abs. 2a,“ aufgehoben.'])
    expect(repairMacRoman(['13. Im ß 22 Abs. 3 lit. b wird das Wort „ordnungsgemäßen“ durch das Wort „bestimmungsgemäßen“'])[0]).toBe('13. Im § 22 Abs. 3 lit. b wird das Wort „ordnungsgemäßen“ durch das Wort „bestimmungsgemäßen“')
  })

  it('leaves a „ß" inside a word alone, also before a number', () => {
    expect(repairMacRoman(['Das Maß 3 gilt; die Straße 12 ist gesperrt.'])).toEqual(['Das Maß 3 gilt; die Straße 12 ist gesperrt.'])
  })
})

// Tirol 575/2026 (21.11.2026): a draft set in a misread font and sound ones,
// often within a line, as pdf.js gives the runs unnormalised (`fontName`
// as pdf.js names them); and the page's footer with a Geschäftszahl of
// three parts. Runs of the draft.
describe('repairMisreadFonts — a misread font repaired run by run', () => {
  const run = (fontName: string, str: string): TextRun => ({ str, fontName })
  const texts = (pages: TextRun[][]) => pages.map((page) => page.map((r) => r.str))

  it('repairs every run of the misread font, „ﬂ" for „ß" too, and leaves the quotes of the sound fonts alone', () => {
    const pages = [[
      run('g_d0_f1', '2. Im ß 106 Abs. 6 werden der erste Satz aufgehoben und im bisherigen zweiten Satz das Wort '),
      run('g_d0_f4', '„Sie“'),
      run('g_d0_f1', 'c) die ‹berwachung der bestimmungsgem‰ﬂen Verwendung der Zusch¸sse'),
      run('g_d0_f1', 'Grundst¸cksver‰uﬂerungen'),
      run('g_d0_f5', '„(2) Die Beschlussfassung über den Rechnungsabschluss und '),
      run('g_d0_f1', '¸ber den T‰tigkeitsbericht hat zeitlich'),
      run('g_d0_f4', 'das Wort „umfaßt“ – BGBl. I Nr. 98/2025 …'),
    ]]
    expect(texts(repairMisreadFonts(pages))).toEqual([[
      '2. Im § 106 Abs. 6 werden der erste Satz aufgehoben und im bisherigen zweiten Satz das Wort ',
      '„Sie“',
      'c) die Überwachung der bestimmungsgemäßen Verwendung der Zuschüsse',
      'Grundstücksveräußerungen',
      '„(2) Die Beschlussfassung über den Rechnungsabschluss und ',
      'über den Tätigkeitsbericht hat zeitlich',
      'das Wort „umfaßt“ – BGBl. I Nr. 98/2025 …',
    ]])
  })

  it('leaves a font alone that sets a real umlaut or „§" beside a sign, and a per mille sign after a number', () => {
    const pages = [[
      run('g_d1_f5', 'Rohstoﬀvorkommen, Oberﬂächenwasser'),
      run('g_d2_f1', 'qualitativer Hinsicht¸ bei der Personalbeschaffung gemäß § 3'),
      run('g_d3_f5', 'A 3,58 ‰ 3,78 ‰ 3,98 ‰'),
    ]]
    expect(texts(repairMisreadFonts(pages))).toEqual(texts(pages))
  })

  it('drops the footer with a Geschäftszahl of three parts', () => {
    const pages = [
      page('Der Landtag hat beschlossen:', 'Artikel I', 'Das Gesetz wird wie folgt geändert:', '1. Im § 3 wird das Wort „alt“ durch das Wort „neu“ ersetzt.', 'VD-1590/1/33-2026 Fassung vom 24. August 2026'),
      page('2. § 4 entfällt.', 'VD-173/2-2026 Fassung vom 9. März 2026'),
    ]
    expect(landDraftUnits(pages)!.map((u) => u.text)).toEqual(['Im § 3 wird das Wort „alt“ durch das Wort „neu“ ersetzt.', '§ 4 entfällt.'])
  })
})

// sbg-31605, Salzburg's Glücksspielgesetz (19.11.2026): both the PDFs and
// the Landesgesetzblatt's RIS XML lost the „§" of § 36, and § 38's title
// runs over two lines. Every one read as a change of the § before.
describe('a § whose sign is lost, and a title over two lines', () => {
  const law = (...lines: string[]) => [page('Der Salzburger Landtag hat beschlossen:', ...lines)]
  const ids = (pages: string[]) => landDraftUnits(pages)!.map((u) => u.id)
  const headings = (pages: string[]) => lawBlocksFromPdfPages(pages)!.filter((b) => b.kind === 'para_head').map((b) => b.text)

  it('reads a bare number as the next § where a title stands above it and „(1)" opens below', () => {
    const pages = law('Werbung', '§ 35', '(1) Werbung ist maßvoll.', 'Spielgeheimnis', '36', '(1) Alle Organe haben Verschwiegenheit zu bewahren.')
    expect(ids(pages)).toEqual(['§35', '§36'])
    expect(headings(pages)).toEqual(['Werbung', 'Spielgeheimnis'])
    // Not the next number, or no „(1)" below it: a value, as before.
    expect(ids(law('Werbung', '§ 35', '(1) Werbung ist maßvoll.', 'Höchstbetrag', '37', '(1) Alle Organe.'))).toEqual(['§35'])
    expect(ids(law('Werbung', '§ 35', '(1) Der Betrag beträgt in Euro', '36', 'für jedes Jahr.'))).toEqual(['§35'])
  })

  it('takes back a title over two lines, where the text before them ends a sentence', () => {
    const pages = law('Hinweisgeber', '§ 37', '(1) Meldungen sind vertraulich zu behandeln.', 'Verarbeitung personenbezogener Daten durch den Konzessionsinhaber, Beschränkung des Zu-', 'gangs zu personenbezogenen Daten', '§ 38', '(1) Der Konzessionsinhaber ist ermächtigt.')
    expect(headings(pages)).toEqual(['Hinweisgeber', 'Verarbeitung personenbezogener Daten durch den Konzessionsinhaber, Beschränkung des Zugangs zu personenbezogenen Daten'])
    expect(landDraftUnits(pages)![0]!.text).toMatch(/vertraulich zu behandeln\.$/)
    expect(headings(law('Ziel', '§ 3', '(1) Text eins.', 'Arten, Geltungsbereich', 'und Umfang der Bewilligung', '§ 4', '(1) Text vier.'))).toEqual(['Ziel', 'Arten, Geltungsbereich und Umfang der Bewilligung'])
  })

  it('takes back every line of a title set above its §, and one that ends in a bracket or fills the page (30.12.2026)', () => {
    const titled = (...title: string[]) => {
      const units = landDraftUnits(law('Ziel', '§ 1', '(1) Text eins.', 'Begriffe', '§ 2', '(1) Text zwei.', ...title, '§ 3', '(1) Text drei.'))!
      return [units[1]!.text, units[2]!.heading]
    }
    // sbg-31605 § 69, Salzburg LGBl. Nr. 95/2022 § 58 and 57/2019 § 23, sbg-34234 § 172.
    expect(titled('Besondere Ermächtigung der Landesregierung aus Anlass von Epidemien, außergewöhnlichen', 'Ereignissen oder krisenhaften Entwicklungen'))
      .toEqual(['(1) Text zwei.', 'Besondere Ermächtigung der Landesregierung aus Anlass von Epidemien, außergewöhnlichen Ereignissen oder krisenhaften Entwicklungen'])
    expect(titled('Auftrag zur Herstellung des einer Bewirtschaftungspflicht oder Nutzungserklärung entsprechen-', 'den Zustands – Gerichtliche Versteigerung eines Grundstücks oder', 'Rechts'))
      .toEqual(['(1) Text zwei.', 'Auftrag zur Herstellung des einer Bewirtschaftungspflicht oder Nutzungserklärung entsprechenden Zustands – Gerichtliche Versteigerung eines Grundstücks oder Rechts'])
    expect(titled('Pflichten der institutionellen Einrichtungen (Aufsichts-, Melde- und', 'Verschwiegenheitspflichten)')).toEqual(['(1) Text zwei.', 'Pflichten der institutionellen Einrichtungen (Aufsichts-, Melde- und Verschwiegenheitspflichten)'])
    expect(titled('Anwendung der §§ 134 bis 143 (Weitere besoldungsrechtliche Bestimmungen)')).toEqual(['(1) Text zwei.', 'Anwendung der §§ 134 bis 143 (Weitere besoldungsrechtliche Bestimmungen)'])
    // Behind a table of amounts (Salzburg LGBl. Nr. 6/2022, § 4).
    expect(titled('(2) Die Obergrenze beträgt: 2.400,1', 'Ermächtigung der Landesregierung zur Vornahme von Umschuldungen und vorzeitigen', 'Tilgungen')).toEqual(['(1) Text zwei. (2) Die Obergrenze beträgt: 2.400,1', 'Ermächtigung der Landesregierung zur Vornahme von Umschuldungen und vorzeitigen Tilgungen'])
    // And behind one whose last cell is a dash (Salzburg 34442, § 2).
    expect(titled('(2) Das Gehalt beträgt: 12 3935,1 - 5769,9 8329,2 -', 'Zulagen der Gemeindebeamtinnen und -beamten des Dienststandes', 'ab dem 1. Juli 2026')).toEqual(['(1) Text zwei. (2) Das Gehalt beträgt: 12 3935,1 - 5769,9 8329,2 -', 'Zulagen der Gemeindebeamtinnen und -beamten des Dienststandes ab dem 1. Juli 2026'])
    // Not the text above it, where no sentence ends, and not a page's foot.
    expect(titled('(2) Der Plan liegt auf (§ 13', 'Abs 5 AVG) und kann im Internet unter folgender Adresse eingesehen werden: salzburg.gv.at', 'Maßnahmen')[1]).toBe('Maßnahmen')
    expect(titled('J-EuropaschutzgebietsVO Entrische Kirche \\ 07.09.2006 10:16 \\ Verordnungen des Landes', 'Schutzbestimmungen')[1]).toBe('Schutzbestimmungen')
  })

  it('keeps the words over a list as the text of a § whose title a division above it took along (sbg-34234 § 65, 30.12.2026)', () => {
    const above = law('Ziel', '§ 1', '(1) Text eins.', 'Begriffe', '§ 2', '(1) Text zwei.', '2. Abschnitt', 'Politische Funktionen', 'Freie Zeit', '§ 3', 'Bediensteten, die sich', '1. um ein Mandat oder', '2. um das Amt bewerben, ist freie Zeit zu gewähren.')
    expect(landDraftUnits(above)!.at(-1)!.text).toBe('Bediensteten, die sich 1. um ein Mandat oder 2. um das Amt bewerben, ist freie Zeit zu gewähren.')
    // Where the titles stand below, it is one.
    const below = law('§ 1', 'Ziel', '(1) Text eins.', '§ 2', 'Begriffe', '1. Mandat: ein Sitz;', '2. Amt: ein Dienst.')
    expect(headings(below)).toEqual(['Ziel', 'Begriffe'])
  })

  it('keeps the title of the § that opens a division, apart from the division\'s own (30.12.2026)', () => {
    // Salzburg LGBl. Nr. 76/2019, Z 4: the Landesgesetzblatt has „Zentralbehörde", and so had the Vorlage.
    const novelle = [page('Artikel I', 'Das Salzburger Personenstandsgesetz, LGBl Nr 1/2010, wird geändert wie folgt:', '1. Im § 12 wird das Wort „drei" durch das Wort „vier" ersetzt.', '2. Nach § 12 wird eingefügt:',
      '„4. Abschnitt', 'Begleitregelung zur EU-Urkunden-Verordnung', 'Zentralbehörde', '§ 13', '(1) Zentralbehörde ist die Landesregierung.“', '3. § 14 entfällt.')]
    expect(landDraftUnits(novelle)!.map((u) => u.text)[1]).toContain('Zentralbehörde § 13 (1) Zentralbehörde ist die Landesregierung.')
    expect(landDraftUnits(novelle)!.map((u) => u.text)[1]).not.toContain('Begleitregelung')

    const under = (...division: string[]) => headings(law('Ziel', '§ 1', '(1) Text eins.', 'Begriffe', '§ 2', '(1) Text zwei.', ...division, '§ 3', '(1) Text drei.'))[2]
    expect(under('2. Abschnitt', 'Bewilligung', 'Voraussetzungen')).toBe('Voraussetzungen')
    expect(under('2. Abschnitt Bewilligung', 'Voraussetzungen und Verfahren, Aufgaben', 'der Behörde')).toBe('Voraussetzungen und Verfahren, Aufgaben der Behörde')
    // One title over two lines, or the division's alone, is no § 's.
    expect(under('2. Abschnitt', 'Inkrafttreten ab dem Jahr 2020 novellierter', 'Bestimmungen und Übergangsbestimmungen dazu')).toBeUndefined()
    expect(under('2. Abschnitt', 'Schlussbestimmungen')).toBeUndefined()
    // Nor where the titles stand below their „§ N".
    expect(headings(law('§ 1', 'Ziel', '(1) Text eins.', '2. Abschnitt', 'Bewilligung', 'Voraussetzungen', '§ 2', 'Antrag', '(1) Text zwei.'))).toEqual(['Ziel', 'Antrag'])
  })

  // Oberösterreich's KFG and Oö. EEffG (16087, 16110), as the committee's report prints them (21.11.2026).
  it('takes a title that breaks off mid-phrase over its next line, whatever its case, and „(Verfassungsbestimmung)" with the title under it', () => {
    const law16087 = [page('Der Oö. Landtag hat beschlossen:', '§ 23', 'Erstattung', '(1) Die Beiträge werden erstattet.',
      '§ 24', 'Beiträge in der Krankenfürsorge von mit inländischen Pensionsleistungen (Ruhe- und', 'Versorgungsbezüge) vergleichbaren ausländischen Renten', '(1) Wird eine ausländische Rente bezogen, ist ein Beitrag zu leisten.',
      '§ 43', 'Beziehungen zu anderen Kranken- und Unfallfürsorgeeinrichtungen und zu den', 'Sozialversicherungsträgern', '(1) Hat die KFG Leistungen erbracht, ist sie zu entschädigen.',
      '§ 72', '(Verfassungsbestimmung)', 'Inkrafttreten', 'Dieses Landesgesetz tritt mit dem Ablauf des Tages seiner Kundmachung in Kraft.')]
    expect(headings(law16087)).toEqual(['Erstattung', 'Beiträge in der Krankenfürsorge von mit inländischen Pensionsleistungen (Ruhe- und Versorgungsbezüge) vergleichbaren ausländischen Renten',
      'Beziehungen zu anderen Kranken- und Unfallfürsorgeeinrichtungen und zu den Sozialversicherungsträgern', '(Verfassungsbestimmung) Inkrafttreten'])
    expect(landDraftUnits(law16087)!.map((u) => u.text.slice(0, 12))).toEqual(['(1) Die Beit', '(1) Wird ein', '(1) Hat die ', 'Dieses Lande'])
    // Not the § 's first sentence under a title that ends.
    expect(headings(law('§ 3', 'Ziel', '(1) Text eins.', '§ 4', 'Begriffe', 'Die Begriffe dieses Gesetzes gelten auch für Verordnungen.'))).toEqual(['Ziel', 'Begriffe'])
  })

  it('drops the heading „Anlagen" after a § that ends its sentence, never a title\'s last line', () => {
    const pages = [page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Landesgesetz über Maßnahmen zur Steigerung der Energieeffizienz', '§ 19', 'Übergangsbestimmungen',
      '(1) Das Verfahren ist nach der bisherigen Rechtslage fortzuführen.', 'Anlagen', 'Artikel II', 'Änderung des Oö. EU-Begleitregelungs- und Umsetzungsgesetzes')]
    expect(landDraftUnits(pages)!.find((u) => u.id === '§19')!.text).toBe('(1) Das Verfahren ist nach der bisherigen Rechtslage fortzuführen.')
    const title = law('§ 70', 'Ziel', '(1) Text.', '§ 71', 'Übergangsbestimmungen für am 28. Februar 1998 bestehende bauliche', 'Anlagen', '(1) Wird ein Gebäude saniert, gilt Abs. 2.')
    expect(headings(title).at(-1)).toBe('Übergangsbestimmungen für am 28. Februar 1998 bestehende bauliche Anlagen')
  })

  it('reads the Landesgesetzblatt’s bare „36" heading as § 36 too', () => {
    const lgbl = '<?xml version="1.0" encoding="utf-8"?><risdok xmlns="http://www.bka.gv.at"><nutzdaten><abschnitt>' +
      '<ueberschrift typ="para">Werbung</ueberschrift><ueberschrift typ="para">§ 35</ueberschrift><absatz typ="abs">(1) Werbung ist maßvoll.</absatz>' +
      '<ueberschrift typ="para">Spielgeheimnis</ueberschrift><ueberschrift typ="para">36</ueberschrift><absatz typ="abs">(1) Alle Organe haben Verschwiegenheit zu bewahren.</absatz>' +
      '</abschnitt></nutzdaten></risdok>'
    expect(lgblUnits(lgbl).map((u) => u.id)).toEqual(['§35', '§36'])
  })
})

// A new law's „§ N" over a § with no title: its first line is text. Taken
// for the title, the page showed it as a heading the Landesgesetzblatt
// inserted (Salzburg 31933 § 1, 32477 § 2, 33078 § 3; 20.11.2026).
describe('the first line of an untitled § is its text, not its title', () => {
  const headings = (pages: string[]) => lawBlocksFromPdfPages(pages)!.filter((b) => b.kind === 'para_head').map((b) => b.text)
  const texts = (pages: string[]) => landDraftUnits(pages)!.map((u) => `${u.id} ${u.text}`)

  it('reads a line that fills the measure, with no „(1)" under it, as the start of the text (sbg-32477)', () => {
    const pages = [page('Verordnung der Salzburger Landesregierung vom ........................................... über die',
      'Umlegung der Landesstraße L 214 Kleinarler Straße im Bereich der Marktgemeinde',
      'Wagrain (Straßenumlegungsverordnung Marktgemeinde Wagrain)',
      'Auf Grund § 19 Abs 2 des Salzburger Landesstraßengesetzes 1972, LGBl Nr 119/1972, in der',
      'geltenden Fassung wird verordnet:',
      '§ 1',
      '(1) Die L 214 Kleinarler Landesstraße wird im Ortsgebiet von Wagrain wie folgt umgelegt:',
      'Die neue Trasse der L 214 Kleinarler Straße beginnt bei dem neu errichteten Kreisverkehr bei',
      'Bezugspunkt Straßenkilometer D 0,00 (neu), verläuft sodann westlich der Kleinarler Ache entlang des',
      'Grafenberges, schwenkt in der Folge in Richtung Süd-Osten und bindet im Bereich des',
      'Kirchbodenanschlusses beim neu errichteten Kreisverkehr bei Straßenkilometer D 0,51 (neu) wieder in',
      'den Bestand der L 214 ein.',
      '(2) Im Einzelnen ist der Verlauf der neuen Straßentrasse aus der einen wesentlichen Bestandteil',
      'dieser Verordnung bildenden Anlage (Verordnungsplan vom 14.02.2022, M 1:1000) zu entnehmen.',
      '§ 2',
      'Mit der Umlegung des neuen Straßenabschnittes gemäß § 1 gilt die bestehende L 214 Kleinarler',
      'Straße zwischen Bezugspunkt Straßenkilometer 0,00 (alt) und Bezugspunkt Straßenkilometer 0,36 (alt)',
      'als Landesstraße L aufgelassen.')]
    expect(headings(pages)).toEqual([])
    expect(texts(pages).at(-1)).toBe('§2 Mit der Umlegung des neuen Straßenabschnittes gemäß § 1 gilt die bestehende L 214 Kleinarler Straße zwischen Bezugspunkt Straßenkilometer 0,00 (alt) und Bezugspunkt Straßenkilometer 0,36 (alt) als Landesstraße L aufgelassen.')
  })

  it('reads a line closed by a full stop as text (Salzburg 32027 § 2)', () => {
    const pages = [page('Verordnung der Salzburger Landesregierung vom ...', 'wird verordnet:', '§ 1', '(1) Die Grenze wird geändert.',
      '§ 2', 'Diese Verordnung tritt mit 1. Juli 2025 in Kraft.')]
    expect(headings(pages)).toEqual([])
    expect(texts(pages).at(-1)).toBe('§2 Diese Verordnung tritt mit 1. Juli 2025 in Kraft.')
  })

  it('keeps a title as long, where „(1)" opens below it (Wettunternehmer, § 5)', () => {
    const pages = [page('Der Landtag hat beschlossen:', '§ 5',
      'Voraussetzungen für die Erteilung der Bewilligung als Wettunternehmer und Anzeigepflichten',
      '(1) Die Ausübung der Tätigkeit eines Wettunternehmers in einer oder mehreren Betriebsstätten',
      'bedarf einer Bewilligung.')]
    expect(headings(pages)).toEqual(['Voraussetzungen für die Erteilung der Bewilligung als Wettunternehmer und Anzeigepflichten'])
  })
})

// The drafts of Burgenland against their Landesgesetzblätter (26.12.2026):
// what the reader did not know of a draft's form read as a change of its §.
// Lines of real drafts; the office that signs stays, its name does not.
describe('the whole law text of a draft, whatever its form (26.12.2026)', () => {
  const read = (...lines: string[]) => landDraftUnits([page(...lines)])!
  const ids = (...lines: string[]) => read(...lines).map((u) => u.id)
  const texts = (...lines: string[]) => read(...lines).map((u) => `${u.id} ${u.text}`)
  const titles = (...lines: string[]) => read(...lines).map((u) => [u.id, u.heading])
  const LANDTAG = 'Der Landtag hat beschlossen:'
  const NOVELLE = [LANDTAG, 'Das Bgld. X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:']

  it('reads a law on behind a line that opens with „Erläuterungen" and is no heading (Burgenland\'s Raumplanungsgesetz)', () => {
    const law = [...NOVELLE, '10. § 31 Abs. 7 lautet:', '„(7) Das vom Gemeinderat erlassene Örtliche Entwicklungskonzept und die erforderlichen',
      'Erläuterungen samt den vorgebrachten Erinnerungen sind der Landesregierung zur Genehmigung vorzulegen.“', '11. Dem § 32 wird folgender Abs. 6 angefügt:', '„(6) Text.“']
    expect(ids(...law.map((l) => l.replace(/^10\./, '1.').replace(/^11\./, '2.')))).toEqual(['Z1', 'Z2'])
    for (const heading of ['Erläuterungen', 'Erläuterungen:', 'Erläuterungen zum Entwurf', 'Erläuterungen zur Verordnung', 'E r l ä u t e r u n g e n', 'ERLÄUTERNDE BEMERKUNGEN', 'Vorblatt:', 'Vorblatt']) {
      expect(texts(...NOVELLE, '1. § 1 entfällt.', '2. § 2 entfällt.', heading, 'Die Bestimmung ist entbehrlich.')).toEqual(['Z1 § 1 entfällt.', 'Z2 § 2 entfällt.'])
    }
  })

  it('reads a § title on that breaks off at a comma (Burgenland LGBl. Nr. 34/2017, § 2)', () => {
    expect(read('Auf Grund des § 5 wird verordnet:', '§ 1', 'Mindestversicherungssumme', 'Die Versicherungssumme beträgt zwei Millionen Euro.', '§ 2', 'Form und Inhalt der zu verwendenden Vordrucke für Jagdkarten,', 'Jagdgastkarten und Jagderlaubnisscheine', 'Zur Ausstellung sind ausschließlich die Vordrucke der Anlage zu verwenden.').map((u) => [u.heading, u.text])).toEqual([
      ['Mindestversicherungssumme', 'Die Versicherungssumme beträgt zwei Millionen Euro.'],
      ['Form und Inhalt der zu verwendenden Vordrucke für Jagdkarten, Jagdgastkarten und Jagderlaubnisscheine', 'Zur Ausstellung sind ausschließlich die Vordrucke der Anlage zu verwenden.'],
    ])
  })

  it('reads a title that breaks off before a noun to its end where the § has no Absatz (Oberösterreich LGBl. Nr. 110/2020 § 1, Burgenland LGBl. Nr. 60/2019 § 45)', () => {
    const at1 = (...lines: string[]) => read('Der Landtag hat beschlossen:', '§ 1', ...lines, '§ 2', 'Inkrafttreten', 'Dieses Gesetz tritt in Kraft.').map((u) => [u.heading, u.text])[0]
    expect(at1('Sonderbestimmungen betreffend verpflichtend abzuhaltende Sitzungen von', 'Kollegialorganen', 'Wären Sitzungen von Kollegialorganen abzuhalten, können sie verschoben werden.')).toEqual([
      'Sonderbestimmungen betreffend verpflichtend abzuhaltende Sitzungen von Kollegialorganen', 'Wären Sitzungen von Kollegialorganen abzuhalten, können sie verschoben werden.',
    ])
    // A line that itself runs on is text.
    expect(at1('Anzeige an die', 'Landesregierung und Gemeinden im', 'Burgenland sind mitzuteilen.')![0]).toBe('Anzeige an die')
  })

  it('leaves the words over a list of definitions to the text, a colon behind them or not (Burgenland LGBl. Nr. 18/2017 § 2)', () => {
    expect(read('Auf Grund des § 5 wird verordnet:', '§ 1', 'Geltungsbereich', 'Diese Verordnung gilt für Betriebe.', '§ 2', 'Begriffsbestimmungen', 'Im Sinne dieser Verordnung bedeuten', '(1) elektromagnetische Felder: statische elektrische Felder;').map((u) => [u.heading, u.text])[1]).toEqual([
      'Begriffsbestimmungen', 'Im Sinne dieser Verordnung bedeuten (1) elektromagnetische Felder: statische elektrische Felder;',
    ])
  })

  describe('the signature is no law text', () => {
    const VERORDNUNG = ['Auf Grund des § 5 wird verordnet:', '§ 1', '(1) Text.', '§ 2', '(1) Diese Verordnung tritt mit dem der Kundmachung folgenden Tag in Kraft.']
    const LAST = '§2 (1) Diese Verordnung tritt mit dem der Kundmachung folgenden Tag in Kraft.'

    it('ends the law at the office that signs', () => {
      for (const signed of [['Für die Landesregierung:', 'Der Landeshauptmann:', 'N. N.'], ['Der Landeshauptmann:', 'N. N.'], ['Die Landeshauptfrau:', 'N. N.'], ['Für den Landeshauptmann:', 'Der Landesrat:', 'N. N.'],
        ['Für die Oö. Landesregierung', 'N. N.', 'Landeshauptmann-Stellvertreter'], ['Für die Kärntner Landesregierung', 'Der Landeshauptmann:', 'N. N.'],
        ['Der Landeshauptmann: Der Landesamtsdirektor:', 'N. N. N. N.']]) {
        expect(texts(...VERORDNUNG, ...signed).at(-1)).toBe(LAST)
      }
    })

    it('takes no line of the law for one: an office without its colon signs only below the end of a sentence', () => {
      expect(texts('Auf Grund des § 5 wird verordnet:', '§ 1', '(1) Die Vertretung nach außen besorgt', 'Für die Landesregierung', 'der Landesrat.').at(-1)).toBe('§1 (1) Die Vertretung nach außen besorgt Für die Landesregierung der Landesrat.')
      expect(texts('Auf Grund des § 5 wird verordnet:', '§ 1', '(1) Text.', 'Für die Landesregierung handelt der Landeshauptmann.').at(-1)).toBe('§1 (1) Text. Für die Landesregierung handelt der Landeshauptmann.')
    })

    it('leaves the Anlage behind it with the last §, up to the Erläuterungen', () => {
      expect(texts(...VERORDNUNG, 'Für die Landesregierung:', 'Die Landeshauptmannstellvertreterin:', 'N. N.', 'Anlage 1', 'TARIF', 'Euro 9,70', 'A. Allgemeiner Teil', 'Der Tarif steigt.').at(-1)).toBe(`${LAST} Anlage 1 TARIF Euro 9,70`)
      expect(texts(...VERORDNUNG, 'Für die Kärntner Landesregierung', 'Der Landeshauptmann:', 'Anlage zu § 4 Abs.1', 'Merkblatt zur Entfernung von Biberdämmen').at(-1)).toBe(`${LAST} Anlage zu § 4 Abs.1 Merkblatt zur Entfernung von Biberdämmen`)
    })

    it('ends no law where the law goes on: behind a form the Novelle quotes, and before a second law', () => {
      expect(ids(...NOVELLE, '1. Die Anlage lautet:', '„Anlage', 'Ausweis', 'Der Landeshauptmann:', '(Unterschrift)“', '2. § 9 entfällt.')).toEqual(['Z1', 'Z2'])
      expect(texts(...NOVELLE, '1. Die Anlage lautet:', '„Anlage', 'Ausweis', 'Der Landeshauptmann:', '(Unterschrift)“')).toEqual(['Z1 Die Anlage lautet: „Anlage Ausweis Der Landeshauptmann: (Unterschrift)“'])
      expect(texts(...VERORDNUNG, 'Für die Landesregierung:', 'N. N.', 'Verordnung über das Zweite', '§ 1', '(1) Zweites.', 'Für die Landesregierung:', 'N. N.').at(-1)).toBe('§1 (1) Zweites.')
      expect(ids(...NOVELLE, '1. § 1 entfällt.', 'Der Landeshauptmann:', '2. § 2 entfällt.')).toEqual(['Z1', 'Z2'])
    })
  })

  it('opens an instruction at „7.§ 13a" and at „10 In § 62"', () => {
    expect(ids(...NOVELLE, '1. § 2 entfällt.', '2.§ 9 Abs. 1 dritter Satz entfällt.', '3.Dem § 11 wird folgender Abs. 5 angefügt:', '„(5) Text.“')).toEqual(['Z1', 'Z2', 'Z3'])
    expect(ids(...NOVELLE, '1. In § 48 Abs. 5 wird das Wort „Amtsverschwiegenheit“ durch das Wort', '„Geheimhaltung“ ersetzt.',
      '2 In § 62 Abs. 6 wird die Wortfolge „behinderten Kindes“ durch die Wortfolge „Kindes mit', 'Behinderungen“ ersetzt.', '3. § 65 entfällt.')).toEqual(['Z1', 'Z2', 'Z3'])
  })

  it('opens an instruction whose full stop is set off or doubled: „34 . § 24", „2 .Im § 52", „13.. § 19" (Steiermark, Salzburg, Burgenland; 30.12.2026)', () => {
    for (const second of ['2 . § 24 Abs. 6 entfällt.', '2 .Im § 52 wird angefügt: „(2) Text.“', '2.. § 19 Abs 7 entfällt.']) {
      expect(ids(...NOVELLE, '1. § 2 lautet:', '„§ 2', 'Text.“', second)).toEqual(['Z1', 'Z2'])
    }
    // Salzburg LGBl Nr 117/2021: a „1.1." short of its second number belongs to instruction 1.
    expect(ids(...NOVELLE, '1. Im § 110 werden folgende Änderungen vorgenommen:', '1.. Im Abs 4 wird das Wort „a“ durch das Wort „b“ ersetzt.', '1.2. Abs 5 entfällt.')).toEqual(['Z1'])
  })

  it('leaves out the head a table prints again on the next page, and no other line that stands twice (Burgenland LGBl. Nr. 38/2025)', () => {
    const text = (...pages: string[][]) => landDraftUnits(pages.map((lines, n) => page(...(n === 0 ? ['Verordnung vom ……, mit der Faktoren festgesetzt werden', 'Auf Grund des § 7 wird verordnet:', '§ 1', 'Faktoren'] : []), ...lines)))!.map((u) => u.text).join(' ')
    expect(text(['Aufzuwerten ist mit:', 'Jahr Faktor', '2000 1,693', '2001 1,674'], ['Jahr Faktor', '2002 1,656'])).toBe('Aufzuwerten ist mit: Jahr Faktor 2000 1,693 2001 1,674 2002 1,656')
    // A head of two lines, and cells without a value.
    expect(text(['Stufe Gruppe', 'D C', '1 - 2.427,1', '2 - 2.610,1'], ['Stufe Gruppe', 'D C', '3 2.459,6 -'])).toBe('Stufe Gruppe D C 1 - 2.427,1 2 - 2.610,1 3 2.459,6 -')
    // The next table under the same head begins anew; another head is no repeat; nor is a line without a table.
    expect(text(['Jahr Faktor', '2000 1,693'], ['Jahr Faktor', '2000 1,7'])).toBe('Jahr Faktor 2000 1,693 Jahr Faktor 2000 1,7')
    expect(text(['Jahr Faktor', '2000 1,693'], ['Jahr Betrag', '2001 1,7'])).toBe('Jahr Faktor 2000 1,693 Jahr Betrag 2001 1,7')
    expect(text(['Der Antrag ist zulässig, wenn', 'er vollständig ist;'], ['Der Antrag ist zulässig, wenn', 'er begründet ist.'])).toBe('Der Antrag ist zulässig, wenn er vollständig ist; Der Antrag ist zulässig, wenn er begründet ist.')
  })

  it('opens an instruction at „lautete:", a slip of the draft, behind a quote left open (Burgenland LGBl. Nr. 35/2021)', () => {
    const draft = page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:',
      '1. Im § 1 wird folgende Z 4 angefügt: „4. durch zehn Bojen', '2. § 3 Abs. 2 lautete:', '„(2) Text.“', '3. § 4 entfällt.')
    expect(ids(draft)).toEqual(['Z1', 'Z2', 'Z3'])
  })

  it('opens no instruction at a numbered row of an unquoted payload, though its number is the next', () => {
    const amending = ['Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:']
    // Substances of an annex (Burgenland LGBl. Nr. 25/2016), and a word that only begins like „Art. 5".
    const annex = page(...amending, '1. § 3 entfällt.', '2. Anhang 2 lautet:', '1. Brom 20 100', '2. Chlor 10 25', '3. Phosphin (Phosphortrihydrid) 0,2 1', '4. Art der Befeuchtung')
    expect(ids(annex)).toEqual(['Z1', 'Z2'])
    expect(landDraftUnits([annex])!.at(-1)!.text).toContain('3. Phosphin (Phosphortrihydrid) 0,2 1 4. Art der Befeuchtung')
    // EU acts a new § lists (Kärnten).
    const acts = page(...amending, '1. § 38 lautet:', '§ 38 Umsetzungshinweis', '1. Richtlinie 2003/109/EG, ABl. Nr. L 16;', '2. Richtlinie 2004/38/EG, ABl. Nr. L 158.', '2. § 40 entfällt.')
    expect(ids(acts)).toEqual(['Z1', 'Z2'])
    // An instruction whose verb the reader does not know opens one by its place.
    const verbs = page(...amending, '1. § 3 entfällt.', '2. Anstelle des § 58 Abs. 3 treten folgende Abs. 3 und 4:', '(3) Text.', '3. In der Promulgationsklausel wird das Zitat geändert durch „BGBl. I Nr. 1/2025“.', '4. Der Zahl „39k“ wird das Paragrafenzeichen vorangesetzt.')
    expect(ids(verbs)).toEqual(['Z1', 'Z2', 'Z3', 'Z4'])
  })

  it('keeps a division the line above cites, and drops one that opens (Burgenland LGBl. Nr. 40/2018)', () => {
    const text = (...lines: string[]) => landDraftUnits([page('Der Oö. Landtag hat beschlossen:', 'Artikel I', 'Das Oö. X-Gesetz wird wie folgt geändert:', '1. § 4 lautet:', ...lines)])![0]!.text
    expect(text('„§ 4', 'Gleichzeitig entfallen der 1. sowie der 2. bis', '8. Abschnitt (§§ 5 bis 40).“')).toContain('der 2. bis 8. Abschnitt (§§ 5 bis 40).')
    expect(text('„§ 4', '1. an Demenz erkrankt sind,', '2. Hauptstück', 'Pflegeheime')).not.toContain('Hauptstück')
  })

  it('leaves a package\'s list of its Artikel at the first of them', () => {
    expect(ids(LANDTAG, 'Inhaltsverzeichnis', '1. Abschnitt', 'Änderung von Landesgesetzen', 'Artikel 1 Änderung des Bgld. X-Gesetzes', 'Artikel 2 Änderung des Bgld. Y-Gesetzes',
      'Artikel 1', 'Änderung des Bgld. X-Gesetzes', 'Das Bgld. X-Gesetz, LGBl. Nr. 7/2009, wird wie folgt geändert:', '1. § 1 entfällt.', '2. § 2 entfällt.')).toEqual(['Z1', 'Z2'])
  })

  it('reads a Novelle without its clause: the first instruction says what it does and where', () => {
    // Burgenland's GHO 2019 closes the clause with a full stop, Kärnten's K-SBBG sets it above the Artikel.
    expect(ids('Auf Grund des § 88 wird verordnet:', 'Die Verordnung, LGBl. Nr. 102/2019, wird wie folgt geändert.', '1. Nach § 1 Z 27 wird folgende Ziffer 27a eingefügt:', '„27a. Text.“', '2. § 2 entfällt.')).toEqual(['Z1', 'Z2'])
    expect(ids('Der Landtag von Kärnten hat beschlossen:', 'Das K-SBBG, LGBl. Nr. 53/2007, wird wie folgt geändert:', 'Artikel I', '1. Im Inhaltsverzeichnis wird der Eintrag zu § 2 durch den Eintrag', '„Sprachliche Gleichbehandlung“ ersetzt.', '2. § 2 lautet:', '„§ 2', 'Text.“')).toEqual(['Z1', 'Z2'])
    // Not a list under an introduction of its own, whose items name what other laws changed.
    expect(ids(LANDTAG, '§ 1', 'Verweise', '(1) Verwiesen wird auf', '1. § 5 des X-Gesetzes, der durch LGBl. Nr. 3/2020 geändert wurde,', '2. § 6 des Y-Gesetzes.')).toEqual(['§1'])
    expect(ids('Auf Grund des § 88 wird verordnet:', 'Mit dem Inkrafttreten dieser Verordnung treten außer Kraft:', '1. § 5 der X-Verordnung, der durch LGBl. Nr. 3/2020 geändert wurde,', '2. § 6 der Y-Verordnung, der ergänzt wurde.')).toEqual([])
    // Nor a line that does not open with its place (a comparison's column that reads on below the clause, Steiermark).
    expect(ids(LANDTAG, 'Artikel 2', '1. Bei Neubauten nach § 80 kann die Behörde erleichterte Bedingungen, die nach Abs. 3 ergänzt werden, vorsehen.', '§ 1', '(1) Text.')).toEqual(['§1'])
    // A package can enact one law and amend the next without its clause.
    expect(ids(LANDTAG, 'Artikel 1', 'Gesetz über das Eine', '§ 1', '(1) Text.', 'Artikel 2', 'Änderung des X-Gesetzes', '1. § 3 entfällt.', '2. § 4 entfällt.')).toEqual(['§1', 'Z1', 'Z2'])
  })

  it('opens the instruction behind an unclosed quote where a number is skipped, and no item of the quoted list', () => {
    const open = [...NOVELLE, '1. § 158 Abs. 2 lautet:', '„(2) Verwiesen wird auf']
    expect(ids(...open, '3. In § 159 entfallen die Absatzbezeichnung „(1)“ und Abs. 2.', '4. § 160 entfällt.')).toEqual(['Z1', 'Z3', 'Z4'])
    expect(ids(...open, '2. Die Anlagen 4 und 5 entfallen.')).toEqual(['Z1', 'Z2'])
    expect(ids(...open, '2. Es wird nach § 4 ein neuer § 4a eingefügt, der lautet:', '„§ 4a Text.“')).toEqual(['Z1', 'Z2'])
    expect(ids(...open, '3. Richtlinie 91/414/EWG, zuletzt ergänzt um den Anhang II,', '4. das Zustellgesetz.“')).toEqual(['Z1'])
    // Nor the very next number of one: „Grünland bezeichnet" says nothing done to a place.
    expect(ids(...NOVELLE, '1. § 9 Abs. 2 lautet:', '„(2) Bauland umfasst', '1. Baugebiete nach § 3,', '2. Flächen, die im Plan nach § 4 als Grünland bezeichnet sind,', '3. sonstige Flächen.“', '2. § 10 entfällt.')).toEqual(['Z1', 'Z2'])
  })

  it('keeps an Artikel quoted from the amended law in its instruction, and every instruction behind it (Steiermark LGBl. Nr. 69/2025, Salzburg LGBl Nr 10/2018)', () => {
    const lines = (quoted: string[]) => page('Gesetz vom …, mit dem das Landes-Verfassungsgesetz geändert wird', 'Der Landtag hat beschlossen:', 'Artikel 1',
      'Das Landes-Verfassungsgesetz, LGBl. Nr. 77/2010, wird wie folgt geändert:', '1. Art. 48 und Art. 49 lauten:', ...quoted,
      '2. Art. 78 Abs. 2 entfällt.', 'Artikel 2', 'Das Y-Gesetz, LGBl. Nr. 2/2000, wird wie folgt geändert:', '1. § 5 entfällt.')
    const units = landDraftUnits([lines(['„Artikel 48', 'Befugnisse', '(1) Text.', 'Artikel 49', 'Prüfungsmaßstab', '(1) Maßstab.“'])])!
    expect(units.map((u) => `${u.articleNumber} ${u.id}`)).toEqual(['Artikel 1 Z1', 'Artikel 1 Z2', 'Artikel 2 Z1'])
    expect(units[0]!.text).toContain('Artikel 49 Prüfungsmaßstab (1) Maßstab.')
    // A package that skips numbers of its own opens its laws all the same (Kärnten: „Artikel XXV" behind „Artikel XXIII").
    const skips = page('Gesetz vom …', 'Der Landtag hat beschlossen:', 'Artikel 1', 'Das X-Gesetz, LGBl. Nr. 1/2000, wird wie folgt geändert:', '1. § 1 entfällt.',
      'Artikel 3', 'Das Y-Gesetz, LGBl. Nr. 2/2000, wird wie folgt geändert:', '1. § 5 entfällt.')
    expect(landDraftUnits([skips])!.map((u) => u.articleNumber)).toEqual(['Artikel 1', 'Artikel 3'])
  })

  it('opens the instruction behind an unclosed quote where it is lettered in, or says its verb in another form (30.12.2026)', () => {
    const open = ['1. § 2 lautet:', '„§ 2', '(1) Text ohne Ende.']
    // Salzburg LGBl Nr 93/2022 and Burgenland's Kinderbildungs- und -betreuungsgesetz.
    expect(ids(...NOVELLE, ...open, '1a. § 13 Abs. 3 wird folgender Abs. 3a angefügt:', '„(3a) Text.“', '2. § 5 entfällt.')).toEqual(['Z1', 'Z1a', 'Z2'])
    // Salzburg LGBl Nr 85/2024 and 55/2022, Burgenland's Kinder- und Jugendhilfegesetz.
    for (const verb of ['Im § 24a wird nach Abs 1eingefügt:', 'Die Tabelle in § 2 wird wie folgt abgeändert:', 'In § 20 ist folgender Absatz einzufügen:']) {
      expect(ids(...NOVELLE, ...open, `2. ${verb}`, '„(1a) Text.“')).toEqual(['Z1', 'Z2'])
    }
    // An item of the quoted list, lettered in as well.
    expect(ids(...NOVELLE, '1. § 2 lautet:', '„§ 2', '1. Text,', '1a. eine Voraussetzung nach Abs. 1 entfällt,', '2. Text.')).toEqual(['Z1'])
  })

  it('opens an instruction on a division printed in capitals: „14. Im IV. TEIL wird das 4. HAUPTSTÜCK … zum 5. HAUPTSTÜCK" (Oberösterreich LGBl. Nr. 68/2021)', () => {
    expect(ids(...NOVELLE, '1. § 2 entfällt.', '2. Im IV. TEIL wird das 4. HAUPTSTÜCK „PEER-BERATUNG“ zum 5. HAUPTSTÜCK und das', '5. HAUPTSTÜCK „X“ zum 6. HAUPTSTÜCK.', '3. § 5 entfällt.')).toEqual(['Z1', 'Z2', 'Z3'])
  })

  it('opens both instructions a draft counts under one number', () => {
    expect(texts(...NOVELLE, '1. § 40 entfällt.', '2. § 74 entfällt.', '2. In § 79 wird das Wort „a“ durch das Wort „b“ ersetzt.', '3. § 80 entfällt.'))
      .toEqual(['Z1 § 40 entfällt.', 'Z2 § 74 entfällt.', 'Z2#dup In § 79 wird das Wort „a“ durch das Wort „b“ ersetzt.', 'Z3 § 80 entfällt.'])
  })

  it('keeps an instruction whose place comes further on when its number is met again', () => {
    for (const second of ['Der bisherige § 7 erhält die Bezeichnung „§ 8“.', 'Die bisherigen §§ 7 und 8 entfallen.', 'Im ersten Satz des § 5 entfällt das Wort „a“.', 'Das Wort „a“ in § 4 wird durch „b“ ersetzt.', 'Die Z 3 des § 5 entfällt.']) {
      expect(ids(...NOVELLE, '1. § 1 entfällt.', `2. ${second}`, '2. § 9 entfällt.', '3. § 10 entfällt.')).toEqual(['Z1', 'Z2', 'Z2#dup', 'Z3'])
    }
  })

  it('opens nothing at a lower number below real instructions: the item of a list, though it names a place and a verb', () => {
    expect(ids(...NOVELLE, '1. § 1 entfällt.', '2. § 5 Abs. 2 lautet:', '(2) Das Dienstverhältnis endet durch Erklärung, wenn', '1. eine der Voraussetzungen nach Abs. 1 entfällt,', '3. § 6 entfällt.')).toEqual(['Z1', 'Z2', 'Z3'])
  })

  it('makes a list quoted without marks text again when the real instruction comes (Kärnten)', () => {
    expect(texts(...NOVELLE, '1. § 3 Abs. 5 lautet:', '(5) Die Funktionen enden', '1. mit dem Ablauf der Funktionsdauer,', '2. durch Verzicht,', '3. mit dem Tod.', '2. § 4 entfällt.', '3. § 5 entfällt.'))
      .toEqual(['Z1 § 3 Abs. 5 lautet: (5) Die Funktionen enden 1. mit dem Ablauf der Funktionsdauer, 2. durch Verzicht, 3. mit dem Tod.', 'Z2 § 4 entfällt.', 'Z3 § 5 entfällt.'])
    // An item can hold an instruction's verb: „ergänzt oder ersetzt werden" (Burgenland's KennV).
    expect(ids(...NOVELLE, '1. § 5 Abs. 3 lautet:', '„(3) Die Kennzeichnung nach Abs. 1 kann', '1. durch zusätzliche Information ergänzt werden;',
      '2. beim innerbetrieblichen Transport durch Gefahrzettel ergänzt oder ersetzt werden.', '(4) Text.“', '2. § 6 entfällt.')).toEqual(['Z1', 'Z2'])
    // And a division is a place as a § is: „4. Nach dem IV. Hauptstück …", counted twice (Burgenland).
    expect(ids(...NOVELLE, '1. Nach dem IV. Hauptstück wird folgendes IVa. Hauptstück eingefügt:', '„Text.“', '1. Nach § 157o wird folgender § 157p eingefügt:', '„§ 157p Text.“')).toEqual(['Z1', 'Z1#dup'])
  })

  it('reads the lines under a clause that only names the Inhaltsverzeichnis: what comes into force is no list of contents (Steiermark, Salzburg, Burgenland)', () => {
    const IN_FORCE = ['1. das Inhaltsverzeichnis, § 5 Abs. 2, § 6 Abs. 1 und', '§ 7 Abs. 3 mit 1. Jänner 2025;', '2. § 8 Abs. 1 mit 1. Februar 2025.“']
    expect(texts(...NOVELLE, '1. § 5 Abs. 2 entfällt.', '2. Dem § 40 wird folgender Abs. 9 angefügt:', '„(9) In der Fassung des Gesetzes LGBl. Nr. 1/2025 treten in Kraft:', ...IN_FORCE).at(-1))
      .toBe('Z2 Dem § 40 wird folgender Abs. 9 angefügt: „(9) In der Fassung des Gesetzes LGBl. Nr. 1/2025 treten in Kraft: 1. das Inhaltsverzeichnis, § 5 Abs. 2, § 6 Abs. 1 und § 7 Abs. 3 mit 1. Jänner 2025; 2. § 8 Abs. 1 mit 1. Februar 2025.“')
    // An instruction on the list keeps its entries out, as the Landesgesetzblatt's side does.
    expect(texts(...NOVELLE, '1. Im Inhaltsverzeichnis lautet der Eintrag zu § 7:', '§ 7 Mitwirkung', '2. § 8 entfällt.')).toEqual(['Z1 Im Inhaltsverzeichnis lautet der Eintrag zu § 7:', 'Z2 § 8 entfällt.'])
    expect(texts(...NOVELLE, '1. Im Inhaltsverzeichnis wird nach der den § 59 betreffenden Zeile eingefügt', '„§ 59a Befristete Entgelterhöhung für das Pflege- und Betreuungspersonal“', '2. § 60 entfällt.'))
      .toEqual(['Z1 Im Inhaltsverzeichnis wird nach der den § 59 betreffenden Zeile eingefügt', 'Z2 § 60 entfällt.'])
  })

  it('closes a quote at the English mark too, and knows the verbs „bezeichnet", „gestrichen", „vorangestellt", „ergänzt"', () => {
    expect(ids(...NOVELLE, '1. Im § 86a wird der Verweis „§ 115” durch den Verweis „§ 214” ersetzt.', '3. Im § 117 wird:', '„§ 99”', '5. § 118 entfällt.')).toEqual(['Z1', 'Z3', 'Z5'])
    for (const verb of ['als Abs. 3 bezeichnet', 'gestrichen', 'die Bezeichnung „(1)“ vorangestellt', 'um den Satz „a“ ergänzt']) {
      expect(ids(...NOVELLE, '1. Im § 2 wird folgender Abs. 2 eingefügt:', '„(2) Text. „Energie', `2. Im § 2 wird der bisherige Abs. 2 ${verb}.`)).toEqual(['Z1', 'Z2'])
    }
  })

  describe('a new law\'s titles stand where its §§ show them to', () => {
    it('leaves the last line of a § to it where the titles stand below the number, or nowhere', () => {
      expect(titles('Auf Grund des § 50 wird verordnet:', '§ 1', 'Höhe der Jagdkartenabgabe', 'Die Höhe wird mit folgenden Beträgen festgesetzt:', 'a) einen Tag 24,30 Euro', 'b) einen Monat 46,90 Euro',
        '§ 2', 'Geltungsbereich', 'Die Jagdkartenabgabe gilt für Jagdkarten des Jagdjahres 2026.')).toEqual([['§1', 'Höhe der Jagdkartenabgabe'], ['§2', 'Geltungsbereich']])
      expect(texts('Auf Grund des § 10 wird verordnet:', '§ 1', '„(1) Die Gemeinden Andau, Weiden am See, Winden', 'am See und Zurndorf werden dem „Tourismusverband Nordburgenland“ zugewiesen.“',
        '§ 2', '(1) Diese Verordnung tritt in Kraft.')).toEqual(['§1 „(1) Die Gemeinden Andau, Weiden am See, Winden am See und Zurndorf werden dem „Tourismusverband Nordburgenland“ zugewiesen.“', '§2 (1) Diese Verordnung tritt in Kraft.'])
    })

    it('leaves the last row of a table to its §, and takes a title that ends in a figure', () => {
      // Salzburg 35661: the last row of §§ 1 and 2 stood as the title of the next §, and on the page as added by the Landesgesetzblatt.
      expect(texts('Auf Grund der §§ 7 Abs 4 und 13 Abs 4 wird verordnet:', '§ 1', 'Die Abgabe darf nicht überschreiten:', '> 190 bis 220 m² 2.426 €', '> 220 m² 2.756 €',
        '§ 2', 'Die Abgabe für Leerstand darf nicht überschreiten:', '> 190 bis 220 m² 4.851 € 2.426 €', '> 220 m² 5.513 € 2.756 €', '§ 3', 'Diese Verordnung tritt mit 1. Jänner 2027 in Kraft.')).toEqual([
        '§1 Die Abgabe darf nicht überschreiten: > 190 bis 220 m² 2.426 € > 220 m² 2.756 €',
        '§2 Die Abgabe für Leerstand darf nicht überschreiten: > 190 bis 220 m² 4.851 € 2.426 € > 220 m² 5.513 € 2.756 €',
        '§3 Diese Verordnung tritt mit 1. Jänner 2027 in Kraft.',
      ])
      expect(titles('Auf Grund des § 9 wird verordnet:', 'Ziel', '§ 1', '(1) Text eins.', 'Vorgangsweise zur Erreichung des Frauenanteiles von 40 %', '§ 2', '(1) Text zwei.')).toEqual([['§1', 'Ziel'], ['§2', 'Vorgangsweise zur Erreichung des Frauenanteiles von 40 %']])
    })

    it('asks each Artikel of a package for itself', () => {
      const below = [1, 2, 3, 4, 5].flatMap((n) => [`§ ${n}`, `Titel ${n}`, `(1) Text ${n}.`])
      const above = [2, 3].flatMap((n) => [`Überschrift ${n}`, `§ ${n}`, `(1) Satz ${n}.`])
      const law = titles('Der Landtag Steiermark hat beschlossen:', 'Artikel 1', 'Gesetz über das Eine', ...below, 'Artikel 2', 'Gesetz über das Andere', '§ 1', '(1) Satz 1.', ...above)
      expect(law).toEqual([...[1, 2, 3, 4, 5].map((n) => [`§${n}`, `Titel ${n}`]), ['§1', null], ['§2', 'Überschrift 2'], ['§3', 'Überschrift 3']])
    })

    it('reads a long line under „§ 1" as text where no § has a title (Burgenland\'s Gemeindegrenzen)', () => {
      expect(titles('Auf Grund des § 8 wird verordnet:', '§ 1', 'Die Gemeindegrenze zwischen der Stadtgemeinde Stadtschlaining (Nr. 34051 Neumarkt im', 'Tauchental) und der Marktgemeinde Rotenturm an der Pinka wird nach', 'Maßgabe des § 2 geändert.',
        '§ 2', '(1) Die Grundstücke sind im Plan bezeichnet.')).toEqual([['§1', null], ['§2', null]])
    })

    it('takes everything between „§ N" and its first Absatz as the title, over up to three lines', () => {
      expect(titles('Auf Grund des § 39 wird verordnet:', '§ 1', 'Öffentliche Versteigerung von Genossenschaftsjagdgebieten;', 'Versteigerungsbedingungen (Pachtbedingungen)', '(1) Der Entwurf ist vorzulegen.',
        '§ 2', 'Verarbeitung personenbezogener Daten durch die Bezirksverwaltungsbehörden und Verantwortung', 'Gemeinsam Verantwortlicher', '(1) Die Daten sind zu löschen.')).toEqual([
        ['§1', 'Öffentliche Versteigerung von Genossenschaftsjagdgebieten; Versteigerungsbedingungen (Pachtbedingungen)'],
        ['§2', 'Verarbeitung personenbezogener Daten durch die Bezirksverwaltungsbehörden und Verantwortung Gemeinsam Verantwortlicher'],
      ])
      expect(titles(LANDTAG, '§ 55', 'Zusammensetzung und Aufgaben des Intramuralen Rates in', 'Angelegenheiten der Entschädigung nach Schäden im', 'Zusammenhang mit medizinischer Behandlung', '(1) Der Rat hat fünf Mitglieder.'))
        .toEqual([['§55', 'Zusammensetzung und Aufgaben des Intramuralen Rates in Angelegenheiten der Entschädigung nach Schäden im Zusammenhang mit medizinischer Behandlung']])
      // A semicolon ends no sentence, „(1)" below the title or not (Burgenland's Landwirtschaftskammerwahlordnung, § 61).
      expect(titles(LANDTAG, '§ 60', 'Wahlakt', '(1) Text.', '§ 61', 'Zweites Ermittlungsverfahren;', 'Im zweiten Ermittlungsverfahren nehmen alle Gruppen teil.')).toEqual([['§60', 'Wahlakt'], ['§61', 'Zweites Ermittlungsverfahren;']])
      // A line that ends a sentence is the §'s text, „(1)" below it or not.
      expect(titles(LANDTAG, '§ 1', 'Dieses Gesetz gilt für alle Gemeinden.', '(1) Es tritt mit 1. Jänner 2027 in Kraft.')).toEqual([['§1', null]])
    })
  })
})
