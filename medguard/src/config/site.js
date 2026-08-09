import { mdiEmailOutline, mdiGithub, mdiLinkedin } from '@mdi/js'
// Single source of truth for site-wide metadata, navigation, and correspondence.
// Edit values here rather than hard-coding them in individual components.

export const site = {
  name: 'MedGuard',
  tagline: 'A pharmacist-facing drug-interaction reference tool.',
  establishedYear: 2026,
  legalEntity: 'MedGuard',
  // Change this in one place; the Contact page and footer both read it.
  contactEmail: 'contact@medguard.app',
}

// The single framing sentence that must appear wherever severity is shown. Keeping
// it here means every surface quotes the same wording. See ReferenceNote.vue.
export const DISCLAIMER =
  'Every severity value is a fixed lookup against published DDInter 2.0 data, not '
  + 'generated clinical advice. The pharmacist remains responsible for every decision.'

// Shown on the general-public "Compare medicines" view. That view is an identity
// tool, not a safety checker, so the wording sends people to a pharmacist for
// anything about taking medicines together.
export const PUBLIC_DISCLAIMER =
  'This tells you what a medicine is and what else it’s sold as. It does not tell you '
  + 'whether two medicines are safe to take together; for that, ask a pharmacist or doctor.'

// Primary navigation. `auth: true` shows only when signed in; `auth: false` only when
// signed out; omit `auth` to always show. `action` marks a click handler (sign out)
// rather than a route.
export const navLinks = [
  { label: 'Index', to: '/' },
  { label: 'Compare', to: '/compare' },
  { label: 'Check', to: '/check', auth: true },
  { label: 'Ask', to: '/ask', auth: true },
  { label: 'About', to: '/about' },
  { label: 'Contact', to: '/contact' },
  { label: 'Sign in', to: '/login', auth: false },
  { label: 'Sign out', action: 'logout', auth: true },
]

// Footer link groups (routes only).
export const footerLinks = [
  {
    title: 'Navigate',
    links: [
      { label: 'Index', to: '/' },
      { label: 'Compare', to: '/compare' },
      { label: 'About', to: '/about' },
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

// Correspondence. `href` is used verbatim; email is derived from site.contactEmail.
export const socials = [
  { label: 'Email', icon: mdiEmailOutline, href: `mailto:${site.contactEmail}` },
  { label: 'GitHub', icon: mdiGithub, href: 'https://github.com' },
  { label: 'LinkedIn', icon: mdiLinkedin, href: 'https://www.linkedin.com' },
]
