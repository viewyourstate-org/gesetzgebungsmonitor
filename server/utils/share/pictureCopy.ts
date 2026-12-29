/**
 * The line under the title of a detail page's picture: what kind of thing it
 * is, and whose. In one place, so that a second language replaces it here;
 * a word the page itself says comes from the page's module.
 *
 * Pure module.
 */
import type { AnliegenKind, LandCode, LandConsultation, RisConsultationKind } from '../../../shared/types'
import { ANLIEGEN_KIND_LABEL } from '../../../shared/utils/anliegen'
import { EU_PAGE_IDENTITY_DE } from '../../../shared/utils/eu'
import { LAND_NAME } from '../../../shared/utils/laender'
import { LAND_ANTRAG_DE } from '../../../shared/utils/landAntraege'
import { RIS_KIND_LABEL } from '../../../shared/utils/risConsultations'

const ANLIEGEN: Readonly<Record<AnliegenKind, string>> = {
  petition: 'Petition an den Nationalrat',
  buergerinitiative: 'Bürgerinitiative an den Nationalrat',
  volksbegehren: ANLIEGEN_KIND_LABEL.volksbegehren.one,
  'petition-bundesrat': ANLIEGEN_KIND_LABEL['petition-bundesrat'].one,
}

export const PICTURE_LINE_DE = {
  draft: (citation: string) => `Ministerialentwurf ${citation}`,
  risDraft: (kind: RisConsultationKind) => `${RIS_KIND_LABEL[kind]} des Bundes`,
  /** `kind` is the word the item's page has for it (`itemCopyDe`). */
  item: (kind: string, citation: string) => `${kind} ${citation}`,
  bundLaw: (citation: string) => `Grundsatzgesetz des Bundes, ${citation}`,
  anliegen: (kind: AnliegenKind) => ANLIEGEN[kind],
  /** Whose draft it is, as its page names it (`landPublisherDe`). */
  landDraft: (d: Pick<LandConsultation, 'kind' | 'land' | 'runBy'>) =>
    `${RIS_KIND_LABEL[d.kind]} des ${d.runBy === 'landtag' ? 'Landtags' : 'Landes'} ${LAND_NAME[d.land]}`,
  landAntrag: (land: LandCode) => `${LAND_ANTRAG_DE.page} ${LAND_NAME[land]}`,
  landLaw: (land: LandCode, typ: string, nr: string) =>
    `${typ === 'Landesverfassungsgesetz' ? 'Verfassungsgesetz' : 'Gesetz'} des Landes ${LAND_NAME[land]}, ${nr}`,
  euAct: EU_PAGE_IDENTITY_DE.akt,
  euProposal: EU_PAGE_IDENTITY_DE.vorschlag,
  euInitiative: EU_PAGE_IDENTITY_DE.initiative,
  euCitizensInitiative: EU_PAGE_IDENTITY_DE.buergerinitiative,
} as const
