# Courtside

A fast, installable basketball stats app: live scores, box scores, standings and player stats, built as a Progressive Web App you can add to your desktop or phone home screen from one codebase.

> Not affiliated with the NBA. Data and images from ESPN's public endpoints.

## Status

| Phase | Scope | State |
| --- | --- | --- |
| 1 | Project setup, data layer, Home | ✅ done |
| 2 | Game and Player pages | ✅ done |
| 3 | Team, Standings, Search | ✅ done |
| 4 | Favorites, PWA install, polish, end-to-end tests, screenshots | ⏳ next |

## Architecture

```
 Browser (Vue 3 PWA) ──/api──▶ FastAPI (cache + mapping) ──▶ ESPN public JSON
```

- **frontend/**: Vue 3, TypeScript, Vite, Tailwind CSS v4, Pinia, Vue Router. Talks only to `/api`.
- **backend/**: FastAPI. Fetches ESPN, maps it to small provider-neutral models, and caches the result.
  - `app/providers/espn/`: the only code that knows ESPN URLs and JSON shapes. To change data source, implement `app/providers/base.py::StatsProvider` and wire it up in `app/main.py`.
  - `app/parse.py`: defensive readers. A missing or oddly typed field becomes `null` instead of a crash.
  - `app/cache.py`: in-memory TTL cache. Concurrent requests share one upstream call, and if ESPN fails the last good response is served for up to 24 h.
  - Images stay on ESPN's CDN (resized via its image service, ~10× smaller). None are bundled in the repo.

### Cache lifetimes

| Data | TTL |
| --- | --- |
| Scoreboard / game with a live game (or one tipping off within 15 min) | 30 s |
| Upcoming games | until 15 min before tip-off, max 10 min |
| Finished games | 24 h |
| Standings, season averages, rosters | 6 h |
| Player game log (last 10 games, points trend) | 30 min |
| Team schedule (last/next 5) | 15 min, 30 s while the team is playing or about to |
| Team list, player search | 24 h, 1 h |

The API also sends `Cache-Control` with the remaining TTL (capped at 1 h), so browsers reuse responses for the same amount of time.

### League days

Games are grouped by **US Eastern date**, the way the league schedules them. "Today" rolls over at 6 am Eastern, so late West Coast games stay on today's slate. Tip-off times are shown in your own time zone, with the weekday added when that falls on a different calendar day (for example "Sun 1:00" in Europe).

## Run it with Docker

```sh
docker compose up --build
```

Open <http://localhost:8080>. Set `COURTSIDE_PORT` to use a different port.

## Local development

Requirements: Python 3.12+, Node 20.13+ (Node 22 LTS recommended).

**API** (port 8765):

```sh
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8765
```

**Web app** (port 5173, proxies `/api` to the API):

```sh
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. To point the dev server at a different API: `COURTSIDE_API=http://127.0.0.1:9000 npm run dev`.

## Tests and checks

```sh
# backend
cd backend
pytest
ruff check . && ruff format --check .

# frontend
cd frontend
npm test            # unit tests (Vitest)
npm run lint        # ESLint
npm run typecheck   # vue-tsc
npm run build
```

GitHub Actions runs all of the above, then builds both Docker images, on every push to `main` and on pull requests.

## Configuration

Backend settings come from environment variables prefixed `COURTSIDE_` (see `backend/app/config.py`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `COURTSIDE_CORS_ORIGINS` | `["http://localhost:5173", …]` | Allowed browser origins (JSON list) |
| `COURTSIDE_HTTP_TIMEOUT` | `10` | Upstream timeout in seconds |
| `COURTSIDE_TTL_LIVE` | `30` | Live data TTL (seconds) |
| `COURTSIDE_TTL_FINAL` | `86400` | Finished game TTL |
| `COURTSIDE_TTL_STANDINGS` | `21600` | Standings TTL |
| `COURTSIDE_STALE_GRACE` | `86400` | How long stale data may be served if ESPN is down |

Frontend: `VITE_API_BASE` (default `/api`) if the API is hosted on another origin.

## API

| Endpoint | Returns |
| --- | --- |
| `GET /api/scoreboard?date=YYYYMMDD` | Games for a league day (defaults to today) |
| `GET /api/calendar` | Days of the season that have games |
| `GET /api/games/{id}` | Line score, box score for both teams, team stats, leaders (season averages before tip-off) |
| `GET /api/players/{id}` | Bio, season and career averages, this season's games (newest first) |
| `GET /api/teams` | All 30 teams (used for instant team search) |
| `GET /api/teams/{id}` | Record, roster, last 5 and next 5 games |
| `GET /api/standings` | East/West tables; win % and games behind are computed, not copied |
| `GET /api/search?q=` | Players whose name starts with `q` (2+ characters) |
| `GET /api/health` | Liveness and cache size |

Interactive docs: <http://localhost:8765/docs> while the API runs.

## Data source

ESPN's site APIs are public but **unofficial and undocumented**: they can change without notice. Every field is parsed defensively and covered by tests built from real responses (`backend/tests/fixtures`). If an endpoint moves, the fix lives in `backend/app/providers/espn/`.
