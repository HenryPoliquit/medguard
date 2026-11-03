import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { marketForTimeZone, ALL_MARKETS, site, socials, navLinks, footerLinks, menuFor, DISCLAIMER } from './site'

describe('marketForTimeZone', () => {
  it('opens on the country a reader is in, when MedGuard covers it', () => {
    expect(marketForTimeZone('Asia/Manila')).toBe('PH')
    expect(marketForTimeZone('Asia/Singapore')).toBe('SG')
    for (const tz of ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
      'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Indiana/Indianapolis',
      'America/Kentucky/Louisville', 'America/Detroit', 'America/Boise', 'US/Eastern']) {
      expect(marketForTimeZone(tz), tz).toBe('US')
    }
  })

  it('shows every country to a reader elsewhere, or whose zone is unknown', () => {
    // America/Toronto and America/Mexico_City are not the US: a zone name's continent is
    // not a country.
    for (const tz of ['Europe/London', 'Asia/Kuala_Lumpur', 'Asia/Tokyo', 'America/Toronto',
      'America/Mexico_City', 'UTC', '', undefined]) {
      expect(marketForTimeZone(tz), String(tz)).toBe(ALL_MARKETS)
    }
  })
})

describe('the menu', () => {
  const labels = (group) => group.map((l) => l.label)

  // In groups, what you came to do first (page reorganisation spec, 2026-10-31).
  it('groups the menu: tools first, then reference, then the account', () => {
    const pro = menuFor({ isAuthenticated: true, role: 'pharmacist', isAdmin: false })
    // Reference chat is the round button on every page, not a page in the menu (owner, 2026-11-03).
    expect(labels(pro.tools)).toEqual(['Check'])
    expect(labels(pro.reference)).toEqual(['Medicines', 'Formulary', 'Compare'])
    expect(labels(pro.account)).toEqual(['Account', 'Sign out'])
    const patient = menuFor({ isAuthenticated: true, role: 'patient', isAdmin: false })
    expect(labels(patient.tools)).toEqual(['My list'])
    const out = menuFor({ isAuthenticated: false, role: null, isAdmin: false })
    expect(labels(out.tools)).toEqual([])
    expect(labels(out.reference)).toEqual(['Medicines', 'Formulary', 'Compare'])
    expect(labels(out.account)).toEqual(['Sign in'])
    expect(labels(menuFor({ isAuthenticated: true, role: 'pharmacist', isAdmin: true }).account)).toEqual(['Account', 'Admin', 'Sign out'])
  })

  // Role is null until the profile call lands: a patient must never see the professional's tools.
  it('shows no tools while the role is unknown', () => {
    const m = menuFor({ isAuthenticated: true, role: null, isAdmin: false })
    expect(m.tools).toEqual([])
    expect(labels(m.account)).toContain('Account')
  })

  it('leaves Home to the logo and the footer', () => {
    expect(navLinks.some((l) => l.to === '/')).toBe(false)
    expect(footerLinks[0].links[0]).toEqual({ label: 'Home', to: '/' })
  })

  it('names the patient\'s own list "My list", and keeps the footer\'s order', () => {
    // So it never reads as part of the public Medicines section beside it (owner, 2026-10-27).
    expect(navLinks.map((l) => l.label)).not.toContain('My medicines')
    expect(navLinks.find((l) => l.to === '/dashboard')).toMatchObject({ label: 'My list', auth: true, role: 'patient' })
    const footer = footerLinks[0].links.map((l) => l.label)
    expect(footer.slice(footer.indexOf('Compare'), footer.indexOf('Compare') + 4)).toEqual(['Compare', 'Medicines', 'Formulary', 'About'])
  })
})

describe('the admin link', () => {
  // Shown only to the site administrator (NavBar reads `admin`); the API refuses everyone else.
  it('is marked for the administrator, not for a tier', () => {
    const link = navLinks.find((l) => l.to === '/admin')
    expect(link).toMatchObject({ label: 'Admin', admin: true, auth: true })
    expect('role' in link).toBe(false)
  })
})

// medguard.app is another product's domain, not MedGuard's: mail sent there, data requests
// from the Privacy page included, would never reach the owner (2026-10-26).
describe('where the site sends people', () => {
  it('never names medguard.app, in the contact address or the sitemap', () => {
    expect(site.contactEmail).not.toMatch(/medguard\.app/)
    for (const f of ['public/sitemap.xml', 'public/robots.txt']) {
      expect(readFileSync(f, 'utf-8')).not.toMatch(/medguard\.app/)
    }
  })

  it('links each profile to a person, never to a site home page', () => {
    for (const s of socials.filter((x) => x.href.startsWith('http'))) {
      expect(new URL(s.href).pathname.replace(/\/$/, '')).not.toBe('')
    }
  })
})

describe('words for healthcare professionals', () => {
  it('makes the healthcare professional responsible, in the disclaimer and the tagline', () => {
    expect(DISCLAIMER.endsWith('The healthcare professional remains responsible for every decision.')).toBe(true)
    expect(site.tagline).toBe('A drug-interaction reference for healthcare professionals.')
  })
})
