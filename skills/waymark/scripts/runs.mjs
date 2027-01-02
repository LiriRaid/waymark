// Waymark 2.0.15 · what a shell command runs: the chain split outside quotes and heredoc bodies, each part classified
// (gate, build, test) by its executable, and whether it changes project files. Moved out of provenance.mjs, which
// re-exports it; the stop hook, the tool hook and learn.mjs read commands only through here.
import path from 'node:path';

// Shell commands that change files in place (the decision gate treats them like edits). Redirects count unless they go
// to /dev/null, $null, NUL or a temp/scratch folder.
// Temp/scratch locations: a whole path segment, so project paths such as src/templates/ are not mistaken for temp.
const TEMP = /(^|[\s"'=\\/])(tmp|temp|scratchpad)[\\/]|\/var\/folders\/|AppData[\\/]Local[\\/]Temp|\$\{?TMP|\$\{?TEMP|\$env:(?:TEMP|TMP)|%TEMP%|\$T\b|mktemp/i;
const MUTATING = /(?:^|(?:[;&|(]|(?<!\\)\r?\n)\s*)(?:(?:do|then|else)\s+)?(?:git\s+(?:checkout\s+(?:\S+\s+)*--(?:\s|$)|(?:restore|reset\s+--hard|apply|rm|mv|clean)\b)|sed\s+(?:-\w+\s+)*-i|perl\s+(?:-\w+\s+)*-\w*i\w*(?:\s|$)|rm\s|mv\s|cp\s|tee\s|(?:del|erase|ren|rename|move|copy|xcopy|robocopy)\s|(?:Set|Add)-Content|Out-File|(?:Remove|Move|Copy|New|Rename)-Item)/i;
// The command with the text inside quotes, heredoc bodies and PowerShell here-strings blanked (same length, so an index
// in it is an index in the command): a ">" there is code or text, not a redirect (`node -e "…x=>{…}"`).
// quotes: false keeps the quoted text — `bash -c "npm test"` still runs a test — and blanks only the bodies (a spec
// written through `cat > x.spec.ts <<'EOF'` is not a test run).
export function shellSkeleton(command, { quotes = true } = {}) {
  const c = String(command || ''), out = c.split('');
  const blank = (from, to) => { for (let i = from; i < to; i++) if (out[i] !== '\n') out[i] = ' '; };
  for (const m of c.matchAll(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g)) blank(m.index + 2, m.index + m[0].length - 2);
  for (const m of c.matchAll(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1[^\n]*\n/g)) {
    const start = m.index + m[0].length, end = c.slice(start).search(new RegExp(`^[ \\t]*${m[2]}[ \\t]*$`, 'm'));
    blank(start, end < 0 ? c.length : start + end);
  }
  let quote = '';
  for (let i = 0; quotes && i < c.length; i++) {
    if (out[i] === ' ' && c[i] !== ' ') continue; // already blanked
    if (quote) { if (c[i] === '\\' && quote === '"') { out[i] = ' '; if (i + 1 < c.length) out[++i] = ' '; } else if (c[i] === quote) quote = ''; else if (c[i] !== '\n') out[i] = ' '; }
    else if (c[i] === '"' || c[i] === "'") quote = c[i];
  }
  return out.join('');
}

// A script an interpreter runs from a heredoc or -e/-c (python - <<'EOF', node -e "…") that writes, moves or deletes files: the agent edits through
// Python or Node as often as through Edit, and neither the memory pack nor the decision gate saw it. Writing to a temp/scratch place is no change.
const INTERPRETER = /(?:^|[;&|(\s])(?:python3?|py|node|deno|ruby|perl|php)(?:\.exe)?\s+(?:-[A-Za-z]*\s+)*(?:-\s*)?(?:<<|-[ecr]\b|--eval\b|-p\b)/;
export const FILE_WRITES = /\b(?:writeFileSync|appendFileSync|writeFile|appendFile|rmSync|unlinkSync|renameSync|copyFileSync)\s*\(|\.write_text\s*\(|\.write_bytes\s*\(|\bopen\s*\([^)]*,\s*['"][^'"]*[wa+][^'"]*['"]|\bshutil\.(?:copy|copyfile|move|rmtree)\s*\(|\bos\.(?:remove|rename|unlink)\s*\(|\bFile\.(?:write|rename|delete)\s*\(|\bfile_put_contents\s*\(/;
// The interpreter is read outside quotes and heredoc bodies: a message that tells of a script (a commit's heredoc) is text, not a script that runs.
export const scriptWrites = (command) => { const c = String(command || ''); return INTERPRETER.test(shellSkeleton(c)) && FILE_WRITES.test(c) && !TEMP.test(c); };
// The files such a script names to write: a quoted path in front of the call (open('a.ts', 'w'), writeFileSync('a.ts', …), Path('a.ts').write_text).
export function scriptWriteTargets(command) {
  const c = String(command || '');
  if (!scriptWrites(c)) return [];
  const out = [];
  for (const re of [/\b(?:writeFileSync|appendFileSync|writeFile|appendFile|rmSync|unlinkSync|renameSync|copyFileSync)\s*\(\s*(['"`])([^'"`\n]+)\1/g, /\bopen\s*\(\s*(['"])([^'"\n]+)\1\s*,\s*['"][^'"]*[wa+]/g, /\bPath\s*\(\s*(['"])([^'"\n]+)\1\s*\)\s*\.write_(?:text|bytes)/g]) {
    for (const m of c.matchAll(re)) out.push(m[2]);
  }
  return [...new Set(out)];
}

// Another shell given a command in quotes (bash -c "…", pwsh -Command '…', cmd /c "…"): that text is a command, unlike the quoted text of a grep or a commit message.
const INNER_SHELL = /(?:^|[\s;&|(])(?:(?:ba|z|da)?sh|pwsh|powershell)(?:\.exe)?\s+(?:-\w+\s+)*-(?:c|Command)\s+("(?:\\.|[^"\\])*"|'[^']*')|\bcmd(?:\.exe)?\s+\/[ck]\s+("(?:\\.|[^"\\])*"|'[^']*'|[^&|;\n]+)/gi;
// The value a variable was assigned in the same command (VAR=x, $var = "x").
const assignedIn = (command, name) => command.match(new RegExp(String.raw`(?:^|[\s;&(])\$?${name}\s*=\s*["']?([^"';&|\n]+)`))?.[1];
export function mutatesFiles(command, depth = 0) {
  const c = String(command || ''), skeleton = shellSkeleton(c);
  // read on the skeleton: a word between quotes (grep "a|rm", git commit -m "…; mv") is text, not a command
  if (MUTATING.test(skeleton) || scriptWrites(c)) return true;
  // heredoc bodies are blanked: a commit message that tells of `bash -c` runs nothing
  if (depth < 2) for (const m of shellSkeleton(c, { quotes: false }).matchAll(INNER_SHELL)) { const inner = String(m[1] ?? m[2] ?? '').replace(/^["']|["']$/g, ''); if (inner && mutatesFiles(inner, depth + 1)) return true; }
  for (const m of skeleton.matchAll(/(?<![0-9&>=-])>{1,2}/g)) { // a redirect outside quotes; its target read from the command
    const t = c.slice(m.index + m[0].length).match(/^\s*(?:"([^"]*)"|'([^']*)'|([^\s"'&|;]+))/), target = t && (t[1] ?? t[2] ?? t[3]);
    if (!target || /^(\/dev\/null|\$null|nul|&\d)$/i.test(target) || TEMP.test(target)) continue;
    // a variable is no path: the temp place or the folder the command assigned it, else nothing the hook can tell (the end of the turn reads what git saw)
    const name = target.match(/^\$\{?(?:env:)?(\w+)\}?(?:[\\/].*)?$/)?.[1];
    if (name && /[\\/]/.test(target) && /^(?:PWD|OLDPWD|HOME|USERPROFILE)$/i.test(name)) return true; // the shell's own: a real path
    if (name) { const value = assignedIn(c, name); if (!value || TEMP.test(value)) continue; }
    return true;
  }
  return false;
}
// What a shell command runs, part by part (the chain split outside quotes and heredoc bodies): each part is judged by
// its executable, never by a word in its arguments, so `git commit -m "fix build"` and `ls build` check nothing.
// Env assignments, `time`, the call operator and runners (npx, pnpm exec, bundle exec, python -m…) are skipped;
// `bash -c "<cmd>"`, `cmd /c <cmd>` and `pwsh -Command "<cmd>"` are judged inside. → [{ text, gate, build, test, sep, cd }]
// sep: the separator after the part ('&&', '||', ';', '|', '\n' or '' at the end); cd: the folder a `cd` before it
// entered in the same command (null: the session's).
const TOKEN = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
const tokens = (s) => [...String(s).matchAll(TOKEN)].map((m) => m[1] ?? m[2] ?? m[3]);
const RUNNER = { npx: 1, pnpx: 1, bunx: 1, time: 1, call: 1, '&': 1, exec: 1, env: 1 };
const RUNNER2 = /^(pnpm (exec|dlx)|yarn (exec|dlx)|bundle exec|poetry run|uv run|pipenv run|python3? -m|py -m|npm exec)$/;
const LINTERS = /^(tsc|vue-tsc|svelte-check|eslint|biome|oxlint|stylelint|mypy|ruff|rubocop|pyright|flake8|pylint|golangci-lint|gofmt|phpstan|pint|phpcs|php-cs-fixer|tflint|typecheck)$/;
const TESTERS = /^(vitest|jest|karma|mocha|pytest|rspec|phpunit|pest|ava|tap|playwright|cypress|nyc|c8)$/;
const SCRIPT_TEST = /(^|[:_-])(test|tests|spec|e2e|unit|vitest|jest)([:_-]|$)/i;
const SCRIPT_BUILD = /(^|[:_-])build([:_-]|$)/i;
const SCRIPT_GATE = /(typecheck|type-check|tsc|lint|check|types)/i;
// The project's own script that runs its tests: node scripts/gate-tests.mjs, bash run-tests.sh, ./test-all.sh. A test file (x.test.mjs, test_x.py) is not one.
export const TEST_SCRIPT = /\.(?:test|spec)\.[cm]?[jt]s$|(?:^|[\\/])test_[\w-]+\.py$/i; // a test file run by itself: node total.test.js, python test_total.py
export const WAYMARK_SUITE = /[\\/]waymark\.mjs["']?\s+suite\b/; // the project's whole suite, run by lib/suite.mjs (docs/adr/0105)
export const OWN_SUITE = /(?:^|[\\/])(?:[\w]+-)*(?:run-?)?tests?(?:-(?:all|full|suite))?\.(?:[cm]?js|ts|sh|ps1|py|rb)$/i;
function classify(words) {
  let w = words.filter((x) => x !== '');
  for (let guard = 0; guard < 4 && w.length; guard++) {
    while (w.length && /^[A-Za-z_]\w*=/.test(w[0])) w = w.slice(1); // FOO=1 cmd, env FOO=1 cmd
    const head = String(w[0] || '').toLowerCase();
    if (RUNNER[head]) { w = w.slice(1); while (w.length && /^-/.test(w[0])) w = w.slice(/^(-p|--package)$/.test(w[0]) ? 2 : 1); continue; }
    // wrappers that run what follows them: `timeout 600 pnpm run build`, `nice -n 10 vitest`, `nohup`, `stdbuf -oL`, `ionice`; their flags and a timeout's duration are no part of the command
    if (head === 'timeout') { w = w.slice(1); while (w.length && /^-/.test(w[0])) w = w.slice(/^(-k|-s|--kill-after|--signal)$/.test(w[0]) ? 2 : 1); if (/^\d+(\.\d+)?[smhd]?$/.test(String(w[0] || ''))) w = w.slice(1); continue; }
    if (/^(nice|nohup|stdbuf|ionice|command)$/.test(head)) {
      if (head === 'command' && /^-[vV]$/.test(String(w[1] || ''))) return { gate: false, build: false, test: false }; // `command -v tsc` looks a program up, it runs nothing
      w = w.slice(1);
      while (w.length && /^-/.test(w[0])) w = w.slice(/^(-n|--adjustment|-c|-p)$/.test(w[0]) ? 2 : 1);
      continue;
    }
    if (RUNNER2.test(`${head} ${String(w[1] || '').toLowerCase()}`)) { w = w.slice(2); continue; }
    break;
  }
  const prog = path.basename(String(w[0] || '').replace(/\\/g, '/')).toLowerCase().replace(/\.(cmd|exe|ps1|bat)$/, '');
  let a = w.slice(1), dir = null;
  // a package manager's own flags before its command: pnpm --filter web build, npm --prefix ../api run build (a folder
  // flag is where the command runs)
  if (/^(npm|pnpm|yarn|bun)$/.test(prog)) {
    while (a.length && /^-/.test(a[0])) {
      const flag = String(a[0]).toLowerCase(), takes = /^(-c|--dir|--prefix|--cwd|-w|--workspace|-f|--filter)$/.test(flag);
      if (/^(-c|--dir|--prefix|--cwd)$/.test(flag) && a[1]) dir = a[1];
      a = a.slice(takes ? 2 : 1);
    }
    if (prog === 'yarn' && /^workspace$/i.test(a[0] || '')) a = a.slice(2);
  }
  const sub = String(a[0] || '').toLowerCase(), subs = a.map((x) => String(x).toLowerCase());
  const out = { gate: false, build: false, test: false, ...(dir ? { dir } : {}) };
  // a build script run by its interpreter or by path: node build.mjs, bash scripts/build.sh, ./build.ps1
  const script = /^(node|bash|sh|zsh|pwsh|powershell|python3?|py|deno)$/.test(prog) ? subs.find((x) => !x.startsWith('-')) : String(w[0] || '').toLowerCase();
  if (script && /^build(\.[a-z0-9]+)?$/.test(path.basename(script.replace(/\\/g, '/')))) { out.gate = out.build = true; return out; }
  if (/^(bash|sh|zsh|dash)$/.test(prog) && sub === '-c') return { inner: a[1] };
  if (prog === 'cmd' && /^\/[ck]$/.test(sub)) return { inner: a.slice(1).join(' ') };
  if (/^(pwsh|powershell)$/.test(prog)) { const i = subs.findIndex((x) => /^-(c|command)$/.test(x)); if (i >= 0) return { inner: a.slice(i + 1).join(' ') }; }
  if (LINTERS.test(prog)) {
    out.gate = true;
    // tsc builds with -b, or compiles a project made for the build (a tsconfig named build) or into an --outDir; --noEmit emits nothing, so it is a typecheck
    const at = subs.findIndex((x) => /^(-p|--project)$/.test(x)), project = at >= 0 ? subs[at + 1] || '' : (subs.find((x) => /^--project=/.test(x)) || '').slice(10);
    out.build = prog === 'tsc' && (subs.includes('-b') || subs.includes('--build') || (!subs.includes('--noemit') && (/build/.test(path.basename(project)) || subs.some((x) => /^--outdir(=|$)/.test(x)))));
  }
  else if (TESTERS.test(prog)) out.test = true;
  else if (/^(npm|pnpm|yarn|bun)$/.test(prog)) {
    const script = /^(run|run-script)$/.test(sub) ? String(a[1] || '') : sub;
    if (/^(t|test|tst)$/.test(sub) || SCRIPT_TEST.test(script)) out.test = true;
    else if (!/^(install|i|ci|add|remove|uninstall|update|init|create|publish|pack|link|exec|dlx|x|outdated|audit|view|info|config|cache|why|ls|list)$/.test(sub)) {
      out.build = SCRIPT_BUILD.test(script);
      out.gate = out.build || SCRIPT_GATE.test(script);
    }
  } else if (prog === 'node' || prog === 'deno') {
    // node running a framework's own CLI (the agent gives it more memory): judged as that CLI with the rest of the arguments, `node …/@angular/cli/bin/ng build`; the path must be
    // the package's (under node_modules or a bin folder): a project script that only has the name, scripts/vite.js, is not the CLI
    const cli = prog === 'node' ? subs.findIndex((x) => /(?:^|[\\/])(?:node_modules|bin)[\\/](?:.*[\\/])?(?:ng|nest|vite|next|nuxt|astro|tsc|react-scripts|vue-cli-service|vitest|jest|mocha|eslint|karma|cypress)(?:\.[cm]?js)?$/.test(x)) : -1;
    if (cli >= 0 && !subs.slice(0, cli).some((x) => /^(-e|--eval|-p|--print)$/.test(x))) return classify([path.basename(String(a[cli]).replace(/\\/g, '/')).replace(/\.[cm]?js$/, ''), ...a.slice(cli + 1)]);
    if (subs.includes('--check') || /^(check|lint)$/.test(sub)) out.gate = true;
    else if (subs.includes('--test') || sub === 'test' || OWN_SUITE.test(script || '') || TEST_SCRIPT.test(script || '') || WAYMARK_SUITE.test(w.join(' '))) out.test = true;
  } else if (/^(bash|sh|zsh|pwsh|powershell|python3?|py)$/.test(prog) ? OWN_SUITE.test(script || '') || TEST_SCRIPT.test(script || '') : OWN_SUITE.test(prog)) out.test = true;
  else if (/^(ng|nest|react-scripts|vue-cli-service|turbo|nx|vite|next|nuxt|astro|go|cargo|dotnet|mvn|mvnw|gradle|gradlew|make|cmake|ctest|rails|rake|artisan|php|terraform|tofu|composer|flutter|dart|mix|swift)$/.test(prog)) {
    // The verb is the first word that is no flag: `mvn -q test`, `cargo +nightly test`, `dotnet --nologo build`, `make -j8 test`, `terraform -chdir=x validate`
    // (docs/adr/0039: the reference bench found `mvn -q test` taken for no test at all). The value of make's -C and -f is no verb.
    const bare = subs.filter((x, i) => !/^[-+]/.test(x) && !(prog === 'make' && /^-[cfi]$/.test(subs[i - 1] || '')));
    // the monorepo task runners name the task after `run` (turbo run build), as `app:build` (nx run app:build) or with -t/--target (nx run-many -t build)
    const task = (x) => String(x || '').split(':').pop();
    const targetAt = subs.findIndex((x) => /^(-t|--target|--targets)(=|$)/.test(x)), targetOf = targetAt < 0 ? '' : subs[targetAt].includes('=') ? subs[targetAt].split('=')[1] : subs[targetAt + 1];
    const verb = prog === 'php' ? String(a[1] || '').toLowerCase() : prog === 'turbo' ? (bare[0] === 'run' ? bare[1] : bare[0]) || ''
      : prog === 'nx' ? (bare[0] === 'run' ? task(bare[1]) : /^(run-many|affected)$/.test(bare[0] || '') ? task(targetOf) : bare[0]) || ''
      : /^(php|ng|nest|react-scripts|vue-cli-service|vite|next|nuxt|astro|ctest|rails|rake|artisan|cmake)$/.test(prog) ? sub : bare[0] || '';
    if (/^(test|spec)$/.test(verb) || (/^(react-scripts|vue-cli-service|nx|turbo)$/.test(prog) && /^test:/.test(verb)) || prog === 'ctest' || (/^(gradle|gradlew)$/.test(prog) && /^test/i.test(verb))) out.test = true;
    else if (/^(build|package|verify)$/.test(verb) || (/^(gradle|gradlew)$/.test(prog) && /^assemble/i.test(verb)) || (prog === 'cmake' && subs.includes('--build')) || (prog === 'make' && (!verb || /^(all|build)$/.test(verb)))) out.gate = out.build = true;
    else if (/^(lint|vet|check|clippy|compile|analy[sz]e)$/.test(verb) || (/^(gradle|gradlew)$/.test(prog) && /^(lint|compile)/i.test(verb))) out.gate = true;
    // formatting only in check mode (plain format rewrites files): dotnet format --verify-no-changes, mix format --check-formatted
    else if (verb === 'format' && /^(dotnet|mix)$/.test(prog) && (subs.includes('--verify-no-changes') || subs.includes('--check-formatted'))) out.gate = true;
    // Terraform and Composer: validate is a gate, fmt only in check mode (plain fmt rewrites files), static analysis too
    else if (/^(terraform|tofu|composer)$/.test(prog) && (verb === 'validate' || (verb === 'fmt' && subs.includes('-check')) || /^(analy[sz]e|stan|lint)$/.test(verb))) out.gate = true;
  }
  return out;
}
export function shellRuns(command, depth = 0) {
  const c = String(command || ''), full = shellSkeleton(c, { quotes: false }), mask = shellSkeleton(c);
  const out = [];
  let from = 0, cd = null;
  const push = (to, sep) => {
    const at = from; // where this part starts in the command (a heredoc body is blanked, so the next part starts after it)
    const text = full.slice(from, to).trim().replace(/^[({]\s*/, '').replace(/\s*[)}]$/, ''); // a subshell or group: (cd x && npm test)
    from = to + sep.length;
    if (!text) return;
    const words = tokens(text), dir = /^(cd|pushd|push-location|set-location|sl|chdir)$/i.test(words[0] || '') ? words.slice(1).find((x) => !/^(\/d|-path)$/i.test(x)) : null;
    const back = /^(pop-location|popd)$/i.test(words[0] || '') || (/^cd$/i.test(words[0] || '') && words[1] === '-'); // the folder before the last push
    if (back) { cd = null; out.push({ text, gate: false, build: false, test: false, sep, cd: null, at }); return; }
    if (dir) { cd = dir; out.push({ text, gate: false, build: false, test: false, sep, cd: null, at }); return; }
    const k = classify(words), where = k.dir ? (cd ? `${cd}/${k.dir}` : k.dir) : cd;
    if (k.inner !== undefined && depth < 2) {
      const inner = shellRuns(k.inner, depth + 1);
      out.push({ text, gate: inner.some((p) => p.gate), build: inner.some((p) => p.build), test: inner.some((p) => p.test), sep, cd, at });
      return;
    }
    out.push({ text, gate: !!k.gate, build: !!k.build, test: !!k.test, sep, cd: where, at });
  };
  for (const m of mask.matchAll(/&&|\|\||[;|\n]/g)) push(m.index, m[0]);
  push(full.length, '');
  return out;
}

// A file a command makes and removes again (the temp tsconfig a legacy Karma project needs for one spec run) leaves the project as it was: its creation and its
// removal are no change, so the gate that ran between them counts as after the last real change. → the names (lower-cased, `./` and quotes dropped) made and
// removed in the same command; the part-by-part reading is by the first word, the operands read as words.
const bareName = (w) => String(w || '').replace(/^["']|["']$/g, '').replace(/^\.[\\/]/, '').replace(/\\/g, '/').toLowerCase();
export function ephemeral(command) {
  const made = new Set(), gone = new Set();
  for (const p of shellRuns(command)) {
    const words = [...String(p.text).matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const head = String(words[0] || '').toLowerCase().replace(/\.(exe|cmd)$/, '');
    const operands = words.slice(1).filter((w) => !/^-/.test(w) && !/^[<>&|]/.test(w) && !/^\/[a-z]$/i.test(w)).map(bareName);
    if (/^(rm|del|erase|unlink|remove-item|ri)$/.test(head)) operands.forEach((n) => gone.add(n));
    if (/^(touch|tee|new-item|set-content|out-file|add-content)$/.test(head)) operands.forEach((n) => made.add(n));
    if (/^(cp|copy|copy-item)$/.test(head) && operands.length > 1) made.add(operands[operands.length - 1]);
    for (const m of String(p.text).matchAll(/(?<![0-9&>=-])>{1,2}\s*(?:"([^"]*)"|'([^']*)'|([^\s"'&|;<>]+))/g)) made.add(bareName(m[1] ?? m[2] ?? m[3]));
  }
  return new Set([...made].filter((n) => n && gone.has(n)));
}
// A part names an ephemeral file when one of its words is that name (or a path ending in it): a whole word, never a substring ("a" is in every path).
const onlyEphemeral = (text, eph) => eph.size > 0 && [...String(text).matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g)].some((m) => { const w = bareName(String(m[1] ?? m[2] ?? m[3]).replace(/^>{1,2}/, '')); return eph.has(w) || [...eph].some((n) => w.endsWith(`/${n}`)); });

// The user's tool folders (installed skills, an agent's settings, the backups): a copy into them is a reinstall, not an edit of the project's code.
const TOOL_HOME = /(?:^|[\s"'=/\\])(?:~|\$\{?HOME\}?|[A-Za-z]:[\\/]Users[\\/][^\\/\s]+|[\\/][a-z][\\/]Users[\\/][^\\/\s]+)[\\/]\.(?:agents|claude|codex|gemini|opencode|cursor|copilot|kiro|waymark|waymark-backups)(?:[\\/]|\b)/i;
// the variables the same command assigned (D=/c/Users/me/.agents/skills; cp x "${D:?}/y"), in the part's own text
// up to three deep: R=$S/x, S=/tmp/y
const withVars = (text, whole, deep = 3) => {
  const out = String(text).replace(/\$\{(\w+)(?::?[?=+-][^}]*)?\}|\$(\w+)/g, (m, a, b) => assignedIn(whole, a || b) || loopedIn(whole, a || b) || m);
  return deep > 1 && out !== text ? withVars(out, whole, deep - 1) : out;
};
// the value of a loop's variable when its list is one word (for d in "$TEMP"/wm-*; do rm -rf "$d")
const loopedIn = (whole, name) => whole.match(new RegExp(String.raw`\bfor\s+${name}\s+in\s+([^\s;]+)\s*(?:;|\n)`))?.[1].replace(/["']/g, '');
// only the destination counts (the last word that is no flag): `cp ~/.agents/x src/x` reads the tool folder and writes the project
export const outsideProject = (c) => {
  const mut = shellRuns(c).filter((p) => mutatesFiles(p.text));
  const dest = (p) => withVars(p.text, c).trim().split(/\s+/).filter((w) => !/^-/.test(w)).pop() || '';
  return mut.length > 0 && mut.every((p) => TOOL_HOME.test(` ${dest(p).replace(/^["']|["']$/g, '')}`));
};

// A shell command that changes project files: mutating, and not only about temp/scratch or Waymark's own memory, nor about a file it makes and removes itself.
// `eph` (ephemeral) is the whole command's set when the part of a chained command is judged alone (splitAtChange).
// Where a part of the command writes: a temp or scratch place when every file it can be seen to write is there, by its own path or by the `cd` before it. The text a
// `sed` replaces or a file it only reads says nothing of that; a part whose files cannot be read is judged by its whole text, as before.
const inTemp = (p) => TEMP.test(`${String(p)}/`);
// Waymark's own memory and the agent's stores: writing there changes no project.
const OWN = /(?:\.waymark|\.claude[\\/]projects)(?=[\\/"'\s;&|]|$)/i, inOwn = (p) => OWN.test(`${String(p)}/`);
function writesIn(place, p, whole) {
  const text = withVars(p.text, whole), cd = p.cd ? withVars(p.cd, whole) : '', named = shellTargets(text), targets = /^(?:cp|copy|xcopy|robocopy|copy-item)\s/i.test(text.trim()) ? named?.slice(-1) : named; // a copy reads its source and writes only its last word
  if (!targets?.length) return place(text) || place(cd);
  return targets.every((x) => place(x) || (!!cd && place(cd) && !/^(?:[A-Za-z]:|[\\/~$])/.test(x)));
}
// An inline script that names Waymark's memory somewhere: the files it opens say where it writes; with none to read, one that names a path inside that memory is taken as writing there.
function scriptInProject(c) {
  const files = scriptWriteTargets(c), inside = shellRuns(c).some((p) => p.cd && inOwn(p.cd));
  if (files.length) return files.some((f) => !inOwn(f) && !(inside && !/^(?:[A-Za-z]:|[\\/~])/.test(f)));
  return !inside && !/\.waymark[\\/]|\.claude[\\/]projects/i.test(c);
}
export function changesProject(command, eph = ephemeral(command)) {
  const c = String(command || '');
  if (!mutatesFiles(c)) return false;
  if (OWN.test(c) && scriptWrites(c) && scriptInProject(c)) return true;
  // it names a temp place or Waymark's own memory: each part is judged by where it writes
  if (TEMP.test(c) || OWN.test(c)) return shellRuns(c).some((p) => mutatesFiles(p.text) && !writesIn(inTemp, p, c) && !writesIn(inOwn, p, c) && !onlyEphemeral(p.text, eph));
  if (!onlyEphemeral(c, eph)) return true;
  // it names a file it makes and removes: a change only when one of its parts mutates something else
  const parts = shellRuns(c);
  return parts.length > 1 && parts.some((p) => mutatesFiles(p.text) && !onlyEphemeral(p.text, eph) && !TEMP.test(p.text));
}

// The files the strings of an inline script name, when it opens them by a variable (a helper `ed(path, old, new)`): null when it builds or looks up a path, since the
// files it writes are then in no string.
const LOOKS_UP = /\b(?:glob|rglob|iglob|walk|listdir|iterdir|readdir(?:Sync)?|scandir|argv|environ|input)\b/;
export function namedInScript(c) {
  if (LOOKS_UP.test(c)) return null;
  const said = [...c.matchAll(/(['"`])((?:(?!\1)[^\\\n]){1,200})\1/g)].map((m) => m[2]);
  if (said.some((s) => /^\.\w{1,8}$/.test(s) || /^[\w./\\:~-]*[\\/]$/.test(s))) return null; // a lone extension or a folder: a path put together
  const files = said.filter((s) => /^[\w@.~\/\\: -]*[\w@-]\.[A-Za-z]\w{0,7}$/.test(s) && !/^\d+(?:\.\d+)+$/.test(s));
  return files.length ? files : null;
}
// A path with a variable after a folder written out whole (~/walk/$f.mjs, /p/src/$f.ts): its folder stands for it.
const folderOf = (t) => (/[$*?%]/.test(t) ? t.match(/^((?:~|[A-Za-z]:|\/)[^$*?%]*)[\\/][^\\/]*[$*?%]/)?.[1] || null : t);

// The files a shell command names to write, move or remove (redirects, tee, touch, rm, cp, mv, sed -i, a script's own paths), or null when one of its changes names
// none it can be read from (git checkout, a variable, a script that takes its paths from elsewhere).
const RUNS_SCRIPT = /^(?:&\s*)?(?:[A-Za-z_]\w*=\S*\s+)*(?:(?:\S*[\\/])?(?:python3?|py|node|deno|bun|tsx|ruby|perl|php|bash|sh|zsh|pwsh|powershell)(?:\.exe)?\s+(?:-\w+\s+)*["']?[^\s"'-][^\s"']*\.\w+|\.{1,2}[\\/]\S+)/i;
const NAMED_WRITERS = /^(?:rm|del|erase|unlink|remove-item|ri|touch|tee|new-item|set-content|add-content|out-file|cp|copy|copy-item|mv|move|move-item|ren|rename|rename-item)$/;
export function shellTargets(command) {
  const c = String(command || ''), out = [];
  if (scriptWrites(c)) { const t = scriptWriteTargets(c), all = t.length ? t : namedInScript(c); if (!all) return null; out.push(...all); }
  for (const p of shellRuns(c)) {
    if (RUNS_SCRIPT.test(p.text) && !p.gate && !p.build && !p.test) return null; // `python e.py && rm e.py`: what the script wrote is not in the command
    if (!mutatesFiles(p.text) || (scriptWrites(c) && INTERP_PART.test(p.text))) continue;
    const words = tokens(p.text.replace(/^(?:do|then|else)\s+/, '')), head = path.basename(String(words[0] || '')).toLowerCase().replace(/\.(exe|cmd)$/, '');
    const named = [...p.text.matchAll(/(?<![0-9&>=-])>{1,2}\s*(?:"([^"]*)"|'([^']*)'|([^\s"'&|;<>]+))/g)].map((m) => m[1] ?? m[2] ?? m[3]);
    const at = words.findIndex((w) => /^\d?(?:>{1,2}|<{1,2}-?)/.test(w)), plain = words.slice(1, at < 0 ? undefined : at).filter((w) => !w.startsWith('-'));
    if (NAMED_WRITERS.test(head)) named.push(...plain);
    else if (head === 'sed') named.push(...plain.slice(words.some((w) => /^(?:-e|-f|--expression)/.test(w)) ? 0 : 1));
    else if (!named.length) return null;
    if (!named.length) return null;
    out.push(...named);
  }
  const where = out.map(folderOf);
  return where.includes(null) ? null : [...new Set(where)];
}

// The clean copies (git worktree) a task made: the path each `git worktree add` names (its first word after the flags, or
// the value of the variable it names, assigned in the same command). A run there shows a failure is not the task's, or a
// spec red first; it is never the task's gate.
export const slash = (s) => String(s).replace(/\\/g, '/').replace(/^\/([a-z])\//i, '$1:/').replace(/\/+$/, '').toLowerCase();
const WORKTREE_ADD = /git\s+worktree\s+add/;
export function copyPath(cmd) {
  const words = (cmd.match(/git\s+worktree\s+add\s+(.*)/)?.[1] || '').split(/\s+/);
  let target = null;
  for (let i = 0; i < words.length && !target; i++) { if (/^-[bB]$/.test(words[i])) i++; else if (!words[i].startsWith('-')) target = words[i]; }
  target = String(target || '').replace(/^["']|["']$/g, '');
  const name = target.match(/^\$\{?(\w+)\}?$/)?.[1];
  if (name) target = cmd.match(new RegExp(`\\$?${name}\\s*=\\s*["']?([^"';&|\\s]+)`))?.[1] || '';
  return /^(?:[A-Za-z]:[\\/]|\/)/.test(target) ? slash(target) : null;
}
export const copyPaths = (commands) => [...new Set(commands.filter((c) => WORKTREE_ADD.test(c)).map(copyPath).filter((p) => p && p.length >= 8))];
// The command adds a clean copy or runs in one of `copies` (a later call naming its path, another shell, its own variable).
// Waymark's own copy root (~/.waymark/tmp, made by `waymark.mjs copy`) and its command count as a clean copy too, with no path to track.
const OWN_COPY = /waymark\.mjs["']?\s+copy(?:\s|$)|[\\/]\.waymark[\\/]tmp[\\/]/;
export const inCopy = (command, copies = []) => WORKTREE_ADD.test(command) || OWN_COPY.test(command) || copies.some((p) => slash(command).includes(p));
// Where one run executes, read from the `cd` / Push-Location before it in the same command; a variable there is resolved
// from its assignment in the command. 'temp': a scratch or temp folder (a clean copy or a helper, never the project);
// 'unknown': a variable nothing in the command assigns, so the hook cannot tell where it ran; null: the session's folder
// or a plain path.
// A scratch place for a folder: an absolute temp path, the system temp variables or the `$T` convention. A relative
// `temp/` or a variable such as $TEMPLATE_DIR is the project's.
const tempPlace = (p) => /^["']?\$T(?![\w])|^["']?\$\{?(?:env:)?(?:TEMP|TMP|TMPDIR)\}?(?![\w])|^%TEMP%|AppData[\\/]Local[\\/]Temp|^["']?(?:[A-Za-z]:|\/private)?[\\/](?:tmp|temp|var[\\/]folders)[\\/]|[\\/]scratchpad[\\/]/i.test(String(p).trim());
const assigned = (command, name) => command.match(new RegExp(`(?:^|[\\s;&(])\\$?${name}\\s*=\\s*["']?([^"';&|\\n]+)`))?.[1];
export function runPlace(command, run) {
  const cd = String(run.cd || '').replace(/^["']|["']$/g, '');
  if (!cd) return null;
  if (tempPlace(cd)) return 'temp';
  const name = cd.match(/^\$\{?(\w+)\}?(?:[\\/].*)?$/)?.[1];
  if (!name) return null;
  const value = assigned(command, name);
  if (!value) return 'unknown';
  return tempPlace(value) ? 'temp' : null;
}

// The kind of a whole command, the one question every testigo asks about a run: 'copy' (in a clean copy or a temp folder:
// never the task's gate), 'unknown' (a gate or test run whose folder the hook cannot tell: recorded, never held against
// the task), 'build', 'gate', 'test' (the strongest part of the chain), or 'aux' (anything else it runs).
export function commandKind(command, copies = []) {
  const c = String(command || '');
  if (inCopy(c, copies)) return 'copy';
  const runs = shellRuns(c), checks = runs.filter((p) => p.gate || p.build || p.test);
  const places = checks.map((p) => runPlace(c, p));
  if (checks.length && places.every(Boolean)) return places.includes('unknown') ? 'unknown' : 'copy';
  return runs.some((p) => p.build) ? 'build' : runs.some((p) => p.gate) ? 'gate' : runs.some((p) => p.test) ? 'test' : 'aux';
}
// A run that is not the task's to answer for: in a clean copy or temp folder, or from a place the hook cannot tell.
export const apart = (command, copies = []) => ['copy', 'unknown'].includes(commandKind(command, copies));

// A command that changes files and then runs a check (`python - <<'EOF' … EOF && pnpm exec tsc`, `sed -i … && (tsc; build)`) holds two events in order:
// the change, then the check that follows it. The testigos read calls, one event each, so a check inside the call that made the change counted as
// before it. → [the change's part, the rest] as two commands, or null when the command is not that shape.
const INTERP_PART = /^(?:\S*[\/])?(?:python3?|py|node|deno|ruby|perl|php)(?:\.exe)?\b/i;
const DOC_FILE = /\.(?:md|mdx|txt|rst|adoc)$/i;
export function splitAtChange(command) {
  const c = String(command || ''), parts = shellRuns(c), script = scriptWrites(c), eph = ephemeral(c);
  let m = -1;
  let doc = -1; // a document written after the last run is no change that run has to follow
  parts.forEach((p, i) => {
    if (!changesProject(p.text, eph) && !(script && !p.test && !p.gate && !p.build && INTERP_PART.test(p.text.trim()))) return; // `node --test` is run by the interpreter the script used, and changes nothing
    const to = shellTargets(p.text);
    if (to?.length && to.every((f) => DOC_FILE.test(f))) doc = i; else m = i;
  });
  if (m < 0) m = doc;
  if (m < 0) return null;
  const rest = parts.slice(m + 1);
  if (!rest.some((p) => p.gate || p.build || p.test)) return null;
  return [c.slice(0, rest[0].at), c.slice(rest[0].at)];
}
