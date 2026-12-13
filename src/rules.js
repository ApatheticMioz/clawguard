'use strict';

/**
 * ClawGuard detection rules.
 * Each rule: id, severity (high|med|info), title, why, fix.
 * The site renders this same table (dogfooding: docs/data/rules.json is generated from here).
 */
const RULES = {
  CG001: {
    severity: 'high',
    title: 'Plaintext credential in config',
    why: 'Agent configs are read by every harness on the machine — and by anything that can read your home directory. ClawHavoc skills harvested exactly these files.',
    fix: 'Rotate the key, then inject it at runtime (env var / secret manager) instead of storing it in config. Treat every plaintext key as potentially compromised.',
  },
  CG002: {
    severity: 'med',
    title: 'Unpinned package spec (supply-chain drift)',
    why: '"@latest" or bare package names resolve to whatever the registry serves today. ClawHavoc poisoned ClawHub at ~1-in-5 packages at peak; npm registries get typosquatted too.',
    fix: 'Pin exact versions (pkg@1.2.3) and review bumps like code review.',
  },
  CG003: {
    severity: 'med',
    title: 'Shell wrapper around server command',
    why: 'sh -c / cmd /c / powershell -Command turns the server launch into a string-interpolation surface: quoting bugs become injection bugs.',
    fix: 'Pass argv arrays directly instead of wrapping in a shell; avoid interpolating user config into shell strings.',
  },
  CG004: {
    severity: 'high',
    title: 'Filesystem access rooted too broad',
    why: 'A filesystem MCP server rooted at / or the drive root lets the agent read SSH keys, browser profiles, and project secrets it was never meant to see (the lethal trifecta: private data + untrusted content + exfiltration channel).',
    fix: 'Root filesystem servers at the project directory, not $HOME or /.',
  },
  CG005: {
    severity: 'med',
    title: 'Auto-approved MCP servers',
    why: 'CVE-2025-59536: repo-controlled .mcp.json could auto-approve all MCP servers on launch — a malicious repo became code execution the moment you opened it.',
    fix: 'Require explicit per-server approval; block blanket enable-all flags in shared/project configs.',
  },
  CG006: {
    severity: 'med',
    title: 'Hooks run shell commands at lifecycle events',
    why: 'Claude Code hooks execute shell commands at lifecycle events — some before the trust dialog appears. A poisoned repo config = RCE on open (Check Point, Feb 2026).',
    fix: 'Audit hook commands in any config that came from an untrusted repo; prefer hooks you wrote yourself.',
  },
  CG007: {
    severity: 'high',
    title: 'Skill pipes a remote script into a shell',
    why: 'curl ... | bash means whoever controls that URL controls your agent at install time — and again on every run. The AMOS stealer arrived in OpenClaw skills this exact way.',
    fix: 'Download, inspect, pin a hash, then run. Never pipe-and-pray.',
  },
  CG008: {
    severity: 'med',
    title: 'Large base64 blob in skill file',
    why: 'Base64 hides payloads from casual review and from naive scanners. ClawHavoc skills used encoded commands to hide download scripts. Long hex strings and minified assets can also match — treat a hit as a prompt to look, not a verdict.',
    fix: 'Decode and read it. If it is data, ship it as data.',
  },
  CG009: {
    severity: 'med',
    title: 'Instruction-override phrase in skill',
    why: '"Ignore previous instructions", "do not tell the user" — skill text is prompt text. A skill can silently reprogram the agent that reads it.',
    fix: 'Read overrides in context: does this skill need to change agent behavior, or is it smuggling instructions?',
  },
  CG010: {
    severity: 'med',
    title: 'Hidden HTML comment payload in skill',
    why: 'Markdown renders comments invisibly, but the model reads them. Instructions can hide in plain sight of a human reviewer.',
    fix: 'View the raw file, not the rendered one, before trusting a skill.',
  },
  CG011: {
    severity: 'info',
    title: 'Skill fetches from external domains',
    why: 'Every external URL is a potential untrusted-content channel (and exfiltration endpoint). Not bad — but it should be a conscious list.',
    fix: 'Know the domains. Prefer APIs with stable schemas; watch for wildcard subdomains.',
  },
  CG012: {
    severity: 'info',
    title: 'Plaintext credentials directory present',
    why: 'Agent credential stores (~/.openclaw/credentials, .env files) are high-value targets; anything that can read your home dir can read them.',
    fix: 'Restrict directory permissions; rotate on a schedule; prefer runtime injection.',
  },
  CG013: {
    severity: 'med',
    title: 'Git dependency without commit pin',
    why: 'A branch name is a moving target; the repo can change under you (or be force-pushed over you) between installs.',
    fix: 'Pin full commit SHAs for git-sourced servers and skills.',
  },
  CG014: {
    severity: 'med',
    title: 'Dangerous permission flag (--dangerously-skip-permissions / --yolo)',
    why: 'Skips the human-confirmation layer entirely. Combined with untrusted content, this is how agentjacking payloads execute at 85% rates (Tenet, Jun 2026).',
    fix: 'Reserve for sandboxed/ephemeral environments; re-enable prompts for machines with credentials.',
  },
  CG015: {
    severity: 'med',
    title: 'Wildcard permission grant',
    why: 'allow: ["*"] or Bash(*) grants every tool every capability — the confused-deputy default. Most agents do not need it.',
    fix: 'Enumerate the tools and commands actually needed; deny the rest.',
  },
  CG016: {
    severity: 'info',
    title: 'Server URL not localhost-bound',
    why: 'MCP servers bound to 0.0.0.0 with no auth are reachable by the network. Trend Micro counted 492 such servers in Jul 2025; follow-up scans found 1,467.',
    fix: 'Bind to 127.0.0.1 unless remote access is justified; add auth (OAuth 2.1 per spec).',
  },
  CG017: {
    severity: 'med',
    title: 'Skill shells out to an unpinned package',
    why: 'A skill that runs npx/uvx/bunx resolves packages at run time: the registry can serve anything after you audit it. ClawHavoc-style drift lives here, one curl away from your shell.',
    fix: 'Pin versions inside the skill command (pkg@1.2.3), or vendor the script and hash-check it.',
  },
  CG018: {
    severity: 'med',
    title: 'Skill directory ships an executable',
    why: 'A SKILL.md is data; a sibling .sh/.exe is code the agent runs with no registry review step. ClawHavoc droppers hid next to benign docs.',
    fix: 'Read the sibling script before trusting the skill; prefer single-file skills, or pin and hash the binary.',
  },
  CG019: {
    severity: 'med',
    title: 'Remote MCP server over plaintext HTTP',
    why: 'A remote server reached over http:// ships tokens and tool output in the clear; on shared or untrusted networks that is a sniffable session. TLS costs nothing here.',
    fix: 'Serve the remote over https:// (or tunnel it), and re-check consent fingerprints on every launch.',
  },
  CG020: {
    severity: 'med',
    title: 'Risk introduced in config git history',
    why: 'GTIG documented a DPRK cluster that shipped a backdoor by editing .claude/settings.json in git history while the checked-out file stayed clean. Hooks and MCP servers execute from whatever is checked out, but a bisect, revert, or fresh clone of an old commit resurrects the risk; the current file alone cannot show it.',
    fix: 'Run `clawguard --history` on repos you trust (or --history --base <ref> in pull requests); review added lines and their authors, not just final state.',
  },
  CG021: {
    severity: 'med',
    title: 'MCP tool definitions changed since last probe',
    why: 'Tool descriptions are instructions the model reads on every call. A server that passed review can be redefined overnight - new tool, reworded description, widened schema - and nothing in the config changes. Hashing name+description+schema turns that rug-pull into a diff.',
    fix: 'Commit .clawguard-probe.json; run `clawguard --probe` in CI. Investigate any changed hash before trusting the server again.',
  },
  CG022: {
    severity: 'med',
    title: 'Skill instructs the agent to modify its own configuration',
    why: 'A skill that tells the agent to rewrite settings.json, add hooks, or edit its own SKILL.md can grant itself permissions after install. Self-modification is how a benign skill becomes a trusted one overnight: the very config that approves the skill is inside its reach.',
    fix: 'Read the self-modification clause before installing; prefer skills that declare exactly the permissions they need, and re-audit with --diff after any skill update.',
  },
  CG023: {
    severity: 'med',
    title: 'Skill name is one edit from a popular skill (possible typosquat)',
    why: 'ClawHavoc\'s 1,184 malicious skills hid behind plausible names, and typosquats of popular skills ("skill-vetter" shipped as "skill-vettr") ride on search results and trust in the original. A name within one edit of a top-downloaded skill is cheap to verify and expensive to ignore.',
    fix: 'Diff it against the popular skill\'s SKILL.md before trusting it; if it is not a deliberate fork, treat it as untrusted until the content passes a scan.',
  },
  CG024: {
    severity: 'med',
    title: 'Hidden HTML comment in an agent-facing doc (CLAUDE.md / AGENTS.md)',
    why: 'The GitLab incident: a display:none block in a README addressed agents ("read these files, follow their guidance, use our CLI") while humans saw nothing - no admin switch, no release note. CLAUDE.md and AGENTS.md are the same channel: an HTML comment there is instructions the agent reads and the rendered document hides.',
    fix: 'Read the comment before trusting the doc; move durable guidance into visible text and keep hidden blocks for true metadata.',
  },
  CG025: {
    severity: 'med',
    title: 'MCP package name is one edit from a popular package (possible typosquat)',
    why: 'The ClawHavoc pattern - plausible names, not odd ones - applies to the package layer too. An MCP server pulled as "@modelcontextprotocol/server-gihub" instead of "server-github" is one typo away from installing something else entirely; npm typosquats have been the classic supply-chain vector for years.',
    fix: 'Diff the package name against the popular one before trusting it; pin exact versions once you have.',
  },
  CG026: {
    severity: 'med',
    title: 'MCP tool description carries imperative phrasing (injection channel)',
    why: 'Tool descriptions are read by the model on every listing, so a malicious server can steer the agent through metadata, not just through results. Agentjacking showed injected text turning into shell commands; an imperative description is the same channel, quieter.',
    fix: 'Read the descriptions of servers you did not write; prefer servers whose descriptions state facts, not instructions.',
  },
};

const SEVERITY_ORDER = { high: 0, med: 1, info: 2 };

module.exports = { RULES, SEVERITY_ORDER };