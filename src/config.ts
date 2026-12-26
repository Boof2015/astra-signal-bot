import { contrastWithInk } from './strip.js'

export interface BotConfig {
  token: string
  guildId: string
  stripColor: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  const token = env.DISCORD_TOKEN?.trim()
  const guildId = env.DISCORD_GUILD_ID?.trim()
  const stripColor = env.STRIP_COLOR?.trim() || '#5c606b'
  if (!token) throw new Error('DISCORD_TOKEN is missing. Copy .env.example to .env and fill it in.')
  if (!guildId || !/^\d{17,20}$/.test(guildId)) {
    throw new Error('DISCORD_GUILD_ID must be the numeric ID of your test server.')
  }
  if (!/^#[0-9a-f]{6}$/i.test(stripColor)) throw new Error('STRIP_COLOR must look like #5c606b.')
  if (contrastWithInk(stripColor) < 3) {
    throw new Error('STRIP_COLOR is too dark. The Signal is drawn in near-black, so phones could not scan it.')
  }
  return { token, guildId, stripColor }
}
