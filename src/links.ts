import type { Song } from './track.js'

export interface ServiceLink {
  label: string
  url: string
}

// Discord rejects link buttons with longer URLs.
const MAX_URL_LENGTH = 512

/** Removes credits and remaster notes, which other services word differently or leave out. */
export function plainTitle(title: string): string {
  const plain = title
    .replace(/\s*[([](?:feat\.?|ft\.?|with)\s[^)\]]*[)\]]/gi, '')
    .replace(/\s*[([][^)\]]*\bremaster(?:ed)?\b[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+[^-]*\bremaster(?:ed)?\b.*$/i, '')
    .trim()
  return plain || title
}

export function searchQuery(song: Song): string {
  return [plainTitle(song.title), song.artists[0]].filter(Boolean).join(' ')
}

function search(base: string, query: string): string {
  const characters = [...query]
  let url = base + encodeURIComponent(query)
  while (url.length > MAX_URL_LENGTH) {
    characters.pop()
    url = base + encodeURIComponent(characters.join('').trim())
  }
  return url
}

export function mainLinks(song: Song): ServiceLink[] {
  const query = searchQuery(song)
  return [
    {
      label: 'Spotify',
      url: song.spotifyTrackId
        ? `https://open.spotify.com/track/${song.spotifyTrackId}`
        : search('https://open.spotify.com/search/', query),
    },
    { label: 'Apple Music', url: search('https://music.apple.com/us/search?term=', query) },
    { label: 'YT Music', url: search('https://music.youtube.com/search?q=', query) },
  ]
}

export function moreLinks(query: string): ServiceLink[] {
  return [
    { label: 'TIDAL', url: search('https://tidal.com/search?q=', query) },
    { label: 'Deezer', url: search('https://www.deezer.com/search/', query) },
    { label: 'SoundCloud', url: search('https://soundcloud.com/search/sounds?q=', query) },
    { label: 'Bandcamp', url: search('https://bandcamp.com/search?q=', query) },
    { label: 'Last.fm', url: search('https://www.last.fm/search?q=', query) },
  ]
}
