import { describe, expect, it, vi } from 'vitest'
import { landDraftUnits } from '../server/utils/laender/landLawDiff'
import type { LandTextStation, LawDiffUnit } from '../shared/types'
import { joinSplitInstructions } from '../server/utils/laender/splitInstructions'
import { movedWordDe, unitDesignation, unitMovedFrom } from '../shared/utils/unitName'
import { nitroCachedFunction } from './helpers/nitroCache'

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.stubGlobal('DERIVED_CACHE', 'derived')
const { compareReadTexts } = await import('../server/utils/laender/landLawDiffService')

/* What one text says in one instruction and the other in two (27.12.2026),
   each case after a Verordnung or Gesetz of Burgenland. */
const read = (lines: string[]) => {
  const pages = [['Der Landtag hat beschlossen:', 'Das X-Gesetz, LGBl. Nr. 1/2020, wird wie folgt geändert:', ...lines].join('\n')]
  return { units: landDraftUnits(pages)!, pages, text: pages.join('\n') } as never
}
const document = { label: 'Text', url: 'https://example.org/x.pdf' } as never
const compared = (before: string[], after: string[], to: LandTextStation = 'lgbl') =>
  compareReadTexts('entwurf', to, [read(before), read(after)], [document, document]).units
const marks = (u: ReturnType<typeof compared>[number]) => (u.segments ?? []).filter((s) => s.type !== 'equal').map((s) => `${s.type === 'removed' ? '-' : '+'}${s.text.trim()}`)

const FLAECHE = '(2) Die Fläche des Europaschutzgebietes wurde über Koordinaten erstellt und ist im Koordinatenverzeichnis ausgewiesen.'
const PLAN = '(3) In Anlage 2 erfolgt in einem Übersichtsplan die deklarative Darstellung der Ausdehnungsfläche des Europaschutzgebietes.'

describe('one instruction in one text, two in the other', () => {
  it('stands as one, though the Landesgesetzblatt made two of it (LGBl. Nr. 32/2025)', () => {
    const units = compared(
      ['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`, '2. § 2 entfällt.'],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 1 wird folgender Abs. 3 angefügt:', `„${PLAN}“`, '3. § 2 entfällt.'],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1', 'Z 1 und Z 2', 'changed'], ['Z 2', 'Z 3', 'unchanged']])
    // The Absatz both texts hold is marked as neither gone nor new.
    expect(marks(units[0]!).join(' ')).not.toContain('Übersichtsplan')
    expect(units[0]!.toText).toContain('Dem § 1 wird folgender Abs. 3 angefügt')
  })

  it('stands as one, though the Landesgesetzblatt made one of two (LGBl. Nr. 58/2015, §§ 11b and 11c)', () => {
    const b = '(1) Personen, die in Ausbildungseinrichtungen ausgebildet werden, haben für jeden Standort einen Vertrauensrat zu wählen. Der Vertrauensrat hat die wirtschaftlichen, sozialen und kulturellen Interessen der Auszubildenden wahrzunehmen.'
    const c = '(1) Die Zeit der Teilnahme an internationalen Ausbildungsprogrammen ist bis zu vier Monaten pro Lehrjahr auf die Lehrzeit anzurechnen.'
    const units = compared(
      ['1. Nach § 11a wird folgender § 11b eingefügt:', '„§ 11b', 'Vertrauensrat', `${b}“`, '2. Nach § 11b wird folgender § 11c eingefügt:', '„§ 11c', 'Teilnahme', `${c}“`],
      ['1. Nach § 11a werden folgende §§ 11b und 11c eingefügt:', '„§ 11b', 'Vertrauensrat', b, '§ 11c', 'Teilnahme', `${c}“`],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1 und Z 2', 'Z 1', 'changed']])
    // What a screen reader hears for the arrow between them.
    expect(units.map(movedWordDe)).toEqual(['werden zu'])
    expect(marks(units[0]!).join(' ')).not.toContain('Lehrjahr')
  })

  it('stands as one, though the two Absätze of a § became a § of their own (LGBl. Nr. 83/2016, § 86a)', () => {
    const pruefung = '(7) Dem Landes-Rechnungshof obliegt die Prüfung der Gebarung von Gemeinden mit weniger als 10 000 Einwohnern und ihrer Unternehmen.'
    const bericht = '(8) Die Landesregierung kann den Bericht des Landes-Rechnungshofes binnen sechs Monaten an die Aufsichtsbehörde übermitteln.'
    const units = compared(
      ['1. In § 86 werden folgende Abs. 7 und 8 angefügt:', `„${pruefung}`, `${bericht}“`, '2. In § 90 entfällt das Wort „und“.'],
      ['1. Nach § 86 wird folgender § 86a eingefügt:', '„§ 86a', 'Prüfbefugnis', pruefung.replace('(7)', '(1)'), `${bericht.replace('(8)', '(2)')}“`, '2. In § 90 entfällt das Wort „und“.'],
    )
    expect(units.map((u) => u.change)).toEqual(['changed', 'unchanged'])
  })

  it('leaves an instruction new whose words the other text does not hold, or holds at another §', () => {
    const other = '(3) Die Landesregierung kann durch Verordnung nähere Bestimmungen über die Betreuung des Gebietes erlassen und Ausnahmen vorsehen.'
    expect(compared(['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 1 wird folgender Abs. 3 angefügt:', `„${other}“`]).map((u) => u.change)).toEqual(['changed', 'inserted'])
    expect(compared(['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 9 wird folgender Abs. 3 angefügt:', `„${PLAN}“`]).map((u) => u.change)).toEqual(['changed', 'inserted'])
    // Both put in an Absatz, each in a § of its own.
    expect(compared(['1. Dem § 5 werden folgende Abs. 2 und 3 angefügt:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. Dem § 5 wird folgender Abs. 2 angefügt:', `„${FLAECHE}“`, '2. Dem § 9 wird folgender Abs. 3 angefügt:', `„${PLAN}“`]).map((u) => u.change)).toEqual(['changed', 'inserted'])
  })

  it('stands as one with the instruction that says it among more, where neither has a partner (LGBl. Nr. 20/2024, Z 4)', () => {
    const kosten = '(7) Die Kosten der Brauchbarkeitsprüfung werden durch Nenngelder, welche die Eigentümer der Hunde vor der Prüfung zu entrichten haben, gedeckt.'
    const units = compared(
      ['1. § 3 Abs. 6 und 7 lauten:', `„(6) Bereichshundeführer sind Hundeführer, die sich bereiterklären, für die Nachsuche mit ihren entsprechend dieser Verordnung ausgebildeten Jagdhunden zur Verfügung zu stehen, wenn der Jagdausübungsberechtigte oder ein Organ des öffentlichen Sicherheitsdienstes sie darum ersucht und die Umstände eine Nachsuche erlauben.`, `${kosten}“`, '2. § 9 entfällt.'],
      ['1. Dem § 3 wird folgender Abs. 7 angefügt:', `„${kosten}“`, '2. § 9 entfällt.'],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, 'Z 1', 'changed'], [null, 'Z 2', 'unchanged']])
    expect(marks(units[0]!).join(' ')).toContain('Bereichshundeführer')
    expect(marks(units[0]!).join(' ')).not.toContain('Nenngelder')
  })

  it('knows a word swap by what it says, whose address the other text gives once (LGBl. Nr. 64/2019, Z 61 to 65)', () => {
    const units = compared(
      ['1. In § 81 Abs. 1 Z 2 wird das Zitat „BGBl. I Nr. 144/2013“ durch das Zitat „BGBl. I Nr. 56/2018“ ersetzt; in Z 3 wird das Zitat „BGBl. I Nr. 40/2014“ durch das Zitat „BGBl. I Nr. 25/2019“ ersetzt.'],
      ['1. In § 81 Abs. 1 Z 2 wird das Zitat „BGBl. I Nr. 144/2013“ durch das Zitat „BGBl. I Nr. 56/2018“ ersetzt.', '2. In § 81 Abs. 1 Z 3 wird das Zitat „BGBl. I Nr. 40/2014“ durch das Zitat „BGBl. I Nr. 25/2019“ ersetzt.'],
    )
    expect(units.map((u) => [unitDesignation(u), u.change])).toEqual([['Z 1 und Z 2', 'changed']])
    expect(marks(units[0]!).join(' ')).not.toMatch(/40\/2014|25\/2019/)
  })

  /* What an instruction says of several places at once it says of each. */
  it.each([
    ['the places of a word swap (LGBl. Nr. 43/2018, Z 4)',
      ['1. In § 2 Abs. 3 wird das Wort „Gemeinschaftsrecht“ durch das Wort „Unionsrecht“ ersetzt.', '2. § 9 entfällt.', '3. In § 12 Abs. 1 Z 5 wird das Wort „Gemeinschaftsrecht“ durch das Wort „Unionsrecht“ ersetzt.'],
      ['1. In § 2 Abs. 3, 4 Z 1, § 12 Abs. 1 Z 1, 2, 3, 5 und § 16 Abs. 3 wird jeweils das Wort „Gemeinschaftsrecht“ durch das Wort „Unionsrecht“ ersetzt.', '2. § 9 entfällt.'],
      [['Z 1 und Z 3', 'Z 1', 'changed'], [null, 'Z 2', 'unchanged']]],
    ['the Anlagen it replaces (LGBl. Nr. 90/2021, Z 11)',
      ['1. Die Anlage 1 in der Fassung des Gesetzes LGBl. Nr. 40/2018 wird durch die neue Anlage 1 ersetzt.', '2. Die Anlage 3 in der Fassung des Gesetzes LGBl. Nr. 40/2018 wird durch die neue Anlage 3 ersetzt.', '3. § 9 entfällt.'],
      ['1. Die Anlagen 1 und 3 in der Fassung des Gesetzes LGBl. Nr. 40/2018 werden durch die Anlagen 1 und 3 zum vorliegenden Gesetz ersetzt.', '2. § 9 entfällt.'],
      [['Z 1 und Z 2', 'Z 1', 'changed'], ['Z 3', 'Z 2', 'unchanged']]],
    ['the Ziffern of one Absatz (LGBl. Nr. 64/2019, Z 10 to 12)',
      ['1. In § 6 Abs. 1 werden in Z 4 das Wort „und“ durch einen Strichpunkt und in Z 5 der Punkt durch das Wort „und“ ersetzt; nach Z 5 wird folgende Z 6 angefügt:', '„6. Förderung der Betreuung von pflegebedürftigen Personen durch Angehörige (§ 14).“', '2. § 9 entfällt.'],
      ['1. In § 6 Abs. 1 Z 4 wird das Wort „und“ durch einen Strichpunkt ersetzt.', '2. In § 6 Abs. 1 Z 5 wird der Satzpunkt durch das Wort „und“ ersetzt.', '3. Dem § 6 Abs. 1 wird folgende Z 6 angefügt:', '„6. Förderung der Betreuung von pflegebedürftigen Personen durch Angehörige (§ 14).“', '4. § 9 entfällt.'],
      [['Z 1', 'Z 1, Z 2 und Z 3', 'changed'], ['Z 2', 'Z 4', 'unchanged']]],
    ['the Absätze it strikes (LGBl. Nr. 53/2016, Z 3)',
      ['1. In § 3 entfallen die Abs. 3 bis 9 und lautet Abs. 2:', '„(2) Ausländische Zeugnisse sind als Nachweis nur zuzulassen, wenn sie österreichischen Zeugnissen gleichwertig sind.“', '2. § 9 entfällt.'],
      ['1. § 3 Abs. 2 lautet:', '„(2) Ausländische Zeugnisse sind als Nachweis nur zuzulassen, wenn sie österreichischen Zeugnissen gleichwertig sind.“', '2. § 3 Abs. 3 bis 9 entfallen.', '3. § 9 entfällt.'],
      [['Z 1', 'Z 1 und Z 2', 'changed'], ['Z 2', 'Z 3', 'unchanged']]],
    ['the sentences of one Absatz (LGBl. Nr. 29/2019, Z 26 and 27)',
      ['1. In § 17 Abs. 2 erster Satz wird die Wortfolge „schriftliche Bauanzeige zu erstatten“ durch die Wortfolge „schriftliches Ansuchen einzubringen“ ersetzt und im zweiten Satz wird nach der Wortfolge „entfernt sind (§ 21 Abs. 1 Z 3),“ die Wortfolge „ein ausgefülltes Datenblatt“ eingefügt.', '2. § 9 entfällt.'],
      ['1. In § 17 Abs. 2 erster Satz wird die Wortfolge „schriftliche Bauanzeige zu erstatten“ durch die Wortfolge „schriftliches Ansuchen einzubringen“ ersetzt.', '2. In § 17 Abs. 2 zweiter Satz wird nach der Wortfolge „entfernt sind“ die Wortfolge „ein ausgefülltes Datenblatt“ eingefügt.', '3. § 9 entfällt.'],
      [['Z 1', 'Z 1 und Z 2', 'changed'], ['Z 2', 'Z 3', 'unchanged']]],
  ])('stands as one with the instruction that says it of several places: %s', (_what, before, after, units) => {
    expect(compared(before, after).map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual(units)
  })

  it('stays gone where the several places do not hold its own, or something else is said of them', () => {
    const swap = (place: string, word = 'Unionsrecht') => `In ${place} wird das Wort „Gemeinschaftsrecht“ durch das Wort „${word}“ ersetzt.`
    const against = (...before: string[]) => compared([`1. ${swap('§ 2 Abs. 3')}`, ...before, '3. § 9 entfällt.'],
      [`1. ${swap('§ 2 Abs. 3, § 12 Abs. 1 Z 1 bis 3 und § 16')}`, '2. § 9 entfällt.']).map((u) => u.change)
    expect(against(`2. ${swap('§ 12 Abs. 1 Z 2')}`)).toEqual(['changed', 'unchanged'])
    expect(against(`2. ${swap('§ 30 Abs. 4')}`)).toContain('removed')
    expect(against(`2. ${swap('§ 12 Abs. 4')}`)).toContain('removed')
    expect(against('2. § 16 entfällt.')).toContain('removed')
  })

  const law = (...lines: string[]) => {
    const pages = [['Der Landtag hat beschlossen:', '§ 1', 'Ziele', '(1) Dieses Gesetz regelt die Vergütung für Dienstwohnungen.', ...lines].join('\n')]
    return { units: landDraftUnits(pages)!, pages, text: pages.join('\n') } as never
  }

  it('stands as one § where the later text took two together (LGBl. Nr. 13/2016, § 10)', () => {
    const alt = 'Mit dem Inkrafttreten dieser Verordnung tritt die Wohnungsvergütungsverordnung 2011, LGBl. Nr. 12/2011, außer Kraft.'
    const units = compareReadTexts('entwurf', 'lgbl', [law('§ 10', 'Inkrafttreten', 'Diese Verordnung tritt mit 1. Jänner 2016 in Kraft.', '§ 11', 'Außerkrafttreten', alt), law('§ 10', 'Inkrafttreten, Außerkrafttreten', '(1) Diese Verordnung tritt mit 1. Jänner 2016 in Kraft.', `(2) ${alt}`)], [document, document]).units
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, '§ 1', 'unchanged'], ['§ 10 und § 11', '§ 10', 'changed']])
    expect(marks(units[1]!)).toEqual(['+(1)', '+(2)'])
  })

  it('stands as one § where the later text made two of it (LGBl. Nr. 86/2022, §§ 11 and 12)', () => {
    const [inKraft, organe] = ['Dieses Gesetz tritt mit dem der Kundmachung folgenden Tag in Kraft.', 'Die bisher bestellten Mitglieder der Organe bleiben bis zum Ablauf ihrer Funktionsdauer im Amt.']
    const units = compareReadTexts('entwurf', 'lgbl', [law('§ 11', 'Schlussbestimmungen', `(1) ${inKraft}`, `(2) ${organe}`), law('§ 11', 'Übergangsbestimmungen', organe, '§ 12', 'Inkrafttreten', inKraft)], [document, document]).units
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, '§ 1', 'unchanged'], ['§ 11', '§ 11 und § 12', 'changed']])
    expect(units[1]!.toText).toContain('Funktionsdauer')
  })

  it('stands as one § where the later text took two together that read nearly alike (LGBl. Nr. 24/2024, § 1)', () => {
    const geltung = (heime: string, teil = 'dieses Hauptstückes ') => `Die Bestimmungen ${teil}dieser Verordnung gelten für ${heime} im Burgenland.`
    const units = compareReadTexts('entwurf', 'lgbl', [law('§ 2', 'Geltungsbereich', geltung('Altenwohn- und Pflegeheime'), '§ 27', 'Geltungsbereich', geltung('stationäre Hospizeinrichtungen für Erwachsene')),
      law('§ 2', 'Geltungsbereich', geltung('Altenwohn- und Pflegeheime sowie für stationäre Hospizeinrichtungen für Erwachsene', ''))], [document, document]).units
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, '§ 1', 'unchanged'], ['§ 2 und § 27', '§ 2', 'changed']])
    // One that is about something else is gone.
    expect(compareReadTexts('entwurf', 'lgbl', [law('§ 2', 'Geltungsbereich', geltung('Rehabilitationskliniken'), '§ 27', 'Geltungsbereich', geltung('stationäre Hospizeinrichtungen für Erwachsene')),
      law('§ 2', 'Geltungsbereich', geltung('Altenwohn- und Pflegeheime sowie für stationäre Hospizeinrichtungen für Erwachsene', ''))], [document, document]).units.map((u) => u.change)).toContain('removed')
  })

  it('knows a § an instruction inserts by what it says, whatever its number (LGBl. Nr. 29/2018, Z 10)', () => {
    const wien = '(1) Wirtschaftliche Eigentümer der diesem Gesetz unterliegenden Stiftungen und Fonds sind die in dem Register genannten Personen.'
    const eu = 'Mit diesem Gesetz wird die Richtlinie 2015/849/EU des Europäischen Parlaments und des Rates zur Verhinderung der Geldwäsche umgesetzt.'
    expect(compared(['1. Nach § 23 werden folgende Bestimmungen als §§ 24 und 25 eingefügt:', '„§ 24', 'Wirtschaftliche Eigentümer', wien, '§ 25', 'Umsetzung', `${eu}“`, '2. § 9 entfällt.'],
      ['1. Nach § 23 wird folgender § 24 eingefügt:', '„§ 24', 'Wirtschaftliche Eigentümer', `${wien}“`, '2. Nach § 24 wird folgender § 24a eingefügt:', '„§ 24a', 'Umsetzung', `${eu}“`, '3. § 9 entfällt.'])
      .map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1', 'Z 1 und Z 2', 'changed'], ['Z 2', 'Z 3', 'unchanged']])
  })

  it('knows a § of a few words where the later text holds them word for word (LGBl. Nr. 56/2023, § 2)', () => {
    const held = 'Der Verband trägt den Namen Gemeindebedienstetenverband Bocksdorf-Heugraben. Der Sitz des Gemeindeverbandes ist Bocksdorf.'
    const against = (sitz: string) => compareReadTexts('entwurf', 'lgbl', [law('§ 3', 'Sitz', sitz), law('§ 2', 'Name und Sitz', held)], [document, document]).units
      .map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])
    expect(against('Der Sitz des Gemeindeverbandes ist Bocksdorf.')).toEqual([[null, '§ 1', 'unchanged'], ['§ 3', '§ 2', 'changed']])
    expect(against('Der Sitz des Gemeindeverbandes ist Rohr.')).toEqual([[null, '§ 1', 'unchanged'], [null, '§ 2', 'inserted'], [null, '§ 3', 'removed']])
  })

  it('knows the heading an instruction gives a § where the other text writes the § anew under it (LGBl. Nr. 3/2015, § 38)', () => {
    const dienste = '(1) Ambulante Dienste, teilstationäre Dienste und stationäre Dienste bedürfen einer Bewilligung der Landesregierung.'
    const after = (title: string) => ['1. § 38 lautet:', '„§ 38', title, `${dienste}“`, '2. § 9 entfällt.']
    const before = ['1. Die Überschrift des § 38 lautet:', '„Bewilligungspflichtige Sozialeinrichtungen“', '2. § 38 Abs. 1 lautet:', `„${dienste}“`, '3. § 9 entfällt.']
    const units = compared(before, after('Bewilligungspflichtige Sozialeinrichtungen'))
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1 und Z 2', 'Z 1', 'changed'], ['Z 3', 'Z 2', 'unchanged']])
    // Another heading there is another heading.
    expect(compared(before, after('Bewilligungen')).map((u) => u.change)).toContain('removed')
  })

  it('finds a sentence whose words the word diff shares out between itself and the next (LGBl. Nr. 57/2023, § 4)', () => {
    const [inKraft, alt] = ['Die Verordnung tritt mit dem der Kundmachung folgenden Monatsersten in Kraft.', 'Die Verordnung der Landesregierung vom 19. Dezember 1990 über die Bildung des Gemeindeverbandes wird aufgehoben.']
    const units = compareReadTexts('entwurf', 'lgbl', [law('§ 4', 'Aufhebung', alt, '§ 5', 'Inkrafttreten', inKraft), law('§ 4', 'Inkrafttreten', `${inKraft} ${alt}`)], [document, document]).units
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, '§ 1', 'unchanged'], ['§ 4 und § 5', '§ 4', 'changed']])
  })

  it('knows what is struck where the two texts name the sentence otherwise (LGBl. Nr. 45/2016, § 47)', () => {
    const satz = '„Die Standortgemeinde der Expositurklassen ist zusätzlich zu hören, bevor eine solche Klasse errichtet oder aufgelassen wird.“'
    const before = (struck: string) => [`1. In § 47 Abs. 4 entfällt im dritten Satz die Wortfolge „${struck}“.`, '2. Dem § 47 Abs. 4 wird Folgendes angefügt:', satz, '3. § 9 entfällt.']
    const after = ['1. Im § 47 Abs. 4 letzter Satz entfällt die Wortfolge „und Zustimmung des Schulerhalters“ und dem § 47 Abs. 4 wird folgender Satz angefügt:', satz, '2. § 9 entfällt.']
    expect(compared(before('und Zustimmung des Schulerhalters'), after).map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([['Z 1 und Z 2', 'Z 1', 'changed'], ['Z 3', 'Z 2', 'unchanged']])
    expect(compared(before('nach Anhörung der Lehrerschaft'), after).map((u) => u.change)).toContain('removed')
    // The one that says it can itself be half of what became of another.
    const erhaltung = '(4a) Die Erhaltung von Expositurklassen obliegt der Standortgemeinde, in welcher sich die jeweiligen Expositurklassen befinden, und dem Land.'
    const units = compared(
      ['1. In § 47 Abs. 4 entfällt im dritten Satz die Wortfolge „und Zustimmung des Schulerhalters“.', '2. Dem § 47 Abs. 4 wird Folgendes angefügt:', `${satz.slice(0, -1)} ${erhaltung.slice(5)}“`, '3. § 9 entfällt.'],
      [...after.slice(0, 2), '2. Im § 47 wird nach Abs. 4 folgender Abs. 4a eingefügt:', `„${erhaltung}“`, '3. § 9 entfällt.'],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, 'Z 1 und Z 2', 'changed'], [null, 'Z 3', 'unchanged']])
    expect(units[0]!.fromText).toContain('im dritten Satz')
  })

  it('knows the number an instruction of its own gives the text of a § so far (LGBl. Nr. 89/2016, § 4)', () => {
    const numbers = (n: number, p: number) => `${n}. Die Bestimmung des bisherigen „§ ${p}“ erhält die Absatzbezeichnung „(1)“.`
    const units = compared(
      ['1. § 1 entfällt.', numbers(2, 4), '3. Dem § 4 wird folgender Abs. 2 angefügt:', '„(2) Die Novelle tritt mit 1. Jänner 2017 in Kraft.“'],
      ['1. § 1 entfällt.', '2. Dem bisherigen Wortlaut des § 4 wird die Absatzbezeichnung „(1)“ vorangestellt; folgender Abs. 2 wird angefügt:', '„(2) § 1 in der Fassung der Verordnung LGBl. Nr. 89/2016 tritt mit 1. Jänner 2017 in Kraft.“'],
    )
    expect(units.map((u) => [unitMovedFrom(u), unitDesignation(u), u.change])).toEqual([[null, 'Z 1', 'unchanged'], ['Z 2 und Z 3', 'Z 2', 'changed']])
    // Another §'s number is another instruction, and so is one the later text does not give.
    const kept = compared(
      ['1. § 1 entfällt.', numbers(2, 5), '3. Dem § 4 wird folgender Abs. 2 angefügt:', '„(2) Die Novelle tritt mit 1. Jänner 2017 in Kraft.“'],
      ['1. § 1 entfällt.', '2. Dem § 4 wird folgender Abs. 2 angefügt:', '„(2) Die Novelle tritt mit 1. Jänner 2018 in Kraft.“'],
    )
    expect(kept.filter((u) => u.change === 'removed')).toHaveLength(1)
  })

  it('does not find an instruction in words that lie scattered over a long text', () => {
    const scattered = Array.from({ length: 12 }, (_, i) => `(${i + 1}) Die Behörde ${['kann', 'hat', 'darf', 'soll'][i % 4]} bei Bedarf ${['nähere', 'weitere', 'andere', 'eigene'][i % 4]} Vorgaben zum Betrieb der Anlage Nummer ${i} treffen und ${['Ausnahmen', 'Auflagen', 'Fristen', 'Pläne'][i % 4]} festlegen.`).join(' ')
    expect(compared(['1. § 1 Abs. 2 lautet:', '„(2) Die Behörde hat nähere Vorgaben und andere Fristen und eigene Pläne und weitere Auflagen und Ausnahmen zum Betrieb festlegen.“', '2. § 9 entfällt.'],
      ['1. § 1 lautet:', `„§ 1 ${scattered}“`, '2. § 9 entfällt.']).map((u) => u.change).sort()).toEqual(['inserted', 'removed', 'unchanged'])
  })

  it('keeps the two apart towards the Vorlage, whose Begründung is joined to each by its number', () => {
    expect(compared(['1. § 1 Abs. 2 und 3 lauten:', `„${FLAECHE}`, `${PLAN}“`],
      ['1. § 1 Abs. 2 lautet:', `„${FLAECHE}“`, '2. Dem § 1 wird folgender Abs. 3 angefügt:', `„${PLAN}“`], 'rv').map((u) => u.change)).toEqual(['changed', 'inserted'])
  })

  // An id without an arabic digit threw, and with it the whole comparison.
  it('puts Artikel numbered in roman in their order', () => {
    const inKraft = 'Dieses Landesverfassungsgesetz tritt mit dem der Kundmachung folgenden Monatsersten in Kraft.'
    const organe = 'Die bei seinem Inkrafttreten bestellten Organe bleiben bis zum Ablauf ihrer Funktionsdauer im Amt.'
    const unit = (id: string, change: LawDiffUnit['change'], fromText: string | null, toText: string | null) =>
      ({ id, fromId: change === 'inserted' ? null : id, article: null, heading: null, quotedHeading: null, change, fromText, toText, segments: null, editorial: false }) as unknown as LawDiffUnit
    const [joined, ...more] = joinSplitInstructions([
      unit('Art.IX', 'inserted', null, inKraft),
      unit('Art.X', 'inserted', null, organe),
      unit('Art.II', 'removed', `${inKraft} ${organe}`, null),
    ])
    expect(more).toEqual([])
    expect([unitMovedFrom(joined!), unitDesignation(joined!)]).toEqual(['Art. II', 'Art. IX und Art. X'])
  })
})
