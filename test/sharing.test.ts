import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { describeOther } from '../src/describe.js'
import { PresenceStore } from '../src/presenceStore.js'
import { activitiesToCapture, activitiesToShare } from '../src/shareRules.js'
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
  const text = async (sharedBy?: { name: string; botIsHere: boolean }): Promise<string> =>
    JSON.stringify((await songMessage(track, 'theo', '#5c606b', sharedBy)).components[0]!.toJSON())
  assert.match(await text({ name: 'mira', botIsHere: true }), /-# theo is listening to · shared by mira\\n/)
  assert.match(await text(), /-# theo is listening to\\n/)
  // Only the person who didn't post it themselves needs the way out.
  assert.match(await text({ name: 'mira', botIsHere: true }), /-# Don't want this\? Use `\/sharing`"/)
  assert.match(await text({ name: 'mira', botIsHere: false }), /-# Don't want this\? Use `\/sharing` in a server with this bot"/)
  assert.doesNotMatch(await text(), /sharing/)
})

test('reveals nothing else about someone who cannot be shared', () => {
  assert.equal(describeOther('theo', 'opted out'), '**theo** has turned off sharing by other people.')
  assert.match(describeOther('theo', 'no music'), /isn't showing me any music I can read for \*\*theo\*\*/)
  assert.match(describeOther('theo', 'not a member'), /doesn't seem to be in this server/)
  assert.match(describeOther('theo', 'nothing to capture'), /anything \*\*theo\*\* is playing in this server/)
})

test("shares someone else's music only in a server they are in", () => {
  const gateway = new EventEmitter()
  const store = new PresenceStore(gateway)
  const playing = [{ name: 'Spotify', type: 2 }]
  gateway.emit('PRESENCE_UPDATE', { guild_id: 'astra', user: { id: 'theo' }, activities: playing })
  gateway.emit('GUILD_CREATE', { id: 'hidden', presences: [] })
  const share = (guildId: string | null, botIsHere: boolean, personIsHere: boolean): unknown =>
    activitiesToShare(store, { guildId, botIsHere, personIsHere }, 'theo')

  assert.deepEqual(share('astra', true, true), playing)
  assert.deepEqual(share('elsewhere', false, true), playing)
  assert.equal(share('elsewhere', false, false), 'not a member')
  assert.equal(share(null, false, false), 'not a server')
  // The bot is here and Discord shows nothing, so activity from another server must not leak in.
  assert.deepEqual(share('hidden', true, true), [])
})

test('captures someone else only as this server sees them, and never after they opted out', () => {
  const gateway = new EventEmitter()
  const store = new PresenceStore(gateway)
  const playing = [{ name: 'Some new player', type: 2 }]
  gateway.emit('PRESENCE_UPDATE', { guild_id: 'home', user: { id: 'theo' }, activities: playing })
  const nobody = new Set<string>()
  assert.deepEqual(activitiesToCapture(store, nobody, 'home', 'theo'), playing)
  assert.deepEqual(activitiesToCapture(store, nobody, 'elsewhere', 'theo'), [])
  assert.equal(activitiesToCapture(store, new Set(['theo']), 'home', 'theo'), 'opted out')
})
