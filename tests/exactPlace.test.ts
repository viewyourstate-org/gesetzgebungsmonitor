import { describe, expect, it } from 'vitest'
import { exactPlaceOf } from '../server/utils/diff/exactPlace'

/** Two instructions about the same place, and two about another, each as a text of the stored Novellen says it. */
const same = (a: string, b: string) => {
  expect(exactPlaceOf(a)).not.toBeNull()
  expect(exactPlaceOf(a)).toBe(exactPlaceOf(b))
}
const apart = (a: string, b: string) => {
  expect(exactPlaceOf(a)).not.toBeNull()
  expect(exactPlaceOf(b)).not.toBeNull()
  expect(exactPlaceOf(a)).not.toBe(exactPlaceOf(b))
}

describe('exactPlaceOf', () => {
  it('is the same for a place in every form an instruction names it in', () => {
    same('In § 40 Abs. 9 entfällt der zweite Satz.', '§ 40 Abs. 9 lautet: "(9) Neu."')
    same('In § 16a Abs. 6 lautet der Einleitungsteil: "Näheres …"', 'In § 16a Abs. 6 wird im Einleitungsteil jeweils das Wort "Verwenden" ersetzt.')
    same('Im § 75 Abs 1 lautet der Einleitungssatz: "A"', 'Im § 75 Abs. 1 wird angefügt: "B"')
    same('In § 36 Abs. 3 1. Satz wird "a" durch "b" ersetzt.', '§ 36 Abs. 3 erster Satz lautet: "A."')
    same('In § 90 Abs. 1 und 2 entfällt der letzte Absatz.', 'In § 90 Abs. 1 und 2 entfallen jeweils die letzten zwei Sätze.')
    same('(Verfassungsbestimmung) § 7 Abs. 2 entfällt.', '§ 7 Abs. 2 lautet: "A"')
  })

  it('tells the address down to its last part', () => {
    apart('§ 40 Abs. 9 entfällt.', '§ 40 Abs. 9 Z 1 entfällt.')
    apart('§ 40 Abs. 9 entfällt.', '§ 40 Abs. 9 und 10 entfallen.')
    apart('§ 40 Abs. 9 entfällt.', '§ 40a Abs. 9 entfällt.')
    apart('In § 57a Abs. 4 erster Satz entfällt "a".', 'In § 57a Abs. 4 zweiter Satz entfällt "a".')
  })

  it('tells the place from its neighbour, its Überschrift and its Schlussteil', () => {
    apart('Nach § 13 wird folgende Bestimmung eingefügt: "A"', '§ 13 lautet: "A"')
    apart('Die Überschrift zu § 13 lautet: "A"', '§ 13 lautet: "A"')
    apart('Im Schlussteil des § 14 Abs. 1 wird "a" durch "b" ersetzt.', 'In § 14 Abs. 1 wird "a" durch "b" ersetzt.')
  })

  it('takes a § put in as the place it opens', () => {
    same('Nach § 13 wird folgender § 13a samt Überschrift eingefügt: "A"', '§ 13a lautet: "A"')
  })

  it('reads on behind a bare §, which is no close address, and not into its quotes', () => {
    apart('In § 18 wird in der Überschrift "a" durch "b" ersetzt.', 'In § 18 werden nach Abs. 4 folgende Abs. 5 und 6 angefügt: "A"')
    same('In § 18 wird die Wortfolge "gemäß Abs. 3" durch "nach Abs. 4" ersetzt.', '§ 18 lautet: "A"')
  })

  it('takes an entry of the Inhaltsverzeichnis for itself (Burgenland LGBl. Nr. 32/2017 Z 1)', () => {
    same(
      'Nach dem Eintrag im Inhaltsverzeichnis zu § 157j werden die Einträge "§ 157k" eingefügt.',
      'Im Inhaltsverzeichnis werden nach dem Eintrag zu § 157j folgende Einträge eingefügt: "§ 157k"',
    )
    apart('Im Inhaltsverzeichnis lautet der Eintrag zu § 5: "A"', 'Im Inhaltsverzeichnis lautet der Eintrag zu § 6: "A"')
    apart('Im Inhaltsverzeichnis lautet der Eintrag zu § 5: "A"', '§ 5 lautet: "A"')
    expect(exactPlaceOf('Im Inhaltsverzeichnis wird die Wortfolge "a" eingefügt.')).toBeNull()
  })

  it('tells one Anlage from another, and its parts', () => {
    apart('In der Anlage 1 lautet Z 3: "A"', 'In der Anlage 1 lautet Z 4: "A"')
    apart('Die Anlage 1 lautet: "A"', 'Die Anlage 2 lautet: "A"')
  })

  it('has no place for an instruction that names none it reads', () => {
    expect(exactPlaceOf('Der Titel lautet: "A"')).toBeNull()
    expect(exactPlaceOf('')).toBeNull()
    expect(exactPlaceOf(null)).toBeNull()
  })
})
