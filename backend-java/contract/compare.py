"""Ask the Python and the Java backend the same questions and list every difference in the answers.

Both run as real servers, with the same recorded ESPN (WireMock) behind them. From the repository's root,
with a Python that has backend/requirements.txt installed:

    python backend-java/contract/compare.py

Exits with 1 when something differs.
"""

from __future__ import annotations

import contextlib
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

JAVA_DIR = Path(__file__).resolve().parents[1]
PYTHON_DIR = JAVA_DIR.parent / "backend"

# The ids and days are the recorded ones: see FakeEspn.java.
REQUESTS = [
    ("GET", "/api/health"),
    ("GET", "/api/scoreboard"),  # today: a live game
    ("GET", "/api/scoreboard?date=20261127"),  # finished games
    ("GET", "/api/scoreboard?date=20270101"),  # games that haven't started
    ("GET", "/api/ratings"),
    ("GET", "/api/ratings?date=20261127"),
    ("GET", "/api/ratings?date=20270101"),
    ("GET", "/api/calendar"),
    ("GET", "/api/games/401909326"),  # finished
    ("GET", "/api/games/401910046"),  # live
    ("GET", "/api/games/900000001"),  # not started
    ("GET", "/api/games/900000002"),  # ESPN fails: 502
    ("GET", "/api/games/1"),  # unknown: 404
    ("GET", "/api/games/abc"),
    ("GET", "/api/games/1234567890123"),
    ("GET", "/api/scoreboard?date=2026"),
    ("GET", "/api/scoreboard?date="),
    ("GET", "/api/scoreboard?date=20260231"),
    ("GET", "/api/ratings?date=yesterday"),
    ("GET", "/api/scoreboard?date=bad&date=20261127"),  # the last one counts
    ("GET", "/api/teams"),
    ("GET", "/api/teams/18"),
    ("GET", "/api/teams/18/schedule"),
    ("GET", "/api/teams/18/calendar.ics"),
    ("GET", "/api/teams/18/seasons/2027"),
    ("GET", "/api/teams/18/seasons/2026"),
    ("GET", "/api/teams/20/seasons/2026"),  # not the recorded team: no record
    ("GET", "/api/teams/18/seasons/2016"),  # a season without players
    ("GET", "/api/teams/18/seasons/2099"),  # hasn't started: 404
    ("GET", "/api/teams/18/seasons/1990"),
    ("GET", "/api/teams/18/seasons/2101"),
    ("GET", "/api/teams/18/seasons/last"),
    ("GET", "/api/teams/99"),
    ("GET", "/api/teams/99/schedule"),
    ("GET", "/api/teams/99/calendar.ics"),
    ("GET", "/api/teams/99/seasons/2026"),
    ("GET", "/api/teams/knicks"),
    ("GET", "/api/teams/knicks/seasons/1990"),  # two problems at once
    ("GET", "/api/standings"),
    ("GET", "/api/leaders"),
    ("GET", "/api/players/3934672"),
    ("GET", "/api/players/3934672/seasons"),
    ("GET", "/api/players/1"),
    ("GET", "/api/players/1/seasons"),  # unknown, but an empty career
    ("GET", "/api/players/brunson"),
    ("GET", "/api/search?q=le"),
    ("GET", "/api/search?q=%20%20LE%20%20Bron%20"),
    ("GET", "/api/search?q=le%C2%A0bron"),  # a no-break space
    ("GET", "/api/search?q=%C4%B0lyasova"),  # a capital that is two characters in lower case
    ("GET", "/api/search?q=a%26limit%3D999%2B%7Bx%7D"),
    ("GET", "/api/search"),
    ("GET", "/api/search?q="),
    ("GET", "/api/search?q=a"),
    ("GET", "/api/search?q=%F0%9F%8F%80"),  # one character, two in UTF-16
    ("GET", "/api/search?q=" + "x" * 51),
    ("GET", "/api/search?q=%20%20%20"),
    ("GET", "/api/search?q=%20a%20"),
    ("GET", "/api/sim/season"),
    ("GET", "/api/sim/backtest"),
    ("GET", "/api/sim/matchup?away=14&home=18"),
    ("GET", "/api/sim/matchup?away=18&home=14"),
    ("GET", "/api/sim/matchup?away=99&home=18"),  # no such team
    ("GET", "/api/sim/matchup?away=18&home=18"),
    ("GET", "/api/sim/matchup?away=18"),
    ("GET", "/api/sim/matchup?away=knicks"),  # two problems at once
    ("GET", "/api/sim/matchup?away=knicks&home=knicks"),
    ("GET", "/api/sim/matchup"),
    ("GET", "/api/nope"),
    ("POST", "/api/health"),
]

# As a proxy would ask: the calendar feed's links use this address.
ASKED_AT = {"Host": "courtside.test:8080", "X-Forwarded-Proto": "https", "X-Forwarded-Host": "elsewhere.test"}

# When the answer was put together.
TIMESTAMPS = {"/api/sim/season": "updated", "/api/sim/backtest": "generated"}

# These averages aren't rounded, and adding up a season's games in another order moves the last digits.
TOLERANCE = {"/api/sim/backtest": 1e-12}

HEADERS = ("X-Cache", "Cache-Control", "Content-Type", "Allow", "Retry-After")


def main() -> int:
    gradlew = JAVA_DIR / ("gradlew.bat" if os.name == "nt" else "gradlew")
    subprocess.run([gradlew, "-q", "bootJar", "fakeEspnArgs"], cwd=JAVA_DIR, check=True)

    espn, python, java = free_ports(3)
    settings = os.environ | {
        "COURTSIDE_ESPN_SITE_BASE": f"http://127.0.0.1:{espn}/apis/site/v2/sports/basketball/nba",
        "COURTSIDE_ESPN_WEB_BASE": f"http://127.0.0.1:{espn}/apis",
        "COURTSIDE_ESPN_CORE_BASE": f"http://127.0.0.1:{espn}/v2/sports/basketball/leagues/nba",
        "SERVER_PORT": str(java),
    }
    jdk = Path(os.environ["JAVA_HOME"]) / "bin" / "java" if "JAVA_HOME" in os.environ else "java"
    uvicorn = [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:app",
        "--port",
        str(python),
        "--log-level",
        "warning",
    ]
    with (
        server([jdk, "@build/fake-espn.args", espn], JAVA_DIR, settings) as espn_ready,
        server(uvicorn, PYTHON_DIR, settings) as python_ready,
        server([jdk, "-jar", "build/libs/courtside.jar"], JAVA_DIR, settings) as java_ready,
    ):
        espn_ready(f"http://127.0.0.1:{espn}/__admin/health")
        python_ready(f"http://127.0.0.1:{python}/api/health")
        java_ready(f"http://127.0.0.1:{java}/api/health")
        failed = 0
        for method, path in REQUESTS:
            for turn in ("first", "again"):  # the second answer comes from the cache
                expected, actual = ask(python, method, path), ask(java, method, path)
                title = f"{method} {path} ({turn}, {expected['status']})"
                failed += report(title, differences(expected, actual, tolerance=TOLERANCE.get(path, 0)))
        schemas = [ask(port, "GET", "/openapi.json")["body"] for port in (python, java)]
        for method, path in operations(schemas[1]):
            if path == "/api/health" or path.endswith(".ics"):
                continue  # FastAPI documents the first as just an object, and the second as nothing
            shapes = [operation_shape(schema, method, path) for schema in schemas]
            failed += report(f"schema of {method.upper()} {path}", differences(*shapes))
    print(f"\n{failed} difference(s)" if failed else "\nNo differences")
    return 1 if failed else 0


def report(title: str, found: list[str]) -> int:
    print(("ok    " if not found else "DIFF  ") + title)
    for line in found[:10]:
        print("        " + line)
    if len(found) > 10:
        print(f"        ... and {len(found) - 10} more")
    return len(found)


# ------------------------------------------------------------------ comparing


def differences(expected: Any, actual: Any, path: str = "", tolerance: float = 0) -> list[str]:
    """Where two JSON values differ. Numbers compare by value: Python writes 0 where Java writes 0.0."""
    if isinstance(expected, dict) and isinstance(actual, dict):
        found = []
        for name in sorted(expected.keys() | actual.keys()):
            if name not in actual or name not in expected:
                found.append(f"{path}.{name}: only in {'Python' if name in expected else 'Java'}")
            elif name == "Cache-Control":
                found += lifetime_differences(expected[name], actual[name])
            else:
                found += differences(expected[name], actual[name], f"{path}.{name}", tolerance)
        return found
    if isinstance(expected, list) and isinstance(actual, list) and len(expected) == len(actual):
        pairs = enumerate(zip(expected, actual, strict=True))
        return [line for i, (e, a) in pairs for line in differences(e, a, f"{path}[{i}]", tolerance)]
    # In Python True == 1
    same = expected == actual and isinstance(expected, bool) == isinstance(actual, bool)
    if not same and isinstance(expected, float) and isinstance(actual, float):
        same = abs(expected - actual) <= tolerance
    return [] if same else [f"{path}: Python {short(expected)}, Java {short(actual)}"]


def lifetime_differences(expected: str | None, actual: str | None) -> list[str]:
    """max-age counts down between the two requests: allow a couple of seconds."""
    if expected and actual and "max-age=" in expected and "max-age=" in actual:
        (kind, seconds), (other, others) = expected.split("max-age="), actual.split("max-age=")
        if kind == other and abs(int(seconds) - int(others)) <= 2:
            return []
    return [] if expected == actual else [f".Cache-Control: Python {expected}, Java {actual}"]


def short(value: Any) -> str:
    text = json.dumps(value, ensure_ascii=False)
    return text if len(text) <= 80 else text[:77] + "..."


# -------------------------------------------------------------------- schemas


def operations(schema: dict[str, Any]) -> list[tuple[str, str]]:
    return [(method, path) for path, methods in sorted(schema["paths"].items()) for method in methods]


def operation_shape(schema: dict[str, Any], method: str, path: str) -> dict[str, Any]:
    operation = schema["paths"].get(path, {}).get(method, {})
    content = operation.get("responses", {}).get("200", {}).get("content", {})
    parameters = operation.get("parameters", [])
    return {
        "parameters": {p["name"]: {"in": p["in"], "required": p.get("required", False)} for p in parameters},
        "response": shape(next(iter(content.values()), {}).get("schema", {}), schema),
    }


def shape(node: dict[str, Any], schema: dict[str, Any]) -> Any:
    """Field names and types all the way down; how each generator writes "or null" doesn't matter."""
    if "$ref" in node:
        return shape(schema["components"]["schemas"][node["$ref"].split("/")[-1]], schema)
    for union in ("anyOf", "oneOf", "allOf"):
        if options := [option for option in node.get(union, []) if option.get("type") != "null"]:
            return shape(options[0], schema)
    if "properties" in node:
        return {name: shape(field, schema) for name, field in node["properties"].items()}
    if "items" in node:
        return [shape(node["items"], schema)]
    kinds = [node["type"]] if isinstance(node.get("type"), str) else node.get("type", [])
    values = node.get("enum") or ([node["const"]] if "const" in node else None)
    if values:
        return sorted(value for value in values if value is not None)
    return next((kind for kind in kinds if kind != "null"), "any")


# -------------------------------------------------------------------- servers


def ask(port: int, method: str, path: str) -> dict[str, Any]:
    request = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method, headers=ASKED_AT)
    try:
        response = urllib.request.urlopen(request, timeout=30)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        text = response.read().decode()
        headers = {name: response.headers.get(name) for name in HEADERS}
        headers["Content-Type"] = (headers["Content-Type"] or "").replace(" ", "").lower()
        if headers["Content-Type"].startswith("text/calendar"):  # stamped with the time of the answer
            body: Any = [line for line in text.split("\r\n") if not line.startswith("DTSTAMP:")]
        else:
            body = json.loads(text) if text else None
            if timestamp := TIMESTAMPS.get(path):
                body[timestamp] = "Z" if body[timestamp].endswith("Z") else body[timestamp]
        return {"status": response.status, **headers, "body": body}


def free_ports(count: int) -> list[int]:
    sockets = [socket.create_server(("127.0.0.1", 0)) for _ in range(count)]
    ports = [s.getsockname()[1] for s in sockets]
    for s in sockets:
        s.close()
    return ports


@contextlib.contextmanager
def server(command: list[Any], folder: Path, environment: dict[str, str]) -> Iterator[Callable[[str], None]]:
    """Run a server until the block ends, and give a function that waits until an address of it answers.
    What it prints is only shown when it doesn't start."""
    with tempfile.TemporaryFile() as output:
        process = subprocess.Popen(
            [str(part) for part in command], cwd=folder, env=environment, stdout=output, stderr=output
        )

        def wait_for(url: str) -> None:
            deadline = time.monotonic() + 60
            while True:
                with contextlib.suppress(OSError):
                    urllib.request.urlopen(url, timeout=2).close()
                    return
                if process.poll() is not None or time.monotonic() > deadline:
                    output.seek(0)
                    sys.exit(f"{command[:3]} didn't start:\n{output.read().decode(errors='replace')}")
                time.sleep(0.2)

        try:
            yield wait_for
        finally:
            process.terminate()
            process.wait()


if __name__ == "__main__":
    sys.exit(main())
