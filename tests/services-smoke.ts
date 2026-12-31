/**
 * VERIFY (M-1157, parent M-1155 S3): @ddvnguyen/dsh-services core smoke test.
 * Covers catalog validation, server-side fetch failures (error, HTTP, timeout),
 * the last-good cache round trip, live/cache/none catalog resolution, Home model,
 * native open levels, quick-open parsing and Cloudflare Access redirect detection.
 * No network and no DSH runtime: uses fake fetch implementations only.
 *
 * Run: npm run test:services  (or)  tsx tests/services-smoke.ts
 */

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  CatalogUnavailableError,
  ALWAYS_WINDOW_SLUGS,
  buildHome,
  createServicesHandler,
  fetchCatalog,
  formatDowntime,
  isAccessLoginRedirect,
  parseCatalog,
  parseQuickOpen,
  readCatalogCache,
  resolveCatalog,
  resolveOpen,
  SERVER_DOWN_LABEL,
  writeCatalogCache,
  type CatalogEntry,
} from '../plugins/dsh-services/src/index.ts'

function entry(overrides: Partial<CatalogEntry> & { slug: string }): CatalogEntry {
  return {
    name: overrides.slug,
    group: 'Ungrouped',
    url: `https://${overrides.slug}.ddvnguyen.com/`,
    level: 'tab',
    pinned: false,
    kind: 'page',
    health: 'up',
    downSince: null,
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Fake fetch whose response is fixed. */
function fakeFetch(response: () => Response): typeof fetch {
  return (async () => response()) as unknown as typeof fetch
}

/** Fake fetch that never resolves unless its signal aborts. */
const hangingFetch = ((_input: string, init?: { signal?: AbortSignal }) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
  })) as unknown as typeof fetch

const cases: Array<[string, () => void | Promise<void>]> = [
  ['portal rows (live/checked_at/down_since) keep health and downtime through the cache', async () => {
    const at = '2026-12-31T04:52:20Z'
    const row = (slug: string, extra: object) => ({ slug, url: `https://${slug}.ddvnguyen.com/`, ...extra })
    const catalog = parseCatalog({ services: [
      row('grafana', { live: true, checked_at: at, down_since: null }),
      row('coder', { live: false, checked_at: at, down_since: at }),
      row('new', { live: false, checked_at: null, down_since: null }),
    ] })
    const expected = [['up', null], ['down', at], ['unknown', null]]
    assert.deepEqual(catalog.entries.map(e => [e.health, e.downSince]), expected)
    const dir = await mkdtemp(join(process.cwd(), '.services-smoke-'))
    try {
      const path = join(dir, 'catalog.json')
      await writeCatalogCache(path, catalog, new Date(at))
      const cached = await readCatalogCache(path)
      assert.deepEqual(cached?.entries.map(e => [e.health, e.downSince]), expected)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['parseCatalog accepts an array and {services}/{entries} envelopes', () => {
    const rows = [{ slug: 'freebuff', url: 'https://freebuff.ddvnguyen.com' }]
    assert.equal(parseCatalog(rows).entries.length, 1)
    assert.equal(parseCatalog({ services: rows }).entries[0]?.slug, 'freebuff')
    assert.equal(parseCatalog({ entries: rows }).entries[0]?.slug, 'freebuff')
  }],

  ['parseCatalog applies defaults and maps the new metadata fields', () => {
    const [e] = parseCatalog([{ slug: 'grafana', url: 'https://grafana.ddvnguyen.com/' }]).entries
    assert.deepEqual(e, {
      slug: 'grafana', name: 'grafana', group: 'Ungrouped', url: 'https://grafana.ddvnguyen.com/',
      level: 'tab', pinned: false, kind: 'page', health: 'unknown', downSince: null,
    })
    const [p] = parseCatalog([{
      id: 'omnilogue', title: 'Omnilogue', category: 'MMX', url: 'http://100.127.245.31:45002',
      level: 'window', pinned: true, kind: 'api', status: 'down', down_since: '2026-12-31T10:00:00Z',
    }]).entries
    assert.deepEqual(
      [p?.slug, p?.name, p?.group, p?.level, p?.pinned, p?.kind, p?.health, p?.downSince],
      ['omnilogue', 'Omnilogue', 'MMX', 'window', true, 'api', 'down', '2026-12-31T10:00:00Z'],
    )
  }],

  ['parseCatalog rejects bad rows and duplicate slugs without throwing', () => {
    const result = parseCatalog([
      { slug: 'ok', url: 'https://ok.ddvnguyen.com' },
      { slug: 'ok', url: 'https://dup.ddvnguyen.com' },
      { url: 'https://no-slug.ddvnguyen.com' },
      { slug: 'no-url' },
      { slug: 'bad-scheme', url: 'javascript:alert(1)' },
      'not-an-object',
    ])
    assert.deepEqual(result.entries.map(e => e.slug), ['ok'])
    assert.equal(result.rejected, 5)
  }],

  ['parseCatalog throws CatalogUnavailableError for an unknown envelope', () => {
    assert.throws(() => parseCatalog({ unexpected: true }), CatalogUnavailableError)
  }],

  ['fetchCatalog returns the parsed catalog on HTTP 200', async () => {
    const catalog = await fetchCatalog({
      endpoint: 'http://portal.test/api/services',
      fetchImpl: fakeFetch(() => jsonResponse([{ slug: 'a', url: 'https://a.ddvnguyen.com' }])),
    })
    assert.equal(catalog.entries[0]?.slug, 'a')
  }],

  ['fetchCatalog raises CatalogUnavailableError on non-2xx, network error and bad JSON', async () => {
    await assert.rejects(
      fetchCatalog({ endpoint: 'http://portal.test/api/services', fetchImpl: fakeFetch(() => jsonResponse({}, 503)) }),
      (error: unknown) => error instanceof CatalogUnavailableError && /HTTP 503/.test(error.message),
    )
    await assert.rejects(
      fetchCatalog({
        endpoint: 'http://portal.test/api/services',
        fetchImpl: (async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch,
      }),
      (error: unknown) => error instanceof CatalogUnavailableError && /fetch failed/.test(error.message),
    )
    await assert.rejects(
      fetchCatalog({
        endpoint: 'http://portal.test/api/services',
        fetchImpl: fakeFetch(() => new Response('<html>', { status: 200 })),
      }),
      CatalogUnavailableError,
    )
  }],

  ['fetchCatalog times out a hanging request as CatalogUnavailableError', async () => {
    await assert.rejects(
      fetchCatalog({ endpoint: 'http://portal.test/api/services', timeoutMs: 20, fetchImpl: hangingFetch }),
      (error: unknown) => error instanceof CatalogUnavailableError && /timed out after 20ms/.test(error.message),
    )
  }],

  ['cache round-trips entries and rejects corrupt files', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-smoke-'))
    try {
      const path = join(dir, 'catalog.json')
      assert.equal(await readCatalogCache(path), null, 'missing cache reads as null')
      const catalog = parseCatalog([{ slug: 'grafana', url: 'https://grafana.ddvnguyen.com', pinned: true }])
      await writeCatalogCache(path, catalog, new Date('2026-12-31T12:00:00Z'))
      const cached = await readCatalogCache(path)
      assert.equal(cached?.savedAt, '2026-12-31T12:00:00.000Z')
      assert.equal(cached?.entries[0]?.pinned, true)
      await writeFile(path, '{not json', 'utf8')
      assert.equal(await readCatalogCache(path), null, 'corrupt cache reads as null')
      await writeFile(path, JSON.stringify({ savedAt: 'yesterday', entries: [] }), 'utf8')
      assert.equal(await readCatalogCache(path), null, 'invalid savedAt reads as null')
      assert.equal((await readFile(path, 'utf8')).includes('yesterday'), true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['resolveCatalog: live fetch writes the cache and shows no banner', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-smoke-'))
    try {
      const cachePath = join(dir, 'catalog.json')
      const now = new Date('2026-12-31T13:00:00Z')
      const state = await resolveCatalog({
        endpoint: 'http://portal.test/api/services',
        cachePath,
        now: () => now,
        fetchImpl: fakeFetch(() => jsonResponse([{ slug: 'komodo', url: 'https://komodo.ddvnguyen.com' }])),
      })
      assert.equal(state.source, 'live')
      assert.equal(state.banner, null)
      assert.equal(state.entries[0]?.slug, 'komodo')
      assert.equal((await readCatalogCache(cachePath))?.entries[0]?.slug, 'komodo')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['resolveCatalog: portal down with a cache shows the cached catalog and the server-down banner', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-smoke-'))
    try {
      const cachePath = join(dir, 'catalog.json')
      await writeCatalogCache(cachePath, parseCatalog([{ slug: 'grafana', url: 'https://grafana.ddvnguyen.com' }]), new Date('2026-12-31T09:00:00Z'))
      const state = await resolveCatalog({
        endpoint: 'http://portal.test/api/services',
        cachePath,
        fetchImpl: fakeFetch(() => jsonResponse({}, 502)),
      })
      assert.equal(state.source, 'cache')
      assert.equal(state.entries[0]?.slug, 'grafana')
      assert.equal(state.savedAt, '2026-12-31T09:00:00.000Z')
      assert.ok(state.banner?.startsWith(SERVER_DOWN_LABEL), `banner was: ${state.banner}`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['resolveCatalog: portal down with no cache returns an empty state with the banner', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-smoke-'))
    try {
      const state = await resolveCatalog({
        endpoint: 'http://portal.test/api/services',
        cachePath: join(dir, 'missing.json'),
        timeoutMs: 20,
        fetchImpl: hangingFetch,
      })
      assert.equal(state.source, 'none')
      assert.deepEqual(state.entries, [])
      assert.equal(state.banner, `${SERVER_DOWN_LABEL} — no cached catalog yet`)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['formatDowntime renders minutes, hours and days, and null for unknown start', () => {
    const now = Date.parse('2026-12-31T12:00:00Z')
    assert.equal(formatDowntime('2026-12-31T11:15:00Z', now), 'down 45m')
    assert.equal(formatDowntime('2026-12-31T08:48:00Z', now), 'down 3h 12m')
    assert.equal(formatDowntime('2026-12-29T12:00:00Z', now), 'down 2d')
    assert.equal(formatDowntime(null, now), null)
    assert.equal(formatDowntime('not-a-date', now), null)
  }],

  ['buildHome selects pinned services, down services and Owner-waiting MMX items', () => {
    const now = Date.parse('2026-12-31T12:00:00Z')
    const home = buildHome(
      [
        entry({ slug: 'grafana', pinned: true }),
        entry({ slug: 'opencode', health: 'down', downSince: '2026-12-31T11:00:00Z' }),
        entry({ slug: 'freebuff' }),
      ],
      [
        { identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' },
        { identifier: 'M-1157', title: 'dsh-services', status: 'in_progress' },
      ],
      now,
    )
    assert.deepEqual(home.pinned.map(e => e.slug), ['grafana'])
    assert.deepEqual(home.down.map(d => [d.entry.slug, d.downtime]), [['opencode', 'down 1h 0m']])
    assert.deepEqual(home.waitingOnOwner.map(i => i.identifier), ['M-750'])
  }],

  ['resolveOpen maps levels to panel, live tab with hash, and window', () => {
    assert.deepEqual(resolveOpen(entry({ slug: 'files', level: 'panel' })), { kind: 'panel', panelId: 'files' })
    assert.deepEqual(resolveOpen(entry({ slug: 'grafana', level: 'tab' })), {
      kind: 'tab', slug: 'grafana', url: 'https://grafana.ddvnguyen.com/', hash: '#/services/grafana',
    })
    assert.deepEqual(resolveOpen(entry({ slug: 'coder', level: 'window' })), { kind: 'window', url: 'https://coder.ddvnguyen.com/' })
  }],

  ['resolveOpen forces Pocket ID and Approval Gate into a window regardless of level', () => {
    assert.ok(ALWAYS_WINDOW_SLUGS.has('pocket-id'))
    for (const slug of ['pocket-id', 'approval-gate']) {
      assert.equal(resolveOpen(entry({ slug, level: 'tab' })).kind, 'window', slug)
    }
  }],

  ['parseQuickOpen recognises ports, MMX issue identifiers and free text', () => {
    assert.deepEqual(parseQuickOpen(':45002'), { kind: 'port', port: 45002 })
    assert.deepEqual(parseQuickOpen(' m-750 '), { kind: 'issue', identifier: 'M-750' })
    assert.deepEqual(parseQuickOpen(':70000'), { kind: 'text', text: ':70000' })
    assert.deepEqual(parseQuickOpen('grafana'), { kind: 'text', text: 'grafana' })
  }],

  ['isAccessLoginRedirect flags Cloudflare Access login targets only', () => {
    assert.equal(isAccessLoginRedirect('https://team.cloudflareaccess.com/cdn-cgi/access/login/app'), true)
    assert.equal(isAccessLoginRedirect('/cdn-cgi/access/login/grafana', 'https://grafana.ddvnguyen.com/'), true)
    assert.equal(isAccessLoginRedirect('https://grafana.ddvnguyen.com/d/home'), false)
    assert.equal(isAccessLoginRedirect(null), false)
    assert.equal(isAccessLoginRedirect('http://[bad'), false)
  }],

  ['services handler: GET returns live catalog with open actions and home model', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-smoke-'))
    try {
      const handler = createServicesHandler({
        endpoint: 'http://portal.test/api/services',
        cachePath: join(dir, 'catalog.json'),
        now: () => new Date('2026-12-31T12:00:00Z'),
        fetchImpl: fakeFetch(() => jsonResponse([
          { slug: 'grafana', url: 'https://grafana.ddvnguyen.com', pinned: true, live: true, checked_at: '2026-12-31T11:59:00Z' },
          { slug: 'opencode', url: 'https://opencode.ddvnguyen.com', live: false, checked_at: '2026-12-31T11:59:00Z', down_since: '2026-12-31T11:00:00Z' },
          { slug: 'pocket-id', url: 'https://id.ddvnguyen.com', level: 'tab' },
        ])),
        mmxItems: async () => [
          { identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' },
          { identifier: 'M-1', title: 'x', status: 'todo' },
        ],
      })
      const res = await handler(new Request('http://dsh.test/api/services/catalog'))
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      const body = await res.json() as {
        source: string; banner: string | null
        entries: Array<{ slug: string; health: string; open: { kind: string } }>
        home: { pinned: string[]; down: Array<{ slug: string; downtime: string | null }>; waitingOnOwner: Array<{ identifier: string }>; mmxAvailable: boolean }
      }
      assert.equal(body.source, 'live')
      assert.equal(body.banner, null)
      assert.deepEqual(body.entries.map(e => [e.slug, e.health, e.open.kind]), [
        ['grafana', 'up', 'tab'], ['opencode', 'down', 'tab'], ['pocket-id', 'unknown', 'window'],
      ])
      assert.deepEqual(body.home.pinned, ['grafana'])
      assert.deepEqual(body.home.down, [{ slug: 'opencode', downtime: 'down 1h 0m' }])
      assert.deepEqual(body.home.waitingOnOwner.map(i => i.identifier), ['M-750'])
      assert.equal(body.home.mmxAvailable, true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['services handler: portal down serves cache with banner; failing MMX source degrades to empty', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-smoke-'))
    try {
      const cachePath = join(dir, 'catalog.json')
      await writeCatalogCache(cachePath, parseCatalog([{ slug: 'komodo', url: 'https://komodo.ddvnguyen.com' }]), new Date('2026-12-31T09:00:00Z'))
      const handler = createServicesHandler({
        endpoint: 'http://portal.test/api/services',
        cachePath,
        now: () => new Date('2026-12-31T12:00:00Z'),
        fetchImpl: fakeFetch(() => jsonResponse({}, 503)),
        mmxItems: async () => { throw new Error('mmx down') },
      })
      const res = await handler(new Request('http://dsh.test/api/services/catalog'))
      const body = await res.json() as { source: string; banner: string; entries: Array<{ slug: string }>; home: { waitingOnOwner: unknown[]; mmxAvailable: boolean } }
      assert.equal(res.status, 200)
      assert.equal(body.source, 'cache')
      assert.ok(body.banner.startsWith(SERVER_DOWN_LABEL))
      assert.deepEqual(body.entries.map(e => e.slug), ['komodo'])
      assert.deepEqual(body.home.waitingOnOwner, [])
      assert.equal(body.home.mmxAvailable, false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['services handler: non-GET is rejected with 405', async () => {
    const handler = createServicesHandler({ endpoint: 'http://portal.test', cachePath: '/unused', fetchImpl: hangingFetch })
    const res = await handler(new Request('http://dsh.test/api/services/catalog', { method: 'POST' }))
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('allow'), 'GET, HEAD')
  }],
]

async function main(): Promise<void> {
  let failures = 0
  for (const [name, run] of cases) {
    try {
      await run()
      console.log(`  ✓ ${name}`)
    } catch (error) {
      failures += 1
      console.error(`  ✗ ${name} — ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (failures > 0) throw new Error(`${failures} case(s) failed`)
  console.log(`services-smoke: ALL PASS (${cases.length} cases)`)
}

void main().catch((error: unknown) => {
  console.error(`services-smoke: FAILED — ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
})
