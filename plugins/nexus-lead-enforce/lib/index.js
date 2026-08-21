// nexus-lead-enforce — enforcement surface for the DSH V3 Nexus Lead.
//
// Implements team/leader-contract.md §0 (mechanism, not prose):
//   1. Every `nexus-lead` session is started in the `read-only` file sandbox,
//      so write/edit are denied (FS_SANDBOX_DENIED) and the lead physically
//      cannot edit implementation source or run builds.
//   2. Exposes `nexus_housekeeping_write` — the lead's ONLY write path — scoped
//      to `<cwd>/state/**` and files named `SIGNED-CONTRACT*`. It writes via
//      node:fs (bypassing the sandbox fence on purpose, but only for those
//      allowed prefixes), preserving the lead's mandated bookkeeping while
//      leaving every implementation path read-only.
//
// Host-plane Cordis plugin. Add a row to your profile `cordis.patch.yml`:
//   - insert:
//       - id: nexus-lead-enforce
//         name: nexus-lead-enforce

import { writeFile, appendFile, mkdir } from 'node:fs/promises'
import { dirname, resolve, relative } from 'node:path'
import { defineTool } from '@deepseek-ai/dsh-tools'

export const name = 'nexus-lead-enforce'
export const inject = ['sandboxPolicy', 'tools']

const ALLOWED_DIR_PREFIXES = ['state']
const ALLOWED_BASENAME_PREFIXES = ['SIGNED-CONTRACT']

function isAllowed(abs, cwd) {
  const root = resolve(cwd)
  const rel = relative(root, abs)
  if (rel === '' || rel.startsWith('..') || resolve(abs) !== abs) return false
  const parts = rel.split('/').filter(Boolean)
  if (ALLOWED_DIR_PREFIXES.includes(parts[0])) return true
  const base = parts[parts.length - 1] ?? ''
  return ALLOWED_BASENAME_PREFIXES.some((p) => base.startsWith(p))
}

export function apply(ctx) {
  // 1) Enforce read-only for nexus-lead sessions.
  ctx.on(
    'session/created',
    (session) => {
      if (session?.header?.agentPreset !== 'nexus-lead') return
      try {
        ctx.sandboxPolicy.setSandboxMode(session, 'read-only')
        ctx.logger?.info?.(
          '[nexus-lead-enforce] session %s → read-only sandbox',
          session.header?.id ?? '?',
        )
      } catch (err) {
        ctx.logger?.warn?.(
          '[nexus-lead-enforce] could not set read-only: %s',
          err?.message ?? err,
        )
      }
    },
    { global: true },
  )

  // 2) Scoped housekeeping writer — the lead's only write path.
  const disposeTool = ctx.tools.register(
    defineTool({
      name: 'nexus_housekeeping_write',
      description:
        'Write a fleet-lead housekeeping artifact — the ONLY write path available to the Nexus Lead. ' +
        'Restricted to the session `state/` directory and files whose name starts with `SIGNED-CONTRACT` ' +
        '(e.g. state/latest-status.md, SIGNED-CONTRACT-470.md). Use it for the status notebook and contract ' +
        'signing only; never for implementation source. Refused paths return an error.',
      parameters: {
        path: {
          type: 'string',
          required: true,
          description:
            "Path relative to the session cwd, e.g. 'state/latest-status.md' or 'SIGNED-CONTRACT-470.md'. Must resolve under <cwd>/state/ or match SIGNED-CONTRACT*.",
        },
        content: {
          type: 'string',
          required: true,
          description: 'Full file content to write.',
        },
        append: {
          type: 'boolean',
          required: false,
          description: 'If true, append to the file instead of overwriting it.',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            path: { type: 'string' },
          },
        },
        render: (_args, value) => [
          {
            type: 'text',
            text: value.ok
              ? `wrote housekeeping file ${value.path}`
              : `housekeeping write failed: ${value.path}`,
          },
        ],
      },
      isConcurrencySafe: () => true,
      async execute(args, exec) {
        const session = exec?.agent?.session ?? exec?.session
        const cwd = session?.header?.cwd
        if (!cwd) throw new Error('nexus_housekeeping_write: no session cwd available')
        const abs = resolve(cwd, args.path)
        if (!isAllowed(abs, cwd)) {
          throw new Error(
            `nexus_housekeeping_write: path "${args.path}" is not within an allowed housekeeping location ` +
              '(state/ or SIGNED-CONTRACT*). Refused.',
          )
        }
        await mkdir(dirname(abs), { recursive: true })
        if (args.append) {
          await appendFile(abs, args.content)
        } else {
          await writeFile(abs, args.content)
        }
        return { ok: true, path: abs }
      },
    }),
  )

  return () => disposeTool?.()
}
