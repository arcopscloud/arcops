"""
ArcOps Official Python SDK — 100% Complete Platform APIs with ConnectRPC Support
"""
import requests

class ArcOpsClient:
    def __init__(self, gateway_url: str, api_key: str = None, auth_token: str = None, service_role_key: str = None):
        self.gateway_url = gateway_url.rstrip("/")
        self.api_key = api_key
        self.auth_token = auth_token
        self.service_role_key = service_role_key
        
        self.auth = AuthModule(self)
        self.db = DBModule(self)
        self.kv = KVModule(self)
        self.state = StateModule(self)
        self.queue = QueueModule(self)
        self.pubsub = PubSubModule(self)
        self.secret = SecretModule(self)
        self.cron = CronModule(self)
        self.storage = StorageModule(self)
        self.deploy = DeployModule(self)

    def _headers(self):
        headers = {"Content-Type": "application/json"}
        if self.api_key: headers["X-Anon-Key"] = self.api_key
        if self.service_role_key: headers["X-Service-Role-Key"] = self.service_role_key
        if self.auth_token: headers["Authorization"] = f"Bearer {self.auth_token}"
        return headers

    def _request(self, method: str, path: str, json_data: dict = None):
        res = requests.request(
            method,
            f"{self.gateway_url}{path}",
            json=json_data,
            headers=self._headers()
        )
        res.raise_for_status()
        return res.json()

    def _connect_call(self, procedure: str, json_data: dict = None):
        return self._request("POST", procedure, json_data)

# ── 1. Auth Module ────────────────────────────────────────────────────────────
class AuthModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def signup(self, email: str, password: str = None, full_name: str = None): return self.c._request("POST", "/api/auth/register", {"email": email, "password": password, "full_name": full_name})
    def login(self, email: str, password: str = None): return self.c._request("POST", "/api/auth/login", {"email": email, "password": password})
    def me(self): return self.c._request("GET", "/api/auth/me")
    def logout(self): return self.c._request("POST", "/api/auth/logout", {})
    def send_otp(self, recipient: str): return self.c._request("POST", "/api/auth/otp/send", {"recipient": recipient})
    def verify_otp(self, recipient: str, code: str): return self.c._request("POST", "/api/auth/otp/verify", {"recipient": recipient, "code": code})
    def send_magic_link(self, email: str): return self.c._request("POST", "/api/auth/magic-link/send", {"email": email})
    def verify_magic_link(self, token: str): return self.c._request("POST", "/api/auth/magic-link/verify", {"token": token})
    def get_oauth_url(self, provider: str): return f"{self.c.gateway_url}/api/auth/oauth/{provider}"
    def create_api_key(self, name: str): return self.c._request("POST", "/api/auth/api-keys", {"name": name})
    def list_api_keys(self): return self.c._request("GET", "/api/auth/api-keys")
    def revoke_api_key(self, key_id: str): return self.c._request("DELETE", f"/api/auth/api-keys/{key_id}")
    def get_quotas(self): return self.c._request("GET", "/api/auth/tenant/quotas")
    def update_quotas(self, mode: str, pg_quota_mb: int, mongo_quota_mb: int): return self.c._request("POST", "/api/auth/tenant/update-quotas", {"db_mode": mode, "db_quota_mb": pg_quota_mb, "db_quota_mongo_mb": mongo_quota_mb})

# ── 2. DB Module (ConnectRPC Procedures) ──────────────────────────────────────
class DBModule:
    def __init__(self, client: ArcOpsClient):
        self.c = client
        self.mysql = MySQLModule(client)
        self.sqlite = SQLiteModule(client)
        self.mongo = MongoModule(client)
        self.vector = VectorModule(client)

    def query(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.Postgres/Query", {"sql": sql, "params": params or []})
    def exec(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.Postgres/Exec", {"sql": sql, "params": params or []})

class MySQLModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def query(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.MySQL/Query", {"sql": sql, "params": params or []})
    def exec(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.MySQL/Exec", {"sql": sql, "params": params or []})

class SQLiteModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def query(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.SQLite/Query", {"sql": sql, "params": params or []})
    def exec(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.SQLite/Exec", {"sql": sql, "params": params or []})

class MongoModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def find(self, collection: str, filter_doc: dict): return self.c._connect_call("/dbmux.v1.Mongo/Find", {"collection": collection, "filter": filter_doc})
    def insert(self, collection: str, document: dict): return self.c._connect_call("/dbmux.v1.Mongo/Insert", {"collection": collection, "document": document})
    def update(self, collection: str, filter_doc: dict, update_doc: dict): return self.c._connect_call("/dbmux.v1.Mongo/Update", {"collection": collection, "filter": filter_doc, "update": update_doc})
    def delete(self, collection: str, filter_doc: dict): return self.c._connect_call("/dbmux.v1.Mongo/Delete", {"collection": collection, "filter": filter_doc})
    def count(self, collection: str, filter_doc: dict): return self.c._connect_call("/dbmux.v1.Mongo/Count", {"collection": collection, "filter": filter_doc})

class VectorModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def search(self, collection: str, vector: list, limit: int = 10): return self.c._connect_call("/dbmux.v1.Vector/Search", {"collection": collection, "vector": vector, "limit": limit})
    def upsert(self, collection: str, doc_id: str, vector: list, metadata: dict = None): return self.c._connect_call("/dbmux.v1.Vector/Upsert", {"collection": collection, "id": doc_id, "vector": vector, "metadata": metadata or {}})

# ── 3. KV, State, Queue, PubSub, Secret & Cron Modules ───────────────────────
class KVModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def set(self, key: str, value: any, ttl_seconds: int = None): return self.c._connect_call("/dbmux.v1.KV/Set", {"key": key, "value": value, "ttl_seconds": ttl_seconds})
    def get(self, key: str): return self.c._connect_call("/dbmux.v1.KV/Get", {"key": key})
    def delete(self, key: str): return self.c._connect_call("/dbmux.v1.KV/Delete", {"key": key})

class StateModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def save(self, key: str, value: any, ttl_seconds: int = None): return self.c._connect_call("/dbmux.v1.State/SaveState", {"key": key, "value": value, "ttl_seconds": ttl_seconds})
    def get(self, key: str): return self.c._connect_call("/dbmux.v1.State/GetState", {"key": key})
    def delete(self, key: str): return self.c._connect_call("/dbmux.v1.State/DeleteState", {"key": key})

class QueueModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def enqueue(self, queue_name: str, payload: str): return self.c._connect_call("/dbmux.v1.Queue/Enqueue", {"queue_name": queue_name, "payload": payload})
    def dequeue(self, queue_name: str): return self.c._connect_call("/dbmux.v1.Queue/Dequeue", {"queue_name": queue_name})

class PubSubModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def publish(self, channel: str, payload: str): return self.c._connect_call("/dbmux.v1.PubSub/Publish", {"channel": channel, "payload": payload})

class SecretModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def get_secret(self, key: str): return self.c._connect_call("/dbmux.v1.Secret/GetSecret", {"key": key})
    def get_bulk_secrets(self): return self.c._connect_call("/dbmux.v1.Secret/GetBulkSecrets", {})

class CronModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def register_cron(self, cron_name: str, cron_expr: str, payload: str): return self.c._connect_call("/dbmux.v1.Cron/RegisterCron", {"cron_name": cron_name, "cron_expr": cron_expr, "payload": payload})

# ── 4. Storage Module ────────────────────────────────────────────────────────
class StorageModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def upload(self, file_key: str, content: any):
        size = len(content) if hasattr(content, "__len__") else 0
        intent = self.c._request("POST", "/api/storage/intent", {"filename": file_key, "size": size})
        if intent and intent.get("upload_url"):
            if intent.get("action") == "proxy":
                headers = self.c._headers()
                headers["Content-Type"] = "application/octet-stream"
                res = requests.post(f"{self.c.gateway_url}{intent['upload_url']}", data=content, headers=headers)
                res.raise_for_status()
                return res.json()
            else:
                res = requests.put(intent["upload_url"], data=content)
                res.raise_for_status()
                return {"status": "uploaded", "key": intent.get("key"), "action": "direct"}
        return intent

    def download(self, file_key: str): return f"{self.c.gateway_url}/api/storage/download/{file_key}"
    def list(self, prefix: str = ""): return self.c._request("GET", f"/api/storage/list?prefix={prefix}")
    def delete(self, file_key: str): return self.c._request("DELETE", f"/api/storage/delete/{file_key}")
    def get_upload_intent(self, file_key: str, size: int = 1024): return self.c._request("POST", "/api/storage/intent", {"filename": file_key, "size": size})
    def get_download_url(self, file_key: str): return self.download(file_key)
    def list_files(self, prefix: str = ""): return self.list(prefix)
    def delete_file(self, file_key: str): return self.delete(file_key)

# ── 5. Deploy Module ─────────────────────────────────────────────────────────
class DeployModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def list_projects(self): return self.c._request("GET", "/api/frontedge/projects")
    def create_project(self, name: str, repository_url: str, framework: str): return self.c._request("POST", "/api/frontedge/projects", {"name": name, "repository_url": repository_url, "framework": framework})
    def get_project(self, project_id: str): return self.c._request("GET", f"/api/frontedge/projects/{project_id}")
    def delete_project(self, project_id: str): return self.c._request("DELETE", f"/api/frontedge/projects/{project_id}")
    def trigger_build(self, project_id: str, branch: str = "main"): return self.c._request("POST", "/api/frontedge/builds", {"project_id": project_id, "branch": branch})
    def list_builds(self, project_id: str): return self.c._request("GET", f"/api/frontedge/builds/{project_id}")
    def get_build_logs(self, build_id: str): return self.c._request("GET", f"/api/frontedge/builds/logs/{build_id}")
