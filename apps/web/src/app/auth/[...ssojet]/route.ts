import { handleAuth } from '@ssojet/nextjs';

// Reads the SSOJET_* variables and APP_BASE_URL itself.
const auth = handleAuth({
  authorizationParams: { prompt: 'login' },
  logout: { allowGet: false },
});
export const { POST } = auth;

/** Coming back from a sign-in can fail, if only because of the back button. The library answers with JSON. */
export async function GET(request: Request) {
  const response = await auth.GET(request);
  if (response.status < 400 || !new URL(request.url).pathname.endsWith('/callback'))
    return response;
  if (response.status >= 500) console.error('SSOJet refused to finish a sign-in');
  const headers = new Headers(response.headers);
  headers.delete('content-type');
  headers.set('location', '/sign-in-again');
  return new Response(null, { status: 303, headers });
}
