"""Serve the built web app (frontend/dist) from the API process.

Used by the single-container deployment: one origin for app and API, so the
service worker can cache API responses and no CORS is needed. Client-side
routes (/game/123, /standings, ...) fall back to index.html.
"""

from __future__ import annotations

import mimetypes
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".js")

# Must always be revalidated so new releases reach installed apps.
_NO_CACHE = {"index.html", "sw.js", "manifest.webmanifest", "registerSW.js"}


def _cache_control(relative: str) -> str:
    name = relative.rsplit("/", 1)[-1]
    if relative.startswith("assets/"):
        return "public, max-age=31536000, immutable"  # content-hashed file names
    if name in _NO_CACHE or name.startswith("workbox-"):
        return "no-cache"
    return "public, max-age=86400"


def mount_frontend(app: FastAPI, directory: Path) -> None:
    root = directory.resolve()
    index = root / "index.html"
    if not index.is_file():
        raise RuntimeError(f"No index.html in {root}; build the frontend first")

    @app.get("/{path:path}", include_in_schema=False)
    async def frontend(path: str) -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        if path:
            candidate = (root / path).resolve()
            if candidate.is_file() and candidate.is_relative_to(root):
                relative = candidate.relative_to(root).as_posix()
                return FileResponse(candidate, headers={"Cache-Control": _cache_control(relative)})
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
