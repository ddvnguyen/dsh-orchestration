/**
 * Home start-page model: pinned services, down services with downtime, and MMX
 * items waiting on the Owner. Pure functions over already-fetched data.
 * @module @ddvnguyen/dsh-services/home
 */

import type { CatalogEntry } from './catalog.ts'

export interface MmxWaitingItem {
  identifier: string
  title: string
  status: string
}

export interface DownService {
  entry: CatalogEntry
  /** e.g. "down 45m", "down 3h 12m", "down 2d"; null when downSince is unknown. */
  downtime: string | null
}

export interface HomeView {
  pinned: CatalogEntry[]
  down: DownService[]
  waitingOnOwner: MmxWaitingItem[]
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/** Human downtime since `downSince` (ISO), relative to `nowMs`. */
export function formatDowntime(downSince: string | null, nowMs: number): string | null {
  if (downSince === null) return null
  const startMs = Date.parse(downSince)
  if (Number.isNaN(startMs)) return null
  const elapsed = Math.max(0, nowMs - startMs)
  if (elapsed < HOUR_MS) return `down ${Math.floor(elapsed / MINUTE_MS)}m`
  if (elapsed < DAY_MS) {
    const hours = Math.floor(elapsed / HOUR_MS)
    const minutes = Math.floor((elapsed % HOUR_MS) / MINUTE_MS)
    return `down ${hours}h ${minutes}m`
  }
  return `down ${Math.floor(elapsed / DAY_MS)}d`
}

export function buildHome(
  entries: readonly CatalogEntry[],
  mmxItems: readonly MmxWaitingItem[],
  nowMs: number,
): HomeView {
  return {
    pinned: entries.filter(entry => entry.pinned),
    down: entries
      .filter(entry => entry.health === 'down')
      .map(entry => ({ entry, downtime: formatDowntime(entry.downSince, nowMs) })),
    waitingOnOwner: mmxItems.filter(item => item.status === 'wait_for_decision'),
  }
}
