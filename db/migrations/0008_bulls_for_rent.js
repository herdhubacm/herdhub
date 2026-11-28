/**
 * 0008_bulls_for_rent — Bulls for Rent (2026-11-27).
 *   category 'bull_rental'   new: a bull offered for lease.
 *   rent_term      TEXT      season | months | year | flexible
 *   rent_bse       TEXT      passed | not_tested (breeding soundness exam)
 *   rent_bse_date  DATE      when the exam was done (optional)
 *   rent_cows      INTEGER   how many cows he'll cover (optional)
 *   rent_available DATE      available from (optional)
 *   rent_delivery  TEXT[]    owner_delivers | lessee_hauls
 *   rent_ack_at    TIMESTAMPTZ  when the owner checked the Bulls for Rent acknowledgment
 *   price_type     adds per_season, per_month, per_cow.
 *   rental_acks    one row per (listing, user) when someone checks the acknowledgment
 *                  before contacting the owner.
 * Checks are NOT VALID: new and changed rows are checked; legacy rows can't fail the migration.
 */
const CATEGORIES = ['bulls','bucking_bulls','bred_heifers','bred_cows','open_heifers','open_cows',
  'feeder_stocker','fat_cattle','bottle_calves','cow_calf_pairs','embryos','semen','showstock','dairy',
  'equipment','trailers','chutes_pens','working_dogs','feed_hay','sale_barns','ranches_farms','breed_associations',
  'farm_to_table','processors','livestock_services','feed_stores','insurance_finance','full_herd','bull_rental'];
const PRICE_TYPES = ['fixed','negotiable','obo','call','per_head','per_lb','per_cwt','firm','each','per_pair','per_lb_hanging',
  'per_season','per_month','per_cow'];
const list = a => a.map(v => `'${v}'`).join(',');

module.exports = {
  async up(query) {
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_term TEXT`);
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_bse TEXT`);
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_bse_date DATE`);
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_cows INTEGER`);
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_available DATE`);
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_delivery TEXT[]`);
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS rent_ack_at TIMESTAMPTZ`);
    await query(`ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_category_check`);
    await query(`ALTER TABLE listings ADD CONSTRAINT listings_category_check CHECK (category IN (${list(CATEGORIES)})) NOT VALID`);
    await query(`ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_price_type_check`);
    await query(`ALTER TABLE listings ADD CONSTRAINT listings_price_type_check CHECK (price_type IN (${list(PRICE_TYPES)})) NOT VALID`);
    await query(`CREATE TABLE IF NOT EXISTS rental_acks (
      listing_id BIGINT  NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
      user_id    BIGINT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      acked_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (listing_id, user_id)
    )`);
    console.log('✅  0008: bull_rental category, rental fields and rental_acks ready');
  },
};
