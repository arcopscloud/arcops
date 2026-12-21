"""
ArcOps Official Python SDK — Complete Platform APIs with ConnectRPC Support
"""
import json
import re
from urllib.parse import quote
import requests


DEFAULT_GATEWAY_URL = "https://api.arcopscloud.in"


def _extract_repo_slug(name: str, repository_url: str = "") -> str:
    raw = (repository_url or name or "").strip()
    m = re.search(r"github\.com[:/]([^/]+/[^/]+?)(?:\.git)?/?$", raw, re.IGNORECASE)
    if m:
        return m.group(1)
    return re.sub(r"\.git$", "", raw, flags=re.IGNORECASE)


def _to_str_params(params: list = None) -> list:
    if not params:
        return []
    return ["" if p is None else str(p) for p in params]


def _to_str_map(data: dict = None) -> dict:
    if not data:
        return {}
    return {k: (v if isinstance(v, str) else json.dumps(v)) for k, v in data.items()}


class ArcOpsClient:
    def __init__(self, gateway_url: str = None, api_key: str = None, auth_token: str = None, service_role_key: str = None, tenant_id: str = None, **kwargs):
        self.gateway_url = (gateway_url or DEFAULT_GATEWAY_URL).rstrip("/")
        self.api_key = api_key
        self.auth_token = auth_token
        self.service_role_key = service_role_key
        self.tenant_id = tenant_id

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
        effective_key = self.api_key or self.service_role_key
        if effective_key:
            headers["apikey"] = effective_key
            if self.service_role_key or effective_key.startswith("admin_"):
                headers["X-Admin-Key"] = effective_key
                headers["X-Service-Role-Key"] = effective_key
            elif effective_key.startswith("sbx_"):
                headers["X-Sandbox-Key"] = effective_key
            else:
                headers["X-Anon-Key"] = effective_key
        if self.tenant_id:
            headers["X-Tenant-ID"] = self.tenant_id
        if self.auth_token:
            headers["Authorization"] = f"Bearer {self.auth_token}"
        return headers

    def _request(self, method: str, path: str, json_data: dict = None, extra_headers: dict = None):
        headers = self._headers()
        if extra_headers:
            headers.update(extra_headers)
        res = requests.request(
            method,
            f"{self.gateway_url}{path}",
            json=json_data,
            headers=headers
        )
        res.raise_for_status()
        if not res.text or not res.text.strip():
            return {}
        return res.json()

    def _connect_call(self, procedure: str, json_data: dict = None):
        return self._request("POST", procedure, json_data, extra_headers={"Connect-Protocol-Version": "1"})


# ── 1. Auth Module ────────────────────────────────────────────────────────────
class AuthModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def signup(self, email: str, password: str = None, full_name: str = None): return self.c._request("POST", "/api/auth/register", {"email": email, "password": password, "full_name": full_name})
    def login(self, email: str, password: str = None): return self.c._request("POST", "/api/auth/login", {"email": email, "password": password})
    def me(self): return self.c._request("GET", "/api/auth/me")
    def logout(self): return self.c._request("POST", "/api/auth/logout", {})
    def send_otp(self, target: str, tenant_id: str = None):
        payload = {"target": target}
        if tenant_id: payload["tenant_id"] = tenant_id
        return self.c._request("POST", "/api/auth/otp/send", payload)
    def verify_otp(self, target: str, code: str, tenant_id: str = None):
        payload = {"target": target, "code": code}
        if tenant_id: payload["tenant_id"] = tenant_id
        return self.c._request("POST", "/api/auth/otp/verify", payload)
    def send_magic_link(self, email: str): return self.c._request("POST", "/api/auth/magic-link/send", {"email": email})
    def verify_magic_link(self, token: str): return self.c._request("POST", "/api/auth/magic-link/verify", {"token": token})
    def get_oauth_url(self, provider: str): return f"{self.c.gateway_url}/api/auth/oauth/{provider}"
    def create_api_key(self, name: str, role: str = "anon"): return self.c._request("POST", "/api/auth/keys", {"name": name, "role": role})
    def list_api_keys(self): return self.c._request("GET", "/api/auth/keys")
    def revoke_api_key(self, key_id: str): return self.c._request("DELETE", f"/api/auth/keys?id={quote(key_id, safe='')}")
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

    def query(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.Postgres/Query", {"query": sql, "params": _to_str_params(params)})
    def exec(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.Postgres/Exec", {"query": sql, "params": _to_str_params(params)})


class MySQLModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def query(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.MySQL/Query", {"query": sql, "params": _to_str_params(params)})
    def exec(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.MySQL/Exec", {"query": sql, "params": _to_str_params(params)})


class SQLiteModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def query(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.SQLite/Query", {"query": sql, "params": _to_str_params(params)})
    def exec(self, sql: str, params: list = None): return self.c._connect_call("/dbmux.v1.SQLite/Exec", {"query": sql, "params": _to_str_params(params)})


class MongoModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def find(self, collection: str, filter_doc: dict = None, limit: int = 100):
        filter_json = filter_doc if isinstance(filter_doc, str) else json.dumps(filter_doc or {})
        return self.c._connect_call("/dbmux.v1.Mongo/Find", {"collection": collection, "filter_json": filter_json, "limit": limit})
    def insert(self, collection: str, document: dict):
        document_json = document if isinstance(document, str) else json.dumps(document or {})
        return self.c._connect_call("/dbmux.v1.Mongo/Insert", {"collection": collection, "document_json": document_json})


class VectorModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def search(self, collection: str, vector: list, limit: int = 10): return self.c._connect_call("/dbmux.v1.Vector/Search", {"collection_name": collection, "vector": vector, "limit": limit})
    def upsert(self, collection: str, doc_id: str, vector: list, metadata: dict = None): return self.c._connect_call("/dbmux.v1.Vector/Insert", {"collection_name": collection, "point_id": doc_id, "vector": vector, "payload": _to_str_map(metadata)})


# ── 3. KV, State, Queue, PubSub, Secret & Cron Modules ───────────────────────
class KVModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def set(self, key: str, value: any, ttl_seconds: int = None):
        val_str = value if isinstance(value, str) else json.dumps(value)
        return self.c._connect_call("/dbmux.v1.KV/Set", {"key": key, "value": val_str, "ttl_seconds": ttl_seconds or 0})
    def get(self, key: str): return self.c._connect_call("/dbmux.v1.KV/Get", {"key": key})
    def delete(self, key: str): return self.c._connect_call("/dbmux.v1.KV/Del", {"key": key})


class StateModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def save(self, key: str, value: any, ttl_seconds: int = None):
        val_json = value if isinstance(value, str) else json.dumps(value)
        return self.c._connect_call("/dbmux.v1.State/SaveState", {"store_name": "default", "key": key, "value_json": val_json, "ttl_seconds": ttl_seconds or 0})
    def get(self, key: str): return self.c._connect_call("/dbmux.v1.State/GetState", {"store_name": "default", "key": key})
    def delete(self, key: str): return self.c._connect_call("/dbmux.v1.State/DeleteState", {"store_name": "default", "key": key})


class QueueModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def enqueue(self, queue_name: str, payload: str): return self.c._connect_call("/dbmux.v1.Queue/Enqueue", {"queue_name": queue_name, "payload": payload})
    def dequeue(self, queue_name: str): return self.c._connect_call("/dbmux.v1.Queue/Dequeue", {"queue_name": queue_name})


class PubSubModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def publish(self, channel: str, payload: str): return self.c._connect_call("/dbmux.v1.PubSub/Publish", {"topic": channel, "payload": payload})


class SecretModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def get_secret(self, key: str): return self.c._connect_call("/dbmux.v1.Secret/GetSecret", {"store_name": "env", "secret_key": key})
    def get_bulk_secrets(self): return self.c._connect_call("/dbmux.v1.Secret/GetBulkSecrets", {"store_name": "env"})


class CronModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def register_cron(self, cron_name: str, cron_expr: str, payload: str): return self.c._connect_call("/dbmux.v1.Cron/RegisterCron", {"cron_id": cron_name, "schedule": cron_expr, "payload_json": payload})


# ── 4. Storage Module ────────────────────────────────────────────────────────
class StorageModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def upload(self, file_key: str, content: any):
        if isinstance(content, str):
            content_bytes = content.encode("utf-8")
            size = len(content_bytes)
        else:
            content_bytes = content
            size = len(content) if hasattr(content, "__len__") else 0
        intent = self.c._request("POST", "/api/storage/api/upload-intent", {"filename": file_key, "size": size})
        if intent and intent.get("upload_url"):
            if intent.get("action") == "proxy":
                headers = self.c._headers()
                headers["Content-Type"] = "application/octet-stream"
                upload_path = intent["upload_url"]
                if not upload_path.startswith("/api/storage"):
                    upload_path = f"/api/storage{upload_path}"
                res = requests.post(f"{self.c.gateway_url}{upload_path}", data=content_bytes, headers=headers)
                res.raise_for_status()
                return res.json() if res.text and res.text.strip() else {"status": "uploaded", "key": intent.get("key"), "action": "proxy"}
            else:
                res = requests.put(intent["upload_url"], data=content_bytes)
                res.raise_for_status()
                return {"status": "uploaded", "key": intent.get("key"), "action": "direct"}
        return intent

    def download(self, file_key: str): return f"{self.c.gateway_url}/api/storage/api/download/{quote(file_key, safe='/')}"
    def download_bytes(self, file_key: str) -> bytes:
        res = requests.get(
            f"{self.c.gateway_url}/api/storage/api/download/{quote(file_key, safe='/')}",
            headers=self.c._headers(),
        )
        res.raise_for_status()
        return res.content
    def list(self, prefix: str = ""): return self.c._request("GET", f"/api/storage/api/list?prefix={quote(prefix, safe='')}")
    def delete(self, file_key: str): return self.c._request("DELETE", f"/api/storage/api/delete?key={quote(file_key, safe='')}")
    def get_upload_intent(self, file_key: str, size: int = 1024): return self.c._request("POST", "/api/storage/api/upload-intent", {"filename": file_key, "size": size})
    def get_download_url(self, file_key: str): return self.download(file_key)
    def list_files(self, prefix: str = ""): return self.list(prefix)
    def delete_file(self, file_key: str): return self.delete(file_key)


# ── 5. Deploy Module ─────────────────────────────────────────────────────────
class DeployModule:
    def __init__(self, client: ArcOpsClient): self.c = client
    def list_projects(self): return self.c._request("GET", "/api/projects")
    def create_project(self, name: str, repository_url: str = "", framework: str = ""):
        repo = _extract_repo_slug(name, repository_url)
        return self.c._request("POST", "/api/projects", {"repo": repo})
    def get_project(self, project_id: str):
        res = self.c._request("GET", "/api/projects")
        for proj in (res.get("projects") or []):
            if proj.get("id") == project_id or proj.get("repo") == project_id:
                return {"project": proj}
        return self.c._request("GET", f"/api/projects/{quote(project_id, safe='')}/builds")
    def delete_project(self, project_id: str): return self.c._request("DELETE", f"/api/projects/{quote(project_id, safe='')}")
    def trigger_build(self, project_id: str, branch: str = "main"): return self.c._request("POST", f"/api/projects/{quote(project_id, safe='')}/deploy", {"branch": branch})
    def list_builds(self, project_id: str): return self.c._request("GET", f"/api/projects/{quote(project_id, safe='')}/builds")
    def get_build_logs(self, build_id: str): return self.c._request("GET", f"/api/builds/{quote(build_id, safe='')}")
