// A process that works on its own has no console, so on Windows each program it starts (git, gh) gets one of its own: a window the user sees appear, and that may stay.
// Called first by those processes, this makes every program they start hidden, whichever module starts it.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';

export function hideWindows() {
  for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
    const run = cp[name];
    cp[name] = (file, ...rest) => {
      const args = Array.isArray(rest[0]) ? [rest.shift()] : [], opts = rest[0] && typeof rest[0] === 'object' ? rest.shift() : {};
      return run(file, ...args, { ...opts, windowsHide: true }, ...rest);
    };
  }
  syncBuiltinESMExports(); // the modules that imported them by name get these
}
