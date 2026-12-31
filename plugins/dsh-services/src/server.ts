/**
 * Framework-agnostic GET handler for the services catalog. Uses web-standard
 * Request/Response so the DSH webServer can mount it without this module
 * importing DSH runtime types. The client renders the JSON it returns.
 * @module @ddvnguyen/dsh-services/server
 */

import { buildHome, type MmxWaitingItem } from './home.ts'
import { resolveOpen, type OpenAction } from './open.ts'
import { resolveCatalog, type ResolveCatalogOptions } from './state.ts'
import type { CatalogEntry } from './catalog.ts'
import { CatalogUnavailableError } from './catalog.ts'

export interface ServicesHandlerOptions extends ResolveCatalogOptions {
  /** Optional MMX items source (Owner-waiting list). A throw degrades to an empty list. */
  mmxItems?: () => Promise<MmxWaitingItem[]>
}

export interface ServiceEntryView extends CatalogEntry {
  open: OpenAction
}

export interface ServicesCatalogResponse {
  source: 'live' | 'cache' | 'none'
  banner: string | null
  savedAt: string | null
  entries: ServiceEntryView[]
  home: {
    pinned: string[]
    down: Array<{ slug: string; downtime: string | null }>
    waitingOnOwner: MmxWaitingItem[]
    mmxAvailable: boolean
  }
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** Build the GET handler. Any method other than GET/HEAD gets 405. */
export function createServicesHandler(options: ServicesHandlerOptions): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
    }
    try {
      const now = options.now ?? (() => new Date())
      const state = await resolveCatalog(options)

      let mmxItems: MmxWaitingItem[] = []
      let mmxAvailable = options.mmxItems !== undefined
      if (options.mmxItems !== undefined) {
        try {
          mmxItems = await options.mmxItems()
        } catch {
          mmxItems = []
          mmxAvailable = false
        }
      }

      const home = buildHome(state.entries, mmxItems, now().getTime())
      const body: ServicesCatalogResponse = {
        source: state.source,
        banner: state.banner,
        savedAt: state.savedAt,
        entries: state.entries.map(entry => ({ ...entry, open: resolveOpen(entry) })),
        home: {
          pinned: home.pinned.map(entry => entry.slug),
          down: home.down.map(item => ({ slug: item.entry.slug, downtime: item.downtime })),
          waitingOnOwner: home.waitingOnOwner,
          mmxAvailable,
        },
      }
      return json(body, 200)
    } catch (error) {
      if (error instanceof CatalogUnavailableError) return json({ error: error.message }, 502)
      return json({ error: error instanceof Error ? error.message : String(error) }, 500)
    }
  }
}
