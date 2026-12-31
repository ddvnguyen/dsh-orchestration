/**
 * Last-good catalog cache for @ddvnguyen/dsh-services. Written atomically
 * (temp file + rename) so a crash mid-write never leaves a torn cache file.
 * @module @ddvnguyen/dsh-services/cache
 */

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { parseCatalog, type Catalog, type CatalogEntry } from './catalog.ts'

export interface CachedCatalog {
  /** ISO timestamp of the successful live fetch that produced these entries. */
  savedAt: string
  entries: CatalogEntry[]
}

/** Read the cache. Returns null when the file is missing, unreadable, or malformed. */
export async function readCatalogCache(path: string): Promise<CachedCatalog | null> {
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const savedAt = (parsed as { savedAt?: unknown }).savedAt
    if (typeof savedAt !== 'string' || Number.isNaN(Date.parse(savedAt))) return null
    return { savedAt, entries: parseCatalog(parsed).entries }
  } catch {
    return null
  }
}

/** Persist the catalog as the new last-good copy. */
export async function writeCatalogCache(path: string, catalog: Catalog, now: Date): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const body: CachedCatalog = { savedAt: now.toISOString(), entries: catalog.entries }
  const tmp = `${path}.${process.pid}.tmp`
  await writeFile(tmp, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
  await rename(tmp, path)
}
