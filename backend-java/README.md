# Courtside backend in Java

The same API as [`backend/`](../backend) (FastAPI), written again with Spring Boot. The web app works with either one and can't tell them apart: same paths, same JSON, same errors, same cache lifetimes. The live site runs the Python one.

A script asks both the same questions and compares the answers, and it runs on every pull request.

## Run it

**The whole app, with Docker:**

```sh
docker compose up --build web-java
```

Open <http://localhost:8081>. `docker compose --profile java up --build` runs the Python one next to it, on <http://localhost:8080>.

**Only the API**, with a JDK 25 (Gradle downloads itself):

```sh
cd backend-java
SERVER_PORT=8765 ./gradlew bootRun
```

`npm run dev` in `frontend/` then uses it, because 8765 is where it looks for the API. The API's documentation is at <http://localhost:8765/docs>.

**Settings** are the same `COURTSIDE_*` environment variables as the Python backend's, listed in the [main README](../README.md#configuration). `application.yaml` has the defaults. Three things are different: this backend doesn't read a `.env` file, doesn't serve the web app (`COURTSIDE_STATIC_DIR`), and gets recorded responses from a separate server (see [Tests](#tests)) instead of `COURTSIDE_FIXTURES_DIR`.

## How it's organised

A request goes down this list and the answer comes back up:

| Package | What it does |
| --- | --- |
| `api` | Controllers, error bodies and cache headers. No logic. |
| `service` | Decides what each endpoint needs, what can load at the same time and how long it stays cached. |
| `cache` | Caffeine, plus what it doesn't do together: one load for many requests, and old data while ESPN fails. |
| `provider` | `StatsProvider`, the only way to basketball data. |
| `provider.espn` | The one implementation: the HTTP client, and mappers from ESPN's JSON to the model. |
| `model` | Records that are both the domain and the JSON. |

Next to them, `sim` has the ratings and the season replay (plain calculations, no Spring), `ai` has the stories and the questions, and `alerts` watches today's games and sends notifications through Firebase.

### Choices

- **Spring MVC on virtual threads, not WebFlux.** Nearly all the time goes to waiting for ESPN. A virtual thread waits as cheaply as a reactive chain, and the code stays ordinary Java with ordinary stack traces.
- **Gradle, not Maven.** The recorded ESPN is shared by the tests, the comparison script and the browser tests. Gradle has test fixtures for that, and a small task in the build file writes the command that starts it.
- **ESPN's JSON is read as a tree, not bound to classes.** It isn't documented and fields come and go. The mappers take what they need and allow for the rest being missing.
- **Google's sign-in is written with the JDK.** Firebase wants a note signed with the service account's key. That is one class (`GoogleSignIn`), and Google's own library would add an HTTP client and a JSON parser this backend already has.
- **Records for the model.** A field that can be missing is `@Nullable`, and nulls are sent, because the web app expects them.

## Tests

```sh
./gradlew build                     # tests, and coverage in build/reports/jacoco/test/html
./gradlew bootJar fakeEspnArgs      # what the next two need

cd ..
python backend-java/contract/compare.py                      # both backends, answer by answer
cd frontend && COURTSIDE_BACKEND=java npm run test:e2e       # the browser tests, on this backend
```

No test calls ESPN, a language model or Google. WireMock plays them all; ESPN's answers are the recorded ones in `backend/tests/fixtures`.

| Kind | What it's for |
| --- | --- |
| Unit | Limits, cache, ratings, alerts, mappers and their odd inputs. |
| Golden files | The Python, TypeScript and Java mappers have to turn the same ESPN response into the same JSON. |
| API | The whole server over HTTP: parameters, errors, headers, what happens when ESPN fails, and a recorded game played from tip-off to the last alert. |
| Contract | `compare.py` runs both backends as real servers and compares status, headers and JSON, the OpenAPI schemas, and what each sends the language model. |
| Browser | Every screen on a desktop and a phone, also with ESPN blocked, so that everything comes from this backend. |

## Python vs Java

### Easier in Java

- **Loading several things at once.** `Background.start(...)` starts a virtual thread and `get()` waits for it. There is no `async` to carry through every function above it.
- **Changes.** Rename a field of a record and everything that has to change stops compiling. Python finds out in the tests.
- **Using every core.** Requests run side by side. Python threads share one interpreter, so while one replays a season the others wait their turn.
- **Tests that start the real server**, on a free port with a fixed clock, are a few annotations.

### Harder in Java

- **Sending exactly the same JSON.** Python rounds 0.25 to 0.2 and `String.format` to 0.3, so there is a small `Rounding` class. FastAPI's validation errors have a shape of their own, and `ApiErrors` rebuilds it.
- **Two requests at the same moment.** Python's rate limiter is safe because requests take turns on one thread. Here each has its own, so the limiter needs a lock, and a test that fails without it. So does signing in to Google, or everyone who taps a bell at once would do it.
- **Untidy JSON.** `data.get("a", {}).get("b")` is short in Python. Java needs a few helpers (`Json`).
- **More code**: about 8,000 lines in 136 files, against 5,800 in 45. Most of the difference is one file per record, and imports.

### Performance

Measured on one computer (Ryzen 7 5700X3D, Windows 11, Python 3.13, JDK 25) with the recorded ESPN behind both. Each ran as its Docker image runs it, in one process and with compressed answers, but outside Docker. On Linux, Python also has uvloop, a faster event loop that Windows lacks.

| | Python | Java |
| --- | --- | --- |
| Start, until the first answer | 1.5 s | 3.0 s |
| Memory after starting | 65 MB | 305 MB |
| Memory after all the requests below | 75 MB | 359 MB |
| First game asked for, nothing cached | 54 ms | 336 ms |
| Last season replayed (`/api/sim/backtest`), nothing cached | 646 ms | 203 ms |
| Slowest answer to anyone else during that replay | 88 ms | 6 ms |
| A cached game, one request at a time | 5.7 ms | 2.8 ms |
| The same without compression | 1.0 ms | 1.2 ms |
| A cached game, 8 clients at once | 176 a second | 2,292 a second |

- **For one visitor it makes no difference.** Without compression both take about a millisecond. With it Python is slower because FastAPI compresses as hard as it can (level 9) and Tomcat uses the usual level 6: 12.7 KB against 13.6 KB.
- **For many at once, Java wins.** It uses all 16 threads of this processor and one Python process uses one. More Python processes would close some of the gap, each with a cache of its own.
- **For a small server, Python wins.** It needs about a fifth of the memory and starts in half the time, which matters on a free plan with 512 MB that sleeps when nobody visits. That's why the live site runs it. Java does fit: with the heap its image would get there (384 MB) it used 309 MB and was as fast.
- **Java's first requests are its slowest**, because the JVM compiles the code it sees being used. Filling the cache at the start (`COURTSIDE_WARM_CACHE`, on in both images) hides some of it.

## Differences left in

The web app never runs into these. Each would take more code than it's worth.

| Case | Python | Java |
| --- | --- | --- |
| `HEAD` requests | 405 | 200 |
| A slash at the end of a path | Redirect | 404 |
| Season `2026.0` or `2_026` | Accepted | 422 |
| Season `0x7EA` | 422 | Accepted (2026) |
| Ids in other scripts' digits (`٣`) | Accepted | 422 |
| `POST /api/ask` with `player_id` | Same as `playerId` | Ignored: only `playerId` is in the schema |
| `POST /api/ask` and `/api/alerts`, invalid body | 422 | 422 with the same type of problem, but some details differ, and only the first field of the wrong type is listed |
| `COURTSIDE_FIREBASE_WEB` with `api_key` | Same as `apiKey` | Doesn't start, and says which names it needs |
| `POST /api/ask` with half an emoji (a lone surrogate) | 500 | Answered |
| No `COURTSIDE_CLIENT_IP_HEADER` | A visitor is the first address in `X-Forwarded-For` | The last one that isn't on a private network |
