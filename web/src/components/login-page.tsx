"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { SiGithub, SiGoogle } from "react-icons/si";
import { getGatewayUrl } from "@/config";
import { useGatewayUrl } from "@/hooks/use-gateway-url";
import { arcauth } from "@/lib/arcauth";
import { GatewayUrlControl } from "@/components/gateway-url-control";

function sanitizeRedirect(raw: string | null): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) {
    return raw;
  }
  return "/dashboard";
}

export function LoginPage() {
  const router = useRouter();
  const { gatewayUrl, hasUrl } = useGatewayUrl();

  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  const [safeRedirect, setSafeRedirect] = useState("/dashboard");
  const [sessionExpired, setSessionExpired] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const params = new URLSearchParams(window.location.search);
      const nextPath = sanitizeRedirect(params.get("redirect"));
      setSafeRedirect(nextPath);

      const errParam = params.get("error") || params.get("message");
      const codeParam = params.get("code") || params.get("status");
      if (errParam || codeParam === "403") {
        setError(
          errParam ||
            "403 Forbidden: Access restricted to authorized emails configured in ADMIN_EMAILS."
        );
      }

      const isExpired = params.get("expired") === "true";
      if (isExpired) {
        setSessionExpired(true);
        return;
      }

      const hasToken =
        localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
      if (hasToken && !errParam && codeParam !== "403") {
        router.replace(nextPath);
      }
    });
    return () => {
      active = false;
    };
  }, [router]);

  const handleSendOTP = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const activeUrl = getGatewayUrl();
    if (!activeUrl) {
      setError("Connect your self-hosted ArcOps Gateway URL above before signing in.");
      return;
    }
    if (!email.trim()) {
      setError("Please enter an authorized admin email address.");
      return;
    }

    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const res = await fetch(`${activeUrl}/api/auth/otp/send?auth=dashboard`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Auth-Scope": "dashboard",
        },
        credentials: "include",
        body: JSON.stringify({ target: email.trim(), type: "email" }),
      });

      const data = await res.json();
      if (!res.ok) {
        const errMsg = data.message || data.error || `HTTP ${res.status}: Failed to send OTP`;
        if (res.status === 403 || res.status === 401 || res.status === 429 || res.status >= 500) {
          router.push(`/error?code=${res.status}&message=${encodeURIComponent(errMsg)}`);
          return;
        }
        throw new Error(errMsg);
      }

      setOtpSent(true);
      setSuccess(
        data.mock_otp
          ? `OTP generated for ${email}: ${data.mock_otp}`
          : `6-digit OTP code sent to ${email}. Check your inbox.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send OTP code");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeUrl = getGatewayUrl();
    if (!activeUrl) {
      setError("Connect your self-hosted ArcOps Gateway URL above before signing in.");
      return;
    }
    if (!otpCode || otpCode.length < 6) {
      setError("Please enter the 6-digit OTP code sent to your email.");
      return;
    }

    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const data = await arcauth.authenticate({
        method: "otp",
        target: email.trim(),
        code: otpCode.trim(),
        dashboardScope: true,
      });

      if (data.token) {
        setSuccess("Authorized admin authenticated. Redirecting...");
        setTimeout(() => router.push(safeRedirect), 700);
      }
    } catch (err: unknown) {
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: unknown }).status)
          : undefined;
      const errMsg = err instanceof Error ? err.message : "OTP verification failed";
      if (status === 403 || status === 401 || status === 429 || (status && status >= 500)) {
        router.push(`/error?code=${status}&message=${encodeURIComponent(errMsg)}`);
        return;
      }
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleSocialOAuth = (provider: "github" | "google") => {
    const activeUrl = gatewayUrl || getGatewayUrl();
    if (!activeUrl) {
      setError("Connect your self-hosted ArcOps Gateway URL above before signing in.");
      return;
    }
    const returnUrl = encodeURIComponent(`${window.location.origin}${safeRedirect}`);
    window.location.href = `${activeUrl}/api/auth/oauth/${provider}?auth=dashboard&redirect_url=${returnUrl}`;
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#000000] text-[#F5F5F5] flex flex-col justify-center items-center px-4 py-10 sm:py-14 font-sans">
      <div className="w-full max-w-md space-y-5">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
        </div>

        <div className="w-full bg-[#111111] border border-[#262626] rounded-xl p-7 sm:p-8 space-y-6">
          <div className="text-center">
            <div className="inline-flex items-center justify-center size-11 rounded-lg bg-[#7950EE]/15 border border-[#7950EE]/35 text-[#B28FF7] mb-3">
              <ShieldCheck className="size-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F5F5F5]">
              Admin Sign In
            </h1>
            <p className="text-xs text-[#A3A3A3] mt-1">
              Restricted to emails authorized in{" "}
              <code className="font-mono text-[#D4D4D4]">ADMIN_EMAILS</code>
            </p>
          </div>

          <GatewayUrlControl variant="inline" />

          {sessionExpired && !error && !success && (
            <div
              role="status"
              className="p-3 rounded-lg bg-[#000000] border border-amber-500/35 text-amber-300 text-xs flex items-center gap-2"
            >
              <Clock className="size-4 shrink-0" />
              <span>Your session expired. Please sign in again to continue.</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-400 text-xs flex items-center gap-2"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs flex items-center gap-2"
            >
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <form onSubmit={otpSent ? handleVerifyOTP : handleSendOTP} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="text-xs font-medium text-[#D4D4D4] mb-1.5 flex items-center gap-1.5"
              >
                <Mail className="size-3.5 text-[#A3A3A3]" /> Authorized Admin Email
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                disabled={otpSent || !hasUrl}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@yourdomain.com"
                className="w-full bg-[#000000] border border-[#262626] rounded-lg px-3.5 py-2.5 text-sm text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#7950EE] transition-colors disabled:opacity-60"
              />
            </div>

            {otpSent && (
              <div>
                <label
                  htmlFor="login-otp-code"
                  className="text-xs font-medium text-[#F5F5F5] mb-1.5 flex items-center gap-1.5"
                >
                  <ShieldCheck className="size-3.5 text-[#B28FF7]" /> 6-Digit Email OTP Code
                </label>
                <input
                  id="login-otp-code"
                  type="text"
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full bg-[#000000] border border-[#7950EE]/50 rounded-lg px-3.5 py-2.5 text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#7950EE] transition-colors text-center tracking-widest font-mono text-lg"
                />
                <div className="flex justify-between items-center mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtpCode("");
                      setError(null);
                      setSuccess(null);
                    }}
                    className="text-[11px] text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors cursor-pointer"
                  >
                    Change Email
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendOTP()}
                    className="text-[11px] text-[#B28FF7] hover:text-[#F5F5F5] font-medium transition-colors cursor-pointer"
                  >
                    Resend Code
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !hasUrl}
              className="w-full bg-[#7950EE] hover:bg-[#6940DE] text-white font-semibold py-2.5 px-4 rounded-lg transition-colors text-sm mt-1 disabled:opacity-50 cursor-pointer"
            >
              {loading
                ? "Processing..."
                : otpSent
                ? "Verify Code & Sign In"
                : "Send Admin OTP"}
            </button>
          </form>

          <div className="relative text-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#262626]" />
            </div>
            <span className="relative bg-[#111111] px-3 text-xs text-[#A3A3A3] font-medium">
              Or sign in with OAuth
            </span>
          </div>

          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              disabled={!hasUrl}
              onClick={() => handleSocialOAuth("google")}
              title="Sign in with Google"
              className="flex-1 py-2.5 px-4 rounded-lg bg-[#000000] border border-[#262626] flex items-center justify-center gap-2.5 hover:bg-[#1C1C1C] hover:border-[#7950EE]/50 transition-colors cursor-pointer text-xs font-medium text-[#F5F5F5] disabled:opacity-50"
            >
              <SiGoogle className="size-4 shrink-0 text-[#F5F5F5]" aria-hidden="true" />
              <span>Google</span>
            </button>

            <button
              type="button"
              disabled={!hasUrl}
              onClick={() => handleSocialOAuth("github")}
              title="Sign in with GitHub"
              className="flex-1 py-2.5 px-4 rounded-lg bg-[#000000] border border-[#262626] flex items-center justify-center gap-2.5 hover:bg-[#1C1C1C] hover:border-[#7950EE]/50 transition-colors cursor-pointer text-xs font-medium text-[#F5F5F5] disabled:opacity-50"
            >
              <SiGithub className="size-4 shrink-0 text-[#F5F5F5]" aria-hidden="true" />
              <span>GitHub</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
