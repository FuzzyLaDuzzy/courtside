import type { TeamRef } from '@/api/types'

/** Lowercase, strip accents and punctuation: "Dončić" -> "doncic", "Trail-Blazers" -> "trail blazers". */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/**
 * Nicknames and the league's own three-letter codes, keyed by team name
 * (stable across data providers, unlike provider abbreviations).
 */
const ALIASES: Record<string, string[]> = {
  '76ers': ['sixers', 'phi'],
  Bucks: ['mil'],
  Bulls: ['chi'],
  Cavaliers: ['cavs', 'cle'],
  Celtics: ['bos', 'cs'],
  Clippers: ['clips', 'lac'],
  Grizzlies: ['grizz', 'mem'],
  Hawks: ['atl'],
  Heat: ['mia'],
  Hornets: ['cha', 'bugs'],
  Jazz: ['uta'],
  Kings: ['sac'],
  Knicks: ['nyk'],
  Lakers: ['lal'],
  Magic: ['orl'],
  Mavericks: ['mavs', 'dal'],
  Nets: ['bkn'],
  Nuggets: ['nuggs', 'den'],
  Pacers: ['ind'],
  Pelicans: ['pels', 'nop', 'nola'],
  Pistons: ['det'],
  Raptors: ['raps', 'tor'],
  Rockets: ['hou'],
  Spurs: ['sas'],
  Suns: ['phx'],
  Thunder: ['okc'],
  Timberwolves: ['wolves', 'twolves', 'min'],
  'Trail Blazers': ['blazers', 'por', 'rip city'],
  Warriors: ['dubs', 'gsw'],
  Wizards: ['wiz', 'was'],
}

function teamScore(team: TeamRef, query: string): number {
  const abbr = normalize(team.abbreviation)
  const name = normalize(team.name)
  const location = normalize(team.location ?? '')
  const full = normalize(team.displayName)
  const words = full.split(' ')
  const aliases = (ALIASES[team.name] ?? []).map(normalize)

  if (query === abbr || aliases.includes(query)) return 100
  if (name.startsWith(query)) return 80
  if (aliases.some((alias) => alias.startsWith(query))) return 75
  if (location.startsWith(query)) return 70
  if (full.startsWith(query)) return 60
  if (words.some((word) => word.startsWith(query))) return 50
  const tokens = query.split(' ')
  if (tokens.length > 1 && tokens.every((token) => words.some((word) => word.startsWith(token)))) return 40
  if (full.includes(query)) return 20
  return 0
}

/** Teams matching what the user typed, best first. Runs locally, so it is instant. */
export function matchTeams(teams: readonly TeamRef[], query: string, limit = 6): TeamRef[] {
  const q = normalize(query)
  if (!q) return []
  return teams
    .map((team) => ({ team, score: teamScore(team, q) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || a.team.displayName.localeCompare(b.team.displayName))
    .slice(0, limit)
    .map((hit) => hit.team)
}

export interface Segment {
  text: string
  match: boolean
}

/** Split `text` so word starts matching the query can be emphasised. */
export function highlight(text: string, query: string): Segment[] {
  const tokens = normalize(query).split(' ').filter(Boolean)
  if (!tokens.length) return [{ text, match: false }]
  const segments: Segment[] = []
  const words = text.split(/(\s+)/)
  for (const word of words) {
    const plain = normalize(word)
    const token = tokens.find((t) => plain.startsWith(t))
    if (!token || !plain) {
      segments.push({ text: word, match: false })
      continue
    }
    // Accents are stripped for matching only; for plain ASCII the lengths agree.
    const cut = Math.min(word.length, token.length)
    segments.push({ text: word.slice(0, cut), match: true })
    if (cut < word.length) segments.push({ text: word.slice(cut), match: false })
  }
  return segments.filter((s) => s.text)
}
