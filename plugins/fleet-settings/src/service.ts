/**
 * fleet-settings service composition (issue #26, orchestration-v3 §4.4): the
 * single dep set the /fleet-settings page + API consume.
 *
 * The service composes the fleet-family services over the SAME durable dirs
 * the plugins use (fleet-agent `$DSH_HOME/fleet/agent/profiles.json`,
 * fleet-teams `$DSH_HOME/fleet/teams/teams.json` + `<room>.memory.md`,
 * fleet-budget `$DSH_HOME/fleet/fleet-budget.sqlite`, fleet-policy postures,
 * session ledger `$DSH_HOME/sessions`) — the fleet-teams-ui standalone
 * pattern, so every settings edit goes through the EXISTING service API and
 * persists across restarts. When composed in a dsh host the plugin passes the
 * ctx-resolved services instead (src/index.ts), so edits land in the live
 * services, not shadow copies.
 *
 * RESUME + ARCHIVE SEAMS (the probe's chosen seams — see
 * orchestration/state/fleet-settings-26.md): the canonical dsh RPCs the web
 * UI itself uses, called over HTTP on the dsh web server's gateway:
 * - resume  → `session.prompt` (`POST {base}/api/session.prompt`, mode
 *   `queue`, one text part) — the web composer's own followup path
 *   (`agent.followup`), which resumes a cold session too.
 * - archive → `workspace.archiveSession` (`POST {base}/api/workspace.archiveSession`),
 *   the registry-global archive set (idempotent), PLUS the durable UI overlay
 *   marker (src/overlay.ts) so the page hides the session even when no dsh
 *   host is reachable.
 * The seam payloads are returned verbatim to the caller (`target.body`), so a
 * caller may inspect or replay them; the service executes them when a
 * `dshWebBaseUrl` is configured.
 *
 * @module @hydra/dsh-fleet-settings/service
 */

import { randomUUID } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { FleetAgentService } from '../../fleet-agent/src/service.ts'
import { FleetTeamsService } from '../../fleet-teams/src/service.ts'
import { FleetBudgetService } from '../../fleet-budget/src/service.ts'
import { FleetPolicyService } from '../../fleet-policy/src/service.ts'
import { SessionLedger } from './sessions.ts'
import { SettingsOverlay } from './overlay.ts'

/** The service + store deps the settings page + API consume. */
export interface SettingsDeps {
  /** fleet-agent profile CRUD (agents tab). */
  agents: FleetAgentService
  /** fleet-teams teams/rooms/grants (teams tab). */
  teams: FleetTeamsService
  /** fleet-budget caps + status (budgets tab). */
  budgets: FleetBudgetService
  /** fleet-policy postures (policy tab). */
  policy: FleetPolicyService
  /** The session ledger reader (sessions tab). */
  ledger: SessionLedger
  /** The durable UI overlay (session archive markers). */
  overlay: SettingsOverlay
  /**
   * Base URL of the dsh web server's HTTP gateway (e.g. `http://127.0.0.1:3080`).
   * When set, resume/archive are executed against it; when unset, the seam
   * payloads are returned without executing.
   */
  dshWebBaseUrl?: string
  /**
   * Optional explicit allowlist of trusted non-loopback gateway hostnames.
   * When unset, only loopback hosts (`127.0.0.1`, `localhost`, `[::1]`) are allowed.
   */
  allowedGatewayHosts?: readonly string[]
}

const DEFAULT_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])
const ALLOWED_SEAM_PATHS = new Set(['/api/session.prompt', '/api/workspace.archiveSession'])

/**
 * Parse and validate a configured dsh gateway base URL.
 * Allows only `http:` or `https:` origins without embedded credentials,
 * non-root paths, query strings, or fragments, and restricts hostnames to
 * loopback (`127.0.0.1`, `localhost`, `[::1]`) unless explicitly allowlisted.
 * Returns the normalized origin without trailing slashes.
 */
export function validateGatewayBaseUrl(raw: string, allowedHosts?: readonly string[]): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.trim() !== raw) {
    throw new Error('fleet-settings: dshWebBaseUrl must be a non-empty URL without surrounding whitespace')
  }
  if (raw.includes('?') || raw.includes('#')) {
    throw new Error('fleet-settings: dshWebBaseUrl must not contain query strings or fragments')
  }
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error(`fleet-settings: invalid dshWebBaseUrl "${raw}"`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`fleet-settings: dshWebBaseUrl must use http or https protocol (got "${parsed.protocol}")`)
  }
  const afterScheme = raw.slice(parsed.protocol.length + 2)
  const authorityEnd = afterScheme.indexOf('/')
  const rawAuthority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd)
  if (parsed.username.length > 0 || parsed.password.length > 0 || rawAuthority.includes('@')) {
    throw new Error('fleet-settings: dshWebBaseUrl must not contain embedded credentials')
  }
  if (parsed.search.length > 0 || parsed.hash.length > 0) {
    throw new Error('fleet-settings: dshWebBaseUrl must not contain query strings or fragments')
  }
  if (!/^\/+$/.test(parsed.pathname)) {
    throw new Error(`fleet-settings: dshWebBaseUrl must be an origin without a path (got "${parsed.pathname}")`)
  }
  const host = parsed.hostname.toLowerCase()
  const allowlist = new Set(DEFAULT_LOOPBACK_HOSTS)
  if (allowedHosts !== undefined) {
    for (const entry of allowedHosts) {
      const normalized = entry.trim().toLowerCase()
      if (normalized.length > 0) allowlist.add(normalized)
    }
  }
  if (!allowlist.has(host)) {
    throw new Error(`fleet-settings: dshWebBaseUrl host "${host}" is not in the allowed gateway host list`)
  }
  return parsed.origin
}

function validateSeamTargetUrl(seamUrl: string, validatedBase: string): string {
  let parsed: URL
  try {
    parsed = new URL(seamUrl)
  } catch {
    throw new Error(`fleet-settings: invalid seam target URL "${seamUrl}"`)
  }
  if (parsed.origin !== validatedBase) {
    throw new Error('fleet-settings: seam target URL origin does not match validated dshWebBaseUrl')
  }
  if (parsed.username.length > 0 || parsed.password.length > 0 || parsed.search.length > 0 || parsed.hash.length > 0) {
    throw new Error('fleet-settings: seam target URL must not contain credentials, query strings, or fragments')
  }
  if (!ALLOWED_SEAM_PATHS.has(parsed.pathname)) {
    throw new Error(`fleet-settings: unexpected seam target path "${parsed.pathname}"`)
  }
  return `${validatedBase}${parsed.pathname}`
}

/** Build the full settings dep set, composing missing services over `home`. */
export function createSettingsDeps(config: {
  home?: string
  dshWebBaseUrl?: string
  allowedGatewayHosts?: readonly string[]
  deps?: Partial<SettingsDeps>
} = {}): SettingsDeps {
  const home = config.home ?? resolveDshHome()
  const provided = config.deps ?? {}
  const allowedGatewayHosts = provided.allowedGatewayHosts ?? config.allowedGatewayHosts
  const rawBaseUrl = provided.dshWebBaseUrl !== undefined ? provided.dshWebBaseUrl : config.dshWebBaseUrl
  const dshWebBaseUrl = rawBaseUrl !== undefined
    ? validateGatewayBaseUrl(rawBaseUrl, allowedGatewayHosts)
    : undefined
  const ctx = new Context()
  return {
    agents: provided.agents ?? new FleetAgentService(ctx, { home }),
    teams: provided.teams ?? new FleetTeamsService(ctx, { home, storeDir: `${home}/fleet/teams` }),
    budgets: provided.budgets ?? new FleetBudgetService(ctx, {}),
    policy: provided.policy ?? new FleetPolicyService(ctx, {}),
    ledger: provided.ledger ?? new SessionLedger({ home }),
    overlay: provided.overlay ?? new SettingsOverlay({ home }),
    ...(dshWebBaseUrl !== undefined ? { dshWebBaseUrl } : {}),
    ...(allowedGatewayHosts !== undefined ? { allowedGatewayHosts } : {}),
  }
}

/** The one RPC envelope the page sends to the dsh gateway. */
export interface DshRpcSeam {
  /** The RPC method (e.g. `session.prompt`). */
  method: string
  /** The HTTP target on the dsh web server. */
  url: string
  /** The JSON envelope body (`client-request` full form). */
  body: {
    type: 'client-request'
    rpcId: string
    method: string
    payload: Record<string, unknown>
  }
}

/** Build the `session.prompt` resume seam (mode queue, one text part). */
export function resumeSeam(baseUrl: string, sessionId: string, text: string): DshRpcSeam {
  const rpcId = `fs-${randomUUID()}`
  return {
    method: 'session.prompt',
    url: `${baseUrl.replace(/\/+$/, '')}/api/session.prompt`,
    body: {
      type: 'client-request',
      rpcId,
      method: 'session.prompt',
      payload: {
        sessionId,
        mode: 'queue',
        content: [{ type: 'text', text: text.length > 0 ? text : 'Please continue the conversation.' }],
      },
    },
  }
}

/** Build the `workspace.archiveSession` seam. */
export function archiveSeam(baseUrl: string, sessionId: string): DshRpcSeam {
  const rpcId = `fs-${randomUUID()}`
  return {
    method: 'workspace.archiveSession',
    url: `${baseUrl.replace(/\/+$/, '')}/api/workspace.archiveSession`,
    body: {
      type: 'client-request',
      rpcId,
      method: 'workspace.archiveSession',
      payload: { sessionId },
    },
  }
}

/** Execute one seam RPC against the validated dsh gateway; no-op when no base URL. */
export async function executeSeam(
  seam: DshRpcSeam,
  baseUrl: string | undefined,
  allowedHosts?: readonly string[],
): Promise<{
  executed: boolean
  accepted: boolean
  status: number
}> {
  if (baseUrl === undefined) return { executed: false, accepted: false, status: 0 }
  const validatedBase = validateGatewayBaseUrl(baseUrl, allowedHosts)
  const targetUrl = validateSeamTargetUrl(seam.url, validatedBase)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10_000)
  try {
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(seam.body),
      redirect: 'error',
      signal: controller.signal,
    })
    const text = await response.text()
    let parsed: unknown = null
    try { parsed = JSON.parse(text) } catch { parsed = null }
    const accepted = response.ok
      && parsed !== null && typeof parsed === 'object'
      && (parsed as { result?: { ok?: boolean } }).result?.ok === true
    return { executed: true, accepted, status: response.status }
  } finally {
    clearTimeout(timer)
  }
}
