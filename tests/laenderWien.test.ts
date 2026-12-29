import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseWienList, parseWienStatements } from '../server/utils/laender/wien'
import { LandEntryError, LandSourceError } from '../server/utils/laender/gate'

const fixture = (name: string) => readFileSync(new URL(`./fixtures/laender/${name}`, import.meta.url), 'utf8')
const LIST = fixture('wien-2026-10-30.html')
const STATEMENTS = fixture('wien-stellungnahmen-2026-10-30.html')

describe('Wien — the relaunched page, as served on 30.10.2026', () => {
  const entries = parseWienList(LIST)

  it('reads every entry still on the page, running and ended, and none that is commented out', () => {
    expect(entries.map((e) => e.draft.id)).toEqual(['w-2026009', 'w-2026008', 'w-2026007', 'w-2026006', 'w-2026003'])
  })

  it('reads start and end of the Frist, and who takes the Stellungnahmen', () => {
    const [reinhalte] = entries
    expect(reinhalte!.draft).toMatchObject({
      title: 'Gesetz, mit dem das Wiener Reinhaltegesetz geändert wird',
      kind: 'gesetz',
      startedAt: '2026-10-09',
      deadline: '2026-11-06',
      url: 'https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026009.pdf',
    })
    expect(reinhalte!.recipient).toBe('Magistratsabteilung 22')
    expect(reinhalte!.address).toBe('post@ma22.wien.gv.at')
  })

  it('keeps every version with its date, the newest as the one to read', () => {
    const pflanzenschutz = entries.find((e) => e.draft.id === 'w-2026003')!.draft
    expect(pflanzenschutz.documents.map((d) => [d.title, d.date])).toEqual([
      ['Entwurf, Stand 18.03.2026', '2026-03-18'],
      ['Entwurf, Stand 05.05.2026', '2026-05-05'],
    ])
    expect(pflanzenschutz.url).toMatch(/2026003-05052026\.pdf$/)
  })

  it('keeps Wien\'s own link to a draft\'s Stellungnahmen, where it gives one', () => {
    expect(entries.find((e) => e.draft.id === 'w-2026003')!.statementsUrl).toBe('https://www.wien.gv.at/recht/landesgesetze-entwuerfe-stellungnahmen#pflanzenschutzmittelgesetz')
    expect(entries[0]!.statementsUrl).toBeNull()
  })

  it('tells a Verordnung from a Gesetz by its title', () => {
    expect(entries.find((e) => e.draft.id === 'w-2026007')!.draft.kind).toBe('verordnung')
  })

  it('refuses a page without its two sections, and an entry without an address', () => {
    expect(() => parseWienList('<html><body>Wartung</body></html>')).toThrow(LandSourceError)
    expect(() => parseWienList(LIST.replace(/<a\s+href="mailto:post@ma22[^>]*>/, ''))).toThrow(LandSourceError)
  })
})

describe('Wien — the page as served on 14.12.2026, one title set as a paragraph', () => {
  // Wien set the Dienstgeberabgabe draft's title as `<p><strong>` instead of `<h4>`;
  // read as one entry with the Reinhaltegesetz above it, its PDF stood on that page.
  const entries = parseWienList(fixture('wien-2026-12-14.html'))

  it('reads every entry, the one under a paragraph title too', () => {
    expect(entries.map((e) => e.draft.id)).toEqual(['w-2026011', 'w-2026010', 'w-2026009', 'w-2026008', 'w-2026007'])
  })

  it('gives that entry its own Frist, address and Stellungnahmen, and leaves the one above with its own PDF only', () => {
    const dienstgeber = entries.find((e) => e.draft.id === 'w-2026008')!
    expect(dienstgeber.draft).toMatchObject({
      title: 'Gesetz, mit dem das Gesetz über die Einhebung einer Dienstgeberabgabe geändert wird',
      startedAt: '2026-10-01',
      deadline: '2026-10-12',
      url: 'https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026008.pdf',
    })
    expect(dienstgeber.address).toBe('finanzangelegenheiten@ma05.wien.gv.at')
    expect(dienstgeber.statementsUrl).toBe('https://www.wien.gv.at/recht/landesgesetze-entwuerfe-stellungnahmen#dienstgeberabgabe')
    const reinhalte = entries.find((e) => e.draft.id === 'w-2026009')!
    expect(reinhalte.draft.documents.map((d) => d.url)).toEqual(['https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026009.pdf'])
    expect(reinhalte.statementsUrl).toBeNull()
  })

  it('keeps a title in its paragraph: a bold note higher up does not reach down to it', () => {
    const page = fixture('wien-2026-12-14.html')
    const noted = page.replace('<h4><strong>Gesetz, mit dem das Wiener Reinhaltegesetz', '<p><strong>Hinweis:</strong> Fristen beachten</p>$&')
    expect(noted).not.toBe(page)
    expect(parseWienList(noted).map((e) => e.draft.id)).toEqual(['w-2026011', 'w-2026010', 'w-2026009', 'w-2026008', 'w-2026007'])
  })

  it('refuses an entry with the documents of two drafts: two drafts read as one', () => {
    // A title in a shape the reader does not know.
    const page = fixture('wien-2026-12-14.html')
    const folded = page.replace(/<p><strong>(Gesetz, mit dem das Gesetz über die Einhebung[^<]*)<\/strong><\/p>/, '<div>$1</div>')
    expect(folded).not.toBe(page)
    expect(() => parseWienList(folded)).toThrow(LandEntryError)
    expect(() => parseWienList(folded)).toThrow(/Dokumenten zweier Entwürfe/)
  })
})

describe('Wien — the page as served on 29.12.2026, one title set as a plain paragraph', () => {
  // The Dienstgeberabgabe draft's title had lost its bold too, so it read as part of the
  // Reinhaltegesetz above it, and the two draft numbers made all of Wien „Nicht lesbar".
  const page = fixture('wien-2026-12-29.html')
  const entries = parseWienList(page)

  it('reads every entry, running and ended', () => {
    expect(entries.map((e) => e.draft.id)).toEqual(['w-2026012', 'w-2026011', 'w-2026010', 'w-2026009', 'w-2026008', 'w-2026007'])
  })

  it('gives the entry under the plain paragraph its own title, Frist, document, address and Stellungnahmen', () => {
    const dienstgeber = entries.find((e) => e.draft.id === 'w-2026008')!
    expect(dienstgeber.draft).toMatchObject({
      title: 'Gesetz, mit dem das Gesetz über die Einhebung einer Dienstgeberabgabe geändert wird',
      startedAt: '2026-10-01',
      deadline: '2026-10-12',
      url: 'https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026008.pdf',
    })
    expect(dienstgeber.address).toBe('finanzangelegenheiten@ma05.wien.gv.at')
    expect(dienstgeber.statementsUrl).toBe('https://www.wien.gv.at/recht/landesgesetze-entwuerfe-stellungnahmen#dienstgeberabgabe')
  })

  it('reads a version\'s „Stand" in front of its link too', () => {
    const reinhalte = entries.find((e) => e.draft.id === 'w-2026009')!
    expect(reinhalte.draft.documents).toEqual([
      { title: 'Entwurf, Stand 15.09.2026', date: '2026-09-15', url: 'https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026009.pdf' },
      { title: 'Entwurf, Stand 07.11.2026', date: '2026-11-07', url: 'https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026009-07112026.pdf' },
    ])
    expect(reinhalte.draft.url).toMatch(/2026009-07112026\.pdf$/)
    expect(reinhalte.statementsUrl).toBe('https://www.wien.gv.at/recht/landesgesetze-entwuerfe-stellungnahmen#reinhaltegesetz')
  })

  it('takes no empty paragraph for a title: Wien\'s editor leaves some behind', () => {
    const list = '</h4><ul><li>Auflagefrist: 09.10.2026'
    const spaced = page.replace(list, '</h4><p><a\nhref="mailto:post@ma22.wien.gv.at"></a></p><ul><li>Auflagefrist: 09.10.2026')
    expect(spaced).not.toBe(page)
    expect(parseWienList(spaced).map((e) => e.draft.id)).toEqual(entries.map((e) => e.draft.id))
  })

  it('refuses a note between a title and its Frist, instead of taking the note for the title', () => {
    const noted = page.replace('</h4><ul><li>Auflagefrist: 09.10.2026', '</h4><p>Neue Fassung</p><ul><li>Auflagefrist: 09.10.2026')
    expect(noted).not.toBe(page)
    expect(() => parseWienList(noted)).toThrow(LandEntryError)
  })

  it('refuses a note under a paragraph title too, instead of naming the draft after the note', () => {
    for (const file of ['wien-2026-12-14.html', 'wien-2026-12-29.html']) {
      const html = fixture(file)
      const noted = html.replace(/(Dienstgeberabgabe geändert wird(?:<\/strong>)?<\/p>)/, '$1<p>Neue Fassung</p>')
      expect(noted).not.toBe(html)
      expect(() => parseWienList(noted)).toThrow(LandEntryError)
    }
  })

  it('refuses a first entry whose title it does not know, instead of leaving the draft out', () => {
    // The only running draft: left out, Wien would read as „no draft in Begutachtung".
    const title = /<h4>(Gesetz, mit dem das Wiener Tierhaltegesetz geändert wird)<\/h4>/
    for (const shape of ['<div>$1</div>', '<p class="x">$1</p>', '<p>$1</p><p></p>']) {
      const unknown = page.replace(title, shape)
      expect(unknown).not.toBe(page)
      expect(() => parseWienList(unknown)).toThrow(/6 Auflagefristen auf der Seite, 5 Einträge gelesen/)
    }
  })

  it('refuses the page without one of its two sections', () => {
    expect(() => parseWienList(page.replace('id="abgelaufene-begutachtungsverfahren"', ''))).toThrow(LandSourceError)
  })
})

describe('Wien — published Stellungnahmen', () => {
  it('reads those of one draft, names as Wien writes them', () => {
    const statements = parseWienStatements(STATEMENTS, '2026007')
    expect(statements).toHaveLength(25)
    expect(statements[0]).toEqual({ name: 'Landwirtschaftskammer Wien', url: 'https://www.wien.gv.at/pdf/ma53/lgbl-entwurf/2026007s1.pdf' })
    expect(statements.map((s) => s.name)).toContain('Wiener Pflege- und Patient*innenanwaltschaft')
    // „&gt;AUGE Wien" in Wien's markup: the stray mark never reaches a name.
    expect(statements.some((s) => s.name?.startsWith('>'))).toBe(false)
  })

  it('has none for a draft without any', () => {
    expect(parseWienStatements(STATEMENTS, '2026009')).toEqual([])
  })
})
