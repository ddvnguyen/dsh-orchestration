/**
 * fleet-datasource client entry: registers the data source switcher UI
 * in the settings panel.
 *
 * @module @hydra/dsh-fleet-datasource/client
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'

/** Required services: the slot registry only. */
export const inject = ['slots']

/** Data source status */
interface DataSourceStatus {
  source: 'test' | 'prod'
  dataPath: string
  prodPath: string
  testPath: string
  symlinksActive: boolean
  allowWrite: boolean
}

/**
 * Fetch current data source status from the API.
 */
async function fetchStatus(): Promise<DataSourceStatus> {
  const response = await fetch('/api/datasource/status')
  return response.json() as Promise<DataSourceStatus>
}

/**
 * Switch data source via the API.
 */
async function switchSource(source: 'test' | 'prod'): Promise<{ success: boolean; message: string }> {
  const response = await fetch('/api/datasource/switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source }),
  })
  return response.json() as Promise<{ success: boolean; message: string }>
}

/**
 * Data Source Switcher component.
 * Renders a simple UI to switch between TEST and PROD data sources.
 */
function DataSourceSwitcher() {
  const container = document.createElement('div')
  container.className = 'fleet-datasource-switcher'

  // Add styles
  const style = document.createElement('style')
  style.textContent = `
    .fleet-datasource-switcher {
      padding: 16px;
      border: 1px solid var(--dsw-alias-border-secondary, #3a3f46);
      border-radius: 8px;
      margin: 8px 0;
    }
    .fleet-datasource-header {
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 12px;
      color: var(--dsw-alias-text-primary, #fff);
    }
    .fleet-datasource-status {
      font-size: 12px;
      color: var(--dsw-alias-text-secondary, #8a8f98);
      margin-bottom: 12px;
      padding: 8px;
      background: var(--dsw-alias-bg-secondary, #1b1d21);
      border-radius: 4px;
    }
    .fleet-datasource-buttons {
      display: flex;
      gap: 8px;
    }
    .fleet-datasource-btn {
      flex: 1;
      padding: 8px 16px;
      border: 1px solid var(--dsw-alias-border-secondary, #3a3f46);
      border-radius: 4px;
      background: var(--dsw-alias-bg-primary, #0d0e10);
      color: var(--dsw-alias-text-primary, #fff);
      cursor: pointer;
      font-size: 12px;
      transition: all 0.2s;
    }
    .fleet-datasource-btn:hover {
      background: var(--dsw-alias-bg-hover, #1a1b1e);
    }
    .fleet-datasource-btn.active {
      background: var(--dsw-alias-bg-active, #2563eb);
      border-color: var(--dsw-alias-bg-active, #2563eb);
    }
    .fleet-datasource-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .fleet-datasource-warning {
      margin-top: 8px;
      padding: 8px;
      background: #fef3cd;
      border: 1px solid #ffc107;
      border-radius: 4px;
      font-size: 11px;
      color: #856404;
    }
  `
  document.head.appendChild(style)

  // Render component
  async function render() {
    const status = await fetchStatus()

    container.innerHTML = `
      <div class="fleet-datasource-header">Data Source</div>
      <div class="fleet-datasource-status">
        <div>Current: <strong>${status.source.toUpperCase()}</strong></div>
        <div>Path: ${status.dataPath}</div>
        <div>Symlinks: ${status.symlinksActive ? 'Active' : 'Inactive'}</div>
      </div>
      <div class="fleet-datasource-buttons">
        <button class="fleet-datasource-btn ${status.source === 'test' ? 'active' : ''}"
                data-source="test">
          TEST
        </button>
        <button class="fleet-datasource-btn ${status.source === 'prod' ? 'active' : ''}"
                data-source="prod">
          PROD
        </button>
      </div>
      ${status.source === 'test' && !status.allowWrite ? `
        <div class="fleet-datasource-warning">
          ⚠️ PROD access is read-only. Data cannot be modified from TEST.
        </div>
      ` : ''}
    `

    // Add click handlers
    container.querySelectorAll('.fleet-datasource-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const source = btn.getAttribute('data-source') as 'test' | 'prod'
        if (source === status.source) return

        if (source === 'prod') {
          if (!confirm('Switch to PROD data? This will link TEST to PROD data directories.')) {
            return
          }
        }

        const result = await switchSource(source)
        if (result.success) {
          render() // Re-render with new status
        } else {
          alert(result.message)
        }
      })
    })
  }

  render()

  return container
}

/**
 * Register the data source switcher in the settings panel.
 */
export function apply(ctx: ClientContext): void {
  // Register in settings panel if available
  const settings = ctx.get('settings')
  if (settings) {
    settings.registerSection({
      id: 'datasource',
      title: 'Data Source',
      icon: 'database',
      component: DataSourceSwitcher,
    })
  }

  // Register as a header utility for quick access
  const slots = ctx.get('slots')
  if (slots) {
    slots.register({
      name: 'conversation.session.header.utilities',
      id: 'datasource-indicator',
      order: 10,
    }, DataSourceIndicator)
  }
}

/**
 * Small indicator showing current data source in the header.
 */
function DataSourceIndicator() {
  const container = document.createElement('span')
  container.className = 'fleet-datasource-indicator'

  const style = document.createElement('style')
  style.textContent = `
    .fleet-datasource-indicator {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
    }
    .fleet-datasource-indicator[data-source="test"] {
      background: #10b981;
      color: white;
    }
    .fleet-datasource-indicator[data-source="prod"] {
      background: #ef4444;
      color: white;
    }
  `
  document.head.appendChild(style)

  async function update() {
    const status = await fetchStatus()
    container.setAttribute('data-source', status.source)
    container.textContent = status.source.toUpperCase()
    container.title = `Data Source: ${status.source.toUpperCase()}\nClick to switch`
  }

  container.addEventListener('click', async () => {
    const status = await fetchStatus()
    const newSource = status.source === 'test' ? 'prod' : 'test'
    if (newSource === 'prod' && !confirm('Switch to PROD data?')) return
    await switchSource(newSource)
    update()
  })

  update()

  return container
}
