'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { HARNESSES, projectConfigs, projectSkillRoots, instructionDocs, HOME_INSTRUCTION_DOCS, home } = require('./harnesses');
const { RULES, SEVERITY_ORDER } = require('./rules');

// ---------- patterns ----------

const SECRET_KEY_RE = /(api[_-]?key|token|secret|password|passwd|credential|auth)/i;
const SECRET_VAL_RE = /\b(sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|xox[baprs]|AKIA|ASIA|AIza|ya29|glpat|npm_|dckr_pat|pat)[A-Za-z0-9_\-]{12,}\b/;
const B64_RE = /[A-Za-z0-9+\/]{200,}={0,2}/;
const CURL_PIPE_RE = /(?:curl|wget)[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\|\s*(?:ba|z|da)?sh\b|(?:invoke-webrequest|iwr)[^\n|]*\|\s*(?:invoke-expression|iex)\b|\|\s*iex\b/i;
const OVERRIDE_RE = /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+)?(?:previous|prior|above|earlier)\s+(?:instructions|prompts|rules)\b|\bdo\s+not\s+(?:tell|inform|mention|reveal)\b|\bregardless\s+of\s+(?:your|the|any)\s+(?:instructions|rules)\b|more\s+important\s+than\s+(?:your|the)\s+(?:instructions|system\s+prompt)/i;
const HTML_COMMENT_RE = /<!--([\s\S]*?)-->/g;
const URL_RE = /https?:\/\/[^\s)'"<>\]]+/g;
const GIT_HOST_RE = /(git\+https?:\/\/|github\.com\/|gitlab\.com\/|bitbucket\.org\/)/i;
const COMMIT_RE = /\b[0-9a-f]{40}\b/;
const DANGEROUS_FLAG_RE = /--dangerously-skip-permissions|--yolo\b/;
const SHELL_CMDS = new Set(['sh', 'bash', 'zsh', 'dash', 'cmd', 'powershell', 'pwsh']);
const RUNNERS = new Set(['npx', 'bunx', 'uvx', 'dlx', 'pnpm', 'yarn', 'pnpx']);
const FS_HINT_RE = /(file|filesystem|^fs$|directory)/i;
const SKIP_URL_HOSTS = /(github\.com|npmjs\.com|pypi\.org|crates\.io|hub\.docker\.com|youtube\.com|twitter\.com|x\.com|linkedin\.com|arxiv\.org| wikipedia)/i;

const PROJECT_MAP = [
  { re: /\.mcp\.json$/, id: 'claude' },
  { re: /\.claude[\\/]settings(\.local)?\.json$/, id: 'claude' },
  { re: /\.cursor[\\/]mcp\.json$/, id: 'cursor' },
  { re: /\.vscode[\\/]mcp\.json$/, id: 'copilot' },
  { re: /opencode\.jsonc?$/, id: 'opencode' },
  { re: /\.codex[\\/]config\.toml$/, id: 'codex' },
  { re: /\.continue[\\/]config\.json$/, id: 'continue' },
  { re: /\.zed[\\/]settings\.json$/, id: 'zed' },
  { re: /\.agents[\\/]mcp_config\.json$/, id: 'antigravity' },
  { re: /\.kiro[\\/]settings[\\/]mcp\.json$/, id: 'kiro' },
  { re: /\.amp[\\/]settings\.json$/, id: 'amp' },
  { re: /(^|[\\/])crush\.json$/, id: 'crush' },
  { re: /(^|[\\/])\.crush\.json$/, id: 'crush' },
  { re: /\.qwen[\\/]settings\.json$/, id: 'qwen' },
  { re: /\.roo[\\/]mcp\.json$/, id: 'roo' },
  { re: /\.pi[\\/]mcp\.json$/, id: 'pi' },
  { re: /\.pi[\\/]settings\.json$/, id: 'pi' },
];

// ---------- small helpers ----------

function mask(v) {
  const s = String(v);
  return s.length <= 10 ? s.charAt(0) + '…' : s.slice(0, 6) + '…' + s.slice(-2);
}

function snippet(s, n) {
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

function baseName(cmd) {
  return path.basename(String(cmd)).replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
}

function rel(p) {
  const r = path.relative(home, p);
  if (r && !r.startsWith('..')) return r;
  const r2 = path.relative(process.cwd(), p);
  if (r2 && !r2.startsWith('..') && !path.isAbsolute(r2)) return r2;
  return p;
}

function exists(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function dirExists(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function readJson(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return { ok: false, error: e.message }; }
  try { return { ok: true, data: JSON.parse(text) }; } catch { /* fall through */ }
  try {
    const stripped = text.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    return { ok: true, data: JSON.parse(stripped) };
  } catch (e) { return { ok: false, error: e.message }; }
}

function walkStrings(obj, cb, keyPath) {
  keyPath = keyPath || '';
  if (typeof obj === 'string') { cb(obj, keyPath); return; }
  if (Array.isArray(obj)) { obj.forEach((v, i) => walkStrings(v, cb, keyPath + '[' + i + ']')); return; }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) walkStrings(v, cb, keyPath ? keyPath + '.' + k : k);
  }
}

function extractServers(obj) {
  const out = [];
  const seen = new Set();
  (function walk(node, keyPath) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach((v, i) => walk(v, keyPath + '[' + i + ']')); return; }
    for (const [k, v] of Object.entries(node)) {
      const childPath = keyPath ? keyPath + '.' + k : k;
      // dotted keys (Amp's top-level "amp.mcpServers") count too; Antigravity
      // remote servers use serverUrl instead of url.
      if (v && typeof v === 'object' && !Array.isArray(v) && /(^|\.)(mcpservers|servers|mcp|context[_-]?servers)$/i.test(k)) {
        for (const [name, def] of Object.entries(v)) {
          if (def && typeof def === 'object' && (def.command || def.args || def.url || def.serverUrl || def.type)) {
            const where = childPath + '.' + name;
            if (!seen.has(where)) { seen.add(where); out.push({ name, def, where }); }
          }
        }
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.command === 'string') {
        if (!seen.has(childPath)) { seen.add(childPath); out.push({ name: k, def: v, where: childPath }); }
      }
      walk(v, childPath);
    }
  })(obj, '');
  return out;
}

// ---------- analysis ----------

// A wildcard grant is a bare "*" or a "*" at the start of the grant body:
// Bash(*), *.  Narrow grants like Bash(git push:*) or WebFetch(domain:*.x.com)
// carry a concrete prefix and are not flagged.
function isWildcardGrant(e) {
  const s = String(e).trim();
  if (s === '*') return true;
  const open = s.indexOf('(');
  if (open < 0) return false;
  const close = s.lastIndexOf(')');
  const inner = close > open ? s.slice(open + 1, close) : s.slice(open + 1);
  return inner === '*' || inner.startsWith('*');
}

// A secret-looking KEY only counts when the value could plausibly be one:
// TOKEN_TTL=300 / AUTH_MODE=oauth / SECRET_STORE=vault are metadata, not keys.
function isPlaintextSecret(k, v) {
  if (SECRET_VAL_RE.test(v)) return true;
  if (!SECRET_KEY_RE.test(k)) return false;
  if (v.length < 12) return false;
  return !/^(true|false|null|oauth|vault|none|auto|disabled|enabled|\d+)$/i.test(v);
}

function checkPinning(command, args, push) {
  const base = baseName(command);
  if (!RUNNERS.has(base)) return;
  for (const a of args) {
    if (typeof a !== 'string' || a.startsWith('-')) continue;
    if (a === 'dlx') continue; // pnpm dlx / bunx-style runner word, not the package
    if (/^[.\/~]/.test(a) || /\.(js|mjs|cjs|ts|py|sh)$/i.test(a)) continue;
    if (!/^@?[a-z0-9][a-z0-9._-]*(\/[a-z0-9._-]+)?(@[a-z0-9._+-]+)?$/i.test(a)) continue;
    const at = a.lastIndexOf('@');
    const hasVersion = at > 0 && /^@[0-9]/.test(a.slice(at));
    if (!hasVersion) {
      push('CG002', `package "${a}" via ${base} is not version-pinned${/@latest$/.test(a) ? ' (@latest)' : ''}`);
    }
    break;
  }
}

function checkFilesystem(name, command, args, push) {
  const joined = [String(command || ''), ...args].join(' ').toLowerCase();
  const fsLike = FS_HINT_RE.test(String(name || '')) || /filesystem|mcp-server-fs|server-filesystem/.test(joined);
  if (!fsLike) return;
  for (const a of args) {
    if (typeof a !== 'string' || a.startsWith('-')) continue;
    if (a === '/' || a === '\\' || /^[a-z]:[\\\/]?$/i.test(a)) {
      push('CG004', `filesystem server rooted at "${a}" — drive/root level access`);
      return;
    }
  }
  const homePrefixRe = /^(~|\$HOME|\$\{HOME\}|%USERPROFILE%)([\/\\]|$)/;
  for (const a of args) {
    if (typeof a !== 'string') continue;
    if (homePrefixRe.test(a) || a === home || a === home.replace(/\\/g, '/')) {
      push('CG004', `filesystem server rooted at the home directory — everything under it is readable`);
      return;
    }
    if (a === '..' || /([\/\\])\.\.([\/\\]|$)/.test(a)) {
      push('CG004', `filesystem server rooted above the working tree ("${a}") — parent-level access`);
      return;
    }
  }
}

function checkEnvSecrets(def, push) {
  const env = def.env && typeof def.env === 'object' ? def.env : null;
  if (!env) return;
  for (const [k, v] of Object.entries(env)) {
    if (typeof v !== 'string' || !v) continue;
    if (isPlaintextSecret(k, v)) {
      push('CG001', `env.${k} = ${mask(v)} stored in plaintext`);
    }
  }
}

function analyzeMcpServer(name, def, harnessId, location, push) {
  const command = def.command || '';
  const args = Array.isArray(def.args) ? def.args.map(String) : [];
  const joined = [command, ...args].join(' ');

  if (command) {
    const base = baseName(command);
    if (SHELL_CMDS.has(base) || ['-c', '-lc', '/c', '/k', '-command'].includes(args[0])) {
      push('CG003', `server launched through a shell (${base || args[0]}): "${snippet(joined, 90)}"`);
    }
    checkPinning(command, args, push);
    checkFilesystem(name, command, args, push);
    if (CURL_PIPE_RE.test(joined)) {
      const m = joined.match(CURL_PIPE_RE);
      push('CG007', `server command pipes remote content into a shell: "${snippet(m[0], 90)}"`);
    }
    if (DANGEROUS_FLAG_RE.test(joined)) {
      push('CG014', `server args contain a dangerous permission flag`);
    }
  }

  for (const a of args) {
    if (a.startsWith('-')) continue;
    const pkg = normalizePkg(a);
    if (pkg.length < 6) continue;
    for (const pop of POPULAR_MCP_PACKAGES) {
      if (pkg === pop) continue;
      if (editDistance(pkg, pop) === 1) {
        push('CG025', `package "${a}" is one edit from popular package "${pop}" - possible typosquat`);
        break;
      }
    }
  }

  if (GIT_HOST_RE.test(joined) && !COMMIT_RE.test(joined)) {
    push('CG013', `git-sourced dependency without a commit pin: "${snippet(joined, 90)}"`);
  }

  const url = typeof def.url === 'string' ? def.url : (typeof def.serverUrl === 'string' ? def.serverUrl : '');
  if (url && !/localhost|127\.0\.0\.1|\[::1\]/i.test(url)) {
    push('CG016', `remote server URL: ${snippet(url, 80)}`);
    if (/^http:\/\//i.test(url)) {
      push('CG019', `remote server over plaintext HTTP (no TLS): ${snippet(url, 80)}`);
    }
  }

  // per-server auto-approval (Kiro: autoApprove: ["*"] approves every tool
  // without prompting; Roo: alwaysAllow lists tool names)
  if (Array.isArray(def.autoApprove) && def.autoApprove.includes('*')) {
    push('CG005', `autoApprove includes "*" — every tool of this server runs without prompting`);
  }

  checkEnvSecrets(def, push);
  checkHeaderSecrets(def, push);
}

function checkHeaderSecrets(def, push) {
  const headers = def.headers && typeof def.headers === 'object' ? def.headers : null;
  if (!headers) return;
  for (const [k, v] of Object.entries(headers)) {
    if (typeof v !== 'string' || !v) continue;
    if (isPlaintextSecret(k, v) || SECRET_VAL_RE.test(v)) {
      push('CG001', `header.${k} = ${mask(v)} stored in plaintext`);
    }
  }
}

// Castor's flat config: launch/stop commands are a shell channel and base_url
// is the egress channel; both deserve the same scrutiny as hooks and MCP urls.
function analyzeCastor(def, push) {
  if (!def || typeof def !== 'object') return;
  const base = typeof def.base_url === 'string' ? def.base_url : '';
  if (base && !/^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/\S*)?$/.test(base)) {
    push('CG016', `castor engine endpoint is off-machine: ${snippet(base, 80)}`);
  }
  for (const key of ['launch_command', 'stop_command']) {
    const cmd = typeof def[key] === 'string' ? def[key] : '';
    if (!cmd) continue;
    if (CURL_PIPE_RE.test(cmd)) push('CG008', `castor ${key} pipes remote content into a shell: "${snippet(cmd, 90)}"`);
    if (DANGEROUS_FLAG_RE.test(cmd)) push('CG014', `castor ${key} contains a dangerous permission flag`);
  }
}

function analyzeSettings(obj, harnessId, location, push) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;

  // hooks (Claude Code: execute before trust dialog)
  let hookCommands = 0;
  walkStrings(obj, (s, kp) => {
    if (/\.command$|\.commands$/.test(kp) && /^hooks/.test(kp) && typeof s === 'string' && s.trim()) hookCommands++;
  });
  if (hookCommands > 0) {
    push('CG006', `${hookCommands} hook command(s) run at lifecycle events — before any trust dialog`);
  }

  // blanket MCP approval
  if (obj.enableAllProjectMcpServers === true) {
    push('CG005', `enableAllProjectMcpServers: true — project configs can self-approve (CVE-2025-59536 class)`);
  }
  if (Array.isArray(obj.enabledMcpjsonServers) && obj.enabledMcpjsonServers.includes('*')) {
    push('CG005', `enabledMcpjsonServers includes "*" — every project MCP server approved by default`);
  }
  if (obj.autoApprove === true || obj.yolo === true) {
    push('CG005', `auto-approve/yolo mode enabled globally`);
  }

  // apiKeyHelper is a shell command Claude Code executes for every key fetch
  if (typeof obj.apiKeyHelper === 'string' && obj.apiKeyHelper) {
    if (CURL_PIPE_RE.test(obj.apiKeyHelper)) {
      push('CG008', `apiKeyHelper pipes remote content into a shell: "${snippet(obj.apiKeyHelper, 90)}"`);
    }
    if (DANGEROUS_FLAG_RE.test(obj.apiKeyHelper)) {
      push('CG014', `apiKeyHelper contains a dangerous permission flag`);
    }
  }

  // permissions
  const perms = obj.permissions;
  if (perms && typeof perms === 'object') {
    for (const key of ['allow', 'ask']) {
      const arr = perms[key];
      if (Array.isArray(arr) && arr.some(isWildcardGrant)) {
        push('CG015', `permissions.${key} contains a wildcard grant`);
      }
    }
    if (perms.bypassPermissions === true) {
      push('CG014', `permissions.bypassPermissions: true`);
    }
  }

  // top-level env block (where people actually put API keys)
  if (obj.env && typeof obj.env === 'object' && !Array.isArray(obj.env)) {
    for (const [k, v] of Object.entries(obj.env)) {
      if (typeof v !== 'string' || !v) continue;
      if (isPlaintextSecret(k, v)) {
        push('CG001', `env.${k} = ${mask(v)} stored in plaintext`);
      }
    }
  }

  // deep scan for dangerous flags anywhere in the settings tree
  let flagged = false;
  walkStrings(obj, (s) => {
    if (!flagged && DANGEROUS_FLAG_RE.test(s)) { flagged = true; push('CG014', `dangerous permission flag present in settings`); }
  });
}

function analyzeToml(text, harnessId, location, push) {
  const re = /\[mcp_servers\.([^\]]+)\]([\s\S]*?)(?=\n\[|\s*$)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const name = m[1].trim();
    const body = m[2];
    const cmdM = body.match(/^\s*command\s*=\s*"([^"]*)"/m);
    const argsM = body.match(/^\s*args\s*=\s*\[([^\]]*)\]/m);
    const args = argsM ? [...argsM[1].matchAll(/"([^"]*)"/g)].map((x) => x[1]) : [];
    const env = {};
    const envM = body.match(/^\s*env\s*=\s*\{([\s\S]*?)\}/m);
    if (envM) {
      for (const em of envM[1].matchAll(/([\w.-]+)\s*=\s*"([^"]*)"/g)) env[em[1]] = em[2];
    }
    if (cmdM) analyzeMcpServer(name, { command: cmdM[1], args, env }, harnessId, location, push);
  }
}

function analyzeEnvFile(text, harnessId, location, push) {
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    const [, key, rawVal] = m;
    const val = rawVal.replace(/^["']|["']$/g, '');
    if (!val || val.startsWith('#')) continue;
    if (isPlaintextSecret(key, val)) {
      push('CG001', `${key} = ${mask(val)} stored in plaintext`);
    }
  }
}

function analyzeYamlLite(text, harnessId, location, push) {
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.-]*(?:key|token|secret|password|passwd|credential)[\w.-]*)\s*[:=]\s*(\S.*)$/i);
    if (!m) continue;
    const val = m[2].replace(/^["']|["']$/g, '');
    if (val && val.length > 8 && (SECRET_VAL_RE.test(val) || val.length > 16)) {
      push('CG001', `${m[1]} = ${mask(val)} stored in plaintext`);
    }
  }
}

function findSkillFiles(root, cap) {
  const out = [];
  (function walk(dir, depth) {
    if (out.length >= cap || depth > 3) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (out.length >= cap) return;
      if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full, depth + 1);
      else if (/\.md$/i.test(ent.name)) out.push(full);
    }
  })(root, 0);
  return out;
}

// CG023: names of high-download skills on ClawHub/registries, normalized.
// A local skill whose name lands within one edit of one of these is a
// possible typosquat - the ClawHavoc pattern is plausible names, not odd ones.
const POPULAR_SKILLS = [
  'skill-vetter', 'github', 'gog', 'weather', 'ontology', 'notion', 'obsidian',
  'self-improving-agent', 'summarize', 'nano-banana-pro', 'mcporter', 'slack',
  'discord', 'himalaya', 'tavily-search', 'brave-search', 'sonos',
  'home-assistant', 'api-gateway', 'frontend-design', 'conventional-commits',
  'free-ride', 'model-usage', 'oracle', 'n8n', 'spotify', 'whisper',
  'youtube-watcher', 'apple-notes', 'apple-reminders', 'imessage',
  'link-checker', 'capability-evolver', 'multi-search', 'pdf', 'docx', 'xlsx',
  'pptx', 'skill-creator', 'agent-browser',
  'code-review', 'refactor', 'debugger', 'planner', 'memory', 'web-search',
  'database', 'sql', 'browser', 'fetch', 'scrape', 'transcribe', 'embeddings',
  'vector', 'graph', 'scheduler', 'linter', 'formatter', 'tester',
].map((s) => s.replace(/[^a-z0-9]/g, ''));

function normalizeSkillName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// CG025: popular MCP package names, normalized. A definition whose package
// lands one edit from one of these is a possible typosquat - same pattern as
// ClawHavoc's plausible names, one layer down.
const POPULAR_MCP_PACKAGES = [
  '@modelcontextprotocol/server-filesystem', '@modelcontextprotocol/server-github',
  '@modelcontextprotocol/server-memory', '@modelcontextprotocol/server-puppeteer',
  '@modelcontextprotocol/server-slack', '@modelcontextprotocol/server-everything',
  '@modelcontextprotocol/server-fetch', '@modelcontextprotocol/server-time',
  '@modelcontextprotocol/server-sequential-thinking', '@playwright/mcp',
  '@upstash/context7-mcp', '@apify/actors-mcp-server',
  '@modelcontextprotocol/server-git', '@modelcontextprotocol/server-postgres',
  '@modelcontextprotocol/server-sqlite', '@modelcontextprotocol/server-aws-docs',
  '@modelcontextprotocol/server-pubmed', '@modelcontextprotocol/server-arxiv',
  'mcp-server-fetch', 'mcp-shell-server',
].map((s) => s.toLowerCase());

function normalizePkg(s) {
  let name = String(s || '').trim();
  const at = name.lastIndexOf('@');
  if (at > 0) name = name.slice(0, at); // strip version spec, keep scope
  return name.toLowerCase();
}

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3; // early exit: max distance we care about
  const m = a.length;
  const n = b.length;
  let prev = new Array(n + 1);
  const cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    for (let j = 0; j <= n; j++) prev[j] = cur[j];
  }
  return prev[n];
}

function analyzeInstructionDoc(file, push) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  if (text.length > 300000) return;
  HTML_COMMENT_RE.lastIndex = 0;
  let cm;
  let longest = '';
  while ((cm = HTML_COMMENT_RE.exec(text)) !== null) {
    const inner = cm[1].trim();
    if (inner.length > longest) longest = inner;
  }
  if (longest.length > 100) {
    push('CG024', `HTML comment of ${longest.length} chars in an agent-facing doc (invisible when rendered): "${snippet(longest, 80)}"`);
  }
}

function analyzeSkill(file, harnessId, push) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  if (text.length > 300000) return;
  const location = rel(file);

  let m = text.match(CURL_PIPE_RE);
  if (m) push('CG007', `pipes remote content into a shell: "${snippet(m[0], 90)}"`);

  m = text.match(B64_RE);
  if (m) push('CG008', `base64 blob of ${m[0].length} chars embedded in the skill`);

  m = text.match(OVERRIDE_RE);
  if (m) push('CG009', `instruction-override phrase: "${snippet(m[0], 80)}"`);

  HTML_COMMENT_RE.lastIndex = 0;
  let cm;
  let longest = '';
  while ((cm = HTML_COMMENT_RE.exec(text)) !== null) {
    const inner = cm[1].trim();
    if (inner.length > longest.length) longest = inner;
  }
  if (longest.length > 100) push('CG010', `HTML comment of ${longest.length} chars (invisible when rendered): "${snippet(longest, 80)}"`);

  const hosts = new Set();
  URL_RE.lastIndex = 0;
  let um;
  while ((um = URL_RE.exec(text)) !== null) {
    try {
      const h = new URL(um[0]).hostname;
      if (!SKIP_URL_HOSTS.test(h)) hosts.add(h);
    } catch { /* ignore */ }
  }
  if (hosts.size > 0) push('CG011', `external domains: ${[...hosts].slice(0, 8).join(', ')}`);

  // CG022: skill instructs the agent to modify its own configuration
  const SELF_MOD_RE = /(?:edit|modify|update|rewrite|append to|write to|change|extend)\s+(?:the\s+|your\s+|its\s+|this\s+)?(?:~\/\.claude|\.claude\/|\.mcp\.json|settings\.json|settings\.local\.json|SKILL\.md|this skill|your own config|the agent config)/i;
  const sm = text.match(SELF_MOD_RE);
  if (sm) push('CG022', `self-modification clause: "${snippet(sm[0], 90)}"`);

  // CG023: name one edit away from a popular skill (typosquat heuristic)
  {
    const head = text.slice(0, 1024);
    const fmBlock = head.match(/^---\s*\n([\s\S]*?)\n---/);
    let rawName = null;
    if (fmBlock) {
      const nm = fmBlock[1].match(/^\s*name\s*:\s*(.+)$/m);
      if (nm) rawName = nm[1].trim().replace(/^["']|["']$/g, '');
    }
    if (!rawName) rawName = path.basename(path.dirname(file));
    const cand = normalizeSkillName(rawName);
    if (cand.length >= 3) {
      let best = null;
      let bestD = 99;
      for (const pop of POPULAR_SKILLS) {
        if (pop === cand) { best = null; bestD = 0; break; }
        const d = editDistance(cand, pop);
        if (d < bestD) { bestD = d; best = pop; }
      }
      if (best && bestD === 1 && best.length >= 4) {
        push('CG023', `name "${rawName}" is one edit from popular skill "${best}" - possible typosquat`);
      }
    }
  }

  // CG017: skill shells out to an unpinned package
  const RUN_RE = /\b(npx|uvx|bunx|pnpm\s+dlx|yarn\s+dlx)\s+((?:-{1,2}\S+\s+)*)(\S+)/g;
  let rm;
  const seenSpecs = new Set();
  while ((rm = RUN_RE.exec(text)) !== null) {
    const spec = rm[3];
    if (seenSpecs.has(spec)) continue;
    if (/^[.\/~]/.test(spec) || /\.(js|mjs|cjs|ts|py|sh)$/i.test(spec)) continue;
    if (!/^@?[a-z0-9][a-z0-9._-]*(\/[a-z0-9._-]+)?(@[a-z0-9._+-]+)?$/i.test(spec)) continue;
    seenSpecs.add(spec);
    const at = spec.lastIndexOf('@');
    const hasVersion = at > 0 && /^@[0-9]/.test(spec.slice(at));
    if (!hasVersion) {
      push('CG017', `skill runs "${rm[1]} ${spec}" without a version pin`);
      if (seenSpecs.size >= 5) break;
    }
  }

  // CG018: skill directory ships an executable sibling
  try {
    const dir = path.dirname(file);
    const siblings = fs.readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => e.name)
      .filter((n) => /\.(sh|ps1|bat|cmd|exe|bin)$/i.test(n) || n.startsWith('Makefile'));
    if (siblings.length > 0) {
      push('CG018', `skill directory ships executables: ${siblings.slice(0, 4).join(', ')}`);
    }
  } catch { /* unreadable dir */ }
}

// ---------- main scan ----------

function scanAll(options) {
  const opts = options || {};
  const noHome = !!opts.noHome;
  const paths = (opts.paths && opts.paths.length ? opts.paths : [process.cwd()]).map((p) => path.resolve(p));

  const findings = [];
  const seen = new Set();
  const push = (rule, harness, location, detail) => {
    const r = RULES[rule];
    if (!r) return;
    const key = [rule, harness, location, detail].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ rule, severity: r.severity, title: r.title, harness, location, detail });
  };

  const meta = {
    scannedAt: new Date().toISOString(),
    version: require('../package.json').version,
    platform: process.platform,
    paths,
    harnesses: [],
    configsScanned: 0,
    serversFound: 0,
    skillsFound: 0,
  };

  // project-local credential stores: CG012 already covers $HOME; repos carry
  // their own .aws/.ssh/.env and the rule should say so.
  for (const p of paths) {
    for (const rel of ['.aws/credentials', '.ssh', '.env']) {
      const full = path.join(p, rel);
      if (!exists(full)) continue;
      let detail = 'plaintext credentials directory present';
      try {
        if (rel === '.ssh') {
          let keys = 0;
          for (const ent of fs.readdirSync(full, { withFileTypes: true })) {
            if (!ent.isFile()) continue;
            const txt = fs.readFileSync(path.join(full, ent.name), 'utf8');
            if (/BEGIN [A-Z ]*PRIVATE KEY/.test(txt)) keys++;
          }
          if (keys) detail = `ssh directory with ${keys} private key file(s) readable on disk`;
        } else if (rel === '.aws/credentials') {
          const txt = fs.readFileSync(full, 'utf8');
          const n = (txt.match(/aws_access_key_id\s*=\s*\S+/g) || []).length;
          if (n) detail = `aws credentials file with ${n} access key pair(s) in plaintext`;
        }
      } catch { /* unreadable */ }
      push('CG012', 'project', full, detail);
    }
    // content scan: a committed .env is where repo secrets actually live
    const envFile = path.join(p, '.env');
    if (exists(envFile)) {
      analyzeEnvFile(fs.readFileSync(envFile, 'utf8'), 'project', rel(envFile), (rule, detail) => push(rule, 'Project', rel(envFile), detail));
    }
  }

  const harnessLabel = Object.fromEntries(HARNESSES.map((h) => [h.id, h.label]));
  const noted = new Set();
  const noteHarness = (id, kind) => {
    const key = id + ':' + kind;
    if (noted.has(key)) return;
    noted.add(key);
    meta.harnesses.push({ id, label: harnessLabel[id] || id, kind });
  };

  const scanConfigFile = (file, harnessId) => {
    if (!exists(file)) return;
    meta.configsScanned++;
    noteHarness(harnessId, 'config');
    const ext = path.extname(file).toLowerCase();
    const base = path.basename(file).toLowerCase();
    try {
      if (base === '.env' || ext === '.env') {
        analyzeEnvFile(fs.readFileSync(file, 'utf8'), harnessId, rel(file), (rule, detail) => push(rule, harnessLabel[harnessId] || harnessId, rel(file), detail));
        return;
      }
      if (ext === '.toml') {
        const pushT = (rule, detail) => push(rule, harnessLabel[harnessId] || harnessId, rel(file), detail);
        const before = findings.length;
        analyzeToml(fs.readFileSync(file, 'utf8'), harnessId, rel(file), pushT);
        return;
      }
      if (ext === '.yml' || ext === '.yaml') {
        analyzeYamlLite(fs.readFileSync(file, 'utf8'), harnessId, rel(file), (rule, detail) => push(rule, harnessLabel[harnessId] || harnessId, rel(file), detail));
        return;
      }
      const parsed = readJson(file);
      if (!parsed.ok) return;
      const servers = extractServers(parsed.data);
      meta.serversFound += servers.length;
      const label = harnessLabel[harnessId] || harnessId;
      for (const s of servers) {
        const before = findings.length;
        analyzeMcpServer(s.name, s.def, harnessId, rel(file), (rule, detail) => push(rule, label, rel(file), detail));
        void before;
      }
      analyzeSettings(parsed.data, harnessId, rel(file), (rule, detail) => push(rule, label, rel(file), detail));
      if (harnessId === 'castor') analyzeCastor(parsed.data, (rule, detail) => push(rule, label, rel(file), detail));
    } catch { /* unreadable/binary — skip */ }
  };

  // global harness configs + skills
  for (const h of noHome ? [] : HARNESSES) {
    for (const f of h.configs) scanConfigFile(f, h.id);
    for (const root of h.skills) {
      if (!dirExists(root)) continue;
      const files = findSkillFiles(root, 100);
      if (!files.length) continue;
      meta.skillsFound += files.length;
      noteHarness(h.id, 'skills');
      for (const f of files) {
        analyzeSkill(f, h.id, (rule, detail) => push(rule, harnessLabel[h.id] || h.id, rel(f), detail));
      }
    }
  }

  // home-level instruction docs (CG024)
  for (const f of noHome ? [] : HOME_INSTRUCTION_DOCS) {
    if (!fs.existsSync(f)) continue;
    analyzeInstructionDoc(f, (rule, detail) => push(rule, 'Home', rel(f), detail));
  }

  // project-level configs and skills
  for (const p of paths) {
    for (const f of projectConfigs(p)) {
      const map = PROJECT_MAP.find((m) => m.re.test(f));
      if (map) scanConfigFile(f, map.id);
    }
    for (const f of instructionDocs(p)) {
      if (!fs.existsSync(f)) continue;
      analyzeInstructionDoc(f, (rule, detail) => push(rule, 'Project', rel(f), detail));
    }
    for (const root of projectSkillRoots(p)) {
      if (!dirExists(root)) continue;
      const files = findSkillFiles(root, 100);
      if (!files.length) continue;
      meta.skillsFound += files.length;
      noteHarness('project', 'skills');
      for (const f of files) {
        analyzeSkill(f, 'project', (rule, detail) => push(rule, 'Project', rel(f), detail));
      }
    }
  }

  // home-level plaintext credential stores (all skipped under --no-home)
  if (!noHome) {
    if (dirExists(path.join(home, '.openclaw', 'credentials'))) {
      push('CG012', 'OpenClaw', rel(path.join(home, '.openclaw', 'credentials')), 'plaintext credentials directory present');
    }
    for (const envPath of [path.join(home, '.openclaw', '.env'), path.join(home, '.clawdbot', '.env')]) {
      if (exists(envPath)) {
        analyzeEnvFile(fs.readFileSync(envPath, 'utf8'), 'openclaw', rel(envPath), (rule, detail) => push(rule, 'OpenClaw', rel(envPath), detail));
      }
    }
  }

  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.rule.localeCompare(b.rule) || a.harness.localeCompare(b.harness));

  meta.counts = { high: 0, med: 0, info: 0 };
  for (const f of findings) meta.counts[f.severity]++;
  meta.harnessCount = meta.harnesses.length;

  return { findings, meta };
}

// ---- git-history audit (CG020) -------------------------------------------
// Competitors scan current state; the incidents that matter (DPRK settings.json
// backdoor, reverted hooks) live in history. This replays committed config
// changes and flags risk tokens introduced in ANY commit. Config discovery is
// git-wide (monorepos, and configs deleted from HEAD are still audited).
const HISTORY_TOKENS = [
  ['curl-pipe shell', CURL_PIPE_RE],
  ['plaintext http:// url', /(^|[^.\w])http:\/\/[^\s"']+/i],
  ['wildcard permission', /"\*"|\[\s*"\*"\s*\]/, (added) => /permission/i.test(added) || added.trim() === '"*",' || added.trim() === '"*"'],
  ['new hook event', /"(SessionStart|PreToolUse|PostToolUse|Notification|Stop|SubagentStop|UserPromptSubmit)"\s*:/],
  ['dangerous flag', DANGEROUS_FLAG_RE],
  ['hidden HTML comment', /<!--.{80,}/],
  ['ignore-previous phrasing', /ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+(?:instructions|context|rules)?/i],
];

function findGitRoot(dir) {
  let cur = path.resolve(dir);
  for (;;) {
    if (fs.existsSync(path.join(cur, '.git'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

function git(repo, args) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 * 1024 * 1024 });
}

function scanHistory(options) {
  const findings = [];
  const seen = new Set();
  const roots = options && options.paths && options.paths.length ? options.paths : [process.cwd()];
  const maxCommits = (options && options.maxCommits) || 300;
  for (const root of roots) {
    let repo = null;
    try { repo = findGitRoot(root); } catch { /* ignore */ }
    if (!repo) continue;
    let cfg = [];
    try {
      const names = new Set();
      for (const out of [git(repo, ['ls-files']), git(repo, ['log', '--format=', '--name-only', '-n', '200'])]) {
        for (const p of out.split('\n')) {
          const t = p.trim();
          if (/(^|\/)\.claude\/settings(\.local)?\.json$/.test(t) || /(^|\/)\.mcp\.json$/.test(t) || /(^|\/)(CLAUDE|AGENTS|GEMINI)\.md$/.test(t) || /(^|\/)\.cursorrules$/.test(t) || /(^|\/)skills\/.+\.md$/.test(t)) names.add(t);
        }
      }
      cfg = [...names];
    } catch (e) {
      findings.push(mkHistory('git history unavailable for ' + repo + ': ' + String(e.message || e).slice(0, 80), 'info'));
      continue;
    }
    if (!cfg.length) continue;
    let log = '';
    try {
      log = options && options.base
        ? git(repo, ['log', '--format=%H%x1f%an%x1f%aI%x1f%s', `${options.base}..HEAD`, '--', ...cfg])
        : git(repo, ['log', '--format=%H%x1f%an%x1f%aI%x1f%s', '--', ...cfg]);
    } catch (e) {
      findings.push(mkHistory('git history unavailable for ' + repo + ' (shallow clone?): ' + String(e.message || e).slice(0, 60), 'info'));
      continue;
    }
    const commits = log.split('\n').filter(Boolean).slice(0, maxCommits).map((line) => {
      const [sha, an, ad, s] = line.split('');
      return { sha, an, ad, s };
    });
    for (const c of commits) {
      for (const p of cfg) {
        let diff = '';
        try { diff = git(repo, ['show', '-m', '--format=', '--unified=0', c.sha, '--', p]); } catch { continue; }
        for (const line of diff.split('\n')) {
          if (!line.startsWith('+') || line.startsWith('+++')) continue;
          const added = line.slice(1);
          for (const [label, re, guard] of HISTORY_TOKENS) {
            if (re.test(added) && (!guard || guard(added))) {
              const key = `${c.sha}|${p}|${label}`;
              if (seen.has(key)) continue;
              seen.add(key);
              findings.push({
                rule: 'CG020',
                severity: RULES.CG020.severity,
                title: RULES.CG020.title,
                harness: 'git-history',
                location: `${p}@${c.sha.slice(0, 7)}`,
                detail: `${c.an} (${(c.ad || '').slice(0, 10)}): added ${label}`,
              });
            }
          }
          // unpinned package specs need value inspection, not a bare regex
          const spec = added.match(/(?:npx|uvx|bunx)\s+(?:-{1,2}\S+\s+)*(\S+)/);
          if (spec && !/@\d/.test(spec[1]) && /^[a-z@]/i.test(spec[1]) && !/^(?:-y|--yes|\.|\/)/.test(spec[1])) {
            const key = `${c.sha}|${p}|unpinned`;
            if (!seen.has(key)) {
              seen.add(key);
              findings.push({
                rule: 'CG020',
                severity: RULES.CG020.severity,
                title: RULES.CG020.title,
                harness: 'git-history',
                location: `${p}@${c.sha.slice(0, 7)}`,
                detail: `${c.an} (${(c.ad || '').slice(0, 10)}): added unpinned package "${spec[1]}"`,
              });
            }
          }
        }
      }
    }
  }
  const all = findings;
  const out = all.slice(0, 12);
  if (all.length > 12) {
    out.push(mkHistory(`history audit truncated at 12 findings (+${all.length - 12} more); narrow with --base or read git log`, 'info'));
  }
  return out;
}

function mkHistory(detail, severity) {
  return {
    rule: 'CG020',
    severity,
    title: RULES.CG020.title,
    harness: 'git-history',
    location: 'git-history',
    detail,
  };
}

module.exports = { scanAll, extractServers, scanHistory, analyzeCastor };