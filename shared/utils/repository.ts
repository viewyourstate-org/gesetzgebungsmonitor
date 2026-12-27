/**
 * Where the source code lives. Every link to it, to its issues and to the
 * research memos in it is built from this one address.
 *
 * The repository was renamed with the site in December 2026. GitHub
 * redirects its former address as long as no new repository takes the old
 * name, so none may be created under it.
 */
export const REPOSITORY_URL = 'https://github.com/viewyourstate-org/gesetzgebungsmonitor'

export const REPOSITORY_ISSUES_URL = `${REPOSITORY_URL}/issues`

/** A research memo of `docs/research/`, by its file name. */
export const researchMemoUrl = (file: string): string => `${REPOSITORY_URL}/blob/main/docs/research/${file}`
