#!/usr/bin/env node
/**
 * Standalone `fleet-agent-admin` bin (issue #26, orchestration-v3 §4.3):
 * a minimal node:http server serving the fleet-admin page + profile API for
 * headless or no-dsh use. Edits persist directly to
 * `$DSH_HOME/fleet/agent/profiles.json` via the FleetAgentService.
 *
 *   GET  /                        the admin page (HTML)
 *   GET  /health                  liveness + profile count
 *   GET  /api/agents              all profiles (JSON)
 *   POST /api/agents              create a profile (register)
 *   POST /api/agents/:id          update config (updateProfile)
 *   POST /api/agents/:id/disable  disable
 *   POST /api/agents/:id/enable   enable
 *
 * Usage: tsx plugins/fleet-agent/src/bin.ts [--port 3093] [--host 127.0.0.1]
 * Env: FLEET_AGENT_ADMIN_PORT / FLEET_AGENT_ADMIN_HOST / DSH_HOME
 * @module @hydra/dsh-fleet-agent/bin
 */

import { installSignalShutdown, parseHostPortArgs } from '../../../src/cli-helpers.ts'
import { FleetAdminServer } from './server.ts'

async function main(): Promise<void> {
  const server = new FleetAdminServer(parseHostPortArgs(process.argv.slice(2)))
  await server.listen()
  // eslint-disable-next-line no-console
  console.log(`fleet-agent-admin listening on http://${server.host}:${server.port} (${server.service.listProfiles().length} profiles)`)
  installSignalShutdown(server)
}

void main().catch((error: unknown) => {
  // eslint-disable-next-line no-console
  console.error(`fleet-agent-admin fatal: ${error instanceof Error ? error.stack : String(error)}`)
  process.exit(1)
})
