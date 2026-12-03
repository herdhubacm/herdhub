const express  = require('express');
const bcrypt   = require('bcryptjs');
const jwt      = require('jsonwebtoken');
const { query } = require('../db/database');
const { authenticateToken, invalidateSessionCache } = require('../middleware/auth');
const { collectUserData, deleteUserAccount } = require('../services/accounts');

const router = express.Router();

function signToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
}

// Set secure httpOnly cookie — XSS-proof token storage
function setAuthCookie(res, token) {
  res.cookie('hh_auth', token, {
    httpOnly: true,           // JS cannot read this — blocks XSS token theft
    secure: process.env.NODE_ENV === 'production', // HTTPS only in prod
    sameSite: 'strict',       // CSRF protection
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  });
}

function clearAuthCookie(res) {
  res.clearCookie('hh_auth', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/' });
}

// US phone numbers only: 10 digits (a leading 1 is dropped), stored as (806) 555-1234.
// Returns '' for blank input and null for something that is not a phone number.
function normalizePhone(v) {
  if (v === undefined || v === null || String(v).trim() === '') return '';
  let d = String(v).replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d) || /^.{3}[01]/.test(d)) return null;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

// ── POST /api/auth/register ────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const { email, password, name, phone, state, city,
            terms_accepted, terms_accepted_at, newsletter_opt_in,
            website } = req.body;
    // Honeypot bot protection — hidden field should always be empty
    if (website) return res.status(400).json({ error: 'Registration failed.' });

    if (!name || !String(name).trim() || !email || !password)
      return res.status(400).json({ error: 'Enter your name, your email and a password.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim()))
      return res.status(400).json({ error: 'That email address does not look right. Check it and try again.' });
    if (password.length < 8)
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!terms_accepted)
      return res.status(400).json({ error: 'You must agree to the Terms of Service to create an account.' });

    const { rows: exists } = await query(
      'SELECT id FROM users WHERE email = $1', [email.toLowerCase().trim()]
    );
    if (exists.length) return res.status(409).json({ error: 'That email already has an account. Sign in instead.', code: 'EMAIL_TAKEN' });

    const hash = await bcrypt.hash(password, 12);
    const acceptedAt = terms_accepted_at ? new Date(terms_accepted_at) : new Date();
    // Email confirmation token: the raw token goes in the email, only its hash is stored
    const crypto      = require('crypto');
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyHash  = crypto.createHash('sha256').update(verifyToken).digest('hex');
    const { rows } = await query(
      `INSERT INTO users (email, password_hash, name, phone, state, city,
                          terms_accepted, terms_accepted_at, newsletter_opt_in,
                          email_verify_token_hash, email_verify_sent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
       RETURNING id, email, name, role, email_verified_at`,
      [email.toLowerCase().trim(), hash, String(name).trim(), normalizePhone(phone) || null, state || null, city || null,
       true, acceptedAt, newsletter_opt_in === true, verifyHash]
    );

    const user  = rows[0];
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: user.role, tv: (req.user && req.user.tv) || 0 });
    setAuthCookie(res, token);
    // One welcome email, carrying the confirm link (non-blocking)
    try {
      const { sendEmail, welcomeEmail } = require('../services/email');
      const verifyUrl = `https://theherdhub.com/api/auth/verify-email?token=${verifyToken}`;
      sendEmail({ to: user.email, ...welcomeEmail(user.name, verifyUrl) }).catch(() => {});
    } catch(e) {}
    res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// ── POST /api/auth/login ───────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ error: 'Enter your email and your password.' });

    const identifier = email.toLowerCase().trim();

    // Step 1 — Look up user
    const { rows } = await query(
      'SELECT id, email, name, role, password_hash, email_verified_at, is_banned, token_version, is_sample FROM users WHERE email = $1',
      [identifier]
    );
    const user = rows[0] || null;
    // Step 2 — Lockout check (applies to every account, admins included; non-fatal on error)
    try {
      const { rows: lockRows } = await query(
        'SELECT attempts, locked_until FROM login_attempts WHERE identifier=$1', [identifier]);
      const rec = lockRows[0];
      if (rec && rec.locked_until && new Date(rec.locked_until) > new Date()) {
        const mins = Math.ceil((new Date(rec.locked_until) - new Date()) / 60000);
        return res.status(429).json({ error: `Too many attempts. Try again in ${mins} minute${mins !== 1 ? 's' : ''}.` });
      }
    } catch (e) {
      console.warn('Rate limit check skipped (non-fatal):', e.message);
    }

    // Step 3 — Verify password
    // The sample-listings account can never sign in
    const valid = user && !user.is_sample ? await bcrypt.compare(password, user.password_hash) : false;

    if (!user || !valid) {
      // Step 4 — Record failed attempt (non-fatal). Escalating lockout:
      // 10 failures in a row = 15 minutes, 20 = 60 minutes. The streak
      // restarts after an hour of quiet so old typos don't count forever.
      try {
        await query(`
          INSERT INTO login_attempts (identifier, attempts, last_attempt, locked_until)
          VALUES ($1, 1, NOW(), NULL)
          ON CONFLICT (identifier) DO UPDATE SET
            attempts = CASE
              WHEN login_attempts.last_attempt < NOW() - INTERVAL '1 hour' THEN 1
              ELSE login_attempts.attempts + 1 END,
            last_attempt = NOW(),
            locked_until = CASE
              WHEN login_attempts.last_attempt < NOW() - INTERVAL '1 hour' THEN NULL
              WHEN login_attempts.attempts + 1 >= 20 THEN NOW() + INTERVAL '60 minutes'
              WHEN login_attempts.attempts + 1 >= 10 THEN NOW() + INTERVAL '15 minutes'
              ELSE NULL END
        `, [identifier]);
      } catch (e) { console.warn('Failed to record attempt (non-fatal):', e.message); }
      // Same answer whether or not the email exists, so nobody can test which emails have accounts.
      return res.status(401).json({ error: "That email and password don't match. Check them and try again, or reset your password.", code: 'BAD_LOGIN' });
    }

    // Step 5 — Success: clear attempts and issue token
    try { await query('DELETE FROM login_attempts WHERE identifier=$1', [identifier]); }
    catch (e) { /* non-fatal */ }

    // Step 6 — Suspended accounts don't get a session, even with the right password
    if (user.is_banned) {
      return res.status(403).json({ error: 'This account has been suspended. Contact ad@theherdhub.com.' });
    }

    const payload = { id: user.id, email: user.email, name: user.name, role: user.role, tv: user.token_version || 0 };
    const token   = signToken(payload);
    setAuthCookie(res, token);
    res.json({ token, user: { id: user.id, email: user.email, name: user.name, role: user.role, email_verified_at: user.email_verified_at } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// ── GET /api/auth/me ───────────────────────────────────
router.get('/me', authenticateToken, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, email, name, phone, state, city, bio, avatar_url, photo_url, role,
              is_verified, created_at, operation_type, breeds, county,
              years_in_operation, head_count_range, preferred_contact,
              facebook_url, instagram_url, bqa_certified, website_url,
              shipping_street, shipping_city, shipping_zip, beef_box_claimed, lister_number,
              email_verified_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch profile' });
  }
});

// ── GET /api/auth/verify-email?token= ─────────────────
// The link in the welcome / reminder email. Lands the user back on the site:
// /?verified=1 on success, /?verified=0 if the link is bad, used or older than 24h.
router.get('/verify-email', async (req, res) => {
  const token = String(req.query.token || '');
  const back  = (ok) => res.redirect(302, ok ? '/?verified=1' : '/?verified=0');
  if (!/^[a-f0-9]{64}$/.test(token)) return back(false);
  try {
    const hash = require('crypto').createHash('sha256').update(token).digest('hex');
    const { rows } = await query(
      `UPDATE users
          SET email_verified_at = NOW(), email_verify_token_hash = NULL
        WHERE email_verify_token_hash = $1
          AND email_verified_at IS NULL
          AND email_verify_sent_at > NOW() - INTERVAL '24 hours'
        RETURNING id`,
      [hash]
    );
    return back(rows.length > 0);
  } catch (err) {
    console.error('verify-email error:', err);
    return back(false);
  }
});

// ── POST /api/auth/resend-verification ────────────────
// Signed-in only. One link every two minutes. Unlike forgot-password, this
// checks the mailer's answer and tells the user if the send failed.
router.post('/resend-verification', authenticateToken, async (req, res) => {
  try {
    const { rows } = await query(
      'SELECT id, email, name, email_verified_at, email_verify_sent_at FROM users WHERE id = $1',
      [req.user.id]
    );
    const user = rows[0];
    if (!user) return res.status(404).json({ error: 'Account not found' });
    if (user.email_verified_at) return res.json({ ok: true, already: true, message: 'Your email is already confirmed.' });
    if (user.email_verify_sent_at && (Date.now() - new Date(user.email_verify_sent_at).getTime()) < 2 * 60 * 1000) {
      return res.status(429).json({ error: 'A link was just sent. Give it two minutes, then try again.' });
    }
    const crypto      = require('crypto');
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyHash  = crypto.createHash('sha256').update(verifyToken).digest('hex');
    await query('UPDATE users SET email_verify_token_hash = $1, email_verify_sent_at = NOW() WHERE id = $2', [verifyHash, user.id]);
    const { sendEmail, verifyEmailReminder } = require('../services/email');
    const verifyUrl = `https://theherdhub.com/api/auth/verify-email?token=${verifyToken}`;
    const sent = await sendEmail({ to: user.email, ...verifyEmailReminder(user.name, verifyUrl) });
    if (!sent.ok) return res.status(502).json({ error: 'We could not send the email just now. Try again in a minute.' });
    res.json({ ok: true, message: `Sent. Check ${user.email} for the link.` });
  } catch (err) {
    console.error('resend-verification error:', err);
    res.status(500).json({ error: 'Could not send the link' });
  }
});

// ── PUT /api/auth/me ───────────────────────────────────
router.put('/me', authenticateToken, async (req, res) => {
  try {
    const { name, phone, state, city, bio } = req.body;
    if (!name || name.trim().length < 2)
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    const { rows } = await query(
      `UPDATE users
       SET name=$1, phone=$2, state=$3, city=$4, bio=$5, updated_at=NOW()
       WHERE id=$6
       RETURNING id, email, name, phone, state, city, bio, role, avatar_url, created_at`,
      [name.trim(), phone || null, state || null, city || null, bio || null, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    const user = rows[0];
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: user.role, tv: (req.user && req.user.tv) || 0 });
    setAuthCookie(res, token);
    res.json({ user, token });
  } catch (err) {
    console.error('PUT /api/auth/me error:', err.message);
    res.status(500).json({ error: 'Could not save your changes. Please try again.' });
  }
});

// ── PUT /api/auth/me/phone ─────────────────────────────
// Sets only the phone. The listing form uses it when a seller picks call or text.
router.put('/me/phone', authenticateToken, async (req, res) => {
  try {
    const phone = normalizePhone(req.body && req.body.phone);
    if (!phone) return res.status(400).json({ error: 'Enter a 10-digit phone number, like (806) 555-1234.' });
    const { rows } = await query('UPDATE users SET phone=$1, updated_at=NOW() WHERE id=$2 RETURNING phone', [phone, req.user.id]);
    if (!rows.length) return res.status(404).json({ error: 'Account not found' });
    res.json({ phone: rows[0].phone });
  } catch (err) {
    console.error('PUT /api/auth/me/phone error:', err.message);
    res.status(500).json({ error: 'Could not save your phone number. Please try again.' });
  }
});

// PUT /api/auth/profile — full profile save with new fields
router.put('/profile', authenticateToken, async (req, res) => {
  try {
    const { name, phone, state, city, bio, website_url,
            operation_type, breeds, county, years_in_operation,
            head_count_range, preferred_contact, facebook_url,
            instagram_url, bqa_certified } = req.body;
    if (!name || name.trim().length < 2)
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    const { rows } = await query(
      `UPDATE users SET name=$1, phone=$2, state=$3, city=$4, bio=$5, website_url=$6,
       operation_type=$7, breeds=$8, county=$9, years_in_operation=$10,
       head_count_range=$11, preferred_contact=$12, facebook_url=$13,
       instagram_url=$14, bqa_certified=$15, shipping_street=$16,
       shipping_city=$17, shipping_zip=$18, updated_at=NOW()
       WHERE id=$19
       RETURNING id, email, name, phone, state, city, bio, website_url, role,
                 avatar_url, photo_url, created_at, is_verified,
                 operation_type, breeds, county, years_in_operation,
                 head_count_range, preferred_contact, facebook_url,
                 instagram_url, bqa_certified, shipping_street,
                 shipping_city, shipping_zip`,
      [name.trim(), phone||null, state||null, city||null, bio||null, website_url||null,
       operation_type||null, breeds||null, county||null, years_in_operation||null,
       head_count_range||null, preferred_contact||null, facebook_url||null,
       instagram_url||null, bqa_certified===true,
       req.body.shipping_street||null, req.body.shipping_city||null, req.body.shipping_zip||null,
       req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    const user = rows[0];
    const token = signToken({ id: user.id, email: user.email, name: user.name, role: user.role, tv: (req.user && req.user.tv) || 0 });
    setAuthCookie(res, token);
    res.json({ success: true, user, token });
  } catch (err) {
    console.error('PUT /api/auth/profile error:', err.message);
    res.status(500).json({ error: 'Could not save your changes. Please try again.' });
  }
});

// ── POST /api/auth/change-password ────────────────────
// ── Beef Box Claim ────────────────────────────────────
router.post('/beef-box-claim', authenticateToken, async (req, res) => {
  try {
    const { rows: user } = await query('SELECT lister_number, beef_box_claimed FROM users WHERE id=$1', [req.user.id]);
    if (!user[0]) return res.status(404).json({ error: 'User not found' });
    if (user[0].beef_box_claimed) return res.status(400).json({ error: 'Already claimed' });
    if (!user[0].lister_number || user[0].lister_number > 1000) return res.status(400).json({ error: 'Not eligible' });
    const { name, phone, street, city, state, zip, listing_id } = req.body;
    if (!name || !street || !city || !state || !zip) return res.status(400).json({ error: 'All address fields required' });
    await query('INSERT INTO beef_box_claims (user_id,name,email,phone,street,city,state,zip,listing_id,lister_number) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [req.user.id, name, req.user.email, phone, street, city, state, zip, listing_id||null, user[0].lister_number]);
    await query('UPDATE users SET beef_box_claimed=true, shipping_street=$1, shipping_city=$2, shipping_zip=$3 WHERE id=$4',
      [street, city, zip, req.user.id]);
    res.json({ success: true });
  } catch(e) { console.error('Beef box claim error:', e); res.status(500).json({ error: 'Could not submit the claim. Please try again.' }); }
});

router.post('/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword)
      return res.status(400).json({ error: 'Both passwords required' });
    if (newPassword.length < 8)
      return res.status(400).json({ error: 'New password must be at least 8 characters' });

    const { rows } = await query(
      'SELECT password_hash FROM users WHERE id = $1', [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) return res.status(401).json({ error: 'Current password incorrect' });

    const hash = await bcrypt.hash(newPassword, 12);
    // New password ends every other session; this device gets a fresh token
    const { rows: upd } = await query(
      `UPDATE users SET password_hash=$1, token_version = token_version + 1
        WHERE id=$2 RETURNING id, email, name, role, token_version`,
      [hash, req.user.id]
    );
    invalidateSessionCache(req.user.id);
    const u = upd[0];
    const token = signToken({ id: u.id, email: u.email, name: u.name, role: u.role, tv: u.token_version });
    setAuthCookie(res, token);
    res.json({ message: 'Password changed successfully', token });
  } catch (err) {
    res.status(500).json({ error: 'Password change failed' });
  }
});

// ── GET /api/auth/saved-listings ──────────────────────
router.get('/saved-listings', authenticateToken, async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.id, l.title, l.category, l.price, l.price_type, l.state, l.city,
              l.is_featured, l.created_at,
              (SELECT url FROM listing_photos WHERE listing_id=l.id ORDER BY sort_order LIMIT 1) as thumb
       FROM saved_listings s
       JOIN listings l ON l.id = s.listing_id
       WHERE s.user_id = $1
       ORDER BY s.saved_at DESC`,
      [req.user.id]
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch saved listings' });
  }
});

module.exports = router;
module.exports.normalizePhone = normalizePhone;

// ── POST /api/auth/forgot-password ────────────────────
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    const { rows } = await query(
      'SELECT id, name, email FROM users WHERE email=$1 AND NOT is_sample', [email.toLowerCase()]
    );
    // Always return success — don't reveal if email exists
    if (!rows.length) return res.json({ message: 'If that email is registered you will receive a reset link shortly.' });

    const user  = rows[0];
    const token = require('crypto').randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + 3600000); // 1 hour

    await query(
      `INSERT INTO password_reset_tokens (user_id, token, expires_at)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [user.id, token, expires]
    );

    const resetUrl = `https://theherdhub.com?reset=${token}`;
    const { sendEmail, passwordResetEmail } = require('../services/email');
    const tmpl = passwordResetEmail(user.name, resetUrl);
    await sendEmail({ to: user.email, ...tmpl });

    res.json({ message: 'If that email is registered you will receive a reset link shortly.' });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Failed to process request' });
  }
});

// ── POST /api/auth/reset-password ─────────────────────
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) return res.status(400).json({ error: 'Token and new password required' });
    if (newPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const { rows } = await query(
      `SELECT t.user_id, u.name, u.email FROM password_reset_tokens t
       JOIN users u ON u.id = t.user_id
       WHERE t.token=$1 AND t.expires_at > NOW() AND t.used=FALSE`,
      [token]
    );
    if (!rows.length) return res.status(400).json({ error: 'Invalid or expired reset link. Please request a new one.' });

    const { user_id } = rows[0];
    const hash = await require('bcryptjs').hash(newPassword, 12);

    await Promise.all([
      query('UPDATE users SET password_hash=$1, token_version = token_version + 1 WHERE id=$2', [hash, user_id]),
      query('UPDATE password_reset_tokens SET used=TRUE WHERE token=$1', [token]),
    ]);
    invalidateSessionCache(user_id); // every existing session ends (H6)

    res.json({ message: 'Password reset successfully. You can now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// ── POST /api/auth/newsletter ──────────────────────────
// Saves email to DB + sends welcome email via Resend (already configured)
router.post('/newsletter', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email || !email.includes('@'))
      return res.status(400).json({ error: 'Valid email required' });

    const emailLower = email.toLowerCase();

    // Check if already subscribed in users table
    const { rows: existing } = await query(
      'SELECT id, newsletter_opt_in FROM users WHERE email=$1',
      [emailLower]
    );

    if (existing.length) {
      if (existing[0].newsletter_opt_in) {
        return res.json({ ok: true, message: "You're already subscribed!" });
      }
      await query(
        'UPDATE users SET newsletter_opt_in=TRUE WHERE email=$1',
        [emailLower]
      );
    }
    // If not a registered user, still send welcome email
    // and store in beefbox_waitlist as a newsletter-only signup
    else {
      try {
        await query(
          `INSERT INTO beefbox_waitlist (name, email, type)
           VALUES ($1, $2, 'newsletter')
           ON CONFLICT (email) DO NOTHING`,
          [emailLower.split('@')[0], emailLower]
        );
      } catch(e) { /* ignore duplicate */ }
    }

    // Send welcome newsletter email via Resend (already configured)
    try {
      const { sendEmail } = require('../services/email');
      await sendEmail({
        to: emailLower,
        subject: 'Welcome to the Herd Hub Newsletter!',
        html: `<!DOCTYPE html><html><head><meta charset="UTF-8"></head>
          <body style="font-family:Georgia,serif;background:#f5efe0;margin:0;padding:20px">
          <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:6px;overflow:hidden">
            <div style="background:#2c1a0e;padding:24px 32px;text-align:center">
              <h1 style="font-family:Georgia,serif;color:#f5efe0;font-size:24px;margin:0">Herd <span style="color:#C4A060">Hub</span> Newsletter</h1>
            </div>
            <div style="padding:32px">
              <p style="color:#333;line-height:1.7">You're on the list!</p>
              <p style="color:#333;line-height:1.7">Every month you'll get cattle market prices, featured listings, ranch news, and exclusive deals — straight to your inbox.</p>
              <div style="text-align:center;margin:24px 0">
                <a href="https://theherdhub.com" style="display:inline-block;background:#8b3214;color:#fff;padding:12px 28px;border-radius:4px;text-decoration:none;font-family:Arial,sans-serif;font-size:14px;font-weight:700">Browse Latest Listings &rarr;</a>
              </div>
            </div>
            <div style="background:#f9f4ec;padding:16px 32px;text-align:center;font-size:12px;color:#888">
              Herd Hub &middot; American Cattle Marketplace &middot; <a href="https://theherdhub.com" style="color:#8b3214">theherdhub.com</a>
            </div>
          </div></body></html>`,
        text: `Welcome to the Herd Hub Newsletter! Visit https://theherdhub.com for the latest listings.`,
      }).catch(() => {});
    } catch(e) {}

    res.json({ ok: true, message: "You're subscribed! Check your inbox for a welcome email." });
  } catch(e) {
    console.error('Newsletter error:', e);
    res.status(500).json({ error: 'Subscription failed' });
  }
});

// ── POST /api/auth/contact ─────────────────────────────
// Support contact form — emails ad@theherdhub.com
router.post('/contact', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body;
    if (!name || !email || !subject || !message)
      return res.status(400).json({ error: 'All fields are required' });
    if (!email.includes('@'))
      return res.status(400).json({ error: 'Valid email required' });

    const { sendEmail } = require('../services/email');
    const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    await sendEmail({
      to: process.env.SUPPORT_EMAIL || 'ad@theherdhub.com',
      subject: `[Support] ${subject.slice(0,100)} — from ${name.slice(0,50)}`,
      html: `
        <div style="font-family:Arial,sans-serif;max-width:600px">
          <h2 style="color:#2c1a0e">Support Request</h2>
          <table style="border-collapse:collapse;width:100%">
            <tr><td style="padding:8px;border:1px solid #ddd;font-weight:700;width:120px">Name</td><td style="padding:8px;border:1px solid #ddd">${esc(name)}</td></tr>
            <tr><td style="padding:8px;border:1px solid #ddd;font-weight:700">Email</td><td style="padding:8px;border:1px solid #ddd">${esc(email)}</td></tr>
            <tr><td style="padding:8px;border:1px solid #ddd;font-weight:700">Subject</td><td style="padding:8px;border:1px solid #ddd">${esc(subject)}</td></tr>
            <tr><td style="padding:8px;border:1px solid #ddd;font-weight:700;vertical-align:top">Message</td><td style="padding:8px;border:1px solid #ddd;white-space:pre-wrap">${esc(message)}</td></tr>
          </table>
        </div>`,
      text: `Support request from ${name} (${email})\nSubject: ${subject}\n\n${message}`,
    });

    // Auto-reply to sender
    await sendEmail({
      to: email,
      subject: 'We received your message — Herd Hub Support',
      html: `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto">
        <div style="background:#2c1a0e;padding:20px;text-align:center">
          <h1 style="color:#f5efe0;margin:0;font-size:22px">Herd <span style="color:#C4A060">Hub</span></h1>
        </div>
        <div style="padding:28px;background:#fff">
          <p style="color:#333;line-height:1.7">Hey ${name},</p>
          <p style="color:#333;line-height:1.7">Thanks for reaching out! We received your message about <strong>"${subject}"</strong> and will get back to you within 24 hours.</p>
          <p style="color:#888;font-size:13px">If this is urgent, you can also reach us directly at <a href="mailto:ad@theherdhub.com" style="color:#8b3214">ad@theherdhub.com</a>.</p>
        </div>
      </div>`,
      text: `Hi ${name}, we received your message and will respond within 24 hours. — Herd Hub Support`,
    }).catch(() => {});

    res.json({ ok: true });
  } catch(e) {
    console.error('Contact form error:', e);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

// ── GET /api/auth/refresh ──────────────────────────────
// Called on page load — reads httpOnly cookie, returns token to memory
// Re-reads the account from the database (H6): a banned account or a token
// from before a password change is cleared instead of being renewed.
router.get('/refresh', async (req, res) => {
  const token = req.cookies?.hh_auth;
  if (!token) return res.status(401).json({ error: 'No session' });
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const { rows } = await query(
      'SELECT id, email, name, role, is_banned, token_version, email_verified_at FROM users WHERE id = $1',
      [payload.id]
    );
    const u = rows[0];
    if (!u || u.is_banned || (payload.tv || 0) !== (u.token_version || 0)) {
      clearAuthCookie(res);
      return res.status(401).json({ error: 'Session ended' });
    }
    const fresh = { id: u.id, email: u.email, name: u.name, role: u.role, tv: u.token_version || 0 };
    const newToken = signToken(fresh);
    setAuthCookie(res, newToken);
    res.json({ token: newToken, user: { id: u.id, email: u.email, name: u.name, role: u.role, email_verified_at: u.email_verified_at } });
  } catch(e) {
    clearAuthCookie(res);
    res.status(401).json({ error: 'Session expired' });
  }
});

// ── POST /api/auth/logout ──────────────────────────────
router.post('/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

// ── POST /api/auth/logout-all ──────────────────────────
// Ends this account's sessions on every device (H6).
router.post('/logout-all', authenticateToken, async (req, res) => {
  try {
    await query('UPDATE users SET token_version = token_version + 1 WHERE id = $1', [req.user.id]);
    invalidateSessionCache(req.user.id);
    clearAuthCookie(res);
    res.json({ ok: true });
  } catch (err) {
    console.error('logout-all error:', err);
    res.status(500).json({ error: 'Could not sign out everywhere' });
  }
});

// ── GET /api/auth/me/export ────────────────────────────
// Everything we hold on the signed-in account, as a JSON download (C2).
router.get('/me/export', authenticateToken, async (req, res) => {
  try {
    const data = await collectUserData(req.user.id);
    if (!data) return res.status(404).json({ error: 'Account not found' });
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="herdhub-data-${req.user.id}-${stamp}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(JSON.stringify(data, null, 2)); // readable in any text editor
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ error: 'Could not build your data file. Please try again.' });
  }
});

// ── DELETE /api/auth/me ────────────────────────────────
// A producer deletes their own account. Needs the current password. Admins
// use the admin panel (after changing the role) so nobody deletes the only
// admin by accident.
router.delete('/me', authenticateToken, async (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'Enter your password to confirm.' });
    const { rows } = await query('SELECT password_hash, role FROM users WHERE id=$1', [req.user.id]);
    if (!rows.length) return res.status(404).json({ error: 'Account not found' });
    if (rows[0].role === 'admin') return res.status(403).json({ error: "Admin accounts can't be deleted from the account page." });
    const ok = await bcrypt.compare(password, rows[0].password_hash);
    if (!ok) return res.status(401).json({ error: 'That password is not correct.' });
    const result = await deleteUserAccount(req.user.id, { actorId: req.user.id, ip: req.ip || null, reason: 'self' });
    if (!result.ok) return res.status(result.status || 500).json({ error: result.error });
    invalidateSessionCache(req.user.id);
    clearAuthCookie(res);
    console.log(`🗑️  User ${req.user.id} deleted their own account (${result.listings} listings, ${result.photos} photo files)`);
    res.json({ deleted: true });
  } catch (err) {
    console.error('Self delete error:', err);
    res.status(500).json({ error: 'Could not delete your account. Please try again.' });
  }
});

// ── POST /api/auth/verify-request ─────────────────────
router.post('/verify-request', authenticateToken, async (req, res) => {
  try {
    // Check if already verified
    const { rows: urows } = await query('SELECT is_verified FROM users WHERE id=$1', [req.user.id]);
    if (urows[0]?.is_verified) return res.json({ message: 'Already verified' });

    // Check for pending request
    const { rows: existing } = await query(
      "SELECT id FROM verification_requests WHERE user_id=$1 AND status='pending'", [req.user.id]);
    if (existing.length) return res.status(400).json({ error: 'You already have a pending verification request' });

    const { full_name, business_name, phone, state, operation_type, head_count, reason } = req.body;
    if (!full_name || !phone || !state)
      return res.status(400).json({ error: 'Name, phone, and state are required' });

    await query(
      `INSERT INTO verification_requests (user_id, full_name, business_name, phone, state, operation_type, head_count, reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [req.user.id, (full_name||'').slice(0,150), (business_name||'').slice(0,150),
       (phone||'').slice(0,20), (state||'').slice(0,2), (operation_type||'').slice(0,100),
       (head_count||'').slice(0,50), (reason||'').slice(0,2000)]);

    const { sendEmail } = require('../services/email');
    const esc = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    sendEmail({
      to: process.env.SUPPORT_EMAIL || 'ad@theherdhub.com',
      subject: `New Verification Request — ${full_name}`,
      html: `<div style="font-family:sans-serif"><h2>New Verification Request</h2>
        <p><strong>${esc(full_name)}</strong> — ${esc(business_name||'No business name')}</p>
        <p>Phone: ${esc(phone)} | State: ${esc(state)} | Operation: ${esc(operation_type||'N/A')}</p>
        <p>Head count: ${esc(head_count||'N/A')}</p>
        <p>Reason: ${esc(reason||'N/A')}</p>
        <p><a href="https://theherdhub.com/admin.html">Review in Admin Panel</a></p></div>`,
    }).catch(() => {});

    res.json({ ok: true, message: 'Verification request submitted. You will be notified within 24-48 hours.' });
  } catch(e) {
    console.error('Verify request error:', e.message);
    res.status(500).json({ error: 'Failed to submit verification request' });
  }
});

// ── GET /api/auth/verify-status ──────────────────────
router.get('/verify-status', authenticateToken, async (req, res) => {
  try {
    const { rows: u } = await query('SELECT is_verified FROM users WHERE id=$1', [req.user.id]);
    const { rows: p } = await query(
      "SELECT id, status FROM verification_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1", [req.user.id]);
    res.json({ is_verified: u[0]?.is_verified || false, pending_request: p[0] || null });
  } catch { res.status(500).json({ error: 'Failed' }); }
});

// ── Admin: get verification requests ─────────────────
router.get('/admin/verification-requests', authenticateToken, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  try {
    const { rows } = await query(`
      SELECT vr.*, u.email, u.name AS account_name, u.is_verified
      FROM verification_requests vr JOIN users u ON vr.user_id=u.id
      WHERE vr.status='pending' ORDER BY vr.created_at DESC`);
    res.json(rows);
  } catch { res.status(500).json({ error: 'Server error' }); }
});

// ── Admin: approve verification ──────────────────────
router.post('/admin/verification-requests/:id/approve', authenticateToken, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  try {
    const { rows } = await query('SELECT * FROM verification_requests WHERE id=$1', [parseInt(req.params.id)]);
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    await query('UPDATE users SET is_verified=true WHERE id=$1', [rows[0].user_id]);
    await query("UPDATE verification_requests SET status='approved', reviewed_by=$1, reviewed_at=NOW() WHERE id=$2",
      [req.user.id, req.params.id]);
    // Email user
    const { sendEmail } = require('../services/email');
    const u = await query('SELECT email, name FROM users WHERE id=$1', [rows[0].user_id]);
    if (u.rows.length) sendEmail({
      to: u.rows[0].email,
      subject: 'You\'re Verified on Herd Hub!',
      html: `<div style="font-family:sans-serif;max-width:500px;margin:0 auto"><h2 style="color:#2E7D4F">Congratulations, ${u.rows[0].name}!</h2><p>Your Herd Hub seller verification has been approved. You can now post Lot Sales and reach buyers nationwide.</p><p><a href="https://theherdhub.com/digital-sales.html#post" style="background:#8B3214;color:white;padding:12px 24px;border-radius:4px;text-decoration:none;display:inline-block">Post Your First Lot Sale</a></p></div>`,
    }).catch(() => {});
    res.json({ message: 'User verified' });
  } catch(e) { res.status(500).json({ error: 'Server error' }); }
});

// ── Admin: deny verification ─────────────────────────
router.post('/admin/verification-requests/:id/deny', authenticateToken, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  try {
    await query("UPDATE verification_requests SET status='denied', admin_notes=$1, reviewed_by=$2, reviewed_at=NOW() WHERE id=$3",
      [(req.body.admin_notes||'').slice(0,1000), req.user.id, parseInt(req.params.id)]);
    res.json({ message: 'Request denied' });
  } catch { res.status(500).json({ error: 'Server error' }); }
});

// ── Admin: clear all login lockouts ──────────────────
router.delete('/admin/clear-lockouts', authenticateToken, async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  try {
    await query('DELETE FROM login_attempts');
    res.json({ message: 'All login lockouts cleared' });
  } catch { res.status(500).json({ error: 'Failed' }); }
});
