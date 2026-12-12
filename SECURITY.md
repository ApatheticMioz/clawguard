# Security policy

ClawGuard is a security tool, so it gets scanned too.

## Reporting a vulnerability in ClawGuard

The scanner reads untrusted configuration files and never executes what it
scans - that is the design, and it is also the attack surface worth probing:

- **Malformed config files.** A hostile `settings.json`, `mcp.json`, or
  `SKILL.md` should never crash the scan, hang it, or make it print more than
  it reads. Regex catastrophic backtracking is the known risk class; the
  scanners cap input length (300 KB per skill file) for exactly this reason.
- **Path traversal via config.** Findings report paths relative to the scan
  root; anything resolved from config values should stay inside it.
- **The MCP server mode.** `bin/clawguard-mcp.js` speaks JSON-RPC over stdio.
  Malformed frames should produce an error response, not a dead server.

Report by opening a GitHub issue with the smallest config file that reproduces
the behavior. For anything you'd rather not paste publicly, use a private
security advisory on the repo instead.

## What is in scope

- The CLI (`bin/clawguard.js`), the rules (`src/rules.js`, `src/scan.js`),
  the probe (`src/probe.js`), the MCP server, and the GitHub Action wrapper.
- False negatives matter: a rule that silently misses a pattern you expected
  is a bug. Open an issue with the rule id and the config that should have
  tripped it.

## What is out of scope

- Findings about what the scanned *agent* does at runtime. ClawGuard judges
  configuration on disk, not model behavior.
- Vulnerabilities in scanned third-party packages (that is what it tells you
  about; it does not fix them).

## Response expectations

Rules live in one file and findings are deterministic, so reproducing a report
takes minutes. Expect a triage comment, not a same-day patch: this is a
side-project scanner maintained between other work.
