import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>Courtside</title>", encoding="utf-8")
    (tmp_path / "assets" / "index-abc123.js").write_text("console.log(1)", encoding="utf-8")
    (tmp_path / "sw.js").write_text("self.addEventListener('fetch', () => {})", encoding="utf-8")
    (tmp_path / "manifest.webmanifest").write_text('{"name": "Courtside"}', encoding="utf-8")
    (tmp_path / "pwa-192x192.png").write_bytes(b"\x89PNG\r\n")
    (tmp_path.parent / "secret.txt").write_text("nope", encoding="utf-8")
    settings = Settings(_env_file=None, static_dir=str(tmp_path), fixtures_dir="tests/fixtures")
    with TestClient(create_app(settings)) as test_client:
        yield test_client


@pytest.mark.parametrize("path", ["/", "/game/401909326", "/standings", "/search?q=le"])
def test_app_routes_serve_index(client, path):
    response = client.get(path)
    assert response.status_code == 200
    assert "<title>Courtside</title>" in response.text
    assert response.headers["cache-control"] == "no-cache"


def test_hashed_assets_are_immutable(client):
    response = client.get("/assets/index-abc123.js")
    assert response.status_code == 200
    assert "javascript" in response.headers["content-type"]
    assert "immutable" in response.headers["cache-control"]


def test_service_worker_and_manifest_always_revalidate(client):
    assert client.get("/sw.js").headers["cache-control"] == "no-cache"
    manifest = client.get("/manifest.webmanifest")
    assert manifest.headers["content-type"].startswith("application/manifest+json")
    assert manifest.headers["cache-control"] == "no-cache"


def test_api_still_wins_and_unknown_api_paths_are_404(client):
    assert client.get("/api/health").json()["status"] == "ok"
    response = client.get("/api/nope")
    assert response.status_code == 404
    assert "Courtside" not in response.text


def test_cannot_escape_the_static_folder(client):
    for path in ("/../secret.txt", "/..%2Fsecret.txt", "/assets/../../secret.txt"):
        assert "nope" not in client.get(path).text


def test_missing_build_fails_fast(tmp_path):
    with pytest.raises(RuntimeError, match=r"index.html"):
        create_app(Settings(_env_file=None, static_dir=str(tmp_path)))
