# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.16.0] - 2026-12-22

- Seven new harness adapters (22 total), each verified against official
  docs and fixture-tested: **Antigravity** (`~/.gemini/config/mcp_config.json`,
  `.agents/mcp_config.json`, skills under `~/.gemini/config/skills` /
  `.agents/skills`), **Kiro** (`~/.kiro/settings/mcp.json`, `.kiro/steering`
  instruction docs), **Amp** (`amp.mcpServers` in `~/.config/amp/settings.json`
  / `.amp/settings.json`), **Crush** (`mcp` key in `crush.json` /
  `.crush.json`), **Qwen Code** (`~/.qwen/settings.json`, `QWEN.md`),
  **Roo Code** (VS Code globalStorage `mcp_settings.json`, `.roo/mcp.json`),
  and **Pi** (`~/.pi/agent/mcp.json`, `.pi/mcp.json`).
- Extraction fixes the new shapes needed: `serverUrl` (Antigravity remote
  servers) now counts as a URL, dotted `amp.mcpServers` keys are recognised,
  and per-server `autoApprove: ["*"]` (Kiro) flags CG005. Plaintext secrets
  in MCP `headers` (Authorization etc.) now flag CG001 alongside `env`.
- Browser playground at `docs/playground.html` (`docs/playground.js`):
  paste a config JSON or `SKILL.md`, findings computed client-side only —
  16 of 26 rules, no network call, unit-tested in Node.

## [0.15.3] - 2026-12-14

- `--no-home` is now truly project-only: it also skips the two home-level env
  files (`~/.openclaw/.env`, `~/.clawdbot/.env`), which were previously read
  outside the guard. (Found in freemcp-registry #87 review.)
- The MCP `scan` tool gains an optional `noHome: true` flag with the same
  project-only scope; without it the default stays home + given path. The tool
  description now states the scope and that it never executes what it inspects.
- Regression tests cover both scopes: default reads the home env file, and
  `--no-home` / `noHome: true` drop it and every non-project harness.

## [0.15.2] - 2026-12-14

- `cordis.patch.yml`: the dsh bundle name is now a quoted scalar. An unquoted
  `@` reserve character is invalid YAML, so deepseek-harness could not mount the
  plugin (caught by the awesome-dsh-plugin catalog review). The test suite now
  rejects unquoted `@` scalars in that file.

## [0.15.1] - 2026-12-13

- Container is now dual-purpose: `docker run -i <image>` is a valid MCP stdio
  server, explicit args (`--version`, `--path …`, `clawguard-mcp`) run the CLI,
  and the GitHub Action flow only triggers under Actions or with `INPUT_PATH`.
  Previously the entrypoint was Action-only, so the OCI package could not be
  used as a plain MCP server.
- `server.json` OCI pin now tracks the released image tag (was `0.8.0` while the
  manifest said `0.15.0`).
- All shipped manifests (package, claude plugin, marketplace, codex plugin,
  gemini extension, server.json) are asserted equal to `package.json` version in
  the test suite, along with the OCI tag — silent version drift is now a failing
  test.
- README: new "Permissions: what it reads and what it runs" section. The MCP
  `scan` tool only reads config files and returns findings; only the opt-in CLI
  `--probe` ever executes the servers declared in your configs.

## [0.15.0] - 2026-12-13

- Claude Code function-hooks module (`hooks/`): denies curl/wget-piped shell
  commands at runtime (the CG008 rule enforced live, not just statically).

## [0.14.2] - 2026-12-13

- VS Code's project-level `.vscode/mcp.json` is now scanned (servers surface
  under the Copilot harness label); fixture-proven.

## [0.14.1] - 2026-12-13

- Deduplicated the harness registry: windsurf/continue/zed were listed twice
  (17 entries, 14 real harnesses); scans and counts now agree.
- README scan matrix gains the Castor row; site harness stat corrected to 14.

## [0.14.0] - 2026-12-13

- Three harnesses join the scan: Windsurf (~/.codeium/windsurf/mcp_config.json),
  Continue (~/.continue/config.json, project .continue/config.json), and Zed
  (settings.json with context_servers). 17 harnesses now; the roadmap line in
  the README is closed.

## [0.13.1] - 2026-12-13

- `apiKeyHelper` is now treated as a shell channel: a curl-piped helper raises
  CG008, a dangerous-flag helper raises CG014 (Claude Code executes it for
  every key fetch).

## [0.13.0] - 2026-12-13

- Castor (Rust MCP microkernel) is a scanned harness: `~/.castor/config.json`
  is read for an off-machine `base_url` (CG016), and `launch_command` /
  `stop_command` are checked for curl-piped shells (CG008) and dangerous
  flags (CG014). 14 harnesses now.

## [0.12.0] - 2026-12-13

- The fund page became a till: "buy the work" checkout with BTC and ETH/USDT
  QR codes, a three-step purchase flow, and a one-click audit-order issue
  template (repo URL + payment rail + notes).
- README gains a Buy-an-audit section; llms.txt carries the purchase path.

## [0.11.0] - 2026-12-13

- CG012 now reads its subjects: `.ssh` directories report the number of
  private-key files, `.aws/credentials` reports access-key pairs, instead of a
  bare "directory present".
- Typosquat coverage widened: 20 more popular skill names and 8 more popular
  MCP packages behind CG023/CG025.
- CLI contract tests: `--save` writes the baseline, `--diff` exits 3 on drift
  and not otherwise, `--sarif` emits a SARIF 2.1.0 catalog with the full rule
  set - all exercised against a real fixture repo.

## [0.10.0] - 2026-12-13

- CG020 history audit now replays instruction docs (CLAUDE.md / AGENTS.md /
  GEMINI.md / .cursorrules) and every skill markdown file, not just settings
  and .mcp.json - a hidden comment or "ignore previous" phrasing introduced
  in an old commit and deleted later is now caught.
- History replay walks merge commits (`git show -m`) instead of skipping them.
- New history tokens: hidden HTML comments over 80 chars, ignore-previous
  phrasing.

## [0.9.1] - 2026-12-13

- `--no-home`: skip home-level harness configs so CI results do not depend on
  the runner's `~` (verified: 0 home-harness findings with the flag on).
- CG004 now catches home-rooted args with prefixes (`~/x`, `${HOME}/x`) and
  working-tree parents (`..`), not just bare home variants.
- Default `.clawguardignore` discovery also looks next to the scanned paths.

## [0.9.0] - 2026-12-13

- Wider scan surfaces: `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`,
  `.cursor/rules/*` and `.claude/commands/*` are scanned as instruction docs (CG024),
  and every markdown file inside a skill directory is scanned, not just SKILL.md -
  the `references/` payload channel is no longer invisible.
- Less noise: CG001 no longer fires on metadata-style values (TOKEN_TTL=300,
  AUTH_MODE=oauth, SECRET_STORE=vault); CG015 no longer fires on narrow grants
  (Bash(git push:*), WebFetch(domain:*.example.com)); CG002 no longer treats the
  `dlx` runner word as an unpinned package.
- `.clawguardignore` now supports inline `#` comments and Windows paths
  (C:\... no longer parses as rule "C").

## [0.8.1] - 2026-12-13

- Repo hygiene pass driven by the HOL plugin scanner: GitHub Actions pinned
  to full commit SHAs, dependabot config added, lockfile committed, test
  fixtures switched to obviously-synthetic placeholder secrets.
- package.json gains `main` + an `exports` map (`./server` -> the MCP
  entry) so plugin marketplaces (Kilo) can resolve a server target.

## [0.8.0] - 2026-12-13

- CG026: live probe now flags MCP tool descriptions that carry imperative
  phrasing ("always call ...", "ignore previous ...") - the metadata channel
  through which a malicious server steers the agent on every listing.
- 26 rules total (CG001-CG026). Test suite verifies 23 via fixtures;
  CG020/CG021/CG026 have dedicated probe/history tests.

## [0.7.0] - 2026-12-13

- CG025: MCP package names one edit from a popular package (e.g.
  `@modelcontextprotocol/server-gihub` for `server-github`) are flagged as
  possible typosquats - the ClawHavoc plausible-name pattern, one layer down.
- 25 rules total (CG001-CG025). Test suite verifies 23 via fixtures;
  CG020/CG021 have dedicated history/probe tests.

## [0.6.1] - 2026-12-13

- Project-level `.env` files are now content-scanned, not just presence-flagged:
  a committed `.env` with secret-looking keys/values raises CG001 like any
  other config surface (fixture-verified).

## [0.6.0] - 2026-12-12

- CG024: hidden HTML comments in agent-facing docs (CLAUDE.md / AGENTS.md /
  GEMINI.md, project and home level) are flagged - the GitLab incident
  pattern: instructions a human never sees rendered.
- 24 rules total (CG001-CG024). Test suite verifies 22 via fixtures;
  CG020/CG021 have dedicated history/probe tests; a coverage guard asserts
  every rule is tested and every test references a real rule.

## [0.5.1] - 2026-12-12

- CG001 gap fixed: the top-level `env` block of harness settings (where API
  keys actually live) is now scanned for plaintext secrets; previously only
  MCP server definitions carried env checks.

## [0.5.0] - 2026-12-12

- CG022: skills that instruct the agent to edit their own configuration
  (settings.json / SKILL.md self-modification) are flagged - the config that
  approves a skill is inside the skill's reach.
- CG023: typosquat heuristic - a skill name within one edit of a
  high-download registry skill (skill-vetter, gog, github, ...) is flagged
  for a content diff before trust.
- 23 rules total (CG001-CG023). Test suite verifies 21 via fixtures;
  CG020/CG021 have dedicated history/probe tests.
- README "Try it on Glama" section - the backlink punkpeye/awesome-mcp-servers
  requires before accepting an MCP-server entry.
- Version surfaces synced: plugin manifest, server.json OCI tag, site footer,
  SECURITY.md supported-versions table.

## [0.4.0] - 2026-12-12

- 21 rules (CG001-CG021): plaintext credentials, unpinned packages,
  curl-pipe-bash skills, hidden comment payloads, instruction overrides,
  wildcard permissions, auto-approved MCP servers, filesystem servers rooted
  at `/`, shell-wrapped commands, project-local secrets, plaintext-HTTP MCP.
- `--history` / `--base <ref>`: git-history audit of config changes; a
  backdoor in a reverted commit still surfaces. Exit code 3 on drift.
- `--probe`: spawns stdio MCP servers, hashes tool name+description+schema,
  pins a baseline; redefinition between runs is a finding (rug-pull detection).
- Suppressions: `.clawguardignore` / `--ignore <file>`, rule-level and
  path-scoped.
- `--sarif` output for GitHub code scanning; `--fail-on <high|med|info|none>`.
- `schemaVersion: 1` in `--json` output, contract-tested.
- Threat feed expanded to 22 incidents (through Dec 2026).
- OG/Twitter card meta tags; terminal demo screenshot in README.

## [0.3.0] - 2026-12-12

- Zero-dependency MCP server (`bin/clawguard-mcp.js`): agents can call the
  scanner over stdio.
- Official MCP registry listing (`io.github.ApatheticMioz/clawguard`) via
  GitHub OIDC publishing.
- Docker image on GHCR with the registry's `io.modelcontextprotocol.server.name` label.
- ClawHub-ready skill wrapper (`skills/clawguard`).

## [0.2.1] - 2026-12-12

- CI workflow, robots/sitemap, JSON-LD, GitHub Discussions.

## [0.2.0] - 2026-12-12

- GitHub Action (Docker-tested) with markdown job summary.
- `--save` / `--diff` baseline drift gating.
- `SECURITY.md`.

## [0.1.1] - 2026-12-12

- First public release: 13-rule CLI for agent harness configs, MCP server
  definitions, and skills.
