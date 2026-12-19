"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy } from "lucide-react";
import { HeroGatewayCircuitSVG } from "@/components/landing/hero-gateway-circuit-svg";

// TODO: add one-line self-host deploy command when ready
const DEPLOY_COMMAND = "";

export function HeroGatewaySection() {
  const [copied, setCopied] = useState(false);

  const handleCopyDeploy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(DEPLOY_COMMAND).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="relative bg-[#000000] overflow-x-clip">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 pt-20 sm:pt-24 pb-14 space-y-10">
        <div className="max-w-5xl mx-auto text-center space-y-5">
          <p className="text-xs font-mono text-[#A3A3A3]">
            Open-Source Self-Hosted · 5 Go Services · 88.5 MiB Peak RAM
          </p>

          <h1 className="text-3xl sm:text-5xl lg:text-[3.45rem] font-semibold tracking-[-0.04em] leading-[1.06] text-[#F5F5F5] lg:whitespace-nowrap">
            1-Click Self-Hosted Cloud
          </h1>

          <p className="text-[15px] sm:text-[17px] leading-[1.6] text-[#A3A3A3] max-w-[54ch] mx-auto">
            Databases, file storage, auth, and edge deploys on your own server.
            Connect this UI to any ArcOps URL.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleCopyDeploy}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#F5F5F5] hover:bg-white text-[#000000] text-sm font-medium transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="size-4 text-emerald-600" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="size-4" aria-hidden="true" />
                  <span>Deploy</span>
                </>
              )}
            </button>

            <Link
              href="/get-started"
              className="group inline-flex items-center gap-1.5 h-10 px-5 rounded-lg border border-[#262626] hover:border-[#404040] hover:bg-[#0A0A0A] text-sm font-medium text-[#D4D4D4] hover:text-[#F5F5F5] transition-colors"
            >
              <span>Connect</span>
              <ArrowRight
                className="size-4 text-[#A3A3A3] group-hover:text-[#F5F5F5] transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>

        <HeroGatewayCircuitSVG />
      </div>
    </section>
  );
}
