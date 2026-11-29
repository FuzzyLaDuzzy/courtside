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
