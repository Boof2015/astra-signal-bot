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
import { mainLinks, moreLinks, type ServiceLink } from './links.js'
import { renderStrip, signalFor } from './strip.js'
import type { Track } from './track.js'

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

export function songMessage(track: Track, listener: string, stripColor: string) {
  const artist = track.artists.join(', ')
  const name = artist ? `${track.title} by ${artist}` : track.title
  const text = new TextDisplayBuilder().setContent([
    `-# ${plain(listener)} is listening to`,
    `## ${plain(track.title)}`,
    [artist, track.album].filter((value): value is string => Boolean(value)).map(plain).join(' · '),
    `-# ${[timeLine(track), track.player].filter(Boolean).join(' · ')}`,
  ].filter(Boolean).join('\n'))

  const card = new ContainerBuilder()
  if (track.artworkUrl) {
    card.addSectionComponents(new SectionBuilder()
      .addTextDisplayComponents(text)
      .setThumbnailAccessory(new ThumbnailBuilder()
        .setURL(track.artworkUrl)
        .setDescription(`Cover of ${track.album ?? track.title}`.slice(0, 256))))
  } else {
    card.addTextDisplayComponents(text)
  }

  const signal = signalFor(track)
  card.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
    .setURL('attachment://signal.png')
    .setDescription(`Astra Signal for ${name}`.slice(0, 256))))
  card.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
    ...linkButtons(mainLinks(track)),
    // The button carries the Signal itself, so it keeps working after a restart.
    new ButtonBuilder()
      .setStyle(ButtonStyle.Secondary)
      .setLabel('More')
      .setCustomId(MORE_PREFIX + encodeSignalLink(signal.payload).slice(SIGNAL_LINK_PREFIX.length)),
  ))

  return {
    flags: MessageFlags.IsComponentsV2 as const,
    components: [card],
    files: [new AttachmentBuilder(renderStrip(signal, stripColor), { name: 'signal.png' })],
    allowedMentions: { parse: [] },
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
