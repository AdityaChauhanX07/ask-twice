import { handleAuth } from '@ssojet/nextjs';

// Reads the SSOJET_* variables and APP_BASE_URL itself.
export const { GET, POST } = handleAuth({
  authorizationParams: { prompt: 'login' },
  logout: { allowGet: false },
});
