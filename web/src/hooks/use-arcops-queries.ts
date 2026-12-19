"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { dbmux, DbTableInfo } from "@/lib/dbmux";
import { arcauth } from "@/lib/arcauth";
import { getBuckStreamClient } from "@/lib/buckstream";
import { getGatewayUrl } from "@/config";
import { projectsQueryOptions } from "@/hooks/use-prefetch";

const STALE_TIME_MEDIUM = 5 * 60 * 1000;
const STALE_TIME_METRICS = 30 * 1000;

export interface TelemetryData {
  throughput: { time: string; reqs: number }[];
  latency: { time: string; ms: number }[];
  leases: { db: string; active: number }[];
}

export interface ApiKeyItem {
  id: string;
  name: string;
  role: string;
  key_prefix?: string;
  key_display?: string;
  created_at?: string;
}

export interface DatabaseQuotaData {
  pgUsedMb: number;
  activeLeases: number;
  instanceMode: string;
  quotas: {
    name: string;
    used: string;
    total: string;
    pct: number;
    dotColor: string;
  }[];
}

export interface ColumnMeta {
  name: string;
  type: string;
  isNullable: boolean;
  isIdentity: boolean;
  isPk: boolean;
  isUnique: boolean;
}

export interface TableMeta {
  id: string;
  name: string;
  columns: ColumnMeta[];
}

export interface FKRelation {
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
}

export interface FullSchemaData {
  tables: TableMeta[];
  foreignKeys: FKRelation[];
  summaryTables: DbTableInfo[];
}

function formatPgDataType(rawType: string): string {
  const t = rawType.toLowerCase().trim();
  if (t === "character varying" || t.startsWith("varchar")) return "varchar";
  if (t === "double precision") return "float8";
  if (t === "timestamp without time zone") return "timestamp";
  if (t === "timestamp with time zone") return "timestamptz";
  if (t === "integer") return "int4";
  if (t === "bigint") return "int8";
  if (t === "smallint") return "int2";
  if (t === "boolean") return "bool";
  if (t === "user-defined") return "enum";
  return t;
}

export function useTelemetryMetricsQuery() {
  return useQuery<TelemetryData>({
    queryKey: ["telemetry", "metrics"],
    queryFn: async () => {
      if (!getGatewayUrl()) return { throughput: [], latency: [], leases: [] };
      const res = await dbmux.getTelemetryMetrics();
      return res || { throughput: [], latency: [], leases: [] };
    },
    staleTime: STALE_TIME_METRICS,
    refetchInterval: 15000,
    refetchOnWindowFocus: false,
  });
}

export function useDatabaseQuotaQuery() {
  return useQuery<DatabaseQuotaData>({
    queryKey: ["dbmux", "quotas"],
    queryFn: async (): Promise<DatabaseQuotaData> => {
      if (!getGatewayUrl()) {
        return {
          pgUsedMb: 0,
          activeLeases: 0,
          instanceMode: "Self-Hosted",
          quotas: [],
        };
      }

      let pgUsedMb = 0;
      try {
        const res = await dbmux.executeSQL("SELECT pg_database_size(current_database());");
        if (res && res.rows && res.rows.length > 0) {
          const val = Number(res.rows[0][0]);
          if (!isNaN(val) && val > 0) {
            pgUsedMb = +(val / (1024 * 1024)).toFixed(2);
          }
        }
      } catch {}

      let activeLeases = 0;
      try {
        const tel = await dbmux.getTelemetryMetrics();
        if (tel?.leases) {
          activeLeases = tel.leases.reduce(
            (s: number, l: { db: string; active: number }) => s + (l.active ?? 0),
            0
          );
        }
      } catch {}

      return {
        pgUsedMb,
        activeLeases,
        instanceMode: "Self-Hosted",
        quotas: [
          {
            name: "PostgreSQL (Relational + PgVector)",
            used: `${pgUsedMb} MB`,
            total: "Host storage",
            pct: pgUsedMb > 0 ? Math.min(100, Math.max(4, Math.round(pgUsedMb))) : 0,
            dotColor: "bg-[#7950EE]",
          },
          {
            name: "Active Connection Leases",
            used: `${activeLeases}`,
            total: "Direct pool",
            pct: activeLeases > 0 ? Math.min(100, activeLeases * 10) : 0,
            dotColor: "bg-sky-500",
          },
        ],
      };
    },
    staleTime: STALE_TIME_MEDIUM,
    refetchOnWindowFocus: false,
  });
}

export function useFrontedgeProjectsQuery() {
  return useQuery({
    ...projectsQueryOptions,
    select: (data) => data.projects,
  });
}

export function useBuckStreamObjectsQuery() {
  return useQuery<string[]>({
    queryKey: ["buckstream", "objects"],
    queryFn: async () => {
      if (!getGatewayUrl()) return [];
      const client = getBuckStreamClient();
      const res = await client.List();
      return res.objects || [];
    },
    staleTime: STALE_TIME_MEDIUM,
    refetchOnWindowFocus: false,
  });
}

export function useApiKeysQuery() {
  return useQuery<ApiKeyItem[]>({
    queryKey: ["arcauth", "keys"],
    queryFn: async () => {
      if (!getGatewayUrl()) return [];
      const liveKeys = await arcauth.listAPIKeys();
      if (!Array.isArray(liveKeys)) return [];
      return liveKeys.map((k: Partial<ApiKeyItem>) => ({
        id: k.id || "",
        name: k.name || "API Key",
        role: k.role || "sbx",
        key_prefix: k.key_prefix,
        key_display: k.key_display,
        created_at: k.created_at,
      }));
    },
    staleTime: STALE_TIME_MEDIUM,
    refetchOnWindowFocus: false,
  });
}

export function useDatabaseFullSchemaQuery() {
  return useQuery<FullSchemaData>({
    queryKey: ["dbmux", "full-schema"],
    queryFn: async (): Promise<FullSchemaData> => {
      if (!getGatewayUrl()) {
        return { tables: [], foreignKeys: [], summaryTables: [] };
      }

      const colSql = `
        SELECT
          t.table_name,
          c.column_name,
          c.data_type,
          c.is_nullable,
          c.column_default,
          tc.constraint_type
        FROM information_schema.tables t
        JOIN information_schema.columns c ON t.table_name = c.table_name AND t.table_schema = c.table_schema
        LEFT JOIN information_schema.key_column_usage kcu ON t.table_name = kcu.table_name AND c.column_name = kcu.column_name AND t.table_schema = kcu.table_schema
        LEFT JOIN information_schema.table_constraints tc ON kcu.constraint_name = tc.constraint_name AND t.table_schema = tc.table_schema
        WHERE t.table_schema = 'public' AND t.table_type = 'BASE TABLE'
        ORDER BY t.table_name, c.ordinal_position;
      `;

      const fkSql = `
        SELECT
          kcu.table_name AS from_table,
          kcu.column_name AS from_column,
          ccu.table_name AS to_table,
          ccu.column_name AS to_column
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
        JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
        WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public';
      `;

      const [colRes, fkRes] = await Promise.all([
        dbmux.executeSQL(colSql),
        dbmux.executeSQL(fkSql).catch(() => ({ rows: [] })),
      ]);

      const tableMap: Record<string, TableMeta> = {};
      if (colRes && colRes.rows) {
        colRes.rows.forEach((row) => {
          const tableName = String(row[0]);
          const colName = String(row[1]);
          const dataType = formatPgDataType(String(row[2]));
          const isNullable = String(row[3]) === "YES";
          const colDefault = String(row[4] || "");
          const constraintType = String(row[5] || "");

          if (!tableMap[tableName]) {
            tableMap[tableName] = { id: tableName, name: tableName, columns: [] };
          }

          const existingCol = tableMap[tableName].columns.find((c) => c.name === colName);
          if (!existingCol) {
            tableMap[tableName].columns.push({
              name: colName,
              type: dataType,
              isNullable,
              isIdentity: colDefault.includes("nextval") || colDefault.includes("identity"),
              isPk: constraintType === "PRIMARY KEY",
              isUnique: constraintType === "UNIQUE",
            });
          } else {
            if (constraintType === "PRIMARY KEY") existingCol.isPk = true;
            if (constraintType === "UNIQUE") existingCol.isUnique = true;
          }
        });
      }

      const tablesList = Object.values(tableMap);
      const foreignKeys: FKRelation[] = (fkRes?.rows || []).map((r) => ({
        fromTable: String(r[0]),
        fromColumn: String(r[1]),
        toTable: String(r[2]),
        toColumn: String(r[3]),
      }));

      const summaryTables: DbTableInfo[] = tablesList.map((t) => ({
        name: t.name,
        columns: t.columns.length,
        rows: 0,
        size: "16 kB",
        realtime: true,
      }));

      return {
        tables: tablesList,
        foreignKeys,
        summaryTables,
      };
    },
    staleTime: STALE_TIME_MEDIUM,
    refetchOnWindowFocus: false,
  });
}

export function useDatabaseSchemaQuery() {
  const fullSchema = useDatabaseFullSchemaQuery();
  return {
    ...fullSchema,
    data: fullSchema.data?.summaryTables || [],
  };
}

export function useInvalidateArcOps() {
  const queryClient = useQueryClient();
  return {
    invalidateTelemetry: () => queryClient.invalidateQueries({ queryKey: ["telemetry", "metrics"] }),
    invalidateDatabaseQuota: () => queryClient.invalidateQueries({ queryKey: ["dbmux", "quotas"] }),
    invalidateProjects: () => queryClient.invalidateQueries({ queryKey: ["projects"] }),
    invalidateObjects: () => queryClient.invalidateQueries({ queryKey: ["buckstream", "objects"] }),
    invalidateKeys: () => queryClient.invalidateQueries({ queryKey: ["arcauth", "keys"] }),
    invalidateSchema: () => queryClient.invalidateQueries({ queryKey: ["dbmux", "full-schema"] }),
  };
}
