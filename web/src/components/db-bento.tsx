"use client";
import React, { useState, useEffect, useMemo } from "react";
import {
  Database,
  Server,
  Layers,
  Cpu,
  Boxes,
  CheckCircle2,
  Settings2,
  Download,
  Terminal,
  ShieldCheck,
  X,
  LogIn,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { dbmux } from "@/lib/dbmux";
import { useDatabaseQuotaQuery, useInvalidateArcOps } from "@/hooks/use-arcops-queries";

export type StatusType = "active" | "configure";

export interface DatabaseConfig {
  id: string;
  name: string;
  category: string;
  iconName: "postgres" | "redis" | "mysql" | "mongo" | "vector";
  status: StatusType;
  endpoint: string;
  quotaUsedMb: number;
}

const DEFAULT_DATABASES: DatabaseConfig[] = [
  {
    id: "postgres",
    name: "PostgreSQL",
    category: "Relational + PgVector",
    iconName: "postgres",
    status: "active",
    endpoint: "ConnectRPC /rpc/dbmux.v1.Postgres/*",
    quotaUsedMb: 0,
  },
  {
    id: "redis",
    name: "Redis / Valkey",
    category: "In-Memory Cache & KV",
    iconName: "redis",
    status: "active",
    endpoint: "ConnectRPC /rpc/dbmux.v1.KV/*",
    quotaUsedMb: 0,
  },
  {
    id: "mysql",
    name: "MySQL",
    category: "Relational DB",
    iconName: "mysql",
    status: "configure",
    endpoint: "ConnectRPC /rpc/dbmux.v1.MySQL/*",
    quotaUsedMb: 0,
  },
  {
    id: "mongodb",
    name: "MongoDB",
    category: "Document Store",
    iconName: "mongo",
    status: "configure",
    endpoint: "ConnectRPC /rpc/dbmux.v1.Mongo/*",
    quotaUsedMb: 0,
  },
  {
    id: "vector",
    name: "Vector DB",
    category: "Embeddings & Cosine Search",
    iconName: "vector",
    status: "active",
    endpoint: "ConnectRPC /rpc/dbmux.v1.Vector/*",
    quotaUsedMb: 0,
  },
];

const downloadFile = (filename: string, content: string, type = "text/plain") => {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export function DbBento({ className }: { className?: string }) {
  const [user, setUser] = useState<{ email?: string } | null>(null);
  const { data: quotaData, refetch: refetchQuota } = useDatabaseQuotaQuery();
  const { invalidateSchema } = useInvalidateArcOps();
  const [activeDb, setActiveDb] = useState<DatabaseConfig | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [sqlScriptInput, setSqlScriptInput] = useState("");
  const [isExecutingSql, setIsExecutingSql] = useState(false);
  const [sqlMessage, setSqlMessage] = useState<string | null>(null);
  const [showSqlEditorModal, setShowSqlEditorModal] = useState(false);

  useEffect(() => {
    const checkUser = () => {
      try {
        const storedUser =
          localStorage.getItem("arcauth_user") || localStorage.getItem("authx_user");
        const token =
          localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
        if (storedUser && token) {
          setUser(JSON.parse(storedUser));
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      }
    };

    checkUser();
    window.addEventListener("arcauth_login_success", checkUser);
    window.addEventListener("authx_login_success", checkUser);
    return () => {
      window.removeEventListener("arcauth_login_success", checkUser);
      window.removeEventListener("authx_login_success", checkUser);
    };
  }, []);

  const databases = useMemo(
    () =>
      DEFAULT_DATABASES.map((d) =>
        d.id === "postgres" ? { ...d, quotaUsedMb: quotaData?.pgUsedMb ?? 0 } : d
      ),
    [quotaData]
  );

  const handleCardClick = (db: DatabaseConfig) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setActiveDb(db);
  };

  const handleDownloadSchema = async (db: DatabaseConfig) => {
    const backendConfig = await dbmux.getBackendConfig(db.id);

    if (db.id === "postgres") {
      try {
        const colSql = `
          SELECT table_name, column_name, data_type, is_nullable
          FROM information_schema.columns
          WHERE table_schema = 'public'
          ORDER BY table_name, ordinal_position;
        `;
        const res = await dbmux.executeSQL(colSql);
        if (res && res.rows && res.rows.length > 0) {
          const tableMap: Record<string, string[]> = {};
          res.rows.forEach((row) => {
            const tbl = String(row[0]);
            const col = String(row[1]);
            const dtype = String(row[2]).toUpperCase();
            const nullStr = String(row[3]) === "NO" ? " NOT NULL" : "";
            if (!tableMap[tbl]) tableMap[tbl] = [];
            tableMap[tbl].push(`  "${col}" ${dtype}${nullStr}`);
          });

          const liveDdl = Object.entries(tableMap)
            .map(
              ([tbl, cols]) =>
                `-- Live Backend Table DDL: ${tbl}\nCREATE TABLE IF NOT EXISTS "${tbl}" (\n${cols.join(",\n")}\n);`
            )
            .join("\n\n");

          const fullPgSql = `-- ArcOps PostgreSQL Live Schema\n-- Generated at: ${new Date().toISOString()}\n\n${liveDdl}`;
          downloadFile("arcops_pg_live_schema.sql", fullPgSql, "application/sql");
          return;
        }
      } catch {}
    }

    const defaultConfig = JSON.stringify(
      backendConfig || { provider: db.id, endpoint: db.endpoint },
      null,
      2
    );
    downloadFile(`arcops_${db.id}_config.json`, defaultConfig, "application/json");
  };

  const handleExecuteSqlScript = async () => {
    if (!sqlScriptInput.trim()) return;
    setIsExecutingSql(true);
    setSqlMessage(null);
    try {
      const res = await dbmux.executeSQL(sqlScriptInput);
      setSqlMessage(
        `Executed successfully. Rows affected or returned: ${res?.rowCount || res?.rows?.length || 0}`
      );
      setSqlScriptInput("");
      invalidateSchema();
      refetchQuota();
    } catch (err: unknown) {
      setSqlMessage(
        `SQL execution failed: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    } finally {
      setIsExecutingSql(false);
    }
  };

  const renderDbIcon = (type: DatabaseConfig["iconName"]) => {
    switch (type) {
      case "postgres":
        return <Database className="size-4 text-[#D4D4D4] shrink-0" />;
      case "redis":
        return <Cpu className="size-4 text-[#D4D4D4] shrink-0" />;
      case "mysql":
        return <Server className="size-4 text-[#D4D4D4] shrink-0" />;
      case "mongo":
        return <Boxes className="size-4 text-[#D4D4D4] shrink-0" />;
      case "vector":
        return <Layers className="size-4 text-[#D4D4D4] shrink-0" />;
    }
  };

  return (
    <div
      className={cn(
        "w-full h-full p-5 flex flex-col justify-start gap-4 overflow-hidden relative",
        className
      )}
    >
      <div className="flex items-center justify-between pb-3 border-b border-[#1C1C1C] relative z-10">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-[#0A0A0A] border border-[#262626]">
            <Database className="size-4 text-[#D4D4D4]" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#F5F5F5] font-sans">
              DBMux Engines
            </h2>
            <p className="text-xs text-[#737373] font-sans">
              {user ? `Admin: ${user.email}` : "Authentication Required"}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 flex-1 justify-center relative z-10">
        {databases.map((db) => {
          const isActive = user && db.status === "active";

          return (
            <div
              key={db.id}
              className="flex flex-col gap-2 p-3.5 rounded-xl bg-[#0A0A0A] border border-[#222222] hover:border-[#3A3A3A] transition-colors group"
            >
              <div className="flex items-center justify-between min-w-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 rounded-lg bg-[#000000] border border-[#262626] shrink-0">
                    {renderDbIcon(db.iconName)}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-medium text-[#F5F5F5] font-sans truncate">
                      {db.name}
                    </span>
                    <span className="text-xs text-[#737373] font-sans truncate">
                      {db.category}
                      {db.id === "postgres" && db.quotaUsedMb > 0
                        ? ` · ${db.quotaUsedMb} MB`
                        : ""}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => handleCardClick(db)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0",
                    isActive
                      ? "bg-[#000000] text-emerald-400 border-[#262626] hover:border-[#404040]"
                      : "bg-[#000000] text-[#D4D4D4] border-[#262626] hover:border-[#404040]"
                  )}
                >
                  {isActive ? (
                    <CheckCircle2 className="size-3.5 shrink-0" />
                  ) : (
                    <Settings2 className="size-3.5 shrink-0" />
                  )}
                  <span>{isActive ? "Active" : "Inspect"}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {showAuthModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-md bg-[#0A0A0A] border border-[#262626] rounded-xl p-6 sm:p-7 flex flex-col gap-5 text-center relative font-sans">
            <button
              onClick={() => setShowAuthModal(false)}
              className="absolute top-4 right-4 p-1.5 text-[#737373] hover:text-[#F5F5F5] rounded-lg hover:bg-[#161616] transition-colors cursor-pointer"
            >
              <X className="size-5" />
            </button>

            <div className="mx-auto p-3.5 rounded-lg bg-[#000000] border border-[#262626] text-[#D4D4D4]">
              <AlertCircle className="size-7" />
            </div>

            <div>
              <h3 className="text-lg font-semibold text-[#F5F5F5] font-sans">
                Admin Sign In Required
              </h3>
              <p className="text-xs sm:text-sm text-[#A3A3A3] font-sans mt-1">
                Sign in with an authorized admin email to inspect database clusters and execute SQL migrations.
              </p>
            </div>

            <button
              onClick={() => {
                setShowAuthModal(false);
                window.location.href = "/login";
              }}
              className="w-full h-10 bg-[#F5F5F5] hover:bg-white text-[#000000] font-sans font-medium rounded-lg text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="size-4" />
              <span>Go to Sign In</span>
            </button>
          </div>
        </div>
      )}

      {activeDb && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-xl bg-[#0A0A0A] border border-[#262626] rounded-xl p-6 sm:p-7 flex flex-col gap-5 relative font-sans">
            <button
              onClick={() => setActiveDb(null)}
              className="absolute top-4 right-4 p-1.5 text-[#737373] hover:text-[#F5F5F5] rounded-lg hover:bg-[#161616] transition-colors cursor-pointer"
            >
              <X className="size-5" />
            </button>

            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-lg bg-[#000000] border border-[#262626] text-[#D4D4D4]">
                {renderDbIcon(activeDb.iconName)}
              </div>
              <div>
                <h3 className="text-lg font-semibold text-[#F5F5F5] font-sans">
                  {activeDb.name} Configuration
                </h3>
                <p className="text-xs font-sans text-[#A3A3A3] font-medium">
                  {activeDb.category}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h4 className="text-xs font-medium text-[#A3A3A3] font-sans">
                ConnectRPC Route
              </h4>
              <div className="p-3.5 rounded-lg bg-[#000000] border border-[#222222] font-mono text-xs text-emerald-400 flex items-center justify-between">
                <span className="truncate">{activeDb.endpoint}</span>
                <ShieldCheck className="size-4 text-emerald-400 shrink-0 ml-2" />
              </div>

              <div className="grid grid-cols-2 gap-3 mt-1">
                <button
                  onClick={() => handleDownloadSchema(activeDb)}
                  className="h-10 flex items-center justify-center gap-2 px-4 bg-[#000000] hover:bg-[#141414] text-[#F5F5F5] border border-[#262626] hover:border-[#404040] rounded-lg text-xs sm:text-sm font-medium font-sans transition-colors cursor-pointer"
                >
                  <Download className="size-4" />
                  <span>Download Schema</span>
                </button>

                {activeDb.id === "postgres" && (
                  <button
                    onClick={() => setShowSqlEditorModal(true)}
                    className="h-10 flex items-center justify-center gap-2 px-4 bg-[#000000] hover:bg-[#141414] text-[#F5F5F5] border border-[#262626] hover:border-[#404040] rounded-lg text-xs sm:text-sm font-medium font-sans transition-colors cursor-pointer"
                  >
                    <Terminal className="size-4" />
                    <span>Run SQL Script</span>
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-[#737373] border-t border-[#1C1C1C] pt-4 leading-relaxed">
              Backing database DSNs (`POSTGRES_DSN`, `REDIS_ADDR`, `MYSQL_DSN`, `MONGO_URI`) are managed directly in your self-hosted `dbmux` container environment.
            </p>
          </div>
        </div>
      )}

      {showSqlEditorModal && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-2xl bg-[#0A0A0A] border border-[#262626] rounded-xl p-6 sm:p-7 flex flex-col gap-5 relative font-sans">
            <button
              onClick={() => setShowSqlEditorModal(false)}
              className="absolute top-4 right-4 p-1.5 text-zinc-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="size-5" />
            </button>

            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-lg bg-[#000000] border border-[#262626] text-[#B28FF7]">
                <Terminal className="size-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[#F5F5F5] font-sans">
                  Execute SQL Migration Script
                </h3>
                <p className="text-xs text-[#A3A3A3] font-sans mt-0.5">
                  Runs directly on PostgreSQL via DBMux ConnectRPC
                </p>
              </div>
            </div>

            <textarea
              rows={8}
              value={sqlScriptInput}
              onChange={(e) => setSqlScriptInput(e.target.value)}
              placeholder="Paste SQL statements (e.g. CREATE TABLE my_table (id SERIAL PRIMARY KEY, name TEXT);)"
              className="w-full p-4 bg-[#000000] border border-[#262626] rounded-xl text-xs sm:text-sm font-mono text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#7950EE] transition-all"
            />

            {sqlMessage && (
              <div className="p-3.5 rounded-xl bg-[#000000] border border-[#262626] text-xs sm:text-sm font-mono text-[#F5F5F5]">
                {sqlMessage}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2 border-t border-[#1C1C1C]">
              <button
                onClick={() => setShowSqlEditorModal(false)}
                className="h-10 px-5 bg-[#000000] border border-[#262626] hover:border-[#404040] text-[#D4D4D4] hover:text-[#F5F5F5] rounded-lg text-xs sm:text-sm font-medium transition-all cursor-pointer"
              >
                Close
              </button>
              <button
                onClick={handleExecuteSqlScript}
                disabled={isExecutingSql || !sqlScriptInput.trim()}
                className="h-10 px-6 bg-[#7950EE] hover:bg-[#6940DE] disabled:opacity-50 text-white rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer flex items-center gap-2"
              >
                {isExecutingSql ? (
                  <>
                    <RefreshCw className="size-4 animate-spin text-white" />
                    <span>Executing...</span>
                  </>
                ) : (
                  <span>Execute Script</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
