"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Zap, ExternalLink, GitBranch } from "lucide-react";
import { useFrontedgeProjectsQuery } from "@/hooks/use-arcops-queries";
import type { FrontedgeProject } from "@/hooks/use-prefetch";

function timeAgo(iso?: string): string {
  if (!iso) return "-";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function statusColor(s: string): string {
  const lower = s.toLowerCase();
  if (lower === "success" || lower === "ready" || lower === "active") return "text-emerald-400";
  if (lower === "failed" || lower === "failure" || lower === "error") return "text-rose-400";
  if (lower === "building" || lower === "pending") return "text-amber-400";
  return "text-[#A3A3A3]";
}

function statusDot(s: string): string {
  const lower = s.toLowerCase();
  if (lower === "success" || lower === "ready" || lower === "active") return "bg-emerald-400";
  if (lower === "failed" || lower === "failure" || lower === "error") return "bg-rose-400";
  if (lower === "building" || lower === "pending") return "bg-amber-400";
  return "bg-[#737373]";
}

export function DashboardCard12() {
  const { data: projects = [], isLoading: loading } = useFrontedgeProjectsQuery();

  const rows: FrontedgeProject[] = useMemo(() => projects.slice(0, 3), [projects]);

  return (
    <div className="col-span-full xl:col-span-6 bg-[#000000] border border-[#262626] rounded-xl transition-colors hover:border-[#3A3A3A]">
      <header className="px-5 py-3.5 border-b border-[#1C1C1C] flex items-center justify-between">
        <h2 className="font-semibold text-[#F5F5F5] tracking-tight text-sm">
          Frontedge Deployments
        </h2>
        <Link
          href="/frontedge-console"
          className="text-xs font-medium text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors"
        >
          Open Console &rarr;
        </Link>
      </header>

      <div className="p-3">
        <div className="text-xs font-medium text-[#A3A3A3] bg-[#0A0A0A] border border-[#222222] rounded-lg px-3 py-2 mb-2">
          Recent Cloudflare Pages Projects
        </div>

        {loading ? (
          <div className="py-6 text-xs text-[#737373] font-mono text-center">
            Loading Frontedge projects...
          </div>
        ) : rows.length === 0 ? (
          <div className="py-6 text-xs text-[#737373] font-mono text-center">
            No Frontedge projects configured yet.
          </div>
        ) : (
          <ul className="my-1">
            {rows.map((p) => {
              const latest = p.latest_deployment;
              const st = latest?.latest_stage?.status || "active";
              const deployUrl = latest?.url || (p.subdomain ? `https://${p.subdomain}` : "");
              return (
                <li key={p.id || p.name} className="flex px-2 hover:bg-[#0A0A0A] transition-colors rounded-md">
                  <div className="w-8 h-8 rounded-lg shrink-0 bg-[#0A0A0A] border border-[#262626] my-2 mr-3 flex items-center justify-center text-[#D4D4D4]">
                    <Zap className="size-3.5" />
                  </div>
                  <div className="grow flex items-center border-b border-[#1C1C1C] text-sm py-2 min-w-0">
                    <div className="grow flex justify-between items-center gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="font-medium text-xs text-[#F5F5F5] truncate">
                          {p.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#737373] flex items-center gap-1.5 mt-0.5 truncate">
                          <GitBranch className="size-2.5 shrink-0" />
                          <span>{p.production_branch || "main"}</span>
                          {p.subdomain && (
                            <>
                              <span>·</span>
                              <span className="truncate">{p.subdomain}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-mono ${statusColor(st)}`}>
                          <span className={`size-1.5 rounded-full ${statusDot(st)}`} />
                          {st}
                        </span>
                        <span className="text-[11px] font-mono text-[#737373]">
                          {timeAgo(latest?.created_on || p.created_on)}
                        </span>
                        {deployUrl && (
                          <a
                            href={deployUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 text-[#A3A3A3] hover:text-[#F5F5F5]"
                            title="Open deployment"
                          >
                            <ExternalLink className="size-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default DashboardCard12;
