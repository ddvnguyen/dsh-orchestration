/**
 * dsh-codemode-lazy-sdk: a PTC root registry that keeps the first-request prompt small.
 *
 * Instead of emitting the full generated TypeScript SDK (one declaration per tool,
 * ~1.4K chars each), the `tools:sdk` section carries:
 *   1. the shipped usage instructions (verbatim, sliced out of renderToolsSdk([])),
 *   2. a compact one-line-per-tool index (name - first sentence -> output type,
 *      capped at 4096 chars total; pi codemode NAMESPACE_LINES_CHARS precedent),
 *   3. discovery notes for two program-only bindings.
 *
 * Discovery bindings (callable from programs, never as direct model tool calls):
 *   - tools.tool_schema({ name })  -> one tool full description + TS arg/output types
 *   - tools.tool_search({ query }) -> names + one-line descriptions matching the query
 *
 * The `run_code` entry, the execution pipeline (validation, permissions, hooks), and
 * the sub-call limits are unchanged from @deepseek-ai/dsh-tool-registry-ptc; this
 * bundle replaces only the prompt projection and adds on-demand discovery.
 *
 * Dependency: node_modules/@deepseek-ai/dsh-tool-registry-ptc is a symlink into the
 * running DSH release workspace, so the registry class is the host own instance
 * (identical realpath). No npm dependencies, no build step.
 */
import { PtcToolRegistry, renderToolsSdk, jsonSchemaToTs } from '@deepseek-ai/dsh-tool-registry-ptc';

/** Mirrors RUN_CODE_NAME from @deepseek-ai/dsh-tools; reserved for the program entry. */
const RUN_CODE_NAME = 'run_code';
/** Character budget for the compact index body. */
const INDEX_CAP = 4096;
/** Discovery binding names; excluded from the compact index, documented in the notes. */
const SCHEMA_TOOL = 'tool_schema';
const SEARCH_TOOL = 'tool_search';

const PTC_ONLY_INSTRUCTION = "`run_code` is the only tool you can call directly — a tool call naming any other tool fails. Reach every tool from inside the program: the compact index below lists each binding, and `tools.tool_schema` / `tools.tool_search` fetch full schemas on demand.";

function collapse(text) {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
}

function firstSentence(description) {
  const collapsed = collapse(description);
  if (collapsed === '') return '';
  const match = collapsed.match(/^.{1,90}?(?:[.!?](?:\s|$)|$)/);
  return (match ? match[0] : collapsed.slice(0, 90)).trim();
}

function roughOutputType(schema) {
  if (schema === null || typeof schema !== 'object') return 'json';
  const type = schema.type;
  if (typeof type === 'string') return type;
  if (Array.isArray(type)) return type.join('|');
  if (schema.anyOf !== undefined || schema.oneOf !== undefined) return 'union';
  return 'json';
}

function truncate(text, max) {
  return text.length <= max ? text : text.slice(0, max - 1) + '…';
}

function discoveryNotes() {
  return [
    '- Discovery bindings are callable from programs only, never as direct tool calls:',
    '- `await tools.tool_schema({ name: "read" })` — the full description of one tool plus its TypeScript argument and output types.',
    '- `await tools.tool_search({ query: "terminal" })` — tool names and one-line descriptions matching the query.',
    'Fetch a schema before first use whenever the index line alone is not enough to write a correct call.',
  ].join('\n');
}

function compactIndex(definitions) {
  const hidden = new Set([SCHEMA_TOOL, SEARCH_TOOL]);
  const listed = definitions.filter(definition => !hidden.has(definition.name));
  if (listed.length === 0) return 'Tool index: (no tool bindings are declared for this step.)';
  const build = (descMax, withOutput) => listed.map(definition => {
    const desc = firstSentence(definition.description);
    const suffix = withOutput ? ' → ' + roughOutputType(definition.output?.schema) : '';
    return '- ' + definition.name + (desc === '' ? '' : ' — ' + truncate(desc, descMax)) + suffix;
  }).join('\n');
  let body = build(90, true);
  if (body.length > INDEX_CAP) body = build(60, true);
  if (body.length > INDEX_CAP) body = build(90, false);
  if (body.length > INDEX_CAP) body = build(50, false);
  return 'Tool index (' + listed.length + ' bindings — compact; full schemas on demand via tools.' + SCHEMA_TOOL + ' / tools.' + SEARCH_TOOL + '):\n' + body;
}

function schemaToolDefinition(registry) {
  return {
    name: SCHEMA_TOOL,
    description: 'Fetch the full schema of one tool binding: its description, TypeScript argument type, and output type. Call from a program as tools.tool_schema({ name }).',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Exact tool binding name from the compact tool index.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    host: 'independent',
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(args, exec) {
      const wanted = args?.name;
      const definitions = registry.bindings(exec?.agent, exec?.toolStep);
      const definition = definitions.find(candidate => candidate.name === wanted);
      if (definition === undefined) {
        return 'Unknown tool ' + JSON.stringify(String(wanted)) + '. Available bindings: ' + definitions.map(candidate => candidate.name).sort().join(', ') + '.';
      }
      return [
        'name: ' + definition.name,
        'description: ' + collapse(definition.description),
        'arguments: ' + jsonSchemaToTs(definition.parameters ?? {}, 0),
        'output: ' + jsonSchemaToTs(definition.output?.schema ?? {}, 0),
      ].join('\n');
    },
  };
}

function searchToolDefinition(registry) {
  return {
    name: SEARCH_TOOL,
    description: 'Search tool bindings by name or description. Call from a program as tools.tool_search({ query }). Returns matching names with one-line descriptions.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Case-insensitive substring matched against tool names and descriptions.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    host: 'independent',
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(args, exec) {
      const query = collapse(args?.query);
      if (query === '') return 'Empty query: pass a substring to match against tool names and descriptions.';
      const hidden = new Set([SCHEMA_TOOL, SEARCH_TOOL]);
      const definitions = registry.bindings(exec?.agent, exec?.toolStep).filter(candidate => !hidden.has(candidate.name));
      const needle = query.toLowerCase();
      const matches = definitions.filter(candidate => candidate.name.toLowerCase().includes(needle) || collapse(candidate.description).toLowerCase().includes(needle));
      if (matches.length === 0) return 'No tool bindings match ' + JSON.stringify(query) + '.';
      return matches.map(candidate => '- ' + candidate.name + ' — ' + truncate(firstSentence(candidate.description), 120)).join('\n');
    },
  };
}

function lazySdkSection(registry, ctx, toolStep) {
  const runtime = ctx.get('ptcRuntime');
  const format = runtime?.programFormat ?? 'function-body';
  // Reuse the shipped usage instructions verbatim; drop only the declaration block.
  const empty = renderToolsSdk([], format);
  const cut = empty.indexOf('```ts\n');
  const instructions = (cut === -1 ? empty : empty.slice(0, cut)).trimEnd();
  const definitions = registry.bindings(toolStep.agent, toolStep);
  return instructions + '\n\n' + compactIndex(definitions) + '\n\n' + discoveryNotes();
}

/** Cordis plugin name. */
export const name = 'codemode-lazy-sdk';
/** Activate while the tool registry, prompt service, and PTC runtime are available (mirrors the shipped root). */
export const inject = ['tools', 'systemPrompt', 'ptcRuntime'];

/**
 * Mount a lazy-SDK PTC root: the run_code entry plus a compact tool index and
 * on-demand discovery bindings in place of the full generated SDK.
 * @param ctx - context owning the root selection and its lifetime.
 * @param config - program call allowance and concurrency limits (shipped defaults apply).
 */
export function apply(ctx, config) {
  const registry = new PtcToolRegistry(ctx, { name: RUN_CODE_NAME, config, host: 'bound' });
  registry.register(schemaToolDefinition(registry));
  registry.register(searchToolDefinition(registry));
  ctx.effect(function* () {
    yield ctx.tools.setRoot(registry);
    yield ctx.systemPrompt.section({
      name: 'tools:ptc-only',
      order: ctx.systemPrompt.getSectionOrder('PTC_ONLY'),
      interpolate: false,
      text: ({ toolStep }) => registry.declaredBy(toolStep) ? PTC_ONLY_INSTRUCTION : '',
    });
    yield ctx.systemPrompt.section({
      name: 'tools:sdk',
      order: ctx.systemPrompt.getSectionOrder('TOOLS_SDK'),
      interpolate: false,
      text: ({ toolStep }) => toolStep !== undefined && registry.declaredBy(toolStep) ? lazySdkSection(registry, ctx, toolStep) : '',
    });
  }, 'codemode-lazy-sdk.root');
}
