/**
 * DSH host half of @ddvnguyen/dsh-services: mounts the catalog handler on the
 * DSH web server at `/api/services/catalog`. Kept free of DSH runtime imports
 * (structural ctx types) so it runs in plain node tests and the published
 * bundle needs no peer dependencies.
 * @module @ddvnguyen/dsh-services/host
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import type { MmxWaitingItem } from './home.ts'
import { createServicesHandler } from './server.ts'

/** Default tailnet catalog endpoint. Public DNS returns a Cloudflare Access 302. */
export const DEFAULT_CATALOG_ENDPOINT = 'http://100.108.233.103/api/services'
export const CATALOG_ROUTE_PATH = '/api/services/catalog'

export interface ServicesPluginConfig {
  /** Full URL of the Muximux `/api/services` catalog. Defaults to the tailnet portal. */
  catalogEndpoint?: string
  /** Where the last-good catalog copy is stored. Defaults to `$DSH_HOME/services-catalog.json`. */
  cachePath?: string
  /** Catalog fetch timeout in milliseconds. */
  timeoutMs?: number
  /** Optional JSON endpoint returning MMX items waiting on the Owner. */
  mmxItemsUrl?: string
}

export interface HostWebServer {
  register(route: {
    kind: 'exact'
    path: string
    resource: (request: Request) => Promise<Response>
  }): () => void
}

export interface HostContext {
  effect(callback: () => (() => void) | void, label?: string): () => void
  webServer: HostWebServer
}

export const name = '@ddvnguyen/dsh-services'
export const inject = ['webServer']

function defaultCachePath(): string {
  const home = process.env['DSH_HOME'] ?? join(homedir(), '.dsh')
  return join(home, 'services-catalog.json')
}

/** Fetch MMX items waiting on the Owner from a JSON endpoint; accepts an array or `{ items }`. */
export async function fetchMmxItems(url: string, fetchImpl: typeof fetch = fetch): Promise<MmxWaitingItem[]> {
  const response = await fetchImpl(url, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`GET ${url} returned HTTP ${response.status}`)
  const payload: unknown = await response.json()
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : typeof payload === 'object' && payload !== null && Array.isArray((payload as { items?: unknown }).items)
      ? (payload as { items: unknown[] }).items
      : []
  const items: MmxWaitingItem[] = []
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue
    const record = row as Record<string, unknown>
    if (typeof record['identifier'] !== 'string' || typeof record['title'] !== 'string') continue
    items.push({
      identifier: record['identifier'],
      title: record['title'],
      status: typeof record['status'] === 'string' ? record['status'] : '',
    })
  }
  return items
}

/** Register the services catalog route on the DSH web server. */
export function apply(ctx: HostContext, config: ServicesPluginConfig = {}): void {
  const endpoint = config.catalogEndpoint ?? process.env['DSH_SERVICES_CATALOG_URL'] ?? DEFAULT_CATALOG_ENDPOINT
  const handler = createServicesHandler({
    endpoint,
    cachePath: config.cachePath ?? defaultCachePath(),
    ...(config.timeoutMs === undefined ? {} : { timeoutMs: config.timeoutMs }),
    ...(config.mmxItemsUrl === undefined ? {} : { mmxItems: () => fetchMmxItems(config.mmxItemsUrl as string) }),
  })
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CATALOG_ROUTE_PATH,
    resource: (request: Request) => handler(request),
  }), 'dsh-services: GET /api/services/catalog')
}
