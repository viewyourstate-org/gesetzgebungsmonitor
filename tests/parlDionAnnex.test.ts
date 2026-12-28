/** Parliament's three-column working annex of an Antrag, read as two columns (`parlDionAnnex.ts`). */
import { describe, expect, it } from 'vitest'
import { instructionParagraph, parlDionTwoColumns } from '../server/utils/annex/parlDionAnnex'

const td = (s: string) => `<td valign=top><p class=51Abs>${s}</p></td>`
const doc = (rows: string[]) => `<html><body><table class=MsoTableGrid><thead><tr>${td('Geltende Fassung lt. BKA/RIS<br> (Bundesrecht konsolidiert)')}${td('Änderungen laut Antrag vom 09.07.2025')}${td('Eingearbeiteter Antrag<br> (konsolidierte Fassung)')}</tr></thead>${rows.join('')}</table></body></html>`

describe('parlDionTwoColumns', () => {
  it('keeps the column in force and the proposed wording, without the instructions and the deletions', () => {
    const html = doc([
      `<tr>${td('&nbsp;')}${td('Bundesgesetz, mit dem das Waffengesetz 1996 geändert wird')}${td('&nbsp;')}</tr>`,
      `<tr>${td('(2) … erst drei Werktage nach …')}${td('In § 33 Abs. 2 werden …')}${td('(2) … erst <span class=msoDel><del cite="x">drei Werktage</del></span><span class=msoIns><ins cite="x">nach Ablauf von vier Wochen</ins></span> nach …')}</tr>`,
    ])
    const out = parlDionTwoColumns(html)!
    expect(out).toContain('<td><p>Geltende Fassung</p></td><td><p>Vorgeschlagene Fassung</p></td>')
    expect(out).not.toContain('In § 33 Abs. 2 werden')
    expect(out).toContain('nach Ablauf von vier Wochen')
    expect(out).not.toContain('drei Werktage</del>')
    expect(out.match(/drei Werktage/g)).toHaveLength(1) // only the column in force
  })
  it('refuses another shape', () => {
    expect(parlDionTwoColumns('<table><tr><td>Geltende Fassung</td><td>Vorgeschlagene Fassung</td></tr></table>')).toBeNull()
    expect(parlDionTwoColumns(doc([`<tr>${td('a')}${td('b')}</tr>`]))).toBeNull()
  })
})

/** A cell in a class of the Word template, as the working copy sets every line. */
const cell = (cls: string, s: string) => `<td width="33%" valign=top><p class=${cls}>${s}</p></td>`
const EMPTY = cell('21NovAo1', '&nbsp;')
/** A line of the instructions column alone, as the template sets an instruction, an Artikel line or a title. */
const instruction = (s: string, left = EMPTY) => `<tr>${left}${cell('21NovAo1', s)}${EMPTY}</tr>`

// The working copies are Word's HTML: „§" is `&sect;`, an umlaut `&Auml;`, a
// quotation mark `&#8222;`. The first fixtures above spell them as letters,
// and the reader had learnt only that spelling (28.12.2026).
describe('parlDionTwoColumns — the document writes its characters as entities', () => {
  it('cuts an instruction at its quoted text, so a § cited inside the quotation is not one it is about', () => {
    const html = doc([
      instruction('15. In &sect;&nbsp;6 Abs.&nbsp;9 wird das Zitat &#8222;&sect;&nbsp;5 Abs&nbsp;1&#8220; durch das Zitat &#8222;&sect;&nbsp;5 Abs.&nbsp;1&#8220; ersetzt.'),
      `<tr>${cell('51Abs', '(9) Im Fall des &sect;&nbsp;5 Abs&nbsp;1 gilt …')}${EMPTY}${cell('51Abs', '(9) Im Fall des &sect;&nbsp;5 <span class=msoDel><del>Abs&nbsp;1</del></span><span class=msoIns><ins>Abs.&nbsp;1</ins></span> gilt …')}</tr>`,
    ])
    expect(instructionParagraph('15. In § 6 Abs. 9 wird das Zitat „§ 5 Abs 1“ durch das Zitat „§ 5 Abs. 1“ ersetzt.')).toBe('6')
    const out = parlDionTwoColumns(html)
    expect(out).not.toBeNull()
    expect(out!.match(/<span class=991GldSymbol>§ 6\.<\/span>/g)).toHaveLength(2) // carried into both columns of the row under it
  })
  it('keeps „Änderung des …“ of a package as a heading across both columns', () => {
    const out = parlDionTwoColumns(doc([instruction('Artikel 2'), instruction('&Auml;nderung des Waffengesetzes 1996')]))!
    expect(out).toContain('<tr><td colspan=2><p>Artikel 2</p></td></tr>')
    // As the document writes it: the parser decodes, and nothing decoded goes back into markup.
    expect(out).toContain('<tr><td colspan=2><p>&Auml;nderung des Waffengesetzes 1996</p></td></tr>')
  })
})
