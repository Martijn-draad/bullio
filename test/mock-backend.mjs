// A tiny stand-in for Supabase on 127.0.0.1:8820, for local tests. The code is always 123456.
import http from 'node:http';
const users = new Map(), matches = new Map(); let n = 0;
const token = u => ({ access_token: u.id, refresh_token: 'r-' + u.id, expires_in: 3600, user: { id: u.id, email: u.email, user_metadata: { username: u.username } } });
http.createServer(async (q, r) => {
  let raw = ''; for await (const c of q) raw += c;
  const b = raw ? JSON.parse(raw) : {}, url = new URL(q.url, 'http://x'), p = url.pathname, me = [...users.values()].find(u => 'Bearer ' + u.id === q.headers.authorization);
  const out = (s, j) => { r.writeHead(s, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, Authorization', 'Access-Control-Allow-Methods': '*', 'Content-Type': 'application/json' }); r.end(j === undefined ? '' : JSON.stringify(j)); };
  if (q.method === 'OPTIONS') return out(204);
  if (p === '/log') { console.log(b.text); return out(204); } // results of test/account.html
  const u = users.get(b.email);
  if (p.endsWith('/username_available')) return out(200, ![...users.values()].some(x => x.username.toLowerCase() === b.name.toLowerCase()));
  if (p.endsWith('/signup')) { if (u) return out(200, { identities: [] }); users.set(b.email, { id: 'user-' + ++n, email: b.email, password: b.password, username: b.data.username, photo: null, ok: false }); return out(200, { identities: [{}] }); }
  if (p.endsWith('/verify')) { if (!u || b.token !== '123456') return out(403, { error_code: 'otp_expired' }); u.ok = true; return out(200, token(u)); }
  if (p.endsWith('/token')) { if (b.refresh_token) return out(200, token([...users.values()].find(x => 'r-' + x.id === b.refresh_token))); if (!u || u.password !== b.password) return out(400, { error_code: 'invalid_credentials' }); return u.ok ? out(200, token(u)) : out(400, { error_code: 'email_not_confirmed' }); }
  if (/resend|recover/.test(p)) return out(200, {});
  if (!me) return out(401, {});
  if (p.endsWith('/user')) { me.password = b.password; return out(200, {}); }
  if (p.endsWith('/logout')) return out(204);
  if (p.endsWith('/delete_account')) { users.delete(me.email); matches.delete(me.id); return out(204); }
  if (p.endsWith('/profiles')) { if (q.method === 'PATCH') { if (b.username && [...users.values()].some(x => x !== me && x.username === b.username)) return out(409, { code: '23505' }); Object.assign(me, b); return out(204); } return out(200, [{ username: me.username, photo: me.photo }]); }
  if (p.endsWith('/web_matches')) { const m = matches.get(me.id) ?? new Map(); matches.set(me.id, m); if (q.method === 'POST') { for (const x of b) m.set(x.match_id, x); return out(201); } return out(200, [...m.values()].map(x => ({ payload: x.payload }))); }
  out(404, {});
}).listen(8820, '127.0.0.1');
