# The Other Everyday Screens Straight From ESPN (step 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The player page, team page, full schedule, teams list, standings, leaders and search come from ESPN directly, so no everyday screen waits for a sleeping server.

**Architecture:** Port the server's remaining screen mappers (`teams.py`, `standings_calc.py`, `leaders.py`, the rest of `athletes.py`) to `frontend/src/espn/`, one TypeScript file per Python module. `espn/index.ts` gains one function per screen. Each does what the server's `EspnProvider` and `StatsService` do for that screen: the same ESPN requests, the same "missing is fine" rules, the same assembly (the team page's last and next five, the player's bio plus game log). `api` switches each screen to step 1's `direct()` fallback. The golden files learn to take several fixtures and list outputs, and gain eight cases.

**Tech Stack:** Vue 3 + TypeScript, Vitest (happy-dom), Playwright, FastAPI + Pydantic v2, pytest.

**Spec:** `docs/superpowers/specs/2026-12-13-espn-direct-design.md` (release step 3 of 3). It builds on step 2, `docs/superpowers/plans/2026-12-13-espn-direct-game.md`, on branch `feat/espn-direct-game` (PR #21, stacked on #19). This branch, `feat/espn-direct-screens`, starts from it.

## Global Constraints

- Step 1's and step 2's Global Constraints all still hold. In short: identical JSON (camelCase, `null` for every missing optional field), the fallback rule, ESPN never counting toward the "Waking up the server" banner, no new dependencies, eslint only (never prettier), ruff for the backend, `$PY` = `C:/Users/silva/AppData/Local/Temp/claude/s/850261216021/scratchpad/venv/Scripts/python.exe`, and no commits during execution.
- One TypeScript file per Python module, same function order, names camelCased: `teams.ts`, `standingsCalc.ts`, `leaders.ts`, and the rest of `athletes.ts`.
  - `map_divisions` stays server-only: only the season sim uses it.
  - Careers, past seasons, team seasons, the matchup sim, ratings, AI and the calendar feed stay on the server.
- ESPN bases, as in `backend/app/config.py`:
  - `ESPN_SITE` (exists).
  - New `ESPN_WEB = 'https://site.web.api.espn.com/apis'` in `urls.ts`.
  - Leaders: `ESPN_SITE` with `/apis/site/v2/` replaced by `/apis/site/v3/`, plus `/leaders`.
- Where Python and JavaScript differ, follow Python. Step 2's rules, plus:
  - `to_x(v, default)` → `toX(v) ?? default`.
  - `a or b` on dicts or lists → `truthy(a) ? a : b`. On two `toStr` results it is `??`, since `toStr` never returns `''`.
  - `MAP.get(str(x))`: only a string can match, since Python's `str()` of anything else never equals a key. Look it up with `Object.hasOwn`, so `'constructor'` never matches.
  - Sorting text: compare with `<` (code units), never `localeCompare`. Python compares code points; the two agree on these names.
  - `sorted(..., reverse=True)` keeps equal items in their original order. Sort with the reversed comparator; never sort and then `.reverse()`.
  - `min`/`max` with a key keep the first of equals.
  - Dates from `toDatetime` all have one fixed UTC form, so string order is time order. Sub-second times would break that, and ESPN sends none: mark it with a `ponytail:` comment.
  - `f"{x:.1f}"` → `pyRound(x, 1).toFixed(1)`. `toFixed` rounds exact ties away from zero: Python writes 62.25 as `"62.2"`, `(62.25).toFixed(1)` gives `"62.3"`.

## Review Focus

1. **A player with a bio but no stats yet** (a rookie before his first game): ESPN answers 404 for the overview and the game log. The page shows the bio with no averages and no games, with no server request. Pinned in Task 3.
2. **An id ESPN doesn't know** (an old link to a player, a team, or a team's schedule): "not found" right away, with no server request and no retry. Pinned in Task 3.
3. **The playoff schedule**, empty or failing most of the year: the team page and schedule still load. Pinned in Task 3.
4. **A leader percentage on an exact tie** (62.25): the app shows the server's `"62.2"`. Pinned in Task 2.
5. **Search as typed** (`"  LE "`, or a 51-character query the server turns away): the app asks ESPN for the server's normalized query `le`. Queries outside 2–50 characters go to the server, which answers as it does today. Pinned in Task 3.

---

### Task 1: Teams, standings and search mappers

**Files:**
- Create: `frontend/src/espn/teams.ts`, `standingsCalc.ts`, `teams.spec.ts`, `standingsCalc.spec.ts`
- Create (written by the script): `frontend/src/espn/golden/teams.json`, `team_overview.json`, `team_schedule.json`, `standings.json`, `search.json`
- Modify: `backend/tests/espn_golden.py`, `frontend/src/espn/golden.spec.ts`, and the 7 existing golden files (rewritten by the script)

**Interfaces:**
- Consumes: step 1's `parse.ts` and `mappers.ts` (`mapTeam`, `mapEvent`, `athleteHeadshot`, `sizedImage`, `HEADSHOT_SMALL`, `positionAbbr`).
- Produces:
  - `standingsCalc.ts`: `winPct(wins, losses): number | null`, `gamesBehind(wins, losses, leaderWins, leaderLosses): number`, and `rank(entries: StandingsEntry[]): StandingsEntry[]`. Like Python, `rank` fills `winPct` and `gamesBehind` on the entries it is given.
  - `teams.ts`:
    - `mapTeamList(raw): TeamRef[]`;
    - `type TeamOverview = Omit<TeamDetail, 'lastGames' | 'nextGames'>` and `mapTeamOverview(teamRaw, rosterRaw): TeamOverview | null`;
    - `mapSchedule(...raws: unknown[]): GameSummary[]`;
    - `mapStandings(raw): [string | null, ConferenceStandings[]]`;
    - `mapPlayerSearch(raw): PlayerHit[]`.
  - Golden files: each now has `"fixtures": [...]` (a list) in place of `"fixture"`. `render` passes every fixture, then the args, to the mapper.

- [ ] **Step 1: Teach the golden files several fixtures and list outputs.**
  - In `espn_golden.py`:
    - `Case.fixtures: tuple[str, ...]` replaces `fixture`.
    - `render` loads each fixture and calls `MAPPERS[case.mapper](*raws, *case.args)`.
    - It writes `"fixtures": list(case.fixtures)` and an `output` of `pydantic_core.to_jsonable_python(result, by_alias=True)`. For a model this is the same JSON as `model_dump(mode="json", by_alias=True)` (checked); lists and tuples become arrays.
  - Add `MAPPERS`: `"teams": teams.map_team_list`, `"team_overview": teams.map_team_overview`, `"schedule": teams.map_schedule`, `"standings": teams.map_standings`, `"search": teams.map_player_search`.
  - Add `CASES`: `teams` (`teams`), `team_overview` (`team`, `team_roster`), `team_schedule` (`team_schedule`, mapper `schedule`), `standings` (`standings`), `search` (`search_players`).
  - Run `$PY -m tests.espn_golden` in `backend/`. Expected: it writes 12 files. `git diff` on the 7 old ones shows only the `fixture` → `fixtures` change.
  - Run `$PY -m pytest tests/test_espn_golden.py -q`. Expected: PASS.
- [ ] **Step 2: Write the failing tests.**
  - `golden.spec.ts`: read `fixtures`, call each mapper with every fixture, then the args. Expect 12 golden files.
  - `standingsCalc.spec.ts`, from `backend/tests/test_teams.py`: `test_win_pct`, `test_games_behind` (all 4 parameters), `test_rank_falls_back_to_record_without_seeds`, `test_rank_ignores_duplicate_seeds`. Build each entry with a small helper: a full `StandingsEntry` with every optional field `null`.
  - `teams.spec.ts`: every other case of `test_teams.py`. `test_computed_pct_and_gb_agree_with_upstream` uses `Math.abs(a - b) <= 0.0006` for the percentage and `toBeCloseTo` for games behind.
- [ ] **Step 3: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL (the new modules are missing; the 5 new goldens have no mapper).
- [ ] **Step 4: Port `standings_calc.py`, then `teams.py`** (all of it but `map_divisions`).
  - `win_pct` rounds with `pyRound(wins / games, 3)`.
  - `_entry`'s stat name is `stat.name` if truthy, else `stat.type`. Only a string is looked up, with `Object.hasOwn`. The entry starts from every optional field `null`, and `wins`/`losses` `0`.
  - `map_schedule` keeps a game's first position when a later response repeats it (a `Map`, as in step 2). Then it sorts by date, games without one last.
  - `map_standings` sorts East first, then by name.
- [ ] **Step 5: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS, all 12 goldens equal.

---

### Task 2: Player and leaders mappers

**Files:**
- Modify: `frontend/src/espn/athletes.ts`, `athletes.spec.ts`, `backend/tests/espn_golden.py`, `frontend/src/espn/golden.spec.ts`
- Create: `frontend/src/espn/leaders.ts`, `leaders.spec.ts`, and (written by the script) `golden/player_overview.json`, `player_gamelog.json`, `leaders.json`

**Interfaces:**
- Consumes: `statLine` (step 2), the parse and mapper helpers, `pyRound`.
- Produces:
  - `athletes.ts`:
    - `HEADSHOT_LARGE = [520, 378] as const`;
    - `mapProfile(raw): PlayerProfile | null`;
    - `type PlayerOverview = Omit<PlayerDetail, 'games'>` and `mapOverview(athleteRaw, overviewRaw): PlayerOverview | null`;
    - `mapGamelog(raw): PlayerGame[]`.
    - Also the private `_injury`, which step 2 left out.
  - `leaders.ts`: `CATEGORIES`, `ORDER`, `PERCENT_KEYS`, `mapLeaders(raw): LeagueLeaders`.

- [ ] **Step 1: Add the golden cases.**
  - `MAPPERS`: `"player_overview": athletes.map_overview`, `"gamelog": athletes.map_gamelog`, `"leaders": leaders.map_leaders`.
  - `CASES`: `player_overview` (`athlete`, `athlete_overview`), `player_gamelog` (`athlete_gamelog`, mapper `gamelog`), `leaders` (`leaders`).
  - Run `$PY -m tests.espn_golden`, then `$PY -m pytest tests/test_espn_golden.py -q`. Expected: 15 files written; PASS.
- [ ] **Step 2: Write the failing tests.**
  - `golden.spec.ts`: dispatch the three new mappers. Expect 15 files.
  - `athletes.spec.ts`: every case of `backend/tests/test_athletes.py`.
  - `leaders.spec.ts`:
    - every case of `test_leaders.py` except `test_leaders_endpoint`, which becomes an API test in Task 3;
    - `it('writes a tie the way Python does')`: a `3PointPct` leader with `value: 62.25` gives `(62.25, "62.2")` (checked against Python 3.13).
- [ ] **Step 3: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL.
- [ ] **Step 4: Port the rest of `athletes.py`, then `leaders.py`.**
  - `_averages` zips to the shorter list; a later name for the same field wins (`threePointFieldGoalPct` after `threePointPct`).
  - `map_overview` falls back to the first split that is not the career split, compared by identity (`!==`).
  - `_game`'s `team_score` is the home score when `home` is true, the away score when it is false, and `null` when unknown. The same goes for `opponent_score`, the other way round.
  - `map_gamelog` sorts dated games newest first, undated last. Equal dates keep their order (Python's `reverse=True`).
  - The leaders' rank is the place in ESPN's list of dicts, counting entries later dropped for having no athlete id.
- [ ] **Step 5: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS.

---

### Task 3: Every everyday screen from ESPN, with the server as fallback

**Files:**
- Modify: `frontend/src/espn/urls.ts`, `frontend/src/espn/index.ts`, `frontend/src/api/index.ts`, `frontend/src/api/index.spec.ts`

**Interfaces:**
- Consumes: `espnJSON`, `direct()`, `ApiError`, and Tasks 1–2.
- Produces, on `espn` (each takes `options?: RequestOptions` and passes it to every request), following `provider.py` and `service.py`:
  - `teams()`: `GET {SITE}/teams` → `{ teams: mapTeamList(raw) }`.
  - `team(id)` and `teamSchedule(id)` share four requests, made at once:
    - the requests: `{SITE}/teams/{id}`, `…/roster`, `…/schedule`, `…/schedule?seasontype=3`;
    - collect them with `Promise.allSettled`, then judge in the server's order:
      - a failed team request is thrown;
      - a roster that is "not found" counts as `{}`; any other roster failure is thrown;
      - a failed regular schedule is thrown;
      - the playoff schedule counts as `{}` on any failure;
    - `mapTeamOverview` returning `null` throws `ApiError('not_found')`;
    - `team` adds `lastGames`, the last 5 games with state `post` (newest first), and `nextGames`, the first 5 in `in`/`pre`/`postponed`;
    - `teamSchedule` returns `{ team: overview.team, games }`.
  - `player(id)`, three requests at once, judged in this order:
    - the requests: `{WEB}/common/v3/sports/basketball/nba/athletes/{id}`, `…/overview` and `…/gamelog`;
    - a failed athlete request is thrown;
    - an overview that is "not found" counts as `{}`; any other overview failure is thrown;
    - a game log that is "not found" means no games (`[]`); any other game-log failure is thrown;
    - `mapOverview` returning `null` throws `ApiError('not_found')`;
    - the result is `{ ...overview, games }`.
  - `standings()`: `GET {WEB}/v2/sports/basketball/nba/standings` → `{ season, conferences }`. No conferences throws `ApiError('server', 'ESPN standings had no conferences')`.
  - `leaders()`: `GET` the leaders URL → `mapLeaders(raw)`. No categories throws `ApiError('server', 'ESPN leaders had no categories')`.
  - `search(q)`:
    - A `q` outside 2–50 characters throws `ApiError('server')`, so the server answers as it does today (422).
    - Otherwise `key = q.toLowerCase().split(/\s+/).filter(Boolean).join(' ')` (as in `plays.ts`).
    - It requests `GET {WEB}/common/v3/search?query={key}&limit=12&mode=prefix&type=player&sport=basketball&league=nba` and returns `{ query: key, players: mapPlayerSearch(raw) }`.
  - `api.player`, `teams`, `team`, `teamSchedule`, `standings`, `leaders` and `search` each become `direct(() => espn.x(…, options), () => getJSON(…same as now…), options?.signal)`. The doc comment says the everyday screens come from ESPN, and names what stays on the server.

- [ ] **Step 1: Write the failing tests** in `api/index.spec.ts`.
  - **Test helper**: `stubFetch` treats `site.web.api.espn.com` as ESPN too. `espn` may also be a function of the URL, for screens with several requests.
  - **Player**, ported from `test_api.py`:
    - `it('gets a player from ESPN')`: the name is Jalen Brunson; `averages.points` 26.2 and `averages.fgPct` 42.7; 19 games, the first with `opponentScore` 108. The three athlete URLs are each asked once; the server is never asked.
    - `it('shows a player without stats or games')`: overview and game log 404 → `averages` null, `games` `[]`, no server call.
    - `it('does not ask the server for a player ESPN does not know')`: every ESPN request 404 → rejects `not_found`, no server call.
    - `it('asks the server for a player when ESPN fails')`: every ESPN request 503 → `/api/players/3934672` asked once.
  - **Team and schedule**:
    - `it('gets a team from ESPN')`: the `test_team_detail_splits_last_and_next_five` assertions. No server call.
    - `it('shows a team when the playoff schedule fails')`: `seasontype=3` answers 500 → 5 `lastGames`, no server call.
    - `it('gets a team schedule from ESPN')`: the team is NY; 14 games in date order.
    - `it('does not ask the server for a team ESPN does not know')`: all 404 → both `team` and `teamSchedule` reject `not_found`, no server call.
    - `it('refreshes a team past the HTTP cache')`: with `fresh: true`, all four ESPN fetches have `init.cache === 'no-cache'`.
  - **Teams, standings, leaders**:
    - `it('gets the teams from ESPN')`: 30 teams.
    - `it('gets the standings from ESPN')`: short names `['East', 'West']`; `conferences[1].entries[1].gamesBehind` is 0.5.
    - `it('asks the server when ESPN sends standings it cannot read')`: `{}` → server asked once.
    - `it('gets the leaders from ESPN')`: the first leader's `displayValue` is `'36.3'`. ESPN answering `{}` means the server is asked.
  - **Search**:
    - `it('searches ESPN with the server\'s query')`: `api.search('  LE ')` → `query` `'le'`; the first player is LeBron James; the ESPN URL has `query=le`.
    - `it('leaves queries the server turns away to the server')`: `'x'.repeat(51)` → one server call, no ESPN call.
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/api/index.spec.ts`. Expected: FAIL (the screens still come from `/api/`).
- [ ] **Step 3: Implement** `ESPN_WEB`, the `espn` functions and the `api` switch. Keep the four team requests in one private helper, shared by `team` and `teamSchedule`.
- [ ] **Step 4: Run all unit tests**: `npm run lint && npm run typecheck && npm test`. Expected: all pass.

---

### Task 4: Browser tests, docs, and every check

**Files:**
- Create: `frontend/e2e/everyday.spec.ts`
- Modify: `frontend/e2e/details.spec.ts`, `frontend/e2e/schedule.spec.ts`, `README.md`

**Interfaces:**
- Consumes: `FIXTURES`, `espnStandIn` and the ESPN routing in `e2e/fixtures.ts`. The routing already covers all three ESPN hosts, and the stand-in already answers every URL below.

- [ ] **Step 1: Write `everyday.spec.ts`**, one table of screens, each row run by two tests.
  - **The rows** (`SITE` and `WEB` as in Task 3):

    | Screen | Open | ESPN, each asked once | Server endpoint, never asked | Ready when |
    |---|---|---|---|---|
    | player | `/player/3934672` | the three athlete URLs | `/api/players/3934672` | heading `/Brunson/` |
    | team | `/team/18` | the four team URLs | `/api/teams/18` | heading `Knicks` |
    | schedule | `/team/18/schedule` | the four team URLs | `/api/teams/18/schedule` | 14 `team-game` |
    | standings | `/standings` | the standings URL | `/api/standings` | 15 rows in `standings-east` |
    | leaders | `/players` | the leaders URL | `/api/leaders` | first `leader-card` has `Luka Doncic` |
    | teams and search | `/search`, then fill `search-input` with `leb` | `{SITE}/teams` and the search URL for `leb` | `/api/teams`, `/api/search` | first `player-hit` has `LeBron James` |

  - **`straight from ESPN, asked once`**: record every request, open the screen, wait for "ready", then wait for `networkidle`.
    - No request's pathname equals a "never asked" endpoint.
    - Each listed ESPN URL (full, with its query) was requested exactly once.
    - Other server requests (careers, sims) are allowed.
  - **`while the server is slow, still arrives straight away`**: delay `**/api/**` by 8 s on a first visit; "ready" within 2 s.
- [ ] **Step 2: Fix the two tests that used the server's answers.**
  - `details.spec.ts`, the saved-copy test: the player page no longer waits for the server.
    - On the reload, also abort the ESPN hosts (as the game fallback test does), so the page falls back to the slow server.
    - Rename it `'when ESPN cannot be reached and the server is slow, shows what was saved on the last visit'`.
  - `schedule.spec.ts`: rewrite ESPN's schedule instead of `/api/teams/18/schedule`, as `series.spec.ts` does since step 2.
    - Route `new RegExp(`/teams/${FIXTURES.team}/schedule$`)`, which leaves the playoff request alone.
    - Fetch `espnStandIn(url, baseURL)` and find event `401910056`. In its `competitions[0]`, set `status.type.state = 'post'`, `completed = true` and `name = 'STATUS_FINAL'`. Set NY's (home) score to `{ value: 110, displayValue: '110' }` and ATL's to `{ value: 101, displayValue: '101' }`.
    - Fulfil with the `access-control-allow-origin: *` header.
- [ ] **Step 3: Run them**: `COURTSIDE_PYTHON=$PY npx playwright test everyday details schedule`. Expected: PASS on desktop and phone.
  - To see the new tests can fail, point `api.player` back at the server for one run: the player rows must fail. Then restore it.
- [ ] **Step 4: Docs** (`README.md`).
  - "No waiting for the server": every everyday screen now comes from ESPN. The rest (ratings, sims, careers, AI) still waits for the server.
  - The frontend bullet: the same.
  - The offline line: the device keeps the last 8 players and teams opened too. Searches aren't kept offline.
- [ ] **Step 5: Run every check.**
  - In `backend/`: `$PY -m pytest -q`, `$PY -m ruff check .`, `$PY -m ruff format --check .`
  - In `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`, `COURTSIDE_PYTHON=$PY npm run test:e2e`
  - Expected: everything passes; the e2e run has only its 2 usual skips.
- [ ] **Step 6: Check it on live data.**
  - **Start fresh**: restart the `prod-local` preview (port 8780), so the server's cache is empty. Then rebuild `dist` with a plain `npx vite build`.
  - **Network**: at phone size, open a team, a player, the standings and the leaders. Each comes from ESPN, with no request to its server endpoint.
  - **Same answers as the server**: in a throwaway Vitest file in the scratchpad (never committed), with `environment: 'node'` and real `fetch`:
    - call `espn.player`, `team`, `teamSchedule`, `teams`, `standings`, `leaders` and `search('leb')` for a current player and team;
    - deep-equal each against the server's `http://127.0.0.1:8780/api/…` answer, fetched in the same minute;
    - if only a live game's score or an injury differs, fetch both again.
