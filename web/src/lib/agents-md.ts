import { getGatewayUrl } from "@/config";

export function buildAgentsMd(options?: {
  apiKey?: string | null;
  role?: "sbx" | "anon" | "admin";
  gatewayUrl?: string;
}): string {
  const gateway = (
    options?.gatewayUrl ||
    getGatewayUrl() ||
    "<YOUR_ARCOPS_GATEWAY_URL>"
  ).replace(/\/+$/, "");
  const role = options?.role ?? "sbx";
  const key =
    options?.apiKey?.trim() ||
    (role === "sbx"
      ? "sbx_your_workspace_key"
      : role === "admin"
        ? "admin_your_workspace_key"
        : "anon_your_workspace_key");

  const headerName =
    role === "sbx"
      ? "X-Sandbox-Key"
      : role === "admin"
        ? "X-Admin-Key"
        : "X-Anon-Key";

  const scopeSummary =
    role === "sbx"
      ? `- **\`sbx_...\` (Sandbox key):** Isolated workspace DB, file storage, auth & OTPs, Checkout API, direct deploys (\`POST /api/frontedge/deploy-zip\`), and GitHub repo deployment (\`GET /api/frontedge/repos\`, \`POST /api/frontedge/deploy\`).`
      : role === "admin"
        ? `- **\`admin_...\` (Admin key):** Full server-side access across DBMux, BuckStream (read/write/delete), ArcAuth, Checkout API, and Frontedge project deployments.`
        : `- **\`anon_...\` (Public client key):** Client-safe access for browser and mobile apps (DBMux queries, BuckStream upload/download/list, OAuth, Email & Mobile OTPs, and Checkout API).`;

  const frontedgeSection =
    role === "sbx"
      ? `
---

## 3. Production Deploys (Frontedge)

Deploy a built static frontend bundle or deploy a GitHub repository configured on your self-hosted ArcOps Gateway.

\`\`\`bash
curl -X POST ${gateway}/api/frontedge/deploy-zip \\
  -H "X-Sandbox-Key: ${key}" \\
  -F "file=@dist.zip" \\
  -F "project_name=my-app"
\`\`\`

| Operation | Method & Endpoint | Payload |
| :--- | :--- | :--- |
| Direct deploy to edge | \`POST /api/frontedge/deploy-zip\` | Multipart \`file=@dist.zip\`, \`project_name\` |
| List GitHub repos | \`GET /api/frontedge/repos\` | *(None)* |
| Deploy GitHub repo | \`POST /api/frontedge/deploy\` | \`{"repo_owner":"...","repo_name":"...","project_name":"..."}\` |
| List projects | \`GET /api/frontedge/projects\` | *(None)* |
| Trigger redeploy | \`POST /api/frontedge/redeploy\` | \`{"owner":"...","repo":"...","branch":"main"}\` |
| List deployments | \`GET /api/frontedge/deployments?project=...\` | *(None)* |`
      : role === "admin"
        ? `
---

## 3. Production Deploys (Frontedge)

| Operation | Method & Endpoint | Payload |
| :--- | :--- | :--- |
| Direct deploy to edge | \`POST /api/frontedge/deploy-zip\` | Multipart \`file=@dist.zip\`, \`project_name\` |
| List GitHub repos | \`GET /api/frontedge/repos\` | *(None)* |
| Deploy GitHub repo | \`POST /api/frontedge/deploy\` | \`{"repo_owner":"...","repo_name":"...","project_name":"..."}\` |
| List projects | \`GET /api/frontedge/projects\` | *(None)* |
| Trigger redeploy | \`POST /api/frontedge/redeploy\` | \`{"owner":"...","repo":"...","branch":"main"}\` |
| List deployments | \`GET /api/frontedge/deployments?project=...\` | *(None)* |`
        : "";

  const storageDeleteRow =
    role === "sbx" || role === "admin"
      ? `\n| Delete file | \`DELETE /api/storage/api/delete?key=uploads/avatar.png\` | *(None)* |`
      : "";

  const sectionNumDb = role === "anon" ? 3 : 4;
  const sectionNumStorage = role === "anon" ? 4 : 5;
  const sectionNumAuth = role === "anon" ? 5 : 6;

  return `# ArcOps Self-Hosted: Agent & Developer Specification (AGENTS.md)

Use this specification when building and deploying applications on your self-hosted ArcOps Gateway with your **${role}** key.

---

## 1. Instance Credentials & Headers

- **Gateway Base URL:** \`${gateway}\`
- **ConnectRPC Base Path:** \`${gateway}/rpc/dbmux.v1.<Service>/<Method>\`
- **Active Key Scope:** \`${role}\`

\`\`\`http
Content-Type: application/json
${headerName}: ${key}
Authorization: Bearer <END_USER_JWT_IF_LOGGED_IN>
\`\`\`

### Allowed Capabilities
${scopeSummary}

---

## 2. Quick SDK Initialization

### TypeScript / JavaScript (\`arcops\`)
\`\`\`bash
npm install arcops
\`\`\`

\`\`\`ts
import { createClient } from "arcops";

export const arcops = createClient({
  gatewayUrl: "${gateway}",
  apiKey: "${key}",
});
\`\`\`

### Python (\`arcops\`)
\`\`\`bash
pip install arcops
\`\`\`

\`\`\`python
from arcops import ArcOpsClient

arcops = ArcOpsClient(
    gateway_url="${gateway}",
    api_key="${key}",
)
\`\`\`

### Go (\`github.com/arcops/sdk-go\`)
\`\`\`bash
go get github.com/arcops/sdk-go
\`\`\`

\`\`\`go
import "github.com/arcops/sdk-go"

client := arcops.NewClient(arcops.Config{
    GatewayURL: "${gateway}",
    APIKey:     "${key}",
})
\`\`\`${frontedgeSection}

---

## ${sectionNumDb}. Database Engines (DBMux: \`/rpc/dbmux.v1.*\`)

| Operation | ConnectRPC Path | Raw JSON Payload |
| :--- | :--- | :--- |
| Postgres query | \`POST /rpc/dbmux.v1.Postgres/Query\` | \`{"provider_id":"postgres","query":"SELECT * FROM users WHERE active = $1","params":["true"]}\` |
| Postgres exec | \`POST /rpc/dbmux.v1.Postgres/Exec\` | \`{"provider_id":"postgres","query":"UPDATE users SET active = $1","params":["false"]}\` |
| MySQL query | \`POST /rpc/dbmux.v1.MySQL/Query\` | \`{"provider_id":"mysql","query":"SELECT * FROM orders WHERE status = ?","params":["paid"]}\` |
| SQLite query | \`POST /rpc/dbmux.v1.SQLite/Query\` | \`{"provider_id":"sqlite","query":"SELECT * FROM cache WHERE key = ?","params":["k1"]}\` |
| MongoDB find | \`POST /rpc/dbmux.v1.Mongo/DocFind\` | \`{"db_name":"app_db","collection":"logs","filter_json":"{\\"level\\":\\"error\\"}"}\` |
| Redis / KV set | \`POST /rpc/dbmux.v1.KV/Set\` | \`{"key":"theme","value":"dark","ttl_seconds":3600}\` |
| Redis / KV get | \`POST /rpc/dbmux.v1.KV/Get\` | \`{"key":"theme"}\` |
| Vector search | \`POST /rpc/dbmux.v1.Vector/VectorSearch\` | \`{"collection":"docs","vector":[0.1,0.2],"limit":5}\` |
| Queue enqueue | \`POST /rpc/dbmux.v1.Queue/Enqueue\` | \`{"queue_name":"jobs","payload":"{}"}\` |
| PubSub publish | \`POST /rpc/dbmux.v1.PubSub/Publish\` | \`{"topic":"events","payload":"{}"}\` |

---

## ${sectionNumStorage}. Private Media & File Storage (BuckStream: \`/api/storage/*\`)

- Files \`<= 5 MB\`: uploaded via broker stream (\`POST /api/storage/api/upload/proxy?key=...\`).
- Files \`> 5 MB\`: receive a 15-minute presigned PUT URL via \`POST /api/storage/api/upload-intent\`.

| Operation | Method & Endpoint | Payload |
| :--- | :--- | :--- |
| Upload intent | \`POST /api/storage/api/upload-intent\` | \`{"filename":"avatar.png","size":1024}\` |
| Direct stream upload | \`POST /api/storage/api/upload/proxy?key=uploads/avatar.png\` | Raw binary body |
| Download / signed URL | \`GET /api/storage/api/download/{key}\` | *(None)* |
| List files | \`GET /api/storage/api/list?prefix=uploads/\` | *(None)* |${storageDeleteRow}

---

## ${sectionNumAuth}. Auth, OTPs & Checkout API (ArcAuth: \`/api/auth/*\`)

| Operation | Method & Endpoint | Payload |
| :--- | :--- | :--- |
| Send Email / Mobile OTP | \`POST /api/auth/otp/send\` | \`{"target":"user@example.com","type":"email"}\` |
| Verify OTP | \`POST /api/auth/authenticate\` | \`{"method":"otp","target":"user@example.com","code":"123456"}\` |
| Send Magic Link | \`POST /api/auth/magic-link/send\` | \`{"email":"user@example.com"}\` |
| OAuth Login | \`GET /api/auth/oauth/{google|github}\` | Browser redirect |
| Current User | \`GET /api/auth/me\` | \`Authorization: Bearer <JWT>\` |
| Create Checkout Session | \`POST /api/v1/payments/checkout\` | \`{"amount":1900,"currency":"INR","provider":"razorpay"}\` |
| Verify Checkout Payment | \`POST /api/v1/payments/verify\` | Provider payment verification payload |
`;
}
