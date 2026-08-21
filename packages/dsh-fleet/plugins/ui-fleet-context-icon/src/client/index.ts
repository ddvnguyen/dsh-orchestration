/**
 * ui-fleet-context-icon — replaces the default context ring with one that
 * has both hover panel AND click-to-toggle trajectory view.
 *
 * Registers in `conversation.session.header.utilities` which has store access.
 *
 * @module @hydra/dsh-fleet-context-icon/client
 */

import { useCallback, useEffect, useState } from 'react'
import type { UseProjection, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-runtime/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-token-meter/client'

/** Chat store state shape. */
interface ChatStoreState {
  view: string | null
}

/** Chat store actions shape. */
interface ChatActions {
  setView: (draft: ChatStoreState, view: string) => void
}

/** Ring geometry. */
const RADIUS = 5.5
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const TRAJECTORY_VIEW_ID = 'trajectory'
const READING_SLOT = '\u0000'

/** Panel legend rows. */
const ROWS = [
  { key: 'systemTokens', label: 'system', color: '#6b91a8' },
  { key: 'toolsTokens', label: 'tools', color: '#a78bfa' },
  { key: 'messageTokens', label: 'messages', color: '#3b82f6' },
] as const

/** Compact token count. */
function formatTokens(n: number): string {
  if (n < 1_000) return String(n)
  if (n < 1_000_000) return `${Math.round(n / 1_000)}K`
  return `${Math.round(n / 1_000_000)}M`
}

/** Context occupancy helper. */
function contextOccupancy(pressure: { projectedTokens?: number; pressureTokens?: number; contextWindow?: number } | undefined) {
  if (pressure === undefined) return null
  const usedTokens = pressure.projectedTokens ?? pressure.pressureTokens
  if (usedTokens === undefined || pressure.contextWindow === undefined) return null
  return {
    usedTokens,
    contextWindow: pressure.contextWindow,
    percent: Math.min(100, Math.round(usedTokens / pressure.contextWindow * 100)),
  }
}

/** Props for the context icon. */
export interface ContextIconProps {
  useProjection: UseProjection
  useStore: SnapshotSelectorHook<ChatStoreState>
  actions: ChatActions
}

/** Context ring icon with hover panel and click-to-toggle. */
export function ContextIcon({ useProjection, useStore, actions }: ContextIconProps) {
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
      actions.setView({ view: currentView }, '')
    } else {
      actions.setView({ view: currentView ?? '' }, TRAJECTORY_VIEW_ID)
    }
  }, [currentView, isTrajectory, actions])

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
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={handleClick}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        aria-label={`Context ${percent}% — click to toggle view`}
        style={{
          display: 'grid', placeItems: 'center', width: 28, height: 28,
          border: 'none', borderRadius: '999px', background: 'transparent',
          color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer',
        }}
      >
        <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden>
          <circle fill="none" stroke="var(--dsw-alias-border-l3)" strokeWidth="2" cx="7" cy="7" r={RADIUS} />
          <circle
            fill="none" stroke="var(--dsw-alias-label-tertiary)" strokeWidth="2" strokeLinecap="round"
            cx="7" cy="7" r={RADIUS}
            strokeDasharray={`${CIRCUMFERENCE * percent / 100} ${CIRCUMFERENCE}`}
            transform="rotate(-90 7 7)"
          />
        </svg>
      </button>
      {open && (
        <div style={{
          position: 'absolute', bottom: 'calc(100% + 8px)', right: 0, zIndex: 100,
          boxSizing: 'border-box', width: 264, padding: 12,
          border: '1px solid var(--dsw-alias-border-inverted)', borderRadius: 12,
          background: 'var(--dsw-specific-menu)', boxShadow: 'var(--dsw-shadow-lv3)',
          fontSize: 12, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <span style={{ fontWeight: 500, color: 'var(--dsw-alias-label-primary)' }}>{percent}%</span>
            <span style={{ marginLeft: 'auto', fontWeight: 500, fontVariantNumeric: 'tabular-nums', color: 'var(--dsw-alias-label-primary)' }}>
              {`~${formatTokens(context.usedTokens)} / ${formatTokens(context.contextWindow)}`}
            </span>
          </div>
          {segments.length > 0 && (
            <div style={{ display: 'flex', gap: 1, height: 4, borderRadius: 999, background: 'var(--dsw-alias-interactive-bg-hover)', overflow: 'hidden', marginBottom: 8 }}>
              {segments.map(s => (
                <div key={s.key} style={{ flex: 'none', minWidth: 2, height: '100%', borderRadius: 1, background: s.color, width: `${s.width}%` }} />
              ))}
            </div>
          )}
          {breakdown !== undefined && (
            <dl style={{ margin: '6px 0 0' }}>
              {ROWS.map(row => (
                <div key={row.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '2px 0' }}>
                  <dt style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: row.color }} />
                    {row.label}
                  </dt>
                  <dd style={{ margin: 0, fontVariantNumeric: 'tabular-nums', color: 'var(--dsw-alias-label-primary)' }}>
                    {`~${formatTokens(breakdown[row.key])}`}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--dsw-alias-border-secondary)', fontSize: 10, color: 'var(--dsw-alias-text-secondary)' }}>
            Click ring to switch to {isTrajectory ? 'Chat' : 'Trajectory'} view
          </div>
        </div>
      )}
    </span>
  )
}
