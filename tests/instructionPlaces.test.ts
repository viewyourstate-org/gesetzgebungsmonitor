import { describe, expect, it } from 'vitest'
import { placesNamed } from '../server/utils/laender/instructionPlaces'

const places = (line: string) => [...placesNamed(line).places]

describe('the places an instruction names', () => {
  it.each([
    ['§ 13 Abs. 2 entfällt.', ['§ 13 Abs 2']],
    ['In § 2 Abs. 3, 4 Z 1, Abs. 5 Z 1, § 12 Abs. 1 Z 1, 2 und § 16 Abs. 3 wird jeweils das Wort ersetzt.', ['§ 2 Abs 3', '§ 2 Abs 4 Z 1', '§ 2 Abs 5 Z 1', '§ 12 Abs 1 Z 1', '§ 12 Abs 1 Z 2', '§ 16 Abs 3']],
    ['§§ 7, 8a bis 8b und 10 bis 12 entfallen.', ['§ 7', '§ 8a', '§ 8b', '§ 10', '§ 11', '§ 12']],
    ['In § 6 Abs. 1 werden in Z 4 das Wort und in Z 5 der Punkt ersetzt', ['§ 6 Abs 1', '§ 6 Abs 1 Z 4', '§ 6 Abs 1 Z 5']],
    ['In § 17 Abs. 2 erster Satz und im zweiten Satz', ['§ 17 Abs 2 Satz erst', '§ 17 Abs 2 Satz zweit']],
    ['§ 5 Abs. 1 lit. a und c entfallen.', ['§ 5 Abs 1 lit a', '§ 5 Abs 1 lit c']],
    ['Die Anlagen 1 und 3 in der Fassung des Gesetzes LGBl. Nr. 40/2018 werden ersetzt.', ['Anlage 1', 'Anlage 3']],
    // A place in brackets is where a word stands, not where the next one is.
    ['In § 17 Abs. 2 erster Satz wird nach dem Wort sind (§ 21 Abs. 1 Z 3) ein Beistrich und im zweiten Satz', ['§ 17 Abs 2 Satz erst', '§ 17 Abs 2 Satz zweit']],
    // No place: a Fundstelle, an amount, the „und" a word swap quotes.
    ['In § 4 wird das Zitat BGBl. I Nr. 5/2020 durch 7 Euro und das Wort und ersetzt', ['§ 4']],
  ])('%s', (line, expected) => {
    expect(places(line)).toEqual(expected)
  })

  it.each([
    ['§ 13 Abs. 2 entfällt.', ['§ 13 Abs 2']],
    ['§§ 5 und 6 entfallen.', ['§ 5', '§ 6']],
    ['In § 3 entfallen die Abs. 3 bis 5 und lautet Abs. 2', ['§ 3 Abs 3', '§ 3 Abs 4', '§ 3 Abs 5']],
    ['In § 13 Abs. 1 entfällt die Wortfolge und § 14 lautet', []],
  ])('knows those it strikes whole: %s', (line, struck) => {
    expect([...placesNamed(line).struck]).toEqual(struck)
  })

  it('leaves the line without them', () => {
    expect(placesNamed('In § 2 Abs. 3, 4 Z 1 und § 12 wird das Wort ersetzt.').rest.replace(/\s+/g, ' ')).toBe('In wird das Wort ersetzt.')
  })
})
