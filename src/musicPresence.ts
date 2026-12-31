import { readFileSync } from 'node:fs'
import type { GatewayActivity } from 'discord.js'

const { players, notMusic } = JSON.parse(
  readFileSync(new URL('../../assets/music-presence-players.json', import.meta.url), 'utf8'),
) as { players: Record<string, string>; notMusic: string[] }

const PLAYERS = new Map(Object.entries(players))
const NOT_MUSIC = new Set(notMusic)
const OWN_IMAGE = /\/https\/(live\.musicpresence\.app|proxy\.musicpresence\.io)\//

/**
 * The player's name, or null if this isn't music from Music Presence.
 * It publishes under a different application for every player, and people can use their own
 * for custom text. Its images give those away.
 */
export function musicPresencePlayer({ application_id: id, assets }: GatewayActivity): string | null {
  if (!id || NOT_MUSIC.has(id)) return null
  const known = PLAYERS.get(id)
  if (known) return known
  return [assets?.large_image, assets?.small_image].some((image) => image && OWN_IMAGE.test(image))
    ? 'Music Presence'
    : null
}

/** Only visible if the person kept the paused icon on. */
export function isMusicPresencePaused({ assets }: GatewayActivity): boolean {
  return /\/https\/live\.musicpresence\.app\/v\d+\/static\/paused\./.test(assets?.small_image ?? '')
}
