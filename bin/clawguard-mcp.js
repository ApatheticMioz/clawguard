#!/usr/bin/env node
'use strict';

// clawguard-mcp: zero-dependency MCP server exposing ClawGuard as a tool.
// Speaks JSON-RPC 2.0 over stdio (newline-delimited). No SDK, no deps:
// the auditor is auditable.
//
// Tools:
//   scan  {path?: string}  -> run the config/skills audit, return findings summary

const { scanAll } = require('../src/scan');

const SERVER_INFO = { name: 'clawguard', version: require('../package.json').version };

function reply(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}

function replyError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

function handle(msg) {
  const { id, method, params } = msg;
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      });
    case 'tools/list':
      return reply(id, {
        tools: [
          {
            name: 'scan',
            description:
              'Audit AI agent infrastructure on disk: harness configs (Claude Code, Codex, Cursor, OpenCode, Cline, Gemini, Copilot, Aider, OpenClaw, Windsurf, Continue, Zed, Antigravity, Kiro, Amp, Crush, Qwen Code, Roo Code, Pi), MCP server definitions, and SKILL.md skills. 26 rules mapped to 2026 incidents. Returns findings grouped by severity with fixes. By default reads agent config, skill and env files under the home directory plus the given project path; set noHome to true to read the project path only. Reads files only: never executes the servers, skills or hooks it inspects. No network calls, no telemetry.',
            inputSchema: {
              type: 'object',
              properties: {
                path: {
                  type: 'string',
                  description: 'Project directory to scan (default: cwd). Combined with home-level defaults unless noHome is true.',
                },
                noHome: {
                  type: 'boolean',
                  description: 'Restrict the scan to the given path only: skip every home-level config, skill, instruction doc and env file (same as the CLI --no-home flag).',
                },
              },
            },
          },
        ],
      });
    case 'tools/call': {
      const name = params && params.name;
      if (name !== 'scan') return replyError(id, -32602, `unknown tool: ${name}`);
      const args = (params && params.arguments) || {};
      try {
        const paths = args.path ? [args.path] : [process.cwd()];
        const result = scanAll({ paths, noHome: args.noHome === true });
        const lines = [];
        lines.push(
          `clawguard v${result.meta.version}: ${result.meta.harnesses.length} harness(es), ${result.meta.configsScanned} config(s), ${result.meta.serversFound} MCP server(s), ${result.meta.skillsFound} skill file(s)`
        );
        lines.push(
          `findings: ${result.meta.counts.high} high, ${result.meta.counts.med} medium, ${result.meta.counts.info} info`
        );
        for (const f of result.findings) {
          lines.push(`[${f.severity.toUpperCase()}] ${f.rule} ${f.title} — ${f.harness} :: ${f.location}${f.detail ? ' — ' + f.detail : ''}`);
        }
        if (!result.findings.length) lines.push('no findings.');
        return reply(id, { content: [{ type: 'text', text: lines.join('\n') }], isError: false });
      } catch (e) {
        return reply(id, { content: [{ type: 'text', text: 'scan failed: ' + e.message }], isError: true });
      }
    }
    case 'ping':
      return reply(id, {});
    case 'notifications/initialized':
    case 'initialized':
      return null;
    default:
      if (id !== undefined && id !== null) return replyError(id, -32601, `method not found: ${method}`);
      return null;
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch (e) {
      process.stderr.write('clawguard-mcp: bad JSON line: ' + e.message + '\n');
      continue;
    }
    const out = handle(msg);
    void out;
  }
});
process.stdin.on('end', () => process.exit(0));