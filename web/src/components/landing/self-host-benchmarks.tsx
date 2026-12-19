"use client";

import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/utils";

interface LatencyPoint {
  name: string;
  service: string;
  avgMs: number;
  p95Ms: number;
  avgText: string;
  p95Text: string;
}

const LATENCY_DATA: LatencyPoint[] = [
  {
    name: "/health",
    service: "gateway :8000",
    avgMs: 0.324,
    p95Ms: 0.564,
    avgText: "324 µs",
    p95Text: "564 µs",
  },
  {
    name: "Frontedge",
    service: "frontedge :8084",
    avgMs: 0.691,
    p95Ms: 1.06,
    avgText: "691 µs",
    p95Text: "1.06 ms",
  },
  {
    name: "Storage",
    service: "buckstream :8083",
    avgMs: 0.796,
    p95Ms: 1.18,
    avgText: "796 µs",
    p95Text: "1.18 ms",
  },
  {
    name: "KV / Redis",
    service: "dbmux :8082",
    avgMs: 1.22,
    p95Ms: 1.77,
    avgText: "1.22 ms",
    p95Text: "1.77 ms",
  },
  {
    name: "ArcAuth",
    service: "arcauth :8081",
    avgMs: 1.32,
    p95Ms: 1.86,
    avgText: "1.32 ms",
    p95Text: "1.86 ms",
  },
  {
    name: "SQL Query",
    service: "dbmux :8082",
    avgMs: 1.92,
    p95Ms: 2.97,
    avgText: "1.92 ms",
    p95Text: "2.97 ms",
  },
];

interface MemoryPoint {
  name: string;
  ramMiB: number;
  cpuPeak: string;
  kind: "go" | "db";
}

const GO_CORE_RAM: MemoryPoint[] = [
  { name: "dbmux", ramMiB: 44.78, cpuPeak: "23.1% CPU", kind: "go" },
  { name: "gateway", ramMiB: 14.59, cpuPeak: "35.0% CPU", kind: "go" },
  { name: "arcauth", ramMiB: 10.4, cpuPeak: "4.3% CPU", kind: "go" },
  { name: "buckstream", ramMiB: 9.68, cpuPeak: "2.6% CPU", kind: "go" },
  { name: "frontedge", ramMiB: 9.02, cpuPeak: "1.7% CPU", kind: "go" },
];

const FULL_STACK_RAM: MemoryPoint[] = [
  { name: "mongo", ramMiB: 199.3, cpuPeak: "4.6% CPU", kind: "db" },
  { name: "postgres", ramMiB: 54.52, cpuPeak: "13.1% CPU", kind: "db" },
  { name: "dbmux", ramMiB: 44.78, cpuPeak: "23.1% CPU", kind: "go" },
  { name: "redis", ramMiB: 14.7, cpuPeak: "6.7% CPU", kind: "db" },
  { name: "gateway", ramMiB: 14.59, cpuPeak: "35.0% CPU", kind: "go" },
  { name: "auth+edge+s3", ramMiB: 29.1, cpuPeak: "8.6% CPU", kind: "go" },
];

export function SelfHostBenchmarks() {
  const [ramView, setRamView] = useState<"core" | "full">("core");
  const ramData = ramView === "core" ? GO_CORE_RAM : FULL_STACK_RAM;

  return (
    <section id="benchmarks" className="relative bg-[#000000] py-16 lg:py-24">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 space-y-10">
        {/* Punchy Editorial Header + 4 Inline Telemetry Metrics */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-xl">
            <p className="text-xs font-mono text-[#737373]">
              k6 Load Report · 229,397 HTTP Requests · 0.00% Errors
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.036em] leading-[1.08] text-[#F5F5F5]">
              88.5 MiB Go core. Sub-3ms P95.
            </h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 border-t lg:border-t-0 pt-4 lg:pt-0 border-[#1A1A1A]">
            <div>
              <div className="text-2xl font-semibold tracking-tight font-mono text-[#F5F5F5]">
                1.14ms
              </div>
              <div className="text-[11px] text-[#737373] mt-0.5">Avg latency</div>
            </div>
            <div>
              <div className="text-2xl font-semibold tracking-tight font-mono text-[#B28FF7]">
                2.26ms
              </div>
              <div className="text-[11px] text-[#737373] mt-0.5">Overall P95</div>
            </div>
            <div>
              <div className="text-2xl font-semibold tracking-tight font-mono text-[#F5F5F5]">
                493/s
              </div>
              <div className="text-[11px] text-[#737373] mt-0.5">Sustained RPS</div>
            </div>
            <div>
              <div className="text-2xl font-semibold tracking-tight font-mono text-[#F5F5F5]">
                0.82
              </div>
              <div className="text-[11px] text-[#737373] mt-0.5">Peak vCPUs</div>
            </div>
          </div>
        </div>

        {/* Clean Dual Chart Canvas */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Chart 1: k6 Avg vs P95 Latency */}
          <div className="lg:col-span-7 rounded-2xl border border-[#1E1E22] bg-[#070709] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-medium text-[#F5F5F5]">
                  Endpoint Latency Under Load
                </h3>
                <p className="text-xs text-[#737373] mt-0.5">
                  Lower is faster · measured across 229,397 k6 requests
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-mono text-[#A3A3A3]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-sm bg-[#3F3F46]" />
                  Avg
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-sm bg-[#7950EE]" />
                  P95
                </span>
              </div>
            </div>

            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={LATENCY_DATA}
                  margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                  barGap={4}
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="#18181D"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "#8E8E93", fontSize: 11 }}
                    axisLine={{ stroke: "#1E1E22" }}
                    tickLine={false}
                  />
                  <YAxis
                    width={44}
                    domain={[0, 3]}
                    ticks={[0, 1, 2, 3]}
                    tick={{ fill: "#737373", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => `${v}ms`}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.03)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as LatencyPoint;
                      return (
                        <div className="rounded-lg border border-[#262626] bg-[#0B0B0E] px-3 py-2 text-xs shadow-2xl space-y-1">
                          <div className="font-medium text-[#F5F5F5]">
                            {pt.name}{" "}
                            <span className="font-mono text-[11px] text-[#737373]">
                              ({pt.service})
                            </span>
                          </div>
                          <div className="font-mono text-[#D4D4D4]">
                            Avg {pt.avgText} ·{" "}
                            <span className="text-[#B28FF7]">P95 {pt.p95Text}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="avgMs"
                    fill="#3F3F46"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                  />
                  <Bar
                    dataKey="p95Ms"
                    fill="#7950EE"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Peak Memory Breakdown */}
          <div className="lg:col-span-5 rounded-2xl border border-[#1E1E22] bg-[#070709] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-medium text-[#F5F5F5]">
                  Peak Container RAM
                </h3>
                <p className="text-xs text-[#737373] mt-0.5">
                  {ramView === "core"
                    ? "88.47 MiB combined · 8.6% of 1 GB VPS"
                    : "351.68 MiB full stack incl. Postgres, Redis & Mongo"}
                </p>
              </div>

              <div className="inline-flex items-center rounded-lg border border-[#222226] bg-[#000000] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setRamView("core")}
                  className={cn(
                    "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                    ramView === "core"
                      ? "bg-[#1A1A20] text-[#F5F5F5]"
                      : "text-[#737373] hover:text-[#F5F5F5]"
                  )}
                >
                  Go Core
                </button>
                <button
                  type="button"
                  onClick={() => setRamView("full")}
                  className={cn(
                    "px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer",
                    ramView === "full"
                      ? "bg-[#1A1A20] text-[#F5F5F5]"
                      : "text-[#737373] hover:text-[#F5F5F5]"
                  )}
                >
                  + Databases
                </button>
              </div>
            </div>

            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={ramData}
                  layout="vertical"
                  margin={{ top: 4, right: 56, left: 0, bottom: 4 }}
                >
                  <CartesianGrid
                    horizontal={false}
                    stroke="#18181D"
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    type="number"
                    hide
                    domain={[0, ramView === "core" ? 54 : 230]}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={92}
                    tick={{ fill: "#A3A3A3", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.03)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0]?.payload as MemoryPoint;
                      return (
                        <div className="rounded-lg border border-[#262626] bg-[#0B0B0E] px-3 py-2 text-xs shadow-2xl">
                          <div className="font-mono text-[#F5F5F5]">
                            {pt.name}: {pt.ramMiB.toFixed(2)} MiB
                          </div>
                          <div className="font-mono text-[11px] text-[#737373]">
                            {pt.cpuPeak}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="ramMiB" radius={[0, 5, 5, 0]} maxBarSize={22}>
                    {ramData.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.kind === "go" ? "#7950EE" : "#3F3F46"}
                      />
                    ))}
                    <LabelList
                      dataKey="ramMiB"
                      position="right"
                      formatter={(val: unknown) => `${Number(val).toFixed(1)} MiB`}
                      style={{
                        fill: "#A3A3A3",
                        fontSize: 11,
                        fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Minimal Host Fit Line + Explore Managed Cloud CTA */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-2 border-t border-[#18181D]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-[#737373]">
            <span>$5/mo 1 GB VPS · 670+ MiB free</span>
            <span>Free ARM 2 OCPU · 36.1% avg CPU</span>
            <span>Replaces $82/mo SaaS stack</span>
          </div>

          <a
            href="https://arcopscloud.in"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 h-9 px-4 rounded-lg border border-[#262626] bg-[#0A0A0A] hover:border-[#7950EE]/60 text-sm font-medium text-[#F5F5F5] transition-colors shrink-0"
          >
            <span>Explore Managed Cloud</span>
            <ArrowRight
              className="size-4 text-[#A3A3A3] group-hover:text-[#B28FF7] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </a>
        </div>
      </div>
    </section>
  );
}
