# Game Page Straight From ESPN (step 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The game page (header, box score, leaders, win probability, game flow rating and runs, shot chart, play-by-play, injuries, season series) comes from ESPN directly, so tapping a game shows it in about a second whether or not the server is awake.

**Architecture:** The server builds the whole page from one ESPN request, `GET {site}/summary?event={id}`, through `boxscore.map_game_detail` and the modules it calls. Port those modules to `frontend/src/espn/`, one TypeScript file per Python module, on top of step 1's `parse.ts`, `mappers.ts` and `client.ts`. `api.game` then uses step 1's `direct()` fallback. The golden files gain the three recorded game summaries, so the server and the app must agree on every field of the page.

**Tech Stack:** Vue 3 + TypeScript, Vitest (happy-dom), Playwright, FastAPI + Pydantic v2, pytest.

**Spec:** `docs/superpowers/specs/2026-12-13-espn-direct-design.md` (release step 2 of 3). It builds on step 1, `docs/superpowers/plans/2026-12-13-espn-direct-scores.md`, which is on branch `feat/espn-direct-scores` (PR #19). This branch, `feat/espn-direct-game`, starts from it.

## Global Constraints

- All of step 1's Global Constraints still hold: ESPN bases, identical JSON (camelCase, `null` for every missing optional field, datetimes as Pydantic writes them), the fallback rule, ESPN never counting toward the "Waking up the server" banner, the client's timeouts and retries, no new dependencies, eslint only (never prettier), ruff for the backend, `$PY` = `C:/Users/silva/AppData/Local/Temp/claude/s/850261216021/scratchpad/venv/Scripts/python.exe`, and no commits during execution.
- One TypeScript file per Python module, same function order and names camelCased: `stats.ts`, `plays.ts`, `series.ts`, `athletes.ts` (only the injury functions for now; step 3 adds the rest), `sim.ts` (only the win-probability and clock functions; season sims stay on the server), `flow.ts`, `shots.ts`, `boxscore.ts`.
- Where Python and JavaScript differ, follow Python: `round()` rounds exact ties to even, also with digits (`round(9.95, 1)` is `9.9`); `max`/`min` with a key keep the first of equals; `sorted` is stable; empty lists and dicts are falsy; `" ".join(s.split())` collapses all whitespace; `(?P<name>…)` regex groups become `(?<name>…)`.
- The game page's AI recap, `/api/games/{id}/story`, stays on the server.

## Review Focus

1. A game rating that lands on a tie when rounded: the app must show the server's score. Python's `round(9.95, 1)` is `9.9` and `Math.round(99.5) / 10` is `10`. Pinned in Task 1 (`pyRound`).
2. A game id ESPN doesn't know (an old link, `/game/abc`): "not found" right away, with no server request and no retry. Pinned in Task 5.
3. A summary ESPN answers without a usable header (`mapGameDetail` returns `null`): the app asks the server, which then answers the same way it does today. Pinned in Task 5.
4. The live-game refresh (`fresh: true`, every `pollInterval`): it must reach ESPN past the HTTP cache, and a failed refresh keeps the page on screen. Pinned in Task 5 (`no-cache`); keeping the page is the store's existing behavior.
5. Server asleep while a game opens: the page arrives from ESPN at once, and only the AI recap waits for the server. Pinned in Task 6.

---

### Task 1: Box score building blocks

**Files:**
- Modify: `frontend/src/espn/parse.ts`, `frontend/src/espn/parse.spec.ts`, `frontend/src/espn/mappers.ts`, `frontend/src/espn/mappers.spec.ts`
- Create: `frontend/src/espn/stats.ts`, `plays.ts`, `series.ts`, `athletes.ts`, and a `.spec.ts` beside each

**Interfaces:**
- Consumes: step 1's `parse.ts` and `mappers.ts`.
- Produces:
  - `parse.ts`: `pyRound(x: number, digits = 0): number` (also used by `toInt` in place of its private `roundHalfEven`) and `splitMadeAttempted(value: unknown): [number | null, number | null]`.
  - `mappers.ts`: `positionAbbr(raw: unknown): string | null` (step 1 left it out).
  - `stats.ts`: `STAT_KEYS`, `statFields(keys: unknown[], values: unknown[]): Record<string, number | null>`, `statLine(keys, values): StatLine | null`.
  - `plays.ts`: `mapPlays(raw: unknown): Play[]`.
  - `series.ts`: `mapSeasonSeries(raw: unknown): SeasonSeries[]`.
  - `athletes.ts`: `injuryLabel(injury: Dict): string | null`, `mapInjuries(raw: unknown): TeamInjuries[]`.
  - Types come from `@/api/types`.

- [ ] **Step 1: Write the failing tests**, porting these cases with the same inputs and expected values:
  - `parse.spec.ts`:
    - `test_split_made_attempted`;
    - `it('rounds like Python')`: `[[0.25,1],[0.35,1],[2.675,2],[0.125,2],[0.375,2],[7.25,1],[7.35,1],[0.0625,3],[9.95,1],[-0.25,1]].map(([x, d]) => pyRound(x, d))` equals `[0.2, 0.3, 2.67, 0.12, 0.38, 7.2, 7.3, 0.062, 9.9, -0.2]` (values checked against Python 3.13);
    - the existing halves-to-even `toInt` test still passes.
  - `mappers.spec.ts`: `positionAbbr({ abbreviation: 'PG' })` is `'PG'`; `positionAbbr('NA')`, `positionAbbr({ abbreviation: '--' })` and `positionAbbr(null)` are `null`.
  - `stats.spec.ts`: `test_stat_line_tolerates_short_and_odd_rows` (`backend/tests/test_boxscore.py`).
  - `plays.spec.ts`: `test_messy_plays_are_cleaned_up` (`test_plays.py`).
  - `series.spec.ts`: `test_series_games_without_a_date_are_dropped` (`test_injuries_series.py`).
  - `athletes.spec.ts`: `test_injury_entries_without_player_or_status_are_dropped` (`test_injuries_series.py`).
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL (missing exports and modules).
- [ ] **Step 3: Port** `split_made_attempted`, `position_abbr`, `stats.py`, `plays.py`, `series.py`, and the injury functions of `athletes.py` (`injury_label`, `_injury`, `map_injuries`).
  - `pyRound`: `Number(x.toFixed(digits))` is correct except on exact binary ties, where `toFixed` rounds away from zero. Detect the tie from `x.toFixed(digits + 25)`: the digit after `digits` is `5` and only zeros follow. Then round to even.
- [ ] **Step 4: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS, no type errors.

---

### Task 2: Win probability and the game flow rating

**Files:**
- Create: `frontend/src/espn/sim.ts`, `frontend/src/espn/flow.ts`, `sim.spec.ts`, `flow.spec.ts`

**Interfaces:**
- Consumes: `pyRound`, `toFloat`, `toInt` (Task 1 / step 1).
- Produces:
  - `sim.ts`: `REGULATION_PERIOD`, `OVERTIME_PERIOD`, `periodStart(period: number): number`, `clockSeconds(text: string | null): number | null`, `mapWinProbability(raw: unknown): WinProbability | null` (with the private `thin`).
  - `flow.ts`: `Basket`, `scoringPlays(raw): Basket[]`, `findRuns(baskets, teamIds): Run[]`, `currentRun(baskets, teamIds): Run | null`, `leadChanges(baskets): number`, `rateGame(raw, game: GameSummary, baskets): GameRating | null`, `mapFlow(raw, game): [GameRating | null, Run[]]`, and the constants at the top of `flow.py`.

- [ ] **Step 1: Write the failing tests**, porting these cases:
  - `sim.spec.ts`, from `backend/tests/test_sim.py`: `test_period_start` (all its parameters), `test_clock_seconds`, `test_win_probability_from_play_by_play`.
  - `flow.spec.ts`, from `test_flow.py`:
    - `test_scoring_plays_follow_the_score_to_the_final`, `test_a_run_is_a_big_unanswered_stretch`, `test_a_run_can_allow_a_basket_but_not_too_many`, `test_runs_dont_overlap_and_stay_short`;
    - `test_a_live_run_still_going`, `test_lead_changes`, `test_a_flat_game_is_a_blowout_and_comebacks_count`, `test_a_live_game_says_close_late_and_has_no_score_yet`.
  - Copy the file's game-building helpers into the spec.
  - `test_ratings_for_a_day` stays server-only, because the day's ratings stay on the server. `test_a_close_final_rates_high_with_its_reasons` moves to Task 4, since it needs `mapGameDetail`.
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/espn/sim.spec.ts src/espn/flow.spec.ts`. Expected: FAIL (cannot resolve the modules).
- [ ] **Step 3: Port** `period_start`, `clock_seconds`, `map_win_probability` and `_thin` from `sim.py`, then all of `flow.py`.
  - Every `round(...)` goes through `pyRound`.
  - `max(going, key=lambda s: (s.points - s.allowed, s.points))` compares the tuple element by element and keeps the first of equals.
- [ ] **Step 4: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS.

---

### Task 3: Shot chart

**Files:**
- Create: `frontend/src/espn/shots.ts`, `frontend/src/espn/shots.spec.ts`

**Interfaces:**
- Consumes: parse helpers.
- Produces: `mapShots(raw: unknown): Shot[]` and the constants `BASELINE_Y`, `COURT_WIDTH`, `HALF_COURT`.

- [ ] **Step 1: Write the failing tests**, porting these cases of `backend/tests/test_shots.py`: `test_shots_sit_on_the_court_where_the_lines_say`, `test_shooters_are_named_even_when_the_box_score_lacks_them`, `test_free_throws_and_missing_spots_are_left_out`. `test_every_field_goal_attempt_is_charted` moves to Task 4; `test_game_endpoint_includes_the_shots` stays server-only.
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/espn/shots.spec.ts`. Expected: FAIL.
- [ ] **Step 3: Port `shots.py`**, including `_player_names` and the `_SHOOTER` regex, with named groups written as `(?<blocked>…)` and `(?<shooter>…)`.
- [ ] **Step 4: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS.

---

### Task 4: The whole game, held to the golden files

**Files:**
- Create: `frontend/src/espn/boxscore.ts`, `frontend/src/espn/boxscore.spec.ts`, `frontend/src/espn/golden/game_final.json`, `game_live.json`, `game_pre.json` (written by the script)
- Modify: `backend/tests/espn_golden.py`, `frontend/src/espn/golden.spec.ts`

**Interfaces:**
- Consumes: everything from Tasks 1–3, plus step 1's `mapEvent`, `mapLeader`, `athleteHeadshot`, `sizedImage`, `HEADSHOT_SMALL`.
- Produces: `mapGameDetail(raw: unknown): GameDetail | null`.

- [ ] **Step 1: Add the golden cases**:
  - In `espn_golden.py`, add `"game": boxscore.map_game_detail` to `MAPPERS`, and the cases `Case("game_final", "summary_final", "game")`, `Case("game_live", "summary_live", "game")` and `Case("game_pre", "summary_pre", "game")`.
  - Run `$PY -m tests.espn_golden` in `backend/`. Expected: it writes 7 files.
  - Then run `$PY -m pytest tests/test_espn_golden.py -q`. Expected: PASS.
- [ ] **Step 2: Write the failing tests**:
  - `golden.spec.ts`: dispatch on `mapper` (`scoreboard`, `calendar`, `game`), and expect 7 golden files.
  - `boxscore.spec.ts`: every case of `backend/tests/test_boxscore.py` except the stat-line one (Task 1). Also the cases held back from earlier tasks:
    - `test_every_play_with_text_in_game_order` (`test_plays.py`);
    - `test_injury_report_from_the_summary` and `test_season_series_from_the_summary` (`test_injuries_series.py`);
    - `test_every_field_goal_attempt_is_charted` (`test_shots.py`);
    - `test_a_close_final_rates_high_with_its_reasons` (`test_flow.py`).
- [ ] **Step 3: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL (`./boxscore` missing; the game goldens have no mapper).
- [ ] **Step 4: Port `boxscore.py`.**
  - `boxes.setdefault(...)` keeps the order in which teams were first seen. Each `TeamBox` starts from the model's defaults: `players: []`, and `totals`, `stats` and `season` all `null`.
  - The final sort puts away before home and drops teams that are neither.
- [ ] **Step 5: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS, all 7 goldens equal.

---

### Task 5: `api.game` from ESPN, with the server as fallback

**Files:**
- Modify: `frontend/src/espn/index.ts`, `frontend/src/api/index.ts`, `frontend/src/api/index.spec.ts`

**Interfaces:**
- Consumes: `espnJSON`, `ESPN_SITE`, `direct()` (step 1), and `mapGameDetail` (Task 4).
- Produces: `espn.game(id: string, options?: RequestOptions): Promise<GameDetail>`.
  - It calls `${ESPN_SITE}/summary` with `{ event: id }`.
  - When `mapGameDetail` returns `null`, it throws `new ApiError('server', 'ESPN game summary had no usable header')`, so `direct()` falls back.
  - `api.game` becomes `direct(() => espn.game(id, options), () => getJSON<GameDetail>(path('/games', id), undefined, options), options?.signal)`.
  - The doc comment on `api` names the game page too.

- [ ] **Step 1: Write the failing tests** in `api/index.spec.ts`, using step 1's `stubFetch` helper:
  - `it('gets a game from ESPN')`: ESPN answers the `summary_final` fixture. The result equals `game_final.json`'s `output`. The only ESPN call is `…/summary?event=401909326`, and there is no server call.
  - `it('asks the server for a game when ESPN fails')`: ESPN 503 → exactly one server call to `/api/games/401909326`.
  - `it('does not ask the server for a game ESPN does not know')`: ESPN 404 → rejects `not_found`, no server call, 1 ESPN call.
  - `it('asks the server when ESPN sends a game it cannot read')`: ESPN answers `{}` → one server call, and the server's body is returned.
  - `it('refreshes a game past the HTTP cache')`: `api.game(id, { fresh: true })` → the ESPN fetch's `init.cache` is `'no-cache'`.
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/api/index.spec.ts`. Expected: FAIL (the game still comes from `/api/games/`).
- [ ] **Step 3: Implement `espn.game`, then switch `api.game` to `direct()`.**
- [ ] **Step 4: Run all unit tests**: `npm run lint && npm run typecheck && npm test`. Expected: all pass.

---

### Task 6: Browser tests, docs, and every check

**Files:**
- Modify: `frontend/e2e/details.spec.ts`, `frontend/e2e/home.spec.ts`, `README.md`, `frontend/src/stores/scoreboard.ts` (comment only)

**Interfaces:**
- Consumes: the ESPN routing in `e2e/fixtures.ts` (step 1). It already answers `…/summary?event=` from `summary_final`/`summary_live`/`summary_pre` by game id, so it needs no change.

- [ ] **Step 1: Write the browser tests** in `details.spec.ts`, using the final game, `FIXTURES.finalGame`. The live one polls.
  - `test('the game page comes straight from ESPN, asked once')`:
    - Record requests, open `/game/${FIXTURES.finalGame}`, expect `hero-score` `/108\s*–\s*105/`, then wait for `networkidle`.
    - No request matches `/\/api\/games\/\d+(\?|$)/`. The recap's `/story` is allowed.
    - `…/summary?event=401909326` was requested exactly once.
  - `test('when ESPN cannot be reached, the game page comes from the server')`: abort the ESPN hosts with `page.route`; `/api/games/401909326` is requested and the hero score shows.
  - `test('while the server is slow, the game page still arrives straight away')`: delay `**/api/**` by 8 s and open the game on a first visit. `hero-score` shows within 2 s.
- [ ] **Step 2: Move step 1's saved-copy test.** The game page no longer waits for the server, so `home.spec.ts`'s `'while the server is slow, a page it serves shows what was saved on the last visit'` can't use it any more. Move the test to the player page, which stays on the server until step 3:
  - Open `/player/${FIXTURES.player}` and expect the heading `/Brunson/`.
  - Wait for the saved copy: a `localStorage` key starting with `courtside:saved:` and ending with `:${FIXTURES.player}`.
  - Delay `/api/`, reload, expect the heading within 2 s, and expect `slow-banner` to contain `showing what was saved`.
- [ ] **Step 3: Run them**: `COURTSIDE_PYTHON=$PY npx playwright test details home`. Expected: PASS on desktop and phone. To see the first new test can fail, point `api.game` back at the server for one run: it must fail, then restore it.
- [ ] **Step 4: Docs.**
  - `README.md`, "Data saved on the device": say that scores, the calendar and the game page come straight from ESPN, and that the rest still comes from the server.
  - In `stores/scoreboard.ts` `loadCalendar`, change the comment "the server's answer replaces it" to "the fresh answer replaces it". This was step 1's deferred minor.
- [ ] **Step 5: Run every check.**
  - In `backend/`: `$PY -m pytest -q`, `$PY -m ruff check .`, `$PY -m ruff format --check .`
  - In `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`, `COURTSIDE_PYTHON=$PY npm run test:e2e`
  - Expected: everything passes; the e2e run has only its 2 usual skips.
- [ ] **Step 6: Check it on live data.**
  - Rebuild `dist` and start the `prod-local` preview (port 8780). At phone size, open a game from today's scoreboard.
  - In the network log: the summary comes from `site.api.espn.com` with no `/api/games/{id}` request, and the hero score appears within about a second.
  - Compare one finished game with the server on live data. Within one minute, save ESPN's `…/summary?event={id}` and the server's `http://127.0.0.1:8780/api/games/{id}` to files in the scratchpad. A throwaway Vitest file in the scratchpad (never committed) maps the first with `mapGameDetail` and deep-equals the second. ESPN's injury report is "as of today", so if only `injuries` differ, fetch both again.
