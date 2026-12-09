// PreToolUse hook for Bash: refuses commands that break the explorer working rules.
// Hook input is JSON on stdin ({tool_name, tool_input:{command, run_in_background}}). Exit 2 + stderr = blocked.
// `check(command, {background})` is pure: it returns the reason a command is refused, or '' when it is fine.
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const PROTECTED_PORTS = '5173|5198';
const HARNESS_TMP = /^(\/private)?\/tmp\/claude-/;

// drops heredoc bodies and the text inside quotes, so a commit message that mentions a command is not mistaken for it
function stripText(cmd) {
  let s = cmd.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\b/g, ' ');
  s = s.replace(/'[^']*'/g, "''").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  return s;
}
const segments = s => s.split(/&&|\|\||[;&|\n]/).map(x => x.trim()).filter(Boolean);
// the words of a segment, after leading VAR=value assignments and `env`/`command`
function words(seg) {
  const w = seg.split(/\s+/);
  while (w.length && (/^\w+=/.test(w[0]) || w[0] === 'env' || w[0] === 'command')) w.shift();
  return w;
}
const isTmp = p => /^['"]?(\/private)?\/tmp(\/|['"]?$)/.test(p) && !HARNESS_TMP.test(p.replace(/^['"]/, ''));
const WRITERS = new Set(['cp', 'mv', 'touch', 'mkdir', 'tee', 'curl', 'wget', 'dd', 'ln', 'install', 'rsync', 'tar', 'unzip', 'sed', 'git', 'cat']);

export function check(command, { background = false } = {}) {
  if (typeof command !== 'string' || !command.trim()) return '';
  const plain = stripText(command);
  const noHeredoc = command.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\b/g, ' ');

  for (const seg of segments(plain)) {
    const w = words(seg);
    // git [-c k=v | -C dir]... add / stash
    if (w[0] === 'git') {
      let i = 1;
      while (i < w.length && (w[i] === '-c' || w[i] === '-C')) i += 2;
      while (i < w.length && w[i].startsWith('-')) i++;
      const sub = w[i], rest = w.slice(i + 1);
      if (sub === 'add' && rest.some(a => a === '-A' || a === '--all' || a === '.' || a === './' || a === '*'))
        return 'Blocked: `git add -A` / `git add .` stages other sessions\' files. Stage your own paths by name (`git add <path> <path>`).';
      if (sub === 'stash' && (rest.length === 0 || rest[0] === 'pop' || rest[0].startsWith('-') || rest[0] === 'save'))
        return 'Blocked: a bare `git stash` / `git stash pop` touches the stash shared by every worktree. Make a temporary WIP commit instead, or use `git stash push -u -m <tag>` then `git stash apply <sha>`.';
    }
    if (w[0] === 'npm' && ['install', 'i', 'add', 'ci'].includes(w[1]))
      return 'Blocked: never `npm install` (or i/add/ci) outside the integ worktree; node_modules is a shared symlink. Ask the main session if a dependency is missing.';
  }

  // writes to /tmp (the harness's own scratch under /tmp/claude-* is fine)
  const redirect = /(?:^|[^<])>>?\s*(['"]?(?:\/private)?\/tmp\/[^\s'"]*)/g;
  for (const m of noHeredoc.matchAll(redirect)) if (isTmp(m[1])) return tmpMsg();
  for (const seg of segments(noHeredoc)) {
    const w = words(seg);
    if (w[0] === 'mktemp' && !w.slice(1).some(a => a.includes('/')) && !w.includes('-p') && !w.includes('--tmpdir'))
      return tmpMsg('`mktemp` without a path writes to the system temp folder.');
    if (w[0] === 'mktemp' && w.slice(1).some(isTmp)) return tmpMsg();
    if (WRITERS.has(w[0]) && w.slice(1).some(isTmp)) {
      if (w[0] === 'cat' || w[0] === 'sed' || w[0] === 'git') continue; // reads (writes by redirect are caught above)
      return tmpMsg();
    }
    if (w.some((a, i) => /^(-o|--out|--output|--outdir|--out-dir|--dir)$/.test(a) && w[i + 1] && isTmp(w[i + 1]))) return tmpMsg();
    if (w.some(a => /^(--out|--output|--outdir|--out-dir|of|TMPDIR)=/.test(a) && isTmp(a.split('=')[1] || ''))) return tmpMsg();
  }

  // killing the owner's dev server (5173) or the places-map server (5198)
  const killish = /\b(kill|killall|pkill)\b|\bfuser\b[^|;&\n]*-k/;
  const portRef = new RegExp(`(lsof[^|;&\\n]*:\\s*(${PROTECTED_PORTS})\\b)|(\\bfuser\\b[^|;&\\n]*\\b(${PROTECTED_PORTS})/tcp)`);
  const killPort = new RegExp(`\\b(kill|killall)\\b[^|;&\\n]*\\b(${PROTECTED_PORTS})\\b`);
  const pkillPort = new RegExp(`\\b(pkill|killall)\\b[^|;&\\n]*\\b(${PROTECTED_PORTS})\\b`);
  if (killish.test(noHeredoc) && (portRef.test(noHeredoc) || killPort.test(plain) || pkillPort.test(noHeredoc)))
    return 'Blocked: port 5173 (the owner\'s dev server) and 5198 (places-map) must never be stopped. Stop only servers you started, by their own PID.';

  // a background command that is only a sleep (repeated sleeps piled up before; use one `until <done>; do sleep 5; done`)
  if (background && /^\s*sleep\s+[\d.]+[smhd]?\s*($|[;&|])/.test(plain) && !/\b(until|while|for)\b/.test(plain))
    return 'Blocked: a background command that is only `sleep N`. Start ONE background command that exits when the job ends (`until <done>; do sleep 5; done`) and wait to be told when it exits.';
  return '';
}

function tmpMsg(extra = '') {
  return `Blocked: nothing goes in /tmp. ${extra} Use the scratchpad path the harness gave you, or the repo's checks folder (.claude/worktrees/checks/ for shots, chrome-tmp for Chrome's TMPDIR).`.replace('  ', ' ');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', d => { raw += d; });
  process.stdin.on('end', () => {
    let msg = '';
    try {
      const input = JSON.parse(raw);
      if (input.tool_name === 'Bash') msg = check(input.tool_input?.command, { background: !!input.tool_input?.run_in_background });
    } catch { /* unreadable input: never block */ }
    if (msg) { console.error(msg); process.exit(2); }
    process.exit(0);
  });
}
