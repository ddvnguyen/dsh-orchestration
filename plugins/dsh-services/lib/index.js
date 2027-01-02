// plugins/dsh-services/src/catalog.ts
var SERVICE_LEVELS = ["panel", "tab", "window"];
var DEFAULT_GROUP = "Ungrouped";
var DEFAULT_CATALOG_TIMEOUT_MS = 4e3;
var CatalogUnavailableError = class extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = "CatalogUnavailableError";
  }
};
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function str(value) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}
function pick(record, ...keys) {
  for (const key of keys) {
    const value = record[key];
    if (value !== void 0 && value !== null) return value;
  }
  return void 0;
}
function parseHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
function parseLevel(value) {
  return SERVICE_LEVELS.includes(value) ? value : "tab";
}
function parseHealth(record) {
  const raw = pick(record, "health", "status");
  if (raw === "up" || raw === "ok") return "up";
  if (raw === "down" || raw === "error") return "down";
  if (typeof record["live"] === "boolean" && str(record["checked_at"]) !== null) {
    return record["live"] ? "up" : "down";
  }
  return "unknown";
}
function parseEntry(record) {
  const slug = str(pick(record, "slug", "id"));
  const rawUrl = str(pick(record, "url"));
  const url = rawUrl === null ? null : parseHttpUrl(rawUrl);
  if (slug === null || url === null) return null;
  return {
    slug,
    name: str(pick(record, "name", "title")) ?? slug,
    group: str(pick(record, "group", "category")) ?? DEFAULT_GROUP,
    url,
    level: parseLevel(record["level"]),
    pinned: record["pinned"] === true,
    kind: record["kind"] === "api" ? "api" : "page",
    health: parseHealth(record),
    downSince: str(pick(record, "down_since", "downSince"))
  };
}
function parseCatalog(payload) {
  let rows;
  if (Array.isArray(payload)) rows = payload;
  else if (isRecord(payload) && Array.isArray(payload["services"])) rows = payload["services"];
  else if (isRecord(payload) && Array.isArray(payload["entries"])) rows = payload["entries"];
  else throw new CatalogUnavailableError("catalog payload has no service list");
  const seen = /* @__PURE__ */ new Set();
  const entries = [];
  let rejected = 0;
  for (const row of rows) {
    const entry = isRecord(row) ? parseEntry(row) : null;
    if (entry === null || seen.has(entry.slug)) {
      rejected += 1;
      continue;
    }
    seen.add(entry.slug);
    entries.push(entry);
  }
  return { entries, rejected };
}
async function fetchCatalog(options) {
  const { endpoint, timeoutMs = DEFAULT_CATALOG_TIMEOUT_MS } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const work = (async () => {
    const response = await fetchImpl(endpoint, {
      signal: controller.signal,
      headers: { accept: "application/json" }
    });
    if (!response.ok) throw new CatalogUnavailableError(`GET ${endpoint} returned HTTP ${response.status}`);
    return parseCatalog(await response.json());
  })();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new CatalogUnavailableError(`GET ${endpoint} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } catch (error) {
    if (error instanceof CatalogUnavailableError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new CatalogUnavailableError(`GET ${endpoint} failed: ${reason}`, { cause: error });
  } finally {
    if (timer !== void 0) clearTimeout(timer);
  }
}

// plugins/dsh-services/src/cache.ts
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
async function readCatalogCache(path) {
  let raw;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    return null;
  }
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const savedAt = parsed.savedAt;
    if (typeof savedAt !== "string" || Number.isNaN(Date.parse(savedAt))) return null;
    return { savedAt, entries: parseCatalog(parsed).entries };
  } catch {
    return null;
  }
}
async function writeCatalogCache(path, catalog, now) {
  await mkdir(dirname(path), { recursive: true });
  const body = { savedAt: now.toISOString(), entries: catalog.entries };
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(body, null, 2)}
`, "utf8");
  await rename(tmp, path);
}

// plugins/dsh-services/src/state.ts
var SERVER_DOWN_LABEL = "server-01 is down";
async function resolveCatalog(options) {
  const now = options.now ?? (() => /* @__PURE__ */ new Date());
  try {
    const catalog = await fetchCatalog(options);
    const fetchedAt = now();
    try {
      await writeCatalogCache(options.cachePath, catalog, fetchedAt);
    } catch {
    }
    return { source: "live", entries: catalog.entries, savedAt: fetchedAt.toISOString(), banner: null };
  } catch (error) {
    if (!(error instanceof CatalogUnavailableError)) throw error;
    const cached = await readCatalogCache(options.cachePath);
    if (cached !== null) {
      return {
        source: "cache",
        entries: cached.entries,
        savedAt: cached.savedAt,
        banner: `${SERVER_DOWN_LABEL} \u2014 showing cached catalog saved ${cached.savedAt}`
      };
    }
    return { source: "none", entries: [], savedAt: null, banner: `${SERVER_DOWN_LABEL} \u2014 no cached catalog yet` };
  }
}

// plugins/dsh-services/src/home.ts
var MINUTE_MS = 6e4;
var HOUR_MS = 60 * MINUTE_MS;
var DAY_MS = 24 * HOUR_MS;
function formatDowntime(downSince, nowMs) {
  if (downSince === null) return null;
  const startMs = Date.parse(downSince);
  if (Number.isNaN(startMs)) return null;
  const elapsed = Math.max(0, nowMs - startMs);
  if (elapsed < HOUR_MS) return `down ${Math.floor(elapsed / MINUTE_MS)}m`;
  if (elapsed < DAY_MS) {
    const hours = Math.floor(elapsed / HOUR_MS);
    const minutes = Math.floor(elapsed % HOUR_MS / MINUTE_MS);
    return `down ${hours}h ${minutes}m`;
  }
  return `down ${Math.floor(elapsed / DAY_MS)}d`;
}
function buildHome(entries, mmxItems, nowMs) {
  return {
    pinned: entries.filter((entry) => entry.pinned),
    down: entries.filter((entry) => entry.health === "down").map((entry) => ({ entry, downtime: formatDowntime(entry.downSince, nowMs) })),
    waitingOnOwner: mmxItems.filter((item) => item.status === "wait_for_decision")
  };
}

// plugins/dsh-services/src/open.ts
var ALWAYS_WINDOW_SLUGS = /* @__PURE__ */ new Set(["pocket-id", "approval-gate"]);
function resolveOpen(entry) {
  if (ALWAYS_WINDOW_SLUGS.has(entry.slug)) return { kind: "window", url: entry.url };
  switch (entry.level) {
    case "panel":
      return { kind: "panel", panelId: entry.slug };
    case "tab":
      return { kind: "tab", slug: entry.slug, url: entry.url, hash: `#/services/${encodeURIComponent(entry.slug)}` };
    case "window":
      return { kind: "window", url: entry.url };
  }
}
function parseQuickOpen(input) {
  const text = input.trim();
  const portMatch = /^:(\d{1,5})$/.exec(text);
  if (portMatch !== null) {
    const port = Number(portMatch[1]);
    if (port >= 1 && port <= 65535) return { kind: "port", port };
  }
  if (/^[A-Za-z]+-\d+$/.test(text)) return { kind: "issue", identifier: text.toUpperCase() };
  return { kind: "text", text };
}

// plugins/dsh-services/src/access.ts
function isAccessLoginRedirect(location, base) {
  if (location === null || location === void 0 || location === "") return false;
  let url;
  try {
    url = new URL(location, base);
  } catch {
    return false;
  }
  return url.hostname.endsWith(".cloudflareaccess.com") || url.pathname.startsWith("/cdn-cgi/access/");
}

// plugins/dsh-services/src/server.ts
function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}
function createServicesHandler(options) {
  return async (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
    }
    try {
      const now = options.now ?? (() => /* @__PURE__ */ new Date());
      const state = await resolveCatalog(options);
      let mmxItems = [];
      let mmxAvailable = options.mmxItems !== void 0;
      if (options.mmxItems !== void 0) {
        try {
          mmxItems = await options.mmxItems();
        } catch {
          mmxItems = [];
          mmxAvailable = false;
        }
      }
      const home = buildHome(state.entries, mmxItems, now().getTime());
      const body = {
        source: state.source,
        banner: state.banner,
        savedAt: state.savedAt,
        entries: state.entries.map((entry) => ({ ...entry, open: resolveOpen(entry) })),
        home: {
          pinned: home.pinned.map((entry) => entry.slug),
          down: home.down.map((item) => ({ slug: item.entry.slug, downtime: item.downtime })),
          waitingOnOwner: home.waitingOnOwner,
          mmxAvailable
        }
      };
      return json(body, 200);
    } catch (error) {
      if (error instanceof CatalogUnavailableError) return json({ error: error.message }, 502);
      return json({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  };
}

// plugins/dsh-services/src/client-model.ts
var SERVICE_TAB_KIND = "dsh-service";
var SERVICE_TAB_ID = "@ddvnguyen/dsh-services";
var SERVICES_PANEL_ID = "services";
var HOME_PANEL_ID = "home";
var SERVICES_CATALOG_PATH = "/api/services/catalog";
var SERVICE_DEEP_LINK_PREFIX = "#/services/";
var OPEN_SERVICE_TABS_KEY = "dsh.services.openTabs";
var PORT_HOST_FALLBACK = "100.127.245.31";
function groupServices(entries) {
  const groups = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    const bucket = groups.get(entry.group);
    if (bucket === void 0) groups.set(entry.group, [entry]);
    else bucket.push(entry);
  }
  return [...groups].map(([group, grouped]) => ({ group, entries: grouped }));
}
function serviceStatus(entry, nowMs) {
  if (entry.health === "up") return "live";
  if (entry.health === "down") return formatDowntime(entry.downSince, nowMs) ?? "down";
  return "unknown";
}
function serviceDeepLink(slug) {
  return `${SERVICE_DEEP_LINK_PREFIX}${encodeURIComponent(slug)}`;
}
function parseServiceDeepLink(hashOrPath) {
  if (hashOrPath === null || hashOrPath === void 0 || hashOrPath === "") return null;
  const match = /^#?\/services\/([^/?#]+)$/.exec(hashOrPath.trim());
  if (match === null) return null;
  try {
    const slug = decodeURIComponent(match[1]);
    return slug === "" ? null : slug;
  } catch {
    return null;
  }
}
function serializeOpenServiceTabs(slugs) {
  return JSON.stringify([...new Set(slugs)]);
}
function parseOpenServiceTabs(raw) {
  if (raw === null || raw === void 0 || raw === "") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((value) => typeof value === "string" && value !== ""))];
  } catch {
    return [];
  }
}
function portUrl(port, hostname) {
  const host = hostname.trim() === "" ? PORT_HOST_FALLBACK : hostname.trim();
  return `http://${host}:${port}`;
}
function matches(text, needle) {
  return text.toLowerCase().includes(needle);
}
function buildQuickOpenResults(input, data) {
  const query = parseQuickOpen(input);
  if (query.kind === "port") {
    const url = portUrl(query.port, data.hostname);
    return [{
      id: `port:${query.port}`,
      kind: "port",
      label: `:${query.port}`,
      sublabel: url,
      action: { kind: "open-port", port: query.port, url }
    }];
  }
  const text = query.kind === "issue" ? query.identifier : query.text;
  if (text === "") return [];
  const needle = text.toLowerCase();
  const results = [];
  if (query.kind === "issue") {
    const issue = data.issues.find((item) => item.identifier.toUpperCase() === query.identifier);
    results.push({
      id: `issue:${query.identifier}`,
      kind: "issue",
      label: query.identifier,
      sublabel: issue === void 0 ? "Open in Multica" : `${issue.title} \xB7 ${issue.status}`,
      action: { kind: "open-issue", identifier: query.identifier }
    });
  }
  for (const entry of data.entries) {
    if (!matches(entry.name, needle) && !matches(entry.slug, needle) && !matches(entry.group, needle)) continue;
    results.push({
      id: `service:${entry.slug}`,
      kind: "service",
      label: entry.name,
      sublabel: `${entry.group} \xB7 ${serviceStatus(entry, data.nowMs)}`,
      action: { kind: "open-service", entry, open: resolveOpen(entry) }
    });
  }
  for (const issue of data.issues) {
    if (query.kind === "issue" && issue.identifier.toUpperCase() === query.identifier) continue;
    if (!matches(issue.identifier, needle) && !matches(issue.title, needle)) continue;
    results.push({
      id: `issue:${issue.identifier}`,
      kind: "issue",
      label: issue.identifier,
      sublabel: `${issue.title} \xB7 ${issue.status}`,
      action: { kind: "open-issue", identifier: issue.identifier }
    });
  }
  for (const session of data.sessions) {
    if (!matches(session.title, needle) && !matches(session.id, needle)) continue;
    results.push({
      id: `session:${session.id}`,
      kind: "session",
      label: session.title,
      sublabel: `Session ${session.id}`,
      action: { kind: "open-session", sessionId: session.id }
    });
  }
  return results;
}

// plugins/dsh-services/src/host.ts
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
var DEFAULT_CATALOG_ENDPOINT = "https://portal.ddvnguyen.com/api/services";
var CATALOG_ROUTE_PATH = "/api/services/catalog";
var name = "@ddvnguyen/dsh-services";
var inject = ["webServer"];
function defaultCachePath() {
  const home = process.env["DSH_HOME"] ?? join(homedir(), ".dsh");
  return join(home, "services-catalog.json");
}
function readMulticaCliConfig(configPath) {
  const path = configPath ?? process.env["MULTICA_CONFIG_PATH"] ?? join(homedir(), ".multica", "config.json");
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    return {
      ...typeof raw["server_url"] === "string" ? { serverUrl: raw["server_url"] } : {},
      ...typeof raw["workspace_id"] === "string" ? { workspaceId: raw["workspace_id"] } : {},
      ...typeof raw["token"] === "string" ? { token: raw["token"] } : {}
    };
  } catch {
    return {};
  }
}
function sameOrigin(a, b) {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}
function resolveMmxSource(config = {}, env = process.env) {
  const cli = readMulticaCliConfig(config.multicaConfigPath);
  const explicitUrl = config.mmxItemsUrl ?? env["DSH_SERVICES_MMX_ITEMS_URL"];
  let url = explicitUrl;
  if ((url === void 0 || url === "") && cli.serverUrl !== void 0 && cli.workspaceId !== void 0) {
    const base = cli.serverUrl.replace(/\/+$/, "");
    url = `${base}/api/issues?workspace_id=${encodeURIComponent(cli.workspaceId)}&status=wait_for_decision&limit=50`;
  }
  if (url === void 0 || url === "") return null;
  const multicaToken = cli.serverUrl === void 0 || sameOrigin(url, cli.serverUrl) ? cli.token ?? env["MULTICA_TOKEN"] : void 0;
  const token = config.mmxToken ?? env["DSH_SERVICES_MMX_TOKEN"] ?? multicaToken;
  return token === void 0 || token === "" ? { url } : { url, token };
}
async function fetchMmxItems(url, fetchImpl = fetch, options = {}) {
  const headers = { accept: "application/json" };
  if (options.token !== void 0 && options.token !== "") headers["authorization"] = `Bearer ${options.token}`;
  const signal = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_CATALOG_TIMEOUT_MS);
  const response = await fetchImpl(url, { headers, signal });
  if (!response.ok) throw new Error(`GET ${url} returned HTTP ${response.status}`);
  const payload = await response.json();
  const envelope = typeof payload === "object" && payload !== null ? payload : null;
  const rows = Array.isArray(payload) ? payload : envelope !== null && Array.isArray(envelope.items) ? envelope.items : envelope !== null && Array.isArray(envelope.issues) ? envelope.issues : [];
  const items = [];
  for (const row of rows) {
    if (typeof row !== "object" || row === null) continue;
    const record = row;
    if (typeof record["identifier"] !== "string" || typeof record["title"] !== "string") continue;
    items.push({
      identifier: record["identifier"],
      title: record["title"],
      status: typeof record["status"] === "string" ? record["status"] : ""
    });
  }
  return items;
}
function apply(ctx, config = {}) {
  const endpoint = config.catalogEndpoint ?? process.env["DSH_SERVICES_CATALOG_URL"] ?? DEFAULT_CATALOG_ENDPOINT;
  const mmx = resolveMmxSource(config);
  const handler = createServicesHandler({
    endpoint,
    cachePath: config.cachePath ?? defaultCachePath(),
    ...config.timeoutMs === void 0 ? {} : { timeoutMs: config.timeoutMs },
    ...mmx === null ? {} : {
      mmxItems: () => fetchMmxItems(mmx.url, fetch, {
        ...mmx.token === void 0 ? {} : { token: mmx.token },
        ...config.timeoutMs === void 0 ? {} : { timeoutMs: config.timeoutMs }
      })
    }
  });
  ctx.effect(() => ctx.webServer.register({
    kind: "exact",
    path: CATALOG_ROUTE_PATH,
    resource: (request) => handler(request)
  }), "dsh-services: GET /api/services/catalog");
}
export {
  ALWAYS_WINDOW_SLUGS,
  CATALOG_ROUTE_PATH,
  CatalogUnavailableError,
  DEFAULT_CATALOG_ENDPOINT,
  DEFAULT_CATALOG_TIMEOUT_MS,
  DEFAULT_GROUP,
  HOME_PANEL_ID,
  OPEN_SERVICE_TABS_KEY,
  PORT_HOST_FALLBACK,
  SERVER_DOWN_LABEL,
  SERVICES_CATALOG_PATH,
  SERVICES_PANEL_ID,
  SERVICE_DEEP_LINK_PREFIX,
  SERVICE_LEVELS,
  SERVICE_TAB_ID,
  SERVICE_TAB_KIND,
  apply,
  buildHome,
  buildQuickOpenResults,
  createServicesHandler,
  fetchCatalog,
  fetchMmxItems,
  formatDowntime,
  groupServices,
  inject,
  isAccessLoginRedirect,
  name,
  parseCatalog,
  parseOpenServiceTabs,
  parseQuickOpen,
  parseServiceDeepLink,
  portUrl,
  readCatalogCache,
  resolveCatalog,
  resolveMmxSource,
  resolveOpen,
  serializeOpenServiceTabs,
  serviceDeepLink,
  serviceStatus,
  writeCatalogCache
};
