'use strict';
// Suppressions: let teams acknowledge known findings instead of drowning in them.
// File format (one entry per line, # comments allowed):
//   CG010                 suppress this rule everywhere
//   CG010:skills/**       suppress this rule for matching locations
//   skills/deploy/**      suppress any rule for matching locations
const fs = require('fs');

function parseSuppressions(text) {
  const entries = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let rule = null;
    let glob = null;
    if (line.includes(':')) {
      const [r, g] = line.split(':');
      rule = (r || '').trim() || null;
      glob = g ? g.trim() : null;
    } else if (/^CG\d+$/i.test(line)) {
      rule = line;
    } else {
      // path-only entry: the whole line is a location glob
      glob = line;
    }
    entries.push({ rule, glob, re: glob ? globToRe(glob) : null });
  }
  return entries;
}

function globToRe(g) {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp('(^|.*/)' + re + '$');
}

const norm = (p) => String(p || '').replace(/\\/g, '/');

function applySuppressions(findings, entries) {
  if (!entries || !entries.length) return { kept: findings, suppressed: [] };
  const kept = [];
  const suppressed = [];
  for (const f of findings) {
    const loc = norm(f.location);
    const hit = entries.some((e) => (!e.rule || e.rule === f.rule) && (!e.re || e.re.test(loc)));
    (hit ? suppressed : kept).push(f);
  }
  return { kept, suppressed };
}

function loadSuppressions(file) {
  try {
    return { entries: parseSuppressions(fs.readFileSync(file, 'utf8')), file };
  } catch {
    return { entries: [], file };
  }
}

module.exports = { parseSuppressions, applySuppressions, loadSuppressions, globToRe };