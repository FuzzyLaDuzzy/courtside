/**
 * NBA tiebreakers for seeding a conference.
 *
 * Two tied teams, in order: head-to-head record; a division leader beats a non-leader;
 * division record (same division only); conference record; record against playoff-eligible
 * teams in the conference, then in the other conference; point differential.
 *
 * Three or more: division leaders first; record in games among the tied teams; division
 * record (all in one division only); conference record; record against playoff-eligible
 * conference teams; point differential. Whenever a step separates teams, each remaining
 * group starts over (with the two-team rules if two are left). If nothing separates them,
 * a coin flip does, as the league's drawing would.
 *
 * "Playoff-eligible" here means the top 10 records in a conference (ties at 10th included).
 */

export interface Standing {
  n: number
  wins: ArrayLike<number>
  /** headToHead[i * n + j]: wins by team i over team j. */
  headToHead: ArrayLike<number>
  conference: ArrayLike<number>
  /** -1 when unknown: the division steps are then skipped. */
  division: ArrayLike<number>
  pointDiff: ArrayLike<number>
  /** One random number per team, for the final coin flip. */
  coin: ArrayLike<number>
}

type Criterion = (team: number, group: number[]) => number | null

export function rankConference(members: number[], st: Standing): number[] {
  const { n, wins, headToHead, conference, division, pointDiff, coin } = st

  const record = (team: number, opponents: Iterable<number>) => {
    let w = 0
    let l = 0
    for (const other of opponents) {
      if (other === team) continue
      w += headToHead[team * n + other]!
      l += headToHead[other * n + team]!
    }
    return w + l ? Math.round((w / (w + l)) * 1e9) : 0
  }

  // Division leaders: the best record in each division (all of them, if tied).
  const best = new Map<number, number>()
  for (let t = 0; t < n; t++) {
    if (division[t]! < 0) continue
    best.set(division[t]!, Math.max(best.get(division[t]!) ?? -1, wins[t]!))
  }
  const leads = (t: number) => (division[t]! >= 0 && best.get(division[t]!) === wins[t] ? 1 : 0)

  // Team lists, built once per ranking (this runs twice in each of 10,000 simulated seasons).
  const all = Array.from({ length: n }, (_, t) => t)
  const memo = <K, V>(build: (key: K) => V) => {
    const cache = new Map<K, V>()
    return (key: K) => {
      let value = cache.get(key)
      if (value === undefined) cache.set(key, (value = build(key)))
      return value
    }
  }
  const confTeams = memo((c: number) => all.filter((t) => conference[t] === c))
  const eligible = memo((c: number) => {
    const teams = confTeams(c)
    const cutoff = [...teams].sort((a, b) => wins[b]! - wins[a]!)[Math.min(9, teams.length - 1)]
    return teams.filter((t) => cutoff === undefined || wins[t]! >= wins[cutoff]!)
  })
  const otherConference = memo((c: number) => {
    for (let t = 0; t < n; t++) if (conference[t] !== c) return conference[t]!
    return -1
  })
  const sameDivision = (group: number[]) => division[group[0]!]! >= 0 && group.every((t) => division[t] === division[group[0]!])
  const divisionMates = memo((d: number) => all.filter((o) => division[o] === d))

  const leader: Criterion = (t) => leads(t)
  const amongTied: Criterion = (t, group) => record(t, group)
  const divisionRecord: Criterion = (t, group) => (sameDivision(group) ? record(t, divisionMates(division[t]!)) : null)
  const conferenceRecord: Criterion = (t) => record(t, confTeams(conference[t]!))
  const vsEligibleOwn: Criterion = (t) => record(t, eligible(conference[t]!))
  const vsEligibleOther: Criterion = (t) => record(t, eligible(otherConference(conference[t]!)))
  const points: Criterion = (t) => pointDiff[t]!

  const twoTeams = [amongTied, leader, divisionRecord, conferenceRecord, vsEligibleOwn, vsEligibleOther, points]
  const manyTeams = [leader, amongTied, divisionRecord, conferenceRecord, vsEligibleOwn, points]

  const resolve = (group: number[]): number[] => {
    if (group.length < 2) return group
    for (const criterion of group.length === 2 ? twoTeams : manyTeams) {
      const values = group.map((t) => criterion(t, group))
      if (values.some((v) => v === null)) continue
      const distinct = [...new Set(values as number[])].sort((a, b) => b - a)
      if (distinct.length === 1) continue
      // Separated: each bucket starts over with the rules for its size.
      return distinct.flatMap((value) => resolve(group.filter((_, i) => values[i] === value)))
    }
    return [...group].sort((a, b) => coin[b]! - coin[a]!)
  }

  const sorted = [...members].sort((a, b) => wins[b]! - wins[a]!)
  const ranked: number[] = []
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1
    while (j < sorted.length && wins[sorted[j]!] === wins[sorted[i]!]) j++
    ranked.push(...resolve(sorted.slice(i, j)))
    i = j
  }
  return ranked
}
