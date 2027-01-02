/**
 * Which of Parliament's answers the cassette never writes
 * (`scripts/lib/namedPersons.ts`): on GitHub it can be read by others.
 */
import { describe, expect, it } from 'vitest'
import { namesPersons } from '../scripts/lib/namedPersons'

const PARLIAMENT = 'https://www.parlament.gv.at'
const empty = new Uint8Array()
const bytes = (text: string, encoding: BufferEncoding = 'utf8') => new Uint8Array(Buffer.from(text, encoding))

describe('namesPersons', () => {
  it('is true for the Stellungnahmen and for whoever wrote or signed one', () => {
    expect(namesPersons(`${PARLIAMENT}/Filter/api/filter/data/142?js=eval&showAll=true`, '{"GP_CODE":["XXVIII"]}', empty)).toBe(true)
    for (const item of ['XXVIII/SNME/1234', 'XXVIII/SN/12', 'XXVIII/BI/1', 'XXVIII/PET/13', 'BR/PET-BR/56', 'XXVIII/SBI/3', 'XXVIII/SPET/4']) {
      expect(namesPersons(`${PARLIAMENT}/gegenstand/${item}?json=True`, null, empty), item).toBe(true)
    }
  })

  it('is true for a list asked for Bürgerinitiativen or Petitionen, which names who signed first', () => {
    const list = `${PARLIAMENT}/Filter/api/filter/data/101?js=eval&showAll=true`
    expect(namesPersons(list, '{"GP_CODE":["XXVIII"],"ITYP":["BI"]}', empty)).toBe(true)
    expect(namesPersons(list, '{"GP_CODE":["XXVIII"],"ITYP":["I"]}', empty)).toBe(false)
  })

  it("is true for a text that says it names them, in any of the site's encodings", () => {
    const url = `${PARLIAMENT}/dokument/XXVIII/I/98/fnameorig.html`
    expect(namesPersons(url, null, bytes('Bevollmächtigte: …'))).toBe(true)
    expect(namesPersons(url, null, bytes('Bevollmächtigter', 'latin1'))).toBe(true)
    expect(namesPersons(url, null, bytes('Bevollm&auml;chtigter'))).toBe(true)
    expect(namesPersons(url, null, bytes('Der Nationalrat hat beschlossen'))).toBe(false)
  })

  it('is false for a draft, a Vorlage and every other source', () => {
    for (const item of ['XXVIII/ME/67', 'XXVIII/I/97', 'XXVIII/A/372']) expect(namesPersons(`${PARLIAMENT}/gegenstand/${item}?json=True`, null, empty), item).toBe(false)
    expect(namesPersons('https://www.ris.bka.gv.at/Dokumente/Begut/X/X.xml', null, bytes('Bevollmächtigte'))).toBe(false)
  })
})
