#!/bin/sh
set -e

export GOGC="${GOGC:-75}"
export GATEWAY_PORT="${GATEWAY_PORT:-8000}"
export ARCAUTH_URL="${ARCAUTH_URL:-http://127.0.0.1:8081}"
export DBMUX_URL="${DBMUX_URL:-http://127.0.0.1:8082}"
export BUCKSTREAM_URL="${BUCKSTREAM_URL:-http://127.0.0.1:8083}"
export FRONTEDGE_URL="${FRONTEDGE_URL:-http://127.0.0.1:8084}"

PIDS=""

cleanup() {
  for pid in $PIDS; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
  exit 0
}
trap cleanup TERM INT

PORT=8081 ARCAUTH_PORT=8081 /usr/local/bin/arcauth &
PIDS="$PIDS $!"

PORT=8082 /usr/local/bin/dbmux &
PIDS="$PIDS $!"

PORT=8083 /usr/local/bin/buckstream &
PIDS="$PIDS $!"

PORT=8084 /usr/local/bin/frontedge &
PIDS="$PIDS $!"

/usr/local/bin/gateway &
GW_PID=$!
PIDS="$PIDS $GW_PID"

wait "$GW_PID"
cleanup

