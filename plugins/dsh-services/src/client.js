/**
 * @ddvnguyen/dsh-services — DSH 0.3 client bundle (browser half).
 *
 * Ships in the ModuleLoader closure-factory format:
 * `window.__ModuleLoader__.load({ id, factory })`. Externals resolve through
 * the injected `require` (react only); everything else is inline. Hand-written
 * plain JS so the published package needs no build step or peer packages.
 *
 * Contributes:
 * - Sidebar entries "Home" and "Services" (sidebar.panellist) with their main
 *   panels (main keyed slots).
 * - Home start page: pinned services, down services with downtime, MMX items
 *   waiting on the Owner.
 * - Services list grouped by catalog group with live/down status + downtime.
 * - Right-sidebar live service tab (iframe, no address bar, keepMounted, deep
 *   link `#/services/<slug>`, restore on reload) with an always-available
 *   Cloudflare Access "Sign in" popup that reloads the tab on close.
 * - One unified quick-open shortcut searching services, MMX issues, sessions
 *   and `:port`.
 */
window.__ModuleLoader__.load({
  id: '@ddvnguyen/dsh-services',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } = React

    const SERVICE_TAB_KIND = 'dsh-service'
    const SERVICE_TAB_ID = '@ddvnguyen/dsh-services'
    const HOME_PANEL_ID = 'home'
    const SERVICES_PANEL_ID = 'services'
    const CATALOG_PATH = '/api/services/catalog'
    const DEEP_LINK_PREFIX = '#/services/'
    const OPEN_TABS_KEY = 'dsh.services.openTabs'
    const PORT_HOST_FALLBACK = '100.127.245.31'
    const CONTENT_PREFIX = `sidebar://${SERVICE_TAB_KIND}/content/`
    const QUICK_OPEN_SHORTCUT = 'services.quickOpen'
    // Multica web route: /{workspaceSlug}/issues/{identifier} (multica-x apps/web).
    const MULTICA_WORKSPACE_SLUG = 'moct'

    const COLORS = {
      border: 'var(--dsw-alias-border-l2, rgba(127,127,127,0.3))',
      secondary: 'var(--dsw-alias-label-secondary, #888)',
      primary: 'var(--dsw-alias-label-primary, inherit)',
      module: 'var(--dsw-alias-bg-module-platform, transparent)',
      accent: 'var(--dsw-alias-state-business-primary, #3b82f6)',
      danger: 'var(--dsw-alias-state-error-primary, #dc2626)',
      ok: 'var(--dsw-alias-state-success-primary, #16a34a)',
      warningBg: 'var(--dsw-alias-state-warning-tertiary, rgba(245,158,11,0.14))',
    }

    function createStore(initial) {
      let state = initial
      const listeners = new Set()
      return {
        getSnapshot: () => state,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set: (next) => {
          const value = typeof next === 'function' ? next(state) : next
          if (value === state) return
          state = value
          for (const listener of [...listeners]) listener()
        },
      }
    }

    function useStoreValue(store) {
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    // ---- pure helpers (kept in sync with src/client-model.ts) ----

    function parseQuickOpen(input) {
      const text = String(input || '').trim()
      const portMatch = /^:(\d{1,5})$/.exec(text)
      if (portMatch !== null) {
        const port = Number(portMatch[1])
        if (port >= 1 && port <= 65535) return { kind: 'port', port }
      }
      if (/^[A-Za-z]+-\d+$/.test(text)) return { kind: 'issue', identifier: text.toUpperCase() }
      return { kind: 'text', text }
    }

    function formatDowntime(downSince, nowMs) {
      if (downSince === null || downSince === undefined) return null
      const startMs = Date.parse(downSince)
      if (Number.isNaN(startMs)) return null
      const elapsed = Math.max(0, nowMs - startMs)
      const minute = 60000
      const hour = 60 * minute
      const day = 24 * hour
      if (elapsed < hour) return `down ${Math.floor(elapsed / minute)}m`
      if (elapsed < day) {
        const hours = Math.floor(elapsed / hour)
        const minutes = Math.floor((elapsed % hour) / minute)
        return `down ${hours}h ${minutes}m`
      }
      return `down ${Math.floor(elapsed / day)}d`
    }

    function serviceStatus(entry, nowMs) {
      if (entry.health === 'up') return 'live'
      if (entry.health === 'down') return formatDowntime(entry.downSince, nowMs) || 'down'
      return 'unknown'
    }

    function groupServices(entries) {
      const groups = new Map()
      for (const entry of entries) {
        if (!groups.has(entry.group)) groups.set(entry.group, [])
        groups.get(entry.group).push(entry)
      }
      return [...groups.entries()].map(([group, grouped]) => ({ group, entries: grouped }))
    }

    function resolveOpen(entry) {
      if (entry.slug === 'pocket-id' || entry.slug === 'approval-gate') return { kind: 'window', url: entry.url }
      if (entry.level === 'panel') return { kind: 'panel', panelId: entry.slug }
      if (entry.level === 'window') return { kind: 'window', url: entry.url }
      return { kind: 'tab', slug: entry.slug, url: entry.url, hash: `#/services/${encodeURIComponent(entry.slug)}` }
    }

    function serviceDeepLink(slug) {
      return `${DEEP_LINK_PREFIX}${encodeURIComponent(slug)}`
    }

    function parseServiceDeepLink(hashOrPath) {
      if (!hashOrPath) return null
      const match = /^#?\/services\/([^/?#]+)$/.exec(String(hashOrPath).trim())
      if (match === null) return null
      try {
        const slug = decodeURIComponent(match[1])
        return slug === '' ? null : slug
      } catch {
        return null
      }
    }

    function portUrl(port, hostname) {
      const host = String(hostname || '').trim() || PORT_HOST_FALLBACK
      return `http://${host}:${port}`
    }

    function parseOpenServiceTabs(raw) {
      if (!raw) return []
      try {
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        const seen = new Set()
        const result = []
        for (const item of parsed) {
          if (typeof item === 'string' && item !== '' && !seen.has(item)) {
            seen.add(item)
            result.push({ slug: item })
          } else if (item && typeof item === 'object' && typeof item.slug === 'string' && item.slug !== '' && !seen.has(item.slug)) {
            seen.add(item.slug)
            result.push({ slug: item.slug, url: item.url, name: item.name })
          }
        }
        return result
      } catch (_malformed) {
        return []
      }
    }

    function buildQuickOpenResults(input, data) {
      const query = parseQuickOpen(input)
      if (query.kind === 'port') {
        const url = portUrl(query.port, data.hostname)
        return [{ id: `port:${query.port}`, kind: 'port', label: `:${query.port}`, sublabel: url, action: { kind: 'open-port', port: query.port, url } }]
      }
      const text = query.kind === 'issue' ? query.identifier : query.text
      if (text === '') return []
      const needle = text.toLowerCase()
      const results = []
      if (query.kind === 'issue') {
        const issue = data.issues.find(item => item.identifier.toUpperCase() === query.identifier)
        results.push({
          id: `issue:${query.identifier}`,
          kind: 'issue',
          label: query.identifier,
          sublabel: issue ? `${issue.title} · ${issue.status}` : 'Open in Multica',
          action: { kind: 'open-issue', identifier: query.identifier },
        })
      }
      for (const entry of data.entries) {
        if (!entry.name.toLowerCase().includes(needle) && !entry.slug.toLowerCase().includes(needle) && !entry.group.toLowerCase().includes(needle)) continue
        results.push({
          id: `service:${entry.slug}`,
          kind: 'service',
          label: entry.name,
          sublabel: `${entry.group} · ${serviceStatus(entry, data.nowMs)}`,
          action: { kind: 'open-service', entry, open: resolveOpen(entry) },
        })
      }
      for (const issue of data.issues) {
        if (query.kind === 'issue' && issue.identifier.toUpperCase() === query.identifier) continue
        if (!issue.identifier.toLowerCase().includes(needle) && !issue.title.toLowerCase().includes(needle)) continue
        results.push({
          id: `issue:${issue.identifier}`,
          kind: 'issue',
          label: issue.identifier,
          sublabel: `${issue.title} · ${issue.status}`,
          action: { kind: 'open-issue', identifier: issue.identifier },
        })
      }
      for (const session of data.sessions) {
        if (!session.title.toLowerCase().includes(needle) && !session.id.toLowerCase().includes(needle)) continue
        results.push({
          id: `session:${session.id}`,
          kind: 'session',
          label: session.title,
          sublabel: `Session ${session.id}`,
          action: { kind: 'open-session', sessionId: session.id },
        })
      }
      return results
    }

    // ---- icons ----

    function SvgIcon({ size, children }) {
      return h('svg', {
        width: size || 16, height: size || 16, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, children)
    }

    function HomeIcon({ size }) {
      return h(SvgIcon, { size }, h('path', { d: 'M2.5 7.2 8 2.5l5.5 4.7V13a.7.7 0 0 1-.7.7H9.6V9.6H6.4v4.1H3.2a.7.7 0 0 1-.7-.7z' }))
    }

    function ServicesIcon({ size }) {
      return h(SvgIcon, { size },
        h('rect', { x: 2.5, y: 2.5, width: 4.4, height: 4.4, rx: 1 }),
        h('rect', { x: 9.1, y: 2.5, width: 4.4, height: 4.4, rx: 1 }),
        h('rect', { x: 2.5, y: 9.1, width: 4.4, height: 4.4, rx: 1 }),
        h('rect', { x: 9.1, y: 9.1, width: 4.4, height: 4.4, rx: 1 }))
    }

    return {
      inject: ['slots', 'layout', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        const catalogStore = createStore({ status: 'loading', data: null, error: null })
        const quickOpenStore = createStore({ open: false, query: '', index: 0 })
        const noticeStore = createStore(null)
        let uiWorkspace = null
        let sessionsService = null
        const savedTabs = new Map()
        let restored = false
        let restoreTimer = undefined
        let restoreAttempts = 0
        let noticeTimer = undefined

        function notify(message) {
          noticeStore.set(message)
          if (noticeTimer !== undefined) clearTimeout(noticeTimer)
          noticeTimer = setTimeout(() => { noticeTimer = undefined; noticeStore.set(null) }, 4000)
        }

        function storageGet(key) {
          try { return typeof localStorage === 'undefined' ? null : localStorage.getItem(key) } catch (_unavailable) { return null }
        }
        function storageSet(key, value) {
          try { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value) } catch (_unavailable) { /* ignore */ }
        }

        async function refreshCatalog() {
          try {
            const response = await fetch(CATALOG_PATH, { headers: { accept: 'application/json' } })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const data = await response.json()
            catalogStore.set(state => ({ status: 'ready', data, error: null, prev: state.data }))
          } catch (error) {
            catalogStore.set(state => ({
              status: state.data ? 'ready' : 'error',
              data: state.data,
              error: error && error.message ? error.message : String(error),
            }))
          }
        }

        function persistTabs() {
          const values = [...savedTabs.values()]
          storageSet(OPEN_TABS_KEY, JSON.stringify(values))
        }

        function openTabFor(entry, options) {
          const opts = options || {}
          const params = { slug: entry.slug, url: entry.url, name: entry.name }
          savedTabs.set(entry.slug, params)
          persistTabs()
          try {
            ctx.sidebarRight.openContent(SERVICE_TAB_KIND, params, { key: entry.slug })
            return true
          } catch (_noSession) {
            // Restore retries later; it must never fall back to a browser window.
            if (opts.restore) return false
            if (!opts.retry) {
              try {
                ctx.layout.selectPanel(null)
                setTimeout(() => {
                  try { ctx.sidebarRight.openContent(SERVICE_TAB_KIND, params, { key: entry.slug }) } catch (_stillNoSession) {
                    window.open(entry.url, '_blank', 'noopener,noreferrer')
                  }
                }, 80)
                return true
              } catch (_cannotSelect) { /* fall through */ }
            }
            window.open(entry.url, '_blank', 'noopener,noreferrer')
            return false
          }
        }

        function openService(entry, action) {
          const open = action || resolveOpen(entry)
          if (open.kind === 'panel') {
            try {
              ctx.layout.selectPanel(open.panelId)
              return
            } catch (_unregisteredPanel) {
              window.open(entry.url, '_blank', 'noopener,noreferrer')
              return
            }
          }
          if (open.kind === 'window') {
            window.open(open.url || entry.url, '_blank', 'noopener,noreferrer')
            return
          }
          openTabFor(entry)
        }

        function openIssue(identifier) {
          const data = catalogStore.getSnapshot().data
          const entries = data && Array.isArray(data.entries) ? data.entries : []
          const multica = entries.find(entry => entry.slug === 'multica') || entries.find(entry => entry.slug === 'multica-z')
          if (!multica || !multica.url) {
            notify(`${identifier}: Multica service is not in the catalog`)
            return
          }
          const waiting = data && data.home && Array.isArray(data.home.waitingOnOwner) ? data.home.waitingOnOwner : []
          const item = waiting.find(row => row.identifier === identifier)
          const base = String(multica.url).replace(/\/+$/, '')
          const issueUrl = `${base}/${MULTICA_WORKSPACE_SLUG}/issues/${encodeURIComponent(identifier)}`
          openService({
            slug: `multica-issue:${identifier}`,
            url: issueUrl,
            name: item && item.title ? `${identifier} · ${item.title}` : identifier,
            group: 'MOCT',
            level: 'tab',
            health: 'up',
            downSince: null,
          })
        }

        function openSession(sessionId) {
          try { ctx.layout.selectPanel(null) } catch (_noPanel) { /* ignore */ }
          if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
            uiWorkspace.openSession(sessionId)
          } else if (sessionsService && typeof sessionsService.retain === 'function') {
            notify('Open the session from the sidebar')
          }
        }

        function openQuickResult(result) {
          quickOpenStore.set({ open: false, query: '', index: 0 })
          const action = result.action
          if (action.kind === 'open-service') openService(action.entry, action.open)
          else if (action.kind === 'open-issue') openIssue(action.identifier)
          else if (action.kind === 'open-session') openSession(action.sessionId)
          else if (action.kind === 'open-port') window.open(action.url, '_blank', 'noopener,noreferrer')
        }

        function quickOpenData() {
          const data = catalogStore.getSnapshot().data
          const entries = data && Array.isArray(data.entries) ? data.entries : []
          const issues = data && data.home && Array.isArray(data.home.waitingOnOwner) ? data.home.waitingOnOwner : []
          let sessions = []
          try {
            const list = sessionsService && sessionsService.list ? sessionsService.list.getSnapshot() : null
            const byId = list && list.byId ? list.byId : {}
            sessions = Object.values(byId).map(session => ({
              id: session.id,
              title: session.displayTitle || session.title || session.id,
            }))
          } catch (_noSessions) { sessions = [] }
          return {
            entries,
            issues,
            sessions,
            nowMs: Date.now(),
            hostname: typeof location === 'undefined' ? '' : location.hostname,
          }
        }

        // ---- deep links + restore ----

        function findEntry(slug) {
          const data = catalogStore.getSnapshot().data
          const entries = data && Array.isArray(data.entries) ? data.entries : []
          const found = entries.find(entry => entry.slug === slug)
          if (found) return found
          const saved = savedTabs.get(slug)
          if (saved && saved.url) return { slug: saved.slug, url: saved.url, name: saved.name || saved.slug, group: '', health: 'unknown' }
          return null
        }

        function tryRestore() {
          if (restored || restoreTimer !== undefined) return
          const state = catalogStore.getSnapshot()
          if (state.status !== 'ready' || !state.data) return
          try {
            if (ctx.sidebarRight.mounted.getSnapshot() === undefined) return
          } catch (_noMounted) { return }
          const saved = parseOpenServiceTabs(storageGet(OPEN_TABS_KEY))
          for (const item of saved) {
            if (item.url) savedTabs.set(item.slug, { slug: item.slug, url: item.url, name: item.name || item.slug })
          }
          const hashSlug = typeof location === 'undefined' ? null : parseServiceDeepLink(location.hash)
          // The deep-linked tab opens last so it ends up focused.
          const order = saved.map(item => item.slug).filter(slug => slug !== hashSlug)
          if (hashSlug !== null) order.push(hashSlug)
          for (const slug of order) {
            const entry = findEntry(slug)
            if (!entry) continue
            if (!openTabFor(entry, { restore: true })) {
              // After a reload `mounted` publishes before the session surface accepts content.
              if (++restoreAttempts < 40) restoreTimer = setTimeout(() => { restoreTimer = undefined; tryRestore() }, 250)
              return
            }
          }
          restored = true
        }

        // ---- components ----

        function StatusBadge({ entry, nowMs }) {
          const status = serviceStatus(entry, nowMs)
          const color = status === 'live' ? COLORS.ok : status === 'unknown' ? COLORS.secondary : COLORS.danger
          return h('span', {
            style: {
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 999,
              border: `1px solid ${color}`, color, fontSize: 12, whiteSpace: 'nowrap',
            },
          },
            h('span', { 'aria-hidden': true, style: { width: 6, height: 6, borderRadius: '50%', background: color, display: 'inline-block' } }),
            status)
        }

        function Banner({ text }) {
          if (!text) return null
          return h('div', {
            role: 'status',
            style: {
              padding: '8px 12px', borderRadius: 8, marginBottom: 16,
              background: COLORS.warningBg, border: `1px solid ${COLORS.border}`, color: COLORS.primary, fontSize: 13,
            },
          }, text)
        }

        function PanelHeader({ title, subtitle, onRefresh }) {
          return h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 16 } },
            h('div', null,
              h('h2', { style: { margin: 0, fontSize: 20, fontWeight: 600, color: COLORS.primary } }, title),
              subtitle ? h('div', { style: { marginTop: 4, fontSize: 13, color: COLORS.secondary } }, subtitle) : null),
            onRefresh ? h('button', {
              type: 'button', onClick: onRefresh,
              style: { border: `1px solid ${COLORS.border}`, background: 'transparent', color: COLORS.primary, borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: 13 },
            }, 'Refresh') : null)
        }

        function ServiceRow({ entry, nowMs }) {
          const status = serviceStatus(entry, nowMs)
          return h('button', {
            type: 'button', onClick: () => openService(entry),
            style: {
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%',
              textAlign: 'left', padding: '10px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`,
              background: COLORS.module, color: COLORS.primary, cursor: 'pointer', fontSize: 14,
            },
          },
            h('span', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
              h('span', { style: { fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, entry.name),
              h('span', { style: { fontSize: 12, color: COLORS.secondary } }, `${entry.slug} · opens as ${resolveOpen(entry).kind}`)),
            h('span', { style: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 } },
              h(StatusBadge, { entry, nowMs })))
        }

        function HomePage() {
          const state = useStoreValue(catalogStore)
          const data = state.data
          const nowMs = Date.now()
          if (!data) {
            return h('div', { style: { padding: 24, color: COLORS.primary } },
              h(PanelHeader, { title: 'Home', subtitle: 'Services start page', onRefresh: refreshCatalog }),
              state.status === 'error' ? h(Banner, { text: `Services catalog unavailable: ${state.error}` }) : h('div', { style: { color: COLORS.secondary } }, 'Loading services…'))
          }
          const bySlug = new Map((data.entries || []).map(entry => [entry.slug, entry]))
          const pinned = (data.home && data.home.pinned ? data.home.pinned : []).map(slug => bySlug.get(slug)).filter(Boolean)
          const down = (data.home && data.home.down ? data.home.down : []).map(item => ({ entry: bySlug.get(item.slug), downtime: item.downtime })).filter(item => item.entry)
          const waiting = data.home && Array.isArray(data.home.waitingOnOwner) ? data.home.waitingOnOwner : []
          const mmxAvailable = data.home ? data.home.mmxAvailable : false
          return h('div', { style: { padding: 24, overflow: 'auto', height: '100%', boxSizing: 'border-box', color: COLORS.primary } },
            h(PanelHeader, { title: 'Home', subtitle: 'Pinned services, downtime and MMX items waiting on the Owner', onRefresh: refreshCatalog }),
            h(Banner, { text: data.banner }),
            h('section', { style: { marginBottom: 24 } },
              h('h3', { style: { fontSize: 14, margin: '0 0 8px', color: COLORS.secondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 } }, 'Pinned'),
              pinned.length === 0 ? h('div', { style: { color: COLORS.secondary, fontSize: 13 } }, 'No pinned services in the catalog.') :
                h('div', { style: { display: 'grid', gap: 8 } }, pinned.map(entry => h(ServiceRow, { key: entry.slug, entry, nowMs })))),
            h('section', { style: { marginBottom: 24 } },
              h('h3', { style: { fontSize: 14, margin: '0 0 8px', color: COLORS.secondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 } }, 'Down'),
              down.length === 0 ? h('div', { style: { color: COLORS.secondary, fontSize: 13 } }, 'All catalog services are up.') :
                h('div', { style: { display: 'grid', gap: 8 } }, down.map(item => h('div', {
                  key: item.entry.slug, style: { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 12px', borderRadius: 8, border: `1px solid ${COLORS.border}`, background: COLORS.module },
                },
                  h('button', {
                    type: 'button', onClick: () => openService(item.entry),
                    style: { border: 0, background: 'transparent', color: COLORS.primary, padding: 0, cursor: 'pointer', fontSize: 14, fontWeight: 500 },
                  }, item.entry.name),
                  h('span', { style: { color: COLORS.danger, fontSize: 13 } }, item.downtime || 'down'))))),
            h('section', null,
              h('h3', { style: { fontSize: 14, margin: '0 0 8px', color: COLORS.secondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 } }, 'Waiting on Owner'),
              !mmxAvailable ? h('div', { style: { color: COLORS.secondary, fontSize: 13 } }, 'MMX items unavailable.') :
                waiting.length === 0 ? h('div', { style: { color: COLORS.secondary, fontSize: 13 } }, 'Nothing waiting on the Owner.') :
                  h('div', { style: { display: 'grid', gap: 8 } }, waiting.map(item => h('button', {
                    key: item.identifier, type: 'button', onClick: () => openIssue(item.identifier),
                    style: {
                      display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '10px 12px', borderRadius: 8,
                      border: `1px solid ${COLORS.border}`, background: COLORS.module, color: COLORS.primary, cursor: 'pointer', fontSize: 14,
                    },
                  },
                    h('span', { style: { fontWeight: 600, color: COLORS.accent } }, item.identifier),
                    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, item.title),
                    h('span', { style: { marginLeft: 'auto', fontSize: 12, color: COLORS.secondary } }, item.status))))))
        }

        function ServicesPage() {
          const state = useStoreValue(catalogStore)
          const data = state.data
          const nowMs = Date.now()
          if (!data) {
            return h('div', { style: { padding: 24, color: COLORS.primary } },
              h(PanelHeader, { title: 'Services', subtitle: 'Catalog grouped by service group', onRefresh: refreshCatalog }),
              state.status === 'error' ? h(Banner, { text: `Services catalog unavailable: ${state.error}` }) : h('div', { style: { color: COLORS.secondary } }, 'Loading services…'))
          }
          const groups = groupServices(data.entries || [])
          return h('div', { style: { padding: 24, overflow: 'auto', height: '100%', boxSizing: 'border-box', color: COLORS.primary } },
            h(PanelHeader, { title: 'Services', subtitle: `${(data.entries || []).length} services in ${groups.length} groups`, onRefresh: refreshCatalog }),
            h(Banner, { text: data.banner }),
            groups.map(group => h('section', { key: group.group, style: { marginBottom: 24 } },
              h('h3', { style: { fontSize: 14, margin: '0 0 8px', color: COLORS.secondary, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4 } }, group.group),
              h('div', { style: { display: 'grid', gap: 8 } }, group.entries.map(entry => h(ServiceRow, { key: entry.slug, entry, nowMs }))))))
        }

        function ServiceTabBody(props) {
          const info = props.useTabInfo()
          const tab = info.tab
          const params = (tab.navigation && tab.navigation.params) || {}
          const url = params.url
          const slug = params.slug || ''
          const name = params.name || slug || 'Service'
          const [reloadKey, setReloadKey] = useState(0)
          const [loaded, setLoaded] = useState(false)
          const [slow, setSlow] = useState(false)
          const [signingIn, setSigningIn] = useState(false)
          const timerRef = useRef(undefined)

          useEffect(() => {
            if (tab.visible && slug) {
              try {
                if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', serviceDeepLink(slug))
              } catch (_noHistory) { /* ignore */ }
            }
          }, [tab.visible, slug])

          useEffect(() => {
            setLoaded(false)
            setSlow(false)
            const timer = setTimeout(() => setSlow(true), 6000)
            return () => clearTimeout(timer)
          }, [url, reloadKey])

          useEffect(() => () => {
            if (timerRef.current !== undefined) clearInterval(timerRef.current)
          }, [])

          const signIn = useCallback(() => {
            if (!url) return
            let popup = null
            try {
              popup = window.open(url, `dsh-services-signin-${slug}`, 'popup,width=560,height=720')
            } catch (_blocked) { popup = null }
            if (!popup) {
              // Popup blocked: fall back to a normal tab and reload when the window regains focus.
              window.open(url, '_blank', 'noopener,noreferrer')
              const onFocus = () => { window.removeEventListener('focus', onFocus); setReloadKey(value => value + 1) }
              window.addEventListener('focus', onFocus)
              return
            }
            setSigningIn(true)
            if (timerRef.current !== undefined) clearInterval(timerRef.current)
            timerRef.current = setInterval(() => {
              let done = false
              try { done = popup.closed } catch (_crossOrigin) { done = false }
              if (done) {
                clearInterval(timerRef.current)
                timerRef.current = undefined
                setSigningIn(false)
                setReloadKey(value => value + 1)
              }
            }, 800)
          }, [url, slug])

          if (!url) {
            return h('div', { style: { padding: 16, color: COLORS.primary } }, 'This service tab has no URL.')
          }

          return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 } },
            h('div', {
              style: {
                display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderBottom: `1px solid ${COLORS.border}`,
                fontSize: 12, color: COLORS.secondary, flexShrink: 0,
              },
            },
              h('span', { style: { fontWeight: 500, color: COLORS.primary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
              h('span', { style: { flex: 1 } }),
              h('button', {
                type: 'button', onClick: () => { setLoaded(false); setSlow(false); setReloadKey(value => value + 1) },
                style: { border: `1px solid ${COLORS.border}`, background: 'transparent', color: COLORS.primary, borderRadius: 6, padding: '2px 8px', cursor: 'pointer', fontSize: 12 },
              }, 'Reload'),
              h('button', {
                type: 'button', onClick: signIn, 'aria-label': `Sign in to ${name} in a popup`,
                style: {
                  border: `1px solid ${COLORS.accent}`, background: 'transparent', color: COLORS.accent,
                  borderRadius: 6, padding: '2px 8px', cursor: 'pointer', fontSize: 12, fontWeight: 500,
                },
              }, signingIn ? 'Sign in…' : 'Sign in')),
            slow && !loaded ? h('div', {
              role: 'status',
              style: { padding: '6px 10px', fontSize: 12, background: COLORS.warningBg, borderBottom: `1px solid ${COLORS.border}`, color: COLORS.primary },
            }, 'Still loading? If Cloudflare Access is blocking this page, click Sign in to authenticate in a popup — the tab reloads automatically.') : null,
            h('iframe', {
              key: reloadKey,
              src: url,
              title: name,
              onLoad: () => setLoaded(true),
              referrerPolicy: 'no-referrer-when-downgrade',
              style: { border: 0, width: '100%', flex: 1, minHeight: 0, background: '#fff' },
            }))
        }

        function ServiceTabTitle(props) {
          const info = props.useTabInfo()
          const params = (info.tab.navigation && info.tab.navigation.params) || {}
          return h('span', null, params.name || params.slug || info.tab.title || 'Service')
        }

        function QuickOpenOverlay() {
          const state = useStoreValue(quickOpenStore)
          const [query, setQuery] = useState('')
          const [index, setIndex] = useState(0)
          const inputRef = useRef(null)
          const data = useMemo(() => (state.open ? quickOpenData() : null), [state.open, catalogStore.getSnapshot().data, sessionsService])
          const results = useMemo(() => (state.open && data ? buildQuickOpenResults(query, data) : []), [state.open, query, data])

          useEffect(() => {
            if (!state.open) return
            setQuery(state.query || '')
            setIndex(0)
            const timer = setTimeout(() => { if (inputRef.current) inputRef.current.focus() }, 0)
            return () => clearTimeout(timer)
          }, [state.open])

          useEffect(() => { setIndex(current => Math.min(current, Math.max(0, results.length - 1))) }, [results.length])

          if (!state.open) return null
          const close = () => quickOpenStore.set({ open: false, query: '', index: 0 })
          const choose = (result) => { if (result) openQuickResult(result) }

          return h('div', {
            role: 'dialog', 'aria-label': 'Quick open', 'aria-modal': true,
            onClick: (event) => { if (event.target === event.currentTarget) close() },
            style: {
              position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
              paddingTop: '12vh', background: 'rgba(0,0,0,0.35)', pointerEvents: 'auto',
            },
          },
            h('div', {
              style: {
                width: 560, maxWidth: 'calc(100vw - 32px)', maxHeight: '70vh', display: 'flex', flexDirection: 'column',
                background: 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-module-platform, #1f1f1f))',
                color: COLORS.primary, borderRadius: 12, border: `1px solid ${COLORS.border}`, overflow: 'hidden',
                boxShadow: '0 12px 40px rgba(0,0,0,0.35)',
              },
            },
              h('input', {
                ref: inputRef, type: 'text', value: query, placeholder: 'Services, M-750, sessions, :port',
                'aria-label': 'Quick open query', spellCheck: false, autoComplete: 'off',
                onChange: (event) => { setQuery(event.currentTarget.value); setIndex(0) },
                onKeyDown: (event) => {
                  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
                  else if (event.key === 'ArrowDown') { event.preventDefault(); setIndex(current => Math.min(current + 1, Math.max(0, results.length - 1))) }
                  else if (event.key === 'ArrowUp') { event.preventDefault(); setIndex(current => Math.max(current - 1, 0)) }
                  else if (event.key === 'Enter') { event.preventDefault(); choose(results[index]) }
                },
                style: {
                  border: 0, outline: 'none', padding: '14px 16px', fontSize: 15, background: 'transparent',
                  color: COLORS.primary, borderBottom: `1px solid ${COLORS.border}`, width: '100%', boxSizing: 'border-box',
                },
              }),
              h('div', { style: { overflow: 'auto', padding: 6 } },
                results.length === 0
                  ? h('div', { style: { padding: '12px 10px', fontSize: 13, color: COLORS.secondary } }, query.trim() === '' ? 'Type to search services, issues, sessions or :port' : 'No matches')
                  : results.map((result, position) => h('button', {
                    key: result.id, type: 'button',
                    onMouseEnter: () => setIndex(position),
                    onClick: () => choose(result),
                    style: {
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%', textAlign: 'left',
                      padding: '8px 10px', borderRadius: 8, border: 0, cursor: 'pointer', fontSize: 14,
                      background: position === index ? 'var(--dsw-alias-bg-module-platform, rgba(127,127,127,0.16))' : 'transparent',
                      color: COLORS.primary,
                    },
                  },
                    h('span', { style: { fontWeight: 500 } }, result.label),
                    h('span', { style: { fontSize: 12, color: COLORS.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, result.sublabel))))))
        }

        function NoticeToast() {
          const message = useStoreValue(noticeStore)
          if (!message) return null
          return h('div', {
            role: 'status',
            style: {
              position: 'fixed', bottom: 20, left: '50%', transform: 'translateX(-50%)', zIndex: 1001,
              padding: '8px 14px', borderRadius: 8, fontSize: 13, pointerEvents: 'auto',
              background: 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-module-platform, #1f1f1f))',
              color: COLORS.primary, border: `1px solid ${COLORS.border}`,
            },
          }, message)
        }

        // ---- registrations ----

        ctx.effect(() => () => {
          if (noticeTimer !== undefined) clearTimeout(noticeTimer)
        }, 'dsh-services: timers')

        ctx.effect(() => ctx.sidebarRight.hostPanel(HOME_PANEL_ID), 'dsh-services: host right sidebar for home')
        ctx.effect(() => ctx.sidebarRight.hostPanel(SERVICES_PANEL_ID), 'dsh-services: host right sidebar for services')

        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: SERVICE_TAB_ID,
          kind: SERVICE_TAB_KIND,
          keepMounted: true,
          priority: 'extension',
          title: () => 'Service',
        }), 'dsh-services: service tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab', key: SERVICE_TAB_ID,
        }, ServiceTabBody)), 'dsh-services: service tab body')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
          name: 'sidebar.right.pane.tab.title', key: SERVICE_TAB_ID,
        }, ServiceTabTitle)), 'dsh-services: service tab title')

        ctx.effect(() => ctx.slots.inject('main', function* () {
          yield ctx.slots.register({ name: 'main', key: HOME_PANEL_ID }, HomePage)
          yield ctx.slots.register({ name: 'main', key: SERVICES_PANEL_ID }, ServicesPage)
        }), 'dsh-services: main panels')

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: HOME_PANEL_ID, order: 5, label: () => 'Home',
        }, HomeIcon)), 'dsh-services: home sidebar entry')

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: SERVICES_PANEL_ID, order: 10, label: () => 'Services',
        }, ServicesIcon)), 'dsh-services: services sidebar entry')

        ctx.effect(() => ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({ name: 'shell.overlay', id: 'dsh-services.quick-open' }, QuickOpenOverlay)
          yield ctx.slots.register({ name: 'shell.overlay', id: 'dsh-services.notice' }, NoticeToast)
        }), 'dsh-services: overlays')

        ctx.inject(['shortcuts'], (scope) => {
          scope.effect(() => scope.shortcuts.register({
            id: QUICK_OPEN_SHORTCUT,
            label: () => 'Quick open services, issues, sessions, :port',
            aliases: ['services', 'quick open', 'go to'],
            // primary+K belongs to DSH session search; Web on Linux rejects this chord.
            defaults: {
              'desktop:macos': { code: 'KeyK', modifiers: ['primary', 'shift'] },
              'desktop:windows': { code: 'KeyK', modifiers: ['primary', 'shift'] },
              'desktop:linux': { code: 'KeyK', modifiers: ['primary', 'shift'] },
              'web:macos': { code: 'KeyK', modifiers: ['primary', 'shift'] },
              'web:windows': { code: 'KeyK', modifiers: ['primary', 'shift'] },
            },
            regions: ['page', 'editable', 'terminal'],
            modals: [],
            resolve: () => ({
              status: 'handled',
              run: () => { quickOpenStore.set({ open: true, query: '', index: 0 }) },
            }),
          }), 'dsh-services: quick open shortcut')
        })

        ctx.inject(['sessions'], (scope) => { sessionsService = scope.sessions })
        ctx.inject(['uiWorkspace'], (scope) => { uiWorkspace = scope.uiWorkspace })

        // Catalog lifecycle: initial fetch, periodic refresh, restore open tabs.
        ctx.effect(() => {
          let disposed = false
          void refreshCatalog()
          const interval = setInterval(() => { if (!disposed) void refreshCatalog() }, 60000)
          const unsubscribeCatalog = catalogStore.subscribe(() => { tryRestore() })
          let unsubscribeMounted = () => {}
          try { unsubscribeMounted = ctx.sidebarRight.mounted.subscribe(() => { tryRestore() }) } catch (_noMounted) { /* ignore */ }
          const unsubscribeTabs = ctx.sidebarRight.openTabs.subscribe(() => {
            // ObservableSnapshot listeners take no arguments; read the snapshot.
            // Until restore runs, storage is the only record of the tabs to reopen.
            if (!restored) return
            const live = new Set()
            for (const tab of ctx.sidebarRight.openTabs.getSnapshot()) {
              if (tab.kind === SERVICE_TAB_KIND && typeof tab.contentId === 'string' && tab.contentId.startsWith(CONTENT_PREFIX)) {
                try { live.add(decodeURIComponent(tab.contentId.slice(CONTENT_PREFIX.length))) } catch (_bad) { /* ignore */ }
              }
            }
            let changed = false
            for (const slug of [...savedTabs.keys()]) {
              if (!live.has(slug)) { savedTabs.delete(slug); changed = true }
            }
            if (changed) persistTabs()
          })
          const onHashChange = () => {
            const slug = parseServiceDeepLink(location.hash)
            if (slug === null) return
            const entry = findEntry(slug)
            if (entry) openTabFor(entry, { retry: true })
          }
          if (typeof window !== 'undefined') window.addEventListener('hashchange', onHashChange)
          return () => {
            disposed = true
            clearInterval(interval)
            if (restoreTimer !== undefined) clearTimeout(restoreTimer)
            unsubscribeCatalog()
            unsubscribeMounted()
            unsubscribeTabs()
            if (typeof window !== 'undefined') window.removeEventListener('hashchange', onHashChange)
          }
        }, 'dsh-services: catalog lifecycle')
      },
    }
  },
})
