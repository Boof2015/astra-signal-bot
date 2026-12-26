import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** People who don't want others sharing what they play. Only their user IDs are stored. */
export class OptOuts {
  readonly #path: string
  #users: Set<string>
  #saving: Promise<void> = Promise.resolve()

  private constructor(path: string, users: Set<string>) {
    this.#path = path
    this.#users = users
  }

  /** A damaged file is an error: starting empty would quietly opt everyone back in. */
  static async open(path: string): Promise<OptOuts> {
    let text: string
    try {
      text = await readFile(path, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new OptOuts(path, new Set())
      throw error
    }
    let users: unknown
    try {
      users = JSON.parse(text)
    } catch {
      users = null
    }
    if (!Array.isArray(users) || !users.every((user) => typeof user === 'string')) {
      throw new Error(`${path} is damaged. Fix it or restore a backup, so nobody's opt-out is lost.`)
    }
    return new OptOuts(path, new Set(users))
  }

  has(userId: string): boolean {
    return this.#users.has(userId)
  }

  /** Takes effect only once it is saved, so a restart can't undo what someone was told. */
  set(userId: string, optedOut: boolean): Promise<void> {
    const change = this.#saving.then(async () => {
      const users = new Set(this.#users)
      if (optedOut) users.add(userId)
      else users.delete(userId)
      await mkdir(dirname(this.#path), { recursive: true })
      await writeFile(`${this.#path}.tmp`, `${JSON.stringify([...users], null, 2)}\n`)
      await rename(`${this.#path}.tmp`, this.#path)
      this.#users = users
    })
    this.#saving = change.catch(() => undefined)
    return change
  }
}
