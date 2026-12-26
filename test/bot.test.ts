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

test('tracks presences for the test server only and forgets them when they end', () => {
  const gateway = new EventEmitter()
  const store = new PresenceStore(gateway, 'home')
  gateway.emit('GUILD_CREATE', { id: 'home', presences: [{ user: { id: USER }, activities: [listening] }] })
  assert.equal(store.get(USER).length, 1)
  gateway.emit('PRESENCE_UPDATE', { guild_id: 'elsewhere', user: { id: 'other' }, activities: [listening] })
  assert.equal(store.get('other').length, 0)
  gateway.emit('PRESENCE_UPDATE', { guild_id: 'home', user: { id: USER }, activities: [] })
  assert.equal(store.get(USER).length, 0)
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
  } finally {
    await rm(directory, { recursive: true })
  }
})

test('explains what is wrong when no song can be read', () => {
  assert.match(describe(null, [custom], null), /isn't showing me anything/)
  assert.match(describe(null, [listening], 'x.json'), /can see \*\*Foo\*\*/)
})

test('rejects an incomplete setup', () => {
  assert.throws(() => loadConfig({}), /DISCORD_TOKEN/)
  assert.throws(() => loadConfig({ DISCORD_TOKEN: 'x', DISCORD_GUILD_ID: 'my server' }), /DISCORD_GUILD_ID/)
  const valid = { DISCORD_TOKEN: 'x', DISCORD_GUILD_ID: USER }
  assert.deepEqual(loadConfig(valid), { token: 'x', guildId: USER, stripColor: '#5c606b' })
  assert.equal(loadConfig({ ...valid, STRIP_COLOR: '#ff5a5f' }).stripColor, '#ff5a5f')
  assert.equal(loadConfig({ ...valid, STRIP_COLOR: 'ff5a5f' }).stripColor, '#ff5a5f')
  assert.throws(() => loadConfig({ ...valid, STRIP_COLOR: 'red' }), /must look like/)
  assert.throws(() => loadConfig({ ...valid, STRIP_COLOR: '#202225' }), /too dark/)
})

test('the example settings keep their color when read from a file', async () => {
  const example = parseEnv(await readFile('.env.example', 'utf8'))
  assert.equal(example.STRIP_COLOR, '#5c606b')
})
