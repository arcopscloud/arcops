# ArcOps SDK (`arcops`)

Official TypeScript & JavaScript client SDK for **ArcOps Cloud** (`https://api.arcopscloud.in`).

## Installation

```bash
npm install arcops
```

## Quick Start

```ts
import { createClient } from "arcops";

const arcops = createClient({
  apiKey: "sbx_...", // defaults to https://api.arcopscloud.in
});

const users = await arcops.db.query("SELECT id, email FROM users LIMIT 10");
await arcops.kv.set("session:1", { ok: true }, 3600);
await arcops.storage.upload("uploads/hello.txt", "hello world");
await arcops.deploy.createProject({ repo: "owner/my-app" });
```

