import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { describeOther } from '../src/describe.js'
import { OptOuts } from '../src/optOuts.js'
import { songMessage } from '../src/songMessage.js'
import type { Track } from '../src/track.js'

async function inFolder(run: (path: string, folder: string) => Promise<void>): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), 'signal-bot-'))
  try {
    await run(join(folder, 'data', 'opted-out.json'), folder)
  } finally {
    await rm(folder, { recursive: true })
  }
}

test('opting out survives a restart and can be undone', () => inFolder(async (path, folder) => {
  const optOuts = await OptOuts.open(path)
  assert.equal(optOuts.has('1'), false)
  await optOuts.set('1', true)
  assert.equal(optOuts.has('1'), true)
  assert.equal((await OptOuts.open(path)).has('1'), true)
  await optOuts.set('1', false)
  assert.equal((await OptOuts.open(path)).has('1'), false)
  assert.deepEqual(await readdir(join(folder, 'data')), ['opted-out.json'])
}))

test('people changing it at the same moment do not overwrite each other', () => inFolder(async (path) => {
  const optOuts = await OptOuts.open(path)
  const users = Array.from({ length: 25 }, (_, index) => String(index))
  await Promise.all(users.map((user) => optOuts.set(user, true)))
  assert.deepEqual(JSON.parse(await readFile(path, 'utf8')), users)
}))

test('a damaged file stops the bot instead of opting everyone back in', () => inFolder(async (_, folder) => {
  for (const [index, text] of ['', '{"a":1}', '[1]', '["1"'].entries()) {
    const path = join(folder, `${index}.json`)
    await writeFile(path, text)
    await assert.rejects(OptOuts.open(path), /damaged/)
  }
}))

test('a failed save is reported and does not claim to have worked', () => inFolder(async (_, folder) => {
  await writeFile(join(folder, 'file'), '')
  const optOuts = await OptOuts.open(join(folder, 'missing', 'opted-out.json'))
  const blocked = await OptOuts.open(join(folder, 'missing.json'))
  await rm(folder, { recursive: true })
  await writeFile(folder, '')
  await assert.rejects(optOuts.set('1', true))
  await assert.rejects(blocked.set('1', true))
  assert.equal(optOuts.has('1'), false)
}))

test('the card names the listener and whoever shared it', async () => {
  const track: Track = {
    title: 'CMYK', artists: ['Moe Shop'], album: null, artworkUrl: null, durationSec: 235, spotifyTrackId: null,
    player: 'Spotify', state: 'playing', positionSec: 10,
  }
  const text = async (sharedBy?: string): Promise<string> =>
    JSON.stringify((await songMessage(track, 'theo', '#5c606b', sharedBy)).components[0]!.toJSON())
  assert.match(await text('mira'), /-# theo is listening to · shared by mira\\n/)
  assert.match(await text(), /-# theo is listening to\\n/)
})

test('reveals nothing else about someone who cannot be shared', () => {
  assert.equal(describeOther('theo', true), '**theo** has turned off sharing by other people.')
  assert.match(describeOther('theo', false), /isn't showing me any music I can read for \*\*theo\*\*/)
})
