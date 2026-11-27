import {
  mdiAccountCircle, mdiAccountCircleOutline, mdiBookOpenPageVariant, mdiBookOpenPageVariantOutline,
  mdiClipboardCheck, mdiClipboardCheckOutline, mdiEmailOutline, mdiFormatListBulleted, mdiGithub, mdiHome,
  mdiHomeOutline, mdiLinkedin, mdiPill, mdiScaleBalance,
} from '@mdi/js'
// Single source of truth for site-wide metadata, navigation, and correspondence.
// Edit values here rather than hard-coding them in individual components.

export const site = {
  name: 'MedGuard',
  tagline: 'A drug-interaction reference for healthcare professionals.',
  // Also in index.html, for what reads the page before any script runs; a test holds the two equal.
  description: 'Look up any medicine by any of its names: its brands, forms and formulary listing. Professionals can also check interactions against published data.',
  url: 'https://medguard-516004.web.app',
  establishedYear: 2026,
  legalEntity: 'MedGuard',
  // Change this in one place; the Contact page and footer both read it. Never medguard.app,
  // which is another product's domain (owner, 2026-10-26).
  contactEmail: 'paulpoliquit123@gmail.com',
}

// The single framing sentence that must appear wherever severity is shown. Keeping
// it here means every surface quotes the same wording. See ReferenceNote.vue.
export const DISCLAIMER =
  'Every severity is looked up in published DDInter 2.0 data. '
  + 'The healthcare professional remains responsible for every decision.'

// Shown on the patient dashboard, which is the one surface where a non-clinician sees
// severity values. Firmer than PUBLIC_DISCLAIMER because it appears beside real
// findings about the reader's own medicines: it must not read as permission to act.
export const PATIENT_DISCLAIMER =
  'These results are looked up in published reference data and shown for your information. '
  + 'They are not advice about your treatment. They do not know your doses or your health '
  + 'conditions, and an empty result does not mean a combination is safe. Never start, stop '
  + 'or change a medicine because of this page. Talk to your pharmacist or doctor first.'

// Shown on the general-public "Compare medicines" view. That view is an identity
// tool, not a safety checker, so the wording sends people to a pharmacist for
// anything about taking medicines together.
export const PUBLIC_DISCLAIMER =
  'This tells you what a medicine is and the forms it comes in. It does not tell you '
  + 'whether two medicines are safe to take together. For that, ask a pharmacist or doctor.'

// Beside every fact from a US label (boxed warning, storage): it is the US label, never a
// Philippine or Singapore box's own.
export const US_LABEL_NOTE = 'From the US prescribing label (FDA). Labels in the Philippines and Singapore may differ.'
// Beside a combination's strengths when one gives its amounts by position ("200 mg/325 mg Tablet").
export const STRENGTHS_BY_POSITION = 'A strength that names no ingredient is as the register writes it. Its order may not match the ingredients here.'
// The full label, by its set id, on the National Library of Medicine's DailyMed.
export const dailyMedUrl = (setId) => `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${encodeURIComponent(setId)}`

// Countries MedGuard holds brand data for, in the order they are offered.
//
// This is a list of what has actually been IMPORTED, not a list of ambitions. A country
// offered here with nothing behind it would be a promise the page does not keep — the
// reader picks it, sees an empty result, and concludes the medicine has no brands rather
// than that MedGuard has no data. Add an entry when its importer lands, not before.
//
// The Philippines is first: it is the market MedGuard is built for, and its brands come
// from the FDA register (docs/audit/2026-10-22-ph-fda-brands-spec.md). The UK is
// researched and not built; see docs/audit/2026-08-30-feature-research.md.
export const MARKETS = [
  { code: 'PH', label: 'Philippines' },
  { code: 'SG', label: 'Singapore' },
  { code: 'US', label: 'United States' },
]

// Country codes the brand data is scoped to. Display only — the API returns codes. Kept here, not in a
// composable, so util code (the search list's product line) can read them without the API client.
const COUNTRY_NAMES = {
  PH: 'the Philippines',
  SG: 'Singapore',
  GB: 'the UK',
  US: 'the US',
}
export const countryName = (code) => COUNTRY_NAMES[code] || code
// The name alone, for a list line: "Diclofenac; Philippines", not "the Philippines".
export const countryLabel = (code) => countryName(code).replace(/^the /, '')

// The row of letters an A to Z list jumps with (.az-jump).
export const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']

// The owner's target for box photos, which the admin Overview counts toward: a target, not a limit
// (docs/audit/2026-11-05-medicine-photos-plan.md).
export const PHOTO_TARGET = { least: 20, most: 50 }

// The "no filter" option. Kept because it is genuinely useful rather than as a hedge: a
// pharmacist handed a box a returning worker brought back needs to see every country's
// names at once, which is also why drug-name RESOLUTION is never filtered by this.
export const ALL_MARKETS = 'ALL'

// The first country a first-time visitor sees: the one they are in, read from the browser's
// time zone, when MedGuard covers it; otherwise every country. A reader who already chose a
// country keeps it.
//
// The time zone, not the IP address or the Geolocation API: it needs no permission prompt and
// no network call, and nothing about the reader leaves the browser. Not the language either,
// because many Philippine browsers report en-US. It is wrong only for a reader whose computer
// is set to another country's zone, and the picker corrects that in one click.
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

// Primary navigation, in groups (page reorganisation, 2026-10-31): the tools you came to use,
// then the reference pages, then the account. Home is the logo, and the footer keeps its link.
// `auth: true` shows only when signed in; `auth: false` only when signed out; omit `auth` to
// always show. `role` narrows a link to signed-in accounts of that tier — the pharmacist surfaces
// are useless to a patient account, which the API refuses with 403 anyway. `action` marks a click
// handler (sign out) rather than a route. About and Contact live in footerLinks, which AppFooter
// shows on every route.
export const navLinks = [
  // "My list", not "My medicines": it sits beside the public Medicines section (owner, 2026-10-27).
  { label: 'My list', to: '/dashboard', auth: true, role: 'patient', group: 'tools' },
  { label: 'Check', to: '/check', auth: true, role: 'pharmacist', group: 'tools' },
  { label: 'Medicines', to: '/medicines', group: 'reference' },
  { label: 'Formulary', to: '/formulary', group: 'reference' },
  { label: 'Compare', to: '/compare', group: 'reference' },
  { label: 'Sign in', to: '/login', auth: false, group: 'account' },
  // Every signed-in account: professional access and deleting the account (owner, 2026-10-28).
  { label: 'Account', to: '/account', auth: true, group: 'account' },
  // The site administrator only (`admin`: read from authStore.isAdmin), whatever the tier.
  { label: 'Admin', to: '/admin', auth: true, admin: true, group: 'account' },
  { label: 'Sign out', action: 'logout', auth: true, group: 'account' },
]

// The menu one session sees, by group. Role is null until the profile call lands, so an unknown
// tier shows neither tier's tools rather than flashing the professional's at a patient. The admin
// link is for the site administrator only; the API refuses the admin routes to anyone else.
export function menuFor({ isAuthenticated, role, isAdmin }) {
  const shown = navLinks.filter((l) => (l.auth === undefined || l.auth === isAuthenticated)
    && (l.role === undefined || l.role === role)
    && (!l.admin || isAdmin))
  const group = (g) => shown.filter((l) => l.group === g)
  return { tools: group('tools'), reference: group('reference'), account: group('account') }
}

// A phone's menu, in place of the groups above (owner, 2026-11-04): each tier's tool first, then the
// reference pages, then the account. Five at most, labelled, with an outline icon and a filled one
// for when it is selected. Reference chat is not among them: it opens over any page from its own
// button. Role is null until the profile call lands, so an unknown tier sees Home rather than
// another tier's tool, as menuFor shows neither.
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

// Footer link groups (routes only).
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

// What a phone's footer and its Account page link: the footer's links the tab bar does not have.
export const phoneLinks = footerLinks.flatMap((g) => g.links)
  .filter((l) => !['/', '/compare', '/medicines', '/formulary'].includes(l.to))

// Correspondence. `href` is used verbatim; email is derived from site.contactEmail.
export const socials = [
  { label: 'Email', icon: mdiEmailOutline, href: `mailto:${site.contactEmail}` },
  { label: 'GitHub', icon: mdiGithub, href: 'https://github.com/HenryPoliquit' },
  { label: 'LinkedIn', icon: mdiLinkedin, href: 'https://www.linkedin.com/in/paulpoliquit/' },
]
