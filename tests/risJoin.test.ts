import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  classifyRisRecord,
  dateScore,
  dedupeMeRows,
  endScore,
  joinRisToMe,
  JOIN_WEIGHTS,
  RULE_VERSION,
  settleTies,
  type MeListRow,
  type RisBegutRecord,
} from '../server/utils/ris/risJoin'

const read = <T>(p: string): T => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')) as T

interface MapRow {
  cite: string
  inr: number
  status: string
  tier: string | null
  risId: string | null
  duplicates: string[]
}
interface MapFile {
  ruleVersion: number
  counts: { status: Record<string, number>; tier: Record<string, number> }
  rows: MapRow[]
  [k: string]: unknown
}

describe('score bands', () => {
  it('bands the Beginn offset and the Ende offset', () => {
    expect([0, -1, 1, -3, 3, -7, 7, -14, 8].map(dateScore)).toEqual([1, 1, 0.8, 0.8, 0.6, 0.6, 0.3, 0.3, 0])
    expect([null, 0, 3, 4].map(endScore)).toEqual([0, 1, 0.5, 0])
  })
})

describe('RIS record classification', () => {
  it('reads the type word from Titel first, then Kurztitel', () => {
    expect(classifyRisRecord({ kurztitel: 'Novelle des Flughafen-Bodenabfertigungsgesetzes', titel: 'Bundesgesetz, mit dem das Flughafen-Bodenabfertigungsgesetz geändert wird' })).toBe('gesetz')
    expect(classifyRisRecord({ kurztitel: 'Änderung der Kraftfahrgesetz-Durchführungsverordnung', titel: 'Verordnung, mit der die KDV geändert wird' })).toBe('verordnung')
    expect(classifyRisRecord({ kurztitel: 'Staatsvertrag über die Zusammenarbeit im Donauraum', titel: null })).toBe('other')
  })
})

describe('GP XXVII corpus regression', () => {
  const ris = read<RisBegutRecord[]>('./fixtures/ris-begut-gp27.json')
  const meRows = read<MeListRow[]>('./fixtures/me-gp27.json')
  const expected = read<MapFile>('../data/ris-me-map-gp27.json')

  it('classifies the fixture like the corpus test did', () => {
    const counts: Record<string, number> = {}
    for (const r of ris) counts[classifyRisRecord(r)] = (counts[classifyRisRecord(r)] ?? 0) + 1
    expect(counts).toEqual({ gesetz: 346, verordnung: 647 })
  })

  it('collapses 353 list-81 rows into 350 MEs', () => {
    const mes = dedupeMeRows(meRows)
    expect(meRows).toHaveLength(353)
    expect(mes).toHaveLength(350)
    expect(mes.filter((m) => m.ministryCodes.length > 1)).toHaveLength(3)
  })

  it('reproduces the verified mapping row by row', () => {
    const rows = joinRisToMe(dedupeMeRows(meRows), ris)
    if (process.env.REGEN_RIS_MAP) writeGp27Artefact(rows, expected)
    else expect(expected.ruleVersion).toBe(RULE_VERSION)
    const byInr = new Map(rows.map((r) => [r.inr, r]))
    const diffs: string[] = []
    for (const e of expected.rows) {
      const got = byInr.get(e.inr)
      if (!got) {
        diffs.push(`${e.cite}: missing`)
        continue
      }
      if (got.status !== e.status || got.tier !== e.tier || got.risId !== e.risId) {
        diffs.push(`${e.cite}: expected ${e.status}/${e.tier}/${e.risId} got ${got.status}/${got.tier}/${got.risId} (${got.reason ?? ''})`)
      } else if ([...got.duplicates].sort().join() !== [...e.duplicates].sort().join()) {
        diffs.push(`${e.cite}: duplicates differ`)
      }
    }
    expect(diffs, diffs.join('\n')).toEqual([])
    const status: Record<string, number> = {}
    for (const r of rows) status[r.status] = (status[r.status] ?? 0) + 1
    expect(status).toEqual(expected.counts.status)
  })

  it('keeps the 84/ME RIS-typo case as a match with a flagged Fristabweichung', () => {
    const row = joinRisToMe(dedupeMeRows(meRows), ris).find((r) => r.inr === 84)!
    expect(row.status).toBe('matched')
    expect(row.reason).toMatch(/^Fristabweichung/)
  })
})

describe('GP XXVIII first live run (07.09.2026)', () => {
  const ris = read<RisBegutRecord[]>('./fixtures/ris-begut-gp28.json')
  const meRows = read<MeListRow[]>('./fixtures/me-gp28.json')
  const rows = joinRisToMe(dedupeMeRows(meRows), ris)
  const byInr = new Map(rows.map((r) => [r.inr, r]))
  const chosen = (inr: number) => byInr.get(inr)!.candidates.find((c) => c.risId === byInr.get(inr)!.risId)!

  it('matches 130 of 132, one weak, one genuinely absent from RIS', () => {
    const status: Record<string, number> = {}
    for (const r of rows) status[r.status] = (status[r.status] ?? 0) + 1
    expect(status).toEqual({ matched: 130, matched_weak: 1, unmatched: 1 })
    expect(rows.filter((r) => r.status === 'ambiguous')).toHaveLength(0)
    expect(byInr.get(60)!.status).toBe('unmatched')
  })

  it('carries the three v2 cases', () => {
    // 56/ME: RIS Abkuerzung equals the Parliament title; Ende differs by a month
    expect(byInr.get(56)!.status).toBe('matched')
    expect(chosen(56).endOffset).toBe(31)
    expect(byInr.get(56)!.reason).toMatch(/^Fristabweichung/)
    // 12/ME: RIS published 18 days before Parliament's Einlangen, Ende equal
    expect(byInr.get(12)!.status).toBe('matched')
    expect(chosen(12).dateOffset).toBe(-18)
    // 11/ME: RIS title without a type word, class 'other', dates+ministry unique
    expect(byInr.get(11)!.status).toBe('matched_weak')
  })

  it('reads the BMEIF long name as a code', () => {
    expect(chosen(22).ministryScore).toBe(1)
  })
})

describe('a law whose own name carries a dash (149/ME XXVIII, 18.11.2026)', () => {
  // Same day, same Frist, same ministry: the law and the Verordnung to it.
  // Parliament's title is „Immissionsschutzgesetz – Luft 2027, IG-L 2027";
  // read as one abbreviation it matched neither, and the draft stood without
  // its RIS record while the record stood in the list of drafts without a
  // Parliament page.
  const stelle = 'BMLUK (Bundesministerium für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft)'
  const ris: RisBegutRecord[] = [
    {
      id: 'BEGUT_5392E5A4_C590_4E4E_9DDF_5E57260B8F21',
      kurztitel: 'IG-L-BKV 2027',
      titel:
        'Verordnung des Bundesministers für Land- und Forstwirtschaft, Klima- und Umweltschutz, Regionen und Wasserwirtschaft über die Beurteilung und Kontrolle der Luftqualität zum Immissionsschutzgesetz – Luft 2027',
      abk: null,
      stelle,
      beginn: '2026-10-22',
      ende: '2026-11-05',
    },
    {
      id: 'BEGUT_4CA1F0F2_538F_415A_80A7_1BBDB18339C7',
      kurztitel: 'IG-L 2027',
      titel: 'Bundesgesetz zum Schutz vor Immissionen durch Luftschadstoffe 2027',
      abk: null,
      stelle,
      beginn: '2026-10-22',
      ende: '2026-11-05',
    },
  ]
  const me: MeListRow = {
    gp: 'XXVIII',
    inr: 149,
    cite: '149/ME',
    title: 'Immissionsschutzgesetz – Luft 2027, IG-L 2027',
    ministryCode: 'BMLUK',
    arrival: '2026-10-22',
    frist: '2026-11-05',
  }

  it('matches the law, not the Verordnung beside it', () => {
    const [row] = joinRisToMe(dedupeMeRows([me]), ris)
    expect(row!.status).toBe('matched')
    expect(row!.risId).toBe('BEGUT_4CA1F0F2_538F_415A_80A7_1BBDB18339C7')
  })
})

/** REGEN_RIS_MAP=1 pnpm vitest run tests/risJoin.test.ts — rewrites the artefact from the current rule. */
function writeGp27Artefact(rows: ReturnType<typeof joinRisToMe>, previous: MapFile): void {
  const status: Record<string, number> = {}
  const tier: Record<string, number> = {}
  for (const r of rows) {
    status[r.status] = (status[r.status] ?? 0) + 1
    tier[String(r.tier)] = (tier[String(r.tier)] ?? 0) + 1
  }
  const out = {
    ...previous,
    ruleVersion: RULE_VERSION,
    weights: JOIN_WEIGHTS,
    counts: { status, tier },
    rows: [...rows]
      .sort((a, b) => a.inr - b.inr)
      .map((r) => {
        const c = r.candidates.find((x) => x.risId === r.risId) ?? null
        return {
          cite: r.cite,
          inr: r.inr,
          status: r.status,
          tier: r.tier,
          risId: r.risId,
          risKurztitel: c?.risKurztitel ?? null,
          score: c?.score ?? null,
          beginnOffsetDays: c?.dateOffset ?? null,
          endeOffsetDays: c?.endOffset ?? null,
          duplicates: r.duplicates,
          reason: r.reason,
        }
      }),
  }
  writeFileSync(new URL('../data/ris-me-map-gp27.json', import.meta.url), JSON.stringify(out, null, 1) + '\n')
}

describe('a Ministerium the two sources shorten differently (14/ME XXV)', () => {
  it('finds the record whose only other difference is the days until the Einlangen', () => {
    const record: RisBegutRecord = {
      id: 'BEGUT_MOG',
      kurztitel: 'Bundesgesetz, mit dem das Marktordnungsgesetz 2007 geändert wird',
      titel: 'Bundesgesetz, mit dem das Marktordnungsgesetz 2007 geändert wird',
      abk: null,
      stelle: 'BMLFUW (Bundesministerium für Land- und Forstwirtschaft, Umwelt und Wasserwirtschaft)',
      beginn: '2014-03-27',
      ende: '2014-04-25',
    }
    const draft: MeListRow = {
      gp: 'XXV',
      inr: 14,
      cite: '14/ME',
      title: 'Marktordnungsgesetz 2007, Änderung',
      ministryCode: 'BMLFU',
      arrival: '2014-03-20',
      frist: '2014-04-25',
    }
    const [row] = joinRisToMe(dedupeMeRows([draft]), [record])
    expect(row).toMatchObject({ status: 'matched', risId: 'BEGUT_MOG' })
  })
})

describe('two records fit, and the full title says which (177/ME XXVIII)', () => {
  const day = { beginn: '2026-12-23', ende: '2027-01-18', abk: null, stelle: 'BMASGPK (Bundesministerium für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz)' }
  const own = 'Bundesgesetz, mit dem das Allgemeine Sozialversicherungsgesetz, das Beamten-Kranken- und Unfallversicherungsgesetz, das Selbständigen-Sozialversicherungsgesetz und das Primärversorgungsgesetz geändert werden'
  const diga = 'Bundesgesetz, mit dem das Bundesgesetz über die Bewertung Digitaler Gesundheitsanwendungen (Digitale Gesundheitsanwendungen-Gesetz – DiGA-G) erlassen und das Gesundheits- und Ernährungssicherheitsgesetz, das Allgemeine Sozialversicherungsgesetz, das Gewerbliche Sozialversicherungsgesetz, das Bauern-Sozialversicherungsgesetz und das Beamten-Kranken- und Unfallversicherungsgesetz geändert werden'
  const records: RisBegutRecord[] = [
    { id: 'BEGUT_DIGA', kurztitel: 'DiGA-Gesetz', titel: diga, ...day },
    { id: 'BEGUT_OWN', kurztitel: own, titel: own, ...day },
  ]
  const draft = (inr: number): MeListRow => ({
    gp: 'XXVIII', inr, cite: `${inr}/ME`, ministryCode: 'BMASGPK', arrival: day.beginn, frist: day.ende,
    title: 'Allgemeine Sozialversicherungsgesetz, Beamten-Kranken- und Unfallversicherungsgesetz u.a., Änderung',
  })
  const settled = (titles: Record<number, string | null>, ris = records, inrs = [177]) => {
    const rows = joinRisToMe(dedupeMeRows(inrs.map(draft)), ris)
    settleTies(rows, new Map(Object.entries(titles).map(([inr, title]) => [Number(inr), title])))
    return rows
  }

  it('stays between the two by the list title alone, and names both', () => {
    const [row] = joinRisToMe(dedupeMeRows([draft(177)]), records)
    expect(row).toMatchObject({ status: 'ambiguous', risId: null })
    expect([...row!.tied].sort()).toEqual(['BEGUT_DIGA', 'BEGUT_OWN'])
  })

  it('takes the record that bears the title word for word, whichever scores higher', () => {
    expect(settled({ 177: `Ministerialentwurf betreffend ${own}` })[0]).toMatchObject({ status: 'matched', risId: 'BEGUT_OWN', tied: [] })
    expect(settled({ 177: `Ministerialentwurf betreffend ${diga}` })[0]).toMatchObject({ status: 'matched', risId: 'BEGUT_DIGA', tied: [] })
  })

  it('stays open where the title fits neither, fits both, or was not read', () => {
    const twice = [records[1]!, { ...records[0]!, kurztitel: own, beginn: '2026-12-21' }]
    expect(settled({ 177: 'Ministerialentwurf betreffend Bundesgesetz, mit dem das Allgemeine Sozialversicherungsgesetz geändert wird' })[0]).toMatchObject({ status: 'ambiguous', risId: null })
    expect(settled({ 177: own }, twice)[0]).toMatchObject({ status: 'ambiguous', risId: null })
    expect(settled({ 177: null })[0]).toMatchObject({ status: 'ambiguous', risId: null })
    expect(settled({})[0]).toMatchObject({ status: 'ambiguous', risId: null })
  })

  it('gives a record two drafts claim to neither', () => {
    const other = 'Bundesgesetz, mit dem ein Pflegefondsgesetz erlassen und das Allgemeine Sozialversicherungsgesetz, das Beamten-Kranken- und Unfallversicherungsgesetz und das Freiberuflichen-Sozialversicherungsgesetz geändert werden'
    const three = [records[0]!, { ...records[0]!, id: 'BEGUT_PFLEGE', kurztitel: 'Pflegefonds', titel: other }, { ...records[1]!, beginn: '2026-12-21' }]
    const open = joinRisToMe(dedupeMeRows([draft(177), draft(178)]), three)
    expect(open.map((r) => r.tied.includes('BEGUT_OWN'))).toEqual([true, true])
    expect(settled({ 177: own, 178: own }, three, [177, 178]).map((r) => r.risId)).toEqual([null, null])
    expect(settled({ 177: own }, three, [177, 178]).map((r) => r.risId)).toEqual(['BEGUT_OWN', null])
  })
})
