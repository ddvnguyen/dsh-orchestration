/**
 * Shared CLI argument parsing and signal shutdown helpers for the fleet plugin
 * standalone server binaries (`fleet-settings`, `fleet-agent`,
 * `fleet-teams-ui`, `fleet-board`).
 *
 * Dependency-free by design (Node runtime globals only).
 * @module @hydra/dsh-fleet/cli-helpers
 */

/** Parsed `--host` / `--port` CLI flags. */
export interface HostPortArgs {
  host?: string
  port?: number
}

/** Any standalone server that supports graceful async shutdown. */
export interface CloseableServer {
  close(): Promise<void>
}

/** Read the value immediately following `flag` in `argv`, or `undefined`. */
export function readCliFlag(argv: readonly string[], flag: string): string | undefined {
  const at = argv.indexOf(flag)
  return at !== -1 && at < argv.length - 1 ? argv[at + 1] : undefined
}

/** Parse standard `--host` and `--port` flags from a CLI argv slice. */
export function parseHostPortArgs(argv: readonly string[]): HostPortArgs {
  const result: HostPortArgs = {}
  const host = readCliFlag(argv, '--host')
  if (host !== undefined) result.host = host
  const port = readCliFlag(argv, '--port')
  if (port !== undefined) {
    const parsed = Number.parseInt(port, 10)
    if (Number.isFinite(parsed)) result.port = parsed
  }
  return result
}

/**
 * Install `SIGINT` and `SIGTERM` handlers that close `server` and exit cleanly
 * with status code 0.
 */
export function installSignalShutdown(server: CloseableServer): void {
  const shutdown = async (): Promise<void> => {
    await server.close()
    process.exit(0)
  }
  process.on('SIGINT', () => { void shutdown() })
  process.on('SIGTERM', () => { void shutdown() })
}
