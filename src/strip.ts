import { readFileSync } from 'node:fs'
import { encodeSignal, rasterizeSignal, type SignalLayout } from '@boof2015/astra-signal'
import { PNG } from 'pngjs'
import type { Track } from './track.js'

// Sizes are in Signal modules. The canvas fits the largest Signal, so every strip is the same shape.
const SCALE = 6
const WIDTH = 280
const HEIGHT = 48
const LOGO_X = 8
const SIGNAL_X = 45

// Scanners only read dark ink on a lighter background, never the reverse.
const INK = [11, 11, 18] as const
const logo = PNG.sync.read(readFileSync(new URL('../../assets/astra-logo.png', import.meta.url)))

function rgb(color: string): [number, number, number] {
  return [1, 3, 5].map((index) => Number.parseInt(color.slice(index, index + 2), 16)) as [number, number, number]
}

function luminance(color: readonly number[]): number {
  const [red, green, blue] = color.map((value) => {
    const channel = value / 255
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
}

export function contrastWithInk(color: string): number {
  return (luminance(rgb(color)) + 0.05) / (luminance(INK) + 0.05)
}

/** Drops the last artists before letting the encoder shorten a title that would otherwise fit. */
export function signalFor(track: Track): SignalLayout {
  const durationSec = track.durationSec ?? 0
  for (let count = track.artists.length; count > 0; count--) {
    const artist = track.artists.slice(0, count).join(', ')
    const layout = encodeSignal({ artist, title: track.title, durationSec })
    if (layout.payload.artist === artist && layout.payload.title === track.title) return layout
  }
  return encodeSignal({ artist: track.artists[0] ?? '', title: track.title, durationSec })
}

export function renderStrip(layout: SignalLayout, color: string): Buffer {
  const background = rgb(color)
  const strip = new PNG({ width: WIDTH * SCALE, height: HEIGHT * SCALE })
  for (let index = 0; index < strip.data.length; index += 4) strip.data.set([...background, 255], index)

  const signal = rasterizeSignal(layout, { scale: SCALE, foreground: INK, background })
  const signalTop = ((HEIGHT - layout.heightModules) / 2) * SCALE
  for (let row = 0; row < signal.height; row++) {
    const from = row * signal.width * 4
    strip.data.set(
      signal.data.subarray(from, from + signal.width * 4),
      ((signalTop + row) * strip.width + SIGNAL_X * SCALE) * 4,
    )
  }

  const logoTop = (strip.height - logo.height) / 2
  for (let y = 0; y < logo.height; y++) {
    for (let x = 0; x < logo.width; x++) {
      const alpha = logo.data[(y * logo.width + x) * 4 + 3]! / 255
      const target = ((logoTop + y) * strip.width + LOGO_X * SCALE + x) * 4
      for (let channel = 0; channel < 3; channel++) {
        strip.data[target + channel] = Math.round(INK[channel]! * alpha + background[channel]! * (1 - alpha))
      }
    }
  }
  return PNG.sync.write(strip)
}
