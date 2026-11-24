// The work-email domains the administrator manages (docs/audit/2026-11-06-email-domains-spec.md). A
// published domain gives professional access to every verified email on it, so two kinds of name
// can never be listed: public mail, where anyone can get an address, and anything that is not a
// domain. db/schema.sql refuses both in the table itself (the wall); these give the reason in words.
// test/domains.test.js holds the two lists equal.

export const PUBLIC_MAIL_DOMAINS = [
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.com.ph', 'ymail.com', 'outlook.com', 'hotmail.com',
  'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com',
  'gmx.com', 'mail.com', 'zoho.com', 'yandex.com', 'yahoo.co.uk', 'hotmail.co.uk', 'live.co.uk', 'outlook.ph',
  'rocketmail.com', 'pm.me', 'protonmail.ch', 'gmx.net', 'fastmail.com', 'tutanota.com', 'tuta.io', 'mail.ru', 'qq.com',
  '163.com',
];

// Lower-case labels of letters, digits and hyphens, no hyphen at either end, at least two of them.
export const DOMAIN_SHAPE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export const DOMAIN_WORDS = {
  shape: 'Enter a domain such as hospital.ph: letters, digits and hyphens, with a dot.',
  public: 'This is a public mail domain, so it can never give access.',
  duplicate: 'This domain is already on the list.',
};

// What the administrator typed, in the one form the table holds: " @PGH.gov.ph " is pgh.gov.ph.
export const normaliseDomain = (raw) => String(raw ?? '').trim().toLowerCase().replace(/^@/, '');

export function domainProblem(domain) {
  if (!DOMAIN_SHAPE.test(domain)) return 'shape';
  if (PUBLIC_MAIL_DOMAINS.includes(domain)) return 'public';
  return null;
}
