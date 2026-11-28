// Step 2 API checks: new listing fields, ZIP lookup, contact preference, photo order.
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
const img = color => sharp({ create: { width: 300, height: 200, channels: 3, background: color } }).jpeg().toBuffer();
async function post(tok, fields, photos) {
  const fd = new FormData();
  Object.entries({ title: 'Form test', description: 'Testing the new form', category: 'bulls', state: 'TX', city: 'Amarillo', price: '3000', quantity: '1', tier: 'burger', ...fields }).forEach(([k, v]) => fd.append(k, v));
  for (const p of photos) fd.append('photos', new Blob([p], { type: 'image/jpeg' }), 'p.jpg');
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
  const red = await img({ r: 200, g: 0, b: 0 }), green = await img({ r: 0, g: 160, b: 0 }), blue = await img({ r: 0, g: 0, b: 200 });
  const s = await user('form-seller@test.local', '806-555-0101');
  const buyer = await user('form-buyer@test.local');

  console.log('ZIP lookup');
  let z = await api(null, 'GET', '/api/listings/zip-lookup/79101');
  ok(z.status === 200 && z.body.city === 'Amarillo' && z.body.state === 'TX', '79101 is Amarillo, TX', z.body);
  z = await api(null, 'GET', '/api/listings/zip-lookup/00000');
  ok(z.status === 404, 'an unknown ZIP gets a clear 404', z.body);
  z = await api(null, 'GET', '/api/listings/zip-lookup/abc');
  ok(z.status === 404, 'junk is refused');

  console.log('New fields on post');
  let p = await post(s, { category: 'feeder_stocker', quantity: '40', weight_lbs: '650', age_months: '8', sex: 'steer', price: '245', price_type: 'per_cwt', zip: '72712', contact_pref: 'message', breed: 'Black Angus' }, [red]);
  ok(p.status === 201, 'feeder listing with all the new fields posts', p.body);
  let L = await row(p.body.id);
  ok(Number(L.weight_lbs) === 650 && L.age_months === 8 && L.sex === 'steer' && L.price_type === 'per_cwt' && L.quantity === 40, 'weight, age, sex, unit and head count saved', [L.weight_lbs, L.age_months, L.sex, L.price_type, L.quantity]);
  ok(L.zip === '72712' && Math.abs(Number(L.lat) - 36.36) < 0.05 && Math.abs(Number(L.lng) + 94.22) < 0.05, 'ZIP saved and the map point comes from it', [L.zip, L.lat, L.lng]);
  ok(L.contact_pref === 'message', 'contact preference saved');
  const pairs = await post(s, { category: 'cow_calf_pairs', price_type: 'per_pair', price: '2800' }, [red]);
  ok(pairs.status === 201 && (await row(pairs.body.id)).price_type === 'per_pair', 'per pair is a valid unit');
  const semen = await post(s, { category: 'semen', price_type: 'each', price: '40', quantity: '25' }, [red]);
  ok(semen.status === 201 && (await row(semen.body.id)).price_type === 'each', 'each is a valid unit');
  for (const [f, v, msg] of [['zip', '00000', 'unknown ZIP'], ['weight_lbs', '99999', 'silly weight'], ['sex', 'unicorn', 'bad sex'], ['price_type', 'per_bushel', 'bad unit'], ['contact_pref', 'fax', 'bad contact'], ['age_months', '7.5', 'fractional age']]) {
    const bad = await post(s, { [f]: v }, [red]);
    ok(bad.status === 400 && bad.body.error, `refused: ${msg}`, bad.body);
  }
  const biz = await post(s, { category: 'feed_stores', website_url: 'javascript:alert(1)' }, [red]);
  ok(biz.status === 400, 'a website that is not http(s) is refused', biz.body);

  console.log('Phone shows only when the seller allows it');
  let pub = await api(buyer, 'GET', `/api/listings/${p.body.id}`);
  ok(pub.status === 200 && !pub.body.seller_phone, 'messages-only listing hides the phone from a signed-in buyer', pub.body.seller_phone);
  const either = await post(s, { contact_pref: 'either' }, [red]);
  pub = await api(buyer, 'GET', `/api/listings/${either.body.id}`);
  ok(pub.body.seller_phone === '806-555-0101', 'either shows the phone to a signed-in buyer');
  pub = await api(null, 'GET', `/api/listings/${either.body.id}`);
  ok(!pub.body.seller_phone, 'never shown to someone signed out');

  console.log('Edit the new fields');
  let e = await api(s, 'PUT', `/api/listings/${p.body.id}`, { weight_lbs: '700', zip: '79101', contact_pref: 'either' });
  L = await row(p.body.id);
  ok(e.status === 200 && Number(L.weight_lbs) === 700 && L.zip === '79101' && Math.abs(L.lat - 35.2) < 0.05 && L.contact_pref === 'either' && L.sex === 'steer' && L.price_type === 'per_cwt', 'edit changes only what was sent; new ZIP moves the map point', [L.weight_lbs, L.zip, L.lat, L.contact_pref, L.sex, L.price_type]);
  e = await api(s, 'PUT', `/api/listings/${p.body.id}`, { weight_lbs: '' });
  ok(e.status === 200 && (await row(p.body.id)).weight_lbs === null, 'clearing a field clears it');
  e = await api(s, 'PUT', `/api/listings/${p.body.id}`, { zip: '00000' });
  ok(e.status === 400, 'edit refuses an unknown ZIP', e.body);

  console.log('Photo order');
  const three = await post(s, { tier: 'ribeye', title: 'Three photo bull' }, [red, green, blue]);
  let mine = await api(s, 'GET', `/api/listings/${three.body.id}/mine`);
  const ids = mine.body.photos.map(x => Number(x.id));
  ok(ids.length === 3, 'three photos stored in the order sent', ids);
  const reordered = [ids[2], ids[0], ids[1]];
  let o = await api(s, 'PUT', `/api/listings/${three.body.id}/photos/order`, { ids: reordered });
  mine = await api(s, 'GET', `/api/listings/${three.body.id}/mine`);
  ok(o.status === 200 && mine.body.photos.map(x => Number(x.id)).join() === reordered.join(), 'new order saved; the cover is the first one', mine.body.photos.map(x => x.id));
  o = await api(s, 'PUT', `/api/listings/${three.body.id}/photos/order`, { ids: [ids[0], ids[1]] });
  ok(o.status === 400, 'an incomplete order is refused', o.body);
  o = await api(buyer, 'PUT', `/api/listings/${three.body.id}/photos/order`, { ids: reordered });
  ok(o.status === 403, 'only the owner can reorder');
  await api(s, 'DELETE', `/api/listings/${three.body.id}/photos/${ids[0]}`);
  const fd = new FormData(); fd.append('photos', new Blob([red], { type: 'image/jpeg' }), 'n.jpg');
  const add = await (await fetch(`${B}/api/listings/${three.body.id}/photos`, { method: 'POST', headers: { Authorization: 'Bearer ' + s, ...UA }, body: fd })).json();
  ok(Array.isArray(add.ids) && add.ids.length === 1, 'adding a photo returns its id', add);
  o = await api(s, 'PUT', `/api/listings/${three.body.id}/photos/order`, { ids: [Number(add.ids[0]), ids[2], ids[1]] });
  ok(o.status === 200, 'a new photo can be made the cover', o.body);

  console.log(`\n${pass} passed, ${fail} failed`);
  await pool.end(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
