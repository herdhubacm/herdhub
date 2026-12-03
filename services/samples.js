/**
 * Sample listings: preview, load and remove (Job - Mock Listings).
 *
 * The listings come from data/sample-listings.js. They are all saved with is_sample = true under
 * one account (users.is_sample = true) that can't sign in, has an address that can never get mail
 * (.invalid), and isn't opted into anything. Photos are fetched from Pexels once each and stored
 * under samples/ through the normal storage service, then shared by the listings that use them.
 *
 * Loading refuses to run while samples are already loaded, so it can't double them up.
 * Removing deletes every is_sample listing and its photo files; real listings are never touched.
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool, query } = require('../db/database');
const storage = require('./storage');
const { PLACES, LISTINGS } = require('../data/sample-listings');

const SAMPLE_EMAIL = 'sample-listings@herdhub.invalid';
const SAMPLE_NAME  = 'Herd Hub Sample Listings';
const pexelsUrl = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1600`;

function photoIds() { return [...new Set(LISTINGS.flatMap(l => l.photos || []))]; }

async function countLoaded() {
  const { rows } = await query('SELECT COUNT(*)::int AS n FROM listings WHERE is_sample');
  return rows[0].n;
}

// What a load would do, without writing anything
async function preview() {
  const byCategory = {};
  for (const l of LISTINGS) byCategory[l.category] = (byCategory[l.category] || 0) + 1;
  return {
    loaded: await countLoaded(),
    total: LISTINGS.length,
    photos: photoIds().length,
    by_category: byCategory,
    featured: LISTINGS.filter(l => ['sirloin', 'ribeye'].includes(l.tier)).length,
    seller: SAMPLE_NAME,
  };
}

async function sampleUserId(client) {
  const { rows } = await client.query('SELECT id FROM users WHERE email=$1', [SAMPLE_EMAIL]);
  if (rows.length) {
    await client.query('UPDATE users SET is_sample=TRUE, newsletter_opt_in=FALSE WHERE id=$1', [rows[0].id]);
    return rows[0].id;
  }
  // A password nobody knows, and sign-in refuses this account anyway
  const hash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
  const ins = await client.query(
    `INSERT INTO users (email, password_hash, name, state, city, bio, is_sample, newsletter_opt_in, terms_accepted)
     VALUES ($1,$2,$3,'NE','Valentine',$4,TRUE,FALSE,FALSE) RETURNING id`,
    [SAMPLE_EMAIL, hash, SAMPLE_NAME, 'These are sample listings that show how Herd Hub works. Nothing here is for sale.']);
  return ins.rows[0].id;
}

async function fetchPhoto(id, fetchImpl) {
  const r = await fetchImpl(pexelsUrl(id), { headers: { 'User-Agent': 'HerdHub-samples/1.0' } });
  if (!r.ok) throw new Error(`photo ${id}: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function load({ fetchImpl = fetch } = {}) {
  const already = await countLoaded();
  if (already) { const e = new Error(`${already} sample listings are already loaded. Remove them first.`); e.status = 409; throw e; }

  // 1. Photos: fetch and store each one once
  const stored = {};
  const uploadedKeys = [];
  try {
    for (const id of photoIds()) {
      const buf = await fetchPhoto(id, fetchImpl);
      const r = await storage.uploadFile(buf, `sample-${id}.jpg`, 'image/jpeg', 'samples');
      stored[id] = r;
      uploadedKeys.push(r.key, r.thumbKey);
    }
  } catch (err) {
    await Promise.allSettled(uploadedKeys.filter(Boolean).map(k => storage.deleteFile(k)));
    throw new Error('Could not get the sample photos: ' + err.message);
  }

  // 2. Listings, all or nothing
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const userId = await sampleUserId(client);
    let i = 0;
    for (const l of LISTINGS) {
      const [city, state, lat, lng] = PLACES[l.place];
      const tier = l.tier || (l.category === 'farm_to_table' || l.category === 'processors' ? 'farm_to_table' : 'burger');
      const rent = l.category === 'bull_rental';
      const { rows } = await client.query(
        `INSERT INTO listings
           (user_id, title, description, category, breed, price, price_type, quantity, weight_lbs, age_months, sex,
            state, city, lat, lng, tier, is_featured, status, contact_pref, is_sample, created_at,
            bull_type, rent_term, rent_bse, rent_cows, rent_delivery, rent_ack_at,
            farm_name, farm_proteins, farm_product_forms, farm_production_methods, farm_processing, farm_delivery, farm_availability,
            proc_inspection, proc_species, proc_services, proc_lead_weeks, proc_capacity, proc_haul)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'active','message',TRUE,
                 NOW() - ($18 || ' hours')::interval,
                 $19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37)
         RETURNING id`,
        [userId, l.title, l.description, l.category, l.breed || null, l.price ?? null, l.price_type || 'fixed',
         l.quantity || 1, l.weight_lbs ?? null, l.age_months ?? null, l.sex || null,
         state, city, lat, lng, tier, ['sirloin', 'ribeye'].includes(tier),
         String((i++ * 7) % 720),   // spread over the last 30 days so "newest" looks natural
         l.bull_type || null, rent ? l.rent_term : null, rent ? l.rent_bse : null, rent ? (l.rent_cows ?? null) : null,
         rent ? l.rent_delivery : null, rent ? new Date() : null,
         l.farm_name || null, l.farm_proteins || null, l.farm_product_forms || null, l.farm_production_methods || null,
         l.farm_processing || null, l.farm_delivery || null, l.farm_availability || null,
         l.proc_inspection || null, l.proc_species || null, l.proc_services || null,
         l.proc_lead_weeks ?? null, l.proc_capacity ?? null, l.proc_haul ?? false]);
      let sort = 0;
      for (const id of l.photos || []) {
        const p = stored[id];
        await client.query(
          `INSERT INTO listing_photos (listing_id, url, thumb_url, storage_key, thumb_key, width, height, size_bytes, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [rows[0].id, p.url, p.thumbUrl || null, p.key, p.thumbKey || null, p.width || null, p.height || null, p.size || null, sort++]);
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    await Promise.allSettled(uploadedKeys.filter(Boolean).map(k => storage.deleteFile(k)));
    throw err;
  } finally {
    client.release();
  }
  if (global.apiCache?.clearListingCache) global.apiCache.clearListingCache();
  return { loaded: LISTINGS.length, photos: Object.keys(stored).length };
}

async function remove() {
  const { rows: photos } = await query(
    `SELECT DISTINCT p.storage_key, p.thumb_key FROM listing_photos p JOIN listings l ON l.id=p.listing_id WHERE l.is_sample`);
  const { rowCount } = await query('DELETE FROM listings WHERE is_sample');
  await Promise.allSettled(photos.flatMap(p => [p.storage_key, p.thumb_key].filter(Boolean).map(k => storage.deleteFile(k))));
  if (global.apiCache?.clearListingCache) global.apiCache.clearListingCache();
  return { removed: rowCount };
}

module.exports = { preview, load, remove, SAMPLE_EMAIL };
