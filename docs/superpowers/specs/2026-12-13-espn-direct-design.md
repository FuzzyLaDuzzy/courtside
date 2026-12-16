# Everyday screens straight from ESPN — design

Approved in chat on 2026-12-13.

## Why

All of the app's data comes from the Courtside server on Render's free plan, which sleeps after 15 minutes without a visitor. The GitHub keep-awake ping runs only 1–4 times a day, so the server is asleep almost every time the app opens, and the first screen waits for it to wake (17 s measured on 2026-12-13, up to a minute at worst; 0.13 s once awake).

ESPN answers the same questions in 0.2–0.9 s, and all three ESPN hosts the server reads (`site.api.espn.com`, `site.web.api.espn.com`, `sports.core.api.espn.com`) send `Access-Control-Allow-Origin: *`, so the app can call them itself. The owner wants the app to open with live data right away, every time, without depending on the server being awake.

## Goals

- The Android app (and the web app installed from the browser) shows fresh data on the everyday screens within about a second of opening, awake server or not.
- Everyday screens: scores (home), the game page, the team page and full schedule, the player page, the teams list, standings, leaders, and search.
- Every screen looks and behaves as it does now. The only visible change is speed.

## Non-goals

- Features that combine a lot of data or need a secret stay on the server and keep their wait: the excitement rating on score cards, season odds, lottery, the accuracy page, the matchup sim, AI stories, Ask, career and past-season sections, and the calendar feed.
- A first visit to the website: its files come from the server, so it still waits. Only installed copies (the APK, the installed web app) open instantly.
- Removing server endpoints. Older app installs, the calendar feed, the server-only features and the fallback below all still use them.

## Anti-goals

- The phone downloading a lot to draw one screen (for example every game's play-by-play to rate a day's games).
- A screen showing different data depending on whether it came from ESPN directly or from the server.
- A screen that breaks if ESPN stops allowing direct calls.

## Approaches

1. **Everyday screens from ESPN, heavy features on the server (picked).** The app reads ESPN for every screen that needs 1–3 ESPN requests; the server keeps what combines many requests or needs the AI key. The ESPN-reading code exists twice (Python on the server, TypeScript in the app), kept identical by shared tests.
2. **Everything in the app, the server only for AI.** Rejected: ratings would download every started game's play-by-play (about a dozen large responses a day) and the sims would crunch whole seasons on the phone, which works against starting instantly and costs mobile data.
3. **Keep everything on the server and keep it awake** with a free uptime service, plus better saved data. Offered first; the owner chose not to depend on the server for the everyday screens.

Also considered: server first with ESPN as a fallback. Same porting work as 1, but every start would still wait for the server's answer or a timeout first.

## Design

### Where the code goes

- `frontend/src/espn/`: a small ESPN client (base URLs, timeout, retries on 429/502/503/504 as `backend/app/providers/espn/client.py` does, errors as the existing `ApiError`) and mappers ported one-to-one from `backend/app/providers/espn/*.py`. They produce the types already in `frontend/src/api/types.ts`.
- `frontend/src/api/index.ts` stays the app's only door to data. The everyday `api` functions switch to ESPN; stores, views and saved copies don't change.
- No Capacitor plugin or Android setting is needed: ESPN is HTTPS and allows any origin.

### Falling back to the server (builder's call, flagged)

When an ESPN request or its mapping fails for any reason except "not found", the same `api` call asks the server instead. A screen keeps working if ESPN blocks direct calls or changes a response the app can't read. It just waits for the server again, as it does today.

### Starting up

- `index.html` already starts today's and yesterday's scoreboard and the calendar before the app's code arrives (`fasterFirstScreen` in `frontend/vite.config.ts`). Those early requests go to ESPN instead, and the ESPN client takes them over the way `getJSON` does now.
- The "Waking up the server" banner counts only server requests. A slow ESPN request shows the normal loading state.
- Refreshes (`fresh`) fetch ESPN with `cache: 'no-cache'`. How often screens refresh stays as it is (the stores' polling). The server's cache lifetimes aren't needed in the app.

### Keeping the two copies identical

- Input: the recorded ESPN responses in `backend/tests/fixtures`, already used by the server's tests and fixture mode.
- Output: a backend script writes the server's JSON for each fixture (camelCase, nulls included, exactly as the API sends it, with a fixed clock) to golden files under `frontend/src/espn/golden/`. A backend test fails when those files are out of date.
- The frontend tests run the TypeScript mappers on the same fixtures, and the results must deep-equal the golden files. A change on one side fails until the other side matches.

### Browser tests

The browser tests must never reach the real ESPN. In fixture mode only, the server gets a test route that answers an ESPN URL from the recorded fixtures, reusing `FixtureEspnClient`'s URL matching. The shared Playwright fixture sends every ESPN API request the app makes to that route.

### Release steps

Each step is its own plan, PR and APK release:

1. **Scores screen**: the client, the fallback, the early requests, the scoreboard and calendar mappers, the golden-file setup and the browser-test routing. After this step the app opens instantly.
2. **Game page**: the summary, box score, play-by-play, game flow, shot chart, injuries and season series.
3. **The rest of the everyday screens**: teams list, team page and schedule, player page, standings, leaders, search.

## Known limits

- A first visit to the website still waits for the server.
- When ESPN changes a response, fixing the app needs a new APK. Meanwhile the fallback covers changes that make the mapping fail, but not ones that quietly change a value.
- Excitement ratings, careers, sims and AI still wait for the server; they fill in when it answers.
- The phone downloads ESPN's full responses (about 12 KB for a day's scores and 44 KB for a game, compressed) instead of the server's trimmed ones (about 2 KB and 16 KB).

## Left to the builder

The file layout inside `src/espn/`, test names, the ESPN timeout, how the fallback helper is shaped, and the format of the golden files.
