#!/usr/bin/env node

/**
 * prepare.mjs — Pre-pack script for @hydra/dsh-fleet
 *
 * This script:
 * 1. Copies the latest plugins from the source directory
 * 2. Copies the latest skins from the source directory
 * 3. Validates the cordis.patch.yml
 * 4. Creates a summary of included plugins
 */

import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const SOURCE_ROOT = join(ROOT, '..', '..')
const PLUGINS_SOURCE = join(SOURCE_ROOT, 'plugins')
const SKINS_SOURCE = join(SOURCE_ROOT, 'skins')
const PLUGINS_TARGET = join(ROOT, 'plugins')
const SKINS_TARGET = join(ROOT, 'skins')

console.log('🔧 Preparing @hydra/dsh-fleet for packaging...\n')

// 1. Copy plugins
console.log('📦 Copying plugins...')
if (existsSync(PLUGINS_SOURCE)) {
  mkdirSync(PLUGINS_TARGET, { recursive: true })
  cpSync(PLUGINS_SOURCE, PLUGINS_TARGET, { recursive: true })
  console.log('   ✅ Plugins copied')
} else {
  console.log('   ⚠️  Plugins source not found, using existing')
}

// 2. Copy skins
console.log('🎨 Copying skins...')
if (existsSync(SKINS_SOURCE)) {
  mkdirSync(SKINS_TARGET, { recursive: true })
  cpSync(SKINS_SOURCE, SKINS_TARGET, { recursive: true })
  console.log('   ✅ Skins copied')
} else {
  console.log('   ⚠️  Skins source not found, using existing')
}

// 3. Validate cordis.patch.yml
console.log('\n📋 Validating cordis.patch.yml...')
const patchPath = join(ROOT, 'cordis.patch.yml')
if (existsSync(patchPath)) {
  const patchContent = readFileSync(patchPath, 'utf-8')
  const pluginCount = (patchContent.match(/^- id:/gm) || []).length
  console.log(`   ✅ Found ${pluginCount} plugin entries`)
} else {
  console.log('   ❌ cordis.patch.yml not found')
  process.exit(1)
}

// 4. Generate plugin summary
console.log('\n📝 Generating plugin summary...')
const plugins = existsSync(PLUGINS_TARGET)
  ? require('node:fs').readdirSync(PLUGINS_TARGET).filter(f => !f.startsWith('.'))
  : []
const skins = existsSync(SKINS_TARGET)
  ? require('node:fs').readdirSync(SKINS_TARGET).filter(f => !f.startsWith('.'))
  : []

const summary = `# @hydra/dsh-fleet — Included Plugins

## Plugins (${plugins.length})
${plugins.map(p => `- ${p}`).join('\n')}

## Skins (${skins.length})
${skins.map(s => `- ${s}`).join('\n')}

Generated: ${new Date().toISOString()}
`

writeFileSync(join(ROOT, 'INCLUDED.md'), summary)
console.log('   ✅ Summary written to INCLUDED.md')

console.log('\n✅ Pre-pack preparation complete!')
