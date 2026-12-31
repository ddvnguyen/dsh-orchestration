/**
 * Shared HTTP transport and request-body validation helpers for the fleet
 * plugin family (fleet-settings, ui-fleet-sidebar, fleet-teams-ui,
 * fleet-agent, fleet-board).
 *
 * Dependency-free by design (node:http types only, matching
 * `src/family-mount.ts` and `src/request-log.ts`). Validators are
 * parameterized by caller error prefix and allowed options so every plugin
 * preserves its exact error contract while sharing one implementation.
 * @module @hydra/dsh-fleet/http-helpers
 */

import type { IncomingMessage, ServerResponse } from 'node:http'

/** Default maximum JSON request body size (1 MB). */
export const DEFAULT_MAX_JSON_BODY_BYTES = 1_000_000

/** Structural budget scope accepted by fleet-budget endpoints. */
export type BudgetScope =
  | { readonly kind: 'global' }
  | { readonly kind: 'agent'; readonly agentId: string }
  | { readonly kind: 'task-kind'; readonly taskKind: string }

/** Options for {@link requireString}. */
export interface RequireStringOptions {
  /** Caller error prefix (e.g. `'fleet-settings'`, `'fleet-sidebar'`). */
  prefix: string
  /** Trim surrounding whitespace and reject whitespace-only strings. Default `false`. */
  trim?: boolean
}

/** Options for {@link parseBudgetScope}. */
export interface ParseBudgetScopeOptions {
  /** Caller error prefix (e.g. `'fleet-settings'`, `'fleet-sidebar'`). */
  prefix: string
  /** Whether `{ kind: 'task-kind', taskKind }` is accepted. Default `false`. */
  allowTaskKind?: boolean
}

/** Write a JSON response with no-store caching and permissive CORS header. */
export function writeJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  })
  res.end(JSON.stringify(body))
}

/** Respond with 405 Method Not Allowed in the standard fleet JSON envelope. */
export function methodNotAllowed(res: ServerResponse, method: string | undefined): void {
  writeJson(res, 405, { ok: false, error: `method not allowed: ${method ?? ''}` })
}

/**
 * Read and parse a small JSON object request body.
 * Returns `undefined` when the body is empty or parses to a non-object value
 * (primitive, `null`, or array). Rejects if the body exceeds `maxBytes` or
 * contains invalid JSON.
 */
export function readJsonBody(
  req: IncomingMessage,
  maxBytes = DEFAULT_MAX_JSON_BODY_BYTES,
): Promise<Record<string, unknown> | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let aborted = false
    req.on('data', (chunk: Buffer) => {
      if (aborted) return
      size += chunk.length
      if (size > maxBytes) {
        aborted = true
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (aborted) return
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (raw.length === 0) {
        resolve(undefined)
        return
      }
      try {
        const parsed: unknown = JSON.parse(raw)
        resolve(
          parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : undefined,
        )
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
    req.on('error', (error) => {
      if (aborted) return
      aborted = true
      reject(error)
    })
  })
}

/** Require a non-empty string field on a parsed JSON body. */
export function requireString(
  body: Record<string, unknown> | undefined,
  key: string,
  prefixOrOptions: string | RequireStringOptions,
): string {
  const prefix = typeof prefixOrOptions === 'string' ? prefixOrOptions : prefixOrOptions.prefix
  const trim = typeof prefixOrOptions === 'string' ? false : (prefixOrOptions.trim ?? false)
  const raw = body?.[key]
  if (typeof raw !== 'string') {
    throw new Error(`${prefix}: a non-empty "${key}" is required`)
  }
  const value = trim ? raw.trim() : raw
  if (value.length === 0) {
    throw new Error(`${prefix}: a non-empty "${key}" is required`)
  }
  return value
}

/** Require a finite positive number field on a parsed JSON body. */
export function requirePositiveNumber(
  body: Record<string, unknown> | undefined,
  key: string,
  prefix: string,
): number {
  const value = body?.[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`${prefix}: a positive number "${key}" is required`)
  }
  return value
}

/**
 * Parse a budget scope from a set-budget request body.
 * Defaults to `{ kind: 'global' }` when `body?.scope` is omitted.
 */
export function parseBudgetScope(
  body: Record<string, unknown> | undefined,
  options: ParseBudgetScopeOptions,
): BudgetScope {
  const { prefix, allowTaskKind = false } = options
  if (body?.scope === undefined) return { kind: 'global' }
  if (typeof body.scope !== 'object' || body.scope === null) {
    throw new Error(`${prefix}: budget scope must be an object`)
  }
  const scope = body.scope as Record<string, unknown>
  if (scope.kind === 'global') return { kind: 'global' }
  if (scope.kind === 'agent') {
    const agentId = scope.agentId
    if (typeof agentId !== 'string' || agentId.length === 0) {
      throw new Error(`${prefix}: an agent budget scope requires a non-empty "agentId"`)
    }
    return { kind: 'agent', agentId }
  }
  if (allowTaskKind && scope.kind === 'task-kind') {
    const taskKind = scope.taskKind
    if (typeof taskKind !== 'string' || taskKind.length === 0) {
      throw new Error(`${prefix}: a task-kind budget scope requires a non-empty "taskKind"`)
    }
    return { kind: 'task-kind', taskKind }
  }
  throw new Error(
    allowTaskKind
      ? `${prefix}: unknown budget scope kind "${String(scope.kind)}"`
      : `${prefix}: unsupported budget scope (global or agent supported)`,
  )
}
