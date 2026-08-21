#!/usr/bin/env bash
# fleet-supervisor.sh — host-side fleet-board supervisor (post-container migration,
# 2026-08-17). Runs fleet-board-server on :3090 as a standalone service.
# DSH web is handled separately by dsh-prod.service.
set -uo pipefail

FLEET=/mnt/WorkDisk/Workplace/dsh-orchestration
DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
TSX="$FLEET/external/deepseek-harness/node_modules/.bin/tsx"
BOARD_PORT="${FLEET_BOARD_PORT:-3090}"

mkdir -p "$DSH_HOME"

# 1) V3 team bootstrap (idempotent)
echo "[fleet] running team bootstrap (FLEET_TEAM_HOME=$DSH_HOME)"
cd "$FLEET"
if ! FLEET_TEAM_HOME="$DSH_HOME" "$TSX" team/bootstrap.ts; then
  echo "[fleet] ERROR: team bootstrap failed" >&2
  exit 1
fi

# 2) fleet-board-server (:3090)
echo "[fleet] starting fleet-board-server on 127.0.0.1:$BOARD_PORT"
DSH_HOME="$DSH_HOME" FLEET_BOARD_PORT="$BOARD_PORT" \
  "$TSX" plugins/fleet-board/src/bin.ts > "$DSH_HOME/fleet/logs/fleet-board.out.log" 2>&1 &
BOARD_PID=$!

echo "[fleet] child: board=$BOARD_PID"
echo "[fleet] logs: $DSH_HOME/fleet/logs/fleet-board.out.log"

# supervisor loop
while :; do
  if ! kill -0 "$BOARD_PID" 2>/dev/null; then
    echo "[fleet] FATAL: fleet-board-server ($BOARD_PID) exited" >&2
    tail -n 30 "$DSH_HOME/fleet/logs/fleet-board.out.log" >&2
    exit 1
  fi
  sleep 5
done
