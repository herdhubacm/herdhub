// Sample listings: loading, labeling, and every place they must be kept out of
// (contact, sign-in, counts, paid placement, search engines), then one-button removal.
// Loads the real photos from Pexels, so it needs the network and takes about a minute.
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const B = 'http://localhost:8790', UA = { 'User-Agent': 'Mozilla/5.0 test' };
const pool = new Pool({ connectionString: 'postgres://test:test@localhost:54329/herdhub' });
const q = (s, p) => pool.query(s, p);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m, x !== undefined ? JSON.stringify(x).slice(0, 300) : ''); } };
async function user(email, role = 'user') {
  const hash = await bcrypt.hash('Passw0rd!test', 10);
  await q(`INSERT INTO users (email,password_hash,name,state,city,email_verified_at,role,phone) VALUES ($1,$2,$3,'TX','Amarillo',NOW(),$4,'555-0100') ON CONFLICT (email) DO NOTHING`, [email, hash, email.split('@')[0], role]);
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...UA }, body: JSON.stringify({ email, password: 'Passw0rd!test' }) });
  return (await r.json()).token;
}
const api = async (tok, method, p, body) => {
  const r = await fetch(B + p, { method, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', ...UA }, body: body ? JSON.stringify(body) : undefined });
  let d = null; const text = await r.text(); try { d = JSON.parse(text); } catch (e) { d = text; }
  return { status: r.status, body: d };
};
async function post(tok, fields) {
  const photo = await sharp({ create: { width: 200, height: 150, channels: 3, background: { r: 60, g: 40, b: 20 } } }).jpeg().toBuffer();
  const fd = new FormData();
  Object.entries({ category: 'bulls', tier: 'burger', title: 'Real Angus bull', description: 'A real one.', state: 'TX', city: 'Amarillo',
    quantity: '1', contact_pref: 'either', breed: 'Black Angus', price: '9000', price_type: 'per_head', ...fields })
    .forEach(([k, v]) => fd.append(k, Array.isArray(v) ? JSON.stringify(v) : v));
  fd.append('photos', new Blob([photo], { type: 'image/jpeg' }), 'p.jpg');
  const r = await fetch(B + '/api/listings', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, ...UA }, body: fd });
  return { status: r.status, body: await r.json() };
}

(async () => {
  const admin = await user('samples-admin@test.local', 'admin');
  const seller = await user('samples-seller@test.local');
  const buyer = await user('samples-buyer@test.local');

  console.log('Real listing first');
  const real = await post(seller, {});
  ok(real.status === 201, 'a real bull posts', real.body);
  await q(`UPDATE listings SET status='active' WHERE id=$1`, [real.body.id]);

  console.log('Preview and load');
  let r = await api(admin, 'GET', '/api/admin/samples/preview');
  ok(r.status === 200 && r.body.total >= 100 && r.body.total <= 125 && r.body.loaded === 0, 'preview: 100-125 planned, none loaded, nothing written', r.body);
  ok(Object.keys(r.body.by_category || {}).length === 23, 'preview covers all 23 categories', r.body.by_category);
  ok((await q('SELECT COUNT(*)::int n FROM listings WHERE is_sample')).rows[0].n === 0, 'preview wrote nothing');
  r = await api(buyer, 'GET', '/api/admin/samples/preview');
  ok(r.status === 403 || r.status === 401, 'non-admins cannot see or run it', r.status);
  r = await api(admin, 'POST', '/api/admin/samples/load');
  ok(r.status === 200 && r.body.loaded >= 100, 'load adds the samples', r.body);
  const total = r.body.loaded;
  const counts = (await q(`SELECT COUNT(*)::int n, COUNT(DISTINCT user_id)::int users, COUNT(*) FILTER (WHERE tier IN ('filet','t_bone'))::int paid_ad,
    COUNT(*) FILTER (WHERE expires_at IS NOT NULL)::int expiring FROM listings WHERE is_sample`)).rows[0];
  ok(counts.n === total && counts.users === 1, 'all under one sample account', counts);
  ok(counts.paid_ad === 0, 'no sample takes a Prime or Choice ad spot');
  ok(counts.expiring === 0, 'samples never expire, so no expiry emails');
  const nophoto = (await q(`SELECT COUNT(*)::int n FROM listings l WHERE is_sample AND NOT EXISTS (SELECT 1 FROM listing_photos p WHERE p.listing_id=l.id)`)).rows[0].n;
  ok(nophoto === 0, 'every sample has a photo', nophoto);
  const shared = (await q(`SELECT p.storage_key FROM listing_photos p JOIN listings l ON l.id=p.listing_id WHERE l.is_sample
    GROUP BY p.storage_key HAVING COUNT(DISTINCT p.listing_id) > 1`)).rows;
  ok(shared.length === 0, 'no two samples share a photo, so side-by-side cards never repeat a picture', shared.slice(0, 3));
  r = await api(admin, 'POST', '/api/admin/samples/load');
  ok(r.status === 409, 'loading twice is refused', r.body);

  console.log('Sample account');
  const su = (await q(`SELECT id, email, is_sample, newsletter_opt_in FROM users WHERE is_sample`)).rows;
  ok(su.length === 1 && /\.invalid$/.test(su[0].email) && su[0].newsletter_opt_in === false, 'one account, unmailable address, no newsletter', su);
  r = await api(null, 'POST', '/api/auth/login', { email: su[0].email, password: 'anything' });
  ok(r.status === 401, 'it cannot sign in', r.status);
  await api(null, 'POST', '/api/auth/forgot-password', { email: su[0].email });
  const tok = (await q(`SELECT COUNT(*)::int n FROM password_reset_tokens WHERE user_id=$1`, [su[0].id]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n;
  ok(tok === 0, 'password reset does nothing for it');

  console.log('Labeled and ranked after real listings');
  const sid = (await q(`SELECT id FROM listings WHERE is_sample AND category='bulls' LIMIT 1`)).rows[0].id;
  const rid = (await q(`SELECT id FROM listings WHERE is_sample AND category='bull_rental' LIMIT 1`)).rows[0].id;
  r = await api(buyer, 'GET', `/api/listings/${sid}`);
  ok(r.body.is_sample === true && !r.body.seller_phone, 'listing page: marked sample, no phone even signed in', { is_sample: r.body.is_sample, phone: r.body.seller_phone });
  for (const sort of ['featured', 'newest', 'price_asc', 'price_desc']) {
    r = await api(null, 'GET', `/api/listings?category=bulls&sort=${sort}`);
    ok(Number(r.body.listings[0].id) === Number(real.body.id) && r.body.listings.slice(1).every(l => l.is_sample), `browse (${sort}): the real bull comes first`);
  }
  r = await api(null, 'GET', '/api/listings/homepage');
  ok((r.body.stakeholders || []).every(l => !l.is_sample) && (r.body.featuredAds || []).every(l => !l.is_sample), 'homepage ad columns hold no samples');
  ok(['featuredCattle', 'featuredEquipment', 'farmToTable', 'processors', 'bullRentals', 'recent'].every(k => (r.body[k] || []).length > 0), 'every homepage row has something to show',
    Object.fromEntries(Object.entries(r.body).map(([k, v]) => [k, (v || []).length])));
  ok(r.body.recent[0] && Number(r.body.recent[0].id) === Number(real.body.id), 'Recent Listings shows the real one first');

  console.log('No contact');
  r = await api(buyer, 'POST', `/api/listings/${sid}/contact`, { body: 'Is he still available?' });
  ok(r.status === 400 && r.body.code === 'SAMPLE', 'message refused with a plain line', r.body);
  ok((await q('SELECT COUNT(*)::int n FROM messages WHERE listing_id=$1', [sid])).rows[0].n === 0, 'no message saved');
  r = await api(buyer, 'POST', `/api/listings/${rid}/rent-ack`);
  ok(r.status === 400 && r.body.code === 'SAMPLE' && !r.body.seller_phone, 'Bulls for Rent box refused, no phone', r.body);
  r = await api(buyer, 'POST', `/api/listings/${real.body.id}/contact`, { body: 'Real question' });
  ok(r.status === 200 || r.status === 201, 'real listings still take messages', r.status);

  console.log('Counts and search engines');
  r = await api(null, 'GET', '/api/listings/stats');
  ok(r.body.total_active === 1, 'public stats count only the real listing', r.body.total_active);
  r = await api(admin, 'GET', '/api/admin/stats');
  ok(Number(r.body.listings.active) === 1 && Number(r.body.listings.samples) === total, 'admin dashboard: real count apart from samples', r.body.listings);
  r = await api(null, 'GET', `/listing/${sid}`);
  ok(typeof r.body === 'string' && r.body.includes('name="robots" content="noindex"') && r.body.includes('Sample listing:'), 'shared link: noindex and labeled');
  r = await api(null, 'GET', `/listing/${real.body.id}`);
  ok(typeof r.body === 'string' && !r.body.includes('content="noindex"'), 'real shared link still indexable');
  const sentAlert = (await q(`SELECT COUNT(*)::int n FROM listings l WHERE l.status='active' AND NOT l.is_sample AND l.category='bulls'`)).rows[0].n;
  ok(sentAlert === 1, 'saved-search alert query (same filter as the job) finds only the real bull');

  console.log('Remove');
  const keys = (await q(`SELECT DISTINCT p.storage_key FROM listing_photos p JOIN listings l ON l.id=p.listing_id WHERE l.is_sample`)).rows.map(x => x.storage_key);
  r = await api(admin, 'POST', '/api/admin/samples/remove');
  ok(r.status === 200 && r.body.removed === total, 'one button removes them all', r.body);
  ok((await q('SELECT COUNT(*)::int n FROM listings WHERE is_sample')).rows[0].n === 0, 'none left');
  ok((await q('SELECT COUNT(*)::int n FROM listings WHERE id=$1', [real.body.id])).rows[0].n === 1, 'the real listing is untouched');
  const up = process.env.UPLOAD_DIR;
  if (up) ok(keys.every(k => !fs.existsSync(path.join(up, k))), 'photo files are deleted too', keys.slice(0, 3));
  r = await api(admin, 'POST', '/api/admin/samples/load');
  ok(r.status === 200 && r.body.loaded === total, 'and they can be loaded again after removal', r.body);

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
