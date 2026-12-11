import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT_DIR = process.cwd();
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const STORAGE_DIR = path.join(ROOT_DIR, 'storage');
export const APK_STORAGE_DIR = path.join(STORAGE_DIR, 'apks');
export const LOGO_STORAGE_DIR = path.join(STORAGE_DIR, 'logos');
export const SCREENSHOT_STORAGE_DIR = path.join(STORAGE_DIR, 'screenshots');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(APK_STORAGE_DIR, { recursive: true });
fs.mkdirSync(LOGO_STORAGE_DIR, { recursive: true });
fs.mkdirSync(SCREENSHOT_STORAGE_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'allpannel.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    mobile TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    recovery_pin_hash TEXT NOT NULL,
    has_lifetime_access INTEGER NOT NULL DEFAULT 0,
    membership_status TEXT NOT NULL DEFAULT 'free',
    purchase_date TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_credentials (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS apps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    short_description TEXT NOT NULL,
    full_description TEXT NOT NULL,
    version TEXT NOT NULL DEFAULT '1.0.0',
    size_label TEXT NOT NULL DEFAULT '12.4 MB',
    logo_url TEXT NOT NULL,
    apk_filename TEXT,
    apk_original_name TEXT,
    apk_size_bytes INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    is_authorized INTEGER NOT NULL DEFAULT 1,
    download_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    razorpay_order_id TEXT NOT NULL UNIQUE,
    razorpay_payment_id TEXT,
    razorpay_signature TEXT,
    amount_paise INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'pending',
    gateway_mode TEXT NOT NULL DEFAULT 'razorpay_test_sandbox',
    failure_reason TEXT,
    created_at TEXT NOT NULL,
    verified_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS download_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    app_id INTEGER NOT NULL,
    app_name TEXT NOT NULL,
    downloaded_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (app_id) REFERENCES apps(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    subject_type TEXT NOT NULL,
    subject_id INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const paymentCols = db.prepare('PRAGMA table_info(payments)').all() as Array<{ name: string }>;
const colNames = new Set(paymentCols.map((c) => c.name));
if (!colNames.has('utr_number')) {
  db.exec('ALTER TABLE payments ADD COLUMN utr_number TEXT');
}
if (!colNames.has('screenshot_filename')) {
  db.exec('ALTER TABLE payments ADD COLUMN screenshot_filename TEXT');
}
if (!colNames.has('payer_contact')) {
  db.exec('ALTER TABLE payments ADD COLUMN payer_contact TEXT');
}

function createMinimalValidZipBuffer(manifestText: string): Buffer {
  const filename = Buffer.from('META-INF/ALL_PANNEL_BUILD.txt', 'utf8');
  const content = Buffer.from(manifestText, 'utf8');

  // Local file header (30 bytes + filename)
  const localHeader = Buffer.alloc(30 + filename.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0, 6);
  localHeader.writeUInt16LE(0, 8);
  localHeader.writeUInt16LE(0, 10);
  localHeader.writeUInt16LE(0, 12);
  localHeader.writeUInt32LE(0, 14); // CRC placeholder (store)
  localHeader.writeUInt32LE(content.length, 18);
  localHeader.writeUInt32LE(content.length, 22);
  localHeader.writeUInt16LE(filename.length, 26);
  localHeader.writeUInt16LE(0, 28);
  filename.copy(localHeader, 30);

  const centralOffset = localHeader.length + content.length;

  // Central directory file header (46 bytes + filename)
  const centralHeader = Buffer.alloc(46 + filename.length);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE(20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(0, 8);
  centralHeader.writeUInt16LE(0, 10);
  centralHeader.writeUInt16LE(0, 12);
  centralHeader.writeUInt16LE(0, 14);
  centralHeader.writeUInt32LE(0, 16);
  centralHeader.writeUInt32LE(content.length, 20);
  centralHeader.writeUInt32LE(content.length, 24);
  centralHeader.writeUInt16LE(filename.length, 28);
  centralHeader.writeUInt16LE(0, 30);
  centralHeader.writeUInt16LE(0, 32);
  centralHeader.writeUInt16LE(0, 34);
  centralHeader.writeUInt16LE(0, 36);
  centralHeader.writeUInt32LE(0, 38);
  centralHeader.writeUInt32LE(0, 42);
  filename.copy(centralHeader, 46);

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralHeader.length, 12);
  eocd.writeUInt32LE(centralOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localHeader, content, centralHeader, eocd]);
}

function ensureDefaultLogoSvg() {
  const svgPath = path.join(LOGO_STORAGE_DIR, 'panel_four_default.svg');
  if (!fs.existsSync(svgPath)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="256" y2="256" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#0B1338"/>
      <stop offset="100%" stop-color="#1E1448"/>
    </linearGradient>
    <linearGradient id="accent" x1="48" y1="48" x2="208" y2="208" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#60A5FA"/>
      <stop offset="100%" stop-color="#A855F7"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="48" fill="url(#bg)"/>
  <rect x="44" y="44" width="76" height="76" rx="20" stroke="url(#accent)" stroke-width="10"/>
  <rect x="136" y="44" width="76" height="76" rx="20" fill="url(#accent)" fill-opacity="0.22" stroke="url(#accent)" stroke-width="10"/>
  <rect x="44" y="136" width="76" height="76" rx="20" fill="url(#accent)" fill-opacity="0.22" stroke="url(#accent)" stroke-width="10"/>
  <rect x="136" y="136" width="76" height="76" rx="20" stroke="url(#accent)" stroke-width="10"/>
  <circle cx="174" cy="82" r="12" fill="#E0E7FF"/>
  <circle cx="82" cy="174" r="12" fill="#E0E7FF"/>
</svg>`;
    fs.writeFileSync(svgPath, svg, 'utf8');
  }
}

export function seedInitialApps() {
  ensureDefaultLogoSvg();

  const row = db.prepare('SELECT COUNT(*) AS count FROM apps').get() as { count: number };
  if (row.count > 0) return;

  const now = new Date().toISOString();
  const initialApps = [
    {
      slug: 'rush-pay',
      name: 'Rush Pay',
      category: 'Payment Panels',
      shortDescription: 'High-speed settlement panel with instant ledger tracking and QR routing.',
      fullDescription:
        'Rush Pay is an authorized merchant payment control panel built for rapid transaction monitoring, settlement reconciliation, and multi-terminal routing. Includes real-time collection logs, customizable payout schedules, and encrypted gateway diagnostics.',
      version: '3.2.1',
      sizeLabel: '18.4 MB',
      logoUrl: '/src/assets/images/logo_rush_pay_1796946216274.jpg',
      apkFilename: 'rush-pay-v3.2.1.apk',
      apkOriginalName: 'RushPay_Panel_v3.2.1_authorized.apk',
    },
    {
      slug: 'razy-pay',
      name: 'Razy Pay',
      category: 'Payment Panels',
      shortDescription: 'Dual-channel payment hub with automated webhook alerts and split payouts.',
      fullDescription:
        'Razy Pay provides streamlined collection management, automated vendor split payouts, and instant webhook verification tools. Designed for operators who need crisp daily summaries, refund controls, and lightweight mobile access.',
      version: '2.8.0',
      sizeLabel: '15.9 MB',
      logoUrl: '/src/assets/images/logo_razy_pay_1796946215668.jpg',
      apkFilename: 'razy-pay-v2.8.0.apk',
      apkOriginalName: 'RazyPay_Panel_v2.8.0_authorized.apk',
    },
    {
      slug: 'other-app-panel-1',
      name: 'Other App Panel 1',
      category: 'Merchant Tools',
      shortDescription: 'Modular merchant operations console for inventory, GST billing, and staff roles.',
      fullDescription:
        'Other App Panel 1 equips growing teams with an authorized mobile console for customer billing, GST-ready invoice exports, and role-based terminal permissions. Easily customizable by the platform administrator.',
      version: '2.1.4',
      sizeLabel: '14.2 MB',
      logoUrl: '/src/assets/images/logo_panel_alpha_1796946215883.jpg',
      apkFilename: 'other-app-panel-1-v2.1.4.apk',
      apkOriginalName: 'OtherAppPanel1_v2.1.4_authorized.apk',
    },
    {
      slug: 'other-app-panel-2',
      name: 'Other App Panel 2',
      category: 'Payout & Utility',
      shortDescription: 'Automated payout scheduler with bank account verification and batch queues.',
      fullDescription:
        'Other App Panel 2 streamlines recurring disbursements, beneficiary verification, and batch transfer logs from a single mobile-first workspace. Editable and replaceable directly from the ALL PANNEL admin dashboard.',
      version: '1.9.5',
      sizeLabel: '12.8 MB',
      logoUrl: '/src/assets/images/logo_panel_beta_1796946216323.jpg',
      apkFilename: 'other-app-panel-2-v1.9.5.apk',
      apkOriginalName: 'OtherAppPanel2_v1.9.5_authorized.apk',
    },
    {
      slug: 'other-app-panel-3',
      name: 'Other App Panel 3',
      category: 'Analytics',
      shortDescription: 'Real-time revenue telemetry, conversion funnels, and terminal uptime monitor.',
      fullDescription:
        'Other App Panel 3 brings unified reporting across active payment channels, highlighting settlement latency, daily volume trends, and terminal health metrics inside an intuitive mobile APK.',
      version: '2.4.0',
      sizeLabel: '16.1 MB',
      logoUrl: '/src/assets/images/logo_panel_gamma_1796946216533.jpg',
      apkFilename: 'other-app-panel-3-v2.4.0.apk',
      apkOriginalName: 'OtherAppPanel3_v2.4.0_authorized.apk',
    },
    {
      slug: 'other-app-panel-4',
      name: 'Other App Panel 4',
      category: 'Merchant Tools',
      shortDescription: 'Multi-store agent portal with shift closeouts and digital receipt sharing.',
      fullDescription:
        'Other App Panel 4 is an authorized agent companion panel supporting daily shift reconciliation, branch-level summaries, and instant customer receipt generation. Ready for custom branding and APK replacement in Admin.',
      version: '1.7.2',
      sizeLabel: '11.6 MB',
      logoUrl: '/api/logos/panel_four_default.svg',
      apkFilename: 'other-app-panel-4-v1.7.2.apk',
      apkOriginalName: 'OtherAppPanel4_v1.7.2_authorized.apk',
    },
  ];

  const insert = db.prepare(`
    INSERT INTO apps (
      slug, name, category, short_description, full_description,
      version, size_label, logo_url, apk_filename, apk_original_name,
      apk_size_bytes, is_published, is_authorized, download_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, ?, ?)
  `);

  for (const item of initialApps) {
    const apkPath = path.join(APK_STORAGE_DIR, item.apkFilename);
    const sampleBuf = createMinimalValidZipBuffer(
      `ALL PANNEL Authorized Package\nApp: ${item.name}\nVersion: ${item.version}\nStatus: Sample authorized placeholder build (replace with signed production APK in Admin Panel).\n`
    );
    if (!fs.existsSync(apkPath)) {
      fs.writeFileSync(apkPath, sampleBuf);
    }

    insert.run(
      item.slug,
      item.name,
      item.category,
      item.shortDescription,
      item.fullDescription,
      item.version,
      item.sizeLabel,
      item.logoUrl,
      item.apkFilename,
      item.apkOriginalName,
      sampleBuf.length,
      now,
      now
    );
  }
}

seedInitialApps();
