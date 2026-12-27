import { describe, expect, it } from 'vitest'
import { germanDate, motionStep, reportFacts, salzburgLandtag } from '../server/utils/laender/texts/salzburgLandtag'
import { checkedVote, voteOf } from '../server/utils/laender/texts/salzburgVote'

describe('Salzburg committee report — the facts in its own sentences', () => {
  const report = 'Nr. 184 der Beilagen zum stenographischen Protokoll des Salzburger Landtages (6. Session der 16. Gesetzgebungsperiode) ' +
    'Bericht des Verfassungs- und Verwaltungsausschusses zur Vorlage der Landesregierung (Nr. 148 der Beilagen) betreffend ein Gesetz, mit dem das Salzburger Schulorganisations-Ausführungsge- setz 1995 geändert wird ' +
    'Der Verfassungs- und Verwaltungsausschuss hat sich in der Sitzung vom 14. Dezember 2022 mit der Vorlage befasst. ' +
    'Der Vorsitzende: Ing. Sampl eh. Beschluss des Salzburger Landtages vom 14. Dezember 2022: Der Antrag wurde einstimmig zum Beschluss erhoben.'

  it('reads the committee, its sitting, and the Landtag\'s Beschluss with its vote', () => {
    expect(reportFacts(report)).toEqual({ committee: 'Verfassungs- und Verwaltungsausschuss', sitting: '2022-12-14', vote: 'Einstimmig', decided: '2022-12-14', motions: [] })
  })

  it('reads a split vote in the report\'s words, and a Beschluss without its full stop', () => {
    const split = report.replace('Der Antrag wurde einstimmig zum Beschluss erhoben.',
      'Der Antrag wurde mit den Stimmen von ÖVP, FPÖ, KPÖ PLUS und GRÜNEN gegen die Stimmen der SPÖ – sohin mehrstimmig – zum Beschluss erhoben')
    expect(reportFacts(split)).toMatchObject({
      vote: 'Mehrstimmig, mit den Stimmen von ÖVP, FPÖ, KPÖ PLUS und GRÜNEN gegen die Stimmen der SPÖ',
      decided: '2022-12-14',
    })
    expect(voteOf('Der Antrag wurde mit den Stimmen von ÖVP und FPÖ gegen die Stimmen von SPÖ, KPÖ PLUS und GRÜNEN - sohin mehrstimmig - '))
      .toBe('Mehrstimmig, mit den Stimmen von ÖVP und FPÖ gegen die Stimmen von SPÖ, KPÖ PLUS und GRÜNEN')
    // A plenary amendment instead of a vote: no vote is said.
    expect(voteOf('In der Sitzung wurde von der FPÖ folgender Abänderungsantrag eingebracht: Das in der Nr. 452 enthaltene Gesetz wird mit folgender Änderung ')).toBeNull()
  })

  // The reports of the 15. GP name the deputies without a Klub (LGBl. Nr. 96/2017 and six more):
  // since 08.12.2026 their names stay, as the report gives them (until then they were cut).
  it('names the deputies without a Klub in a split vote', () => {
    expect(voteOf('Der Antrag wurde mit den Stimmen von ÖVP, SPÖ, Grüne und der Abg. ohne Fraktionszugehörigkeit A und B MBA gegen die Stimmen der FPS, eine Stimme der FWS und der Abg. ohne Fraktionszugehörigkeit C-D – sohin mehrstimmig – zum Beschluss erhoben.'))
      .toBe('Mehrstimmig, mit den Stimmen von ÖVP, SPÖ, Grüne und der Abg. ohne Fraktionszugehörigkeit A und B MBA gegen die Stimmen der FPS, eine Stimme der FWS und der Abg. ohne Fraktionszugehörigkeit C-D')
    expect(checkedVote('mit den Stimmen von ÖVP, Grüne, TSS und des Abg. ohne Fraktionszugehörigkeit Mag. Huber MBA gegen die Stimmen von SPÖ, FPÖ'))
      .toBe('mit den Stimmen von ÖVP, Grüne, TSS und des Abg. ohne Fraktionszugehörigkeit Mag. Huber MBA gegen die Stimmen von SPÖ, FPÖ')
    expect(checkedVote('mit den Stimmen der Abg. ohne Fraktionszugehörigkeit A, ÖVP und SPÖ gegen die Stimmen der FPÖ'))
      .toBe('mit den Stimmen der Abg. ohne Fraktionszugehörigkeit A, ÖVP und SPÖ gegen die Stimmen der FPÖ')
    expect(checkedVote('mit den Stimmen von ÖVP gegen die Stimmen der Abg. ohne Fraktionszugehörigkeit A und der SPÖ'))
      .toBe('mit den Stimmen von ÖVP gegen die Stimmen der Abg. ohne Fraktionszugehörigkeit A und der SPÖ')
  })

  // Fail-safe (review, 05.12.2026; names since 08.12.2026): only the words of a vote, the
  // Klubs and, after „der Abg. ohne Fraktionszugehörigkeit", names stay; anything else falls back.
  it('says nothing it cannot place', () => {
    for (const leak of [
      'mit den Stimmen von ÖVP und der Abg. Huber gegen die Stimmen der SPÖ',
      'mit den Stimmen von ÖVP und des Abgeordneten Huber gegen die Stimmen der SPÖ',
      'mit den Stimmen von ÖVP und LAbg. Huber gegen die Stimmen der SPÖ',
      'mit den Stimmen von ÖVP und Klubobmann Huber gegen die Stimmen der SPÖ',
      'mit den Stimmen von ÖVP und der Abgeordneten ohne Fraktionszugehörigkeit Huber gegen die Stimmen der SPÖ',
      // After the phrase, only names: a role, lower-case text or a long run is not read as one.
      'mit den Stimmen von ÖVP und der Abg. ohne Fraktionszugehörigkeit Klubobmann Huber gegen die Stimmen der SPÖ',
      'mit den Stimmen von ÖVP und der Abg. ohne Fraktionszugehörigkeit Huber, die sich enthielt, gegen die Stimmen der SPÖ',
      'mit den Stimmen von ÖVP und der Abg. ohne Fraktionszugehörigkeit A B C D E F G H I J K L M gegen die Stimmen der SPÖ',
    ]) expect(checkedVote(leak), leak).toBeNull()
    expect(voteOf('Der Antrag wurde mit den Stimmen von ÖVP und der Abg. Huber gegen die Stimmen der SPÖ – sohin mehrstimmig – zum Beschluss erhoben.')).toBe('Mehrstimmig')
    expect(checkedVote('mit den Stimmen von ÖVP, FPÖ und SPÖ gegen die Stimmen von KPÖ PLUS und GRÜNEN')).toBe('mit den Stimmen von ÖVP, FPÖ und SPÖ gegen die Stimmen von KPÖ PLUS und GRÜNEN')
    expect(checkedVote('mit den Stimmen von ÖVP, SPÖ und Grüne gegen die Stimmen der FPS, eine Stimme der FWS und der Abg. ohne Fraktionszugehörigkeit C-D'))
      .toBe('mit den Stimmen von ÖVP, SPÖ und Grüne gegen die Stimmen der FPS, eine Stimme der FWS und der Abg. ohne Fraktionszugehörigkeit C-D')
  })

  it('hands the motions on as steps of the procedure, without a vote that was not the motion\'s own', () => {
    const plenary = report.replace('Der Antrag wurde einstimmig zum Beschluss erhoben.',
      'In der Sitzung wurde von der FPÖ folgender Abänderungsantrag eingebracht: Das in der Nr. 452 enthaltene Gesetz wird mit folgender Änderung zum Beschluss erhoben. ' +
      'Im § 14 Abs. 1 Z 2 wird nach der lit f eingefügt: „g) Jugendzentren“. ' +
      'Der Abänderungsantrag wurde mit den Stimmen von ÖVP und FPÖ gegen die Stimmen von SPÖ, KPÖ PLUS und GRÜNEN – sohin mehrstimmig – zum Beschluss erhoben.')
    const facts = reportFacts(plenary)
    // The Beschluss's vote stands behind the motion's own wording.
    expect(facts.vote).toBe('Mehrstimmig, mit den Stimmen von ÖVP und FPÖ gegen die Stimmen von SPÖ, KPÖ PLUS und GRÜNEN')
    expect(motionStep(facts.motions[0]!, facts.decided)).toEqual({ date: '2022-12-14', label: 'Abänderungsantrag der FPÖ zu § 14 im Landtag, mehrstimmig angenommen', url: null })
    expect(motionStep({ ...facts.motions[0]!, votedAsAmended: true }, null).label).toBe('Abänderungsantrag der FPÖ zu § 14 im Landtag, angenommen')
    // A vote with a deputy without a Klub, and the older reports' word, are kept in the report's words.
    const inWords = (voteText: string) => motionStep({ ...facts.motions[0]!, vote: null, voteText }, null).label
    expect(inWords('Mehrstimmig, mit den Stimmen von ÖVP und der Abg. ohne Fraktionszugehörigkeit B gegen die Stimmen der FPS')).toBe('Abänderungsantrag der FPÖ zu § 14 im Landtag, mehrstimmig angenommen')
    expect(inWords('Mehrheitlich')).toBe('Abänderungsantrag der FPÖ zu § 14 im Landtag, mehrheitlich angenommen')
  })

  // Four reports lost the vote behind a motion longer than the 2,000 characters read until 27.12.2026 (LGBl. Nr. 75/2025, 117/2022, 93/2022, 10/2018).
  it('reads the vote behind a long motion', () => {
    const long = report.replace('Der Antrag wurde einstimmig zum Beschluss erhoben.',
      `In der Sitzung wurde von der ÖVP folgender Abänderungsantrag eingebracht: Im § 2 Abs 1 lautet die Z 4: „${'Eine lange Bestimmung. '.repeat(400)}“ ` +
      'Der Antrag des Ausschusses wird in der durch den Abänderungsantrag modifizierten Form einstimmig zum Beschluss erhoben.')
    expect(reportFacts(long)).toMatchObject({ vote: 'Einstimmig', motions: [{ where: 'landtag', mover: 'ÖVP', outcome: 'adopted', votedAsAmended: true, places: [{ units: ['§ 2'] }] }] })
  })

  it('reads German dates and nothing else', () => {
    expect(germanDate('vom 3. Jänner 2024')).toBe('2024-01-03')
    expect(germanDate('vom 3.1.2024')).toBeNull()
  })
})

describe('how a Salzburg Beilage is cited', () => {
  it('takes the session from the document\'s own address, not from the law\'s record in RIS', async () => {
    const record = {
      nr: 'LGBl. Nr. 85/2024', datum: '2024-10-11', url: null, xmlUrl: null, beschluss: '2024-07-03', periode: '17.', session: '3',
      vorlageNr: '531', vorlageUrl: 'https://www.salzburg.gv.at/00201lpi/17Gesetzgebungsperiode/2Session/531.pdf', ausschussNr: null, ausschussUrl: null,
    }
    const label = async (r: Partial<typeof record>) => (await salzburgLandtag({ ...record, ...r } as Parameters<typeof salzburgLandtag>[0]))!.procedure[0]!.label
    expect(await label({})).toBe('Regierungsvorlage, Nr 531 der Beilagen (2. Session der 17. GP)')
    expect(await label({ vorlageUrl: 'https://example.org/531.pdf' })).toBe('Regierungsvorlage, Nr 531 der Beilagen (3. Session der 17. GP)')
  })
})
