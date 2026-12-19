"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FolderArchive,
  GitBranch,
  Globe,
  Key,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useGatewayUrl } from "@/hooks/use-gateway-url";
import { getGatewayUrl } from "@/config";
import type { FrontedgeProject } from "@/hooks/use-prefetch";
import { useInvalidateArcOps } from "@/hooks/use-arcops-queries";

interface GitHubRepo {
  full_name: string;
  name: string;
  private: boolean;
  html_url: string;
}

interface EnvVar {
  key: string;
  value: string;
  is_secret?: boolean;
}

interface Deployment {
  id: string;
  short_id: string;
  project_name?: string;
  created_on: string;
  latest_stage?: {
    name: string;
    status: string;
  };
}

interface FrontedgeStatus {
  status: string;
  fully_configured: boolean;
  github_configured: boolean;
  cloudflare_configured: boolean;
  github_username?: string;
  missing_variables?: string[];
}

function getAuthHeaders(): Record<string, string> {
  if (typeof window === "undefined") return { "Content-Type": "application/json" };
  const token =
    localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function timeAgo(dateStr?: string) {
  if (!dateStr) return "recently";
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function statusPillClass(st: string) {
  const lower = (st || "").toLowerCase();
  if (lower === "success" || lower === "active" || lower === "ready") {
    return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
  }
  if (lower === "failure" || lower === "failed" || lower === "error") {
    return "bg-rose-500/10 text-rose-400 border-rose-500/20";
  }
  return "bg-amber-500/10 text-amber-300 border-amber-500/25";
}

export function FrontedgeConsolePage() {
  const { gatewayUrl } = useGatewayUrl();
  const { invalidateProjects } = useInvalidateArcOps();

  const [screen, setScreen] = useState<"dashboard" | "new_project" | "project_detail">(
    "dashboard"
  );
  const [status, setStatus] = useState<FrontedgeStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [projects, setProjects] = useState<FrontedgeProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [selectedProject, setSelectedProject] = useState<FrontedgeProject | null>(null);

  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [repoSearch, setRepoSearch] = useState("");
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);

  // Create project form
  const [projectName, setProjectName] = useState("");
  const [branch, setBranch] = useState("main");
  const [rootDir, setRootDir] = useState("");
  const [buildCommand, setBuildCommand] = useState("npm run build");
  const [buildDir, setBuildDir] = useState("dist");
  const [envVars, setEnvVars] = useState<EnvVar[]>([
    { key: "", value: "", is_secret: false },
  ]);
  const [deploying, setDeploying] = useState(false);
  const [error, setError] = useState("");
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Project detail state
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [expandedBuildId, setExpandedBuildId] = useState<string | null>(null);
  const [buildLogs, setBuildLogs] = useState<Record<string, string[]>>({});
  const [loadingLogs, setLoadingLogs] = useState<Record<string, boolean>>({});
  const [redeploying, setRedeploying] = useState(false);
  const [showSecretModal, setShowSecretModal] = useState(false);
  const [modalEnvVars, setModalEnvVars] = useState<EnvVar[]>([
    { key: "", value: "", is_secret: false },
  ]);
  const [savingSecrets, setSavingSecrets] = useState(false);

  // Direct ZIP deploy modal state
  const [zipModalOpen, setZipModalOpen] = useState(false);
  const [zipProjectName, setZipProjectName] = useState("");
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [zipUploading, setZipUploading] = useState(false);

  const fetchProjects = useCallback(async (baseUrl: string) => {
    setLoadingProjects(true);
    try {
      const res = await fetch(`${baseUrl}/api/frontedge/projects`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      const list: FrontedgeProject[] = Array.isArray(data.result)
        ? data.result
        : Array.isArray(data.projects)
        ? data.projects
        : [];
      setProjects(list);
    } catch {
      setProjects([]);
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  const fetchRepos = useCallback(async (baseUrl: string) => {
    setLoadingRepos(true);
    try {
      const res = await fetch(`${baseUrl}/api/frontedge/repos`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (Array.isArray(data)) setRepos(data);
      else if (Array.isArray(data.repos)) setRepos(data.repos);
    } catch {
      setRepos([]);
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  const fetchAll = useCallback(async () => {
    const baseUrl = getGatewayUrl();
    if (!baseUrl) {
      setLoadingStatus(false);
      return;
    }
    setLoadingStatus(true);
    try {
      const res = await fetch(`${baseUrl}/api/frontedge/status`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      setStatus(data);
      if (data.cloudflare_configured) {
        fetchProjects(baseUrl);
      }
      if (data.github_configured) {
        fetchRepos(baseUrl);
      }
    } catch {
      setStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  }, [fetchProjects, fetchRepos]);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void fetchAll();
    });
    return () => cancelAnimationFrame(id);
  }, [fetchAll, gatewayUrl]);

  const fetchLogsById = async (
    projName: string,
    depId: string,
    owner?: string,
    repo?: string
  ) => {
    const baseUrl = getGatewayUrl();
    if (!baseUrl) return;
    setLoadingLogs((prev) => ({ ...prev, [depId]: true }));
    try {
      if (owner && repo) {
        const ghRes = await fetch(
          `${baseUrl}/api/frontedge/gh-logs?owner=${encodeURIComponent(
            owner
          )}&repo=${encodeURIComponent(repo)}&run_id=${encodeURIComponent(depId)}`,
          { headers: getAuthHeaders() }
        );
        if (ghRes.ok) {
          const text = await ghRes.text();
          if (text.trim()) {
            setBuildLogs((prev) => ({
              ...prev,
              [depId]: text.split("\n").filter((l) => l.trim() !== ""),
            }));
            return;
          }
        }
      }

      const res = await fetch(
        `${baseUrl}/api/frontedge/logs?project=${encodeURIComponent(
          projName
        )}&id=${encodeURIComponent(depId)}`,
        { headers: getAuthHeaders() }
      );
      const data = await res.json();
      let lines: string[] = [];
      if (data.result?.data) {
        lines = (data.result.data as Array<string | { line?: string }>).map((l) =>
          typeof l === "string" ? l : l.line || JSON.stringify(l)
        );
      } else if (Array.isArray(data)) {
        lines = (data as Array<string | { line?: string }>).map((l) =>
          typeof l === "string" ? l : l.line || JSON.stringify(l)
        );
      } else {
        lines = ["No build logs returned for this deployment."];
      }
      setBuildLogs((prev) => ({ ...prev, [depId]: lines }));
    } catch {
      setBuildLogs((prev) => ({
        ...prev,
        [depId]: ["Failed to load deployment build logs."],
      }));
    } finally {
      setLoadingLogs((prev) => ({ ...prev, [depId]: false }));
    }
  };

  const fetchDeployments = async (projName: string, repoFullName?: string) => {
    const baseUrl = getGatewayUrl();
    if (!baseUrl) return;
    const ownerRepo =
      repoFullName || `${status?.github_username || "owner"}/${projName}`;
    const [owner, repo] = ownerRepo.split("/");

    try {
      if (owner && repo) {
        const ghRes = await fetch(
          `${baseUrl}/api/frontedge/gh-runs?owner=${encodeURIComponent(
            owner
          )}&repo=${encodeURIComponent(repo)}`,
          { headers: getAuthHeaders() }
        );
        if (ghRes.ok) {
          const ghData = await ghRes.json();
          if (ghData.workflow_runs?.length > 0) {
            const runs: Deployment[] = (
              ghData.workflow_runs as Array<{
                id: number | string;
                head_sha?: string;
                created_at: string;
                name?: string;
                status?: string;
                conclusion?: string;
              }>
            ).map((r) => ({
              id: String(r.id),
              short_id: r.head_sha ? r.head_sha.substring(0, 7) : String(r.id),
              created_on: r.created_at,
              latest_stage: {
                name: r.name || "Deploy to Cloudflare Pages",
                status:
                  r.status === "completed"
                    ? r.conclusion === "success"
                      ? "success"
                      : "failure"
                    : "building",
              },
            }));
            setDeployments(runs);
            setExpandedBuildId(runs[0].id);
            fetchLogsById(projName, runs[0].id, owner, repo);
            return;
          }
        }
      }

      const res = await fetch(
        `${baseUrl}/api/frontedge/deployments?project=${encodeURIComponent(projName)}`,
        { headers: getAuthHeaders() }
      );
      const data = await res.json();
      const list: Deployment[] = Array.isArray(data.result)
        ? data.result
        : Array.isArray(data)
        ? data
        : [];
      setDeployments(list);
      if (list.length > 0) {
        setExpandedBuildId(list[0].id);
        fetchLogsById(projName, list[0].id);
      }
    } catch {
      setDeployments([]);
    }
  };

  const handleOpenProject = (proj: FrontedgeProject) => {
    setSelectedProject(proj);
    setDeployments([]);
    setScreen("project_detail");
    fetchDeployments(proj.name);
  };

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    const baseUrl = getGatewayUrl();
    if (!baseUrl || !selectedRepo || !projectName.trim()) return;
    setDeploying(true);
    setError("");

    const [repoOwner, repoName] = selectedRepo.full_name.split("/");
    try {
      const res = await fetch(`${baseUrl}/api/frontedge/deploy`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          repo_owner: repoOwner,
          repo_name: repoName,
          project_name: projectName.trim(),
          branch: branch.trim() || "main",
          root_dir: rootDir.trim(),
          build_command: buildCommand.trim() || "npm run build",
          build_dir: buildDir.trim() || "dist",
          env_vars: envVars.filter((v) => v.key.trim() !== ""),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error || data.message || "Failed to deploy project");
        return;
      }

      await fetchProjects(baseUrl);
      invalidateProjects();
      const created: FrontedgeProject = {
        id: projectName.trim(),
        name: projectName.trim(),
        subdomain: `${projectName.trim()}.pages.dev`,
      };
      setSelectedProject(created);
      setScreen("project_detail");
      fetchDeployments(created.name, selectedRepo.full_name);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Network error deploying project");
    } finally {
      setDeploying(false);
    }
  };

  const handleDirectZipDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    const baseUrl = getGatewayUrl();
    if (!baseUrl || !zipFile || !zipProjectName.trim()) return;
    setZipUploading(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("file", zipFile);
      formData.append("project_name", zipProjectName.trim());

      const token =
        localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
      const res = await fetch(`${baseUrl}/api/frontedge/deploy-zip`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || data.message || `HTTP ${res.status}`);
      }
      setZipModalOpen(false);
      setZipFile(null);
      setZipProjectName("");
      setBannerMsg(
        `Deployed directly to ${data.url || `${zipProjectName.trim()}.pages.dev`}`
      );
      await fetchProjects(baseUrl);
      invalidateProjects();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Direct ZIP deploy failed");
    } finally {
      setZipUploading(false);
    }
  };

  const handleRedeploy = async () => {
    const baseUrl = getGatewayUrl();
    if (!baseUrl || !selectedProject) return;
    setRedeploying(true);
    try {
      const ownerRepo = `${status?.github_username || "owner"}/${selectedProject.name}`;
      const [owner, repo] = ownerRepo.split("/");
      const res = await fetch(`${baseUrl}/api/frontedge/redeploy`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          owner,
          repo,
          branch: selectedProject.production_branch || "main",
        }),
      });
      if (!res.ok) {
        const text = await res.text();
        setError(text || "Failed to trigger redeploy");
      } else {
        setBannerMsg("Redeploy dispatched via GitHub Actions.");
        setTimeout(() => fetchDeployments(selectedProject.name), 2500);
      }
    } catch {
      setError("Failed to trigger redeploy.");
    } finally {
      setRedeploying(false);
    }
  };

  const handleSaveSecrets = async () => {
    const baseUrl = getGatewayUrl();
    if (!baseUrl || !selectedProject) return;
    setSavingSecrets(true);
    try {
      const res = await fetch(`${baseUrl}/api/frontedge/env`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          project: selectedProject.name,
          env_vars: modalEnvVars.filter((v) => v.key.trim() !== ""),
        }),
      });
      if (!res.ok) throw new Error("Failed to update env variables");
      setShowSecretModal(false);
      setBannerMsg("Project environment variables updated.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save variables");
    } finally {
      setSavingSecrets(false);
    }
  };

  const handlePasteEnv = (
    e: React.ClipboardEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<EnvVar[]>>
  ) => {
    const pasted = e.clipboardData.getData("text");
    if (!pasted.includes("\n") && !pasted.includes("=")) return;
    e.preventDefault();
    const parsed: EnvVar[] = [];
    for (const line of pasted.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq !== -1) {
        const k = trimmed.slice(0, eq).trim();
        let v = trimmed.slice(eq + 1).trim();
        if (
          (v.startsWith('"') && v.endsWith('"')) ||
          (v.startsWith("'") && v.endsWith("'"))
        ) {
          v = v.slice(1, -1);
        }
        if (k) parsed.push({ key: k, value: v, is_secret: /KEY|SECRET|TOKEN/i.test(k) });
      }
    }
    if (parsed.length > 0) setter(parsed);
  };

  const filteredProjects = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(projectSearch.toLowerCase()) ||
      (p.subdomain || "").toLowerCase().includes(projectSearch.toLowerCase())
  );

  const filteredRepos = repos.filter((r) =>
    r.full_name.toLowerCase().includes(repoSearch.toLowerCase())
  );

  if (loadingStatus) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-[#737373] text-xs font-mono">
        <Loader2 className="animate-spin text-[#B28FF7] mb-3 size-6" />
        Connecting to self-hosted Frontedge...
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {bannerMsg && (
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{bannerMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#222222]">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#737373] mb-1.5">
            <Link
              href="/dashboard"
              className="hover:text-[#F5F5F5] transition-colors flex items-center gap-1"
            >
              <ArrowLeft className="size-3" /> Dashboard
            </Link>
            <span>/</span>
            <span className="text-[#A3A3A3]">Frontedge Deploys</span>
          </div>
          <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F5F5F5] flex items-center gap-2.5">
            <span>Frontedge Deployer</span>
            <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#0A0A0A] text-[#A3A3A3] border border-[#262626]">
              Self-Hosted
            </span>
          </h1>
          <p className="text-xs text-[#A3A3A3] mt-1">
            Deploy via Direct ZIP upload or GitHub PAT workflow to Cloudflare Pages using your backend `.env` credentials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status?.github_configured ? (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-400 inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3" /> GitHub PAT
            </span>
          ) : (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-md border border-[#262626] bg-[#0A0A0A] text-[#737373]">
              GitHub PAT unset
            </span>
          )}
          {status?.cloudflare_configured ? (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-md border border-[#7950EE]/35 bg-[#7950EE]/10 text-[#B28FF7] inline-flex items-center gap-1.5">
              <Globe className="size-3" /> Cloudflare API
            </span>
          ) : (
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-md border border-[#262626] bg-[#0A0A0A] text-[#737373]">
              Cloudflare unset
            </span>
          )}
        </div>
      </div>

      {/* SCREEN 1: PROJECTS LIST */}
      {screen === "dashboard" && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="size-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search Cloudflare Pages projects..."
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#404040]"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZipModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#262626] bg-[#0A0A0A] hover:border-[#404040] text-xs font-medium text-[#D4D4D4] hover:text-[#F5F5F5] transition-colors cursor-pointer"
              >
                <FolderArchive className="size-3.5" />
                <span>Direct ZIP Deploy</span>
              </button>
              <button
                type="button"
                onClick={() => setScreen("new_project")}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#F5F5F5] hover:bg-white text-[#000000] text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Deploy GitHub Repo</span>
              </button>
            </div>
          </div>

          {loadingProjects ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-[#737373] font-mono">
              <Loader2 className="size-4 animate-spin" />
              <span>Fetching projects...</span>
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="rounded-xl border border-[#262626] bg-[#0A0A0A] p-10 text-center space-y-3">
              <Globe className="size-8 text-[#737373] mx-auto" />
              <h2 className="text-sm font-semibold text-[#F5F5F5]">
                No Frontedge projects found
              </h2>
              <p className="text-xs text-[#737373] max-w-md mx-auto">
                Deploy a static `.zip` archive directly or point a GitHub repository from your configured `GITHUB_PAT`.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredProjects.map((proj) => {
                const st = proj.latest_deployment?.latest_stage?.status || "active";
                const url =
                  proj.latest_deployment?.url ||
                  (proj.subdomain ? `https://${proj.subdomain}` : "");
                return (
                  <div
                    key={proj.id || proj.name}
                    onClick={() => handleOpenProject(proj)}
                    className="rounded-xl border border-[#262626] bg-[#000000] hover:border-[#404040] p-5 space-y-4 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#F5F5F5] truncate">
                          {proj.name}
                        </h3>
                        <p className="text-[11px] font-mono text-[#737373] truncate mt-0.5">
                          {proj.subdomain || `${proj.name}.pages.dev`}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono border uppercase ${statusPillClass(
                          st
                        )}`}
                      >
                        {st}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-[#1C1C1C] text-[11px] text-[#737373]">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <GitBranch className="size-3" />
                        {proj.production_branch || "main"}
                      </span>
                      {url && (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-[#A3A3A3] hover:text-[#F5F5F5]"
                        >
                          <span>Visit</span>
                          <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SCREEN 2: CREATE / DEPLOY REPO */}
      {screen === "new_project" && (
        <form
          onSubmit={handleDeploy}
          className="rounded-xl border border-[#262626] bg-[#000000] p-6 space-y-6"
        >
          <div className="flex items-center justify-between pb-4 border-b border-[#1C1C1C]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setScreen("dashboard")}
                className="h-8 px-3 rounded-lg border border-[#262626] bg-[#0A0A0A] text-xs text-[#D4D4D4] hover:text-[#F5F5F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="size-3.5" /> Back
              </button>
              <h2 className="text-base font-semibold text-[#F5F5F5]">
                Import &amp; Deploy GitHub Repository
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-3">
              <div className="text-xs font-medium text-[#D4D4D4]">
                Select Repository ({repos.length})
              </div>
              <input
                type="text"
                placeholder="Filter repositories..."
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#404040]"
              />
              <div className="max-h-72 overflow-y-auto rounded-lg border border-[#222222] divide-y divide-[#1C1C1C]">
                {loadingRepos ? (
                  <div className="p-4 text-xs text-[#737373] font-mono">
                    Loading GitHub repositories...
                  </div>
                ) : filteredRepos.length === 0 ? (
                  <div className="p-4 text-xs text-[#737373]">
                    No repositories returned. Check `GITHUB_PAT` in your backend `.env`.
                  </div>
                ) : (
                  filteredRepos.map((repo) => {
                    const active = selectedRepo?.full_name === repo.full_name;
                    return (
                      <button
                        key={repo.full_name}
                        type="button"
                        onClick={() => {
                          setSelectedRepo(repo);
                          setProjectName(
                            repo.name.toLowerCase().replace(/[^a-z0-9-]/g, "-")
                          );
                        }}
                        className={`w-full px-3.5 py-2.5 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? "bg-[#7950EE]/15 text-[#F5F5F5]"
                            : "bg-[#000000] hover:bg-[#0A0A0A] text-[#A3A3A3]"
                        }`}
                      >
                        <span className="font-mono truncate">{repo.full_name}</span>
                        <span className="text-[10px] text-[#737373] shrink-0 ml-2">
                          {repo.private ? "Private" : "Public"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A3A3A3] mb-1">
                    Project Name
                  </label>
                  <input
                    type="text"
                    required
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="my-app"
                    className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5] focus:outline-none focus:border-[#7950EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A3A3A3] mb-1">Branch</label>
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5] focus:outline-none focus:border-[#7950EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A3A3A3] mb-1">
                    Build Command
                  </label>
                  <input
                    type="text"
                    value={buildCommand}
                    onChange={(e) => setBuildCommand(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5] focus:outline-none focus:border-[#7950EE]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A3A3A3] mb-1">
                    Output Directory
                  </label>
                  <input
                    type="text"
                    value={buildDir}
                    onChange={(e) => setBuildDir(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5] focus:outline-none focus:border-[#7950EE]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#A3A3A3] mb-1">
                  Root Directory (optional)
                </label>
                <input
                  type="text"
                  value={rootDir}
                  onChange={(e) => setRootDir(e.target.value)}
                  placeholder="apps/web"
                  className="w-full h-9 px-3 rounded-lg bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5] focus:outline-none focus:border-[#7950EE]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D4D4D4]">
                    Environment Variables (supports `.env` bulk paste)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEnvVars((p) => [...p, { key: "", value: "", is_secret: false }])
                    }
                    className="text-[11px] text-[#B28FF7] hover:text-white cursor-pointer"
                  >
                    + Add row
                  </button>
                </div>
                {envVars.map((v, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="KEY"
                      value={v.key}
                      onPaste={(e) => handlePasteEnv(e, setEnvVars)}
                      onChange={(e) =>
                        setEnvVars((p) =>
                          p.map((row, idx) =>
                            idx === i ? { ...row, key: e.target.value } : row
                          )
                        )
                      }
                      className="flex-1 h-8 px-2.5 rounded-md bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5]"
                    />
                    <input
                      type="text"
                      placeholder="VALUE"
                      value={v.value}
                      onChange={(e) =>
                        setEnvVars((p) =>
                          p.map((row, idx) =>
                            idx === i ? { ...row, value: e.target.value } : row
                          )
                        )
                      }
                      className="flex-1 h-8 px-2.5 rounded-md bg-[#0A0A0A] border border-[#262626] text-xs font-mono text-[#F5F5F5]"
                    />
                    <button
                      type="button"
                      onClick={() => setEnvVars((p) => p.filter((_, idx) => idx !== i))}
                      className="p-1.5 text-[#737373] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={deploying || !selectedRepo || !projectName.trim()}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-[#7950EE] hover:bg-[#6940DE] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {deploying ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>Deploying...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="size-4" />
                      <span>Deploy Project</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* SCREEN 3: PROJECT DETAIL */}
      {screen === "project_detail" && selectedProject && (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#262626] bg-[#0A0A0A] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setScreen("dashboard")}
                className="h-8 px-3 rounded-lg border border-[#262626] bg-[#000000] text-xs text-[#D4D4D4] hover:text-[#F5F5F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="size-3.5" /> Back
              </button>
              <div>
                <h2 className="text-base font-semibold text-[#F5F5F5]">
                  {selectedProject.name}
                </h2>
                <p className="text-xs font-mono text-[#737373]">
                  {selectedProject.subdomain || `${selectedProject.name}.pages.dev`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`https://${
                  selectedProject.subdomain || `${selectedProject.name}.pages.dev`
                }`}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-3 rounded-lg border border-[#262626] bg-[#000000] text-xs text-[#D4D4D4] hover:text-[#F5F5F5] inline-flex items-center gap-1.5"
              >
                <span>Visit Site</span>
                <ExternalLink className="size-3" />
              </a>
              <button
                type="button"
                onClick={() => setShowSecretModal(true)}
                className="h-8 px-3 rounded-lg border border-[#262626] bg-[#000000] text-xs text-[#D4D4D4] hover:text-[#F5F5F5] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Key className="size-3" />
                <span>Env Vars</span>
              </button>
              <button
                type="button"
                disabled={redeploying}
                onClick={handleRedeploy}
                className="h-8 px-3.5 rounded-lg bg-[#F5F5F5] hover:bg-white text-[#000000] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`size-3 ${redeploying ? "animate-spin" : ""}`} />
                <span>{redeploying ? "Dispatching..." : "Redeploy"}</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#262626] bg-[#000000] divide-y divide-[#1C1C1C]">
            <div className="px-5 py-3 flex items-center justify-between text-xs text-[#737373]">
              <span>Deployments ({deployments.length})</span>
              <button
                type="button"
                onClick={() => fetchDeployments(selectedProject.name)}
                className="text-[#A3A3A3] hover:text-[#F5F5F5] inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="size-3" /> Refresh
              </button>
            </div>

            {deployments.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#737373] font-mono">
                No recent deployments found.
              </div>
            ) : (
              deployments.map((dep) => {
                const expanded = expandedBuildId === dep.id;
                const logs = buildLogs[dep.id] || [];
                const st = dep.latest_stage?.status || "success";
                return (
                  <div key={dep.id} className="p-4 space-y-3">
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedBuildId(expanded ? null : dep.id);
                        if (!expanded && !buildLogs[dep.id]) {
                          fetchLogsById(selectedProject.name, dep.id);
                        }
                      }}
                      className="w-full flex items-center justify-between text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 text-xs">
                        {expanded ? (
                          <ChevronDown className="size-4 text-[#737373]" />
                        ) : (
                          <ChevronRight className="size-4 text-[#737373]" />
                        )}
                        <span className="font-mono text-[#F5F5F5]">
                          {dep.short_id || dep.id}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${statusPillClass(
                            st
                          )}`}
                        >
                          {st}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[#737373]">
                        {timeAgo(dep.created_on)}
                      </span>
                    </button>

                    {expanded && (
                      <div className="rounded-lg border border-[#222222] bg-[#0A0A0A] p-4 font-mono text-[11px] text-[#D4D4D4] space-y-1 max-h-72 overflow-y-auto">
                        {loadingLogs[dep.id] ? (
                          <div className="text-[#737373] flex items-center gap-2">
                            <Loader2 className="size-3.5 animate-spin" />
                            Loading logs...
                          </div>
                        ) : (
                          logs.map((line, i) => <div key={i}>{line}</div>)
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Direct ZIP Upload Modal */}
      {zipModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleDirectZipDeploy}
            className="w-full max-w-md rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                Direct ZIP Deploy (`POST /api/frontedge/deploy-zip`)
              </h3>
              <button
                type="button"
                onClick={() => setZipModalOpen(false)}
                className="text-[#737373] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-[#A3A3A3] mb-1">
                Project Name
              </label>
              <input
                type="text"
                required
                value={zipProjectName}
                onChange={(e) => setZipProjectName(e.target.value)}
                placeholder="my-static-site"
                className="w-full h-9 px-3 rounded-lg bg-[#000000] border border-[#262626] text-xs font-mono text-[#F5F5F5]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A3A3A3] mb-1">
                Static Build Archive (`.zip`)
              </label>
              <input
                type="file"
                accept=".zip"
                required
                onChange={(e) => setZipFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-[#D4D4D4]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setZipModalOpen(false)}
                className="h-9 px-3.5 rounded-lg border border-[#262626] text-xs text-[#D4D4D4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={zipUploading || !zipFile || !zipProjectName.trim()}
                className="h-9 px-4 rounded-lg bg-[#7950EE] hover:bg-[#6940DE] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {zipUploading ? "Uploading..." : "Deploy ZIP"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Env Secrets Modal */}
      {showSecretModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-[#262626] bg-[#111111] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#F5F5F5] flex items-center gap-2">
                <Terminal className="size-4 text-[#B28FF7]" />
                <span>Update Environment Variables</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowSecretModal(false)}
                className="text-[#737373] hover:text-white cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {modalEnvVars.map((v, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="KEY"
                    value={v.key}
                    onPaste={(e) => handlePasteEnv(e, setModalEnvVars)}
                    onChange={(e) =>
                      setModalEnvVars((p) =>
                        p.map((r, idx) => (idx === i ? { ...r, key: e.target.value } : r))
                      )
                    }
                    className="flex-1 h-8 px-2.5 rounded-md bg-[#000000] border border-[#262626] text-xs font-mono text-[#F5F5F5]"
                  />
                  <input
                    type="text"
                    placeholder="VALUE"
                    value={v.value}
                    onChange={(e) =>
                      setModalEnvVars((p) =>
                        p.map((r, idx) =>
                          idx === i ? { ...r, value: e.target.value } : r
                        )
                      )
                    }
                    className="flex-1 h-8 px-2.5 rounded-md bg-[#000000] border border-[#262626] text-xs font-mono text-[#F5F5F5]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setModalEnvVars((p) => p.filter((_, idx) => idx !== i))
                    }
                    className="p-1.5 text-[#737373] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setModalEnvVars((p) => [...p, { key: "", value: "", is_secret: false }])
                }
                className="text-xs text-[#B28FF7] hover:text-white cursor-pointer"
              >
                + Add variable
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSecretModal(false)}
                className="h-9 px-3.5 rounded-lg border border-[#262626] text-xs text-[#D4D4D4] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingSecrets}
                onClick={handleSaveSecrets}
                className="h-9 px-4 rounded-lg bg-[#F5F5F5] hover:bg-white text-[#000000] text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingSecrets ? "Saving..." : "Save Variables"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default FrontedgeConsolePage;
