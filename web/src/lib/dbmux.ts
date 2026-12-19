/**
 * DBMux Client Wrapper (Single-Tenant Self-Hosted ArcOps)
 * Resolves Gateway URL dynamically on each request.
 */

import { DBMuxClient } from "./dbmux-sdk";
import { getGatewayUrl } from "../config";

export const sdk = new DBMuxClient();

export interface DbTableInfo {
  name: string;
  columns: number;
  rows: number;
  size: string;
  realtime: boolean;
}

export interface TableColumnSchema {
  name: string;
  type: string;
  nullable: boolean;
  isPrimary: boolean;
}

function splitSqlStatements(sql: string): string[] {
  const cleanSql = sql
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--.*$/gm, "");

  const rawParts = cleanSql.split(";");
  const result: string[] = [];

  let current = "";
  for (const part of rawParts) {
    current += (current ? ";" : "") + part;
    const singleQuotes = (current.match(/'/g) || []).length;
    if (singleQuotes % 2 === 0 && current.trim().length > 0) {
      const trimmed = current.trim().replace(/^;+/, "").replace(/;+$/, "").trim();
      if (trimmed) result.push(trimmed);
      current = "";
    }
  }

  if (current.trim().length > 0) {
    const trimmed = current.trim().replace(/^;+/, "").replace(/;+$/, "").trim();
    if (trimmed) result.push(trimmed);
  }

  return result;
}

export class DBMuxWrapper {
  private client: DBMuxClient;

  constructor(client = sdk) {
    this.client = client;
  }

  async checkHealth(): Promise<{ status: string }> {
    const url = getGatewayUrl();
    if (!url) return { status: "offline" };
    try {
      const res = await fetch(`${url}/rpc/healthz`, { credentials: "include" });
      if (res.ok) return { status: "online" };
    } catch {}
    return { status: "offline" };
  }

  async executeSQL(
    sql: string,
    providerId = "postgres"
  ): Promise<{ columns: string[]; rows: any[][]; rowCount: number }> {
    const activeProvider = providerId || "postgres";
    const statements = splitSqlStatements(sql);
    if (statements.length === 0) {
      return { columns: [], rows: [], rowCount: 0 };
    }

    let lastResult = { columns: [] as string[], rows: [] as any[][], rowCount: 0 };
    for (const stmt of statements) {
      const trimmed = stmt.trim().toUpperCase();
      const isExec =
        trimmed.startsWith("CREATE") ||
        trimmed.startsWith("INSERT") ||
        trimmed.startsWith("UPDATE") ||
        trimmed.startsWith("DELETE") ||
        trimmed.startsWith("DROP") ||
        trimmed.startsWith("ALTER") ||
        trimmed.startsWith("TRUNCATE");

      if (isExec) {
        const res = await this.client.postgres.exec(activeProvider, stmt);
        lastResult = { columns: [], rows: [], rowCount: Number(res.rows_affected || 0) };
      } else {
        const res = await this.client.postgres.query(activeProvider, stmt);
        const cols: string[] = res.columns || [];
        const rawRows: any[] = res.rows || [];
        const rows = rawRows.map((r: any) => cols.map((c) => r.values?.[c] ?? r[c] ?? ""));
        lastResult = { columns: cols, rows, rowCount: Number(res.rows_returned) || rows.length };
      }
    }
    return lastResult;
  }

  async getTables(): Promise<DbTableInfo[]> {
    const sql = `
      SELECT
        t.table_name AS name,
        COUNT(c.column_name)::int AS columns
      FROM information_schema.tables t
      LEFT JOIN information_schema.columns c ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE t.table_schema = 'public'
      GROUP BY t.table_name;
    `;
    const res = await this.executeSQL(sql);
    if (res.rows && res.rows.length > 0) {
      return res.rows.map((r) => ({
        name: String(r[0]),
        columns: Number(r[1]) || 0,
        rows: 0,
        size: "16 kB",
        realtime: true,
      }));
    }
    return [];
  }

  async getSchemaTables(): Promise<any[]> {
    const sql = `
      SELECT
        t.table_name,
        c.column_name,
        c.data_type,
        (SELECT COUNT(*) > 0 FROM information_schema.table_constraints tc
         JOIN information_schema.constraint_column_usage ccu ON tc.constraint_name = ccu.constraint_name
         WHERE tc.constraint_type = 'PRIMARY KEY' AND ccu.table_name = t.table_name AND ccu.column_name = c.column_name) AS is_pk
      FROM information_schema.tables t
      JOIN information_schema.columns c ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE t.table_schema = 'public'
      ORDER BY t.table_name, c.ordinal_position;
    `;
    const res = await this.executeSQL(sql);
    if (res.rows && res.rows.length > 0) {
      const tableMap: Record<string, any> = {};
      res.rows.forEach((r) => {
        const tableName = String(r[0]);
        const colName = String(r[1]);
        const dataType = String(r[2]);
        const isPk = Boolean(r[3]);

        if (!tableMap[tableName]) {
          tableMap[tableName] = { id: tableName, name: tableName, columns: [] };
        }
        tableMap[tableName].columns.push({ name: colName, type: dataType, isPk });
      });
      return Object.values(tableMap);
    }
    return [];
  }

  async getTelemetryMetrics(): Promise<{ throughput: any[]; latency: any[]; leases: any[] }> {
    try {
      const sql = `SELECT DISTINCT ON (metric_name, time_label) metric_name, time_label, metric_value FROM telemetry_metrics ORDER BY metric_name, time_label, id ASC;`;
      const res = await this.executeSQL(sql);
      if (res?.rows?.length) {
        const throughput: any[] = [];
        const latency: any[] = [];
        const leases: any[] = [];

        res.rows.forEach((r) => {
          const metricName = String(r[0]);
          const label = String(r[1]);
          const val = Number(r[2]);
          if (metricName === "throughput") throughput.push({ time: label, reqs: val });
          if (metricName === "latency") latency.push({ time: label, ms: val });
          if (metricName === "leases") leases.push({ db: label, active: val });
        });

        if (throughput.length > 0 || leases.length > 0) {
          return { throughput, latency, leases };
        }
      }
    } catch {}
    return { throughput: [], latency: [], leases: [] };
  }

  async getBackendConfig(providerId: string): Promise<any> {
    try {
      const res = await this.client.doRequest("/dbmux.v1.Registry/ListProviders", {});
      const providers = res?.providers || [];
      const found = providers.find((p: any) => p.id === providerId || p.category?.toLowerCase()?.includes(providerId));
      return found || { id: providerId, category: providerId, status: "active" };
    } catch {
      return { id: providerId, category: providerId, status: "active" };
    }
  }
}

export const dbmux = new DBMuxWrapper();
