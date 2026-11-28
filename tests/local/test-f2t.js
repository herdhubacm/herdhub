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
const img = () => sharp({ create: { width: 300, height: 200, channels: 3, background: { r: 90, g: 120, b: 70 } } }).jpeg().toBuffer();
let photo;
async function post(tok, fields) {
  const fd = new FormData();
  Object.entries({ title: 'Grass-fed beef halves', description: 'Raised on grass, finished on grass.', state: 'TX', city: 'Amarillo', quantity: '1', contact_pref: 'either', ...fields })
    .forEach(([k, v]) => fd.append(k, Array.isArray(v) ? JSON.stringify(v) : v));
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
const BEEF = { category: 'farm_to_table', tier: 'farm_to_table', farm_name: 'Harrington Ranch', farm_proteins: ['beef'], farm_product_forms: ['half_animal', 'quarter_animal'],
  farm_production_methods: ['grass_fed'], farm_processing: ['usda_inspected'], farm_delivery: ['farm_pickup', 'local_delivery'],
  farm_availability: 'pre_order', farm_harvest_date: '2027-03-15', farm_deposit_amount: '300', price: '5.25', price_type: 'per_lb_hanging', zip: '79101' };
const PROC = { category: 'processors', tier: 'farm_to_table', title: 'Smith Meat Processing', description: 'USDA plant, beef and hogs, cut and wrap.',
  proc_inspection: ['usda'], proc_species: ['beef', 'hogs'], proc_services: ['slaughter', 'cut_wrap', 'dry_aging'], proc_lead_weeks: '6', proc_capacity: '40', proc_haul: 'true', price_type: 'fixed' };

(async () => {
  photo = await img();
  const s = await user('f2t-seller@test.local');
  const other = await user('f2t-other@test.local');

  console.log('Buy Beef');
  let p = await post(s, BEEF);
  ok(p.status === 201, 'a full Buy Beef listing posts', p.body);
  let L = await row(p.body.id);
  ok(L.tier === 'farm_to_table' && L.payment_status === 'free' && Math.round((new Date(L.expires_at) - Date.now()) / 86400000) === 90, 'free Farm to Table plan, 90 days', [L.tier, L.payment_status, L.expires_at]);
  ok(L.farm_name === 'Harrington Ranch' && L.farm_product_forms.join() === 'half_animal,quarter_animal' && L.farm_delivery.join() === 'farm_pickup,local_delivery' && L.farm_production_methods[0] === 'grass_fed', 'farm name and every pick saved', [L.farm_product_forms, L.farm_delivery]);
  ok(L.price_type === 'per_lb_hanging' && Number(L.price) === 5.25 && Number(L.farm_deposit_amount) === 300 && L.farm_deposit_required === true, 'per lb hanging price and deposit saved', [L.price_type, L.price, L.farm_deposit_amount]);
  ok(L.farm_availability === 'pre_order' && String(L.farm_harvest_date.toISOString()).startsWith('2027-03-1'), 'availability and harvest date saved', [L.farm_availability, L.farm_harvest_date]);
  for (const [k, msg] of [['farm_proteins', 'nothing to sell'], ['farm_product_forms', 'no way to sell it'], ['farm_delivery', 'no way to get it']]) {
    const bad = await post(s, { ...BEEF, [k]: [] });
    ok(bad.status === 400 && bad.body.error, `refused: ${msg}`, bad.body);
  }
  let bad = await post(s, { ...BEEF, farm_product_forms: ['half_animal', 'rocket_ship'] });
  ok(bad.status === 400, 'an unknown pick is refused', bad.body);
  bad = await post(s, { ...BEEF, farm_product_forms: 'not json' });
  ok(bad.status === 400, 'garbage instead of a list gets a clear 400, not a crash', bad.body);
  bad = await post(s, { ...BEEF, farm_harvest_date: 'next spring' });
  ok(bad.status === 400, 'a harvest date that is not a date is refused', bad.body);
  const sneaky = await post(s, { ...BEEF, tier: 'ribeye' });
  ok(sneaky.status === 201 && (await row(sneaky.body.id)).tier === 'farm_to_table', 'asking for Ribeye on Farm to Table falls back to the Farm to Table plan');
  const notF2T = await post(s, { category: 'bulls', tier: 'farm_to_table', price: '3000', title: 'Angus bull for sale' });
  ok(notF2T.status === 201 && (await row(notF2T.body.id)).tier === 'burger', 'the Farm to Table plan is refused outside Farm to Table (falls back to Burger)');

  console.log('Processors');
  p = await post(s, PROC);
  ok(p.status === 201, 'a processor listing posts with no price', p.body);
  L = await row(p.body.id);
  ok(L.category === 'processors' && L.tier === 'farm_to_table' && L.price === null, 'category processors, Farm to Table plan, no price', [L.category, L.tier, L.price]);
  ok(L.proc_inspection.join() === 'usda' && L.proc_species.join() === 'beef,hogs' && L.proc_services.length === 3 && L.proc_lead_weeks === 6 && L.proc_capacity === 40 && L.proc_haul === true, 'inspection, species, services, lead time, capacity and pickup saved', [L.proc_inspection, L.proc_species, L.proc_lead_weeks, L.proc_haul]);
  const procId = p.body.id;
  for (const [k, msg] of [['proc_inspection', 'no inspection type'], ['proc_species', 'no species'], ['proc_services', 'no services']]) {
    const b2 = await post(s, { ...PROC, [k]: [] });
    ok(b2.status === 400 && b2.body.error, `refused: ${msg}`, b2.body);
  }
  bad = await post(s, { ...PROC, proc_lead_weeks: '3.5' });
  ok(bad.status === 400, 'a fractional lead time is refused', bad.body);
  const prime = await post(s, { ...PROC, title: 'Prime Processor Plant', tier: 'filet' });
  L = await row(prime.body.id);
  ok(prime.status === 201 && L.tier === 'filet' && L.awaiting_approval === true && L.status === 'pending', 'a Prime processor spot waits for approval like any Prime', [L.tier, L.status]);

  console.log('Public listing page data');
  let pub = await api(other, 'GET', `/api/listings/${procId}`);
  ok(pub.status === 200 && pub.body.proc_species && pub.body.proc_haul === true, 'processor details come back on the public listing', pub.body && pub.body.proc_species);
  const browse = await api(null, 'GET', '/api/listings?category=processors');
  ok((browse.body.listings || browse.body).some(x => x.id === procId), 'browse by the processors category finds it');

  console.log('Editing');
  let e = await api(s, 'PUT', `/api/listings/${procId}`, { proc_lead_weeks: '0', proc_haul: 'false', proc_services: JSON.stringify(['cut_wrap']) });
  L = await row(procId);
  ok(e.status === 200 && L.proc_lead_weeks === 0 && L.proc_haul === false && L.proc_services.join() === 'cut_wrap' && L.proc_species.join() === 'beef,hogs' && L.title === 'Smith Meat Processing', 'edit changes only what was sent', [L.proc_lead_weeks, L.proc_haul, L.proc_services, L.proc_species]);
  e = await api(s, 'PUT', `/api/listings/${procId}`, { proc_species: JSON.stringify([]) });
  ok(e.status === 400, 'edit cannot empty a required pick', e.body);
  e = await api(s, 'PUT', `/api/listings/${procId}`, { category: 'bulls' });
  ok(e.status === 400 && /stays in Farm to Table/.test(e.body.error), 'a Farm to Table listing cannot be moved out', e.body);
  e = await api(s, 'PUT', `/api/listings/${notF2T.body.id}`, { category: 'farm_to_table' });
  ok(e.status === 400, 'another listing cannot be moved into Farm to Table', e.body);
  e = await api(s, 'PUT', `/api/listings/${procId}`, { category: 'farm_to_table' });
  ok(e.status === 400, 'a processor cannot become Buy Beef without the beef picks', e.body);
  e = await api(other, 'PUT', `/api/listings/${procId}`, { proc_lead_weeks: '9' });
  ok(e.status === 403 || e.status === 404, 'only the owner can edit', e.status);

  console.log('Renew and expiry');
  await q(`UPDATE listings SET status='expired', expires_at=NOW() - INTERVAL '1 day' WHERE id=$1`, [procId]);
  const rn = await api(s, 'POST', `/api/listings/${procId}/renew`);
  L = await row(procId);
  ok(rn.status === 200 && L.status === 'active' && L.tier === 'farm_to_table' && Math.round((new Date(L.expires_at) - Date.now()) / 86400000) === 90, 'relisting a processor keeps the Farm to Table plan and gives 90 days', [rn.status, L.tier, L.expires_at]);

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
