# Playoff Odds and Accuracy Straight From ESPN (step 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The playoff odds and the accuracy page get their data from ESPN directly. The phone keeps the months it has already downloaded and last season's accuracy result, and it reads and replays seasons in a web worker.

**Architecture:**
- **Ports, as in steps 1–4.** The server's schedule and divisions mappers, the season-input builder (`backend/app/sim/season.py`) and the replay (`backend/app/sim/backtest.py`) are ported one-to-one into `frontend/src/espn/`.
- **A new worker.** `espn/seasons.worker.ts` downloads and reads whole months of scoreboards, and replays last season. Its runner falls back to the main thread where a worker can't run.
- **Saved copies on the screen's side.** The screen keeps each downloaded month in the existing saved copies, which a worker can't reach, along with last season's accuracy result.
- **The same fallback.** `espn.seasonSim` and `espn.backtest` assemble the results as `service.season_sim` and `service.backtest` do, and `api` sends both through `direct()`.

**Tech Stack:** Vue 3 + TypeScript, Vitest (happy-dom), Playwright, FastAPI + Pydantic v2, pytest.

**Spec:** `docs/superpowers/specs/2026-12-14-espn-direct-extras-design.md`: release step 5, and its section "Step 5 findings". Work continues on `feat/espn-direct-screens`, after step 4's commit `1d517f7`.

## Global Constraints

- **Steps 1–4's Global Constraints all still hold:**
  - identical JSON (camelCase, `null` for every missing optional field);
  - the fallback rule: ESPN first, the server on any failure except "not found" or a cancelled request;
  - ESPN requests never count toward the "Waking up the server" banner;
  - no new dependencies; eslint only, never prettier; ruff for the backend;
  - `$PY` = `C:/Users/silva/AppData/Local/Temp/claude/s/850261216021/scratchpad/venv/Scripts/python.exe`;
  - no commits during execution;
  - the Python→TypeScript rules for `int()`, `dict(zip())`, `setdefault`, `dict.fromkeys`, id-keyed dicts as `Map`s, `sum` → `pySum`, `round` → `pyRound`, `model_copy` → spread, and stable sorts.
- **One TypeScript file per Python module, same function order, names camelCased:**
  - `map_season_games` joins `espn/sim.ts`, as its first function;
  - `map_divisions` joins `espn/teams.ts`, at its place in `teams.py`;
  - new `espn/season.ts` (from `sim/season.py`) and `espn/backtest.ts` (from `sim/backtest.py`);
  - `DEFAULT_HOME_COURT` moves from `espn/matchup.ts` to `espn/season.ts`, as `matchup.py` imports it from `season.py`.
- **More Python→JavaScript rules for these modules:**
  - `x ** 2` → `x * x` (C's `pow(x, 2)` is the exact square; V8's `**` isn't guaranteed to be);
  - `round(x, n)` → `pyRound(x, n)`;
  - `math.erf` → `erf`, ported from FreeBSD msun's `s_erf.c` (the algorithm glibc uses);
  - `math.log`, `math.sqrt` → `Math.log`, `Math.sqrt`;
  - a Python `set` of team ids → the array in standings order (its sums go through `pySum`, which makes order irrelevant as in Python 3.12+);
  - `sorted(key=lambda g: (g.date is None, g.date, g.id))` → dated games first, by `Date.parse(date)`, then by id;
  - `league_today(dt)` → `leagueToday(new Date(dt))`;
  - a datetime written to JSON → `toDatetime(date.toISOString())` (`"2026-11-28T17:00:00Z"`, as pydantic writes it).
- **Golden files compare exactly, except the accuracy case.** Its floats come from C's `erf` and `log`, which differ in the last digits between platforms, even for the server. So that case compares numbers within `1e-12 × max(1, |a|, |b|)` and everything else exactly.
- **Saved copies** use `lib/savedData` only. They belong to one app build and are capped at 400,000 characters.
  - Kind `'season-month'`: key `YYYYMM`, value `SeasonGame[]`, the 12 most recent kept.
  - Kind `'backtest'`: key the season's end year (`'2026'`), value `Backtest`, 1 kept.
- **When a saved month is reused** (the owner's decision, 2026-12-14):
  - a month before this league month, with games and none of them in `pre`, `in` or `postponed`: reused for good;
  - a month after this league month, saved less than `DAY_MS = 86_400_000` ago: reused;
  - anything else, this month included: downloaded.
- **Month requests:** `{ESPN_SITE}/scoreboard?dates=YYYYMM&limit=1000`, at most 2 at a time (as `provider.season_games` does, for memory).
- **The worker:**
  - `espn/seasons.worker.ts`, typed by hand like `sim/season.worker.ts`;
  - a job that fails posts back its `ApiError`'s `kind`, `message` and `status`, and the runner rejects with an equal `ApiError`, so `direct()` decides as it would on the main thread;
  - where `Worker` is missing, the runner runs the job on the main thread; if the worker crashes, every waiting job finishes there instead.

## Review Focus

1. **A month's saved copy at each boundary:**
   - a finished month is never downloaded again;
   - this month always is;
   - a month to come is reused for a day, then downloaded again.

   Pinned in Task 3.
2. **A postponed game in a past month:** the month counts as unfinished, so it keeps being downloaded and the game stays on the remaining schedule. Pinned in Task 3.
3. **One month fails to download:** the server answers the whole odds request, as the server itself would fail. The odds are never built from a partial season. Pinned in Task 4.
4. **No worker** (an old WebView, or the worker crashing): the odds and accuracy are still built, on the main thread. Pinned in Task 3.
5. **The season turns over in July:** the saved accuracy result belongs to the old "last season", so the new one is built, not served. Pinned in Task 4.

---

### Task 1: The season's games, divisions and the odds input

**Files:**
- Modify: `backend/app/sim/season.py`, `backend/app/service.py`, `backend/tests/espn_golden.py`, `frontend/src/api/types.ts`, `frontend/src/espn/sim.ts`, `frontend/src/espn/teams.ts`, `frontend/src/espn/matchup.ts`, `frontend/src/espn/golden.spec.ts`, `frontend/src/espn/sim.spec.ts`, `frontend/src/espn/teams.spec.ts`
- Create: `frontend/src/espn/season.ts`, `frontend/src/espn/season.spec.ts`, 4 golden files

**Interfaces:**
- **Backend:** `point_margins(standings: Standings) -> dict[str, float]` in `sim/season.py`, placed before `priors_from`. It holds the loop now inside `StatsService.season_margins`, which calls it instead. Behaviour is unchanged.
- **Produces, in `api/types.ts`:** `export interface SeasonGame { id: string; date: string | null; home: string; away: string; state: GameState; homeScore: number | null; awayScore: number | null }`.
- **Produces, in `espn/sim.ts`:** `mapSeasonGames(raw: unknown, seasonTypes: number[] = [2], season: number | null = null): SeasonGame[]`.
  - The cup-final rule is `/\bcup\b.*\b(championship|final)\b/i`, tested on the notes' headlines joined with spaces.
  - States come from `mapStatus`.
- **Produces, in `espn/teams.ts`:** `mapDivisions(raw: unknown): Map<string, string>` (team id → division name).
- **Produces, in `espn/season.ts`:**
  - Constants: `GAME_SD = 12`, `PRIOR_GAMES = 10`, `DRIFT = 1`, `DEFAULT_HOME_COURT = 2.5`, `CARRYOVER = 0.6`, `HOME_COURT_PRIOR = 100`, `GAMES_PER_SEASON = 82`, and `REMAINING_STATES = new Set(['pre', 'in', 'postponed'])`.
  - `fitRatings(games: SeasonGame[], teamIds: string[], priors?: Map<string, number>, iterations = 100): { rating: Map<string, number>; games: Map<string, number>; homeCourt: number }`.
  - `uncertainty(gamesPlayed: number): number`.
  - `pointMargins(standings: Standings): Map<string, number>`.
  - `priorsFrom(lastSeason: Map<string, number>): Map<string, number>`.
  - `buildSeasonInput(standings: Standings, games: SeasonGame[], now: Date, lastSeason?: Map<string, number>, divisions?: Map<string, string>): SeasonSimInput`.

- [ ] **Step 1: Move the margins loop** into `point_margins`. Run `$PY -m pytest -q tests/test_sim.py`. Expected: PASS (unchanged behaviour).
- [ ] **Step 2: Add the golden cases.**
  - New `MAPPERS`, with helpers in the script:
    - `_standings(raw)`: `Standings(season=label, conferences=...)` from `map_standings`;
    - `"season_games": sim.map_season_games`;
    - `"past_season_games"`: `(raw, season)` → `{"regular": map_season_games(raw, season=int(season)), "postseason": map_season_games(raw, (3,), int(season))}`;
    - `"divisions": teams.map_divisions`;
    - `"season_input"`: `(scoreboard, standings, last, divisions, now)` → `build_season_input(_standings(standings), map_season_games(scoreboard), datetime.fromisoformat(now), point_margins(_standings(last)), map_divisions(divisions))`.
  - New `CASES`:
    - `season_games` (`scoreboard_season`);
    - `past_season_games` (`scoreboard_season_2026`, args `("2026",)`);
    - `divisions` (`standings_divisions`);
    - `season_input` (`scoreboard_season`, `standings`, `standings_2026`, `standings_divisions`, args `("2026-11-28T17:00:00+00:00",)`).
  - Run `$PY -m tests.espn_golden`. Expected: 25 files written; the 21 old ones unchanged (`git diff --stat` shows only new files).
- [ ] **Step 3: Write the failing tests.**
  - `golden.spec.ts`: the 4 new cases. The TypeScript side of `season_input` composes the same functions, with `new Date(args[0])`.
  - Port these tests one-to-one (same names, camelCased; same values):
    - from `test_sim.py`, `test_season_games_from_scoreboards` and `test_cup_final_and_other_season_types_are_skipped` → `sim.spec.ts`;
    - from `test_sim.py`, `test_ratings_reward_margin_and_adjust_for_opponents`, `test_ratings_without_results_are_even`, `test_season_input_from_fixtures`, `test_priors_carry_over_part_of_last_season` and `test_tiebreaker_inputs` → `season.spec.ts`;
    - `test_last_season_margins_feed_the_ratings` as a `pointMargins` test on `standings_2026`: 30 teams, and the best margin above 5.
  - `teams.spec.ts`: `mapDivisions` gives 30 teams, with the Knicks (`'18'`) in `'Atlantic'`, and an empty `Map` for `{}`.
- [ ] **Step 4: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL (`season.ts` is missing; the new goldens have no mapper).
- [ ] **Step 5: Implement** `SeasonGame`, `mapSeasonGames`, `mapDivisions` and `season.ts`. Make `matchup.ts` import `DEFAULT_HOME_COURT`.
- [ ] **Step 6: Run the tests**: `npx vitest run src/espn && npm run typecheck`, then `$PY -m pytest -q` in `backend/`. Expected: PASS, all 25 goldens equal.

---

### Task 2: The accuracy replay

**Files:**
- Modify: `backend/tests/espn_golden.py`, `frontend/src/espn/golden.spec.ts`
- Create: `frontend/src/espn/backtest.ts`, `frontend/src/espn/backtest.spec.ts`, 1 golden file

**Interfaces:**
- Consumes: `SeasonGame`, everything in `season.ts`, `seasonLabel` (from `lib/sim.ts`), `leagueToday`, `toDatetime`, `pySum`, `pyRound`.
- **Produces, in `espn/backtest.ts`:**
  - Constants: `CHECKPOINTS = [[12, 1], [1, 1], [2, 1], [3, 1]]`, `CALIBRATION_BINS = 10`, `HOME_PRIOR_GAMES = 50`, `UPSETS = 5`.
  - `erf(x: number): number` and `normalCdf(z: number): number`.
  - `scoreGames(games: SeasonGame[], teamIds: string[], priors: Map<string, number>, refs: Map<string, TeamRef>): GameBacktest`.
  - `outcome(regular: SeasonGame[], postseason: SeasonGame[]): SeasonOutcome`.
  - `checkpointDates(season: number): [string, string][]`.
  - `buildBacktest(season: number, regular: SeasonGame[], postseason: SeasonGame[], standings: Standings, lastSeason: Map<string, number>, divisions: Map<string, string>, now: Date): Backtest`.
  - The warm-started ratings class stays private.

- [ ] **Step 1: Add the golden case.**
  - `MAPPERS["backtest"]`: `(scoreboard, standings, before_last, divisions, season, now)` → `build_backtest(int(season), regular, postseason, _standings(standings), point_margins(_standings(before_last)), map_divisions(divisions), datetime.fromisoformat(now))`. `regular` and `postseason` are read as `past_season_games` reads them.
  - `CASES`: `backtest` (`scoreboard_season_2026`, `standings`, `standings_2025`, `standings_divisions`, args `("2026", "2026-11-28T17:00:00+00:00")`).
  - Run `$PY -m tests.espn_golden`. Expected: 26 files written.
- [ ] **Step 2: Write the failing tests.**
  - `golden.spec.ts`: the `backtest` case, through a `closeDeep(actual, expected)` helper:
    - numbers within `1e-12 × max(1, |a|, |b|)`;
    - arrays of the same length, objects with the same keys, everything else equal.

    Every other case keeps `toEqual`.
  - `backtest.spec.ts`:
    - `it('matches Python\'s erf')`: for each `[x, py]` pair, `|erf(x) − py| ≤ 1e-15 × |py|`. The pairs are:
      - `[-0.3, -0.3286267594591274]`
      - `[0.1, 0.1124629160182849]`
      - `[0.5, 0.5204998778130465]`
      - `[0.84375, 0.7672256612323417]`
      - `[1, 0.8427007929497149]`
      - `[1.25, 0.9229001282564582]`
      - `[2, 0.9953222650189527]`
      - `[2.857142857142857, 0.9999466876886117]`
      - `[4, 0.9999999845827421]`
      - `[6, 1]`

      This also checks `erf(0) === 0`.
    - Port every test of `test_backtest.py` except `test_backtest_endpoint`, one-to-one (same names, camelCased; same values).
- [ ] **Step 3: Run them to see them fail**: `npx vitest run src/espn`. Expected: FAIL (`backtest.ts` is missing).
- [ ] **Step 4: Implement** `backtest.ts`. `erf` is the msun `s_erf.c` double-precision algorithm with its constants: the five ranges, and the `exp(-z*z-0.5625)*exp((z-x)*(z+x)+R/S)` split, with the low word cleared through a `DataView`.
- [ ] **Step 5: Run the tests**: `npx vitest run src/espn && npm run typecheck`. Expected: PASS, all 26 goldens equal (the backtest within the tolerance).

---

### Task 3: Saved months and the seasons worker

**Files:**
- Create: `frontend/src/espn/seasons.ts`, `frontend/src/espn/seasons.worker.ts`, `frontend/src/espn/seasons.spec.ts`

**Interfaces:**
- Consumes: `espnJSON`, `ESPN_SITE`, `mapSeasonGames`, `buildBacktest`, `readSaved`, `writeSaved`, `leagueToday`.
- **Produces, in `espn/seasons.ts`:**
  - `DAY_MS = 86_400_000`.
  - `reusableMonth(games: SeasonGame[], savedAt: number, month: string, thisMonth: string, now: number): boolean`, following the Global Constraints rule.
  - `downloadMonths(months: string[], fresh: boolean): Promise<Map<string, SeasonGame[]>>`: each month's regular-season games, at most 2 requests at a time.
  - `replaySeason(job: BacktestJob): Promise<Backtest>`. It downloads October of `job.season − 1` to June of `job.season` (9 months, 2 at a time) and reads regular-season and playoff games of that season only. Games are de-duplicated by id, a later month's copy winning, as `provider.past_season_games` does. No regular-season games → `ApiError('not_found', 'No games for the {season} season')`. Then `buildBacktest(..., new Date(job.now))`.
  - `interface BacktestJob { season: number; standings: Standings; lastSeason: Map<string, number>; divisions: Map<string, string>; now: number }`. Maps survive `postMessage`.
  - `seasonsRunner()`, a lazily created module-level runner, `{ months(months: string[], fresh: boolean): Promise<Map<string, SeasonGame[]>>; backtest(job: BacktestJob): Promise<Backtest> }`. It is shaped like `sim/runner.ts`: worker first, the main thread where `Worker` is undefined or after a crash, and failed jobs coming back as `ApiError`s. A cancelled screen doesn't cancel a running job; its result is dropped (`ponytail:` comment).
  - `seasonGames(months: string[], fresh: boolean): Promise<SeasonGame[]>`:
    - reads each month's saved copy and keeps those `reusableMonth` allows;
    - downloads the rest through the runner, and saves each downloaded month (`writeSaved('season-month', month, games, 12)`);
    - returns all games in month order, de-duplicated by id (a later month wins, as `provider.season_games` does);
    - with no games at all → `ApiError('server', 'ESPN returned no games for the season')`.
- **Produces, `espn/seasons.worker.ts`:** messages `{ id, kind: 'months', months, fresh }` and `{ id, kind: 'backtest', job }`. Replies are `{ id, value }` or `{ id, error: { kind, message, status } }`.

- [ ] **Step 1: Write the failing tests** in `seasons.spec.ts`. Clear `localStorage` before each test. Fetch is stubbed with month responses cut from `scoreboard_season` by date prefix (a `monthOf(fixture, 'YYYYMM')` helper, as the stand-in does).
  - `reusableMonth`:
    - `it('reuses a finished month for good')`: October 2026, all `post`, saved a year ago, this month `202612` → `true`.
    - `it('downloads this month every time')`: `202612` with this month `202612`, saved a second ago → `false`.
    - `it('reuses a month to come for a day')`: `202702`, saved 23 h ago → `true`; saved 25 h ago → `false`.
    - `it('keeps downloading a past month with a postponed game')`: `202611`, one game `postponed` → `false`.
    - `it('never reuses an empty month')`: `[]` → `false`.
  - `seasonGames`:
    - `it('downloads only the months it cannot reuse')`: fake `Date` at `2026-12-14T17:00:00Z`; Oct 2026 saved as all `post`; Nov and Dec not saved → only the Nov and Dec URLs are fetched, and the result holds all three months' games.
    - `it('saves what it downloads')`: after a call, `readSaved('season-month', '202611')` holds that month's games.
  - **Runner** (Vitest has no `Worker`):
    - `it('runs on the main thread without a worker')`: `seasonsRunner().months(['202611'], false)` returns November's games.
    - `it('finishes a job on the main thread when the worker crashes')`: stub a `Worker` class whose instances fire `onerror` after `postMessage` → the job still resolves, with November's games.
    - `it('returns a failed job as the same ApiError')`: a month answering 404 → rejects with `kind: 'not_found'`.
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/espn/seasons.spec.ts`. Expected: FAIL (`seasons.ts` is missing).
- [ ] **Step 3: Implement** `seasons.ts` and `seasons.worker.ts`.
- [ ] **Step 4: Run the tests**: `npx vitest run src/espn && npm run typecheck && npm run lint`. Expected: PASS.

---

### Task 4: Odds and accuracy from ESPN

**Files:**
- Modify: `frontend/src/espn/index.ts`, `frontend/src/api/index.ts`, `frontend/src/api/index.spec.ts`

**Interfaces:**
- Consumes: `seasonGames`, `seasonsRunner`, `buildSeasonInput`, `pointMargins`, `mapDivisions`, `currentSeason`, `leagueToday`, `readSaved`, `writeSaved`, and `espn.calendar`.
- **Produces:**
  - **`standings(options?, season?)`**: the step-3 function, with `{ season }` sent when given (as `provider.standings(season)`).
  - **`divisions(options?)`**: `standings` with `{ level: 3 }`, mapped by `mapDivisions`. If empty → `ApiError('server', 'ESPN standings had no divisions')`.
  - **`espn.seasonSim(options?): Promise<SeasonSimInput>`**, following `service.season_sim`:
    - the calendar, the standings, last season's `pointMargins` (`standings(options, current − 1)`) and the divisions, all at once;
    - if the calendar or the standings fail, it fails, and the server answers; failed margins or divisions → an empty `Map`;
    - the months are the sorted, de-duplicated `YYYYMM` of the calendar's dates, and the games come from `seasonGames(months, fresh)`;
    - returns `buildSeasonInput(standings, games, new Date(), margins, divisions)`.
  - **`espn.backtest(options?): Promise<Backtest>`**, following `service.backtest`:
    - `season = currentSeason(leagueToday()) − 1`;
    - a saved `'backtest'` copy for that season is returned with no request;
    - otherwise it fetches the standings, `standings(options, season − 1)` → `pointMargins`, and the divisions, all at once, and any failure fails the whole request;
    - then `seasonsRunner().backtest({ season, standings, lastSeason, divisions, now: Date.now() })`;
    - the result is saved (`writeSaved('backtest', String(season), result, 1)`) and returned. A result over the 400,000-character cap isn't saved, so the page would rebuild it on every visit; the recorded season's is about 283,000.
  - **`api.seasonSim`** and **`api.backtest`** go through `direct()`. The backtest's server call keeps its 90 s timeout.
  - The `api` doc comment: everything comes from ESPN except the AI and the calendar feed.

- [ ] **Step 1: Write the failing tests** in `api/index.spec.ts`. Clear `localStorage` before each. ESPN is served from the fixtures: months are cut from `scoreboard_season` / `scoreboard_season_2026` (`monthOf`), the base scoreboard is `scoreboard_live` (the calendar), `standings?season=` is `standings_{season}`, and `level=3` is `standings_divisions`.
  - **Odds:**
    - `it('builds the odds from ESPN')`, with fake `Date` at `2026-11-28T17:00:00Z`: equals the `season_input` golden's output; the server isn't asked.
    - `it('asks the server for the odds when a month fails')`: one month answers 503 twice → `/api/sim/season` asked once.
    - `it('builds the odds without last season or divisions')`: `standings?season=2026` and `level=3` answer 500 → an input with every `division` null; the server isn't asked.
    - `it('downloads a finished month once')`: two calls → the October 2026 URL is fetched once.
  - **Accuracy:**
    - `it('builds last season\'s accuracy from ESPN')`, with fake `Date` at `2026-11-28T17:00:00Z`: `closeDeep` to the `backtest` golden's output; the server isn't asked.
    - `it('serves the saved accuracy result without asking anyone')`: two calls → the second makes no request.
    - `it('builds a new accuracy result when the season turns over')`: one call at `2026-11-28`, then one at `2027-07-02` → the second fetches the 2026-27 months (October 2026 to June 2027).
    - `it('leaves a season without games to ESPN\'s not found')`: every month empty → rejects `not_found`; the server isn't asked.
- [ ] **Step 2: Run them to see them fail**: `npx vitest run src/api`. Expected: FAIL (both still come from `/api/`).
- [ ] **Step 3: Implement** the two `espn` functions, the `standings` season parameter, `divisions`, the `api` switch and the doc comment.
- [ ] **Step 4: Run all unit tests**: `npm run lint && npm run typecheck && npm test`. Expected: all pass.

---

### Task 5: Browser tests, docs, and every check

**Files:**
- Modify: `frontend/e2e/everyday.spec.ts`, `frontend/e2e/sims.spec.ts` (only if a timeout needs it), `README.md`

**Interfaces:**
- Consumes: the ESPN stand-in. It already serves month scoreboards, `standings?season=` and `level=3` from the fixtures.

- [ ] **Step 1: Check the stand-in sees the worker's requests.** Open `/standings/odds` in a quick Playwright run and collect `page.on('request')` URLs. Expected: the month URLs (`scoreboard?dates=YYYYMM&limit=1000`) appear, served by the stand-in. If they don't, rule and ledger: the worker's requests escape the stand-in, so move the downloads to the main thread and keep only the reading and the replay in the worker. Then rerun.
- [ ] **Step 2: Add rows to `SCREENS`.** Give rows an optional `within` (default `2_000`); the slow-server test then delays `/api/**` by `Math.max(8_000, within + 6_000)`.

  | Screen | Open | ESPN, each asked once | Server endpoint, never asked | Ready when |
  |---|---|---|---|---|
  | the odds | `/standings/odds` | `{SITE}/scoreboard?dates=202611&limit=1000`, `{WEB}/v2/sports/basketball/nba/standings?level=3` | `/api/sim/season` | 15 `odds-row` in `odds-east`, `within: 20_000` |
  | the accuracy | `/standings/accuracy` | `{SITE}/scoreboard?dates=202510&limit=1000` … `202606` (9 URLs), `standings?season=2025` | `/api/sim/backtest` | 30 `checkpoint-row`, `within: 30_000` |

  - New tests in `everyday.spec.ts`:
    - `test('the odds opened again: only months that can still change are downloaded')`: open the odds, wait until ready, reload, and wait until ready again. Expected: the second load asks for fewer month URLs than the first, and not `202610`.
    - `test('the accuracy opened again: nothing is downloaded')`: open the accuracy page, wait until ready, reload, and wait until ready again. Expected: no `scoreboard?dates=` and no `/api/sim/backtest` request on the second load.
- [ ] **Step 3: Run them**: `COURTSIDE_PYTHON=$PY npx playwright test everyday sims`. Expected: PASS on desktop and phone.
  - To see that the rows can fail, point `api.backtest` back at the server for one run. The accuracy rows must fail. Then restore it.
- [ ] **Step 4: Docs** (`README.md`):
  - "No waiting for the server" and the frontend bullet: everything comes from ESPN except the AI and the calendar feed.
  - The odds' first load is about 2 MB. Later loads download only the months that can still change (months to come once a day). The accuracy page is about 2.4 MB once a season, then saved.
  - The architecture label.
- [ ] **Step 5: Run every check.**
  - In `backend/`: `$PY -m pytest -q`, `$PY -m ruff check .`, `$PY -m ruff format --check .`.
  - In `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`, `COURTSIDE_PYTHON=$PY npm run test:e2e`.
  - Expected: everything passes; the e2e run has only its 2 usual skips.
- [ ] **Step 6: Check it on live data.**
  - **Start fresh:** restart the `prod-local` preview (port 8780), then rebuild `dist` with a plain `npx vite build`.
  - **Network, at phone size:** open the odds and the accuracy page. Neither asks `/api/sim/…`. Reload both: the accuracy page downloads nothing, and the odds download only this month and any unfinished past month.
  - **Same answers as the server:** a throwaway Vitest file in the scratchpad's `src/`, `environment: 'node'` with real `fetch` (the runner falls back to the main thread there):
    - `espn.seasonSim()` deep-equals `/api/sim/season`, except `updated`;
    - `espn.backtest()` is `closeDeep` to `/api/sim/backtest`, except `generated`;
    - fetch both sides in the same minute; if only a live game differs, fetch both again;
    - log how long `espn.backtest()` took.
