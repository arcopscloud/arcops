# 🚀 ArcOps 1.0 - Complete Ecosystem Skills & Deployment Guide

ArcOps is an open-source cloud infrastructure engine and control plane designed to unify **Authentication, Multi-Database Proxies, Object Storage, Static Deployments, and API Gateway Routing** into a light-footprint microservices architecture.

---

## 🏗️ ArcOps Architecture & Numerical Port Matrix

ArcOps is composed of 5 decoupled Go microservices and a modern React/Vite dashboard, organized in a strict numerical port order:

| Microservice | Port | Internal / External Role |
| :--- | :--- | :--- |
| **ArcOps Gateway** | **`:8000`** | Central Reverse Proxy, Rate Limiting & Auth Verification |
| **ArcAuth** | **`:8081`** | Single-User & Multi-Tenant Passwordless Auth, OAuth & JWT Engine |
| **DBMux** | **`:8082`** | Multi-Database Proxy (Postgres, MySQL, SQLite, Mongo, Redis, Vector) |
| **BuckStream** | **`:8083`** | S3-Compatible Object Storage Broker & Static Site Engine |
| **Frontedge** | **`:8084`** | Cloudflare Pages & GitHub Micro-Frontend Deployer |
| **ArcOps Web** | **`:3000`** | Vite + React Dashboard (Served via Nginx on `:80` mapped to `:3000`) |

```mermaid
graph TD
    Client[Web Browser / API Client] -->|Port 3000 / 8000| Gateway[ArcOps Gateway :8000]
    
    Gateway -->|Auth Routes| ArcAuth[ArcAuth Service :8081]
    Gateway -->|Database & Cache| DBMux[DBMux Data Engine :8082]
    Gateway -->|S3 / Storage| BuckStream[BuckStream Storage :8083]
    Gateway -->|Deployments| Frontedge[Frontedge Deployer :8084]
    
    ArcAuth --> DBMux
    DBMux --> Postgres[(PostgreSQL + pgvector :5432)]
    DBMux --> Redis[(Redis / Valkey :6379)]
    BuckStream --> LocalStorage[(Storage Volume / S3)]
```

---

## 🐳 Complete Docker Compose Guide (`docker-compose.yml`)

Save the following file as `docker-compose.yml` in your deployment root:

```yaml
version: '3.8'

services:

  # ---------------------------------------------------------------------------
  # 1. PostgreSQL Database + pgvector Extension
  # ---------------------------------------------------------------------------
  postgres:
    image: pgvector/pgvector:pg17
    container_name: arcops-postgres
    ports:
      - "5432:5432"
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-arcops}
      POSTGRES_USER: ${POSTGRES_USER:-postgres}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-postgrespassword}
    command: postgres -c max_connections=50 -c shared_buffers=64MB
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-postgres}"]
      interval: 3s
      timeout: 5s
      retries: 10
      start_period: 5s
    restart: always

  # ---------------------------------------------------------------------------
  # 2. Redis / Valkey Cache & PubSub Engine
  # ---------------------------------------------------------------------------
  redis:
    image: valkey/valkey:latest
    container_name: arcops-redis
    ports:
      - "6379:6379"
    command: valkey-server --maxmemory 32mb --maxmemory-policy allkeys-lru
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "valkey-cli", "ping"]
      interval: 3s
      timeout: 3s
      retries: 5
    restart: always

  # ---------------------------------------------------------------------------
  # 2b. MongoDB NoSQL Document Database (Optional — Enable when NoSQL features are required)
  # ---------------------------------------------------------------------------
  mongo:
    image: mongo:latest
    container_name: arcops-mongo
    ports:
      - "27017:27017"
    environment:
      MONGO_INITDB_ROOT_USERNAME: ${MONGO_USER:-admin}
      MONGO_INITDB_ROOT_PASSWORD: ${MONGO_PASSWORD:-mongopassword}
    volumes:
      - mongo_data:/data/db
    restart: always

  # ---------------------------------------------------------------------------
  # 3. ArcAuth Identity & OAuth Engine (Port 8081)
  # ---------------------------------------------------------------------------
  arcauth:
    image: ghcr.io/parthtiw710/arcops-arcauth:latest
    container_name: arcops-arcauth
    ports:
      - "8081:8081"
    environment:
      - PORT=8081
      - DBMUX_URL=http://dbmux:8082
      - ADMIN_EMAILS=${ADMIN_EMAILS}
      - JWT_SECRET=${JWT_SECRET:-super_secret_jwt_key_change_me_in_production}
      - EMAIL_PROVIDER=${EMAIL_PROVIDER:-resend}
      - RESEND_API_KEY=${RESEND_API_KEY}
      - GITHUB_CLIENT_ID=${GITHUB_CLIENT_ID}
      - GITHUB_CLIENT_SECRET=${GITHUB_CLIENT_SECRET}
      - GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}
      - GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET}
    depends_on:
      - dbmux
    restart: always

  # ---------------------------------------------------------------------------
  # 4. DBMux Data Engine Proxy (Port 8082)
  # ---------------------------------------------------------------------------
  dbmux:
    image: ghcr.io/parthtiw710/arcops-dbmux:latest
    container_name: arcops-dbmux
    ports:
      - "8082:8082"
    environment:
      - PORT=8082
      - DBMUX_POSTGRES_DSN=postgres://${POSTGRES_USER:-postgres}:${POSTGRES_PASSWORD:-postgrespassword}@postgres:5432/${POSTGRES_DB:-arcops}?sslmode=disable
      - REDIS_DSN=redis://redis:6379/0
      - MONGO_DSN=${MONGO_DSN:-mongodb://${MONGO_USER:-admin}:${MONGO_PASSWORD:-mongopassword}@mongo:27017}
      - DBMUX_ANON_KEY=${ARCOPS_ANON_KEY:-anon_secret_token_123}
      - DBMUX_ADMIN_KEY=${ARCOPS_ADMIN_KEY:-admin_secret_token_123}
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
    restart: always

  # ---------------------------------------------------------------------------
  # 5. BuckStream S3 Object Storage Broker (Port 8083)
  # ---------------------------------------------------------------------------
  buckstream:
    image: ghcr.io/parthtiw710/arcops-buckstream:latest
    container_name: arcops-buckstream
    ports:
      - "8083:8083"
    environment:
      - PORT=8083
      - LOCAL_S3=true
      - LOCAL_S3_DIR=/data/storage
      - BUCKET_NAME=BuckStream
      - UPLOAD_TOKEN=${ARCOPS_ANON_KEY:-anon_secret_token_123}
      - DEPLOY_TOKEN=${ARCOPS_ADMIN_KEY:-admin_secret_token_123}
    volumes:
      - storage_data:/data/storage
    restart: always

  # ---------------------------------------------------------------------------
  # 6. Frontedge Cloudflare & GitHub Deployer (Port 8084)
  # ---------------------------------------------------------------------------
  frontedge:
    image: ghcr.io/parthtiw710/arcops-frontedge:latest
    container_name: arcops-frontedge
    ports:
      - "8084:8084"
    environment:
      - PORT=8084
      - CLOUDFLARE_ACCOUNT_ID=${CLOUDFLARE_ACCOUNT_ID}
      - CLOUDFLARE_API_TOKEN=${CLOUDFLARE_API_TOKEN}
    restart: always

  # ---------------------------------------------------------------------------
  # 7. ArcOps Gateway API Proxy (Port 8000)
  # ---------------------------------------------------------------------------
  gateway:
    image: ghcr.io/parthtiw710/arcops-gateway:latest
    container_name: arcops-gateway
    ports:
      - "8000:8000"
    environment:
      - GATEWAY_PORT=8000
      - ARCAUTH_URL=http://arcauth:8081
      - DBMUX_URL=http://dbmux:8082
      - BUCKSTREAM_URL=http://buckstream:8083
      - FRONTEDGE_URL=http://frontedge:8084
      - RATE_LIMIT_PER_SEC=30
      - RATE_BURST=60
    depends_on:
      - arcauth
      - dbmux
      - buckstream
      - frontedge
    restart: always

  # ---------------------------------------------------------------------------
  # 8. ArcOps Web Dashboard (Port 3000)
  # ---------------------------------------------------------------------------
  web:
    image: ghcr.io/parthtiw710/arcops-web:latest
    container_name: arcops-web
    ports:
      - "3000:80"
    depends_on:
      - gateway
    restart: always

volumes:
  postgres_data:
  redis_data:
  mongo_data:
  storage_data:
```

---

## 🔑 Environment Configuration (`deploy/.env`)

```env
# Gateway & Admin Access
GATEWAY_PORT=8000
ADMIN_EMAILS=yourname@example.com
ARCOPS_ADMIN_KEY=admin_secret_token_123
ARCOPS_ANON_KEY=anon_secret_token_123
JWT_SECRET=super_secret_jwt_key_change_me_in_production

# PostgreSQL Database
POSTGRES_DB=arcops
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgrespassword
POSTGRES_DSN=postgres://postgres:postgrespassword@postgres:5432/arcops?sslmode=disable

# MongoDB Document Database (Optional — enable when NoSQL features are required)
MONGO_USER=admin
MONGO_PASSWORD=mongopassword
MONGO_DSN=mongodb://admin:mongopassword@mongo:27017

# Storage Configuration
LOCAL_S3=true
LOCAL_S3_DIR=/data/storage
BUCKET_NAME=BuckStream

# ArcAuth OAuth & Email Setup
EMAIL_PROVIDER=resend
RESEND_API_KEY=your_resend_api_key
GITHUB_CLIENT_ID=your_github_client_id
GITHUB_CLIENT_SECRET=your_github_client_secret
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret

# Frontedge Deployment
FRONTEDGE_URL=http://frontedge:8084
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
```

---

## 🔐 ArcAuth Client SDK & UI Reference (`@arcauth/frontend`)

ArcAuth provides an isomorphic JavaScript/TypeScript frontend SDK and zero-config UI component for passwordless authentication, OTP verification, Social OAuth, and API keys.

> [!IMPORTANT]
> **AI Agent Implementation Decision Matrix**:
> - **Quick Setup / Rapid Prototype**: Use `ArcAuthUI()` for instant zero-config UI card mounting.
> - **Native / Custom Build**: If building a native or custom UI, use ArcAuth APIs directly (`ArcAuthClient` or `/api/auth/*` REST endpoints) to build your own custom UI components matching the app's native design system.

### 1. Installation

```bash
npm install git+https://github.com/Parthtiw710/Arcops_1.0.git#main:Arcops_1.0/arcauth/sdk/frontend
```

### 2. Quick Start

* **Zero-Config UI Component**:
  ```javascript
  import ArcAuthUI from '@arcauth/frontend';

  // Auto-mounts to #auth-app, #arcauth, or [data-arcauth]
  ArcAuthUI({
    logoUrl: 'https://example.com/company-logo.svg',
    heading: 'Welcome to Acme Corp',
    description: 'Passwordless Identity & Verification Gateway',
    requireFullName: true,
    requireMobile: true,
    onSuccess: (user, token) => console.log('Logged in:', user, token)
  });
  ```

* **Headless Client API**:
  ```typescript
  import { ArcAuthClient } from '@arcauth/frontend';

  const auth = new ArcAuthClient(); // Auto-resolves URL & Keys
  await auth.sendOTP({ target: 'user@example.com' });
  const session = await auth.authenticate({ target: 'user@example.com', code: '123456' });
  ```

---

## 📦 BuckStream Client SDK Reference (`npm` & `PyPI`)

BuckStream provides isomorphic client SDKs for uploading, downloading, listing, and deleting objects backing S3, GCS, or Local Disk.

### 1. Installation

* **npm (TypeScript / JavaScript Node.js & Browser)**:
  Published on npm as [`buckstream-client`](https://www.npmjs.com/package/buckstream-client).
  ```bash
  npm install buckstream-client
  # or
  bun add buckstream-client
  ```

* **PyPI (Python)**:
  Published on PyPI as [`buckstream-client`](https://pypi.org/project/buckstream-client/).
  ```bash
  pip install buckstream-client
  ```

---

### 2. BuckStream Node.js / Browser Usage & Function Docs

```typescript
import { BuckStreamClient } from "buckstream-client";

// Initialize client pointing to Gateway storage proxy or direct BuckStream broker
const client = new BuckStreamClient("http://localhost:8000/api/storage", "YOUR_AUTH_TOKEN");

async function main() {
  // 1. Upload File (Automated 2-Step Protocol: Intent -> Direct/Proxy Upload)
  // Accepts Blob, File, ArrayBuffer, or Node Buffer
  const uploadRes = await client.Upload(fileBuffer, "documents/report.pdf", "application/pdf");
  console.log("Upload Status:", uploadRes.status, "Key:", uploadRes.key);

  // 2. Download / Retrieve Stream
  const response = await client.Download("documents/report.pdf");
  const blob = await response.blob();

  // 3. List Objects
  const listRes = await client.List();
  console.log("Uploaded Files:", listRes.objects);

  // 4. Delete Object
  const deleteRes = await client.Delete("documents/report.pdf");
  console.log("Deleted:", deleteRes.message);
}
```

---

### 3. BuckStream Python Usage & Function Docs

```python
from buckstream import BuckStreamClient

client = BuckStreamClient(
    broker_url="http://localhost:8000/api/storage",
    auth_token="YOUR_AUTH_TOKEN"
)

# 1. Upload Local File
result = client.Upload(
    file_path="./local_image.png",
    filename="avatars/user_1.png",
    contentType="image/png"
)
print("Uploaded:", result["key"])

# 2. Download Object Stream
response = client.Download("avatars/user_1.png")
with open("./downloaded_image.png", "wb") as f:
    f.write(response.content)

# 3. List Objects
files = client.List()
print("All files:", files)

# 4. Delete Object
client.Delete("avatars/user_1.png")
```

---

## ⚡ DBMux Client SDK Reference (All 11 Database & Service Possibilities)

DBMux connects frontend and backend applications to 6 database engines (Postgres, MySQL, SQLite, Redis, Mongo, Vector) and 5 infrastructure services (PubSub, Queue, State, Cron, Secret) through a unified ConnectRPC client over HTTP/2.

---

### 1. Installation Across Languages

* **TypeScript / Node.js**:
  ```bash
  npm install @arcops/sdk
  # Or direct GitHub repository installation:
  npm install git+https://github.com/Parthtiw710/Arcops_1.0.git#main:Arcops_1.0/sdk/ts
  ```

* **Python**:
  ```bash
  pip install arcops
  # Or direct GitHub repository installation:
  pip install git+https://github.com/Parthtiw710/Arcops_1.0.git#subdirectory=Arcops_1.0/sdk/python
  ```

* **Go**:
  ```bash
  go get github.com/Parthtiw710/Arcops_1.0/Arcops_1.0/sdk/go
  ```

* **Java**:
  ```xml
  <dependency>
      <groupId>io.arcops</groupId>
      <artifactId>arcops-sdk</artifactId>
      <version>1.0.0</version>
  </dependency>
  ```

---

### 2. TypeScript Complete API Reference

```typescript
import { createClient } from "@arcops/sdk";

const arcops = createClient({
  gatewayUrl: "http://localhost:8000",
  apiKey: "YOUR_ANON_KEY",
  authToken: "USER_JWT_TOKEN"
});

async function runAllPossibilities() {
  // ---------------------------------------------------------------------------
  // 1. PostgreSQL (ConnectRPC Protocol)
  // ---------------------------------------------------------------------------
  const pgQuery = await arcops.db.query("SELECT id, name FROM users WHERE role = $1", ["admin"]);
  console.log("Postgres Rows:", pgQuery.rows);

  const pgExec = await client.postgres.exec("postgres", "UPDATE users SET active = true WHERE id = $1", ["user_123"]);
  console.log("Affected Rows:", pgExec.rows_affected);

  // ---------------------------------------------------------------------------
  // 2. MySQL / Scaleway MySQL
  // ---------------------------------------------------------------------------
  const myQuery = await client.mysql.query("mysql", "SELECT * FROM orders WHERE status = ?", ["shipped"]);
  console.log("MySQL Orders:", myQuery.rows);

  const myExec = await client.mysql.exec("mysql", "INSERT INTO orders (item, qty) VALUES (?, ?)", ["Laptop", "1"]);
  console.log("Inserted ID:", myExec.last_insert_id);

  // ---------------------------------------------------------------------------
  // 3. SQLite / LibSQL / Turso
  // ---------------------------------------------------------------------------
  const sqQuery = await client.sqlite.query("sqlite", "SELECT * FROM settings WHERE key = ?", ["theme"]);
  console.log("SQLite Settings:", sqQuery.rows);

  // ---------------------------------------------------------------------------
  // 4. Redis / Valkey Key-Value Store
  // ---------------------------------------------------------------------------
  await client.redis.set("user:session:100", JSON.stringify({ user_id: "100" }), 3600); // 1hr TTL
  const sessionData = await client.redis.get("user:session:100");
  const exists = await client.redis.exists("user:session:100");
  await client.redis.incr("page_views:home", 1);
  await client.redis.del("user:session:100");

  // ---------------------------------------------------------------------------
  // 5. MongoDB BSON Document CRUD
  // ---------------------------------------------------------------------------
  // Insert document
  const mongoInsert = await client.mongo.insert("app_db", "logs", JSON.stringify({ level: "info", message: "Server boot" }));
  console.log("Mongo Inserted ID:", mongoInsert.inserted_id);

  // Find documents
  const mongoDocs = await client.mongo.find("app_db", "logs", JSON.stringify({ level: "info" }), 50);
  console.log("Mongo Documents:", mongoDocs.documents_json);

  // Update & Delete & Count
  await client.mongo.update("app_db", "logs", JSON.stringify({ level: "info" }), JSON.stringify({ $set: { read: true } }));
  const logCount = await client.mongo.count("app_db", "logs", JSON.stringify({ level: "info" }));
  await client.mongo.delete("app_db", "logs", JSON.stringify({ read: true }));

  // ---------------------------------------------------------------------------
  // 6. Vector Similarity Search (Pgvector / Qdrant)
  // ---------------------------------------------------------------------------
  // Insert vector embedding
  await client.vector.insert("documents_collection", "doc_1", [0.12, 0.85, 0.43, -0.11], { title: "AI Research" });

  // Vector Search
  const searchResults = await client.vector.search("documents_collection", [0.10, 0.80, 0.40, -0.10], 5);
  console.log("Vector Matches:", searchResults.matches);

  // ---------------------------------------------------------------------------
  // 7. PubSub Topic Messaging
  // ---------------------------------------------------------------------------
  await client.pubsub.publish("channel:orders", JSON.stringify({ order_id: "9982", total: 49.99 }));

  // ---------------------------------------------------------------------------
  // 8. Background Task Queue
  // ---------------------------------------------------------------------------
  await client.queue.enqueue("email_jobs", JSON.stringify({ to: "user@example.com", template: "welcome" }));
  const job = await client.queue.dequeue("email_jobs");
  const queueSize = await client.queue.size("email_jobs");

  // ---------------------------------------------------------------------------
  // 9. Key-Value State Management
  // ---------------------------------------------------------------------------
  await client.state.saveState("tenant_state", "workflow_status", JSON.stringify({ status: "running" }), 7200);
  const state = await client.state.getState("tenant_state", "workflow_status");
  await client.state.deleteState("tenant_state", "workflow_status");

  // ---------------------------------------------------------------------------
  // 10. Distributed Cron Scheduling
  // ---------------------------------------------------------------------------
  await client.cron.register("daily_backup", "0 0 * * *", JSON.stringify({ task: "backup_db" }));
  await client.cron.trigger("daily_backup");
  const cronJobs = await client.cron.list();
  await client.cron.delete("daily_backup");

  // ---------------------------------------------------------------------------
  // 11. Secrets Management (Env, Cloud IAM, K8s)
  // ---------------------------------------------------------------------------
  const secret = await client.secret.getSecret("env", "DATABASE_URL");
  const allSecrets = await client.secret.getBulkSecrets("env");
}

runAllPossibilities();
```

---

### 3. Python Complete API Reference

```python
from dbmux import DBMuxClient

client = DBMuxClient(
    base_url="http://localhost:8000/rpc",
    anon_key="YOUR_ANON_KEY"
)

# 1. Postgres & MySQL Queries
pg_res = client.postgres.query(provider_id="postgres", query="SELECT * FROM users LIMIT $1", params=["10"])
my_res = client.mysql.query(provider_id="mysql", query="SELECT * FROM products WHERE price > ?", params=["50"])

# 2. Redis KV & PubSub
client.redis.set(key="cache:config", value='{"mode":"prod"}', ttl_seconds=3600)
config_val = client.redis.get(key="cache:config")
client.pubsub.publish(topic="events", payload="Cache updated")

# 3. MongoDB BSON Document Find
docs = client.mongo.find(db_name="store", collection="users", filter_json='{"status": "active"}', limit=20)

# 4. Vector DB Search
matches = client.vector.search(collection="faq_embeddings", vector=[0.1, 0.4, 0.9, -0.2], limit=3)

# 5. Background Queue
client.queue.enqueue(queue_name="pdf_export", payload='{"doc_id": "402"}')
task = client.queue.dequeue(queue_name="pdf_export")

# 6. Distributed Cron & Secrets
client.cron.register(cron_id="hourly_sync", schedule="@every 1h", payload_json='{"job":"sync"}')
db_secret = client.secret.get_secret(store_name="env", secret_key="DBMUX_JWT_SECRET")
```

---

### 4. Go Native Client Reference

```go
package main

import (
	"context"
	"fmt"
	"log"

	"github.com/Parthtiw710/Arcops_1.0/Arcops_1.0/dbmux/sdk/go"
)

func main() {
	ctx := context.Background()
	client, err := dbmux.NewClient(dbmux.Options{
		BaseURL: "http://localhost:8000/rpc",
		AnonKey: "YOUR_ANON_KEY",
	})
	if err != nil {
		log.Fatalf("Client error: %v", err)
	}

	// 1. Postgres Query
	pgRes, err := client.Postgres.Query(ctx, "postgres", "SELECT NOW()", nil)
	if err == nil {
		fmt.Println("Postgres Result:", string(pgRes))
	}

	// 2. Redis Key-Value & Queue
	_, _ = client.Redis.Set(ctx, "redis", "key_1", "val_1", 3600)
	_, _ = client.Queue.Enqueue(ctx, "tasks", `{"action":"process"}`)
}
```
