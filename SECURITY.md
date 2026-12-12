# Security policy

## Reporting a vulnerability

Open a GitHub issue, or email the maintainer via the GitHub profile.
For anything sensitive, prefer an issue titled "SEC:" and we will move it to a
private advisory if needed.

## Scope

ClawGuard itself is a read-only local scanner: it reads config files and skill
markdown, never phones home, never executes scanned content. The attack surface
ClawGuard introduces is therefore small:

- **Parsing untrusted JSON/TOML/YAML/Markdown.** All parsing is stdlib `JSON.parse`
  plus regexes; no eval, no dynamic require of scanned content.
- **Path handling.** Scanned paths are displayed, not executed.
- **Report output.** Markdown/JSON writers escape nothing by design (reports are
  for humans and CI); do not paste untrusted `--md` output into a shell.

## Threat model notes

- ClawGuard reads files the agent harnesses read. It does not run them. A
  malicious `SKILL.md` is data, not code, to ClawGuard.
- The scanner reports on *configuration* risk (credentials, pins, permissions,
  injection-prone patterns). It does not judge model behavior at runtime.
- False positives are documented per rule (e.g. CG008 can match long hex
  strings); each rule ships a `fix` string explaining the intent.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 0.2.x   | yes       |
| < 0.2   | no        |