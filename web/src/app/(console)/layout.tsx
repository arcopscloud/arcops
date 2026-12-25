"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import ConsoleSidebar from "@/components/console-sidebar";
import { GatewayUrlControl } from "@/components/gateway-url-control";

const ROUTE_LABELS: Record<string, string> = {
  "/get-started": "get-started",
  "/dashboard": "overview",
  "/database-config": "database-config",
  "/tables": "tables",
  "/kv": "kv",
  "/schema-visualizer": "schema",
  "/frontedge-console": "frontedge",
  "/buckstream-console": "storage",
  "/settings": "settings",
};

function checkSession(): { valid: boolean; expired: boolean } {
  if (typeof window === "undefined") return { valid: false, expired: false };
  const raw =
    localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
  if (!raw) return { valid: false, expired: false };

  const token = raw.replace(/^Bearer\s+/i, "").trim();
  const parts = token.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(
        atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
      );
      if (payload.exp && Date.now() >= payload.exp * 1000) {
        localStorage.removeItem("arcauth_token");
        localStorage.removeItem("authx_token");
        localStorage.removeItem("arcauth_user");
        localStorage.removeItem("authx_user");
        return { valid: false, expired: true };
      }
    } catch {
      localStorage.removeItem("arcauth_token");
      localStorage.removeItem("authx_token");
      return { valid: false, expired: false };
    }
  }
  return { valid: true, expired: false };
}

export default function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let active = true;

    const verify = () => {
      if (!active) return;
      const session = checkSession();
      if (!session.valid) {
        setAuthorized(false);
        const target = encodeURIComponent(pathname || "/dashboard");
        const expiredQuery = session.expired ? "&expired=true" : "";
        router.replace(`/login?redirect=${target}${expiredQuery}`);
        return;
      }
      setAuthorized(true);
    };

    const rafId = requestAnimationFrame(verify);
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === "arcauth_token" ||
        event.key === "authx_token"
      ) {
        verify();
      }
    };

    window.addEventListener("arcauth_login_success", verify);
    window.addEventListener("authx_login_success", verify);
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener("arcauth_login_success", verify);
      window.removeEventListener("authx_login_success", verify);
      window.removeEventListener("storage", onStorage);
    };
  }, [pathname, router]);

  if (!authorized) {
    return (
      <div className="min-h-screen w-screen bg-[#000000] text-[#737373] flex items-center justify-center">
        <Loader2 className="size-5 animate-spin text-[#7950EE]" aria-label="Checking session" />
      </div>
    );
  }

  const currentSegment =
    ROUTE_LABELS[pathname] || pathname.replace(/^\//, "") || "overview";

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#000000] text-[#F5F5F5]">
      <ConsoleSidebar />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-12 border-b border-[#1C1C1C] bg-[#000000] px-6 flex items-center justify-between shrink-0 gap-3">
          <div className="flex items-center gap-2 text-xs font-mono min-w-0">
            <Link
              href="/"
              className="text-[#737373] hover:text-[#F5F5F5] transition-colors"
            >
              arcops
            </Link>
            <span className="text-[#404040]">/</span>
            <Link
              href="/dashboard"
              className="text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors"
            >
              console
            </Link>
            <span className="text-[#404040]">/</span>
            <span className="text-[#F5F5F5] font-medium truncate">
              {currentSegment}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs shrink-0">
            <GatewayUrlControl variant="pill" />
            <Link
              href="/get-started"
              className="hidden sm:inline-block text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors"
            >
              Get Started
            </Link>
            <Link
              href="/settings"
              className="px-2.5 py-1 rounded-md border border-[#262626] bg-[#0A0A0A] hover:border-[#404040] text-[#D4D4D4] hover:text-[#F5F5F5] transition-colors"
            >
              API Keys
            </Link>
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-y-auto bg-[#000000]">
          {children}
        </main>
      </div>
    </div>
  );
}
