import { contrastWithInk } from './strip.js'

export interface BotConfig {
  token: string
  /** The server that gets /capture. Everything else works everywhere. */
  homeGuildId: string | null
  stripColor: string
}

const DEFAULT_STRIP_COLOR = '#5c606b'

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const token = env.DISCORD_TOKEN?.trim()
  const homeGuildId = env.DISCORD_GUILD_ID?.trim() || null
  const color = env.STRIP_COLOR?.trim()
  const stripColor = color ? `#${color.replace(/^#/, '')}` : DEFAULT_STRIP_COLOR
  if (!token) throw new Error('DISCORD_TOKEN is missing. Copy .env.example to .env and fill it in.')
  if (homeGuildId && !/^\d{17,20}$/.test(homeGuildId)) {
    throw new Error('DISCORD_GUILD_ID must be the numeric ID of your server, or empty.')
  }
  if (!/^#[0-9a-f]{6}$/i.test(stripColor)) throw new Error('STRIP_COLOR must look like #5c606b.')
  if (contrastWithInk(stripColor) < 3) {
    throw new Error('STRIP_COLOR is too dark. The Signal is drawn in near-black, so phones could not scan it.')
  }
  // Everything after an unquoted # in .env is a comment, so the color would vanish without a word.
  if (color === '') console.warn('STRIP_COLOR is empty, so the default is used. Put quotes around it: "#ff5a5f"')
  return { token, homeGuildId, stripColor }
}
