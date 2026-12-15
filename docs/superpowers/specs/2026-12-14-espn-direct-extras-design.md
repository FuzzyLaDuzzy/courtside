# The rest of the app straight from ESPN — design

Approved in chat on 2026-12-14. Follows `2026-12-13-espn-direct-design.md` (steps 1–3), whose pattern this reuses.

## Why

After steps 1–3 the everyday screens come straight from ESPN. These features still ask the Courtside server, so they wait up to a minute while it wakes on Render's free plan:

| Feature | Screen | What it reads from ESPN | Measured size (compressed, 2026-12-14) |
|---|---|---|---|
| Excitement ratings | Scores | the summary of each started game | about 375 KB for an 8-game night |
| Teams list | Teams, Players, Search, Standings, Matchup pickers | the team list | small |
| Career | Player page | the athlete's stats, regular season and playoffs | about 27 KB |
| Past season | Team page | every player's stats that season, the team's record, careers of traded players | about 225 KB |
| Matchup sim | Matchup | team stats, player stats, team list, standings, two rosters | about 260 KB |
| Playoff odds | Odds | calendar, standings, last season's standings, division standings, every month of scores | about 270 KB a month, about 1.9 MB a season |
| Model accuracy | Accuracy | last season's 9 months of scores, standings, the season before's standings, divisions | about 2.4 MB |

ESPN lets a browser read every one of these addresses (checked 2026-12-14). The owner wants nothing opened on the phone to wait for the server where that can be avoided. This reverses two lines of the first design: the non-goal that kept these features on the server, and the anti-goal against the phone downloading a lot for one screen. The owner accepted the sizes above.

## What stays on the server

- **AI recap, Ask and the AI status.** They need the AI key, and anything shipped in the app can be pulled out of the APK.
- **The team calendar feed** (`calendar.ics`). Calendar apps need a web address to poll.

## Goals

- Every feature in the table shows its data without waiting for the server, on the APK and the installed web app.
- The same ESPN data gives the same numbers as the server, checked by the golden files as in steps 1–3.
- Screens look and behave as they do now.

## Non-goals

- Moving the AI or the calendar feed.
- Removing server endpoints: older installs, the fallback, the calendar feed and the server's own warm-up still use them.
- The lottery: it already comes from ESPN (it only reads standings).

## Anti-goals

- A screen that freezes while the phone reads or replays a season.
- The Scores screen eating mobile data on a live night by re-downloading every game's play-by-play every 30 seconds.
- Different numbers depending on whether ESPN or the server answered.

## Approaches

1. **Everything movable from ESPN, in two releases, with the server as fallback (picked).**
2. **Only the light features, odds and accuracy stay on the server.** Less work, but those two screens keep waiting.
3. **Move nothing more; wake the server when the app opens.** Cheapest, but a feature opened soon after launch still waits. Kept only for the AI (below).

## Design

### Same pattern as steps 1–3

- The server's code is ported one-to-one into `frontend/src/espn/`: the mappers in `backend/app/providers/espn/{history,sim}.py`, the input builders in `backend/app/sim/{matchup,roster,season,backtest}.py`, and the service code that combines them (`backend/app/service.py`: `ratings`, `matchup`, `team_season`, `season_sim`, `backtest`, `season_margins`). The results are the types already in `frontend/src/api/types.ts`.
- Each `api` function goes through `direct()`: ESPN first, the server when that fails, except for "not found" and cancelled requests.
- Golden files: `backend/tests/espn_golden.py` writes the server's output for the recorded fixtures (fixed clock) and the TypeScript must deep-equal it. New fixtures are recorded where the existing ones don't cover a feature.
- Browser tests: the ESPN stand-in serves the new addresses from the fixtures. Each moved feature gets the two checks the step-3 screens have: "straight from ESPN, asked once" and "there at once while the server is slow".

### The team list (found while designing)

ESPN's team list address sends the browser-may-read header only when the request that filled ESPN's cache sent one. Other clients ask for the plain address without it, so a browser almost never gets the header there (0 of 6 tries). The same list at an address only this app asks for came with the header 4 of 4 times. So:

- The app asks for the team list with one extra, fixed query parameter that only it uses. It's fixed, not random, so the app's users share ESPN's cache.
- The server's team-list mapper is ported back (step 3 deleted the port).
- If the header still goes missing, the server answers, as now.

Division standings were considered instead: they list all 30 teams, but without team colors and with different dark-mode logos, so the screens would differ from the server's.

### Ratings without re-downloading

ESPN tells browsers not to cache game summaries (`max-age=1`). During live games, the Scores screen reloads ratings every 30 seconds along with the scores. So the app keeps each game's rating in memory while it runs:

- A finished game's rating is kept for good.
- A live game's rating is reused for 2 minutes (builder's call, flagged: the server-fed badge refreshed every 30 seconds).
- Only games without a usable rating are downloaded, all at once.
- A game whose summary fails is left out, as the server does. If the day's scoreboard fails, the server answers the whole request.

### Seasons on the phone (step 5)

- A month whose games are all over never changes. The phone saves each finished month's games, as the trimmed game list rather than ESPN's raw month, and downloads only months that still have games to play. The odds' first load downloads the season once; later loads download the current month.
- The accuracy result is fixed for a whole season. The phone saves the finished result per season and rebuilds it only when the season changes.
- Downloading and reading the months, and replaying last season, happen in a web worker, so the screen stays smooth.

### Waking the server for the AI

When the app starts, it sends one request to the server's health check and ignores the answer. That way a recap or Ask later in the session usually finds the server awake. The request doesn't show the "waking up" banner and isn't retried.

Built as: nothing new. The app already asks the server whether the AI is on at every start (`App.vue`), and that request wakes it, so a second one would only duplicate it.

### Release steps

4. Ratings, the team list, careers, past seasons, the matchup sim and the wake-up request.
5. Playoff odds and accuracy, with saved months and the worker.

## Known limits

- **Data on a live night:** about 375 KB once for the day's ratings, then about 47 KB per live game every 2 minutes while Scores is open. With 5 live games that's about 7 MB an hour.
- **Season data:** the odds' first load is about 2 MB, and later loads are the current month (about 270 KB). Accuracy is about 2.4 MB once a season.
- **ESPN changes:** fixing the app needs a new APK. The fallback covers changes that break the mapping, but not ones that quietly change a value.
- **AI and the calendar feed** still wait for the server.

## Left to the builder

- The file layout and test names.
- The exact app-only parameter for the team list.
- How finished months are stored and keyed.
- How the work splits between the worker and the screen.

## Step 5 findings (2026-12-14, before planning)

- **Browser access:** division standings (`standings?level=3`), a past season's standings and month scoreboards (`scoreboard?dates=YYYYMM&limit=1000`) all send `Access-Control-Allow-Origin: *`. A full month is about 345 KB compressed.
- **Future months:** the odds need every month still to come, not only the current one. Saving only finished months means about 1.5 MB per load in December. Staying near the "current month only" budget means also saving months not yet started, refreshed about once a day (the server rebuilds its odds input hourly, `ttl_sim`). **Decided by the owner (2026-12-14): save future months too and refresh them daily.**
- **Sizes from the recorded full seasons:** odds input about 94,000 characters (940 games left); accuracy result about 283,000 characters, under the 400,000-character limit on saved copies, so it can be saved per season. Python builds the accuracy result in 0.67 s.
- **Exact matches:** the accuracy numbers go through `math.erf` and `math.log`, which come from the platform's C library, so even the server's last digits differ between Windows and Linux. Their golden comparison needs a tiny tolerance (about 1e-12). The odds input is rounded to 2 decimals and can match exactly. `fit_ratings` sums over a Python set, but Python 3.12's compensated `sum` (ported as `pySum`) makes the order not matter.
- **Golden files:** existing recordings cover both seasons (`scoreboard_season`, `scoreboard_season_2026`, `standings_2025`/`_2026`, `standings_divisions`). New cases build the whole odds input and accuracy result with a fixed clock, not only the mappers.
- **Worker:** a worker already runs the odds' Monte Carlo (`sim/season.worker.ts`, `sim/runner.ts`). Saved copies live in `localStorage`, which a worker can't reach, so the screen saves the months and the worker downloads, reads and replays them. To check: `espnJSON` imports `takeEarly` from `@/api/client`, which must be safe to load in a worker.
