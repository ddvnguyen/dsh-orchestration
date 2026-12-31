#!/usr/bin/env node
/**
 * lazy-smoke.mjs — smoke test for the dsh-codemode-lazy-sdk bundle.
 *
 * Run from the INSTALLED bundle root on a DSH host, where
 * node_modules/@deepseek-ai/dsh-tool-registry-ptc is symlinked into the
 * running release workspace (see README "Dependencies"):
 *
 *     node scripts/lazy-smoke.mjs
 *
 * Checks:
 *   1. plugin shape — name / inject / apply exports
 *   2. the symlinked PTC package loads and renderToolsSdk renders sample schemas
 *   3. the lazy projection (usage instructions + compact index) stays smaller
 *      than the full generated SDK for the same schemas
 *
 * Exits nonzero on the first failed check. Re-run after every DSH release
 * upgrade — the symlinked API may drift.
 */

const results = [];
async function check(label, fn) {
  try {
    const detail = await fn();
    results.push({ ok: true, label, detail: detail ?? '' });
  } catch (err) {
    results.push({ ok: false, label, detail: err && err.message ? err.message : String(err) });
  }
}

// Sample schemas: one single-arg tool, one two-required-arg tool.
const schemas = [
  {
    name: 'read',
    description: 'Read a file from the workspace.',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    output: { schema: { type: 'string' } },
  },
  {
    name: 'write',
    description: 'Write content to a file, creating parents as needed.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
    },
    output: { schema: { type: 'string' } },
  },
];

let plugin;
let renderToolsSdk;
let fullSdk = '';

await check('import plugin module (../lib/index.js)', async () => {
  try {
    plugin = await import('../lib/index.js');
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND') {
      throw new Error('cannot resolve @deepseek-ai/dsh-tool-registry-ptc — run from the installed bundle root (README "Dependencies")');
    }
    throw err;
  }
  return `loaded [${Object.keys(plugin).sort().join(', ')}]`;
});

await check('plugin exports name / inject / apply', () => {
  if (plugin === undefined) throw new Error('plugin module did not load');
  if (plugin.name !== 'codemode-lazy-sdk') throw new Error(`name = ${JSON.stringify(plugin.name)}`);
  for (const dep of ['tools', 'systemPrompt', 'ptcRuntime']) {
    if (!Array.isArray(plugin.inject) || !plugin.inject.includes(dep)) throw new Error(`inject missing "${dep}"`);
  }
  if (typeof plugin.apply !== 'function') throw new Error('apply is not a function');
  return `name=${plugin.name}, inject=[${plugin.inject.join(', ')}]`;
});

await check('renderToolsSdk renders sample schemas', async () => {
  if (plugin === undefined) throw new Error('skipped: plugin module did not load');
  ({ renderToolsSdk } = await import('@deepseek-ai/dsh-tool-registry-ptc'));
  fullSdk = renderToolsSdk(schemas);
  if (typeof fullSdk !== 'string' || fullSdk.length === 0) throw new Error('renderToolsSdk returned empty output');
  if (!fullSdk.includes('read') || !fullSdk.includes('write')) throw new Error('tool names missing from rendered SDK');
  return `${fullSdk.length} chars for ${schemas.length} tools`;
});

await check('lazy projection smaller than full SDK', () => {
  if (renderToolsSdk === undefined) throw new Error('skipped: renderToolsSdk unavailable');
  // Same cut lazySdkSection() uses: usage instructions only, declaration block dropped.
  const empty = renderToolsSdk([]);
  const cut = empty.indexOf('```ts\n');
  const instructions = (cut === -1 ? empty : empty.slice(0, cut)).trimEnd();
  if (instructions.length === 0) throw new Error('instruction slice empty — renderToolsSdk([]) layout changed');
  const index = schemas.map((s) => `- ${s.name} — ${s.description}`).join('\n');
  const lazy = instructions.length + index.length;
  console.log(`  usage instructions:      ${instructions.length} chars`);
  console.log(`  compact index (2 tools): ${index.length} chars`);
  console.log(`  full generated SDK:      ${fullSdk.length} chars`);
  if (lazy >= fullSdk.length) throw new Error(`lazy projection (${lazy} chars) not smaller than full SDK (${fullSdk.length} chars)`);
  return `lazy ${lazy} chars < full ${fullSdk.length} chars`;
});

let failed = 0;
for (const { ok, label, detail } of results) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail === '' ? '' : ' — ' + detail}`);
  if (!ok) failed += 1;
}
console.log(failed === 0 ? 'SMOKE OK' : `SMOKE FAILED (${failed}/${results.length} checks)`);
process.exit(failed === 0 ? 0 : 1);