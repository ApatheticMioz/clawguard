import type { Register } from 'claude-code'

/**
 * ClawGuard mod: enforces the scanner's CG008 rule at runtime.
 *
 * Any Bash tool call that pipes a remote script straight into a shell
 * (curl ... | sh / wget ... | bash) is denied before it runs, mirroring
 * what `clawguard` reports statically. Everything else passes through.
 */
export const register: Register = (on) => {
  on('tool.call', ($, e, next) => {
    const command = typeof e.command === 'string' ? e.command : ''
    if (e.tool === 'Bash' && /(?:curl|wget)\b[^\n|]*\|\s*(?:ba|z|da)?sh\b/.test(command)) {
      return { deny: 'clawguard: curl/wget-piped shell detected (CG008) - fetch, inspect, then run' }
    }
    return next(e)
  })
}