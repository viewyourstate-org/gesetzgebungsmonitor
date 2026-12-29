/**
 * Whose gap the committee's missing text is (15.11.2026): one map,
 * `LAND_COMMITTEE_TEXT`, decides the pair `texts/stations.ts` builds and
 * the sentence of the comparison's „Methode" (`MethodLandVergleich`) — with
 * `LAND_PLENUM_TEXT` since 12.12.2026, which says whether the Vorlage is held
 * against the text the Landtag passed or against the Kundmachung.
 */
import { describe, expect, it, vi } from 'vitest'
import type { LandCode } from '../shared/types'
import { LAND_COMMITTEE_SENTENCE_DE, LAND_COMMITTEE_TEXT, LAND_PLENUM_SENTENCE_DE, LAND_PLENUM_TEXT, landCommitteeSentenceDe, type LandCommitteeText } from '../shared/utils/laender'
import type { LandDraftRecord } from '../server/utils/laender/texts/stations'

// The Landesgesetzblatt's index is a cached Nitro function; no Kundmachung is read here.
vi.mock('../server/utils/laender/lgblIndex', () => ({ lgblRecord: vi.fn() }))
const { textSources } = await import('../server/utils/laender/texts/stations')

/**
 * The Länder whose readers name a Vorlage text, the step `textSources`
 * reads as `rv`: Oberösterreich's and Tirol's Landtag records, Kärnten's
 * Vorlagen pages, Salzburg's report and law pages (`salzburgLandtag`,
 * `firstTextOf`), Steiermark's chain through PALLAST (`stmkChainOf`). A
 * reader that starts naming one adds its Land here and to the map.
 */
const WITH_VORLAGE_TEXT: readonly LandCode[] = ['ktn', 'ooe', 'sbg', 'stmk', 't']

/** A draft with a Vorlage and a committee report, both with a PDF on a host
 *  the allowlist admits (`safeExternalUrl`). */
const record = {
  draft: { documents: [], stage: null },
  procedure: [{ date: null, label: 'Regierungsvorlage', documentName: { label: 'Regierungsvorlage' }, url: 'https://www.salzburg.gv.at/rv.pdf', station: 'rv' }],
  landtag: { committee: null, subcommittee: false, report: { date: null, label: 'Ausschussbericht', documentName: { label: 'Ausschussbericht' }, url: 'https://www.salzburg.gv.at/ab.pdf' }, motions: [], decision: null },
} as unknown as LandDraftRecord

describe('LAND_COMMITTEE_TEXT', () => {
  it('has a state for every Land with a Vorlage text', () => {
    for (const land of WITH_VORLAGE_TEXT) expect(LAND_COMMITTEE_TEXT[land], land).toBeDefined()
  })

  it('compares the Vorlage with the report exactly where the report carries the text', () => {
    for (const land of WITH_VORLAGE_TEXT) {
      const t = textSources(land, record)
      expect(t.rv, land).toBeDefined()
      expect(Boolean(t.ausschuss), land).toBe(LAND_COMMITTEE_TEXT[land] === 'inReport')
    }
  })

  it('says one sentence per state, and the weakest for a Land outside the map', () => {
    const states = Object.keys(LAND_COMMITTEE_SENTENCE_DE) as LandCommitteeText[]
    expect(states.sort()).toEqual(['inReport', 'reportNotRead', 'reportWithoutText'])
    // Against the text the Landtag passed: every state but the report with the text has its own.
    expect(Object.keys(LAND_PLENUM_SENTENCE_DE).sort()).toEqual(['reportNotRead', 'reportWithoutText'])
    for (const land of WITH_VORLAGE_TEXT) {
      const state = LAND_COMMITTEE_TEXT[land]!
      expect(landCommitteeSentenceDe(land)).toBe(state !== 'inReport' && LAND_PLENUM_TEXT[land] ? LAND_PLENUM_SENTENCE_DE[state] : LAND_COMMITTEE_SENTENCE_DE[state])
      // A draft whose Vorlage the page holds against the Kundmachung, or the committee's text, says that pair's sentence, in every Land.
      expect(landCommitteeSentenceDe(land, 'lgbl')).toBe(LAND_COMMITTEE_SENTENCE_DE[state])
      expect(landCommitteeSentenceDe(land, 'ausschuss')).toBe(LAND_COMMITTEE_SENTENCE_DE[state])
      // Against the text the Landtag passed: that sentence, wherever the committee's text is not read apart.
      expect(landCommitteeSentenceDe(land, 'plenum')).toBe(state === 'inReport' ? LAND_COMMITTEE_SENTENCE_DE[state] : LAND_PLENUM_SENTENCE_DE[state])
    }
    expect(landCommitteeSentenceDe('ooe')).toBe('Was der Ausschuss geändert hat, zeigen wir aus seinem Bericht: Er enthält den Gesetzestext.')
    expect(landCommitteeSentenceDe('sbg')).toBe(
      'Was der Ausschuss geändert hat, zeigen wir hier nicht: Sein Bericht enthält den Gesetzestext nicht. Wir vergleichen die Regierungsvorlage mit dem kundgemachten Gesetz; darin steckt dann auch die redaktionelle Bearbeitung für die Kundmachung.',
    )
    const notRead = 'Was der Ausschuss geändert hat, zeigen wir hier nicht: Den Bericht des Ausschusses lesen wir für dieses Land noch nicht. Wir vergleichen die Regierungsvorlage mit dem kundgemachten Gesetz; darin steckt dann auch die redaktionelle Bearbeitung für die Kundmachung.'
    // Tirol's „Bericht und Antrag" carries no text: eight of eight read (12.12.2026); the Vorlage
    // is held against the text the Landtag passed, which the monitor reads since that day.
    expect(landCommitteeSentenceDe('t')).toBe(
      'Was der Ausschuss geändert hat, zeigen wir nicht gesondert: Sein Bericht enthält den Gesetzestext nicht. Wir vergleichen die Regierungsvorlage mit dem Text, den der Landtag beschlossen hat (Plenarfassung); darin stecken die Änderungen von Ausschuss und Landtag, die redaktionelle Bearbeitung für die Kundmachung noch nicht.',
    )
    expect(landCommitteeSentenceDe('t', 'lgbl')).toBe(landCommitteeSentenceDe('sbg'))
    expect(landCommitteeSentenceDe('ktn')).toBe(notRead)
    // Never „the Land publishes none" for a Land the map does not know.
    expect(landCommitteeSentenceDe('w')).toBe(notRead)
  })
})

/*
 * A Beschluss without its vote (05.12.2026): the row stays and says why, by
 * the lead word the evidence carries (`LAND_VOTE_GAP_DE`).
 */
describe('a Landtag\'s vote the monitor does not have', async () => {
  const { landVoteGapDe, LAND_LANDTAG_DE } = await import('../shared/utils/laender')
  const { splitGap } = await import('../shared/utils/gaps')
  const none = { report: null, decision: { date: '2026-10-01', vote: null } }
  const report = { report: { date: null, label: 'Ausschussbericht', documentName: { label: 'Ausschussbericht' }, url: 'https://www.salzburg.gv.at/00201lpi/x.pdf' }, decision: { date: '2026-10-01', vote: null } }

  it('names the Land\'s body and whose gap it is', () => {
    expect(landVoteGapDe('ktn', none, 'landtag')).toBe('Nicht im Monitor: Wie der Kärntner Landtag abgestimmt hat, liest der Monitor nicht. Die Seiten des Landes, aus denen er den Beschluss kennt, nennen ihn ohne Abstimmung.')
    // Tirol: the committee's row is named only where the page shows it (review, 05.12.2026).
    expect(landVoteGapDe('bgld', none, 'land')).toBe('Nicht im Monitor: Wie der Burgenländische Landtag abgestimmt hat, liest der Monitor bei diesem Gesetz nicht.')
    expect(landVoteGapDe('stmk', none, 'landtag', true)).toBe('Gerade nicht abrufbar: die Beschlüsse des Landtags Steiermark, aus denen der Monitor die Abstimmung liest. Er liest sie nach und nach ein.')
    expect(landVoteGapDe('t', { ...none, committeeVote: 'Einstimmig' }, 'landtag')).toBe('Nicht im Monitor: Wie der Tiroler Landtag im Plenum abgestimmt hat, liest der Monitor nicht. Die Seite des Landtags zum Gegenstand nennt die Abstimmung nur im Ausschuss.')
    expect(landVoteGapDe('t', none, 'landtag')).toBe('Nicht im Monitor: Wie der Tiroler Landtag im Plenum abgestimmt hat, liest der Monitor nicht.')
    expect(splitGap(landVoteGapDe('ooe', none, 'landtag'))?.kind).toBe('outOfScope')
    // Salzburg (review, 05.12.2026): a report read without its vote is a failed reading, one
    // not loaded is the source's moment, one never tried (a law page from RIS alone) is scope,
    // and no report linked is scope.
    expect(splitGap(landVoteGapDe('sbg', { ...report, reportRead: true }, 'landtag'))?.kind).toBe('unreadable')
    expect(splitGap(landVoteGapDe('sbg', { ...report, reportRead: false }, 'landtag'))?.kind).toBe('unavailable')
    expect(splitGap(landVoteGapDe('sbg', report, 'ris'))?.kind).toBe('outOfScope')
    expect(splitGap(landVoteGapDe('sbg', none, 'landtag'))?.kind).toBe('outOfScope')
    // Steiermark (17.12.2026): the vote is read from the Beschluss's head, and a Beschluss stands
    // only once read, so one without its vote is a head in a form not read (`stmkVoteOf`).
    expect(landVoteGapDe('stmk', none, 'landtag')).toBe('Nicht lesbar: Wie der Landtag Steiermark abgestimmt hat, las der Monitor aus dem Beschluss nicht heraus.')
    // One that names no vote, as those before 2012 (29.12.2026): nothing was there to read.
    expect(landVoteGapDe('stmk', { ...none, decision: { date: '2006-01-17', vote: null, voteUnnamed: true } }, 'landtag')).toBe('Nicht im Monitor: Eine Abstimmung nennt der Beschluss des Landtags Steiermark nicht, und dessen Wortprotokolle liest der Monitor nicht.')
  })

  it('says per Land on what a Landesgesetzblatt found by the Beschluss\'s day rests (17.12.2026)', async () => {
    const { lgblByBeschlussDe } = await import('../shared/utils/laender')
    // Kärnten's as it stood on the page: the Land records the Beschluss.
    expect(lgblByBeschlussDe('ktn')).toBe('Vom Monitor im Rechtsinformationssystem gefunden: das einzige Landesgesetzblatt, das mit dem Datum des Landtagsbeschlusses, den das Land verzeichnet, und unter dem Titel des Entwurfs kundgemacht wurde.')
    // Steiermark: the monitor found the Beschluss in the Landtag, and searched under the Vorlage's title.
    expect(lgblByBeschlussDe('stmk')).toBe('Vom Monitor im Rechtsinformationssystem gefunden: das einzige Landesgesetzblatt, das mit dem Datum des Landtagsbeschlusses, den der Monitor im Landtag Steiermark gefunden hat, und unter dem Titel der Regierungsvorlage kundgemacht wurde.')
    // Burgenland: under the title of the Vorlage the monitor assigned to the draft (27.12.2026).
    expect(lgblByBeschlussDe('bgld')).toBe('Vom Monitor im Rechtsinformationssystem gefunden: das einzige Landesgesetzblatt, das mit dem Datum des Landtagsbeschlusses und unter dem Titel der Regierungsvorlage kundgemacht wurde, die der Monitor dem Entwurf zugeordnet hat.')
    for (const land of ['noe', 'ooe', 'sbg', 't', 'vbg', 'w'] as LandCode[]) expect(lgblByBeschlussDe(land), land).toBeNull()
  })

  it('on a law\'s page, RIS\'s day without a vote, for every other Land', () => {
    for (const land of ['bgld', 'ktn', 'noe', 'ooe', 'stmk', 't', 'vbg', 'w'] as LandCode[]) {
      expect(landVoteGapDe(land, none, 'ris')).toBe(`Nicht im Monitor: Wie ${LAND_LANDTAG_DE[land]} abgestimmt hat, liest der Monitor bei diesem Gesetz nicht: Das Rechtsinformationssystem nennt nur den Tag des Beschlusses.`)
    }
  })

  it('on a law\'s page without RIS\'s day, names no source for the day (review, 05.12.2026)', () => {
    expect(landVoteGapDe('ktn', { report: null, decision: null }, 'ris')).toBe('Nicht im Monitor: Wie der Kärntner Landtag abgestimmt hat, liest der Monitor nicht.')
  })

  it('never claims the Land publishes no vote', () => {
    for (const land of Object.keys(LAND_LANDTAG_DE) as LandCode[]) {
      for (const from of ['landtag', 'ris', 'land'] as const) {
        for (const l of [none, report]) expect(splitGap(landVoteGapDe(land, l, from))?.kind).not.toBe('notPublished')
      }
    }
  })
})
