/**
 * The Fristen that outlive a change of period (`parliament/carryOver.ts`):
 * a list goes on without them where the period before cannot be read, a
 * calendar must not, since its app would delete them (27.12.2026).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { draftSummary } from './helpers/builders'

vi.mock('../server/utils/parliament/drafts', () => ({
  getDraftsForGp: vi.fn(),
  reconcileActive: (d: unknown) => d,
}))
const { getDraftsForGp } = vi.mocked(await import('../server/utils/parliament/drafts'))
const { getCarryOverDrafts } = await import('../server/utils/parliament/carryOver')

beforeEach(() => {
  getDraftsForGp.mockReset()
})

describe('getCarryOverDrafts', () => {
  it('keeps the running drafts of the period before alone', async () => {
    getDraftsForGp.mockResolvedValue({ items: [draftSummary({ inr: 352, active: true }), draftSummary({ inr: 351, active: false })] } as never)
    expect((await getCarryOverDrafts('XXVIII')).map((d) => d.inr)).toEqual([352])
    expect(getDraftsForGp).toHaveBeenCalledWith('XXVII')
  })

  it('is empty for a list where that period cannot be read, and an error for a calendar', async () => {
    getDraftsForGp.mockRejectedValue(new Error('upstream'))
    expect(await getCarryOverDrafts('XXVIII')).toEqual([])
    await expect(getCarryOverDrafts('XXVIII', { orThrow: true })).rejects.toThrow('upstream')
  })
})
