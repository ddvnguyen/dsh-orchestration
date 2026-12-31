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
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import vm from 'node:vm'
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
  buildQuickOpenResults,
  groupServices,
  HOME_PANEL_ID,
  parseOpenServiceTabs,
  parseServiceDeepLink,
  portUrl,
  serializeOpenServiceTabs,
  serviceDeepLink,
  serviceStatus,
  SERVICES_PANEL_ID,
  SERVICE_TAB_ID,
  SERVICE_TAB_KIND,
  type CatalogEntry,
} from '../plugins/dsh-services/src/index.ts'
import {
  apply as applyHost,
  CATALOG_ROUTE_PATH,
  DEFAULT_CATALOG_ENDPOINT,
  fetchMmxItems,
  resolveMmxSource,
  type HostContext,
} from '../plugins/dsh-services/src/host.ts'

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

  ['client model: grouping, status labels, deep links, persisted tabs and port URLs', () => {
    const entries = [
      entry({ slug: 'grafana', name: 'Grafana', group: 'Apps', pinned: true }),
      entry({ slug: 'opencode', name: 'OpenCode', group: 'Agents', health: 'down', downSince: '2026-12-31T11:00:00Z' }),
      entry({ slug: 'komodo', name: 'Komodo', group: 'Infra' }),
      entry({ slug: 'vault', name: 'Vault', group: 'Infra', health: 'unknown' }),
    ]
    const groups = groupServices(entries)
    assert.deepEqual(groups.map(g => [g.group, g.entries.map(e => e.slug)]), [
      ['Apps', ['grafana']],
      ['Agents', ['opencode']],
      ['Infra', ['komodo', 'vault']],
    ])
    const now = Date.parse('2026-12-31T12:00:00Z')
    assert.equal(serviceStatus(entries[0]!, now), 'live')
    assert.equal(serviceStatus(entries[1]!, now), 'down 1h 0m')
    assert.equal(serviceStatus(entries[3]!, now), 'unknown')
    assert.equal(serviceDeepLink('pocket-id'), '#/services/pocket-id')
    assert.equal(parseServiceDeepLink('#/services/pocket-id'), 'pocket-id')
    assert.equal(parseServiceDeepLink('/services/grafana'), 'grafana')
    assert.equal(parseServiceDeepLink('#/services/'), null)
    assert.equal(parseServiceDeepLink('#/other'), null)
    assert.equal(parseServiceDeepLink('%'), null)
    assert.equal(serializeOpenServiceTabs(['a', 'b', 'a']), '["a","b"]')
    assert.deepEqual(parseOpenServiceTabs('["a","b"]'), ['a', 'b'])
    assert.deepEqual(parseOpenServiceTabs('not json'), [])
    assert.deepEqual(parseOpenServiceTabs('{"a":1}'), [])
    assert.equal(portUrl(45002, 'dsh-z.ddvnguyen.com'), 'http://dsh-z.ddvnguyen.com:45002')
    assert.equal(portUrl(45002, ''), 'http://100.127.245.31:45002')
  }],

  ['client model: unified quick-open searches services, issues, sessions and :port', () => {
    const entries = [
      entry({ slug: 'grafana', name: 'Grafana', group: 'Apps' }),
      entry({ slug: 'pocket-id', name: 'Pocket ID', group: 'Infra', level: 'window' }),
    ]
    const base = {
      entries,
      sessions: [{ id: 's-1234', title: 'Fix services plugin' }],
      issues: [{ identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' }],
      nowMs: Date.parse('2026-12-31T12:00:00Z'),
      hostname: 'dsh-z.ddvnguyen.com',
    }
    const port = buildQuickOpenResults(':45002', base)
    assert.equal(port.length, 1)
    assert.deepEqual(port[0]!.action, { kind: 'open-port', port: 45002, url: 'http://dsh-z.ddvnguyen.com:45002' })

    const issue = buildQuickOpenResults('m-750', base)
    assert.equal(issue[0]!.kind, 'issue')
    assert.equal(issue[0]!.label, 'M-750')
    assert.deepEqual(issue[0]!.action, { kind: 'open-issue', identifier: 'M-750' })
    assert.ok(issue[0]!.sublabel.includes('code-server'))

    const service = buildQuickOpenResults('graf', base)
    assert.equal(service[0]!.kind, 'service')
    assert.equal(service[0]!.action.kind, 'open-service')
    assert.equal(service[0]!.sublabel, 'Apps · live')

    const session = buildQuickOpenResults('services plugin', base)
    assert.equal(session[0]!.kind, 'session')
    assert.deepEqual(session[0]!.action, { kind: 'open-session', sessionId: 's-1234' })

    assert.deepEqual(buildQuickOpenResults('   ', base), [])
  }],

  ['host plugin: registers GET /api/services/catalog and serves the live catalog', async () => {
    const dir = await mkdtemp(join(process.env['TMPDIR'] ?? process.cwd(), 'dsh-services-host-'))
    const issueRequests: Array<{ url: string | undefined; authorization: string | null }> = []
    const server = createServer((req, res) => {
      if (req.url?.startsWith('/api/issues')) {
        issueRequests.push({ url: req.url, authorization: req.headers['authorization'] ?? null })
        if (req.headers['authorization'] !== 'Bearer test-token') {
          res.writeHead(401, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: 'missing authorization' }))
          return
        }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ issues: [{ identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' }, { bad: true }] }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ services: [{ slug: 'grafana', name: 'Grafana', url: 'https://grafana.ddvnguyen.com/', pinned: true, live: true, checked_at: '2026-12-31T11:59:00Z' }] }))
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const port = (server.address() as AddressInfo).port
      const multicaConfigPath = join(dir, 'multica-config.json')
      await writeFile(multicaConfigPath, JSON.stringify({
        server_url: `http://127.0.0.1:${port}`,
        workspace_id: '98a1c260-dc0a-469d-8f4f-27c35c5a56cb',
        token: 'test-token',
      }))
      const routes: Array<{ kind: string; path: string; resource: (request: Request) => Promise<Response> }> = []
      const labels: string[] = []
      const ctx: HostContext = {
        effect(callback, label) {
          if (label !== undefined) labels.push(label)
          const dispose = callback()
          return dispose ?? (() => {})
        },
        webServer: {
          register(route) {
            routes.push(route)
            return () => {}
          },
        },
      }
      applyHost(ctx, {
        catalogEndpoint: `http://127.0.0.1:${port}/api/services`,
        cachePath: join(dir, 'catalog.json'),
        multicaConfigPath,
      })
      assert.equal(DEFAULT_CATALOG_ENDPOINT, 'https://portal.ddvnguyen.com/api/services')
      assert.equal(routes.length, 1)
      assert.equal(routes[0]!.kind, 'exact')
      assert.equal(routes[0]!.path, CATALOG_ROUTE_PATH)
      assert.equal(CATALOG_ROUTE_PATH, '/api/services/catalog')
      assert.ok(labels.some(label => label.includes('dsh-services')))

      const response = await routes[0]!.resource(new Request('http://dsh.test/api/services/catalog'))
      assert.equal(response.status, 200)
      const body = await response.json() as {
        source: string
        entries: Array<{ slug: string; open: { kind: string } }>
        home: { pinned: string[]; waitingOnOwner: Array<{ identifier: string }>; mmxAvailable: boolean }
      }
      assert.equal(body.source, 'live')
      assert.deepEqual(body.entries.map(e => [e.slug, e.open.kind]), [['grafana', 'tab']])
      assert.deepEqual(body.home.pinned, ['grafana'])
      assert.deepEqual(body.home.waitingOnOwner.map(item => item.identifier), ['M-750'])
      assert.equal(body.home.mmxAvailable, true)
      assert.equal(issueRequests.length, 1)
      assert.equal(issueRequests[0]!.authorization, 'Bearer test-token')
      assert.ok(issueRequests[0]!.url?.includes('status=wait_for_decision'))

      const bad = await routes[0]!.resource(new Request('http://dsh.test/api/services/catalog', { method: 'POST' }))
      assert.equal(bad.status, 405)

      const mmx = await fetchMmxItems(`http://127.0.0.1:${port}/api/services`, async () => new Response(JSON.stringify({ items: [{ identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' }, { bad: true }] }), { status: 200 }))
      assert.deepEqual(mmx, [{ identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' }])

      let seenAuth: string | undefined
      const authed = await fetchMmxItems('http://mmx.test/issues', async (_url, init) => {
        seenAuth = (init?.headers as Record<string, string> | undefined)?.['authorization']
        return new Response(JSON.stringify({ issues: [{ identifier: 'M-1', title: 'x', status: 'wait_for_decision' }] }), { status: 200 })
      }, { token: 'tok' })
      assert.equal(seenAuth, 'Bearer tok')
      assert.deepEqual(authed, [{ identifier: 'M-1', title: 'x', status: 'wait_for_decision' }])

      const source = resolveMmxSource({ multicaConfigPath }, {})
      assert.ok(source?.url.startsWith(`http://127.0.0.1:${port}/api/issues?workspace_id=`))
      assert.equal(source?.token, 'test-token')
      assert.equal(resolveMmxSource({ multicaConfigPath: join(dir, 'missing.json') }, {}), null)
      const envSource = resolveMmxSource({ multicaConfigPath: join(dir, 'missing.json') }, { DSH_SERVICES_MMX_ITEMS_URL: 'http://mmx.test/issues', DSH_SERVICES_MMX_TOKEN: 'env-token' })
      assert.deepEqual(envSource, { url: 'http://mmx.test/issues', token: 'env-token' })
      // The Multica CLI token is not sent to a foreign override URL.
      assert.deepEqual(resolveMmxSource({ multicaConfigPath, mmxItemsUrl: 'http://mmx.test/issues' }, {}), { url: 'http://mmx.test/issues' })
      // A hung MMX source is aborted instead of blocking the catalog.
      await assert.rejects(fetchMmxItems('http://mmx.test/hang', (_url, init) => new Promise<Response>((_, reject) => {
        const keepAlive = setTimeout(() => {}, 5000)
        init?.signal?.addEventListener('abort', () => { clearTimeout(keepAlive); reject(new Error('aborted')) })
      }), { timeoutMs: 20 }), /aborted/)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
      await rm(dir, { recursive: true, force: true })
    }
  }],

  ['client bundle: restore waits for the session surface instead of opening a window', async () => {
    const source = await readFile(new URL('../plugins/dsh-services/lib/client.js', import.meta.url), 'utf8')
    const timers: Array<() => void> = []
    const windows: unknown[] = []
    const opened: string[] = []
    let ready = false
    let loaded: { factory: (require: (name: string) => unknown) => { apply: (ctx: unknown) => void } } | undefined
    const saved = JSON.stringify([{ slug: 'grafana', url: 'https://grafana.ddvnguyen.com/', name: 'Grafana' }])
    vm.runInNewContext(source, {
      window: { __ModuleLoader__: { load(entry: typeof loaded) { loaded = entry } }, open(url: unknown) { windows.push(url) }, addEventListener() {}, removeEventListener() {} },
      location: { hash: '', hostname: 'dsh-z.ddvnguyen.com' },
      localStorage: { getItem: () => saved, setItem() {} },
      fetch: async () => ({ ok: true, status: 200, json: async () => ({ entries: [] }) }),
      setTimeout: (fn: () => void, ms: number) => { if (ms === 250) timers.push(fn); return 1 },
      clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    })
    const ctx = {
      effect(callback: () => unknown) { callback() },
      slots: { inject() {} },
      layout: { selectPanel() {} },
      sidebarRight: {
        mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
        openTabs: { getSnapshot: () => [], subscribe: () => () => {} },
        hostPanel() {},
        openContent(_kind: string, content: { slug: string }) {
          if (!ready) throw new Error('sidebarRight: no session surface is mounted')
          opened.push(content.slug)
        },
      },
      sidebarRightTabs: { register() {} },
      inject() {},
    }
    loaded!.factory(() => ({})).apply(ctx)
    await new Promise(resolve => setTimeout(resolve, 0))
    await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(timers.length, 1)
    ready = true
    timers[0]!()
    assert.deepEqual(opened, ['grafana'])
    assert.equal(windows.length, 0)
  }],

  ['client bundle: registers sidebar, Home, Services, live tab, shortcut and Access sign-in', async () => {
    const source = await readFile(new URL('../plugins/dsh-services/lib/client.js', import.meta.url), 'utf8')
    const registrations = {
      sidebarEntries: [] as Array<{ options: Record<string, unknown>; component: unknown }>,
      main: [] as Array<{ options: Record<string, unknown>; component: unknown }>,
      tabDefs: [] as Array<Record<string, unknown>>,
      tabBodies: [] as Array<{ options: Record<string, unknown>; component: unknown }>,
      tabTitles: [] as Array<{ options: Record<string, unknown>; component: unknown }>,
      overlays: [] as Array<{ options: Record<string, unknown>; component: unknown }>,
      shortcuts: [] as Array<Record<string, unknown>>,
    }
    let liveTabs: Array<{ kind: string; contentId: string }> = []
    const tabListeners: Array<() => void> = []
    const openContentCalls: Array<{ kind: string; content: Record<string, unknown>; options: Record<string, unknown> }> = []
    const selectedPanels: Array<string | null> = []
    const openedWindows: Array<Array<string | undefined>> = []
    const openedSessions: string[] = []
    const historyHashes: string[] = []
    const storage = new Map<string, string>()
    const popup = { closed: false }
    const fakeTimers: Array<{ fn: () => void; ms: number; kind: string }> = []

    const fakeReact = {
      createElement(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]) {
        return { type, props: props ?? {}, children: children.flat() }
      },
      useState(initial: unknown) {
        const value = typeof initial === 'function' ? (initial as () => unknown)() : initial
        return [value, () => {}]
      },
      useRef(value: unknown) { return { current: value } },
      useEffect(fn: () => unknown) { const cleanup = fn(); return cleanup },
      useMemo(fn: () => unknown) { return fn() },
      useCallback(fn: unknown) { return fn },
      useSyncExternalStore(_subscribe: unknown, get: () => unknown) { return get() },
    }

    let loaded: { id: string; factory: (require: (name: string) => unknown) => { inject: string[]; apply: (ctx: unknown) => void } } | undefined
    const catalogPayload = {
      source: 'live',
      banner: null,
      savedAt: '2026-12-31T12:00:00Z',
      entries: [
        { slug: 'grafana', name: 'Grafana', group: 'Apps', url: 'https://grafana.ddvnguyen.com/', level: 'tab', pinned: true, kind: 'page', health: 'up', downSince: null, open: { kind: 'tab', slug: 'grafana', url: 'https://grafana.ddvnguyen.com/', hash: '#/services/grafana' } },
        { slug: 'opencode', name: 'OpenCode', group: 'Agents', url: 'https://opencode.ddvnguyen.com/', level: 'tab', pinned: false, kind: 'page', health: 'down', downSince: '2026-12-31T11:00:00Z', open: { kind: 'tab', slug: 'opencode', url: 'https://opencode.ddvnguyen.com/', hash: '#/services/opencode' } },
        { slug: 'plannotator', name: 'Plannotator', group: 'MMX', url: 'https://plannotator.ddvnguyen.com/', level: 'panel', pinned: false, kind: 'page', health: 'up', downSince: null, open: { kind: 'panel', panelId: 'plannotator' } },
        { slug: 'pocket-id', name: 'Pocket ID', group: 'Infra', url: 'https://id.ddvnguyen.com/', level: 'window', pinned: false, kind: 'page', health: 'up', downSince: null, open: { kind: 'window', url: 'https://id.ddvnguyen.com/' } },
        { slug: 'multica', name: 'Multica', group: 'MOCT', url: 'https://multica.ddvnguyen.com/', level: 'tab', pinned: false, kind: 'page', health: 'up', downSince: null, open: { kind: 'tab', slug: 'multica', url: 'https://multica.ddvnguyen.com/', hash: '#/services/multica' } },
      ],
      home: {
        pinned: ['grafana'],
        down: [{ slug: 'opencode', downtime: 'down 1h 0m' }],
        waitingOnOwner: [{ identifier: 'M-750', title: 'code-server', status: 'wait_for_decision' }],
        mmxAvailable: true,
      },
    }

    const windowObject = {
      __ModuleLoader__: { load(entry: typeof loaded) { loaded = entry } },
      open(...args: Array<string | undefined>) { openedWindows.push(args); return popup },
      addEventListener() {},
      removeEventListener() {},
    }
    const sandbox = {
      window: windowObject,
      console,
      location: { hash: '', hostname: 'dsh-z.ddvnguyen.com' },
      history: { replaceState(_state: unknown, _title: string, url: string) { historyHashes.push(url) } },
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => { storage.set(key, value) },
      },
      fetch: async () => ({ ok: true, status: 200, json: async () => catalogPayload }),
      setTimeout: (fn: () => void, ms: number) => { fakeTimers.push({ fn, ms, kind: 'timeout' }); return fakeTimers.length },
      clearTimeout: () => {},
      setInterval: (fn: () => void, ms: number) => { fakeTimers.push({ fn, ms, kind: 'interval' }); return fakeTimers.length },
      clearInterval: () => {},
      Promise,
      Date,
      Math,
      JSON,
      Map,
      Set,
      Array,
      Object,
      String,
      Number,
      Error,
      RegExp,
      decodeURIComponent,
      encodeURIComponent,
    }
    vm.runInNewContext(source, sandbox)
    assert.ok(loaded !== undefined, 'client bundle must call window.__ModuleLoader__.load')
    assert.equal(loaded.id, '@ddvnguyen/dsh-services')
    const plugin = loaded.factory((name: string) => {
      if (name === 'react') return fakeReact
      throw new Error(`unexpected require ${name}`)
    })
    // Values created inside the vm realm have different prototypes, so normalize before deep comparison.
    const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value))
    assert.deepEqual(plain(plugin.inject), ['slots', 'layout', 'sidebarRight', 'sidebarRightTabs'])

    const ctx = {
      effect(callback: () => unknown) { callback(); return () => {} },
      slots: {
        inject(_name: string, fn: () => unknown) {
          const result = fn()
          if (result !== null && typeof result === 'object' && typeof (result as Iterator<unknown>).next === 'function') {
            const iterator = result as Iterator<unknown>
            while (!iterator.next().done) { /* drain generator registrations */ }
          } else if (typeof result === 'function') result()
          return () => {}
        },
        register(options: Record<string, unknown>, component: unknown) {
          if (options['name'] === 'sidebar.panellist') registrations.sidebarEntries.push({ options, component })
          else if (options['name'] === 'main') registrations.main.push({ options, component })
          else if (options['name'] === 'sidebar.right.pane.tab') registrations.tabBodies.push({ options, component })
          else if (options['name'] === 'sidebar.right.pane.tab.title') registrations.tabTitles.push({ options, component })
          else if (options['name'] === 'shell.overlay') registrations.overlays.push({ options, component })
          return () => {}
        },
      },
      layout: { selectPanel(id: string | null) { selectedPanels.push(id) } },
      sidebarRight: {
        mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
        openTabs: {
          getSnapshot: () => liveTabs,
          subscribe: (listener: () => void) => { tabListeners.push(listener); return () => {} },
        },
        openContent(kind: string, content: Record<string, unknown>, options: Record<string, unknown>) {
          openContentCalls.push({ kind, content, options })
          liveTabs = [...liveTabs, { kind, contentId: `sidebar://${kind}/content/${String(options['key'])}` }]
          for (const listener of tabListeners) listener()
        },
        hostPanel() { return () => {} },
      },
      sidebarRightTabs: { register(definition: Record<string, unknown>) { registrations.tabDefs.push(definition); return () => {} } },
      shortcuts: { register(command: Record<string, unknown>) { registrations.shortcuts.push(command); return () => {} } },
      sessions: { list: { getSnapshot: () => ({ byId: { 's-1234': { id: 's-1234', displayTitle: 'Fix services plugin' } } }) } },
      uiWorkspace: { openSession(id: string) { openedSessions.push(id) } },
      inject(_names: string[], fn: (scope: unknown) => void) { fn(ctx) },
    }
    plugin.apply(ctx)
    await new Promise(resolve => setTimeout(resolve, 0))
    await new Promise(resolve => setTimeout(resolve, 0))

    assert.deepEqual(registrations.sidebarEntries.map(item => [item.options['id'], (item.options['label'] as () => string)()]), [
      [HOME_PANEL_ID, 'Home'],
      [SERVICES_PANEL_ID, 'Services'],
    ])
    assert.deepEqual(registrations.main.map(item => item.options['key']), [HOME_PANEL_ID, SERVICES_PANEL_ID])
    assert.equal(registrations.tabDefs.length, 1)
    assert.equal(registrations.tabDefs[0]!['id'], SERVICE_TAB_ID)
    assert.equal(registrations.tabDefs[0]!['kind'], SERVICE_TAB_KIND)
    assert.equal(registrations.tabDefs[0]!['keepMounted'], true)
    assert.equal(registrations.tabBodies[0]!.options['key'], SERVICE_TAB_ID)
    assert.equal(registrations.tabTitles[0]!.options['key'], SERVICE_TAB_ID)
    assert.ok(registrations.overlays.some(item => item.options['id'] === 'dsh-services.quick-open'))
    assert.equal(registrations.shortcuts.length, 1)
    const shortcut = registrations.shortcuts[0]!
    assert.equal(shortcut['id'], 'services.quickOpen')
    // DSH validates every profile at register time: primary+K is session search, Web/Linux rejects the chord.
    const defaults = shortcut['defaults'] as Record<string, { code: string; modifiers: string[] }>
    assert.equal(defaults['web:linux'], undefined)
    for (const value of Object.values(defaults)) assert.deepEqual(plain(value), { code: 'KeyK', modifiers: ['primary', 'shift'] })

    type FakeNode = { type: unknown; props: Record<string, unknown>; children: unknown[] }
    const textOf = (node: unknown): string => {
      if (typeof node === 'string' || typeof node === 'number') return String(node)
      if (Array.isArray(node)) return node.map(textOf).join(' ')
      if (node !== null && typeof node === 'object' && 'type' in node) {
        const fake = node as FakeNode
        const own = fake.children.map(textOf).join(' ')
        if (typeof fake.type === 'function') return textOf((fake.type as (props: unknown) => unknown)({ ...fake.props, children: fake.children }))
        return own
      }
      return ''
    }
    const expand = (node: unknown): unknown => {
      if (Array.isArray(node)) return node.map(expand)
      if (node !== null && typeof node === 'object' && 'type' in node) {
        const fake = node as FakeNode
        if (typeof fake.type === 'function') return expand((fake.type as (props: unknown) => unknown)({ ...fake.props, children: fake.children }))
        return { ...fake, children: fake.children.map(expand) }
      }
      return node
    }
    const findAll = (node: unknown, predicate: (fake: FakeNode) => boolean, found: FakeNode[] = []): FakeNode[] => {
      if (Array.isArray(node)) { for (const item of node) findAll(item, predicate, found); return found }
      if (node !== null && typeof node === 'object' && 'type' in node) {
        const fake = node as FakeNode
        if (predicate(fake)) found.push(fake)
        for (const child of fake.children) findAll(child, predicate, found)
      }
      return found
    }

    const homeComponent = registrations.main[0]!.component as () => unknown
    const homeTree = expand(homeComponent())
    const homeText = textOf(homeTree)
    assert.ok(homeText.includes('Pinned'))
    assert.ok(homeText.includes('Grafana'))
    assert.ok(homeText.includes('down 1h 0m'))
    assert.ok(homeText.includes('M-750'))
    const grafanaButton = findAll(homeTree, node => node.type === 'button' && textOf(node).includes('Grafana'))[0]
    assert.ok(grafanaButton !== undefined)
    ;(grafanaButton.props['onClick'] as () => void)()
    assert.equal(openContentCalls.length, 1)
    assert.equal(openContentCalls[0]!.kind, SERVICE_TAB_KIND)
    assert.deepEqual(plain(openContentCalls[0]!.content), { slug: 'grafana', url: 'https://grafana.ddvnguyen.com/', name: 'Grafana' })
    assert.deepEqual(plain(openContentCalls[0]!.options), { key: 'grafana' })
    // Open tabs stay persisted for restore-on-reload, and are dropped once closed.
    const savedSlugs = (): string[] => (JSON.parse(storage.get('dsh.services.openTabs') ?? '[]') as Array<{ slug: string }>).map(item => item.slug)
    assert.deepEqual(savedSlugs(), ['grafana'])
    const reopen = liveTabs
    liveTabs = []
    for (const listener of tabListeners) listener()
    assert.deepEqual(savedSlugs(), [])
    liveTabs = reopen
    // M-750 opens that issue in Multica (/{workspaceSlug}/issues/{identifier}), not the Multica home.
    const issueButton = findAll(homeTree, node => node.type === 'button' && textOf(node).includes('M-750'))[0]
    assert.ok(issueButton !== undefined)
    ;(issueButton.props['onClick'] as () => void)()
    assert.equal(openContentCalls.length, 2)
    assert.equal(openContentCalls[1]!.kind, SERVICE_TAB_KIND)
    assert.deepEqual(plain(openContentCalls[1]!.content), {
      slug: 'multica-issue:M-750',
      url: 'https://multica.ddvnguyen.com/moct/issues/M-750',
      name: 'M-750 · code-server',
    })
    assert.deepEqual(plain(openContentCalls[1]!.options), { key: 'multica-issue:M-750' })

    const servicesComponent = registrations.main[1]!.component as () => unknown
    const servicesTree = expand(servicesComponent())
    assert.ok(textOf(servicesTree).includes('Infra'))
    const pocketButton = findAll(servicesTree, node => node.type === 'button' && textOf(node).includes('Pocket ID'))[0]
    assert.ok(pocketButton !== undefined)
    ;(pocketButton.props['onClick'] as () => void)()
    assert.equal(openedWindows.at(-1)?.[0], 'https://id.ddvnguyen.com/')
    const plannotatorButton = findAll(servicesTree, node => node.type === 'button' && textOf(node).includes('Plannotator'))[0]
    assert.ok(plannotatorButton !== undefined)
    ;(plannotatorButton.props['onClick'] as () => void)()
    assert.ok(selectedPanels.includes('plannotator'))

    const tabBody = registrations.tabBodies[0]!.component as (props: Record<string, unknown>) => unknown
    const tabTree = expand(tabBody({
      useTabInfo: () => ({
        tab: { visible: true, title: 'Grafana', navigation: { params: { slug: 'grafana', url: 'https://grafana.ddvnguyen.com/', name: 'Grafana' } } },
      }),
    }))
    const iframe = findAll(tabTree, node => node.type === 'iframe')[0]
    assert.ok(iframe !== undefined)
    assert.equal(iframe.props['src'], 'https://grafana.ddvnguyen.com/')
    assert.ok(historyHashes.includes('#/services/grafana'))
    const signInButton = findAll(tabTree, node => node.type === 'button' && textOf(node).includes('Sign in'))[0]
    assert.ok(signInButton !== undefined)
    const beforeOpen = openedWindows.length
    ;(signInButton.props['onClick'] as () => void)()
    assert.equal(openedWindows.length, beforeOpen + 1)
    assert.equal(openedWindows.at(-1)?.[0], 'https://grafana.ddvnguyen.com/')
    assert.equal(openedWindows.at(-1)?.[1], 'dsh-services-signin-grafana')
    assert.ok(openedWindows.at(-1)?.[2]?.includes('popup'))

    const resolveShortcut = shortcut['resolve'] as (context: Record<string, unknown>) => { status: string; run(): void }
    const resolution = resolveShortcut({ region: 'page', modal: null, target: null })
    assert.equal(resolution.status, 'handled')
    resolution.run()
    const overlay = registrations.overlays.find(item => item.options['id'] === 'dsh-services.quick-open')!.component as (props: Record<string, unknown>) => unknown
    const overlayTree = expand(overlay({}))
    assert.ok(findAll(overlayTree, node => node.props['role'] === 'dialog').length === 1)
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
