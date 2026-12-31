/**
 * Client-side view model for @ddvnguyen/dsh-services: grouping, status labels,
 * unified quick-open results, deep links and port URLs. Pure functions so the
 * DSH client bundle and the smoke tests share the same behaviour.
 * @module @ddvnguyen/dsh-services/client-model
 */

import type { CatalogEntry } from './catalog.ts'
import { formatDowntime } from './home.ts'
import { parseQuickOpen, resolveOpen, type OpenAction } from './open.ts'

export const SERVICE_TAB_KIND = 'dsh-service'
export const SERVICE_TAB_ID = '@ddvnguyen/dsh-services'
export const SERVICES_PANEL_ID = 'services'
export const HOME_PANEL_ID = 'home'
export const SERVICES_CATALOG_PATH = '/api/services/catalog'
export const SERVICE_DEEP_LINK_PREFIX = '#/services/'
export const OPEN_SERVICE_TABS_KEY = 'dsh.services.openTabs'
export const PORT_HOST_FALLBACK = '100.127.245.31'

export interface ServiceGroup {
  group: string
  entries: CatalogEntry[]
}

/** Group entries by catalog group, preserving first-seen group and entry order. */
export function groupServices(entries: readonly CatalogEntry[]): ServiceGroup[] {
  const groups = new Map<string, CatalogEntry[]>()
  for (const entry of entries) {
    const bucket = groups.get(entry.group)
    if (bucket === undefined) groups.set(entry.group, [entry])
    else bucket.push(entry)
  }
  return [...groups].map(([group, grouped]) => ({ group, entries: grouped }))
}

/** Human status label for one service: "live", "down 1h 0m" (with downtime), or "unknown". */
export function serviceStatus(entry: CatalogEntry, nowMs: number): string {
  if (entry.health === 'up') return 'live'
  if (entry.health === 'down') return formatDowntime(entry.downSince, nowMs) ?? 'down'
  return 'unknown'
}

/** Deep link fragment for a service tab. */
export function serviceDeepLink(slug: string): string {
  return `${SERVICE_DEEP_LINK_PREFIX}${encodeURIComponent(slug)}`
}

/** Parse `#/services/<slug>` (or the bare `/services/<slug>` path) into a slug, or null. */
export function parseServiceDeepLink(hashOrPath: string | null | undefined): string | null {
  if (hashOrPath === null || hashOrPath === undefined || hashOrPath === '') return null
  const match = /^#?\/services\/([^/?#]+)$/.exec(hashOrPath.trim())
  if (match === null) return null
  try {
    const slug = decodeURIComponent(match[1]!)
    return slug === '' ? null : slug
  } catch {
    return null
  }
}

/** Serialize open service tab slugs for reload restoration. */
export function serializeOpenServiceTabs(slugs: readonly string[]): string {
  return JSON.stringify([...new Set(slugs)])
}

/** Parse persisted open service tab slugs; malformed or non-string data yields an empty list. */
export function parseOpenServiceTabs(raw: string | null | undefined): string[] {
  if (raw === null || raw === undefined || raw === '') return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((value): value is string => typeof value === 'string' && value !== ''))]
  } catch {
    return []
  }
}

/** HTTP URL for a `:port` quick-open entry. Top-level windows avoid HTTPS→HTTP iframe mixed content. */
export function portUrl(port: number, hostname: string): string {
  const host = hostname.trim() === '' ? PORT_HOST_FALLBACK : hostname.trim()
  return `http://${host}:${port}`
}

export interface QuickOpenSession {
  id: string
  title: string
}

export interface QuickOpenIssue {
  identifier: string
  title: string
  status: string
}

export interface QuickOpenInput {
  entries: readonly CatalogEntry[]
  sessions: readonly QuickOpenSession[]
  issues: readonly QuickOpenIssue[]
  nowMs: number
  hostname: string
}

export type QuickOpenAction =
  | { kind: 'open-service'; entry: CatalogEntry; open: OpenAction }
  | { kind: 'open-issue'; identifier: string }
  | { kind: 'open-session'; sessionId: string }
  | { kind: 'open-port'; port: number; url: string }

export interface QuickOpenResult {
  id: string
  kind: 'service' | 'issue' | 'session' | 'port'
  label: string
  sublabel: string
  action: QuickOpenAction
}

function matches(text: string, needle: string): boolean {
  return text.toLowerCase().includes(needle)
}

/**
 * Unified quick-open search over services, MMX issues, sessions and `:port`.
 * `:port` yields a single port result; an issue identifier (`M-750`) ranks the
 * issue first; anything else matches services, issues and sessions by substring.
 */
export function buildQuickOpenResults(input: string, data: QuickOpenInput): QuickOpenResult[] {
  const query = parseQuickOpen(input)
  if (query.kind === 'port') {
    const url = portUrl(query.port, data.hostname)
    return [{
      id: `port:${query.port}`,
      kind: 'port',
      label: `:${query.port}`,
      sublabel: url,
      action: { kind: 'open-port', port: query.port, url },
    }]
  }

  const text = query.kind === 'issue' ? query.identifier : query.text
  if (text === '') return []
  const needle = text.toLowerCase()
  const results: QuickOpenResult[] = []

  if (query.kind === 'issue') {
    const issue = data.issues.find(item => item.identifier.toUpperCase() === query.identifier)
    results.push({
      id: `issue:${query.identifier}`,
      kind: 'issue',
      label: query.identifier,
      sublabel: issue === undefined ? 'Open in Multica' : `${issue.title} · ${issue.status}`,
      action: { kind: 'open-issue', identifier: query.identifier },
    })
  }

  for (const entry of data.entries) {
    if (!matches(entry.name, needle) && !matches(entry.slug, needle) && !matches(entry.group, needle)) continue
    results.push({
      id: `service:${entry.slug}`,
      kind: 'service',
      label: entry.name,
      sublabel: `${entry.group} · ${serviceStatus(entry, data.nowMs)}`,
      action: { kind: 'open-service', entry, open: resolveOpen(entry) },
    })
  }

  for (const issue of data.issues) {
    if (query.kind === 'issue' && issue.identifier.toUpperCase() === query.identifier) continue
    if (!matches(issue.identifier, needle) && !matches(issue.title, needle)) continue
    results.push({
      id: `issue:${issue.identifier}`,
      kind: 'issue',
      label: issue.identifier,
      sublabel: `${issue.title} · ${issue.status}`,
      action: { kind: 'open-issue', identifier: issue.identifier },
    })
  }

  for (const session of data.sessions) {
    if (!matches(session.title, needle) && !matches(session.id, needle)) continue
    results.push({
      id: `session:${session.id}`,
      kind: 'session',
      label: session.title,
      sublabel: `Session ${session.id}`,
      action: { kind: 'open-session', sessionId: session.id },
    })
  }

  return results
}
