import { plainTitle, searchQuery } from './links.js'
import type { Track } from './track.js'

interface DeezerTrack {
  title: string
  duration: number
  artist: { name: string }
  album: { title: string; cover_big?: string }
}

const TIMEOUT_MS = 2_500
const MAX_DURATION_DIFFERENCE_SEC = 4

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

function matches(track: Track, candidate: DeezerTrack): boolean {
  if (normalize(plainTitle(candidate.title)) !== normalize(plainTitle(track.title))) return false
  const names = track.artists.flatMap((artist) => [artist, ...artist.split(/, |; | & /)]).map(normalize)
  if (!names.includes(normalize(candidate.artist.name))) return false
  return track.durationSec === null
    || Math.abs(candidate.duration - track.durationSec) <= MAX_DURATION_DIFFERENCE_SEC
}

/** Fills in whatever the player didn't send. The card works without it, so any failure is ignored. */
export async function fillGaps(track: Track, request: typeof fetch = fetch): Promise<Track> {
  if (track.durationSec !== null && track.album && track.artworkUrl) return track
  try {
    const response = await request(
      `https://api.deezer.com/search?limit=10&q=${encodeURIComponent(searchQuery(track))}`,
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    )
    const { data } = await response.json() as { data?: DeezerTrack[] }
    const match = data?.find((candidate) => matches(track, candidate))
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
