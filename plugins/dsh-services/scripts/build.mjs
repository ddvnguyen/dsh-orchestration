/**
 * Build @ddvnguyen/dsh-services for publish:
 * - `lib/index.js`: host plugin + core model, bundled to one ESM file (node
 *   builtins external, no runtime dependencies).
 * - `lib/client.js`: the browser bundle, copied verbatim (hand-written in the
 *   ModuleLoader closure-factory format; no transformation needed).
 *
 * Requires esbuild on PATH or via ESBUILD_BIN.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const esbuild = process.env.ESBUILD_BIN ?? 'esbuild'

mkdirSync(join(root, 'lib'), { recursive: true })
execFileSync(esbuild, [
  join(root, 'src/plugin.ts'),
  '--bundle',
  '--format=esm',
  '--platform=node',
  '--target=node22',
  `--outfile=${join(root, 'lib/index.js')}`,
], { stdio: 'inherit' })
copyFileSync(join(root, 'src/client.js'), join(root, 'lib/client.js'))
console.log('dsh-services: built lib/index.js and lib/client.js')
