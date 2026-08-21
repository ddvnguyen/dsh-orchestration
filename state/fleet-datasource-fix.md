# Task: Fix fleet-datasource Plugin

## Context
The fleet-datasource plugin allows switching between TEST and PROD data sources without restart. It's been scaffolded but has API compatibility issues with DSH.

## Current State
- Plugin files: `plugins/fleet-datasource/src/index.ts` + `src/client/index.ts`
- Registered in: `container/fleet-web.patch.yml` and `dsh-fleet-container/fleet-web.patch.yml`
- Symlinked at: `/home/ddv/dsh-test/profiles/node_modules/@hydra/dsh-fleet-datasource`
- TEST server: running on port 3081, but plugin fails to load

## Error
```
Cannot read properties of undefined (reading 'render')
```
This suggests the `defineTool` output schema format is wrong.

## What Needs Fixing

### 1. Read the correct API signatures
- `defineTool` function: `/mnt/WorkDisk/Workplace/dsh-orchestration/external/deepseek-harness/packages/core/tools/src/schema.ts`
- Example usage: `/mnt/WorkDisk/Workplace/dsh-orchestration/plugins/fleet-board/src/index.ts` (the `registerFleetFeedTool` function)

### 2. Fix tool registration
The current code uses:
```typescript
tools.register(defineTool({
  name: 'datasource_switch',
  parameters: { ... },
  output: {
    schema: { type: 'json' },
    render: (_args, value) => { ... },
  },
  async execute(args) { ... },
}))
```

Check if this matches the actual `defineTool` signature. The error suggests `output.render` is undefined.

### 3. Fix webServer route handlers
The current code uses:
```typescript
webServer.register({ kind: 'exact', path: '/api/datasource/status', handler: handlers.status })
```

Check if the handler format is correct. Look at how `fleet-board` and `fleet-settings` register their routes.

### 4. Test
After fixing:
1. Restart TEST: `systemctl --user restart dsh-test.service`
2. Check logs: `journalctl --user -u dsh-test.service --no-pager -n 30`
3. Test API: `curl -s http://localhost:3081/api/datasource/status`
4. Verify plugin loads without errors

## DSH Plugin API Reference

### webServer.register
```typescript
webServer.register({
  kind: 'exact' | 'prefix',
  path: string,
  handler: async (req) => ({
    status: number,
    headers: Record<string, string>,
    body: string,
  })
})
```

### defineTool
```typescript
defineTool({
  name: string,
  description: string,
  parameters: { [key: string]: JsonSchemaNode },
  output: {
    schema: JsonSchemaNode,
    render: (args: unknown, value: JsonValue) => ContentBlock[],
  },
  execute: (args: Record<string, unknown>) => Promise<JsonValue>,
})
```

## Files to Modify
- `/mnt/WorkDisk/Workplace/dsh-orchestration/plugins/fleet-datasource/src/index.ts`

## Success Criteria
- Plugin loads without errors
- API endpoints respond: `/api/datasource/status`, `/api/datasource/switch`, `/api/datasource/symlink`
- Tools registered: `datasource_switch`, `datasource_status`

## Deadline
Complete within 15 minutes. If stuck, report status and blockers.
