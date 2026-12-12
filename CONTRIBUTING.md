# Contributing to ClawGuard

ClawGuard is a zero-dependency Node CLI. That constraint is a feature, not a
limitation: every contribution must keep it true. No runtime dependencies,
ever. Dev-only tooling (tests use bare `node`) is fine.

## Ground rules

1. **Zero runtime dependencies.** `package.json` `dependencies` must stay empty.
   If your idea needs a library, either implement the needed part or argue it
   in an issue first.
2. **Offline-first.** The scanner reads files and exits. Network calls are
   allowed only behind explicit flags (`--probe` spawns servers you configure).
3. **Deterministic exit codes.** `0` clean, `1` HIGH findings (or any, with
   `--strict`), `2` usage/baseline errors, `3` drift vs a `--diff` baseline.
   Don't add new exit codes without a flag to request them.
4. **Findings carry fixes.** Every rule ships a `why` (incident or mechanism)
   and a `fix` (concrete action). A finding without a fix is half done.
5. **Voice.** Reports and rule text are plain, specific, and unembellished.
   No marketing adjectives.

## Adding a rule

1. Pick the next free `CG0xx` id in `src/rules.js`.
2. Add the entry: `severity` (`high|med|info`), `title`, `why` (name the
   incident or mechanism it came from), `fix`.
3. Implement the detector in `src/scan.js` (or `src/probe.js` for live-probe
   rules). Prefer one precise regex or one structural check over three vague
   ones; false positives cost trust faster than false negatives.
4. Add a fixture to `test/run.js` that fires it, and a counter-example that
   must not.
5. Run `node test/run.js`. It prints how many rules it verified; that number
   should go up.
6. Mention the rule in the PR body with the incident or repo that motivated it.

## Adding a harness

Harnesses live in `src/harnesses.js`. A harness is a name plus the config
paths it owns. If the harness keeps its MCP servers somewhere unusual, add a
`contextServers` shape instead of forcing it into `mcpServers`.

## Suppressions and baselines

`.clawguardignore` accepts `CGxxx`, `CGxxx:glob`, and bare globs. Keep that
surface small; if a finding class needs structured suppression (per-line,
per-finding id), propose it as an issue first.

## Pull requests

One rule or one harness per PR. Include the test. Expect review to focus on
false-positive rate, not style.