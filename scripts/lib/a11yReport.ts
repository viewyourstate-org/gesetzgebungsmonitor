/**
 * What a run of `pnpm ci:a11y` found, as Markdown, and which of it is known.
 */
import type { Finding } from './a11yChecks'
import { A11Y_KNOWN, type KnownGap } from './a11yKnown'

export type View = 'desktop' | 'handy' | 'schmal'

export interface PlacedFinding extends Finding {
  page: string
  view: View
}

/** The entry of `a11yKnown.ts` that covers a finding. */
export function knownGap(f: PlacedFinding, known: readonly KnownGap[] = A11Y_KNOWN): KnownGap | undefined {
  return known.find((k) => k.check === f.check && k.target.test(f.target) && (!k.page || k.page === f.page))
}

/**
 * An element's name and classes, without what differs from one to the next:
 * the same component on forty pages is one finding. What is no tag stands for
 * itself, an address above all: two pages that fail are two findings.
 */
function kindOf(target: string): string {
  const name = /^<([\w-]+)/.exec(target)?.[1]
  return name ? `${name} ${/ class="([^"]*)/.exec(target)?.[1] ?? ''} ${/ type="([^"]*)/.exec(target)?.[1] ?? ''}` : target
}

export interface A11yRun {
  /** Findings no entry of `a11yKnown.ts` covers. */
  open: readonly PlacedFinding[]
  /** Entries of `a11yKnown.ts` that cover nothing any more. */
  stale: readonly KnownGap[]
  /** Checks that did not see the fault put in for them. */
  blind: readonly string[]
  /** What the run could not look at, without its being a fault of the site. */
  notes: readonly string[]
  pages: number
  seconds: number
}

/** Whether nothing is left to do. */
export const isSound = ({ open, stale, blind }: A11yRun): boolean => !open.length && !stale.length && !blind.length

/** One entry per element, however many pages show it. */
export function reportOf(run: A11yRun): string {
  const lines = ['# Barrierefreiheit', '']
  if (run.blind.length) lines.push(`**Prüfungen, die ihren eingesetzten Fehler nicht gesehen haben:** ${run.blind.join(', ')}`, '')
  for (const k of run.stale) lines.push(`**Bekannte Lücke trifft nichts mehr** (\`a11yKnown.ts\`): ${k.check}, ${k.target}`, '')
  const groups = [...Map.groupBy(run.open, (f) => `${f.check}|${kindOf(f.target)}`).values()].sort((a, b) => a[0]!.check.localeCompare(b[0]!.check))
  for (const same of groups) {
    const f = same[0]!
    const where = [...new Set(same.map((s) => `${s.page} (${s.view})`))]
    lines.push(
      `- **${f.check}**, ${f.criterion}: ${f.detail.replace(/\s+/g, ' ')}`,
      `  - \`${f.target.replace(/\s+/g, ' ')}\``,
      `  - ${where.slice(0, 4).join(', ')}${where.length > 4 ? ` und ${where.length - 4} weitere` : ''}`,
    )
  }
  for (const note of run.notes) lines.push(`Nicht geprüft: ${note}`, '')
  const verdict = isSound(run) ? 'nichts gefunden' : `${groups.length + run.blind.length + run.stale.length} Befunde`
  lines.push('', `${run.pages} Seiten in drei Breiten, ${run.seconds} s: ${verdict}.`, '')
  return lines.join('\n')
}
