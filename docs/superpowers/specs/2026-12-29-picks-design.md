# Picks

**Why:** the app has a model that predicts every game, and nothing to do with it before one. Picking
the winners yourself, against it, is a reason to come back each day.

**Goals:** pick tonight's winners in a tap each; see how you do against the model over the season.

**Non-goals:** accounts, leagues with friends, points spreads, picks on the game page, alerts.

**Anti-goals:** anything that looks like betting; a model that seems better than it is.

## Approaches

1. **On the device, against the playoff odds' model (picked).** No server, no account, works like the
   favorites. The model is already in the app and checked against last season (Model check).
2. Against ESPN's own prediction: it's only in each game's summary, so one more request per game, and it
   isn't the model the app explains.
3. On the server, with an account: needed only to play against other people.

## What people see

- **Picks** (`/picks`) has the same strip of days as Home. Each game is two big buttons, one per team.
  A pick can be changed or taken back until tip-off, on the days ahead too.
- **The model's pick shows once you've made yours**, so it doesn't lead you.
- After the game: who was right. At the top: your record and the model's, this season.
- In the sidebar on a computer; on phones, from Home, beside "Today's games".

## Rules

- A pick keeps the model's chance next to it, refreshed until tip-off and then left alone. Worked out
  later it would already know the result.
- The model's record counts only the picks it had a say in (it may not have loaded in time).
- A postponed or cancelled game takes its pick with it.
- Results come from the days' scores, read when the page opens for every past day with a pick still open.
- The model reads the season's schedule: about 2 MB the first time, as on Playoff odds.
