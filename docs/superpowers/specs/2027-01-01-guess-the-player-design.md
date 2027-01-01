# Guess the player

**Why:** a reason to open the app on a day without games, and something to send to a friend.

**Goals:** one mystery player a day, the same for everyone; a hint from every guess; a result to share
that gives nothing away.

**Non-goals:** accounts, leaderboards, past days, a harder mode, retired players.

**Anti-goals:** a server to run it; an answer only a scout would know.

## Approaches

1. **Worked out on the device from the date (picked).** Every phone picks the same player from the same
   public list, so there is nothing to host and it can't be asleep.
2. A list of answers written in advance: truly fixed, but it goes stale with every trade and injury, and
   ends.
3. The server picks: one more thing to keep awake, in two backends.

## What people see

`/guess`, in the sidebar on a computer and from the top of Home on phones.

- Today's player as a dark cut-out, and a box to type a name in. Names come up as you type.
- Each guess adds a row, newest first, with four tiles: **team, position, height, age**. Green is right.
  Yellow is close: same conference, within 2 inches, within 2 years. An arrow says which way to go.
- Eight guesses. Then the cut-out turns into the photo, with the name, a link to the player's page,
  your record (played, won, streak) and a button to share.
- What's shared is the day, the number of guesses and the coloured squares. Never the name.

## Rules

- The answer is one of the **150 players with the most minutes this season**; any player with season
  stats can be guessed. Measured on the real players: clean logic needs 3 guesses on average, and someone
  who misreads one hint at every turn still gets there within eight more than half the time.
- **Same player for everyone:** each candidate gets a number from the date and their id, and the lowest
  one is the answer. When the list changes during the day (minutes add up, someone is traded), the
  answer changes only if that very player leaves it or a newcomer draws lower; a plain "nth of the list"
  would change nearly every time. Measured: an evening's games swap about 3 of the 150, and on 1 day in
  20 whoever starts after them gets someone else. Players who were the answer in the last 30 days are
  left out.
- The day's list and, from the first guess, the answer stay on the device, so nothing changes halfway
  through a game.
- The day is the app's, as everywhere else: it turns at 6 am Eastern.
- Saved on the device, no account.
- ESPN only, like the news: season stats (team, position, minutes), its list of players (height, age)
  and the standings (conference). About 300 KB, once a day.
