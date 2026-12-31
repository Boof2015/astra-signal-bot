// Refreshes assets/music-presence-players.json: npm run update-players
import { writeFile } from 'node:fs/promises'

const SOURCE = 'https://live.musicpresence.app/v4/players.min.json'

const response = await fetch(SOURCE, { signal: AbortSignal.timeout(20_000) })
if (!response.ok) throw new Error(`${SOURCE} answered ${response.status}`)
const { players } = await response.json()

// Used when someone shows "Listening to Music" and the like instead of the player's name.
// github.com/music-presence/media-players: src/extra/discord/content_types.yaml
const UNNAMED = ['1205619376275980288', '1385945536808615976', '1385945728257359952'].map((id) => [id, 'Music Presence'])
// The same for podcasts, audiobooks and videos.
const NOT_MUSIC = ['1292142821482172506', '1385945409775730768', '1385938731617484881']

const known = players
  .map(({ name, content, extra }) => ({
    id: extra?.discord_application_id,
    name,
    // Video players can play music too.
    music: !content || content.includes('audio_music') || content.includes('video'),
  }))
  .filter(({ id, name }) => /^\d{17,20}$/.test(id) && typeof name === 'string')
  .sort((left, right) => (left.id < right.id ? -1 : 1))
const names = known.filter(({ music }) => music).map(({ id, name }) => [id, name])
if (names.length < 100) throw new Error(`Only found ${names.length} players, so the format has probably changed.`)

await writeFile(
  new URL('../assets/music-presence-players.json', import.meta.url),
  `${JSON.stringify({
    source: SOURCE,
    license: 'MIT, Copyright (c) 2024 Jonas van den Berg and contributors. See music-presence-players.LICENSE.txt',
    players: Object.fromEntries([...UNNAMED, ...names]),
    notMusic: [...NOT_MUSIC, ...known.filter(({ music }) => !music).map(({ id }) => id)],
  }, null, 2)}\n`,
)
console.info(`Saved ${names.length} players.`)
