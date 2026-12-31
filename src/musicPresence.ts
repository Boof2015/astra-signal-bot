import { readFileSync } from 'node:fs'

const { players } = JSON.parse(
  readFileSync(new URL('../../assets/music-presence-players.json', import.meta.url), 'utf8'),
) as { players: Record<string, string> }

const PLAYERS = new Map(Object.entries(players))
// Used when someone shows "Listening to Music" instead of the player's name.
// github.com/music-presence/media-players: src/extra/discord/content_types.yaml
const UNNAMED = new Set(['1205619376275980288', '1385945536808615976', '1385945728257359952'])

/** Music Presence publishes under a different application for every player. Null if it isn't one of them. */
export function musicPresencePlayer(applicationId: string | undefined): string | null {
  if (!applicationId) return null
  return PLAYERS.get(applicationId) ?? (UNNAMED.has(applicationId) ? 'Music Presence' : null)
}
