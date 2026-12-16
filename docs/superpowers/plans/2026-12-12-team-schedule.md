# Team Schedule Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full-season schedule page per team, and a calendar feed of the team's games.

**Architecture:** The backend already caches each team's whole schedule (`service.team` → cache key
`schedule`). A new endpoint returns all of it, and a second one renders it as iCalendar text. The
frontend adds a `/team/:id/schedule` page that groups games by month and reuses `TeamGames` rows.

**Tech Stack:** FastAPI + Pydantic, Vue 3 + TypeScript + Tailwind, pytest + respx, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-team-schedule-design.md`

## Global Constraints

- No new ESPN requests: both endpoints read the schedule cache entry the team page fills.
- Months and day labels in league time (`LEAGUE_TZ`, America/New_York), like `TeamGames`.
- Event titles: "{team.name} vs {opp.name}" at home, "{team.name} @ {opp.name}" away; final games
  add " (W 112-104)" / " (L 98-110)", this team's score first.
- iCalendar: CRLF line ends, text escaped (`\\`, `\;`, `\,`, `\n`), lines folded at 75 octets.
- Commit only when the user asks (their standing rule); the steps below end at green tests.

## Review Focus

1. A game early in a UTC day (e.g. `2026-12-01T00:30Z`) belongs to the previous ET month.
2. A team or venue name with a comma or semicolon must not break the calendar file.
3. Coming back to the schedule from a game keeps the saved scroll position (no jump to the next game).
4. The feed URL must use `VITE_API_BASE` (absolute in the Android build), not the page's origin.
5. A postponed or cancelled game: postponed keeps its row and gets "(postponed)" in the calendar;
   cancelled becomes `STATUS:CANCELLED`.

---

### Task 1: Schedule endpoint

**Files:** Modify `backend/app/models.py`, `backend/app/service.py:127-140`, `backend/app/api.py`;
Test `backend/tests/test_api.py`, `backend/tests/test_fixture_mode.py`

**Interfaces:**
- Produces: `class TeamSchedule(ApiModel): team: TeamRef; games: list[GameSummary] = []`;
  `StatsService.team_schedule(team_id: str) -> CacheResult[TeamSchedule]`;
  `GET /api/teams/{team_id}/schedule` (`EspnId`, `response_model=TeamSchedule`).

- [ ] **Step 1: Failing tests.** In `test_api.py`, reusing `_mock_team`:
  `test_team_schedule_lists_every_game_in_order` — `GET /api/teams/18/schedule` → 200,
  `body["team"]["abbreviation"] == "NY"`, `len(body["games"]) == 14`, dates ascending, and
  cache-control starts with `public, max-age=`. `test_unknown_team_schedule_is_404` like the team one.
  In `test_fixture_mode.py` add `("/api/teams/18/schedule", lambda b: len(b["games"]) == 14)`.
- [ ] **Step 2:** Run `cd backend && .venv/Scripts/python -m pytest tests/test_api.py -k schedule -q` → FAIL (404 route).
- [ ] **Step 3:** Move `load_schedule` out of `team()` into `async def _schedule(self, team_id) -> CacheResult[list[GameSummary]]`
  (same key and TTL); `team()` and the new `team_schedule()` both use it; `team_schedule` gathers
  `team_overview` + `_schedule` and returns `_merge(TeamSchedule(team=overview.value.team, games=...), overview, schedule)`.
  Add the route next to `team`.
- [ ] **Step 4:** Run the whole backend suite → PASS.

### Task 2: Calendar feed

**Files:** Create `backend/app/ics.py`, `backend/tests/test_ics.py`; Modify `backend/app/api.py`; Test `backend/tests/test_api.py`

**Interfaces:**
- Consumes: `StatsService.team_schedule`.
- Produces: `team_calendar(team: TeamRef, games: list[GameSummary], site: str, now: datetime) -> str`;
  `GET /api/teams/{team_id}/calendar.ics` → `Response(media_type="text/calendar; charset=utf-8")`,
  cache headers as `_send`, `site = str(request.base_url).rstrip("/")`.

- [ ] **Step 1: Failing tests** in `test_ics.py`, on small hand-built `GameSummary` values:
  - `test_one_event_per_dated_game` — 2 dated games + 1 with `date=None` → 2 `BEGIN:VEVENT`;
    starts with `BEGIN:VCALENDAR`, `X-WR-CALNAME:New York Knicks`, every line ends `\r\n`.
  - `test_titles_say_home_away_and_result` — home pre: `SUMMARY:Knicks vs Heat`; away final 105-108:
    `SUMMARY:Knicks @ Heat (L 105-108)`; `DTSTART:20261127T003000Z`, `DTEND:20261127T030000Z`,
    `UID:<game id>@courtside`, `URL:https://example.test/game/<id>`.
  - `test_postponed_and_cancelled` — postponed title ends " (postponed)"; cancelled has `STATUS:CANCELLED`.
  - `test_text_escaped_and_lines_folded` — venue `"Arena, Hall; North"` → `LOCATION:Arena\, Hall\; North`;
    no line longer than 75 octets; unfolding (remove `\r\n `) restores the long description.
  - In `test_api.py`: `test_team_calendar_feed` — content-type starts `text/calendar`, 14 `BEGIN:VEVENT`,
    `URL:http://testserver/game/` present.
- [ ] **Step 2:** Run `pytest tests/test_ics.py tests/test_api.py -k "ics or calendar" -q` → FAIL (no module).
- [ ] **Step 3:** Implement `ics.py` with stdlib only: header (`VERSION:2.0`, `PRODID:-//Courtside//Team schedule//EN`,
  `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`, `X-WR-CALNAME`, `REFRESH-INTERVAL;VALUE=DURATION:PT6H`,
  `X-PUBLISHED-TTL:PT6H`), events with `DTSTAMP` = `now`, 2h30m length, `LOCATION` = venue,
  `DESCRIPTION` = "TV: {broadcast}\n{site}/game/{id}" (TV line only when known); helpers `_escape`, `_fold`.
  Add the route; it calls `team_schedule` and `team_calendar(..., datetime.now(UTC))`.
- [ ] **Step 4:** Run the backend suite, ruff check and ruff format → PASS / clean.

### Task 3: Frontend data and month grouping

**Files:** Modify `frontend/src/api/types.ts`, `frontend/src/api/index.ts`, `frontend/src/stores/details.ts`;
Create `frontend/src/lib/schedule.ts`, `frontend/src/lib/schedule.spec.ts`

**Interfaces:**
- Produces: `interface TeamSchedule { team: TeamRef; games: GameSummary[] }`;
  `api.teamSchedule(id, options?) => Promise<TeamSchedule>`;
  `api.teamCalendarUrl(id: string): string` — absolute: `new URL(buildUrl(`/teams/${id}/calendar.ics`), window.location.href).href`;
  `useTeamScheduleStore` (`createEntryCache`, kind `'teamSchedule'`, limit 4);
  `monthsOf(games: GameSummary[]): { key: string; label: string; games: GameSummary[] }[]`
  (key `YYYYMM` from `dayInZone(date, LEAGUE_TZ)`, label "December 2026", in date order;
  undated games last under key `'tbd'`, label "Date to be set");
  `calendarLinks(feedUrl: string): { apple: string; google: string; file: string }`
  (`webcal:` swap; `https://calendar.google.com/calendar/render?cid=` + encoded webcal URL).

- [ ] **Step 1: Failing Vitest** `schedule.spec.ts`: `monthsOf` groups Nov/Dec games; a game at
  `2026-12-01T00:30Z` lands in November; undated games come last as "Date to be set";
  `calendarLinks('https://x.test/api/teams/18/calendar.ics')` gives `webcal://x.test/...` and a Google
  link whose `cid` decodes to that webcal URL.
- [ ] **Step 2:** `cd frontend && npx vitest run src/lib/schedule.spec.ts` → FAIL.
- [ ] **Step 3:** Implement; `npm run typecheck`.
- [ ] **Step 4:** `npm test` → PASS.

### Task 4: Schedule page and the team page link

**Files:** Modify `frontend/src/router.ts`, `frontend/src/views/TeamView.vue`; Create
`frontend/src/views/TeamScheduleView.vue`, `frontend/e2e/schedule.spec.ts`

**Interfaces:** Consumes everything from Task 3. Route `{ path: '/team/:id(\\d+)/schedule', name: 'team-schedule', meta: { title: 'Schedule', tab: 'teams', detail: true } }`.

- [ ] **Step 1: Failing Playwright** `schedule.spec.ts`:
  - `from the team page to the whole season` — `/team/18`, click "Full schedule" → URL `/team/18/schedule`;
    headings "November 2026" and "December 2026"; 14 `team-game` rows; the month of the next game
    is in the viewport; clicking a row opens `/game/...`; going back keeps the scroll position.
  - `calendar links point at the feed` — open "Add to calendar"; Apple link starts `webcal://` and ends
    `/api/teams/18/calendar.ics`; Google link contains `cid=webcal`; `page.request` of the file link →
    200 with 14 `BEGIN:VEVENT`.
- [ ] **Step 2:** `npx playwright test schedule` → FAIL.
- [ ] **Step 3:** Build the view like `TeamView` (skeleton, `StateMessage` error with retry, `usePolling`
  with `pollInterval` on the first live/upcoming game). Header: `BackButton`, `TeamLogo` + name as a
  link to the team, h1 "Schedule", "Add to calendar" as a native `<details>` with the three links
  (file link has `download`). One `SectionCard` per month (`id="month-YYYYMM"`, `scroll-mt-20`) with
  `TeamGames` (`empty=""`). Once data is there, if `!window.history.state?.scroll`, scroll the next
  game's month into view (`block: 'start'`). TeamView: "Full schedule" `RouterLink` in the Next 5 card's `#aside`.
- [ ] **Step 4:** `npx playwright test schedule details history` → PASS.

### Task 5: Every check, then the browser

- [ ] Backend: ruff check, ruff format --check, pytest. Frontend: lint, typecheck, Vitest, build, full Playwright.
- [ ] Live data in the browser at phone and desktop sizes: the schedule opens at the next game's
  month, rows match the team page, the feed downloads and its events read correctly.
