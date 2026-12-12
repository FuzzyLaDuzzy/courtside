# Play-by-play Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A play-by-play card on the game page: every play, by quarter, newest first, with a scoring-only switch.

**Architecture:** The backend maps ESPN's `plays` (already in the summary it fetches) into
`GameDetail.plays`; the game page's existing 30-second poll keeps it fresh. A pure helper module
filters and orders plays; a card component renders them under the shot chart.

**Tech Stack:** FastAPI + Pydantic (backend), Vue 3 + TypeScript + Tailwind (frontend), pytest, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-play-by-play-design.md`

## Global Constraints

- Plays travel inside the game detail response; no new endpoint, store or polling.
- Newest play first; the card opens on the latest quarter; "All plays / Scoring" switch.
- Every ESPN play with text is kept (substitutions and timeouts included); whitespace collapsed.
- Score shown as away–home, on scoring plays only.
- Not in scope: player-name links, play icons, animating new plays.
- Backend: `ruff check`, `ruff format --check`, `pytest` clean. Frontend: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e` clean.

## Review Focus

1. A live game enters a new quarter while the user hasn't picked one: the card follows to the new quarter; once they pick one, it stays put (Task 3, via `latestPeriod` test and the follow rule).
2. "Scoring" in a quarter with no scoring plays yet (a live game just started): a one-line message, not an empty card (Task 3 e2e on the live game).
3. Plays with no team (end of period, end of game, official timeouts, challenges): no team bar, no crash (Task 1 test; `teamId: string | null` in Task 2).
4. ESPN text with line breaks and doubled spaces ("bad pass\nturnover"): one clean line (Task 1 test).
5. Overtime: the quarter picker shows OT, 2OT (Task 2 `periodOptions` test).

---

### Task 1: Backend: plays in the game detail

**Files:**
- Modify: `backend/app/models.py` (add `Play` after `Shot`; `GameDetail.plays`)
- Create: `backend/app/providers/espn/plays.py`
- Modify: `backend/app/providers/espn/boxscore.py` (`plays=map_plays(data)` in the `GameDetail(...)` call)
- Test: `backend/tests/test_plays.py`

**Interfaces:**
- Produces: `class Play(ApiModel)`: `id: str`, `period: int`, `clock: str`, `team_id: str | None = None`,
  `text: str`, `scoring: bool = False`, `away_score: int`, `home_score: int` (JSON: camelCase).
  `GameDetail.plays: list[Play] = []`. `map_plays(raw: Any) -> list[Play]` in game order.

- [ ] **Step 1: Write the failing tests** in `backend/tests/test_plays.py`
  - `test_every_play_with_text_in_game_order`: `map_plays(summary_final)` has 226 plays, 118 with
    `scoring`; the last is "Jalen Brunson misses 25-foot three point pullup jump shot"; the last
    scoring play is period 4, clock "7.2", team "14", text "Pelle Larsson makes dunk (Davion Mitchell
    assists)", away 108, home 105. `map_game_detail(summary_final).plays` has 226 too.
  - `test_messy_plays_are_cleaned_up`: an inline `{"plays": [...]}` where
    "Tyler Nickel bad pass\nturnover  (Davion Mitchell steals)" comes out as
    "Tyler Nickel bad pass turnover (Davion Mitchell steals)"; a play without text is dropped; an
    "End of the 4th Quarter" play with no `team` has `team_id is None`; a play missing
    `awayScore`/`homeScore` keeps the previous play's score.
- [ ] **Step 2: Run** `pytest tests/test_plays.py -q` → fails (no module `app.providers.espn.plays`).
- [ ] **Step 3: Implement** `Play`, `map_plays` and the `GameDetail` wiring. Use `app.parse` helpers
  (`dicts`, `dig`, `to_str`, `to_int`, `to_bool`) as `shots.py` does; text is `" ".join(text.split())`;
  scores carry forward from the previous play, starting at 0–0.
- [ ] **Step 4: Run** `ruff check . && ruff format --check . && pytest -q` → all pass.

### Task 2: Frontend: types and play helpers

**Files:**
- Modify: `frontend/src/api/types.ts` (`Play`; `GameDetail.plays?: Play[]`)
- Modify: `frontend/src/lib/shots.ts` (add `periodOptions`), `frontend/src/components/game/ShotChart.vue` (use it)
- Create: `frontend/src/lib/plays.ts`
- Test: `frontend/src/lib/plays.spec.ts`, `frontend/src/lib/shots.spec.ts`

**Interfaces:**
- Consumes: the JSON from Task 1.
- Produces: `interface Play { id: string; period: number; clock: string; teamId: string | null; text: string; scoring: boolean; awayScore: number; homeScore: number }`.
  `periodOptions(periods: readonly number[]): { value: string; label: string }[]` ('all' then Q1 up
  to the later of Q4 and the highest period, labelled by `periodLabel`).
  `latestPeriod(plays: readonly Play[]): number` (1 when empty).
  `playsToShow(plays: readonly Play[], period: number | null, scoringOnly: boolean): Play[]` (newest first; `null` = all quarters).

- [ ] **Step 1: Write the failing tests**
  - `periodOptions([1, 2])` → values `['all','1','2','3','4']`; `periodOptions([6])` labels end `'OT', '2OT'`.
  - `latestPeriod([])` → 1; with plays in periods 1–5 → 5.
  - `playsToShow`: newest first; period filter; `scoringOnly` filter; both together; empty input → `[]`.
- [ ] **Step 2: Run** `npm test -- plays shots` → fails.
- [ ] **Step 3: Implement** the type, helpers, and switch `ShotChart.vue`'s `periodOptions` computed to the helper.
- [ ] **Step 4: Run** `npm test && npm run typecheck` → pass.

### Task 3: Frontend: the play-by-play card

**Files:**
- Create: `frontend/src/components/game/PlayByPlay.vue`
- Modify: `frontend/src/views/GameView.vue` (card after the shot chart)
- Test: `frontend/e2e/plays.spec.ts`
- Modify: `README.md` (Features: a play-by-play bullet after the shot chart)

**Interfaces:**
- Consumes: `Play`, `periodOptions`, `latestPeriod`, `playsToShow` (Task 2); `sides` as `ShotChart` takes them.
- Produces: `PlayByPlay` props `{ plays: Play[]; sides: { side: 'away' | 'home'; team: TeamRef; accent: string }[] }`;
  test ids `play` (each row) and `play-score`; in `GameView`:
  `<SectionCard v-if="!isPre && detail.plays?.length" title="Play-by-play" class="mt-6" data-testid="play-by-play">`.

- [ ] **Step 1: Write the failing e2e test** `frontend/e2e/plays.spec.ts`
  - Final game: the card's "Play-by-play quarter" radio Q4 is checked; first `play` row contains
    "Jalen Brunson misses 25-foot three point pullup jump shot"; after clicking the "Scoring" radio the
    first row contains "Pelle Larsson makes dunk" and its `play-score` reads `108–105`; after "All plays"
    and "Q1", 51 rows.
  - Live game: after "Scoring", the card shows "No scoring plays in Q1."
- [ ] **Step 2: Run** `npx playwright test plays` → fails (no card).
- [ ] **Step 3: Implement** the card. Quarter control labelled "Play-by-play quarter"; a second
  `SegmentedControl` labelled "Plays shown" with "All plays" / "Scoring". Follow rule:
  `picked = ref<string | null>(null)`; the control's model reads `picked ?? String(latestPeriod(plays))`
  and writes `picked`. Rows in an `<ol>`, keyed by id: clock (tabular numbers), a bar in the team's
  accent with its abbreviation (nothing for `teamId: null`), the text; scoring rows bold with
  `awayScore–homeScore`. Empty result: "No scoring plays in Q1." (the picked quarter's label, or
  "this game" for All).
- [ ] **Step 4: Run** `npm run lint && npm run typecheck && npm test && npm run build && npm run e2e` → pass.

### Task 4: Look at it, then commit

- [ ] **Step 1:** Run the app on recorded data, look at the card on desktop and phone sizes, light and dark.
- [ ] **Step 2:** Commit once the user says so: `git add` the files above and the spec and plan;
  message "Play-by-play on the game page".
