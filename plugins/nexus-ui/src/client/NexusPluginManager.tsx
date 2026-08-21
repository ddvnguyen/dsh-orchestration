/**
 * NexusPluginManager — Fleet Plugins settings page with toggle switches.
 *
 * Shows:
 * - Fleet Plugins section with toggle switches
 * - UI & Skin section
 *
 * @module @hydra/nexus-ui/client
 */

import { memo, useEffect, useState } from 'react'
import css from './styles.module.css'

/** Plugin info from window.__DSH_BOOT__ */
interface PluginEntry {
  id: string
  url?: string
  rev?: string
  inject?: string[]
  immediately?: boolean
}

/** Get plugins from DSH boot manifest */
function getBootPlugins(): PluginEntry[] {
  try {
    const boot = (window as any).__DSH_BOOT__
    if (boot && Array.isArray(boot.entries)) {
      return boot.entries
    }
  } catch {}
  return []
}

/** Check if a plugin is a fleet plugin */
function isFleetPlugin(entry: PluginEntry): boolean {
  const id = entry.id.toLowerCase()
  return id.includes('fleet') || id.includes('nexus')
}

/** Check if a plugin is a UI/skin plugin */
function isUISkinPlugin(entry: PluginEntry): boolean {
  const id = entry.id.toLowerCase()
  return id.includes('ui') || id.includes('skin') || id.includes('theme')
}

export interface NexusPluginManagerProps {
  // No props needed - reads from window.__DSH_BOOT__
}

/**
 * Fleet Plugins settings page with toggle switches.
 */
export const NexusPluginManager = memo(function NexusPluginManager(
  _props: NexusPluginManagerProps,
) {
  const [plugins, setPlugins] = useState<PluginEntry[]>([])
  const [disabledPlugins, setDisabledPlugins] = useState<Set<string>>(new Set())

  useEffect(() => {
    // Read plugins from boot manifest
    const bootPlugins = getBootPlugins()
    setPlugins(bootPlugins)

    // Read disabled state from localStorage
    const stored = localStorage.getItem('nexus-disabled-plugins')
    if (stored) {
      try {
        setDisabledPlugins(new Set(JSON.parse(stored)))
      } catch {}
    }
  }, [])

  const togglePlugin = (pluginId: string) => {
    setDisabledPlugins(prev => {
      const next = new Set(prev)
      if (next.has(pluginId)) {
        next.delete(pluginId)
      } else {
        next.add(pluginId)
      }
      // Persist to localStorage
      localStorage.setItem('nexus-disabled-plugins', JSON.stringify([...next]))
      return next
    })
  }

  const fleetPlugins = plugins.filter(isFleetPlugin)
  const uiSkinPlugins = plugins.filter(isUISkinPlugin)

  return (
    <div className={css.pluginManager}>
      {/* Fleet Plugins Section */}
      <div className={css.pluginSection}>
        <h3 className={css.sectionTitle}>Fleet Plugins</h3>
        <p className={css.sectionDesc}>
          Core orchestration plugins for multi-agent coordination
        </p>
        {fleetPlugins.length === 0 ? (
          <p className={css.noPlugins}>No fleet plugins detected</p>
        ) : (
          <div className={css.pluginList}>
            {fleetPlugins.map(plugin => (
              <div key={plugin.id} className={css.pluginItem}>
                <div className={css.pluginInfo}>
                  <span className={css.pluginName}>{plugin.id}</span>
                  <span className={css.pluginStatus}>
                    {disabledPlugins.has(plugin.id) ? 'Disabled' : 'Active'}
                  </span>
                </div>
                <label className={css.toggleSwitch}>
                  <input
                    type="checkbox"
                    checked={!disabledPlugins.has(plugin.id)}
                    onChange={() => togglePlugin(plugin.id)}
                  />
                  <span className={css.toggleSlider} />
                </label>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* UI & Skin Section */}
      <div className={css.pluginSection}>
        <h3 className={css.sectionTitle}>UI & Skin</h3>
        <p className={css.sectionDesc}>
          Visual themes and UI modifications
        </p>
        {uiSkinPlugins.length === 0 ? (
          <p className={css.noPlugins}>No UI/Skin plugins detected</p>
        ) : (
          <div className={css.pluginList}>
            {uiSkinPlugins.map(plugin => (
              <div key={plugin.id} className={css.pluginItem}>
                <div className={css.pluginInfo}>
                  <span className={css.pluginName}>{plugin.id}</span>
                  <span className={css.pluginStatus}>
                    {disabledPlugins.has(plugin.id) ? 'Disabled' : 'Active'}
                  </span>
                </div>
                <label className={css.toggleSwitch}>
                  <input
                    type="checkbox"
                    checked={!disabledPlugins.has(plugin.id)}
                    onChange={() => togglePlugin(plugin.id)}
                  />
                  <span className={css.toggleSlider} />
                </label>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})
