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
export const validatePassword = (password) => {
  if (!password) return 'Enter your password.'
  if (password.length < 6) return 'A password has at least 6 characters.'
  
  return true
}
