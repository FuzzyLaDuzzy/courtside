# Ratings, Teams, Careers, Past Seasons and the Matchup Straight From ESPN (step 4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The excitement ratings on Scores, the team list, careers, past seasons and the matchup sim come from ESPN directly, and the app wakes the server at launch for the AI.

**Architecture:** Port the server's career and season-stats mappers (`history.py`, the rest of `sim.py`) and its matchup and traded-player builders (`sim/matchup.py`, `sim/roster.py`) to `frontend/src/espn/`. `espn/index.ts` gains `teams`, `playerSeasons`, `teamSeason`, `matchup` and `ratings`, each doing what `EspnProvider` and `StatsService` do: the same requests, the same "missing is fine" rules, the same assembly. `api` sends each through `direct()`. Ratings keep each game's rating in memory so the 30-second refresh doesn't re-download finished games.

**Tech Stack:** Vue 3 + TypeScript, Vitest (happy-dom), Playwright, FastAPI + Pydantic v2, pytest.

**Spec:** `docs/superpowers/specs/2026-12-14-espn-direct-extras-design.md` (release step 4 of 5). Work continues on `feat/espn-direct-screens` (the owner chose it), after step 3's commit `dc89ab1`.

## Global Constraints

- Steps 1–3's Global Constraints all still hold:
  - identical JSON (camelCase, `null` for every missing optional field);
  - the fallback rule: ESPN first, the server on any failure except "not found" or a cancelled request;
  - ESPN requests never count toward the "Waking up the server" banner;
  - no new dependencies; eslint only, never prettier; ruff for the backend;
  - `$PY` = `C:/Users/silva/AppData/Local/Temp/claude/s/850261216021/scratchpad/venv/Scripts/python.exe`;
  - no commits during execution.
- One TypeScript file per Python module, same function order, names camelCased:
  - new `history.ts`, `matchup.ts`, `roster.ts`;
  - the mappers of `sim.py` join the existing `sim.ts`;
  - `mapTeamList` returns to `teams.ts`.
  - `map_season_games`, `season.py`, `backtest.py` and `map_divisions` wait for step 5.
- ESPN bases: `ESPN_SITE`, `ESPN_WEB` (exist), and new `ESPN_CORE = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'` in `urls.ts`.
- The team list is asked for at `{SITE}/teams?cors=1`. ESPN sends the browser-may-read header on its plain address only when the request that filled its cache had one, which other clients' requests almost never do. Nobody else asks for `?cors=1`.
- Where Python and JavaScript differ, follow Python. The rules of steps 2–3, plus:
  - `int(x)` of a float → `Math.trunc(x)`.
  - `dict(zip(labels, values))`: a later repeated label wins, and only the shorter list's length counts. Build a `Map`, never an object, so a label like `constructor` can't hit `Object.prototype`.
  - `setdefault` and `field not in target`: the first value wins.
  - `list(dict.fromkeys(xs))` → `[...new Set(xs)]`.
  - Dicts keyed by ids from ESPN are `Map`s in TypeScript. The golden test compares `Object.fromEntries(map)`.
  - `sum(floats)` → `pySum`; `round(x)` → `pyRound(x)` (halves to even).
  - `model_copy(update=…)` → `{ ...obj, ...update }`.
- Inputs the server refuses with 422 go to the server, so the app gets the same answer as today. ESPN is never asked for them:
  - a team id that isn't 1–12 digits;
  - the same team twice in a matchup;
  - a season outside 2002–2100.

## Review Focus

1. **A traded player on a past season's roster**: he's listed with his numbers for this team, taken from his career. If that career request fails, his combined line stays, and the page still loads with no server request. Pinned in Task 2.
2. **A matchup whose roster requests fail** (ESPN hiccups, or the fixtures have no team 14): the sim still shows, without injury tags, and the server isn't asked. Pinned in Task 2.
3. **A season or matchup the app doesn't serve itself**:
   - a season that hasn't started is "not found" at once;
   - 1990, or the same team twice, goes to the server, which answers 422 as today.
   Pinned in Task 2.
4. **A live night on Scores**:
   - the 30-second refresh doesn't download finished games again;
   - a live game's summary is downloaded again after 2 minutes, not before;
   - one failing summary leaves the other ratings in place.
   Pinned in Task 3.
5. **The team list without the header** (someone else filled ESPN's cache), or ESPN answering an empty list: the server answers. Pinned in Task 2.

---

### Task 1: Career, record, season-stats and team-list mappers

**Files:**
- Create: `frontend/src/espn/history.ts`, `history.spec.ts`
- Modify: `frontend/src/espn/sim.ts`, `sim.spec.ts`, `teams.ts`, `teams.spec.ts`, `golden.spec.ts`, `backend/tests/espn_golden.py`
- Create (written by the script): `frontend/src/espn/golden/teams.json`, `career.json`, `career_playoffs.json`, `team_record.json`, `team_stats.json`, `player_stats.json`, `player_stats_2026.json`

**Interfaces:**
- Consumes: `parse.ts`, and from `mappers.ts`: `mapTeam`, `athleteHeadshot`, `sizedImage`, `HEADSHOT_SMALL`.
- Produces:
  - `history.ts`: `mapCareer(raw): CareerSplit` and `mapRecord(raw): string | null`.
  - `sim.ts`: `mapTeamSeasonStats(raw): Map<string, [TeamRates, TeamRates]>` and `mapPlayerSeasonStats(raw): Map<string, SimPlayer[]>`.
  - `teams.ts`: `mapTeamList(raw): TeamRef[]`.

- [ ] **Step 1: Add the golden cases.**
  - In `espn_golden.py`, add to `MAPPERS`:
    - `"teams": teams.map_team_list`;
    - `"career": history.map_career`;
    - `"record": history.map_record`;
    - `"team_stats": sim.map_team_season_stats`;
    - `"player_stats": sim.map_player_season_stats`.
  - Add to `CASES`:
    - `teams` (`teams`);
    - `career` (`athlete_stats`);
    - `career_playoffs` (`athlete_stats_playoffs`, mapper `career`);
    - `team_record` (`team_record_2026`, mapper `record`);
    - `team_stats` (`team_stats`);
    - `player_stats` (`player_stats`);
    - `player_stats_2026` (`player_stats_2026`, mapper `player_stats`).
  - Run `$PY -m tests.espn_golden` in `backend/`. Expected: it writes 21 files, and `git diff` shows no change to the 14 old ones.
  - Run `$PY -m pytest tests/test_espn_golden.py -q`. Expected: PASS.
- [ ] **Step 2: Write the failing tests.**
  - `golden.spec.ts`:
    - expect 21 golden files;
    - map the new mapper names to the TS functions;
    - compare a `Map` result as `Object.fromEntries(result)`.
  - `history.spec.ts`: port the mapper tests of `backend/tests/test_history.py`:
    - `test_career_by_season_newest_first`;
    - `test_traded_season_has_team_rows_and_a_total`;
    - `test_empty_career`;
    - `test_record`;
    - `test_made_and_attempted_per_game_are_parsed`.
  - `sim.spec.ts`: port `test_team_season_stats_split_own_and_opponent` (without its `league_average` lines, which go to Task 2) and `test_traded_players_are_listed_with_every_team`. Add:
    - `it('lets a later repeated stat name win, as Python does')`: a category whose names are `['avgPoints', 'avgPoints']` and values `[1, 2]` gives `points` 2.
    - `it('ignores a stat named constructor')`: a category named `constructor` doesn't throw and adds nothing.
  - `teams.spec.ts`: restore step 3's two `mapTeamList` tests:
    - 30 teams, sorted by display name;
    - the All-Star and inactive teams left out.
- [ ] **Step 3: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL (`history.ts` is missing; the 7 new goldens have no mapper).
- [ ] **Step 4: Port `history.py`, `sim.py`'s `_labelled`, `map_team_season_stats` and `map_player_season_stats` (with their field tables), and `map_team_list`.**
  - `_line`'s made-attempted split cuts at the first `-`, as `split("-", 1)` does.
  - `map_career` sorts by season, newest first, keeping the order of a season's rows.
  - Players are sorted by minutes, most first, keeping equal players in their order.
  - Update `sim.ts`'s header comment: only the season sim's inputs still wait for step 5.
- [ ] **Step 5: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS, all 21 goldens equal.

---

### Task 2: The team list, careers, past seasons and the matchup from ESPN

**Files:**
- Create: `frontend/src/espn/matchup.ts`, `matchup.spec.ts`, `roster.ts`, `roster.spec.ts`
- Modify: `frontend/src/espn/urls.ts`, `client.ts` (re-export `ESPN_CORE`), `index.ts`, `frontend/src/api/index.ts`, `index.spec.ts`

**Interfaces:**
- Consumes: Task 1's mappers. `espn.standings` and the team-overview half of step 3's `teamParts`. From `lib/dates.ts`: `leagueToday()`. From `lib/sim.ts`: `currentSeason(today)` and `seasonLabel(season)`.
- Produces:
  - `roster.ts`: `teamSplit(player: SimPlayer, career: CareerSplit, season: number, teamId: string): SimPlayer`.
  - `matchup.ts`:
    - `ROTATION = 13` and `DEFAULT_HOME_COURT = 2.5`;
    - `leagueAverage(stats): TeamRates`;
    - `rotation(players: SimPlayer[], roster: RosterPlayer[] | null): SimPlayer[]`;
    - `buildMatchup(awayId, homeId, teams: TeamRef[], stats, players, standings: Standings | null, rosters: Map<string, RosterPlayer[]>, homeCourt = DEFAULT_HOME_COURT): Matchup`. Where Python raises `NotFound`, it throws `ApiError('not_found')`.
  - On `espn` (each takes `options?: RequestOptions` and passes it to every request), following `provider.py` and `service.py`:
    - **`teams()`**: `GET {SITE}/teams?cors=1` → `{ teams: mapTeamList(raw) }`. An empty list throws `ApiError('server', 'ESPN team list was empty')`.
    - **`playerSeasons(id)`**: `{WEB}/common/v3/sports/basketball/nba/athletes/{id}/stats` with `seasontype` 2 and 3, at once.
      - The regular season "not found" counts as `{}`; any other regular-season failure is thrown.
      - The playoffs count as `{}` on any failure.
      - Returns `{ regular: mapCareer(…), playoffs: mapCareer(…) }`.
    - **`teamSeason(id, season)`**:
      - A bad id or a season outside 2002–2100 throws `ApiError('server')`.
      - A season after `currentSeason(leagueToday())` throws `ApiError('not_found')`.
      - Then, at once:
        - every player's stats: `{WEB}/common/v3/sports/basketball/nba/statistics/byathlete` with params `{ limit: 1000, seasontype: 2 }`, plus `season` when it isn't the current season, in that order;
        - the record: `{CORE}/seasons/{season}/types/2/teams/{id}/record` → `mapRecord`, "not found" → `null`;
        - `espn.teams()`.
      - A team missing from the list throws `ApiError('not_found')`.
      - Traded players' numbers come from `teamSplit` with `espn.playerSeasons(player.id).regular`. A failed career leaves that player's line as it is.
      - Players are sorted by `games * minutes`, most first, keeping equal players in their order.
      - Returns `{ season, label: seasonLabel(season), team, record, players }`.
    - **`matchup(away, home)`**:
      - A bad id, or the same team twice, throws `ApiError('server')`.
      - Then, at once:
        - `{WEB}/common/v3/sports/basketball/nba/statistics/byteam?limit=50&seasontype=2` → `mapTeamSeasonStats`, where empty throws `ApiError('server', 'ESPN team stats were empty')`;
        - the current byathlete request;
        - `espn.teams()`;
        - `espn.standings()`;
        - both teams' overviews (team `/` and roster), whose failures are ignored: injuries are optional.
      - Returns `buildMatchup(…)`.
  - The overview half of `teamParts` becomes a private `teamOverview(id, options)`, shared by `teamParts` and `matchup`.
  - `api.teams`, `playerSeasons`, `teamSeason` and `matchup` each become `direct(() => espn.x(…, options), () => getJSON(…same as now…), options?.signal)`.

- [ ] **Step 1: Write the failing builder tests.**
  - `roster.spec.ts`: port `test_team_split_uses_the_row_for_that_team`.
  - `matchup.spec.ts`: port `test_player_season_stats_and_rotation`, and the `league_average` lines of `test_team_season_stats_split_own_and_opponent`. Add:
    - `it('rounds the average team\'s games half to even')`: two teams with 18 and 19 games give `games` 18.
    - `it('does not know a team without season stats')`: `buildMatchup('99', '18', …)` throws `not_found`.
- [ ] **Step 2: Write the failing `api` tests** in `api/index.spec.ts`. Extend `espnAt`'s URL map with the new addresses, served from the fixtures.
  - **Team list**:
    - `it('gets the teams from ESPN')`: 30 teams; ESPN is asked at `teams?cors=1`; the server isn't asked. This replaces step 3's server test.
    - `it('asks the server for the teams when ESPN\'s list cannot be read')`: the list request fails (a network error, as a missing header is to a browser) → `/api/teams` is asked once.
    - `it('asks the server for the teams when ESPN sends none')`: ESPN answers `{}` → the same.
  - **Careers**, from `test_player_seasons_endpoint`:
    - `it('gets a career from ESPN')`: the first season is `'2026-27'` with `fgPct` 42.7; the career line has 580 games; there are playoff seasons; no server call.
    - `it('shows an empty career for a player without stats')`: both requests 404 → empty seasons, a `null` career, no server call.
    - `it('shows the regular season when the playoffs fail')`: `seasontype=3` answers 500 → playoffs empty, no server call.
  - **Past seasons**, from `test_team_season_endpoint`:
    - `it('gets a past season from ESPN')`: 2026 has label `'2025-26'` and record `'53-29'`; the team is `NY`; Brunson and Towns are listed; everyone has games; players are sorted by games × minutes; the byathlete URL has `season=2026`.
    - `it('lists a traded player with his numbers for this team')`: answer byathlete with the 2026 fixture, Brunson's `teams` set to `[{ id: '17' }, { id: '18' }]`. His `games` and `points` become those of his 2025-26 NY row in `athlete_stats`.
    - `it('keeps a traded player\'s combined line when his career fails')`: the same player's stats request answers 500 → his line is unchanged; no server call.
    - `it('does not ask the server for a season that has not started')`: 2099 → rejects `not_found`; no request at all.
    - `it('leaves a year the server refuses to the server')`: 1990 → `/api/teams/18/seasons/1990` asked once; ESPN never asked.
  - **Matchup**, from `test_matchup_endpoint`:
    - `it('gets a matchup from ESPN')`: away `MIA`; home record `'12-7'`; the home team's first player is Jalen Brunson; `league.points` > 100; `homeCourt` 2.5; no server call.
    - `it('simulates without injuries when a roster fails')`: team 14's requests 404 (no fixture) and team 18's roster answers 500 → still a matchup; no player has an injury; no server call.
    - `it('does not ask the server for a team ESPN does not know')`: away `99` → rejects `not_found`.
    - `it('leaves the same team twice to the server')`: `18` and `18` → `/api/sim/matchup` asked once; ESPN never asked.
- [ ] **Step 3: Run them to see them fail**: `npx vitest run src/espn src/api`. Expected: FAIL (the builders are missing, and the four features still come from `/api/`).
- [ ] **Step 4: Implement** `ESPN_CORE`, `roster.ts`, `matchup.ts`, the `espn` functions and the `api` switch. Update the `api` doc comment: everything but the season sims, the AI and the calendar feed now comes from ESPN.
- [ ] **Step 5: Run all unit tests**: `npm run lint && npm run typecheck && npm test`. Expected: all pass.

---

### Task 3: Ratings from ESPN, and waking the server

**Files:**
- Modify: `frontend/src/espn/index.ts`, `frontend/src/api/index.ts`, `index.spec.ts`, `frontend/src/main.ts`

**Interfaces:**
- Consumes: `espn.scoreboard` and `espn.game`.
- Produces:
  - **`espn.ratings(date, options)`**, following `service.ratings`:
    - The day's scoreboard comes from `espn.scoreboard(date, options)`. If it fails, the whole request fails, so the server answers.
    - The started games are those in state `in` or `post`, in scoreboard order.
    - Each game's rating is kept in a module-level `Map<string, { rating: GameRating | null; final: boolean; at: number }>`:
      - `final` is the summary's state being `post`;
      - `at` is `Date.now()` when it arrived.
    - A kept rating is used when it's `final`, or when it's less than `LIVE_RATING_MS = 2 * 60_000` old. Every other started game's summary is requested at once.
    - A failed summary is left out and not kept.
    - Returns `{ date, games }` with every truthy rating, in scoreboard order.
  - **`api.ratings`** goes through `direct()`.
  - **`api.wake(): void`**: one plain `fetch(buildUrl('/health'))`, with its failure ignored. It isn't wrapped in `trackSlow`, so it never shows the banner, and it isn't retried.
  - **`main.ts`** calls `api.wake()` once, after mounting.

- [ ] **Step 1: Write the failing tests** in `api/index.spec.ts`.
  - The kept ratings live as long as the app does. So the ratings tests call `vi.resetModules()` and `await import('@/api')` for a fresh copy each. Time is moved with `vi.useFakeTimers({ toFake: ['Date'] })` and `vi.setSystemTime`.
  - **Ratings** (the labels as `e2e/flow.spec.ts` sees them):
    - `it('rates a day\'s games from ESPN')`: on `20261127` (`scoreboard_final`), the final game's rating is `'Instant classic'`; the server isn't asked.
    - `it('does not download a finished game again')`: two calls 10 minutes apart → that game's summary is asked once.
    - `it('downloads a live game again after two minutes, not before')`: a live day: `scoreboard_live`, with its game `401909326` (state `in`) answered by `summary_live` (`summary_live`'s own game is on no recorded scoreboard). Calls at 0, 90 s and 130 s → that summary is asked at 0 and 130 s only.
    - `it('leaves out a game whose summary fails')`: one summary answers 500 → the other ratings are returned; no server call.
    - `it('asks the server for ratings when the scoreboard fails')`: the scoreboard answers 503 → `/api/ratings` asked once.
  - **Waking**:
    - `it('wakes the server once')`: `api.wake()` → one fetch to a URL ending in `/api/health`.
    - `it('ignores a server that cannot be reached')`: fetch rejects → no unhandled rejection (await a tick and check none was reported).
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/api`. Expected: FAIL.
- [ ] **Step 3: Implement** `espn.ratings`, the `api` switch, `api.wake` and the call in `main.ts`.
- [ ] **Step 4: Run all unit tests**: `npm run lint && npm run typecheck && npm test`. Expected: all pass.

---

### Task 4: Browser tests, docs, and every check

**Files:**
- Modify: `frontend/e2e/fixtures.ts`, `frontend/e2e/everyday.spec.ts`, `README.md`

**Interfaces:**
- Consumes: the ESPN stand-in in `e2e/fixtures.ts`. `FixtureEspnClient` already answers byathlete (with and without `season`), byteam, the core record and the team list, and it ignores `cors=1`.

- [ ] **Step 1: Let the stand-in through to the app-only team list.** `BROWSER_BLOCKED` keeps blocking `/nba/teams/{id}` without the slash, and the plain `/nba/teams`. It lets `/nba/teams` through when `cors=1` is in the query. Update the comment to say why: ESPN's header on the list depends on who filled its cache.
- [ ] **Step 2: Add rows to `everyday.spec.ts`'s `SCREENS`.**
  - Constants: `CORE`; `TEAMS = `${SITE}/teams?cors=1``; and `BYATHLETE`, `BYTEAM` for the two statistics URLs.

    | Screen | Open | ESPN, each asked once | Server endpoint, never asked | Ready when |
    |---|---|---|---|---|
    | career | `/player/{player}` | `{ATHLETE}/stats?seasontype=2`, `?seasontype=3` | `/api/players/{player}/seasons` | 9 `career-row` |
    | past season | `/team/{team}?season=2026` | `{BYATHLETE}?limit=1000&seasontype=2&season=2026`, the 2026 record | `/api/teams/{team}/seasons/2026` | `season-note` has `53-29` |
    | matchup | `/matchup?away=14&home=18` | `{BYTEAM}?limit=50&seasontype=2`, `{BYATHLETE}?limit=1000&seasontype=2` | `/api/sim/matchup` | `sim-scoreboard` has `MIA` |
    | ratings | `/` | the final game's summary | `/api/ratings` | yesterday's `game-flair` has `Instant classic` |
    | teams | `/teams` | `TEAMS` | `/api/teams` | 30 team links |

  - The existing search row now lists `TEAMS` among its ESPN URLs and `/api/teams` among the never-asked endpoints.
  - A URL a screen asks for twice for good reason isn't listed as "asked once". For example, the matchup's pickers and the matchup itself both read the team list. Only the URLs above are checked.
  - Any browser test that expects no server request at all now allows `/api/health`.
- [ ] **Step 3: Run them**: `COURTSIDE_PYTHON=$PY npx playwright test everyday history sims flow`. Expected: PASS on desktop and phone.
  - To see the new rows can fail, point `api.matchup` back at the server for one run: the matchup rows must fail. Then restore it.
- [ ] **Step 4: Docs** (`README.md`).
  - "No waiting for the server", the frontend bullet and the architecture label: everything comes from ESPN except the playoff odds, the accuracy page, the AI and the calendar feed.
  - The app wakes the server when it starts, so the AI is usually ready.
- [ ] **Step 5: Run every check.**
  - In `backend/`: `$PY -m pytest -q`, `$PY -m ruff check .`, `$PY -m ruff format --check .`
  - In `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`, `COURTSIDE_PYTHON=$PY npm run test:e2e`
  - Expected: everything passes; the e2e run has only its 2 usual skips.
- [ ] **Step 6: Check it on live data.**
  - **Start fresh**: restart the `prod-local` preview (port 8780). Then rebuild `dist` with a plain `npx vite build`.
  - **Network**: at phone size, open Scores, Teams, a player's career, a past season and a matchup. Each comes from ESPN, with no request to its server endpoint. The team list request has the header.
  - **Same answers as the server**: in a throwaway Vitest file in the scratchpad (never committed), with `environment: 'node'` and real `fetch`:
    - call `espn.teams`, `playerSeasons` (a current star and a rookie), `teamSeason` (2026 and the current season, for a team with a traded player), `matchup('14', '18')` and `ratings` (yesterday);
    - deep-equal each against the server's `http://127.0.0.1:8780/api/…` answer, fetched in the same minute;
    - if only a live game's numbers or an injury differ, fetch both again.
