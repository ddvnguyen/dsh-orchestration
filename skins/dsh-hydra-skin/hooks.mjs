/**
 * Hydra Fleet Skin hooks — runtime behavior for the fleet-optimized UI.
 *
 * This skin provides:
 * 1. Context ring click-to-toggle between chat and trajectory views
 * 2. Context ring hover shows breakdown panel
 * 3. Trajectory view enhancements (tool runtime in token column)
 * 4. DOM-based view switching (no store access needed)
 *
 * @module dsh-hydra-skin/hooks
 */

/** The trajectory view id used by DSH's view system. */
const TRAJECTORY_VIEW_ID = 'trajectory'

/**
 * Finds and clicks the tab button for the given view id.
 */
function clickTab(viewId) {
  const tabs = document.querySelectorAll('[role="tab"]')
  for (const tab of tabs) {
    const text = (tab.textContent || '').toLowerCase()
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
function getActiveView() {
  const selected = document.querySelector('[role="tab"][aria-selected="true"]')
  const text = (selected?.textContent || '').toLowerCase()
  if (text.includes('traj')) return TRAJECTORY_VIEW_ID
  return 'chat'
}

/**
 * Toggles between chat and trajectory views by clicking the inactive tab.
 */
function toggleView() {
  const activeView = getActiveView()
  if (activeView === TRAJECTORY_VIEW_ID) {
    clickTab('')
  } else {
    clickTab(TRAJECTORY_VIEW_ID)
  }
}

/**
 * Intercepts clicks on DSH's built-in context ring to toggle views.
 * Hover shows the breakdown panel (DSH default behavior).
 */
function interceptContextRing() {
  const clickHandler = (e) => {
    const target = e.target

    // Check if click is on or inside the context ring button
    const ringBtn = target.closest?.('button[aria-haspopup="dialog"]')
      || (target.querySelector?.('svg circle') ? target.closest?.('button') : null)

    if (!ringBtn) return

    // Only intercept the context ring (has SVG circle)
    if (!ringBtn.querySelector('svg circle')) return

    // Prevent DSH's default behavior (opening breakdown panel on click)
    e.preventDefault()
    e.stopPropagation()

    // Toggle the view instead
    toggleView()
  }

  // Capture phase to intercept before DSH's handler
  document.addEventListener('click', clickHandler, true)

  return () => {
    document.removeEventListener('click', clickHandler, true)
  }
}

/**
 * Listens for the fleet:close-trajectory event and switches back to chat.
 * The trajectory view's Back button dispatches this event.
 */
function listenForCloseTrajectory() {
  const handler = () => {
    // Switch back to chat view
    clickTab('')
  }

  window.addEventListener('fleet:close-trajectory', handler)

  return () => {
    window.removeEventListener('fleet:close-trajectory', handler)
  }
}

/**
 * Format duration in milliseconds to human-readable string.
 * Examples: "4578ms" → "4.6s", "56000ms" → "56s", "120000ms" → "2m 0s"
 */
function formatDuration(ms) {
  if (ms === null || ms === undefined) return null
  if (ms < 1000) return `${Math.round(ms)}ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = Math.floor(seconds % 60)
  return `${minutes}m ${remainingSeconds}s`
}

/**
 * Enhances tool rows in trajectory view to show runtime next to characters.
 * Looks for patterns like "characters: 1234" and appends " (5.6s)".
 *
 * Note: This is a best-effort enhancement. The timing data may not always
 * be available in the DOM. When available, it's extracted from row metadata.
 */
function enhanceTrajectoryToolRows() {
  // Find all token value spans in the trajectory view
  const tokenSpans = document.querySelectorAll(
    '[class*="trajectory"] [class*="tokenValue"], ' +
    '[data-view="trajectory"] [class*="tokenValue"]'
  )

  for (const span of tokenSpans) {
    // Skip if already enhanced
    if (span.dataset.hydraEnhanced) continue

    const text = span.textContent || ''

    // Match "characters: NNNN" pattern
    const charMatch = text.match(/^characters:\s*([\d,.]+[KMB]?)/)
    if (!charMatch) continue

    // Find the parent row to check for timing data
    const row = span.closest('tr')
    if (!row) continue

    // Look for timing data in the row's record
    // DSH stores timing in data attributes or nearby elements
    const timingEl = row.querySelector('[data-timing], [class*="timing"]')
    let durationMs = null

    // Try to extract timing from the row's tooltip or data attributes
    const tooltip = row.querySelector('[data-tooltip], [title]')
    if (tooltip) {
      const title = tooltip.getAttribute('title') || tooltip.getAttribute('data-tooltip') || ''
      const timeMatch = title.match(/(\d+(?:\.\d+)?)\s*s(?:ec)?/)
      if (timeMatch) {
        durationMs = parseFloat(timeMatch[1]) * 1000
      }
    }

    // If we found timing data, enhance the display
    if (durationMs !== null) {
      const formatted = formatDuration(durationMs)
      if (formatted) {
        span.textContent = `${charMatch[0]} (${formatted})`
        span.dataset.hydraEnhanced = 'true'
      }
    }
  }
}

/**
 * Sets up a MutationObserver to watch for trajectory view changes
 * and enhance tool rows with runtime display.
 */
function watchTrajectoryView() {
  const observer = new MutationObserver(() => {
    // Check if trajectory view is active
    const trajectoryView = document.querySelector('[data-view="trajectory"]')
    if (!trajectoryView) return

    // Enhance tool rows
    enhanceTrajectoryToolRows()
  })

  // Start observing
  observer.observe(document.body, {
    childList: true,
    subtree: true,
  })

  return () => {
    observer.disconnect()
  }
}

/**
 * Default export: the skin hooks contract.
 */
export default function defineSkinHooks() {
  return {
    apply(ctx) {
      const cleanups = []

      // 1. Intercept context ring clicks for view toggling
      cleanups.push(interceptContextRing())

      // 2. Listen for close-trajectory event (Back button)
      cleanups.push(listenForCloseTrajectory())

      // 3. Watch trajectory view for tool row enhancements
      cleanups.push(watchTrajectoryView())

      // Cleanup on skin removal
      ctx.onCleanup(() => {
        for (const cleanup of cleanups) {
          cleanup()
        }
      })
    },
  }
}
