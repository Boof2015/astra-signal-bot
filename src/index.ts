import {
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  OAuth2Scopes,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js'
import { saveCapture } from './capture.js'
import { loadConfig } from './config.js'
import { describe } from './describe.js'
import { fillGaps, findSong, suggest } from './lookup.js'
import { PresenceStore } from './presenceStore.js'
import { isMoreButton, moreMessage, notFoundMessage, sharedMessage, songMessage } from './songMessage.js'
import { findTrack, type Song } from './track.js'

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
    .setDescription("Share what you're listening to, or any song you search for")
    .addStringOption((option) => option
      .setName('search')
      .setDescription('Song and artist. Leave empty to share what you are playing')
      .setMaxLength(200)
      .setAutocomplete(true)),
  new SlashCommandBuilder()
    .setName('capture')
    .setDescription('Testing: privately show and save what Discord tells the bot about your music')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
].map((command) => command.toJSON())

async function registerCommands(): Promise<void> {
  await client.application!.commands.set(commands, config.guildId)
  console.info('Ready. Play something, then run /song in your server.')
}

function displayName(interaction: ChatInputCommandInteraction): string {
  return interaction.inCachedGuild() ? interaction.member.displayName : interaction.user.displayName
}

async function shareSearch(interaction: ChatInputCommandInteraction, text: string): Promise<void> {
  if (/^(https?:\/\/|spotify:|astra:)/i.test(text)) {
    await interaction.reply({
      content: "I can't read links yet. Type the song and artist instead.",
      flags: MessageFlags.Ephemeral,
    })
    return
  }
  let song: Song | null = null
  let searchFailed = false
  try {
    song = await findSong(text)
  } catch (error) {
    searchFailed = true
    console.warn(`Song search failed: ${(error as Error).message}`)
  }
  if (!song) {
    await interaction.reply(notFoundMessage(text, searchFailed))
    return
  }
  await interaction.deferReply()
  await interaction.editReply(await sharedMessage(song, displayName(interaction), config.stripColor))
}

async function suggestSongs(interaction: AutocompleteInteraction): Promise<void> {
  // A slow or failed suggestion is harmless: pressing enter still searches.
  try {
    await interaction.respond(await suggest(interaction.options.getFocused()))
  } catch (error) {
    console.warn(`Suggestions failed: ${(error as Error).message}`)
  }
}

async function shareSong(interaction: ChatInputCommandInteraction): Promise<void> {
  const text = interaction.options.getString('search')?.trim()
  if (text) {
    await shareSearch(interaction, text)
    return
  }
  const activities = presences.get(interaction.user.id)
  const track = findTrack(activities)
  if (!track) {
    await interaction.reply({ content: describe(null, activities, null), flags: MessageFlags.Ephemeral })
    return
  }
  await interaction.deferReply()
  await interaction.editReply(await songMessage(await fillGaps(track), displayName(interaction), config.stripColor))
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
    if (interaction.isAutocomplete()) await suggestSongs(interaction)
    else if (interaction.isChatInputCommand() && interaction.commandName === 'song') await shareSong(interaction)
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
