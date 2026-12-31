/**
 * Native opening rules for catalog services (3 levels) and the unified quick-open
 * parser. Pure: the DSH client decides how to render each action.
 * @module @ddvnguyen/dsh-services/open
 */

import type { CatalogEntry } from './catalog.ts'

export type OpenAction =
  | { kind: 'panel'; panelId: string }
  | { kind: 'tab'; slug: string; url: string; hash: string }
  | { kind: 'window'; url: string }

/**
 * Services that must always open in a normal browser window (Owner decision for
 * the S3 spec). Slugs are assumed from the spec and must be confirmed against the live catalog.
 */
export const ALWAYS_WINDOW_SLUGS: ReadonlySet<string> = new Set(['pocket-id', 'approval-gate'])

export function resolveOpen(entry: CatalogEntry): OpenAction {
  if (ALWAYS_WINDOW_SLUGS.has(entry.slug)) return { kind: 'window', url: entry.url }
  switch (entry.level) {
    case 'panel':
      return { kind: 'panel', panelId: entry.slug }
    case 'tab':
      return { kind: 'tab', slug: entry.slug, url: entry.url, hash: `#/services/${encodeURIComponent(entry.slug)}` }
    case 'window':
      return { kind: 'window', url: entry.url }
  }
}

export type QuickOpenQuery =
  | { kind: 'port'; port: number }
  | { kind: 'issue'; identifier: string }
  | { kind: 'text'; text: string }

/** Parse the unified quick-open input: `:45002` → port, `m-750` → issue M-750, anything else → text search. */
export function parseQuickOpen(input: string): QuickOpenQuery {
  const text = input.trim()
  const portMatch = /^:(\d{1,5})$/.exec(text)
  if (portMatch !== null) {
    const port = Number(portMatch[1])
    if (port >= 1 && port <= 65535) return { kind: 'port', port }
  }
  if (/^[A-Za-z]+-\d+$/.test(text)) return { kind: 'issue', identifier: text.toUpperCase() }
  return { kind: 'text', text }
}
