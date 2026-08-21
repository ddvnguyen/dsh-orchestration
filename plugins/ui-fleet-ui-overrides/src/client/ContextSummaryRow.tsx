/**
 * ContextSummaryRow — sticky trajectory header row with context breakdown.
 *
 * Shows:
 * - Line 1: Context percentage + full-width colored progress bar
 * - Line 2: Breakdown labels with colored dots
 * - Line 3: Full status line (turns, steps, LLM time, Token In/Out)
 *
 * @module @hydra/dsh-fleet-ui-overrides/client
 */

import { memo, useEffect, useState } from 'react'
import { formatTokens, formatDuration } from './FleetStatsLine.tsx'
import css from './styles.module.css'

/** Whole-log billed usage share. */
export interface TrajectoryUsageShare {
  inputTokens?: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  outputTokens?: number
}

/** Approximate context occupancy share. */
export interface TrajectoryPressureShare {
  projectedTokens?: number
  contextWindow?: number
}

/** Context breakdown share. */
export interface TrajectoryBreakdownShare {
  systemTokens?: number
  toolsTokens?: number
  messageTokens?: number
}

/** Session stats share. */
export interface TrajectoryStatsShare {
  turns?: number
  steps?: number
  llmMs?: number
}

/** Props: the trajectory owner's summary share. */
export interface ContextSummaryRowProps {
  usage?: TrajectoryUsageShare
  pressure?: TrajectoryPressureShare
  breakdown?: TrajectoryBreakdownShare
  stats?: TrajectoryStatsShare
}

/**
 * Context summary row with colored progress bar, breakdown, and status line.
 */
export const ContextSummaryRow = memo(function ContextSummaryRow(
  { usage, pressure, breakdown, stats }: ContextSummaryRowProps,
) {
  const used = pressure?.projectedTokens
  const windowSize = pressure?.contextWindow
  const systemTokens = breakdown?.systemTokens ?? 0
  const toolsTokens = breakdown?.toolsTokens ?? 0
  const messageTokens = breakdown?.messageTokens ?? 0
  const turns = stats?.turns ?? 0
  const steps = stats?.steps ?? 0
  const llmMs = stats?.llmMs ?? 0

  // Get toolMs — read from bottom status line which has full sessionStats
  const [toolMs, setToolMs] = useState(0)
  useEffect(() => {
    const readToolMs = () => {
      const el = document.querySelector('[data-fleet-stats-line]')
      if (!el) return
      const text = el.textContent || ''
      const match = text.match(/Tools\s+(\d+)m(\d+(?:\.\d+)?)s/)
      if (match) {
        setToolMs(parseInt(match[1]) * 60000 + parseFloat(match[2]) * 1000)
        return
      }
      const matchSec = text.match(/Tools\s+(\d+(?:\.\d+)?)s/)
      if (matchSec) {
        setToolMs(parseFloat(matchSec[1]) * 1000)
      }
    }
    readToolMs()
    const interval = setInterval(readToolMs, 1000)
    return () => clearInterval(interval)
  }, [])

  if (used === undefined && windowSize === undefined) return null

  const percent = (used !== undefined && windowSize !== undefined)
    ? Math.min(100, Math.round(used / windowSize * 100))
    : 0

  const total = systemTokens + toolsTokens + messageTokens

  // Calculate segment widths - bar fills to context percent, segments fill proportionally within
  const systemWidth = total > 0 ? (systemTokens / used) * percent : 0
  const toolsWidth = total > 0 ? (toolsTokens / used) * percent : 0
  const messagesWidth = total > 0 ? (messageTokens / used) * percent : 0

  // Token In/Out — usage.inputTokens is already the sum (uncachedInputTokens + cacheReadTokens + cacheWriteTokens)
  const input = usage?.inputTokens ?? 0
  const output = usage?.outputTokens ?? 0
  const cacheRead = usage?.cacheReadTokens ?? 0
  const cacheHit = input > 0 && cacheRead > 0 ? Math.round(cacheRead / input * 100) : null

  return (
    <div className={css.contextSummaryRow} data-trajectory-context-summary>
      {/* Line 1: Context percentage + progress bar */}
      <div className={css.contextSummaryLine1}>
        <span className={css.contextPercent}>Context {percent}%</span>
        <div className={css.contextProgressBar}>
          {systemWidth > 0 && (
            <div className={`${css.progressSegment} ${css.segSystem}`} style={{ width: `${systemWidth}%` }} />
          )}
          {toolsWidth > 0 && (
            <div className={`${css.progressSegment} ${css.segTools}`} style={{ width: `${toolsWidth}%` }} />
          )}
          {messagesWidth > 0 && (
            <div className={`${css.progressSegment} ${css.segMessages}`} style={{ width: `${messagesWidth}%` }} />
          )}
        </div>
        <span className={css.contextTokens}>{formatTokens(used)} / {formatTokens(windowSize)}</span>
      </div>

      {/* Line 2: Breakdown with colored dots */}
      {total > 0 && (
        <div className={css.contextSummaryLine2}>
          {systemTokens > 0 && (
            <span className={css.breakdownItem}>
              <span className={`${css.breakdownDot} ${css.dotSystem}`} />
              System prompt ~{formatTokens(systemTokens)}
            </span>
          )}
          {toolsTokens > 0 && (
            <span className={css.breakdownItem}>
              <span className={`${css.breakdownDot} ${css.dotTools}`} />
              Tools ~{formatTokens(toolsTokens)}
            </span>
          )}
          {messageTokens > 0 && (
            <span className={css.breakdownItem}>
              <span className={`${css.breakdownDot} ${css.dotMessages}`} />
              Messages ~{formatTokens(messageTokens)}
            </span>
          )}
        </div>
      )}

      {/* Line 3: Full status line */}
      <div className={css.contextSummaryLine3}>
        {turns > 0 && (
          <span>{turns} turns · {steps} steps</span>
        )}
        {llmMs > 0 && <span>LLM {formatDuration(llmMs)}</span>}
        {toolMs > 0 && <span>Tools {formatDuration(toolMs)}</span>}
        {input > 0 && (
          <span>Total Token In {formatTokens(input)}{cacheHit !== null ? ` (${formatTokens(cacheRead)} cache ${cacheHit}%)` : ''}</span>
        )}
        {output > 0 && <span>Out {formatTokens(output)}</span>}
      </div>
    </div>
  )
})
