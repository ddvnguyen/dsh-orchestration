# dsh-codemode-lazy-sdk

A DSH bundle providing the `codemode-lazy-sdk` plugin: a PTC root registry that keeps the
first-request prompt small while preserving the full `run_code` execution pipeline.

## What changes vs `@deepseek-ai/dsh-tool-registry-ptc`

- `tools:sdk` section: shipped usage instructions + a compact one-line-per-tool index
  (name, first sentence of description, rough output type; capped at 4096 chars), instead
  of the full generated TypeScript SDK (~1.4K chars per tool).
- Two program-only discovery bindings: `tools.tool_schema({ name })` returns one tool full
  description + TS argument/output types; `tools.tool_search({ query })` matches tools by
  name/description. They are bindings, not entries: direct model calls fail as UNKNOWN_TOOL,
  exactly like every other PTC binding.
- Unchanged: the `run_code` entry, ToolExecutionPipeline execution (validation, permissions,
  hooks), sub-call limits (config passthrough), per-step binding pinning.

## Wiring

Mount from an agent preset patch row instead of `tool-registry-ptc`:

    - id: codemode-lazy-sdk
      name: '@local/dsh-codemode-lazy-sdk'

The Codemode preset at `customizations/codemode-preset` (this repo) is wired this way.

## Dependencies (zero npm)

`node_modules/@deepseek-ai/dsh-tool-registry-ptc` is a symlink into the running DSH release
workspace (`<dsh-workspace>/current/packages/core/tool-registry-ptc`; lane x example:
`/mnt/workspace/dsh-x/current/...`). Node
realpath resolution keeps the whole module graph inside the workspace (per-package
node_modules) and guarantees the same `PtcToolRegistry` instance as the host. Caveat: a DSH
release upgrade may drift the API; re-run the smoke test below after upgrades.

## Install

    plugin_manager install_bundle target=<dsh-workspace>/local/codemode-lazy-sdk
    # lane x example: /mnt/workspace/dsh-x/local/codemode-lazy-sdk

## Smoke test

From the installed bundle root (the directory holding `node_modules/` and `lib/`):

    node scripts/lazy-smoke.mjs   # imports the plugin, renders sample schemas, compares sizes
