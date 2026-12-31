// Refreshes assets/music-presence-players.json: npm run update-players
import { writeFile } from 'node:fs/promises'

const SOURCE = 'https://live.musicpresence.app/v4/players.min.json'

const response = await fetch(SOURCE, { signal: AbortSignal.timeout(20_000) })
if (!response.ok) throw new Error(`${SOURCE} answered ${response.status}`)
const { players } = await response.json()

const names = players
  // Leaves out players that are only for podcasts or audiobooks. Video players can play music too.
  .filter(({ content }) => !content || content.includes('audio_music') || content.includes('video'))
  .map(({ name, extra }) => [extra?.discord_application_id, name])
  .filter(([id, name]) => /^\d{17,20}$/.test(id) && typeof name === 'string')
  .sort(([left], [right]) => (left < right ? -1 : 1))
if (names.length < 100) throw new Error(`Only found ${names.length} players, so the format has probably changed.`)

await writeFile(
  new URL('../assets/music-presence-players.json', import.meta.url),
  `${JSON.stringify({
    source: SOURCE,
    license: 'MIT, Copyright (c) 2024 Jonas van den Berg and contributors. See music-presence-players.LICENSE.txt',
    players: Object.fromEntries(names),
  }, null, 2)}\n`,
)
console.info(`Saved ${names.length} players.`)
