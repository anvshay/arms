// Input rules shared by self-registration and admin-created accounts.
// Each function returns an error message, or null when the value is acceptable.

export function passwordError(password) {
  if (typeof password !== 'string' || password.length === 0) return 'A password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  // bcrypt only uses the first 72 bytes, so longer passwords would be silently truncated
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must be at most 72 bytes';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain at least one letter and one digit';
  return null;
}

export function usernameError(username) {
  const u = typeof username === 'string' ? username.trim() : '';
  if (!/^[A-Za-z0-9_.-]{3,50}$/.test(u)) {
    return 'Username must be 3-50 characters: letters, digits, dot, dash or underscore';
  }
  return null;
}

export function emailError(email) {
  const e = typeof email === 'string' ? email.trim() : '';
  if (e.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return 'Enter a valid email address';
  return null;
}

// First error found among the given checks, or null.
export function firstError(...errors) {
  return errors.find(Boolean) || null;
}
