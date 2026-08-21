/**
 * nexus-ui client entry
 *
 * Unified UI layer for V3 Nexus stack:
 * - Fleet stats line (composer dock)
 * - Context summary (trajectory header)
 * - Plugin manager (settings)
 * - Context ring toggle (chat ↔ trajectory)
 *
 * @module @hydra/nexus-ui/client
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-trajectory/client'
import { NexusStatsLine } from './NexusStatsLine.tsx'
import { NexusContextSummary } from './NexusContextSummary.tsx'
import { NexusPluginManager } from './NexusPluginManager.tsx'
import './styles.module.css'

export const inject = ['slots']

/** The trajectory view id used by DSH's view system. */
const TRAJECTORY_VIEW_ID = 'trajectory'

/**
 * Finds and clicks the tab button for the given view id.
 */
function clickTab(viewId: string): boolean {
  const tabs = document.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  for (const tab of tabs) {
    const text = tab.textContent?.toLowerCase() ?? ''
    if (viewId === TRAJECTORY_VIEW_ID && text.includes('traj')) {
      tab.click()
      return true
    }
    if (viewId === '' && (text.includes('chat') || text === '')) {
      tab.click()
      return true
    }
  }
  return false
}

/**
 * Detects which view is currently active by checking the selected tab.
 */
function getActiveView(): string {
  const selected = document.querySelector('[role="tab"][aria-selected="true"]')
  const text = selected?.textContent?.toLowerCase() ?? ''
  if (text.includes('traj')) return TRAJECTORY_VIEW_ID
  return 'chat'
}

/**
 * Toggles between chat and trajectory views by clicking the inactive tab.
 */
function toggleView(): void {
  const activeView = getActiveView()
  if (activeView === TRAJECTORY_VIEW_ID) {
    clickTab('')
  } else {
    clickTab(TRAJECTORY_VIEW_ID)
  }
}

/**
 * Finds DSH's built-in context ring button in the INPUT AREA and intercepts
 * its click to toggle views instead of opening the breakdown panel.
 */
function interceptContextRing(): () => void {
  const handler = (e: MouseEvent): void => {
    const btn = e.target as HTMLElement

    // Find the closest button
    const ringBtn = btn.closest('button')
    if (!ringBtn) return

    // Only intercept buttons with aria-haspopup="dialog" (DSH's context ring)
    if (ringBtn.getAttribute('aria-haspopup') !== 'dialog') return

    // MUST have an SVG circle (the ring indicator)
    if (!ringBtn.querySelector('svg circle')) return

    // MUST be in the INPUT AREA (not in trajectory toolbar)
    const isInTrajectoryToolbar = ringBtn.closest('[class*="WJ9_WG"]') ||
                                   ringBtn.closest('[class*="trajectory"] [class*="toolbar"]')
    if (isInTrajectoryToolbar) return

    // Prevent DSH's default behavior (opening breakdown panel)
    e.preventDefault()
    e.stopPropagation()

    // Toggle the view instead
    toggleView()
  }

  // Capture phase to intercept before DSH's handler
  document.addEventListener('click', handler, true)

  return () => {
    document.removeEventListener('click', handler, true)
  }
}

/**
 * Listens for the fleet:close-trajectory event and switches back to chat.
 */
function listenForCloseTrajectory(): () => void {
  const handler = (): void => {
    // Switch back to chat view
    clickTab('')
  }

  window.addEventListener('fleet:close-trajectory', handler)

  return () => {
    window.removeEventListener('fleet:close-trajectory', handler)
  }
}

export function apply(ctx: ClientContext): void {
  // StatsLine — context size in the composer dock
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'nexus-stats',
    order: 0,
    priority: -1,
  }, NexusStatsLine))

  // Trajectory context summary — shows context stats in the trajectory header
  ctx.slots.inject('trajectory.context.summary', () => ctx.slots.register({
    name: 'trajectory.context.summary',
    id: 'nexus-context-summary',
  }, NexusContextSummary))

  // Intercept DSH's built-in context ring clicks to toggle views
  ctx.effect(() => interceptContextRing(), 'nexus-ui: context ring intercept')

  // Listen for close-trajectory event (Back button in trajectory view)
  ctx.effect(() => listenForCloseTrajectory(), 'nexus-ui: close-trajectory listener')

  // Plugin settings page — hot toggle switches for plugins
  ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
    name: 'settings.plugins.tab',
    id: 'nexus-plugins',
    order: 100,
    label: 'Fleet Plugins',
  }, NexusPluginManager))
}
