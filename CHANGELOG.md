# Changelog

All notable changes to this project. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.3.0] - 2026-12-12

- Zero-dependency MCP server (`bin/clawguard-mcp.js`): agents can call the scanner over stdio.
- Official MCP registry listing (`io.github.ApatheticMioz/clawguard`) via GitHub OIDC publishing.
- Docker image on GHCR with the registry's `io.modelcontextprotocol.server.name` label.
- ClawHub-ready skill wrapper (`skills/clawguard`).

## [0.2.1] - 2026-12-12

- CI workflow, robots/sitemap, JSON-LD, GitHub Discussions.

## [0.2.0] - 2026-12-12

- GitHub Action (Docker-tested) with markdown job summary.
- `--save` / `--diff` baseline drift gating.
- `SECURITY.md`.

## [0.1.1] - 2026-12-12

- First public release: 13-rule CLI for agent harness configs, MCP server definitions, and skills.

## [Unreleased]

- CG019: remote MCP server over plaintext HTTP flagged.
- CG020: git-history config audit (`--history`, `--base <ref>` for PR mode).
- Exit code 3 for drift (`--diff`); baseline-maturity note in terminal output.
- Suppressions: `.clawguardignore` / `--ignore <file>` (rule-level and path-scoped).
- CG021 live probe: `--probe` spawns stdio MCP servers, hashes tool name+description+schema, pins a baseline; drift between runs is a finding (rug-pull detection).
- CG022: skills that instruct the agent to edit its own config (self-modification clause) flagged.

## [0.4.0] - 2026-12-12

- 18 rules (CG001-CG018), incl. unpinned-package and executable-sibling skill checks.
- `--sarif` output for GitHub code scanning; `--fail-on <high|med|info|none>` thresholds.
- `schemaVersion: 1` in `--json` output.
- Threat feed expanded to 22 incidents (through Dec 2026).
- OG/Twitter card meta tags wired on the site.
- Terminal demo screenshot in README; version bumped to 0.4.0 (OCI tag follows).- CG023: typosquat heuristic - skill names within one edit of a high-download registry skill (skill-vetter, gog, github, ...) are flagged for a content diff before trust.
