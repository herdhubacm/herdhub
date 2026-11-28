// Core step 1 paths (replacement for the lost test-plans.js): mark sold, relist, delete,
// one free featured trial at a time, Prime approval, admin awaiting filter.
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const B = 'http://localhost:8790', UA = { 'User-Agent': 'Mozilla/5.0 test' };
const pool = new Pool({ connectionString: 'postgres://test:test@localhost:54329/herdhub' });
const q = (s, p) => pool.query(s, p);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m, x !== undefined ? JSON.stringify(x) : ''); } };
async function user(email, role) {
  const hash = await bcrypt.hash('Passw0rd!test', 10);
  await q(`INSERT INTO users (email,password_hash,name,state,city,email_verified_at,role) VALUES ($1,$2,$3,'TX','Amarillo',NOW(),$4) ON CONFLICT (email) DO NOTHING`, [email, hash, email.split('@')[0], role || 'user']);
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...UA }, body: JSON.stringify({ email, password: 'Passw0rd!test' }) });
  return (await r.json()).token;
}
let photo;
async function post(tok, fields) {
  const fd = new FormData();
  Object.entries({ category: 'bulls', tier: 'burger', title: 'Core test bull', description: 'Core path test listing.', state: 'TX', city: 'Amarillo', price: '3000', quantity: '1', ...fields }).forEach(([k, v]) => fd.append(k, v));
  fd.append('photos', new Blob([photo], { type: 'image/jpeg' }), 'p.jpg');
  const r = await fetch(B + '/api/listings', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, ...UA }, body: fd });
  return { status: r.status, body: await r.json() };
}
const api = async (tok, method, path, body) => {
  const r = await fetch(B + path, { method, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', ...UA }, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { status: r.status, body: d };
};
const row = async id => (await q('SELECT * FROM listings WHERE id=$1', [id])).rows[0];
const days = d => Math.round((new Date(d) - Date.now()) / 86400000);

(async () => {
  photo = await sharp({ create: { width: 200, height: 150, channels: 3, background: { r: 120, g: 60, b: 30 } } }).jpeg().toBuffer();
  const s = await user('core-seller@test.local');
  const other = await user('core-other@test.local');
  const admin = await user('core-admin@test.local', 'admin');

  console.log('Burger post, mark sold, relist, delete');
  const b = await post(s, {});
  let L = await row(b.body.id);
  ok(b.status === 201 && L.tier === 'burger' && L.status === 'active' && days(L.expires_at) === 30, 'Burger posts live for 30 days', [L.tier, L.status, L.expires_at]);
  let r = await api(other, 'POST', `/api/listings/${b.body.id}/sold`);
  ok(r.status === 403 || r.status === 404, 'only the owner can mark it sold', r.status);
  r = await api(s, 'POST', `/api/listings/${b.body.id}/sold`);
  L = await row(b.body.id);
  ok(r.status === 200 && L.status === 'sold' && L.sold_at && L.title === 'Core test bull', 'Mark Sold works and keeps the listing intact', [r.status, L.status]);
  r = await api(s, 'POST', `/api/listings/${b.body.id}/renew`);
  L = await row(b.body.id);
  ok(r.status === 200 && L.status === 'active' && L.sold_at === null && days(L.expires_at) === 30, 'Relist puts it back up for 30 days', [r.status, L.status, L.expires_at]);
  r = await api(s, 'DELETE', `/api/listings/${b.body.id}`);
  L = await row(b.body.id);
  ok(r.status === 200 && L.deleted_at, 'Delete marks it deleted', [r.status, L.deleted_at]);
  const pub = await api(null, 'GET', `/api/listings/${b.body.id}`);
  ok(pub.status === 404, 'a deleted listing is gone from the public page', pub.status);
  r = await api(s, 'POST', `/api/listings/${b.body.id}/renew`);
  ok(r.status >= 400, 'a deleted listing cannot be relisted', r.status);

  console.log('One free featured trial at a time');
  const r1 = await post(s, { tier: 'ribeye', title: 'Ribeye trial bull' });
  L = await row(r1.body.id);
  ok(r1.status === 201 && L.launch_promo === true && L.payment_status === 'free' && days(L.expires_at) === 30, 'Ribeye trial is free for 30 days', [L.launch_promo, L.payment_status]);
  const r2 = await post(s, { tier: 'sirloin', title: 'Second trial bull' });
  ok(r2.status === 409 && r2.body.code === 'FEATURED_LIMIT', 'a second Sirloin/Ribeye trial is refused', r2.body);
  const plans = await api(s, 'GET', '/api/listings/user/me/plans');
  ok(plans.body.featured_trial && Number(plans.body.featured_trial.id) === Number(r1.body.id), 'the running trial is reported to the form', plans.body);

  console.log('Prime needs approval');
  const p = await post(s, { tier: 'filet', category: 'ranches_farms', title: 'Prime ranch spot', price: '' });
  L = await row(p.body.id);
  ok(p.status === 201 && L.status === 'pending' && L.awaiting_approval === true && L.expires_at === null, 'Prime waits for approval with no clock running', [L.status, L.awaiting_approval, L.expires_at]);
  const aw = await api(admin, 'GET', '/api/admin/listings?awaiting=true');
  ok(aw.status === 200 && aw.body.listings.some(x => Number(x.id) === Number(p.body.id)), 'admin sees it under Awaiting approval', aw.body.listings && aw.body.listings.map(x => x.id));
  r = await api(other, 'POST', `/api/admin/listings/${p.body.id}/approve`);
  ok(r.status === 403, 'a non-admin cannot approve', r.status);
  r = await api(admin, 'POST', `/api/admin/listings/${p.body.id}/approve`);
  L = await row(p.body.id);
  ok(r.status === 200 && L.status === 'active' && L.awaiting_approval === false && days(L.expires_at) === 30, 'approval puts it live for 30 days', [r.status, L.status, L.expires_at]);
  const hp = await api(null, 'GET', '/api/listings/homepage');
  ok(hp.body.stakeholders.some(x => Number(x.id) === Number(p.body.id)), 'the approved Prime spot shows in Steakholders');

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
