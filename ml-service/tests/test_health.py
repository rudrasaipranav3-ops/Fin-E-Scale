import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def test_app_import_does_not_load_heavy_ml_libraries():
    project_root = Path(__file__).resolve().parents[1]
    code = (
        "import sys\n"
        "import app.main\n"
        "loaded = [name for name in ('numpy', 'pandas', 'sklearn') "
        "if name in sys.modules]\n"
        "assert not loaded, f'heavy ML modules imported at startup: {loaded}'\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=project_root,
        capture_output=True,
        text=True,
        timeout=60,
    )

    assert result.returncode == 0, result.stderr


def test_health_check():
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {
        "success": True,
        "status": "OK",
        "service": "ml-service",
    }


def test_root_metadata():
    response = client.get("/")

    assert response.status_code == 200

    body = response.json()

    assert body["success"] is True
    assert body["service"] == "E-Commerce Analytics ML Service"
    assert body["version"] == "1.0.0"


def test_unknown_route_returns_404():
    response = client.get("/does-not-exist")

    assert response.status_code == 404
