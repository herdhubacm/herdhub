// Farm to Table part 2: homepage rows, Prime/Choice placement, Recent exclusion, browse filters.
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
  await q(`INSERT INTO users (email,password_hash,name,state,city,phone,email_verified_at) VALUES ($1,$2,$3,'TX','Amarillo','(806) 555-0101',NOW()) ON CONFLICT (email) DO NOTHING`, [email, hash, email.split('@')[0]]);
  const r = await fetch(B + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', ...UA }, body: JSON.stringify({ email, password: 'Passw0rd!test' }) });
  return (await r.json()).token;
}
let photo;
async function post(tok, fields) {
  const fd = new FormData();
  Object.entries({ description: 'A listing for the Farm to Table tests.', state: 'TX', city: 'Amarillo', quantity: '1', contact_pref: 'either', ...fields })
    .forEach(([k, v]) => fd.append(k, Array.isArray(v) ? JSON.stringify(v) : v));
  fd.append('photos', new Blob([photo], { type: 'image/jpeg' }), 'p.jpg');
  const r = await fetch(B + '/api/listings', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, ...UA }, body: fd });
  const b = await r.json();
  if (r.status !== 201) throw new Error('post failed: ' + JSON.stringify(b));
  return Number(b.id);
}
const get = async path => (await fetch(B + path, { headers: UA, cache: 'no-store' })).json();
const goLive = id => q(`UPDATE listings SET status='active', awaiting_approval=FALSE, expires_at=NOW()+INTERVAL '30 days' WHERE id=$1`, [id]);
const ids = a => (a || []).map(x => Number(x.id));
const beef = (title, extra) => ({ category: 'farm_to_table', tier: 'farm_to_table', title, farm_proteins: ['beef'], farm_product_forms: ['half_animal'], farm_delivery: ['farm_pickup'], price: '5', price_type: 'per_lb_hanging', ...extra });
const proc = (title, extra) => ({ category: 'processors', tier: 'farm_to_table', title, proc_inspection: ['usda'], proc_species: ['beef'], proc_services: ['cut_wrap'], price_type: 'fixed', ...extra });

(async () => {
  photo = await sharp({ create: { width: 200, height: 150, channels: 3, background: { r: 90, g: 120, b: 70 } } }).jpeg().toBuffer();
  const s = await user('f2t2@test.local');
  const bFree = await post(s, beef('Free beef halves', { farm_product_forms: ['half_animal', 'quarter_animal'], farm_production_methods: ['grass_fed'] }));
  const bBox = await post(s, beef('Beef boxes shipped', { farm_product_forms: ['custom_cuts'], farm_delivery: ['ships_nationwide'], farm_production_methods: ['grain_fed'] }));
  const bPrime = await post(s, beef('Prime beef ranch', { tier: 'filet' })); await goLive(bPrime);
  const bChoice = await post(s, beef('Choice beef ranch', { tier: 't_bone' })); await goLive(bChoice);
  const pFree = await post(s, proc('Usda Plant', { proc_species: ['beef', 'hogs'], proc_services: ['slaughter', 'cut_wrap'], proc_haul: 'true' }));
  const pState = await post(s, proc('State Locker', { proc_inspection: ['state'], proc_species: ['deer_game'], proc_services: ['sausage'] }));
  const pPrime = await post(s, proc('Prime Plant', { tier: 'filet' })); await goLive(pPrime);
  const bull = await post(s, { category: 'bulls', tier: 'burger', title: 'Angus bull for sale', price: '3000' });
  const pending = await post(s, beef('Prime beef not approved', { tier: 'filet' }));

  console.log('Homepage rows');
  const hp = await get('/api/listings/homepage');
  ok(hp.farmToTable.every(x => x.category === 'farm_to_table') && hp.processors.every(x => x.category === 'processors'), 'Buy Beef row and Processor row each hold only their own category', [ids(hp.farmToTable), ids(hp.processors)]);
  ok(Number(hp.farmToTable[0].id) === bPrime && Number(hp.farmToTable[1].id) === bChoice, 'Prime is first in the Buy Beef row, then Choice', ids(hp.farmToTable));
  ok(Number(hp.processors[0].id) === pPrime, 'Prime is first in the Processor row', ids(hp.processors));
  ok(hp.processors[0].proc_species && hp.farmToTable[0].farm_proteins, 'cards get the details they show');
  ok(!ids(hp.farmToTable).includes(pending), 'a Prime spot still awaiting approval is not shown');
  const recent = ids(hp.recent);
  ok(!recent.includes(bPrime) && !recent.includes(bChoice) && !recent.includes(pPrime), 'Prime and Choice Farm to Table stay out of Recent Listings', recent);
  ok(recent.includes(bFree) && recent.includes(pFree) && recent.includes(bull), 'free Farm to Table and other listings still show in Recent', recent);
  ok(ids(hp.stakeholders).includes(bPrime) && ids(hp.stakeholders).includes(pPrime), 'Prime Farm to Table shows in Steakholders', ids(hp.stakeholders));
  ok(ids(hp.featuredAds).includes(bChoice), 'Choice Farm to Table shows in Featured Ads', ids(hp.featuredAds));

  console.log('Recent Listings (its own loader)');
  const rl = ids((await get('/api/listings?sort=newest&limit=10&exclude_f2t_featured=1')).listings);
  ok(!rl.includes(bPrime) && !rl.includes(pPrime) && rl.includes(bFree) && rl.includes(bull), 'the Recent loader leaves out Prime/Choice Farm to Table', rl);
  const all = ids((await get('/api/listings?category=farm_to_table')).listings);
  ok(all.includes(bPrime) && all.includes(bFree), 'browsing Buy Beef still lists every one, Prime included', all);

  console.log('Buy Beef filters');
  let r = ids((await get('/api/listings?category=farm_to_table&forms=quarter_animal')).listings);
  ok(r.length === 1 && r[0] === bFree, 'sold as quarter', r);
  r = ids((await get('/api/listings?category=farm_to_table&delivery=ships_nationwide')).listings);
  ok(r.length === 1 && r[0] === bBox, 'ships nationwide', r);
  r = ids((await get('/api/listings?category=farm_to_table&methods=grass_fed')).listings);
  ok(r.length === 1 && r[0] === bFree, 'grass-fed', r);
  r = ids((await get('/api/listings?category=farm_to_table&forms=half_animal&delivery=farm_pickup')).listings);
  ok(r.length === 3 && !r.includes(bBox), 'two filters together narrow it', r);
  r = ids((await get('/api/listings?category=farm_to_table&forms=rocket')).listings);
  ok(r.length === 4, 'an unknown filter value is ignored, not an error', r);

  console.log('Processor filters');
  r = ids((await get('/api/listings?category=processors&inspection=state')).listings);
  ok(r.length === 1 && r[0] === pState, 'state inspected', r);
  r = ids((await get('/api/listings?category=processors&species=hogs')).listings);
  ok(r.length === 1 && r[0] === pFree, 'processes hogs', r);
  r = ids((await get('/api/listings?category=processors&services=sausage')).listings);
  ok(r.length === 1 && r[0] === pState, 'makes sausage', r);
  r = ids((await get('/api/listings?category=processors&haul=1')).listings);
  ok(r.length === 1 && r[0] === pFree, 'picks up live animals', r);
  const cards = (await get('/api/listings?category=processors')).listings;
  ok(cards.every(c => Array.isArray(c.proc_species)), 'browse cards carry processor details');

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
