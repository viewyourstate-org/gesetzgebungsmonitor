import { describe, expect, it } from 'vitest'
import {
  BGBL_ACCEPT,
  BGBL_SILENCE_MEANS_SOMETHING_DAYS,
  BGBL_WINDOW_DAYS,
  bgblAmends,
  bgblCandidates,
  bgblNames,
  bgblOutcomeState,
  bgblTitleCore,
  bgblTitleScore,
  bgblVerdict,
  bgblVerdictAmong,
  bgblVerdictState,
  isRunningYear,
  joinDraftToBgbl,
  type BgblJoinDraft,
  type BgblRecord,
} from '../server/utils/ris/bgblJoin'

function record(over: Partial<BgblRecord> = {}): BgblRecord {
  return {
    id: 'BGBLA_2026_II_50',
    teil: 'Teil2',
    nummer: 'BGBl. II Nr. 50/2026',
    datum: '2026-03-16',
    kurztitel: 'Änderung der Honigverordnung',
    titel:
      'Verordnung der Bundesministerin für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die Honigverordnung geändert wird',
    stelle: 'BMASGPK (Bundesministerium für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz)',
    gp: null,
    regierungsvorlagen: [],
    initiativantraege: [],
    ausschussberichte: [],
    typ: 'Verordnung',
    datumNationalrat: null,
    ...over,
  }
}

function draft(over: Partial<BgblJoinDraft> = {}): BgblJoinDraft {
  return {
    kurztitel: 'Honigverordnung, Änderung',
    titel: 'Verordnung, mit der die Honigverordnung geändert wird',
    stelle: 'BMASGPK (Bundesministerium für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz)',
    ende: '2026-01-15',
    ...over,
  }
}

describe('bgblTitleCore', () => {
  it('drops the formulaic preamble, which says only what the Ressort field says', () => {
    const core = bgblTitleCore(
      'Verordnung des Bundesministers für Finanzen, mit der die Sachbezugswerteverordnung geändert wird',
    )
    expect(core).not.toContain('finanzen')
    expect(core).toContain('sachbezugswerteverordnung')
  })

  it('drops a ministry name with commas whole, not only up to its first comma', () => {
    // BMLUK's name carries two commas; cut at the first, „klima und
    // umweltschutz regionen und wasserwirtschaft" stayed in every title of
    // the Ressort (21.10.2026).
    const core = bgblTitleCore(
      'Verordnung des Bundesministers für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft, mit der die Schutzwaldverordnung geändert wird',
    )
    expect(core).toBe('mit der die schutzwaldverordnung geändert wird')
    expect(bgblTitleCore(
      'Verordnung des Bundesministers für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft über die Vermarktung von Eiern',
    )).toBe('über die vermarktung von eiern')
  })

  it('keeps the first-comma cut where that comma lies inside the content', () => {
    // Both sides cut to the same tail, which is what matches them at 1,000.
    expect(bgblTitleCore(
      'Verordnung des Bundesministers für Finanzen über das Vorliegen einer vergleichbaren Zielsetzung bei Bildungsleistungen (USt-BildungsleistungsVO, UStBLV)',
    )).toBe('ustblv')
  })

  it('drops the word that stands on every record of Teil II', () => {
    // "Verordnung" here is what "Bundesgesetz" is in Teil I: on both sides of
    // every pair, so it can only inflate a score.
    expect(bgblTitleCore('Ratenzahlungs-Verordnung')).toBe('ratenzahlungs')
  })
})

describe('joinDraftToBgbl — the ministry name is no evidence', () => {
  it('does not give eight BMLUK drafts the one Schutzwaldverordnung', () => {
    const bmluk = 'BMLUK (Bundesministerium für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft)'
    const schutzwald = record({
      id: 'BGBLA_2026_II_303',
      nummer: 'BGBl. II Nr. 303/2026',
      datum: '2026-10-14',
      kurztitel: 'Änderung der Schutzwaldverordnung',
      titel: 'Verordnung des Bundesministers für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft, mit der die Schutzwaldverordnung geändert wird',
      stelle: bmluk,
    })
    const pre = 'Verordnung des Bundesministers für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft'
    const eier = draft({ kurztitel: 'Verordnung über die Vermarktung von Eiern', titel: `${pre} über die Vermarktung von Eiern`, stelle: bmluk, ende: '2026-06-15' })
    const own = draft({ kurztitel: 'Verordnung, mit der die Schutzwaldverordnung geändert wird', titel: `${pre}, mit der die Schutzwaldverordnung geändert wird`, stelle: bmluk, ende: '2026-06-24' })
    expect(joinDraftToBgbl(eier, [schutzwald])).toBeNull()
    expect(joinDraftToBgbl(own, [schutzwald])?.record.nummer).toBe('BGBl. II Nr. 303/2026')
  })
})

describe('joinDraftToBgbl — what it compares, and what it skips', () => {
  it('lets no foreign Stelle stand in the way of the own Ressort', () => {
    // Since 22.10.2026 a foreign record is skipped before its title is
    // compared — the verdict is the one the filtered ranking always gave: a
    // foreign Kundmachung with the same title is no rival, and no tie.
    const own = record({ id: 'OWN' })
    const foreign = record({ id: 'FOREIGN', datum: '2026-03-20', stelle: 'Vorstand der E-Control' })
    expect(joinDraftToBgbl(draft(), [foreign, own])?.record.id).toBe('OWN')
    // The measurement still sees both.
    expect(bgblCandidates(draft(), [foreign, own]).map((c) => c.record.id)).toEqual(['OWN', 'FOREIGN'])
  })

  it('reads the same record afresh for every draft that asks about it', () => {
    // What is kept per record (issue day, Stelle, title cores) must carry
    // nothing of the draft that asked first.
    const r = record()
    expect(joinDraftToBgbl(draft({ ende: '2026-01-15' }), [r])?.days).toBe(60)
    expect(joinDraftToBgbl(draft({ ende: '2026-03-01' }), [r])?.days).toBe(15)
    expect(joinDraftToBgbl(draft({ ende: '2026-03-01', stelle: 'BMF (Bundesministerium für Finanzen)' }), [r])).toBeNull()
    // Whole days across a leap day, as `daysBetween` counts them.
    expect(joinDraftToBgbl(draft({ ende: '2024-02-28' }), [record({ datum: '2024-03-01' })])?.days).toBe(2)
  })
})

describe('bgblTitleScore', () => {
  it('scores the same short title as a full match', () => {
    const d = draft({ kurztitel: 'Studienbeihilfen-Valorisierungsverordnung 2026', titel: null })
    const r = record({ kurztitel: 'Studienbeihilfen-Valorisierungsverordnung 2026', titel: null })
    expect(bgblTitleScore(d, r)).toBeGreaterThanOrEqual(0.99)
  })

  it('survives a hyphen the ministries set differently', () => {
    // Measured on the corpus: the draft writes „2. AltlastenatlasVO-Novelle
    // 2025", the Kundmachung „2. Altlastenatlas-VO-Novelle 2025". Plain
    // Jaccard scores that 0.50 and loses a correct match.
    const d = draft({ kurztitel: '2. AltlastenatlasVO-Novelle 2025', titel: null })
    const r = record({ kurztitel: '2. Altlastenatlas-VO-Novelle 2025', titel: null })
    expect(bgblTitleScore(d, r)).toBeGreaterThanOrEqual(0.72)
  })

  it('compares the long title too, for drafts that carry no Kurztitel', () => {
    const d = draft({ kurztitel: null })
    expect(bgblTitleScore(d, record())).toBeGreaterThanOrEqual(0.72)
  })

  it('does not tie two unrelated Verordnungen together', () => {
    const d = draft({ kurztitel: 'Schutzwaldverordnung, Änderung', titel: null })
    const r = record({ kurztitel: 'Ratenzahlungs-Verordnung', titel: null })
    expect(bgblTitleScore(d, r)).toBeLessThan(0.4)
  })
})

describe('joinDraftToBgbl', () => {
  it('finds the Kundmachung of a draft', () => {
    const hit = joinDraftToBgbl(draft(), [record()])
    expect(hit?.record.nummer).toBe('BGBl. II Nr. 50/2026')
    expect(hit?.days).toBe(60)
  })

  it('refuses a record of another Stelle, however well the title fits', () => {
    // Two bodies cannot promulgate the same Verordnung. A title can coincide;
    // this cannot — so it is a hard no, not a deduction.
    const hit = joinDraftToBgbl(draft(), [record({ stelle: 'Vorstand der E-Control' })])
    expect(hit).toBeNull()
  })

  it('accepts the successor ministry of a government reshuffle', () => {
    // Frist under one government, Kundmachung under the next: BMK → BMLUK is
    // a lineage group in `risJoin`, and without it every draft that straddles
    // March 2025 would read as "never promulgated".
    const d = draft({ stelle: 'BMK (Bundesministerium für Klimaschutz)', kurztitel: 'Honigverordnung, Änderung' })
    const hit = joinDraftToBgbl(d, [record({ stelle: 'BMLUK (Bundesministerium für Land- und Forstwirtschaft)' })])
    expect(hit?.ministry).toBe(0.5)
  })

  it('prefers the Kundmachung RIS files under the predecessor to the next Novelle', () => {
    // GuK-LFV-Novelle 2018: a draft of the BMASGK, promulgated as Nr. 365/2018
    // under the BMGF's code. Refused as foreign, it left the draft to the
    // Novelle of 2019.
    const titel = 'Verordnung der Bundesministerin für Arbeit, Soziales, Gesundheit und Konsumentenschutz, mit der die Gesundheits- und Krankenpflege-Lehr- und Führungsaufgaben-Verordnung geändert wird'
    const d = draft({ kurztitel: 'GuK-LFV-Novelle 2018', titel, stelle: 'BMASGK (Bundesministerium für Arbeit, Soziales, Gesundheit und Konsumentenschutz)', beginn: '2018-09-04', ende: '2018-10-03' })
    const own = record({ id: 'OWN', nummer: 'BGBl. II Nr. 365/2018', datum: '2018-12-21', kurztitel: 'GuK-LFV-Novelle 2018', titel: `${titel} (GuK-LFV-Novelle 2018)`, stelle: 'BMGF (Bundesministerium für Gesundheit und Frauen)' })
    const next = record({ id: 'NEXT', nummer: 'BGBl. II Nr. 357/2019', datum: '2019-11-28', kurztitel: 'GuK-LFV-Novelle 2019', titel: `${titel} (GuK-LFV-Novelle 2019)`, stelle: 'BMASGK (Bundesministerium für Arbeit, Soziales, Gesundheit und Konsumentenschutz)' })
    expect(joinDraftToBgbl(d, [next, own])?.record.id).toBe('OWN')
  })

  it('finds the Kundmachung the successor issued under the same name (Geflügelhygieneverordnung 2007)', () => {
    const name = 'Geflügelhygieneverordnung 2007'
    const about = `über Gesundheitskontrollen und Hygienemaßnahmen in Geflügel-Betrieben (${name})`
    const d = draft({ kurztitel: name, titel: `Verordnung der Bundesministerin für Gesundheit und Frauen ${about}`, stelle: 'BMGF (Bundesministerium für Gesundheit und Frauen)', beginn: '2007-01-11', ende: '2007-02-09' })
    const own = record({ id: 'OWN', nummer: 'BGBl. II Nr. 100/2007', datum: '2007-04-30', kurztitel: name, titel: `Verordnung der Bundesministerin für Gesundheit, Familie und Jugend ${about}`, stelle: 'BMGFJ (Bundesministerium für Gesundheit, Familie und Jugend)' })
    expect(joinDraftToBgbl(d, [own])?.record.id).toBe('OWN')
  })

  it('does not count the BMWF as the BMBWK\'s successor (Doktoratsstudium, 2007)', () => {
    // The Verordnung of 2007 was filed under the BMBWK. The BMWF's of 2008 has
    // a draft of its own, and says „Masterstudiengänge" as the draft of 2007 did.
    const about = (who: string) => `Doktoratsstudium der technischen Wissenschaften für Absolventinnen und Absolventen von Fachhochschul-${who}`
    const of = (who: string) => ({ kurztitel: about(who), titel: `Verordnung des Bundesministers für Wissenschaft und Forschung über das ${about(who)}` })
    const d = draft({ ...of('Masterstudiengängen technischer Richtung'), stelle: 'BMBWK (Bundesministerium für Bildung, Wissenschaft und Kultur)', beginn: '2007-04-16', ende: '2007-04-30' })
    const own = record({ id: 'OWN', datum: '2007-09-06', ...of('Studiengängen technischer Richtung'), stelle: 'BMBWK (Bundesministerium für Bildung, Wissenschaft und Kultur)' })
    const next = record({ id: 'NEXT', datum: '2008-07-15', ...of('Masterstudiengängen'), stelle: 'BMWF (Bundesministerium für Wissenschaft und Forschung)' })
    expect(joinDraftToBgbl(d, [own, next])?.record.id).toBe('OWN')
  })

  it('ignores Teil I — a Verordnung is never promulgated there', () => {
    expect(joinDraftToBgbl(draft(), [record({ teil: 'Teil1' })])).toBeNull()
  })

  it('ignores a Kundmachung outside the window', () => {
    const early = record({ datum: '2025-11-01' })
    const late = record({ datum: '2028-01-01' })
    expect(joinDraftToBgbl(draft(), [early, late])).toBeNull()
    expect(BGBL_WINDOW_DAYS[0]).toBeLessThan(0)
  })

  it('takes the first Kundmachung after the deadline when two titles tie', () => {
    // Annually amended Verordnungen carry the same title every year, so a
    // tie on the title is the NORMAL case, not an ambiguous one — and the
    // first promulgation after this consultation's deadline is the one it
    // produced. Refusing here cost 21 drafts on the corpus, some scoring
    // 1.000 (`pnpm corpus:bgbl2`).
    const a = record({ id: 'A', nummer: 'BGBl. II Nr. 50/2026', datum: '2026-03-16' })
    const b = record({ id: 'B', nummer: 'BGBl. II Nr. 180/2026', datum: '2026-07-01' })
    expect(joinDraftToBgbl(draft(), [a, b])?.record.id).toBe('A')
  })

  it('still refuses when the tied Kundmachungen sit close together', () => {
    // Within a couple of months the order says nothing: both can come from
    // the same consultation (a correction, a second part), and picking one
    // would be a coin toss dressed up as a fact.
    const a = record({ id: 'A', nummer: 'BGBl. II Nr. 50/2026', datum: '2026-03-16' })
    const b = record({ id: 'B', nummer: 'BGBl. II Nr. 60/2026', datum: '2026-04-02' })
    expect(joinDraftToBgbl(draft(), [a, b])).toBeNull()
  })

  it('takes the earlier Kundmachung when the margin is clear', () => {
    const a = record({ id: 'A', nummer: 'BGBl. II Nr. 50/2026', datum: '2026-03-16' })
    const b = record({ id: 'B', nummer: 'BGBl. II Nr. 180/2026', datum: '2026-07-01', kurztitel: 'Änderung der Zeugnisformularverordnung', titel: null })
    expect(joinDraftToBgbl(draft(), [a, b])?.record.id).toBe('A')
  })

  it('says nothing about a draft without a deadline', () => {
    expect(joinDraftToBgbl(draft({ ende: null }), [record()])).toBeNull()
    expect(bgblCandidates(draft({ ende: null }), [record()])).toEqual([])
  })

  it('ranks candidates for inspection even when it would refuse them', () => {
    // The measurement has to see what nearly matched: a threshold checked
    // only against its hits is not checked.
    const foreign = record({ stelle: 'Vorstand der E-Control' })
    expect(bgblCandidates(draft(), [foreign])[0]?.ministry).toBe(0)
  })
})

/**
 * A side of ONE word that matches only by its first eight letters
 * (22.10.2026). Measured on GP XXV–XXVIII: 13 of 1.405 matches rested on
 * it, nine of them plainly wrong — and each wrong one also tied with the
 * right Kundmachung of the same day and kept that draft from its own.
 * The titles below are the corpus's own.
 */
describe('joinDraftToBgbl — one word is no title', () => {
  const bmg = 'BMGF (Bundesministerium für Gesundheit und Frauen)'

  it('does not let a word stand for the Verordnung it only begins', () => {
    // „Psychotropen" (of the Grenzmengenverordnung) begins
    // „Psychotropenverordnung" — another Verordnung. Scored 0,900 until then.
    const d = draft({
      kurztitel: 'Änderung der Psychotropen-Grenzmengenverordnung',
      titel: 'Verordnung der Bundesministerin für Gesundheit und Frauen, mit der die Psychotropen-Grenzmengenverordnung geändert wird',
      stelle: bmg,
      ende: '2017-06-02',
    })
    const r = record({
      nummer: 'BGBl. II Nr. 291/2017',
      datum: '2017-10-30',
      kurztitel: 'Änderung der Psychotropenverordnung',
      titel: 'Verordnung der Bundesministerin für Gesundheit und Frauen, mit der die Psychotropenverordnung geändert wird',
      stelle: bmg,
    })
    expect(bgblTitleScore(d, r)).toBeLessThan(BGBL_ACCEPT)
    expect(joinDraftToBgbl(d, [r])).toBeNull()
  })

  it('still counts the one word where the other side carries it whole', () => {
    const d = draft({ kurztitel: 'Mutterschutzverordnung', titel: null })
    const r = record({ kurztitel: 'Mutterschutzverordnung – MSchV', titel: null })
    expect(bgblTitleScore(d, r)).toBe(0.9)
  })

  it('keeps the prefix match that the common beginning carries', () => {
    const d = draft({ kurztitel: 'Novelle der Schweinegesundheits-Verordnung', titel: null })
    const r = record({
      kurztitel: '1. Novelle der Schweinegesundheitsverordnung',
      titel: 'Verordnung des Bundesministers für Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die Schweinegesundheitsverordnung geändert wird (1. Novelle der Schweinegesundheitsverordnung)',
    })
    expect(bgblTitleScore(d, r)).toBeGreaterThanOrEqual(BGBL_ACCEPT)
  })

  it('gives the draft its own Kundmachung once the prefix rival is gone', () => {
    // Promulgated the same day: the Ausbildungsordnung and an amendment of
    // the Lehrberufsliste, which „Lehrberuf" in the draft's title used to
    // tie at 0,900 — a tie on the same day, so no answer at all.
    const bmwfw = 'BMWFW (Bundesministerium für Wissenschaft, Forschung und Wirtschaft)'
    const d = draft({
      kurztitel: 'Klavierbau-Ausbildungsordnung',
      titel: 'Verordnung des Bundesministers für Wissenschaft, Forschung und Wirtschaft über die Berufsausbildung im Lehrberuf Klavierbau (Klavierbau-Ausbildungsordnung)',
      stelle: bmwfw,
      ende: '2016-04-22',
    })
    const liste = record({ id: 'LISTE', nummer: 'BGBl. II Nr. 120/2016', datum: '2016-05-30', kurztitel: 'Änderung der Lehrberufsliste', titel: null, stelle: bmwfw })
    const own = record({ id: 'OWN', nummer: 'BGBl. II Nr. 126/2016', datum: '2016-05-30', kurztitel: 'Klavierbau-Ausbildungsordnung 2016', titel: null, stelle: bmwfw })
    expect(joinDraftToBgbl(d, [liste, own])?.record.id).toBe('OWN')
  })
})

/**
 * Which Kundmachung a tie on the title goes to (22.10.2026): the first after
 * the end of the Frist — what the comments always said, and what the plain
 * day count did not do, because the window's negative days sorted first.
 */
describe('joinDraftToBgbl — before and after the Frist', () => {
  const bmaw = 'BMAW (Bundesministerium für Arbeit und Wirtschaft)'
  const lehrberufsliste = (over: Partial<BgblRecord>) =>
    record({
      kurztitel: 'Änderung der Lehrberufslisteverordnung',
      titel: 'Verordnung des Bundesministers für Arbeit und Wirtschaft, mit der die Lehrberufslisteverordnung geändert wird',
      stelle: bmaw,
      ...over,
    })
  // Begutachtung 27.06.–25.07.2024.
  const d = draft({
    kurztitel: 'Änderung der Lehrberufslisteverordnung',
    titel: 'Verordnung des Bundesministers für Arbeit und Wirtschaft, mit der die Lehrberufslisteverordnung geändert wird',
    stelle: bmaw,
    ende: '2024-07-25',
  })
  // Issued while this draft was in Begutachtung — the previous draft's.
  const during = lehrberufsliste({ id: 'DURING', nummer: 'BGBl. II Nr. 179/2024', datum: '2024-07-03' })
  const after = lehrberufsliste({ id: 'AFTER', nummer: 'BGBl. II Nr. 376/2024', datum: '2024-12-18' })

  it('takes the first Kundmachung after the Frist over one issued during the Begutachtung', () => {
    const hit = joinDraftToBgbl(d, [during, after])
    expect(hit?.record.id).toBe('AFTER')
    expect(hit?.days).toBe(146)
    expect(bgblCandidates(d, [during, after]).map((c) => c.record.id)).toEqual(['AFTER', 'DURING'])
  })

  it('keeps one before the Frist where nothing equal came after it', () => {
    expect(joinDraftToBgbl(d, [during])?.days).toBe(-22)
  })

  it('still refuses when the one before the Frist lies close to the one after it', () => {
    // „Änderung der Suchtgiftverordnung", Frist 16.04.2020: Nr. 145/2020
    // seven days before, Nr. 215/2020 32 days after — the order alone would
    // pick the second; 39 days apart, the time says nothing.
    const soon = lehrberufsliste({ id: 'SOON', datum: '2024-08-20' })
    const close = lehrberufsliste({ id: 'CLOSE', datum: '2024-07-18' })
    expect(joinDraftToBgbl(d, [close, soon, after])).toBeNull()
  })

  it('refuses where the score prefers the one before the Frist and the time the one after it', () => {
    // A description, not a name (`bgblNames`): neither side is named, and
    // only score and time are left to disagree.
    const words = 'Begrenzung von Abwasseremissionen Fließgewässer Kanalisationen Siedlungsgebiete Einzelobjekte Extremlage Reinigungsanlagen Methoden Anpassung Messwerte Grenzwerte'
    const nearTie = draft({ kurztitel: words, titel: null, stelle: bmaw, ende: '2024-07-25' })
    const before = record({ id: 'BEFORE', datum: '2024-07-10', kurztitel: words, titel: null, stelle: bmaw })
    const later = record({ id: 'LATER', datum: '2024-11-02', kurztitel: `${words} Übergangsbestimmungen`, titel: null, stelle: bmaw })
    // 1,000 against 0,923: within the margin, so the time would decide — and
    // it points the other way.
    expect(bgblTitleScore(nearTie, before) - bgblTitleScore(nearTie, later)).toBeLessThan(0.08)
    expect(joinDraftToBgbl(nearTie, [before, later])).toBeNull()
  })
})

/**
 * A Kundmachung issued before the Begutachtung began cannot be its result
 * (22.10.2026). The window reaches 30 days back from the end of the Frist,
 * past the Beginn of every shorter Begutachtung.
 */
describe('joinDraftToBgbl — not before the Begutachtung began', () => {
  // Beginn 01.01., Frist 15.01.: the window opens on 16.12.
  const d = draft({ ende: '2026-01-15', beginn: '2026-01-01' })

  it('never chooses a Kundmachung issued the day before the Begutachtung began', () => {
    const dayBefore = record({ datum: '2025-12-31' })
    expect(joinDraftToBgbl(d, [dayBefore])).toBeNull()
    // The measurement still sees it, flagged.
    expect(bgblCandidates(d, [dayBefore])[0]?.beforeBeginn).toBe(true)
  })

  it('can still choose one issued on the day it began', () => {
    const hit = joinDraftToBgbl(d, [record({ datum: '2026-01-01' })])
    expect(hit?.days).toBe(-14)
    expect(hit?.beforeBeginn).toBe(false)
  })

  it('joins a draft without a Beginn as before', () => {
    expect(joinDraftToBgbl(draft({ ende: '2026-01-15' }), [record({ datum: '2025-12-31' })])?.days).toBe(-15)
  })

  it('does not count one from before the Beginn as a rival either', () => {
    // Winterfahrverbotskalender Salzburg 2024 (Begutachtung 09.–18.01.2024):
    // the Tirol calendar of 08.01. tied within the margin, 17 days from the
    // A 10's of 25.01., and kept the right one out.
    const bmk = 'BMK (Bundesministerium für Klimaschutz, Umwelt, Energie, Mobilität, Innovation und Technologie)'
    const pre = 'Verordnung der Bundesministerin für Klimaschutz, Umwelt, Energie, Mobilität, Innovation und Technologie, mit der für die'
    const salzburg = draft({
      kurztitel: 'Winterfahrverbotskalender Salzburg 2024',
      titel: `${pre} A 10 Tauern Autobahn an bestimmten Freitagen und Samstagen im Winter 2024 ein Fahrverbot für Lastkraftfahrzeuge verfügt wird (Winterfahrverbotskalender Salzburg 2024)`,
      stelle: bmk,
      ende: '2024-01-18',
      beginn: '2024-01-09',
    })
    const a10 = record({
      id: 'A10',
      nummer: 'BGBl. II Nr. 24/2024',
      datum: '2024-01-25',
      kurztitel: 'Winterfahrverbotskalender A 10 2024',
      titel: `${pre} A 10 Tauern Autobahn an bestimmten Freitagen und Samstagen im Winter 2024 ein Fahrverbot für Lastkraftfahrzeuge verfügt wird (Winterfahrverbotskalender A 10 2024)`,
      stelle: bmk,
    })
    const tirol = record({
      id: 'TIROL',
      nummer: 'BGBl. II Nr. 2/2024',
      datum: '2024-01-08',
      kurztitel: 'Winterfahrverbotskalender 2024',
      titel: `${pre} A 12 Inntalautobahn und die A 13 Brennerautobahn an bestimmten Samstagen im Winter 2024 ein Fahrverbot für Lastkraftfahrzeuge verfügt wird (Winterfahrverbotskalender 2024)`,
      stelle: bmk,
    })
    expect(joinDraftToBgbl({ ...salzburg, beginn: null }, [tirol, a10])).toBeNull()
    expect(joinDraftToBgbl(salzburg, [tirol, a10])?.record.id).toBe('A10')
  })
})

/**
 * A refusal is not an empty search (22.10.2026). Until then both came back
 * as null, and 180 days after the Frist the page said „keine Kundmachung
 * gefunden" about a draft for which two had been found — 57 drafts of
 * GP XXII–XXVII.
 */
describe('bgblVerdict — the same name before the score', () => {
  const BMF = 'BMF (Bundesministerium für Finanzen)'
  const BMDW = 'BMDW (Bundesministerium für Digitalisierung und Wirtschaftsstandort)'
  const BMI = 'BMI (Bundesministerium für Inneres)'
  const BMBWK = 'BMBWK (Bundesministerium für Bildung, Wissenschaft und Kultur)'
  const MBA_SOZIAL =
    'Verordnung der Bundesministerin für Bildung, Wissenschaft und Kultur über die Verleihung der Bezeichnung „Lehrgang universitären Charakters“ sowie über die Festlegung der Bezeichnungen „Akademische Sozialmanagerin“ und „Akademischer Sozialmanager“ und des akademischen Grades „Master of Business Administration (Sozialmanagement)“'

  it('takes the Verordnung itself, not its later amendment that scores higher', () => {
    // The amendment names the Verordnung, so `cont` gives it 1,000 and the
    // Verordnung itself only 0,900 (Frist 22.07.2015, 14.11.2026).
    const rksv = record({
      id: 'RKSV',
      nummer: 'BGBl. II Nr. 410/2015',
      datum: '2015-12-11',
      kurztitel: 'Registrierkassensicherheitsverordnung, RKSV',
      titel:
        'Verordnung des Bundesministers für Finanzen über die technischen Einzelheiten für Sicherheitseinrichtungen in den Registrierkassen und andere, der Datensicherheit dienende Maßnahmen (Registrierkassensicherheitsverordnung, RKSV)',
      stelle: BMF,
    })
    const amendment = record({
      id: 'AENDERUNG',
      nummer: 'BGBl. II Nr. 210/2016',
      datum: '2016-08-03',
      kurztitel: 'Änderung der Registrierkassensicherheitsverordnung',
      titel: 'Verordnung des Bundesministers für Finanzen, mit der die Registrierkassensicherheitsverordnung geändert wird',
      stelle: BMF,
    })
    const d = draft({
      kurztitel: 'Registrierkassensicherheitsverordnung',
      titel:
        'Verordnung des Bundesministers für Finanzen über die technischen Einzelheiten für Sicherheitseinrichtungen in den Registrierkassen und andere, der Datensicherheit dienende Maßnahmen (Registrierkassensicherheitsverordnung, RKS-V)',
      stelle: BMF,
      beginn: '2015-07-01',
      ende: '2015-07-22',
    })
    expect(bgblTitleScore(d, amendment)).toBeGreaterThan(bgblTitleScore(d, rksv))
    expect(joinDraftToBgbl(d, [rksv, amendment])?.record.id).toBe('RKSV')
  })

  it('reads „-VO" and „V" as one Abkürzung (EKB-InvestitionsV)', () => {
    // The draft of 2023 against its Verordnung, its amendment of 2024 and
    // a foreign Investitionskostenersatzverordnung — before 22.10.2026 three
    // candidates tied at 0,900 here.
    const titel = (abk: string) =>
      `Verordnung des Bundesministers für Finanzen und der Bundesministerin für Klimaschutz, Umwelt, Energie, Mobilität, Innovation und Technologie über den Absetzbetrag für begünstigte Investitionen im Rahmen der Energiekrisenbeiträge (${abk})`
    const own = record({ id: 'EKB', nummer: 'BGBl. II Nr. 194/2023', datum: '2023-06-26', kurztitel: 'EKB-InvestitionsV', titel: titel('EKB-InvestitionsV'), stelle: BMF })
    // The amendment carries the Abkürzung too, but amends: not the same name.
    const amendment = record({
      id: 'AENDERUNG',
      nummer: 'BGBl. II Nr. 244/2024',
      // Moved to within 60 days of the Verordnung, where the time alone would refuse.
      datum: '2023-07-20',
      kurztitel: 'Änderung der Verordnung über den Absetzbetrag für begünstigte Investitionen im Rahmen der Energiekrisenbeiträge',
      titel:
        'Verordnung des Bundesministers für Finanzen und der Bundesministerin für Klimaschutz, Umwelt, Energie, Mobilität, Innovation und Technologie zur Änderung der Verordnung über den Absetzbetrag für begünstigte Investitionen im Rahmen der Energiekrisenbeiträge (EKB-InvestitionsV)',
      stelle: BMF,
    })
    const foreign = record({
      id: 'IKEV',
      nummer: 'BGBl. II Nr. 140/2023',
      datum: '2023-05-08',
      kurztitel: 'Investitionskostenersatzverordnung',
      titel: 'Verordnung des Bundesministers für Finanzen über den Ersatz der Investitionskosten der Anbieter (Investitionskostenersatzverordnung – IKEV 2023)',
      stelle: BMF,
    })
    const d = draft({ kurztitel: 'EKB-Investitions-VO', titel: titel('EKB-Investitions-VO'), stelle: BMF, beginn: '2023-03-16', ende: '2023-03-30' })
    expect([...bgblNames(d.kurztitel, d.titel)]).toContain('ekbinvestitionsv')
    expect(bgblAmends(amendment.kurztitel, amendment.titel)).toBe(true)
    expect(joinDraftToBgbl(d, [own, amendment, foreign])?.record.id).toBe('EKB')
  })

  it('does not take a dash for an Abkürzung (Metalltechnik – Ausbildungsordnung)', () => {
    // Split at the dash, „Ausbildungsordnung" was a name the Glasverfahrenstechnik
    // of the same day shared.
    const own = record({
      id: 'METALL',
      nummer: 'BGBl. II Nr. 149/2018',
      datum: '2018-07-05',
      kurztitel: 'Änderung der Metalltechnik-Ausbildungsordnung',
      titel: 'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Metalltechnik-Ausbildungsordnung geändert wird',
      stelle: BMDW,
    })
    const glas = record({
      id: 'GLAS',
      nummer: 'BGBl. II Nr. 154/2018',
      datum: '2018-07-05',
      kurztitel: 'Glasverfahrenstechnik – Ausbildungsordnung',
      titel:
        'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort über die Berufsausbildung im Lehrberuf Glasverfahrenstechnik (Glasverfahrenstechnik – Ausbildungsordnung)',
      stelle: BMDW,
    })
    const d = draft({
      kurztitel: 'Metalltechnik – Ausbildungsordnung ',
      titel: 'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Metalltechnik – Ausbildungsordnung geändert wird',
      stelle: BMDW,
      beginn: '2018-03-22',
      ende: '2018-04-25',
    })
    expect(bgblNames(d.kurztitel, d.titel).has('ausbildungsordnung')).toBe(false)
    expect(joinDraftToBgbl(d, [glas, own])?.record.id).toBe('METALL')
  })

  it('does not count a description as a name (Änderung der …)', () => {
    // The next Änderung, a year later, carries the same Kurztitel.
    const own = record({
      id: 'MELDEV',
      nummer: 'BGBl. II Nr. 50/2016',
      datum: '2016-02-17',
      kurztitel: 'Änderung der Meldegesetz-Durchführungsverordnung (MeldeV)',
      titel: 'Verordnung der Bundesministerin für Inneres, mit der die Meldegesetz-Durchführungsverordnung (MeldeV) geändert wird',
      stelle: BMI,
    })
    const next = record({
      id: 'NEXT',
      nummer: 'BGBl. II Nr. 88/2017',
      datum: '2017-03-31',
      kurztitel: 'Änderung der Meldegesetz-Durchführungsverordnung',
      titel: 'Verordnung des Bundesministers für Inneres, mit der die Meldegesetz-Durchführungsverordnung geändert wird',
      stelle: BMI,
    })
    const d = draft({
      kurztitel: 'Änderung der Meldegesetz-Durchführungsverordnung',
      titel: 'Verordnung der Bundesministerin für Inneres, mit der die Meldegesetz-Durchführungsverordnung (MeldeV) geändert wird',
      stelle: BMI,
      beginn: '2015-11-27',
      ende: '2015-12-28',
    })
    expect(bgblNames(d.kurztitel, d.titel).size).toBe(0)
    expect(joinDraftToBgbl(d, [next, own])?.record.id).toBe('MELDEV')
  })

  it('does not count a running number as a name (37. MBA-Verordnung)', () => {
    // The draft's „37." was promulgated as the 39th; the 37th is another course.
    const other = record({
      id: 'MBA37',
      nummer: 'BGBl. II Nr. 415/2006',
      datum: '2006-11-09',
      kurztitel: '37. MBA-Verordnung',
      titel:
        'Verordnung der Bundesministerin für Bildung, Wissenschaft und Kultur über die Bezeichnungen „Lehrgang universitären Charakters“, „Akademische Eventmanagerin“, „Akademischer Eventmanager“ und den akademischen Grad „Master of Business Administration (Event Management)“ (37. MBA-Verordnung); Ausbildungslehrgang „Event Management“',
      stelle: BMBWK,
    })
    const own = record({ id: 'MBA39', nummer: 'BGBl. II Nr. 494/2006', datum: '2006-12-21', kurztitel: '39. MBA-Verordnung', titel: MBA_SOZIAL, stelle: BMBWK })
    const d = draft({ kurztitel: '37. MBA-Verordnung', titel: MBA_SOZIAL, stelle: BMBWK, beginn: '2006-04-26', ende: '2006-05-31' })
    expect(bgblNames(d.kurztitel, d.titel).size).toBe(0)
    expect(joinDraftToBgbl(d, [other, own])?.record.id).not.toBe('MBA37')
  })

  it('does not count the re-issue of the Verordnung an amending draft names (Lehrberufsliste)', () => {
    const titel =
      'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Lehrberufsliste geändert wird und die Ausbildungsordnungen sowie die Prüfungsordnungen für die Lehrberufe Leichtflugzeugbauer, Rauhwarenzurichter und Schiffbauer außer Kraft gesetzt werden'
    const own = record({
      id: 'OWN',
      nummer: 'BGBl. II Nr. 134/2019',
      datum: '2019-05-27',
      kurztitel: 'Änderung der Lehrberufsliste und Außerkraftsetzung der Ausbildungsordnungen sowie der Prüfungsordnungen für die Lehrberufe Leichtflugzeugbauer, Rauhwarenzurichter und Schiffbauer',
      titel,
      stelle: BMDW,
    })
    const reissue = record({
      id: 'REISSUE',
      nummer: 'BGBl. II Nr. 41/2020',
      datum: '2020-02-28',
      kurztitel: 'Lehrberufsliste',
      titel: 'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Lehrberufsliste erlassen wird (Lehrberufsliste)',
      stelle: BMDW,
    })
    const d = draft({ kurztitel: 'Lehrberufsliste', titel, stelle: BMDW, beginn: '2019-03-26', ende: '2019-04-26' })
    expect([...bgblNames(d.kurztitel, d.titel)]).toEqual([...bgblNames(reissue.kurztitel, reissue.titel)])
    expect(bgblAmends(d.kurztitel, d.titel)).toBe(true)
    expect(bgblAmends(reissue.kurztitel, reissue.titel)).toBe(false)
    expect(joinDraftToBgbl(d, [reissue, own])?.record.id).not.toBe('REISSUE')
  })

  it('reads „Änderung" although „ä" is no word character to a JavaScript pattern', () => {
    expect(bgblAmends('Änderung der Honigverordnung', null)).toBe(true)
    expect(bgblAmends(null, 'Verordnung …, zur Änderung der Verordnung über den Absetzbetrag')).toBe(true)
    expect(bgblAmends('EAG-Investitionszuschüsseverordnung-Strom-Novelle 2026', null)).toBe(true)
    expect(bgblAmends('Registrierkassensicherheitsverordnung, RKSV', 'Verordnung … über die technischen Einzelheiten')).toBe(false)
  })

  it('admits nothing below the threshold: Reisegebühren 2024 shares no name and stays unjoined', () => {
    // Before 21.10.2026 the ministry's remnant in both titles carried this
    // pair over the threshold. The draft has no Kurztitel of its own and no
    // Abkürzung, so the witness has nothing to read; 0,675 is refused.
    const BMBWF = 'BMBWF (Bundesministerium für Bildung, Wissenschaft und Forschung)'
    const sch = record({
      id: 'SCHVRGV',
      nummer: 'BGBl. II Nr. 135/2024',
      datum: '2024-05-28',
      kurztitel: 'Schulveranstaltungen-Reisegebühren-Verordnung 2024',
      titel:
        'Verordnung des Bundesministers für Bildung, Wissenschaft und Forschung über die Reisegebühren für die Teilnahme an Schulveranstaltungen (Schulveranstaltungen-Reisegebühren-Verordnung 2024 – SchVRGV)',
      stelle: BMBWF,
    })
    const d = draft({
      kurztitel: 'Verordnung über die Festsetzung der Reisegebühren für die Teilnahme an Schulveranstaltungen',
      titel: 'Verordnung des Bundesministers für Bildung, Wissenschaft und Forschung über die Festsetzung der Reisegebühren für die Teilnahme an Schulveranstaltungen',
      stelle: BMBWF,
      beginn: '2024-01-31',
      ende: '2024-02-29',
    })
    expect(bgblNames(d.kurztitel, d.titel).size).toBe(0)
    expect(bgblTitleScore(d, sch)).toBeLessThan(BGBL_ACCEPT)
    expect(joinDraftToBgbl(d, [sch])).toBeNull()
  })
})

describe('bgblVerdict — found but undecided', () => {
  const a = record({ id: 'A', nummer: 'BGBl. II Nr. 50/2026', datum: '2026-03-16' })
  const close = record({ id: 'B', nummer: 'BGBl. II Nr. 60/2026', datum: '2026-04-02' })
  /** A fixed Vienna noon, as in `bgblOutcomeState` below. */
  const on = (iso: string) => new Date(`${iso}T12:00:00+02:00`)

  it('tells a refused tie from an empty search', () => {
    expect(bgblVerdict(draft(), [a, close])).toEqual({ match: null, undecided: true })
    expect(bgblVerdict(draft(), [])).toEqual({ match: null, undecided: false })
    expect(bgblVerdict(draft(), [a])).toMatchObject({ match: { record: { id: 'A' } }, undecided: false })
  })

  it('says unbekannt where it found two, neither keine nor „bisher keine"', () => {
    const refused = bgblVerdict(draft(), [a, close])
    expect(bgblVerdictState('2026-01-15', false, refused, on('2026-09-23'))).toBe('unbekannt')
    expect(bgblVerdictState('2026-01-15', false, refused, on('2026-02-20'))).toBe('unbekannt')
    // While the Frist runs, the question does not arise yet.
    expect(bgblVerdictState('2026-12-01', true, refused, on('2026-09-23'))).toBe('begutachtung')
  })

  it('keeps keine where nothing was found', () => {
    const none = bgblVerdict(draft(), [])
    expect(bgblVerdictState('2026-01-15', false, none, on('2026-09-23'))).toBe('keine')
    expect(bgblVerdictState('2026-01-15', false, none, on('2026-02-20'))).toBe('ausstehend')
    expect(bgblVerdictState('2026-01-15', false, bgblVerdict(draft(), [a]), on('2026-09-23'))).toBe('kundgemacht')
  })
})

describe('isRunningYear', () => {
  it('reads the day own year as running and the one before it as closed', () => {
    expect(isRunningYear(2026, '2026-12-31')).toBe(true)
    expect(isRunningYear(2025, '2026-12-31')).toBe(false)
  })

  it('keeps the old Jahrgang running through January', () => {
    // The whole point of the grace period: on 01.01. the closed namespace
    // would pin the year that ended hours ago for 30 days, and a Kundmachung
    // of 30.12. that RIS indexes after that first read would surface in
    // February — by when `stateOf` says „keine" about a Verordnung that has
    // been in force all along.
    expect(isRunningYear(2026, '2027-01-15')).toBe(true)
    expect(isRunningYear(2027, '2027-01-15')).toBe(true)
    // Two years back is closed even in January: the grace is one year wide.
    expect(isRunningYear(2025, '2027-01-15')).toBe(false)
  })

  it('lets the grace period end with January', () => {
    expect(isRunningYear(2026, '2027-02-01')).toBe(false)
    expect(isRunningYear(2027, '2027-02-01')).toBe(true)
  })
})

/**
 * The state the list column „Stand" prints for a Verordnungsentwurf — and
 * the one rule in it that reads as an accusation if it fires too early.
 *
 * It lived in `bgblService.ts` until 23.09.2026, unexported and under three
 * cached functions, so nothing could execute it. The 180 days are measured
 * (`pnpm corpus:bgbl2`): 31,6 % of the drafts find a Kundmachung after
 * 31–90 days, 71,4 % after 91–180. Before that, silence says something about
 * the clock, not about the Ressort.
 */
describe('bgblOutcomeState', () => {
  /** A fixed Vienna noon, so the boundary is the rule and not the hour. */
  const on = (iso: string) => new Date(`${iso}T12:00:00+02:00`)

  it('reports a found Kundmachung whatever the dates say', () => {
    expect(bgblOutcomeState('2026-01-15', false, true, on('2026-09-23'))).toBe('kundgemacht')
    // Even while the Frist still runs: an urgent Verordnung can be published
    // before the formal end of its Begutachtung (`BGBL_WINDOW_DAYS`).
    expect(bgblOutcomeState('2026-12-01', true, true, on('2026-09-23'))).toBe('kundgemacht')
  })

  it('says nothing about the outcome while the Frist runs', () => {
    expect(bgblOutcomeState('2026-12-01', true, false, on('2026-09-23'))).toBe('begutachtung')
  })

  /* THE BOUNDARY. One day either side of it is the difference between „noch
   * offen" and „bisher nicht kundgemacht" — a sentence about a Ressort. */
  it('turns from ausstehend to keine on the 180th day, not before', () => {
    // 2026-01-15 + 179 days = 2026-07-13, + 180 days = 2026-07-14.
    expect(bgblOutcomeState('2026-01-15', false, false, on('2026-07-12'))).toBe('ausstehend')
    expect(bgblOutcomeState('2026-01-15', false, false, on('2026-07-13'))).toBe('ausstehend')
    expect(bgblOutcomeState('2026-01-15', false, false, on('2026-07-14'))).toBe('keine')
    expect(bgblOutcomeState('2026-01-15', false, false, on('2026-07-15'))).toBe('keine')
  })

  it('reads the day whole, so the state does not change mid-afternoon', () => {
    // The millisecond difference this rule used to take crossed the
    // threshold in the middle of the day, and a day early on the UTC server.
    for (const hour of ['00:05', '13:37', '23:55']) {
      expect(
        bgblOutcomeState('2026-01-15', false, false, new Date(`2026-07-13T${hour}:00+02:00`)),
        hour,
      ).toBe('ausstehend')
    }
  })

  it('counts a Frist that ended today as young', () => {
    expect(bgblOutcomeState('2026-09-23', false, false, on('2026-09-23'))).toBe('ausstehend')
  })

  /* A failure is not an answer: a Frist we cannot read must not
   * become „nicht kundgemacht" — it reads as young instead. */
  it('treats an absent or unparseable Frist as no statement, never as keine', () => {
    expect(bgblOutcomeState(null, false, false, on('2026-09-23'))).toBe('begutachtung')
    expect(bgblOutcomeState('unbekannt', false, false, on('2026-09-23'))).toBe('ausstehend')
    expect(bgblOutcomeState('', false, false, on('2026-09-23'))).toBe('begutachtung')
  })

  it('keeps the threshold where the corpus put it', () => {
    expect(BGBL_SILENCE_MEANS_SOMETHING_DAYS).toBe(180)
  })
})

/**
 * The verdict with the drafts after this one in view (30.12.2026): a
 * Verordnung amended year after year carries one title, and the earlier
 * draft took the Kundmachung of the later one.
 */
describe('bgblVerdictAmong — a Kundmachung that is a later draft\'s', () => {
  const BMDW = 'BMDW (Bundesministerium für Digitalisierung und Wirtschaftsstandort)'
  const BMB = 'BMB (Bundesministerium für Bildung)'
  const BMSGPK = 'BMSGPK (Bundesministerium für Soziales, Gesundheit, Pflege und Konsumentenschutz)'
  const BMASGPK = 'BMASGPK (Bundesministerium für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz)'

  /** The verdict on the first draft, the others being those the corpus holds; read as the service reads them. */
  const among = async (drafts: BgblJoinDraft[], records: BgblRecord[]) =>
    (
      await bgblVerdictAmong(drafts[0]!, {
        recordsFor: async () => records,
        draftsBegun: async (from, to) => drafts.filter((d) => d.beginn! >= from && d.beginn! <= to),
      })
    ).match?.record.id

  const lehrberufe2021 = draft({
    kurztitel: 'Änderung der Lehrberufslisteverordnung',
    titel:
      'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Lehrberufslisteverordnung geändert wird und die Ausbildungsvorschriften sowie die Prüfungsordnungen für die Lehrberufe Kristallschleiftechnik und Stempelerzeuger und Flexograf außer Kraft gesetzt werden',
    stelle: BMDW,
    beginn: '2021-05-12',
    ende: '2021-06-09',
  })
  const lehrberufe2022 = draft({
    kurztitel: 'Änderung der Lehrberufslisteverordnung',
    titel:
      'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Lehrberufslisteverordnung geändert wird',
    stelle: BMDW,
    beginn: '2022-01-03',
    ende: '2022-01-31',
  })
  const ii332 = record({
    id: '332/2021',
    datum: '2021-07-23',
    kurztitel:
      'Änderung der Lehrberufslisteverordnung sowie Aufhebung der Kristallschleiftechnik-Ausbildungsordnung, der Ausbildungsvorschriften für den Lehrberuf Stempelerzeuger und Flexograf, der Prüfungsordnung für den Lehrberuf Stempelerzeuger und Flexograf und Änderung der Verordnung die über die Lehrabschlussprüfung in den kaufmännisch-administrativen Lehrberufen',
    titel:
      'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Lehrberufslisteverordnung geändert, die Kristallschleiftechnik-Ausbildungsordnung und die Ausbildungsvorschriften sowie die Prüfungsordnung für den Lehrberuf Stempelerzeuger und Flexograf aufgehoben und die Verordnung die über die Lehrabschlussprüfung in den kaufmännisch-administrativen Lehrberufen geändert werden',
    stelle: BMDW,
  })
  const ii94 = record({
    id: '94/2022',
    datum: '2022-03-11',
    kurztitel: 'Änderung der Lehrberufslisteverordnung',
    titel:
      'Verordnung der Bundesministerin für Digitalisierung und Wirtschaftsstandort, mit der die Lehrberufslisteverordnung geändert wird',
    stelle: BMDW,
  })

  it('gives the earlier draft its own, from before the later Begutachtung (Lehrberufslisteverordnung 2021)', async () => {
    expect(joinDraftToBgbl(lehrberufe2021, [ii332, ii94])?.record.id).toBe('94/2022')
    expect(await among([lehrberufe2021, lehrberufe2022], [ii332, ii94])).toBe('332/2021')
    expect(await among([lehrberufe2022, lehrberufe2021], [ii332, ii94])).toBe('94/2022')
  })

  it('does so where the later title fits its own Kundmachung less well (Lehrpläne für Berufsschulen 2016)', async () => {
    const lehrplan2016 = draft({
      kurztitel: 'VO LP Berufsschulen (Lehrplan 2016)',
      titel:
        'Verordnung der Bundesministerin für Bildung und Frauen, mit der die Verordnung über die Lehrpläne für Berufsschulen (Lehrplan 2016) erlassen wird sowie die Verordnung über die Lehrpläne für Berufsschulen geändert wird; Bekanntmachung der Lehrpläne für den Religionsunterricht',
      stelle: 'BMBF (Bundesministerium für Bildung und Frauen)',
      beginn: '2016-04-29',
      ende: '2016-05-27',
    })
    const lehrplan2017 = draft({
      kurztitel: 'VO LP Berufsschulen',
      titel:
        'Verordnung der Bundesministerin für Bildung, mit der die Verordnung über die Lehrpläne für Berufsschulen (Lehrplan 2016) geändert wird und die Verordnung über die Lehrpläne für Berufsschulen aufgehoben wird; Bekanntmachung der Lehrpläne für den Religionsunterricht; Begutachtungs- und Konsultationsverfahren',
      stelle: BMB,
      beginn: '2017-03-14',
      ende: '2017-04-18',
    })
    const ii211 = record({
      id: '211/2016',
      datum: '2016-08-04',
      kurztitel:
        'Lehrpläne für Berufsschulen (Lehrplan 2016) sowie Änderung der Verordnung über die Lehrpläne für Berufsschulen und der Zeugnisformularverordnung; Bekanntmachung der Lehrpläne für den Religionsunterricht',
      titel:
        'Verordnung der Bundesministerin für Bildung, mit der die Verordnung über die Lehrpläne für Berufsschulen (Lehrplan 2016) erlassen wird sowie die Verordnung über die Lehrpläne für Berufsschulen und die Zeugnisformularverordnung geändert werden; Bekanntmachung der Lehrpläne für den Religionsunterricht',
      stelle: BMB,
    })
    const ii212 = record({
      id: '212/2017',
      datum: '2017-08-03',
      kurztitel:
        'Änderung der Verordnung über die Lehrpläne für Berufsschulen (Lehrplan 2016), Aufhebung der Verordnung über die Lehrpläne für Berufsschulen sowie Bekanntmachung der Lehrpläne für den Religionsunterricht',
      titel:
        'Verordnung der Bundesministerin für Bildung, mit der die Verordnung über die Lehrpläne für Berufsschulen (Lehrplan 2016) geändert wird und die Verordnung über die Lehrpläne für Berufsschulen aufgehoben wird; Bekanntmachung der Lehrpläne für den Religionsunterricht',
      stelle: BMB,
    })
    expect(bgblTitleScore(lehrplan2017, ii212)).toBeLessThan(bgblTitleScore(lehrplan2016, ii212))
    expect(await among([lehrplan2016, lehrplan2017], [ii211, ii212])).toBe('211/2016')
  })

  it('leaves both drafts the one Kundmachung where nothing came between (Bäderhygieneverordnung 2012)', async () => {
    const titel =
      'Verordnung des Bundesministers für Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die Bäderhygieneverordnung 2012 geändert wird (2. Novelle zur Bäderhygieneverordnung 2012)'
    const kurztitel = '2. Novelle zur Bäderhygieneverordnung 2012'
    const once = draft({ kurztitel, titel, stelle: BMSGPK, beginn: '2024-12-18', ende: '2025-02-18' })
    const again = draft({ kurztitel, titel, stelle: BMASGPK, beginn: '2025-11-21', ende: '2025-12-19' })
    const ii115 = record({ id: '115/2026', datum: '2026-05-11', kurztitel, titel, stelle: BMASGPK })
    expect(await among([once, again], [ii115])).toBe('115/2026')
    expect(await among([again, once], [ii115])).toBe('115/2026')
  })

  it('takes none issued during the draft\'s own Begutachtung: that is the draft\'s before it', async () => {
    // The Kundmachung of an earlier Novelle, nine days before the Frist ended; the later round then led to 94/2022 for both.
    const before = { ...ii332, datum: '2021-05-31' }
    expect(await among([lehrberufe2021, lehrberufe2022], [before, ii94])).toBe('94/2022')
  })

  it('leaves a draft its Kundmachung where the later draft it also fits has another (Tierarzneimittel-Anpassungsverordnung 2024)', async () => {
    const anpassung = 'Tierarzneimittel-Anpassungsverordnung 2024'
    const sucht = 'Änderung der Suchtgiftverordnung und der Psychotropenverordnung'
    const long =
      'Verordnung des Bundesministers für Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die Suchtgiftverordnung, die Psychotropenverordnung und die Fernabsatz-Verordnung geändert werden (Tierarzneimittel-Anpassungsverordnung 2024)'
    const tier = draft({ kurztitel: anpassung, titel: long, stelle: BMSGPK, beginn: '2024-08-22', ende: '2024-09-19' })
    const later = draft({ kurztitel: sucht, titel: sucht, stelle: BMSGPK, beginn: '2024-12-22', ende: '2025-01-10' })
    const ii10 = record({ id: '10/2025', datum: '2025-01-28', kurztitel: anpassung, titel: long, stelle: BMSGPK })
    const ii394 = record({ id: '394/2024', datum: '2024-12-19', kurztitel: sucht, titel: sucht, stelle: BMSGPK })
    const ii60 = record({ id: '60/2025', datum: '2025-04-02', kurztitel: sucht, titel: sucht, stelle: BMSGPK })
    // The later draft fits 10/2025 too, and the earlier one fits 394/2024: „fits at all" would have moved it.
    expect(bgblTitleScore(later, ii10)).toBeGreaterThanOrEqual(BGBL_ACCEPT)
    expect(bgblTitleScore(tier, ii394)).toBeGreaterThanOrEqual(BGBL_ACCEPT)
    expect(joinDraftToBgbl(later, [ii10, ii394, ii60])?.record.id).toBe('60/2025')
    expect(await among([tier, later], [ii10, ii394, ii60])).toBe('10/2025')
  })

  it('asks nothing about later drafts where there is no Kundmachung, or one from within the Frist', async () => {
    const draftsBegun = async () => {
      throw new Error('asked')
    }
    expect((await bgblVerdictAmong(lehrberufe2021, { recordsFor: async () => [], draftsBegun })).match).toBeNull()
    const early = { ...ii94, datum: '2021-06-01' }
    expect((await bgblVerdictAmong(lehrberufe2021, { recordsFor: async () => [early], draftsBegun })).match?.record.id).toBe('94/2022')
    expect(await bgblVerdictAmong({ ...lehrberufe2021, ende: null }, { recordsFor: async () => [ii94], draftsBegun })).toEqual({ match: null, undecided: false })
  })

  /* Two drafts of the Bildungsministerium, a day apart, one word apart (read 30.12.2026). */
  const bereich = (schulen: string) => `Verordnung des Bundesministers für Bildung, mit der die Verordnung über die Lehrpläne der ${schulen} Schulen geändert wird; Bekanntmachung der Lehrpläne für den Religionsunterricht`
  const humanberuflich = draft({ kurztitel: bereich('humanberuflichen'), titel: bereich('humanberuflichen'), stelle: BMB, beginn: '2026-07-15', ende: '2026-08-12' })
  const allgemeinbildend = draft({ kurztitel: bereich('allgemeinbildenden höheren'), titel: bereich('allgemeinbildenden höheren'), stelle: BMB, beginn: '2026-07-14', ende: '2026-08-11' })
  const ii323 = record({
    id: '323/2026',
    datum: '2026-11-06',
    kurztitel: 'Änderung der Verordnung über die Lehrpläne der allgemeinbildenden höheren Schulen; Bekanntmachung der Lehrpläne für den Religionsunterricht',
    titel: bereich('allgemeinbildenden höheren'),
    stelle: BMB,
  })

  it('leaves a Kundmachung that only resembles a title to the draft whose title it carries (Lehrpläne 2026)', async () => {
    const sourcesOf = (drafts: BgblJoinDraft[]) => ({ recordsFor: async () => [ii323], draftsBegun: async (from: string, to: string) => drafts.filter((d) => d.beginn! >= from && d.beginn! <= to) })
    expect(joinDraftToBgbl(humanberuflich, [ii323])?.record.id).toBe('323/2026')
    // Not „keine Kundmachung": that the one found is another's proves nothing about this draft's.
    expect(await bgblVerdictAmong(humanberuflich, sourcesOf([humanberuflich, allgemeinbildend]))).toEqual({ match: null, undecided: true })
    expect(await among([allgemeinbildend, humanberuflich], [ii323])).toBe('323/2026')
  })

  it('keeps a resemblance no other draft contests', async () => {
    expect(await among([humanberuflich], [ii323])).toBe('323/2026')
    expect(await among([humanberuflich, { ...allgemeinbildend, stelle: BMDW }], [ii323])).toBe('323/2026')
    // Issued more than thirty days before the other draft's Frist: not that draft's own.
    expect(await among([humanberuflich, { ...allgemeinbildend, ende: '2026-12-31' }], [ii323])).toBe('323/2026')
  })

  it('lets two drafts whose titles a Kundmachung both carries share it (Universitätszugangsverordnung)', async () => {
    const BMBWF = 'BMBWF (Bundesministerium für Bildung, Wissenschaft und Forschung)'
    const zugang2017 = draft({ kurztitel: 'Universitätszugangsverordnung', titel: 'Universitätszugangsverordnung', stelle: BMBWF, beginn: '2017-08-02', ende: '2017-09-14' })
    const zugang2018 = draft({ kurztitel: 'UniZugangsV', titel: 'Universitätszugangsverordnung – UniZugangsV', stelle: BMBWF, beginn: '2018-11-22', ende: '2018-12-21' })
    const ii51 = record({ id: '51/2019', datum: '2019-02-22', kurztitel: 'Universitätszugangsverordnung – UniZugangsV', titel: 'Universitätszugangsverordnung – UniZugangsV', stelle: BMBWF })
    expect(await among([zugang2017, zugang2018], [ii51])).toBe('51/2019')
    expect(await among([zugang2018, zugang2017], [ii51])).toBe('51/2019')
  })

  /* The later draft's window ends on 25.07.2023: the Jahrgänge 2021 to 2023
   * read for the earlier one hold it, those of 2021 and 2022 alone do not. */
  it('reads a further Jahrgang only where the later window leaves those read', async () => {
    const other2023 = record({ id: '9/2023', datum: '2023-01-12', kurztitel: 'Druckgeräteverordnung', titel: 'Druckgeräteverordnung', stelle: BMDW })
    const read = async (records: BgblRecord[]) => {
      const years: string[] = []
      const recordsFor = async (ende: string) => (years.push(ende), records)
      const verdict = await bgblVerdictAmong(lehrberufe2021, { recordsFor, draftsBegun: async () => [lehrberufe2022] })
      return [verdict.match?.record.id, ...years]
    }
    expect(await read([ii332, ii94, other2023])).toEqual(['332/2021', '2021-06-09'])
    expect(await read([ii332, ii94])).toEqual(['332/2021', '2021-06-09', '2022-01-31'])
  })

  it('keeps the first verdict where the later drafts or their Jahrgang cannot be read', async () => {
    const down = async () => {
      throw new Error('RIS down')
    }
    expect((await bgblVerdictAmong(lehrberufe2021, { recordsFor: async () => [ii332, ii94], draftsBegun: down })).match?.record.id).toBe('94/2022')
    const recordsFor = async (ende: string) => (ende === lehrberufe2022.ende ? down() : [ii332, ii94])
    expect((await bgblVerdictAmong(lehrberufe2021, { recordsFor, draftsBegun: async () => [lehrberufe2022] })).match?.record.id).toBe('94/2022')
    // The Jahrgang of the draft itself is no such read: without it there is no answer.
    await expect(bgblVerdictAmong(lehrberufe2021, { recordsFor: down, draftsBegun: async () => [] })).rejects.toThrow('RIS down')
  })
})
