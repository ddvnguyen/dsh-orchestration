/**
 * Smoke tests for the shared HTTP, standalone server lifecycle, CLI, and
 * view-mapper modules in `src/`.
 *
 * Run: tsx tests/http-helpers-smoke.ts
 * @module @hydra/dsh-fleet/tests/http-helpers-smoke
 */

import {
  methodNotAllowed,
  parseBudgetScope,
  readJsonBody,
  requirePositiveNumber,
  requireString,
  writeJson,
} from '../src/http-helpers.ts'
import { StandaloneHttpServer } from '../src/standalone-server.ts'
import { parseHostPortArgs, readCliFlag } from '../src/cli-helpers.ts'
import { teamList, toAgentView, toSessionRow } from '../src/view-mappers.ts'

function assertPass(name: string, ok: boolean, detail?: string): void {
  if (!ok) {
    console.error(`  ✗ ${name}${detail !== undefined ? ` — ${detail}` : ''}`)
    process.exitCode = 1
    throw new Error(`assertion failed: ${name}`)
  }
  console.log(`  ✓ ${name}`)
}

function assertThrowsWith(name: string, fn: () => unknown, substring: string): void {
  try {
    fn()
    assertPass(name, false, `expected throw containing "${substring}", but did not throw`)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    assertPass(name, message.includes(substring), `got "${message}", expected "${substring}"`)
  }
}

async function main(): Promise<void> {
  console.log('http-helpers-smoke: shared HTTP, lifecycle, CLI, and view-mapper helpers')

  // ---- 1. requireString ----
  assertPass('requireString returns string value', requireString({ actor: 'lead' }, 'actor', 'fleet-settings') === 'lead')
  assertPass('requireString preserves whitespace when trim is false', requireString({ actor: ' lead ' }, 'actor', 'fleet-settings') === ' lead ')
  assertPass('requireString trims when trim is true', requireString({ prompt: '  hi  ' }, 'prompt', { prefix: 'fleet-sidebar', trim: true }) === 'hi')
  assertThrowsWith('requireString rejects whitespace-only when trim is true', () => requireString({ prompt: '   ' }, 'prompt', { prefix: 'fleet-sidebar', trim: true }), 'fleet-sidebar:')
  assertThrowsWith('requireString prefixes error with caller name', () => requireString({}, 'actor', 'fleet-teams-ui'), 'fleet-teams-ui:')

  // ---- 2. requirePositiveNumber ----
  assertPass('requirePositiveNumber accepts positive finite number', requirePositiveNumber({ cap: 42.5 }, 'cap', 'fleet-settings') === 42.5)
  assertThrowsWith('requirePositiveNumber rejects zero', () => requirePositiveNumber({ cap: 0 }, 'cap', 'fleet-settings'), 'fleet-settings:')
  assertThrowsWith('requirePositiveNumber rejects negative', () => requirePositiveNumber({ cap: -5 }, 'cap', 'fleet-settings'), 'fleet-settings:')
  assertThrowsWith('requirePositiveNumber rejects Infinity', () => requirePositiveNumber({ cap: Number.POSITIVE_INFINITY }, 'cap', 'fleet-settings'), 'fleet-settings:')
  assertThrowsWith('requirePositiveNumber rejects NaN', () => requirePositiveNumber({ cap: Number.NaN }, 'cap', 'fleet-sidebar'), 'fleet-sidebar:')

  // ---- 3. parseBudgetScope ----
  assertPass('parseBudgetScope defaults omitted scope to global', parseBudgetScope({}, { prefix: 'fleet-settings' }).kind === 'global')
  assertPass('parseBudgetScope accepts agent scope', JSON.stringify(parseBudgetScope({ scope: { kind: 'agent', agentId: 'a1' } }, { prefix: 'fleet-settings' })) === JSON.stringify({ kind: 'agent', agentId: 'a1' }))
  assertThrowsWith('parseBudgetScope rejects task-kind when allowTaskKind is false', () => parseBudgetScope({ scope: { kind: 'task-kind', taskKind: 'build' } }, { prefix: 'fleet-settings' }), 'fleet-settings: unsupported budget scope')
  assertPass('parseBudgetScope accepts task-kind when allowTaskKind is true', JSON.stringify(parseBudgetScope({ scope: { kind: 'task-kind', taskKind: 'build' } }, { prefix: 'fleet-sidebar', allowTaskKind: true })) === JSON.stringify({ kind: 'task-kind', taskKind: 'build' }))
  assertThrowsWith('parseBudgetScope rejects unknown kind with prefix', () => parseBudgetScope({ scope: { kind: 'other' } }, { prefix: 'fleet-sidebar', allowTaskKind: true }), 'fleet-sidebar: unknown budget scope kind')

  // ---- 4. StandaloneHttpServer + writeJson + methodNotAllowed + readJsonBody ----
  const server = new StandaloneHttpServer({
    label: 'test-server',
    port: 0,
    defaultPort: 3099,
    dispatch: async (req, res) => {
      const pathname = new URL(req.url ?? '/', 'http://x').pathname
      if (pathname === '/echo') {
        if (req.method !== 'POST') return methodNotAllowed(res, req.method)
        const body = await readJsonBody(req, 64)
        writeJson(res, 200, { ok: true, body: body ?? null })
        return
      }
      if (pathname === '/boom') {
        throw new Error('simulated failure')
      }
      writeJson(res, 404, { ok: false, error: 'not found' })
    },
  })
  await server.listen()
  try {
    const base = `http://${server.host}:${server.port}`
    assertPass('StandaloneHttpServer binds ephemeral port', server.port > 0)

    const echoRes = await fetch(`${base}/echo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hello: 'world' }),
    })
    assertPass('writeJson sets JSON content-type and CORS', echoRes.headers.get('content-type')?.includes('application/json') === true && echoRes.headers.get('access-control-allow-origin') === '*')
    const echoJson = await echoRes.json() as { ok: boolean; body: { hello: string } }
    assertPass('readJsonBody parses JSON object', echoJson.ok && echoJson.body.hello === 'world')

    const emptyRes = await fetch(`${base}/echo`, { method: 'POST', body: '' })
    const emptyJson = await emptyRes.json() as { ok: boolean; body: null }
    assertPass('readJsonBody returns undefined for empty body', emptyJson.ok && emptyJson.body === null)

    const methodRes = await fetch(`${base}/echo`, { method: 'GET' })
    assertPass('methodNotAllowed returns 405', methodRes.status === 405)

    const boomRes = await fetch(`${base}/boom`)
    assertPass('StandaloneHttpServer catches uncaught dispatch error as 500 JSON', boomRes.status === 500)
    const boomJson = await boomRes.json() as { ok: boolean; error: string }
    assertPass('500 JSON includes error message', boomJson.ok === false && boomJson.error === 'simulated failure')
  } finally {
    await server.close()
    await server.close() // idempotent
    assertPass('StandaloneHttpServer.close() is idempotent', true)
  }

  // ---- 5. CLI helpers ----
  const parsed = parseHostPortArgs(['--host', '0.0.0.0', '--port', '4123', '--dsh-web-base-url', 'http://localhost:3080'])
  assertPass('parseHostPortArgs extracts host and port', parsed.host === '0.0.0.0' && parsed.port === 4123)
  assertPass('readCliFlag extracts custom flag', readCliFlag(['--dsh-web-base-url', 'http://localhost:3080'], '--dsh-web-base-url') === 'http://localhost:3080')
  assertPass('parseHostPortArgs ignores non-numeric port', parseHostPortArgs(['--port', 'abc']).port === undefined)

  // ---- 6. View mappers ----
  const agentView = toAgentView({
    agentId: 'a1',
    name: 'Lead',
    role: 'lead',
    status: 'active',
    model: 'm1',
    enabled: true,
    createdAt: 100,
    publicKey: 'pk1',
  })
  assertPass('toAgentView projects public fields and omits unset optionals', agentView.agentId === 'a1' && agentView.model === 'm1' && !('cwd' in agentView))

  const row = toSessionRow({
    id: 's1',
    header: { cwd: '/tmp', createdAt: 10 },
    title: 'Demo',
    status: 'running',
    hasActivity: true,
    updatedAt: 20,
  })
  assertPass('toSessionRow projects ledger entry fields', row.id === 's1' && row.cwd === '/tmp' && row.createdAt === 10 && row.updatedAt === 20)

  const teams = teamList({
    listTeams: () => [{ id: 't1', name: 'Core' }],
    listRooms: () => [{ id: 'r1', memberIds: ['a1'] }],
    effectiveGrants: () => ({ read: true, post: true, join: false }),
  })
  assertPass('teamList builds teams + rooms + members + grants', teams.ok && teams.teams.length === 1 && teams.teams[0]?.rooms[0]?.grants['a1']?.post === true)

  console.log('http-helpers-smoke: ALL PASS')
}

void main()
