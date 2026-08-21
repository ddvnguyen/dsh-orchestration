/**
 * ViewToggleBridge — invisible component in header utilities that listens
 * for 'fleet-toggle-view' events from the context ring and toggles views.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { useEffect } from 'react'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'

/** Chat store state shape. */
interface ChatStoreState {
  view: string | null
}

/** Chat store actions shape. */
interface ChatActions {
  setView: (view: string) => void
}

const TRAJECTORY_VIEW_ID = 'trajectory'

/** Props for the bridge. */
export interface ViewToggleBridgeProps {
  useStore: SnapshotSelectorHook<ChatStoreState>
  actions: ChatActions
}

/**
 * Listens for 'fleet-toggle-view' custom events and toggles between
 * chat and trajectory views using the store.
 */
export function ViewToggleBridge({ useStore, actions }: ViewToggleBridgeProps) {
  const currentView = useStore(s => s.view)

  useEffect(() => {
    const handler = () => {
      if (currentView === TRAJECTORY_VIEW_ID) {
        actions.setView('')
      } else {
        actions.setView(TRAJECTORY_VIEW_ID)
      }
    }
    window.addEventListener('fleet-toggle-view', handler)
    return () => window.removeEventListener('fleet-toggle-view', handler)
  }, [currentView, actions])

  // Invisible — renders nothing
  return null
}
