import { ActivityType, type GatewayActivity } from 'discord.js'
import { isMusicPresencePaused, musicPresencePlayer } from './musicPresence.js'

export interface Song {
  title: string
  artists: string[]
  album: string | null
  artworkUrl: string | null
  durationSec: number | null
  spotifyTrackId: string | null
}

/** A song someone is playing right now. */
export interface Track extends Song {
  /** Astra, Spotify, or any player Music Presence knows. */
  player: string
  state: 'playing' | 'paused' | 'loading'
  positionSec: number | null
}

// The application Astra publishes under: astra/src/main/services/discordRpc.ts
const ASTRA_APPLICATION_ID = '1471059486100815915'

// Astra pads one-character titles with a zero-width space because Discord rejects them.
function clean(value: string | null | undefined): string | null {
  return value?.replace(/\u200B/g, '').trim() || null
}

function timing(activity: GatewayActivity, now: number): Pick<Track, 'positionSec' | 'durationSec'> {
  const start = Number(activity.timestamps?.start) || null
  const end = Number(activity.timestamps?.end) || null
  const durationSec = start && end && end > start ? Math.round((end - start) / 1_000) : null
  const elapsed = start ? Math.max(0, Math.round((now - start) / 1_000)) : null
  return {
    durationSec,
    positionSec: elapsed !== null && durationSec !== null ? Math.min(elapsed, durationSec) : elapsed,
  }
}

function artworkUrl(activity: GatewayActivity): string | null {
  const image = activity.assets?.large_image
  if (image?.startsWith('spotify:')) return `https://i.scdn.co/image/${image.slice('spotify:'.length)}`
  // Images hosted by Discord or Music Presence themselves are a player's logo, not a cover.
  if (image?.startsWith('mp:external/') && !/\/https\/(cdn\.discordapp\.com|live\.musicpresence\.app)\//.test(image)) {
    return `https://media.discordapp.net/${image.slice('mp:'.length)}`
  }
  return null
}

function readSpotify(activity: GatewayActivity, now: number): Track | null {
  if (activity.name !== 'Spotify' || activity.type !== ActivityType.Listening) return null
  if (!activity.id?.startsWith('spotify:') && !activity.sync_id) return null
  const title = clean(activity.details)
  if (!title) return null
  return {
    player: 'Spotify',
    state: 'playing',
    title,
    artists: (clean(activity.state) ?? '').split(';').map((name) => name.trim()).filter(Boolean),
    album: clean(activity.assets?.large_text),
    artworkUrl: artworkUrl(activity),
    ...timing(activity, now),
    spotifyTrackId: /^[A-Za-z0-9]{22}$/.test(activity.sync_id ?? '') ? activity.sync_id! : null,
  }
}

// Astra puts either the album or the audio quality in the same field, depending on a setting.
function isAstraQualityLine(value: string): boolean {
  return value.split(' • ').some((part) =>
    /^(\d+-bit|\d+(\.\d)?kHz|\d+Hz|Atmos JOC|FLAC|ALAC|MP3|AAC|OPUS|VORBIS|OGG|WAV|AIFF|PCM)$/i.test(part))
}

/**
 * By default Astra shows audio quality instead of the album, but its cover still links
 * to an album search ("<album> <album artist>") or to the album's Last.fm page.
 */
function albumFromAstraLink(link: string | undefined, artist: string | null): string | null {
  if (!link || !artist) return null
  try {
    const url = new URL(link)
    if (url.hostname === 'www.last.fm') {
      const album = /^\/music\/[^/]+\/([^/]+)$/.exec(url.pathname)?.[1]
      return album ? clean(decodeURIComponent(album)) : null
    }
    if (url.hostname !== 'music.youtube.com') return null
    const query = url.searchParams.get('q') ?? ''
    // The album artist is usually the track artist, or the first of several.
    const name = [artist, artist.split(/, |; | & /)[0]!].find((candidate) => query.endsWith(` ${candidate}`))
    return name ? clean(query.slice(0, -name.length)) : null
  } catch {
    return null
  }
}

function readAstra(activity: GatewayActivity, now: number): Track | null {
  if (activity.application_id !== ASTRA_APPLICATION_ID) return null
  const title = clean(activity.details)
  if (!title) return null

  let state: Track['state'] = 'playing'
  let artist = clean(activity.state)
  // Astra only drops the timestamps when it isn't playing, so an artist
  // really named "Paused" is left alone while their song plays.
  if (!activity.timestamps?.start) {
    const prefix = /^(Paused|Loading)(?: • (.+))?$/s.exec(artist ?? '')
    if (prefix) {
      state = prefix[1] === 'Paused' ? 'paused' : 'loading'
      artist = prefix[2] ?? null
    }
  }

  const extra = clean(activity.assets?.large_text)
  return {
    player: 'Astra',
    state,
    title,
    // Kept whole: splitting on commas would break names like "Tyler, The Creator".
    artists: artist ? [artist] : [],
    album: extra && !isAstraQualityLine(extra)
      ? extra
      : albumFromAstraLink(activity.assets?.large_url, artist),
    artworkUrl: artworkUrl(activity),
    ...timing(activity, now),
    spotifyTrackId: null,
  }
}

/** Reads Music Presence's default layout. People can rearrange it, which nothing in the activity reveals. */
function readMusicPresence(activity: GatewayActivity, now: number): Track | null {
  const player = musicPresencePlayer(activity)
  if (!player || activity.type === ActivityType.Watching) return null
  const title = clean(activity.details)
  if (!title) return null
  // "by" in front of the artist is one of its settings.
  const artist = clean(activity.state)?.replace(/^by /, '')
  const time = timing(activity, now)
  const paused = isMusicPresencePaused(activity)
  return {
    player,
    state: paused ? 'paused' : 'playing',
    title,
    artists: artist ? [artist] : [],
    album: clean(activity.assets?.large_text),
    artworkUrl: artworkUrl(activity),
    ...time,
    // Without an end, the start can also be when the song was paused.
    positionSec: paused || time.durationSec === null ? null : time.positionSec,
    spotifyTrackId: null,
  }
}

/** The song someone is most likely to mean: playing beats paused, then the newest wins. */
export function findTrack(activities: readonly GatewayActivity[], now = Date.now()): Track | null {
  return activities
    .map((activity) => ({
      track: readSpotify(activity, now) ?? readAstra(activity, now) ?? readMusicPresence(activity, now),
      createdAt: activity.created_at ?? 0,
    }))
    .filter((entry): entry is { track: Track; createdAt: number } => entry.track !== null)
    .sort((left, right) =>
      Number(right.track.state === 'playing') - Number(left.track.state === 'playing')
      || right.createdAt - left.createdAt)[0]?.track ?? null
}
