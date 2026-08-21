# Deploy Workflow — dsh-orchestration

## Current Problem

dsh-orchestration uses `workspace:*` dependencies but isn't part of a pnpm workspace. This means:
- No type checking during development
- No build verification before deploy
- Errors only caught at runtime

## Proposed Solution: Pre-deploy Verification

### Option 1: Quick Verification (Current)

Run tests and type-check before deploying:

```bash
# From dsh-orchestration/
cd /mnt/WorkDisk/Workplace/dsh-orchestration

# 1. Run all tests
npm run test:schedule

# 2. Type-check (using DSH's TypeScript)
/mnt/WorkDisk/Workplace/llm-server-monitoring/external/deepseek-harness/node_modules/.bin/tsc --noEmit -p tsconfig.json

# 3. Deploy to TEST
bash bin/fleet-test.sh

# 4. Verify TEST works, then deploy to PROD
bash bin/fleet-supervisor.sh
```

### Option 2: Proper pnpm Workspace (Recommended)

Add dsh-orchestration as a workspace member of DSH:

1. Add to DSH's `pnpm-workspace.yaml`:
   ```yaml
   - ../dsh-orchestration/plugins/*
   ```

2. This enables:
   - Full type checking
   - Build verification
   - Proper dependency resolution
   - E2E testing

### Option 3: Standalone Workspace

Create a separate workspace that links to DSH:

1. Create `dsh-orchestration/pnpm-workspace.yaml` with DSH packages
2. Run `pnpm install` to resolve dependencies
3. This gives us type checking without modifying DSH

## Deploy Checklist

Before deploying to PROD:

- [ ] All tests pass (`npm run test:schedule`)
- [ ] Type-check passes (no errors)
- [ ] TEST environment works (http://localhost:3081)
- [ ] No console errors in browser
- [ ] Sidebar icons visible
- [ ] ContextMeter hover works
- [ ] Status bar shows context size

## Quick Commands

```bash
# Verify before deploy
cd /mnt/WorkDisk/Workplace/dsh-orchestration
npm run test:schedule && echo "Tests passed"

# Deploy to TEST
bash bin/fleet-test.sh

# Deploy to PROD (after TEST verification)
bash bin/fleet-supervisor.sh
```
