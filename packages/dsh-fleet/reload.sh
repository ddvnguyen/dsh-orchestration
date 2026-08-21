#!/bin/bash
# Reload @hydra/dsh-fleet to TEST server
#
# This script:
# 1. Reinstalls the fleet package from source
# 2. Rebuilds client bundles (if needed)
# 3. Restarts the TEST server
# 4. Verifies the installation
#
# Usage: ./reload.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_ROOT="$(dirname "$SCRIPT_DIR")"
DSH_ROOT="$(dirname "$SOURCE_ROOT")"
TEST_HOME="/home/ddv/dsh-test"
TEST_SERVICE="dsh-test.service"

echo "🔄 Reloading @hydra/dsh-fleet to TEST server..."
echo ""

# 1. Reinstall the fleet package
echo "📦 Step 1: Reinstalling fleet package..."
"$SCRIPT_DIR/install.sh" "$TEST_HOME"
echo ""

# 2. Rebuild client bundles (if source changed)
echo "🔨 Step 2: Rebuilding client bundles..."
if [ -f "$DSH_ROOT/plugins/ui-fleet-ui-overrides/src/client/index.ts" ]; then
  cd "$DSH_ROOT/external/deepseek-harness/packages/client/ui-fleet-ui-overrides"
  pnpm bundle 2>&1 | tail -3
  echo "   ✅ Client bundles rebuilt"
fi
echo ""

# 3. Restart TEST server
echo "🔄 Step 3: Restarting TEST server..."
systemctl --user restart "$TEST_SERVICE"
sleep 3

# Check if service is running
if systemctl --user is-active "$TEST_SERVICE" >/dev/null 2>&1; then
  echo "   ✅ TEST server restarted"
else
  echo "   ❌ TEST server failed to start"
  echo "   Check logs: journalctl --user -u $TEST_SERVICE --no-pager -n 20"
  exit 1
fi
echo ""

# 4. Verify installation
echo "🔍 Step 4: Verifying installation..."
HEALTH=$(curl -s http://localhost:3081/health 2>/dev/null | head -1)
if echo "$HEALTH" | grep -q "html"; then
  echo "   ✅ TEST server responding at http://localhost:3081"
else
  echo "   ⚠️  TEST server may not be fully ready yet"
fi
echo ""

echo "✅ Reload complete!"
echo ""
echo "Test at: http://localhost:3081"
echo "Logs: journalctl --user -u $TEST_SERVICE --no-pager -f"
