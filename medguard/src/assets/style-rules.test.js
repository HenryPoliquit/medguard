import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import process from 'node:process'
import { describe, expect, it } from 'vitest'

// The rules every page keeps (docs/audit/2026-11-02-ui-redesign-spec.md): six text sizes, the
// spacing scale, no capitalised labels, no arrows on controls, no phrases strung on middle dots,
// one type family. PENDING lists the files not yet converted; each task of the redesign plan
// takes its files off, and the last leaves it empty.
const PENDING = new Set([
  'assets/medguard.css',
  'components/AppFooter.vue',
  'components/EditorialEmptyState.vue',
  'components/EditorialHeader.vue',
  'components/FoldedText.vue',
  'components/InteractionReadout.vue',
  'components/MedicineFinder.vue',
  'components/MedicineSlot.vue',
  'components/NavBar.vue',
  'components/ReferenceNote.vue',
  'components/SeverityBlock.vue',
  'components/UsLabelNote.vue',
  'composables/usePublicDrugProfile.js',
  'config/severity.js',
  'config/site.js',
  'util/presentation.js',
  'views/AboutView.vue',
  'views/AccountView.vue',
  'views/AdminView.vue',
  'views/BrandView.vue',
  'views/ChatView.vue',
  'views/CompareView.vue',
  'views/ContactView.vue',
  'views/DashboardView.vue',
  'views/FormularyView.vue',
  'views/HomeView.vue',
  'views/InteractionsView.vue',
  'views/LoginView.vue',
  'views/MedicinesView.vue',
  'views/MedicineView.vue',
  'views/SignupView.vue',
])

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
const checked = files.filter((f) => !PENDING.has(f))
const read = (f) => readFileSync(join(SRC, f), 'utf8')

// Every value a property takes, as written, outside comments.
function values(text, property) {
  const bare = text.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...bare.matchAll(new RegExp(`(?<![-\\w])(?:${property}):\\s*([^;}"']+)`, 'g'))]
    .map((m) => m[1].replace(/!important/, '').trim())
    .filter(Boolean)
}
const offenders = (test) => checked.flatMap((f) => test(f, read(f)).map((v) => `${f}: ${v}`))

describe('style rules', () => {
  it('sets every text size from the six steps', () => {
    expect(offenders((f, t) => values(t, 'font-size').filter((v) => !/^(var\(--step-[a-z]+\)|inherit)$/.test(v)))).toEqual([])
  })

  it('keeps every margin, padding and gap on the spacing scale', () => {
    // A border's overlap (-1px, -2px) and a printed page's margins (mm) are not spacing.
    const ok = /^(var\(--space-[1-9]\)|0|auto|inherit|-1px|-2px|\d+mm)$/
    const prop = 'margin(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|gap|row-gap|column-gap'
    expect(offenders((f, t) => values(t, prop).filter((v) => v.split(/\s+/).some((x) => !ok.test(x))))).toEqual([])
  })

  it('never capitalises a label', () => {
    expect(offenders((f, t) => (/text-transform:\s*uppercase/.test(t) ? ['uppercase'] : []))).toEqual([])
  })

  it('puts no arrow on a control', () => {
    expect(offenders((f, t) => (f.endsWith('.vue') && t.includes('→') ? ['→'] : []))).toEqual([])
  })

  it('strings no phrases on middle dots', () => {
    const shown = (f) => f.endsWith('.vue') || /^(config|util|composables)\//.test(f)
    expect(offenders((f, t) => (shown(f) && t.includes(' · ') ? ['·'] : []))).toEqual([])
  })

  it('uses one type family', () => {
    expect(offenders((f, t) => (/Fraunces|JetBrains/.test(t) ? ['retired face'] : []))).toEqual([])
  })

  it('lists only files that exist', () => {
    expect([...PENDING].filter((f) => !existsSync(join(SRC, f)))).toEqual([])
  })
})
