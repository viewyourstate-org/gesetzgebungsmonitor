import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { explanationsByParagraph } from '../server/utils/explanations/explanationsJoin'
import { explanationsDocumentOfHtml, parseExplanationBlocks, parseExplanationsHtml } from '../server/utils/explanations/explanationsHtml'
import { draftArticles } from '../server/utils/lawtext/draftArticles'
import type { TextBlock } from '../server/utils/lawtext/lawUnits'
import { parseParliamentHtml } from '../server/utils/lawtext/parliamentHtml'
import { mapDocuments } from '../server/utils/parliament/detailJson'
import { pickTextComparisons } from '../server/utils/ris/risRecord'
import { explanationsGroup } from '../server/utils/parliament/vorlageDetailAssembly'

/* Parliament's Word HTML of 97 d.B. XXVIII (tests/fixtures/README.md). */
function html(name: string): string {
  const bytes = readFileSync(new URL(`./fixtures/vorlage/${name}`, import.meta.url))
  const charset = /charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 2048).toString('latin1'))?.[1] ?? 'utf-8'
  return new TextDecoder(charset).decode(bytes)
}
function record(name: string) {
  return JSON.parse(readFileSync(new URL(`./fixtures/vorlage/${name}.json`, import.meta.url), 'utf8')).content
}

describe('a Vorlage’s Erläuterungen from Parliament’s HTML', () => {
  const doc = explanationsDocumentOfHtml(parseExplanationsHtml(html('XXVIII-I-97-erlaeuterungen.html')), true)

  it('carries the Allgemeiner Teil and the Besonderer Teil in the reader’s shape', () => {
    expect(doc.general?.passages[0]?.text.length).toBeGreaterThan(5)
    expect(doc.generalInferred).toBe(false)
    expect(doc.special?.passages.map((p) => p.heading).slice(0, 3)).toEqual(['Zu § 1 EheG:', 'Zu § 6 EheG:', 'Zu § 10 EheG:'])
    expect(doc.chars).toBeGreaterThan(0)
  })

  it('goes through the draft’s join and its rule: no passage whose law is unknown', () => {
    const articles = draftArticles(parseParliamentHtml(html('XXVIII-I-97-gesetzestext.html')))
    // Two laws and no Artikel heading: „EheG" and „EPG" behind the § say
    // which (30.12.2026). The abbreviations gone, the join discards the
    // passages rather than guess, as it does for a draft's.
    expect(explanationsByParagraph(doc, articles).map((p) => [p.law, p.para]).slice(-4)).toEqual([
      ['Änderung des Ehegesetzes', '131'],
      ['Änderung des Eingetragene Partnerschaft-Gesetzes', '5'],
      ['Änderung des Eingetragene Partnerschaft-Gesetzes', '19'],
      ['Änderung des Eingetragene Partnerschaft-Gesetzes', '45'],
    ])
    const unnamed = explanationsDocumentOfHtml(parseExplanationsHtml(html('XXVIII-I-97-erlaeuterungen.html').replace(/ (?:EheG|EPG):/g, ':')), true)
    expect(unnamed.special?.passages).toHaveLength(doc.special!.passages.length)
    expect(explanationsByParagraph(unnamed, articles)).toEqual([])
    // With one law to belong to, every addressed passage lands at its §.
    const one = articles.filter((a) => a.numeral === '1')
    const at = explanationsByParagraph(doc, one)
    expect(at.map((p) => p.heading).slice(0, 2)).toEqual(['Zu § 1 EheG:', 'Zu § 6 EheG:'])
    expect(at.length).toBeGreaterThanOrEqual(12)
    expect(at.every((p) => p.law === one[0]!.key && p.text.length > 0)).toBe(true)
  })

  it('says an unheaded general part is our reading', () => {
    expect(explanationsDocumentOfHtml({ general: ['Text'], special: [] }, false).generalInferred).toBe(true)
    expect(explanationsDocumentOfHtml({ general: [], special: [] }, false).general).toBeNull()
  })
})

describe('the Vorlage’s Textgegenüberstellung on its own document list', () => {
  it('is found under either name the ressorts give it', () => {
    const pick = (name: string) => pickTextComparisons(mapDocuments(record(name).documents), (d) => d.title).map((d) => d.title)
    expect(pick('XXVIII-I-97')).toEqual(['TGÜ'])
    expect(pick('XXVIII-I-589')).toEqual(['Textgegenüberstellung'])
    expect(pick('XXVIII-I-309')).toEqual([])
  })
})

describe('the Erläuterungen of a Vorlage among its documents', () => {
  it('are found under a title that only starts with the word', () => {
    const doc = (title: string) => ({ title, formats: [{ type: 'html' as const, url: `https://x/${title}` }] })
    expect(explanationsGroup([doc('Gesetzestext'), doc('Erläuterungen Sozialabgaben')])?.title).toBe('Erläuterungen Sozialabgaben')
    expect(explanationsGroup([doc('Erläuterungen')])?.title).toBe('Erläuterungen')
    expect(explanationsGroup([doc('Gesetzestext, Vorblatt und Erläuterungen')])).toBeNull()
  })
})

describe('an address heading inside a headed Allgemeiner Teil (589 d.B., 10.11.2026)', () => {
  const page = html('XXVIII-I-589-erlaeuterungen.html')
  it('stays in the general part where that part is shown', () => {
    const general = parseExplanationsHtml(page, { generalAsHeaded: true }).general
    expect(general.some((t) => t.startsWith('Zur Sicherstellung der Maßnahmen'))).toBe(true)
    expect(general.length).toBeGreaterThan(2)
  })
  it('leaves the reasoning comparison’s reading as it was measured', () => {
    expect(parseExplanationsHtml(page).general).toEqual(['Erläuterungen', 'Hauptgesichtspunkte des Entwurfes:'])
  })
})

describe('part headings the ressort numbers, or leaves out (30.12.2026)', () => {
  const block = (cls: string, text: string): TextBlock => ({ kind: 'abs', cls, text, gld: null })
  const read = (...lines: [string, string][]) => parseExplanationBlocks(lines.map(([c, t]) => block(c, t)), { generalAsHeaded: true, atParagraph: true })

  it('keeps „Zu Artikel I und II:" under „I. Allgemeiner Teil" in the general part', () => {
    // 496 d.B. XXVIII (Bundesfinanzrahmengesetz); 69 d.B. XXVI (Bundesvergabegesetz) lost its whole Allgemeiner Teil.
    const { general, special } = read(
      ['81ErlUeberschrZ', 'I. Allgemeiner Teil'], ['82ErlUeberschrL', 'Zu Artikel I und II:'], ['83ErlText', 'Der Finanzrahmen wird vorgelegt.'],
      ['81ErlUeberschrZ', 'II. Besonderer Teil'], ['82ErlUeberschrL', 'Zu § 1:'], ['83ErlText', 'Die Obergrenzen.'],
    )
    expect(general).toEqual(['Zu Artikel I und II:', 'Der Finanzrahmen wird vorgelegt.'])
    expect(special.map((p) => [p.heading, p.text])).toEqual([['Zu § 1:', ['Die Obergrenzen.']]])
  })

  it('begins the special part at the first address where no „Besonderer Teil" is printed', () => {
    // 449 d.B. XXVIII (Erneuerbaren-Ausbau-Beschleunigungsgesetz).
    const { general, special } = read(
      ['81ErlUeberschrZ', 'Allgemeiner Teil'], ['83ErlText', 'Der Ausbau soll schneller gehen.'],
      ['82ErlUeberschrL', 'Zu Artikel 1: Erneuerbaren-Ausbau-Beschleunigungsgesetz'], ['82ErlUeberschrL', 'Zu § 4:'], ['83ErlText', 'Die Ziele.'],
    )
    expect(general).toEqual(['Der Ausbau soll schneller gehen.'])
    expect(special.find((p) => p.heading === 'Zu § 4:')).toMatchObject({ article: '1', text: ['Die Ziele.'] })
  })
})

describe('the heading of a division (30.12.2026)', () => {
  it('ends the passage before it, and what introduces the division stands at no §', () => {
    const line = (cls: string, text: string): TextBlock => ({ kind: 'abs', cls, text, gld: null })
    const read = (...headings: string[]) =>
      parseExplanationBlocks(
        [
          line('81ErlUeberschrZ', 'Besonderer Teil'), line('82ErlUeberschrL', 'Zu Artikel 1 (Änderung des Zukunftsfonds-Gesetzes)'), line('82ErlUeberschrL', 'Zu § 14:'), line('83ErlText', 'Inkrafttreten.'),
          ...headings.map((h) => line('81ErlUeberschrZ', h)), line('83ErlText', 'Der Abschnitt betrifft die Finanzgesetze.'), line('82ErlUeberschrL', 'Zu § 15:'), line('83ErlText', 'Vollziehung.'),
        ],
        { generalAsHeaded: true, atParagraph: true },
      ).special.filter((p) => p.paragraphs.length)
    // 108 d.B. XXVI, 1744 d.B. XXVII, 69 d.B. XXVI, 59 d.B. XXVI (the bracket never closed).
    for (const h of ['Zum 2. Hauptstück (Finanzen)', 'Zum 3. Abschnitt (Innere Verwaltung):', 'Zum 1. Teil:', 'Zum 6. Abschnitt des 3. Hauptstückes (Eignung der Unternehmer):', 'Zum 6. Abschnitt (Wirkungsbereich des Bundesministeriums für Bildung'])
      expect(read(h).map((p) => [p.article, p.paragraphs, p.text]), h).toEqual([['1', ['§ 14'], ['Inkrafttreten.']], ['1', ['§ 15'], ['Vollziehung.']]])
    // A sentence that opens the same way is text of the passage.
    expect(read('Zum 2. Abschnitt wird auf die Erläuterungen zu § 3 verwiesen.')[0]!.text).toHaveLength(3)
  })
})

describe('an Allgemeiner Teil inside an Artikel (69 d.B. XXVI, 30.12.2026)', () => {
  const read = (...lines: string[]) =>
    parseExplanationBlocks(lines.map((text) => ({ kind: 'abs', cls: /^(?:Zu|Allg|Bes)/.test(text) ? '82ErlUeberschrL' : '83ErlText', text, gld: null })), { generalAsHeaded: true, atParagraph: true })

  it('leaves the §§ behind it under that Artikel', () => {
    const { general, special } = read(
      'Zu Art. 1 (Bundesvergabegesetz 2018)', 'Allgemeiner Teil', 'Drei Richtlinien.', 'Besonderer Teil', 'Zu § 1:', 'Der Gegenstand.',
      'Zu Art. 2 (Änderung des Bundesvergabegesetzes 2018)', 'Technisch.',
      'Zu Art. 4 (Bundesvergabegesetz Konzessionen 2018)', 'Allgemeiner Teil', 'Eine Richtlinie.', 'Besonderer Teil', 'Zu § 1:', 'Die Konzession.',
    )
    expect(general).toEqual(['Drei Richtlinien.', 'Eine Richtlinie.'])
    expect(special.filter((p) => p.paragraphs.length).map((p) => [p.article, p.law, p.text])).toEqual([
      ['1', 'Bundesvergabegesetz 2018', ['Der Gegenstand.']],
      ['4', 'Bundesvergabegesetz Konzessionen 2018', ['Die Konzession.']],
    ])
    // A part heading behind text ends the Artikel, as it did.
    expect(read('Zu Art. 1 (Bundesvergabegesetz 2018)', 'Technisch.', 'Besonderer Teil', 'Zu § 1:', 'Der Gegenstand.').special.at(-1)!.article).toBeNull()
  })

  it('sends „Zu Abs. 3 vgl. die Erläuterungen zu § 344" to no § 344', () => {
    const { special } = read('Besonderer Teil', 'Zu § 354 (Feststellung):', 'Neu.', 'Zu Abs. 3 vgl. die Erläuterungen zu § 344 Abs. 4.', 'Zu Abs. 4 (§ 354):', 'Frist.')
    expect(special.map((p) => p.paragraphs)).toEqual([['§ 354'], [], ['§ 354']])
  })
})

describe('the document title in the general part', () => {
  it('is not printed as its first paragraph', () => {
    const doc = explanationsDocumentOfHtml({ general: ['Erläuterungen', 'Hauptgesichtspunkte des Entwurfes:', 'Text'], special: [] }, true)
    expect(doc.general?.passages[0]?.text).toEqual(['Hauptgesichtspunkte des Entwurfes:', 'Text'])
    expect(explanationsDocumentOfHtml({ general: ['Erläuterungen'], special: [] }, true).general).toBeNull()
  })
})
