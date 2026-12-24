// Accounts and sync with Supabase over plain https. Port of SupabaseBackend and AccountService.
import { BACKEND } from './config.js';
export const hasBackend = !!(BACKEND.host && BACKEND.key);
const base = /^https?:/.test(BACKEND.host) ? BACKEND.host : 'https://' + BACKEND.host;
const KEY = 'bullio-session';
let session = null, refreshing = null;
if (hasBackend) try { session = JSON.parse(localStorage.getItem(KEY)); } catch {}
const keep = s => { session = s; if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); };
export const current = () => session;

export const problems = {
  username: s => s.length < 3 || s.length > 16 ? 'Use 3 to 16 characters.' : /^[A-Za-z0-9_]+$/.test(s) ? '' : 'Use letters, numbers and underscores only.',
  email: s => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(s) ? '' : 'Enter a valid email address.',
  password: s => s.length < 8 ? 'Use at least 8 characters.' : '',
  code: s => s ? '' : 'Enter the code from the email.',
};
const TEXT = {
  offline: 'You’re offline. Check your connection and try again.', credentials: 'That email and password don’t match. Try again or reset your password.',
  unverified: 'Your email isn’t verified yet. Enter the code we sent you.', username: 'That username is taken. Pick another one.',
  email: 'There is already an account with this email. Sign in instead.', code: 'That code is wrong or has expired. Request a new one.',
  limit: 'Too many attempts. Wait a minute and try again.', expired: 'Your session has ended. Sign in again.',
};
class Problem extends Error { constructor(kind, text) { super(text || TEXT[kind]); this.kind = kind; } }
function problem(status, j) {
  switch (j.error_code || j.code || j.error) {
    case 'invalid_credentials': case 'invalid_grant': return new Problem('credentials');
    case 'email_not_confirmed': return new Problem('unverified');
    case 'user_already_exists': case 'email_exists': return new Problem('email');
    case 'otp_expired': return new Problem('code');
    case 'weak_password': return new Problem('weak', j.msg || 'Choose a stronger password.');
    case 'same_password': return new Problem('weak', 'Choose a password you haven’t used here before.');
    case 'over_email_send_rate_limit': case 'over_request_rate_limit': return new Problem('limit');
    case 'refresh_token_not_found': case 'refresh_token_already_used': case 'session_not_found': case 'session_expired': case 'bad_jwt': case 'PGRST301': case 'PGRST303': return new Problem('expired');
    case '23505': return new Problem('username');
  }
  return status === 429 ? new Problem('limit') : status === 401 ? new Problem('expired') : new Problem('server', `Something went wrong on our side (${status}). Try again in a moment.`);
}
async function request(method, path, { body, token, prefer } = {}) {
  const headers = { apikey: BACKEND.key, 'Content-Type': 'application/json' };
  // New style publishable keys are not tokens and may only travel in the apikey header.
  const bearer = token || (BACKEND.key.startsWith('ey') ? BACKEND.key : null);
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  if (prefer) headers.Prefer = prefer;
  let r;
  try { r = await fetch(`${base}/${path}`, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout?.(20000) }); } catch { throw new Problem('offline'); }
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch {}
  if (!r.ok) throw problem(r.status, j ?? {});
  return j;
}
function enter(t) {
  keep({ id: t.user.id, email: t.user.email, username: t.user.user_metadata?.username, access: t.access_token, refresh: t.refresh_token, until: Date.now() + t.expires_in * 1000 });
  return session;
}
async function token() {
  if (!session) throw new Problem('expired');
  if (session.until > Date.now() + 60000) return session.access;
  // Refresh tokens are single use, so concurrent callers share one refresh.
  refreshing ??= request('POST', 'auth/v1/token?grant_type=refresh_token', { body: { refresh_token: session.refresh } }).then(enter)
    .catch(e => { throw e.kind === 'credentials' ? new Problem('expired') : e; }).finally(() => { refreshing = null; });
  return (await refreshing).access;
}
const verify = (type, email, code) => request('POST', 'auth/v1/verify', { body: { type, email, token: code } }).then(enter).catch(e => { throw e.kind === 'expired' ? new Problem('code') : e; });

/** Returns true when signed in right away, false when the email still has to be verified. */
export async function signUp(username, email, password) {
  if (await request('POST', 'rest/v1/rpc/username_available', { body: { name: username } }) !== true) throw new Problem('username');
  const j = await request('POST', 'auth/v1/signup', { body: { email, password, data: { username } } });
  if (j?.access_token) { enter(j); return true; }
  // For a known address Supabase answers 200 with an empty identity list.
  if ((j?.identities ?? j?.user?.identities)?.length === 0) throw new Problem('email');
  return false;
}
export const verifySignUp = (email, code) => verify('signup', email, code);
export const resend = email => request('POST', 'auth/v1/resend', { body: { type: 'signup', email } });
export const signIn = (email, password) => request('POST', 'auth/v1/token?grant_type=password', { body: { email, password } }).then(enter);
export const forgot = email => request('POST', 'auth/v1/recover', { body: { email } });
export async function reset(email, code, password) {
  await verify('recovery', email, code);
  await request('PUT', 'auth/v1/user', { body: { password }, token: await token() });
}
export async function signOut() { try { await request('POST', 'auth/v1/logout?scope=local', { token: await token() }); } catch {} keep(null); }
export async function deleteAccount() { await request('POST', 'rest/v1/rpc/delete_account', { body: {}, token: await token() }); keep(null); }

const mine = () => `eq.${session.id}`;
export async function fetchProfile() { return (await request('GET', `rest/v1/profiles?id=${mine()}&select=username,photo`, { token: await token() }))[0] ?? null; }
export async function saveProfile(fields) { await request('PATCH', `rest/v1/profiles?id=${mine()}`, { body: { ...fields, updated_ms: Date.now() }, token: await token(), prefer: 'return=minimal' }); }
/** Sends finished matches that are new, then returns the account's latest 200. Repeating it changes nothing. */
export async function syncMatches(history) {
  const t = await token(), fresh = history.filter(m => !m.synced);
  for (let i = 0; i < fresh.length; i += 50)
    await request('POST', 'rest/v1/web_matches?on_conflict=user_id,match_id', { token: t, prefer: 'resolution=merge-duplicates,return=minimal', body: fresh.slice(i, i + 50).map(({ synced, ...m }) => ({ user_id: session.id, match_id: m.id, played_ms: m.at, payload: m })) });
  const rows = await request('GET', `rest/v1/web_matches?user_id=${mine()}&select=payload&order=played_ms.desc&limit=1000`, { token: t });
  return rows.map(r => ({ ...r.payload, synced: true }));
}
