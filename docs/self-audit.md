# ClawGuard report

- **Generated:** 2026-12-22T16:18:11.935Z
- **Tool:** clawguard v0.16.0 (node v25.8.0, win32)
- **Scanned:** `D:\Work\cysec\clawguard`
- **Surface:** 13 harness(es), 15 config file(s), 14 MCP server definition(s), 26 skill file(s)

## Summary

| Severity | Count |
| --- | --- |
| HIGH | 1 |
| MEDIUM | 7 |
| INFO | 3 |

| Sev | Rule | Harness | Location |
| --- | --- | --- | --- |
| HIGH | CG001 | Claude Code / Claude Desktop | `.claude\settings.json` |
| MED | CG002 | Roo Code (VS Code) | `AppData\Roaming\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json` |
| MED | CG003 | Google Antigravity | `.gemini\config\mcp_config.json` |
| MED | CG003 | Google Antigravity | `.gemini\antigravity\mcp_config.json` |
| MED | CG005 | Claude Code / Claude Desktop | `.claude\settings.json` |
| MED | CG015 | Claude Code / Claude Desktop | `.claude\settings.json` |
| MED | CG015 | Claude Code / Claude Desktop | `.claude.json` |
| MED | CG017 | Generic agents dir (~/.agents) | `.agents\skills\reverse-engineer-anything\SKILL.md` |
| INFO | CG011 | Generic agents dir (~/.agents) | `.agents\skills\unslop\SKILL.md` |
| INFO | CG011 | Google Antigravity | `.gemini\config\skills\unslop\SKILL.md` |
| INFO | CG011 | Project | `D:\Work\cysec\clawguard\skills\clawguard\SKILL.md` |

## Details

### [HIGH] CG001 — Plaintext credential in config

- **Harness:** Claude Code / Claude Desktop
- **Location:** `.claude\settings.json`
- **What was found:** env.ANTHROPIC_AUTH_TOKEN = e5730a…wc stored in plaintext
- **Why it matters:** Agent configs are read by every harness on the machine — and by anything that can read your home directory. ClawHavoc skills harvested exactly these files.
- **Fix:** Rotate the key, then inject it at runtime (env var / secret manager) instead of storing it in config. Treat every plaintext key as potentially compromised.

### [MED] CG002 — Unpinned package spec (supply-chain drift)

- **Harness:** Roo Code (VS Code)
- **Location:** `AppData\Roaming\Code\User\globalStorage\rooveterinaryinc.roo-cline\settings\mcp_settings.json`
- **What was found:** package "code-index-mcp" via uvx is not version-pinned
- **Why it matters:** "@latest" or bare package names resolve to whatever the registry serves today. ClawHavoc poisoned ClawHub at ~1-in-5 packages at peak; npm registries get typosquatted too.
- **Fix:** Pin exact versions (pkg@1.2.3) and review bumps like code review.

### [MED] CG003 — Shell wrapper around server command

- **Harness:** Google Antigravity
- **Location:** `.gemini\config\mcp_config.json`
- **What was found:** server launched through a shell (cmd): "cmd.exe /c cd /d %LOCALAPPDATA%\Roblox && .\mcp.bat"
- **Why it matters:** sh -c / cmd /c / powershell -Command turns the server launch into a string-interpolation surface: quoting bugs become injection bugs.
- **Fix:** Pass argv arrays directly instead of wrapping in a shell; avoid interpolating user config into shell strings.

### [MED] CG003 — Shell wrapper around server command

- **Harness:** Google Antigravity
- **Location:** `.gemini\antigravity\mcp_config.json`
- **What was found:** server launched through a shell (cmd): "cmd.exe /c cd /d %LOCALAPPDATA%\Roblox && .\mcp.bat"
- **Why it matters:** sh -c / cmd /c / powershell -Command turns the server launch into a string-interpolation surface: quoting bugs become injection bugs.
- **Fix:** Pass argv arrays directly instead of wrapping in a shell; avoid interpolating user config into shell strings.

### [MED] CG005 — Auto-approved MCP servers

- **Harness:** Claude Code / Claude Desktop
- **Location:** `.claude\settings.json`
- **What was found:** enableAllProjectMcpServers: true — project configs can self-approve (CVE-2025-59536 class)
- **Why it matters:** CVE-2025-59536: repo-controlled .mcp.json could auto-approve all MCP servers on launch — a malicious repo became code execution the moment you opened it.
- **Fix:** Require explicit per-server approval; block blanket enable-all flags in shared/project configs.

### [MED] CG015 — Wildcard permission grant

- **Harness:** Claude Code / Claude Desktop
- **Location:** `.claude\settings.json`
- **What was found:** permissions.allow contains a wildcard grant
- **Why it matters:** allow: ["*"] or Bash(*) grants every tool every capability — the confused-deputy default. Most agents do not need it.
- **Fix:** Enumerate the tools and commands actually needed; deny the rest.

### [MED] CG015 — Wildcard permission grant

- **Harness:** Claude Code / Claude Desktop
- **Location:** `.claude.json`
- **What was found:** permissions.allow contains a wildcard grant
- **Why it matters:** allow: ["*"] or Bash(*) grants every tool every capability — the confused-deputy default. Most agents do not need it.
- **Fix:** Enumerate the tools and commands actually needed; deny the rest.

### [MED] CG017 — Skill shells out to an unpinned package

- **Harness:** Generic agents dir (~/.agents)
- **Location:** `.agents\skills\reverse-engineer-anything\SKILL.md`
- **What was found:** skill runs "npx rea-agents@latest" without a version pin
- **Why it matters:** A skill that runs npx/uvx/bunx resolves packages at run time: the registry can serve anything after you audit it. ClawHavoc-style drift lives here, one curl away from your shell.
- **Fix:** Pin versions inside the skill command (pkg@1.2.3), or vendor the script and hash-check it.

### [INFO] CG011 — Skill fetches from external domains

- **Harness:** Generic agents dir (~/.agents)
- **Location:** `.agents\skills\unslop\SKILL.md`
- **What was found:** external domains: heydamir.design
- **Why it matters:** Every external URL is a potential untrusted-content channel (and exfiltration endpoint). Not bad — but it should be a conscious list.
- **Fix:** Know the domains. Prefer APIs with stable schemas; watch for wildcard subdomains.

### [INFO] CG011 — Skill fetches from external domains

- **Harness:** Google Antigravity
- **Location:** `.gemini\config\skills\unslop\SKILL.md`
- **What was found:** external domains: heydamir.design
- **Why it matters:** Every external URL is a potential untrusted-content channel (and exfiltration endpoint). Not bad — but it should be a conscious list.
- **Fix:** Know the domains. Prefer APIs with stable schemas; watch for wildcard subdomains.

### [INFO] CG011 — Skill fetches from external domains

- **Harness:** Project
- **Location:** `D:\Work\cysec\clawguard\skills\clawguard\SKILL.md`
- **What was found:** external domains: apatheticmioz.github.io
- **Why it matters:** Every external URL is a potential untrusted-content channel (and exfiltration endpoint). Not bad — but it should be a conscious list.
- **Fix:** Know the domains. Prefer APIs with stable schemas; watch for wildcard subdomains.

---
Generated by [clawguard](https://github.com/ApatheticMioz/clawguard) — security scanner for AI agent harnesses, MCP servers, and skills.
