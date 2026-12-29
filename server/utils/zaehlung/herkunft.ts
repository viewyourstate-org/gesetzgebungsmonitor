/**
 * The referring site of a visit, reduced to its host name:
 * no scheme, port, path or query, so a link
 * from a search result or a private document says „google.com“ or
 * „docs.example.org“ and nothing about what was searched or which document
 * it was. Browsers mostly send no more than the origin across sites anyway
 * (`strict-origin-when-cross-origin`); this holds for the ones that send
 * more.
 */
import { bareHost } from '../http/addresses'

/** Lower case, without the trailing dot of a fully qualified name. */
const normaliseHost = (host: string) => host.toLowerCase().replace(/\.$/, '')

/**
 * The site's own hosts, each with its twin with or without `www.`: the one
 * of `runtimeConfig.public.siteUrl`, so the site keeps knowing itself when
 * it moves, and the ones it had before (`runtimeConfig.formerHosts`). A tab
 * opened before a move goes on in the site and sends the former host as its
 * referrer; counted as an outside site, the monitor itself would stand among
 * the domains visits come from. A link on somebody else's page is counted by
 * that page either way: a redirect does not change the referrer. Until
 * 25.12.2026 a former host counted as outside, on the assumption that the
 * redirect named it (maintainer, both). An unreadable address gives no host:
 * the count then still runs, rather than the server refusing to start over an
 * optional count.
 */
export function siteHosts(siteUrl: string, formerHosts = ''): ReadonlySet<string> {
  const present = URL.canParse(siteUrl) ? new URL(siteUrl).hostname : ''
  return withWww([present, ...formerHosts.split(',')])
}

/** Each host with its twin with or without `www.`; an empty entry names none. */
function withWww(hosts: readonly string[]): ReadonlySet<string> {
  return new Set(hosts.map(bareHost).filter(Boolean).flatMap((bare) => [bare, `www.${bare}`]))
}

/**
 * Every host that is neither counted nor listed: the site's own, and the ones
 * the server was told to keep out (`runtimeConfig.hiddenReferrers`,
 * comma-separated), for an internal name `isInternalHost` cannot tell by its
 * form and for a meeting room (29.12.2026, maintainer). They are a setting of
 * the server and stand nowhere in this repository, which is public: a list of
 * them here would publish what it hides. An entry may be a whole address, as
 * copied from a browser: one that matched nothing would leave the name public
 * without a word.
 */
export function unlistedHosts(siteUrl: string, formerHosts: string, hiddenReferrers: string): ReadonlySet<string> {
  return new Set([...siteHosts(siteUrl, formerHosts), ...withWww(hiddenReferrers.split(',').map(hostOfEntry))])
}

/** The host of an entry typed as a host or as an address, in the form a `Referer` gives it; empty when it names none. */
function hostOfEntry(entry: string): string {
  const text = entry.trim()
  const url = text.includes('://') ? text : `https://${text}`
  return URL.canParse(url) ? new URL(url).hostname : ''
}

/**
 * Endings the public DNS does not know and organisations give their own
 * machines: the reserved ones (RFC 6761, RFC 6762 appendix G, RFC 8375,
 * ICANN's `.internal`) and the common habits beside them.
 */
const INTERNAL_ENDING = /\.(?:localhost|local|localdomain|internal|intranet|private|corp|home|home\.arpa|lan|lcl|loc|intern|intra)$/

/**
 * Whether a host's form says that it belongs to an internal network: a name
 * without a dot, one of the endings above, or a part called `intra` or
 * `intranet`, as in the federal `….intra.gv.at`. Such a name says who reads
 * the monitor and leads nobody anywhere. A public site that calls itself
 * `intra.…` is left out with them: a missing row costs less than a published
 * intranet.
 */
export function isInternalHost(host: string): boolean {
  return !host.includes('.') || INTERNAL_ENDING.test(host) || /(?:^|\.)intra(?:net)?\./.test(host)
}

const MAX_HOST_LENGTH = 100

/** A host name made of DNS labels, with at least one letter in its last label — no IP literal. */
const HOST_NAME = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/

/**
 * The host of a `Referer` header, or null when it names none worth
 * counting: absent, malformed, not http(s), this site itself or a host kept
 * out (`unlisted`, from `unlistedHosts`), an internal name, an IP address
 * (which may be someone's own machine), or longer than 100 characters.
 */
export function herkunftHost(referer: string | null | undefined, unlisted: ReadonlySet<string>): string | null {
  if (!referer) return null
  let url: URL
  try {
    url = new URL(referer.trim())
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = normaliseHost(url.hostname)
  if (!host || host.length > MAX_HOST_LENGTH) return null
  if (unlisted.has(host) || isInternalHost(host)) return null
  if (!HOST_NAME.test(host)) return null
  return host
}
