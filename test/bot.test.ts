import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parseEnv } from 'node:util'
import type { GatewayActivity } from 'discord.js'
import { saveCapture } from '../src/capture.js'
import { loadConfig } from '../src/config.js'
import { describe } from '../src/describe.js'
import { PresenceStore } from '../src/presenceStore.js'

const USER = '123456789012345678'
const listening = { name: 'Foo', type: 2, party: { id: `spotify:${USER}` }, session_id: 'secret' } as unknown as GatewayActivity
const custom = { name: 'Custom Status', type: 4, state: 'private thoughts' } as GatewayActivity

function fakeGateway(): { gateway: EventEmitter; store: PresenceStore; wait: (ms: number) => void } {
  let now = 1_000
  const gateway = new EventEmitter()
  return { gateway, store: new PresenceStore(gateway, () => now), wait: (ms) => { now += ms } }
}
const update = (guild_id: string, ...activities: GatewayActivity[]): object => ({ guild_id, user: { id: USER }, activities })
const other = { name: 'Bar', type: 2 } as GatewayActivity

test('only shows a member to the servers they are in', () => {
  const { gateway, store } = fakeGateway()
  gateway.emit('GUILD_CREATE', { id: 'one', presences: [{ user: { id: USER }, activities: [listening] }] })
  gateway.emit('GUILD_CREATE', { id: 'two', presences: [] })
  assert.deepEqual(store.inGuild('one', USER), [listening])
  assert.deepEqual(store.inGuild('two', USER), [])
  assert.deepEqual(store.inGuild('unknown', USER), [])
  assert.deepEqual(store.anywhere(USER), [listening])
})

test('people get their own latest music from any shared server', () => {
  const { gateway, store, wait } = fakeGateway()
  gateway.emit('PRESENCE_UPDATE', update('one', listening))
  wait(1_000)
  gateway.emit('PRESENCE_UPDATE', update('two', other))
  assert.deepEqual(store.anywhere(USER), [other])
  gateway.emit('PRESENCE_UPDATE', update('two'))
  assert.deepEqual(store.anywhere(USER), [listening])
})

test('forgets people when the bot leaves, reconnects or has not heard for a long time', () => {
  const { gateway, store, wait } = fakeGateway()
  gateway.emit('PRESENCE_UPDATE', update('one', listening))
  gateway.emit('GUILD_DELETE', { id: 'one', unavailable: true })
  assert.equal(store.anywhere(USER).length, 1)
  gateway.emit('GUILD_DELETE', { id: 'one' })
  assert.equal(store.anywhere(USER).length, 0)
  gateway.emit('PRESENCE_UPDATE', update('one', listening))
  gateway.emit('GUILD_CREATE', { id: 'one', presences: [] })
  assert.equal(store.anywhere(USER).length, 0)
  gateway.emit('PRESENCE_UPDATE', update('one', listening))
  wait(13 * 60 * 60_000)
  assert.equal(store.anywhere(USER).length, 0)
  assert.equal(store.inGuild('one', USER).length, 0)
})

test('captures leave out the user, session and custom status', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'signal-bot-'))
  try {
    const name = await saveCapture(directory, [listening, custom], null, USER)
    assert.match(name!, /-unrecognized\.json$/)
    const text = await readFile(join(directory, name!), 'utf8')
    assert.doesNotMatch(text, new RegExp(`${USER}|secret|private thoughts`))
    assert.match(text, /"name": "Foo"/)
    assert.equal(await saveCapture(directory, [custom], null, USER), null)
    const track = {
      title: 'x', artists: [], album: null, artworkUrl: null, durationSec: null, spotifyTrackId: null,
      player: '../QQ音乐 re:AMP', state: 'playing' as const, positionSec: null,
    }
    assert.match((await saveCapture(directory, [listening], track, USER))!, /Z--qq-re-amp-playing\.json$/)
  } finally {
    await rm(directory, { recursive: true })
  }
})

test('explains what is wrong when no song can be read', () => {
  assert.match(describe(null, [custom], null), /isn't showing me anything/)
  assert.match(describe(null, [listening], 'x.json'), /can see \*\*Foo\*\*/)
  assert.match(describe(null, [], null, false), /only shows me that if you're also in a server/)
})

test('rejects an incomplete setup', () => {
  assert.throws(() => loadConfig({}), /DISCORD_TOKEN/)
  assert.throws(() => loadConfig({ DISCORD_TOKEN: 'x', DISCORD_GUILD_ID: 'my server' }), /DISCORD_GUILD_ID/)
  assert.equal(loadConfig({ DISCORD_TOKEN: 'x', DISCORD_GUILD_ID: '' }).homeGuildId, null)
  const valid = { DISCORD_TOKEN: 'x', DISCORD_GUILD_ID: USER }
  assert.deepEqual(loadConfig(valid), { token: 'x', homeGuildId: USER, stripColor: '#5c606b' })
  assert.equal(loadConfig({ ...valid, STRIP_COLOR: '#ff5a5f' }).stripColor, '#ff5a5f')
  assert.equal(loadConfig({ ...valid, STRIP_COLOR: 'ff5a5f' }).stripColor, '#ff5a5f')
  assert.throws(() => loadConfig({ ...valid, STRIP_COLOR: 'red' }), /must look like/)
  assert.throws(() => loadConfig({ ...valid, STRIP_COLOR: '#202225' }), /too dark/)
})

test('the example settings keep their color when read from a file', async () => {
  const example = parseEnv(await readFile('.env.example', 'utf8'))
  assert.equal(example.STRIP_COLOR, '#5c606b')
})
