import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  escapeMarkdown,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js'
import { encodeSignalLink } from '@boof2015/astra-signal'
import { downloadCover, isDeezerCover } from './deezer.js'
import { mainLinks, moreLinks, type ServiceLink } from './links.js'
import { renderStrip, signalFor } from './strip.js'
import type { Song, Track } from './track.js'

const MORE_PREFIX = 'more:'
const SIGNAL_LINK_PREFIX = 'astra:signal:v3:'

/** Song details come from other people's players, so nothing in them may act as formatting. */
export function plain(value: string): string {
  return escapeMarkdown(value.replace(/\s+/g, ' ').trim(), { maskedLink: true, heading: true })
    .replace(/</g, '\\<')
}

export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function timeLine(track: Track): string | null {
  if (track.state === 'paused') return 'Paused'
  if (track.state === 'loading' || track.positionSec === null) return null
  return clock(track.positionSec) + (track.durationSec === null ? '' : ` of ${clock(track.durationSec)}`)
}

function linkButtons(links: ServiceLink[]): ButtonBuilder[] {
  return links.map(({ label, url }) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url))
}

async function songCard(song: Song, heading: string, footer: string, stripColor: string, request?: typeof fetch) {
  const artist = song.artists.join(', ')
  const name = artist ? `${song.title} by ${artist}` : song.title
  const text = new TextDisplayBuilder().setContent([
    `-# ${heading}`,
    `## ${plain(song.title)}`,
    [artist, song.album].filter((value): value is string => Boolean(value)).map(plain).join(' · '),
    footer && `-# ${footer}`,
  ].filter(Boolean).join('\n'))

  const cover = isDeezerCover(song.artworkUrl) ? await downloadCover(song.artworkUrl, request) : null
  const artworkUrl = isDeezerCover(song.artworkUrl) ? cover && 'attachment://cover.jpg' : song.artworkUrl
  const card = new ContainerBuilder()
  if (artworkUrl) {
    card.addSectionComponents(new SectionBuilder()
      .addTextDisplayComponents(text)
      .setThumbnailAccessory(new ThumbnailBuilder()
        .setURL(artworkUrl)
        .setDescription(`Cover of ${song.album ?? song.title}`.slice(0, 256))))
  } else {
    card.addTextDisplayComponents(text)
  }

  const signal = signalFor(song)
  card.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
    .setURL('attachment://signal.png')
    .setDescription(`Astra Signal for ${name}`.slice(0, 256))))
  card.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...linkButtons(mainLinks(song)),
    // The button carries the Signal itself, so it keeps working after a restart.
    new ButtonBuilder()
      .setStyle(ButtonStyle.Secondary)
      .setLabel('More')
      .setCustomId(MORE_PREFIX + encodeSignalLink(signal.payload).slice(SIGNAL_LINK_PREFIX.length)),
  ))

  return {
    flags: MessageFlags.IsComponentsV2 as const,
    components: [card],
    files: [
      new AttachmentBuilder(renderStrip(signal, stripColor), { name: 'signal.png' }),
      ...(cover ? [new AttachmentBuilder(cover, { name: 'cover.jpg' })] : []),
    ],
    allowedMentions: { parse: [] },
  }
}

export interface SharedBy {
  name: string
  botIsHere: boolean
}

export async function songMessage(
  track: Track,
  listener: string,
  stripColor: string,
  sharedBy: SharedBy | null = null,
) {
  const footer = [timeLine(track), plain(track.player)].filter(Boolean).join(' · ')
  const heading = `${plain(listener)} is listening to${sharedBy ? ` · shared by ${plain(sharedBy.name)}` : ''}`
  const message = await songCard(track, heading, footer, stripColor)
  if (sharedBy) {
    // The listener didn't post this and may never have heard of the command.
    const where = sharedBy.botIsHere ? '' : ' in a server with this bot'
    message.components[0]!.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`-# Don't want this? Use \`/sharing\`${where}`),
    )
  }
  return message
}

export function sharedMessage(song: Song, sharer: string, stripColor: string, request?: typeof fetch) {
  const footer = song.durationSec === null ? '' : clock(song.durationSec)
  return songCard(song, `${plain(sharer)} shared`, footer, stripColor, request)
}

/** Search buttons for what the person typed, so a miss still leads somewhere. */
export function notFoundMessage(text: string, searchFailed: boolean) {
  const typed = { title: text, artists: [], album: null, artworkUrl: null, durationSec: null, spotifyTrackId: null }
  return {
    content: searchFailed
      ? "My song search isn't answering right now. You can still look for it here:"
      : `I couldn't find **${plain(text.slice(0, 100))}**. Adding the artist often helps, or look for it here:`,
    flags: MessageFlags.Ephemeral as const,
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(...linkButtons(mainLinks(typed)))],
  }
}

export function isMoreButton(customId: string): boolean {
  return customId.startsWith(MORE_PREFIX)
}

/** `cardUrls` are the pressed card's own links. Its YT Music search has the full song name. */
export function moreMessage(customId: string, cardUrls: string[]) {
  const search = cardUrls.find((url) => url.startsWith('https://music.youtube.com/search?'))
  const query = search ? new URL(search).searchParams.get('q') ?? '' : ''
  const signalUrl = `https://astramusic.dev/signal/#${SIGNAL_LINK_PREFIX}${customId.slice(MORE_PREFIX.length)}`
  return {
    flags: MessageFlags.Ephemeral as const,
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(...linkButtons(moreLinks(query))),
      new ActionRowBuilder<ButtonBuilder>().addComponents(...linkButtons([{ label: 'Open Signal', url: signalUrl }])),
    ],
  }
}
