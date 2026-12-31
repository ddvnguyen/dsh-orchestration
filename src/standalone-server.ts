/**
 * Shared standalone `node:http` server lifecycle wrapper for the fleet plugin
 * family (`FleetSettingsServer`, `FleetTeamsUiServer`, `FleetAdminServer`,
 * `FleetBoardServer`).
 *
 * Encapsulates host/port resolution (config > env > default), `createServer`
 * error handling (500 JSON fallback or socket destroy), `listen`, idempotent
 * `close` (`closeAllConnections` + `close`), bound `host`/`port` state, and
 * `onError` logging. Dependency-free (Node built-ins + `src/http-helpers.ts`).
 * @module @hydra/dsh-fleet/standalone-server
 */

import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { writeJson } from './http-helpers.ts'

/** Configuration for {@link StandaloneHttpServer}. */
export interface StandaloneHttpServerOptions {
  /** Log prefix for `onError` (e.g. `'fleet-settings-server'`). */
  label: string
  /** Explicit host override (takes precedence over `hostEnv` and `'127.0.0.1'`). */
  host?: string | undefined
  /** Environment variable name for the bind host (e.g. `'FLEET_SETTINGS_HOST'`). */
  hostEnv?: string | undefined
  /** Explicit port override (takes precedence over `portEnv` and `defaultPort`). */
  port?: number | undefined
  /** Environment variable name for the bind port (e.g. `'FLEET_SETTINGS_PORT'`). */
  portEnv?: string | undefined
  /** Fallback port when neither `port` nor `portEnv` yields a finite number. */
  defaultPort: number
  /** Request dispatcher; uncaught sync throws or rejected promises become 500 JSON. */
  dispatch: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>
}

/**
 * Minimal standalone `node:http` lifecycle helper shared by all fleet plugin
 * standalone servers.
 */
export class StandaloneHttpServer {
  private readonly server: Server
  private readonly label: string
  private readonly configHost: string
  private readonly configPort: number
  private listenedPort = 0
  private closed = false

  constructor(options: StandaloneHttpServerOptions) {
    this.label = options.label
    const envHost = options.hostEnv !== undefined ? process.env[options.hostEnv] : undefined
    this.configHost = options.host ?? envHost ?? '127.0.0.1'
    const envPort = options.portEnv !== undefined ? process.env[options.portEnv] : undefined
    const explicit = options.port ?? Number(envPort ?? String(options.defaultPort))
    this.configPort = Number.isFinite(explicit) ? explicit : options.defaultPort

    this.server = createServer((req, res) => {
      Promise.resolve()
        .then(() => options.dispatch(req, res))
        .catch((error: unknown) => {
          if (!res.headersSent) {
            writeJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
          } else {
            res.destroy()
          }
        })
    })
    this.server.on('error', (error) => {
      this.onError(error)
    })
  }

  /** The bind host. */
  get host(): string {
    return this.configHost
  }

  /** The bound port (OS-assigned when configured port was 0). */
  get port(): number {
    return this.listenedPort
  }

  /** Bind and start listening. */
  listen(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject)
      this.server.listen(this.configPort, this.configHost, () => {
        this.server.off('error', reject)
        const address = this.server.address()
        this.listenedPort = address !== null && typeof address === 'object' ? address.port : 0
        resolve()
      })
    })
  }

  /** Stop accepting connections and close (idempotent). */
  close(): Promise<void> {
    if (this.closed) return Promise.resolve()
    this.closed = true
    return new Promise((resolve) => {
      this.server.closeAllConnections()
      this.server.close(() => resolve())
    })
  }

  private onError(error: Error): void {
    if (this.closed) return
    // eslint-disable-next-line no-console
    console.error(`${this.label}: ${error.message}`)
  }
}
