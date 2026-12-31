import { describe, expect, it } from 'vitest'
import { landDifferingMarks, landUncheckedMarks, landUncheckedNote } from '../app/utils/landUnchecked'

describe('„nicht geprüft" at a Land\'s § whose new text was not held against the draft (20.11.2026)', () => {
  it('finds each mark at its unit by law, number and kind of change', () => {
    const marks = landUncheckedMarks([{ law: 'Oö. Beispielgesetz', id: '§5', change: 'changed', reason: 'unassigned' }, { law: null, id: '§7', change: 'inserted', reason: 'long' }])
    expect(marks.get('Oö. Beispielgesetz|§5|changed')).toBe('unassigned')
    expect(marks.get('|§7|inserted')).toBe('long')
    // A removed § 7 of the same law is another unit.
    expect(marks.has('|§7|removed')).toBe(false)
    expect(landUncheckedMarks(undefined).size).toBe(0)
  })

  it('says what was not checked once, and each reason once, in the order first met', () => {
    expect(landUncheckedNote([])).toBeNull()
    expect(landUncheckedNote(['long', 'unassigned', 'long'])).toBe('Nicht geprüft, ob der neue Text Wort für Wort im Entwurf steht: für den wortweisen Abgleich ist der Text zu lang; den neuen Text konnte der Monitor keiner Anweisung des Entwurfs sicher zuordnen.')
    expect(landUncheckedNote(['draftUnread'])).toBe('Nicht geprüft, ob der neue Text Wort für Wort im Entwurf steht: den Gesetzestext des Entwurfs fand der Monitor nicht oder konnte ihn nicht lesen.')
    expect(landUncheckedNote(['wording'])).toMatch(/eine Anweisung des Entwurfs konnte der Monitor nicht Wort für Wort lesen\.$/)
  })
})

describe('„nicht bestätigt" at a Land\'s § whose text in force is printed otherwise than in RIS (31.12.2026)', () => {
  it('finds what differs at its unit', () => {
    const differences = [{ word: '3', printed: 'c Z. 1 bis 4', standing: 'c Z. 1 bis 3' }] // Vorarlberg, Archivgesetz § 6
    const marks = landDifferingMarks([{ law: 'Archivgesetz', id: '§6', change: 'changed', differences }])
    expect(marks.get('Archivgesetz|§6|changed')).toEqual(differences)
    expect(marks.has('Archivgesetz|§6|removed')).toBe(false)
    expect(landDifferingMarks(undefined).size).toBe(0)
  })
})
