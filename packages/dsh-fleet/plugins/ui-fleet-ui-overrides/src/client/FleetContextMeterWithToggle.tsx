/**
 * FleetContextMeterWithToggle — context ring with hover panel AND click-to-toggle.
 * Registered in `conversation.session.header.utilities` which has store access.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { useCallback, useEffect, useState } from 'react'
import type { UseProjection, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-token-meter/client'
import { contextOccupancy, formatTokens } from './context-helpers.ts'
import css from './styles.module.css'

/** Chat store state shape. */
interface ChatStoreState {
  view: string | null
}

/** Chat store actions shape. */
interface ChatActions {
  setView: (view: string) => void
}

/** Ring geometry. */
const RADIUS = 5.5
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const TRAJECTORY_VIEW_ID = 'trajectory'

/** Panel legend rows. */
const ROWS = [
  { key: 'systemTokens' as const, label: 'context.system', color: css.colorSystem },
  { key: 'toolsTokens' as const, label: 'context.tools', color: css.colorTools },
  { key: 'messageTokens' as const, label: 'context.messages', color: css.colorMessages },
]

/** Props for the header utilities slot. */
export interface FleetContextMeterWithToggleProps {
  useProjection: UseProjection
  useStore: SnapshotSelectorHook<ChatStoreState>
  actions: ChatActions
}

/**
 * Context ring: hover shows breakdown panel, click toggles between
 * chat and trajectory views.
 */
export function FleetContextMeterWithToggle({ useProjection, useStore, actions }: FleetContextMeterWithToggleProps) {
  const pressure = useProjection('contextPressure')
  const breakdown = useProjection('contextBreakdown')
  const [open, setOpen] = useState(false)
  const context = contextOccupancy(pressure)
  const currentView = useStore(s => s.view)
  const isTrajectory = currentView === TRAJECTORY_VIEW_ID

  useEffect(() => {
    if (context === null && open) setOpen(false)
  }, [context, open])

  const handleClick = useCallback(() => {
    if (isTrajectory) {
      actions.setView('')
    } else {
      actions.setView(TRAJECTORY_VIEW_ID)
    }
  }, [isTrajectory, actions])

  if (context === null) return null
  const percent = context.percent

  const breakdownTotal = breakdown === undefined
    ? 0
    : breakdown.systemTokens + breakdown.toolsTokens + breakdown.messageTokens
  const segments = breakdown !== undefined && breakdownTotal > 0
    ? ROWS.map(row => ({
        key: row.key,
        color: row.color,
        width: percent * breakdown[row.key] / breakdownTotal,
      })).filter(s => s.width > 0)
    : []

  return (
    <span className={css.contextIconRoot}>
      <button
        type="button"
        className={css.contextIconTrigger}
        onClick={handleClick}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        aria-label={`Context ${percent}% — click to toggle view`}
        title={isTrajectory ? 'Click to switch to Chat' : 'Click to switch to Trajectory'}
      >
        <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden>
          <circle className={css.track} cx="7" cy="7" r={RADIUS} />
          <circle
            className={css.fill}
            cx="7" cy="7" r={RADIUS}
            strokeDasharray={`${CIRCUMFERENCE * percent / 100} ${CIRCUMFERENCE}`}
            transform="rotate(-90 7 7)"
          />
        </svg>
      </button>
      {open && (
        <div className={css.panel}>
          <div className={css.header}>
            <span className={css.percent}>{percent}%</span>
            <span className={css.figures}>
              {`~${formatTokens(context.usedTokens)} / ${formatTokens(context.contextWindow)}`}
            </span>
          </div>
          {segments.length > 0 && (
            <div className={css.bar}>
              {segments.map(s => (
                <div
                  key={s.key}
                  className={`${css.segment} ${s.color}`}
                  style={{ width: `${s.width}%` }}
                />
              ))}
            </div>
          )}
          {breakdown !== undefined && (
            <dl className={css.rows}>
              {ROWS.map(row => (
                <div key={row.key} className={css.row}>
                  <dt>
                    <span className={`${css.swatch} ${row.color}`} />
                    {row.label}
                  </dt>
                  <dd>{`~${formatTokens(breakdown[row.key])}`}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className={css.contextIconHint}>
            Click ring → {isTrajectory ? 'Chat' : 'Trajectory'}
          </div>
        </div>
      )}
    </span>
  )
}
