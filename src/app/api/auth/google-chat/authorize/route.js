import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { refuseUnlessRole } from '@/lib/authz';
import { CHAT_SCOPE, chatConfig } from '@/lib/clientChat';

// Admin clicks "Connect Google Chat": send them to Google to sign in with the sending account.
export async function GET() {
  const denied = await refuseUnlessRole(['admin']);
  if (denied) return denied;

  const { clientId, redirectUri, sender } = chatConfig();
  if (!clientId || !redirectUri) return Response.json({ error: 'Google Chat sign-in is not configured on the server' }, { status: 500 });

  // Checked again on the way back, so nobody else's sign-in can be pushed into the CRM.
  const state = randomBytes(24).toString('hex');
  const store = await cookies();
  store.set('gchat_state', state, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 600, path: '/api/auth/google-chat' });

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: `openid email ${CHAT_SCOPE}`,
    access_type: 'offline',
    prompt: 'consent',
    state,
    ...(sender ? { login_hint: sender } : {}),
  }).toString();
  return Response.redirect(url.toString());
}
