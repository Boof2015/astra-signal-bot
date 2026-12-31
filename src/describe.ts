import { ActivityType, type GatewayActivity } from 'discord.js'
import { clock, plain } from './songMessage.js'
import type { Track } from './track.js'

const TYPE_IT = 'You can still share it by typing the name into the `search` box of `/song`.'

export function describe(
  track: Track | null,
  activities: readonly GatewayActivity[],
  capture: string | null,
  inSharedServer = true,
): string {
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
      `**Player:** ${plain(track.player)} (${track.state})`,
      ...(track.spotifyTrackId ? [`**Spotify track:** \`${track.spotifyTrackId}\``] : []),
    ].join('\n') + saved
  }

  const others = activities.filter((activity) => activity.type !== ActivityType.Custom)
  if (others.length > 0) {
    const names = others.map((activity) => `**${plain(activity.name)}**`).join(', ')
    return `I can see ${names}, but I don't know how to read a song from that yet. ${TYPE_IT}${saved}`
  }
  return [
    inSharedServer
      ? "Discord isn't showing me anything you're playing. Usually that's one of these:"
      : "I can't see what you're playing. Discord only shows me that if you're also in a server I've been added to. If you are, it's usually one of these:",
    '- Your status is set to Invisible.',
    '- Activity sharing is off, either in Discord\'s Activity Privacy settings or for this server.',
    '- The player isn\'t sending to Discord. In Astra, turn on Discord Rich Presence. For Spotify, connect it under Connections and turn on "Display Spotify as your status".',
    '- Spotify is paused. It disappears from Discord when it stops.',
    '',
    TYPE_IT,
  ].join('\n')
}

type Reason = 'opted out' | 'not a server' | 'not a member' | 'no music' | 'maybe unseen' | 'nothing to capture'

/** Says no more than that about someone else, even if Discord shows them doing something. */
export function describeOther(name: string, reason: Reason): string {
  const person = `**${plain(name)}**`
  switch (reason) {
    case 'opted out': return `${person} has turned off sharing by other people.`
    case 'not a server': return "I can only share someone else's music in a server they're in, not in DMs."
    case 'not a member': return `${person} doesn't seem to be in this server, so I can't share their music here.`
    case 'no music': return `Discord isn't showing me any music I can read for ${person} right now.`
    case 'maybe unseen': return `I can't see any music for ${person} right now. I only see people who are also in a server I've been added to.`
    case 'nothing to capture': return `Discord isn't showing me anything ${person} is playing in this server. They may be invisible, have activity sharing off, or use a player that doesn't send to Discord.`
  }
}
