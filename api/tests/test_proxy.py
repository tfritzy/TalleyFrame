from dataclasses import replace

from fastapi.testclient import TestClient

from tallyframe import app as app_module
from tallyframe.config import get_settings


def _client(monkeypatch, secret: str) -> TestClient:
    settings = replace(get_settings(), proxy_secret=secret)
    monkeypatch.setattr(app_module, "get_settings", lambda: settings)
    return TestClient(app_module.create_app(), base_url="https://tallyframe.test")


def test_requests_without_the_proxy_secret_are_refused(monkeypatch) -> None:
    client = _client(monkeypatch, "s3cret")
    assert client.get("/v1/config").status_code == 404
    assert client.get("/v1/config", headers={"x-proxy-secret": "wrong"}).status_code == 404
    assert client.get("/v1/config", headers={"x-proxy-secret": "s3cret"}).status_code == 200


def test_health_stays_open(monkeypatch) -> None:
    client = _client(monkeypatch, "s3cret")
    assert client.get("/v1/health").status_code == 200


def test_no_secret_means_no_check(monkeypatch) -> None:
    client = _client(monkeypatch, "")
    assert client.get("/v1/config").status_code == 200
