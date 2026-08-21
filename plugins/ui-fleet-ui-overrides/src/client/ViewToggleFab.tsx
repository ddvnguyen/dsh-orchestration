/**
 * ViewToggleFab — small floating button to toggle between chat and trajectory views.
 * Placed in conversation.composer.dock alongside the stats line.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { useCallback, useEffect, useState } from 'react'
import css from './styles.module.css'

const TRAJECTORY_VIEW_ID = 'trajectory'

/**
 * Finds and clicks the tab button for the given view.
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
 * Small toggle button: "▶ Traj" when on chat, "◀ Chat" when on trajectory.
 */
export function ViewToggleFab() {
  const [activeView, setActiveView] = useState('chat')

  // Poll the active tab to stay in sync (tabs can be clicked directly too)
  useEffect(() => {
    const check = () => setActiveView(getActiveView())
    check()
    const id = setInterval(check, 1000)
    return () => clearInterval(id)
  }, [])

  const handleClick = useCallback(() => {
    if (activeView === TRAJECTORY_VIEW_ID) {
      clickTab('')
    } else {
      clickTab(TRAJECTORY_VIEW_ID)
    }
    // Update immediately for responsiveness
    setTimeout(() => setActiveView(getActiveView()), 100)
  }, [activeView])

  const isTrajectory = activeView === TRAJECTORY_VIEW_ID

  return (
    <button
      type="button"
      className={css.viewToggleFab}
      onClick={handleClick}
      title={isTrajectory ? 'Switch to Chat' : 'Switch to Trajectory'}
      aria-label={isTrajectory ? 'Switch to Chat view' : 'Switch to Trajectory view'}
    >
      {isTrajectory ? '◀ Chat' : '▶ Traj'}
    </button>
  )
}
