# Courtside

A fast, installable basketball stats app: live scores, box scores, standings and player stats. One codebase runs in the browser, installs as an app on Windows, macOS, Android and iOS, and keeps working offline for pages you have already opened.

> Not affiliated with the NBA or ESPN. Data and images come from ESPN's unofficial public endpoints; team names, logos and player photos belong to their owners. A non-commercial portfolio project.

| Home (desktop) | Game (phone) |
| --- | --- |
| ![Home with live games and yesterday's results](docs/screenshots/desktop-home.png) | ![Game page on a phone](docs/screenshots/phone-game.png) |
| ![Playoff odds from 10,000 simulated seasons](docs/screenshots/desktop-odds.png) | ![Matchup sim on a phone](docs/screenshots/phone-matchup.png) |

<details>
<summary>More screenshots</summary>

| | |
| --- | --- |
| ![Matchup sim: a game played out possession by possession, and 1,000 more](docs/screenshots/desktop-matchup.png) | ![Model check: last season replayed through the model](docs/screenshots/desktop-accuracy.png) |
| ![Shot chart: every shot of the game on the court, by quarter and player](docs/screenshots/desktop-shot-chart.png) | ![Shot chart on a phone](docs/screenshots/phone-shot-chart.png) |
| ![Draft lottery with an animated draw](docs/screenshots/desktop-lottery.png) | ![Win probability through a game](docs/screenshots/desktop-win-probability.png) |
| ![Team player stats, sortable by any column](docs/screenshots/desktop-team-stats.png) | ![Career averages by season](docs/screenshots/desktop-career.png) |
| ![Box score and team comparison](docs/screenshots/desktop-game.png) | ![Player page with points trend](docs/screenshots/desktop-player.png) |
| ![Team page](docs/screenshots/desktop-team.png) | ![Standings](docs/screenshots/desktop-standings.png) |
| ![League leaders](docs/screenshots/desktop-players.png) | ![All teams](docs/screenshots/desktop-teams.png) |
| ![Search](docs/screenshots/desktop-search.png) | ![Light mode](docs/screenshots/desktop-game-light.png) |
| ![Playoff odds on a phone](docs/screenshots/phone-odds.png) | ![Player page on a phone](docs/screenshots/phone-player.png) |
| ![Home on a phone](docs/screenshots/phone-home.png) | ![Standings on a phone](docs/screenshots/phone-standings.png) |
| ![Leaders on a phone](docs/screenshots/phone-players.png) | ![Teams on a phone](docs/screenshots/phone-teams.png) |

Screenshots are generated from recorded data (`npm run screenshots`). ESPN images are blocked while capturing, so logos and headshots show the app's team-coloured initials fallback instead.
</details>

## Features

- **Home**: today's games with live score, quarter and clock (refreshing every 30 s), tip-off in your time zone, yesterday's results, a date strip and calendar picker. Your favorite teams' games come first.
- **Game**: score by quarter (with overtime), full box score for both teams, team comparison bars (FG%, 3P%, REB, AST, TOV), top performers. Before tip-off: season averages, team leaders and the injury report. On every game: the season series (who leads it, and every meeting this season).
- **Shot chart** on every game page: each team's field-goal attempts on a half court drawn to scale (made shots filled, misses as rings), filterable by quarter and player, with the play on hover or tap and makes by zone (at the rim, paint, mid-range, corner 3, above the break). In live games new shots pop in as they happen.
- **Play-by-play** on every game page: each play in words with the score after every basket, newest first, by quarter (following the live quarter until you pick one), with a scoring-plays-only switch.
- **Game ratings and runs**: every game gets a 0-10 rating once it's over (how much the win probability swung, with the 4th quarter counting double, plus overtime, comebacks and close finishes), with what made it so ("Comeback", "Down to the wire", "15 lead changes"). Scores badges the best games of the night (7 and up, about one in five); live games show a run still going ("NY 14–4 run") or a close finish coming. Game pages list the biggest scoring runs in words ("MIA 23–6 run · Q2 10:01–3:47 · down 5 → up 12") and shade them on the win-probability chart.
- **Player**: bio, season averages with career comparison, last 10 games, points-per-game trend chart with a 5-game average, and a **career table**: per-game averages for every season (regular season or playoffs), one row per team in traded seasons, the best scoring year highlighted. Each past team opens that team's roster from that season.
- **Team**: record (home/road), standing, roster with headshots and injuries, last and next 5 games, and **player stats** for the whole roster, sortable by any column (points, rebounds, assists, steals, blocks, shooting…). Pick any of the last 20 seasons to see who played for the team that year and its record. Below, its latest **trades and signings**, including the trades ESPN lists under the other team.
- **Teams**: all 30 teams by conference with record, seed and streak; follow any of them in one tap.
- **Players**: league leaders in 11 categories (points, rebounds, assists, steals, blocks, threes, shooting %, double-doubles, minutes), top 10 each, plus the players you follow.
- **Standings**: East/West with W-L, PCT, GB, streak, home/away, last 10; playoff and play-in zones.
- **News**: ESPN's latest stories, each with a page of its own (picture, summary, the players and teams it's about, and a link to the full text on ESPN), and the league's official trades, signings and waivers by day, with the trades on their own. On phones it's under today's games on Home.
- **Last night**: the night on one page, for when the games end while you sleep: the eight best performances (by game score), the game to watch and why, the biggest upset by the chances at tip-off, and how your picks did. Any other day too. In the sidebar, and at the top of Home on phones.
- **Guess the player**: a mystery player a day, the same for everyone. Eight guesses, each with hints about team, position, height and age, and a result to share that doesn't give the name away. Worked out on the device from the date, so there's nothing to host.
- **Picks**: say who wins each game, up to tip-off, and see how you do against the playoff odds' model over the season. The model's pick shows once you've made yours. Saved on the device, no account.
- **Search**: teams match instantly as you type (nicknames like "sixers" or "dubs" work), players follow a moment later; full keyboard support.
- **Favorites**: follow teams and players; saved on the device.
- **Simulations** (run on your own device, no AI needed):
  - **Playoff odds** (Standings → Playoff odds): the rest of the season simulated 10,000 times, then the play-in and four best-of-7 rounds. Each team's chances of a top-6 seed, the playoffs, the Finals and the title, plus a seed-by-seed breakdown. **What if** lets you decide any remaining game (or a team's whole schedule) and watch every team's odds move.
  - **Model check** (Playoff odds → *How accurate is this?*): last season replayed through the same model, using only what was known on each day. Every game is predicted the day before it was played and scored (accuracy, Brier score, a calibration chart), and the playoff odds as they stood on Dec 1, Jan 1, Feb 1 and Mar 1 are set against what actually happened.
  - **Draft lottery** (Standings → Lottery): the official odds for the 14 lottery teams "if the season ended today", with ties split the NBA way, and an animated draw you can rerun.
  - **Win probability** on every game page: how each team's chances moved through the game (ESPN's model), or the pre-game prediction.
  - **Matchup sim** (sidebar, Teams page, or any game page): play any two teams possession by possession from their season stats, with a live play-by-play, a scoring-margin chart and a box score, or play the matchup 1,000 times for win odds and the spread of final margins.
- **AI (optional, free)**: a short recap of every finished game, a running take during live games and a preview before tip-off, plus **Ask Courtside** for questions like "who leads the league in assists?" or "how has Brunson played lately?". Runs on a free model (Gemini or Groq) and only uses Courtside's own data. Hidden until you add a key; see [Turn on AI](#turn-on-ai-free).
- **Game alerts (optional, free)**: a bell on a team (all its games) or on a single game. Four notifications per game: tip-off, halftime, a close finish (5 minutes or less left, 5 points or less apart) and the final. They arrive with the app closed, in the Android app, in browsers, and on an iPhone with Courtside on its home screen. Hidden until you connect a Firebase project; see [Turn on game alerts](#turn-on-game-alerts-free).
- Violet, dark-first design with a light mode (the theme spreads in a circle from the toggle), skeleton loaders, pull-to-refresh on phones, clear empty, error and offline states.
- Motion: live scores tick (a changed digit slides out as the new one slides in, and the points scored float up); a tapped team logo, player photo or game card flies into the page it opens and back into the list when you return; going back runs the page animation in reverse. Everything respects "reduce motion".
- Smooth on phones: tab pages stay built between visits (pausing live updates while hidden), page transitions capture only the page and the bars, items rise in one by one only on the first page the app shows, and copies of data are saved when the phone is idle. On a phone-speed CPU (4x slower) this took page changes from 7 dropped frames to 3 and the worst frame from 93 ms to 32 ms.
- Motion: pages slide in, a game card grows into its game page, the active tab slides, lists rise in and re-order smoothly, live scores pop when they change, stats count up and charts draw in. Everything respects the system's "reduce motion" setting.

## How it was built

Courtside was built with **[Claude Code](https://claude.com/claude-code)**, Anthropic's agentic coding tool, working as a pair programmer; the commits credit it as co-author.

- **My part: product, direction and review.** I wrote the spec (screens, stack, design direction and quality bar), split the work into phases and reviewed each one running in the browser at phone and desktop sizes before moving on. The product and design calls were mine: the violet redesign, frameless player photos sized to the image, a free AI model instead of a paid one, which simulations to build, which fixes came first and when to ship. I set up the GitHub repository, the Render deployment and the Android build on my phone.
- **Claude Code's part: implementation across the stack**: the FastAPI service and ESPN mapping, the Vue screens, the simulation engines, the tests, the deploy setup, and investigations such as probing ESPN's undocumented endpoints and profiling the app on a throttled phone.
- **How the output was checked, not just trusted**: every change came with tests (pytest, Vitest, and Playwright on desktop and phone), and claims were measured. The game simulator was calibrated against league scoring (two average teams score 112 points on 101 possessions, against the league's 112.9); performance changes were A/B-tested on recorded data with a 4x-throttled phone profile before shipping; and each deploy was checked on the live site, which is how a service-worker update bug was caught and fixed.

**LLM engineering inside the app** (see [Turn on AI](#turn-on-ai-free) and `backend/app/ai/`):

- One OpenAI-compatible client serves Gemini, Groq, OpenRouter, Ollama or any compatible API, so switching provider is configuration, not code.
- Prompts are grounded: the model only gets a fact sheet built from the app's own data and is told to use nothing else, which keeps answers accurate and prompts small.
- Recaps are cached once per game, questions are rate-limited per visitor and per day, provider failures and quota limits degrade gracefully, and the key never leaves the server.
- A deterministic stand-in model makes the AI features testable end to end without a key.

## Install it as an app

The app must be served over **HTTPS** to be installable (or from `localhost` on the same computer).

| Platform | How |
| --- | --- |
| Windows / macOS (Chrome, Edge) | Click **Install app** in the sidebar, or the install icon in the address bar |
| Android (Chrome) | Tap the install icon in the top bar, or menu ⋮ → **Install app** |
| iPhone / iPad (Safari) | Share → **Add to Home Screen** (the app shows these steps when you tap install) |
| macOS Safari | File → **Add to Dock** |

Once installed, the screens you opened recently work offline with the last data they loaded.

### Put it online (free, on Render)

The repository includes a [Render](https://render.com) Blueprint (`render.yaml`) and a single-container `Dockerfile` in which FastAPI serves both the API and the built web app from one address.

1. Sign in to Render with GitHub and allow it to access this repository.
2. **New → Blueprint**, pick the repository, **Apply**.
3. When the deploy finishes, open the `https://<service>.onrender.com` address it shows. Install it from there on any phone or computer.

On the free plan the service sleeps after ~15 minutes without visitors, and the next visit waits up to a minute while it starts again. Two things keep that out of the way:

- **A ping every 10 minutes** keeps the server awake. Use a free uptime service for it: [cron-job.org](https://cron-job.org) or [UptimeRobot](https://uptimerobot.com) → new job/monitor → `https://<service>.onrender.com/api/health`, every 10 minutes. Running all month uses about 744 of the 750 free hours a Render workspace gets, so it fits if this is the workspace's only free web service.
  The repository also has a GitHub Actions ping (`.github/workflows/keep-awake.yml`), but only as a backup: GitHub treats scheduled runs as low priority and skips most of them (in December 2026 it ran 1 to 4 times a day instead of 144), so on its own the server is asleep for most visits. GitHub also turns schedules off after 60 days without a commit (turn it back on in the Actions tab). For another deploy, set the repository variable `KEEP_AWAKE_URL`.
- **No waiting for the server**: the screens come straight from ESPN (scores and their excitement ratings, games, players and their careers, teams, their schedules and past seasons, standings, leaders, search, the matchup sim, the playoff odds and the model check), so they show up even while the free-tier server is asleep. The server is only asked when ESPN can't be reached. What still waits for it: the AI recap and Ask, and the calendar feed. The playoff odds read the whole season, a month at a time, in a background thread: about 2 MB the first time, then only the months that can still change (this month, any month with a postponed game, and months to come once a day), as the phone keeps the rest. The model check downloads last season once (about 2.4 MB) and keeps its result until the next season. Asking the server whether the AI is on, as the app starts, also wakes it, so the AI is usually ready by the time it's used.
- **Data saved on the device**: each screen keeps its last data (scores for recent days, standings, leaders, teams, recent games and players) and shows it at once on the next visit, then swaps in fresh data when it arrives. If the server takes long, the app says it is waking the server and how old the saved data is. Home also saves tomorrow's schedule, so the first visit of the day has the day's games straight away.

### Android APK

`frontend/android` is a [Capacitor](https://capacitorjs.com) project that bundles the web app.

**Get a build from GitHub Actions** (no Android Studio needed): in the repository's **Actions** tab pick **Android APK** → **Run workflow**. When it finishes, the run's page has an `app-debug` artifact (a zip with `app-debug.apk`); copy the APK to the phone and open it to install (allow installs from that app when Android asks). Pushing a tag such as `v1.2.0` also builds it and attaches the APK to a GitHub Release for that tag. Builds talk to `https://courtside-ik18.onrender.com/api`; set the repository variable `ANDROID_API_BASE` (e.g. `https://<service>.onrender.com/api`) to use another deploy.

Android installs a new build over the old one (keeping the app's saved data) only if both are signed with the same key. Each build's version code is its run number, but without a saved key every run signs with a new one, and the old app has to be uninstalled first. To sign every build the same way, save a debug key as the repository secret `ANDROID_DEBUG_KEYSTORE` (Settings → Secrets and variables → Actions). Using the key Android Studio made on your computer also lets Actions builds install over the ones you built yourself. This PowerShell line copies it, base64-encoded, for pasting as the secret's value:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\.android\debug.keystore")) | Set-Clipboard
```

**Or build it yourself**: point it at your deployed API and build:

```sh
cd frontend
echo VITE_API_BASE=https://<service>.onrender.com/api > .env.android
npm run build:android                      # web build + copy into the Android project
npm run android:assets                     # Courtside launcher icon and splash
cd android && ./gradlew assembleDebug       # needs Android Studio's JDK and SDK
# -> android/app/build/outputs/apk/debug/app-debug.apk
```

How it behaves like an Android app:

- **Back button and back gesture** (`MainActivity.java` hands each press to `src/back.ts`): back closes anything open on top of the page, then goes back a page; from the first screen of a tab it goes to Scores (on Scores showing another day, back to today), and from Scores the app moves to the background. A page opened directly (no page before it in the app) goes back to its tab's first screen. Going back runs the page animation in reverse and returns to where you had scrolled. The back arrow on detail pages follows the same rules.
- **Back swipe preview** (Android 14+): while the back gesture is in progress the page shrinks and slides with the finger (Android passes the gesture's progress to the page); letting go goes back, swiping away springs it back. On Scores, where back leaves the app, the app tells Android so (`BackPlugin.java`, an app-local Capacitor plugin) and Android plays its own back-to-home animation.
- **Android 15 and later** draw apps under the status and navigation bars, and the WebView doesn't tell the page how big they are, so Capacitor keeps the page between the bars (`adjustMarginsForEdgeToEdge`), which show the app's dark background.

For a quick local-network test instead, use `VITE_API_BASE=http://<your-computer's-IP>:8765/api` and run the API with `uvicorn app.main:app --host 0.0.0.0 --port 8765`; the phone must then be on the same Wi-Fi.

You can also try the app on a phone on your Wi-Fi without building anything: run it on your computer and open `http://<your-computer's-IP>:5173` on the phone (browser only; installing needs HTTPS).

## Turn on AI (free)

The AI features work with any free model that speaks the OpenAI chat format. Two good free options:

| Provider | Get a key | Default model |
| --- | --- | --- |
| **Google Gemini** (recommended) | [Google AI Studio](https://aistudio.google.com/apikey) → **Create API key** | `gemini-3.5-flash-lite` |
| **Groq** | [console.groq.com/keys](https://console.groq.com/keys) → **Create API Key** | `llama-3.3-70b-versatile` |

Then give the key to the **server** (never to the web app or the APK):

- **On Render**: Dashboard → your Courtside service → **Environment** → add `COURTSIDE_AI_PROVIDER` = `gemini` (or `groq`) and `COURTSIDE_AI_API_KEY` = your key → **Save and deploy**.
- **Locally**: put the same two lines in a `.env` file next to where you start the API (it is git-ignored), or set them in your shell.

The app asks the server whether AI is on and shows the AI recap card, the **Ask** button on player and team pages, and **Ask Courtside** in the menu only when it is.

How it stays inside a free quota:

- The model only receives a compact fact sheet built from Courtside's own data (box score, standings, league leaders, recent games) and is told to use nothing else, so prompts are small and answers stick to real numbers.
- Stories are cached on the server: a finished game's recap is written once and kept for a week, a preview for 6 hours, a live take for 3 minutes. Everyone sees the same copy.
- Questions are limited to 6 per minute per visitor and 200 per day for the whole server, of which one visitor can use at most a fifth (`COURTSIDE_AI_ASK_PER_MINUTE`, `COURTSIDE_AI_ASK_PER_DAY`). Game stories have their own limits: 10 written per minute per visitor and 500 per day (`COURTSIDE_AI_STORY_PER_MINUTE`, `COURTSIDE_AI_STORY_PER_DAY`). Only calls to the model count: a question asked again or a story already written comes from the cache. If the provider's free quota runs out, the app says so and the rest of Courtside keeps working.
- Visitors are told apart by IP. On Render that comes from the `CF-Connecting-IP` header (`COURTSIDE_CLIENT_IP_HEADER`, set in `render.yaml`), which Cloudflare writes itself; with `docker compose` it comes from `X-Real-IP`, which nginx writes. `X-Forwarded-For` starts with whatever the visitor sent, so it can't be trusted for limits: behind another proxy, set `COURTSIDE_CLIENT_IP_HEADER` to a header that proxy writes. An IPv6 connection can change its address at will, so everything in the same /64 counts as one visitor.

Other providers: `openrouter` (set `COURTSIDE_AI_MODEL` to one of its free models), `ollama` for a model running on your own computer (no key), or any OpenAI-compatible service with `COURTSIDE_AI_BASE_URL` and `COURTSIDE_AI_MODEL`. On free tiers, providers may use requests to improve their models; Courtside only sends public game data and the question that was typed.

## Turn on game alerts (free)

Alerts go through [Firebase Cloud Messaging](https://firebase.google.com/docs/cloud-messaging), which costs nothing. You need a Google account, about ten minutes, and:

1. **A Firebase project**: [console.firebase.google.com](https://console.firebase.google.com) → create a project (Google Analytics isn't needed).
2. **The server's key**: Project settings → **Service accounts** → **Generate new private key**. It downloads a JSON file. This is a secret: whoever has it can send alerts in your name. On Render, add the whole file as `COURTSIDE_FIREBASE_KEY` (Dashboard → your service → **Environment**).
3. **Browsers**: Project settings → **General** → **Your apps** → add a **Web** app, and copy the values of the `firebaseConfig` it shows. Then **Cloud Messaging** → **Web Push certificates** → **Generate key pair**. Put them together as `COURTSIDE_FIREBASE_WEB` (public settings, not secrets), as JSON with quoted names:

   ```json
   {"apiKey": "…", "projectId": "…", "messagingSenderId": "…", "appId": "…", "vapidKey": "<the key pair>"}
   ```
4. **The Android app**: in **Your apps** add an **Android** app with the package name `app.courtside` and download `google-services.json`. Paste its contents into a repository secret named `ANDROID_GOOGLE_SERVICES` (GitHub → Settings → Secrets and variables → Actions) and build a new APK. Building on your own computer, save the file as `frontend/android/app/google-services.json` (git ignores it) and add `VITE_ANDROID_PUSH=true` to `frontend/.env.android`. An APK built without the file has no bell.
5. **A server that stays awake**: a sleeping server watches no games. Set up the ping described in [Put it online](#put-it-online-free-on-render).

How it works:

- The server reads today's games as often as its cache allows (every 30 s with a live game) and sends each alert once (`backend/app/alerts/`). It keeps no list of people: a bell joins the device to a Firebase *topic* such as `team-13`, and Firebase knows who is in it. The device keeps its own list of bells.
- Nobody is asked for permission, and nothing is loaded from Google, before the first tap on a bell.
- An alert comes up to about 30 s after ESPN shows it, plus Firebase's delivery. A game has one notification, which each alert replaces. An alert that can't be delivered expires within minutes (the final: 12 hours).
- An alert due while the server restarts (about a minute, on each deploy) is lost.

## How the simulations work

- **Team strength** (`backend/app/sim/season.py`): each team's average point margin, adjusted for the opponents it has played and for home court (a "simple rating system"), then pulled toward where the team started: 60% of last season's per-game margin, weighted like 10 games, so November odds aren't built on a handful of results. Ratings read as "points per game better than an average team".
- **Playoff odds** (`frontend/src/sim/season.ts`, in a Web Worker): every simulated season first draws each team's true strength around its rating, then plays every remaining game: expected margin = strength gap + home court, with 12 points of game-to-game spread. Games not on the schedule yet (NBA Cup knockout dates set in December) are played against an average team, so every team reaches 82. Ties are broken with the NBA's rules (`frontend/src/sim/tiebreak.ts`): head-to-head, division leader, division and conference records, record against playoff-eligible teams, then point differential, with the multi-team versions for three or more. The same random numbers are reused for your "what if" picks, so only your picks move the odds.
- **Game ratings** (`backend/app/providers/espn/flow.py`): the rating adds up how far the win probability moved play by play (4th quarter and overtime count double) and scales it so that, over two weeks of 2026-27 games (98), about 7% rate 8.5+ ("Instant classic") and 15% more 7+ ("Thriller"); overtime, a comeback from 15% or less, and a finish within 3 add a little. A run is a stretch of up to 6 minutes in which one team outscores the other by 8 or more while allowing at most a third as much (10-0, 12-2, 16-5); a game's biggest non-overlapping runs are kept, and a live game reports one still going.
- **Model check** (`backend/app/sim/backtest.py`): last season is replayed game day by game day. Ratings are refitted after each day (warm-started from the day before, so the whole season takes under a second), every game is predicted with the same formula the app uses, and the season-simulation inputs are rebuilt as of four dates for the browser to simulate. On 2025-26 the favourite won **69%** of 1,230 games (67% for "the better record wins", 55% for "the home team wins"), with a Brier score of **0.205** against 0.250 for a coin flip; the model was slightly cautious (favourites won a little more often than it said). On March 1, 12 of the 13 teams it gave 80% or more made the playoffs, and none of the 10 it gave 20% or less did.
- **Lottery** (`frontend/src/sim/lottery.ts`): seeds 9-15 in each conference, worst record first, with the 2019 odds (14%, 14%, 14%, 12.5% …). Pick probabilities are computed exactly, not sampled.
- **Matchup sim** (`frontend/src/sim/game.ts`): each possession is a turnover, a free-throw trip or a shot (with blocks, offensive rebounds and assists). Every rate starts from the offense's season number and is scaled by what the defense allows relative to the league; shots go to players by their own attempts and percentages, and players listed as out sit. Two league-average teams score 112 per game on 101 possessions, matching the league.
- **Past seasons**: ESPN's league-wide stats feed for a season (one ~7 MB response, cached for a week) lists every player with every team they played for that season. For traded players it only has the combined line, so their numbers with each team come from their career page (a few small extra requests, cached). Team records come from ESPN's "core" API.
- **Data**: the remaining schedule is read from ESPN's monthly scoreboards (about 20 MB, cached for an hour). In the Docker image the server loads it, and the league-wide stats, in the background right after starting, so the first visitor after Render wakes the service doesn't wait for it; team and player season stats come from ESPN's league-wide stats feeds (cached for 6 hours).

## Architecture

```
 Browser / installed PWA / Android shell ──/api──▶ FastAPI (cache + mapping) ──▶ ESPN public JSON
                    │                                                              ▲
                    └──── every screen (FastAPI as fallback) ──────────────────────┘
```

- **frontend/**: Vue 3, TypeScript, Vite, Tailwind CSS v4, Pinia, Vue Router, vite-plugin-pwa (Workbox). Talks to ESPN for every screen, and to `/api` for the AI, the game alerts and the calendar feed (and when ESPN can't be reached; the news is the exception, the server has no copy of it).
  - `src/espn/`: a TypeScript copy of the server's ESPN mapping and of the matchup, playoff-odds and model-check builders, function for function. Golden files written by `backend/tests/espn_golden.py` hold both copies to the same JSON, so change them together. `news.ts` is the app's alone.
- **backend/**: FastAPI. Fetches ESPN, maps it to small provider-neutral models, and caches the result.
  - `app/providers/espn/`: the server's code that knows ESPN URLs and JSON shapes (the app's copy is `frontend/src/espn/`). To change data source, implement `app/providers/base.py::StatsProvider` and wire it up in `app/main.py`.
  - `app/parse.py`: defensive readers. A missing or oddly typed field becomes `null` instead of a crash.
  - `app/cache.py`: in-memory TTL cache. Concurrent requests share one upstream call, and if ESPN fails the last good response is served for up to 24 h.
  - `app/alerts/`: decides which alert a game is in, watches today's games and sends through Firebase.
  - `app/standings_calc.py`: win percentage and games behind are computed, not copied (tests check they match ESPN).
  - Images stay on ESPN's CDN (resized via its image service, ~10× smaller). None are bundled in the repo.

### Cache lifetimes

| Data | Server cache |
| --- | --- |
| Scoreboard / game with a live game (or one tipping off within 15 min) | 30 s |
| Upcoming games | until 15 min before tip-off, max 10 min |
| Finished games | 24 h |
| Standings, season averages, rosters, league leaders | 6 h |
| Player game log (last 10 games, points trend) | 30 min |
| Team schedule (last/next 5) | 15 min, 30 s while the team is playing or about to |
| Team list, player search | 24 h, 1 h |

The API sends `Cache-Control` with the remaining TTL (capped at 1 h). Offline, each screen shows the copy it saved on the device: recent days of scores, the last 8 games, players, careers, teams and team seasons opened, the last 4 team schedules and matchups, the standings, the leaders, the news and moves, the playoff odds and the model check. The service worker keeps only what comes from the server alone, the AI's answers (network-first): an older server response would otherwise replace the newer copy saved from ESPN. Searches aren't kept for offline use. Logos and headshots are cached for 30 days.

The first screen: a small script in the page asks for the home screen's data (today's and yesterday's games, the calendar) while the app's code is still downloading, and the API client takes those requests over; the main font is preloaded. Each screen's last data is also kept in `localStorage` (`src/lib/savedData.ts`, a few recent copies per kind, cleared when a new version of the app ships) and shown at once while fresh data loads.

### League days

Games are grouped by **US Eastern date**, the way the league schedules them. "Today" rolls over at 6 am Eastern, so late West Coast games stay on today's slate. Tip-off times are shown in your own time zone, with the weekday added when that falls on a different calendar day (for example "Sun 1:00 AM" in Europe).

## Run it with Docker

```sh
docker compose up --build
```

Open <http://localhost:8080>. Set `COURTSIDE_PORT` to use a different port.

The API also exists in Java (Spring Boot), and the app works with either: `docker compose up --build web-java` runs it with that one on <http://localhost:8081>. [backend-java/README.md](backend-java/README.md) compares the two.

Single container (what Render runs): `docker build -t courtside . && docker run -p 8000:8000 courtside`, then open <http://localhost:8000>.

## Local development

Requirements: Python 3.12+, Node 22.22+ or 24.15+.

**API** (port 8765):

```sh
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8765
```

**Web app** (port 5173, proxies `/api` to the API):

```sh
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The service worker only runs in production builds: `npm run build && npm run preview` (port 4173).

**Fixture mode**: start the API with `COURTSIDE_FIXTURES_DIR=tests/fixtures` and it serves recorded ESPN responses instead of calling ESPN (used by the end-to-end tests and screenshots). `python scripts/record_sim_fixtures.py` re-records the season, stats and win-probability fixtures.

**AI without a key**: `COURTSIDE_AI_PROVIDER=fake` turns the AI features on with a stand-in that echoes the facts it was given instead of calling a model (used by the tests).

## Tests and checks

```sh
# backend
cd backend
pytest                                  # mapping, caching, TTL policy, standings math, API, fixture mode
ruff check . && ruff format --check .

# frontend
cd frontend
npm test                                # unit tests (Vitest): dates, stats, colors, search, stores…
npm run lint && npm run typecheck
npm run build
npx playwright install chromium         # once
npm run test:e2e                        # Playwright on desktop (1440×900) and phone (Pixel 7)
                                        # (COURTSIDE_BACKEND=java: on the Java backend, see its README)
npm run screenshots                     # regenerate docs/screenshots
```

The end-to-end tests run the real stack: the production build with its service worker, and the FastAPI backend in fixture mode with the stand-in AI. They cover every screen, favorites, keyboard search, the AI recap and Ask flows, playoff odds with "what if" picks, the model check, the lottery draw, win probability, the matchup sim, the shot chart, the phone and desktop layouts, the manifest, offline use of already-visited pages, saved data showing at once while the server is slow, and the Android back rules.

GitHub Actions runs all of the above on every push to `main` and on pull requests. It also tests the Java backend, compares its answers with the Python one's, runs the end-to-end tests on each, and builds and starts the Docker images.

## Configuration

Backend settings come from environment variables prefixed `COURTSIDE_` (see `backend/app/config.py`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `COURTSIDE_CORS_ORIGINS` | `["http://localhost:5173", …]` | Allowed browser origins (JSON list) |
| `COURTSIDE_HTTP_TIMEOUT` | `10` | Upstream timeout in seconds |
| `COURTSIDE_TTL_LIVE` | `30` | Live data TTL (seconds) |
| `COURTSIDE_TTL_FINAL` | `86400` | Finished game TTL |
| `COURTSIDE_TTL_STANDINGS` | `21600` | Standings TTL |
| `COURTSIDE_TTL_SIM` | `3600` | Season simulation inputs (the whole remaining schedule) |
| `COURTSIDE_TTL_HISTORY` | `604800` | Finished seasons (player stats and records) |
| `COURTSIDE_WARM_CACHE` | `false` (`true` in Docker) | Load the season schedule and league stats in the background at startup |
| `COURTSIDE_STALE_GRACE` | `86400` | How long stale data may be served if ESPN is down |
| `COURTSIDE_FIXTURES_DIR` | unset | Serve recorded responses from this folder instead of ESPN |
| `COURTSIDE_STATIC_DIR` | unset | Serve the built web app from this folder (single-container deploys) |
| `COURTSIDE_AI_PROVIDER` | unset (AI off) | `gemini`, `groq`, `openrouter`, `ollama`, `custom` or `fake` |
| `COURTSIDE_AI_API_KEY` | unset | The provider's API key (stays on the server) |
| `COURTSIDE_AI_MODEL` | provider default | Model name, e.g. `gemini-3.5-flash` |
| `COURTSIDE_AI_BASE_URL` | provider default | OpenAI-compatible address, for `custom` |
| `COURTSIDE_AI_ASK_PER_MINUTE` | `6` | Questions per visitor per minute |
| `COURTSIDE_AI_ASK_PER_DAY` | `200` | Questions per day for the whole server (one visitor: at most a fifth) |
| `COURTSIDE_AI_STORY_PER_MINUTE` | `10` | Game stories written per visitor per minute (cached stories are free) |
| `COURTSIDE_AI_STORY_PER_DAY` | `500` | Game stories written per day for the whole server (one visitor: at most a fifth) |
| `COURTSIDE_FIREBASE_KEY` | unset (alerts off) | The Firebase service account's JSON file (secret, stays on the server) |
| `COURTSIDE_FIREBASE_WEB` | unset (no alerts in browsers) | The Firebase web app's settings plus `vapidKey`, as JSON (public) |
| `COURTSIDE_CLIENT_IP_HEADER` | unset (`CF-Connecting-IP` on Render, `X-Real-IP` with `docker compose`) | Header with the visitor's real IP, set by the proxy in front of the app; used for the AI limits |

Frontend: `VITE_API_BASE` (default `/api`) if the API is hosted on another origin.

## API

| Endpoint | Returns |
| --- | --- |
| `GET /api/scoreboard?date=YYYYMMDD` | Games for a league day (defaults to today) |
| `GET /api/ratings?date=YYYYMMDD` | How exciting each started game of the day is: a 0-10 rating and what made it so once it's over; a run still going or a close finish while live |
| `GET /api/calendar` | Days of the season that have games |
| `GET /api/games/{id}` | Line score, box score for both teams, team stats, leaders (season averages before tip-off), win probability, every shot with its spot on the court, the game's rating and biggest scoring runs |
| `GET /api/players/{id}` | Bio, season and career averages, this season's games (newest first) |
| `GET /api/players/{id}/seasons` | Per-game averages for every season, regular season and playoffs, plus career lines |
| `GET /api/teams` | All 30 teams (used for instant team search) |
| `GET /api/teams/{id}` | Record, roster, last 5 and next 5 games |
| `GET /api/teams/{id}/seasons/{year}` | Everyone who played for the team that season (the year it ends: 2026 = 2025-26), with per-game averages, and its record |
| `GET /api/standings` | East/West tables; win % and games behind are computed, not copied |
| `GET /api/leaders` | League leaders by category, top 10 each (percentages normalised to 0-100) |
| `GET /api/search?q=` | Players whose name starts with `q` (2+ characters) |
| `GET /api/sim/season` | Records, team ratings and every remaining game, for the playoff odds |
| `GET /api/sim/backtest` | Last season replayed: every game's prediction scored, plus the season-simulation inputs as of Dec 1, Jan 1, Feb 1 and Mar 1 |
| `GET /api/sim/matchup?away=&home=` | Both teams' season stats (own and allowed) and rotations, for the matchup sim |
| `GET /api/ai` | Whether AI is on, and which provider and model |
| `GET /api/games/{id}/story` | AI recap (final), live take or preview for a game |
| `POST /api/ask` | `{"question", "gameId"?, "playerId"?, "teamId"?}` → AI answer and the data it used |
| `GET /api/alerts` | Whether game alerts are on, and Firebase's public settings for browsers |
| `POST /api/alerts` | Turns the bell on a team or a game on or off for one device: `{"device": "…", "topic": "team-13", "on": true}` |
| `GET /api/health` | Liveness, provider, cache size |

Interactive docs: <http://localhost:8765/docs> while the API runs.

## Data source

ESPN's site APIs are public but **unofficial and undocumented**: they can change without notice. Every field is parsed defensively and covered by tests built from real responses (`backend/tests/fixtures`). If an endpoint moves, the fix lives in `backend/app/providers/espn/`.

## License

The code is released under the [MIT License](LICENSE). That covers Courtside's own code and design only: game data, team and player names, team logos and player photos belong to the NBA, its teams and ESPN, and are shown for non-commercial, informational use. Fonts (Inter, Barlow Condensed) are under the SIL Open Font License; icons are from Lucide (ISC).
