import { deezerRequest } from './deezer.js'
import { plainTitle, searchQuery } from './links.js'
import type { Song } from './track.js'

interface DeezerTrack {
  id: number
  title: string
  duration: number
  artist: { name: string }
  album: { title: string; cover_big?: string }
  contributors?: Array<{ name: string }>
}

// Discord gives a command three seconds to answer.
const TIMEOUT_MS = 2_000
const MAX_SUGGESTIONS = 10
const CHOICE_PREFIX = 'deezer:'
const MAX_DURATION_DIFFERENCE_SEC = 4

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

async function searchDeezer(
  query: string,
  limit: number,
  request: typeof fetch,
  signal = AbortSignal.timeout(TIMEOUT_MS),
): Promise<DeezerTrack[]> {
  const response = await request(
    `https://api.deezer.com/search?limit=${limit}&q=${encodeURIComponent(query)}`,
    { signal },
  )
  const body = await response.json() as { data?: DeezerTrack[]; error?: { message?: string } }
  if (body.error) throw new Error(body.error.message ?? 'Deezer returned an error')
  return body.data ?? []
}

function matches(track: Song, candidate: DeezerTrack): boolean {
  if (normalize(plainTitle(candidate.title)) !== normalize(plainTitle(track.title))) return false
  const names = track.artists.flatMap((artist) => [artist, ...artist.split(/, |; | & /)]).map(normalize)
  if (!names.includes(normalize(candidate.artist.name))) return false
  return track.durationSec === null
    || Math.abs(candidate.duration - track.durationSec) <= MAX_DURATION_DIFFERENCE_SEC
}

/** Fills in whatever the player didn't send. The card works without it, so any failure is ignored. */
export async function fillGaps<T extends Song>(track: T, request: typeof fetch = deezerRequest): Promise<T> {
  if (track.durationSec !== null && track.album && track.artworkUrl) return track
  try {
    const found = await searchDeezer(searchQuery(track), 10, request)
    const match = found.find((candidate) => matches(track, candidate))
    if (!match) return track
    return {
      ...track,
      durationSec: track.durationSec ?? match.duration,
      album: track.album ?? match.album.title,
      artworkUrl: track.artworkUrl ?? match.album.cover_big ?? null,
    }
  } catch (error) {
    console.warn(`Deezer lookup failed: ${(error as Error).message}`)
    return track
  }
}

/** Songs to offer while someone is still typing. */
export async function suggest(
  text: string,
  request: typeof fetch = deezerRequest,
): Promise<Array<{ name: string; value: string }>> {
  if (text.trim().length < 2) return []
  const choices = new Map<string, { name: string; value: string }>()
  for (const { id, title, artist, album } of await searchDeezer(text.trim(), 15, request)) {
    const full = [title, artist.name, album.title].join(' · ')
    const name = full.length > 100 ? `${full.slice(0, 99)}…` : full
    if (!choices.has(normalize(name))) choices.set(normalize(name), { name, value: CHOICE_PREFIX + id })
  }
  return [...choices.values()].slice(0, MAX_SUGGESTIONS)
}

/** Reads a picked suggestion, or takes the best result for plain text. */
export async function findSong(input: string, request: typeof fetch = deezerRequest): Promise<Song | null> {
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const picked = /^deezer:(\d{1,20})$/.exec(input)?.[1]
  const id = picked ?? (await searchDeezer(input, 1, request, signal))[0]?.id
  if (!id) return null
  // Search results only name the first artist, so the full entry is needed.
  const response = await request(`https://api.deezer.com/track/${id}`, { signal })
  const track = await response.json() as Partial<DeezerTrack>
  if (!track.title || !track.artist) return null
  const artists = track.contributors?.length ? track.contributors.map(({ name }) => name) : [track.artist.name]
  return {
    title: track.title,
    artists: [...new Set(artists)],
    album: track.album?.title ?? null,
    artworkUrl: track.album?.cover_big || null,
    durationSec: track.duration || null,
    spotifyTrackId: null,
  }
}
