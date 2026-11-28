// Bulls for Rent part 1: posting, the acknowledgment on both sides, editing, phone gating.
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const B = 'http://localhost:8790', UA = { 'User-Agent': 'Mozilla/5.0 test' };
const pool = new Pool({ connectionString: 'postgres://test:test@localhost:54329/herdhub' });
const q = (s, p) => pool.query(s, p);
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m, x !== undefined ? JSON.stringify(x) : ''); } };
async function user(email, phone) {
  const hash = await bcrypt.hash('Passw0rd!test', 10);
  await q(`INSERT INTO users (email,password_hash,name,state,city,phone,email_verified_at) VALUES ($1,$2,$3,'TX','Amarillo',$4,NOW()) ON CONFLICT (email) DO NOTHING`, [email, hash, email.split('@')[0], phone || null]);
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...UA }, body: JSON.stringify({ email, password: 'Passw0rd!test' }) });
  return (await r.json()).token;
}
let photo;
async function post(tok, fields) {
  const fd = new FormData();
  Object.entries({ category: 'bull_rental', tier: 'burger', title: 'Registered Angus bull for lease', description: 'Calving ease bull, gentle, used on heifers.', state: 'TX', city: 'Amarillo',
    quantity: '1', contact_pref: 'either', breed: 'Black Angus', age_months: '36', sex: 'bull', price: '1500', price_type: 'per_season',
    rent_term: 'season', rent_bse: 'passed', rent_bse_date: '2026-10-01', rent_cows: '25', rent_available: '2027-04-15', rent_delivery: ['owner_delivers'], rent_ack: 'true', ...fields })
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
const row = async id => (await q('SELECT * FROM listings WHERE id=$1', [id])).rows[0];

(async () => {
  photo = await sharp({ create: { width: 200, height: 150, channels: 3, background: { r: 40, g: 30, b: 20 } } }).jpeg().toBuffer();
  const owner = await user('rent-owner@test.local', '(806) 555-0111');
  const buyer = await user('rent-buyer@test.local');

  console.log('Posting');
  let p = await post(owner, { rent_ack: undefined });
  ok(p.status === 400 && p.body.code === 'RENT_ACK', 'no post without the box checked', p.body);
  p = await post(owner, { rent_ack: 'false' });
  ok(p.status === 400 && p.body.code === 'RENT_ACK', 'an unchecked box is refused', p.body);
  p = await post(owner, {});
  ok(p.status === 201, 'posts with the box checked', p.body);
  const id = Number(p.body.id);
  let L = await row(id);
  ok(L.rent_ack_at && L.category === 'bull_rental' && L.tier === 'burger', 'the date the box was checked is saved', [L.rent_ack_at, L.tier]);
  ok(L.rent_term === 'season' && L.rent_bse === 'passed' && String(L.rent_bse_date.toISOString()).startsWith('2026-10-0') && L.rent_cows === 25 && L.rent_delivery.join() === 'owner_delivers' && L.price_type === 'per_season' && L.sex === 'bull' && L.age_months === 36,
    'lease, exam, cows, hauling, price per season, sex and age saved', [L.rent_term, L.rent_bse, L.rent_cows, L.rent_delivery, L.price_type, L.sex]);
  for (const [f, v, msg] of [['rent_term', '', 'no lease length'], ['rent_delivery', [], 'nobody hauls'], ['rent_term', 'forever', 'bad lease length'], ['rent_bse', 'maybe', 'bad exam value'], ['rent_cows', '2.5', 'fractional cows'], ['rent_available', 'spring', 'not a date']]) {
    const b = await post(owner, { [f]: v });
    ok(b.status === 400 && b.body.error, `refused: ${msg}`, b.body);
  }
  const sir = await post(owner, { tier: 'sirloin', title: 'Hereford bull for lease' });
  ok(sir.status === 201 && (await row(sir.body.id)).tier === 'sirloin', 'cattle plans work for rentals (Sirloin)', sir.body);

  console.log('Inquiring');
  let pub = await api(buyer, 'GET', `/api/listings/${id}`);
  ok(pub.status === 200 && !pub.body.seller_phone && pub.body.rent_acked === false, 'a buyer sees no phone until they check the box', [pub.body.seller_phone, pub.body.rent_acked]);
  let m = await api(buyer, 'POST', `/api/listings/${id}/contact`, { body: 'Is he still open for spring?' });
  ok(m.status === 400 && m.body.code === 'RENT_ACK', 'a message is refused until the box is checked', m.body);
  const ack = await api(buyer, 'POST', `/api/listings/${id}/rent-ack`);
  ok(ack.status === 200 && ack.body.seller_phone === '(806) 555-0111', 'checking the box records it and returns the phone', ack.body);
  const rows = (await q('SELECT * FROM rental_acks WHERE listing_id=$1', [id])).rows;
  ok(rows.length === 1 && rows[0].acked_at, 'the check is saved with a date');
  await api(buyer, 'POST', `/api/listings/${id}/rent-ack`);
  ok((await q('SELECT * FROM rental_acks WHERE listing_id=$1', [id])).rows.length === 1, 'checking twice keeps one record');
  pub = await api(buyer, 'GET', `/api/listings/${id}`);
  ok(pub.body.seller_phone === '(806) 555-0111' && pub.body.rent_acked === true, 'after the box the phone shows');
  m = await api(buyer, 'POST', `/api/listings/${id}/contact`, { body: 'Is he still open for spring?' });
  ok(m.status === 200, 'after the box the message goes through', m.body);
  const own = await api(owner, 'GET', `/api/listings/${id}`);
  ok(own.body.seller_phone === '(806) 555-0111', 'the owner is never asked on their own listing');
  const anon = await api(null, 'GET', `/api/listings/${id}`);
  ok(anon.status === 200 && !anon.body.seller_phone, 'signed out still sees no phone');
  const bull = await post(owner, { category: 'bulls', title: 'Angus bull for sale', price_type: 'per_head', rent_ack: undefined, rent_term: undefined, rent_delivery: undefined });
  const na = await api(buyer, 'POST', `/api/listings/${bull.body.id}/rent-ack`);
  ok(bull.status === 201 && na.status === 400, 'a regular bull needs no box, and the box route refuses it', [bull.status, na.body]);

  console.log('Editing');
  let e = await api(owner, 'PUT', `/api/listings/${id}`, { rent_cows: '30', rent_delivery: JSON.stringify(['owner_delivers', 'lessee_hauls']), price: '60', price_type: 'per_cow' });
  L = await row(id);
  ok(e.status === 200 && L.rent_cows === 30 && L.rent_delivery.length === 2 && L.price_type === 'per_cow' && L.rent_term === 'season', 'edit changes only what was sent', [L.rent_cows, L.rent_delivery, L.price_type]);
  e = await api(owner, 'PUT', `/api/listings/${id}`, { rent_delivery: JSON.stringify([]) });
  ok(e.status === 400, 'edit cannot clear who hauls', e.body);
  e = await api(owner, 'PUT', `/api/listings/${id}`, { category: 'bulls' });
  ok(e.status === 400 && /stays in Bulls for Rent/.test(e.body.error), 'a rental cannot be edited into a sale listing', e.body);
  e = await api(owner, 'PUT', `/api/listings/${bull.body.id}`, { category: 'bull_rental' });
  ok(e.status === 400 && /Bulls for Rent listing/.test(e.body.error), 'a sale listing cannot be edited into a rental (it would skip the box)', e.body);

  console.log('Browse and template');
  const br = await api(null, 'GET', '/api/listings?category=bull_rental');
  ok((br.body.listings || []).some(x => Number(x.id) === id), 'browse by Bulls for Rent finds it');
  const tpl = await fetch(B + '/bull-lease-template.html', { headers: UA });
  const html = await tpl.text();
  ok(tpl.status === 200 && /Bull Lease Agreement/.test(html) && /not legal advice/.test(html) && !/—/.test(html), 'lease template is served, says not legal advice, no em-dashes');

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
