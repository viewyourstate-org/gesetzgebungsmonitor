import { stationLines, type RailFacts } from '../../app/utils/spine'

/** A rail row as a reader reads it: its lines, each its day (`RailLine.day`) and then its facts. */
export const lineTexts = (s: RailFacts): string[][] => stationLines(s).map((l) => (l.day ? [l.day, ...l.facts] : l.facts))
