import { cookies } from 'next/headers';
import { getDb } from '@/lib/db';
import { getUserWithRole } from '@/lib/authz';
import { CHAT_SCOPE, chatConfig, requestToken, saveConnection } from '@/lib/clientChat';

// The email inside Google's ID token. It came straight from Google's token endpoint over HTTPS, so it
// is read without checking the signature.
function emailFromIdToken(idToken) {
  try {
    return String(JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString()).email || '').toLowerCase();
  } catch {
    return '';
  }
}

export async function GET(request) {
  const session = await getUserWithRole(['admin']);
  if (!session) return Response.json({ error: 'Not authorized — log in to the CRM as admin in this browser first' }, { status: 401 });

  const { redirectUri, sender } = chatConfig();
  if (!redirectUri) return Response.json({ error: 'Google Chat sign-in is not configured on the server' }, { status: 500 });
  // The public address of this site (behind the web server, request.url is the internal one).
  const back = (params) => Response.redirect(`${new URL(redirectUri).origin}/admin/chat?${new URLSearchParams(params)}`);

  const { searchParams } = new URL(request.url);
  const store = await cookies();
  const expected = store.get('gchat_state')?.value;
  store.set('gchat_state', '', { maxAge: 0, path: '/api/auth/google-chat' });

  if (searchParams.get('error')) return back({ chat_error: 'Google sign-in was cancelled or refused.' });
  const code = searchParams.get('code');
  if (!code || !expected || searchParams.get('state') !== expected) return back({ chat_error: 'The sign-in link expired — press Connect again.' });

  try {
    const { ok, data } = await requestToken({ code, grant_type: 'authorization_code', redirect_uri: redirectUri });
    if (!ok || !data.access_token) return back({ chat_error: `Google refused the sign-in (${data.error || 'unknown error'}).` });
    if (!String(data.scope || '').split(' ').includes(CHAT_SCOPE)) return back({ chat_error: 'Permission to send Chat messages was not granted — connect again and tick it.' });
    if (!data.refresh_token) return back({ chat_error: 'Google did not give a lasting sign-in — connect again.' });
    const email = emailFromIdToken(data.id_token || '');
    if (sender && email !== sender) return back({ chat_error: `Sign in with ${sender} (you used ${email || 'an unknown account'}).` });

    const db = await getDb();
    await saveConnection(db, { email, refreshToken: data.refresh_token, accessToken: data.access_token, expiresIn: data.expires_in, userId: session.userId });
    return back({ chat: 'connected' });
  } catch (err) {
    console.error('[ClientChat] connect failed:', err.message);
    return back({ chat_error: 'Could not finish the sign-in — please try again.' });
  }
}
