# Last night

**Why:** most games end while Europe sleeps. Finding out what happened means opening them one by one;
this is the one page to read in the morning.

**Goals:** who played best, which game to watch, what nobody expected and how your picks did, in one
look.

**Non-goals:** written recaps (that's the optional AI), standings changes, sharing, a notification.

**Anti-goals:** a slower Home; a made-up ranking nobody can check.

## Approaches

1. **From the summaries the app already downloads (picked).** Rating a day's games reads every game's
   summary, which also holds the box score and the win probability. Keeping what the recap needs from
   them costs no extra request when Home has shown the day.
2. From the scoreboard alone: one request, but only one "leader" per team, and no chance at tip-off.
3. On the server: a second copy of the work in two backends, and a wait while it wakes up.

## What people see

`/last-night`, in the sidebar on a computer and from the top of Home on phones. The strip of days
opens the same page for any other day.

- **Best performances**: eight, the first one large.
- **Game of the night**: the highest rated, with what made it so.
- **Biggest upset**: the winner with the lowest chance at tip-off. When it's the same game, a line
  says so instead of a second card. When every favorite won, it says that.
- **Your picks**: how many you got right, and the model. Without any, a way to make the next ones.

## Rules

- "Last night" is today's games once they are all over, otherwise the last day with games before.
  The app's day ends at 6 am Eastern (11 am in Lisbon), so in the morning today's games *are* last night's.
- Best means highest **game score** (John Hollinger's formula: points, and everything else in the box
  score, weighed). It's public, old and checkable. Points alone would reward bad shooting.
- The chance at tip-off is **ESPN's**, the first point of the win-probability chart. The playoff odds'
  model can't say: it has read last night's results by now. ESPN takes its own pre-game prediction out
  of the summary when the game ends, so the chart is the only record.
- Only finished games count. A game whose summary fails is left out.
- ESPN only, like the news: without it the page says so and offers to try again.
