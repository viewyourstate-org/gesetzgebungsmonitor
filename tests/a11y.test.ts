/**
 * What `pnpm ci:a11y` opens (`scripts/lib/a11yPages.ts`): every page of the
 * site, so a new one is checked from its first merge on; and how it reports.
 * The check itself needs a build and a browser and runs before a merge and on
 * a push to `main`.
 */
import { describe, expect, it } from 'vitest'
import { AXE_ALSO } from '../scripts/lib/a11yChecks'
import { A11Y_FAULTS } from '../scripts/lib/a11yFaults'
import { A11Y_KNOWN } from '../scripts/lib/a11yKnown'
import { A11Y_PAGES } from '../scripts/lib/a11yPages'
import { isSound, knownGap, type PlacedFinding, reportOf } from '../scripts/lib/a11yReport'
import { todayIso } from '../shared/utils/format'
import { SITE_PAGE_TEMPLATES } from '../shared/utils/sitePages'

describe('the pages of the accessibility check', () => {
  it('are every page of the site, each with an address, and the page for a wrong address', () => {
    expect(Object.keys(A11Y_PAGES).sort()).toEqual([...SITE_PAGE_TEMPLATES, '(error)'].sort())
    for (const [route, addresses] of Object.entries(A11Y_PAGES)) expect(addresses.length, route).toBeGreaterThan(0)
  })
})

describe('the faults', () => {
  it('are there for every rule of axe we switched on ourselves', () => {
    const proven = A11Y_FAULTS.flatMap((fault) => fault.checks)
    expect(AXE_ALSO.filter((rule) => !proven.includes(rule))).toEqual([])
  })
})

describe('the report', () => {
  const finding = (over: Partial<PlacedFinding>): PlacedFinding => ({ check: 'control-size', criterion: '44 px', target: '<button class="p-1" id="a">', detail: '30 × 30 px', page: '/bund', view: 'handy', ...over })
  const run = { open: [], stale: [], blind: [], notes: [], pages: 2, seconds: 1 }

  it('names an element once, however many pages show it', () => {
    const text = reportOf({ ...run, open: [finding({}), finding({ target: '<button class="p-1" id="b">', page: '/eu' })] })
    expect(text).toContain('/bund (handy), /eu (handy)')
    expect(text).toContain('1 Befunde')
  })

  it('names each page that fails, although none of them is an element', () => {
    const broken = ['/bund', '/eu'].map((page) => finding({ check: 'page', target: page, page }))
    expect(reportOf({ ...run, open: broken })).toContain('2 Befunde')
  })

  it('stays green over what could not be looked at, and says it', () => {
    const noted = { ...run, notes: ['ein Entwurf mit laufender Frist.'] }
    expect(isSound(noted)).toBe(true)
    expect(reportOf(noted)).toContain('Nicht geprüft: ein Entwurf')
    expect(isSound({ ...run, blind: ['reflow'] })).toBe(false)
  })

  it('takes a gap as known for its element, its check and its page alone', () => {
    const known = [{ check: 'control-size', target: /id="a"/, page: '/bund', since: '2027-01-02', reason: '' } as const]
    expect(knownGap(finding({}), known)).toBe(known[0])
    expect(knownGap(finding({ page: '/eu' }), known)).toBeUndefined()
    expect(knownGap(finding({ check: 'target-size' }), known)).toBeUndefined()
  })
})

describe('the known gaps', () => {
  it('each name a day and a reason', () => {
    for (const gap of A11Y_KNOWN) {
      expect(gap.since, gap.check).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(gap.since <= todayIso(), gap.check).toBe(true)
      expect(gap.reason.length, gap.check).toBeGreaterThan(20)
    }
  })
})
