// Public mail and non-domains can never be listed; schema.sql refuses both too, and
// test/domains.test.js keeps the lists equal.

export const PUBLIC_MAIL_DOMAINS = [
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.com.ph', 'ymail.com', 'outlook.com', 'hotmail.com',
  'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com',
  'gmx.com', 'mail.com', 'zoho.com', 'yandex.com', 'yahoo.co.uk', 'hotmail.co.uk', 'live.co.uk', 'outlook.ph',
  'rocketmail.com', 'pm.me', 'protonmail.ch', 'gmx.net', 'fastmail.com', 'tutanota.com', 'tuta.io', 'mail.ru', 'qq.com',
  '163.com',
];

export const DOMAIN_SHAPE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

export const DOMAIN_WORDS = {
  shape: 'Enter a domain such as hospital.ph: letters, digits and hyphens, with a dot.',
  public: 'This is a public mail domain, so it can never give access.',
  duplicate: 'This domain is already on the list.',
};

export const normaliseDomain = (raw) => String(raw ?? '').trim().toLowerCase().replace(/^@/, '');

export function domainProblem(domain) {
  if (!DOMAIN_SHAPE.test(domain)) return 'shape';
  if (PUBLIC_MAIL_DOMAINS.includes(domain)) return 'public';
  return null;
}
