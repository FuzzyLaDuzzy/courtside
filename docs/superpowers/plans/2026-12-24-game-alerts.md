# Game Alerts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** A bell on teams and games that sends four alerts per game, with the app closed.

**Architecture:** A background task in the Python server reads the cached scoreboard, asks a pure
function which alert each game is in right now, and sends the ones not sent yet to Firebase topics.
The app joins and leaves topics through the server, from browsers and from the APK alike.

**Tech Stack:** FastAPI, httpx, `google-auth[requests]`; Vue 3, Pinia, `firebase` 13 (messaging),
`@capacitor/push-notifications` 7; pytest + respx, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-game-alerts-design.md`

## Global Constraints

- One alert per kind per game; away team first; copy exactly as in the spec's table.
- Time to live: tip-off 600 s, halftime 900 s, close finish 300 s, final 43,200 s.
- Topics are `team-<id>` and `game-<id>`; ids are 1-12 digits.
- `GET /api/alerts` → `{enabled, web}`; `POST /api/alerts {device, topic, on}` → 204.
- Without `COURTSIDE_FIREBASE_KEY` nothing runs and the bell is hidden (also on a 404).
- Firebase's code never loads before a bell is on. No permission prompt before a tap.
- Tests never reach Firebase or ESPN. The service account never appears in a log or an answer.
- Commit only when the user asks (their standing rule); the steps below end at green tests.

## Review Focus

1. Every game over: the scoreboard's answer lasts 24 h, and the task must still wake for tomorrow.
2. ESPN down for an hour, then back in the 3rd quarter: no late "Tip-off".
3. A tie at the end of the 4th, and a game decided at 0.0 but not marked final yet: no "0:00 left".
4. A device id with `/` or `?` in it must not change the Google address it is put in.
5. Two taps in a row, or a refused permission: the bell ends in the state the server has.

---

### Task 1: Which alert a game is in

**Files:** Create `backend/app/alerts/__init__.py`, `backend/app/alerts/rules.py`; Test `backend/tests/test_alerts.py`

**Interfaces — Produces:** `@dataclass(frozen=True) class Alert: kind: Kind; title: str; text: str; ttl: int`
with `Kind = Literal["start", "halftime", "close", "final"]`; `current_alert(game: GameSummary) -> Alert | None`.

- [x] **Step 1: Failing tests** (parametrized; LAL away at BOS): not started → `None`; 1st quarter →
  `("start", "LAL @ BOS", "Tip-off")`; halftime 54-60 → `("halftime", "LAL 54–60 BOS", "Halftime")`;
  4th, "2:41", 104-102 → `("close", …, "2:41 left in the 4th")`; "45.2" → `"0:45 left in the 4th"`;
  "5:01" or 6 apart → `None`; period 5 → `"… left in overtime"`, period 6 → `"… left in 2OT"`;
  end of the 4th tied → `"Heading to overtime"`; 4th, "0.0", 104-102 → `None`; 2nd quarter → `None`;
  post → `"Final"`, period 5 → `"Final, OT"`, period 6 → `"Final, 2OT"`; postponed, canceled → `None`.
- [x] **Step 2:** `python -m pytest tests/test_alerts.py -q` → FAIL (no module). **Step 3:** implement. **Step 4:** PASS.

### Task 2: Sending, and watching the games

**Files:** Create `backend/app/alerts/firebase.py`, `backend/app/alerts/watcher.py`;
Modify `backend/app/config.py`, `backend/app/main.py` (lifespan), `backend/requirements.txt`; Test `test_alerts.py`

**Interfaces — Consumes:** `current_alert`, `StatsService.scoreboard`, `league_today`. **Produces:**
- `class AlertsUnavailable(Exception)`, `class AlertsError(Exception)`
- `class Firebase(http, key: dict[str, Any], credentials=None)`: `async send(game, alert) -> None`,
  `async set_topic(device: str, topic: str, on: bool) -> None`; both raise `AlertsError`.
- `class Watcher(service, firebase)`: `async check() -> float` (seconds until the next look), `async run()`.
- Settings `firebase_key: dict[str, Any] | None`, `firebase_web: FirebaseWeb | None`.

- [x] **Step 1: Failing tests.** `send` posts to `https://fcm.googleapis.com/v1/projects/p/messages:send`
  with the bearer token, the three-topic condition, `data.game`, tag `game-<id>` and the ttl on Android
  and web. `set_topic` posts `…/registrations/<quoted id>/topicSubscriptions?topicName=team-13`
  (409 is fine) and deletes with `allowMissing=true`. A 403 raises `AlertsError` without the key in it.
  `Watcher.check`: the first look sends nothing; then each kind once, also after a corrected score;
  a failed send is tried again; a stale scoreboard, and one that lasts 24 h, wait 30 to 600 s.
- [x] **Step 2:** FAIL. **Step 3:** implement; the token comes from
  `service_account.Credentials.from_service_account_info(key, scopes=[".../auth/firebase.messaging"])`,
  refreshed in a thread when it isn't `valid`. **Step 4:** PASS, and `ruff check` + `format --check` clean.

### Task 3: The two addresses

**Files:** Modify `backend/app/models.py`, `backend/app/api.py`, `backend/app/main.py`; Test `test_alerts.py`

**Interfaces — Produces:** `FirebaseWeb(ApiModel)`: `api_key, project_id, messaging_sender_id, app_id, vapid_key: str`;
`AlertsStatus(enabled: bool, web: FirebaseWeb | None)`; `AlertRequest(device, topic, on)`.

- [x] **Step 1: Failing tests.** No key: `{"enabled": false, "web": null}`, POST → 503. With a key: status
  carries `web` and nothing of the key; POST → 204 and Firebase was asked; `device` with `/`, a space or
  9 characters, and topics `team-`, `team-x`, `news` → 422; Firebase failing → 502; the 61st request in a
  minute from one visitor → 429 with a message that isn't about questions.
- [x] **Steps 2-4:** FAIL, implement, whole backend suite PASS.

### Task 4: The app's list of bells

**Files:** Create `frontend/src/stores/alerts.ts`, `frontend/src/push/index.ts`, `frontend/src/push/web.ts`,
`frontend/public/firebase-messaging-sw.js`; Modify `src/api/{index,client,types}.ts`, `src/App.vue`,
`vite.config.ts` (not precached), `package.json`; Test `src/stores/alerts.spec.ts`, `src/push/worker.spec.ts`

**Interfaces — Produces:** `useAlertsStore()`: `available: boolean`, `isOn(topic)`, `isBusy(topic)`,
`toggle(topic): Promise<'on' | 'off' | 'refused' | 'failed'>`, `start(): Promise<void>` (status, then rejoin);
`push/index.ts`: `pushSupport(): 'yes' | 'install' | 'no'`, `deviceId(web: FirebaseWeb | null): Promise<string>`
(throws `PushRefused`).

- [x] **Step 1: Failing tests.** Turning on: device id, POST, saved under `courtside:alerts`; off again; refused
  permission → `'refused'` and off; server failing → `'failed'` and unchanged; two quick taps → one request;
  `start()` with the same id asks nothing, with a new id joins every topic again; no bells → the device is
  never asked. Worker: a push shows the title, text, tag and icon; a click focuses the game's window or
  opens `/game/<id>`; a push it can't read shows nothing broken.
- [x] **Steps 2-4:** FAIL, implement, PASS.

### Task 5: The bell

**Files:** Create `src/components/ui/AlertBell.vue`, `src/components/ui/NoticeCard.vue` (the card
`InstallButton.vue` already shows, now shared); Modify `TeamHero.vue`, `GameHero.vue`, `InstallButton.vue`;
Test `frontend/e2e/alerts.spec.ts`

- [x] **Step 1: Failing browser tests** (desktop and phone; `/api/alerts` and Firebase's addresses answered by
  the test): hidden when alerts are off; the team's bell turns on, survives a reload and turns off; a game of
  that team shows it on and links to the team; no bell on a finished game; a refused permission says how to
  allow it; a real push delivered to the worker shows the notification.
- [x] **Steps 2-4:** FAIL, implement, PASS; no layout shift from the bell; check both themes by eye.

### Task 6: The APK

**Files:** Create `src/push/android.ts`, `android/app/src/main/res/drawable/ic_alert.xml`; Modify `src/main.ts`,
`capacitor.config.ts`, `AndroidManifest.xml`, `android/.gitignore`, `.github/workflows/android.yml`, the generated
`capacitor.*.gradle`; Test `src/push/android.spec.ts`

- [x] Permission, a "Game alerts" channel (`games`), `register()` → token; a tapped alert opens `/game/<id>`, also
  when it started the app. `VITE_ANDROID_PUSH=true` only when `google-services.json` is there: without it the
  plugin's `register()` crashes the app.

### Task 7: The rest

- [x] README (what it does, setup in Firebase, Render and GitHub, settings, what is stored where), full suites
  on both backends, a self-review of the whole diff against the spec.
- [ ] **Before merging, with the owner's Firebase project:** alerts from a recorded game on a phone's browser
  and in the APK, including one device following both teams.
