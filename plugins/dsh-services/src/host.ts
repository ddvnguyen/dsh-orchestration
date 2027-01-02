/**
 * DSH host half of @ddvnguyen/dsh-services: mounts the catalog handler on the
 * DSH web server at `/api/services/catalog`. Kept free of DSH runtime imports
 * (structural ctx types) so it runs in plain node tests and the published
 * bundle needs no peer dependencies.
 * @module @ddvnguyen/dsh-services/host
 */

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_CATALOG_TIMEOUT_MS } from './catalog.ts'
import type { MmxWaitingItem } from './home.ts'
import { createServicesHandler } from './server.ts'

/** Default tailnet catalog endpoint. Public DNS returns a Cloudflare Access 302. */
export const DEFAULT_CATALOG_ENDPOINT = 'https://portal.ddvnguyen.com/api/services'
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
  /** Bearer token sent to `mmxItemsUrl` (defaults to env or the Multica CLI config). */
  mmxToken?: string
  /** Multica CLI config (`~/.multica/config.json`) used to derive the MMX items source. */
  multicaConfigPath?: string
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

function readMulticaCliConfig(configPath: string | undefined): { serverUrl?: string; workspaceId?: string; token?: string } {
  const path = configPath ?? process.env['MULTICA_CONFIG_PATH'] ?? join(homedir(), '.multica', 'config.json')
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>
    return {
      ...(typeof raw['server_url'] === 'string' ? { serverUrl: raw['server_url'] } : {}),
      ...(typeof raw['workspace_id'] === 'string' ? { workspaceId: raw['workspace_id'] } : {}),
      ...(typeof raw['token'] === 'string' ? { token: raw['token'] } : {}),
    }
  } catch {
    return {}
  }
}

function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin
  } catch {
    return false
  }
}

export interface MmxSource {
  url: string
  token?: string
}

/**
 * Resolve the MMX "Waiting on Owner" source. Uses `config.mmxItemsUrl` /
 * `DSH_SERVICES_MMX_ITEMS_URL` when set; otherwise derives the Multica issues
 * API URL (`status=wait_for_decision`) from the Multica CLI config. The token
 * comes from `config.mmxToken`, `DSH_SERVICES_MMX_TOKEN`, the Multica CLI
 * config, or `MULTICA_TOKEN`, and is sent as `Authorization: Bearer`.
 */
export function resolveMmxSource(
  config: ServicesPluginConfig = {},
  env: Record<string, string | undefined> = process.env,
): MmxSource | null {
  const cli = readMulticaCliConfig(config.multicaConfigPath)
  const explicitUrl = config.mmxItemsUrl ?? env['DSH_SERVICES_MMX_ITEMS_URL']
  let url = explicitUrl
  if ((url === undefined || url === '') && cli.serverUrl !== undefined && cli.workspaceId !== undefined) {
    const base = cli.serverUrl.replace(/\/+$/, '')
    url = `${base}/api/issues?workspace_id=${encodeURIComponent(cli.workspaceId)}&status=wait_for_decision&limit=50`
  }
  if (url === undefined || url === '') return null
  // Multica credentials only go to the configured Multica server, never to another override URL.
  const multicaToken = cli.serverUrl === undefined || sameOrigin(url, cli.serverUrl)
    ? cli.token ?? env['MULTICA_TOKEN']
    : undefined
  const token = config.mmxToken ?? env['DSH_SERVICES_MMX_TOKEN'] ?? multicaToken
  return token === undefined || token === '' ? { url } : { url, token }
}

/**
 * Fetch MMX items waiting on the Owner from a JSON endpoint; accepts an array,
 * `{ items }` or Multica's `{ issues }` list response. Sends the bearer token
 * when one is configured.
 */
export async function fetchMmxItems(
  url: string,
  fetchImpl: typeof fetch = fetch,
  options: { token?: string; timeoutMs?: number } = {},
): Promise<MmxWaitingItem[]> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (options.token !== undefined && options.token !== '') headers['authorization'] = `Bearer ${options.token}`
  // Bounded: the handler awaits this before serving the (possibly cached) catalog.
  const signal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_CATALOG_TIMEOUT_MS)
  const response = await fetchImpl(url, { headers, signal })
  if (!response.ok) throw new Error(`GET ${url} returned HTTP ${response.status}`)
  const payload: unknown = await response.json()
  const envelope = typeof payload === 'object' && payload !== null ? payload as { items?: unknown; issues?: unknown } : null
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : envelope !== null && Array.isArray(envelope.items)
      ? envelope.items
      : envelope !== null && Array.isArray(envelope.issues)
        ? envelope.issues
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
  const mmx = resolveMmxSource(config)
  const handler = createServicesHandler({
    endpoint,
    cachePath: config.cachePath ?? defaultCachePath(),
    ...(config.timeoutMs === undefined ? {} : { timeoutMs: config.timeoutMs }),
    ...(mmx === null ? {} : {
      mmxItems: () => fetchMmxItems(mmx.url, fetch, {
        ...(mmx.token === undefined ? {} : { token: mmx.token }),
        ...(config.timeoutMs === undefined ? {} : { timeoutMs: config.timeoutMs }),
      }),
    }),
  })
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CATALOG_ROUTE_PATH,
    resource: (request: Request) => handler(request),
  }), 'dsh-services: GET /api/services/catalog')
}
