const DEEZER_HOST = 'cdn-images.dzcdn.net'
// Discord's copy of a cover that Music Presence only hosts while the song is playing.
const MUSIC_PRESENCE_COVER = /^https:\/\/media\.discordapp\.net\/external\/[^?#]+\/https\/proxy\.musicpresence\.io\//
const TIMEOUT_MS = 3_000
const MAX_BYTES = 2_000_000
const EXTENSIONS = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']])

export interface Cover {
  name: string
  data: Buffer
}

/** Discord can't load Deezer's covers by address, and Music Presence's disappear, so those are sent along with the card. */
export function mustAttach(url: string | null): url is string {
  if (url === null || !URL.canParse(url)) return false
  return new URL(url).hostname === DEEZER_HOST || MUSIC_PRESENCE_COVER.test(url)
}

export async function downloadCover(url: string, request: typeof fetch = fetch): Promise<Cover | null> {
  try {
    const response = await request(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const extension = EXTENSIONS.get(response.headers.get('content-type')?.split(';')[0]!.trim() ?? '')
    if (!response.ok || !extension) return null
    const data = Buffer.from(await response.arrayBuffer())
    return data.length > 0 && data.length <= MAX_BYTES ? { name: `cover.${extension}`, data } : null
  } catch (error) {
    console.warn(`Cover download failed: ${(error as Error).message}`)
    return null
  }
}
