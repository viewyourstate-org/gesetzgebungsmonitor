import { describe, expect, it, vi } from 'vitest'
import { withoutAnnexesApart } from '../server/utils/laender/annexesApart'
import { landDraftUnits } from '../server/utils/laender/landLawDiff'
import type { LawUnit } from '../server/utils/lawtext/lawUnits'

vi.stubGlobal('defineCachedFunction', <A extends unknown[], R>(fn: (...args: A) => R) => fn)
vi.mock('../server/utils/upstream/fetch', async (original) => ({ ...await original<object>(), risJson: vi.fn(), upstreamText: vi.fn() }))
const { risJson } = vi.mocked(await import('../server/utils/upstream/fetch'))
const { lgblRecord } = await import('../server/utils/laender/lgblIndex')

/** Burgenland's Gemeinde-Verwaltungsabgabenverordnung, cut short: the draft prints its tariff, RIS files it beside LGBl. Nr. 9/2021. */
const DRAFT = [
  'Auf Grund des § 12 des Landes- und Gemeindeverwaltungsabgabengesetzes wird verordnet:',
  'Die Gemeinde-Verwaltungsabgabenverordnung 2014, LGBl. Nr. 81/2013, wird wie folgt geändert:',
  '1. Die Anlage 1 wird durch die Anlage 1 zur vorliegenden Verordnung ersetzt.',
  '2. Dem § 3 wird folgender Abs. 3 angefügt:',
  '„(3) Die Anlage 1 tritt mit dem der Kundmachung folgenden Tag in Kraft.',
]
const SIGNED = ['Für die Landesregierung:', 'Die Landeshauptmannstellvertreterin:']
const ANNEX = ['Anlage 1', 'TARIF', 'über das Ausmaß der Verwaltungsabgaben', '1. Bescheide 9,70']
const read = (...lines: string[]): LawUnit[] => landDraftUnits([lines.join('\n')])!
const lastText = (units: LawUnit[] | null) => units!.at(-1)!.text

describe('an Anlage that one text prints and the other files apart', () => {
  const draft = read(...DRAFT, ...SIGNED, ...ANNEX)
  const law = read(...DRAFT)
  const apart = [{}]

  it('is left out of the text that prints it', () => {
    expect(lastText(draft)).toMatch(/in Kraft\. Anlage 1 TARIF über das Ausmaß der Verwaltungsabgaben 1\. Bescheide 9,70$/)
    const [from, to] = withoutAnnexesApart([{ units: draft }, { units: law, annexes: apart }])
    expect(lastText(from)).toBe(lastText(law))
    expect(to).toBe(law)
    expect(lastText(withoutAnnexesApart([{ units: law, annexes: apart }, { units: draft }])[1])).toBe(lastText(law))
  })

  it('stays where the other text files none, or prints one itself', () => {
    expect(withoutAnnexesApart([{ units: draft }, { units: law }])[0]).toBe(draft)
    expect(withoutAnnexesApart([{ units: draft }, { units: law, annexes: [] }])[0]).toBe(draft)
    expect(withoutAnnexesApart([{ units: draft }, { units: draft, annexes: apart }])[0]).toBe(draft)
    expect(withoutAnnexesApart([{ units: null }, { units: law, annexes: apart }])[0]).toBeNull()
  })

  it('is told by its heading, with a title or its § on the line', () => {
    for (const heading of ['Anlage', 'Anlage A', 'Anhang 1', 'ANLAGE', 'Anlage 1 (zu §§ 28, 79)', 'Anlage zu § 4 Abs. 1', 'Anlage 1 Feuerwehrkorpsabzeichen', 'Anlagen:']) {
      const units = read(...DRAFT, heading, 'Gebühren für Großbetriebe')
      expect(lastText(withoutAnnexesApart([{ units }, { units: law, annexes: apart }])[0]), heading).toBe(lastText(law))
    }
  })

  it('is none where a sentence goes on, where an instruction sets it, or where law follows', () => {
    const kept = (...lines: string[]) => {
      const units = read(...lines)
      expect(withoutAnnexesApart([{ units }, { units: law, annexes: apart }])[0]).toBe(units)
    }
    kept(...DRAFT.slice(0, 4), '„(3) Die Förderung gilt für jede', 'Anlage 1 Megawatt oder mehr.“')
    kept(...DRAFT, 'Anlage 1 gilt bis zum Jahresende weiter.')
    kept(...DRAFT, 'Anlage 1 Z 3 tritt mit 1. Jänner 2022 in Kraft.')
    kept(...DRAFT, 'Anlage 1 Abschnitt B gilt bis zum 31. Dezember', '2022 weiter.')
    kept(...DRAFT, 'Anlagen sind binnen sechs Monaten anzupassen.')
    kept(...DRAFT.slice(0, 2), '1. Die Anlage lautet:', '„Anlage', 'Höchsttarife“')
    kept(...DRAFT.slice(0, 3), 'Anlage 1', 'TARIF', ...DRAFT.slice(3))
  })
})

describe('the Anlagen of a Landesgesetzblatt', () => {
  const content = (ContentType: string, Name: string, file: string) => ({ ContentType, Name, Urls: { ContentUrl: { DataType: 'Authentisch', Url: `https://ogd.ris.bka.gv.at/Dokumente/LgblAuth/${file}` } } })
  const answer = (...contents: unknown[]) => ({ OgdDocumentResults: { OgdDocumentReference: { Data: {
    Metadaten: { Landesrecht: { Kundmachungsdatum: '2021-03-01', LgblAuth: { Lgblnummer: 'LGBl. Nr. 9/2021' } } },
    Dokumentliste: { ContentReference: contents },
  } } } })

  it('are its record\'s attachments, and neither its images nor its materials', async () => {
    risJson.mockResolvedValue(answer(content('MainDocument', 'Hauptdokument', 'LGBL.xml'), content('EmbeddedAttachment', 'image001.jpg', 'image001.jpg'),
      content('Attachment', 'Anlage  1', 'Anlage_1.pdf'), content('Material', 'Erläuterungen', 'Erl.pdf')) as never)
    const record = await lgblRecord('bgld', 'LGBl. Nr. 9/2021')
    expect(record?.xmlUrl).toBe('https://ogd.ris.bka.gv.at/Dokumente/LgblAuth/LGBL.xml')
    expect(record?.annexes).toEqual([{ label: 'LGBl. Nr. 9/2021, Anlage 1', name: 'Anlage 1', url: 'https://ogd.ris.bka.gv.at/Dokumente/LgblAuth/Anlage_1.pdf' }])
  })

  /* RIS sorts them by letters and shows some by their file's name (Salzburg's LGBl. Nr. 116/2025). */
  it('stand in the order of their numbers, under their own names', async () => {
    const named = async (...names: string[]) => {
      risJson.mockResolvedValue(answer(content('MainDocument', 'Hauptdokument', 'LGBL.xml'), ...names.map((n, i) => content('Attachment', n, `${i}.pdf`))) as never)
      return (await lgblRecord('sbg', 'LGBl. Nr. 9/2021'))?.annexes.map((a) => a.name)
    }
    expect(await named('sa_2025_116 Anlage I', 'sa_2025_116 Anlage II', 'sa_2025_116 Anlage IV', 'sa_2025_116 Anlage IX', 'sa_2025_116 Anlage V', 'sa_2025_116 Anlage X')).toEqual(['Anlage I', 'Anlage II', 'Anlage IV', 'Anlage V', 'Anlage IX', 'Anlage X'])
    expect(await named('Anlage 1', 'Anlage 3.1', 'Anlage 3.10', 'Anlage 3.2')).toEqual(['Anlage 1', 'Anlage 3.1', 'Anlage 3.2', 'Anlage 3.10'])
    expect(await named('10Anlage 10 - Detailplan 36-40', '02Anlage 2 - Übersichtsplan')).toEqual(['Anlage 2 - Übersichtsplan', 'Anlage 10 - Detailplan 36-40'])
    // Letters stay letters, and a name that is no number keeps its words.
    expect(await named('Anlage H', 'Anlage I', 'Anlage J', 'OIB-Richtlinie 6, Fassung 2015')).toEqual(['Anlage H', 'Anlage I', 'Anlage J', 'OIB-Richtlinie 6, Fassung 2015'])
    // Vorarlberg files the explanations of an Anlage beside it: no part of the law.
    expect(await named('Anlage 1 - Erläuterungen', 'Anlage 1', 'Erl. zur RV; 21. Sitzg.')).toEqual(['Anlage 1'])
  })
})
