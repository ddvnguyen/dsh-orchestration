/**
 * NexusStatsLine — status line for the composer dock
 *
 * Shows different content per view:
 * - Trajectory: Token In/Out
 * - Chat: Context % and Cache %
 *
 * @module @hydra/nexus-ui/client
 */

import { Fragment, memo, useEffect, useState, useMemo } from 'react'
import type {
  ConversationSnapshot,
  UseProjection,
} from '@deepseek-ai/dsh-client-runtime/client'
import type { SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-session-stats/client'
import type {
  ContextPressureProjection,
  TokenUsageProjection,
} from '@deepseek-ai/dsh-token-meter/client'
import css from './styles.module.css'

/** Compact token count: 517 / 12.2K / 517K / 1.2M */
export function formatTokens(n: number): string {
  const scaled = (v: number): string =>
    v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10)
  if (n < 1_000) return String(n)
  if (n < 1_000_000) return `${scaled(n / 1_000)}K`
  return `${scaled(n / 1_000_000)}M`
}

/** Compact duration: 45.2s under a minute, 13m50s from there on. */
export function formatDuration(ms: number): string {
  const s = ms / 1_000
  if (s < 60) return `${Math.round(s * 10) / 10}s`
  const whole = Math.round(s)
  return `${Math.floor(whole / 60)}m${whole % 60}s`
}

/** Sum the three disjoint prompt-side billing buckets. */
export function billedInputTokens(usage: TokenUsageProjection): number {
  return usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
}

/** Cache-hit share of prompt-side input over the whole durable log. */
export function cacheHitPercent(usage: TokenUsageProjection): number | null {
  const denominator = billedInputTokens(usage)
  return denominator === 0
    ? null
    : Math.round(usage.cacheReadTokens / denominator * 100)
}

export interface ContextOccupancy {
  usedTokens: number
  contextWindow: number
  percent: number
}

/** Approximate context occupancy */
export function contextOccupancy(
  pressure: ContextPressureProjection | undefined,
): ContextOccupancy | null {
  const usedTokens = pressure?.projectedTokens ?? pressure?.pressureTokens
  if (usedTokens === undefined || pressure?.contextWindow === undefined) return null
  return {
    usedTokens,
    contextWindow: pressure.contextWindow,
    percent: Math.min(100, Math.round(usedTokens / pressure.contextWindow * 100)),
  }
}

/** Window-scoped fold fallback */
interface WindowStats {
  turns: number
  steps: number
  llmMs: number
  toolMs: number
}

function deriveWindowStats(nodes: ConversationSnapshot['nodes']): WindowStats {
  const turns = new Set<number>()
  let steps = 0
  let llmMs = 0
  let toolMs = 0
  for (const node of nodes) {
    if (node.kind === 'tool-result') {
      if (node.callTime !== null) toolMs += Math.max(0, node.time - node.callTime)
      continue
    }
    if (node.kind !== 'assistant') continue
    turns.add(node.turn)
    steps += 1
    if (node.timing !== undefined && node.timing.stepStartTime !== null) {
      llmMs += Math.max(0, node.timing.completedTime - node.timing.stepStartTime)
    }
  }
  return { turns: turns.size, steps, llmMs, toolMs }
}

export interface NexusStatsLineProps {
  useSession: SnapshotSelectorHook<ConversationSnapshot>
  useProjection: UseProjection
}

/**
 * The nexus status line. Shows context/cache in chat view,
 * token in/out in trajectory view.
 */
export const NexusStatsLine = memo(function NexusStatsLine(
  { useSession, useProjection }: NexusStatsLineProps,
) {
  const settledNodes = useSession(s => s.chat.legacy.nodes)
  const usage = useProjection('tokenUsage')
  const pressure = useProjection('contextPressure')
  const projected = useProjection('sessionStats')
  const stats = useMemo(
    () => projected ?? deriveWindowStats(settledNodes),
    [projected, settledNodes],
  )

  // Detect if we're in trajectory view
  const [isTrajectory, setIsTrajectory] = useState(false)

  useEffect(() => {
    const checkView = () => {
      const hasTrajectory = document.querySelector('[data-trajectory-context-summary]') !== null
      setIsTrajectory(hasTrajectory)
    }
    checkView()
    const interval = setInterval(checkView, 500)
    return () => clearInterval(interval)
  }, [])

  const groups: string[] = []

  // Turns · Steps
  if (stats.steps > 0) {
    groups.push(
      `${stats.turns} ${stats.turns === 1 ? 'turn' : 'turns'} · `
      + `${stats.steps} ${stats.steps === 1 ? 'step' : 'steps'}`,
    )
  }

  // LLM · Tools time
  const durations: string[] = []
  if (stats.llmMs > 0) durations.push(`LLM ${formatDuration(stats.llmMs)}`)
  if (stats.toolMs > 0) durations.push(`Tools ${formatDuration(stats.toolMs)}`)
  if (durations.length > 0) groups.push(durations.join(' · '))

  if (isTrajectory) {
    // Trajectory view: show Token In/Out
    if (usage !== undefined
      && (billedInputTokens(usage) > 0 || usage.outputTokens > 0)) {
      const input = billedInputTokens(usage)
      const output = usage.outputTokens
      const cacheRead = usage.cacheReadTokens
      const cacheHit = cacheHitPercent(usage)
      const inputStr = cacheHit !== null
        ? `Total Token In ${formatTokens(input)} (${formatTokens(cacheRead)} cache ${cacheHit}%)`
        : `Total Token In ${formatTokens(input)}`
      groups.push(inputStr)
      groups.push(`Out ${formatTokens(output)}`)
    }
  } else {
    // Chat view: show Context % and Cache %
    const occupancy = contextOccupancy(pressure)
    if (occupancy !== null) {
      groups.push(`Context: ${occupancy.percent}% (${formatTokens(occupancy.usedTokens)}/${formatTokens(occupancy.contextWindow)})`)
    }
    if (usage !== undefined) {
      const cacheHit = cacheHitPercent(usage)
      if (cacheHit !== null) groups.push(`Cache: ${cacheHit}%`)
    }
  }

  if (groups.length === 0) return null

  return (
    <div className={css.statsRow} data-nexus-stats-line>
      {groups.map((group, i) => (
        <Fragment key={group}>
          {i > 0 && <><span className={css.statsSep} aria-hidden>|</span>{' '}</>}
          <span>{group}</span>
        </Fragment>
      ))}
    </div>
  )
})
