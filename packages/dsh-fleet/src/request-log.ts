/**
 * Request log middleware for fleet server routes.
 * @module @hydra/dsh-fleet/src/request-log
 */

export interface RequestLogTarget {
  svc?: unknown
  storeDir?: string
}

/**
 * Wraps an Express-like handler with request logging.
 */
export function withRequestLog(
  svc: unknown,
  storeDir: string | undefined,
  handler: (req: any, res: any, next: any) => void,
) {
  return (req: any, res: any, next: any) => {
    const start = Date.now()
    const method = req.method ?? 'GET'
    const url = req.url ?? req.path ?? '/'
    const originalEnd = res.end
    res.end = function (...args: any[]) {
      const ms = Date.now() - start
      const status = res.statusCode ?? 0
      console.log(`[fleet] ${method} ${url} ${status} ${ms}ms`)
      return originalEnd.apply(this, args)
    }
    handler(req, res, next)
  }
}
