// Which image the prompt holds, and the process that reads it: one for each image, ended as soon as its mark goes.
import type { Grid } from './cells'

export type Picture = { id: string; width: number; height: number; grid: Grid; png?: string; draws?: 'always' | 'fullscreen' }
type Stream = AsyncIterable<{ stream: string; text: string }> & { return: (value: never) => Promise<unknown> }

const MARK = /\[Image #(\d+)\]/g

// start: the process of an image; changed: what there is to draw now. → what hears each text of the prompt.
export function follow(changed: (picture: Picture | null) => void) {
  let current = '' // the last image in the prompt
  let end = () => {}
  return async (text: string, start: (id: string) => Promise<Stream>): Promise<void> => {
    const id = [...text.matchAll(MARK)].at(-1)?.[1] ?? ''
    if (id === current) return
    current = id
    end() // its process says nothing more by itself, so waiting for its next word would leave it alive
    end = () => {}
    changed(null)
    if (!id) return
    const child = await start(id)
    const stop = () => void child.return(undefined as never).catch(() => {})
    if (current !== id) return stop()
    end = stop
    let said = ''
    let seen = false
    for await (const { stream, text: piece } of child) {
      if (current !== id) break
      if (seen || stream !== 'stdout') continue
      said += piece
      if (!said.includes('\n')) continue
      const o = JSON.parse(said.split('\n')[0]!)
      if (o.none) break
      seen = true
      changed({ id, width: o.width, height: o.height, grid: { bgr: Uint8Array.fromBase64(o.bgr), w: o.w, h: o.h }, png: o.png, draws: o.draws })
    }
  }
}
