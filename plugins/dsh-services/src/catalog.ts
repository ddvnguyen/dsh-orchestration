/**
 * Catalog model for @ddvnguyen/dsh-services (M-1157, parent M-1155 S3).
 * Parses the Muximux portal `GET /api/services` catalog and fetches it
 * server-side. Framework-free: no DSH or cordis imports, so it runs in plain node.
 * @module @ddvnguyen/dsh-services/catalog
 */

export type ServiceLevel = 'panel' | 'tab' | 'window'
export type ServiceKind = 'page' | 'api'
export type ServiceHealth = 'up' | 'down' | 'unknown'

export const SERVICE_LEVELS: readonly ServiceLevel[] = ['panel', 'tab', 'window']
export const DEFAULT_GROUP = 'Ungrouped'
export const DEFAULT_CATALOG_TIMEOUT_MS = 4000

export interface CatalogEntry {
  slug: string
  name: string
  group: string
  url: string
  /** Native opening level: panel (DSH panel), tab (live side/main tab), window (new browser window). */
  level: ServiceLevel
  pinned: boolean
  kind: ServiceKind
  health: ServiceHealth
  /** ISO timestamp when the health check started failing, or null. */
  downSince: string | null
}

export interface Catalog {
  entries: CatalogEntry[]
  /** Items dropped by validation: missing slug/url, non-http(s) url, or duplicate slug. */
  rejected: number
}

export class CatalogUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'CatalogUnavailableError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function pick(record: Record<string, unknown>, ...keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key]
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

function parseHttpUrl(value: string): string | null {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function parseLevel(value: unknown): ServiceLevel {
  return (SERVICE_LEVELS as readonly unknown[]).includes(value) ? (value as ServiceLevel) : 'tab'
}

function parseHealth(record: Record<string, unknown>): ServiceHealth {
  const raw = pick(record, 'health', 'status')
  if (raw === 'up' || raw === 'ok') return 'up'
  if (raw === 'down' || raw === 'error') return 'down'
  // The portal reports `live: boolean`; it is meaningful only once a probe ran
  // (`checked_at` set), and disabled entries are never probed.
  if (typeof record['live'] === 'boolean' && str(record['checked_at']) !== null) {
    return record['live'] ? 'up' : 'down'
  }
  return 'unknown'
}

function parseEntry(record: Record<string, unknown>): CatalogEntry | null {
  const slug = str(pick(record, 'slug', 'id'))
  const rawUrl = str(pick(record, 'url'))
  const url = rawUrl === null ? null : parseHttpUrl(rawUrl)
  if (slug === null || url === null) return null
  return {
    slug,
    name: str(pick(record, 'name', 'title')) ?? slug,
    group: str(pick(record, 'group', 'category')) ?? DEFAULT_GROUP,
    url,
    level: parseLevel(record['level']),
    pinned: record['pinned'] === true,
    kind: record['kind'] === 'api' ? 'api' : 'page',
    health: parseHealth(record),
    downSince: str(pick(record, 'down_since', 'downSince')),
  }
}

/**
 * Validate a catalog payload. Accepts a bare array or an object with `services`
 * or `entries`. Invalid rows and duplicate slugs are counted in `rejected`, not thrown.
 * Throws CatalogUnavailableError when the payload has no recognisable service list.
 */
export function parseCatalog(payload: unknown): Catalog {
  let rows: unknown[]
  if (Array.isArray(payload)) rows = payload
  else if (isRecord(payload) && Array.isArray(payload['services'])) rows = payload['services']
  else if (isRecord(payload) && Array.isArray(payload['entries'])) rows = payload['entries']
  else throw new CatalogUnavailableError('catalog payload has no service list')

  const seen = new Set<string>()
  const entries: CatalogEntry[] = []
  let rejected = 0
  for (const row of rows) {
    const entry = isRecord(row) ? parseEntry(row) : null
    if (entry === null || seen.has(entry.slug)) {
      rejected += 1
      continue
    }
    seen.add(entry.slug)
    entries.push(entry)
  }
  return { entries, rejected }
}

export interface FetchCatalogOptions {
  /** Full URL of the catalog, e.g. the portal's `/api/services` over the tailnet. */
  endpoint: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

/**
 * Fetch and validate the catalog server-side. Every failure (network error,
 * timeout, non-2xx, bad JSON, unknown shape) is raised as CatalogUnavailableError.
 */
export async function fetchCatalog(options: FetchCatalogOptions): Promise<Catalog> {
  const { endpoint, timeoutMs = DEFAULT_CATALOG_TIMEOUT_MS } = options
  const fetchImpl = options.fetchImpl ?? fetch
  const controller = new AbortController()

  const work = (async (): Promise<Catalog> => {
    const response = await fetchImpl(endpoint, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
    if (!response.ok) throw new CatalogUnavailableError(`GET ${endpoint} returned HTTP ${response.status}`)
    return parseCatalog(await response.json())
  })()

  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new CatalogUnavailableError(`GET ${endpoint} timed out after ${timeoutMs}ms`))
    }, timeoutMs)
  })

  try {
    return await Promise.race([work, timeout])
  } catch (error) {
    if (error instanceof CatalogUnavailableError) throw error
    const reason = error instanceof Error ? error.message : String(error)
    throw new CatalogUnavailableError(`GET ${endpoint} failed: ${reason}`, { cause: error })
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
