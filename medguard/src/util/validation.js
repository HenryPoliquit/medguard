/**
 * Email validation function
 * @param {string} email - The email to validate
 * @returns {boolean|string} - Returns true if valid or an error message if invalid
 */
export const validateEmail = (email) => {
  if (!email) return 'Enter your email address.'
  
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) return 'That does not look like an email address.'
  
  return true
}

/**
 * Password validation function
 * @param {string} password - The password to validate
 * @returns {boolean|string} - Returns true if valid or an error message if invalid
 */
// Signing in asks only that one is there: accounts made before 2026-11-28 may have 6 characters.
export const validatePassword = (password) => (password ? true : 'Enter your password.')

// A new password (spec docs/audit/2026-11-28-sign-in-pages-spec.md): length, not character mixes,
// as NIST SP 800-63B asks. The website's rule only; Firebase itself still accepts 6.
const MIN_NEW = 8
const isEmail = (password, email) =>
  Boolean(email) && password.trim().toLowerCase() === email.trim().toLowerCase()

export const validateNewPassword = (password, email) => {
  if (!password) return 'Create a password.'
  if (password.length < MIN_NEW) return `Use at least ${MIN_NEW} characters.`
  if (isEmail(password, email)) return 'Use something other than your email address.'
  return true
}

// The rules shown beneath the field, ticked as they are met; nothing is met while it is empty.
export const passwordChecks = (password = '', email = '') => [
  { text: `At least ${MIN_NEW} characters`, met: password.length >= MIN_NEW },
  { text: 'Not your email address', met: Boolean(password) && !isEmail(password, email) },
]
