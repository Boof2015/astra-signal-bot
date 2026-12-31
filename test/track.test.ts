import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { GatewayActivity } from 'discord.js'
import { findTrack } from '../src/track.js'

const NOW = 1_800_000_000_000
const activity = (fields: object): GatewayActivity => fields as GatewayActivity

// Edge cases the real captures below don't cover, built from Astra's own source.
const astra = (fields: object = {}): GatewayActivity => activity({
  name: 'Astra',
  type: 2,
  application_id: '1471059486100815915',
  created_at: NOW - 5_000,
  details: 'Archangel',
  state: 'Burial',
  timestamps: { start: NOW - 102_000, end: NOW + 136_000 },
  assets: { large_image: 'mp:external/x', large_text: 'FLAC • 16-bit • 44.1kHz' },
  ...fields,
})

const spotify = (fields: object = {}): GatewayActivity => activity({
  id: 'spotify:1',
  name: 'Spotify',
  type: 2,
  created_at: NOW - 5_000,
  sync_id: '4cOdK2wGLETKBW3PvgPWqT',
  details: 'luther (with sza)',
  state: 'Kendrick Lamar; SZA',
  timestamps: { start: NOW - 60_000, end: NOW + 118_000 },
  assets: { large_image: 'spotify:ab67', large_text: 'GNX' },
  ...fields,
})

test('reads a playing Astra track and ignores the audio quality line', () => {
  assert.deepEqual(findTrack([astra()], NOW), {
    player: 'Astra', state: 'playing', title: 'Archangel', artists: ['Burial'], album: null,
    artworkUrl: 'https://media.discordapp.net/external/x',
    positionSec: 102, durationSec: 238, spotifyTrackId: null,
  })
})

test('uses the Astra album when the person chose to show it', () => {
  assert.equal(findTrack([astra({ assets: { large_text: 'Untrue' } })], NOW)?.album, 'Untrue')
})

test('unwraps paused and loading Astra tracks', () => {
  const paused = findTrack([astra({ state: 'Paused • Burial', timestamps: undefined })], NOW)
  assert.equal(paused?.state, 'paused')
  assert.deepEqual(paused?.artists, ['Burial'])
  assert.equal(paused?.positionSec, null)
  assert.equal(findTrack([astra({ state: 'Loading • Burial', timestamps: undefined })], NOW)?.state, 'loading')
  assert.deepEqual(findTrack([astra({ state: 'Paused', timestamps: undefined })], NOW)?.artists, [])
})

test('leaves an artist called Paused alone while their song plays', () => {
  const track = findTrack([astra({ state: 'Paused' })], NOW)
  assert.equal(track?.state, 'playing')
  assert.deepEqual(track?.artists, ['Paused'])
})

test('removes the padding Astra adds to one-character titles', () => {
  assert.equal(findTrack([astra({ details: 'X\u200B' })], NOW)?.title, 'X')
})

test('reads Spotify with separate artists and the exact track ID', () => {
  assert.deepEqual(findTrack([spotify()], NOW), {
    player: 'Spotify', state: 'playing', title: 'luther (with sza)', artists: ['Kendrick Lamar', 'SZA'],
    album: 'GNX', artworkUrl: 'https://i.scdn.co/image/ab67', positionSec: 60, durationSec: 178, spotifyTrackId: '4cOdK2wGLETKBW3PvgPWqT',
  })
})

test('prefers what is playing, then the newest activity', () => {
  const pausedAstra = astra({ state: 'Paused • Burial', timestamps: undefined, created_at: NOW })
  assert.equal(findTrack([pausedAstra, spotify()], NOW)?.player, 'Spotify')
  assert.equal(findTrack([spotify(), astra({ created_at: NOW })], NOW)?.player, 'Astra')
})

test('ignores activities it does not recognize', () => {
  assert.equal(findTrack([activity({ name: 'Spotify', type: 0, details: 'Not music' })], NOW), null)
  assert.equal(findTrack([], NOW), null)
})

test('finds the Astra album in its cover link', () => {
  const album = (large_url: string, state = 'Burial'): string | null | undefined =>
    findTrack([astra({ state, assets: { large_text: 'FLAC', large_url } })], NOW)?.album
  assert.equal(album('https://music.youtube.com/search?q=Untrue%20Burial'), 'Untrue')
  assert.equal(album('https://music.youtube.com/search?q=Igor%20Tyler%2C%20The%20Creator', 'Tyler, The Creator'), 'Igor')
  assert.equal(album('https://www.last.fm/music/Dzeko%20%26%20Torres/Air%20EP'), 'Air EP')
  assert.equal(album('https://music.youtube.com/search?q=Some%20Mix%20Various%20Artists'), null)
  assert.equal(album('not a link'), null)
})

test("does not mistake a player's logo for cover art", () => {
  const large_image = 'mp:external/abc/https/cdn.discordapp.com/app-icons/1471059486100815915/icon.png'
  assert.equal(findTrack([astra({ assets: { large_image } })], NOW)?.artworkUrl, null)
})

// Edge cases the real capture below doesn't cover, built from Music Presence's documentation.
const musicPresence = (fields: object = {}): GatewayActivity => activity({
  name: 'TIDAL',
  type: 2,
  application_id: '1246943204411179120',
  created_at: NOW - 5_000,
  details: 'Archangel',
  state: 'Burial',
  timestamps: { start: NOW - 102_000, end: NOW + 136_000 },
  assets: { large_image: 'mp:external/x', large_text: 'Untrue' },
  ...fields,
})

test('reads any player Music Presence knows', () => {
  assert.deepEqual(findTrack([musicPresence()], NOW), {
    player: 'TIDAL', state: 'playing', title: 'Archangel', artists: ['Burial'], album: 'Untrue',
    artworkUrl: 'https://media.discordapp.net/external/x',
    positionSec: 102, durationSec: 238, spotifyTrackId: null,
  })
  const player = (application_id: string): string | undefined =>
    findTrack([musicPresence({ application_id })], NOW)?.player
  assert.equal(player('1247651846936596540'), 'Spotify')
  assert.equal(player('1478330755825275021'), 'Astra')
  assert.equal(player('1205619376275980288'), 'Music Presence')
  assert.equal(player('1292142821482172506'), undefined, 'podcasts are not songs')
  assert.equal(player('123456789012345678'), undefined)
})

test('recognizes Music Presence behind custom text by its images', () => {
  const images = (large_image: string, small_image?: string, application_id = '123456789012345678'): string | undefined =>
    findTrack([musicPresence({ application_id, assets: { large_image, small_image } })], NOW)?.player
  assert.equal(images('mp:external/a/https/proxy.musicpresence.io/v0/b'), 'Music Presence')
  assert.equal(images('mp:external/x', 'mp:external/a/%3F0/https/live.musicpresence.app/v3/static/playing.128.png'), 'Music Presence')
  assert.equal(images('mp:external/x', 'mp:external/a/https/example.com/icon.png'), undefined)
  assert.equal(images('mp:external/a/https/proxy.musicpresence.io/v0/b', undefined, '1292142821482172506'), undefined, 'podcasts are not songs')
})

test('reads paused Music Presence songs from the paused icon', () => {
  const small_image = 'mp:external/a/%3F0/https/live.musicpresence.app/v3/static/paused.128.png'
  const paused = findTrack([musicPresence({ assets: { large_image: 'mp:external/x', small_image } })], NOW)
  assert.deepEqual([paused?.state, paused?.positionSec], ['paused', null])
  assert.equal(findTrack([musicPresence({ created_at: NOW, assets: { small_image } }), spotify()], NOW)?.title, 'luther (with sza)')
})

test('handles the Music Presence settings that can be told apart', () => {
  assert.deepEqual(findTrack([musicPresence({ state: 'by Burial' })], NOW)?.artists, ['Burial'])
  assert.deepEqual(findTrack([musicPresence({ state: undefined })], NOW)?.artists, [])
  assert.equal(findTrack([musicPresence({ details: undefined })], NOW), null)
  assert.equal(findTrack([musicPresence({ type: 3 })], NOW), null)
  // This could be how long it has been paused, so no time is claimed.
  const noEnd = findTrack([musicPresence({ timestamps: { start: NOW - 9_000 } })], NOW)
  assert.deepEqual([noEnd?.positionSec, noEnd?.durationSec], [null, null])
  const large_image = 'mp:external/abc/https/live.musicpresence.app/v4/icons/tidal.png'
  assert.equal(findTrack([musicPresence({ assets: { large_image } })], NOW)?.artworkUrl, null)
})

// Real presences recorded with /song.
function capture(name: string): ReturnType<typeof findTrack> {
  const { activities, capturedAt } = JSON.parse(readFileSync(`test/fixtures/${name}.json`, 'utf8')) as {
    activities: GatewayActivity[]
    capturedAt: number
  }
  return findTrack(activities, capturedAt)
}

const WRONG_TYPE = {
  player: 'Astra', title: 'wrong type', artists: ['oniryuichi, Tanger'], album: 'YIPPEEEE',
  artworkUrl: 'https://media.discordapp.net/external/nVBT4ekwjOM1sve66Ui45n4KoF-o83SK4I-O5nPkWuY/https/coverartarchive.org/release/c1f4a211-3a7e-4b0b-988c-b8779c9aa670/45885637296-500.jpg',
  spotifyTrackId: null,
}
const CMYK = {
  player: 'Spotify', state: 'playing', title: 'CMYK', artists: ['Moe Shop', 'zeroth', 'Hatsune Miku', 'Aoide'],
  album: 'U (:1.0)', artworkUrl: 'https://i.scdn.co/image/ab67616d0000b273aae1b4952eda812069f1b80c',
  durationSec: 235, spotifyTrackId: '4uEOvleYfVKdpkJhi1RM1j',
}

test('reads the real captures', () => {
  assert.deepEqual(capture('astra-playing'), { ...WRONG_TYPE, state: 'playing', positionSec: 6, durationSec: 192 })
  assert.deepEqual(capture('astra-paused'), { ...WRONG_TYPE, state: 'paused', positionSec: null, durationSec: null })
  assert.deepEqual(capture('spotify-playing'), { ...CMYK, positionSec: 24 })
  assert.deepEqual(capture('spotify-playing-astra-paused'), { ...CMYK, positionSec: 84 })
  assert.deepEqual(capture('music-presence-playing'), {
    player: 'Music Presence', state: 'playing', title: 'несутся часы счастливые (feat. lyolya)', artists: ['Rauf'], album: null,
    artworkUrl: 'https://media.discordapp.net/external/SIGNATURE/https/proxy.musicpresence.io/v0/COVER',
    positionSec: 214, durationSec: 216, spotifyTrackId: null,
  })
})
