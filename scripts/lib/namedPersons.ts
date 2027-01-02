/**
 * Which of Parliament's answers name private persons. The server takes the
 * names out after it has fetched (`server/utils/parliament/privacy.ts`,
 * `reduceAnliegenContent`), so what a disk cache sees still holds them, and
 * on GitHub that cache can be read by anyone who can open a pull request
 * (CLAUDE.md, „Private persons are counted, never named"). Such an answer is
 * handed on and never written (`FetchCacheOptions.never`).
 *
 * By address where the address says it, whole kinds rather than the rows with
 * a name: whether a row is a person is the classifier's question, and its
 * answer changes.
 */

/** List 142, the Stellungnahmen; and the items whose record names who wrote, signed or was asked. */
const BY_ADDRESS = /\/Filter\/api\/filter\/data\/142\?|\/gegenstand\/[^/]+\/(?:BI|PET|PET-BR|SN|SNME|SBI|SPET|SPET-BR)\/\d/

/** Lists 101 and 143 name the first signatory of each Bürgerinitiative, which the request asks for. */
const LIST_OF_ANLIEGEN = /"(?:BI|PET|PET-BR)"/

/** A Volksbegehren's Beilage names the Bevollmächtigte; its address does not say that it is one. In any of the site's encodings. */
const BY_WORD = /Erstunterzeichner|Bevollm(?:ä|Ã¤|&auml;|&#228;)chtigt/i

/** `request` is the body of a POST, `answer` the bytes as they came. */
export function namesPersons(url: string, request: string | null, answer: Uint8Array): boolean {
  const { host } = new URL(url)
  if (!host.endsWith('parlament.gv.at')) return false
  return BY_ADDRESS.test(url) || (request !== null && LIST_OF_ANLIEGEN.test(request)) || BY_WORD.test(Buffer.from(answer).toString('latin1'))
}
