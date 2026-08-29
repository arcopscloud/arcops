import unittest
from unittest.mock import patch, MagicMock
from arcops import ArcOpsClient

class TestArcOpsClient(unittest.TestCase):
    def setUp(self):
        self.client = ArcOpsClient(
            gateway_url="http://localhost:8000",
            api_key="arc_live_test",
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

        res = self.client.db.query("SELECT 1")
        self.assertEqual(res["rows"], [{"id": 1}])
        mock_request.assert_called_with(
            "POST",
            "http://localhost:8000/dbmux.v1.Postgres/Query",
            json={"sql": "SELECT 1", "params": []},
            headers={
                "Content-Type": "application/json",
                "X-Anon-Key": "arc_live_test",
                "X-Tenant-ID": "tenant_123"
            }
        )

if __name__ == "__main__":
    unittest.main()
