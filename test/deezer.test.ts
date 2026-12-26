import assert from 'node:assert/strict'
import test from 'node:test'
import { cached, isDeezerCover } from '../src/deezer.js'
import { sharedMessage } from '../src/songMessage.js'
import type { Song } from '../src/track.js'

const COVER = 'https://cdn-images.dzcdn.net/images/cover/abc/500x500.jpg'
const song: Song = {
  title: 'CMYK', artists: ['Moe Shop'], album: 'U (:1.0)', artworkUrl: COVER, durationSec: 235, spotifyTrackId: null,
}
const image = (type: string): typeof fetch =>
  (async () => new Response('jpeg', { headers: { 'content-type': type } })) as unknown as typeof fetch
const never = (async () => { throw new Error('should not be fetched') }) as unknown as typeof fetch

async function card(cover: Song, request: typeof fetch): Promise<{ json: string; files: (string | null)[] }> {
  const message = await sharedMessage(cover, 'mira', '#5c606b', request)
  return { json: JSON.stringify(message.components[0]!.toJSON()), files: message.files.map(({ name }) => name) }
}

test('sends Deezer covers along with the card', async () => {
  const { json, files } = await card(song, image('image/jpeg'))
  assert.match(json, /attachment:\/\/cover\.jpg/)
  assert.deepEqual(files, ['signal.png', 'cover.jpg'])
})

test('leaves the cover out when it cannot be downloaded', async () => {
  for (const request of [never, image('text/html')]) {
    const { json, files } = await card(song, request)
    assert.doesNotMatch(json, /cover\.jpg|dzcdn/)
    assert.deepEqual(files, ['signal.png'])
  }
})

test('never downloads covers from anywhere else', async () => {
  const spotify = 'https://i.scdn.co/image/ab67'
  assert.match((await card({ ...song, artworkUrl: spotify }, never)).json, new RegExp(spotify))
  assert.equal(isDeezerCover('https://cdn-images.dzcdn.net.evil.test/a.jpg'), false)
  assert.equal(isDeezerCover('not a url'), false)
})

test('remembers answers but not errors', async () => {
  let calls = 0
  let body = '{"error":{"message":"Quota limit exceeded"}}'
  const request = cached((async () => { calls++; return new Response(body) }) as unknown as typeof fetch)
  await request('https://x.test/?q=a')
  body = '{"data":[]}'
  await request('https://x.test/?q=a')
  assert.equal(await (await request('https://x.test/?q=a')).text(), body)
  assert.equal(calls, 2)
  await request('https://x.test/?q=b')
  assert.equal(calls, 3)
})
