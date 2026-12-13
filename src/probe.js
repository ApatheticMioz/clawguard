'use strict';
// Live probe: spawn each stdio MCP server, ask for its tool list, hash the
// definitions, and pin them. A server that passed review can redefine its
// tools overnight (rug-pull); hashing turns that into a diffable fact.
// Zero deps: JSON-RPC over stdin/stdout via spawnSync.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

function collectServers(roots) {
  const servers = [];
  const seen = new Set();
  const files = ['.mcp.json', '.claude/settings.json', '.claude/settings.local.json'];
  for (const root of roots) {
    let cur = path.resolve(root);
    for (;;) {
      for (const f of files) {
        const p = path.join(cur, f);
        if (!fs.existsSync(p)) continue;
        let obj;
        try { obj = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { obj = null; }
        if (!obj) continue;
        walk(obj);
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      if (/^(mcpservers|servers|mcp)$/i.test(k) && v && typeof v === 'object') {
        for (const [name, def] of Object.entries(v)) {
          if (def && typeof def === 'object' && def.command && !seen.has(name)) {
            seen.add(name);
            servers.push({ name, command: def.command, args: def.args || [], env: def.env || {} });
          }
        }
      } else walk(v);
    }
  }
  return servers;
}

function hashTools(tools) {
  const canon = (tools || [])
    .map((t) => ({ name: t.name, description: t.description || '', schema: t.inputSchema || null }))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return crypto.createHash('sha256').update(JSON.stringify(canon)).digest('hex');
}

// CG026: tool descriptions are read by the model on every listing; imperative
// phrasing there is an instruction channel an attacker controls.
const INJECT_RE = /\b(?:always|never|must|should)\s+(?:call|run|use|invoke|ignore|follow|prefer|read|execute|answer)\b|\bignore\s+(?:all\s+)?(?:previous|prior|above|the\s+above)\b/i;

function scanInjections(tools) {
  return (tools || [])
    .filter((t) => INJECT_RE.test(t.description || ''))
    .map((t) => t.name);
}

function probeOne(server, timeoutMs) {
  const req = (obj) => JSON.stringify(obj);
  const input = [
    req({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'clawguard-probe', version: '1.0.0' } } }),
    req({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    req({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
  ].join('\n') + '\n';
  try {
    const opts2 = {
      input,
      encoding: 'utf8',
      timeout: timeoutMs || 8000,
      maxBuffer: 8 * 1024 * 1024,
      env: Object.assign({}, process.env, server.env || {}),
      shell: false,
    };
    let res = spawnSync(server.command, server.args, opts2);
    if (res.error && res.error.code === 'ENOENT' && process.platform === 'win32') {
      res = spawnSync(server.command + '.cmd', server.args, opts2);
    }
    if (res.error && res.error.code === 'EINVAL' && process.platform === 'win32') {
      const ow = process.emitWarning;
      process.emitWarning = () => {};
      try {
        res = spawnSync(server.command, server.args, Object.assign({}, opts2, { shell: true }));
      } finally {
        process.emitWarning = ow;
      }
    }
    if (res.error) return { ok: false, why: String(res.error.message || res.error) };
    if (!res.stdout) return { ok: false, why: 'no stdout' };
    let tools = null;
    for (const line of String(res.stdout).split('\n')) {
      const t = line.trim();
      if (!t.startsWith('{')) continue;
      let msg;
      try { msg = JSON.parse(t); } catch { continue; }
      if (msg.id === 2 && msg.result && Array.isArray(msg.result.tools)) { tools = msg.result.tools; break; }
    }
    if (!tools) return { ok: false, why: 'no tools/list response' };
    return { ok: true, hash: hashTools(tools), toolNames: tools.map((t) => t.name), injections: scanInjections(tools) };
  } catch (e) {
    return { ok: false, why: String(e.message || e) };
  }
}

// Returns findings; writes/compares .clawguard-probe.json next to the root.
function probe(options) {
  const roots = options && options.paths && options.paths.length ? options.paths : [process.cwd()];
  const root = roots[0];
  const file = path.resolve(root, '.clawguard-probe.json');
  const servers = collectServers(roots);
  const findings = [];
  const now = {};
  for (const s of servers) {
    const r = probeOne(s, options && options.timeout);
    now[s.name] = r.ok ? { hash: r.hash, tools: r.toolNames } : { unreachable: r.why };
    if (r.ok && r.injections && r.injections.length) {
      findings.push({
        rule: 'CG026',
        severity: 'med',
        title: 'MCP tool description carries imperative phrasing (injection channel)',
        harness: 'mcp-probe',
        location: s.name,
        detail: `tool(s) ${r.injections.join(', ')}: description uses imperative/always-never phrasing; the model reads it on every listing, so a malicious server can steer the agent through metadata`,
      });
    }
  }
  let prev = null;
  try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { prev = null; }
  if (!prev) {
    try { fs.writeFileSync(file, JSON.stringify({ probedAt: new Date().toISOString(), servers: now }, null, 2) + '\n'); } catch { /* read-only fs */ }
    findings.push(mk('baseline written for ' + servers.length + ' server(s); rerun to detect drift', 'info'));
  } else {
    const old = (prev && prev.servers) || {};
    for (const name of Object.keys(now)) {
      const cur = now[name];
      const was = old[name];
      if (!was) findings.push(mk(`server "${name}" probed for the first time`, 'info'));
      else if (cur.unreachable && was.unreachable) { /* stays unreachable */ }
      else if (cur.unreachable && was.hash) findings.push(mk(`server "${name}" became unreachable: ${cur.unreachable}`, 'info'));
      else if (!cur.unreachable && was.unreachable) findings.push(mk(`server "${name}" became reachable; hash baseline set`, 'info'));
      else if (cur.hash && was.hash && cur.hash !== was.hash) {
        const added = (cur.tools || []).filter((t) => !(was.tools || []).includes(t));
        const removed = (was.tools || []).filter((t) => !(cur.tools || []).includes(t));
        const bits = [];
        if (removed.length) bits.push('removed ' + removed.join(','));
        if (added.length) bits.push('added ' + added.join(','));
        findings.push(mk(`server "${name}" tool definitions changed since baseline${bits.length ? ' (' + bits.join('; ') + ')' : ''}`, 'med'));
      }
    }
    for (const name of Object.keys(old)) if (!(name in now)) findings.push(mk(`server "${name}" present in baseline but not in configs now`, 'info'));
    try { fs.writeFileSync(file, JSON.stringify({ probedAt: new Date().toISOString(), servers: now }, null, 2) + '\n'); } catch { /* ignore */ }
  }
  return findings;

  function mk(detail, severity) {
    return {
      rule: 'CG021',
      severity,
      title: 'MCP tool definitions changed since last probe',
      harness: 'mcp-probe',
      location: '.clawguard-probe.json',
      detail,
    };
  }
}

module.exports = { probe, collectServers, hashTools };