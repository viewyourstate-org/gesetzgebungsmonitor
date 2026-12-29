/**
 * The conditional answer the five public feed routes give.
 *
 * All five build a deterministic body and then repeated the same five
 * lines: strong ETag, 304 on a match, content type, body. The bodies are
 * what differ — a feed, a calendar, a sitemap — and a poller that gets an
 * unchanged one should pay for the headers only.
 *
 * Uncached on purpose: the routes read cached
 * leaves and assemble per request, so the ETag says "nothing changed" about
 * the assembled document, not about the cache.
 */
import type { H3Event } from 'h3'
import { bodyEtag } from '../feeds'

export function respondWithEtag(event: H3Event, body: string, contentType: string): string {
  if (isUnchanged(event, body)) return ''
  setHeader(event, 'Content-Type', contentType)
  return body
}

/**
 * Tags the answer with `body` and answers 304 where the caller has it
 * already. Apart from `respondWithEtag` for a picture, which is drawn from
 * `body` only when it has to be sent (`share/respond.ts`).
 */
export function isUnchanged(event: H3Event, body: string): boolean {
  const etag = bodyEtag(body)
  setHeader(event, 'ETag', etag)
  if (getHeader(event, 'if-none-match') !== etag) return false
  setResponseStatus(event, 304)
  return true
}
