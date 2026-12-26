import { GatewayDispatchEvents, type GatewayActivity } from 'discord.js'

interface RawPresence {
  user: { id: string }
  guild_id?: string
  activities?: GatewayActivity[]
}

interface Seen {
  activities: GatewayActivity[]
  at: number
}

interface GatewayEvents {
  on(event: GatewayDispatchEvents, listener: (data: any) => void): unknown
}

// Discord doesn't tell the bot when someone leaves a server, so old sightings have to run out.
const MAX_AGE_MS = 12 * 60 * 60_000

/**
 * Keeps each member's latest activities exactly as Discord sent them, in memory only.
 * Servers are kept apart, because people can hide their activity in some of them.
 */
export class PresenceStore {
  readonly #guilds = new Map<string, Map<string, Seen>>()
  readonly #now: () => number

  constructor(gateway: GatewayEvents, now: () => number = Date.now) {
    this.#now = now
    // Sent on every fresh connection with everyone online, so it replaces what was known.
    gateway.on(GatewayDispatchEvents.GuildCreate, (guild: { id: string; presences?: RawPresence[] }) => {
      this.#guilds.set(guild.id, new Map())
      guild.presences?.forEach((presence) => this.#save(guild.id, presence))
    })
    gateway.on(GatewayDispatchEvents.GuildDelete, (guild: { id: string; unavailable?: boolean }) => {
      if (!guild.unavailable) this.#guilds.delete(guild.id)
    })
    gateway.on(GatewayDispatchEvents.PresenceUpdate, (presence: RawPresence) => {
      if (presence.guild_id) this.#save(presence.guild_id, presence)
    })
  }

  /** What members of this server can see. */
  inGuild(guildId: string, userId: string): GatewayActivity[] {
    return this.#recent(guildId, userId)?.activities ?? []
  }

  /** The latest from any server. For someone else's music, go through activitiesToShare instead. */
  anywhere(userId: string): GatewayActivity[] {
    return [...this.#guilds.keys()]
      .map((guildId) => this.#recent(guildId, userId))
      .filter((seen): seen is Seen => seen !== null)
      .sort((left, right) => right.at - left.at)[0]?.activities ?? []
  }

  #recent(guildId: string, userId: string): Seen | null {
    const seen = this.#guilds.get(guildId)?.get(userId)
    return seen && this.#now() - seen.at < MAX_AGE_MS ? seen : null
  }

  #save(guildId: string, presence: RawPresence): void {
    const members = this.#guilds.get(guildId) ?? new Map<string, Seen>()
    this.#guilds.set(guildId, members)
    if (presence.activities?.length) {
      members.set(presence.user.id, { activities: presence.activities, at: this.#now() })
    } else {
      members.delete(presence.user.id)
    }
  }
}
