import json
from pathlib import Path
from typing import Any

import pytest

from app.config import Settings

FIXTURES = Path(__file__).parent / "fixtures"


def load_fixture(name: str) -> Any:
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


@pytest.fixture
def settings() -> Settings:
    return Settings(_env_file=None)


@pytest.fixture
def client():
    import respx
    from fastapi.testclient import TestClient

    from app.main import create_app

    app = create_app(Settings(_env_file=None))
    with respx.mock(assert_all_called=False) as mock, TestClient(app) as test_client:
        test_client.mock = mock  # type: ignore[attr-defined]
        yield test_client
