/** The score tick's digit strip (see ScoreNumber.vue): 0-9 three times over. */
export const STRIP_LENGTH = 30

/**
 * Where the strip goes to show `digit`, rolling on from position `from`: forward through 0 like an
 * odometer when the score went up (…8, 9, 0, 1), backward when it went down. Falls back to the
 * first cycle if the strip would run out.
 */
export function rollTo(from: number, digit: number, forward: boolean): number {
  if (forward) {
    const to = from + ((digit - (from % 10) + 10) % 10)
    return to < STRIP_LENGTH ? to : digit
  }
  const to = from - (((from % 10) - digit + 10) % 10)
  return to >= 0 ? to : digit
}
