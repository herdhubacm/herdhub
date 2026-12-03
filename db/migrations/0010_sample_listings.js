/**
 * 0010_sample_listings — labeled sample listings (2026-12-03).
 *   listings.is_sample  BOOLEAN  true for the seeded walkthrough listings. They show a
 *                                "Sample listing" badge, can't be contacted, sort after real
 *                                listings, and are left out of counts and emails.
 *   users.is_sample     BOOLEAN  true for the one account that holds them. It can't sign in,
 *                                gets no mail, and stays out of the seller directory.
 * One admin button removes every sample listing (POST /api/admin/samples/remove).
 */
module.exports = {
  async up(query) {
    await query(`ALTER TABLE listings ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE`);
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT FALSE`);
    await query(`CREATE INDEX IF NOT EXISTS listings_is_sample_idx ON listings (is_sample) WHERE is_sample`);
    console.log('✅  0010: sample listings ready');
  },
};
