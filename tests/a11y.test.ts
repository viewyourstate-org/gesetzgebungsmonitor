/**
 * What `pnpm ci:a11y` opens (`scripts/lib/a11yPages.ts`): every page of the
 * site, so a new one is checked from its first merge on. The check itself
 * needs a build and a browser and runs before a merge and on a push to `main`.
 */
import { describe, expect, it } from 'vitest'
import { A11Y_KNOWN } from '../scripts/lib/a11yKnown'
import { A11Y_PAGES } from '../scripts/lib/a11yPages'
import { todayIso } from '../shared/utils/format'
import { SITE_PAGE_TEMPLATES } from '../shared/utils/sitePages'

describe('the pages of the accessibility check', () => {
  it('are every page of the site, each with an address, and the page for a wrong address', () => {
    expect(Object.keys(A11Y_PAGES).sort()).toEqual([...SITE_PAGE_TEMPLATES, '(error)'].sort())
    for (const [route, addresses] of Object.entries(A11Y_PAGES)) expect(addresses.length, route).toBeGreaterThan(0)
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
