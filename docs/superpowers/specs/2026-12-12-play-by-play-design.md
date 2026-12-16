# Play-by-play on the game page

**Why:** the app has no list of plays, and it's the first thing fans open during a live game.
ESPN's game summary already carries every play (about 500 a game), and the server already reads
that list for the shot chart and scoring runs, then throws the text away.

**Goals:** every play of a live or finished game, by quarter, newest first, with a scoring-only
switch, refreshing with the page's existing 30-second poll.

**Non-goals (for now):** player-name links, play icons, animating new plays in.

## Approaches

1. **Plays inside the game detail response (picked).** A full game is 85 KB of JSON, 7 KB
   gzipped (the API gzips everything). Live refresh, offline copies and error states come for free.
2. A separate `/games/{id}/plays` endpoint the card loads itself: saves 7 KB, costs its own
   loading, polling and error code. Not worth it.

## Design

- **Backend:** `map_plays` next to `map_shots` turns ESPN's `plays` into
  `Play(id, period, clock, team_id | None, text, scoring, away_score, home_score)`, in game order.
  Whitespace in the text is collapsed (ESPN writes "bad pass\nturnover"); plays without text are
  skipped. `GameDetail.plays` defaults to `[]`.
- **Frontend:** a `PlayByPlay` card under the shot chart, for live and finished games. Quarter
  picker like the shot chart's (All, Q1-Q4, OT), opening on the latest quarter; an "All plays /
  Scoring" switch; newest play at the top. Each row: clock, a bar in the team's colour with its
  abbreviation, the text; scoring plays are bold with the score after them (away–home).
- **Checks:** a pytest for the mapping, a Vitest for filter and order, and a Playwright check that
  the card shows on a game page.

Approved in chat on 2026-12-12.
