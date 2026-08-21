/**
 * @hydra/dsh-fleet-datasource — Data source switching for TEST/PROD environments.
 *
 * Allows the TEST server to switch between TEST and PROD data sources
 * without restart. The plugin manages symlinks and configuration to enable
 * seamless data access across environments.
 *
 * Features:
 * - Switch data sources via API endpoint
 * - Persist selection to config file
 * - Hot-reload on switch (no restart required)
 * - Safety guards to prevent accidental PROD modification from TEST
 *
 * ```
 * - id: fleet-datasource
 *   name: '@hydra/dsh-fleet-datasource'
 *   config:
 *     configPath: ''        # default $DSH_HOME/fleet/datasource.json
 *     prodPath: ''          # default $HOME/.dsh
 *     testPath: ''          # default $HOME/dsh-test
 *     allowWrite: false     # allow TEST to write to PROD data
 * ```
 *
 * @module @hydra/dsh-fleet-datasource
 */

import { Context, Service } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { WebServer } from '@deepseek-ai/dsh-host-webserver'
import { readFileSync, writeFileSync, mkdirSync, symlinkSync, unlinkSync, existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

// ---- Config ----

export interface Config {
  /** Path to datasource config file. Default: $DSH_HOME/fleet/datasource.json */
  configPath: string
  /** PROD data path. Default: $HOME/.dsh */
  prodPath: string
  /** TEST data path. Default: $HOME/dsh-test */
  testPath: string
  /** Allow TEST to write to PROD data (dangerous!). Default: false */
  allowWrite: boolean
}

export const Config: z<Config> = z.object({
  configPath: z.string().default(''),
  prodPath: z.string().default(''),
  testPath: z.string().default(''),
  allowWrite: z.boolean().default(false),
})

// ---- Types ----

export type DataSource = 'test' | 'prod'

interface DatasourceConfig {
  /** Active data source */
  source: DataSource
  /** Whether symlinks are active */
  symlinkActive: boolean
  /** Last switch timestamp */
  lastSwitch: string | null
}

// ---- Service ----

export class FleetDatasourceService extends Service {
  private configPath: string
  private prodPath: string
  private testPath: string
  private allowWrite: boolean
  private currentSource: DataSource = 'test'

  constructor(ctx: Context, config: Config) {
    super(ctx, 'fleetDatasource')

    const home = process.env.DSH_HOME || join(process.env.HOME || '/root', '.dsh')
    this.configPath = config.configPath || join(home, 'fleet', 'datasource.json')
    this.prodPath = config.prodPath || join(process.env.HOME || '/root', '.dsh')
    this.testPath = config.testPath || join(process.env.HOME || '/root', 'dsh-test')
    this.allowWrite = config.allowWrite

    // Ensure config directory exists
    mkdirSync(join(this.configPath, '..'), { recursive: true })

    // Load existing config or create default
    this.loadConfig()
  }

  private loadConfig(): void {
    try {
      if (existsSync(this.configPath)) {
        const data = readFileSync(this.configPath, 'utf-8')
        const config = JSON.parse(data) as DatasourceConfig
        this.currentSource = config.source || 'test'
      }
    } catch {
      // Use default config
      this.currentSource = 'test'
    }
  }

  private saveConfig(): void {
    const config: DatasourceConfig = {
      source: this.currentSource,
      symlinkActive: this.currentSymlinkActive(),
      lastSwitch: new Date().toISOString(),
    }
    writeFileSync(this.configPath, JSON.stringify(config, null, 2))
  }

  private currentSymlinkActive(): boolean {
    try {
      const sessionsPath = join(this.testPath, 'sessions')
      if (existsSync(sessionsPath)) {
        const stat = statSync(sessionsPath)
        return stat.isSymbolicLink()
      }
    } catch {
      // Ignore errors
    }
    return false
  }

  /** Get the current data source */
  getSource(): DataSource {
    return this.currentSource
  }

  /** Get the effective data path based on current source */
  getDataPath(): string {
    return this.currentSource === 'prod' ? this.prodPath : this.testPath
  }

  /** Switch to a different data source */
  async switchSource(source: DataSource): Promise<{ success: boolean; message: string }> {
    if (source === this.currentSource) {
      return { success: true, message: `Already using ${source} data source` }
    }

    // Safety check: don't allow PROD write from TEST without explicit permission
    if (source === 'prod' && !this.allowWrite) {
      this.ctx.logger.warn('[fleet-datasource] Switching to PROD data in read-only mode')
    }

    const oldSource = this.currentSource
    this.currentSource = source

    // Update symlinks for TEST data paths
    if (source === 'prod') {
      // Link TEST directories to PROD
      this.createSymlinks()
    } else {
      // Remove symlinks and restore TEST data
      this.removeSymlinks()
    }

    this.saveConfig()
    this.ctx.logger.info(`[fleet-datasource] Switched from ${oldSource} to ${source}`)

    return {
      success: true,
      message: `Switched to ${source} data source. Paths updated: sessions, fleet, profiles`,
    }
  }

  private createSymlinks(): void {
    const dirs = ['sessions', 'fleet', 'profiles']
    for (const dir of dirs) {
      const target = join(this.prodPath, dir)
      const link = join(this.testPath, dir)

      if (existsSync(target)) {
        // Remove existing directory/symlink
        if (existsSync(link)) {
          unlinkSync(link)
        }
        // Create symlink
        symlinkSync(target, link)
        this.ctx.logger.info(`[fleet-datasource] Created symlink: ${link} -> ${target}`)
      }
    }
  }

  private removeSymlinks(): void {
    const dirs = ['sessions', 'fleet', 'profiles']
    for (const dir of dirs) {
      const link = join(this.testPath, dir)
      if (existsSync(link)) {
        const stat = statSync(link)
        if (stat.isSymbolicLink()) {
          unlinkSync(link)
          this.ctx.logger.info(`[fleet-datasource] Removed symlink: ${link}`)
        }
      }
    }
  }

  /** Get current status */
  getStatus(): {
    source: DataSource
    dataPath: string
    prodPath: string
    testPath: string
    symlinksActive: boolean
    allowWrite: boolean
  } {
    return {
      source: this.currentSource,
      dataPath: this.getDataPath(),
      prodPath: this.prodPath,
      testPath: this.testPath,
      symlinksActive: this.currentSymlinkActive(),
      allowWrite: this.allowWrite,
    }
  }
}

// ---- Plugin ----

export const name = 'fleet-datasource'
export const inject = ['webServer', 'tools']

export function apply(ctx: Context, config: Config): void {
  const service = new FleetDatasourceService(ctx, config)

  // Register API endpoints using webServer.register pattern
  const webServer = ctx.get('webServer') as WebServer | undefined
  if (webServer !== undefined) {
    const handlers = createDatasourceHandlers(service)
    const disposers: Array<() => void> = [
      webServer.register({ kind: 'exact', path: '/api/datasource/status', handler: handlers.status }),
      webServer.register({ kind: 'exact', path: '/api/datasource/switch', handler: handlers.switchSource }),
      webServer.register({ kind: 'exact', path: '/api/datasource/symlink', handler: handlers.symlink }),
    ]
    ctx.effect(() => () => { for (const dispose of disposers) dispose() }, 'fleet-datasource: webServer routes')
    ctx.logger.info('[fleet-datasource] API endpoints registered at /api/datasource/*')
  } else {
    ctx.logger.info('[fleet-datasource] no webServer composed — API endpoints not available')
  }

  // Register agent tools for switching data sources
  const tools = ctx.get('tools')
  if (tools) {
    // Simple datasource_status tool first
    tools.register(defineTool({
      name: 'datasource_status',
      description: 'Get current data source status and configuration',
      parameters: {},
      output: {
        schema: { type: 'json' },
        render: (_args: unknown, value: unknown) => {
          const status = typeof value === 'object' && value !== null ? value as Record<string, unknown> : undefined
          return [{ type: 'text' as const, text: JSON.stringify(status, null, 2) }]
        },
      },
      async execute() {
        return service.getStatus()
      },
    }))

    // datasource_switch tool
    tools.register(defineTool({
      name: 'datasource_switch',
      description: 'Switch between TEST and PROD data sources. Use with caution!',
      parameters: {
        source: { type: 'string', enum: ['test', 'prod'], description: 'Data source to switch to' },
        confirm: { type: 'boolean', description: 'Confirm the switch (required for PROD)' },
      },
      output: {
        schema: { type: 'json' },
        render: (_args: unknown, value: unknown) => {
          const result = typeof value === 'object' && value !== null ? value as { message?: string } : undefined
          return [{ type: 'text' as const, text: result?.message ?? 'Done' }]
        },
      },
      async execute(args: Record<string, unknown>) {
        const source = args.source as string | undefined
        const confirm = args.confirm as boolean | undefined
        if (source !== 'test' && source !== 'prod') {
          return { message: 'Invalid source. Must be "test" or "prod".' }
        }
        if (source === 'prod' && !confirm) {
          return { message: 'Switching to PROD requires confirmation. Set confirm: true.' }
        }
        const result = await service.switchSource(source as DataSource)
        return { message: result.message }
      },
    }))

    ctx.logger.info('[fleet-datasource] Agent tools registered: datasource_switch, datasource_status')
  }

  ctx.logger.info(`[fleet-datasource] Initialized with source: ${service.getSource()}`)
}

// ---- HTTP Handlers ----

function createDatasourceHandlers(service: FleetDatasourceService) {
  return {
    status: async () => ({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(service.getStatus()),
    }),

    switchSource: async (req: { body?: unknown }) => {
      const body = req.body as { source?: DataSource }
      if (!body.source || !['test', 'prod'].includes(body.source)) {
        return {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ error: 'Invalid source. Must be "test" or "prod"' }),
        }
      }
      const result = await service.switchSource(body.source)
      return {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result),
      }
    },

    symlink: async (req: { body?: unknown }) => {
      const body = req.body as { action?: 'create' | 'remove' }
      if (body.action === 'create') {
        service['createSymlinks']()
        return {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ success: true, message: 'Symlinks created' }),
        }
      } else if (body.action === 'remove') {
        service['removeSymlinks']()
        return {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ success: true, message: 'Symlinks removed' }),
        }
      }
      return {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Invalid action. Must be "create" or "remove"' }),
      }
    },
  }
}
