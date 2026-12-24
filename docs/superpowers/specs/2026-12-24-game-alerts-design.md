# Game alerts

**Why:** the app only shows a game to someone who opens it. Someone following a team wants to be
told when a game starts, when it gets close and how it ended, the way Flashscore does.

**Goals:** a bell on a team (all its games) and on a single game; four alerts per game; they arrive
with the app closed, on the Android app, on Android and desktop browsers, and on an iPhone with
Courtside on its home screen.

**Non-goals:** player alerts, injuries and postponements; choosing which of the four alerts to get;
quiet hours (the phone has its own); muting one game of a team whose bell is on; a list of
everything you have a bell on.

**Anti-goals:** asking for permission before anyone taps a bell; an alert for every basket; a first
screen that loads slower because of a feature most visitors won't turn on.

## Approaches

1. **Firebase Cloud Messaging, with topics (picked).** Works in the APK and in browsers, at no cost.
   A device joins topics such as `team-13`, and Firebase remembers who joined, so the server needs no
   database. Needs a Firebase project, and a Google service between us and the phone.
2. Web Push straight from the server: no account, but it can't reach the APK, and Render's free disk
   is wiped on every restart, so the server would forget everyone until they open the app again.
3. The app checks by itself in the background: no server, but the phone decides when it runs, which
   is too late for a live game, and browsers can't do it.

## What people see

- **The bell** sits next to Follow on a team page, and in the corner of the scoreboard on a game page
  (not once the game is over). The star and the bell are separate: following doesn't turn alerts on.
- **First tap:** the browser or Android asks for permission. Allowed: the bell fills in. Refused: a
  line says how to allow it in the settings. Server unreachable: the bell stays off and says so.
- **iPhone, in Safari:** Apple only allows alerts from the home screen, so the bell opens the
  "Add to Home Screen" help the app already has.
- **A game of a team with the bell on** shows its bell on. Tapping it says "On for every Lakers game"
  with a link to the team page.
- **The bell is hidden** when the server has no Firebase key, as the AI features are without theirs. The
  last answer is remembered, so a sleeping server doesn't make the bell come and go.

| Alert | When | Title | Text |
| --- | --- | --- | --- |
| Tip-off | the game starts | LAL @ BOS | Tip-off |
| Halftime | halftime starts | LAL 54–60 BOS | Halftime |
| Close finish | 4th quarter or overtime, 5:00 or less left, 5 points or less apart | LAL 104–102 BOS | 2:41 left in the 4th |
| Final | the game ends | LAL 112–108 BOS | Final (or "Final, OT") |

- Each goes out **once per game**, away team first like the rest of the app.
- A game has **one notification**: each alert replaces the one before. Tapping it opens the game.
- **With the app open** nothing pops up: the screens already refresh themselves.
- An alert that couldn't be delivered expires (tip-off 10 min, halftime 15, close finish 5, final
  12 h), so a phone that was off gets the result and not a string of old news.

## How it works

- **Watching:** a background task reads today's scoreboard through the same cache as the app, then
  sleeps for as long as that answer lasts: 30 s with a live game, up to 10 min without. No extra ESPN
  request beyond that. A pure function compares two readings of a game and returns its alerts.
- **After a restart** the first reading only sets the starting point, so nothing is sent twice.
- **Sending:** one message per alert, to the condition
  `'team-13' in topics || 'team-2' in topics || 'game-401910169' in topics`, so following both teams
  should mean one alert. Firebase's pages don't promise that, so it is checked on a real phone; the
  shared notification keeps it to one on screen either way.
- **Two addresses**, for the web app and the APK alike:
  - `GET /api/alerts` → `{ enabled, web }`: whether alerts are on, and Firebase's public settings
    for browsers.
  - `POST /api/alerts` `{ device, topic, on }` → 204: joins or leaves a topic. `device` and `topic`
    are checked against strict patterns (they end up in a Google address), and each visitor is
    limited per minute, with the limiter the AI already uses.
- **The device** keeps its own list of bells in `localStorage`. When Firebase gives it a new
  identity it joins its topics again, because Firebase doesn't carry them over.
- **Web:** Firebase's code is downloaded on the first tap (and on later visits only with a bell on).
  Its service worker has its own scope, so the one that keeps the app working offline isn't touched.
- **Android:** Capacitor's push plugin and a "Game alerts" channel. `google-services.json` comes from
  a repository secret, like the signing key; a build without it has no bell.
- **Server settings:** `COURTSIDE_FIREBASE_KEY` (the service account, secret) and
  `COURTSIDE_FIREBASE_WEB` (public). Google's own Python package needs `httpx==0.28.1` and the app
  uses 0.29 or later, so the server only takes `google-auth` for the sign-in and sends with `httpx`.
- **Java:** the same feature in a pull request of its own, straight after. Until then the Java
  backend answers 404 and the app hides the bell.

## Checks

- **pytest:** each alert, once per game, with overtime, a corrected score, a restart and ESPN down;
  the message sent to Firebase (recorded, never the real one); bad devices and topics refused.
- **Vitest:** the list of bells, joining again with a new identity, a refused permission.
- **Playwright:** the bell on a team and on its game, on desktop and phone, with Firebase replaced.
- **For real, before merging:** a recorded game played through the server, with the alerts arriving
  on a phone's browser and in the APK.

## Setup only the owner can do

1. A Firebase project with a web app and an Android app (`app.courtside`).
2. The two settings on Render, and `google-services.json` as a repository secret.
3. A ping every 10 minutes to `/api/health` (cron-job.org): a sleeping server sends nothing.

Everything except the real check can be built before these exist.

## Known limits

- An alert comes up to about 30 s after ESPN shows it, plus Firebase's delivery (topics favour
  volume over speed).
- An alert due during a deploy or restart (about a minute) is lost.
- Firebase is moving from tokens to installation ids. The web app uses the new way; Capacitor's
  plugin still gives a token, which works today.

Approved in chat on 2026-12-24.
