/**
 * Package entry point: the core model, the DSH host plugin, and the client
 * bundle metadata. The browser half ships separately at `./client`.
 * @module @ddvnguyen/dsh-services
 */

export * from './index.ts'
export * from './client-model.ts'
export { apply, fetchMmxItems, inject, name, resolveMmxSource, CATALOG_ROUTE_PATH, DEFAULT_CATALOG_ENDPOINT } from './host.ts'
export type { HostContext, HostWebServer, MmxSource, ServicesPluginConfig } from './host.ts'
