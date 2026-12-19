"use client";
import { useEffect } from "react";
import { useQueryClient, queryOptions } from "@tanstack/react-query";
import { getGatewayUrl } from "../config";

const getAuthHeaders = (): Record<string, string> => {
  if (typeof window === "undefined") return { "Content-Type": "application/json" };
  const token =
    localStorage.getItem("arcauth_token") ||
    localStorage.getItem("authx_token") ||
    "";
  const clean = token.replace(/^Bearer\s+/i, "").trim();
  return {
    "Content-Type": "application/json",
    ...(clean ? { Authorization: `Bearer ${clean}` } : {}),
  };
};

export interface FrontedgeProject {
  id: string;
  name: string;
  subdomain: string;
  domains?: string[];
  created_on?: string;
  production_branch?: string;
  repo?: string;
  latest_deployment?: {
    id: string;
    url?: string;
    created_on?: string;
    latest_stage?: {
      name?: string;
      status?: string;
    };
  };
}

export interface ProjectsQueryData {
  projects: FrontedgeProject[];
  github_connected?: boolean;
  cloudflare_configured?: boolean;
  github_username?: string;
}

export const projectsQueryOptions = queryOptions<ProjectsQueryData>({
  queryKey: ["projects"],
  queryFn: async () => {
    const baseUrl = getGatewayUrl();
    if (!baseUrl) {
      return { projects: [], github_connected: false, cloudflare_configured: false };
    }
    const res = await fetch(`${baseUrl}/api/frontedge/projects`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch projects (${res.status})`);
    }
    const data = await res.json();
    const list: FrontedgeProject[] = Array.isArray(data.result)
      ? data.result
      : Array.isArray(data.projects)
      ? data.projects
      : Array.isArray(data)
      ? data
      : [];
    return {
      projects: list,
      github_connected:
        typeof data.github_connected === "boolean"
          ? data.github_connected
          : undefined,
    };
  },
  staleTime: 5 * 60 * 1000,
  refetchOnWindowFocus: false,
  retry: 1,
});

export function usePrefetchConsoleData(enabled = false) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    const projectsTimer = setTimeout(() => {
      queryClient.prefetchQuery(projectsQueryOptions);
    }, 1000);
    return () => clearTimeout(projectsTimer);
  }, [queryClient, enabled]);
}
