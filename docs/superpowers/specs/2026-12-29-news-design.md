# News

**Why:** the app shows games and numbers, but not what happens between them: trades, signings,
injuries. For those, people leave for ESPN.

**Goals:** a News page with ESPN's latest stories and the league's official moves, trades on their
own; three headlines on Home; the last copy when offline.

**Non-goals:** reading the article inside the app (it belongs to ESPN, and opens there); news per team
or per followed team; alerts for trades; last summer's moves.

**Anti-goals:** a Home that shows its scores later because of the news.

## Approaches

1. **The app reads ESPN, and nothing else does (picked).** One mapper to write and keep. If ESPN fails,
   there's the saved copy, or a message with "Try again".
2. The same with the servers as a fallback, like the other screens: the same mapper three times (app,
   Python, Java) and the comparisons between them, for a page the app is fine without.

ESPN's header that lets a browser read these two addresses came every time, whoever filled its cache
(the team list is the one where it doesn't, see `teamList` in `frontend/src/espn/index.ts`).

## What people see

- **News** is in the sidebar on a computer. The phone's tab bar is full with five, so there the way in
  is Home: three headlines under today's games, and "All news". They load after the scores.
- **Headlines:** picture, title, a line or two of summary, how long ago. Tapping opens the story's page.
- **Trades** and **All moves:** by day, each with the team's logo; tapping opens the team's page.
- The part being shown is in the address (`/news?show=trades`), so back and reload keep it.
- Home shows no news block when there's nothing to show in it.

## A story's page (`/news/<id>`)

Added later: tapping a headline used to leave for ESPN.

- Picture, title, who wrote it, ESPN's summary, a button to the full story on ESPN, and **In this story**:
  the teams and players ESPN tagged it with, each opening its page here.
- **The full text stays on ESPN.** Its answer for one story holds it, but it's ESPN's or the Associated
  Press's writing: showing or translating it here would be publishing it again. ESPN doesn't allow its
  pages inside another site either.
- A story in the list needs no other request. One that has left it is asked for by its number
  (`content.core.api.espn.com/v1/sports/news/<id>`), and the last 10 of those are kept on the device.
- ESPN numbers teams and players per sport, and stories are tagged with other sports' too: only the
  tags with `sportId` 46 (the NBA) count.

## What ESPN sends

| | `news?limit=50` | `transactions?limit=100` |
| --- | --- | --- |
| Holds | 50 at most, about a day and a half | about three months in season |
| Kept | `Story` and `HeadlineNews`, about 20 | all |
| Left out | game previews, recaps and videos (the game pages have the games), and stories of the "Fantasy" league, which are the betting ones too | |
| Over the wire | 35 KB | 17 KB |

- A move is a **trade** when its text says "acquired" or "traded". ESPN usually writes a trade down for
  one team only, sometimes for both; each line is shown as it is.
- A move's time is midnight in Los Angeles: only its league day is shown.
- A story is kept only with a title and an `https://` address.
- Pictures come through ESPN's resizer at the size shown, like the logos.
