// The image pasted in the prompt, drawn above it before it is sent (docs/adr/0116, 0117). In memory only: a process reads it from the clipboard when its mark appears. On Windows
// Terminal it also keeps it drawn while it waits, whatever the window does, and ends when the mark goes.
import type { EngineInterface, Register } from 'claude-code'

import { cellsOf, fit } from './cells'
import { follow } from './follow'
import type { Picture } from './follow'

let picture: Picture | null = null
let cells = { key: '', text: '' }
let redraw = () => {}
const hear = follow(now => {
  picture = now
  redraw()
})

function see($: EngineInterface, text: string): void {
  redraw = () => $.ui.invalidate('ui.render')
  void hear(text, async id => {
    if ((await $.env.get('OS')) !== 'Windows_NT') return $.process.spawn({ argv: ['node', `${$.plugin.root}/hooks/thumb.mjs`, id] })
    const home = (await $.env.get('WAYMARK_HOME')) || `${await $.env.get('USERPROFILE')}/.waymark`
    return $.process.spawn({ argv: ['powershell.exe', '-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', `${$.plugin.root}/hooks/thumb.ps1`, '-Id', id, '-Cache', `${home}/cache`] })
  }).catch(() => {})
}

export const register: Register = on => {
  on('prompt.edit', async ($, e, next) => {
    const box = await next(e)
    see($, box.text)
    return box
  })

  on('prompt.change', ($, e, next) => {
    see($, e.text)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.surface !== 'terminal' || !picture || e.props.hasSurvey || e.props.isCollapsed) return next(e)
    const size = fit(picture.width, picture.height, { rows: e.props.maxRows, cols: e.props.bodyColumns })
    if (!size) return next(e)
    const { Box, Image, Raster, Text } = $.ui.resolve(e)
    const real = picture.png && (picture.draws === 'always' || (picture.draws === 'fullscreen' && e.viewport?.isFullscreen)) // Claude Code draws it, and keeps it drawn
    const key = `${picture.id}:${size.cols}x${size.rows}`
    if (!real && cells.key !== key) cells = { key, text: new Uint8Array(cellsOf(picture.grid, size.cols, size.rows).buffer).toBase64() }
    return (
      <Box flexDirection="column">
        {real ? <Image key="real" source={{ png: picture.png! }} columns={size.cols} rows={size.rows} alt=" " /> : <Raster key="image" columns={size.cols} rows={size.rows} cells={cells.text} />}
        <Text dimColor>{`${`Imagen ${picture.id}`.padEnd(size.cols - 1)}┘ ${picture.width}×${picture.height}`}</Text>
      </Box>
    )
  })
}
