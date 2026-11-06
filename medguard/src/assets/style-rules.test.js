import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

// The rules every page keeps (docs/audit/2026-11-02-ui-redesign-spec.md): six text sizes, the
// spacing scale, no capitalised labels, no arrows on controls, no phrases strung on middle dots,
// one type family.

// The suite runs from the package folder (vitest's root), whatever URL scheme a test sees.
const SRC = join(process.cwd(), 'src')
const files = []
;(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(vue|css|js)$/.test(name) && !/\.test\.js$/.test(name)) files.push(relative(SRC, path).split(sep).join('/'))
  }
})(SRC)
const read = (f) => readFileSync(join(SRC, f), 'utf8')

// Every value a property takes, as written, outside comments.
function values(text, property) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...bare.matchAll(new RegExp(`(?<![-\\w])(?:${property}):\\s*([^;}"']+)`, 'g'))]
    .map((m) => m[1].replace(/!important/, '').trim())
    .filter(Boolean)
}
const offenders = (test) => files.flatMap((f) => test(f, read(f)).map((v) => `${f}: ${v}`))
// The style a file sets: a stylesheet, or a component without its script (a `gap:` key in a
// JavaScript object is not spacing).
const styleOf = (f, t) => (f.endsWith('.js') ? '' : t.replace(/<script[\s\S]*?<\/script>/g, ''))

describe('style rules', () => {
  it('sets every text size from the six steps', () => {
    expect(offenders((f, t) => values(styleOf(f, t), 'font-size').filter((v) => !/^(var\(--step-[a-z]+\)|inherit)$/.test(v)))).toEqual([])
  })

  it('keeps every margin, padding and gap on the spacing scale', () => {
    // A border's overlap (-1px, -2px) and a printed page's margins (mm) are not spacing. A band
    // that runs to a phone's edges steps back out of the page's gutter, by a step of the scale.
    const ok = /^(var\(--space-[1-9]\)|calc\(-1\*var\(--space-[1-9]\)\)|0|auto|inherit|-1px|-2px|\d+mm)$/
    const prop = 'margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|gap|row-gap|column-gap'
    expect(offenders((f, t) => values(styleOf(f, t), prop).filter((v) => v.split(/\s+/).some((x) => !ok.test(x))))).toEqual([])
  })

  it('never capitalises a label', () => {
    expect(offenders((f, t) => (/text-transform:\s*uppercase/.test(t) ? ['uppercase'] : []))).toEqual([])
  })

  it('puts no arrow on a control', () => {
    expect(offenders((f, t) => (f.endsWith('.vue') && t.includes('→') ? ['→'] : []))).toEqual([])
  })

  it('strings no phrases on middle dots', () => {
    const shown = (f) => f.endsWith('.vue') || /^(config|util|composables)\//.test(f)
    // A browser tab's title is not on the page, and the router writes the same separator.
    const page = (t) => t.replace(/document\.title = .*/g, '')
    expect(offenders((f, t) => (shown(f) && page(t).includes('·') ? ['·'] : []))).toEqual([])
  })

  it('uses none of the retired classes', () => {
    const retired = /\b(btn-ink|btn-ghost|label-eyebrow|font-display|mono-line|editorial-[a-z]+|EditorialHeader|EditorialEmptyState)\b/
    expect(offenders((f, t) => (retired.test(t) ? [t.match(retired)[0]] : []))).toEqual([])
  })

  it('uses one type family', () => {
    expect(offenders((f, t) => (/Fraunces|JetBrains/.test(t) ? ['retired face'] : []))).toEqual([])
  })

  // Owner, 2026-11-02: the square corners and black outlines caught the eye before the content.
  it('takes every corner from the radius tokens', () => {
    const ok = /^(var\(--radius(-sm|-lg|-full)?\)|0)$/
    expect(offenders((f, t) => values(styleOf(f, t), 'border-radius').filter((v) => v.split(/\s+/).some((x) => !ok.test(x))))).toEqual([])
  })

  it('draws no heavy ink outline, except a US boxed warning, which FDA prints as a ruled box', () => {
    const bare = (t) => t.replace(/\.us-label-box\s*{[^}]*}/g, '')
    expect(offenders((f, t) => (/2px solid var\(--ink\)/.test(bare(styleOf(f, t))) ? ['2px ink outline'] : []))).toEqual([])
  })

  // Revoke had no padding at all because the danger classes sat outside the shared button rule.
  it('gives every kind of button one height and padding, from one rule', () => {
    const css = read('assets/medguard.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const base = css.match(/\.btn-primary,\s*\.btn-secondary,\s*\.btn-danger,\s*\.btn-danger-ghost\s*{([^}]*)}/)
    expect(base, 'the shared button rule').not.toBeNull()
    expect(base[1]).toContain('min-height: var(--control-height)')
    expect(base[1]).toMatch(/padding: var\(--space-2\) var\(--space-5\)/)
  })

  // Owner, 2026-11-02: hovering uses the accent too, lighter than what is selected.
  it('never fills a hovered control with the grey panel', () => {
    const grey = /:hover[^{}]*{[^}]*(?:background|background-color):\s*var\(--surface-panel\)/
    expect(offenders((f, t) => (grey.test(styleOf(f, t).replace(/\/\*[\s\S]*?\*\//g, '')) ? ['grey hover'] : []))).toEqual([])
  })

  // Owner, 2026-11-02: every button answers the pointer, by colour or otherwise. A button in a
  // .seg, an .az-jump or a row of tabs takes its hover from the group, so it is named here.
  it('gives every button a hover', () => {
    const inAGroup = new Set(['frm-tab', 'country-tab', 'country-chip', 'browse-by', 'letter', 'group'])
    const hovered = new Set(files.flatMap((f) => [...styleOf(f, read(f)).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([\w-]+)[^{},]*:hover/g)].map((m) => m[1])))
    const tags = (t) => [...t.replace(/<script[\s\S]*?<\/script>/g, '').matchAll(/<(?:button|v-btn)\b[^>]*>/g)].map((m) => m[0])
    expect(offenders((f, t) => (f.endsWith('.vue') ? tags(t) : []).filter((tag) => {
      if (/role="tab"/.test(tag)) return false
      const classes = tag.match(/\sclass="([^"]*)"/)?.[1].split(/\s+/) ?? []
      return !classes.some((c) => hovered.has(c) || inAGroup.has(c))
    }))).toEqual([])
  })

  // Owner, 2026-11-02: a field being typed in takes the accent, its icons too. Links and buttons
  // keep --focus, the keyboard's ring.
  it('gives a field being typed in the accent, on its edge and its icons', () => {
    const css = read('assets/medguard.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = (selector) => css.match(new RegExp(`${selector}[^{]*{([^}]*)}`))?.[1] ?? ''
    expect(rule(String.raw`\.v-field--variant-plain\.v-field--focused \{`.slice(0, -3))).toContain('var(--mark)')
    expect(rule(String.raw`\.search-input:focus`)).toContain('var(--mark)')
    expect(rule(String.raw`\.v-field--focused \.v-field__prepend-inner \.v-icon`)).toContain('color: var(--mark)')
    expect(rule(String.raw`\.search-input\[type="search"\]:focus`)).toContain('%23FF4FA3')
  })

  // Owner, 2026-11-02: a form that refuses must say why. A field that can be wrong never hides its
  // message, and red beats the accent while it is wrong.
  it('never hides the message of a field that can be wrong', () => {
    const tags = (t) => [...t.matchAll(/<(?:v-text-field|v-textarea)\b[^>]*>/g)].map((m) => m[0])
    expect(offenders((f, t) => (f.endsWith('.vue') ? tags(t) : [])
      .filter((tag) => /:rules|:error-messages/.test(tag) && /\shide-details(?!="auto")/.test(tag)))).toEqual([])
    expect(read('components/PasswordField.vue')).toContain('hide-details="auto"')
  })

  it('draws a field that is wrong in red, even while it is being typed in', () => {
    const css = read('assets/medguard.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const at = (selector) => css.indexOf(selector)
    expect(at('.v-field--variant-plain.v-field--error')).toBeGreaterThan(at('.v-field--variant-plain.v-field--focused'))
    expect(css).toMatch(/\.v-field--variant-plain\.v-field--error\s*{[^}]*border-color: var\(--error\)/)
    expect(css).toMatch(/\.v-field--variant-plain\.v-field--error\.v-field--focused\s*{[^}]*var\(--error\)/)
  })

  // Owner, 2026-11-03: the pages say what a severity is, looked up in published data, and leave out
  // what it is not. The framing stays; only the disclaiming sentence goes.
  it('never says a severity is not generated', () => {
    const said = /None is\s+generated|never\s+generated|not\s+generated/i
    expect(offenders((f, t) => (said.test(f.endsWith('.js') && !f.startsWith('config/') ? '' : t) ? [t.match(said)[0]] : []))).toEqual([])
  })

  // An icon with no words must still name itself, to a screen reader and in its tooltip.
  it('gives every icon button a label', () => {
    const tags = (t) => [...t.matchAll(/<IconButton\b[^>]*>/g)].map((m) => m[0])
    expect(offenders((f, t) => (f.endsWith('.vue') ? tags(t) : []).filter((tag) => !/\s:?label=/.test(tag)))).toEqual([])
  })

  // The framework fades the top of a text area, to hide text scrolling under a floating label.
  // These fields have no such label, and at their padding the fade cut the first line in half.
  it('never fades the first line of a text area', () => {
    const css = read('assets/medguard.css').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.match(/\.v-field--variant-plain textarea\.v-field__input\s*{([^}]*)}/)?.[1] ?? ''
    expect(rule).toContain('-webkit-mask-image: none')
    expect(rule).toMatch(/[^-]mask-image: none/)
  })

  // Owner, 2026-11-03: the paste box was the only text area ruled like a notepad.
  it('rules no text area', () => {
    const ruled = /textarea[^{}]*{[^}]*repeating-linear-gradient/
    expect(offenders((f, t) => (ruled.test(styleOf(f, t)) ? ['ruled text area'] : []))).toEqual([])
  })

  it('never sizes a button on its own', () => {
    expect(offenders((f, t) => (/<v-btn\b[^>]*\bsize=/.test(t) ? ['size on a v-btn'] : []))).toEqual([])
  })

  // Owner, 2026-11-04: the chat's button takes the accent, with ink on it as on any primary button.
  it('draws the chat button in the accent', () => {
    const css = styleOf('components/ReferenceChat.vue', read('components/ReferenceChat.vue')).replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.match(/\.chat-launcher\s*{([^}]*)}/)?.[1] ?? ''
    expect(rule).toContain('background: var(--mark)')
    expect(rule).toContain('color: var(--ink)')
  })

  // A credit can be a pasted link, and a caption that cannot wrap pushes a phone's page sideways.
  it("wraps a long credit in a box photo's caption", () => {
    const css = styleOf('components/BoxPhoto.vue', read('components/BoxPhoto.vue'))
    expect(css.match(/\.box-photo figcaption\s*{([^}]*)}/)?.[1] ?? '').toContain('overflow-wrap: anywhere')
  })

  // Final review, 2026-11-06: the admin area's phone row scrolls sideways, which clips whatever
  // overflows it, so the row itself leaves room for the focus ring (2px, 2px out) round each link.
  it("leaves room for the focus ring inside the admin area's phone row", () => {
    const css = styleOf('views/AdminLayout.vue', read('views/AdminLayout.vue')).replace(/\/\*[\s\S]*?\*\//g, '')
    const phone = css.slice(css.indexOf('@media (max-width: 599.98px)'))
    expect(phone.match(/\.admin-pages\s*{([^}]*)}/)?.[1] ?? '').toMatch(/padding: var\(--space-[1-9]\)/)
  })

  // Owner, 2026-11-06: the admin panel starts open on a tablet, where it takes 200px of the window, so
  // the decided-applications table stacks by the width of its own column, not of the window.
  it('stacks the applications table by the width of the admin column', () => {
    const layout = styleOf('views/AdminLayout.vue', read('views/AdminLayout.vue'))
    expect(layout.match(/\.admin-page\s*{([^}]*)}/)?.[1] ?? '').toContain('container-type: inline-size')
    const page = styleOf('views/AdminView.vue', read('views/AdminView.vue'))
    expect(page).toMatch(/@container \(max-width: 720px\)\s*{\s*\.app-table,/)
    expect(page).not.toMatch(/@media \(max-width: 720px\)/)
  })

  // Owner, 2026-11-04: phones have a tab bar and tablets the desktop's menu, so nothing opens a drawer.
  it('has no phone drawer left', () => {
    expect(offenders((f, t) => (/v-navigation-drawer|v-app-bar-nav-icon/.test(t) ? ['drawer'] : []))).toEqual([])
  })

})
