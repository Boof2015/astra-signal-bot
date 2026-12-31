import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ActivityType, type GatewayActivity } from 'discord.js'
import type { Track } from './track.js'

/** Drops custom statuses and anything that identifies the person, so captures can become test cases. */
export function anonymize(activities: readonly GatewayActivity[], userId: string): unknown[] {
  return activities
    .filter((activity) => activity.type !== ActivityType.Custom)
    .map((activity) => {
      const { session_id: _session, secrets: _secrets, ...rest } = activity as GatewayActivity & { session_id?: string }
      return JSON.parse(JSON.stringify(rest).replaceAll(userId, 'USER')) as unknown
    })
}

export async function saveCapture(
  directory: string,
  activities: readonly GatewayActivity[],
  track: Track | null,
  userId: string,
  now = new Date(),
): Promise<string | null> {
  const safe = anonymize(activities, userId)
  if (safe.length === 0) return null
  const label = track ? `${track.player.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${track.state}` : 'unrecognized'
  const name = `${now.toISOString().replace(/[:.]/g, '-')}-${label}.json`
  await mkdir(directory, { recursive: true })
  await writeFile(
    join(directory, name),
    `${JSON.stringify({ capturedAt: now.getTime(), activities: safe, track }, null, 2)}\n`,
  )
  return name
}
