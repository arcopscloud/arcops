// =============================================================================
// ArcOps 1.0 — Full-Stack Load & Smoke Test (k6)
//
// Profiles (controlled via LOAD_PROFILE env var):
//   - peak (default): parallel scenarios across ALL services up to PEAK_RPS
//                     (default 1500 req/s total, unthrottled DBMux + Gateway
//                     + ArcAuth + BuckStream + Frontedge) with low memory
//   - smoke         : sequential 10-VU baseline across every group (~3 min)
// =============================================================================

import http from "k6/http";
import { check, sleep, group } from "k6";
import { Rate, Trend } from "k6/metrics";

// ── Custom metrics ────────────────────────────────────────────────────────────
const authErrors    = new Rate("auth_errors");
const dbmuxErrors   = new Rate("dbmux_errors");
const storageErrors = new Rate("storage_errors");
const gatewayP95    = new Trend("gateway_p95_ms", true);

// ── Config ────────────────────────────────────────────────────────────────────
const GATEWAY       = __ENV.GATEWAY_URL || "http://localhost:8000";
const PROFILE       = (__ENV.LOAD_PROFILE || "peak").toLowerCase();
const PEAK_RPS      = Math.max(100, Number(__ENV.PEAK_RPS || 1500));
const HOLD_DURATION = __ENV.PEAK_HOLD_DURATION || "45s";
const ACCOUNT_COUNT = PROFILE === "peak" ? 4 : 1;

// Share weights summing to 100% of PEAK_RPS across all services simultaneously
const KV_RPS          = Math.round(PEAK_RPS * 0.24); // 360 @ 1500
const STATE_QUEUE_RPS = Math.round(PEAK_RPS * 0.18); // 270 @ 1500
const SQL_RPS         = Math.round(PEAK_RPS * 0.13); // 195 @ 1500
const AUTH_RPS        = Math.round(PEAK_RPS * 0.13); // 195 @ 1500
const STORAGE_RPS     = Math.round(PEAK_RPS * 0.12); // 180 @ 1500
const PROJECTS_RPS    = Math.round(PEAK_RPS * 0.10); // 150 @ 1500
const GATEWAY_RPS     = Math.max(
  10,
  PEAK_RPS - (KV_RPS + STATE_QUEUE_RPS + SQL_RPS + AUTH_RPS + STORAGE_RPS + PROJECTS_RPS)
);

// Default stages (10s warm + 45s hold + 5s cool = 60s): ~1500/s peak, ~1344/s avg
function makePeakScenario(execName, targetRps, preVUs, maxVUs) {
  return {
    executor: "ramping-arrival-rate",
    exec: execName,
    startRate: Math.max(1, Math.round(targetRps * 0.25)),
    timeUnit: "1s",
    preAllocatedVUs: preVUs,
    maxVUs: maxVUs,
    stages: [
      { target: targetRps, duration: "10s" },
      { target: targetRps, duration: HOLD_DURATION },
      { target: 0, duration: "5s" },
    ],
  };
}

// ── k6 options ────────────────────────────────────────────────────────────────
const peakOptions = {
  discardResponseBodies: true,
  scenarios: {
    dbmux_kv:          makePeakScenario("execDBMuxKV", KV_RPS, 16, 50),
    dbmux_state_queue: makePeakScenario("execDBMuxStateQueue", STATE_QUEUE_RPS, 14, 45),
    dbmux_sql:         makePeakScenario("execDBMuxSQL", SQL_RPS, 12, 40),
    arcauth_me:        makePeakScenario("execArcAuth", AUTH_RPS, 10, 30),
    buckstream_io:     makePeakScenario("execBuckStream", STORAGE_RPS, 10, 30),
    frontedge_list:    makePeakScenario("execFrontedge", PROJECTS_RPS, 8, 25),
    gateway_edge:      makePeakScenario("execGatewayEdge", GATEWAY_RPS, 8, 25),
  },
  thresholds: {
    http_req_failed:                         ["rate<0.02"],
    http_req_duration:                       ["p(95)<500"],
    checks:                                  ["rate>0.98"],
    auth_errors:                             ["rate<0.02"],
    dbmux_errors:                            ["rate<0.02"],
    storage_errors:                          ["rate<0.05"],
    "http_req_duration{route:health}":       ["p(95)<150"],
    "http_req_duration{route:auth_me}":      ["p(95)<400"],
    "http_req_duration{route:kv}":           ["p(95)<400"],
    "http_req_duration{route:state}":        ["p(95)<400"],
    "http_req_duration{route:queue_pubsub}": ["p(95)<400"],
    "http_req_duration{route:sql}":          ["p(95)<500"],
    "http_req_duration{route:storage}":      ["p(95)<400"],
    "http_req_duration{route:projects}":     ["p(95)<600"],
  },
};

const smokeOptions = {
  discardResponseBodies: true,
  stages: [
    { duration: "30s", target: 10 },   // ramp up
    { duration: "90s", target: 10 },   // steady state
    { duration: "60s", target: 0  },   // cool down
  ],
  thresholds: {
    // Overall
    http_req_failed:          ["rate<0.01"],          // < 1% errors
    http_req_duration:        ["p(95)<800"],           // p95 < 800 ms

    // Custom per-area rates
    auth_errors:              ["rate<0.01"],
    dbmux_errors:             ["rate<0.01"],
    storage_errors:           ["rate<0.05"],           // storage slightly relaxed

    // Specific route trends
    "http_req_duration{route:health}":   ["p(95)<100"],
    "http_req_duration{route:auth_me}":  ["p(95)<300"],
    "http_req_duration{route:kv}":       ["p(95)<400"],
    "http_req_duration{route:state}":    ["p(95)<400"],
    "http_req_duration{route:projects}": ["p(95)<600"],
  },
};

export const options = PROFILE === "smoke" ? smokeOptions : peakOptions;

// ── Setup: register test account(s) and warm up service paths ─────────────────
export function setup() {
  const ts = Date.now();
  const accounts = [];

  for (let i = 0; i < ACCOUNT_COUNT; i++) {
    const email = `k6_load_${ts}_${i}@arcops.test`;
    const password = "LoadTest123!";

    const signupRes = http.post(
      `${GATEWAY}/api/auth/signup`,
      JSON.stringify({ email, password, full_name: `k6 Load Tester ${i}` }),
      { headers: { "Content-Type": "application/json" }, responseType: "text" }
    );

    if (signupRes.status !== 201) {
      console.error(`[setup] Signup ${i} failed: ${signupRes.status} — ${signupRes.body}`);
      continue;
    }

    const body = JSON.parse(signupRes.body);
    const token = body.token || "";

    let projectId = "";
    if (token) {
      const authJson = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
      const projRes = http.post(
        `${GATEWAY}/api/projects`,
        JSON.stringify({ repo: `k6org/load-test-repo-${ts}-${i}`, installation_id: 1 }),
        { headers: authJson, responseType: "text" }
      );
      if (projRes.status >= 200 && projRes.status < 300) {
        try { projectId = JSON.parse(projRes.body).id || ""; } catch (_) {}
      }

      // Warm up DBMux paths once before arrival-rate ramp
      http.post(`${GATEWAY}/rpc/dbmux.v1.Postgres/Query`, JSON.stringify({ provider_id: "postgres", query: "SELECT 1" }), { headers: authJson });
      http.post(`${GATEWAY}/rpc/dbmux.v1.State/SaveState`, JSON.stringify({ key: `k6-warm-${i}`, value_json: "{\"ok\":true}", ttl_seconds: 120 }), { headers: authJson });
      http.post(`${GATEWAY}/rpc/dbmux.v1.KV/Set`, JSON.stringify({ provider_id: "test-redis", key: `k6-warm-${i}`, value: "ok", ttl_seconds: 60 }), { headers: authJson });

      accounts.push({ token, projectId });
    }
  }

  if (accounts.length === 0) {
    throw new Error("[setup] zero accounts created — aborting load test");
  }

  console.log(
    `[setup] profile=${PROFILE} accounts=${accounts.length} peakRPS=${PEAK_RPS} (kv=${KV_RPS}, stateQueue=${STATE_QUEUE_RPS}, sql=${SQL_RPS}, auth=${AUTH_RPS}, storage=${STORAGE_RPS}, projects=${PROJECTS_RPS}, gateway=${GATEWAY_RPS})`
  );
  return {
    accounts,
    token: accounts[0].token,
    projectId: accounts[0].projectId,
  };
}

// ── Teardown: clean up projects created in setup ──────────────────────────────
export function teardown(data) {
  const accounts = data.accounts || [];
  for (let i = 0; i < accounts.length; i++) {
    const acc = accounts[i];
    if (acc.token && acc.projectId) {
      http.del(
        `${GATEWAY}/api/projects/${acc.projectId}`,
        null,
        { headers: { Authorization: `Bearer ${acc.token}` } }
      );
    }
  }
}

function authJsonHeaders(data) {
  const accounts = data.accounts || [];
  const acc = accounts.length > 0 ? accounts[(__VU + __ITER) % accounts.length] : { token: data.token || "" };
  return {
    Authorization: `Bearer ${acc.token}`,
    "Content-Type": "application/json",
  };
}

function authHeaders(data) {
  const accounts = data.accounts || [];
  const acc = accounts.length > 0 ? accounts[(__VU + __ITER) % accounts.length] : { token: data.token || "" };
  return { Authorization: `Bearer ${acc.token}` };
}

function postRPC(path, payload, headers, routeTag, label) {
  const res = http.post(`${GATEWAY}/rpc/${path}`, JSON.stringify(payload), {
    headers,
    tags: { route: routeTag },
  });
  check(res, { [`${label} 2xx`]: (r) => r.status >= 200 && r.status < 300 }) || dbmuxErrors.add(1);
}

// ── Peak Executors (all services combined up to PEAK_RPS=1500) ────────────────
export function execDBMuxKV(data) {
  const hdr = authJsonHeaders(data);
  const key = `k6-kv-${__VU % 64}`;
  const slot = (__VU + __ITER) % 4;

  if (slot < 2) {
    postRPC("dbmux.v1.KV/Set", { provider_id: "test-redis", key, value: "peak", ttl_seconds: 30 }, hdr, "kv", "kv set");
    return;
  }
  if (slot === 2) {
    postRPC("dbmux.v1.KV/Get", { provider_id: "test-redis", key }, hdr, "kv", "kv get");
    return;
  }
  postRPC("dbmux.v1.KV/Del", { provider_id: "test-redis", key }, hdr, "kv", "kv del");
}

export function execDBMuxStateQueue(data) {
  const hdr = authJsonHeaders(data);
  const slot = (__VU + __ITER) % 5;

  if (slot === 0) {
    postRPC("dbmux.v1.State/SaveState", { key: `k6-st-${__VU % 16}`, value_json: `{"iter":${__ITER}}`, ttl_seconds: 60 }, hdr, "state", "state save");
    return;
  }
  if (slot === 1) {
    postRPC("dbmux.v1.State/GetState", { key: `k6-st-${__VU % 16}` }, hdr, "state", "state get");
    return;
  }
  if (slot === 2) {
    postRPC("dbmux.v1.Queue/Enqueue", { queue_name: `k6-q-${__VU % 8}`, payload: `{"i":${__ITER}}` }, hdr, "queue_pubsub", "queue enqueue");
    return;
  }
  if (slot === 3) {
    postRPC("dbmux.v1.Queue/Dequeue", { queue_name: `k6-q-${__VU % 8}` }, hdr, "queue_pubsub", "queue dequeue");
    return;
  }
  postRPC("dbmux.v1.PubSub/Publish", { topic: `k6-top-${__VU % 4}`, payload: "ping" }, hdr, "queue_pubsub", "pubsub publish");
}

export function execDBMuxSQL(data) {
  const hdr = authJsonHeaders(data);
  if ((__VU + __ITER) % 10 === 0) {
    postRPC("dbmux.v1.SQLite/Query", { provider_id: "test-sqlite", query: "SELECT 1" }, hdr, "sql", "sqlite query");
    return;
  }
  postRPC("dbmux.v1.Postgres/Query", { provider_id: "postgres", query: "SELECT 1" }, hdr, "sql", "postgres query");
}

export function execArcAuth(data) {
  const res = http.get(`${GATEWAY}/api/auth/me`, {
    headers: authHeaders(data),
    tags: { route: "auth_me" },
  });
  check(res, { "me 200": (r) => r.status === 200 }) || authErrors.add(1);
}

export function execBuckStream(data) {
  if ((__VU + __ITER) % 2 === 0) {
    const res = http.get(`${GATEWAY}/api/storage/api/health`, {
      headers: authHeaders(data),
      tags: { route: "storage" },
    });
    check(res, { "storage health 2xx": (r) => r.status >= 200 && r.status < 300 }) || storageErrors.add(1);
    return;
  }
  const res = http.post(
    `${GATEWAY}/api/storage/api/upload-intent`,
    JSON.stringify({ filename: `k6-${__VU % 32}.txt`, size: 11, content_type: "text/plain" }),
    { headers: authJsonHeaders(data), tags: { route: "storage" } }
  );
  check(res, { "upload intent 2xx": (r) => r.status >= 200 && r.status < 300 }) || storageErrors.add(1);
}

export function execFrontedge(data) {
  const res = http.get(`${GATEWAY}/api/projects`, {
    headers: authHeaders(data),
    tags: { route: "projects" },
  });
  check(res, { "projects 2xx": (r) => r.status >= 200 && r.status < 300 }) || authErrors.add(1);
}

export function execGatewayEdge() {
  const slot = (__VU + __ITER) % 3;
  if (slot === 0) {
    const res = http.get(`${GATEWAY}/health`, { tags: { route: "health" } });
    gatewayP95.add(res.timings.duration);
    check(res, { "health 200": (r) => r.status === 200 }) || authErrors.add(1);
    return;
  }
  if (slot === 1) {
    const res = http.get(`${GATEWAY}/`, { tags: { route: "health" } });
    gatewayP95.add(res.timings.duration);
    check(res, { "root 200": (r) => r.status === 200 }) || authErrors.add(1);
    return;
  }
  const res = http.post(
    `${GATEWAY}/api/telemetry`,
    JSON.stringify({ trace_id: `k6-${__VU}`, span_id: `sp-${__ITER}`, service: "k6" }),
    { headers: { "Content-Type": "application/json" }, tags: { route: "health" } }
  );
  gatewayP95.add(res.timings.duration);
  check(res, { "telemetry 2xx": (r) => r.status >= 200 && r.status < 300 }) || authErrors.add(1);
}

// ── Default function: runs per VU per iteration ───────────────────────────────
export default function (data) {
  const token     = data.token || "";
  const projectId = data.projectId || "";
  const authHdr   = token ? { Authorization: `Bearer ${token}` } : {};
  const jsonHdr   = { "Content-Type": "application/json" };

  // ── Group 1: Gateway core ───────────────────────────────────────────────────
  group("gateway_core", () => {
    const res = http.get(`${GATEWAY}/health`, { tags: { route: "health" } });
    gatewayP95.add(res.timings.duration);
    check(res, { "health 200": (r) => r.status === 200 }) ||
      authErrors.add(1);
  });

  sleep(0.1);

  // ── Group 2: ArcAuth — /me (session token verify) ──────────────────────────
  if (token) {
    group("auth_me", () => {
      const res = http.get(`${GATEWAY}/api/auth/me`, {
        headers: authHdr,
        tags: { route: "auth_me" },
      });
      check(res, { "me 200": (r) => r.status === 200 }) ||
        authErrors.add(1);
    });
  }

  sleep(0.1);

  // ── Group 3: DBMux — KV Set + Get ──────────────────────────────────────────
  if (token) {
    group("dbmux_kv", () => {
      const vuKey = `k6-kv-${__VU}-${__ITER}`;

      const setRes = http.post(
        `${GATEWAY}/rpc/dbmux.v1.KV/Set`,
        JSON.stringify({ provider_id: "test-redis", key: vuKey, value: "load-test-value", ttl_seconds: 30 }),
        { headers: { ...authHdr, ...jsonHdr }, tags: { route: "kv" } }
      );
      check(setRes, { "kv set 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);

      const getRes = http.post(
        `${GATEWAY}/rpc/dbmux.v1.KV/Get`,
        JSON.stringify({ provider_id: "test-redis", key: vuKey }),
        { headers: { ...authHdr, ...jsonHdr }, tags: { route: "kv" } }
      );
      check(getRes, { "kv get 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);

      // Del to keep Redis tidy across iterations
      http.post(
        `${GATEWAY}/rpc/dbmux.v1.KV/Del`,
        JSON.stringify({ provider_id: "test-redis", key: vuKey }),
        { headers: { ...authHdr, ...jsonHdr } }
      );
    });
  }

  sleep(0.1);

  // ── Group 4: DBMux — State SaveState + GetState ────────────────────────────
  if (token) {
    group("dbmux_state", () => {
      const stateKey = `k6-state-${__VU}`;

      const saveRes = http.post(
        `${GATEWAY}/rpc/dbmux.v1.State/SaveState`,
        JSON.stringify({ key: stateKey, value_json: `{"vu":${__VU},"iter":${__ITER}}`, ttl_seconds: 60 }),
        { headers: { ...authHdr, ...jsonHdr }, tags: { route: "state" } }
      );
      check(saveRes, { "state save 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);

      const getRes = http.post(
        `${GATEWAY}/rpc/dbmux.v1.State/GetState`,
        JSON.stringify({ key: stateKey }),
        { headers: { ...authHdr, ...jsonHdr }, tags: { route: "state" } }
      );
      check(getRes, { "state get 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);
    });
  }

  sleep(0.1);

  // ── Group 5: DBMux — Queue Enqueue + Dequeue ───────────────────────────────
  if (token) {
    group("dbmux_queue", () => {
      const enqRes = http.post(
        `${GATEWAY}/rpc/dbmux.v1.Queue/Enqueue`,
        JSON.stringify({ queue_name: `k6-queue-${__VU}`, payload: `{"iter":${__ITER}}` }),
        { headers: { ...authHdr, ...jsonHdr } }
      );
      check(enqRes, { "queue enqueue 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);

      const deqRes = http.post(
        `${GATEWAY}/rpc/dbmux.v1.Queue/Dequeue`,
        JSON.stringify({ queue_name: `k6-queue-${__VU}` }),
        { headers: { ...authHdr, ...jsonHdr } }
      );
      check(deqRes, { "queue dequeue 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);
    });
  }

  sleep(0.1);

  // ── Group 6: DBMux — SQLite/Query SELECT 1 ────────────────────────────────
  if (token) {
    group("dbmux_sqlite", () => {
      const res = http.post(
        `${GATEWAY}/rpc/dbmux.v1.SQLite/Query`,
        JSON.stringify({ provider_id: "test-sqlite", query: "SELECT 1" }),
        { headers: { ...authHdr, ...jsonHdr } }
      );
      check(res, { "sqlite query 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        dbmuxErrors.add(1);
    });
  }

  sleep(0.1);

  // ── Group 7: BuckStream — Upload intent ────────────────────────────────────
  if (token) {
    group("buckstream_intent", () => {
      const res = http.post(
        `${GATEWAY}/api/storage/api/upload-intent`,
        JSON.stringify({
          filename: `k6-load-${__VU}-${__ITER}.txt`,
          size: 11,
          content_type: "text/plain",
        }),
        { headers: { ...authHdr, ...jsonHdr } }
      );
      // Upload intent can legitimately return 200 or 201
      check(res, { "upload intent 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        storageErrors.add(1);
    });
  }

  sleep(0.1);

  // ── Group 8: Frontedge — List projects ────────────────────────────────────
  if (token) {
    group("frontedge_projects", () => {
      const res = http.get(`${GATEWAY}/api/projects`, {
        headers: authHdr,
        tags: { route: "projects" },
      });
      check(res, { "list projects 2xx": (r) => r.status >= 200 && r.status < 300 }) ||
        authErrors.add(1);
    });
  }

  sleep(0.2);
}
