// Bull type: the seller's optional pick on Bulls and Bulls for Rent (calving ease, maternal, terminal, balanced),
// saved on posting and editing, refused elsewhere, and filterable in browse.
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const B = 'http://localhost:8790', UA = { 'User-Agent': 'Mozilla/5.0 test' };
const pool = new Pool({ connectionString: 'postgres://test:test@localhost:54329/herdhub' });
const q = (s, p) => pool.query(s, p);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m, x !== undefined ? JSON.stringify(x) : ''); } };
async function user(email) {
  const hash = await bcrypt.hash('Passw0rd!test', 10);
  await q(`INSERT INTO users (email,password_hash,name,state,city,email_verified_at) VALUES ($1,$2,$3,'TX','Amarillo',NOW()) ON CONFLICT (email) DO NOTHING`, [email, hash, email.split('@')[0]]);
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...UA }, body: JSON.stringify({ email, password: 'Passw0rd!test' }) });
  return (await r.json()).token;
}
let photo;
const RENT = { rent_term: 'season', rent_delivery: ['owner_delivers'], rent_ack: 'true', price_type: 'per_season' };
async function post(tok, fields) {
  const fd = new FormData();
  Object.entries({ category: 'bulls', tier: 'burger', title: 'Angus bull', description: 'Good bull.', state: 'TX', city: 'Amarillo',
    quantity: '1', contact_pref: 'message', breed: 'Black Angus', price: '4500', price_type: 'per_head', ...fields })
    .forEach(([k, v]) => { if (v !== undefined) fd.append(k, Array.isArray(v) ? JSON.stringify(v) : v); });
  fd.append('photos', new Blob([photo], { type: 'image/jpeg' }), 'p.jpg');
  const r = await fetch(B + '/api/listings', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, ...UA }, body: fd });
  return { status: r.status, body: await r.json() };
}
const api = async (tok, method, path, body) => {
  const r = await fetch(B + path, { method, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), 'Content-Type': 'application/json', ...UA }, body: body ? JSON.stringify(body) : undefined });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { status: r.status, body: d };
};
const type = async id => (await q('SELECT bull_type FROM listings WHERE id=$1', [id])).rows[0].bull_type;
const ids = list => (list || []).map(x => Number(x.id)).sort((a, b) => a - b);
const browse = async qs => ids((await api(null, 'GET', '/api/listings?limit=100&' + qs)).body.listings);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b.map(Number).sort((x, y) => x - y));

(async () => {
  photo = await sharp({ create: { width: 200, height: 150, channels: 3, background: { r: 60, g: 40, b: 20 } } }).jpeg().toBuffer();
  const s = await user('bt-seller@test.local');

  console.log('Posting');
  const ce = await post(s, { title: 'Heifer bull', bull_type: 'calving_ease' });
  ok(ce.status === 201 && await type(ce.body.id) === 'calving_ease', 'a bull for sale saves calving ease', ce.body);
  const term = await post(s, { title: 'Terminal Charolais', breed: 'Charolais', bull_type: 'terminal' });
  ok(term.status === 201 && await type(term.body.id) === 'terminal', 'terminal saves');
  const none = await post(s, { title: 'Bull, no type' });
  ok(none.status === 201 && await type(none.body.id) === null, 'leaving it blank is fine');
  const rm = await post(s, { category: 'bull_rental', title: 'Maternal bull for lease', bull_type: 'maternal', ...RENT });
  ok(rm.status === 201 && await type(rm.body.id) === 'maternal', 'a rental saves maternal', rm.body);
  const rc = await post(s, { category: 'bull_rental', title: 'Calving ease bull for lease', bull_type: 'calving_ease', ...RENT });
  ok(rc.status === 201 && await type(rc.body.id) === 'calving_ease', 'a rental saves calving ease');
  const bad = await post(s, { title: 'Bad type', bull_type: 'heifer_safe' });
  ok(bad.status === 400 && /kind of bull/.test(bad.body.error), 'a made-up type is refused with a plain message', bad.body);
  const heif = await post(s, { category: 'bred_heifers', title: 'Bred heifers', bull_type: 'maternal', quantity: '10' });
  ok(heif.status === 201 && await type(heif.body.id) === null, 'ignored on other categories (bred heifers)');

  console.log('Editing');
  let r = await api(s, 'PUT', `/api/listings/${none.body.id}`, { bull_type: 'balanced' });
  ok(r.status === 200 && await type(none.body.id) === 'balanced', 'edit adds a type', r.body);
  r = await api(s, 'PUT', `/api/listings/${none.body.id}`, { title: 'Bull, renamed' });
  ok(r.status === 200 && await type(none.body.id) === 'balanced', 'an edit that leaves it out keeps it');
  r = await api(s, 'PUT', `/api/listings/${none.body.id}`, { bull_type: '' });
  ok(r.status === 200 && await type(none.body.id) === null, 'edit can clear it');
  r = await api(s, 'PUT', `/api/listings/${ce.body.id}`, { bull_type: 'nope' });
  ok(r.status === 400 && await type(ce.body.id) === 'calving_ease', 'a bad edit is refused and nothing changes');
  r = await api(s, 'PUT', `/api/listings/${term.body.id}`, { category: 'bucking_bulls' });
  ok(r.status === 200 && await type(term.body.id) === null, 'moving out of Bulls clears the type', r.body);
  await api(s, 'PUT', `/api/listings/${term.body.id}`, { category: 'bulls', bull_type: 'terminal' });

  console.log('Listing page and browse');
  const pub = await api(null, 'GET', `/api/listings/${ce.body.id}`);
  ok(pub.body.bull_type === 'calving_ease', 'the listing page gets the type');
  ok(same(await browse('category=bulls&bull_type=calving_ease'), [ce.body.id]), 'Bulls filtered to calving ease');
  ok(same(await browse('category=bulls&bull_type=terminal'), [term.body.id]), 'Bulls filtered to terminal');
  ok(same(await browse('category=bull_rental&bull_type=calving_ease'), [rc.body.id]), 'Bulls for Rent filtered to calving ease');
  ok(same(await browse('bull_type=calving_ease'), [ce.body.id, rc.body.id]), 'no category: calving ease across sale and rent');
  ok(same(await browse('category=bulls&bull_type=bogus'), [ce.body.id, term.body.id, none.body.id]), 'a made-up filter value is ignored');
  const card = (await api(null, 'GET', '/api/listings?category=bulls&bull_type=terminal')).body.listings[0];
  ok(card && card.bull_type === 'terminal', 'browse cards carry the type');

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
