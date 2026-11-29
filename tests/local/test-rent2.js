// Bulls for Rent part 2: the homepage row (Ribeye, then Sirloin, then the rest) and the browse filters
// (breed, lease length, hauling, state). Run on a fresh server: the homepage answer is cached 5 minutes.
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
async function post(tok, fields) {
  const fd = new FormData();
  Object.entries({ category: 'bull_rental', tier: 'burger', title: 'Bull for lease', description: 'Gentle bull, used on heifers.', state: 'TX', city: 'Amarillo',
    quantity: '1', contact_pref: 'message', breed: 'Black Angus', age_months: '36', sex: 'bull', price: '1500', price_type: 'per_season',
    rent_term: 'season', rent_bse: 'passed', rent_bse_date: '2026-10-01', rent_delivery: ['owner_delivers'], rent_ack: 'true', ...fields })
    .forEach(([k, v]) => { if (v !== undefined) fd.append(k, Array.isArray(v) ? JSON.stringify(v) : v); });
  fd.append('photos', new Blob([photo], { type: 'image/jpeg' }), 'p.jpg');
  const r = await fetch(B + '/api/listings', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, ...UA }, body: fd });
  return { status: r.status, body: await r.json() };
}
const get = async path => { const r = await fetch(B + path, { headers: UA }); return { status: r.status, body: await r.json() }; };
const ids = list => (list || []).map(x => Number(x.id)).sort((a, b) => a - b);
const browse = async qs => ids((await get('/api/listings?category=bull_rental&limit=100&' + qs)).body.listings);

(async () => {
  photo = await sharp({ create: { width: 200, height: 150, channels: 3, background: { r: 40, g: 30, b: 20 } } }).jpeg().toBuffer();
  // One free Sirloin/Ribeye at a time per seller, so the featured ones come from their own accounts
  const a = await user('rent2-a@test.local'), b = await user('rent2-b@test.local'), c = await user('rent2-c@test.local');

  console.log('Posting test rentals');
  const made = {};
  for (const [key, tok, f] of [
    ['angus', a, { title: 'Angus bull, one season' }],
    ['hereford', a, { title: 'Hereford bull, by the month', breed: 'Hereford', rent_term: 'months', price_type: 'per_month', rent_delivery: ['lessee_hauls'] }],
    ['red', a, { title: 'Red Angus, full year, OK', breed: 'Red Angus', rent_term: 'year', state: 'OK', city: 'Guymon', rent_delivery: ['owner_delivers', 'lessee_hauls'], rent_bse: 'not_tested', rent_bse_date: '' }],
    ['brangus', a, { title: 'Brangus, flexible', breed: 'Brangus', rent_term: 'flexible', rent_delivery: ['lessee_hauls'] }],
    ['ribeye', b, { title: 'Ribeye Charolais', breed: 'Charolais', tier: 'ribeye' }],
    ['sirloin', c, { title: 'Sirloin Simmental', breed: 'Simmental', tier: 'sirloin', rent_term: 'months', price_type: 'per_month' }],
  ]) {
    const r = await post(tok, f);
    ok(r.status === 201, `posted: ${f.title}`, r.body);
    made[key] = Number(r.body.id);
  }
  const bull = await post(a, { category: 'bulls', title: 'Bull for sale, not a rental', rent_term: undefined, rent_bse: undefined, rent_bse_date: undefined, rent_delivery: undefined, rent_ack: undefined, price_type: 'per_head' });
  ok(bull.status === 201, 'posted a regular bull for sale', bull.body);

  console.log('Homepage row');
  const hp = (await get('/api/listings/homepage')).body;
  const row = hp.bullRentals || [];
  ok(row.length === 6, 'the row holds every live rental and nothing else', row.map(x => x.category));
  ok(row.every(x => x.category === 'bull_rental'), 'only Bulls for Rent in the row');
  ok(Number(row[0]?.id) === made.ribeye && Number(row[1]?.id) === made.sirloin, 'Ribeye first, then Sirloin', row.slice(0, 2).map(x => x.tier));
  ok(row.every(x => 'rent_term' in x && 'rent_bse' in x && 'thumb' in x && 'breed' in x), 'cards get breed, lease, exam and photo');
  ok(hp.featuredCattle.some(x => Number(x.id) === made.ribeye), 'a featured rental still shows in Featured Cattle');
  ok(hp.recent.some(x => Number(x.id) === made.angus), 'rentals still show in Recent Listings');

  console.log('Browse filters');
  const all = Object.values(made).sort((x, y) => x - y);
  ok(JSON.stringify(await browse('')) === JSON.stringify(all), 'Bulls for Rent browse shows all six and no bulls for sale');
  ok(JSON.stringify(await browse('breed=hereford')) === JSON.stringify([made.hereford]), 'breed filter (any case, part of the name)');
  ok(JSON.stringify(await browse('breed=angus')) === JSON.stringify([made.angus, made.red].sort((x, y) => x - y)), 'breed "angus" finds Angus and Red Angus');
  ok(JSON.stringify(await browse('term=months')) === JSON.stringify([made.hereford, made.sirloin].sort((x, y) => x - y)), 'lease length: by the month');
  ok(JSON.stringify(await browse('term=year')) === JSON.stringify([made.red]), 'lease length: full year');
  ok(JSON.stringify(await browse('term=forever')) === JSON.stringify(all), 'a made-up lease length is ignored, not an error');
  ok(JSON.stringify(await browse('hauling=lessee_hauls')) === JSON.stringify([made.hereford, made.red, made.brangus].sort((x, y) => x - y)), 'hauling: renter hauls (includes either)');
  ok(JSON.stringify(await browse('hauling=owner_delivers')) === JSON.stringify([made.angus, made.red, made.ribeye, made.sirloin].sort((x, y) => x - y)), 'hauling: owner delivers (includes either)');
  ok(JSON.stringify(await browse('state=OK')) === JSON.stringify([made.red]), 'state filter');
  ok(JSON.stringify(await browse('state=TX&term=season&hauling=owner_delivers&breed=angus')) === JSON.stringify([made.angus]), 'filters stack');
  const br = (await get('/api/listings?category=bull_rental&limit=5')).body.listings[0];
  ok(br && 'rent_term' in br && 'rent_delivery' in br, 'browse cards carry the lease fields');
  const plain = await get('/api/listings?term=months&limit=100');
  ok(plain.status === 200 && ids(plain.body.listings).every(id => [made.hereford, made.sirloin].includes(id)), 'lease filter without a category still only matches rentals');

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
