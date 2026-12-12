# Injuries and season series on the game page

**Why:** before tip-off the game page shows only season averages and leaders. Fans want to know
who's out tonight and how the teams have done against each other. ESPN's game summary already
carries both (`injuries`, `seasonseries`); the server downloads them and drops them.

**Goals:** an injury report for both teams before tip-off; the season series on every game.

**Non-goals:** injuries during or after a game; changing the Team page's injury badge; betting
data from the same summary (`pickcenter`, `againstTheSpread`).

**Anti-goal:** showing an injury report that wasn't true on game day. ESPN's `injuries` is today's
report (entries are dated now, not on game day), so on a past game it would mislead.

## Approaches

1. **From the game summary the server already fetches (picked).** No new requests; about 15 KB
   of JSON before gzip.
2. Team injury endpoints: an extra request per team and still today's report. No gain.

## Design

- **Backend:** `GameDetail.injuries: list[TeamInjuries]` (away then home; each player with id,
  name and an injury label worded like the player page, "Out (Groin)", via a helper shared with
  `athletes.py`), and `GameDetail.series: list[SeasonSeries]` (title, summary such as "MIA leads
  series 1-0", and every meeting: id, date, state, ESPN's short status such as "Final/OT", team
  ids and scores). Both default to `[]`.
- **Frontend:**
  - **Injuries** card, before tip-off only (state `pre`): per team, each player linking to their
    page with the Team page's red badge; "None reported" for a team with nobody listed.
  - **Season series** card, every state: summary on the right of the title; one row per meeting,
    away @ home with scores (winner bold) or the tip-off time in the user's time zone; this game
    marked; each other row opens that game. Playoffs can bring two series: show both, in ESPN's order.
  - Placement: before tip-off, both join the season averages and leaders grid; live or final, the
    series goes in the left column under team stats.
- **Checks:** pytest on real-shaped data; real injury and series data added to the recorded test
  games; Playwright for both cards and for injuries being hidden after tip-off.

Approved in chat on 2026-12-12.
