# ArcOps Unified SDK Suite

Official Client Libraries for the **ArcOps Cloud Platform**.

---

## 🚀 Public Registry Installation & Setup

### 1. ⚡ TypeScript / JavaScript (`@arcops-cloud/sdk`)

```bash
npm install @arcops-cloud/sdk
```

```typescript
import { createClient } from "@arcops-cloud/sdk";

export const arcops = createClient({
  gatewayUrl: "https://api.arcops.io",
  apiKey: "arc_live_...",
});

// 🔑 ArcAuth APIs
await arcops.auth.login({ email: "user@example.com", password: "password" });
await arcops.auth.sendOTP({ recipient: "+1234567890" });

// 🗄️ DBMux DB & ConnectRPC Engine APIs
await arcops.db.query("SELECT * FROM users WHERE active = $1", [true]);
await arcops.db.mysql.query("SELECT 1");
await arcops.db.mongo.find("users", { active: true });
await arcops.db.vector.search("embeddings", [0.1, 0.2, 0.3], 5);

// ⚡ Key-Value & State APIs
await arcops.kv.set("theme", "dark", 3600);
await arcops.state.save("session_1", { step: 2 });

// 📦 BuckStream Storage APIs
const intent = await arcops.storage.getUploadIntent("avatar.png", 1024); // <= 5MB -> proxy, > 5MB -> direct presigned PUT
const downloadUrl = await arcops.storage.getDownloadUrl("avatar.png");
```

---

### 2. 🐍 Python (`arcops-cloud`)

```bash
pip install arcops-cloud
```

```python
from arcops import ArcOpsClient

arcops = ArcOpsClient(
    gateway_url="https://api.arcops.io",
    api_key="arc_live_..."
)

# 🔑 Auth & DB Query
arcops.auth.login("user@example.com", "password")
res = arcops.db.query("SELECT * FROM users WHERE active = %s", [True])

# ⚡ KV & Storage
arcops.kv.set("user_pref", {"theme": "dark"})
res = arcops.storage.upload("file.pdf", content) # Auto-inspects size & routes upload
download_url = arcops.storage.download("file.pdf")
```

---

### 3. 🐹 Go (`github.com/arcops/sdk-go`)

```bash
go get github.com/arcops/sdk-go
```

```go
package main

import (
	"context"
	"fmt"
	"github.com/arcops/sdk-go"
)

func main() {
	client := arcops.NewClient(arcops.Config{
		GatewayURL: "https://api.arcops.io",
		APIKey:     "arc_live_...",
	})

	ctx := context.Background()
	res, err := client.DB.Query(ctx, "SELECT 1", nil)
	if err != nil {
		panic(err)
	}
	fmt.Println(res)
}
```

---

### 4. ☕ Java (`io.arcops:arcops-sdk`)

#### Maven Local (`mvn clean install` inside `sdk/java`):
```xml
<dependency>
    <groupId>io.arcops</groupId>
    <artifactId>arcops-sdk</artifactId>
    <version>1.0.0</version>
</dependency>
```

#### Remote GitHub (JitPack):
```xml
<repositories>
    <repository>
        <id>jitpack.io</id>
        <url>https://jitpack.io</url>
    </repository>
</repositories>

<dependencies>
    <dependency>
        <groupId>com.github.YOUR_GITHUB_USERNAME</groupId>
        <artifactId>arcops</artifactId>
        <version>main-SNAPSHOT</version>
    </dependency>
</dependencies>
```

```java
import io.arcops.ArcOpsClient;

public class Main {
    public static void main(String[] args) throws Exception {
        ArcOpsClient arcops = new ArcOpsClient("http://localhost:8000", "arc_live_...", null, null);

        // 1. Auth & Login
        arcops.auth.login("user@company.com", "password");

        // 2. DBMux SQL Query
        String result = arcops.db.query("SELECT * FROM users WHERE active = true");

        // 3. BuckStream Storage Upload & Download
        String intent = arcops.storage.upload("avatar.png", 1024);
        String downloadUrl = arcops.storage.download("avatar.png");
    }
}
```

---

## 🌟 Modules & ConnectRPC Support

- **`auth.*`**: User signup, login, session, OTP, magic-link, OAuth, API key lifecycle & quotas.
- **`db.*`**: PostgreSQL, MySQL, SQLite, MongoDB, and Vector search via official ConnectRPC (`/dbmux.v1.*`).
- **`kv.*`**, **`state.*`**, **`queue.*`**, **`pubsub.*`**, **`secret.*`**, **`cron.*`**: High-performance ConnectRPC procedures.
- **`storage.*`**: Upload intent, direct stream uploads, proxy downloads, file listing.
- **`deploy.*`**: Project CRUD, build triggers, build history & build log streaming.

---

## ⚡ Direct GitHub Installation Alternative (Zero-Token Option)

If installing directly from source without registry downloads:

| Language | Direct GitHub Installation Command |
|:---|:---|
| **TypeScript / Node.js** | `npm install github:YOUR_GITHUB_USERNAME/arcops#main:sdk/ts` |
| **Python** | `pip install git+https://github.com/YOUR_GITHUB_USERNAME/arcops.git#subdirectory=sdk/python` |
| **Go** | `go get github.com/YOUR_GITHUB_USERNAME/arcops/sdk/go` |
| **Java (Maven)** | Add `https://jitpack.io` in `<repositories>` and dependency `com.github.YOUR_GITHUB_USERNAME:arcops:main-SNAPSHOT` |
