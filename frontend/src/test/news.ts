/**
 * ESPN's news and moves for tests, unit and browser ones: its JSON's shape with made-up stories,
 * because the real ones are ESPN's writing.
 */

const NBA = { type: 'league', description: 'NBA', leagueId: 46 }
/** ESPN numbers teams and players per sport: 46 is the NBA, 28 the NFL. */
const teamTag = (id: number, abbreviation: string, description: string, sportId = 46) => ({
  type: 'team',
  description,
  sportId,
  team: { id, abbreviation, description, shortDisplayName: description.split(' ').pop() },
})
const playerTag = (id: number, description: string, sportId = 46) => ({ type: 'athlete', description, sportId, athlete: { id, description } })

function article(id: number, type: string, headline: string, published: string, more: Record<string, unknown> = {}) {
  return {
    id,
    type,
    headline,
    description: `Summary of story ${id}.`,
    published,
    premium: false,
    images: [{ type: 'header', url: `https://a.espncdn.com/photo/2026/1229/r${id}_608x342_16-9.jpg`, width: 608, height: 342 }],
    categories: [NBA],
    links: { web: { href: `https://www.espn.com/nba/story/_/id/${id}/story` } },
    ...more,
  }
}

export const espnNews = () => ({
  header: 'NBA News',
  articles: [
    article(1, 'Preview', 'Boston visits Miami', '2026-12-29T07:04:33Z'),
    article(2, 'Story', 'Five questions for the new year', '2026-12-29T12:00:00Z'),
    article(3, 'HeadlineNews', 'Star guard out a week with a sore knee as the conference leaders look for points elsewhere', '2026-12-29T18:30:00Z', {
      // A highlight clip can come before the story's own picture.
      images: [
        { type: 'Media', url: 'https://espnmedia-cdn.akamaized.net/espn/media/clip.jpg' },
        { type: 'header', url: 'https://a.espncdn.com/photo/2026/1229/r3_1296x729_16-9.jpg' },
      ],
      byline: 'Robin Reporter',
      categories: [
        NBA,
        playerTag(3934672, 'Jalen Brunson'),
        teamTag(18, 'NY', 'New York Knicks'),
        teamTag(14, 'MIA', 'Miami Heat'),
        teamTag(18, 'NY', 'New York Knicks'), // ESPN repeats some
        teamTag(20, 'NYJ', 'New York Jets', 28),
        playerTag(5, 'Quinn Quarterback', 28),
        { type: 'topic', description: 'Injuries' },
      ],
    }),
    article(4, 'Story', 'Players to add and bets to make', '2026-12-29T17:00:00Z', {
      categories: [{ type: 'league', description: 'Fantasy NBA', leagueId: 3090 }, NBA],
    }),
    article(5, 'Recap', 'Knicks win again', '2026-12-29T04:00:00Z'),
    article(6, 'Media', 'Top ten plays', '2026-12-29T05:00:00Z'),
    article(7, 'HeadlineNews', 'Veteran forward asks for a trade', '2026-12-29T15:00:00Z', { images: [] }),
    article(8, 'Story', 'How the trade deadline works', '2026-12-28T20:00:00Z'),
  ],
})

/** One story, asked for by its number. */
export const espnStory = (id: string) => {
  const headlines = espnNews().articles.filter((a) => String(a.id) === id)
  return headlines.length ? { headlines } : null
}

const team = (id: string, abbreviation: string, location: string, name: string, color: string) => ({
  id,
  abbreviation,
  location,
  name,
  displayName: `${location} ${name}`,
  color,
  alternateColor: 'ffffff',
  logos: [{ href: `https://a.espncdn.com/i/teamlogos/nba/500/${abbreviation.toLowerCase()}.png`, rel: ['full', 'default'] }],
})
const KNICKS = team('18', 'NY', 'New York', 'Knicks', '1d428a')
const HEAT = team('14', 'MIA', 'Miami', 'Heat', '98002e')

// ESPN dates a move at midnight in Los Angeles: 08:00Z in winter, 07:00Z in summer.
export const espnTransactions = () => ({
  count: 5,
  transactions: [
    { date: '2026-12-28T08:00Z', description: 'Waived G Sam Example.', team: HEAT },
    { date: '2026-12-17T08:00Z', description: 'Acquired G Alex Sample and a second-round pick from Miami in exchange for F Chris Test.', team: KNICKS },
    { date: '2026-12-17T08:00Z', description: 'Signed C Pat Instance to a 10-day contract.', team: HEAT },
    { date: '2026-11-08T08:00Z', description: 'Traded G Lee Specimen to the New York Knicks.', team: HEAT },
    { date: '2026-10-05T07:00Z', description: 'Fired head coach Jo Placeholder.', team: KNICKS },
  ],
})
