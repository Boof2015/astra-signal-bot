import { Agent, get } from 'node:https'

const CACHE_MS = 5 * 60_000
const CACHE_LIMIT = 500

// Node's fetch drops idle connections after a few seconds, and reopening one while
// someone is typing makes the suggestions feel slow.
const agent = new Agent({ keepAlive: true })

function requestOnce(url: string, signal: AbortSignal | null | undefined): Promise<Response> {
  return new Promise((resolve, reject) => {
    const request = get(url, { agent, ...(signal ? { signal } : {}) }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve(new Response(Buffer.concat(chunks), { status: response.statusCode ?? 500 })))
      response.on('error', reject)
    })
    request.on('error', (error: NodeJS.ErrnoException) => {
      // The other side can close an idle connection just as it gets reused.
      if (request.reusedSocket && error.code === 'ECONNRESET') resolve(requestOnce(url, signal))
      else reject(error)
    })
  })
}

/** Remembers successful answers for a few minutes, in memory only. */
export function cached(request: typeof fetch): typeof fetch {
  const answers = new Map<string, { body: string; expires: number }>()
  return async (input, init) => {
    const url = String(input)
    const known = answers.get(url)
    if (known && known.expires > Date.now()) return new Response(known.body)
    const response = await request(input, init)
    const body = await response.text()
    if (response.ok && !body.startsWith('{"error"')) {
      answers.delete(url)
      if (answers.size >= CACHE_LIMIT) answers.delete(answers.keys().next().value!)
      answers.set(url, { body, expires: Date.now() + CACHE_MS })
    }
    return new Response(body, { status: response.status })
  }
}

export const deezerRequest = cached((input, init) => requestOnce(String(input), init?.signal))
