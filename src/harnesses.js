'use strict';

const os = require('os');
const path = require('path');

const home = os.homedir();
const appdata = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
const xdgData = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';

// Code/User/globalSettings roots per platform (VS Code-family apps: Cline, Copilot, etc.)
const codeUser = isWin
  ? path.join(appdata, 'Code', 'User')
  : isMac
    ? path.join(home, 'Library', 'Application Support', 'Code', 'User')
    : path.join(xdgConfig, 'Code', 'User');

const appSupport = isMac ? path.join(home, 'Library', 'Application Support') : xdgData;

/**
 * Harness adapters. Each entry:
 *  - id, label
 *  - configs: candidate config file paths (only existing ones are scanned)
 *  - skills: candidate skill root directories (walked for SKILL.md files)
 */
const HARNESSES = [
  {
    id: 'claude',
    label: 'Claude Code / Claude Desktop',
    configs: [
      path.join(home, '.claude', 'settings.json'),
      path.join(home, '.claude', 'settings.local.json'),
      path.join(home, '.claude.json'),
      path.join(appdata, 'Claude', 'claude_desktop_config.json'),
      path.join(appSupport, 'Claude', 'claude_desktop_config.json'),
      path.join(xdgConfig, 'Claude', 'claude_desktop_config.json'),
    ],
    skills: [path.join(home, '.claude', 'skills')],
  },
  {
    id: 'codex',
    label: 'OpenAI Codex CLI',
    configs: [
      path.join(home, '.codex', 'config.toml'),
      path.join(home, '.codex', 'config.json'),
    ],
    skills: [path.join(home, '.codex', 'skills')],
  },
  {
    id: 'cursor',
    label: 'Cursor',
    configs: [
      path.join(home, '.cursor', 'mcp.json'),
      path.join(appdata, 'Cursor', 'User', 'globalStorage', 'cursor.mcp.json'),
    ],
    skills: [],
  },
  {
    id: 'opencode',
    label: 'OpenCode',
    configs: [
      path.join(xdgConfig, 'opencode', 'opencode.json'),
      path.join(xdgConfig, 'opencode', 'opencode.jsonc'),
    ],
    skills: [path.join(xdgConfig, 'opencode', 'skills')],
  },
  {
    id: 'cline',
    label: 'Cline',
    configs: [
      path.join(codeUser, 'globalStorage', 'saoudrizwan.claude-dev', 'settings', 'cline_mcp_settings.json'),
      path.join(codeUser, 'globalSettings', 'saoudrizwan.claude-dev', 'settings', 'cline_mcp_settings.json'),
    ],
    skills: [],
  },
  {
    id: 'gemini',
    label: 'Gemini CLI',
    configs: [path.join(home, '.gemini', 'settings.json')],
    skills: [path.join(home, '.gemini', 'skills')],
  },
  {
    id: 'copilot',
    label: 'GitHub Copilot (VS Code)',
    configs: [
      path.join(codeUser, 'settings.json'),
      path.join(home, '.copilot', 'config.json'),
    ],
    skills: [],
  },
  {
    id: 'aider',
    label: 'Aider',
    configs: [path.join(home, '.aider.conf.yml')],
    skills: [],
  },
  {
    id: 'openclaw',
    label: 'OpenClaw',
    configs: [
      path.join(home, '.openclaw', 'openclaw.json'),
      path.join(home, '.openclaw', 'config.json'),
      path.join(home, '.clawdbot', '.env'),
    ],
    skills: [path.join(home, '.openclaw', 'skills')],
  },
  {
    id: 'castor',
    label: 'Castor (Rust MCP microkernel)',
    configs: [path.join(home, '.castor', 'config.json')],
    skills: [],
  },
  {
    id: 'windsurf',
    label: 'Windsurf',
    configs: [
      path.join(home, '.codeium', 'windsurf', 'mcp_config.json'),
      path.join(appdata, 'Windsurf', 'mcp_config.json'),
    ],
    skills: [],
  },
  {
    id: 'continue',
    label: 'Continue',
    configs: [path.join(home, '.continue', 'config.json')],
    skills: [],
  },
  {
    id: 'zed',
    label: 'Zed',
    configs: [
      path.join(xdgConfig, 'zed', 'settings.json'),
      path.join(home, 'Library', 'Application Support', 'Zed', 'settings.json'),
      path.join(appdata, 'Zed', 'settings.json'),
    ],
    skills: [],
  },
  {
    id: 'agents',
    label: 'Generic agents dir (~/.agents)',
    configs: [],
    skills: [path.join(home, '.agents', 'skills')],
  },
  {
    id: 'windsurf',
    label: 'Windsurf',
    configs: [path.join(home, '.codeium', 'windsurf', 'mcp_config.json')],
    skills: [],
  },
  {
    id: 'continue',
    label: 'Continue',
    configs: [path.join(home, '.continue', 'config.json')],
    skills: [],
  },
  {
    id: 'zed',
    label: 'Zed',
    configs: [path.join(home, '.zed', 'settings.json')],
    skills: [],
  },
];

// Project-level configs, resolved per scanned path in scan.js
function projectConfigs(baseDir) {
  return [
    path.join(baseDir, '.mcp.json'),
    path.join(baseDir, '.claude', 'settings.json'),
    path.join(baseDir, '.claude', 'settings.local.json'),
    path.join(baseDir, '.cursor', 'mcp.json'),
    path.join(baseDir, 'opencode.json'),
    path.join(baseDir, 'opencode.jsonc'),
    path.join(baseDir, '.codex', 'config.toml'),
    path.join(baseDir, '.continue', 'config.json'),
    path.join(baseDir, '.zed', 'settings.json'),
  ];
}

function projectSkillRoots(baseDir) {
  return [
    path.join(baseDir, '.claude', 'skills'),
    path.join(baseDir, '.agents', 'skills'),
    path.join(baseDir, 'skills'),
  ];
}

// Project-level instruction docs (the agent-facing markdown a human may never
// see rendered: CLAUDE.md / AGENTS.md / GEMINI.md / .cursorrules / rules dirs).
// The GitLab incident showed hidden instructions living in exactly this channel.
function instructionDocs(baseDir) {
  const fs = require('fs');
  const files = [
    path.join(baseDir, 'CLAUDE.md'),
    path.join(baseDir, 'AGENTS.md'),
    path.join(baseDir, 'GEMINI.md'),
    path.join(baseDir, '.cursorrules'),
    path.join(baseDir, '.windsurfrules'),
    path.join(baseDir, '.github', 'copilot-instructions.md'),
  ];
  for (const dir of ['.cursor/rules', '.claude/commands']) {
    let entries = [];
    try { entries = fs.readdirSync(path.join(baseDir, dir), { withFileTypes: true }); } catch { continue; }
    for (const ent of entries) {
      if (ent.isFile()) files.push(path.join(baseDir, dir, ent.name));
    }
  }
  return files;
}

const HOME_INSTRUCTION_DOCS = [
  path.join(home, '.claude', 'CLAUDE.md'),
  path.join(home, '.codex', 'AGENTS.md'),
];

module.exports = { HARNESSES, projectConfigs, projectSkillRoots, instructionDocs, HOME_INSTRUCTION_DOCS, home };