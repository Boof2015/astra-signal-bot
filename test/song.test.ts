import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { decodeSignalImage, decodeSignalLink } from '@boof2015/astra-signal'
import type { GatewayActivity } from 'discord.js'
import { PNG } from 'pngjs'
import { mainLinks, moreLinks, plainTitle, searchQuery } from '../src/links.js'
import { fillGaps } from '../src/lookup.js'
import { isMoreButton, moreMessage, plain, songMessage } from '../src/songMessage.js'
import { renderStrip, signalFor } from '../src/strip.js'
import { findTrack, type Track } from '../src/track.js'

const GREY = '#5c606b'

function capture(name: string): Track {
  const { activities, capturedAt } = JSON.parse(readFileSync(`test/fixtures/${name}.json`, 'utf8')) as {
    activities: GatewayActivity[]
    capturedAt: number
  }
  return findTrack(activities, capturedAt)!
}

const spotify = capture('spotify-playing')
const paused = capture('astra-paused')
const long: Track = {
  ...paused, title: '長い曲名'.repeat(32), artists: ['とても長いアーティスト名'.repeat(8)], album: null, artworkUrl: null,
}

function buttons(message: Awaited<ReturnType<typeof songMessage>>): any[] {
  const card = message.components[0]!.toJSON()
  return (card.components.find((component) => component.type === 1) as any).components
}

test('strips scan in every supported color and for every size of Signal', () => {
  for (const track of [spotify, paused, long, { ...paused, title: 'X', artists: [] }]) {
    for (const color of [GREY, '#ff5a5f', '#b4b6bf', '#f4f4f6']) {
      const signal = signalFor(track)
      const png = PNG.sync.read(renderStrip(signal, color))
      const { payload } = decodeSignalImage({ width: png.width, height: png.height, data: new Uint8ClampedArray(png.data) })
      assert.deepEqual(payload, signal.payload)
    }
  }
})

test('drops extra artists from the Signal before shortening the title', () => {
  const title = 'A Fairly Long Song Title'
  const signal = signalFor({ ...spotify, title, artists: ['Moe Shop', 'Hatsune Miku', 'Some Other Long Name', 'Another One'] })
  assert.equal(signal.payload.title, title)
  assert.match(signal.payload.artist, /^Moe Shop/)
})

test('builds the card for a Spotify song with the exact track link', async () => {
  const message = await songMessage(spotify, 'mira', GREY)
  const card = message.components[0]!.toJSON()
  assert.deepEqual(card.components.map((component) => component.type), [9, 12, 1])
  const section = card.components[0] as any
  assert.equal(section.components[0].content, [
    '-# mira is listening to',
    '## CMYK',
    'Moe Shop, zeroth, Hatsune Miku, Aoide · U (:1.0)',
    '-# 0:24 of 3:55 · Spotify',
  ].join('\n'))
  assert.equal(section.accessory.media.url, spotify.artworkUrl)
  assert.deepEqual(buttons(message).map((button) => button.label), ['Spotify', 'Apple Music', 'YT Music', 'More'])
  assert.equal(buttons(message)[0].url, 'https://open.spotify.com/track/4uEOvleYfVKdpkJhi1RM1j')
})

test('says when a song is paused and searches Spotify without a track ID', async () => {
  const message = await songMessage(paused, 'mira', GREY)
  assert.match(JSON.stringify(message.components[0]!.toJSON()), /-# Paused · Astra/)
  assert.equal(buttons(message)[0].url, 'https://open.spotify.com/search/wrong%20type%20oniryuichi%2C%20Tanger')
})

test('still makes a valid card for very long names without a cover', async () => {
  const message = await songMessage(long, 'mira', GREY)
  assert.equal(message.components[0]!.toJSON().components[0]!.type, 10)
  for (const button of buttons(message)) {
    if (button.url) assert.ok(button.url.length <= 512)
    if (button.custom_id) assert.ok(button.custom_id.length <= 100)
  }
  assert.ok(moreLinks(searchQuery(long)).every(({ url }) => url.length <= 512))
})

test('More opens the other services and the Signal for that card', async () => {
  const [, , youtube, more] = buttons(await songMessage(spotify, 'mira', GREY))
  assert.ok(isMoreButton(more.custom_id))
  const reply = JSON.parse(JSON.stringify(moreMessage(more.custom_id, [youtube.url])))
  assert.equal(reply.components[0].components[0].url, 'https://tidal.com/search?q=CMYK%20Moe%20Shop')
  const signalUrl = new URL(reply.components[1].components[0].url)
  assert.equal(decodeSignalLink(signalUrl.hash.slice(1)).title, 'CMYK')
})

test('song details cannot add links, headings or mentions', () => {
  assert.equal(plain('[free](https://x.test)\n# big <@123>').includes('\n'), false)
  assert.match(plain('[free](https://x.test)'), /^\\\[/)
  assert.match(plain('<@123>'), /^\\</)
})

test('searches without credits and remaster notes', () => {
  assert.equal(plainTitle('luther (with sza)'), 'luther')
  assert.equal(plainTitle('Time - 2011 Remastered Version'), 'Time')
  assert.equal(plainTitle('Time (2011 Remastered Version)'), 'Time')
  assert.equal(plainTitle('Wrong Type (REMIX) (feat. Tanger & oniryuichi)'), 'Wrong Type (REMIX)')
  assert.equal(plainTitle('Remastered'), 'Remastered')
  assert.equal(mainLinks({ ...spotify, title: 'A (feat. B)' })[1]!.url, 'https://music.apple.com/us/search?term=A%20Moe%20Shop')
})

test('fills gaps only from an exact match', async () => {
  const deezer = (...data: object[]) => (async () => Response.json({ data })) as unknown as typeof fetch
  const remix = {
    title: 'Wrong Type (REMIX) (feat. Tanger & oniryuichi)', duration: 192,
    artist: { name: 'Huncho Miles' }, album: { title: 'Wrong Type (REMIX)' },
  }
  const original = { title: 'wrong type', duration: 192, artist: { name: 'oniryuichi' }, album: { title: 'Other', cover_big: 'https://x.test/a.jpg' } }
  assert.equal((await fillGaps(paused, deezer(remix))).durationSec, null)
  const filled = await fillGaps(paused, deezer(remix, original))
  assert.equal(filled.durationSec, 192)
  assert.equal(filled.album, 'YIPPEEEE')
  const failing = (async () => { throw new Error('offline') }) as unknown as typeof fetch
  assert.deepEqual(await fillGaps(paused, failing), paused)
  assert.equal(await fillGaps(spotify, failing), spotify)
})
