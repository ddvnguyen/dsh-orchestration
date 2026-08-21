/**
 * ui-fleet-ui-overrides client entry
 *
 * Architecture: follows the dsh-pet / dsh-task-board pattern of mounting
 * directly to the DOM rather than using slots for main UI. DSH's slot
 * system doesn't provide store access to child slots, so we intercept
 * DOM events directly.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-trajectory/client'
import { FleetStatsLine } from './FleetStatsLine.tsx'
import { ContextSummaryRow } from './ContextSummaryRow.tsx'
import { FleetPluginManager } from './FleetPluginManager.tsx'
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
 *
 * IMPORTANT: We only intercept the context ring in the input area (near the
 * send button), NOT the Context button in the trajectory toolbar. The
 * trajectory toolbar's Context button controls the context detail panel.
 *
 * DSH's ContextMeter renders: <button class="...trigger" onClick={setOpen(!open)}>
 * We add a capture-phase listener that prevents the default behavior
 * and toggles the view instead.
 *
 * The breakdown panel is still accessible via hover (we'll show it on hover).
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
    // The input area context ring is inside the composer/input zone
    // The trajectory toolbar Context button is inside [class*="trajectory"] or [class*="WJ9_WG"]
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
 * The trajectory view's Back button dispatches this event.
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
  // StatsLine — fleet context size in the composer dock
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'stats',
    order: 0,
    priority: -1,
  }, FleetStatsLine))

  // Trajectory context summary — shows context stats in the trajectory header
  ctx.slots.inject('trajectory.context.summary', () => ctx.slots.register({
    name: 'trajectory.context.summary',
    id: 'context-summary',
  }, ContextSummaryRow))

  // Intercept DSH's built-in context ring clicks to toggle views.
  // This follows the dsh-pet / dsh-task-board pattern of direct DOM
  // interception rather than slot-based mounting.
  ctx.effect(() => interceptContextRing(), 'fleet-ui-overrides: context ring intercept')

  // Listen for close-trajectory event (Back button in trajectory view)
  ctx.effect(() => listenForCloseTrajectory(), 'fleet-ui-overrides: close-trajectory listener')

  // Fleet Plugins settings page — hot toggle switches for fleet plugins
  // Uses settings.plugins.tab to add a tab inside the Plugins settings section
  ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
    name: 'settings.plugins.tab',
    id: 'fleet-plugins',
    order: 100,
    label: 'Fleet Plugins',
  }, FleetPluginManager))
}
