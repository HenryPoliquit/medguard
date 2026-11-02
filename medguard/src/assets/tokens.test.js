// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The palette's accessibility promise, checked against the file that ships it. A token
// edit that drops a text role below WCAG AA (4.5:1), or the focus ring or a control
// border below 3:1, fails here rather than in front of a pharmacist.
const css = readFileSync(new URL('./medguard.css', import.meta.url), 'utf8')
const root = css.match(/:root\s*{([^}]*)}/)[1]
const tokens = Object.fromEntries(
  [...root.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)].map(([, name, hex]) => [name, hex]),
)

function luminance(hex) {
  const channel = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// [foreground, background]: every text role on every surface it is set on.
const TEXT = [
  ['ink', 'surface-page'], ['ink', 'surface-panel'], ['ink', 'surface-card'],
  ['ink-muted', 'surface-page'], ['ink-muted', 'surface-panel'], ['ink-muted', 'surface-card'],
  ['ink-muted', 'brand-tint'], ['ink-muted', 'sev-ok-tint'], ['ink-muted', 'sev-caution-tint'],
  ['brand', 'surface-page'], ['brand', 'surface-card'], ['brand', 'brand-tint'],
  ['brand-strong', 'brand-tint'],
  ['surface-card', 'brand'], ['surface-card', 'brand-strong'],
  ['surface-card', 'sev-critical'],
  ['sev-critical-text', 'surface-card'], ['sev-critical-text', 'sev-critical-tint'],
  ['ink', 'sev-caution'], ['ink', 'sev-caution-tint'], ['sev-caution-text', 'surface-card'],
  ['sev-ok-text', 'surface-card'], ['sev-ok-text', 'sev-ok-tint'],
  ['ink', 'sev-gap-stripe'],
  ['error', 'surface-card'], ['error', 'surface-page'], ['error', 'error-tint'],
  ['surface-card', 'error'], ['surface-card', 'error-strong'],
  ['surface-page', 'ink'], ['on-ink-muted', 'ink'],
  // The accent: ink on the pink button, ink on the highlighter's swash.
  ['ink', 'mark'], ['ink', 'mark-tint'], ['ink', 'mark-soft'], ['ink', 'mark-hover'], ['ink', 'mark-light'],
]

// Not text: the focus ring, and borders that outline a control (WCAG 1.4.11).
const UI = [
  ['focus', 'surface-page'], ['focus', 'surface-card'],
  ['rule-strong', 'surface-page'], ['rule-strong', 'surface-card'],
  ['sev-gap', 'surface-card'],
  // The edge that says a filter or a letter is the one selected.
  ['mark', 'surface-card'],
]

describe('palette contrast', () => {
  it('measures contrast the way WCAG does', () => {
    expect(ratio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
  })

  it.each(TEXT)('--%s on --%s reads at 4.5:1 or better', (fg, bg) => {
    expect(tokens[fg], fg).toBeDefined()
    expect(tokens[bg], bg).toBeDefined()
    expect(ratio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5)
  })

  it.each(UI)('--%s on --%s stands out at 3:1 or better', (fg, bg) => {
    expect(tokens[fg], fg).toBeDefined()
    expect(tokens[bg], bg).toBeDefined()
    expect(ratio(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(3)
  })
})
