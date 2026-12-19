import unittest
from unittest.mock import patch, MagicMock
from arcops import ArcOpsClient


class TestArcOpsClient(unittest.TestCase):
    def setUp(self):
        self.client = ArcOpsClient(
            gateway_url="http://localhost:8000",
            api_key="sbx_tenant_testkey123456",
            tenant_id="tenant_123"
        )

    @patch("requests.request")
    def test_auth_login(self, mock_request):
        mock_response = MagicMock()
        mock_response.json.return_value = {"token": "jwt_123", "user": {"email": "test@example.com"}}
        mock_response.raise_for_status.return_value = None
        mock_request.return_value = mock_response

        res = self.client.auth.login("test@example.com", "password")
        self.assertEqual(res["token"], "jwt_123")
        mock_request.assert_called_once()

    @patch("requests.request")
    def test_db_connectrpc_query(self, mock_request):
        mock_response = MagicMock()
        mock_response.json.return_value = {"rows": [{"id": 1}]}
        mock_response.raise_for_status.return_value = None
        mock_request.return_value = mock_response

        res = self.client.db.query("SELECT 1", [42])
        self.assertEqual(res["rows"], [{"id": 1}])
        mock_request.assert_called_with(
            "POST",
            "http://localhost:8000/dbmux.v1.Postgres/Query",
            json={"query": "SELECT 1", "params": ["42"]},
            headers={
                "Content-Type": "application/json",
                "apikey": "sbx_tenant_testkey123456",
                "X-Sandbox-Key": "sbx_tenant_testkey123456",
                "X-Tenant-ID": "tenant_123"
            }
        )

    @patch("requests.request")
    def test_current_api_routes(self, mock_request):
        mock_response = MagicMock()
        mock_response.json.return_value = {"success": True}
        mock_response.raise_for_status.return_value = None
        mock_request.return_value = mock_response

        self.client.kv.delete("k1")
        self.assertEqual(mock_request.call_args.args[1], "http://localhost:8000/dbmux.v1.KV/Del")

        self.client.db.vector.upsert("docs", "p1", [0.1, 0.2], {"tag": "a"})
        self.assertEqual(mock_request.call_args.args[1], "http://localhost:8000/dbmux.v1.Vector/Insert")

        self.client.deploy.create_project("app", "https://github.com/octocat/hello.git", "vite")
        self.assertEqual(mock_request.call_args.args[1], "http://localhost:8000/api/projects")
        self.assertEqual(mock_request.call_args.kwargs["json"], {"repo": "octocat/hello"})

        self.client.storage.delete("uploads/a.png")
        self.assertEqual(mock_request.call_args.args[1], "http://localhost:8000/api/storage/api/delete?key=uploads%2Fa.png")

    def test_default_gateway_url(self):
        default_client = ArcOpsClient(api_key="sbx_default_test")
        self.assertEqual(default_client.gateway_url, "https://api.arcopscloud.in")


if __name__ == "__main__":
    unittest.main()
