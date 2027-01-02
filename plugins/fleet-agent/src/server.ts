/**
 * fleet-agent admin HTTP surface (issue #26, orchestration-v3 §4.3 fleet-admin):
 * the buzz app-UI management page for agent profiles + the REST-ish API that
 * backs it. Routes are built as plain `(req, res)` handlers so the SAME
 * handlers serve both dsh's plugin-accessible webServer (via
 * `ctx.webServer.register(...)` — see src/index.ts and the research note in
 * orchestration/state/fleet-board-26.md) and the standalone `fleet-agent-admin`
 * bin (a minimal node:http server on port 3091 for headless/no-dsh use).
 *
 * Edits go through the FleetAgentService (updateProfile / register / disable /
 * enable), which persists runtime overrides in
 * `$DSH_HOME/fleet/agent/profiles.json`. Keys are never touched by admin.
 *
 * Routes:
 * ```
 * GET  /                → the admin page (HTML)
 * GET  /health          → liveness + store path + profile count
 * GET  /api/agents      → all profiles (JSON)
 * POST /api/agents      → create a profile (register)
 * POST /api/agents/:id            → update config (updateProfile)
 * POST /api/agents/:id/disable    → disable
 * POST /api/agents/:id/enable     → enable
 * ```
 * @module @hydra/dsh-fleet-agent/server
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { methodNotAllowed, readJsonBody, writeJson } from '../../../src/http-helpers.ts'
import { withRequestLog, type RequestLogTarget } from '../../../src/request-log.ts'
import { StandaloneHttpServer } from '../../../src/standalone-server.ts'
import { toAgentView, type AgentView } from '../../../src/view-mappers.ts'
import { FLEET_ADMIN_PAGE_HTML } from './page.ts'
import { FleetAgentService, type FleetAgentProfile } from './service.ts'

/** The agent-config surface the admin page edits (public fields only). */
export type FleetAdminAgentView = AgentView

/** The routes the admin surface serves (any HTTP carrier can mount them). */
export interface FleetAdminHandlers {
  /** GET / (or /admin) — the standalone admin page. */
  index(req: IncomingMessage, res: ServerResponse): void | Promise<void>
  /** GET /health — liveness + store stats. */
  health(req: IncomingMessage, res: ServerResponse): void | Promise<void>
  /** /api/agents* — the profile list + create/update/disable/enable API. */
  api(req: IncomingMessage, res: ServerResponse): void | Promise<void>
}

/** A parsed agent-id sub-route under /api/agents. */
interface AgentRoute {
  agentId: string
  op: 'update' | 'disable' | 'enable'
}

/** Parse `/api/agents` and `/api/agents/:id[/disable|/enable]` paths. */
function parseAgentApiPath(pathname: string): { list: true } | { list: false; route: AgentRoute } | undefined {
  if (pathname === '/api/agents' || pathname === '/api/agents/') return { list: true }
  const match = /^\/api\/agents\/([^/]+)(?:\/(disable|enable))?$/.exec(pathname)
  if (match === null) return undefined
  const agentId = decodeURIComponent(match[1] ?? '')
  const op = (match[2] ?? 'update') as AgentRoute['op']
  return { list: false, route: { agentId, op } }
}

/** Build the shared route handlers over one service. When `log` is given,
 * every request is captured in the fleet access log (`<storeDir>/logs/fleet-agent.requests.jsonl`). */
export function createAdminHandlers(
  agent: FleetAgentService,
  pageHtml = FLEET_ADMIN_PAGE_HTML,
  log?: RequestLogTarget,
): FleetAdminHandlers {
  const wrap = <T extends (req: IncomingMessage, res: ServerResponse) => void | Promise<void>>(handler: T): T =>
    log === undefined ? handler : withRequestLog(log.svc, log.storeDir, handler)
  return {
    index: wrap((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
      res.end(pageHtml)
    }),
    health: wrap((_req, res) => {
      writeJson(res, 200, {
        ok: true,
        service: 'fleet-agent-admin',
        profiles: agent.listProfiles().length,
      })
    }),
    api: wrap((req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://x').pathname
      const parsed = parseAgentApiPath(pathname)
      if (parsed === undefined) {
        writeJson(res, 404, { ok: false, error: `not found: ${req.method ?? ''} ${pathname}` })
        return
      }
      if (parsed.list) {
        if (req.method === 'GET') {
          const profiles = agent.listProfiles()
          writeJson(res, 200, { count: profiles.length, profiles: profiles.map(toAgentView) })
          return
        }
        if (req.method === 'POST') {
          void readJsonBody(req).then((body) => {
            const agentId = body?.agentId
            if (typeof agentId !== 'string' || agentId.length === 0) {
              writeJson(res, 400, { ok: false, error: 'POST /api/agents requires a string "agentId"' })
              return
            }
            const profile = agent.register({ agentId, ...body })
            writeJson(res, 201, { ok: true, profile: toAgentView(profile) })
          }).catch((error: unknown) => {
            writeJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
          })
          return
        }
        methodNotAllowed(res, req.method)
        return
      }
      if (req.method !== 'POST') {
        methodNotAllowed(res, req.method)
        return
      }
      void readJsonBody(req).then((body) => {
        const { agentId, op } = parsed.route
        let profile: FleetAgentProfile
        if (op === 'disable') profile = agent.disable(agentId)
        else if (op === 'enable') profile = agent.enable(agentId)
        else profile = agent.updateProfile(agentId, pickPatch(body))
        writeJson(res, 200, { ok: true, profile: toAgentView(profile) })
      }).catch((error: unknown) => {
        writeJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
      })
    }),
  }
}

/** Narrow a JSON body to the updateProfile patch (unknown keys ignored). */
function pickPatch(body: Record<string, unknown> | undefined): Record<string, unknown> {
  const keys = [
    'name', 'role', 'claimRole', 'cwd', 'tier', 'provider', 'model', 'promptFile', 'avatar', 'enabled', 'status',
  ] as const
  const patch: Record<string, unknown> = {}
  for (const key of keys) {
    if (body !== undefined && body[key] !== undefined) patch[key] = body[key]
  }
  return patch
}

/** Standalone server configuration (the `fleet-agent-admin` bin). */
export interface FleetAdminServerConfig {
  /** Listen host. Default `127.0.0.1`. */
  host?: string
  /** Listen port; 0 requests an OS-assigned port. Default 3093 (3091 is the host fleet-exporter). */
  port?: number
  /** Override the resolved DSH_HOME (tests / non-standard $DSH_HOME). */
  home?: string
}

/**
 * Minimal node:http server serving the admin routes over a live
 * FleetAgentService. No dsh process required — the service persists
 * directly to `$DSH_HOME/fleet/agent/profiles.json`.
 */
export class FleetAdminServer {
  private readonly agent: FleetAgentService
  private readonly handlers: FleetAdminHandlers
  private readonly http: StandaloneHttpServer

  constructor(config: FleetAdminServerConfig = {}) {
    const ctx = new Context()
    const home = config.home ?? resolveDshHome()
    this.agent = new FleetAgentService(ctx, { home })
    this.handlers = createAdminHandlers(this.agent, undefined, { svc: 'fleet-agent', storeDir: join(home, 'fleet') })
    this.http = new StandaloneHttpServer({
      label: 'fleet-agent-admin',
      host: config.host,
      hostEnv: 'FLEET_AGENT_ADMIN_HOST',
      port: config.port,
      portEnv: 'FLEET_AGENT_ADMIN_PORT',
      defaultPort: 3093,
      dispatch: (req, res) => this.dispatch(req, res),
    })
  }

  /** The live service backing this server (surface for tests). */
  get service(): FleetAgentService {
    return this.agent
  }

  /** The bind host (surface for tests/status). */
  get host(): string {
    return this.http.host
  }

  /** The bound port (OS-assigned when config.port was 0). */
  get port(): number {
    return this.http.port
  }

  /** Bind and start listening. */
  listen(): Promise<void> {
    return this.http.listen()
  }

  /** Stop accepting connections and close. */
  close(): Promise<void> {
    return this.http.close()
  }

  private async dispatch(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname
    if (pathname === '/health') return this.handlers.health(req, res)
    if (pathname === '/' || pathname === '/admin' || pathname === '/admin/') return this.handlers.index(req, res)
    if (pathname.startsWith('/api/agents')) return this.handlers.api(req, res)
    writeJson(res, 404, { ok: false, error: `not found: ${req.method ?? ''} ${pathname}` })
  }
}
