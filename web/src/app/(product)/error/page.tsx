"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { GatewayUrlControl } from "@/components/gateway-url-control";

export default function ErrorPage() {
  const [code, setCode] = useState("403");
  const [message, setMessage] = useState(
    "Access forbidden: Your email is not authorized in ADMIN_EMAILS on this ArcOps instance."
  );

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      const c = params.get("code") || params.get("status") || "403";
      const m = params.get("message") || params.get("error");
      setCode(c);
      if (m) {
        setMessage(m);
      } else if (c !== "403") {
        setMessage(`Gateway returned HTTP ${c}`);
      }
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const svgMap: Record<string, string> = {
    "400": "/400.svg",
    "403": "/403.svg",
    "404": "/404.svg",
    "429": "/429.svg",
    "500": "/500.svg",
  };

  const svgSrc = svgMap[code] || "/error.svg";

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#000000] text-[#F5F5F5] flex flex-col justify-center items-center px-4 py-14 font-sans">
      <div className="w-full max-w-xl rounded-2xl border border-[#262626] bg-[#111111] p-7 sm:p-8 text-center space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-mono">
            <ShieldAlert className="size-3.5" />
            <span>HTTP {code}</span>
          </div>
          <img
            src={svgSrc}
            alt={`Error ${code}`}
            className="w-full max-w-sm h-auto max-h-56 object-contain"
            onError={(e) => {
              (e.target as HTMLImageElement).src = "/error.svg";
            }}
          />
        </div>

        <p className="text-xs sm:text-sm font-mono text-[#D4D4D4] bg-[#000000] px-4 py-3 rounded-xl border border-[#262626] leading-relaxed">
          {message}
        </p>

        <GatewayUrlControl variant="inline" className="text-left" />

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#7950EE] hover:bg-[#6940DE] text-white text-sm font-medium transition-colors"
          >
            Try Sign In Again
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-[#262626] bg-[#000000] hover:border-[#404040] text-sm font-medium text-[#D4D4D4] hover:text-[#F5F5F5] transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
