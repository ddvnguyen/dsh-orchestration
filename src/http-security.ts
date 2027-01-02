/**
 * Shared HTTP authentication, request-trust, and Content-Type security
 * middleware for the fleet plugin family (alongside `src/family-mount.ts` and
 * `src/request-log.ts`).
 *
 * Defends every standalone and `dsh` `webServer`-mounted fleet HTTP surface
 * against:
 * - Unauthenticated access (CWE-306): requires a valid bearer token,
 *   standalone HMAC-signed session cookie, or `dsh` `ctx.connection` browser
 *   session on all `/api/*` and `/events` routes (`401`).
 * - DNS rebinding and cross-site requests (CSRF, CWE-942): enforces `Host`,
 *   `Sec-Fetch-Site`, and `Origin` validation matching `deepseek-harness`
 *   `isTrustedApiRequest` (`403`).
 * - Wildcard CORS leaks: never emits `Access-Control-Allow-Origin: *`; only
 *   emits an exact origin header when an explicit `allowedOrigins` allowlist
 *   matches.
 * - Content-Type smuggling (simple cross-origin `text/plain` POSTs): requires
 *   `Content-Type: application/json` on `POST`, `PUT`, `PATCH`, and `DELETE`
 *   requests before handlers read the body (`415`).
 * - Actor spoofing: binds the authenticated principal/actor to the request
 *   via a WeakMap so mutation handlers read the verified identity instead of
 *   trusting an unverified `actor` field from the request body.
 *
 * Zero external dependencies (`node:crypto`, `node:fs`, `node:http`,
 * `node:path`).
 * @module @hydra/dsh-fleet/http-security
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { FamilyMountHandler } from './family-mount.ts'

/** Default actor identity bound to an authenticated owner session or token. */
export const DEFAULT_AUTH_ACTOR = 'owner'

/** Cookie name for standalone signed browser sessions. */
const STANDALONE_COOKIE_NAME = 'fleet-auth'
/** Default standalone cookie TTL (7 days). */
const STANDALONE_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60
/** Query parameter exchanged on standalone index GET for a session cookie. */
const TOKEN_QUERY_PARAM = 'token'
/** HTTP methods that require `Content-Type: application/json`. */
const JSON_CONTENT_TYPE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Structural subset of `deepseek-harness` `HostConnectionHandle` (`ctx.connection`). */
export interface ConnectionAdmitter {
  admit?(request: { readonly headers: IncomingMessage['headers'] }):
    | { readonly peer: { readonly principal?: { readonly kind?: string; readonly id?: string } } }
    | { readonly rejection: 401 | 403 }
  requestRejection?(request: { readonly headers: IncomingMessage['headers'] }): 401 | 403 | undefined
}

/** Verified caller identity attached to an authenticated `IncomingMessage`. */
export interface AuthenticatedPrincipal {
  /** Bound actor identity for audit/service attribution (never from body). */
  readonly actor: string
  /** Mechanism that authenticated this request. */
  readonly method: 'bearer' | 'session-cookie' | 'dsh-connection'
}

/** Options controlling request-trust, authentication, and CORS checks. */
export interface HttpSecurityOptions {
  /**
   * Require authentication (`401` if missing/invalid).
   * Default `true` for `/api/*` and `/events`; set `false` for `/health` and
   * static HTML index routes (which still enforce the Host/Origin fence).
   */
  requireAuth?: boolean
  /**
   * Require `Content-Type: application/json` on `POST`/`PUT`/`PATCH`/`DELETE`
   * requests (`415` otherwise). Default `true` when `requireAuth` is `true`.
   */
  requireJsonOnWrite?: boolean
  /**
   * When `true` (standalone HTML index routes), a `GET` carrying `?token=<valid>`
   * mints an `HttpOnly; SameSite=Strict` signed session cookie and redirects
   * (`303`) to the clean pathname without the query token.
   */
  allowTokenCookieExchange?: boolean
  /** Explicit per-install bearer token (overrides env/file lookup). */
  authToken?: string
  /** Default actor identity bound to `authToken` / standalone cookie. Default `'owner'`. */
  authActor?: string
  /**
   * Optional map of additional bearer tokens to bound actor identities
   * (e.g. `{ [agentToken]: 'agent-a' }`).
   */
  tokenActors?: Readonly<Record<string, string>>
  /** Fleet store directory holding `http-token` (e.g. `$DSH_HOME/fleet`). */
  storeDir?: string
  /** Optional `dsh` `ctx.connection` handle when mounted on `webServer`. */
  connection?: ConnectionAdmitter
  /** Non-loopback authorities accepted by the Host fence (`host` or `host:port`). */
  trustedHosts?: readonly string[]
  /** Listener bind IP literal accepted by the Host fence independently of `trustedHosts`. */
  bindHost?: string
  /** Listener protocol for default Host ports and `Secure` cookie attribute. Default `'http:'`. */
  protocol?: 'http:' | 'https:'
  /**
   * Explicit trusted origin allowlist for CORS (e.g. `['https://app.example.com']`).
   * Never supports `*`. When omitted/empty, no `Access-Control-Allow-Origin`
   * header is ever emitted.
   */
  allowedOrigins?: readonly string[]
}

/** Resolved per-install token and its durable path (when persisted). */
export interface ResolvedFleetAuthToken {
  readonly token: string
  readonly tokenPath?: string
}

const requestPrincipals = new WeakMap<IncomingMessage, AuthenticatedPrincipal>()
const requestAllowedOrigins = new WeakMap<IncomingMessage, string>()

/** Read the verified principal attached by `withHttpSecurity`, if any. */
export function getAuthenticatedPrincipal(req: IncomingMessage): AuthenticatedPrincipal | undefined {
  return requestPrincipals.get(req)
}

/** Read the verified actor identity attached by `withHttpSecurity`. */
export function getAuthenticatedActor(req: IncomingMessage, fallback = DEFAULT_AUTH_ACTOR): string {
  return requestPrincipals.get(req)?.actor ?? fallback
}

// ---------------------------------------------------------------------------
// Request-trust fence (matching deepseek-harness isTrustedApiRequest)
// ---------------------------------------------------------------------------

/**
 * Whether a normalized URL hostname names the local loopback authority.
 * Matches `deepseek-harness/packages/client/connection/src/loopback-hostname.ts`.
 */
export function isLoopbackHostname(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '[::1]' || hostname === '::1') return true
  const parts = hostname.split('.')
  return parts.length === 4
    && parts[0] === '127'
    && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)
}

function singleHeader(headers: IncomingMessage['headers'], name: string): string | undefined {
  const value = headers[name]
  return typeof value === 'string' ? value : undefined
}

function parseAuthority(authority: string, scheme: 'http:' | 'https:' = 'http:'): URL | undefined {
  try {
    return new URL(`${scheme}//${authority}`)
  } catch {
    return undefined
  }
}

function canonicalAuthority(entry: string, entryUrl: URL): string {
  const port = entryUrl.port !== ''
    ? entryUrl.port
    : new URL(`${entryUrl.protocol === 'http:' ? 'https:' : 'http:'}//${entry}`).port
  return port === '' ? entryUrl.hostname : `${entryUrl.hostname}:${port}`
}

function isTrustedAuthority(hostUrl: URL, trustedHosts: readonly string[], protocol: 'http:' | 'https:'): boolean {
  return trustedHosts.some((entry) => {
    const entryUrl = parseAuthority(entry, protocol)
    if (entryUrl === undefined) return false
    return canonicalAuthority(entry, entryUrl) === entryUrl.hostname
      ? entryUrl.hostname === hostUrl.hostname
      : entryUrl.host === hostUrl.host
  })
}

function isBindAddressAuthority(hostUrl: URL, bindHost: string | undefined): boolean {
  if (bindHost === undefined) return false
  const zoneAt = bindHost.indexOf('%')
  const address = zoneAt === -1 ? bindHost : bindHost.slice(0, zoneAt)
  const bindUrl = parseAuthority(address.includes(':') ? `[${address}]` : address)
  return bindUrl !== undefined && bindUrl.hostname === hostUrl.hostname
}

function isSameAuthorityOrigin(origin: string, host: string): boolean {
  let originUrl: URL
  try {
    originUrl = new URL(origin)
  } catch {
    return false
  }
  const scheme = originUrl.protocol === 'https:' ? 'https:'
    : originUrl.protocol === 'http:' ? 'http:'
      : undefined
  if (scheme === undefined) return false
  const hostUrl = parseAuthority(host, scheme)
  return hostUrl !== undefined && originUrl.host === hostUrl.host
}

function normalizeAllowedOrigin(origin: string): string | undefined {
  if (origin === '*' || origin === 'null') return undefined
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
    return url.origin
  } catch {
    return undefined
  }
}

function matchAllowedOrigin(origin: string | undefined, allowedOrigins: readonly string[] | undefined): string | undefined {
  if (origin === undefined || allowedOrigins === undefined || allowedOrigins.length === 0) return undefined
  const normalized = normalizeAllowedOrigin(origin)
  if (normalized === undefined) return undefined
  for (const candidate of allowedOrigins) {
    if (normalizeAllowedOrigin(candidate) === normalized) return normalized
  }
  return undefined
}

/**
 * Decide whether an incoming HTTP request passes the Host, Fetch-Metadata,
 * and Origin trust fence (matching `deepseek-harness` `isTrustedApiRequest`).
 */
export function isTrustedApiRequest(
  request: { readonly headers: IncomingMessage['headers'] },
  trustedHosts: readonly string[] = [],
  bindHost?: string,
  protocol: 'http:' | 'https:' = 'http:',
  allowedOrigins?: readonly string[],
): boolean {
  const host = singleHeader(request.headers, 'host')
  if (host === undefined) return false
  const hostUrl = parseAuthority(host, protocol)
  if (hostUrl === undefined) return false
  if (!isLoopbackHostname(hostUrl.hostname)
    && !isTrustedAuthority(hostUrl, trustedHosts, protocol)
    && !isBindAddressAuthority(hostUrl, bindHost)) {
    return false
  }

  const origin = singleHeader(request.headers, 'origin')
  const matchedAllowedOrigin = matchAllowedOrigin(origin, allowedOrigins)

  const secFetchSite = singleHeader(request.headers, 'sec-fetch-site')
  if (secFetchSite !== undefined && secFetchSite.toLowerCase() === 'cross-site' && matchedAllowedOrigin === undefined) {
    return false
  }

  if (origin === undefined) return true
  if (matchedAllowedOrigin !== undefined) return true
  return isSameAuthorityOrigin(origin, host)
}

// ---------------------------------------------------------------------------
// Per-install token resolution & timing-safe comparison
// ---------------------------------------------------------------------------

/**
 * Resolve or lazily mint the per-install fleet HTTP secret token.
 * Precedence: explicit `options.token` → `process.env.FLEET_HTTP_TOKEN` →
 * `<storeDir>/http-token` (created with mode `0600` if absent) → ephemeral
 * random token (when no `storeDir` is supplied).
 */
export function resolveFleetAuthToken(options: {
  token?: string
  storeDir?: string
} = {}): ResolvedFleetAuthToken {
  if (typeof options.token === 'string' && options.token.trim().length > 0) {
    return { token: options.token.trim() }
  }
  const envToken = process.env.FLEET_HTTP_TOKEN?.trim()
  if (envToken !== undefined && envToken.length > 0) {
    return { token: envToken }
  }
  if (options.storeDir !== undefined && options.storeDir.length > 0) {
    const tokenPath = join(options.storeDir, 'http-token')
    try {
      const existing = readFileSync(tokenPath, 'utf8').trim()
      if (existing.length > 0) return { token: existing, tokenPath }
    } catch {
      // File absent — mint a fresh per-install token below.
    }
    const generated = randomBytes(32).toString('base64url')
    mkdirSync(options.storeDir, { recursive: true })
    try {
      writeFileSync(tokenPath, `${generated}\n`, { mode: 0o600, flag: 'wx' })
      return { token: generated, tokenPath }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        const raced = readFileSync(tokenPath, 'utf8').trim()
        if (raced.length > 0) return { token: raced, tokenPath }
      }
      throw error
    }
  }
  return { token: randomBytes(32).toString('base64url') }
}

function timingSafeMatch(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

function parseBearerToken(req: IncomingMessage): string | undefined {
  const raw = singleHeader(req.headers, 'authorization')
  if (raw === undefined) return undefined
  const match = /^Bearer\s+(\S+)$/i.exec(raw.trim())
  return match?.[1]
}

// ---------------------------------------------------------------------------
// Standalone HMAC-signed session cookie (for local browser UI)
// ---------------------------------------------------------------------------

function requestAudience(req: IncomingMessage, protocol: 'http:' | 'https:'): string | undefined {
  const host = singleHeader(req.headers, 'host')
  if (host === undefined) return undefined
  const url = parseAuthority(host, protocol)
  if (url === undefined) return undefined
  return `${protocol}//${url.host}`
}

function signCookiePayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url')
}

function createSignedSessionCookie(audience: string, actor: string, secret: string, secure: boolean): string {
  const now = Date.now()
  const payload = JSON.stringify({
    v: 1,
    aud: audience,
    actor,
    iat: now,
    exp: now + STANDALONE_COOKIE_MAX_AGE_SECONDS * 1000,
  })
  const encoded = Buffer.from(payload, 'utf8').toString('base64url')
  const sig = signCookiePayload(encoded, secret)
  const parts = [
    `${STANDALONE_COOKIE_NAME}=${encoded}.${sig}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${STANDALONE_COOKIE_MAX_AGE_SECONDS}`,
  ]
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

function readCookie(req: IncomingMessage, name: string): string | undefined {
  const header = singleHeader(req.headers, 'cookie')
  if (header === undefined) return undefined
  const prefix = `${name}=`
  for (const part of header.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) return trimmed.slice(prefix.length)
  }
  return undefined
}

function verifySignedSessionCookie(
  req: IncomingMessage,
  secret: string,
  protocol: 'http:' | 'https:',
): AuthenticatedPrincipal | undefined {
  const raw = readCookie(req, STANDALONE_COOKIE_NAME)
  if (raw === undefined) return undefined
  const dot = raw.indexOf('.')
  if (dot <= 0 || dot === raw.length - 1) return undefined
  const encoded = raw.slice(0, dot)
  const sig = raw.slice(dot + 1)
  const expectedSig = signCookiePayload(encoded, secret)
  if (!timingSafeMatch(sig, expectedSig)) return undefined
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      v?: unknown
      aud?: unknown
      actor?: unknown
      exp?: unknown
    }
    const audience = requestAudience(req, protocol)
    if (parsed.v !== 1 || audience === undefined || parsed.aud !== audience) return undefined
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) return undefined
    const actor = typeof parsed.actor === 'string' && parsed.actor.length > 0 ? parsed.actor : DEFAULT_AUTH_ACTOR
    return { actor, method: 'session-cookie' }
  } catch {
    return undefined
  }
}

// ---------------------------------------------------------------------------
// Content-Type & JSON response helpers
// ---------------------------------------------------------------------------

/** Check whether a request carries `Content-Type: application/json` (parameters allowed). */
export function hasJsonContentType(req: IncomingMessage): boolean {
  const raw = singleHeader(req.headers, 'content-type')
  if (raw === undefined) return false
  const mediaType = raw.split(';', 1)[0]?.trim().toLowerCase()
  return mediaType === 'application/json'
}

/**
 * Write a JSON response with `Cache-Control: no-store` and NO wildcard CORS.
 * If an explicit `allowedOrigins` allowlist matched on `req`, emits that exact
 * origin and `Vary: Origin`.
 */
export function writeSecureJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  req?: IncomingMessage,
): void {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  }
  const allowedOrigin = req !== undefined ? requestAllowedOrigins.get(req) : undefined
  if (allowedOrigin !== undefined) {
    headers['access-control-allow-origin'] = allowedOrigin
    headers.vary = 'Origin'
  }
  res.writeHead(status, headers)
  res.end(JSON.stringify(body))
}

// ---------------------------------------------------------------------------
// Authentication helper & shared middleware wrapper
// ---------------------------------------------------------------------------

function matchTokenActor(
  candidate: string,
  primaryToken: string,
  primaryActor: string,
  tokenActors?: Readonly<Record<string, string>>,
): string | undefined {
  if (timingSafeMatch(candidate, primaryToken)) return primaryActor
  if (tokenActors !== undefined) {
    for (const [token, actor] of Object.entries(tokenActors)) {
      if (token.length > 0 && timingSafeMatch(candidate, token)) return actor
    }
  }
  return undefined
}

function authenticateRequest(
  req: IncomingMessage,
  primaryToken: string,
  primaryActor: string,
  protocol: 'http:' | 'https:',
  tokenActors?: Readonly<Record<string, string>>,
  connection?: ConnectionAdmitter,
): AuthenticatedPrincipal | undefined {
  // 1. Bearer token (CLI / programmatic callers / standalone UI with stored token).
  const bearer = parseBearerToken(req)
  if (bearer !== undefined) {
    const actor = matchTokenActor(bearer, primaryToken, primaryActor, tokenActors)
    if (actor !== undefined) return { actor, method: 'bearer' }
    return undefined
  }

  // 2. Standalone HMAC-signed session cookie.
  const cookiePrincipal = verifySignedSessionCookie(req, primaryToken, protocol)
  if (cookiePrincipal !== undefined) return cookiePrincipal

  // 3. Mounted `dsh` `webServer` browser session cookie via `ctx.connection`.
  if (connection !== undefined) {
    if (typeof connection.admit === 'function') {
      const admission = connection.admit({ headers: req.headers })
      if (!('rejection' in admission)) {
        const principal = admission.peer?.principal
        const actor = (typeof principal?.id === 'string' && principal.id.length > 0)
          ? principal.id
          : (typeof principal?.kind === 'string' && principal.kind.length > 0 ? principal.kind : primaryActor)
        return { actor, method: 'dsh-connection' }
      }
    } else if (typeof connection.requestRejection === 'function') {
      const rejection = connection.requestRejection({ headers: req.headers })
      if (rejection === undefined) return { actor: primaryActor, method: 'dsh-connection' }
    }
  }

  return undefined
}

/**
 * Wrap any `(req, res)` handler with the shared fleet HTTP security policy:
 * 1. `Host` / `Sec-Fetch-Site` / `Origin` trust fence (`403`).
 * 2. Optional CORS preflight for explicitly allowlisted origins (never `*`).
 * 3. Optional standalone `?token=` → `HttpOnly; SameSite=Strict` cookie exchange on index GET.
 * 4. Authentication check (`401`) on protected routes (`/api/*`, `/events`).
 * 5. `Content-Type: application/json` enforcement (`415`) on mutating requests.
 * 6. Authenticated principal attachment for actor binding (`getAuthenticatedActor(req)`).
 */
export function withHttpSecurity<T extends FamilyMountHandler>(
  options: HttpSecurityOptions,
  handler: T,
): T {
  const requireAuth = options.requireAuth ?? true
  const requireJsonOnWrite = options.requireJsonOnWrite ?? requireAuth
  const allowTokenCookieExchange = options.allowTokenCookieExchange ?? false
  const trustedHosts = options.trustedHosts ?? []
  const protocol = options.protocol ?? 'http:'
  const primaryActor = options.authActor ?? DEFAULT_AUTH_ACTOR
  const resolved = resolveFleetAuthToken({ token: options.authToken, storeDir: options.storeDir })

  return ((req: IncomingMessage, res: ServerResponse) => {
    // 1. Trust fence: Host, Sec-Fetch-Site, Origin.
    if (!isTrustedApiRequest(req, trustedHosts, options.bindHost, protocol, options.allowedOrigins)) {
      writeSecureJson(res, 403, { ok: false, error: 'forbidden' })
      return
    }

    const origin = singleHeader(req.headers, 'origin')
    const matchedOrigin = matchAllowedOrigin(origin, options.allowedOrigins)
    if (matchedOrigin !== undefined) {
      requestAllowedOrigins.set(req, matchedOrigin)
    }

    // 2. Explicit CORS preflight only for explicitly allowlisted origins.
    if (req.method === 'OPTIONS' && matchedOrigin !== undefined) {
      res.writeHead(204, {
        'access-control-allow-origin': matchedOrigin,
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'access-control-allow-headers': 'Authorization, Content-Type',
        'cache-control': 'no-store',
        vary: 'Origin',
      })
      res.end()
      return
    }

    // 3. Standalone index `?token=` → HttpOnly SameSite=Strict cookie exchange.
    if (allowTokenCookieExchange && req.method === 'GET') {
      const url = new URL(req.url ?? '/', 'http://dsh.invalid')
      const tokens = url.searchParams.getAll(TOKEN_QUERY_PARAM)
      if (tokens.length > 0) {
        const audience = requestAudience(req, protocol)
        const matchedActor = tokens.length === 1 && audience !== undefined
          ? matchTokenActor(tokens[0]!, resolved.token, primaryActor, options.tokenActors)
          : undefined
        if (matchedActor !== undefined && audience !== undefined) {
          url.searchParams.delete(TOKEN_QUERY_PARAM)
          const cleanLocation = `${url.pathname}${url.search}`
          res.writeHead(303, {
            'cache-control': 'no-store',
            location: cleanLocation,
            'referrer-policy': 'no-referrer',
            'set-cookie': createSignedSessionCookie(audience, matchedActor, resolved.token, protocol === 'https:'),
          })
          res.end()
          return
        }
        writeSecureJson(res, 401, { ok: false, error: 'unauthorized' }, req)
        return
      }
    }

    // 4. Authentication gate.
    if (requireAuth) {
      const principal = authenticateRequest(
        req,
        resolved.token,
        primaryActor,
        protocol,
        options.tokenActors,
        options.connection,
      )
      if (principal === undefined) {
        writeSecureJson(res, 401, { ok: false, error: 'unauthorized' }, req)
        return
      }
      requestPrincipals.set(req, principal)
    }

    // 5. Strict Content-Type: application/json on mutating requests.
    const method = (req.method ?? '').toUpperCase()
    if (requireJsonOnWrite && JSON_CONTENT_TYPE_METHODS.has(method) && !hasJsonContentType(req)) {
      writeSecureJson(res, 415, { ok: false, error: 'Content-Type must be application/json' }, req)
      return
    }

    return handler(req, res)
  }) as T
}
