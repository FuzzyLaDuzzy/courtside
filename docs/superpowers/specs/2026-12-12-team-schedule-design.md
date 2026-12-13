# Full team schedule, with a calendar feed

**Why:** a team page shows only the last 5 and next 5 games. Fans following a team want the whole
season, and the games in their phone's calendar. The server already downloads each team's full
schedule from ESPN for the team page (82-83 games, plus playoffs once they start) and keeps 10.

**Goals:** every game of the season on one page, opening at the next game; a calendar feed of the
team's games that phone calendars can subscribe to.

**Non-goals:** past seasons' schedules; reminders or notifications; filtering (home/away, results).

**Anti-goal:** a team page that grows longer: the schedule gets its own page.

## Approaches

1. **Its own page, from the schedule the server already caches (picked).** No new ESPN request;
   the team page only gains a "Full schedule" link.
2. Expand the Next 5 / Last 5 cards in place: a much longer team page, which the last change
   shortened on purpose.
3. A one-time calendar download only: simpler, but times, TV channels and playoff games added
   later would never reach the calendar. The subscribed feed updates itself; download stays as a
   fallback for other apps.

## Design

- **Backend:**
  - `GET /api/teams/{id}/schedule` → `TeamSchedule { team, games }`, every game in date order,
    from the same cache entry as the team page (same refresh times).
  - `GET /api/teams/{id}/calendar.ics` → an iCalendar feed (`text/calendar`), one event per game:
    "Celtics vs Knicks" at home, "Celtics @ Knicks" away, the result added once final
    ("Celtics vs Knicks (W 112-104)"), 2½ hours long, venue as location, TV channel and a link to
    the game page in the description. Calendar named after the team; refresh hint of 6 hours.
- **Frontend:**
  - `/team/:id/schedule`: back button, team logo and name (linking to the team page), "Add to
    calendar", then one card per month ("December 2026", league time like the rest of the app)
    using the team page's game rows: date, vs/@, opponent, result or tip-off time and TV. Games
    without a date go last under "Date to be set".
  - Opens scrolled to the month of the next (or live) game, except when coming back to the page,
    where the browser's saved position wins. Polls like the team page while a game is live or close.
  - "Add to calendar" opens three links: Apple Calendar (`webcal://` subscription), Google Calendar
    (its add-by-URL page with the feed), and "Download file" (the `.ics`). The feed URL uses the
    API base, so it also works from the Android app.
  - Team page: a "Full schedule" link on the Next 5 card.
- **Checks:** pytest for the endpoint and the feed (wording, escaping, line folding); Vitest for
  month grouping across time zones; Playwright from the team page through the schedule to a game,
  and for the calendar links and feed.

**Known limit:** on Render's free plan a sleeping server can make a calendar app's refresh fail
once; it catches up on the next refresh.

Approved in chat on 2026-12-12.
