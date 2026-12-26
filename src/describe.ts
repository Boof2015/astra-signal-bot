import { ActivityType, type GatewayActivity } from 'discord.js'
import { clock, plain } from './songMessage.js'
import type { Track } from './track.js'

const TYPE_IT = 'You can still share it by typing the name into the `search` box of `/song`.'

export function describe(track: Track | null, activities: readonly GatewayActivity[], capture: string | null): string {
  const saved = capture ? `\n-# Raw data saved to data/captures/${capture}` : ''
  if (track) {
    const time = track.positionSec === null
      ? null
      : clock(track.positionSec) + (track.durationSec === null ? '' : ` of ${clock(track.durationSec)}`)
    return [
      `**Title:** ${plain(track.title)}`,
      `**Artist:** ${plain(track.artists.join(', ')) || 'not sent'}`,
      `**Album:** ${track.album ? plain(track.album) : 'not sent'}`,
      `**Time:** ${time ?? 'not sent'}`,
      `**Artwork:** ${track.artworkUrl ? `[open](${track.artworkUrl})` : 'not sent'}`,
      `**Player:** ${track.player} (${track.state})`,
      ...(track.spotifyTrackId ? [`**Spotify track:** \`${track.spotifyTrackId}\``] : []),
    ].join('\n') + saved
  }

  const others = activities.filter((activity) => activity.type !== ActivityType.Custom)
  if (others.length > 0) {
    const names = others.map((activity) => `**${plain(activity.name)}**`).join(', ')
    return `I can see ${names}, but I don't know how to read a song from that yet. ${TYPE_IT}${saved}`
  }
  return [
    "Discord isn't showing me anything you're playing. Usually that's one of these:",
    '- Your status is set to Invisible.',
    '- Activity sharing is off, either in Discord\'s Activity Privacy settings or for this server.',
    '- The player isn\'t sending to Discord. In Astra, turn on Discord Rich Presence. For Spotify, connect it under Connections and turn on "Display Spotify as your status".',
    '- Spotify is paused. It disappears from Discord when it stops.',
    '',
    TYPE_IT,
  ].join('\n')
}

/** Says no more than that about someone else, even if Discord shows them doing something. */
export function describeOther(name: string, optedOut: boolean): string {
  return optedOut
    ? `**${plain(name)}** has turned off sharing by other people.`
    : `Discord isn't showing me any music I can read for **${plain(name)}** right now.`
}
