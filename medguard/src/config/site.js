import {
  mdiAccountCircle, mdiAccountCircleOutline, mdiBookOpenPageVariant, mdiBookOpenPageVariantOutline,
  mdiClipboardCheck, mdiClipboardCheckOutline, mdiEmailOutline, mdiFormatListBulleted, mdiGithub, mdiHome,
  mdiHomeOutline, mdiLinkedin, mdiPill, mdiScaleBalance,
} from '@mdi/js'

export const site = {
  name: 'MedGuard',
  tagline: 'A drug-interaction reference for healthcare professionals.',
  // A test holds this equal to index.html.
  description: 'Look up any medicine by any of its names: its brands, forms and formulary listing. Professionals can also check interactions against published data.',
  url: 'https://medguard-516004.web.app',
  establishedYear: 2026,
  legalEntity: 'MedGuard',
  // Never medguard.app, which is another product's domain.
  contactEmail: 'paulpoliquit123@gmail.com',
}

export const DISCLAIMER =
  'Every severity is looked up in published DDInter 2.0 data. '
  + 'The healthcare professional remains responsible for every decision.'

// Firmer than PUBLIC_DISCLAIMER: it sits beside findings about the reader's own medicines.
export const PATIENT_DISCLAIMER =
  'These results are looked up in published reference data and shown for your information. '
  + 'They are not advice about your treatment. They do not know your doses or your health '
  + 'conditions, and an empty result does not mean a combination is safe. Never start, stop '
  + 'or change a medicine because of this page. Talk to your pharmacist or doctor first.'

export const PUBLIC_DISCLAIMER =
  'This tells you what a medicine is and the forms it comes in. It does not tell you '
  + 'whether two medicines are safe to take together. For that, ask a pharmacist or doctor.'

export const US_LABEL_NOTE = 'From the US prescribing label (FDA). Labels in the Philippines and Singapore may differ.'
export const STRENGTHS_BY_POSITION = 'A strength that names no ingredient is as the register writes it. Its order may not match the ingredients here.'
export const dailyMedUrl = (setId) => `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${encodeURIComponent(setId)}`

// What has been IMPORTED, not ambitions: an empty country would read as a medicine with no brands.
export const MARKETS = [
  { code: 'PH', label: 'Philippines' },
  { code: 'SG', label: 'Singapore' },
  { code: 'US', label: 'United States' },
]

const COUNTRY_NAMES = {
  PH: 'the Philippines',
  SG: 'Singapore',
  GB: 'the UK',
  US: 'the US',
}
export const countryName = (code) => COUNTRY_NAMES[code] || code
export const countryLabel = (code) => countryName(code).replace(/^the /, '')

export const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

export const PHOTO_TARGET = { least: 20, most: 50 }

// Resolution is never filtered by country.
export const ALL_MARKETS = 'ALL'

// From the time zone: no prompt, no network call, nothing leaves the browser (many PH browsers
// report en-US).
const US_ZONES = new Set([
  'America/New_York', 'America/Detroit', 'America/Chicago', 'America/Menominee',
  'America/Denver', 'America/Boise', 'America/Phoenix', 'America/Los_Angeles',
  'America/Anchorage', 'America/Juneau', 'America/Sitka', 'America/Metlakatla',
  'America/Yakutat', 'America/Nome', 'America/Adak', 'Pacific/Honolulu',
])
const US_ZONE_PREFIXES = ['America/Indiana/', 'America/Kentucky/', 'America/North_Dakota/', 'US/']

export function marketForTimeZone(timeZone) {
  if (timeZone === 'Asia/Manila') return 'PH'
  if (timeZone === 'Asia/Singapore' || timeZone === 'Singapore') return 'SG'
  if (timeZone && (US_ZONES.has(timeZone) || US_ZONE_PREFIXES.some((p) => timeZone.startsWith(p)))) return 'US'
  return ALL_MARKETS
}

export function defaultMarket() {
  try {
    return marketForTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  } catch {
    return ALL_MARKETS
  }
}

export const navLinks = [
  { label: 'My list', to: '/dashboard', auth: true, role: 'patient', group: 'tools' },
  { label: 'Check', to: '/check', auth: true, role: 'pharmacist', group: 'tools' },
  { label: 'Medicines', to: '/medicines', group: 'reference' },
  { label: 'Formulary', to: '/formulary', group: 'reference' },
  { label: 'Compare', to: '/compare', group: 'reference' },
  { label: 'Sign in', to: '/login', auth: false, group: 'account' },
  { label: 'Account', to: '/account', auth: true, group: 'account' },
  { label: 'Admin', to: '/admin', auth: true, admin: true, group: 'account' },
  { label: 'Sign out', action: 'logout', auth: true, group: 'account' },
]

// Role is null until the profile loads, so an unknown tier shows neither tier's tools.
export function menuFor({ isAuthenticated, role, isAdmin }) {
  const shown = navLinks.filter((l) => (l.auth === undefined || l.auth === isAuthenticated)
    && (l.role === undefined || l.role === role)
    && (!l.admin || isAdmin))
  const group = (g) => shown.filter((l) => l.group === g)
  return { tools: group('tools'), reference: group('reference'), account: group('account') }
}

const TAB = {
  home: { label: 'Home', to: '/', icon: mdiHomeOutline, iconHere: mdiHome },
  check: { label: 'Check', to: '/check', icon: mdiClipboardCheckOutline, iconHere: mdiClipboardCheck },
  list: { label: 'My list', to: '/dashboard', icon: mdiFormatListBulleted, iconHere: mdiFormatListBulleted },
  medicines: { label: 'Medicines', to: '/medicines', icon: mdiPill, iconHere: mdiPill },
  compare: { label: 'Compare', to: '/compare', icon: mdiScaleBalance, iconHere: mdiScaleBalance },
  formulary: { label: 'Formulary', to: '/formulary', icon: mdiBookOpenPageVariantOutline, iconHere: mdiBookOpenPageVariant },
  signIn: { label: 'Sign in', to: '/login', icon: mdiAccountCircleOutline, iconHere: mdiAccountCircle },
  account: { label: 'Account', to: '/account', icon: mdiAccountCircleOutline, iconHere: mdiAccountCircle },
}

export function tabsFor({ isAuthenticated, role }) {
  const first = { pharmacist: TAB.check, patient: TAB.list }[role] ?? TAB.home
  return [first, TAB.medicines, TAB.compare, TAB.formulary, isAuthenticated ? TAB.account : TAB.signIn]
}

export const footerLinks = [
  {
    title: 'Navigate',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Compare', to: '/compare' },
      { label: 'Medicines', to: '/medicines' },
      { label: 'Formulary', to: '/formulary' },
      { label: 'About', to: '/about' },
      { label: 'FAQ', to: '/faq' },
      { label: 'Contact', to: '/contact' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { label: 'Privacy', to: '/privacy' },
      { label: 'Terms', to: '/terms' },
    ],
  },
]

export const phoneLinks = footerLinks.flatMap((g) => g.links)
  .filter((l) => !['/', '/compare', '/medicines', '/formulary'].includes(l.to))

export const socials = [
  { label: 'Email', icon: mdiEmailOutline, href: `mailto:${site.contactEmail}` },
  { label: 'GitHub', icon: mdiGithub, href: 'https://github.com/HenryPoliquit' },
  { label: 'LinkedIn', icon: mdiLinkedin, href: 'https://www.linkedin.com/in/paulpoliquit/' },
]
