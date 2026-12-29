/**
 * The conditional answer of the public routes that build their body anew for
 * every request: the feeds, the calendars, the sitemap, the pictures of the
 * detail pages.
 *
 * What they build is deterministic, so the ETag is made from it, and whoever
 * polls one that has not changed pays for the headers only.
 *
 * Uncached on purpose: the routes read cached
 * leaves and assemble per request, so the ETag says "nothing changed" about
 * the assembled document, not about the cache.
 */
import type { H3Event } from 'h3'
import { bodyEtag } from '../feeds'

export function respondWithEtag(event: H3Event, body: string, contentType: string): string {
  if (sentNotModified(event, body)) return ''
  setHeader(event, 'Content-Type', contentType)
  return body
}

/**
 * Tags the answer with `body` and answers 304 where the caller has it
 * already. Apart from `respondWithEtag` for a picture, which is drawn from
 * `body` only when it has to be sent (`share/respond.ts`).
 */
export function sentNotModified(event: H3Event, body: string): boolean {
  const etag = bodyEtag(body)
  setHeader(event, 'ETag', etag)
  if (getHeader(event, 'if-none-match') !== etag) return false
  setResponseStatus(event, 304)
  return true
}
