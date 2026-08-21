/**
 * ViewToggleButton — small button in the session header that toggles between
 * chat and trajectory views. Registered into `conversation.session.header.actions`.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { useCallback } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import css from './styles.module.css'

/** Chat store state shape — mirrors DSH's ChatStoreState. */
interface ChatStoreState {
  view: string | null
}

/** Chat store actions shape — mirrors DSH's ChatActions. */
interface ChatActions {
  setView: (view: string) => void
}

/** The trajectory view id registered by ui-trajectory. */
const TRAJECTORY_VIEW_ID = 'trajectory'

/** Props: the framework kit seats this button reads. */
export interface ViewToggleButtonProps {
  /** Per-session chat store snapshot hook. */
  useStore: SnapshotSelectorHook<ChatStoreState>
  /** Store write surface — declared actions are the complete mutation API. */
  actions: ChatActions
}

/**
 * Small toggle button that switches between chat and trajectory views.
 * Shows "▶ Traj" when on chat, "◀ Chat" when on trajectory.
 */
export function ViewToggleButton({ useStore, actions }: ViewToggleButtonProps) {
  const currentView = useStore(s => s.view)
  const isTrajectory = currentView === TRAJECTORY_VIEW_ID

  const handleClick = useCallback(() => {
    if (isTrajectory) {
      actions.setView('')
    } else {
      actions.setView(TRAJECTORY_VIEW_ID)
    }
  }, [isTrajectory, actions])

  return (
    <button
      type="button"
      className={css.viewToggleBtn}
      onClick={handleClick}
      title={isTrajectory ? 'Switch to Chat' : 'Switch to Trajectory'}
    >
      {isTrajectory ? '◀ Chat' : '▶ Traj'}
    </button>
  )
}
