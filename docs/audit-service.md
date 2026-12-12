# The paid audit, in writing

What a buyer gets, so nothing is a surprise on either side.

## Scope

One agent workspace: home-level harness configs, one project (or monorepo
root), all MCP server definitions, all skill directories. Redact secrets
before handing it over; the audit reads structure, not key values.

## Deliverables

1. `clawguard --history --probe --md` run against the workspace: every
   finding with rule id, severity, file, and the fix text.
2. A manual read of whatever regexes cannot see: hook logic, server
   commands, skill prose, permission interactions. Written as notes
   attached to the report, not a rewrite of it.
3. A re-run after fixes, showing the delta. That delta is the product.

## Turnaround and price

Report within 24h of receiving the workspace. 49 USDT or ETH equivalent,
or BTC at the day's rate. Payment link goes in the issue thread; the
report ships when it is right, not when the coin clears.

## Out of scope

Runtime behaviour (that is `agent-scan`'s country), model selection, and
anything that requires the workspace to phone home. ClawGuard judges what
the agent can reach on disk; this audit adds the human read on top.

## What a finding looks like

Straight from a real run (this machine, this week):

```
### [MED] CG005 - Auto-approved MCP servers

- Harness: Claude Code / Claude Desktop
- Location: .claude/settings.json
- What was found: enableAllProjectMcpServers: true - project configs can
  self-approve (CVE-2025-59536 class)
- Why it matters: repo-controlled .mcp.json could auto-approve all MCP
  servers on launch - a malicious repo became code execution the moment
  you opened it.
- Fix: require explicit per-server approval; block blanket enable-all flags
  in shared/project configs.
```

Every finding ships with the fix, not just the complaint.

## Ordering

Open an issue titled "Audit request", attach or link the workspace (or a
repo), and note the payment preference. See the fund section on the site
for addresses.