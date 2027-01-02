// Waymark · what a big output is reduced to before it enters the conversation (docs/adr/0102). Pure text in, text out: no file, no process.
// Two rules hold everywhere: a line that may name a problem is always kept, and what is left out is said, with where it is whole.

export const TRIM_OVER = 4000; // a check that passed: under this it enters whole
export const MAP_OVER = 20000; // a file opened whole: its map enters. Under this, the response spent asking for the part costs more than the text it saves (docs/adr/0102)
export const DIFF_OVER = 12000; // a diff: the files that fit enter
const DIFF_ROOM = 8000, HEAD_LINES = 40, HEAD_CHARS = 2500, MAP_ROWS = 150;

// ---- the checks: tests, build, typecheck, lint ----
const GATE = new RegExp(String.raw`^(?:\w+=\S+\s+)*(?:(?:npx|pnpm\s+exec|yarn\s+exec|bundle\s+exec|python\d?\s+-m|poetry\s+run)\s+)?(?:`
  + String.raw`node\s+(?:--\S+\s+)*--test\b|(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|lint|typecheck)\b|(?:tsc|vue-tsc|jest|vitest|mocha|eslint|rspec|rubocop|pytest|ruff|mypy|phpunit)\b`
  + String.raw`|ng\s+(?:test|build|lint)\b|(?:cargo|go|dotnet)\s+(?:test|build|check|vet)\b|(?:\./)?(?:mvnw?|gradlew?)\b)`, 'i');
const QUIET = /^(?:cd|echo|export|set|true|exit)\b|^node\s+--check\b|^\w+=\S*$|^$/, CUTS = /^(?:tail|head|cut)\b/;
const partsOf = (command) => String(command || '').split(/&&|\|\||;|\n/).map((p) => p.split('|').map((x) => x.trim())).filter((p) => p.join(''));
// Every part of the command is a check, or prints nothing of its own; a filter other than tail, head and cut says what the agent wants to see, so it is left alone.
export function isGate(command) {
  const parts = partsOf(command);
  return parts.some(([a]) => GATE.test(a)) && parts.every(([a, ...rest]) => (GATE.test(a) || QUIET.test(a)) && rest.every((x) => CUTS.test(x)));
}

const PASSED = /^\s*(?:✔|✓|√|ok\s+\d+|PASS\b)/;
const MATTERS = new RegExp(String.raw`error|fail|✘|✖|✗|×|\bnot ok\b|exception|traceback|warn|panic|fatal|denied|refused|cannot|can't|could not|unable|unknown|undefined|unresolved|missing|not found|assert|expected|received|actual`
  + String.raw`|deprecat|vulnerab|skip|todo|pending|cancel|abort|killed|timed? ?out|leak|unused|conflict|invalid|fall[aoóe]|excepci|advertencia|no se p|^\s+at\s+\S+|^\s*[>^~]+\s*$`, 'i');
// The run says it failed, whatever its exit code (a pipe gives its last command's): what it compared may be in lines that name nothing.
const FAILED = /^\s*(?:✖|✗|✘|×)\s|\bnot ok \d|\b[1-9]\d* (?:tests? )?(?:failed|failing|failures?|errors?)\b|\bfail(?:ed|ures?|ures)?:?\s+[1-9]|^\s*FAIL(?:ED)?\b|\berror TS\d+|\bERR!/m;
export const saysFailed = (text) => FAILED.test(text);
const FEW_LINES = 6000;
// → { text, only }: the output without its passed tests; when that is still long, its start, its summary and every line that may name a problem with its neighbours.
// `only` says that nothing but passed tests was left out. null when it saves too little.
export function trimGate(text) {
  if (text.length <= TRIM_OVER) return null;
  const lines = text.split('\n'), edge = (i) => i < 5 || i >= lines.length - 25;
  const build = (keep, what) => {
    const out = [];
    let gap = 0;
    const close = () => { if (gap) out.push(`… ${gap} ${what} …`); gap = 0; };
    for (let i = 0; i < lines.length; i++) if (keep(i)) { close(); out.push(lines[i]); } else gap++;
    close();
    return out.join('\n');
  };
  const fits = (s) => s.length < text.length * 0.7;
  const tests = build((i) => edge(i) || !PASSED.test(lines[i]), 'passed tests');
  if (tests.length <= FEW_LINES && fits(tests)) return { text: tests, only: true };
  const near = new Set();
  lines.forEach((l, i) => { if (!PASSED.test(l) && MATTERS.test(l)) for (let k = i - 2; k <= i + 2; k++) near.add(k); });
  const cut = build((i) => edge(i) || near.has(i), 'lines with no problem named');
  return fits(cut) ? { text: cut, only: false } : null;
}

// ---- a file's map ----
const NAME = String.raw`[\w$]+`;
const JS = [new RegExp(String.raw`^\s{0,4}(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class|interface|enum|namespace)\s+${NAME}`),
  new RegExp(String.raw`^(?:export\s+)?(?:const|let|var)\s+${NAME}[^=]*=\s*(?:async\s*)?(?:\(|function|${NAME}\s*=>|\{|\[|new\s)`), new RegExp(String.raw`^(?:export\s+)?type\s+${NAME}`),
  new RegExp(String.raw`^\s{2,4}(?!(?:if|for|while|switch|catch|return|else|do|with)\b)(?:(?:public|private|protected|static|override|readonly|async|get|set)\s+)*#?${NAME}\s*\([^;]*\)\s*(?::[^;{]+)?\{\s*$`),
  /^\s*(?:describe|test|it|beforeEach|afterEach)(?:\.\w+)?\(\s*['"`]/];
const MAPS = [
  [/\.(?:[cm]?[jt]sx?|vue|svelte)$/i, JS], [/\.py$/i, [/^\s*(?:async\s+)?(?:def|class)\s+\w+/]], [/\.rb$/i, [/^\s*(?:def|class|module|scope|describe|context|it)\s+\S+/]],
  [/\.go$/i, [/^(?:func|type)\s+\S+/]], [/\.rs$/i, [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:fn|struct|enum|trait|impl|mod)\b/]],
  [/\.(?:java|kt|cs|php|swift|scala|dart)$/i, [/^\s*(?:(?:public|private|protected|internal|static|final|abstract|override|async|open|data|sealed)\s+)*(?:class|interface|enum|record|struct|trait|object|fun|func|function)\s+\w+/, /^\s*(?:public|private|protected|internal)\s+[^;=]+\([^;]*\)[^;]*\{?\s*$/]],
  [/\.(?:css|scss|sass|less)$/i, [/^[^\s@}/*][^;]*\{\s*$/, /^@(?:media|layer|mixin|include)[^;]*\{?\s*$/]], [/\.(?:md|mdx)$/i, [/^#{1,4}\s+\S/]],
  [/\.(?:sql|prisma)$/i, [/^\s*(?:create|alter)\s+\w+/i, /^(?:model|enum|type)\s+\w+/]],
];
export const canMap = (file) => MAPS.some(([re]) => re.test(String(file || '')));
// → [{ from, to, name }]: the pieces a file names, each up to the next one; [] when it names too few to choose from.
export function outline(text, file) {
  const rules = MAPS.find(([re]) => re.test(String(file || '')))?.[1];
  if (!rules) return [];
  const lines = text.split('\n'), at = [], fence = /\.mdx?$/i.test(file) ? { on: false } : null;
  lines.forEach((l, i) => { if (fence && /^\s*```/.test(l)) fence.on = !fence.on; else if (!fence?.on && l.length && rules.some((r) => r.test(l.slice(0, 400)))) at.push(i); });
  let kept = at;
  for (const indent of [2, 0]) if (kept.length > MAP_ROWS) kept = kept.filter((i) => lines[i].search(/\S/) <= indent);
  if (kept.length < 5) return [];
  const step = Math.ceil(kept.length / MAP_ROWS), rows = kept.filter((_, k) => k % step === 0); // too many pieces: a row stands for several, and says so
  return rows.map((i, k) => { const more = Math.min(step, kept.length - k * step) - 1; return { from: i + 1, to: k + 1 < rows.length ? rows[k + 1] : lines.length, name: lines[i].trim().replace(/\s*[{(]\s*$/, '').slice(0, 90) + (more ? ` … and ${more} more` : '') }; });
}
export const mapText = (rows) => rows.map((r) => `${r.from}-${r.to} ${r.name}`).join('\n');
// The first lines of a text, as it has them.
export function head(text) {
  const lines = text.split('\n').slice(0, HEAD_LINES);
  while (lines.length > 1 && lines.join('\n').length > HEAD_CHARS) lines.pop();
  return lines.join('\n').length > HEAD_CHARS * 2 ? null : lines.join('\n');
}

// ---- a diff ----
const GENERATED = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|Gemfile\.lock|composer\.lock|Cargo\.lock|poetry\.lock|go\.sum|bun\.lockb?)$|\.min\.(?:js|css)$|\.map$|\.snap$/i;
const GIT = (sub) => new RegExp(String.raw`^git\s+(?:-C\s+(?:"[^"]*"|\S+)\s+|-c\s+\S+\s+|--no-pager\s+)*(?:${sub})\b`);
const DIFF = GIT('diff|show'), BESIDE = GIT('status|diff|show|branch');
// What goes before the diff (a status, a --stat) stays as it is; → 'inside' when something is printed after it.
export function isDiff(command) {
  const parts = partsOf(command);
  return parts.some(([a]) => DIFF.test(a)) && parts.every(([a, ...rest]) => (BESIDE.test(a) || QUIET.test(a)) && rest.every((x) => CUTS.test(x))) && (DIFF.test(parts.at(-1)[0]) ? 'last' : 'inside');
}
// → the files that fit, whole, and the others by their count and their lines in the saved diff; null when it is no diff or it saves too little.
export function trimDiff(text, place = 'last') {
  if (text.length <= DIFF_OVER) return null;
  const lines = text.split('\n'), starts = lines.flatMap((l, i) => (l.startsWith('diff --git ') ? [i] : []));
  if (!starts.length) return null;
  const files = starts.map((s, k) => {
    const to = k + 1 < starts.length ? starts[k + 1] : lines.length - (lines.at(-1) === '' ? 1 : 0), body = lines.slice(s, to), code = body.slice(Math.max(0, body.findIndex((l) => l.startsWith('@@'))));
    return { name: lines[s].match(/ b\/(.+?)"?$/)?.[1] || lines[s].slice(11), from: s + 1, to, text: body.join('\n'), add: code.filter((l) => l[0] === '+').length, del: code.filter((l) => l[0] === '-').length };
  });
  let room = DIFF_ROOM;
  const fits = new Set([...files].sort((a, b) => a.text.length - b.text.length).filter((f) => !GENERATED.test(f.name) && (room -= f.text.length) >= 0));
  const left = files.filter((f) => !fits.has(f));
  const cut = [...lines.slice(0, starts[0]), ...files.filter((f) => fits.has(f)).map((f) => f.text), 'Not shown here:', ...left.map((f) => `${f.name} · +${f.add} -${f.del} · lines ${f.from}-${f.to}`), ...(place === 'inside' ? ['The output ends:', ...lines.slice(-12)] : [])].join('\n');
  return left.length && cut.length < text.length * 0.7 ? cut : null;
}
