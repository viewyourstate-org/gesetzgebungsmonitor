import { describe, expect, it, vi } from 'vitest'

vi.mock('../server/utils/text/pdfDocument', () => ({ withPdf: (_: Uint8Array, read: (doc: unknown) => unknown) => read(DOCUMENT) }))
const { styledPages } = await import('../server/utils/laender/texts/styledPages')

const run = (str: string, hasEOL: boolean, fontName = 'text') => ({ str, hasEOL, fontName })
/** The last page of Wien's Erläuterungen to its Tierhaltegesetz (2026012): the stamp's first line goes on behind the text's last word. */
const RUNS = [
  run('Zu Art. I Z 24 (§ 13 Abs. 2 Z 21):', true, 'heading'), run('… mit einer Mindeststrafe zu sanktionieren.', false),
  run('Dieses Dokument wurde amtssigniert.', true), run('Diese Amtssignatur gilt für Wien als Gemeinde und Land.', true),
  run('Information zur Prüfung des elektronischen Siegels', true), run('bzw. der elektronischen Signatur finden Sie unter:', true), run('https://www.wien.gv.at/amtssignatur', false),
]
const DOCUMENT = {
  numPages: 1,
  getPage: async () => ({
    getOperatorList: async () => null, getTextContent: async () => ({ items: RUNS }), cleanup: () => null,
    commonObjs: { get: (font: string) => ({ name: font === 'heading' ? 'TimesNewRomanPS-BoldMT' : 'TimesNewRomanPSMT' }) },
  }),
}

describe('a page with the weight of its lines', () => {
  it('leaves out the stamp of Wien\'s signature, and keeps one weight per line', async () => {
    const { pages, bold } = await styledPages(new Uint8Array())
    expect(pages[0]!.trim()).toBe('Zu Art. I Z 24 (§ 13 Abs. 2 Z 21):\n… mit einer Mindeststrafe zu sanktionieren.')
    expect(bold[0]).toHaveLength(pages[0]!.split('\n').length)
    expect(bold[0]!.slice(0, 2)).toEqual([true, false])
  })
})
