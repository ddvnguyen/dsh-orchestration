/**
 * @hydra/dsh-fleet-ui-overrides — server half, intentionally minimal.
 * @module @hydra/dsh-fleet-ui-overrides
 */

import type { Context } from '@deepseek-ai/cordis'

export const name = 'ui-fleet-ui-overrides'
export const inject: string[] = []

export function apply(ctx: Context): void {
  ctx.logger.info('ui-fleet-ui-overrides: server half loaded')
}
