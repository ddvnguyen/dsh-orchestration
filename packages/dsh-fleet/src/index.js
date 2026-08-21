/**
 * @hydra/dsh-fleet — Fleet orchestration plugins for DeepSeek Harness.
 *
 * This package bundles all fleet orchestration plugins:
 * - fleet-agent: Agent identity, profiles, admin API
 * - fleet-teams: Teams, rooms, grants
 * - fleet-teams-ui: Teams UI components
 * - fleet-board: Fleet activity feed
 * - fleet-budget: Budget management
 * - fleet-policy: Policy enforcement
 * - fleet-settings: Fleet settings UI
 * - fleet-schedule: Heartbeat management
 * - fleet-datasource: TEST/PROD data switching
 * - ui-fleet-sidebar: Fleet sidebar icons
 * - ui-fleet-settings: Fleet settings panel
 * - ui-fleet-ui-overrides: Context ring toggle, stats line
 *
 * Also includes the Hydra Fleet skin:
 * - dsh-hydra-skin: Optimized UI with context ring toggle
 *
 * @module @hydra/dsh-fleet
 */

// This package is a bundle — the actual plugins are loaded from the
// plugins/ directory via cordis.patch.yml. This file exists only for
// npm package metadata and does not need to export anything.

export const name = '@hydra/dsh-fleet'
export const version = '1.0.0'
