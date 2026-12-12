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
  --strict        Exit 1 on ANY finding (default: exit 1 on HIGH only)
  --no-color      Disable ANSI colors
  --list          List detected harnesses and config/skill locations, then exit
  --help          Show this help
  --version       Show version

Exit codes:
  0  clean (or only MEDIUM/INFO findings without --strict)
  1  at least one HIGH finding (or any finding with --strict)
  2  usage error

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
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--strict') opts.strict = true;
    else if (a === '--no-color') opts.color = false;
    else if (a === '--list') opts.list = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--version' || a === '-V') opts.version = true;
    else if (a === '--md') opts.md = argv[++i] || 'clawguard-report.md';
    else if (a === '--path') opts.paths.push(argv[++i] || process.cwd());
    else if (a.startsWith('--md=')) opts.md = a.slice(5);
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

  const result = scanAll({ paths: opts.paths });

  if (opts.list) {
    process.stdout.write(renderJson(result, { pretty: true }));
    process.exit(0);
  }

  if (opts.json) {
    process.stdout.write(renderJson(result));
  } else {
    process.stdout.write(renderTerminal(result, { color: opts.color && !process.env.NO_COLOR }));
    if (opts.md) {
      const fs = require('fs');
      fs.writeFileSync(opts.md, renderMarkdown(result), 'utf8');
      process.stdout.write(`\nMarkdown report written to ${opts.md}\n`);
    }
  }

  const high = result.findings.some((f) => f.severity === 'high');
  const any = result.findings.length > 0;
  process.exit(opts.strict ? (any ? 1 : 0) : high ? 1 : 0);
}

main();