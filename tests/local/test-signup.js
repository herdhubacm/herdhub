const { Pool } = require('pg');
const B = 'http://localhost:8790', UA = { 'User-Agent': 'Mozilla/5.0 test' };
const pool = new Pool({ connectionString: 'postgres://test:test@localhost:54329/herdhub' });
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m, x !== undefined ? JSON.stringify(x) : ''); } };
const api = async (tok, method, path, body) => {
  const r = await fetch(B + path, { method, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', ...UA }, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { status: r.status, body: d };
};
const { normalizePhone } = require('../../routes/auth');
(async () => {
  console.log('Phone cleanup');
  ok(normalizePhone('806-555-0101') === '(806) 555-0101', 'dashes');
  ok(normalizePhone('+1 (806) 555 0101') === '(806) 555-0101', 'leading +1');
  ok(normalizePhone('555-0101') === null, 'too short is refused');
  ok(normalizePhone('(106) 555-0101') === null, 'area code cannot start with 1');
  ok(normalizePhone('') === '', 'blank stays blank');

  console.log('Short sign-up');
  const em = `short${Date.now()}@test.local`;
  let r = await api(null, 'POST', '/api/auth/register', { name: 'Short Form', email: '  ' + em.toUpperCase() + ' ', password: 'Ranch2026pw', terms_accepted: true, newsletter_opt_in: true });
  ok(r.status === 201 && r.body.token, 'name, email, password and terms are enough', r.body);
  const u = (await pool.query('SELECT * FROM users WHERE email=$1', [em])).rows[0];
  ok(u && u.phone === null && u.state === null && u.city === null && u.newsletter_opt_in === true, 'saved lower-case and trimmed; no phone, state or city needed', u && [u.email, u.phone, u.state]);
  r = await api(null, 'POST', '/api/auth/register', { name: 'Again', email: em, password: 'Ranch2026pw', terms_accepted: true });
  ok(r.status === 409 && r.body.code === 'EMAIL_TAKEN' && /Sign in/.test(r.body.error), 'a taken email says to sign in', r.body);
  r = await api(null, 'POST', '/api/auth/register', { name: 'Bad', email: 'not-an-email', password: 'Ranch2026pw', terms_accepted: true });
  ok(r.status === 400 && /email address/.test(r.body.error), 'a broken email is refused with a fix', r.body);
  r = await api(null, 'POST', '/api/auth/register', { name: '  ', email: 'x@y.com', password: 'Ranch2026pw', terms_accepted: true });
  ok(r.status === 400 && /name/.test(r.body.error), 'a blank name is refused', r.body);
  r = await api(null, 'POST', '/api/auth/register', { name: 'Old Form', email: `old${Date.now()}@test.local`, password: 'Ranch2026pw', terms_accepted: true, phone: '806.555.0199', state: 'TX', city: 'Amarillo' });
  const old = (await pool.query('SELECT phone,state FROM users WHERE id=$1', [r.body.user.id])).rows[0];
  ok(r.status === 201 && old.phone === '(806) 555-0199' && old.state === 'TX', 'an old cached page that still sends phone, state and city keeps working', old);

  console.log('Sign-in messages');
  r = await api(null, 'POST', '/api/auth/login', { email: em, password: 'wrongpassword' });
  ok(r.status === 401 && r.body.code === 'BAD_LOGIN' && /reset your password/.test(r.body.error), 'wrong password says what to do next', r.body);
  const r2 = await api(null, 'POST', '/api/auth/login', { email: 'nobody' + Date.now() + '@test.local', password: 'wrongpassword' });
  ok(r2.status === 401 && r2.body.error === r.body.error, 'an unknown email gets the very same answer');
  r = await api(null, 'POST', '/api/auth/login', { email: ' ' + em.toUpperCase(), password: 'Ranch2026pw' });
  ok(r.status === 200 && r.body.token, 'sign in works with spaces and capitals', r.body);
  const tok = r.body.token;

  console.log('Phone from the listing form');
  r = await api(tok, 'PUT', '/api/auth/me/phone', { phone: '555-01' });
  ok(r.status === 400 && /10-digit/.test(r.body.error), 'a short number is refused', r.body);
  r = await api(null, 'PUT', '/api/auth/me/phone', { phone: '8065550101' });
  ok(r.status === 401, 'needs to be signed in');
  r = await api(tok, 'PUT', '/api/auth/me/phone', { phone: '8065550101' });
  ok(r.status === 200 && r.body.phone === '(806) 555-0101', 'saved and tidied', r.body);
  r = await api(tok, 'GET', '/api/auth/me');
  ok(r.body.phone === '(806) 555-0101' && r.body.name === 'Short Form', 'only the phone changed', [r.body.phone, r.body.name]);

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
