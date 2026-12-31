import { describe, expect, it } from 'vitest'
import { headingAddress, hasReadableText, parseExplanations, splitHeading, ziffernOf } from '../server/utils/explanations/risExplanations'
import { explanationsByParagraph } from '../server/utils/explanations/explanationsJoin'

/**
 * The shapes below are the ones the corpus actually delivers
 * (`pnpm corpus:erlaeuterungen`, 465 documents of the 2024+ window): the typed
 * RIS Erläuterungen XML, the letter-spaced heading, the document that never
 * says „Besonderer Teil", the scan, and the WFA form-sheet in an Erläuterungen
 * costume.
 */
const doc = (body: string): string =>
  `<?xml version="1.0" encoding="utf-8"?><risdok xmlns="http://www.bka.gv.at"><metadaten /><nutzdaten><abschnitt nr="1" typ="ns">${body}</abschnitt></nutzdaten></risdok>`

const head = (typ: string, text: string): string => `<ueberschrift typ="${typ}" halign="c">${text}</ueberschrift>`
const text = (t: string): string => `<absatz typ="erltext" halign="j">${t}</absatz>`

describe('parseExplanations — the parts', () => {
  const standard = doc(
    head('erlz', 'Erläuterungen') +
    head('erlz', 'Allgemeiner Teil') +
    head('erll', 'Hauptgesichtspunkte des Entwurfs:') +
    text('Die Richtlinie soll umgesetzt werden.') +
    head('erll', 'Kompetenzgrundlage:') +
    text('Art. 10 Abs. 1 Z 6 B-VG.') +
    head('erlz', 'Besonderer Teil') +
    head('erlz', 'Zu Art. 1 (Änderung des Aktiengesetzes)') +
    head('erll', 'Zu Z 1 (§ 12 Abs. 3):') +
    text('Die Bestimmung entfällt.') +
    head('erll', 'Zu Z 2 (§ 12b):') +
    text('Neu eingefügt.'),
  )

  it('splits the document at the part headings the ministry typed', () => {
    const parsed = parseExplanations(standard)
    expect(parsed.general?.heading).toBe('Allgemeiner Teil')
    expect(parsed.generalInferred).toBe(false)
    expect(parsed.special?.heading).toBe('Besonderer Teil')
    expect(parsed.specialInferred).toBe(false)
    expect(parsed.general?.passages.map((p) => p.heading)).toEqual(['Hauptgesichtspunkte des Entwurfs:', 'Kompetenzgrundlage:'])
  })

  it('does not let the document title open a part of its own', () => {
    expect(parseExplanations(standard).parts.map((p) => p.heading)).toEqual(['Allgemeiner Teil', 'Besonderer Teil'])
  })

  it('keeps the Artikel heading of the Besonderer Teil on its passages, not as a part', () => {
    const passages = parseExplanations(standard).special!.passages
    expect(passages.map((p) => p.article)).toEqual(['Zu Art. 1 (Änderung des Aktiengesetzes)', 'Zu Art. 1 (Änderung des Aktiengesetzes)'])
  })

  it('reads the address out of a passage heading — the join key for the annex', () => {
    const passages = parseExplanations(standard).special!.passages
    expect(passages[0]!.items).toEqual(['Z 1'])
    expect(passages[0]!.paragraphs).toEqual(['§ 12'])
    expect(passages[1]!.paragraphs).toEqual(['§ 12b'])
  })

  it('opens a passage at every form an address is typed in, set as a heading or as text (31.12.2026)', () => {
    const forms: [string, string[], string[]][] = [
      ['Zu den §§ 8 bis 10: Die Bestimmungen regeln das Verfahren neu.', ['§ 8', '§ 9', '§ 10'], []],
      ['Zum Entfall des § 20a:', ['§ 20a'], []],
      ['Zu 24 (§ 306):', ['§ 306'], ['Z 24']],
      ['Zu Ziffer 6 (§ 5):', ['§ 5'], ['Z 6']],
    ]
    for (const [line, paragraphs, items] of forms) {
      for (const set of [head('erll', line), text(line)]) {
        const at = parseExplanations(doc(head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 1:') + text('Dazu.') + set + text('Und dazu.'))).special!.passages
        expect(at.map((p) => p.paragraphs), line).toEqual([['§ 1'], paragraphs])
        expect(at[1]!.items, line).toEqual(items)
      }
    }
    // Only a sentence on an Absatz of the § above: the § in it is where the reader is sent.
    const sent = parseExplanations(doc(head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 1:') + text('Dazu.') + head('erll', 'Zu Abs. 3 vgl. die Erläuterungen zu § 344 Abs. 4.'))).special!.passages
    expect(sent.map((p) => p.paragraphs)).toEqual([['§ 1'], []])
  })

  it('takes no sentence on an Artikel for the heading of a law', () => {
    const under = (line: string) => parseExplanations(doc(head('erlz', 'Besonderer Teil') + head('erll', 'Zu Z 5 (§ 9):') + text('Dazu.') + text(line) + text('Und dazu.') + head('erll', 'Zu Z 6 (§ 12):') + text('Folge.'))).special!.passages.map((p) => [p.article, p.paragraphs.join(), p.text.length])
    expect(under('Zu Artikel 3 ist anzumerken, dass die Frist verlängert wird.')).toEqual([[null, '§ 9', 3], [null, '§ 12', 1]])
    // Behind the colon stands the law's name, or the reasoning.
    expect(under('Zu Artikel 3: Änderung des Kraftfahrgesetzes 1967')).toEqual([[null, '§ 9', 1], ['Zu Artikel 3: Änderung des Kraftfahrgesetzes 1967', '', 1], ['Zu Artikel 3: Änderung des Kraftfahrgesetzes 1967', '§ 12', 1]])
    expect(under('Zu Artikel 3: Die Frist wird verlängert.')).toEqual([[null, '§ 9', 1], ['Zu Artikel 3:', '', 2], ['Zu Artikel 3:', '§ 12', 1]])
  })

  it('matches part headings through numbering and letter-spacing', () => {
    // „E r l ä u t e r u n g e n" and „I. Allgemeiner Teil" both occur in the
    // corpus; RIS collapses the spacing to single spaces before we see it.
    const parsed = parseExplanations(
      doc(head('erlz', 'E r l ä u t e r u n g e n') + head('erlz', 'I. Allgemeiner Teil') + text('Zweck des Entwurfs.') + head('erlz', 'II. Besonderer Teil') + head('erll', 'Zu § 1:') + text('Dazu.')),
    )
    expect(parsed.general?.heading).toBe('I. Allgemeiner Teil')
    expect(parsed.special?.heading).toBe('II. Besonderer Teil')
    expect(parsed.parts).toHaveLength(2)
  })
})

describe('parseExplanations — the documents that break the tidy rule', () => {
  it('takes unlabelled prose as the general part, and says that it inferred it', () => {
    const parsed = parseExplanations(doc(text('Derzeit haben Studierende aus der Ukraine keinen Beitrag zu entrichten.') + text('Das soll verlängert werden.')))
    expect(parsed.generalInferred).toBe(true)
    expect(parsed.general?.passages[0]!.text).toHaveLength(2)
  })

  it('refuses the inference where a WFA form-sheet sits in the same document', () => {
    // Printing „Ziel(e) — Inhalt — Maßnahmen" as the ministry's reasoning would
    // put a form in place of the argument.
    const parsed = parseExplanations(doc(head('erlz', 'Ziel(e)') + text('Anhebung der Grenze.') + head('erlz', 'Inhalt') + text('Eine Tabelle.')))
    expect(parsed.general).toBeNull()
    expect(parsed.parts.map((p) => p.kind)).toEqual(['wfa', 'wfa'])
  })

  it('refuses the inference where the ministry named its parts but named none of them general', () => {
    const parsed = parseExplanations(doc(head('erlz', 'Zu den einzelnen Bestimmungen') + text('Dazu.')))
    expect(parsed.general).toBeNull()
  })

  it('divides a document that runs from general prose into "Zu § 1:" with no divider', () => {
    // The EABG shape: 106.262 characters under „Allgemeiner Teil", all but
    // three passages per-§ commentary.
    const parsed = parseExplanations(
      doc(
        head('erlz', 'Allgemeiner Teil') +
        head('erll', 'Hintergrund:') +
        text('Warum das Gesetz kommt.') +
        head('erll', 'Zu § 1:') +
        text('Begriffsbestimmungen.') +
        head('erll', 'Zu § 2:') +
        text('Anwendungsbereich.'),
      ),
    )
    expect(parsed.general?.passages.map((p) => p.heading)).toEqual(['Hintergrund:'])
    expect(parsed.specialInferred).toBe(true)
    expect(parsed.special?.passages.map((p) => p.heading)).toEqual(['Zu § 1:', 'Zu § 2:'])
  })

  it('does not divide on a topic heading that merely cites a §', () => {
    const parsed = parseExplanations(doc(head('erlz', 'Allgemeiner Teil') + head('erll', 'Zum Verhältnis zu § 5 DSG:') + text('Dazu.')))
    expect(parsed.special).toBeNull()
    expect(parsed.general?.passages).toHaveLength(1)
  })

  it('reads a scan as a scan, not as an Erläuterung whose text is a GIF path', () => {
    // The whole Budgetbegleitgesetz 2027-2028 arrives like this.
    const scan = doc(
      '<absatz typ="abbobj"><binary datatype="gif"><src>/Dokumente/Begut/BEGUT_04AE/Temp77ec.0001.gif</src></binary></absatz>' +
      '<absatz typ="abbobj"><binary datatype="gif"><src>/Dokumente/Begut/BEGUT_04AE/Temp77ec.0002.gif</src></binary></absatz>',
    )
    const parsed = parseExplanations(scan)
    expect(hasReadableText(parsed)).toBe(false)
    expect(parsed.general).toBeNull()
    expect(parsed.parts[0]?.dropped).toBe(2)
  })

  it('counts a table out of the prose instead of printing its cells as sentences', () => {
    const parsed = parseExplanations(
      doc(head('erlz', 'Allgemeiner Teil') + text('Der Entwurf sieht Folgendes vor.') + '<table><tr><td><absatz typ="tabtext">2026</absatz></td><td><absatz typ="tabtext">4,9 %</absatz></td></tr></table>'),
    )
    expect(parsed.general?.passages[0]!.text).toEqual(['Der Entwurf sieht Folgendes vor.'])
    expect(parsed.general?.dropped).toBe(2)
  })
})

describe('parseExplanations — the part heading one level down', () => {
  it('reads "Allgemeiner Teil:" typed as erll as the division it is', () => {
    // Studienbeitragsverordnung: the ressort divides the document, but types
    // the two names as passage headings. Read as passages they left the
    // general part ending on an empty „Besonderer Teil:".
    const parsed = parseExplanations(
      doc(
        head('erll', 'Allgemeiner Teil:') +
        text('Ukrainische Studierende sollen weiter befreit bleiben.') +
        head('erll', 'Besonderer Teil:') +
        head('erll', 'Zu § 1:') +
        text('Dazu.'),
      ),
    )
    expect(parsed.general?.heading).toBe('Allgemeiner Teil:')
    expect(parsed.generalInferred).toBe(false)
    expect(parsed.special?.heading).toBe('Besonderer Teil:')
    expect(parsed.general?.passages.every((p) => p.heading !== 'Besonderer Teil:')).toBe(true)
  })

  it('promotes those two names only — every other erll stays a passage', () => {
    const parsed = parseExplanations(
      doc(head('erlz', 'Allgemeiner Teil') + head('erll', 'Kompetenzgrundlage:') + text('Art. 10 B-VG.')),
    )
    expect(parsed.parts).toHaveLength(1)
    expect(parsed.general?.passages.map((p) => p.heading)).toEqual(['Kompetenzgrundlage:'])
  })
})

describe('explanationsByParagraph — die Passage an ihrem Paragraphen', () => {
  const articles = (...as: { numeral: string | null; key: string }[]) =>
    as.map((a, index) => ({ index, number: a.numeral ? `Artikel ${a.numeral}` : null, numeral: a.numeral, title: a.key, key: a.key, amends: true, bgbl: null, clause: null }))

  const besonderer = (body: string) => parseExplanations(doc(head('erlz', 'Besonderer Teil') + body))

  it('trägt den Gesetzesschlüssel der Zeilen, auch wenn das Paket nur ein Gesetz hat', () => {
    // The annex carries its rows under the Artikel key as soon as there is
    // one — „null, wenn nur ein Gesetz" was the first version, and on the
    // Honigverordnung it hit 0 of 9.
    const parsed = besonderer(head('erll', 'Zu Z 1 (§ 3 Z 2):') + text('Dazu.'))
    const only = articles({ numeral: null, key: 'Honigverordnung, Änderung' })
    expect(explanationsByParagraph(parsed, only)).toEqual([
      { law: 'Honigverordnung, Änderung', para: '3', heading: 'Zu Z 1 (§ 3 Z 2):', text: ['Dazu.'] },
    ])
  })

  it('hält den Titel über „Artikel 1" nicht für ein zweites Gesetz (30.12.2026)', () => {
    // BEGUT_BDAC7BE6: „Bundesgesetz, mit dem das Bundesgesetz über das Herstellen … geändert wird" above a single Artikel 1.
    const parsed = besonderer(head('erll', 'Zu § 9 (Kontrolle)') + text('Dazu.'))
    const title = { ...articles({ numeral: null, key: 'Bundesgesetz, mit dem das Tabakgesetz geändert wird' })[0]!, amends: false }
    const [one, two] = articles({ numeral: '1', key: 'Änderung des Tabakgesetzes' }, { numeral: '2', key: 'Änderung des KommAustria-Gesetzes' })
    expect(explanationsByParagraph(parsed, [title, one!]).map((e) => [e.law, e.para])).toEqual([['Änderung des Tabakgesetzes', '9']])
    // Two laws below it: still nobody says which one § 9 is of.
    expect(explanationsByParagraph(parsed, [title, one!, two!])).toEqual([])
    // CE31DEAA prints no „Artikel 1": the title heads the first law.
    expect(explanationsByParagraph(parsed, [title, two!])).toEqual([])
  })

  it('liest die Artikelüberschrift des Besonderen Teils, auch als Passage gesetzt', () => {
    // Berufsrechts-Änderungsgesetz 2024: „Zu Art. 1 (Änderung der
    // Notariatsordnung)" stands as `erll`, not as `erlz`.
    const parsed = besonderer(
      head('erll', 'Zu Art. 1 (Änderung der Notariatsordnung)') +
      head('erll', 'Zu Z 1 (§ 7 Abs. 1 Z 3 NO)') +
      text('Dazu.') +
      head('erll', 'Zu Art. 2 (Änderung der Rechtsanwaltsordnung)') +
      head('erll', 'Zu Z 1 (§ 7)') +
      text('Und dazu.'),
    )
    const pack = articles({ numeral: '1', key: 'Änderung der Notariatsordnung' }, { numeral: '2', key: 'Änderung der Rechtsanwaltsordnung' })
    expect(explanationsByParagraph(parsed, pack)).toEqual([
      { law: 'Änderung der Notariatsordnung', para: '7', heading: 'Zu Z 1 (§ 7 Abs. 1 Z 3 NO)', text: ['Dazu.'] },
      { law: 'Änderung der Rechtsanwaltsordnung', para: '7', heading: 'Zu Z 1 (§ 7)', text: ['Und dazu.'] },
    ])
  })

  it('liest das Gesetz am Kürzel hinter dem §, wo keine Überschrift den Artikel nennt', () => {
    // 97 d.B. XXVIII: twelve Begründungen „Zu § 1 EheG:", „Zu § 45 EPG:", and no Artikel heading.
    const parsed = besonderer(head('erll', 'Zu § 1 EheG:') + text('Ehefähigkeit.') + head('erll', 'Zu § 45 EPG:') + text('Inkrafttreten.') + head('erll', 'Zu § 7 ABGB:') + text('Fremd.') + head('erll', 'Zu § 8:') + text('Offen.'))
    const [ehe, epg] = articles({ numeral: '1', key: 'Änderung des Ehegesetzes' }, { numeral: '2', key: 'Änderung des Eingetragene Partnerschaft-Gesetzes' })
    const pack = [{ ...ehe!, clause: { name: 'Ehegesetz', abbreviation: null } }, { ...epg!, clause: { name: 'Eingetragene Partnerschaft-Gesetz', abbreviation: 'EPG' } }]
    expect(explanationsByParagraph(parsed, pack).map((e) => [e.law, e.para])).toEqual([['Änderung des Ehegesetzes', '1'], ['Änderung des Eingetragene Partnerschaft-Gesetzes', '45']])
  })

  it('liest, was vor dem ersten genannten Gesetz steht, als das erste, wenn das genannte das zweite ist', () => {
    // BEGUT_B483FDDC: §§ 1 to 66 of the Tabak- und Nikotinsucht-Gesetz, then „Zu Artikel 2 bis 4".
    const read = (named: string) => besonderer(head('erll', 'Zu § 1 (Ziel)') + text('Schutz.') + head('erlz', named) + head('erll', 'Zu § 7:') + text('Folge.'))
    const pack = articles({ numeral: '1', key: 'Tabak- und Nikotinsucht-Gesetz' }, { numeral: '2', key: 'Änderung des Arzneimittelgesetzes' }, { numeral: '3', key: 'Änderung des ORF-Gesetzes' })
    const placed = (named: string) => explanationsByParagraph(read(named), pack).map((e) => [e.law, e.para])
    expect(placed('Zu Artikel 2 (Änderung des Arzneimittelgesetzes)')).toEqual([['Tabak- und Nikotinsucht-Gesetz', '1'], ['Änderung des Arzneimittelgesetzes', '7']])
    // The third law named first leaves two it may belong to; the first one named says nothing about what stands before it.
    expect(placed('Zu Artikel 3 (Änderung des ORF-Gesetzes)')).toEqual([['Änderung des ORF-Gesetzes', '7']])
    expect(placed('Zu Artikel 1 (Tabak- und Nikotinsucht-Gesetz)')).toEqual([['Tabak- und Nikotinsucht-Gesetz', '7']])
  })

  /** The social-insurance package the headings over several Artikel come from. */
  const insurance = articles({ numeral: '1', key: 'ASVG' }, { numeral: '2', key: 'GSVG' }, { numeral: '3', key: 'BSVG' })
  const placed = (...headings: string[]) =>
    headings.map((h) => explanationsByParagraph(besonderer(head('erll', h) + text('Gleichlautend.')), insurance).map((e) => `${e.law} ${e.para}`))

  it('stellt eine Überschrift über mehrere Artikel zum § jedes Gesetzes, das sie nennt (31.12.2026)', () => {
    // Under the first Artikel alone (the ASVG) the GSVG's § 36 would stand at
    // the ASVG's § 36, and from 19.11.2026 on it stood nowhere.
    expect(placed(
      'Zu Art. 1 Z 20, Art. 2 Z 16 und Art. 3 Z 10 (§ 70a Abs. 1 ASVG; § 36 Abs. 1 GSVG; § 33c Abs. 1 BSVG):',
      // Two RIS SV-Novelle Erläuterungen of 2026 write „Art.1 Z22", with no
      // space and no word boundary between „Z" and its number.
      'Zu Art.1 Z22 bis 24, Art.2 Z8 und 9 sowie Art.3 Z4 (§ 70a ASVG; § 36 GSVG; § 33c BSVG):',
      // BEGUT_CF28D2C0, 196B9BA1, 2048 d.B. and 644 d.B. XXVII.
      'Zu Art. 1 Z 1 und 3 sowie Art. 2 bis 3 (§§ 51 Abs. 7 und 248c Abs. 1 ASVG; § 27 Abs. 6 GSVG; § 24 BSVG):',
      'Zu Art. 1 bis 2 jeweils Z 3 und Art. 3 jeweils Z 5 (§ 1 ASVG; § 2 GSVG; § 3 BSVG):',
      'Zu Artikel 2 und 3 (§ 11a GSVG und § 18a BSVG):',
      // BEGUT_E6585697: a bracket behind each Artikel.
      'Zu Art. 1 Z 1 (§ 6 Abs. 2 ASVG) und zu Art. 2 Z 1 (§ 6a Abs. 2 GSVG):',
    )).toEqual([
      ['ASVG 70a', 'GSVG 36', 'BSVG 33c'],
      ['ASVG 70a', 'GSVG 36', 'BSVG 33c'],
      ['ASVG 51', 'ASVG 248c', 'GSVG 27', 'BSVG 24'],
      ['ASVG 1', 'GSVG 2', 'BSVG 3'],
      ['GSVG 11a', 'BSVG 18a'],
      ['ASVG 6', 'GSVG 6a'],
    ])
  })

  it('verwirft sie, wo sie nicht sagt, welcher § zu welchem Gesetz gehört', () => {
    expect(placed(
      'Zu Art. 1, 2 und 3 (§ 5):',
      'Zu Art. 1 Z 2 und Art. 2 Z 3 (§ 5 und § 7):',
      'Zu Art. 1 bis 3 (§ 1 ASVG; § 2 GSVG):',
      'Zu Art. 1 Z 2 und Art. 7 Z 3 (§ 5 ASVG; § 7 B-KUVG):',
    )).toEqual([[], [], [], []])
    // The draft's own instruction gives Artikel 2 another abbreviation.
    const swapped = insurance.map((a) => (a.key === 'GSVG' ? { ...a, clause: { name: 'Gewerbliches Sozialversicherungsgesetz', abbreviation: 'GSVG' } } : a))
    const parsed = besonderer(head('erll', 'Zu Art. 1 und 2 (§ 5 ASVG; § 7 BSVG):') + text('Gleichlautend.'))
    expect(explanationsByParagraph(parsed, swapped)).toEqual([])
  })

  it('zählt einen bloß zitierten Artikel nicht mit', () => {
    expect(placed('Zu Art. 2 Z 1 (§ 2 GSVG) - vgl. Art. 6 DSGVO:', 'Zu Art. 2 Z 1, 3 und 5 (§ 2 GSVG) und Art. 6 DSGVO:', 'Zu Artikel 3 (§ 5), vgl. Art. 4 und 5 DSGVO:')).toEqual([['GSVG 2'], ['GSVG 2'], ['BSVG 5']])
  })

  it('verwirft eine Passage, deren Gesetz im Mehrgesetzespaket unbestimmt bleibt', () => {
    const parsed = besonderer(head('erll', 'Zu Z 1 (§ 7):') + text('Dazu.'))
    const pack = articles({ numeral: '1', key: 'Änderung der Notariatsordnung' }, { numeral: '2', key: 'Änderung der Rechtsanwaltsordnung' })
    expect(explanationsByParagraph(parsed, pack)).toEqual([])
  })

  it('hängt eine Passage über mehrere §§ an jeden von ihnen, Bereiche eingeschlossen', () => {
    const parsed = besonderer(head('erll', 'Zu Z 3 bis 6 (§§ 23 bis 25 NO):') + text('Dazu.'))
    const only = articles({ numeral: null, key: 'NO' })
    expect(explanationsByParagraph(parsed, only).map((e) => e.para)).toEqual(['23', '24', '25'])
  })

  it('liest einen nach Kapiteln gezählten § ganz, wie die Zeilen ihn tragen', () => {
    // 707EA278: read as „§ 1", no passage of Kapitel 1 found its block once
    // the rows were keyed „1.01". A point that ends the designation stays out.
    const parsed = besonderer(
      head('erll', 'Zu Z 2 (§ 1.01 lit. b Z 1) und Z 3 (§ 1.01 lit. b Z 3 und 4):') +
      text('Dazu.') +
      head('erll', 'Zu Z 13 (§ 30):') +
      text('Und dazu.'),
    )
    const only = articles({ numeral: null, key: 'V' })
    expect(explanationsByParagraph(parsed, only).map((e) => e.para)).toEqual(['1.01', '30'])
    expect(headingAddress('Zu § 5. und § 31Abs. 3:').paragraphs).toEqual(['§ 5', '§ 31'])
  })

  it('macht aus „Zu Art. 2 Z 1 (§ 7)" keine Artikelüberschrift — sie erklärt einen §', () => {
    const parsed = besonderer(head('erll', 'Zu Art. 2 Z 1 (§ 7):') + text('Dazu.'))
    const pack = articles({ numeral: '1', key: 'Änderung der Notariatsordnung' }, { numeral: '2', key: 'Änderung der Rechtsanwaltsordnung' })
    expect(explanationsByParagraph(parsed, pack)).toEqual([
      { law: 'Änderung der Rechtsanwaltsordnung', para: '7', heading: 'Zu Art. 2 Z 1 (§ 7):', text: ['Dazu.'] },
    ])
  })
})

describe('explanationsByParagraph — die Unterpassagen eines § (30.12.2026)', () => {
  const law = (key: string, amends: boolean, numeral: string | null = null, index = 0) => ({ index, number: numeral ? `Artikel ${numeral}` : null, numeral, title: key, key, amends, bgbl: null, clause: null })
  const besonderer = (...passages: [string, string?][]) =>
    parseExplanations(doc(head('erlz', 'Besonderer Teil') + passages.map(([h, t]) => head('erll', h) + (t ? text(t) : '')).join('')))
  const placed = (parsed: ReturnType<typeof parseExplanations>, ...articles: ReturnType<typeof law>[]) =>
    explanationsByParagraph(parsed, articles).map((e) => `§ ${e.para} ${e.heading} ${e.text.join(' ')}`.trim())

  it('stellt „Zu Abs. 1:" an den § darüber, mit dessen Überschrift, auch wenn sie selbst keinen Text hat', () => {
    // 149/ME XXVIII (IG-L 2027): § 2 is explained in 48 such passages.
    const parsed = besonderer(['Zu § 1 (Ziele):', 'Ziel.'], ['Zu § 2 (Begriffsbestimmungen):'], ['Zu Abs. 1 (Luft):', 'Luft.'], ['Zu Abs. 2:', 'Schadstoff.'], ['Zu § 5:', 'Frist.'], ['Zu Abs. 2 bis 5:', 'Zuständig.'], ['Zu § 6:'], ['Zu § 7:', 'Sieben.'])
    expect(placed(parsed, law('IG-L 2027', false))).toEqual([
      '§ 1 Zu § 1 (Ziele): Ziel.',
      '§ 2 Zu § 2 (Begriffsbestimmungen):',
      '§ 2 Zu Abs. 1 (Luft): Luft.',
      '§ 2 Zu Abs. 2: Schadstoff.',
      '§ 5 Zu § 5: Frist.',
      '§ 5 Zu Abs. 2 bis 5: Zuständig.',
      '§ 7 Zu § 7: Sieben.',
    ])
  })

  it('stellt sie nur an den § der Überschrift, dessen Absatz sie erklärt', () => {
    // BEGUT_24E5B4AA: § 323 is named for its Abs. 89 alone, the Inkrafttreten.
    const bao = law('BAO', true)
    expect(placed(besonderer(['Zu Z 2 und 31 (§ 83 und § 323 Abs. 89):'], ['Zu Abs. 1:', 'Vollmacht.']), bao)).toEqual(['§ 83 Zu Z 2 und 31 (§ 83 und § 323 Abs. 89):', '§ 83 Zu Abs. 1: Vollmacht.'])
    expect(placed(besonderer(['Zu Z 25 und 31 (§ 274 Abs. 1 Z 1 und 2 und § 323 Abs. 87):'], ['Zu Abs. 1a:', 'Gleichklang.']), bao)).toEqual([
      '§ 274 Zu Z 25 und 31 (§ 274 Abs. 1 Z 1 und 2 und § 323 Abs. 87):',
      '§ 274 Zu Abs. 1a: Gleichklang.',
    ])
  })

  it('stellt „Zu Z 1:", „Zu Z 2:" an den § darüber, wo die Zählung des Gesetzes schon weiter ist', () => {
    // BEGUT_E811DCEF: seven requirements of § 54e Abs. 3a, between „Zu Z 6 (§ 54e …)" and „Zu Z 7 (§ 54f …)".
    const amg = law('AMD-G', true)
    const run: [string, string?][] = [['Zu Abs. 3a:', 'Vorgaben.'], ['Zu Z 1:', 'Trennung.'], ['Zu Z 2:', 'Anonymität.'], ['Zu Abs. 3b:', 'Maßstab.']]
    expect(placed(besonderer(['Zu Z 1 (§ 2):', 'Begriff.'], ['Zu Z 6 (§ 54e Abs. 3a und 3b):', 'Alter.'], ...run, ['Zu Z 7 (§ 54f):', 'Folge.']), amg)).toEqual([
      '§ 2 Zu Z 1 (§ 2): Begriff.',
      '§ 54e Zu Z 6 (§ 54e Abs. 3a und 3b): Alter.',
      '§ 54e Zu Abs. 3a: Vorgaben.',
      '§ 54e Zu Z 1: Trennung.',
      '§ 54e Zu Z 2: Anonymität.',
      '§ 54e Zu Abs. 3b: Maßstab.',
      '§ 54f Zu Z 7 (§ 54f): Folge.',
    ])
    // Without a Z 1 of the law before it, or with the count going on below, it is an instruction.
    expect(placed(besonderer(['Zu Z 6 (§ 54e):', 'Alter.'], ['Zu Z 1:', 'Titel.'], ['Zu Z 7 (§ 54f):', 'Folge.']), amg)).not.toContain('§ 54e Zu Z 1: Titel.')
    expect(placed(besonderer(['Zu Z 1 (§ 2):', 'Begriff.'], ['Zu Z 6 (§ 54e):', 'Alter.'], ['Zu Z 1:', 'Titel.'], ['Zu Z 2 (§ 3):', 'Zweites Gesetz.']), amg)).not.toContain('§ 54e Zu Z 1: Titel.')
  })

  it('stellt ein Thema an den § darüber, der selbst keinen Text hat, und sonst nirgends hin', () => {
    // BEGUT_F2F0AF89: „Hintergrund der e-evidence VO" is the reasoning of §§ 2 and 56.
    const parsed = besonderer(['Zu Z 6 und 19 (§ 2 Abs. 2 und § 56):'], ['Hintergrund der VO', 'Vorgeschichte.'], ['Zu Z 20 (§ 57):', 'Frist.'], ['Allgemeines:', 'Zum Folgenden.'])
    expect(placed(parsed, law('EU-JZG', true))).toEqual([
      '§ 2 Zu Z 6 und 19 (§ 2 Abs. 2 und § 56):',
      '§ 2 Hintergrund der VO Vorgeschichte.',
      '§ 56 Zu Z 6 und 19 (§ 2 Abs. 2 und § 56):',
      '§ 56 Hintergrund der VO Vorgeschichte.',
      '§ 57 Zu Z 20 (§ 57): Frist.',
    ])
    expect(placed(besonderer(['Zu § 4:'], ['Zu Anlage 1:', 'Anderes.'], ['Allgemeines:', 'Zur Anlage.']), law('G', true))).toEqual([])
    expect(placed(besonderer(['Zu § 4:'], ['Zu Abs. 1:', 'Eins.'], ['Allgemeines:', 'Zum Folgenden.']), law('G', true))).toEqual(['§ 4 Zu § 4:', '§ 4 Zu Abs. 1: Eins.'])
  })

  it('nimmt „Zu Z 3:" nur in einem neuen Gesetz als Ziffer des § darüber', () => {
    const parsed = besonderer(['Zu § 4:'], ['Zu Z 1:', 'Eins.'])
    expect(placed(parsed, law('Neue Verordnung', false))).toEqual(['§ 4 Zu § 4:', '§ 4 Zu Z 1: Eins.'])
    expect(placed(parsed, law('Novelle', true))).toEqual([])
    expect(placed(besonderer(['Zu Z 4 (§ 4):', 'Vier.'], ['Zu Z 5:', 'Fünf.']), law('Neue Verordnung', false))).toEqual(['§ 4 Zu Z 4 (§ 4): Vier.'])
  })

  it('beendet den Lauf an einer Anlage, einer Ziffer, einem Abschnitt, einem Artikel und einem verworfenen Gesetz', () => {
    for (const between of ['Zu Anlage 1:', 'Zu Z 12:', 'Zum 3. Abschnitt:']) {
      expect(placed(besonderer(['Zu § 4:', 'Vier.'], [between, 'Anderes.'], ['Zu Abs. 1:', 'Eins.']), law('G', true))).toEqual(['§ 4 Zu § 4: Vier.'])
    }
    const pack = [law('ASVG', true, '1', 0), law('GSVG', true, '2', 1)]
    expect(placed(besonderer(['Zu Art. 1 Z 2 (§ 4):', 'Vier.'], ['Zu Artikel 2'], ['Zu Abs. 1:', 'Eins.']), ...pack)).toEqual(['§ 4 Zu Art. 1 Z 2 (§ 4): Vier.'])
    expect(placed(besonderer(['Zu Art. 1 Z 2 und Art. 2 Z 3 (§ 4 ASVG; § 5 GSVG):'], ['Zu Abs. 1:', 'Eins.']), ...pack)).toEqual([])
  })
})

describe('parseExplanations — wo der Besondere Teil anders gesetzt ist (30.12.2026)', () => {
  const specialOf = (body: string) => parseExplanations(doc(body)).special?.passages.map((p) => `${p.article ?? '–'} | ${p.heading ?? '–'} | ${p.text.join(' ')}`)

  it('behält die Artikelüberschrift direkt über „Besonderer Teil" und nimmt sie aus dem Allgemeinen Teil', () => {
    // BEGUT_B1484CC2: „Zu Art. 1 (…)" stands between the two parts.
    const parsed = parseExplanations(
      doc(head('erlz', 'Allgemeiner Teil') + head('erll', 'Kompetenzgrundlage:') + text('Art. 10 B-VG.') + head('para', 'Zu Art. 1 (Politische-Werbung-Gesetz)') + head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 1:') + text('Zweck.')),
    )
    expect(parsed.special?.passages).toMatchObject([{ article: 'Zu Art. 1 (Politische-Werbung-Gesetz)', heading: 'Zu § 1:' }])
    expect(parsed.general?.passages.map((p) => p.heading)).toEqual(['Kompetenzgrundlage:'])
  })

  it('liest den Allgemeinen Teil auch mit einem Tippfehler in der Überschrift', () => {
    // BEGUT_529A9F4B: „Allgemeinter Teil".
    const parsed = parseExplanations(doc(head('erlz', 'Allgemeinter Teil') + text('Ziel.') + head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 1:') + text('Zweck.')))
    expect(parsed.general?.passages.map((p) => p.text)).toEqual([['Ziel.']])
    expect(parsed.generalInferred).toBe(false)
  })

  it('liest einen Besonderen Teil je Artikel als einen', () => {
    // BEGUT_0F9A8F06, 6E101FAC; 8A3D27A1 names the Artikel in brackets.
    expect(
      specialOf(
        head('erlz', 'Allgemeiner Teil') + text('Ziel.') +
        head('erlz', 'Zu Artikel 1 (AEV Futtermittel)') + head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 1') + text('Eins.') +
        head('erlz', 'Zu Artikel 3 (AEV Fischwirtschaft)') + head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 1') + text('Drei.'),
      ),
    ).toEqual(['Zu Artikel 1 (AEV Futtermittel) | Zu § 1 | Eins.', 'Zu Artikel 3 (AEV Fischwirtschaft) | Zu § 1 | Drei.'])
    expect(specialOf(head('erll', 'Besonderer Teil (Artikel I):') + head('erll', 'Zu Z 1 (§ 7):') + text('A.') + head('erll', 'Besonderer Teil (Artikel II):') + head('erll', 'Zu Z 1 (§ 17):') + text('B.'))).toEqual([
      'Artikel I | Zu Z 1 (§ 7): | A.',
      'Artikel II | Zu Z 1 (§ 17): | B.',
    ])
  })

  it('teilt ein Dokument ohne „Besonderer Teil" unter seinen Artikelüberschriften', () => {
    // The Erneuerbaren-Ausbau-Beschleunigungsgesetz (7EBA9C5C): 83 entries at its §§, none before.
    const parsed = parseExplanations(
      doc(text('Allgemeines.') + head('erll', 'Zu Artikel 1: Erneuerbaren-Ausbau-Beschleunigungsgesetz') + head('erll', 'Zu § 1:') + text('Eins.') + head('erll', 'Zu Artikel 2: Erneuerbaren-Ausbau-Gesetz') + text('Einleitung.') + head('erll', 'Zu Z 1 (§ 2):') + text('Zwei.')),
    )
    expect(parsed.general?.passages).toMatchObject([{ heading: null, text: ['Allgemeines.'] }])
    expect(parsed.special?.passages).toMatchObject([
      { article: 'Zu Artikel 1: Erneuerbaren-Ausbau-Beschleunigungsgesetz', heading: 'Zu § 1:' },
      { article: 'Zu Artikel 2: Erneuerbaren-Ausbau-Gesetz', heading: null, text: ['Einleitung.'] },
      { article: 'Zu Artikel 2: Erneuerbaren-Ausbau-Gesetz', heading: 'Zu Z 1 (§ 2):' },
    ])
  })

  it('stellt ein Dokument, das nur aus adressierten Passagen besteht, auch an seine §§', () => {
    // BEGUT_BACDB992 showed the one heading „Artikel 1 (Apothekengesetz):" as its general part.
    const parsed = parseExplanations(doc(head('entwurf', 'Entwurf') + head('erlz', 'Erläuterungen') + head('erll', 'Artikel 1 (Apothekengesetz):') + head('erll', 'Zu Z 1 (§ 5 Abs. 2):') + text('Impfen.')))
    expect(parsed.general?.passages.map((p) => p.heading)).toEqual(['Artikel 1 (Apothekengesetz):', 'Zu Z 1 (§ 5 Abs. 2):'])
    expect(parsed.special?.passages).toMatchObject([{ article: 'Artikel 1 (Apothekengesetz):', heading: 'Zu Z 1 (§ 5 Abs. 2):', text: ['Impfen.'] }])
  })

  it('findet die adressierten Passagen auch unter einem anderen Namen', () => {
    // FE49FAAD, 00E461DA, 851FA896.
    const parsed = parseExplanations(doc(head('erlz', 'Allgemeines') + text('Ziel.') + head('erlz', 'Zu den einzelnen Bestimmungen') + head('erll', 'Zu § 1:') + text('Eins.')))
    expect(parsed.general).toBeNull()
    expect(parsed.special?.passages).toMatchObject([{ heading: 'Zu § 1:', text: ['Eins.'] }])
    expect(specialOf(head('erlz', 'Zu Artikel 1 (Änderung des UStG)') + head('erll', 'Zu Z 1 (§ 10):') + text('Zehn.'))).toEqual(['Zu Artikel 1 (Änderung des UStG) | Zu Z 1 (§ 10): | Zehn.'])
    expect(specialOf(head('erlz', 'Zum X. Abschnitt:') + head('erll', 'Zu Art. X1 (Änderung des ZDG):') + head('erll', 'Zu Z 1 (§ 3):') + text('Drei.'))).toEqual(['Zu Art. X1 (Änderung des ZDG): | Zu Z 1 (§ 3): | Drei.'])
  })

  it('trennt die Gesetze auch dort, wo ein Titel einen § nennt', () => {
    // BEGUT_D19D1A6E: the Begründung of Artikel 4 stood at the §§ of Artikel 3.
    const titled = 'Zu Artikel 4 (Änderung der Verordnung zur Datenübermittlung gemäß § 107 Abs. 8 EStG 1988 betreffend Leitungsrechte):'
    expect(specialOf(head('erlz', 'Besonderer Teil') + head('erll', 'Zu Artikel 3 (Änderung der Barbewegungs-VO):') + head('erll', titled) + head('erll', 'Zu Z 1 (§ 2):') + text('Zwei.'))).toEqual([`${titled} | Zu Z 1 (§ 2): | Zwei.`])
    // A passage about a § stays one, whatever its brackets open with (A60FB26E, 5668ECAF).
    for (const heading of ['Artikel 7 (§ 31 VbVG)', 'Zu Art. 1 (§ 2):', 'Zu Art. 2 (Überschrift zu § 5):']) {
      expect(specialOf(head('erlz', 'Besonderer Teil') + head('erll', heading) + text('Text.'))).toEqual([`– | ${heading} | Text.`])
    }
  })

  it('liest einen zitierten Artikel nicht als Artikelüberschrift', () => {
    // BEGUT_DC253FF4: a sentence typed as a heading took the law from the passages after it.
    expect(specialOf(head('erlz', 'Besonderer Teil') + head('erlz', 'Zu Artikel 4 (Wettbewerbsgesetz)') + head('erll', 'Art. 22 EMFG verpflichtet die Mitgliedstaaten, Regelungen vorzusehen.') + head('erll', 'Zu Z 2 (§ 10):') + text('Zehn.'))?.at(-1)).toBe(
      'Zu Artikel 4 (Wettbewerbsgesetz) | Zu Z 2 (§ 10): | Zehn.',
    )
  })
})

describe('parseExplanations — ein Satz, der als Überschrift gesetzt ist (30.12.2026)', () => {
  const passages = (body: string) => parseExplanations(doc(head('erlz', 'Besonderer Teil') + body)).special?.passages.map((p) => [p.heading, p.paragraphs, p.text])

  it('gehört zur Passage darüber und nicht an die §§, die er zitiert', () => {
    // C9055EC9: the whole reasoning of Z 2 is one line typed as a heading.
    const sentence = 'Für den Bereich der Nachsichten gem. § 109 Abs. 10 SchFG erfolgt eine Begriffsanpassung.'
    expect(passages(head('erll', 'Zu Z 2 (§ 16 Abs. 1)') + head('erll', sentence) + head('erll', 'Zu Z 3 (§ 17):') + text('Text.'))).toEqual([
      ['Zu Z 2 (§ 16 Abs. 1)', ['§ 16'], [sentence]],
      ['Zu Z 3 (§ 17):', ['§ 17'], ['Text.']],
    ])
    // CD3C21EF opens such a sentence with „Zur …", COO_2026 prints two words, A93F21DF runs on to a list.
    expect(passages(head('erll', 'Zu § 5:') + text('Eins.') + head('erll', 'Zur Überführung des § 64 Abs. 3a wird vorgeschlagen, Verfahren fortzuführen.') + head('erll', 'Redaktionelle Berichtigung.'))).toEqual([
      ['Zu § 5:', ['§ 5'], ['Eins.', 'Zur Überführung des § 64 Abs. 3a wird vorgeschlagen, Verfahren fortzuführen.', 'Redaktionelle Berichtigung.']],
    ])
    expect(passages(head('erll', 'Zu § 39') + head('erll', 'Abs. 2 setzt in Ergänzung des § 6 Abs. 2 weitere Ausnahmen der Richtlinie um:') + text('Z 1 setzt Art. 3 um.'))).toEqual([
      ['Zu § 39', ['§ 39'], ['Abs. 2 setzt in Ergänzung des § 6 Abs. 2 weitere Ausnahmen der Richtlinie um:', 'Z 1 setzt Art. 3 um.']],
    ])
  })

  it('gibt die Adresse frei, die an seinem Ende steht', () => {
    // C6C19BE4: § 20 is explained behind the last sentence on § 19.
    expect(passages(head('erll', 'Zu § 19 (Vertriebene)') + head('erll', 'Dies gilt nicht nach § 6 Abs. 2. Zu § 20 (Sonstige Drittstaatsangehörige)') + text('Zwanzig.'))).toEqual([
      ['Zu § 19 (Vertriebene)', ['§ 19'], ['Dies gilt nicht nach § 6 Abs. 2.']],
      ['Zu § 20 (Sonstige Drittstaatsangehörige)', ['§ 20'], ['Zwanzig.']],
    ])
  })

  it('erklärt vor der ersten Adresse keinen §, und eine Überschrift bleibt eine', () => {
    expect(passages(head('erll', 'Nach § 2 Abs. 1 Z 19 gelten Trittroller als Kleinfahrzeuge.') + text('Mehr.'))).toEqual([
      [null, [], ['Nach § 2 Abs. 1 Z 19 gelten Trittroller als Kleinfahrzeuge.', 'Mehr.']],
    ])
    for (const heading of ['§ 4:', 'Zu Z 5.', 'Abs. 1:', 'Z 9 bis 11 (§ 21h Abs. 6 Z 1 lit. e, Z 2 lit. i und j):', 'Zur Überschrift von § 26 und zur Einfügung des neuen Abs. 3:', '2. Abschnitt']) {
      expect(passages(head('erll', 'Zu § 1:') + text('Eins.') + head('erll', heading) + text('Zwei.'))?.map((p) => p[0])).toEqual(['Zu § 1:', heading])
    }
  })
})

describe('parseExplanations — eine Adresse, die als Text gesetzt ist (30.12.2026)', () => {
  const passages = (body: string) => parseExplanations(doc(head('erlz', 'Besonderer Teil') + body)).special?.passages.map((p) => `${p.article ?? '–'} | ${p.heading ?? '–'} | ${p.text.join(' ')}`)

  it('öffnet eine Passage, wo sie einen anderen § nennt', () => {
    // BEGUT_217ED740: the Begründung of § 10 stood at § 9.
    expect(passages(head('erll', 'Zu Z 18 (§ 9 Abs. 3):') + text('Neun.') + text('Zu Z 19 (§ 10):') + text('Zehn.'))).toEqual(['– | Zu Z 18 (§ 9 Abs. 3): | Neun.', '– | Zu Z 19 (§ 10): | Zehn.'])
    // BEGUT_5C1E82D6 writes the reasoning on the same line, A47AAFCB one with a „Zu Abs. 1:" of its own.
    expect(passages(head('erll', 'Zu Z 9 (§§ 68 bis 68f):') + text('Vorab.') + text('Zu § 68a: Entspricht ein Antrag nach § 68 den Vorgaben, wird er veröffentlicht.') + text('Zu den §§ 54 und 223: Zu Abs. 1: Die Ermächtigung.'))).toEqual([
      '– | Zu Z 9 (§§ 68 bis 68f): | Vorab.',
      '– | Zu § 68a: | Entspricht ein Antrag nach § 68 den Vorgaben, wird er veröffentlicht.',
      '– | Zu den §§ 54 und 223: | Zu Abs. 1: Die Ermächtigung.',
    ])
  })

  it('teilt das Paket, wo sie einen Artikel nennt', () => {
    // BEGUT_9EE78158: § 135 of the Kraftfahrgesetz stood at the Eisenbahngesetz.
    expect(passages(head('erll', 'Zu Artikel 1: Änderung des Eisenbahngesetzes 1957') + head('erll', 'Zu Z 3 (§ 245):') + text('Eins.') + text('Zu Artikel 2: Änderung des Kraftfahrgesetzes 1967') + head('erll', 'Zu Z 4 (§ 135 Abs. 47):') + text('Zwei.'))).toEqual([
      'Zu Artikel 1: Änderung des Eisenbahngesetzes 1957 | Zu Z 3 (§ 245): | Eins.',
      'Zu Artikel 2: Änderung des Kraftfahrgesetzes 1967 | Zu Z 4 (§ 135 Abs. 47): | Zwei.',
    ])
  })

  it('bleibt sonst Text: am selben §, ohne § und im Satz', () => {
    for (const line of ['Zu § 7:', 'Zu Abs. 2:', 'Zu Z 5:', 'Zu § 8a wird klargestellt, dass die Frist gilt.', 'Zu Art. 14 der neuen Richtlinie existiert keine Vorgängerbestimmung.', 'Zu Art. 5 Abs. 5 der Richtlinie ist vorweg auf § 9 hinzuweisen']) {
      expect(passages(head('erll', 'Zu Z 8 (§ 7 und § 8):') + text('Acht.') + text(line))).toEqual([`– | Zu Z 8 (§ 7 und § 8): | Acht. ${line}`])
    }
  })

  it('zählt auch, wo kein „Besonderer Teil" steht, und dort im Allgemeinen Teil nicht', () => {
    // BEGUT_039ADD01 types every address as text; under an Allgemeiner Teil with a Besonderer Teil after it the line is prose.
    expect(parseExplanations(doc(head('erlz', 'Allgemeiner Teil') + text('Ziel.') + text('Zu § 1:') + text('Eins.'))).special?.passages).toMatchObject([{ heading: 'Zu § 1:', text: ['Eins.'] }])
    const both = parseExplanations(doc(head('erlz', 'Allgemeiner Teil') + text('Ziel.') + text('Zu § 1:') + head('erlz', 'Besonderer Teil') + head('erll', 'Zu § 2:') + text('Zwei.')))
    expect(both.general?.passages.map((p) => p.text)).toEqual([['Ziel.', 'Zu § 1:']])
  })
})

describe('ziffernOf — die Novellierungsanordnungen einer Passagenüberschrift (01.10.2026)', () => {
  const read = (heading: string) => ziffernOf(heading).map((z) => `${z.article ?? '–'}:${z.ziffer}`)

  it('liest Ziffern, Listen und Bereiche', () => {
    expect(read('Zu Z 4 (§ 54c Abs. 1a):')).toEqual(['–:4'])
    expect(read('Zu Z 1 bis 3:')).toEqual(['–:1', '–:2', '–:3'])
    expect(read('Zu Z 1, 14, 24 bis 27 (§ 1):')).toEqual(['–:1', '–:14', '–:24', '–:25', '–:26', '–:27'])
    expect(read('Zu Z 89 und Z 90 (§ 18):')).toEqual(['–:89', '–:90'])
    expect(read('Zu Z 2 (§ 69b Abs. 1 Z 5) und 3 (§ 69 Abs. 1 Z 7):')).toEqual(['–:2', '–:3'])
    expect(read('Zu Z 1 lit. b und Z 4 (§ 9 Abs. 6 Z 6):')).toEqual(['–:1', '–:4'])
  })

  it('ordnet jede Ziffer dem Artikel zu, den die Überschrift vor ihr nennt', () => {
    expect(read('Zu Art. 2 Z 1 (§ 7):')).toEqual(['2:1'])
    expect(read('Zu Art. 1 Z 5 sowie zu Art. 13 Z 1 bis 3 (§ 6 und § 7 KfzStG):')).toEqual(['1:5', '13:1', '13:2', '13:3'])
    expect(read('Zu Art. II Z 3 bis Z 5:')).toEqual(['2:3', '2:4', '2:5'])
  })

  // „Zu § 4 Z 1:" is item 1 of § 4 in a new law, not an instruction.
  it('liest ein „Z" hinter einem §, Absatz oder einer Anlage nicht als Ziffer', () => {
    expect(read('Zu § 4 Z 1:')).toEqual([])
    expect(read('Zu § 18 Abs. 9 Z 3:')).toEqual([])
    expect(read('Zu Abs. 11 Z 1:')).toEqual([])
    expect(read('Zu Anlage 1 Z 3.20 BDG 1979:')).toEqual([])
    expect(read('Zu Art. 12 Abs. 1 Z 1 B-VG:')).toEqual([])
  })

  it('erfindet in „Z 5a bis 5c" keine Buchstaben dazwischen', () => {
    expect(read('Zu Z 5a bis 5c:')).toEqual(['–:5a', '–:5c'])
  })

  it('liest eine Überschrift, die in Prosa weiterläuft, als keine Anweisung', () => {
    expect(read('Zu Z 4: Diese Definition ergeht in Umsetzung des Art. 2 Z 9a der Richtlinie (EU) 2018/2001.')).toEqual([])
    expect(read('Zu Z 5 ist festzuhalten, dass der Gesamtwert …')).toEqual([])
  })

  it('füllt headingAddress().items aus derselben Lesung', () => {
    expect(headingAddress('Zu Z 1 bis 3 (§ 5 Abs. 2 Z 7):').items).toEqual(['Z 1', 'Z 2', 'Z 3'])
  })
})

describe('splitHeading — die Begründung auf der Überschriftszeile (02.10.2026)', () => {
  it('schneidet am Ende der Adresse und gibt den Rest als Prosa', () => {
    expect(splitHeading('Zu Z 5 (Aggregierung): Durch die Wortfolge "gemeinsam" soll zum Ausdruck gebracht werden, dass …')).toEqual({
      address: 'Zu Z 5 (Aggregierung):',
      prose: 'Durch die Wortfolge "gemeinsam" soll zum Ausdruck gebracht werden, dass …',
    })
    expect(splitHeading('Zu Abs. 3: Die Regelung knüpft an § 2 an.')).toEqual({ address: 'Zu Abs. 3:', prose: 'Die Regelung knüpft an § 2 an.' })
    // The colon inside the brackets is not the end of the address.
    expect(splitHeading('Zu Z 2 (§ 5: neu): Dazu ist nichts zu sagen.').address).toBe('Zu Z 2 (§ 5: neu):')
  })

  it('lässt eine Überschrift ohne Prosa hinter dem Doppelpunkt, wie sie ist', () => {
    expect(splitHeading('Zu Z 4 (§ 54c Abs. 1a und 1b):')).toEqual({ address: 'Zu Z 4 (§ 54c Abs. 1a und 1b):', prose: null })
  })

  it('nimmt eine Überschrift ohne Doppelpunkt, die mit einem Verb in ihren Satz läuft, ganz als Prosa', () => {
    // The address is the subject of the sentence: cut at the verb, „vertritt
    // die Kommission …" would be no sentence (55/ME XXVIII).
    expect(splitHeading('Zu § 77a Abs. 9 vertritt die Kommission die Auffassung, dass § 40 nicht genügt.')).toEqual({
      address: 'Zu § 77a Abs. 9',
      prose: 'Zu § 77a Abs. 9 vertritt die Kommission die Auffassung, dass § 40 nicht genügt.',
    })
    expect(splitHeading('Zu Z 9 (neu) ist auf die Ausführungen in ErläutRV 69 BlgNR XXVI. GP 230 zu verweisen.').address).toBe('Zu Z 9 (neu)')
    expect(splitHeading('Zu Abs. 3 siehe die Erläuterungen zu § 12b GTelG 2012.').address).toBe('Zu Abs. 3')
  })

  it('lässt eine Überschrift ohne Doppelpunkt ganz, wo kein Verb die Adresse beendet oder kein Satz endet', () => {
    // A title, an address that goes on into another act, an unclosed sentence.
    expect(splitHeading('Zu § 16 Abs. 2 allgemein und zur neuen Systematik des § 16').prose).toBeNull()
    expect(splitHeading('Zu Abs. 6 Z 4 - staatliche Lizenzen oder Konzessionen').prose).toBeNull()
    expect(splitHeading('Zu Art. 5 Abs. 5 der Richtlinie (EU) 2024/1799 ist vorweg darauf hinzuweisen, dass dies gilt.').prose).toBeNull()
    expect(splitHeading('Zu Abs. 3 ist festzuhalten, dass die Begriffe').prose).toBeNull()
  })

  it('schneidet keinen Titel ab: den eines §, den Gesetzestitel einer Artikelüberschrift, keine zweite Adresse', () => {
    expect(splitHeading('Zu § 1: Ziel').prose).toBeNull()
    expect(splitHeading('Zu § 69: Dokumentation des Warenausgangs aus einer öffentlichen Apotheke oder einer Apotheke einer akademischen Ausbildungsstätte').prose).toBeNull()
    expect(splitHeading('Zu Z 5: Nebenwirkungen').prose).toBeNull()
    expect(splitHeading('Zu Artikel 1: Elektrizitätswirtschaftsgesetz').prose).toBeNull()
    expect(splitHeading('Zu Artikel 10: Änderung des Pflichtschulerhaltungs-Grundsatzgesetzes:').prose).toBeNull()
    expect(splitHeading('Zu Art. 1: Zu Z 1:').prose).toBeNull()
  })

  it('nimmt einen nicht geschlossenen Satz unter einer Adresse ohne § als Prosa', () => {
    expect(splitHeading('Zu Abs. 1: Erarbeitung von Qualifikationen in Entwicklungsteams unter Beiziehung von').prose).toBe(
      'Erarbeitung von Qualifikationen in Entwicklungsteams unter Beiziehung von',
    )
  })

  it('gibt im RIS-Leser die Prosa als ersten Absatz und die §§ nur aus der Adresse', () => {
    const parsed = parseExplanations(
      doc(head('erlz', 'Besonderer Teil') + head('erll', 'Zu Z 90 (§ 91a): Bei Z 90 handelt es sich um eine Anpassung an § 5 KMG.') + text('Weiter.')),
    )
    // The Ziffern stay read from the whole line, as before: one that runs on names none.
    expect(parsed.special?.passages.map((p) => [p.heading, p.paragraphs, p.items, p.text])).toEqual([
      ['Zu Z 90 (§ 91a):', ['§ 91a'], [], ['Bei Z 90 handelt es sich um eine Anpassung an § 5 KMG.', 'Weiter.']],
    ])
  })
})

// „§§ 20 Abs. 5 und 193 Abs. 5" named two §§, and the reader kept the first
// (19.11.2026): 119 passage headings of GP XXVIII lost 232 §§.
describe('headingAddress — eine „§§"-Liste, deren Glieder ein Absatz begleitet', () => {
  it('liest jeden §, dem ein Absatz oder „samt" folgt, und die bloßen Zahlen davor', () => {
    expect(headingAddress('Zu den Z 22 und 102 (§§ 20 Abs. 5 und 193 Abs. 5):').paragraphs).toEqual(['§ 20', '§ 193'])
    expect(headingAddress('Zu Z 2 bis 5 (§§ 2 Abs. 1 und 13 Abs. 4 Z 5):').paragraphs).toEqual(['§ 2', '§ 13'])
    expect(headingAddress('Zu Z 1 und 3 (§§ 51 Abs. 7 sowie 248c samt Überschrift ASVG):').paragraphs).toEqual(['§ 51', '§ 248c'])
    expect(headingAddress('Zu §§ 12 samt Überschrift und 13:').paragraphs).toEqual(['§ 12', '§ 13'])
    expect(headingAddress('Zu §§ 34, 35a, 38').paragraphs).toEqual(['§ 34', '§ 35a', '§ 38'])
    expect(headingAddress('Zu den Z 19 bis 28 und 90 (§§ 30 bis 37 sowie 123 Z 16):').paragraphs).toContain('§ 123')
    expect(headingAddress('Zu Z 26 (§§ 43, 44, 46 Abs. 2, 47 Abs. 2 und 3, 151 Abs. 6 sowie 312 Abs. 6):').paragraphs).toEqual(['§ 43', '§ 44', '§ 46', '§ 47', '§ 151', '§ 312'])
  })

  it('liest eine bloße Zahl nach einem Absatz, einer Ziffer oder in Anführungszeichen nicht als §', () => {
    // „46 Abs. 2, 47 und 48" may be Absätze 47 and 48 as well as §§.
    expect(headingAddress('(§§ 43, 44, 46 Abs. 2, 47 und 48)').paragraphs).toEqual(['§ 43', '§ 44', '§ 46'])
    expect(headingAddress('Zu § 3 (§§ 1 Z 5, 6 und 7):').paragraphs).toEqual(['§ 3', '§ 1'])
    expect(headingAddress('§§ 31Abs. 3 und 5').paragraphs).toEqual(['§ 31'])
    // An Absatz printed without its space, and a list word the reader does
    // not know: neither turns the numbers after it into §§ (19.11.2026).
    expect(headingAddress('(§§ 46 Abs.2 und 3)').paragraphs).toEqual(['§ 46'])
    expect(headingAddress('(§§ 12, 13 sowie Art. 2 und 3)').paragraphs).toEqual(['§ 12', '§ 13'])
    expect(headingAddress('(§§ 5 und 6 Anlagen 2 und 3)').paragraphs).toEqual(['§ 5', '§ 6'])
    // The citation an instruction replaces is not what it amends (74/ME XXVIII Z 69).
    expect(headingAddress('In § 27 Abs. 1 Z 20 wird der Ausdruck "§§ 12 Abs. 2, 15b oder 15c" durch den Ausdruck "§§ 15b, 15c oder 15d" ersetzt').paragraphs).toEqual(['§ 27', '§ 12', '§ 15b'])
  })
})
