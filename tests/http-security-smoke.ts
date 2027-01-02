/**
 * VERIFY: shared HTTP security middleware (`src/http-security.ts`).
 *
 * Zero external dependencies — runs in plain Node + tsx (CI-safe).
 * Covers:
 *  1. `isTrustedApiRequest`: loopback hosts, bindHost, trustedHosts, untrusted
 *     Host (403), Sec-Fetch-Site: cross-site (403), Origin: null (403),
 *     cross-origin Origin (403), same-origin Origin (allowed), explicit
 *     allowedOrigins allowlist (allowed, never `*`).
 *  2. Bearer token resolution + timing-safe auth (401 missing/wrong, 200 valid)
 *     + `tokenActors` actor binding + `0600` persisted `http-token` file.
 *  3. Standalone `?token=` cookie exchange (303 redirect to clean path,
 *     `HttpOnly; SameSite=Strict` cookie, `Referrer-Policy: no-referrer`,
 *     subsequent authenticated API call using cookie).
 *  4. Mounted `dsh` `ctx.connection` (`admit` / `requestRejection`) integration
 *     and bound actor extraction.
 *  5. `Content-Type: application/json` enforcement on `POST`/`PUT`/`PATCH`/
 *     `DELETE` (415 on `text/plain`, `application/x-www-form-urlencoded`, or
 *     missing Content-Type; 200 on `application/json` and
 *     `application/json; charset=utf-8`).
 *  6. Wildcard CORS removal: `writeSecureJson` never emits
 *     `access-control-allow-origin: *`; explicit `allowedOrigins` emits exact
 *     origin + `Vary: Origin`.
 *  7. Access log safety (`withRequestLog`): bearer tokens and `?token=` query
 *     values never appear in `requests.jsonl`.
 *
 * Run: npm run test:security  (or)  npx tsx tests/http-security-smoke.ts
 * @module @hydra/dsh-fleet/tests/http-security-smoke
 */

import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  getAuthenticatedActor,
  getAuthenticatedPrincipal,
  hasJsonContentType,
  isLoopbackHostname,
  isTrustedApiRequest,
  resolveFleetAuthToken,
  withHttpSecurity,
  writeSecureJson,
  type ConnectionAdmitter,
  type HttpSecurityOptions,
} from '../src/http-security.ts'
import { requestLogPath, withRequestLog } from '../src/request-log.ts'

function assertPass(label: string, cond: boolean, detail?: string): void {
  if (!cond) {
    throw new Error(`FAIL: ${label}${detail ? ` (${detail})` : ''}`)
  }
  console.log(`  ✓ ${label}`)
}

interface TestResponse {
  status: number
  headers: Record<string, string | undefined>
  text: string
  json: unknown
}

async function rawRequest(
  port: number,
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: string; redirect?: RequestRedirect } = {},
): Promise<TestResponse> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: init.method ?? 'GET',
    headers: init.headers,
    body: init.body,
    redirect: init.redirect ?? 'manual',
  })
  const text = await response.text()
  const headers: Record<string, string | undefined> = {}
  response.headers.forEach((value, key) => { headers[key] = value })
  let json: unknown
  try { json = JSON.parse(text) } catch { json = undefined }
  return { status: response.status, headers, text, json }
}

async function startServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
): Promise<{ port: number; close(): Promise<void> }> {
  const server = createServer((req, res) => { void handler(req, res) })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = addr !== null && typeof addr === 'object' ? addr.port : 0
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

async function main(): Promise<void> {
  console.log('http-security-smoke: trust fence, auth, content-type, CORS, actor binding, log redaction')

  // ---- 1. Pure helpers: isLoopbackHostname, isTrustedApiRequest, hasJsonContentType ----
  {
    assertPass('loopback hostnames recognized',
      isLoopbackHostname('localhost')
        && isLoopbackHostname('127.0.0.1')
        && isLoopbackHostname('127.1.2.3')
        && isLoopbackHostname('::1')
        && isLoopbackHostname('[::1]')
        && !isLoopbackHostname('evil.example')
        && !isLoopbackHostname('192.168.1.5'))

    assertPass('loopback Host with no Origin/Sec-Fetch-Site is trusted',
      isTrustedApiRequest({ headers: { host: '127.0.0.1:3090' } }))

    assertPass('untrusted Host (DNS rebinding) is rejected',
      !isTrustedApiRequest({ headers: { host: 'rebind.attacker.invalid:3090' } }))

    assertPass('configured trustedHosts allows exact non-loopback authority',
      isTrustedApiRequest({ headers: { host: 'fleet.internal:3090' } }, ['fleet.internal:3090']))

    assertPass('configured bindHost allows bind IP literal',
      isTrustedApiRequest({ headers: { host: '10.0.0.5:3090' } }, [], '10.0.0.5'))

    assertPass('Sec-Fetch-Site: cross-site is rejected',
      !isTrustedApiRequest({ headers: { host: '127.0.0.1:3090', 'sec-fetch-site': 'cross-site' } }))

    assertPass('Sec-Fetch-Site: same-origin is allowed',
      isTrustedApiRequest({ headers: { host: '127.0.0.1:3090', 'sec-fetch-site': 'same-origin' } }))

    assertPass('Origin: null is rejected',
      !isTrustedApiRequest({ headers: { host: '127.0.0.1:3090', origin: 'null' } }))

    assertPass('cross-origin Origin is rejected',
      !isTrustedApiRequest({ headers: { host: '127.0.0.1:3090', origin: 'https://example.invalid' } }))

    assertPass('same-origin Origin is allowed',
      isTrustedApiRequest({ headers: { host: '127.0.0.1:3090', origin: 'http://127.0.0.1:3090' } }))

    assertPass('explicit allowedOrigins permits listed origin but ignores wildcard',
      isTrustedApiRequest(
        { headers: { host: '127.0.0.1:3090', origin: 'https://trusted.app' } },
        [],
        undefined,
        'http:',
        ['https://trusted.app', '*'],
      )
      && !isTrustedApiRequest(
        { headers: { host: '127.0.0.1:3090', origin: 'https://other.app' } },
        [],
        undefined,
        'http:',
        ['*'],
      ))

    assertPass('hasJsonContentType accepts application/json with or without charset',
      hasJsonContentType({ headers: { 'content-type': 'application/json' } })
        && hasJsonContentType({ headers: { 'content-type': 'application/json; charset=utf-8' } })
        && hasJsonContentType({ headers: { 'content-type': 'APPLICATION/JSON' } }))

    assertPass('hasJsonContentType rejects text/plain, form-urlencoded, and missing header',
      !hasJsonContentType({ headers: { 'content-type': 'text/plain' } })
        && !hasJsonContentType({ headers: { 'content-type': 'application/x-www-form-urlencoded' } })
        && !hasJsonContentType({ headers: {} }))
  }

  // ---- 2. Token persistence (0600) ----
  {
    const dir = mkdtempSync(join(tmpdir(), 'http-sec-token-'))
    const prevEnv = process.env.FLEET_HTTP_TOKEN
    delete process.env.FLEET_HTTP_TOKEN
    try {
      const first = resolveFleetAuthToken({ storeDir: dir })
      const second = resolveFleetAuthToken({ storeDir: dir })
      assertPass('resolveFleetAuthToken persists a stable random token',
        first.token.length >= 32 && first.token === second.token && first.tokenPath === join(dir, 'http-token'))
      const mode = statSync(first.tokenPath!).mode & 0o777
      assertPass('persisted http-token file has mode 0600', mode === 0o600, `mode=0${mode.toString(8)}`)
    } finally {
      if (prevEnv !== undefined) process.env.FLEET_HTTP_TOKEN = prevEnv
      rmSync(dir, { recursive: true, force: true })
    }
  }

  // ---- 3. Full HTTP middleware: auth, 401/403/415, actor binding, CORS, cookies, logging ----
  {
    const storeDir = mkdtempSync(join(tmpdir(), 'http-sec-srv-'))
    const primaryToken = 'primary-secret-token-for-test-only'
    const agentToken = 'agent-alpha-secret-token-for-test'
    const baseSec: HttpSecurityOptions = {
      authToken: primaryToken,
      authActor: 'owner-admin',
      tokenActors: { [agentToken]: 'agent-alpha' },
      storeDir,
      allowedOrigins: ['https://allowed.local'],
    }

    const indexHandler = withRequestLog('test-sec', storeDir, withHttpSecurity({
      ...baseSec,
      requireAuth: false,
      requireJsonOnWrite: false,
      allowTokenCookieExchange: true,
    }, (_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end('<html>ok</html>')
    }))

    const healthHandler = withRequestLog('test-sec', storeDir, withHttpSecurity({
      ...baseSec,
      requireAuth: false,
      requireJsonOnWrite: false,
    }, (req, res) => {
      writeSecureJson(res, 200, { ok: true }, req)
    }))

    const apiHandler = withRequestLog('test-sec', storeDir, withHttpSecurity({
      ...baseSec,
      requireAuth: true,
      requireJsonOnWrite: true,
    }, (req, res) => {
      const principal = getAuthenticatedPrincipal(req)
      const actor = getAuthenticatedActor(req)
      writeSecureJson(res, 200, { ok: true, actor, method: principal?.method }, req)
    }))

    const srv = await startServer((req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
      if (pathname === '/health') return healthHandler(req, res)
      if (pathname.startsWith('/api')) return apiHandler(req, res)
      return indexHandler(req, res)
    })

    try {
      // Unauthenticated API -> 401, no wildcard CORS
      const unauth = await rawRequest(srv.port, '/api/ping')
      assertPass('unauthenticated GET /api/ping -> 401 without wildcard CORS',
        unauth.status === 401 && unauth.headers['access-control-allow-origin'] !== '*',
        `status=${unauth.status} acao=${unauth.headers['access-control-allow-origin']}`)

      // Wrong bearer token -> 401
      const wrong = await rawRequest(srv.port, '/api/ping', {
        headers: { authorization: 'Bearer wrong-token' },
      })
      assertPass('wrong bearer token -> 401', wrong.status === 401)

      // Valid bearer token -> 200 + bound actor
      const okOwner = await rawRequest(srv.port, '/api/ping', {
        headers: { authorization: `Bearer ${primaryToken}` },
      })
      assertPass('valid bearer token -> 200 with bound owner actor',
        okOwner.status === 200
          && (okOwner.json as { actor?: string; method?: string })?.actor === 'owner-admin'
          && (okOwner.json as { method?: string })?.method === 'bearer'
          && okOwner.headers['access-control-allow-origin'] === undefined,
        JSON.stringify(okOwner.json))

      // Per-agent token -> bound agent actor
      const okAgent = await rawRequest(srv.port, '/api/ping', {
        headers: { authorization: `Bearer ${agentToken}` },
      })
      assertPass('tokenActors binds per-token actor identity',
        okAgent.status === 200 && (okAgent.json as { actor?: string })?.actor === 'agent-alpha',
        JSON.stringify(okAgent.json))

      // Cross-origin POST with text/plain -> 403 (trust fence runs before body)
      const csrfProbe = await rawRequest(srv.port, '/api/mutate', {
        method: 'POST',
        headers: {
          origin: 'https://example.invalid',
          'sec-fetch-site': 'cross-site',
          'content-type': 'text/plain',
        },
        body: '{"name":"x"}',
      })
      assertPass('cross-origin text/plain POST -> 403 without wildcard CORS',
        csrfProbe.status === 403 && csrfProbe.headers['access-control-allow-origin'] !== '*',
        `status=${csrfProbe.status} acao=${csrfProbe.headers['access-control-allow-origin']}`)

      // Authenticated POST/PUT/PATCH/DELETE with non-JSON Content-Type -> 415
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        const resPlain = await rawRequest(srv.port, '/api/mutate', {
          method,
          headers: {
            authorization: `Bearer ${primaryToken}`,
            'content-type': 'text/plain',
          },
          body: 'hello',
        })
        assertPass(`authenticated ${method} with text/plain -> 415`,
          resPlain.status === 415 && resPlain.headers['access-control-allow-origin'] !== '*',
          `status=${resPlain.status}`)

        const resJson = await rawRequest(srv.port, '/api/mutate', {
          method,
          headers: {
            authorization: `Bearer ${primaryToken}`,
            'content-type': 'application/json; charset=utf-8',
          },
          body: '{}',
        })
        assertPass(`authenticated ${method} with application/json -> 200`,
          resJson.status === 200, `status=${resJson.status}`)
      }

      // Unauthenticated /health from localhost -> 200; cross-site /health -> 403
      const healthOk = await rawRequest(srv.port, '/health')
      assertPass('local unauthenticated GET /health -> 200 without wildcard CORS',
        healthOk.status === 200 && healthOk.headers['access-control-allow-origin'] === undefined)

      const healthCross = await rawRequest(srv.port, '/health', {
        headers: { origin: 'https://example.invalid', 'sec-fetch-site': 'cross-site' },
      })
      assertPass('cross-site GET /health -> 403', healthCross.status === 403)

      // Explicit allowedOrigins emits exact origin + Vary: Origin (never *)
      const corsOk = await rawRequest(srv.port, '/api/ping', {
        headers: {
          authorization: `Bearer ${primaryToken}`,
          origin: 'https://allowed.local',
        },
      })
      assertPass('explicit allowedOrigins emits exact origin and Vary: Origin',
        corsOk.status === 200
          && corsOk.headers['access-control-allow-origin'] === 'https://allowed.local'
          && corsOk.headers['vary'] === 'Origin',
        JSON.stringify(corsOk.headers))

      // Standalone ?token= cookie exchange -> 303 + HttpOnly SameSite=Strict cookie
      const exchange = await rawRequest(srv.port, `/?token=${encodeURIComponent(primaryToken)}`)
      const setCookie = exchange.headers['set-cookie'] ?? ''
      assertPass('GET /?token=<valid> -> 303 redirect to clean path with HttpOnly SameSite=Strict cookie',
        exchange.status === 303
          && exchange.headers['location'] === '/'
          && exchange.headers['referrer-policy'] === 'no-referrer'
          && setCookie.includes('fleet-auth=')
          && setCookie.includes('HttpOnly')
          && setCookie.includes('SameSite=Strict'),
        `status=${exchange.status} loc=${exchange.headers['location']} cookie=${setCookie}`)

      const cookiePair = setCookie.split(';')[0]!
      const cookieApi = await rawRequest(srv.port, '/api/ping', {
        headers: { cookie: cookiePair },
      })
      assertPass('signed standalone cookie authenticates subsequent /api request',
        cookieApi.status === 200
          && (cookieApi.json as { actor?: string; method?: string })?.method === 'session-cookie'
          && (cookieApi.json as { actor?: string })?.actor === 'owner-admin',
        JSON.stringify(cookieApi.json))

      // Tampered cookie -> 401
      const badCookie = await rawRequest(srv.port, '/api/ping', {
        headers: { cookie: `${cookiePair}tampered` },
      })
      assertPass('tampered standalone cookie -> 401', badCookie.status === 401)

      // Access log must not contain any plaintext bearer or query token
      const logContent = readFileSync(requestLogPath(storeDir, 'test-sec'), 'utf8')
      assertPass('requests.jsonl contains no plaintext tokens',
        logContent.length > 0 && !logContent.includes(primaryToken) && !logContent.includes(agentToken),
        'found leaked token in requests.jsonl')
    } finally {
      await srv.close()
      rmSync(storeDir, { recursive: true, force: true })
    }
  }

  // ---- 4. Mounted dsh ctx.connection admission ----
  {
    const fakeConnection: ConnectionAdmitter = {
      admit(request) {
        const cookie = String(request.headers.cookie ?? '')
        if (cookie.includes('dsh-auth-ok=1')) {
          return { peer: { principal: { kind: 'browser-owner', id: 'dsh-alice' } } }
        }
        return { rejection: 401 }
      },
    }
    const handler = withHttpSecurity({
      requireAuth: true,
      requireJsonOnWrite: true,
      authToken: 'unused-fallback-token',
      connection: fakeConnection,
    }, (req, res) => {
      writeSecureJson(res, 200, {
        actor: getAuthenticatedActor(req),
        method: getAuthenticatedPrincipal(req)?.method,
      }, req)
    })

    const srv = await startServer(handler)
    try {
      const denied = await rawRequest(srv.port, '/api/check')
      assertPass('mounted dsh connection rejects unauthenticated request with 401', denied.status === 401)

      const admitted = await rawRequest(srv.port, '/api/check', {
        headers: { cookie: 'dsh-auth-ok=1' },
      })
      assertPass('mounted dsh connection admits valid session cookie and binds principal id',
        admitted.status === 200
          && (admitted.json as { actor?: string; method?: string })?.actor === 'dsh-alice'
          && (admitted.json as { method?: string })?.method === 'dsh-connection',
        JSON.stringify(admitted.json))
    } finally {
      await srv.close()
    }
  }

  console.log('http-security-smoke: ALL PASS')
}

void main().catch((error: unknown) => {
  console.error(`http-security-smoke: FAILED — ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
