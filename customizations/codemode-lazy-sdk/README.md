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

The Codemode preset at
/home/ddv/Documents/deepseek-harness/default-workspace/codemode-preset is wired this way.

## Dependencies (zero npm)

`node_modules/@deepseek-ai/dsh-tool-registry-ptc` is a symlink into the running DSH release
workspace (`/mnt/workspace/clouds/dsh-x/current/packages/core/tool-registry-ptc`). Node
realpath resolution keeps the whole module graph inside the workspace (per-package
node_modules) and guarantees the same `PtcToolRegistry` instance as the host. Caveat: a DSH
release upgrade may drift the API; re-run the smoke test below after upgrades.

## Install

    plugin_manager install_bundle target=/home/ddv/Documents/deepseek-harness/default-workspace/codemode-lazy-sdk

## Smoke test

    node /tmp/lazy-smoke.mjs   # imports the plugin + measures instruction sizes
