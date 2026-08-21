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
 * Finds DSH's built-in context ring button and intercepts its click to
 * toggle views instead of opening the breakdown panel.
 *
 * DSH's ContextMeter renders: <button class="...trigger" onClick={setOpen(!open)}>
 * We add a capture-phase listener that prevents the default behavior
 * and toggles the view instead.
 *
 * The breakdown panel is still accessible via hover (we'll show it on hover).
 */
function interceptContextRing(): () => void {
  // Find the context ring button by its aria-label or SVG circle
  const findButton = (): HTMLButtonElement | null => {
    // DSH's built-in ContextMeter uses aria-label with the context percentage
    const byAria = document.querySelector<HTMLButtonElement>(
      'button[aria-haspopup="dialog"][aria-label*="context"]'
    )
    if (byAria) return byAria

    // Fallback: find button with SVG circle (the ring)
    const buttons = document.querySelectorAll<HTMLButtonElement>('button')
    for (const btn of buttons) {
      if (btn.querySelector('svg circle')) {
        return btn
      }
    }
    return null
  }

  const handler = (e: MouseEvent): void => {
    const btn = e.target as HTMLElement
    // Check if click is on or inside the context ring button
    const ringBtn = btn.closest('button[aria-haspopup="dialog"]')
      ?? (btn.querySelector?.('svg circle') ? btn.closest('button') : null)
    if (!ringBtn) return

    // Only intercept the context ring (has SVG circle)
    if (!ringBtn.querySelector('svg circle')) return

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
}
