/** The server's recorded ESPN responses (backend/tests/fixtures), for testing the app's own ESPN mappers. */
const recorded = import.meta.glob<unknown>('../../../backend/tests/fixtures/*.json', { eager: true, import: 'default' })

/** A fresh copy of a recorded ESPN response, by file name without `.json`. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw ESPN JSON, edited freely by tests
export function espnFixture(name: string): any {
  const data = recorded[`../../../backend/tests/fixtures/${name}.json`]
  if (data === undefined) throw new Error(`No ESPN fixture ${name}`)
  return structuredClone(data)
}
