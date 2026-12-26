import { GatewayDispatchEvents, type GatewayActivity } from 'discord.js'

interface RawPresence {
  user: { id: string }
  guild_id?: string
  activities?: GatewayActivity[]
}

interface GatewayEvents {
  on(event: GatewayDispatchEvents, listener: (data: any) => void): unknown
}

/**
 * Keeps each member's latest activities exactly as Discord sent them, in memory only.
 * discord.js's own Presence objects leave out fields we want to see while testing.
 */
export class PresenceStore {
  readonly #activities = new Map<string, GatewayActivity[]>()

  constructor(gateway: GatewayEvents, guildId: string) {
    gateway.on(GatewayDispatchEvents.GuildCreate, (guild: { id: string; presences?: RawPresence[] }) => {
      if (guild.id === guildId) guild.presences?.forEach((presence) => this.#save(presence))
    })
    gateway.on(GatewayDispatchEvents.PresenceUpdate, (presence: RawPresence) => {
      if (presence.guild_id === guildId) this.#save(presence)
    })
  }

  get(userId: string): GatewayActivity[] {
    return this.#activities.get(userId) ?? []
  }

  #save(presence: RawPresence): void {
    if (presence.activities?.length) this.#activities.set(presence.user.id, presence.activities)
    else this.#activities.delete(presence.user.id)
  }
}
