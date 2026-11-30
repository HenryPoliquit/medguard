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
// Accounts made before 2026-11-28 may have 6 characters.
export const validatePassword = (password) => (password ? true : 'Enter your password.')

// Length, not character mixes (NIST SP 800-63B). Firebase itself still accepts 6.
const MIN_NEW = 8
const isEmail = (password, email) =>
  Boolean(email) && password.trim().toLowerCase() === email.trim().toLowerCase()

export const validateNewPassword = (password, email) => {
  if (!password) return 'Create a password.'
  if (password.length < MIN_NEW) return `Use at least ${MIN_NEW} characters.`
  if (isEmail(password, email)) return 'Use something other than your email address.'
  return true
}

export const passwordChecks = (password = '', email = '') => [
  { text: `At least ${MIN_NEW} characters`, met: password.length >= MIN_NEW },
  { text: 'Not your email address', met: Boolean(password) && !isEmail(password, email) },
]
