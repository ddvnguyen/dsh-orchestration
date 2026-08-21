/**
 * Shared mount-prefix helper for the fleet HTTP route families.
 *
 * When a dsh webServer mounts a route family (e.g. `/fleet-settings`), the
 * full URL is passed to the prefix handler. `withMountPrefix` strips the
 * mount prefix from `req.url` before forwarding to the real handler, so the
 * same handler serves both standalone (`/`) and mounted (`/fleet-settings/`)
 * routes identically.
 * @module @hydra/dsh-fleet/family-mount
 */

/**
 * Wraps an Express-like handler so that `req.url` is rewritten with the
 * mount prefix stripped. The original `req.url` is restored after the
 * handler completes.
 *
 * @param prefix - The mount path to strip (e.g. `/fleet-settings`).
 * @param handler - The inner handler that receives the prefix-stripped URL.
 * @returns A wrapped handler with the same signature.
 */
export function withMountPrefix<T extends (req: any, res: any) => void>(
  prefix: string,
  handler: T,
): T {
  if (prefix.length === 0) return handler
  const stripped = prefix.replace(/\/+$/, '')
  return ((req: any, res: any) => {
    const originalUrl = req.url
    if (typeof originalUrl === 'string') {
      if (originalUrl === stripped || originalUrl === stripped + '/') {
        req.url = '/'
      } else if (originalUrl.startsWith(stripped + '/')) {
        req.url = originalUrl.slice(stripped.length) || '/'
      } else if (originalUrl.startsWith(stripped)) {
        req.url = originalUrl.slice(stripped.length) || '/'
      }
    }
    try {
      return handler(req, res)
    } finally {
      req.url = originalUrl
    }
  }) as T
}
