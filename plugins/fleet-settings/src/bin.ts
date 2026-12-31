#!/usr/bin/env node
/**
 * Standalone `fleet-settings-server` bin (issue #26, orchestration-v3 §4.4):
 * a minimal node:http server serving the sessions + fleet-settings page for
 * headless or no-dsh use. Composes its own fleet services over the same
 * durable dirs (grant-checks + persistence work standalone — the
 * fleet-agent-admin pattern).
 *
 *   GET  /                              the settings page (HTML, tabs)
 *   GET  /health                        liveness + store stats
 *   GET  /api/sessions                  ledger entries + status + archive flags
 *   POST /api/sessions/:id/resume       the session.prompt seam
 *   POST /api/sessions/:id/archive      overlay marker + workspace.archiveSession seam
 *   GET  /api/agents                    fleet-agent profiles
 *   POST /api/agents/:id[/disable|/enable]
 *   GET  /api/teams                     teams + rooms + members + grants
 *   POST /api/teams/:teamId/rooms/:roomId/settings
 *   GET  /api/budgets · POST /api/budgets
 *   GET  /api/policy  · POST /api/policy
 *
 * Usage: tsx plugins/fleet-settings/src/bin.ts [--port 3094] [--host 127.0.0.1] [--dsh-web-base-url http://127.0.0.1:3080]
 * Env: FLEET_SETTINGS_PORT / FLEET_SETTINGS_HOST / FLEET_SETTINGS_DSH_WEB_BASE_URL / DSH_HOME
 * @module @hydra/dsh-fleet-settings/bin
 */

import { installSignalShutdown, parseHostPortArgs, readCliFlag } from '../../../src/cli-helpers.ts'
import { FleetSettingsServer } from './server.ts'

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const rawBaseUrl = readCliFlag(argv, '--dsh-web-base-url') ?? process.env.FLEET_SETTINGS_DSH_WEB_BASE_URL
  const server = new FleetSettingsServer({
    ...parseHostPortArgs(argv),
    ...(rawBaseUrl !== undefined && rawBaseUrl.length > 0 ? { dshWebBaseUrl: rawBaseUrl } : {}),
  })
  await server.listen()
  // eslint-disable-next-line no-console
  console.log(`fleet-settings-server listening on http://${server.host}:${server.port} (sessions root ${server.service.ledger.sessionsRoot})`)
  installSignalShutdown(server)
}

void main().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(`fleet-settings-server fatal: ${error instanceof Error ? error.stack : String(error)}`)
  process.exit(1)
})
