#!/usr/bin/env bash
# =============================================================================
# ArcOps 1.0 — Load Test Runner
# Runs the k6 load_scenarios.js script either:
#   a) Inside Docker (default) — spins up the k6 container in the test compose
#   b) Against an external stack — set GATEWAY_URL and USE_LOCAL_K6=1
#
# Called by run.sh after e2e passes, or standalone:
#   bash test/load.sh
#   GATEWAY_URL=http://staging:8000 USE_LOCAL_K6=1 bash test/load.sh
# =============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMPOSE_FILE="${SCRIPT_DIR}/docker-compose.test.yml"
REPORTS_DIR="${SCRIPT_DIR}/reports"
TEST_GATEWAY_PORT="${TEST_GATEWAY_PORT:-8000}"
GATEWAY="${GATEWAY_URL:-http://gateway:8000}"   # default for in-compose run
LOCAL_GATEWAY="${GATEWAY_URL:-http://localhost:${TEST_GATEWAY_PORT}}"
LOAD_PROFILE="${LOAD_PROFILE:-peak}"
PEAK_RPS="${PEAK_RPS:-1500}"
PEAK_HOLD_DURATION="${PEAK_HOLD_DURATION:-450s}"
K6_SAVE_JSON="${K6_SAVE_JSON:-0}"
FRESH="${FRESH:-0}"

GREEN='\033[0;32m'; RED='\033[0;31m'; YELLOW='\033[0;33m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

mkdir -p "$REPORTS_DIR"
touch "${REPORTS_DIR}/load_results.json" && chmod 666 "${REPORTS_DIR}/load_results.json" 2>/dev/null || true

# ── Ensure images are up to date and containers are running ──────────────────
if [[ "$FRESH" == "1" ]]; then
  echo -e "${YELLOW}FRESH=1 requested: Rebuilding all images from source and restarting fresh containers...${NC}"
  docker compose -f "$COMPOSE_FILE" down -v --remove-orphans 2>/dev/null || true
  docker compose -f "$COMPOSE_FILE" build
  docker compose -f "$COMPOSE_FILE" up -d --wait
  echo -e "${GREEN}Fresh containers running and healthy.${NC}"
else
  echo -e "${CYAN}Syncing containers: rebuilding any modified services...${NC}"
  docker compose -f "$COMPOSE_FILE" up -d --build --wait
  echo -e "${GREEN}Containers up to date and healthy.${NC}"
fi

echo -e "\n${CYAN}${BOLD}── Load Test ──────────────────────────────────────────${NC}"
echo -e "   Script  : load_scenarios.js"
echo -e "   Profile : ${LOAD_PROFILE} (peak=${PEAK_RPS} req/s across all services, hold=${PEAK_HOLD_DURATION})"
if [[ "${USE_LOCAL_K6:-0}" == "1" ]]; then
  echo -e "   Gateway : ${LOCAL_GATEWAY}"
else
  echo -e "   Gateway : ${GATEWAY}"
fi
echo -e "   Report  : ${REPORTS_DIR}/load_results.json (K6_SAVE_JSON=${K6_SAVE_JSON})"
echo -e "   Summary : ${REPORTS_DIR}/load_summary.txt"
echo ""

LOAD_EXIT=0

# ── Start Live Resource Sampler Daemon (Samples every 1s into CSV and LOG) ──
STATS_CSV="${REPORTS_DIR}/resource_samples.csv"
STATS_LOG="${REPORTS_DIR}/live_resource_usage.log"
echo "timestamp,container,cpu_perc,mem_usage,mem_perc" > "$STATS_CSV"
echo "=== ArcOps 1.0 Load Test Live Resource Log ($(date)) ===" > "$STATS_LOG"

(
  while true; do
    TS=$(date +"%H:%M:%S")
    echo "--- Snapshot $TS ---" >> "$STATS_LOG"
    docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.NetIO}}" 2>/dev/null >> "$STATS_LOG" || true
    docker stats --no-stream --format "$TS,{{.Name}},{{.CPUPerc}},{{.MemUsage}},{{.MemPerc}}" 2>/dev/null >> "$STATS_CSV" || true
    sleep 1
  done
) &
STATS_PID=$!

# ── Decide how to run k6 ─────────────────────────────────────────────────────
if [[ "${USE_LOCAL_K6:-0}" == "1" ]]; then
  # ── Mode B: local k6 binary (must be installed) ────────────────────────────
  if ! command -v k6 &>/dev/null; then
    echo -e "${RED}k6 not found. Install from https://k6.io/docs/getting-started/installation/ or unset USE_LOCAL_K6.${NC}"
    exit 1
  fi

  K6_ARGS=(
    run --no-usage-report
    --env GATEWAY_URL="${LOCAL_GATEWAY}"
    --env LOAD_PROFILE="${LOAD_PROFILE}"
    --env PEAK_RPS="${PEAK_RPS}"
    --env PEAK_HOLD_DURATION="${PEAK_HOLD_DURATION}"
  )
  [[ "$K6_SAVE_JSON" == "1" ]] && K6_ARGS+=(--out json="${REPORTS_DIR}/load_results.json")

  echo -e "Running k6 locally against ${LOCAL_GATEWAY} …"
  set +e
  GOGC="${GOGC:-50}" k6 "${K6_ARGS[@]}" "${SCRIPT_DIR}/load_scenarios.js" \
    2>&1 | tee "${REPORTS_DIR}/load_summary.txt"
  LOAD_EXIT=${PIPESTATUS[0]:-0}
  set -e

else
  # ── Mode A: run k6 as a Docker container inside the test compose network ───
  echo -e "Running k6 via Docker inside the test compose network (${GATEWAY}) …"

  K6_CMD=(run --no-usage-report /scripts/load_scenarios.js)
  [[ "$K6_SAVE_JSON" == "1" ]] && K6_CMD=(run --no-usage-report --out json=/reports/load_results.json /scripts/load_scenarios.js)

  set +e
  docker compose \
    -f "$COMPOSE_FILE" \
    --profile load \
    run --rm \
    -e GATEWAY_URL="${GATEWAY}" \
    -e LOAD_PROFILE="${LOAD_PROFILE}" \
    -e PEAK_RPS="${PEAK_RPS}" \
    -e PEAK_HOLD_DURATION="${PEAK_HOLD_DURATION}" \
    k6 "${K6_CMD[@]}" \
    2>&1 | tee "${REPORTS_DIR}/load_summary.txt"
  LOAD_EXIT=${PIPESTATUS[0]:-0}
  set -e
fi

# Stop resource monitor
kill $STATS_PID 2>/dev/null || true
wait $STATS_PID 2>/dev/null || true

# ── Parse and print Live Resource Consumption Summary ────────────────────────
if [[ -f "${SCRIPT_DIR}/parse_stats.py" ]] && [[ -f "$STATS_CSV" ]]; then
  python3 "${SCRIPT_DIR}/parse_stats.py" "$STATS_CSV" | tee "${REPORTS_DIR}/resource_summary.txt"
fi

# ── Parse summary from the output ────────────────────────────────────────────
echo ""
echo -e "${CYAN}${BOLD}── Load Test Summary ──────────────────────────────────${NC}"

# Pull key numbers from the k6 stdout summary we teed above.
if grep -q "✓\|✗\|http_req_failed\|http_req_duration\|http_reqs" "${REPORTS_DIR}/load_summary.txt" 2>/dev/null; then
  grep -E "✓|✗|http_reqs|http_req_failed|http_req_duration|iterations|vus_max|auth_errors|dbmux_errors|storage_errors" \
    "${REPORTS_DIR}/load_summary.txt" 2>/dev/null | head -35 || true
fi

# ── Threshold check ───────────────────────────────────────────────────────────
# k6 exits non-zero when any threshold is breached.
# We propagate that exit code so run.sh can detect failures.
if [[ $LOAD_EXIT -ne 0 ]]; then
  echo -e "\n${RED}${BOLD}Load test thresholds breached — review ${REPORTS_DIR}/load_summary.txt${NC}"
  exit $LOAD_EXIT
fi

echo -e "\n${GREEN}${BOLD}Load test passed — all thresholds met.${NC}"
echo -e "   Full JSON results : ${REPORTS_DIR}/load_results.json"
echo -e "   Full text summary : ${REPORTS_DIR}/load_summary.txt"
