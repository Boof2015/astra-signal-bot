import assert from 'node:assert/strict'
import test from 'node:test'
import { describe } from '../src/describe.js'
import { findSong, suggest } from '../src/lookup.js'
import { notFoundMessage, sharedMessage } from '../src/songMessage.js'

const result = (id: number, title: string, artist: string, album: string): object =>
  ({ id, title, duration: 235, artist: { name: artist }, album: { title: album, cover_big: 'https://x.test/cover.jpg' } })
const cmyk = result(7, 'CMYK', 'Moe Shop', 'U (:1.0)')

/** Stands in for Deezer and records what was asked. */
function deezer(search: object[], track: object = {}): { request: typeof fetch; urls: string[] } {
  const urls: string[] = []
  const request = (async (url: string) => {
    urls.push(url)
    return Response.json(url.includes('/track/') ? track : { data: search })
  }) as unknown as typeof fetch
  return { request, urls }
}

test('suggests each song once, within Discord limits', async () => {
  const long = result(8, 'x'.repeat(150), 'Someone', 'Album')
  const many = Array.from({ length: 20 }, (_, index) => result(100 + index, `Song ${index}`, 'A', 'B'))
  const choices = await suggest('cmyk', deezer([cmyk, { ...cmyk, id: 9 }, long, ...many]).request)
  assert.deepEqual(choices[0], { name: 'CMYK · Moe Shop · U (:1.0)', value: 'deezer:7' })
  assert.equal(choices.length, 10)
  assert.equal(choices.filter(({ name }) => name.startsWith('CMYK')).length, 1)
  assert.ok(choices.every(({ name }) => name.length <= 100))
})

test('does not search for almost nothing', async () => {
  const { request, urls } = deezer([cmyk])
  assert.deepEqual(await suggest(' a', request), [])
  assert.equal(urls.length, 0)
})

test('opens a picked suggestion directly, with every artist', async () => {
  const { request, urls } = deezer([], { ...cmyk, contributors: [{ name: 'Moe Shop' }, { name: 'zeroth' }, { name: 'Moe Shop' }] })
  assert.deepEqual(await findSong('deezer:7', request), {
    title: 'CMYK', artists: ['Moe Shop', 'zeroth'], album: 'U (:1.0)',
    artworkUrl: 'https://x.test/cover.jpg', durationSec: 235, spotifyTrackId: null,
  })
  assert.deepEqual(urls, ['https://api.deezer.com/track/7'])
})

test('plain text uses the best result', async () => {
  const { request, urls } = deezer([cmyk], cmyk)
  assert.deepEqual((await findSong('cmyk moe & shop', request))?.artists, ['Moe Shop'])
  assert.match(urls[0]!, /q=cmyk%20moe%20%26%20shop$/)
})

test('a miss is null, and a broken search is an error', async () => {
  assert.equal(await findSong('nothing', deezer([]).request), null)
  assert.equal(await findSong('deezer:1', deezer([], { error: { code: 800 } }).request), null)
  const limited = (async () => Response.json({ error: { message: 'Quota limit exceeded' } })) as unknown as typeof fetch
  await assert.rejects(findSong('cmyk', limited), /Quota/)
})

test('shared songs say who shared them and leave out player details', async () => {
  const song = (await findSong('deezer:7', deezer([], cmyk).request))!
  const text = JSON.stringify((await sharedMessage(song, 'mira', '#5c606b')).components[0]!.toJSON())
  assert.match(text, /-# mira shared\\n## CMYK\\nMoe Shop · U \(:1\.0\)\\n-# 3:55"/)
  assert.doesNotMatch(text, /listening/)
})

test('a miss privately offers searches for what was typed', () => {
  const missing = JSON.parse(JSON.stringify(notFoundMessage('some rare song', false)))
  assert.match(missing.content, /couldn't find \*\*some rare song\*\*/)
  assert.equal(missing.flags, 64)
  assert.equal(missing.components[0].components[0].url, 'https://open.spotify.com/search/some%20rare%20song')
  assert.match(notFoundMessage('x', true).content, /isn't answering/)
})

test('people whose music is hidden are told they can type it', () => {
  assert.match(describe(null, [], null), /`search` box of `\/song`/)
})
