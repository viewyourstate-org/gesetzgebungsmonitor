/**
 * A Land's motions joined to the laws they became (19.12.2026): the one
 * place the join is made, on the server, where each reader's
 * `idOfRoute` runs. Never by a short title, and by the whole one only as
 * below (`docs/decisions/parliament.md`, „Never link a chain by short title").
 *
 * Four ties, in this order: the motion RIS's route of a law names
 * (`LandLawRoute`, read through the reader's `idOfRoute` with the law's
 * dates, for numbers that restart each period); the one motion that
 * carries a key the route names (`routeKeys`, `LandAntragRead.joinKeys`:
 * Burgenland's committee report, 19.12.2026), never where two carry it;
 * the Landesgesetzblatt the register names for the motion
 * (`LandAntrag.lgbl`); and, for a Land that allows it
 * (`tiesByTitleAndDay`), the whole title together with the day of the
 * Beschluss (`tieByTitleAndDay`). Each join says which tied it
 * (`LandAntragJoin.by`: `route`, `key`, `register`, `title`), so a page can
 * say whether the register or the monitor made the tie.
 * One law per motion, the first; a law the route ties to one motion is not
 * tied to a second by the register's number. Only a law RIS holds (`laws`):
 * a motion tied to a Landesgesetzblatt RIS does not list yet would lead
 * its row and its page to a law page that answers 404.
 *
 * Pure: the service hands it the Land's laws and the register's joins of
 * drafts to laws (`landJoins`).
 */
import type { LandAntragJoin, LandLawRoute } from '#shared/types'
import type { LandAntragRead, LandAntragReader } from './common'

/** A law as the join needs it (`landLawOf`'s fields). */
export interface JoinLaw {
  year: number
  number: number
  route: LandLawRoute | null
  /** The Landtag's Beschluss, ISO; null where RIS has none. */
  decidedAt: string | null
  /** The Kundmachung, ISO. */
  date: string
  /** RIS's title, whole. */
  title: string
}

const lawKey = (l: { year: number; number: number }) => `${l.number}/${l.year}`

/** A title and the day of a Beschluss as one key: „Gesetz vom 11. Dezember 2025, mit dem …" is „Gesetz, mit dem …", and only letters and figures count. */
const titleDayKey = (title: string, day: string) =>
  `${day} ${title.toLowerCase().replace(/^((?:landes)?(?:verfassungs)?gesetz) vom \d{1,2}\. ?\p{L}+ \d{4}/u, '$1').replace(/[^\p{L}\d]+/gu, ' ').trim()}`

/**
 * By motion id, the law each motion became and, where that law is a
 * draft's of the register (`draftOfLaw`, keyed „57/2026"), that draft.
 */
export function joinMotionsToLaws(
  reader: Pick<LandAntragReader, 'idOfRoute' | 'routeKeys' | 'tiesByTitleAndDay'>,
  motions: readonly Pick<LandAntragRead, 'id' | 'lgbl' | 'joinKeys' | 'title' | 'state' | 'stateDate'>[],
  laws: readonly JoinLaw[],
  draftOfLaw: ReadonlyMap<string, string> | null,
): Record<string, LandAntragJoin> {
  const ids = new Set(motions.map((m) => m.id))
  const out: Record<string, LandAntragJoin> = {}
  const taken = new Set<string>()
  const tie = (id: string, law: { year: number; number: number }, by: LandAntragJoin['by']) => {
    const key = lawKey(law)
    if (out[id] || taken.has(key)) return
    taken.add(key)
    out[id] = { law: { year: law.year, number: law.number }, draftId: draftOfLaw?.get(key) ?? null, by }
  }
  /* Which motions carry each key: a key two motions carry ties neither. */
  const byKey = new Map<string, string[]>()
  for (const m of motions) for (const k of m.joinKeys ?? []) byKey.set(k, [...(byKey.get(k) ?? []), m.id])
  for (const law of laws) {
    if (law.route?.kind !== 'antrag') continue
    const dates = { decidedAt: law.decidedAt ?? '', date: law.date }
    const id = reader.idOfRoute(law.route, dates)
    if (id && ids.has(id)) {
      tie(id, law, 'route')
      continue
    }
    const keyed = new Set((reader.routeKeys?.(law.route, dates) ?? []).flatMap((k) => byKey.get(k) ?? []))
    if (keyed.size === 1) tie([...keyed][0]!, law, 'key')
  }
  const known = new Set(laws.map(lawKey))
  for (const m of motions) if (m.lgbl && known.has(lawKey(m.lgbl))) tie(m.id, m.lgbl, 'register')
  if (reader.tiesByTitleAndDay) {
    /* The whole title and the day of the Beschluss, where no number tied the
     * two (31.12.2026): one passed motion and one law, counted over all of
     * the period, tied ones included, and only a law RIS itself says came
     * from a motion. A title alone names several laws; the Landtag passes no
     * two under one title on one day. */
    const passed = motions.filter((m) => m.state === 'decided' && m.stateDate)
    for (const m of passed) {
      const key = titleDayKey(m.title, m.stateDate)
      const same = laws.filter((l) => l.decidedAt === m.stateDate && titleDayKey(l.title, l.decidedAt) === key)
      const alone = passed.filter((o) => o.stateDate === m.stateDate && titleDayKey(o.title, o.stateDate) === key).length === 1
      if (alone && same.length === 1 && same[0]!.route?.kind === 'antrag') tie(m.id, same[0]!, 'title')
    }
  }
  return out
}
