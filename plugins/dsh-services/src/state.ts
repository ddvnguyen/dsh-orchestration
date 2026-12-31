/**
 * Resolves the catalog the Services sidebar and Home page render: live when the
 * portal answers, otherwise the cached last-good copy with a "server-01 is down"
 * banner, otherwise an empty state with the same banner.
 * @module @ddvnguyen/dsh-services/state
 */

import { CatalogUnavailableError, fetchCatalog, type CatalogEntry, type FetchCatalogOptions } from './catalog.ts'
import { readCatalogCache, writeCatalogCache } from './cache.ts'

export const SERVER_DOWN_LABEL = 'server-01 is down'

export interface ResolveCatalogOptions extends FetchCatalogOptions {
  cachePath: string
  now?: () => Date
}

export interface CatalogState {
  source: 'live' | 'cache' | 'none'
  entries: CatalogEntry[]
  /** Timestamp of the catalog data in `entries` (fetch time for live, saved time for cache). */
  savedAt: string | null
  /** Banner text to show, or null when the catalog is live. */
  banner: string | null
}

export async function resolveCatalog(options: ResolveCatalogOptions): Promise<CatalogState> {
  const now = options.now ?? (() => new Date())
  try {
    const catalog = await fetchCatalog(options)
    const fetchedAt = now()
    try {
      await writeCatalogCache(options.cachePath, catalog, fetchedAt)
    } catch {
      // Cache is best-effort: live entries still render if the write fails.
    }
    return { source: 'live', entries: catalog.entries, savedAt: fetchedAt.toISOString(), banner: null }
  } catch (error) {
    if (!(error instanceof CatalogUnavailableError)) throw error
    const cached = await readCatalogCache(options.cachePath)
    if (cached !== null) {
      return {
        source: 'cache',
        entries: cached.entries,
        savedAt: cached.savedAt,
        banner: `${SERVER_DOWN_LABEL} — showing cached catalog saved ${cached.savedAt}`,
      }
    }
    return { source: 'none', entries: [], savedAt: null, banner: `${SERVER_DOWN_LABEL} — no cached catalog yet` }
  }
}
