"use client";

import * as React from "react";
import Link from "next/link";
import {
  ExternalLink,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
} from "lucide-react";

import { GATEWAY_CHANGED_EVENT, getGatewayUrl } from "@/config";
import { GatewayUrlControl } from "@/components/gateway-url-control";
import { cn } from "@/lib/utils";

interface AuthUser {
  name?: string;
  email?: string;
}

function readStoredUser(): AuthUser | null {
  try {
    const saved =
      localStorage.getItem("arcauth_user") || localStorage.getItem("authx_user");
    return saved ? (JSON.parse(saved) as AuthUser) : null;
  } catch {
    return null;
  }
}

export function MegaMenuNavbar({
  brandName = "ArcOps",
  brandHref = "/",
  className,
}: {
  brandName?: string;
  brandHref?: string;
  className?: string;
}) {
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [currentUser, setCurrentUser] = React.useState<AuthUser | null>(null);
  const navRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const syncAuth = () => {
      setCurrentUser(readStoredUser());
      const token =
        localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
      const gatewayUrl = getGatewayUrl();
      if (token && gatewayUrl) {
        fetch(`${gatewayUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { user?: AuthUser } | AuthUser | null) => {
            const user =
              data && "user" in data && data.user
                ? data.user
                : (data as AuthUser | null);
            if (user) {
              localStorage.setItem("arcauth_user", JSON.stringify(user));
              localStorage.setItem("authx_user", JSON.stringify(user));
              setCurrentUser(user);
            }
          })
          .catch(() => {});
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === "arcauth_user" ||
        event.key === "authx_user" ||
        event.key === "arcauth_token" ||
        event.key === "authx_token" ||
        event.key === "arcops_gateway_url"
      ) {
        syncAuth();
      }
    };

    syncAuth();
    window.addEventListener("arcauth_login_success", syncAuth);
    window.addEventListener("authx_login_success", syncAuth);
    window.addEventListener(GATEWAY_CHANGED_EVENT, syncAuth);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("arcauth_login_success", syncAuth);
      window.removeEventListener("authx_login_success", syncAuth);
      window.removeEventListener(GATEWAY_CHANGED_EVENT, syncAuth);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  React.useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!navRef.current?.contains(e.target as Node)) setProfileOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setProfileOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("arcauth_token");
    localStorage.removeItem("arcauth_user");
    localStorage.removeItem("authx_token");
    localStorage.removeItem("authx_user");
    setCurrentUser(null);
    setProfileOpen(false);
    setMobileOpen(false);
    window.dispatchEvent(new Event("arcauth_login_success"));
    window.dispatchEvent(new Event("authx_login_success"));
    window.location.href = "/login";
  };

  const displayName =
    currentUser?.name || currentUser?.email?.split("@")[0] || "Admin";
  const avatarSrc = `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(
    currentUser?.email || "admin"
  )}`;

  return (
    <header
      ref={navRef}
      className={cn(
        "sticky top-0 z-50 w-full border-b border-[#1C1C1C] bg-[#000000] text-zinc-100",
        className
      )}
    >
      <div className="mx-auto max-w-7xl px-4 md:px-6">
        <div className="flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link
              href={brandHref}
              className="flex shrink-0 items-center gap-2.5 group"
            >
              <img
                src="/favicon.ico"
                alt="ArcOps Logo"
                className="size-7 object-contain shrink-0 group-hover:scale-105 transition-transform"
              />
              <span className="font-semibold text-[17px] tracking-tight text-white">
                {brandName}
              </span>
              <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded border border-[#262626] bg-[#0A0A0A] text-[#A3A3A3]">
                OSS
              </span>
            </Link>

            <nav aria-label="Primary navigation" className="hidden items-center lg:flex">
              <ul className="flex items-center gap-1">
                <li>
                  <Link
                    href="/dashboard"
                    className="inline-flex rounded-md px-3.5 py-2 text-sm font-medium text-[#A3A3A3] transition-colors hover:bg-white/[0.06] hover:text-[#F5F5F5]"
                  >
                    Dashboard
                  </Link>
                </li>

                <li>
                  <a
                    href="https://github.com/Parthtiw710/Arcops_1.0"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-sm font-medium text-[#A3A3A3] transition-colors hover:bg-white/[0.06] hover:text-[#F5F5F5]"
                  >
                    <span>GitHub</span>
                    <ExternalLink className="size-3.5 text-[#737373]" />
                  </a>
                </li>
              </ul>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block">
              <GatewayUrlControl variant="pill" />
            </div>

            {currentUser ? (
              <div className="hidden lg:flex items-center gap-2.5">
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Admin Profile"
                    onClick={() => setProfileOpen((v) => !v)}
                    className="size-9 rounded-full p-[1.5px] bg-[#2A2A2A] hover:bg-[#3F3F3F] cursor-pointer"
                  >
                    <img
                      src={avatarSrc}
                      alt="Admin Avatar"
                      className="w-full h-full rounded-full object-cover bg-[#000000]"
                    />
                  </button>
                  {profileOpen && (
                    <div className="absolute right-0 mt-3 w-60 rounded-lg border border-[#262626] bg-[#111111] p-4 shadow-2xl z-50 space-y-3">
                      <div className="border-b border-[#262626] pb-3">
                        <p className="text-xs font-medium text-[#F5F5F5] truncate">
                          {displayName}
                        </p>
                        <p className="text-[11px] text-[#737373] truncate">
                          {currentUser.email || ""}
                        </p>
                      </div>
                      <Link
                        href="/dashboard"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2 px-2 py-1.5 text-xs text-[#D4D4D4] hover:text-white rounded-md hover:bg-white/[0.05]"
                      >
                        <LayoutDashboard className="size-3.5" />
                        <span>Dashboard</span>
                      </Link>
                      <Link
                        href="/settings"
                        onClick={() => setProfileOpen(false)}
                        className="flex items-center gap-2 px-2 py-1.5 text-xs text-[#D4D4D4] hover:text-white rounded-md hover:bg-white/[0.05]"
                      >
                        <KeyRound className="size-3.5" />
                        <span>Settings &amp; Keys</span>
                      </Link>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-rose-400 hover:bg-rose-500/10 rounded-md cursor-pointer"
                      >
                        <LogOut className="size-3.5" />
                        <span>Log out</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center rounded-md px-3.5 text-sm font-medium text-[#A3A3A3] hover:text-[#F5F5F5]"
                >
                  Log in
                </Link>
                <Link
                  href="/get-started"
                  className="inline-flex h-9 items-center rounded-md bg-[#F5F5F5] hover:bg-white px-4 text-sm font-semibold text-[#000000]"
                >
                  Get Started
                </Link>
              </div>
            )}

            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
              className="flex size-10 items-center justify-center rounded-md text-zinc-400 hover:bg-[#111111] hover:text-white lg:hidden"
            >
              <Menu className="size-6" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 lg:hidden"
          onClick={() => setMobileOpen(false)}
        >
          <aside
            className="fixed inset-y-0 right-0 w-full max-w-sm bg-[#000000] border-l border-[#262626] p-6 flex flex-col gap-4 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#1C1C1C]">
              <span className="font-semibold text-base text-[#F5F5F5]">ArcOps</span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-2 text-[#A3A3A3] hover:text-white"
              >
                <X className="size-5" />
              </button>
            </div>

            <GatewayUrlControl variant="inline" />

            <div className="space-y-1">
              <Link
                href="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="block py-2.5 px-3 rounded-lg text-sm text-[#D4D4D4] hover:bg-[#111111]"
              >
                Dashboard
              </Link>
              <a
                href="https://github.com/Parthtiw710/Arcops_1.0"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-between py-2.5 px-3 rounded-lg text-sm text-[#D4D4D4] hover:bg-[#111111]"
              >
                <span>GitHub</span>
                <ExternalLink className="size-3.5 text-[#737373]" />
              </a>
            </div>

            <div className="mt-auto pt-4 border-t border-[#1C1C1C] flex gap-2">
              {currentUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full h-10 rounded-lg border border-rose-500/30 text-rose-400 text-xs font-medium"
                >
                  Log out ({currentUser.email})
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 h-10 rounded-lg border border-[#262626] flex items-center justify-center text-sm text-[#F5F5F5]"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/get-started"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 h-10 rounded-lg bg-[#F5F5F5] text-[#000000] font-semibold flex items-center justify-center text-sm"
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}

export default MegaMenuNavbar;
