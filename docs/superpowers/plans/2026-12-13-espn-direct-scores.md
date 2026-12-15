# Scores Straight From ESPN (step 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The scores screen (home) gets its games and game-day calendar from ESPN directly, so the app opens with fresh scores in about a second whether or not the server is awake.

**Architecture:** A new `frontend/src/espn/` module: a fetch client for ESPN plus mappers ported one-to-one from `backend/app/providers/espn/mappers.py` and `backend/app/parse.py`. `api.scoreboard` and `api.calendar` in `frontend/src/api/index.ts` call it, falling back to the server on any failure except "not found". Golden files written by the server's Python mappers pin both copies to identical output, and the browser tests answer ESPN requests from the recorded fixtures through a fixture-mode-only server route.

**Tech Stack:** Vue 3 + TypeScript, Vitest (happy-dom), Playwright, FastAPI + Pydantic v2, pytest.

**Spec:** `docs/superpowers/specs/2026-12-13-espn-direct-design.md` (this plan is release step 1 of 3; steps 2 and 3 get their own plans after this one ships).

## Global Constraints

- ESPN bases, exactly as in `backend/app/config.py`: site `https://site.api.espn.com/apis/site/v2/sports/basketball/nba`, web `https://site.web.api.espn.com/apis`, core `https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba`.
- The TypeScript mappers' output must deep-equal the server's JSON for the same input: camelCase keys, `null` for every missing optional field, datetimes as Pydantic writes them (`2026-12-12T00:30:00Z`: seconds, no milliseconds, `Z`).
- Fallback: an ESPN failure of any kind except `not_found` (and a cancelled request) makes the same `api` call ask the server. A `not_found` is final.
- Only server requests count toward the "Waking up the server" banner (`trackSlow`); ESPN requests never do.
- ESPN client: 10 s timeout per attempt, 1 retry after 400 ms on a network error, timeout or HTTP 429/502/503/504 (as `backend/app/providers/espn/client.py`), HTTP 400 and 404 are `not_found`.
- No new dependencies. No Capacitor plugin or Android change.
- Lint with eslint only (`npm run lint`); never run prettier. Backend: `ruff check` and `ruff format --check`.
- Backend commands use `C:/Users/silva/AppData/Local/Temp/claude/s/850261216021/scratchpad/venv/Scripts/python.exe` (the backend's own `.venv` has no pytest); call it `$PY` below. Browser tests: `COURTSIDE_PYTHON=$PY npm run test:e2e`.
- No commits during execution: the owner says when to commit.

## Review Focus

1. The phone is offline at start: ESPN fails, then the server fails. Expected: the saved games stay on screen and the error is `offline` (one server attempt, no endless spinner).
2. ESPN is slow but not failing (one 10 s timeout, a retry, then the server): the saved copy must stay on screen the whole time, with no blank screen and no "waking up" banner until the server request is the slow one.
3. A day where ESPN has an event with no date, or a malformed event: the dateless game is listed last and the malformed one is skipped, exactly as the server does (pinned by the ported `test_mappers.py` cases).
4. An early request (started by `index.html`) that failed: the client must ask ESPN again normally instead of passing the failure on.
5. A refresh (`fresh: true`, from polling or pull-to-refresh) must not be answered from the browser's HTTP cache.

---

### Task 1: Server side: golden files and an ESPN stand-in for browser tests

**Files:**
- Create: `backend/tests/espn_golden.py`
- Create: `backend/tests/test_espn_golden.py`
- Create: `frontend/src/espn/golden/*.json` (written by the script)
- Modify: `backend/app/main.py`, `backend/tests/test_fixture_mode.py`, `backend/tests/test_api.py`

**Interfaces:**
- Produces: golden files `frontend/src/espn/golden/<case>.json`, each `{"fixture": "<file name without .json>", "mapper": "<name>", "args": [...], "output": <server JSON>}`. Cases for this step: `scoreboard_final` (mapper `scoreboard`, args `["20261127"]`), `scoreboard_live` (`scoreboard`, `["20261127"]`), `scoreboard_pre` (`scoreboard`, `["20261128"]`), `calendar` (mapper `calendar`, fixture `scoreboard_live`, args `[]`). The dates are the league days of each fixture's games.
- Produces: `GET /api/_fixtures/espn?url=<full ESPN URL with its query>` returning the raw recorded JSON that `FixtureEspnClient.get_json(url, params)` gives (404 when it raises `NotFound`). Mounted only when `settings.fixtures_dir` is set.

- [ ] **Step 1: Write the failing tests**

```python
# backend/tests/test_espn_golden.py
def test_golden_files_are_current():
    for case in espn_golden.CASES:
        path = espn_golden.GOLDEN_DIR / f"{case.name}.json"
        assert json.loads(path.read_text(encoding="utf-8")) == espn_golden.render(case), (
            f"{path.name} is out of date: run `python -m tests.espn_golden` in backend/"
        )

# backend/tests/test_fixture_mode.py (new tests; `client` is that file's fixture-mode client)
def test_espn_stand_in_serves_recorded_json(client):
    url = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20261127"
    body = client.get("/api/_fixtures/espn", params={"url": url}).json()
    assert len(body["events"]) == 4  # raw ESPN shape (scoreboard_final), not the app's

def test_espn_stand_in_404s_for_unknown_urls(client):
    url = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/99999"
    assert client.get("/api/_fixtures/espn", params={"url": url}).status_code == 404

# backend/tests/test_api.py (new test; `client` there is the normal, respx-backed app)
def test_espn_stand_in_is_absent_outside_fixture_mode(client):
    assert client.get("/api/_fixtures/espn", params={"url": "https://x"}).status_code == 404
```

- [ ] **Step 2: Run them to see them fail**

Run: `$PY -m pytest tests/test_espn_golden.py tests/test_fixture_mode.py -q` in `backend/`
Expected: FAIL (`ModuleNotFoundError: tests.espn_golden`, 404 from the stand-in route)

- [ ] **Step 3: Implement `backend/tests/espn_golden.py`**

`GOLDEN_DIR = <repo>/frontend/src/espn/golden`; `CASES: list[Case]` with `Case(name, fixture, mapper, args)`; `render(case) -> dict` loads the fixture, calls `mappers.map_scoreboard(raw, *args)` / `mappers.map_calendar(raw)`, and returns the whole golden object with `output = model.model_dump(mode="json", by_alias=True)`; `main()` writes every case (2-space indent, trailing newline) and runs under `python -m tests.espn_golden`.

- [ ] **Step 4: Add the stand-in route in `backend/app/main.py`**

Inside `create_app`, only when `settings.fixtures_dir`: `GET /api/_fixtures/espn` splits `url` into base and query params (`urllib.parse`), awaits the app's `FixtureEspnClient.get_json(base, params)` and returns it; `NotFound` becomes 404.

- [ ] **Step 5: Write the golden files and run the tests**

Run: `$PY -m tests.espn_golden` then `$PY -m pytest -q` and `$PY -m ruff check . && $PY -m ruff format --check .` in `backend/`
Expected: 4 golden files written; all tests pass; ruff clean.

---

### Task 2: The ESPN client

**Files:**
- Create: `frontend/src/espn/client.ts`, `frontend/src/espn/client.spec.ts`
- Modify: `frontend/src/api/client.ts` (export `takeEarly` and `awaitEarly`, unchanged otherwise)

**Interfaces:**
- Consumes: `ApiError`, `RequestOptions`, `buildUrl`, `takeEarly(url)`, `awaitEarly(promise, timeoutMs, signal?)` from `@/api/client`.
- Produces: `export const ESPN_SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'` and `export function espnJSON(url: string, params?: Record<string, string | number | undefined>, options?: RequestOptions): Promise<unknown>`. The full URL with params is built with `buildUrl('', params, url)`, so it matches the key `index.html` uses for early requests (Task 5).

- [ ] **Step 1: Write the failing tests** (`client.spec.ts`, style of `src/api/client.spec.ts`)

```ts
it('returns ESPN JSON and never counts toward the slow-server banner')  // fetch called once; slowRequests stays 0 past 5 s (fake timers)
it('asks for a fresh copy when fresh is set')         // fetch init has cache: 'no-cache'
it.each([[400], [404]])('maps HTTP %i to not_found without retrying')   // fetch called once, kind 'not_found'
it.each([[429], [502], [503], [504]])('retries HTTP %i once, then fails as server')  // 2 calls, kind 'server'
it('retries a network error once, then reports offline when the device is offline')  // navigator.onLine false → kind 'offline'
it('gives up an attempt after 10 seconds')            // fake timers: kind 'timeout' after 2 attempts
it('takes over a request index.html already started') // window.__courtsideEarly[url] resolves → fetch not called
it('asks ESPN itself when that early request failed') // early rejects → fetch called once, result returned
it('reports an unreadable response as a server error') // 200 with body 'not json' → kind 'server'
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/espn/client.spec.ts` in `frontend/`
Expected: FAIL (cannot resolve `./client`)

- [ ] **Step 3: Implement `espnJSON` in `frontend/src/espn/client.ts`**

Mirror `request()` in `src/api/client.ts` (timeout via `AbortController`, `signal` forwarding, offline check) without `trackSlow`, with the retry rules from Global Constraints. Send no custom headers: a plain GET needs no CORS preflight.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/espn/client.spec.ts src/api/client.spec.ts`
Expected: PASS

---

### Task 3: Scoreboard and calendar mappers, held to the golden files

**Files:**
- Create: `frontend/src/espn/parse.ts`, `frontend/src/espn/parse.spec.ts`
- Create: `frontend/src/espn/mappers.ts`, `frontend/src/espn/mappers.spec.ts`
- Create: `frontend/src/espn/golden.spec.ts`

**Interfaces:**
- Consumes: golden files from Task 1; types `Scoreboard`, `Calendar`, `GameSummary`, `GameStatus`, `GameTeam`, `Leader`, `TeamRef` from `@/api/types`.
- Produces (`parse.ts`): `dig(obj: unknown, ...path: (string | number)[]): unknown`, `asList`, `asDict`, `dicts`, `toStr`, `toInt`, `toBool`, `toDatetime(value: unknown): string | null` (ISO `YYYY-MM-DDTHH:MM:SSZ` in UTC), `toColor`. Same semantics as `backend/app/parse.py`.
- Produces (`mappers.ts`): every function of `backend/app/providers/espn/mappers.py`, camelCased (`sizedImage`, `positionAbbr`, `pickLogo`, `mapTeam`, `mapStatus`, `mapLeader`, `mapCompetitor`, `mapEvent`, …), ending in `mapScoreboard(raw: unknown, date: string): Scoreboard` and `mapCalendar(raw: unknown): Calendar`. Step 2's game-page mappers build on these.

- [ ] **Step 1: Write the failing tests**

- `parse.spec.ts`: the 10 cases of `backend/tests/test_parse.py` for the helpers listed above, same inputs and expected values.
- `mappers.spec.ts`: the 16 cases of `backend/tests/test_mappers.py`, same inputs and expected values (camelCase keys, `null` for `None`), plus `it('lists a dateless game last and skips a malformed event')`: `mapScoreboard({ events: [eventWithoutDate, 'junk', eventAt('2026-11-28T00:30Z'), eventAt('2026-11-28T00:00Z')] }, '20261127').games.map((g) => g.date)` equals `['2026-11-28T00:00:00Z', '2026-11-28T00:30:00Z', null]` (build the events by copying one from the `scoreboard_final` fixture and changing `date`).
- `golden.spec.ts`:

```ts
const goldens = import.meta.glob<{ fixture: string; mapper: 'scoreboard' | 'calendar'; args: string[]; output: unknown }>(
  './golden/*.json', { eager: true, import: 'default' })
const fixtures = import.meta.glob('../../../backend/tests/fixtures/*.json', { eager: true, import: 'default' })

it.each(Object.entries(goldens))('%s matches the server', (_, golden) => {
  const raw = fixtures[`../../../backend/tests/fixtures/${golden.fixture}.json`]
  const output = golden.mapper === 'scoreboard' ? mapScoreboard(raw, golden.args[0]!) : mapCalendar(raw)
  expect(output).toEqual(golden.output)
})
it('covers every golden file the server wrote')  // Object.keys(goldens).length === 4
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/espn`
Expected: FAIL (cannot resolve `./parse` / `./mappers`)

- [ ] **Step 3: Port `parse.ts` then `mappers.ts`** one function at a time from the Python, keeping names (camelCased), order and comments. Sorting in `mapScoreboard`: dateless games last, then by date (ISO strings sort chronologically).

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/espn && npm run typecheck`
Expected: PASS, no type errors.

---

### Task 4: `api.scoreboard` and `api.calendar` from ESPN, with the server as fallback

**Files:**
- Create: `frontend/src/espn/index.ts`, `frontend/src/api/index.spec.ts`
- Modify: `frontend/src/api/index.ts`

**Interfaces:**
- Consumes: `espnJSON`, `ESPN_SITE` (Task 2); `mapScoreboard`, `mapCalendar` (Task 3).
- Produces: `export const espn = { scoreboard(date: string, options?: RequestOptions): Promise<Scoreboard>, calendar(options?: RequestOptions): Promise<Calendar> }` (scoreboard: `${ESPN_SITE}/scoreboard` with `{ dates: date }`; calendar: the same URL with no params). In `api/index.ts`: `function direct<T>(fromEspn: () => Promise<T>, fromServer: () => Promise<T>, signal?: AbortSignal): Promise<T>` applying the fallback rule; `api.scoreboard` and `api.calendar` use it. The doc comment on `api` changes to say which calls go to ESPN.

- [ ] **Step 1: Write the failing tests** (`api/index.spec.ts`, fetch stubbed by URL)

```ts
it('gets a day of scores from ESPN')        // ESPN answers the scoreboard_final fixture → equals golden scoreboard_final.output; no /api/ request
it('asks the server when ESPN fails')       // ESPN 503 twice → /api/scoreboard?date=20261127 answered → its body returned
it('asks the server when ESPN cannot be reached')   // ESPN fetch rejects twice → server answers
it('does not ask the server when ESPN has no such day')  // ESPN 404 → rejects not_found; no /api/ request
it('reports offline after one server try when nothing can be reached')  // navigator.onLine false, all fetches reject → kind 'offline', 1 server call
it('gets the game-day calendar from ESPN')  // ESPN scoreboard without dates → equals golden calendar.output
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/api/index.spec.ts`
Expected: FAIL (scoreboard still requested from `/api/scoreboard`)

- [ ] **Step 3: Implement `espn` in `src/espn/index.ts` and `direct` in `src/api/index.ts`; switch `api.scoreboard` and `api.calendar` to `direct(...)`.**

- [ ] **Step 4: Run all unit tests**

Run: `npm run lint && npm run typecheck && npm test`
Expected: all pass.

---

### Task 5: Early start-up requests go to ESPN

**Files:**
- Modify: `frontend/vite.config.ts` (`fasterFirstScreen`'s inline script)

**Interfaces:**
- Consumes: the URL format of Task 2: `${ESPN_SITE}/scoreboard?dates=YYYYMMDD` for today and yesterday (league day, as computed there now) and `${ESPN_SITE}/scoreboard` for the calendar; `window.__courtsideEarly` keyed by those full URLs. Import `ESPN_SITE` from `src/espn/client.ts` into the config instead of repeating it.

- [ ] **Step 1: Change the script** to fetch those three ESPN URLs (plain GET, no headers) instead of the three `/api` paths. Nothing else in the script changes.

- [ ] **Step 2: Check the built page**

Run: `npx vite build` then `grep -c "site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard" dist/index.html`
Expected: the build succeeds and the count is at least 1; `dist/index.html` no longer contains `/scoreboard?date=`. Task 6's browser test proves the early requests are taken over.

---

### Task 6: Browser tests answer ESPN from the recorded fixtures

**Files:**
- Modify: `frontend/e2e/fixtures.ts`, `frontend/e2e/home.spec.ts`

**Interfaces:**
- Consumes: the stand-in route `GET /api/_fixtures/espn?url=` (Task 1), reachable through the preview's `/api` proxy at the project's `baseURL`.

- [ ] **Step 1: Route ESPN in the shared fixture.** In `context`, route `/^https:\/\/(site|site\.web|sports\.core)\.api\.espn\.com\//` to `route.fetch({ url: new URL('/api/_fixtures/espn?url=' + encodeURIComponent(request.url()), baseURL) })` and fulfill with that response plus `access-control-allow-origin: *`. Take `baseURL` from the test's options.

- [ ] **Step 2: Write the failing tests in `home.spec.ts`**

```ts
test('the scores come straight from ESPN, asked once each', ...)
// record requests from page load: no /api/scoreboard or /api/calendar; each ESPN scoreboard URL requested at most once
// (the early request is taken over, not repeated); game cards visible
test('when ESPN cannot be reached, the scores come from the server', ...)
// page.route the ESPN hosts to abort → game cards still visible; an /api/scoreboard request was made
```

Rewrite `'while the server is slow, shows the games saved on the last visit'` as `'while the server is slow, the scores still arrive straight away'`: delay `**/api/**` by 8 s, reload, game cards visible within 2 s, and the cards for `FIXTURES.finalDay` show the final score from ESPN (not a saved copy).

- [ ] **Step 3: Run them**

Run: `COURTSIDE_PYTHON=$PY npx playwright test home`
Expected: PASS on desktop and phone. These tests check Tasks 4–5 in the real page, so they pass from the start. To see that they can fail, temporarily point `api.scoreboard` back at the server and watch `'the scores come straight from ESPN, asked once each'` fail.

- [ ] **Step 4: Run every check**

Run in `backend/`: `$PY -m pytest -q`, `$PY -m ruff check .`, `$PY -m ruff format --check .`
Run in `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`, `COURTSIDE_PYTHON=$PY npm run test:e2e`
Expected: everything passes; the e2e run has only the 2 skips it has today.

- [ ] **Step 5: Measure the start on live data**

Start the `prod-local` preview (port 8780, rebuilt `dist`). With the server asleep or not, open `/` at phone size and confirm in the network log that the scores load from `site.api.espn.com` with no `/api/scoreboard` request, and game cards appear within about a second.
