"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, KeyRound } from "lucide-react";
import { DashboardCard05 } from "@/components/dashboard/DashboardCard05";
import { DashboardCard11 } from "@/components/dashboard/DashboardCard11";
import { DashboardCard12 } from "@/components/dashboard/DashboardCard12";
import { DashboardCard07 } from "@/components/dashboard/DashboardCard07";
import { DashboardCard13 } from "@/components/dashboard/DashboardCard13";

export default function Dashboard() {
  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 w-full max-w-9xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4 pb-4 border-b border-[#222222]">
          <div>
            <h1 className="text-xl md:text-2xl text-[#F5F5F5] font-semibold tracking-tight">
              Console Overview
            </h1>
            <p className="text-xs text-[#A3A3A3] mt-1">
              Gateway telemetry, DBMux pools, Frontedge deployments, BuckStream storage, and API keys.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#262626] bg-[#0A0A0A] hover:border-[#404040] text-xs font-medium text-[#D4D4D4] hover:text-[#F5F5F5] transition-colors"
            >
              <KeyRound className="size-3.5 text-[#A3A3A3]" />
              <span>API Keys</span>
            </Link>
            <Link
              href="/get-started"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#F5F5F5] hover:bg-white text-[#000000] text-xs font-medium transition-colors"
            >
              <span>Get Started</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-5">
          <DashboardCard05 />
          <DashboardCard11 />
          <DashboardCard12 />
          <DashboardCard07 />
          <DashboardCard13 />
        </div>
    </div>
  );
}
