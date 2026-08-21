/**
 * FleetPluginManager — Settings page with hot toggle switches for fleet plugins.
 * Reads loader entries from DSH's internal state and toggles via cordis.patch.yml.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { memo, useEffect, useState } from 'react'
import css from './styles.module.css'

/** Fleet plugin IDs and their display names/descriptions. */
const FLEET_PLUGINS = [
  { id: 'fleet-agent', name: 'Fleet Agent', desc: 'Agent identity + tools + signing' },
  { id: 'fleet-teams', name: 'Fleet Teams', desc: 'Team/room management' },
  { id: 'fleet-teams-ui', name: 'Fleet Teams UI', desc: 'Team browser + settings pages' },
  { id: 'fleet-board', name: 'Fleet Board', desc: 'Transparency feed' },
  { id: 'fleet-budget', name: 'Fleet Budget', desc: 'Cost tracking + escalation' },
  { id: 'fleet-policy', name: 'Fleet Policy', desc: 'Command policy + guardrails' },
  { id: 'fleet-settings', name: 'Fleet Settings', desc: 'Fleet configuration UI' },
  { id: 'fleet-schedule', name: 'Fleet Schedule', desc: 'Heartbeat/scheduler system' },
  { id: 'fleet-datasource', name: 'Fleet Datasource', desc: 'External data connections' },
  { id: 'fleet-github', name: 'Fleet GitHub', desc: 'GitHub App auth + PR mgmt' },
]

/** Special entries (UI/skin) that can also be toggled. */
const SPECIAL_ENTRIES = [
  { id: 'ui-fleet-sidebar', name: 'Fleet Sidebar', desc: 'Fleet sidebar panel' },
  { id: 'ui-fleet-settings', name: 'Fleet Settings UI', desc: 'Fleet settings page' },
  { id: 'ui-fleet-ui-overrides', name: 'Fleet UI Overrides', desc: 'Context ring, trajectory, stats' },
  { id: 'dsh-hydra-skin', name: 'Hydra Skin', desc: 'Hydra Fleet UI skin (CSS/hooks)' },
]

const ALL_ENTRIES = [...FLEET_PLUGINS, ...SPECIAL_ENTRIES]

/**
 * Read the disabled states from DSH's loader entries.
 * DSH stores loader state in window.__DSH_BOOT__ or the Cordis runtime.
 */
function readLoaderStates(): Record<string, boolean> {
  const disabled: Record<string, boolean> = {}

  // Try to read from the DSH boot data
  try {
    const boot = (window as any).__DSH_BOOT__
    if (boot?.entries) {
      for (const entry of boot.entries) {
        if (entry.id && entry.disabled) disabled[entry.id] = true
      }
    }
  } catch {}

  // Try to read from the Cordis runtime via the DSH window
  try {
    const app = (window as any).__CORDIS_APP__
    if (app?.loader?.entries) {
      for (const entry of app.loader.entries()) {
        if (entry.options?.disabled) disabled[entry.options.name || entry.options.id] = true
      }
    }
  } catch {}

  return disabled
}

/**
 * Toggle a plugin by writing to cordis.patch.yml via the DSH settings API.
 * DSH's settings page has a file write endpoint for cordis.patch.yml.
 */
async function toggleViaSettings(pluginId: string, disabled: boolean): Promise<boolean> {
  // Read the current patch file content
  try {
    const resp = await fetch('/api/settings/cordis-patch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId, disabled }),
    })
    if (resp.ok) return true
  } catch {}

  // Fallback: try the profile API
  try {
    const resp = await fetch('/api/profile/cordis-patch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pluginId, disabled }),
    })
    if (resp.ok) return true
  } catch {}

  return false
}

export interface FleetPluginManagerProps {
  host?: any
}

/**
 * Fleet plugin manager settings page.
 * Shows toggle switches for each fleet plugin.
 */
export const FleetPluginManager = memo(function FleetPluginManager(
  { host }: FleetPluginManagerProps,
) {
  const [states, setStates] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Read initial state from loader
    const loaderStates = readLoaderStates()
    setStates(loaderStates)
    setLoading(false)
  }, [])

  const handleToggle = async (pluginId: string) => {
    const current = states[pluginId] ?? false
    const newDisabled = !current

    // Optimistic update
    setStates(prev => ({ ...prev, [pluginId]: newDisabled }))

    // Try to persist via settings API
    const ok = await toggleViaSettings(pluginId, newDisabled)
    if (!ok) {
      // If API not available, revert
      setStates(prev => ({ ...prev, [pluginId]: current }))
    }
  }

  if (loading) {
    return (
      <div style={{ padding: '16px', color: 'var(--dsw-alias-label-secondary, #888)' }}>
        Loading fleet plugins...
      </div>
    )
  }

  return (
    <div className={css.fleetManager}>
      <div className={css.fleetManagerDesc}>
        Hot toggle fleet plugins and the Hydra skin on/off. Changes apply via DSH HMR (~1s), no restart needed.
      </div>
      {FLEET_PLUGINS.length > 0 && (
        <>
          <div className={css.fleetSectionHeader}>Fleet Plugins</div>
          {FLEET_PLUGINS.map(plugin => {
            const disabled = states[plugin.id] ?? false
            return (
              <div
                key={plugin.id}
                className={css.fleetPluginRow}
                onClick={() => handleToggle(plugin.id)}
              >
                <div className={css.fleetPluginInfo}>
                  <div className={css.fleetPluginName}>{plugin.name}</div>
                  <div className={css.fleetPluginId}>{plugin.id} — {plugin.desc}</div>
                </div>
                <button
                  className={`${css.fleetToggle} ${disabled ? css.fleetToggleOff : css.fleetToggleOn}`}
                  onClick={(e) => { e.stopPropagation(); handleToggle(plugin.id) }}
                >
                  <span className={`${css.fleetToggleKnob} ${disabled ? '' : css.fleetToggleKnobOn}`} />
                </button>
              </div>
            )
          })}
        </>
      )}
      {SPECIAL_ENTRIES.length > 0 && (
        <>
          <div className={css.fleetSectionHeader}>UI & Skin</div>
          {SPECIAL_ENTRIES.map(plugin => {
            const disabled = states[plugin.id] ?? false
            return (
              <div
                key={plugin.id}
                className={css.fleetPluginRow}
                onClick={() => handleToggle(plugin.id)}
              >
                <div className={css.fleetPluginInfo}>
                  <div className={css.fleetPluginName}>{plugin.name}</div>
                  <div className={css.fleetPluginId}>{plugin.id} — {plugin.desc}</div>
                </div>
                <button
                  className={`${css.fleetToggle} ${disabled ? css.fleetToggleOff : css.fleetToggleOn}`}
                  onClick={(e) => { e.stopPropagation(); handleToggle(plugin.id) }}
                >
                  <span className={`${css.fleetToggleKnob} ${disabled ? '' : css.fleetToggleKnobOn}`} />
                </button>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
})
