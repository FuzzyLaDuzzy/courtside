# Courtside

A fast, installable basketball stats app: live scores, box scores, standings and player stats. One codebase runs in the browser, installs as an app on Windows, macOS, Android and iOS, and keeps working offline for pages you have already opened.

> Not affiliated with the NBA. Data and images from ESPN's public endpoints.

| Home (desktop) | Game (phone) |
| --- | --- |
| ![Home with live games and yesterday's results](docs/screenshots/desktop-home.png) | ![Game page on a phone](docs/screenshots/phone-game.png) |

<details>
<summary>More screenshots</summary>

| | |
| --- | --- |
| ![Box score and team comparison](docs/screenshots/desktop-game.png) | ![Player page with points trend](docs/screenshots/desktop-player.png) |
| ![Team page](docs/screenshots/desktop-team.png) | ![Standings](docs/screenshots/desktop-standings.png) |
| ![League leaders](docs/screenshots/desktop-players.png) | ![All teams](docs/screenshots/desktop-teams.png) |
| ![Search](docs/screenshots/desktop-search.png) | ![Light mode](docs/screenshots/desktop-game-light.png) |
| ![Home on a phone](docs/screenshots/phone-home.png) | ![Standings on a phone](docs/screenshots/phone-standings.png) |
| ![Leaders on a phone](docs/screenshots/phone-players.png) | ![Teams on a phone](docs/screenshots/phone-teams.png) |

Screenshots are generated from recorded data (`npm run screenshots`). ESPN images are blocked while capturing, so logos and headshots show the app's team-coloured initials fallback instead.
</details>

## Features

- **Home**: today's games with live score, quarter and clock (refreshing every 30 s), tip-off in your time zone, yesterday's results, a date strip and calendar picker. Your favorite teams' games come first.
- **Game**: score by quarter (with overtime), full box score for both teams, team comparison bars (FG%, 3P%, REB, AST, TOV), top performers. Before tip-off: season averages and team leaders.
- **Player**: bio, season averages with career comparison, last 10 games, points-per-game trend chart with a 5-game average.
- **Team**: record (home/road), standing, roster with headshots and injuries, last and next 5 games.
- **Teams**: all 30 teams by conference with record, seed and streak; follow any of them in one tap.
- **Players**: league leaders in 11 categories (points, rebounds, assists, steals, blocks, threes, shooting %, double-doubles, minutes), top 10 each, plus the players you follow.
- **Standings**: East/West with W-L, PCT, GB, streak, home/away, last 10; playoff and play-in zones.
- **Search**: teams match instantly as you type (nicknames like "sixers" or "dubs" work), players follow a moment later; full keyboard support.
- **Favorites**: follow teams and players; saved on the device.
- Violet, dark-first design with a light mode (the theme spreads in a circle from the toggle), skeleton loaders, pull-to-refresh on phones, clear empty, error and offline states.
- Motion: pages slide in, a game card grows into its game page, the active tab slides, lists rise in and re-order smoothly, live scores pop when they change, stats count up and charts draw in. Everything respects the system's "reduce motion" setting.

## Install it as an app

The app must be served over **HTTPS** to be installable (or from `localhost` on the same computer).

| Platform | How |
| --- | --- |
| Windows / macOS (Chrome, Edge) | Click **Install app** in the sidebar, or the install icon in the address bar |
| Android (Chrome) | Tap the install icon in the top bar, or menu ⋮ → **Install app** |
| iPhone / iPad (Safari) | Share → **Add to Home Screen** (the app shows these steps when you tap install) |
| macOS Safari | File → **Add to Dock** |

Once installed, every screen you have visited opens offline with the last data it loaded.

### Put it online (free, on Render)

The repository includes a [Render](https://render.com) Blueprint (`render.yaml`) and a single-container `Dockerfile` in which FastAPI serves both the API and the built web app from one address.

1. Sign in to Render with GitHub and allow it to access this repository.
2. **New → Blueprint**, pick the repository, **Apply**.
3. When the deploy finishes, open the `https://<service>.onrender.com` address it shows. Install it from there on any phone or computer.

On the free plan the service sleeps after ~15 minutes without visitors; the next visit wakes it in up to a minute (the app shows a "waking up the server" notice and installed copies open instantly from the offline cache meanwhile).

### Android APK

`frontend/android` is a [Capacitor](https://capacitorjs.com) project that bundles the web app. Point it at your deployed API and build:

```sh
cd frontend
echo VITE_API_BASE=https://<service>.onrender.com/api > .env.android
npm run build:android                      # web build + copy into the Android project
npm run android:assets                     # Courtside launcher icon and splash
cd android && ./gradlew assembleDebug       # needs Android Studio's JDK and SDK
# -> android/app/build/outputs/apk/debug/app-debug.apk
```

For a quick local-network test instead, use `VITE_API_BASE=http://<your-computer's-IP>:8765/api` and run the API with `uvicorn app.main:app --host 0.0.0.0 --port 8765`; the phone must then be on the same Wi-Fi.

You can also try the app on a phone on your Wi-Fi without building anything: run it on your computer and open `http://<your-computer's-IP>:5173` on the phone (browser only; installing needs HTTPS).

## Architecture

```
 Browser / installed PWA / Android shell ──/api──▶ FastAPI (cache + mapping) ──▶ ESPN public JSON
```

- **frontend/**: Vue 3, TypeScript, Vite, Tailwind CSS v4, Pinia, Vue Router, vite-plugin-pwa (Workbox). Talks only to `/api`.
- **backend/**: FastAPI. Fetches ESPN, maps it to small provider-neutral models, and caches the result.
  - `app/providers/espn/`: the only code that knows ESPN URLs and JSON shapes. To change data source, implement `app/providers/base.py::StatsProvider` and wire it up in `app/main.py`.
  - `app/parse.py`: defensive readers. A missing or oddly typed field becomes `null` instead of a crash.
  - `app/cache.py`: in-memory TTL cache. Concurrent requests share one upstream call, and if ESPN fails the last good response is served for up to 24 h.
  - `app/standings_calc.py`: win percentage and games behind are computed, not copied (tests check they match ESPN).
  - Images stay on ESPN's CDN (resized via its image service, ~10× smaller). None are bundled in the repo.

### Cache lifetimes

| Data | Server cache |
| --- | --- |
| Scoreboard / game with a live game (or one tipping off within 15 min) | 30 s |
| Upcoming games | until 15 min before tip-off, max 10 min |
| Finished games | 24 h |
| Standings, season averages, rosters, league leaders | 6 h |
| Player game log (last 10 games, points trend) | 30 min |
| Team schedule (last/next 5) | 15 min, 30 s while the team is playing or about to |
| Team list, player search | 24 h, 1 h |

The API sends `Cache-Control` with the remaining TTL (capped at 1 h). In the installed app, data requests go network-first with the last response kept for offline use; logos and headshots are cached for 30 days.

### League days

Games are grouped by **US Eastern date**, the way the league schedules them. "Today" rolls over at 6 am Eastern, so late West Coast games stay on today's slate. Tip-off times are shown in your own time zone, with the weekday added when that falls on a different calendar day (for example "Sun 1:00 AM" in Europe).

## Run it with Docker

```sh
docker compose up --build
```

Open <http://localhost:8080>. Set `COURTSIDE_PORT` to use a different port.

Single container (what Render runs): `docker build -t courtside . && docker run -p 8000:8000 courtside`, then open <http://localhost:8000>.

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

Open <http://localhost:5173>. The service worker only runs in production builds: `npm run build && npm run preview` (port 4173).

**Fixture mode**: start the API with `COURTSIDE_FIXTURES_DIR=tests/fixtures` and it serves recorded ESPN responses instead of calling ESPN (used by the end-to-end tests and screenshots).

## Tests and checks

```sh
# backend
cd backend
pytest                                  # mapping, caching, TTL policy, standings math, API, fixture mode
ruff check . && ruff format --check .

# frontend
cd frontend
npm test                                # unit tests (Vitest): dates, stats, colors, search, stores…
npm run lint && npm run typecheck
npm run build
npx playwright install chromium         # once
npm run test:e2e                        # Playwright on desktop (1440×900) and phone (Pixel 7)
npm run screenshots                     # regenerate docs/screenshots
```

The end-to-end tests run the real stack: the production build with its service worker, and the FastAPI backend in fixture mode. They cover every screen, favorites, keyboard search, the phone and desktop layouts, the manifest, and offline use of already-visited pages.

GitHub Actions runs all of the above (backend, frontend, end-to-end) and builds both Docker images on every push to `main` and on pull requests.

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
| `COURTSIDE_FIXTURES_DIR` | unset | Serve recorded responses from this folder instead of ESPN |
| `COURTSIDE_STATIC_DIR` | unset | Serve the built web app from this folder (single-container deploys) |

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
| `GET /api/leaders` | League leaders by category, top 10 each (percentages normalised to 0-100) |
| `GET /api/search?q=` | Players whose name starts with `q` (2+ characters) |
| `GET /api/health` | Liveness, provider, cache size |

Interactive docs: <http://localhost:8765/docs> while the API runs.

## Data source

ESPN's site APIs are public but **unofficial and undocumented**: they can change without notice. Every field is parsed defensively and covered by tests built from real responses (`backend/tests/fixtures`). If an endpoint moves, the fix lives in `backend/app/providers/espn/`.
