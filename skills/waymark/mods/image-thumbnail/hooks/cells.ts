// The image in blocks: what is seen at once, and where the terminal draws no images.
export type Grid = { bgr: Uint8Array; w: number; h: number }

// Which quarters of a cell are lit → its character: top left 1, top right 2, bottom left 4, bottom right 8.
const QUARTERS = [0x20, 0x2598, 0x259d, 0x2580, 0x2596, 0x258c, 0x259e, 0x259b, 0x2597, 0x259a, 0x2590, 0x259c, 0x2584, 0x2599, 0x259f, 0x2588]

const LABEL = 12 // "Imagen 12", a space and the corner

// The cells an image takes in the room there is, keeping its shape (a cell is twice as tall as it is wide) → null when there is no room for one.
export function fit(width: number, height: number, room: { rows: number; cols: number }): { cols: number; rows: number } | null {
  const most = Math.min(26, room.rows - 2) // the label and a line of air
  if (most < 4 || room.cols < LABEL) return null
  const rowsOf = (cols: number) => Math.max(1, Math.floor((cols * height) / width / 2 + 0.5)) // as painter.cs works them out from the columns
  let cols = Math.max(LABEL, Math.min(110, room.cols, Math.round((most * 2 * width) / height)))
  while (cols > LABEL && rowsOf(cols) > most) cols--
  return rowsOf(cols) > most || cols > room.cols ? null : { cols, rows: rowsOf(cols) }
}

// → the cells of a Raster. The contrast is stretched to what the image uses, so a dark screenshot is not a dark stain.
export function cellsOf(grid: Grid, cols: number, rows: number): Uint32Array {
  const w = cols * 2
  const h = rows * 2
  const points: number[][] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * grid.w) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * grid.w) / w))
      const y0 = Math.floor((y * grid.h) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * grid.h) / h))
      const s = [0, 0, 0]
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) for (let k = 0; k < 3; k++) s[k]! += grid.bgr[(j * grid.w + i) * 3 + 2 - k]!
      points.push(s.map(v => v / ((x1 - x0) * (y1 - y0))))
    }
  }
  const lights = points.map(p => 0.3 * p[0]! + 0.59 * p[1]! + 0.11 * p[2]!)
  const sorted = [...lights].sort((a, b) => a - b)
  const low = sorted[Math.floor(sorted.length * 0.02)] ?? 0
  const gain = Math.min(5, 235 / Math.max(1, (sorted[Math.floor(sorted.length * 0.985)] ?? 255) - low))
  // five bits a channel: a Raster holds 1024 pairs of colours
  const colour = (at: number[]) => (at.length ? [0, 1, 2].reduce((c, k) => (c << 8) | Math.max(0, Math.min(255, Math.round(((at.reduce((s, p) => s + points[p]![k]!, 0) / at.length - low) * gain + 12) / 8) * 8)), 0) : 0)
  const out = new Uint32Array(cols * rows * 3)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const at = [0, 1, w, w + 1].map(d => y * 2 * w + x * 2 + d)
      const mean = at.reduce((s, p) => s + lights[p]!, 0) / 4
      const on = at.map(p => lights[p]! > mean + 0.5)
      out.set([QUARTERS[on.reduce((s, v, i) => s | (v ? 1 << i : 0), 0)]!, colour(at.filter((_, i) => on[i])), colour(at.filter((_, i) => !on[i]))], (y * cols + x) * 3)
    }
  }
  return out
}
