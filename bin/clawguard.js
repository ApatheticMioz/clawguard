#!/usr/bin/env node
'use strict';

const { scanAll } = require('../src/scan');
const { renderTerminal, renderJson, renderMarkdown } = require('../src/render');

const HELP = `clawguard — security scanner for AI agent harnesses, MCP servers, and skills

You gave your AI a shell. ClawGuard checks what it can reach.

Usage:
  clawguard [options]

Options:
  --path <dir>    Also scan this project directory (default: current directory)
  --json          Machine-readable JSON output
  --md <file>     Write a markdown report to <file> (also prints summary)
  --save          Write findings baseline to .clawguard-baseline.json and exit
  --diff <file>   Compare against a baseline file; report new/resolved findings
  --history       Audit git history of committed agent configs (CG020)
  --base <ref>    With --history: only commits since <ref> (PR mode)
  --probe         Spawn stdio MCP servers, hash tool definitions (CG021)
  --ignore <file> Suppressions file (default: ./.clawguardignore if present)
  --no-home       Project-only scan: skip all home-level configs, skills, instruction docs and env files (CI determinism)
  --strict        Exit 1 on ANY finding (default: exit 1 on HIGH only)
  --fail-on <lvl> Exit 1 at or above <lvl> (high|med|info|none)
  --no-color      Disable ANSI colors
  --list          List detected harnesses and config/skill locations, then exit
  --help          Show this help
  --version       Show version

Exit codes:
  0  clean (or only MEDIUM/INFO findings without --strict; or no drift with --diff)
  1  at least one HIGH finding (or any finding with --strict)
  2  usage or unreadable-baseline error
  3  new findings since the --diff baseline (drift gate)

Docs: https://apatheticmioz.github.io/clawguard/
`;

function parseArgs(argv) {
  const opts = {
    paths: [process.cwd()],
    json: false,
    md: null,
    strict: false,
    color: true,
    list: false,
    help: false,
    version: false,
    save: false,
    sarif: false,
    history: false,
    base: null,
    probe: false,
    failOn: null,
    diff: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--strict') opts.strict = true;
    else if (a === '--no-color') opts.color = false;
    else if (a === '--list') opts.list = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-V') opts.version = true;
    else if (a === '--save') opts.save = true;
    else if (a === '--history') opts.history = true;
    else if (a === '--base') opts.base = argv[++i] || null;
    else if (a === '--probe') opts.probe = true;
    else if (a === '--ignore') opts.ignore = argv[++i] || null;
    else if (a === '--no-home') opts.noHome = true;
    else if (a === '--sarif') opts.sarif = true;
    else if (a === '--fail-on') opts.failOn = argv[++i] || 'high';
    else if (a === '--md') opts.md = argv[++i] || 'clawguard-report.md';
    else if (a === '--diff') opts.diff = argv[++i] || '.clawguard-baseline.json';
    else if (a === '--path') opts.paths.push(argv[++i] || process.cwd());
    else if (a.startsWith('--md=')) opts.md = a.slice(5);
    else if (a.startsWith('--diff=')) opts.diff = a.slice(7);
    else if (a.startsWith('--path=')) opts.paths.push(a.slice(7));
    else {
      process.stderr.write(`clawguard: unknown option "${a}" (try --help)\n`);
      process.exit(2);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(HELP);
    process.exit(0);
  }
  if (opts.version) {
    const { version } = require('../package.json');
    process.stdout.write(`clawguard v${version}\n`);
    process.exit(0);
  }

  const result = scanAll({ paths: opts.paths, noHome: !!opts.noHome });

  if (opts.failOn && !['high', 'med', 'info', 'none'].includes(opts.failOn)) {
    process.stderr.write(`clawguard: --fail-on expects high|med|info|none, got "${opts.failOn}"\n`);
    process.exit(2);
  }
  if (opts.base && !opts.history) {
    process.stderr.write('clawguard: --base only applies with --history\n');
    process.exit(2);
  }

  if (opts.history) {
    const { scanHistory } = require('../src/scan');
    result.findings = result.findings.concat(scanHistory({ paths: opts.paths, base: opts.base }));
  }

  if (opts.probe) {
    const { probe } = require('../src/probe');
    result.findings = result.findings.concat(probe({ paths: opts.paths }));
  }

  // suppressions: acknowledge known findings instead of drowning in them.
  // Baselines (--save) record PRE-suppression findings so narrowing the ignore
  // file later does not masquerade as new drift.
  const preSuppression = result.findings;
  const supFile = opts.ignore || ['.clawguardignore', ...opts.paths.map((p) => require('path').join(p, '.clawguardignore'))].find((f) => require('fs').existsSync(f)) || null;
  if (supFile) {
    const { loadSuppressions, applySuppressions } = require('../src/suppress');
    const { entries, file } = loadSuppressions(supFile);
    if (entries.length) {
      const applied = applySuppressions(result.findings, entries);
      result.findings = applied.kept;
      result.meta.suppressed = applied.suppressed.length;
      result.meta.suppressionsFile = file;
    }
  }

  if (opts.sarif) {
    const { renderSarif } = require('../src/render');
    process.stdout.write(JSON.stringify(renderSarif(result), null, 2) + '\n');
    process.exit(0);
  }

  if (opts.save) {
    const fs = require('fs');
    const path = require('path');
    const file = path.resolve(process.cwd(), '.clawguard-baseline.json');
    const baseline = {
      savedAt: new Date().toISOString(),
      version: result.meta.version,
      findings: preSuppression.map((f) => ({
        rule: f.rule,
        harness: f.harness,
        location: f.location,
        detail: f.detail,
      })),
    };
    fs.writeFileSync(file, JSON.stringify(baseline, null, 2) + '\n');
    process.stdout.write(`baseline saved: ${file} (${baseline.findings.length} findings)\n`);
    process.exit(0);
  }

  if (opts.diff) {
    const fs = require('fs');
    let base;
    try {
      base = JSON.parse(fs.readFileSync(opts.diff, 'utf8'));
    } catch (e) {
      process.stderr.write(`clawguard: cannot read baseline "${opts.diff}": ${e.message}\n`);
      process.exit(2);
    }
    const key = (f) => [f.rule, f.harness, f.location].join('|');
    const cur = new Set(result.findings.map(key));
    const oldSet = new Set((base.findings || []).map(key));
    const added = result.findings.filter((f) => !oldSet.has(key(f)));
    const resolved = (base.findings || []).filter((f) => !cur.has(key(f)));
    const unchanged = result.findings.length - added.length;
    if (opts.json) {
      process.stdout.write(JSON.stringify({ baseline: base.savedAt || null, added, resolved, unchanged }, null, 2) + '\n');
    } else {
      const dim = '\x1b[90m';
      const red = '\x1b[31m';
      const grn = '\x1b[32m';
      const rst = '\x1b[0m';
      const out = [];
      out.push(`clawguard diff vs ${opts.diff} (baseline saved ${base.savedAt || 'unknown'})`);
      out.push(`${red}+ ${added.length} new${rst}   ${grn}- ${resolved.length} resolved${rst}   ${dim}= ${unchanged} unchanged${rst}`);
      for (const f of added) out.push(`  ${red}NEW  ${f.rule}${rst} [${f.harness}] ${f.location}${f.detail ? ' — ' + f.detail : ''}`);
      for (const f of resolved) out.push(`  ${grn}GONE ${f.rule}${rst} [${f.harness}] ${f.location}`);
      process.stdout.write(out.join('\n') + '\n');
    }
    process.exit(added.length > 0 ? 3 : 0);
  }

  if (opts.list) {
    process.stdout.write(renderJson(result, { pretty: true }));
    process.exit(0);
  }

  if (opts.json) {
    process.stdout.write(renderJson(result));
  } else {
    process.stdout.write(renderTerminal(result, { color: opts.color && !process.env.NO_COLOR }));
    if (result.meta.suppressed) {
      process.stdout.write(`\x1b[90msuppressed ${result.meta.suppressed} finding(s) via ${result.meta.suppressionsFile}\x1b[0m\n`);
    }
    if (opts.md) {
      const fs = require('fs');
      fs.writeFileSync(opts.md, renderMarkdown(result), 'utf8');
      process.stdout.write(`\nMarkdown report written to ${opts.md}\n`);
    }
    const bf = require('path').resolve(process.cwd(), '.clawguard-baseline.json');
    if (require('fs').existsSync(bf)) {
      try {
        const b = JSON.parse(require('fs').readFileSync(bf, 'utf8'));
        const age = b.savedAt ? Math.floor((Date.now() - new Date(b.savedAt).getTime()) / 86400000) : null;
        process.stdout.write(`\nbaseline present: ${(b.findings || []).length} findings grandfathered${age !== null && age > 30 ? ` (baseline is ${age} days old - re-save or re-review)` : ''} - run --diff to gate new drift\n`);
      } catch { /* ignore unreadable baseline */ }
    }
  }

  const high = result.findings.some((f) => f.severity === 'high');
  const any = result.findings.length > 0;
  let exit;
  if (opts.strict) exit = any ? 1 : 0;
  else if (opts.failOn === 'none') exit = 0;
  else if (opts.failOn) {
    const rank = { high: 3, med: 2, info: 1 };
    const thr = rank[opts.failOn];
    exit = thr && result.findings.some((f) => rank[f.severity] >= thr) ? 1 : 0;
  } else exit = high ? 1 : 0;
  process.exit(exit);
}

main();