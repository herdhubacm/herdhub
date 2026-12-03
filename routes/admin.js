/**
 * ╔══════════════════════════════════════════════════════╗
 * ║   HERD HUB – Admin API Routes                       ║
 * ║   All routes require admin role                     ║
 * ╚══════════════════════════════════════════════════════╝
 */
const express = require('express');
const bcrypt  = require('bcryptjs');
const multer  = require('multer');
const { query } = require('../db/database');
const storage = require('../services/storage');

// multer — memory only, admin image uploads
const adminUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) return cb(new Error('Images only'));
    cb(null, true);
  }
});
const { authenticateToken, requireAdmin, invalidateSessionCache } = require('../middleware/auth');
const { deleteUserAccount } = require('../services/accounts');
const { deleteFile } = require('../services/storage');

const router = express.Router();

// All admin routes require auth + admin role
router.use(authenticateToken, requireAdmin);

// ── GET /api/admin/stats ───────────────────────────────
router.get('/stats', async (_req, res) => {
  try {
    const [listings, users, messages, revenue, recentListings, topCategories, topStates, lotSales, verifications] = await Promise.all([
      query(`SELECT
        COUNT(*) FILTER (WHERE status='active' AND NOT is_sample)  AS active,
        COUNT(*) FILTER (WHERE status='expired' AND NOT is_sample) AS expired,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours' AND NOT is_sample) AS today,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days' AND NOT is_sample)  AS this_week,
        COUNT(*) FILTER (WHERE NOT is_sample) AS total,
        COUNT(*) FILTER (WHERE is_sample) AS samples
       FROM listings`),
      query(`SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours') AS today,
        COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')  AS this_week,
        COUNT(*) FILTER (WHERE is_banned = TRUE) AS banned
       FROM users`),
      query(`SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE is_read = FALSE) AS unread
       FROM messages`),
      query(`SELECT
        COUNT(*) FILTER (WHERE payment_status='paid') AS paid_count,
        COUNT(*) FILTER (WHERE tier='ribeye' AND payment_status='paid') AS ribeye_count,
        COUNT(*) FILTER (WHERE tier='filet'  AND payment_status='paid') AS filet_count,
        COUNT(*) FILTER (WHERE tier='t_bone' AND payment_status='paid') AS tbone_count
       FROM listings`),
      query(`SELECT l.id, l.title, l.category, l.state, l.tier, l.status,
              l.created_at, u.name AS seller_name, u.email AS seller_email
             FROM listings l JOIN users u ON u.id = l.user_id
             WHERE NOT l.is_sample
             ORDER BY l.created_at DESC LIMIT 10`),
      query(`SELECT category, COUNT(*) AS count
             FROM listings WHERE status='active' AND NOT is_sample
             GROUP BY category ORDER BY count DESC LIMIT 8`),
      query(`SELECT state, COUNT(*) AS count
             FROM listings WHERE status='active' AND state IS NOT NULL AND NOT is_sample
             GROUP BY state ORDER BY count DESC LIMIT 10`),
      query(`SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE status='active') AS active,
        COUNT(*) FILTER (WHERE status='ended') AS ended,
        COUNT(*) FILTER (WHERE status='sold') AS sold,
        COALESCE(SUM(bid_count),0) AS total_bids
       FROM sale_lots`),
      query(`SELECT COUNT(*) AS pending FROM verification_requests WHERE status='pending'`),
    ]);

    res.json({
      listings:        listings.rows[0],
      users:           users.rows[0],
      messages:        messages.rows[0],
      revenue:         revenue.rows[0],
      recentListings:  recentListings.rows,
      topCategories:   topCategories.rows,
      topStates:       topStates.rows,
      lotSales:        lotSales.rows[0],
      verifications:   verifications.rows[0],
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ error: 'Could not load stats' });
  }
});

// ── GET /api/admin/listings ────────────────────────────
router.get('/listings', async (req, res) => {
  try {
    const { page = 1, limit = 25, status, category, q, tier, awaiting } = req.query;
    const safeLimit = Math.min(Math.max(1, parseInt(limit) || 25), 200);
    const safePage  = Math.max(1, parseInt(page) || 1);
    const offset = (safePage - 1) * safeLimit;
    const conditions = [];
    const params = [];
    let p = 1;

    if (status)   { conditions.push(`l.status = $${p++}`);   params.push(status); }
    if (awaiting === 'true') conditions.push('l.awaiting_approval');
    if (category) { conditions.push(`l.category = $${p++}`); params.push(category); }
    if (tier)     { conditions.push(`l.tier = $${p++}`);     params.push(tier); }
    if (q)        { conditions.push(`(l.title ILIKE $${p} OR u.email ILIKE $${p} OR u.name ILIKE $${p})`); params.push(`%${q}%`); p++; }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

    const [rows, countRow] = await Promise.all([
      query(`SELECT l.id, l.title, l.category, l.breed, l.price, l.price_type,
              l.state, l.city, l.tier, l.status, l.is_featured,
              l.payment_status, l.created_at, l.expires_at, l.social_posted_at,
              l.launch_promo, l.awaiting_approval, l.deleted_at,
              u.id AS user_id, u.name AS seller_name, u.email AS seller_email,
              (SELECT COUNT(*) FROM listing_photos WHERE listing_id=l.id) AS photo_count,
              (SELECT url FROM listing_photos WHERE listing_id=l.id ORDER BY sort_order LIMIT 1) AS thumb
             FROM listings l JOIN users u ON u.id = l.user_id
             ${where}
             ORDER BY l.created_at DESC
             LIMIT $${p} OFFSET $${p+1}`,
        [...params, safeLimit, offset]),
      query(`SELECT COUNT(*) AS total FROM listings l JOIN users u ON u.id=l.user_id ${where}`, params),
    ]);

    res.json({
      listings: rows.rows,
      total:    parseInt(countRow.rows[0].total),
      page:     parseInt(page),
      pages:    Math.ceil(countRow.rows[0].total / limit),
    });
  } catch (err) {
    console.error('Admin listings error:', err);
    res.status(500).json({ error: 'Could not load listings' });
  }
});

// ── Sample listings (services/samples.js) ─────────────
// GET preview: what a load would add, nothing written. POST load: adds them (refuses if already
// loaded). POST remove: deletes every sample listing and its photos; real listings untouched.
router.get('/samples/preview', async (_req, res) => {
  try { res.json(await require('../services/samples').preview()); }
  catch (err) { console.error('Admin samples preview error:', err); res.status(500).json({ error: 'Could not read the sample plan' }); }
});
router.post('/samples/load', async (_req, res) => {
  try {
    const r = await require('../services/samples').load();
    console.log(`🧪  Admin loaded ${r.loaded} sample listing(s), ${r.photos} photo(s)`);
    res.json(r);
  } catch (err) {
    console.error('Admin samples load error:', err.message);
    res.status(err.status || 500).json({ error: err.message || 'Could not load the sample listings' });
  }
});
router.post('/samples/remove', async (_req, res) => {
  try {
    const r = await require('../services/samples').remove();
    console.log(`🗑️  Admin removed ${r.removed} sample listing(s)`);
    res.json(r);
  } catch (err) {
    console.error('Admin remove samples error:', err);
    res.status(500).json({ error: 'Could not remove the sample listings' });
  }
});

// ── DELETE /api/admin/listings/:id ────────────────────
router.delete('/listings/:id', async (req, res) => {
  try {
    const { reason = 'Removed by admin' } = req.body;
    const { rows: photos } = await query(
      'SELECT storage_key, thumb_key FROM listing_photos WHERE listing_id=$1', [req.params.id]
    );
    // Delete from cloud storage
    await Promise.allSettled(
      photos.flatMap(p => [p.storage_key, p.thumb_key].filter(Boolean).map(k => deleteFile(k)))
    );
    // Hard delete listing (cascades to photos)
    const { rows } = await query(
      'DELETE FROM listings WHERE id=$1 RETURNING id, title', [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Listing not found' });
    console.log(`🗑️  Admin deleted listing ${req.params.id}: ${rows[0].title} — ${reason}`);
    res.json({ deleted: true, id: req.params.id, title: rows[0].title });
  } catch (err) {
    console.error('Admin delete listing error:', err);
    res.status(500).json({ error: 'Could not delete listing' });
  }
});

// ── Post this listing (share to social) ────────────────
// Everything the admin Post action needs for one listing, in one call.
// ── POST /api/admin/listings/:id/approve ── Prime/Choice launch trial goes live
router.post('/listings/:id(\\d+)/approve', async (req, res) => {
  try {
    const plans = require('../services/plans');
    const id = parseInt(req.params.id);
    const { rows } = await query(
      `UPDATE listings
          SET status='active', awaiting_approval=FALSE,
              expires_at = NOW() + make_interval(days => $2::int), updated_at = NOW()
        WHERE id=$1 AND awaiting_approval AND deleted_at IS NULL
        RETURNING id, title, tier, expires_at`,
      [id, plans.LAUNCH_RUN_DAYS]
    );
    if (!rows.length) return res.status(404).json({ error: 'Nothing to approve: the listing is gone or already approved.' });
    // An open report still holds it back; the report review restores it.
    const { rows: open } = await query(`SELECT 1 FROM listing_reports WHERE listing_id=$1 AND status='open' LIMIT 1`, [id]);
    if (open.length) await query(`UPDATE listings SET status='pending' WHERE id=$1`, [id]);
    await query(
      `INSERT INTO audit_log (user_id, action, entity, entity_id, meta, ip) VALUES ($1,'listing.approve','listing',$2,$3,$4)`,
      [req.user.id, id, JSON.stringify({ title: rows[0].title, tier: rows[0].tier }), req.ip || null]
    ).catch(e => console.warn('audit listing.approve:', e.message));
    if (global.apiCache?.clearListingCache) global.apiCache.clearListingCache();
    res.json({ ok: true, listing: rows[0], held_by_reports: open.length > 0 });
  } catch (err) {
    console.error('Admin approve listing:', err.message);
    res.status(500).json({ error: 'Could not approve the listing' });
  }
});

router.get('/listings/:id(\\d+)/post-kit', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.id, l.title, l.description, l.category, l.breed, l.quantity, l.price, l.price_type,
              l.city, l.state, l.status, l.social_posted_at,
              (SELECT url FROM listing_photos WHERE listing_id = l.id ORDER BY sort_order LIMIT 1) AS photo_url,
              u.name AS seller_name, u.facebook_url AS seller_facebook, u.instagram_url AS seller_instagram,
              r.ranch_name, r.facebook AS ranch_facebook, r.instagram AS ranch_instagram
         FROM listings l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN ranch_profiles r ON r.user_id = l.user_id
        WHERE l.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Listing not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error('post-kit error:', err);
    res.status(500).json({ error: 'Could not load the listing' });
  }
});

// Same-origin copy of the first photo so the admin page can draw it on a canvas
// (the photo bucket sends no CORS headers, which would taint the canvas).
router.get('/listings/:id(\\d+)/photo', async (req, res) => {
  try {
    const { rows } = await query('SELECT url FROM listing_photos WHERE listing_id = $1 ORDER BY sort_order LIMIT 1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'No photo' });
    const r = await fetch(rows[0].url);
    if (!r.ok) return res.status(502).json({ error: 'Photo fetch failed' });
    res.set('Content-Type', r.headers.get('content-type') || 'image/webp');
    res.set('Cache-Control', 'private, max-age=3600');
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch (err) {
    console.error('photo proxy error:', err);
    res.status(500).json({ error: 'Could not fetch the photo' });
  }
});

// Rotation log: when the brand last posted this listing
router.post('/listings/:id(\\d+)/posted', async (req, res) => {
  try {
    const { rows } = await query('UPDATE listings SET social_posted_at = NOW() WHERE id = $1 RETURNING id, social_posted_at', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Listing not found' });
    res.json({ ok: true, social_posted_at: rows[0].social_posted_at });
  } catch (err) {
    console.error('posted error:', err);
    res.status(500).json({ error: 'Could not record the post' });
  }
});

// ── Steakholder spotlight (share to social) ────────────
// Our Steakholders on the homepage are the Prime (filet) placements. This is
// the roster for the Advertisers panel: who is live, when it ends, last spotlight.
router.get('/steakholders', async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.id, l.title, l.farm_name, l.city, l.state, l.status, l.payment_status,
              l.created_at, l.expires_at, l.steakholder_posted_at,
              (SELECT COALESCE(thumb_url, url) FROM listing_photos WHERE listing_id = l.id ORDER BY sort_order LIMIT 1) AS thumb,
              u.name AS seller_name, u.email AS seller_email, r.ranch_name
         FROM listings l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN ranch_profiles r ON r.user_id = l.user_id
        WHERE l.tier = 'filet'
        ORDER BY (l.status = 'active') DESC, l.created_at DESC
        LIMIT 100`
    );
    res.json(rows);
  } catch (err) {
    console.error('steakholders error:', err);
    res.status(500).json({ error: 'Could not load the Steakholders' });
  }
});

// Everything the spotlight needs for one Steakholder, in one call.
router.get('/listings/:id(\\d+)/steakholder-kit', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.id, l.title, l.description, l.category, l.city, l.state, l.status, l.tier,
              l.farm_name, l.website_url, l.expires_at, l.steakholder_posted_at,
              (SELECT url FROM listing_photos WHERE listing_id = l.id ORDER BY sort_order LIMIT 1) AS photo_url,
              u.name AS seller_name, u.website_url AS seller_website,
              u.facebook_url AS seller_facebook, u.instagram_url AS seller_instagram,
              r.ranch_name, r.tagline AS ranch_tagline, r.website AS ranch_website,
              r.facebook AS ranch_facebook, r.instagram AS ranch_instagram
         FROM listings l
         JOIN users u ON u.id = l.user_id
         LEFT JOIN ranch_profiles r ON r.user_id = l.user_id
        WHERE l.id = $1`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Listing not found' });
    res.json(rows[0]);
  } catch (err) {
    console.error('steakholder-kit error:', err);
    res.status(500).json({ error: 'Could not load the Steakholder' });
  }
});

// Rotation log: when the brand last ran this Steakholder's spotlight
router.post('/listings/:id(\\d+)/steakholder-posted', async (req, res) => {
  try {
    const { rows } = await query('UPDATE listings SET steakholder_posted_at = NOW() WHERE id = $1 RETURNING id, steakholder_posted_at', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Listing not found' });
    res.json({ ok: true, steakholder_posted_at: rows[0].steakholder_posted_at });
  } catch (err) {
    console.error('steakholder-posted error:', err);
    res.status(500).json({ error: 'Could not record the post' });
  }
});

// ── Listing reports (H11) ──────────────────────────────
// GET /api/admin/reports?status=open|all  — reports with listing, seller and reporter
router.get('/reports', async (req, res) => {
  try {
    const status = req.query.status === 'all' ? null : 'open';
    const { rows } = await query(
      `SELECT r.id, r.listing_id, r.reason, r.details, r.status, r.created_at,
              l.title AS listing_title, l.status AS listing_status, l.category AS listing_category,
              s.id AS seller_id, s.name AS seller_name, s.email AS seller_email,
              u.name AS reporter_name, u.email AS reporter_email
         FROM listing_reports r
         JOIN listings l ON l.id = r.listing_id
         LEFT JOIN users s ON s.id = l.user_id
         LEFT JOIN users u ON u.id = r.reporter_id
        WHERE ($1::text IS NULL OR r.status = $1)
        ORDER BY (r.status = 'open') DESC, r.created_at DESC
        LIMIT 500`,
      [status]
    );
    const { rows: c } = await query(`SELECT COUNT(*)::int AS open FROM listing_reports WHERE status = 'open'`);
    res.json({ reports: rows, open: c[0].open });
  } catch (err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ error: 'Could not load reports' });
  }
});

// PUT /api/admin/reports/:id  { status: open | reviewed | dismissed }
// When a listing hidden by reports has no open report left, it goes live again.
router.put('/reports/:id', async (req, res) => {
  const { status } = req.body || {};
  if (!['open', 'reviewed', 'dismissed'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  try {
    const { rows } = await query('UPDATE listing_reports SET status=$1 WHERE id=$2 RETURNING id, listing_id', [status, req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Report not found' });
    const listingId = rows[0].listing_id;
    const { rows: left } = await query(`SELECT COUNT(*)::int AS n FROM listing_reports WHERE listing_id=$1 AND status='open'`, [listingId]);
    let restored = false;
    if (left[0].n === 0) {
      const r2 = await query(`UPDATE listings SET status='active' WHERE id=$1 AND status='pending' AND NOT awaiting_approval RETURNING id`, [listingId]);
      restored = r2.rows.length > 0;
      if (restored && global.apiCache) global.apiCache.clearListingCache();
    }
    res.json({ ok: true, listing_id: listingId, open_left: left[0].n, restored });
  } catch (err) {
    console.error('Admin report update error:', err);
    res.status(500).json({ error: 'Could not update report' });
  }
});

// POST /api/admin/reports/listing/:id/restore  — put a report-hidden listing back live
router.post('/reports/listing/:id/restore', async (req, res) => {
  try {
    const { rows } = await query(`UPDATE listings SET status='active' WHERE id=$1 AND status='pending' AND NOT awaiting_approval RETURNING id, title`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Listing not found, or not hidden' });
    if (global.apiCache) global.apiCache.clearListingCache();
    console.log(`♻️  Admin ${req.user.email} restored listing ${rows[0].id}: ${rows[0].title}`);
    res.json({ restored: true, id: rows[0].id, title: rows[0].title });
  } catch (err) {
    console.error('Admin restore listing error:', err);
    res.status(500).json({ error: 'Could not restore listing' });
  }
});

// ── GET /api/admin/users ───────────────────────────────
router.get('/users', async (req, res) => {
  try {
    const { page = 1, limit = 25, q, role, banned } = req.query;
    const safeLimit = Math.min(Math.max(1, parseInt(limit) || 25), 200);
    const safePage  = Math.max(1, parseInt(page) || 1);
    const offset = (safePage - 1) * safeLimit;
    const conditions = [];
    const params = [];
    let p = 1;

    if (role)   { conditions.push(`role = $${p++}`);          params.push(role); }
    if (banned === 'true')  { conditions.push(`is_banned = TRUE`); }
    if (banned === 'false') { conditions.push(`is_banned = FALSE`); }
    if (q) { conditions.push(`(email ILIKE $${p} OR name ILIKE $${p})`); params.push(`%${q}%`); p++; }

    const where = conditions.length ? 'WHERE ' + conditions.join(' AND ') : '';

    const [rows, countRow] = await Promise.all([
      query(`SELECT u.id, u.email, u.name, u.phone, u.state, u.city, u.role,
              u.is_verified, u.is_banned, u.created_at,
              COUNT(l.id) AS listing_count,
              COUNT(l.id) FILTER (WHERE l.status='active') AS active_listings
             FROM users u
             LEFT JOIN listings l ON l.user_id = u.id
             ${where}
             GROUP BY u.id
             ORDER BY u.created_at DESC
             LIMIT $${p} OFFSET $${p+1}`,
        [...params, safeLimit, offset]),
      query(`SELECT COUNT(*) AS total FROM users ${where}`, params),
    ]);

    res.json({
      users: rows.rows,
      total: parseInt(countRow.rows[0].total),
      page:  parseInt(page),
      pages: Math.ceil(countRow.rows[0].total / limit),
    });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ error: 'Could not load users' });
  }
});

// ── PUT /api/admin/users/:id/ban ──────────────────────
router.put('/users/:id/ban', async (req, res) => {
  try {
    const { reason = 'Banned by admin' } = req.body;
    const { rows } = await query(
      `UPDATE users SET is_banned=TRUE, ban_reason=$1, token_version = token_version + 1
        WHERE id=$2 RETURNING id, email, name`,
      [reason, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    invalidateSessionCache(req.params.id); // existing sessions end now (H6)
    console.log(`🚫  Admin banned user ${req.params.id}: ${rows[0].email} — ${reason}`);
    res.json({ banned: true, user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Could not ban user' });
  }
});

// ── DELETE /api/admin/users/:id ───────────────────────
// Permanently removes an account. Refuses the caller's own account and any
// admin. Deletes the account's listing photos from storage, clears the
// nullable pointers that have no ON DELETE (beef box claims, auction
// bidder/winner, bids, verification reviewer, audit rows), drops the login
// lockout row, then deletes the user; the cascades take everything else.
// Records one audit_log row.
router.delete('/users/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid user id' });
  if (id === req.user.id) return res.status(400).json({ error: "You can't delete your own account from here." });
  try {
    const { rows } = await query('SELECT role FROM users WHERE id=$1', [id]);
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    if (rows[0].role === 'admin') return res.status(400).json({ error: "Admin accounts can't be deleted here. Change the role to user first." });
    const result = await deleteUserAccount(id, { actorId: req.user.id, ip: req.ip || null, reason: 'admin' });
    if (!result.ok) return res.status(result.status || 500).json({ error: result.error });
    invalidateSessionCache(id);
    console.log(`🗑️  Admin ${req.user.email} deleted user ${id}: ${result.email} (${result.listings} listings, ${result.photos} photo files)`);
    res.json({ deleted: true, id, email: result.email, listings: result.listings, photos: result.photos });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ error: 'Could not delete account' });
  }
});

// ── POST /api/admin/sessions/invalidate-all ────────────
// Ends every session on the site, the caller's included (H6). Replaces the
// old "rotate JWT_SECRET" advice.
router.post('/sessions/invalidate-all', async (req, res) => {
  try {
    const { rowCount } = await query('UPDATE users SET token_version = token_version + 1');
    invalidateSessionCache();
    console.log(`🔒  Admin ${req.user.email} invalidated all sessions (${rowCount} accounts)`);
    res.json({ ok: true, users: rowCount });
  } catch (err) {
    console.error('invalidate-all error:', err);
    res.status(500).json({ error: 'Could not invalidate sessions' });
  }
});

// ── PUT /api/admin/users/:id/unban ────────────────────
router.put('/users/:id/unban', async (req, res) => {
  try {
    const { rows } = await query(
      `UPDATE users SET is_banned=FALSE, ban_reason=NULL WHERE id=$1 RETURNING id, email, name`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json({ banned: false, user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Could not unban user' });
  }
});

// ── PUT /api/admin/users/:id/role ─────────────────────
router.put('/users/:id/role', async (req, res) => {
  try {
    const { role } = req.body;
    if (!['user', 'admin', 'moderator'].includes(role))
      return res.status(400).json({ error: 'Invalid role' });
    const { rows } = await query(
      `UPDATE users SET role=$1 WHERE id=$2 RETURNING id, email, name, role`,
      [role, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json({ updated: true, user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Could not update role' });
  }
});

// ── PUT /api/admin/users/:id/reset-password ───────────
router.put('/users/:id/reset-password', async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || newPassword.length < 8)
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const hash = await bcrypt.hash(newPassword, 12);
    const { rows } = await query(
      `UPDATE users SET password_hash=$1, token_version = token_version + 1
        WHERE id=$2 RETURNING id, email, name`,
      [hash, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    invalidateSessionCache(req.params.id); // their sessions end now (H6)
    res.json({ reset: true, user: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Could not reset password' });
  }
});

// ── GET /api/admin/messages ───────────────────────────
router.get('/messages', async (req, res) => {
  try {
    const { page = 1, limit = 25, unread } = req.query;
    const offset = (page - 1) * limit;
    const where = unread === 'true' ? 'WHERE m.is_read = FALSE' : '';

    const [rows, countRow] = await Promise.all([
      query(`SELECT m.id, m.subject, m.body, m.is_read, m.created_at,
              sender.id AS from_id, sender.name AS from_name, sender.email AS from_email,
              recip.id  AS to_id,   recip.name  AS to_name,  recip.email AS to_email,
              l.id AS listing_id, l.title AS listing_title
             FROM messages m
             JOIN users sender ON sender.id = m.from_user
             JOIN users recip  ON recip.id  = m.to_user
             LEFT JOIN listings l ON l.id = m.listing_id
             ${where}
             ORDER BY m.created_at DESC
             LIMIT $1 OFFSET $2`, [limit, offset]),
      query(`SELECT COUNT(*) AS total FROM messages m ${where}`),
    ]);

    res.json({
      messages: rows.rows,
      total:    parseInt(countRow.rows[0].total),
      page:     parseInt(page),
      pages:    Math.ceil(countRow.rows[0].total / limit),
    });
  } catch (err) {
    res.status(500).json({ error: 'Could not load messages' });
  }
});

// ── PUT /api/admin/messages/:id/read ─────────────────
router.put('/messages/:id/read', async (req, res) => {
  try {
    await query('UPDATE messages SET is_read=TRUE WHERE id=$1', [req.params.id]);
    res.json({ read: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not update message' });
  }
});

// ── GET /api/admin/user/:id/detail ────────────────────
router.get('/users/:id/detail', async (req, res) => {
  try {
    const [user, listings, messages] = await Promise.all([
      query(`SELECT id, email, name, phone, state, city, bio, role,
              is_verified, is_banned, ban_reason, created_at
             FROM users WHERE id=$1`, [req.params.id]),
      query(`SELECT id, title, category, price, tier, status, created_at
             FROM listings WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,
        [req.params.id]),
      query(`SELECT m.id, m.subject, m.created_at, m.is_read,
              u.name AS from_name, l.title AS listing_title
             FROM messages m
             JOIN users u ON u.id = m.from_user
             LEFT JOIN listings l ON l.id = m.listing_id
             WHERE m.to_user=$1 OR m.from_user=$1
             ORDER BY m.created_at DESC LIMIT 20`,
        [req.params.id]),
    ]);
    if (!user.rows.length) return res.status(404).json({ error: 'User not found' });
    res.json({ user: user.rows[0], listings: listings.rows, messages: messages.rows });
  } catch (err) {
    res.status(500).json({ error: 'Could not load user detail' });
  }
});

// ── POST /api/admin/upload-image ─────────────────────
// Single image upload for articles and other admin uses
router.post('/upload-image', adminUpload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No image provided' });
    const result = await storage.uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      'articles',
      { generateThumb: false, optimise: true }
    );
    res.json({ url: result.url, name: result.name });
  } catch (e) {
    console.error('Admin image upload error:', e);
    res.status(500).json({ error: 'Upload failed: ' + e.message });
  }
});


// ── ARTICLES CRUD ─────────────────────────────────────

// GET /api/admin/articles
router.get('/articles', async (req, res) => {
  try {
    const limit  = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 100);
    const offset = parseInt(req.query.offset) || 0;
    const { rows } = await query(
      `SELECT id, title, excerpt, category, image_url, author, published, created_at, updated_at
       FROM articles ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    const total = await query(`SELECT COUNT(*) FROM articles`);
    res.json({ articles: rows, total: parseInt(total.rows[0].count) });
  } catch (e) { res.status(500).json({ error: 'Failed to load articles' }); }
});

// POST /api/admin/articles
router.post('/articles', async (req, res) => {
  try {
    const { title, excerpt, body, category, image_url, author, published } = req.body;
    if (!title || !category) return res.status(400).json({ error: 'Title and category required' });
    const { rows } = await query(
      `INSERT INTO articles (title, excerpt, body, category, image_url, author, published)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [title, excerpt||'', body||'', category, image_url||'', author||'Herd Hub Staff', published !== false]
    );
    res.status(201).json(rows[0]);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Failed to create article' }); }
});

// PUT /api/admin/articles/:id
router.put('/articles/:id', async (req, res) => {
  try {
    const { title, excerpt, body, category, image_url, author, published } = req.body;
    const { rows } = await query(
      `UPDATE articles SET title=$1, excerpt=$2, body=$3, category=$4,
       image_url=$5, author=$6, published=$7, updated_at=NOW()
       WHERE id=$8 RETURNING *`,
      [title, excerpt||'', body||'', category, image_url||'', author||'Herd Hub Staff', published !== false, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: 'Failed to update article' }); }
});

// POST /api/admin/articles/:id/toggle-publish
router.post('/articles/:id/toggle-publish', async (req, res) => {
  try {
    const { published } = req.body;
    const { rows } = await query(
      'UPDATE articles SET published=$1, updated_at=NOW() WHERE id=$2 RETURNING id, published',
      [published !== false, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// DELETE /api/admin/articles/:id
router.delete('/articles/:id', async (req, res) => {
  try {
    await query(`DELETE FROM articles WHERE id=$1`, [req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: 'Failed to delete article' }); }
});

// ── GET /api/admin/settings ───────────────────────────
router.get('/settings', async (req, res) => {
  try {
    const { rows } = await query('SELECT key, value FROM site_settings');
    const settings = {};
    rows.forEach(r => { settings[r.key] = r.value; });
    res.json(settings);
  } catch(e) { res.status(500).json({ error: 'Failed to load settings' }); }
});

// ── PUT /api/admin/settings ───────────────────────────
router.put('/settings', async (req, res) => {
  try {
    const allowed = ['stat_members', 'stat_sales', 'stat_since'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        await query(
          `INSERT INTO site_settings (key, value, updated_at)
           VALUES ($1, $2, NOW())
           ON CONFLICT (key) DO UPDATE SET value=$2, updated_at=NOW()`,
          [key, String(req.body[key]).slice(0, 50)]
        );
      }
    }
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: 'Failed to save settings' }); }
});

// ── GET /api/admin/featured — all listings with feature status ─
router.get('/featured', async (req, res) => {
  try {
    const { search, status, featured } = req.query;
    const conds = [];
    const params = [];
    let p = 1;
    if (status) { conds.push('l.status=$' + p); params.push(status); p++; }
    if (featured === 'true') conds.push('l.is_featured=true');
    if (search) { conds.push('(l.title ILIKE $' + p + ' OR u.email ILIKE $' + p + ')'); params.push('%' + search + '%'); p++; }
    const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
    const { rows } = await query(`
      SELECT l.id, l.title, l.category, l.tier, l.is_featured, l.status,
             l.price, l.state, l.created_at, l.expires_at,
             u.name AS seller_name, u.email AS seller_email
      FROM listings l JOIN users u ON l.user_id=u.id
      ${where} ORDER BY l.is_featured DESC, l.created_at DESC LIMIT 200`, params);
    const { rows: countRows } = await query("SELECT COUNT(*) AS c FROM listings WHERE is_featured=true AND status='active' AND NOT is_sample");
    res.json({ listings: rows, featured_count: parseInt(countRows[0]?.c || 0) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/admin/listings/:id/feature ─────────────
router.post('/listings/:id/feature', async (req, res) => {
  try {
    const { is_featured, tier, category } = req.body;
    await query(
      'UPDATE listings SET is_featured=$1, tier=$2, category=COALESCE($3, category) WHERE id=$4',
      [is_featured !== false, tier || 'burger', category || null, parseInt(req.params.id)]
    );
    if (global.apiCache?.clearListingCache) global.apiCache.clearListingCache();
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/admin/listings/bulk-feature ────────────
router.post('/listings/bulk-feature', async (req, res) => {
  try {
    const { ids, is_featured, tier, category } = req.body;
    if (!ids?.length) return res.status(400).json({ error: 'No IDs' });
    await query(
      'UPDATE listings SET is_featured=$1, tier=$2, category=COALESCE($3, category) WHERE id=ANY($4)',
      [is_featured !== false, tier || 't_bone', category || null, ids]
    );
    if (global.apiCache?.clearListingCache) global.apiCache.clearListingCache();
    res.json({ ok: true, count: ids.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Catalog Mailing List ──────────────────────────────
router.get('/catalog-signups', async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM catalog_signups ORDER BY created_at DESC');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/catalog-signups/bulk-sent', async (req, res) => {
  try {
    const { ids, catalog_sent } = req.body;
    if (!ids?.length) return res.status(400).json({ error: 'No IDs' });
    await query('UPDATE catalog_signups SET catalog_sent=$1 WHERE id=ANY($2)', [catalog_sent, ids]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── GET /api/settings (public — for frontend stats bar) ─
// Mounted separately in server.js as /api/settings

// ── Beef Box Claims ───────────────────────────────────
router.get('/beef-box-claims', async (req, res) => {
  try {
    const { rows } = await query('SELECT b.*, u.email as user_email FROM beef_box_claims b LEFT JOIN users u ON b.user_id=u.id ORDER BY b.lister_number ASC');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/beef-box-claims/:id/fulfill', async (req, res) => {
  try {
    const { fulfilled, tracking_number } = req.body;
    await query('UPDATE beef_box_claims SET fulfilled=$1, fulfilled_at=CASE WHEN $1 THEN NOW() ELSE NULL END, tracking_number=$2 WHERE id=$3',
      [fulfilled !== false, tracking_number || null, req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Advertiser Inquiries ──────────────────────────────
router.get('/advertiser-inquiries', async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM advertiser_inquiries ORDER BY created_at DESC');
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/advertiser-inquiries/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['new', 'contacted', 'closed'].includes(status))
      return res.status(400).json({ error: 'Invalid status' });
    await query('UPDATE advertiser_inquiries SET status=$1 WHERE id=$2', [status, req.params.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
