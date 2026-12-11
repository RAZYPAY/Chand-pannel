import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import express from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { APK_STORAGE_DIR, db, LOGO_STORAGE_DIR, SCREENSHOT_STORAGE_DIR } from './db.ts';
import {
  generateSessionToken,
  hashSecret,
  hashToken,
  resolveSafePath,
  signDownloadToken,
  verifyDownloadToken,
  verifySecret,
} from './security.ts';

const LIFETIME_PRICE_INR = 199;
const LIFETIME_PRICE_PAISE = 19900; // ₹199.00
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getUpiConfig() {
  const upiId = process.env.UPI_ID?.trim() || 'razypy@ptyes';
  const payeeName = 'CHAND PANNEL';
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: LIFETIME_PRICE_INR.toFixed(2),
    cu: 'INR',
    tn: 'CHAND PANNEL Lifetime Access',
  });
  return {
    upiId,
    payeeName,
    amountInr: LIFETIME_PRICE_INR,
    upiUri: `upi://pay?${params.toString()}`,
  };
}

interface DbUserRow {
  id: number;
  name: string;
  mobile: string;
  password_hash: string;
  recovery_pin_hash: string;
  has_lifetime_access: number;
  membership_status: 'free' | 'lifetime';
  purchase_date: string | null;
  created_at: string;
}

interface DbAppRow {
  id: number;
  slug: string;
  name: string;
  category: string;
  short_description: string;
  full_description: string;
  version: string;
  size_label: string;
  logo_url: string;
  apk_filename: string | null;
  apk_original_name: string | null;
  apk_size_bytes: number;
  is_published: number;
  is_authorized: number;
  download_count: number;
  created_at: string;
  updated_at: string;
}

interface DbPaymentRow {
  id: number;
  user_id: number;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  razorpay_signature: string | null;
  utr_number: string | null;
  screenshot_filename: string | null;
  payer_contact: string | null;
  amount_paise: number;
  currency: string;
  status: 'pending' | 'success' | 'failed';
  gateway_mode: string;
  failure_reason: string | null;
  created_at: string;
  verified_at: string | null;
}

interface AuthedRequest extends Request {
  authUser?: DbUserRow;
  authTokenHash?: string;
}

function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  return digits;
}

function isValidIndianMobile(mobile: string): boolean {
  return /^[6-9]\d{9}$/.test(mobile);
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'app-panel'
  );
}

function formatBytesLabel(bytes: number): string {
  if (!bytes || bytes <= 0) return '12.0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}

function mapAppRow(row: DbAppRow) {
  const hasApk = Boolean(
    row.apk_filename &&
      resolveSafePath(APK_STORAGE_DIR, row.apk_filename) &&
      fs.existsSync(resolveSafePath(APK_STORAGE_DIR, row.apk_filename)!)
  );
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    shortDescription: row.short_description,
    fullDescription: row.full_description,
    version: row.version,
    sizeLabel: row.size_label,
    logoUrl: row.logo_url,
    hasApk,
    apkOriginalName: row.apk_original_name,
    isPublished: row.is_published === 1,
    isAuthorized: row.is_authorized === 1,
    downloadCount: row.download_count,
    updatedAt: row.updated_at,
  };
}

function mapUserProfile(user: DbUserRow) {
  const latestPayment = db
    .prepare(
      'SELECT status FROM payments WHERE user_id = ? ORDER BY id DESC LIMIT 1'
    )
    .get(user.id) as { status: 'pending' | 'success' | 'failed' } | undefined;

  return {
    id: user.id,
    name: user.name,
    mobile: user.mobile,
    hasLifetimeAccess: user.has_lifetime_access === 1,
    membershipStatus: user.membership_status,
    paymentStatus: latestPayment?.status ?? 'none',
    purchaseDate: user.purchase_date,
    createdAt: user.created_at,
  };
}

function createSession(subjectType: 'user' | 'admin', subjectId: number): string {
  const token = generateSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare(
    'INSERT INTO sessions (token_hash, subject_type, subject_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(tokenHash, subjectType, subjectId, expiresAt, new Date().toISOString());
  return token;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function requireUser(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      'SELECT subject_id, expires_at FROM sessions WHERE token_hash = ? AND subject_type = ?'
    )
    .get(tokenHash, 'user') as { subject_id: number; expires_at: number } | undefined;

  if (!session || session.expires_at < Date.now()) {
    if (session) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(session.subject_id) as DbUserRow | undefined;

  if (!user) {
    res.status(401).json({ error: 'Account not found.' });
    return;
  }

  req.authUser = user;
  req.authTokenHash = tokenHash;
  next();
}

function ensureOrderUser(req: AuthedRequest & { issuedToken?: string }, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (token) {
    const tokenHash = hashToken(token);
    const session = db
      .prepare(
        'SELECT subject_id, expires_at FROM sessions WHERE token_hash = ? AND subject_type = ?'
      )
      .get(tokenHash, 'user') as { subject_id: number; expires_at: number } | undefined;

    if (session && session.expires_at >= Date.now()) {
      const existingUser = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(session.subject_id) as DbUserRow | undefined;
      if (existingUser) {
        req.authUser = existingUser;
        req.authTokenHash = tokenHash;
        next();
        return;
      }
    }
  }

  // Provision an instant server-verified guest member session so checkout works without signup
  const now = new Date().toISOString();
  const guestCode = crypto.randomBytes(5).toString('hex');
  const randomSecret = hashSecret(crypto.randomBytes(16).toString('hex'));
  const info = db
    .prepare(
      `INSERT INTO users (name, mobile, password_hash, recovery_pin_hash, has_lifetime_access, membership_status, purchase_date, created_at)
       VALUES (?, ?, ?, ?, 0, 'free', NULL, ?)`
    )
    .run(`Member ${guestCode.slice(0, 4).toUpperCase()}`, `guest_${guestCode}`, randomSecret, randomSecret, now);

  const newUser = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as unknown as DbUserRow;

  req.authUser = newUser;
  req.issuedToken = createSession('user', newUser.id);
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      'SELECT subject_id, expires_at FROM sessions WHERE token_hash = ? AND subject_type = ?'
    )
    .get(tokenHash, 'admin') as { subject_id: number; expires_at: number } | undefined;

  if (!session || session.expires_at < Date.now()) {
    if (session) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
    return;
  }

  req.authTokenHash = tokenHash;
  next();
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

const uploadStorage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === 'logo') {
      cb(null, LOGO_STORAGE_DIR);
    } else if (file.fieldname === 'apk') {
      cb(null, APK_STORAGE_DIR);
    } else if (file.fieldname === 'screenshot') {
      cb(null, SCREENSHOT_STORAGE_DIR);
    } else {
      cb(new Error('Unsupported upload field'), '');
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const randomId = crypto.randomBytes(10).toString('hex');
    if (file.fieldname === 'logo') {
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
      cb(null, `logo_${Date.now()}_${randomId}${safeExt}`);
    } else if (file.fieldname === 'screenshot') {
      const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
      cb(null, `proof_${Date.now()}_${randomId}${safeExt}`);
    } else {
      cb(null, `panel_${Date.now()}_${randomId}.apk`);
    }
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB cap
    files: 2,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (file.fieldname === 'logo' || file.fieldname === 'screenshot') {
      const allowedImage =
        ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) &&
        file.mimetype.startsWith('image/');
      if (!allowedImage) {
        cb(new Error('Uploaded image must be a PNG, JPG, or WebP file.'));
        return;
      }
      cb(null, true);
      return;
    }
    if (file.fieldname === 'apk') {
      if (ext !== '.apk') {
        cb(new Error('Package upload must be an authorized .apk file.'));
        return;
      }
      cb(null, true);
      return;
    }
    cb(new Error('Invalid upload field.'));
  },
});

const CATEGORY_ENUM = z.enum([
  'Payment Panels',
  'Merchant Tools',
  'Payout & Utility',
  'Analytics',
]);

export function createApiRouter() {
  const router = express.Router();

  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down and try again.' },
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Try again in 15 minutes.' },
  });

  const paymentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many payment requests. Try again shortly.' },
  });

  router.use(generalLimiter);

  // Public: list published & authorized apps
  router.get('/apps', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : 'All';

    const rows = db
      .prepare(
        'SELECT * FROM apps WHERE is_published = 1 AND is_authorized = 1 ORDER BY id ASC'
      )
      .all() as unknown as DbAppRow[];

    const totalRow = db
      .prepare(
        'SELECT COUNT(*) AS count FROM apps WHERE is_published = 1 AND is_authorized = 1'
      )
      .get() as { count: number };

    const filtered = rows.filter((row) => {
      const matchesCat = category === 'All' || row.category === category;
      const matchesSearch =
        !search ||
        row.name.toLowerCase().includes(search) ||
        row.short_description.toLowerCase().includes(search) ||
        row.category.toLowerCase().includes(search);
      return matchesCat && matchesSearch;
    });

    res.json({
      apps: filtered.map(mapAppRow),
      totalApps: totalRow.count,
    });
  });

  // Public: serve uploaded or generated app logos safely
  router.get('/logos/:filename', (req, res) => {
    const safePath = resolveSafePath(LOGO_STORAGE_DIR, req.params.filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Logo not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(safePath);
  });

  // Auth: Register
  router.post('/auth/register', authLimiter, (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
      mobile: z.string().trim().min(10).max(16),
      password: z.string().min(6, 'Password must be at least 6 characters').max(128),
      recoveryPin: z
        .string()
        .trim()
        .regex(/^\d{4,6}$/, 'Recovery PIN must be 4 to 6 digits'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
      return;
    }

    const mobile = normalizeMobile(parsed.data.mobile);
    if (!isValidIndianMobile(mobile)) {
      res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE mobile = ?').get(mobile);
    if (existing) {
      res.status(409).json({ error: 'An account with this mobile number already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const passwordHash = hashSecret(parsed.data.password);
    const pinHash = hashSecret(parsed.data.recoveryPin);

    const info = db
      .prepare(
        `INSERT INTO users (name, mobile, password_hash, recovery_pin_hash, has_lifetime_access, membership_status, purchase_date, created_at)
         VALUES (?, ?, ?, ?, 0, 'free', NULL, ?)`
      )
      .run(parsed.data.name, mobile, passwordHash, pinHash, now);

    const newUser = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as unknown as DbUserRow;

    const token = createSession('user', newUser.id);
    res.status(201).json({
      token,
      user: mapUserProfile(newUser),
      downloadHistory: [],
    });
  });

  // Auth: Login
  router.post('/auth/login', authLimiter, (req, res) => {
    const schema = z.object({
      mobile: z.string().trim().min(10).max(16),
      password: z.string().min(1).max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Mobile number and password are required.' });
      return;
    }

    const mobile = normalizeMobile(parsed.data.mobile);
    const user = db
      .prepare('SELECT * FROM users WHERE mobile = ?')
      .get(mobile) as DbUserRow | undefined;

    if (!user || !verifySecret(parsed.data.password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid mobile number or password.' });
      return;
    }

    const token = createSession('user', user.id);
    const downloads = db
      .prepare(
        'SELECT id, user_id AS userId, app_id AS appId, app_name AS appName, downloaded_at AS downloadedAt FROM download_history WHERE user_id = ? ORDER BY id DESC LIMIT 50'
      )
      .all(user.id);

    res.json({
      token,
      user: mapUserProfile(user),
      downloadHistory: downloads,
    });
  });

  // Auth: Forgot Password (verified via user's Recovery PIN)
  router.post('/auth/forgot-password', authLimiter, (req, res) => {
    const schema = z.object({
      mobile: z.string().trim().min(10).max(16),
      recoveryPin: z.string().trim().regex(/^\d{4,6}$/, 'Recovery PIN must be 4 to 6 digits'),
      newPassword: z.string().min(6, 'New password must be at least 6 characters').max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset details.' });
      return;
    }

    const mobile = normalizeMobile(parsed.data.mobile);
    const user = db
      .prepare('SELECT * FROM users WHERE mobile = ?')
      .get(mobile) as DbUserRow | undefined;

    if (!user || !verifySecret(parsed.data.recoveryPin, user.recovery_pin_hash)) {
      res.status(401).json({ error: 'Invalid mobile number or recovery PIN.' });
      return;
    }

    const newHash = hashSecret(parsed.data.newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);
    db.prepare('DELETE FROM sessions WHERE subject_type = ? AND subject_id = ?').run('user', user.id);

    res.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
  });

  // Auth: Profile / Refresh Me
  router.get('/auth/me', requireUser, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const downloads = db
      .prepare(
        'SELECT id, user_id AS userId, app_id AS appId, app_name AS appName, downloaded_at AS downloadedAt FROM download_history WHERE user_id = ? ORDER BY id DESC LIMIT 50'
      )
      .all(user.id);

    res.json({
      user: mapUserProfile(user),
      downloadHistory: downloads,
    });
  });

  // Auth: Logout
  router.post('/auth/logout', requireUser, (req: AuthedRequest, res) => {
    if (req.authTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.authTokenHash);
    }
    res.json({ ok: true });
  });

  // UPI: Public Payment Configuration
  router.get('/upi/config', (_req, res) => {
    res.json(getUpiConfig());
  });

  // UPI: Submit Payment Screenshot and/or UTR for Admin Verification (keeps downloads locked until approved)
  router.post(
    '/upi/submit',
    paymentLimiter,
    ensureOrderUser,
    upload.single('screenshot'),
    (req: AuthedRequest & { issuedToken?: string }, res) => {
      const user = req.authUser!;
      const screenshotFile = req.file;

      const cleanupScreenshot = () => {
        if (screenshotFile?.path && fs.existsSync(screenshotFile.path)) {
          fs.unlinkSync(screenshotFile.path);
        }
      };

      if (screenshotFile && screenshotFile.size > 5 * 1024 * 1024) {
        cleanupScreenshot();
        res.status(400).json({ error: 'Screenshot must be 5 MB or smaller.' });
        return;
      }

      if (user.has_lifetime_access === 1) {
        cleanupScreenshot();
        res.status(400).json({ error: 'Lifetime access is already unlocked on this session.' });
        return;
      }

      const rawUtr =
        typeof req.body?.utrNumber === 'string'
          ? req.body.utrNumber.trim().toUpperCase()
          : '';
      const rawContact =
        typeof req.body?.payerContact === 'string'
          ? req.body.payerContact.trim().slice(0, 80)
          : '';

      if (!rawUtr && !screenshotFile) {
        cleanupScreenshot();
        res.status(400).json({
          error: 'Please enter a UTR / Transaction Reference Number or upload a payment screenshot.',
        });
        return;
      }

      if (rawUtr && !/^[A-Z0-9-]{8,40}$/.test(rawUtr)) {
        cleanupScreenshot();
        res.status(400).json({
          error: 'UTR / Transaction ID must be 8 to 40 letters or digits.',
        });
        return;
      }

      if (rawUtr) {
        const duplicate = db
          .prepare(
            `SELECT id, user_id, status FROM payments
             WHERE UPPER(utr_number) = ? AND status IN ('pending', 'success')
             LIMIT 1`
          )
          .get(rawUtr) as { id: number; user_id: number; status: string } | undefined;

        if (duplicate) {
          cleanupScreenshot();
          res.status(409).json({
            error:
              duplicate.status === 'success'
                ? 'This UTR has already been verified. Use "Check Status by UTR" to restore access.'
                : 'This UTR has already been submitted and is awaiting admin verification.',
          });
          return;
        }
      }

      const orderRef = `upi_${crypto.randomBytes(8).toString('hex')}`;
      const now = new Date().toISOString();

      const info = db
        .prepare(
          `INSERT INTO payments (
            user_id, razorpay_order_id, razorpay_payment_id, amount_paise, currency,
            status, gateway_mode, utr_number, screenshot_filename, payer_contact, created_at
          ) VALUES (?, ?, ?, ?, 'INR', 'pending', 'upi_manual', ?, ?, ?, ?)`
        )
        .run(
          user.id,
          orderRef,
          rawUtr || null,
          LIFETIME_PRICE_PAISE,
          rawUtr || null,
          screenshotFile ? screenshotFile.filename : null,
          rawContact || null,
          now
        );

      const created = db
        .prepare('SELECT * FROM payments WHERE id = ?')
        .get(Number(info.lastInsertRowid)) as unknown as DbPaymentRow;

      res.status(201).json({
        submitted: true,
        sessionToken: req.issuedToken,
        user: mapUserProfile(user),
        payment: {
          id: created.id,
          orderId: created.razorpay_order_id,
          utrNumber: created.utr_number,
          hasScreenshot: Boolean(created.screenshot_filename),
          status: created.status,
          createdAt: created.created_at,
        },
      });
    }
  );

  // UPI: Check Verification Status by UTR (restores unlocked session after admin approval)
  router.post('/upi/check-by-utr', authLimiter, (req, res) => {
    const schema = z.object({
      utrNumber: z
        .string()
        .trim()
        .min(8, 'Enter at least 8 characters of your UTR number')
        .max(40),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid UTR number.' });
      return;
    }

    const normalizedUtr = parsed.data.utrNumber.toUpperCase();
    const payment = db
      .prepare('SELECT * FROM payments WHERE UPPER(utr_number) = ? ORDER BY id DESC LIMIT 1')
      .get(normalizedUtr) as DbPaymentRow | undefined;

    if (!payment) {
      res.status(404).json({ error: 'No payment submission found for this UTR number.' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(payment.user_id) as DbUserRow | undefined;

    if (!user) {
      res.status(404).json({ error: 'Associated member record not found.' });
      return;
    }

    const sessionToken = createSession('user', user.id);
    const downloads = db
      .prepare(
        'SELECT id, user_id AS userId, app_id AS appId, app_name AS appName, downloaded_at AS downloadedAt FROM download_history WHERE user_id = ? ORDER BY id DESC LIMIT 50'
      )
      .all(user.id);

    res.json({
      status: payment.status,
      failureReason: payment.failure_reason,
      utrNumber: payment.utr_number,
      sessionToken,
      user: mapUserProfile(user),
      downloadHistory: downloads,
    });
  });

  // Protected APK: Request signed short-lived download URL
  router.post('/apps/:id/download-link', requireUser, (req: AuthedRequest, res) => {
    const appId = Number(req.params.id);
    if (!Number.isInteger(appId) || appId <= 0) {
      res.status(400).json({ error: 'Invalid app ID.' });
      return;
    }

    const user = req.authUser!;
    if (user.has_lifetime_access !== 1) {
      res.status(403).json({
        error: 'APK downloads are locked. Complete the ₹199 lifetime unlock payment first.',
      });
      return;
    }

    const app = db
      .prepare('SELECT * FROM apps WHERE id = ? AND is_published = 1 AND is_authorized = 1')
      .get(appId) as DbAppRow | undefined;

    if (!app || !app.apk_filename) {
      res.status(404).json({ error: 'Authorized APK package not available for this app.' });
      return;
    }

    const apkPath = resolveSafePath(APK_STORAGE_DIR, app.apk_filename);
    if (!apkPath || !fs.existsSync(apkPath)) {
      res.status(404).json({ error: 'APK file missing from private storage.' });
      return;
    }

    const token = signDownloadToken(user.id, app.id);
    res.json({
      downloadUrl: `/api/downloads/${token}`,
      filename: app.apk_original_name || `${app.slug}.apk`,
    });
  });

  // Protected APK: Stream verified APK download
  router.get('/downloads/:token', (req, res) => {
    const payload = verifyDownloadToken(req.params.token);
    if (!payload) {
      res.status(403).json({ error: 'Download link is invalid or expired. Please request a fresh download.' });
      return;
    }

    const user = db
      .prepare('SELECT id, has_lifetime_access FROM users WHERE id = ?')
      .get(payload.userId) as { id: number; has_lifetime_access: number } | undefined;

    if (!user || user.has_lifetime_access !== 1) {
      res.status(403).json({ error: 'Access denied. Active ₹199 lifetime membership required.' });
      return;
    }

    const app = db
      .prepare('SELECT * FROM apps WHERE id = ? AND is_published = 1 AND is_authorized = 1')
      .get(payload.appId) as DbAppRow | undefined;

    if (!app || !app.apk_filename) {
      res.status(404).json({ error: 'APK package not found.' });
      return;
    }

    const apkPath = resolveSafePath(APK_STORAGE_DIR, app.apk_filename);
    if (!apkPath || !fs.existsSync(apkPath)) {
      res.status(404).json({ error: 'APK package missing from storage.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO download_history (user_id, app_id, app_name, downloaded_at) VALUES (?, ?, ?, ?)'
    ).run(user.id, app.id, app.name, now);

    db.prepare('UPDATE apps SET download_count = download_count + 1 WHERE id = ?').run(app.id);

    const downloadFilename = (app.apk_original_name || `${app.slug}.apk`).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(apkPath, downloadFilename);
  });

  // Admin: Status (check if claimed or env configured)
  router.get('/admin/status', (_req, res) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const row = db
      .prepare('SELECT email FROM admin_credentials WHERE id = 1')
      .get() as { email: string } | undefined;

    res.json({
      claimed: envConfigured || Boolean(row),
      envConfigured,
      adminEmail: row?.email,
    });
  });

  // Admin: One-time first-run claim (only if ADMIN_PASSCODE is unset and no admin exists)
  router.post('/admin/setup', authLimiter, (req, res) => {
    if (process.env.ADMIN_PASSCODE?.trim()) {
      res.status(403).json({ error: 'Admin passcode is managed via environment configuration.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
    if (existing) {
      res.status(403).json({ error: 'Admin account has already been claimed.' });
      return;
    }

    const schema = z.object({
      email: z.string().trim().email('Enter a valid admin email').max(120),
      password: z.string().min(8, 'Admin password must be at least 8 characters').max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setup input.' });
      return;
    }

    const hash = hashSecret(parsed.data.password);
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO admin_credentials (id, email, password_hash, created_at) VALUES (1, ?, ?, ?)'
    ).run(parsed.data.email.toLowerCase(), hash, now);

    const token = createSession('admin', 1);
    res.status(201).json({ token, adminEmail: parsed.data.email.toLowerCase() });
  });

  // Admin: Login
  router.post('/admin/login', authLimiter, (req, res) => {
    const schema = z.object({
      email: z.string().trim().max(120).optional(),
      password: z.string().min(1).max(128),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!safeTimingEqualStrings(parsed.data.password, envPasscode)) {
        res.status(401).json({ error: 'Invalid admin credentials.' });
        return;
      }
      const token = createSession('admin', 1);
      res.json({ token, adminEmail: parsed.data.email || 'admin@chandpannel.local' });
      return;
    }

    const row = db
      .prepare('SELECT email, password_hash FROM admin_credentials WHERE id = 1')
      .get() as { email: string; password_hash: string } | undefined;

    if (!row) {
      res.status(400).json({ error: 'Admin account has not been claimed yet. Complete first-run setup.' });
      return;
    }

    if (
      parsed.data.email &&
      parsed.data.email.trim().toLowerCase() !== row.email.toLowerCase()
    ) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    if (!verifySecret(parsed.data.password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    const token = createSession('admin', 1);
    res.json({ token, adminEmail: row.email });
  });

  // Admin: Logout
  router.post('/admin/logout', requireAdmin, (req: AuthedRequest, res) => {
    if (req.authTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.authTokenHash);
    }
    res.json({ ok: true });
  });

  // Admin: Full Overview (apps, users, payments, downloads)
  router.get('/admin/overview', requireAdmin, (_req, res) => {
    const apps = db
      .prepare('SELECT * FROM apps ORDER BY id ASC')
      .all() as unknown as DbAppRow[];

    const users = db
      .prepare('SELECT * FROM users ORDER BY id DESC')
      .all() as unknown as DbUserRow[];

    const payments = db
      .prepare(
        `SELECT p.*, u.name AS user_name, u.mobile AS user_mobile
         FROM payments p
         LEFT JOIN users u ON u.id = p.user_id
         ORDER BY p.id DESC LIMIT 200`
      )
      .all() as unknown as (DbPaymentRow & { user_name?: string; user_mobile?: string })[];

    const recentDownloads = db
      .prepare(
        `SELECT d.id, d.user_id AS userId, d.app_id AS appId, d.app_name AS appName, d.downloaded_at AS downloadedAt, u.mobile AS userMobile
         FROM download_history d
         LEFT JOIN users u ON u.id = d.user_id
         ORDER BY d.id DESC LIMIT 100`
      )
      .all();

    const pendingPayments = payments.filter((p) => p.status === 'pending').length;
    const successfulPayments = payments.filter((p) => p.status === 'success').length;
    const failedPayments = payments.filter((p) => p.status === 'failed').length;
    const totalDownloads = apps.reduce((sum, a) => sum + a.download_count, 0);
    const totalRevenueInr = payments
      .filter((p) => p.status === 'success')
      .reduce((sum, p) => sum + Math.round(p.amount_paise / 100), 0);

    res.json({
      overview: {
        totalUsers: users.length,
        lifetimeUsers: users.filter((u) => u.has_lifetime_access === 1).length,
        totalApps: apps.length,
        publishedApps: apps.filter((a) => a.is_published === 1).length,
        totalDownloads,
        pendingPayments,
        successfulPayments,
        failedPayments,
        totalRevenueInr,
      },
      apps: apps.map(mapAppRow),
      users: users.map(mapUserProfile),
      payments: payments.map((p) => ({
        id: p.id,
        userId: p.user_id,
        userName: p.user_name || 'User',
        userMobile: p.user_mobile || '',
        razorpayOrderId: p.razorpay_order_id,
        razorpayPaymentId: p.razorpay_payment_id,
        utrNumber: p.utr_number ?? null,
        screenshotFilename: p.screenshot_filename ?? null,
        payerContact: p.payer_contact ?? null,
        amountPaise: p.amount_paise,
        currency: p.currency,
        status: p.status,
        gatewayMode: p.gateway_mode,
        failureReason: p.failure_reason,
        createdAt: p.created_at,
        verifiedAt: p.verified_at,
      })),
      recentDownloads,
    });
  });

  // Admin: View uploaded UPI payment screenshot securely
  router.get('/admin/screenshots/:filename', requireAdmin, (req, res) => {
    const safePath = resolveSafePath(SCREENSHOT_STORAGE_DIR, req.params.filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Payment screenshot not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(safePath);
  });

  // Admin: Approve UPI payment & unlock lifetime APK downloads for that member
  router.post('/admin/payments/:id/approve', requireAdmin, (req, res) => {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    const payment = db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(paymentId) as DbPaymentRow | undefined;

    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE payments SET status = 'success', failure_reason = NULL, verified_at = ? WHERE id = ?`
      ).run(now, payment.id);

      db.prepare(
        `UPDATE users SET has_lifetime_access = 1, membership_status = 'lifetime', purchase_date = COALESCE(purchase_date, ?) WHERE id = ?`
      ).run(now, payment.user_id);

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  // Admin: Reject UPI payment & keep APK downloads locked
  router.post('/admin/payments/:id/reject', requireAdmin, (req, res) => {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    const schema = z.object({
      reason: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid rejection reason.' });
      return;
    }

    const payment = db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(paymentId) as DbPaymentRow | undefined;

    if (!payment) {
      res.status(404).json({ error: 'Payment record not found.' });
      return;
    }

    const now = new Date().toISOString();
    const reason = parsed.data.reason || 'UTR / payment proof could not be verified by admin.';

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE payments SET status = 'failed', failure_reason = ?, verified_at = ? WHERE id = ?`
      ).run(reason, now, payment.id);

      const otherApproved = db
        .prepare(
          `SELECT id FROM payments WHERE user_id = ? AND status = 'success' AND id != ? LIMIT 1`
        )
        .get(payment.user_id, payment.id);

      if (!otherApproved) {
        db.prepare(
          `UPDATE users SET has_lifetime_access = 0, membership_status = 'free', purchase_date = NULL WHERE id = ?`
        ).run(payment.user_id);
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ ok: true });
  });

  // Admin: Create App (with optional Logo + APK upload)
  router.post(
    '/admin/apps',
    requireAdmin,
    upload.fields([
      { name: 'logo', maxCount: 1 },
      { name: 'apk', maxCount: 1 },
    ]),
    (req, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const logoFile = files?.logo?.[0];
      const apkFile = files?.apk?.[0];

      const cleanupUploaded = () => {
        if (logoFile?.path && fs.existsSync(logoFile.path)) fs.unlinkSync(logoFile.path);
        if (apkFile?.path && fs.existsSync(apkFile.path)) fs.unlinkSync(apkFile.path);
      };

      const schema = z.object({
        name: z.string().trim().min(2, 'App name is required').max(80),
        category: CATEGORY_ENUM,
        shortDescription: z.string().trim().min(5, 'Short description is required').max(220),
        fullDescription: z.string().trim().min(5, 'Full description is required').max(2000),
        version: z.string().trim().min(1).max(24).default('1.0.0'),
        isPublished: z.union([z.boolean(), z.string()]).optional(),
        isAuthorized: z.union([z.boolean(), z.string()]).optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploaded();
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid app fields.' });
        return;
      }

      const isAuthorized =
        parsed.data.isAuthorized === undefined
          ? true
          : parsed.data.isAuthorized === true || parsed.data.isAuthorized === 'true';

      if (!isAuthorized) {
        cleanupUploaded();
        res.status(400).json({
          error: 'Only authorized apps and APK files that the owner is authorized to distribute may be listed.',
        });
        return;
      }

      const isPublished =
        parsed.data.isPublished === undefined
          ? true
          : parsed.data.isPublished === true || parsed.data.isPublished === 'true';

      const baseSlug = slugify(parsed.data.name);
      const uniqueSlug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
      const logoUrl = logoFile
        ? `/api/logos/${logoFile.filename}`
        : '/api/logos/panel_four_default.svg';

      const now = new Date().toISOString();
      const info = db
        .prepare(
          `INSERT INTO apps (
            slug, name, category, short_description, full_description,
            version, size_label, logo_url, apk_filename, apk_original_name,
            apk_size_bytes, is_published, is_authorized, download_count, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
        )
        .run(
          uniqueSlug,
          parsed.data.name,
          parsed.data.category,
          parsed.data.shortDescription,
          parsed.data.fullDescription,
          parsed.data.version,
          apkFile ? formatBytesLabel(apkFile.size) : 'Pending APK',
          logoUrl,
          apkFile ? apkFile.filename : null,
          apkFile ? apkFile.originalname : null,
          apkFile ? apkFile.size : 0,
          isPublished ? 1 : 0,
          now,
          now
        );

      const created = db
        .prepare('SELECT * FROM apps WHERE id = ?')
        .get(Number(info.lastInsertRowid)) as unknown as DbAppRow;

      res.status(201).json({ app: mapAppRow(created) });
    }
  );

  // Admin: Update App (details, publish/unpublish, replace logo/apk)
  router.patch(
    '/admin/apps/:id',
    requireAdmin,
    upload.fields([
      { name: 'logo', maxCount: 1 },
      { name: 'apk', maxCount: 1 },
    ]),
    (req, res) => {
      const appId = Number(req.params.id);
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const logoFile = files?.logo?.[0];
      const apkFile = files?.apk?.[0];

      const cleanupUploaded = () => {
        if (logoFile?.path && fs.existsSync(logoFile.path)) fs.unlinkSync(logoFile.path);
        if (apkFile?.path && fs.existsSync(apkFile.path)) fs.unlinkSync(apkFile.path);
      };

      const existing = db
        .prepare('SELECT * FROM apps WHERE id = ?')
        .get(appId) as DbAppRow | undefined;

      if (!existing) {
        cleanupUploaded();
        res.status(404).json({ error: 'App not found.' });
        return;
      }

      const schema = z.object({
        name: z.string().trim().min(2).max(80).optional(),
        category: CATEGORY_ENUM.optional(),
        shortDescription: z.string().trim().min(5).max(220).optional(),
        fullDescription: z.string().trim().min(5).max(2000).optional(),
        version: z.string().trim().min(1).max(24).optional(),
        isPublished: z.union([z.boolean(), z.string()]).optional(),
        isAuthorized: z.union([z.boolean(), z.string()]).optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploaded();
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update fields.' });
        return;
      }

      const nextPublished =
        parsed.data.isPublished === undefined
          ? existing.is_published
          : parsed.data.isPublished === true || parsed.data.isPublished === 'true'
            ? 1
            : 0;

      const nextAuthorized =
        parsed.data.isAuthorized === undefined
          ? existing.is_authorized
          : parsed.data.isAuthorized === true || parsed.data.isAuthorized === 'true'
            ? 1
            : 0;

      let nextLogoUrl = existing.logo_url;
      if (logoFile) {
        nextLogoUrl = `/api/logos/${logoFile.filename}`;
        if (
          existing.logo_url.startsWith('/api/logos/') &&
          !existing.logo_url.endsWith('panel_four_default.svg')
        ) {
          const oldName = existing.logo_url.replace('/api/logos/', '');
          const oldPath = resolveSafePath(LOGO_STORAGE_DIR, oldName);
          if (oldPath && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
        }
      }

      let nextApkFilename = existing.apk_filename;
      let nextApkOriginalName = existing.apk_original_name;
      let nextApkSizeBytes = existing.apk_size_bytes;
      let nextSizeLabel = existing.size_label;

      if (apkFile) {
        if (existing.apk_filename) {
          const oldApkPath = resolveSafePath(APK_STORAGE_DIR, existing.apk_filename);
          if (oldApkPath && fs.existsSync(oldApkPath)) fs.unlinkSync(oldApkPath);
        }
        nextApkFilename = apkFile.filename;
        nextApkOriginalName = apkFile.originalname;
        nextApkSizeBytes = apkFile.size;
        nextSizeLabel = formatBytesLabel(apkFile.size);
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE apps SET
          name = ?, category = ?, short_description = ?, full_description = ?,
          version = ?, size_label = ?, logo_url = ?, apk_filename = ?,
          apk_original_name = ?, apk_size_bytes = ?, is_published = ?,
          is_authorized = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        parsed.data.name ?? existing.name,
        parsed.data.category ?? existing.category,
        parsed.data.shortDescription ?? existing.short_description,
        parsed.data.fullDescription ?? existing.full_description,
        parsed.data.version ?? existing.version,
        nextSizeLabel,
        nextLogoUrl,
        nextApkFilename,
        nextApkOriginalName,
        nextApkSizeBytes,
        nextPublished,
        nextAuthorized,
        now,
        appId
      );

      const updated = db.prepare('SELECT * FROM apps WHERE id = ?').get(appId) as unknown as DbAppRow;
      res.json({ app: mapAppRow(updated) });
    }
  );

  // Admin: Delete App
  router.delete('/admin/apps/:id', requireAdmin, (req, res) => {
    const appId = Number(req.params.id);
    const existing = db
      .prepare('SELECT * FROM apps WHERE id = ?')
      .get(appId) as DbAppRow | undefined;

    if (!existing) {
      res.status(404).json({ error: 'App not found.' });
      return;
    }

    if (existing.apk_filename) {
      const apkPath = resolveSafePath(APK_STORAGE_DIR, existing.apk_filename);
      if (apkPath && fs.existsSync(apkPath)) fs.unlinkSync(apkPath);
    }

    if (
      existing.logo_url.startsWith('/api/logos/') &&
      !existing.logo_url.endsWith('panel_four_default.svg')
    ) {
      const logoName = existing.logo_url.replace('/api/logos/', '');
      const logoPath = resolveSafePath(LOGO_STORAGE_DIR, logoName);
      if (logoPath && fs.existsSync(logoPath)) fs.unlinkSync(logoPath);
    }

    db.prepare('DELETE FROM apps WHERE id = ?').run(appId);
    res.json({ ok: true });
  });

  // Admin: Manage User Access
  router.patch('/admin/users/:id/access', requireAdmin, (req, res) => {
    const userId = Number(req.params.id);
    const schema = z.object({
      hasLifetimeAccess: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid access status payload.' });
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow | undefined;
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const granted = parsed.data.hasLifetimeAccess;
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE users SET has_lifetime_access = ?, membership_status = ?, purchase_date = ? WHERE id = ?'
    ).run(
      granted ? 1 : 0,
      granted ? 'lifetime' : 'free',
      granted ? user.purchase_date || now : null,
      userId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as DbUserRow;
    res.json({ user: mapUserProfile(updated) });
  });

  // Admin: Reset User Password
  router.post('/admin/users/:id/reset-password', requireAdmin, (req, res) => {
    const userId = Number(req.params.id);
    const schema = z.object({
      newPassword: z.string().min(6).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashSecret(parsed.data.newPassword),
      userId
    );
    db.prepare('DELETE FROM sessions WHERE subject_type = ? AND subject_id = ?').run('user', userId);
    res.json({ ok: true });
  });

  // Multer & validation error handler
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    if (err instanceof Error) {
      res.status(400).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Unexpected server error.' });
  });

  return router;
}
