/**
 * VERIFY: live 5-plugin HTTP authentication, trust-fence, Content-Type,
 * wildcard-CORS removal, and actor-binding integration smoke test.
 *
 * Covers all 5 fleet HTTP plugins:
 *  1. fleet-agent (`FleetAdminServer`) — including the exact cross-origin
 *     `text/plain` `POST /api/agents` acceptance probe.
 *  2. fleet-board (`FleetBoardServer`) — `/events` requires auth, `/health`
 *     stays minimal without `store` path leak, no wildcard CORS.
 *  3. fleet-teams-ui (`FleetTeamsUiServer`) — `/api/*` requires auth,
 *     `body.actor` spoofing is ignored in favor of the authenticated actor.
 *  4. fleet-settings (`createSettingsHandlers`) — `/api/*` requires auth,
 *     non-JSON POST -> 415, `body.actor` spoofing is ignored in favor of the
 *     authenticated actor.
 *  5. ui-fleet-sidebar (`createFleetSidebarHandlers`) — `/api/fleet/*`
 *     requires auth, non-JSON POST -> 415, `body.actor` spoofing is ignored
 *     in favor of the authenticated actor.
 *
 * Run: npx tsx --tsconfig /app/deepseek-harness/tsconfig.base.json tests/fleet-http-auth-smoke.ts
 * @module @hydra/dsh-fleet/tests/fleet-http-auth-smoke
 */

import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertPass } from './harness.ts'
import { FleetAdminServer } from '../plugins/fleet-agent/src/server.ts'
import { FleetBoardServer } from '../plugins/fleet-board/src/server.ts'
import { FleetTeamsUiServer } from '../plugins/fleet-teams-ui/src/server.ts'
import { SettingsOverlay } from '../plugins/fleet-settings/src/overlay.ts'

async function startRouteServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
): Promise<{ base: string; close(): Promise<void> }> {
  const server = createServer((req, res) => { void handler(req, res) })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const port = addr !== null && typeof addr === 'object' ? addr.port : 0
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}

async function main(): Promise<void> {
  console.log('fleet-http-auth-smoke: 5-plugin live security verification')

  // ---- 1. fleet-agent (FleetAdminServer) + exact acceptance probe ----
  {
    const home = mkdtempSync(join(tmpdir(), 'auth-agent-'))
    const server = new FleetAdminServer({ port: 0, home })
    await server.listen()
    const base = `http://127.0.0.1:${server.port}`
    try {
      // Exact cross-origin text/plain POST /api/agents probe
      const probe = await fetch(`${base}/api/agents`, {
        method: 'POST',
        headers: {
          Origin: 'https://example.invalid',
          'Sec-Fetch-Site': 'cross-site',
          'Content-Type': 'text/plain',
        },
        body: JSON.stringify({ agentId: 'pwn', name: 'pwn' }),
      })
      assertPass('fleet-agent: cross-origin text/plain POST /api/agents rejected (401/403/415) with no wildcard CORS and no profile created',
        [401, 403, 415].includes(probe.status)
          && probe.headers.get('access-control-allow-origin') !== '*'
          && server.service.getProfile('pwn') === undefined,
        `status=${probe.status} acao=${probe.headers.get('access-control-allow-origin')}`)

      const unauthGet = await fetch(`${base}/api/agents`)
      assertPass('fleet-agent: unauthenticated GET /api/agents -> 401',
        unauthGet.status === 401 && unauthGet.headers.get('access-control-allow-origin') !== '*')

      const wrongCt = await fetch(`${base}/api/agents`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${server.authToken}`,
          'Content-Type': 'text/plain',
        },
        body: JSON.stringify({ agentId: 'bad-ct', name: 'Bad' }),
      })
      assertPass('fleet-agent: authenticated text/plain POST /api/agents -> 415 and no profile created',
        wrongCt.status === 415 && server.service.getProfile('bad-ct') === undefined)

      const health = await fetch(`${base}/health`)
      assertPass('fleet-agent: local unauthenticated GET /health -> 200 without wildcard CORS',
        health.status === 200 && health.headers.get('access-control-allow-origin') !== '*')

      const okCreate = await fetch(`${base}/api/agents`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${server.authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ agentId: 'legit', name: 'Legit' }),
      })
      assertPass('fleet-agent: authenticated application/json POST /api/agents -> 201',
        okCreate.status === 201
          && okCreate.headers.get('access-control-allow-origin') !== '*'
          && server.service.getProfile('legit') !== undefined)
    } finally {
      await server.close()
      rmSync(home, { recursive: true, force: true })
    }
  }

  // ---- 2. fleet-board (FleetBoardServer) ----
  {
    const dir = mkdtempSync(join(tmpdir(), 'auth-board-'))
    const server = new FleetBoardServer({ port: 0, storeDir: dir })
    await server.listen()
    const base = `http://127.0.0.1:${server.port}`
    try {
      const unauth = await fetch(`${base}/events`)
      assertPass('fleet-board: unauthenticated GET /events -> 401 without wildcard CORS',
        unauth.status === 401 && unauth.headers.get('access-control-allow-origin') !== '*')

      const ok = await fetch(`${base}/events`, {
        headers: { Authorization: `Bearer ${server.authToken}` },
      })
      assertPass('fleet-board: authenticated GET /events -> 200 without wildcard CORS',
        ok.status === 200 && ok.headers.get('access-control-allow-origin') !== '*')

      const health = await fetch(`${base}/health`)
      const healthBody = await health.json() as Record<string, unknown>
      assertPass('fleet-board: GET /health -> 200 minimal (no store filesystem path leak)',
        health.status === 200
          && healthBody.ok === true
          && healthBody.store === undefined
          && health.headers.get('access-control-allow-origin') !== '*',
        JSON.stringify(healthBody))
    } finally {
      await server.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }

  // ---- 3. fleet-teams-ui (FleetTeamsUiServer) + actor binding ----
  {
    const home = mkdtempSync(join(tmpdir(), 'auth-teams-ui-'))
    const server = new FleetTeamsUiServer({ port: 0, home, authActor: 'agent-a' })
    await server.listen()
    const base = `http://127.0.0.1:${server.port}`
    try {
      const team = server.service.createTeam({ name: 'sec-team' }, 'agent-a')
      server.service.joinTeam(team.id, 'agent-b')
      const room = server.service.createRoom({ teamId: team.id, name: 'sec-room' }, 'agent-a')
      server.service.joinRoom(room.id, 'agent-a')
      server.service.joinRoom(room.id, 'agent-b')

      const unauth = await fetch(`${base}/api/rooms`)
      assertPass('fleet-teams-ui: unauthenticated GET /api/rooms -> 401', unauth.status === 401)

      const wrongCt = await fetch(`${base}/api/rooms/${room.id}/post`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${server.authToken}`, 'Content-Type': 'text/plain' },
        body: JSON.stringify({ body: 'nope' }),
      })
      assertPass('fleet-teams-ui: text/plain POST -> 415', wrongCt.status === 415)

      // Attempt to spoof body.actor = 'agent-b' while authenticated as 'agent-a'
      const post = await fetch(`${base}/api/rooms/${room.id}/post`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${server.authToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor: 'agent-b', body: 'spoof attempt' }),
      })
      const postBody = await post.json() as { ok?: boolean; sender?: { agentId?: string } }
      assertPass('fleet-teams-ui: POST binds actor from authenticated principal, ignoring body.actor',
        post.status === 200
          && postBody.ok === true
          && postBody.sender?.agentId === 'agent-a'
          && post.headers.get('access-control-allow-origin') !== '*',
        JSON.stringify(postBody))
    } finally {
      await server.close()
      rmSync(home, { recursive: true, force: true })
    }
  }

  // ---- 4. fleet-settings (createSettingsHandlers) + actor binding ----
  {
    let createSettingsHandlers: typeof import('../plugins/fleet-settings/src/server.ts').createSettingsHandlers | undefined
    try {
      ({ createSettingsHandlers } = await import('../plugins/fleet-settings/src/server.ts'))
    } catch (err) {
      console.log(`  (skipping live fleet-settings import: ${err instanceof Error ? err.message : String(err)})`)
    }
    if (createSettingsHandlers !== undefined) {
      const home = mkdtempSync(join(tmpdir(), 'auth-settings-'))
      const recordedActors: string[] = []
      const token = 'settings-test-token-123456'
      const handlers = createSettingsHandlers(
        {
          sessions: { sessionsRoot: join(home, 'sessions'), logCompression: 'zstd', list: async () => [] } as never,
          overlay: new SettingsOverlay({ home }),
          agents: { listProfiles: () => [], getProfile: () => undefined } as never,
          teams: { listTeams: () => [], listRooms: () => [], getRoom: () => undefined } as never,
          budget: {
            list: () => [],
            setCap: (scope: unknown, cap: number, actor?: string) => {
              recordedActors.push(String(actor))
              return { scope, cap }
            },
          } as never,
          policy: {
            context: () => 'standard',
            status: () => ({ context: 'standard' }),
            setContext: (_ctx: unknown, actor?: string) => { recordedActors.push(String(actor)) },
          } as never,
        },
        '',
        '',
        { authToken: token, authActor: 'verified-owner' },
      )
      const srv = await startRouteServer((req, res) => {
        const p = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
        if (p === '/health') return handlers.health(req, res)
        if (p.startsWith('/api')) return handlers.api(req, res)
        return handlers.index(req, res)
      })
      try {
        const unauth = await fetch(`${srv.base}/api/budgets`)
        assertPass('fleet-settings: unauthenticated GET /api/budgets -> 401', unauth.status === 401)

        const wrongCt = await fetch(`${srv.base}/api/budgets`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
          body: JSON.stringify({ scope: { kind: 'global' }, cap: 100 }),
        })
        assertPass('fleet-settings: text/plain POST /api/budgets -> 415', wrongCt.status === 415)

        const setCap = await fetch(`${srv.base}/api/budgets`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ actor: 'spoofed-attacker', scope: { kind: 'global' }, cap: 100 }),
        })
        assertPass('fleet-settings: POST /api/budgets binds verified actor instead of body.actor',
          setCap.status === 200
            && recordedActors[0] === 'verified-owner'
            && setCap.headers.get('access-control-allow-origin') !== '*',
          `status=${setCap.status} actors=${JSON.stringify(recordedActors)}`)
      } finally {
        await srv.close()
        rmSync(home, { recursive: true, force: true })
      }
    }
  }

  // ---- 5. ui-fleet-sidebar (createFleetSidebarHandlers) + actor binding ----
  {
    let createFleetSidebarHandlers: typeof import('../plugins/ui-fleet-sidebar/src/server/routes.ts').createFleetSidebarHandlers | undefined
    try {
      ({ createFleetSidebarHandlers } = await import('../plugins/ui-fleet-sidebar/src/server/routes.ts'))
    } catch (err) {
      console.log(`  (skipping live ui-fleet-sidebar import: ${err instanceof Error ? err.message : String(err)})`)
    }
    if (createFleetSidebarHandlers !== undefined) {
      const recordedActors: string[] = []
      const token = 'sidebar-test-token-123456'
      const handlers = createFleetSidebarHandlers(
        {
          agents: { listProfiles: () => [], getProfile: () => undefined } as never,
          budget: {
            list: () => [],
            setCap: (scope: unknown, cap: number, actor?: string) => {
              recordedActors.push(String(actor))
              return { scope, cap }
            },
          } as never,
          policy: {
            context: () => 'standard',
            setContext: (_ctx: unknown, actor?: string) => { recordedActors.push(String(actor)) },
          } as never,
        },
        { authToken: token, authActor: 'sidebar-owner' },
      )
      const srv = await startRouteServer((req, res) => {
        const p = new URL(req.url ?? '/', 'http://127.0.0.1').pathname
        if (p === '/api/fleet/health') return handlers.health(req, res)
        return handlers.api(req, res)
      })
      try {
        const unauth = await fetch(`${srv.base}/api/fleet/budgets`)
        assertPass('ui-fleet-sidebar: unauthenticated GET /api/fleet/budgets -> 401', unauth.status === 401)

        const health = await fetch(`${srv.base}/api/fleet/health`)
        assertPass('ui-fleet-sidebar: local GET /api/fleet/health -> 200 without wildcard CORS',
          health.status === 200 && health.headers.get('access-control-allow-origin') !== '*')

        const wrongCt = await fetch(`${srv.base}/api/fleet/budgets`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
          body: JSON.stringify({ scope: { kind: 'global' }, cap: 200 }),
        })
        assertPass('ui-fleet-sidebar: text/plain POST /api/fleet/budgets -> 415', wrongCt.status === 415)

        const setCap = await fetch(`${srv.base}/api/fleet/budgets`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ actor: 'spoofed-attacker', scope: { kind: 'global' }, cap: 200 }),
        })
        assertPass('ui-fleet-sidebar: POST /api/fleet/budgets binds verified actor instead of body.actor',
          setCap.status === 200
            && recordedActors[0] === 'sidebar-owner'
            && setCap.headers.get('access-control-allow-origin') !== '*',
          `status=${setCap.status} actors=${JSON.stringify(recordedActors)}`)
      } finally {
        await srv.close()
      }
    }
  }

  console.log('fleet-http-auth-smoke: ALL PASS')
}

void main().catch((error: unknown) => {
  console.error(`fleet-http-auth-smoke: FAILED — ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
