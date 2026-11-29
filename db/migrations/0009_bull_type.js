/**
 * 0009_bull_type — what kind of bull he is (2026-11-29).
 *   bull_type  TEXT  calving_ease | maternal | terminal | balanced
 * Optional, the seller's own pick, only on Bulls and Bulls for Rent listings.
 * The check is NOT VALID like the others: new and changed rows are checked.
 */
module.exports = {
  async up(query) {
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS bull_type TEXT`);
    await query(`ALTER TABLE listings DROP CONSTRAINT IF EXISTS listings_bull_type_check`);
    await query(`ALTER TABLE listings ADD CONSTRAINT listings_bull_type_check CHECK (bull_type IS NULL OR bull_type IN ('calving_ease','maternal','terminal','balanced')) NOT VALID`);
    console.log('✅  0009: bull_type ready');
  },
};
