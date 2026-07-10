/**
 * Email validation function
 * @param {string} email - The email to validate
 * @returns {boolean|string} - Returns true if valid or an error message if invalid
 */
export const validateEmail = (email) => {
  if (!email) return 'Email is required'
  
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) return 'Please enter a valid email address'
  
  return true
}

/**
 * Password validation function
 * @param {string} password - The password to validate
 * @returns {boolean|string} - Returns true if valid or an error message if invalid
 */
export const validatePassword = (password) => {
  if (!password) return 'Password is required'
  if (password.length < 6) return 'Password must be at least 6 characters'
  
  return true
}
