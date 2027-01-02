/**
 * Shared domain view mappers for the fleet plugin HTTP surfaces
 * (`fleet-settings`, `ui-fleet-sidebar`, `fleet-agent`).
 *
 * Dependency-free by design: uses structural interfaces so `src/` stays
 * decoupled from concrete plugin implementations.
 * @module @hydra/dsh-fleet/view-mappers
 */

/** Public read view of a fleet-agent profile (no private key material). */
export interface AgentView {
  agentId: string
  name: string
  role: string
  status: string
  claimRole?: string
  cwd?: string
  tier?: string
  provider?: string
  model?: string
  promptFile?: string
  avatar?: string
  enabled: boolean
  createdAt: number
  publicKey: string
}

/** Structural input accepted by {@link toAgentView}. */
export interface AgentProfileLike {
  agentId: string
  name: string
  role: string
  status: string
  claimRole?: string | undefined
  cwd?: string | undefined
  tier?: string | undefined
  provider?: string | undefined
  model?: string | undefined
  promptFile?: string | undefined
  avatar?: string | undefined
  enabled: boolean
  createdAt: number
  publicKey: string
}

/** Project a fleet-agent profile to its public HTTP view. */
export function toAgentView(profile: AgentProfileLike): AgentView {
  return {
    agentId: profile.agentId,
    name: profile.name,
    role: profile.role,
    status: profile.status,
    ...(profile.claimRole !== undefined ? { claimRole: profile.claimRole } : {}),
    ...(profile.cwd !== undefined ? { cwd: profile.cwd } : {}),
    ...(profile.tier !== undefined ? { tier: profile.tier } : {}),
    ...(profile.provider !== undefined ? { provider: profile.provider } : {}),
    ...(profile.model !== undefined ? { model: profile.model } : {}),
    ...(profile.promptFile !== undefined ? { promptFile: profile.promptFile } : {}),
    ...(profile.avatar !== undefined ? { avatar: profile.avatar } : {}),
    enabled: profile.enabled,
    createdAt: profile.createdAt,
    publicKey: profile.publicKey,
  }
}

/** One session row rendered by fleet-settings and ui-fleet-sidebar. */
export interface SessionRow {
  id: string
  title?: string
  agentPreset?: string
  origin?: 'subagent'
  cwd?: string
  status: 'running' | 'done' | 'idle'
  hasActivity: boolean
  createdAt: number
  updatedAt: number
}

/** Structural input accepted by {@link toSessionRow}. */
export interface SessionLedgerEntryLike {
  id: string
  header: {
    cwd?: string | undefined
    createdAt: number
  }
  title?: string | undefined
  agentPreset?: string | undefined
  origin?: 'subagent' | undefined
  status: 'running' | 'done' | 'idle'
  hasActivity: boolean
  updatedAt: number
}

/** Project a session ledger entry to its HTTP row representation. */
export function toSessionRow(entry: SessionLedgerEntryLike): SessionRow {
  return {
    id: entry.id,
    ...(entry.title !== undefined ? { title: entry.title } : {}),
    ...(entry.agentPreset !== undefined ? { agentPreset: entry.agentPreset } : {}),
    ...(entry.origin !== undefined ? { origin: entry.origin } : {}),
    ...(entry.header.cwd !== undefined ? { cwd: entry.header.cwd } : {}),
    status: entry.status,
    hasActivity: entry.hasActivity,
    createdAt: entry.header.createdAt,
    updatedAt: entry.updatedAt,
  }
}

/** Structural teams service surface accepted by {@link teamList}. */
export interface TeamListServiceLike<
  TTeam extends { id: string } = { id: string },
  TRoom extends { id: string; memberIds: string[] } = { id: string; memberIds: string[] },
  TGrant = unknown,
> {
  listTeams(): TTeam[]
  listRooms(teamId?: string): TRoom[]
  effectiveGrants(agentId: string, roomId: string): TGrant
}

/** Teams + rooms + members + effective grants read view. */
export interface TeamListView<TTeam = unknown, TRoom = unknown, TGrant = unknown> {
  ok: true
  teams: Array<{
    team: TTeam
    rooms: Array<{
      room: TRoom
      members: string[]
      grants: Record<string, TGrant>
    }>
  }>
}

/** Build the teams + rooms + members + effective grants read view. */
export function teamList<
  TTeam extends { id: string },
  TRoom extends { id: string; memberIds: string[] },
  TGrant,
>(service: TeamListServiceLike<TTeam, TRoom, TGrant>): TeamListView<TTeam, TRoom, TGrant> {
  return {
    ok: true,
    teams: service.listTeams().map(team => ({
      team,
      rooms: service.listRooms(team.id).map(room => {
        const grants: Record<string, TGrant> = {}
        for (const agentId of room.memberIds) grants[agentId] = service.effectiveGrants(agentId, room.id)
        return { room, members: room.memberIds, grants }
      }),
    })),
  }
}
