const AUTH_STORAGE_KEY = 'esign.auth';
const ACCESS_TOKEN_KEY = 'esign.access-token';

/** Read the short-lived bearer token without making localStorage the source of truth. */
export const readAccessToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  const sessionToken = window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
  if (sessionToken) return sessionToken;
  try {
    // Compatibility for existing test fixtures and one-time migration of old sessions.
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    const token = raw ? JSON.parse(raw)?.tokens?.accessToken : null;
    if (typeof token === 'string' && token) {
      window.sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
      return token;
    }
  } catch {
    // Ignore malformed client storage and let the API return an unauthenticated response.
  }
  return null;
};

export const writeAccessToken = (token?: string) => {
  if (typeof window === 'undefined') return;
  if (token) window.sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
  else window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
};
