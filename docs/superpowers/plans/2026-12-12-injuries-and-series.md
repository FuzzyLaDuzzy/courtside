# Injuries and Season Series Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An injury report before tip-off and the season series on every game page.

**Architecture:** The backend maps the `injuries` and `seasonseries` blocks of the ESPN summary it
already fetches into `GameDetail.injuries` and `GameDetail.series`. Two small cards render them;
`GameView` decides where (injuries only inside the before-tip-off block).

**Tech Stack:** FastAPI + Pydantic, Vue 3 + TypeScript + Tailwind, pytest, Vitest (+ @vue/test-utils), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-injuries-and-series-design.md`

## Global Constraints

- No new requests or endpoints: both come from the summary the game detail already loads.
- Injuries only before tip-off (`status.state === 'pre'`); the series in every state.
- Injury wording matches the player page: "Out (Groin)", "Day-To-Day (Ankle)"; status alone when there's no detail.
- Lists come away first, then home, like `teams` and `leaders`.
- Backend: `ruff check`, `ruff format --check`, `pytest`. Frontend: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run test:e2e`.

## Review Focus

1. A meeting that was postponed or canceled (state `post`, no winner, 0–0): the row shows ESPN's status ("Postponed"), no scores, nothing bold (Task 2 component test).
2. A team ESPN doesn't list, or lists with nobody: that team's column says "None reported" (Task 2 component test).
3. Injury entries without a player id or status: left out, no crash (Task 1 test).
4. This game in the series: marked "This game" and not a link; other meetings link to their game (Task 2 component test).
5. Playoffs with two series: both shown, each under its ESPN title (Task 2 component test).

---

### Task 1: Backend: injuries and series in the game detail

**Files:**
- Modify: `backend/app/models.py` (new models after `Play`; two `GameDetail` fields)
- Modify: `backend/app/providers/espn/athletes.py` (`injury_label`, `map_injuries`; `_injury` uses `injury_label`)
- Create: `backend/app/providers/espn/series.py` (`map_season_series`)
- Modify: `backend/app/providers/espn/boxscore.py` (wire both, injuries sorted away/home like `leaders`)
- Modify: `backend/tests/fixtures/summary_final.json`, `summary_live.json`, `summary_pre.json` (add real `injuries` and `seasonseries`, trimmed to the fields below; final from ESPN game 401909326, live and pre from 401910046)
- Test: `backend/tests/test_injuries_series.py`

**Interfaces:**
- Produces (JSON camelCase):
  - `InjuredPlayer(id: str, name: str, injury: str)`; `TeamInjuries(team_id: str, players: list[InjuredPlayer] = [])`
  - `SeriesGame(id: str, date: str, state: str, status: str, away_id: str, home_id: str, away_score: int | None = None, home_score: int | None = None, winner_id: str | None = None)`; scores are `None` when `state == "pre"`.
  - `SeasonSeries(title: str, summary: str | None = None, games: list[SeriesGame] = [])`
  - `GameDetail.injuries: list[TeamInjuries] = []`, `GameDetail.series: list[SeasonSeries] = []`
  - `injury_label(injury: dict[str, Any]) -> str | None`, `map_injuries(raw: Any) -> list[TeamInjuries]`, `map_season_series(raw: Any) -> list[SeasonSeries]`
- Fixture trim: injury items keep `status`, `date`, `athlete{id, displayName, shortName}`, `type{description}`, `details{type, location, returnDate}`, team `{id, abbreviation, displayName}`; series keep `type, title, summary, completed, totalCompetitions, seriesScore` and events `{id, date, status, statusType{state, completed, description, detail, shortDetail}, competitors[{homeAway, winner, score, team{id, abbreviation}}]}`.

- [ ] **Step 1: Write the failing tests**
  - `test_injury_report_from_the_summary`: `map_game_detail(summary_final).injuries` team ids are
    `["14", "18"]` (away MIA first); NY's players include name "M. McBride" (ESPN's shortName) with
    injury "Out (Groin)".
  - `test_injury_entries_without_player_or_status_are_dropped`: inline entries missing `athlete.id` or `status` are skipped; `injury_label({"status": "Out"}) == "Out"`.
  - `test_season_series_from_the_summary`: `map_game_detail(summary_final).series[0]` has summary
    "MIA leads series 1-0", 3 games; the first is id "401909326", state "post", status "Final",
    away "14" 108, home "18" 105, winner "14"; the next one is state "pre" with both scores `None`.
- [ ] **Step 2: Run** `pytest tests/test_injuries_series.py -q` → fails (no module / no fields).
- [ ] **Step 3: Implement** models, helpers, wiring; patch the fixtures with a script that fetches the two
  real summaries and writes only the trimmed fields (keep the files' 1-space JSON indent).
- [ ] **Step 4: Run** `ruff check . && ruff format --check . && pytest -q` → all pass.

### Task 2: Frontend: types and the two cards

**Files:**
- Modify: `frontend/src/api/types.ts` (types; `GameDetail.injuries?`, `GameDetail.series?`)
- Create: `frontend/src/components/game/InjuryReport.vue`, `frontend/src/components/game/SeriesList.vue`
- Test: `frontend/src/components/game/InjuryReport.spec.ts`, `frontend/src/components/game/SeriesList.spec.ts`

**Interfaces:**
- Consumes: Task 1 JSON.
- Produces: `InjuryReport` props `{ injuries: TeamInjuries[]; sides: { side: 'away' | 'home'; team: TeamRef; accent: string }[] }`
  (one column per side, player names `RouterLink` to `{ name: 'player', params: { id } }`, badge styled like
  `RosterGrid`'s, "None reported" when the side has no players; test id `injured-player`).
  `SeriesList` props `{ series: SeasonSeries[]; gameId: string; away: TeamRef; home: TeamRef }`
  (one row per game, test id `series-game`; scores shown when state is `in`, or `post` with a winner,
  winner bold; otherwise ESPN's `status` for `post` and the local date and time for `pre`; the row for
  `gameId` says "This game" and isn't a link, others `RouterLink` to `{ name: 'game', params: { id } }`;
  each series' `summary` shown; its `title` shown only when there is more than one series).

- [ ] **Step 1: Write the failing component tests** (mount with `global.stubs.RouterLink: RouterLinkStub`)
  - Injuries: two sides, NY with McBride "Out (Groin)" and MIA with none → NY lists "M. McBride" and
    "Out (Groin)" linking to player 4431823; MIA says "None reported"; a side missing from `injuries` also says "None reported".
  - Series: a final 108–105 game (this game), a `pre` game, a postponed `post` game with no winner →
    3 rows; first says "This game", has no link, "108" is bold; second links to its game and shows no score;
    third shows "Postponed" and no score; summary text shown; with two series both titles show.
- [ ] **Step 2: Run** `npx vitest run src/components/game` → fails (no components).
- [ ] **Step 3: Implement** types and components (dates with `dateFormatter` from `@/lib/dates`).
- [ ] **Step 4: Run** `npm test && npm run typecheck` → pass.

### Task 3: Frontend: on the game page

**Files:**
- Modify: `frontend/src/views/GameView.vue`, `README.md` (Game bullet: injury report before tip-off, season series)
- Test: `frontend/e2e/series.spec.ts`

**Interfaces:**
- Consumes: Task 2 components.
- Produces in `GameView`: inside the `isPre` grid, `<SectionCard title="Injuries" data-testid="injuries">` (when
  `detail.injuries` is non-empty) and `<SectionCard title="Season series" data-testid="season-series">`
  (when `detail.series?.length`); in the live/final left column, the same series card after the comparison.

- [ ] **Step 1: Write the failing e2e test** `frontend/e2e/series.spec.ts`
  - Final game: `season-series` contains "MIA leads series 1-0", 3 `series-game` rows, the first says "This game";
    `injuries` is not on the page.
  - Live game: `season-series` is visible; `injuries` is not on the page.
- [ ] **Step 2: Run** `npx playwright test series` → fails.
- [ ] **Step 3: Implement** the wiring and README line.
- [ ] **Step 4: Run** `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e` → pass.

### Task 4: Look at it, review, commit

- [ ] **Step 1:** Look at a real game before tip-off (injuries) and a finished one (series), phone and desktop, dark and light.
- [ ] **Step 2:** Fresh whole-branch review; fix Critical/Important with a failing test first.
- [ ] **Step 3:** Commit once the user says so.
