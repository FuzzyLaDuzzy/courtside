/**
 * ESPN's public NBA API, as the server uses it (backend/app/config.py). In a file of its own,
 * with no imports, so vite.config.ts can read it too.
 */
export const ESPN_SITE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
/** Players, standings and search. */
export const ESPN_WEB = 'https://site.web.api.espn.com/apis'
/** A team's record in any season. */
export const ESPN_CORE = 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'
/** Every player in the league, with height and age. */
export const ESPN_PLAYERS = 'https://sports.core.api.espn.com/v3/sports/basketball/nba/athletes'
/** A news story by its number. */
export const ESPN_STORIES = 'https://content.core.api.espn.com/v1/sports/news'
