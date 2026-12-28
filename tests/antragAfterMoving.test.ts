import { describe, expect, it } from 'vitest'
import { AFTER_MOVING_PERIODS, AS_MOVED_PERIODS, afterMovingOf, type AfterMoving, type AfterMovingOutcome, unchangedSinceMoved } from '../shared/utils/antragAfterMoving'
import { ANTRAG_AFTER_MOVING, afterMovingEntryFor } from '../server/utils/parliament/antragAfterMovingFile'
import { AFTER_MOVING_PERIODS_DE, AS_MOVED_PERIODS_DE, afterMovingAsOfDay, afterMovingGapNotes, afterMovingPills, afterMovingRowDe, asMovedPills } from '../app/utils/afterMoving'
import { BADGE_CLASS, PILL_CLASS, UNCHECKED_PILL, WITHHELD_PILL, type DiffBadge } from '../app/utils/diffBadges'
import { periodsSpanDe } from '../app/utils/periodSpan'

const absent = (reason = 'Der Ausschuss hat keine geänderte Fassung des Gesetzestexts veröffentlicht.'): AfterMovingOutcome => ({ kind: 'absent', reason })
function compared(o: { total: number; inserted?: number; changed?: number; editorial?: number; removed?: number; ids?: string[]; fromLaws?: [number, number]; toLaws?: number }): AfterMovingOutcome {
  const inserted = o.inserted ?? 0
  const changed = o.changed ?? 0
  const removed = o.removed ?? 0
  return {
    kind: 'compared',
    stats: { total: o.total, unchanged: o.total - inserted - changed - removed, changed, editorial: o.editorial ?? 0, inserted, removed },
    lawsOnlyInFrom: { laws: o.fromLaws?.[0] ?? 0, units: o.fromLaws?.[1] ?? 0 },
    lawsOnlyInTo: o.toLaws ?? 0,
    unitIds: o.ids ?? ['Z1', 'Z2'],
  }
}

describe('afterMovingOf', () => {
  it('counts the whole way against the latest text, the new units per step (372/A XXVIII)', () => {
    const f = afterMovingOf(
      { ausschuss: compared({ total: 123, inserted: 120, changed: 1, removed: 1 }), plenum: compared({ total: 124, inserted: 121, changed: 2, removed: 1 }), bgbl: compared({ total: 124, inserted: 121, changed: 2, removed: 1 }) },
      compared({ total: 123, inserted: 1, changed: 1 }),
    )
    expect(f).toMatchObject({ kind: 'compared', to: 'bgbl', unitsMoved: 3, unitsNow: 123, inserted: 121, changed: 2, removed: 1, insertedBy: { ausschuss: 120, plenum: 1 }, unit: 'anweisung' })
  })

  it('gives the plenary the new units where the committee published no changed text', () => {
    const f = afterMovingOf({ ausschuss: absent(), plenum: compared({ total: 412, inserted: 316 }), bgbl: compared({ total: 412, inserted: 316 }) }, null)
    expect(f).toMatchObject({ insertedBy: { ausschuss: 0, plenum: 316 } })
  })

  it('counts „geändert" without the editorial ones, as the pills do', () => {
    const f = afterMovingOf({ ausschuss: absent(), plenum: absent(), bgbl: compared({ total: 5, changed: 3, editorial: 2 }) }, null)
    expect(f).toMatchObject({ changed: 1, editorial: 2 })
  })

  it('counts the laws the later text no longer carries among the units as moved (76/A XXVIII)', () => {
    const f = afterMovingOf({ ausschuss: compared({ total: 11, inserted: 8, removed: 3, fromLaws: [2, 2] }), plenum: absent(), bgbl: compared({ total: 11, inserted: 8, removed: 3, fromLaws: [2, 2] }) }, null)
    expect(f).toMatchObject({ unitsMoved: 5, unitsNow: 8, lawsDropped: 2 })
  })

  it('says „Paragraphen" where the text is no Novelle', () => {
    const f = afterMovingOf({ ausschuss: absent(), plenum: absent(), bgbl: compared({ total: 2, ids: ['§ 1', 'Z1'] }) }, null)
    expect(f).toMatchObject({ unit: 'paragraph' })
  })

  it('claims no later text only where every later station is absent', () => {
    expect(afterMovingOf({ ausschuss: absent(), plenum: absent(), bgbl: absent() }, null)).toEqual({ kind: 'noLaterText' })
  })

  it('takes the gap of the latest station that exists, never an earlier station\'s counts', () => {
    const pdf = 'Nicht im Monitor: Den Gesetzestext der Ausschussfassung gibt es nur als PDF.'
    const f = afterMovingOf({ ausschuss: compared({ total: 4, inserted: 2 }), plenum: { kind: 'pdf', reason: pdf }, bgbl: absent() }, null)
    expect(f).toEqual({ kind: 'gap', reason: pdf })
  })

  it('writes nothing where a source failed', () => {
    expect(afterMovingOf({ ausschuss: absent(), plenum: absent(), bgbl: { kind: 'error', reason: 'timeout' } }, null)).toBeNull()
  })
})

describe('unchangedSinceMoved', () => {
  const base = { kind: 'compared' as const, to: 'bgbl' as const, unitsMoved: 3, unitsNow: 3, inserted: 0, changed: 0, editorial: 0, removed: 0, lawsDropped: 0, lawsAdded: 0, insertedBy: { ausschuss: 0, plenum: 0 }, unit: 'anweisung' as const }
  it('holds only where nothing at all was changed', () => {
    expect(unchangedSinceMoved(base)).toBe(true)
    expect(unchangedSinceMoved({ ...base, inserted: 1, changed: 4 })).toBe(false)
    for (const kind of ['inserted', 'changed', 'editorial', 'removed', 'lawsDropped', 'lawsAdded'] as const) {
      expect(unchangedSinceMoved({ ...base, [kind]: 1 }), kind).toBe(false)
    }
  })
})

describe('the row\'s two lines', () => {
  const base = { kind: 'compared' as const, to: 'bgbl' as const, unitsMoved: 3, unitsNow: 123, inserted: 121, changed: 2, editorial: 0, removed: 1, lawsDropped: 0, lawsAdded: 0, insertedBy: { ausschuss: 120, plenum: 1 }, unit: 'anweisung' as const }
  const unchanged = { ...base, unitsMoved: 4, unitsNow: 4, inserted: 0, changed: 0, removed: 0, insertedBy: { ausschuss: 0, plenum: 0 } }
  const rowOf = (f: AfterMoving) => {
    const row = afterMovingRowDe(f)!
    return { ...row, pills: afterMovingPills(row) }
  }
  /** A kind's pill as the comparisons draw it. */
  const pill = (key: DiffBadge, text: string) => ({ key, text, class: `${PILL_CLASS} tabular-nums ${BADGE_CLASS[key]}` })
  it('says the units as moved, in the comparison\'s noun, and what happened since in its pills', () => {
    const row = rowOf(base)
    expect(row.moved).toBe('Änderungsanweisungen bei der Einbringung:\u00A03')
    expect(row.since).toBe('Seit der Einbringung')
    expect(row.pills).toEqual([
      pill('inserted', '121\u00A0neu'),
      pill('removed', '1\u00A0entfallen'),
      pill('changed', '2\u00A0geändert'),
    ])
    expect(row.laws).toBeNull()
    expect(row.unchanged).toBe(false)
    expect(rowOf({ ...base, unit: 'paragraph' }).moved).toBe('Paragraphen bei der Einbringung:\u00A03')
  })
  it('shows units in and out that cancel', () => {
    expect(rowOf({ ...base, unitsMoved: 6, unitsNow: 6, inserted: 6, changed: 0, removed: 4 }).pills).toEqual([
      pill('inserted', '6\u00A0neu'),
      pill('removed', '4\u00A0entfallen'),
    ])
  })
  it('keeps the editorial changes a pill of their own', () => {
    expect(rowOf({ ...unchanged, editorial: 1 }).pills).toEqual([pill('editorial', '1\u00A0redaktionell')])
  })
  it('says „unverändert" once and without a number where nothing changed', () => {
    const row = rowOf(unchanged)
    expect(row.unchanged).toBe(true)
    expect(row.pills).toEqual([pill('unchanged', 'unverändert')])
    expect(row.moved).toBe('Änderungsanweisungen bei der Einbringung:\u00A04')
    expect(row.laws).toBeNull()
  })
  it('names a whole law dropped or added in words, since its units are in no pill (537/A XXVII)', () => {
    const dropped = rowOf({ ...unchanged, lawsDropped: 1 })
    expect(dropped.unchanged).toBe(false)
    expect(dropped.pills).toEqual([])
    expect(dropped.laws).toBe('1 Gesetz entfallen')
    const added = rowOf({ ...unchanged, removed: 6, lawsAdded: 2 })
    expect(added.pills).toEqual([pill('removed', '6\u00A0entfallen')])
    expect(added.laws).toBe('2 Gesetze hinzugekommen')
    expect(rowOf({ ...unchanged, lawsDropped: 1, lawsAdded: 1 }).laws).toBe('1 Gesetz entfallen, 1 Gesetz hinzugekommen')
  })
  it('draws „unverändert" only where nothing at all was changed', () => {
    const facts = [base, unchanged, { ...unchanged, inserted: 1 }, { ...unchanged, changed: 1 }, { ...unchanged, editorial: 1 }, { ...unchanged, removed: 1 }, { ...unchanged, lawsDropped: 1 }, { ...unchanged, lawsAdded: 1 }]
    for (const f of facts) expect(rowOf(f).unchanged, JSON.stringify(f)).toBe(f === unchanged)
  })
  describe('line 1 with the motion\'s Textgegenüberstellung', () => {
    // 1203/A XXVIII, 28.12.2026.
    const asMoved = { inserted: 0, removed: 0, changed: 2, editorial: 0, withheld: 0, unchecked: 1, unconfirmed: 1 }
    it('says what the motion changed when it was moved, with the check\'s marks', () => {
      const row = rowOf({ ...base, asMoved })
      expect(row.asMoved).toEqual({ lead: 'Bei der Einbringung', counts: { inserted: 0, removed: 0, changed: 2, editorial: 0 }, withheld: 0, unchecked: 1, unconfirmed: 1 })
      expect(asMovedPills(row.asMoved!)).toEqual([
        pill('changed', '2\u00A0geändert'),
        { key: 'unchecked', text: '1\u00A0nicht geprüft', class: UNCHECKED_PILL },
        { key: 'unconfirmed', text: '1\u00A0nicht bestätigt', class: UNCHECKED_PILL },
      ])
    })
    it('orders the pills as the page does, in the Textgegenüberstellung\'s own word for a § that goes', () => {
      const row = rowOf({ ...base, asMoved: { inserted: 1, removed: 2, changed: 3, editorial: 4, withheld: 5, unchecked: 6, unconfirmed: 7 } })
      expect(asMovedPills(row.asMoved!)).toEqual([
        pill('inserted', '1\u00A0neu'),
        pill('removed', '2\u00A0entfällt'),
        pill('changed', '3\u00A0geändert'),
        pill('editorial', '4\u00A0redaktionell'),
        { key: 'withheld', text: '5\u00A0nicht gezeigt', class: WITHHELD_PILL },
        { key: 'unchecked', text: '6\u00A0nicht geprüft', class: UNCHECKED_PILL },
        { key: 'unconfirmed', text: '7\u00A0nicht bestätigt', class: UNCHECKED_PILL },
      ])
    })
    it('leaves line 2 as it is', () => {
      const { asMoved: _with, ...withCounts } = rowOf({ ...base, asMoved })
      const { asMoved: without, ...plain } = rowOf(base)
      expect(withCounts).toEqual(plain)
      expect(without).toBeNull()
      expect(rowOf({ ...unchanged, asMoved }).pills).toEqual([pill('unchanged', 'unverändert')])
    })
    it('keeps the units as moved where none was counted', () => {
      const row = rowOf(base)
      expect(row.asMoved).toBeNull()
      expect(row.moved).toBe('Änderungsanweisungen bei der Einbringung:\u00A03')
    })
  })
  it('says nothing about the text where there is no comparison', () => {
    expect(afterMovingRowDe({ kind: 'noLaterText' })).toBeNull()
    expect(afterMovingRowDe(undefined)).toBeNull()
    expect(afterMovingRowDe({ kind: 'gap', reason: 'Nicht lesbar: x' })).toBeNull()
  })
})

describe('afterMovingGapNotes', () => {
  it('counts the decided Anträge without a comparison, by whose gap it is', () => {
    expect(afterMovingGapNotes({
      gp: 'XXVIII',
      afterMovingMeasured: '2026-12-18',
      items: [
        { state: 'promulgated', afterMoving: null },
        { state: 'decided', afterMoving: { kind: 'gap', reason: 'Nicht im Monitor: Den Gesetzestext der Plenarfassung gibt es nur als PDF.' } },
        { state: 'decided', afterMoving: { kind: 'noLaterText' } },
        { state: 'open' },
      ],
    })).toEqual([
      'Gerade nicht abrufbar: bei 1 beschlossenen Antrag, was seit der Einbringung am Gesetzestext geändert wurde. Die Seite jedes Antrags vergleicht die Texte.',
      'Nicht im Monitor: bei 1 beschlossenen Antrag der Vergleich des Gesetzestexts seit der Einbringung. Die Seite jedes Antrags nennt den Grund.',
    ])
  })
  it('says nothing of a row the live count gave a fact', () => {
    expect(afterMovingGapNotes({
      gp: 'XXVIII',
      afterMovingMeasured: '2026-12-18',
      items: [{ state: 'decided', afterMoving: { kind: 'noLaterText' } }, { state: 'promulgated', afterMoving: { kind: 'gap', reason: 'Nicht lesbar: Die Artikel ließen sich nicht paaren.' } }],
    })).toEqual(['Nicht lesbar: bei 1 beschlossenen Antrag der Vergleich des Gesetzestexts seit der Einbringung. Die Seite jedes Antrags nennt den Grund.'])
    expect(afterMovingGapNotes({ gp: 'XXVIII', afterMovingMeasured: '2026-12-18', items: [{ state: 'decided', afterMoving: null }, { state: 'promulgated', afterMoving: null }] })).toEqual([
      'Gerade nicht abrufbar: bei 2 beschlossenen Anträgen, was seit der Einbringung am Gesetzestext geändert wurde. Die Seite jedes Antrags vergleicht die Texte.',
    ])
  })

  it('names a period the file does not hold', () => {
    expect(afterMovingGapNotes({ gp: 'XXV', afterMovingMeasured: null, items: [{ state: 'decided', afterMoving: null }] })[0]).toMatch(/^Nicht im Monitor: was seit der Einbringung am Gesetzestext der Anträge der XXV\. GP/)
  })
})

describe('afterMovingAsOfDay', () => {
  const fact = afterMovingOf({ ausschuss: absent(), plenum: absent(), bgbl: compared({ total: 2, inserted: 1 }) }, null)
  it('dates the credit by the newest count among the rows: the file\'s, or a live count\'s own', () => {
    expect(afterMovingAsOfDay('2026-12-18', [{ afterMoving: fact }])).toBe('2026-12-18')
    expect(afterMovingAsOfDay('2026-12-18', [{ afterMoving: fact }, { afterMoving: fact, afterMovingCountedOn: '2026-12-22' }])).toBe('2026-12-22')
  })
  it('gives no day where no row carries a comparison', () => {
    expect(afterMovingAsOfDay('2026-12-18', [{ afterMoving: null }, { afterMoving: { kind: 'noLaterText' } }])).toBeNull()
    expect(afterMovingAsOfDay('2026-12-18', [])).toBeNull()
  })
})

describe('afterMovingEntryFor', () => {
  it('drops an entry the run made before the Antrag was promulgated', () => {
    const run = ANTRAG_AFTER_MOVING.XXVIII!.initiativantrag!
    const [inr] = Object.keys(run.entries)
    expect(afterMovingEntryFor('XXVIII', 'initiativantrag', Number(inr), null)).not.toBeNull()
    expect(afterMovingEntryFor('XXVIII', 'initiativantrag', Number(inr), run.measured)).not.toBeNull()
    expect(afterMovingEntryFor('XXVIII', 'initiativantrag', Number(inr), '2099-01-01')).toBeNull()
    expect(afterMovingEntryFor('XXV', 'initiativantrag', 1, null)).toBeNull()
  })

  it('reads a committee\'s motion from its own run, by its own day, never an Antrag of the same number (22.12.2026)', () => {
    const periods = ANTRAG_AFTER_MOVING.XXVIII!
    const motions = periods.ausschussantrag!
    const antraege = periods.initiativantrag!
    // 817 d.B.: 10 → 23, 15 new in plenary (`--ausschuss`, 27.12.2026).
    expect(afterMovingEntryFor('XXVIII', 'ausschussantrag', 817, null)).toMatchObject({ kind: 'compared', inserted: 15 })
    // A number both kinds hold names two items: each reads its own entry.
    const both = Object.keys(motions.entries).find((inr) => inr in antraege.entries)
    if (both) expect(afterMovingEntryFor('XXVIII', 'ausschussantrag', Number(both), null)).toBe(motions.entries[both])
    // Promulgated after the motions' run, but not after the Antrag's: the motions' day decides.
    const day = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10)
    expect(afterMovingEntryFor('XXVIII', 'ausschussantrag', 817, day(motions.measured, 1))).toBeNull()
    expect(afterMovingEntryFor('XXVIII', 'ausschussantrag', 817, motions.measured)).not.toBeNull()
  })
})

describe('the file', () => {
  it('names the periods it holds, read off the file', () => {
    expect([...AFTER_MOVING_PERIODS].sort()).toEqual(Object.keys(ANTRAG_AFTER_MOVING).sort())
    expect(AFTER_MOVING_PERIODS_DE).toBe('die XXVI. bis XXVIII. GP')
    // The first line's counts are in the file for fewer periods, and the Methode names those.
    const withAsMoved = Object.entries(ANTRAG_AFTER_MOVING)
      .filter(([, kinds]) => Object.values(kinds?.initiativantrag?.entries ?? {}).some((f) => f.kind === 'compared' && f.asMoved))
      .map(([gp]) => gp)
    expect([...AS_MOVED_PERIODS].sort()).toEqual(withAsMoved.sort())
    expect(AS_MOVED_PERIODS_DE).toBe('die XXVIII. GP')
    expect(periodsSpanDe(['XXVIII'])).toBe('die XXVIII. GP')
    expect(periodsSpanDe(['XXVIII', 'XXVI', 'XXVII'])).toBe('die XXVI. bis XXVIII. GP')
    expect(periodsSpanDe(['XXVIII', 'XXVII'])).toBe('die XXVII. und XXVIII. GP')
  })
  it('keeps every entry whole: what the later text holds beside the new units came from the text as moved', () => {
    for (const [gp, period] of Object.entries(ANTRAG_AFTER_MOVING)) {
      expect(period!.initiativantrag, gp).toBeDefined()
      for (const [kind, run] of Object.entries(period!)) {
        expect(run.measured, `${gp} ${kind}`).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        for (const [inr, f] of Object.entries(run.entries)) {
          if (f.kind !== 'compared') continue
          expect(f.unitsNow - f.inserted, `${inr} ${kind} ${gp}`).toBeLessThanOrEqual(f.unitsMoved)
          expect(f.changed + f.editorial + f.removed, `${inr} ${kind} ${gp}`).toBeLessThanOrEqual(f.unitsMoved)
          // A committee's motion is the committee's text: nothing new can come from a committee after it.
          if (kind === 'ausschussantrag') expect(f.insertedBy.ausschuss, `${inr} d.B. ${gp}`).toBe(0)
        }
      }
    }
  })
})
