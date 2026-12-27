import { describe, expect, it } from 'vitest'
import { amendedPlaces, artikelLaws, reportMotions } from '../server/utils/laender/texts/salzburgMotions'

const SPLIT = 'mit den Stimmen von ÖVP, FPÖ und SPÖ gegen die Stimmen von KPÖ PLUS und GRÜNEN – sohin mehrstimmig –'
/** Refused „mit den Stimmen von ÖVP …": those were against the motion. */
const REFUSED = { outcome: 'refused', vote: { infavor: ['KPÖ PLUS', 'GRÜNE'], against: ['ÖVP', 'FPÖ', 'SPÖ'] }, voteText: null }
const inCommittee = (text: string) => reportMotions(text, -1)
const places = (motion: string) => amendedPlaces(motion, new Map()).map((p) => [p.artikel, ...p.units])

describe('the motions a Salzburg committee report records', () => {
  it('reads each with its outcome, its vote and its place, and no names', () => {
    // As the report of 2025 on the building laws records them (LGBl. Nr. 78/2025).
    const motions = inCommittee(
      'Zu Artikel 1 Ziffer 13 (Raumordnungsgesetz 2009) und Artikel 4 (Bautechnikgesetz) meldet sich Abg. A. zu Wort. ' +
      'Abg. A. bringt folgenden Abänderungsantrag ein: Art 4 Ziffer 3 § 31 Abs 3 lautet: „Für bauliche Anlagen mit mehr als fünf Wohnungen gilt § 9 Abs 2 Z 1 bis 3.“ ' +
      `Dieser Abänderungsantrag wird ${SPLIT} abgelehnt. ` +
      'Abg. B. bringt folgende Abänderungsanträge ein: Artikel 1 Ziffer 13 § 50 ist dahingehend abzuändern, dass die Änderungen entfallen. Artikel 4 Ziffer 9 § 38 ist dahingehend abzuändern, dass die Änderungen entfallen. ' +
      `Diese Abänderungsanträge werden jeweils ${SPLIT} abgelehnt. ` +
      'Abg. C. bringt zu Art. 1 folgenden Abänderungsantrag ein: 1. Im § 21 Abs 3 entfällt die Z 2. ' +
      'Dieser Abänderungsantrag wird einstimmig angenommen.')
    expect(motions).toEqual([
      { where: 'ausschuss', mover: null, ...REFUSED, places: [{ artikel: '4', law: 'Bautechnikgesetz', units: ['§ 31'] }] },
      // „jeweils": one per Artikel, which is how the report tells them apart.
      { where: 'ausschuss', mover: null, ...REFUSED, places: [{ artikel: '1', law: 'Raumordnungsgesetz 2009', units: ['§ 50'] }] },
      { where: 'ausschuss', mover: null, ...REFUSED, places: [{ artikel: '4', law: 'Bautechnikgesetz', units: ['§ 38'] }] },
      { where: 'ausschuss', mover: null, outcome: 'adopted', vote: { einstimmig: true }, voteText: null, places: [{ artikel: '1', law: 'Raumordnungsgesetz 2009', units: ['§ 21'] }] },
    ])
  })

  it('names the Klub the report names, never the person who moved it', () => {
    const mover = (text: string) => inCommittee(`${text} Im § 4 entfällt der Abs 2. Dieser Abänderungsantrag wird einstimmig angenommen.`)[0]!.mover
    expect(mover('Abg. A. bringt für die GRÜNEN folgenden Abänderungsantrag ein:')).toBe('GRÜNE')
    expect(mover('Abg. A. bringt einen ÖVP-Abänderungsantrag ein:')).toBe('ÖVP')
    expect(mover('Abg. A. bringt einen Abänderungsantrag der SPÖ zu § 4 ein:')).toBe('SPÖ')
    expect(mover('Abg. A. bringt folgenden Abänderungsantrag ein:')).toBeNull()
    expect(mover('Abg. A. bringt einen Fünf-Parteien-Abänderungsantrag ein:')).toBeNull()
    expect(mover('Abg. A. bringt für die KPÖ PLUS daher folgenden Abänderungsantrag ein:')).toBe('KPÖ PLUS')
    // A Klub that did something else in the same sentence.
    expect(mover('Abg. A. bringt nach der von der SPÖ beantragten Unterbrechung folgenden Abänderungsantrag ein:')).toBeNull()
  })

  it('says that a vote was on the changed text, where it was', () => {
    const [adopted] = inCommittee('Abg. A. bringt folgenden Abänderungsantrag ein: 1. Im § 9 Abs 3 erhält die bisherige Z 10 die Ziffernbezeichnung „11.“ ' +
      `Die Vorlage der Landesregierung wird in der durch den Abänderungsantrag modifizierten Fassung ${SPLIT} angenommen.`)
    expect(adopted).toMatchObject({ outcome: 'adopted', vote: { infavor: ['ÖVP', 'FPÖ', 'SPÖ'], against: ['KPÖ PLUS', 'GRÜNE'] }, votedAsAmended: true, places: [{ units: ['§ 9'] }] })
  })

  it('takes an outcome only from a sentence that says which of several motions it means', () => {
    const motions = inCommittee('Abg. A. bringt für die SPÖ einen Abänderungsantrag zu § 5 ein. Abg. B. bringt für die ÖVP einen Abänderungsantrag zu § 7 ein. ' +
      `Der Abänderungsantrag der SPÖ wird ${SPLIT} abgelehnt. Der Abänderungsantrag der ÖVP wird einstimmig angenommen.`)
    expect(motions.map((m) => [m.mover, m.outcome])).toEqual([['SPÖ', null], ['ÖVP', 'adopted']])
    const unnamed = inCommittee('Abg. A. bringt einen Abänderungsantrag zu § 5 ein. Abg. B. bringt einen Abänderungsantrag zu § 7 ein. Der Abänderungsantrag wird einstimmig angenommen.')
    expect(unnamed.map((m) => m.outcome)).toEqual([null, null])
  })

  it('reads a withdrawn one within its own sentence', () => {
    const [m] = inCommittee('Abg. A. bringt für die GRÜNEN folgenden Zusatzantrag ein: Im § 5 wird angefügt: „(3) Neu.“ Dieser Zusatzantrag wird zurückgezogen. Die Vorlage wird einstimmig angenommen.')
    expect(m).toMatchObject({ mover: 'GRÜNE', outcome: 'withdrawn', vote: null, places: [{ units: ['§ 5'] }] })
  })

  it('keeps the report\'s words where a side holds more than Klubs', () => {
    const [m] = inCommittee('Abg. A. bringt folgenden Abänderungsantrag ein: Im § 4 entfällt der Abs 2. ' +
      'Dieser Abänderungsantrag wird mit den Stimmen von ÖVP und der Abg. ohne Fraktionszugehörigkeit B gegen die Stimmen der FPS – sohin mehrstimmig – angenommen.')
    expect(m).toMatchObject({ outcome: 'adopted', vote: null, voteText: 'Mehrstimmig, mit den Stimmen von ÖVP und der Abg. ohne Fraktionszugehörigkeit B gegen die Stimmen der FPS' })
  })

  it('leaves out what changes no text', () => {
    expect(inCommittee('Abg. A. bringt folgenden Zusatzantrag ein: Die Salzburger Landesregierung wird aufgefordert, einen Bericht vorzulegen. Dieser Zusatzantrag wird einstimmig angenommen.')).toEqual([])
    expect(inCommittee('Abg. A. bringt folgenden Entschließungsantrag ein: Im § 4 entfällt der Abs 2.')).toEqual([])
  })

  it('reads the plenary\'s behind the Beschluss, and no other there', () => {
    const body = 'Abg. A. bringt einen Abänderungsantrag zu § 5 ein. '
    const note = 'Beschluss des Salzburger Landtages vom 4. Februar 2015: In der Sitzung des Landtages wurde ein Fünf-Parteien-Abänderungsantrag eingebracht, der einstimmig zum Beschluss erhoben wurde. ' +
      'Der Salzburger Landtag wolle beschließen: Im § 73 lautet der Abs 2: „Neu.“'
    const motions = reportMotions(body + note, body.length)
    expect(motions.map((m) => [m.where, m.outcome, m.places[0]?.units])).toEqual([['ausschuss', null, ['§ 5']], ['landtag', 'adopted', ['§ 73']]])
  })
})

describe('the §§ a motion is about', () => {
  it('takes them from the instructions, not from the text they put in', () => {
    expect(places('1. Im § 9 Abs 3 lautet die Z 2: „2. die Fälle des § 14;“ 2. § 11 entfällt.')).toEqual([[null, '§ 9', '§ 11']])
    expect(places('Vor der Z 14 wird eingefügt: „13.3. [§ 20] Abs 3 entfällt.“')).toEqual([[null, '§ 20']])
    expect(places('Im § 45 wird angefügt: „(21) In der Fassung des Gesetzes treten in Kraft: § 7b und § 12a.“')).toEqual([[null, '§ 45']])
  })

  it('names a new § by its own number, not by the one it stands behind', () => {
    expect(places('Nach § 48 wird eingefügt: „Neuer Titel § 48a (1) Text.“')).toEqual([[null, '§ 48a']])
  })

  it('leaves out a § of another law', () => {
    expect(places('1. Im § 3 entfällt der Abs 2. 2. Die Grundsätze des § 2a des Bundesfinanzierungsgesetzes wird ergänzt.')).toEqual([[null, '§ 3']])
  })

  it('sorts them as the package does, Roman numerals by their value', () => {
    expect(places('Im Artikel IX § 2 entfällt der Abs 1. Im Artikel V § 12 entfällt der Abs 1. Im Artikel V § 9 entfällt der Abs 1.')).toEqual([['V', '§ 9', '§ 12'], ['IX', '§ 2']])
  })

  it('reads none where the quotation marks do not add up: what is quoted could not be told apart', () => {
    expect(places('1. § 1 Abs 2 lautet: „f) Fahrten nach § 8 2. § 3 entfällt.')).toEqual([])
  })

  it('names an Artikel\'s law where the report gives it in brackets', () => {
    expect(artikelLaws('Zu Artikel I (Änderung des Gemeinde-Vertragsbedienstetengesetzes 2001) und Artikel 1 Ziffer 13 (Raumordnungsgesetz 2009) und Art 3 (siehe oben)'))
      .toEqual(new Map([['I', 'Änderung des Gemeinde-Vertragsbedienstetengesetzes 2001'], ['1', 'Raumordnungsgesetz 2009']]))
  })

  it.each([
    'Anfrage der Abg. Dr. Maria Muster zum Baurechtsgesetz',
    'Wortmeldung Maria Muster zum Raumordnungsgesetz 2009',
    'Maria Muster-Gemeindeordnung',
    'Änderung des von Maria Muster vorgelegten Jagdgesetzes 1993',
  ])('takes no free text for a law, where a person may be named: %s', (bracket) => {
    expect(artikelLaws(`Zu Artikel 3 (${bracket}) meldet sich Abg. A. zu Wort.`)).toEqual(new Map())
  })

  it.each(['Salzburger Landwirtschaftliche Schulgesetz 2018', 'Salzburger Landes-Beamtengesetz 1987 – L-BG', 'Änderung des Salzburger Stiftungs- und Fondsgesetzes', 'S.EU-Rechtsvorschriften-Begleitgesetz', 'ALHG 2018'])('knows a law by the shape of its name: %s', (law) => {
    expect(artikelLaws(`Zu Artikel 3 (${law}) meldet sich Abg. A. zu Wort.`)).toEqual(new Map([['3', law]]))
  })
})
