from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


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
