/**
 * FleetContextMeter — context ring in chatbox with hover panel AND click-to-toggle.
 * Uses a global event to communicate with the session component for view switching.
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { useCallback, useEffect, useState } from 'react'
import type { UseProjection } from '@deepseek-ai/dsh-client-runtime/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-token-meter/client'
import { contextOccupancy, formatTokens } from './context-helpers.ts'
import css from './styles.module.css'

/** Ring geometry. */
const RADIUS = 5.5
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Panel legend rows. */
const ROWS = [
  { key: 'systemTokens', label: 'context.system', color: css.colorSystem },
  { key: 'toolsTokens', label: 'context.tools', color: css.colorTools },
  { key: 'messageTokens', label: 'context.messages', color: css.colorMessages },
] as const

/** Props for the context ring. */
export interface FleetContextMeterProps {
  useProjection: UseProjection
  t: TranslateNS<'conversation'>
}

/**
 * Context ring: hover shows breakdown panel, click dispatches
 * 'fleet-toggle-view' event to switch between chat and trajectory.
 */
export function FleetContextMeter({ useProjection, t }: FleetContextMeterProps) {
  const pressure = useProjection('contextPressure')
  const breakdown = useProjection('contextBreakdown')
  const [open, setOpen] = useState(false)
  const context = contextOccupancy(pressure)

  useEffect(() => {
    if (context === null && open) setOpen(false)
  }, [context, open])

  /** Dispatch event to toggle view — handled by ViewToggleBridge. */
  const handleClick = useCallback(() => {
    window.dispatchEvent(new CustomEvent('fleet-toggle-view'))
  }, [])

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
    <span className={css.root}>
      <button
        type="button"
        className={css.trigger}
        onClick={handleClick}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        aria-label="Context ring — click to toggle view"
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
        <div className={css.panel} role="dialog">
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
        </div>
      )}
    </span>
  )
}
