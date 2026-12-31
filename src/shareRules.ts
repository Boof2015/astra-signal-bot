import type { GatewayActivity } from 'discord.js'
import type { OptOuts } from './optOuts.js'
import type { PresenceStore } from './presenceStore.js'

export interface Place {
  /** Null in DMs. */
  guildId: string | null
  botIsHere: boolean
  /** Whether Discord said the person being shared is a member of this server. */
  personIsHere: boolean
}

/**
 * What may be shared about someone else. Their music is only ever posted in a server they're in.
 * Where the bot isn't a member it relies on Discord naming them as one, and refuses if it doesn't.
 */
export function activitiesToShare(
  presences: PresenceStore,
  place: Place,
  userId: string,
): GatewayActivity[] | 'not a server' | 'not a member' {
  if (!place.guildId) return 'not a server'
  // This respects people who hide their activity in this server.
  if (place.botIsHere) return presences.inGuild(place.guildId, userId)
  return place.personIsHere ? presences.anywhere(userId) : 'not a member'
}

/** What /capture may save about someone else: only what this server can see, and nothing if they opted out. */
export function activitiesToCapture(
  presences: PresenceStore,
  optOuts: Pick<OptOuts, 'has'>,
  guildId: string,
  userId: string,
): GatewayActivity[] | 'opted out' {
  return optOuts.has(userId) ? 'opted out' : presences.inGuild(guildId, userId)
}
