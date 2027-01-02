// The image pasted in the prompt, drawn above it before it is sent (docs/adr/0116). In memory only: a process reads it from the clipboard when its mark appears, keeps it drawn while
// it waits, whatever the window does, and ends when the mark goes.
import type { EngineInterface, Register } from 'claude-code'

import { cellsOf, fit } from './cells'
import type { Grid } from './cells'

type Picture = { id: string; width: number; height: number; grid: Grid }

const MARK = /\[Image #(\d+)\]/g

let current = '' // the last image in the prompt
let picture: Picture | null = null
let cells = { key: '', text: '' }

async function see($: EngineInterface, text: string): Promise<void> {
  const id = [...text.matchAll(MARK)].at(-1)?.[1] ?? ''
  if (id === current) return
  current = id
  picture = null
  $.ui.invalidate('ui.render')
  if (!id) return
  const home = (await $.env.get('WAYMARK_HOME')) || `${await $.env.get('USERPROFILE')}/.waymark`
  const child = $.process.spawn({ argv: ['powershell.exe', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}/hooks/thumb.ps1`, '-Id', id, '-Cache', `${home}/cache`] })
  let said = ''
  for await (const { stream, text: piece } of child) {
    if (current !== id) break // leaving the loop ends the process
    if (picture || stream !== 'stdout') continue
    said += piece
    if (!said.includes('\n')) continue
    const o = JSON.parse(said.split('\n')[0]!)
    if (o.none) break
    picture = { id, width: o.width, height: o.height, grid: { bgr: Uint8Array.fromBase64(o.bgr), w: o.w, h: o.h } }
    $.ui.invalidate('ui.render')
  }
}

export const register: Register = on => {
  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    void see($, box.text).catch(() => {})
    return box
  })

  on('prompt.change', ($, e, next) => {
    void see($, e.text).catch(() => {})
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.surface !== 'terminal' || !picture || e.props.hasSurvey || e.props.isCollapsed) return next(e)
    const size = fit(picture.width, picture.height, { rows: e.props.maxRows, cols: e.props.bodyColumns })
    if (!size) return next(e)
    const key = `${picture.id}:${size.cols}x${size.rows}`
    if (cells.key !== key) cells = { key, text: new Uint8Array(cellsOf(picture.grid, size.cols, size.rows).buffer).toBase64() }
    const { Box, Raster, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        <Raster key="image" columns={size.cols} rows={size.rows} cells={cells.text} />
        <Text dimColor>{`${`Imagen ${picture.id}`.padEnd(size.cols - 1)}┘ ${picture.width}×${picture.height}`}</Text>
      </Box>
    )
  })
}
