"use client";

import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  clearGatewayUrl,
  probeGatewayHealth,
  setGatewayUrl,
} from "@/config";
import { useGatewayUrl } from "@/hooks/use-gateway-url";

interface GatewayUrlControlProps {
  variant?: "pill" | "inline" | "panel";
  className?: string;
}

function formatHostLabel(url: string): string {
  if (!url) return "Set ArcOps URL";
  try {
    const parsed = new URL(url);
    return parsed.host;
  } catch {
    return url.replace(/^https?:\/\//i, "");
  }
}

export function GatewayUrlControl({
  variant = "pill",
  className,
}: GatewayUrlControlProps) {
  const queryClient = useQueryClient();
  const { gatewayUrl, ready, hasUrl } = useGatewayUrl();

  const [modalOpen, setModalOpen] = useState(false);
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const [draftUrl, setDraftUrl] = useState("");
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{
    type: "ok" | "error";
    message: string;
  } | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setDraftUrl(gatewayUrl));
    return () => cancelAnimationFrame(id);
  }, [gatewayUrl]);

  const handleSave = async (e?: React.FormEvent, skipHealthCheck = false) => {
    if (e) e.preventDefault();
    const raw = draftUrl.trim();
    if (!raw) {
      setStatus({
        type: "error",
        message: "Enter your ArcOps Gateway URL (for example http://localhost:8000).",
      });
      return;
    }

    setStatus(null);
    if (!skipHealthCheck) {
      setTesting(true);
      try {
        const res = await probeGatewayHealth(raw);
        if (!res.ok) {
          setStatus({
            type: "error",
            message: `${res.message} You can still save if CORS or firewall blocks health checks.`,
          });
          setTesting(false);
          return;
        }
        const saved = setGatewayUrl(res.normalizedUrl);
        setDraftUrl(saved);
        queryClient.invalidateQueries();
        setStatus({ type: "ok", message: `Connected to ${saved}` });
        if (variant === "pill") {
          setTimeout(() => setModalOpen(false), 500);
        }
        if (variant === "inline") {
          setTimeout(() => setInlineExpanded(false), 500);
        }
      } catch (err: unknown) {
        setStatus({
          type: "error",
          message: err instanceof Error ? err.message : "Invalid ArcOps URL.",
        });
      } finally {
        setTesting(false);
      }
      return;
    }

    try {
      const saved = setGatewayUrl(raw);
      setDraftUrl(saved);
      queryClient.invalidateQueries();
      setStatus({ type: "ok", message: `Saved ${saved}` });
      if (variant === "pill") setModalOpen(false);
      if (variant === "inline") setInlineExpanded(false);
    } catch (err: unknown) {
      setStatus({
        type: "error",
        message: err instanceof Error ? err.message : "Invalid ArcOps URL.",
      });
    }
  };

  const handleReset = () => {
    clearGatewayUrl();
    setDraftUrl("");
    setStatus(null);
    queryClient.clear();
  };

  const formContent = (
    <form onSubmit={(e) => handleSave(e, false)} className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`arcops-url-input-${variant}`}
            className="text-xs font-medium text-[#D4D4D4]"
          >
            Gateway URL
          </label>
          <button
            type="button"
            onClick={() => {
              setDraftUrl("http://localhost:8000");
              if (status) setStatus(null);
            }}
            className="text-[11px] font-mono text-[#737373] hover:text-[#B28FF7] transition-colors cursor-pointer"
          >
            Use localhost:8000
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id={`arcops-url-input-${variant}`}
            type="text"
            value={draftUrl}
            onChange={(e) => {
              setDraftUrl(e.target.value);
              if (status) setStatus(null);
            }}
            placeholder="http://localhost:8000"
            className="flex-1 min-w-0 h-10 px-3.5 rounded-lg bg-[#000000] border border-[#262626] text-xs font-mono text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#7950EE] transition-colors"
          />
          <button
            type="submit"
            disabled={testing}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-lg bg-[#F5F5F5] hover:bg-white text-[#000000] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            {testing ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <RefreshCw className="size-3.5" />
                <span>Connect</span>
              </>
            )}
          </button>
        </div>
      </div>

      {status && (
        <div
          className={cn(
            "p-2.5 rounded-lg border text-xs flex items-start gap-2",
            status.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
              : "bg-amber-500/10 border-amber-500/25 text-amber-300"
          )}
        >
          {status.type === "ok" ? (
            <CheckCircle2 className="size-3.5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-snug">{status.message}</span>
        </div>
      )}

      {(status?.type === "error" || hasUrl) && (
        <div className="flex flex-wrap items-center gap-2">
          {status?.type === "error" && (
            <button
              type="button"
              onClick={() => handleSave(undefined, true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#262626] bg-[#141414] hover:border-[#404040] text-xs font-medium text-[#D4D4D4] hover:text-[#F5F5F5] transition-colors cursor-pointer"
            >
              Save anyway
            </button>
          )}

          {hasUrl && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-[#262626] bg-[#0A0A0A] hover:border-rose-500/40 text-xs font-medium text-[#A3A3A3] hover:text-rose-400 transition-colors cursor-pointer ml-auto"
            >
              <RotateCcw className="size-3" />
              <span>Clear URL</span>
            </button>
          )}
        </div>
      )}
    </form>
  );

  if (variant === "panel") {
    return (
      <section
        className={cn(
          "rounded-xl border border-[#262626] bg-[#000000] p-6 space-y-5",
          className
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#1C1C1C]">
          <div className="flex items-center gap-3">
            <span className="size-10 rounded-lg border border-[#262626] bg-[#0A0A0A] flex items-center justify-center text-[#B28FF7] shrink-0">
              <Globe className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-[#F5F5F5]">
                Connected ArcOps Instance
              </h2>
              <p className="text-xs text-[#737373] mt-0.5">
                Saved in browser · zero hardcoded host
              </p>
            </div>
          </div>

          <span
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border self-start sm:self-auto",
              hasUrl
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            )}
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                hasUrl ? "bg-emerald-400" : "bg-amber-400"
              )}
            />
            {ready ? (hasUrl ? gatewayUrl : "Not configured") : "Loading..."}
          </span>
        </div>

        {formContent}
      </section>
    );
  }

  if (variant === "inline") {
    const showForm = !hasUrl || inlineExpanded;
    return (
      <div
        className={cn(
          "rounded-xl border p-4 space-y-3",
          hasUrl
            ? "border-[#262626] bg-[#0A0A0A]"
            : "border-[#7950EE]/40 bg-[#0A0A0A]",
          className
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Globe
              className={cn(
                "size-3.5 shrink-0",
                hasUrl ? "text-[#B28FF7]" : "text-amber-400"
              )}
            />
            <span className="text-xs font-medium text-[#D4D4D4] shrink-0">
              ArcOps URL:
            </span>
            <span className="text-xs font-mono text-[#F5F5F5] truncate">
              {ready ? (hasUrl ? gatewayUrl : "Not connected") : "..."}
            </span>
          </div>

          {hasUrl && (
            <button
              type="button"
              onClick={() => setInlineExpanded((v) => !v)}
              className="text-[11px] font-medium text-[#B28FF7] hover:text-[#F5F5F5] transition-colors cursor-pointer shrink-0"
            >
              {inlineExpanded ? "Close" : "Change URL"}
            </button>
          )}
        </div>

        {showForm && <div className="pt-1 border-t border-[#1C1C1C]">{formContent}</div>}
      </div>
    );
  }

  // variant === "pill"
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setStatus(null);
          setDraftUrl(gatewayUrl);
          setModalOpen(true);
        }}
        title={gatewayUrl || "Configure your self-hosted ArcOps Gateway URL"}
        className={cn(
          "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border text-[11px] font-mono transition-colors cursor-pointer max-w-[190px]",
          hasUrl
            ? "border-[#262626] bg-[#0A0A0A] hover:border-[#3F3F3F] text-[#D4D4D4] hover:text-[#F5F5F5]"
            : "border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/15 text-amber-300",
          className
        )}
      >
        <span
          className={cn(
            "size-1.5 rounded-full shrink-0",
            hasUrl ? "bg-emerald-400" : "bg-amber-400"
          )}
        />
        <span className="truncate">
          {ready ? formatHostLabel(gatewayUrl) : "ArcOps URL"}
        </span>
        <Settings2 className="size-3 text-[#737373] shrink-0" />
      </button>

      {modalOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F5F5F5]">
                  ArcOps Gateway URL
                </h2>
                <p className="text-xs text-[#A3A3A3] mt-0.5">
                  Configure which self-hosted ArcOps server this console connects to.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-md text-[#737373] hover:text-[#F5F5F5] hover:bg-[#1C1C1C] transition-colors cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {formContent}
          </div>
        </div>
      )}
    </>
  );
}
