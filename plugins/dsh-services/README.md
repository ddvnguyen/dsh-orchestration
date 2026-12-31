# @ddvnguyen/dsh-services

DSH 0.3 plugin that turns the Muximux portal catalog into a native Services surface.

## Host half (`lib/index.js`)

- `apply(ctx, config)` registers `GET /api/services/catalog` on the DSH web server.
- The catalog is fetched server-side from `https://portal.ddvnguyen.com/api/services`
  over the tailnet (override with `config.catalogEndpoint` or
  `DSH_SERVICES_CATALOG_URL`). Public DNS returns a Cloudflare Access 302.
- The last-good copy is cached at `$DSH_HOME/services-catalog.json` (override
  with `config.cachePath`). When the portal is unreachable the handler serves
  the cache with a `server-01 is down` banner.
- Home "Waiting on Owner" comes from the Multica issues API
  (`GET {server_url}/api/issues?workspace_id=…&status=wait_for_decision`).
  `resolveMmxSource()` derives the URL and bearer token from
  `~/.multica/config.json` (or `MULTICA_CONFIG_PATH`); override with
  `config.mmxItemsUrl` / `DSH_SERVICES_MMX_ITEMS_URL` and `config.mmxToken` /
  `DSH_SERVICES_MMX_TOKEN` / `MULTICA_TOKEN`. The DSH host needs a Multica
  token to read this list.

## Client half (`lib/client.js`)

- Sidebar entries **Home** and **Services** (`sidebar.panellist` + keyed `main` panels).
- **Home**: pinned services, down services with downtime, MMX items waiting on the Owner.
- **Services**: catalog grouped by group with live/down status and downtime.
- **3-level opening**: `panel` selects the DSH main panel, `tab` opens a
  keep-mounted live iframe in the right sidebar (`dsh-service` tab kind, no
  address bar, deep link `#/services/<slug>`, restored on reload), `window`
  opens a normal browser window (Pocket ID and Approval Gate always).
- **Quick open**: `Ctrl/Cmd+Shift+K` (no default on Web/Linux; bind it in shortcut settings) searches services,
  MMX issues (`M-750` opens `/{workspaceSlug}/issues/M-750` in a live tab),
  sessions and `:port` (opens a new browser window to
  `http://<host>:<port>` to avoid mixed-content iframe failures).
- **Cloudflare Access**: every service tab carries an always-available
  **Sign in** button that opens the service in a popup and reloads the iframe
  when the popup closes. A cross-origin iframe's redirect `Location` cannot be
  read from the browser and the tailnet server probe never sees Access, so
  detection is best-effort (a slow-load hint appears after 6s) rather than
  automatic.

## Build

```bash
ESBUILD_BIN=/path/to/esbuild npm run build
```

Then publish `plugins/dsh-services` to the local Verdaccio registry and add
`@ddvnguyen/dsh-services` to the lane profile `dependencies` and
`dsh.profile.bundles`.
