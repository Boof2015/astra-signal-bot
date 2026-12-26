import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  OAuth2Scopes,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js'
import { saveCapture } from './capture.js'
import { loadConfig } from './config.js'
import { describe } from './describe.js'
import { fillGaps } from './lookup.js'
import { PresenceStore } from './presenceStore.js'
import { isMoreButton, moreMessage, songMessage } from './songMessage.js'
import { findTrack } from './track.js'

try {
  process.loadEnvFile('.env')
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

let config: ReturnType<typeof loadConfig>
try {
  config = loadConfig()
} catch (error) {
  fail((error as Error).message)
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildPresences], allowedMentions: { parse: [] } })
const presences = new PresenceStore(client.ws, config.guildId)
const commands = [
  new SlashCommandBuilder()
    .setName('song')
    .setDescription("Share what you're listening to"),
  new SlashCommandBuilder()
    .setName('capture')
    .setDescription('Testing: privately show and save what Discord tells the bot about your music')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
].map((command) => command.toJSON())

async function registerCommands(): Promise<void> {
  await client.application!.commands.set(commands, config.guildId)
  console.info('Ready. Play something, then run /song in your server.')
}

async function shareSong(interaction: ChatInputCommandInteraction): Promise<void> {
  const activities = presences.get(interaction.user.id)
  const track = findTrack(activities)
  if (!track) {
    await interaction.reply({ content: describe(null, activities, null), flags: MessageFlags.Ephemeral })
    return
  }
  await interaction.deferReply()
  const listener = interaction.inCachedGuild() ? interaction.member.displayName : interaction.user.displayName
  await interaction.editReply(songMessage(await fillGaps(track), listener, config.stripColor))
}

async function capture(interaction: ChatInputCommandInteraction): Promise<void> {
  const activities = presences.get(interaction.user.id)
  const track = findTrack(activities)
  const name = await saveCapture('captures', activities, track, interaction.user.id)
  await interaction.reply({ content: describe(track, activities, name), flags: MessageFlags.Ephemeral })
}

async function showMore(interaction: ButtonInteraction): Promise<void> {
  const urls = JSON.stringify(interaction.message.components.map((component) => component.toJSON()))
    .match(/https:\/\/[^"]+/g) ?? []
  await interaction.reply(moreMessage(interaction.customId, urls))
}

client.once(Events.ClientReady, (ready) => {
  console.info(`Connected as ${ready.user.tag}.`)
  if (ready.guilds.cache.has(config.guildId)) {
    registerCommands().catch((error: unknown) => console.error('Could not register the commands.', error))
    return
  }
  console.info("The bot isn't in your test server yet. Add it here:")
  console.info(ready.generateInvite({ scopes: [OAuth2Scopes.Bot, OAuth2Scopes.ApplicationsCommands] }))
})

client.on(Events.GuildCreate, (guild) => {
  if (guild.id !== config.guildId) return
  registerCommands().catch((error: unknown) => console.error('Could not register the commands.', error))
})

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand() && interaction.commandName === 'song') await shareSong(interaction)
    else if (interaction.isChatInputCommand() && interaction.commandName === 'capture') await capture(interaction)
    else if (interaction.isButton() && isMoreButton(interaction.customId)) await showMore(interaction)
  } catch (error) {
    console.error('Interaction failed.', error)
    if (!interaction.isRepliable()) return
    const content = 'Something went wrong on my side. Try that again in a moment.'
    await (interaction.deferred
      ? interaction.editReply({ content })
      : interaction.reply({ content, flags: MessageFlags.Ephemeral })
    ).catch(() => undefined)
  }
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void client.destroy().finally(() => process.exit(0)))
}

try {
  await client.login(config.token)
} catch (error) {
  const message = (error as Error).message
  if (/disallowed intents/i.test(message)) {
    fail('Turn on Presence Intent: Developer Portal > your application > Bot > Privileged Gateway Intents.')
  }
  fail(`Could not connect to Discord: ${message}`)
}
