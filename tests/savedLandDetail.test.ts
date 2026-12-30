import { describe, expect, it } from 'vitest'
import { isWholeAnswer } from '../scripts/lib/savedLandDetail'
import { gapDe } from '../shared/utils/gaps'

type Answer = Parameters<typeof isWholeAnswer>[0]
const answer = (land: string, rest: Partial<Answer> = {}): Answer => ({ draft: { land } as Answer['draft'], procedure: null, statementsGap: null, ...rest })

describe('isWholeAnswer', () => {
  it('takes no answer whose Landtag the site is still reading, and every one that says what it found', () => {
    expect(isWholeAnswer(answer('stmk', { chainGap: { station: 'rv', kind: 'unavailable', text: 'x' } }))).toBe(false)
    expect(isWholeAnswer(answer('stmk', { chainGap: { station: 'rv', kind: 'notFound', text: 'x' } }))).toBe(true)
    expect(isWholeAnswer(answer('stmk'))).toBe(true)
  })

  it('takes no answer of Vorarlberg\'s without the page of the Gesetzesvorhaben', () => {
    const unread = gapDe('unavailable', 'die Stellungnahmen.')
    expect(isWholeAnswer(answer('vbg', { statementsGap: unread }))).toBe(false)
    expect(isWholeAnswer(answer('vbg', { statementsGap: unread, procedure: [] }))).toBe(true)
    expect(isWholeAnswer(answer('vbg', { statementsGap: gapDe('notPublished', 'Stellungnahmen zu diesem Entwurf.') }))).toBe(true)
    // Oberösterreich's broken page says the same words of its statements: the Land's error, nothing to wait for.
    expect(isWholeAnswer(answer('ooe', { statementsGap: unread }))).toBe(true)
  })
})
