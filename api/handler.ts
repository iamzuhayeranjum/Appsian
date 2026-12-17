// Vercel Serverless Function for Appsian Resource & Download Page Manager (/api/* & /resources/:slug)
// Self-contained Node ESM handler with zero relative .ts imports, zero firebase-admin, and zero multer/express dependencies.

import crypto from 'crypto';
import fs from 'fs';
import { createRequire } from 'module';
import path from 'path';
import { del as blobDel, get as blobGet, list as blobList, put as blobPut } from '@vercel/blob';

interface FirebaseConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfig {
  try {
    const req = createRequire(import.meta.url);
    const cfg = req('../firebase-applet-config.json');
    if (cfg?.projectId && cfg?.apiKey) return cfg;
  } catch {
    // Fallback to fs read
  }
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'firebase-applet-config.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (parsed?.projectId && parsed?.apiKey) return parsed;
      }
    } catch {
      // Try next
    }
  }
  return {
    projectId: (process.env.FIREBASE_PROJECT_ID || 'scenic-theorem-483619-b3').trim(),
    apiKey: (process.env.FIREBASE_API_KEY || '').trim(),
    firestoreDatabaseId: (process.env.FIREBASE_DATABASE_ID || '(default)').trim(),
  };
}

const firebaseConfig = loadFirebaseConfig();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'zuhayer92@gmail.com').trim().toLowerCase();
const MAX_UPLOAD_MB = Math.max(1, Math.min(25, Number(process.env.MAX_UPLOAD_MB) || 4));
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const POLICY_VERSION = '2026-11';

const BLOB_FILES_META_PATH = 'appsian-private/files_meta.json';
const BLOB_FILES_PREFIX = 'appsian-private/files/';
const BLOB_LEADS_PATH = 'appsian-private/leads_store.json';
const BLOB_DEMOS_PATH = 'appsian-private/demos_store.json';

function hasVercelBlobConfig(): boolean {
  return Boolean(
    (process.env.BLOB_READ_WRITE_TOKEN || '').trim() ||
      (process.env.BLOB_STORE_ID || '').trim()
  );
}

function getVercelBlobMissingMessage(): string {
  return 'Vercel Blob storage is not configured yet. In Vercel Dashboard → Storage, create a Private Blob store (adds BLOB_READ_WRITE_TOKEN) and set SIGNED_URL_SECRET in Environment Variables, then redeploy.';
}

const RUNTIME_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = (process.env.SIGNED_URL_SECRET || '').trim();
  if (configured) return configured;
  const blobToken = (process.env.BLOB_READ_WRITE_TOKEN || '').trim();
  if (blobToken) {
    return crypto.createHmac('sha256', blobToken).update('appsian-signed-url-v1').digest('hex');
  }
  return RUNTIME_SECRET;
}

function deriveDemoEncryptionKey(): Buffer {
  const explicit = (process.env.DEMO_SECRET_ENCRYPTION_KEY || '').trim();
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update('appsian-demo-secrets-v1')
    .digest();
}

function encryptDemoSecretConfig(secretObj: Record<string, string>) {
  const key = deriveDemoEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(secretObj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm' as const,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptDemoSecretConfig(payload: {
  iv: string;
  tag: string;
  ciphertext: string;
}): Record<string, string> {
  const key = deriveDemoEncryptionKey();
  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext) as Record<string, string>;
}

// ---------- Firebase Auth ID Token Verification (Pure Node crypto, zero IAM/firebase-admin) ----------
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${res.status})`);
  }
  const json = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  cachedCerts = json;
  certsExpiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  email_verified: boolean;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));

  if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') {
    throw new Error('Invalid token algorithm or key id');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = decodeBase64Url(sigB64);
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 60) {
    throw new Error('Token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Token issued in the future');
  }
  if (payload.aud !== firebaseConfig.projectId) {
    throw new Error('Token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseConfig.projectId}`) {
    throw new Error('Token issuer mismatch');
  }
  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('Missing subject');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    email_verified: payload.email_verified === true,
  };
}

async function authenticateAdmin(req: any): Promise<{ ok: true; user: VerifiedFirebaseUser } | { ok: false; status: number; error: string }> {
  const authHeader = String(req.headers?.authorization || '');
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Unauthorized: missing token' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await verifyFirebaseIdToken(token);
    if (!decoded.email_verified || decoded.email.toLowerCase() !== ADMIN_EMAIL) {
      return { ok: false, status: 403, error: 'Forbidden: admin access required' };
    }
    return { ok: true, user: decoded };
  } catch {
    return { ok: false, status: 401, error: 'Unauthorized: invalid token' };
  }
}

// ---------- Request Helpers ----------
async function readRawBodyBuffer(req: any, maxBytes: number): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    return req.body;
  }
  if (typeof req.body === 'string') {
    const buf = Buffer.from(req.body, 'utf8');
    if (buf.length > maxBytes) throw new Error('PAYLOAD_TOO_LARGE');
    return buf;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: any, maxBytes = 65536): Promise<any> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const buf = await readRawBodyBuffer(req, maxBytes);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

function sendJson(res: any, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function sendText(res: any, status: number, text: string, contentType = 'text/plain; charset=utf-8') {
  res.statusCode = status;
  res.setHeader('Content-Type', contentType);
  res.end(text);
}

function getClientIp(req: any): string {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getRequestOrigin(req: any): string {
  const protoHeader = req.headers?.['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.trim()
      ? protoHeader.split(',')[0].trim()
      : 'https';
  const host = req.headers?.host || 'localhost:3000';
  return `${proto}://${host}`;
}

// ---------- Vercel Blob Storage Helpers ----------
interface PrivateFileRecord {
  fileId: string;
  fileName: string;
  safeExt: string;
  mimeType: string;
  fileSize: number;
  storedName: string;
  blobPathname?: string;
  blobUrl?: string;
  blobAccess?: 'private' | 'public';
  uploadedBy: string;
  createdAt: string;
}

interface SubmissionRecord {
  id: string;
  resourceId: string;
  resourceSlug: string;
  resourceTitle: string;
  submissionType?: 'resource' | 'standard_booking' | 'founding_pilot';
  bookingType?: 'standard' | 'founding_pilot';
  bookingSource?: string;
  tag?: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  trade?: string;
  website?: string;
  services?: string;
  monthlyCalls?: string;
  whenUnanswered?: string;
  handles?: string[];
  pageUrl?: string;
  referralCodeUsed?: string;
  referredByParticipantId?: string;
  referredBySubmissionId?: string;
  referredByBusiness?: string;
  referralId?: string;
  referralSource?: string;
  pilotEligibility?: 'eligible_1_month' | 'standard_pilot' | 'pending_review' | 'ineligible';
  referralAttributionNote?: string;
  agreedPrivacy: boolean;
  consentMarketing: boolean;
  consentTimestamp: string;
  policyVersion: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
  repeatCount: number;
  seen: boolean;
  createdAt: string;
  lastRequestedAt: string;
}

type ReferralStatus = 'pending' | 'approved' | 'onboarding' | 'active' | 'successful' | 'rejected';
type ParticipantStatus = 'approved' | 'onboarding' | 'active' | 'completed' | 'rejected';

interface PilotParticipantRecord {
  id: string;
  submissionId: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  trade: string;
  website?: string;
  status: ParticipantStatus;
  referralCode: string;
  referralCodeActive: boolean;
  portalToken: string;
  basePilotDays: number;
  pilotStartDate: string | null;
  basePilotEndDate: string | null;
  pilotEndDate: string | null;
  successfulReferralsCount: number;
  earnedExtensionMonths: number;
  earnedExtensionDays: number;
  isReferredParticipant: boolean;
  referredByParticipantId?: string;
  referredByCode?: string;
  approvedAt: string;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ReferralRecord {
  id: string;
  referralCode: string;
  referrerParticipantId: string;
  referrerSubmissionId: string;
  referrerBusinessName: string;
  referrerContactName: string;
  referrerEmail: string;
  referrerPhone: string;
  referredSubmissionId: string;
  referredParticipantId: string | null;
  referredBusinessName: string;
  referredContactName: string;
  referredEmail: string;
  referredPhone: string;
  referredTrade: string;
  referralSource: string;
  status: ReferralStatus;
  pilotEligibility: 'eligible_1_month' | 'pending_review' | 'ineligible';
  referredPilotStartDate: string | null;
  referredPilotEndDate: string | null;
  applicationDate: string;
  approvedAt: string | null;
  onboardingAt: string | null;
  pilotActivationDate: string | null;
  successfulReferralDate: string | null;
  rejectedAt: string | null;
  rejectionReason: string;
  rewardCredited: boolean;
  rewardTransactionId: string | null;
  additionalPilotMonthsGranted: number;
  additionalPilotDaysGranted: number;
  abuseFlags: string[];
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

interface RewardTransactionRecord {
  id: string;
  referralId: string;
  referrerParticipantId: string;
  referrerBusinessName: string;
  referredBusinessName: string;
  type: 'credit' | 'revoke';
  monthsDelta: number;
  daysDelta: number;
  previousEndDate: string | null;
  newEndDate: string | null;
  reason: string;
  performedBy: string;
  idempotencyKey: string;
  createdAt: string;
}

interface ReferralAuditRecord {
  id: string;
  action: string;
  referralId?: string;
  participantId?: string;
  actorEmail: string;
  summary: string;
  details?: Record<string, any>;
  createdAt: string;
}

interface ResourceEventRecord {
  id: string;
  resourceId: string;
  resourceSlug: string;
  eventType: 'view' | 'download' | 'cta_click' | 'booking_completed';
  visitorId: string;
  location?: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
  createdAt: string;
}

interface LinkClickRecord {
  id: string;
  target: 'revenue-calculator';
  eventType: 'link_click' | 'cta_click';
  source: string;
  medium: string;
  campaign: string;
  content: string;
  countryCode: string;
  countryName: string;
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  referrer: string;
  visitorId: string;
  createdAt: string;
}

interface LeadsStoreData {
  submissions: SubmissionRecord[];
  events: ResourceEventRecord[];
  pilotParticipants: PilotParticipantRecord[];
  referrals: ReferralRecord[];
  rewardTransactions: RewardTransactionRecord[];
  referralAuditLog: ReferralAuditRecord[];
  linkClicks?: LinkClickRecord[];
  calculatorTrackingEnabled?: boolean;
}

async function readStreamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

async function putBlobSmart(
  pathname: string,
  body: Buffer | string,
  contentType: string,
  allowOverwrite = false
): Promise<{ url: string; pathname: string; access: 'private' | 'public' }> {
  const cacheOpt = allowOverwrite ? { cacheControlMaxAge: 60 } : {};
  try {
    const res = await blobPut(pathname, body, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite,
      contentType,
      ...cacheOpt,
    });
    return { url: res.url, pathname: res.pathname, access: 'private' };
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (msg.includes('public store') || msg.includes('access must be')) {
      const res = await blobPut(pathname, body, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite,
        contentType,
        ...cacheOpt,
      });
      return { url: res.url, pathname: res.pathname, access: 'public' };
    }
    throw err;
  }
}

async function readBlobJson<T>(pathname: string, fallback: T): Promise<T> {
  if (!hasVercelBlobConfig()) return fallback;
  try {
    let raw = '';
    try {
      const res = await blobGet(pathname, { access: 'private', useCache: false });
      if (res?.stream) {
        raw = (await readStreamToBuffer(res.stream)).toString('utf8');
      }
    } catch {
      try {
        const res = await blobGet(pathname, { access: 'public', useCache: false });
        if (res?.stream) {
          raw = (await readStreamToBuffer(res.stream)).toString('utf8');
        }
      } catch {
        const { blobs } = await blobList({ prefix: pathname, limit: 5 });
        const exact = blobs.find((b) => b.pathname === pathname);
        if (!exact) return fallback;
        const sep = exact.url.includes('?') ? '&' : '?';
        const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) raw = await res.text();
      }
    }
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeBlobJson(pathname: string, payload: unknown): Promise<void> {
  await putBlobSmart(pathname, JSON.stringify(payload, null, 2), 'application/json', true);
}

async function readFilesMeta(): Promise<Record<string, PrivateFileRecord>> {
  const data = await readBlobJson<Record<string, PrivateFileRecord>>(BLOB_FILES_META_PATH, {});
  return data && typeof data === 'object' ? data : {};
}

async function writeFilesMeta(meta: Record<string, PrivateFileRecord>): Promise<void> {
  await writeBlobJson(BLOB_FILES_META_PATH, meta);
}

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
};

async function resolvePrivateFileRecord(
  fileId: string,
  meta: Record<string, PrivateFileRecord>,
  fallbackRef?: { fileName?: string; fileSize?: number; mimeType?: string }
): Promise<PrivateFileRecord | null> {
  if (meta[fileId]) return meta[fileId];
  if (!hasVercelBlobConfig()) return null;
  try {
    const prefix = `${BLOB_FILES_PREFIX}${fileId}.`;
    const { blobs } = await blobList({ prefix, limit: 5 });
    const matched = blobs.find((b) => b.pathname.startsWith(prefix));
    if (!matched) return null;

    const storedName = path.basename(matched.pathname);
    const safeExt = path.extname(storedName).replace('.', '').toLowerCase() || 'bin';
    const inferredMime = MIME_BY_EXT[safeExt] || 'application/octet-stream';
    const fileName = fallbackRef?.fileName
      ? sanitizeDisplayFileName(fallbackRef.fileName)
      : storedName;

    return {
      fileId,
      fileName,
      safeExt,
      mimeType: (fallbackRef?.mimeType || '').trim() || inferredMime,
      fileSize: Number(fallbackRef?.fileSize || matched.size || 0),
      storedName,
      blobPathname: matched.pathname,
      blobUrl: matched.url,
      uploadedBy: 'recovered',
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function readLeadsStore(): Promise<LeadsStoreData> {
  const data = await readBlobJson<Partial<LeadsStoreData>>(BLOB_LEADS_PATH, {});
  return {
    submissions: Array.isArray(data?.submissions) ? data.submissions : [],
    events: Array.isArray(data?.events) ? data.events : [],
    pilotParticipants: Array.isArray(data?.pilotParticipants) ? data.pilotParticipants : [],
    referrals: Array.isArray(data?.referrals) ? data.referrals : [],
    rewardTransactions: Array.isArray(data?.rewardTransactions) ? data.rewardTransactions : [],
    referralAuditLog: Array.isArray(data?.referralAuditLog) ? data.referralAuditLog : [],
    linkClicks: Array.isArray(data?.linkClicks) ? data.linkClicks : [],
    calculatorTrackingEnabled: data?.calculatorTrackingEnabled !== false,
  };
}

async function writeLeadsStore(data: LeadsStoreData): Promise<void> {
  if (!hasVercelBlobConfig()) return;
  await writeBlobJson(BLOB_LEADS_PATH, data);
}

// ---------- Voice Agent Demo Store Helpers (Vercel Blob) ----------
type DemoProviderId = 'vapi' | 'retell' | 'elevenlabs';
type DemoStatus = 'draft' | 'published' | 'unpublished' | 'revoked' | 'expired';
type DemoEventType = 'page_view' | 'demo_started' | 'demo_completed' | 'contact_clicked' | 'call_failed';

const ALLOWED_DEMO_PROVIDERS: DemoProviderId[] = ['vapi', 'retell', 'elevenlabs'];
const ALLOWED_DEMO_EVENT_TYPES: DemoEventType[] = [
  'page_view',
  'demo_started',
  'demo_completed',
  'contact_clicked',
  'call_failed',
];
const RESERVED_DEMO_SLUGS = new Set([
  'admin', 'api', 'assets', 'audio', 'book', 'booking', 'demo', 'demos',
  'favicon', 'founding-pilot', 'login', 'logos', 'new', 'privacy', 'resources', 'terms',
]);

interface DemoNotificationSettings {
  telegramEnabled: boolean;
  notifyOnView: boolean;
  notifyOnPlay: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

interface DemoLocationInfo {
  countryCode: string;
  countryName: string;
  city?: string;
  region?: string;
  location: string;
}

interface DemosStoreData {
  demos: any[];
  events: any[];
  auditLog: any[];
  notificationSettings: DemoNotificationSettings;
}

function defaultDemoNotificationSettings(): DemoNotificationSettings {
  return {
    telegramEnabled: false,
    notifyOnView: true,
    notifyOnPlay: true,
  };
}

function normalizeDemoNotificationSettings(raw: unknown): DemoNotificationSettings {
  if (!raw || typeof raw !== 'object') return defaultDemoNotificationSettings();
  const obj = raw as Record<string, unknown>;
  return {
    telegramEnabled: obj.telegramEnabled === true,
    notifyOnView: obj.notifyOnView !== false,
    notifyOnPlay: obj.notifyOnPlay !== false,
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt ? { updatedAt: obj.updatedAt } : {}),
    ...(typeof obj.updatedBy === 'string' && obj.updatedBy ? { updatedBy: obj.updatedBy } : {}),
  };
}

async function readDemosStore(): Promise<DemosStoreData> {
  const data = await readBlobJson<Partial<DemosStoreData>>(BLOB_DEMOS_PATH, {});
  return {
    demos: Array.isArray(data?.demos) ? data.demos : [],
    events: Array.isArray(data?.events) ? data.events : [],
    auditLog: Array.isArray(data?.auditLog) ? data.auditLog : [],
    notificationSettings: normalizeDemoNotificationSettings(data?.notificationSettings),
  };
}

async function writeDemosStore(data: DemosStoreData): Promise<void> {
  if (!hasVercelBlobConfig()) {
    throw new Error('Vercel Blob storage is not configured.');
  }
  await writeBlobJson(BLOB_DEMOS_PATH, {
    demos: data.demos,
    events: data.events.slice(0, 50000),
    auditLog: data.auditLog.slice(0, 2000),
    notificationSettings: normalizeDemoNotificationSettings(data.notificationSettings),
  });
}

function validateDemoSlug(slug: string): string | null {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return 'URL slug is required.';
  if (clean.length < 3 || clean.length > 60) return 'URL slug must be between 3 and 60 characters.';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(clean)) {
    return 'URL slug may only contain lowercase letters, numbers, and single hyphens.';
  }
  if (RESERVED_DEMO_SLUGS.has(clean)) return `The slug "${clean}" is reserved and cannot be used.`;
  return null;
}

function validateSafeDemoHttpUrl(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { valid: false, normalized: '', error: 'CTA destination URL is required when CTA is enabled.' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, normalized: '', error: 'CTA destination must use http:// or https://.' };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return { valid: false, normalized: '', error: 'Please enter a valid HTTP or HTTPS URL.' };
  }
}

function getEffectiveDemoStatus(demo: any): DemoStatus {
  if (demo.status === 'revoked') return 'revoked';
  if (demo.status === 'published' && demo.expiresAt) {
    const ts = Date.parse(demo.expiresAt);
    if (!Number.isNaN(ts) && ts <= Date.now()) return 'expired';
  }
  return demo.status || 'draft';
}

function emptyDemoAnalyticsCounts() {
  return {
    pageViews: 0,
    callsStarted: 0,
    callsCompleted: 0,
    ctaClicks: 0,
    callsFailed: 0,
    lastViewedAt: null as string | null,
    lastLocation: null as string | null,
    lastCountryCode: null as string | null,
    topLocations: [] as { location: string; countryCode: string; count: number }[],
  };
}

function computeDemoAnalyticsMap(events: any[]): Map<string, any> {
  const map = new Map<string, any>();
  const locMaps = new Map<string, Map<string, { location: string; countryCode: string; count: number }>>();
  for (const ev of events) {
    let counts = map.get(ev.demoId);
    if (!counts) {
      counts = emptyDemoAnalyticsCounts();
      map.set(ev.demoId, counts);
    }
    if (ev.eventType === 'page_view') {
      counts.pageViews += 1;
      const evLocation = String(ev.metadata?.location || ev.metadata?.countryName || '').trim();
      const evCountryCode = String(ev.metadata?.countryCode || '').trim().toUpperCase();
      if (ev.createdAt) {
        const currentTs = counts.lastViewedAt ? Date.parse(counts.lastViewedAt) : -1;
        const evTs = Date.parse(ev.createdAt);
        if (!counts.lastViewedAt || (!Number.isNaN(evTs) && evTs > currentTs)) {
          counts.lastViewedAt = ev.createdAt;
          counts.lastLocation = evLocation && evLocation !== 'Unknown' ? evLocation : null;
          counts.lastCountryCode =
            evCountryCode && evCountryCode !== 'UNKNOWN' ? evCountryCode : null;
        }
      }
      if (evLocation) {
        let locMap = locMaps.get(ev.demoId);
        if (!locMap) {
          locMap = new Map();
          locMaps.set(ev.demoId, locMap);
        }
        const key = `${evCountryCode || 'UNKNOWN'}::${evLocation}`;
        const existingLoc = locMap.get(key);
        if (existingLoc) {
          existingLoc.count += 1;
        } else {
          locMap.set(key, {
            location: evLocation,
            countryCode: evCountryCode || 'UNKNOWN',
            count: 1,
          });
        }
      }
    } else if (ev.eventType === 'demo_started') counts.callsStarted += 1;
    else if (ev.eventType === 'demo_completed') counts.callsCompleted += 1;
    else if (ev.eventType === 'contact_clicked') counts.ctaClicks += 1;
    else if (ev.eventType === 'call_failed') counts.callsFailed += 1;
  }
  for (const [demoId, counts] of map.entries()) {
    const locMap = locMaps.get(demoId);
    if (locMap) {
      counts.topLocations = Array.from(locMap.values())
        .sort((a, b) => b.count - a.count || a.location.localeCompare(b.location))
        .slice(0, 8);
    }
  }
  return map;
}

function parseVercelDemoDeviceType(
  userAgent?: string | string[]
): 'Mobile' | 'Tablet' | 'Desktop' | undefined {
  const ua = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (typeof ua !== 'string' || !ua.trim()) return undefined;
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'Tablet';
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) return 'Mobile';
  return 'Desktop';
}

function sanitizeVercelGeoHeader(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') return '';
  let decoded = first.trim();
  if (!decoded) return '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep trimmed value on malformed encoding
  }
  const cleaned = decoded
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const lower = cleaned.toLowerCase();
  if (!cleaned || lower === 'unknown' || lower === 'xx' || lower === 'zz' || lower === '(not set)' || lower === '-') {
    return '';
  }
  return cleaned;
}

function resolveVercelDemoLocation(headers: Record<string, any>, timeZone?: string): DemoLocationInfo {
  const { countryCode, countryName } = resolveCalcCountry(headers, timeZone);
  const cityKeys = ['x-vercel-ip-city', 'cf-ipcity', 'x-appengine-city', 'cloudfront-viewer-city'];
  const regionKeys = [
    'x-vercel-ip-country-region',
    'cf-region',
    'x-appengine-region',
    'cloudfront-viewer-country-region',
  ];
  let city = '';
  for (const key of cityKeys) {
    city = sanitizeVercelGeoHeader(headers[key]);
    if (city) break;
  }
  let region = '';
  for (const key of regionKeys) {
    region = sanitizeVercelGeoHeader(headers[key]);
    if (region) break;
  }
  const parts: string[] = [];
  const seen = new Set<string>();
  const addPart = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    const k = clean.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    parts.push(clean);
  };
  if (city) addPart(city);
  if (region) addPart(region);
  if (countryCode !== 'UNKNOWN' && countryName && countryName !== 'Unknown') addPart(countryName);
  return {
    countryCode,
    countryName,
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    location: parts.length > 0 ? parts.join(', ') : 'Unknown',
  };
}

function demoCountryCodeToFlag(countryCode?: string): string {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'UNKNOWN') return '🌍';
  return String.fromCodePoint(
    0x1f1e6 + (code.charCodeAt(0) - 65),
    0x1f1e6 + (code.charCodeAt(1) - 65)
  );
}

function getVercelDemoTelegramCreds(): { botToken: string; chatId: string } | null {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) return null;
  if (!/^[A-Za-z0-9:_-]{10,200}$/.test(botToken)) return null;
  return { botToken, chatId };
}

function isVercelDemoTelegramConfigured(): boolean {
  return Boolean(getVercelDemoTelegramCreds());
}

async function postVercelDemoTelegramMessage(
  lines: string[]
): Promise<{ ok: boolean; error?: string }> {
  const creds = getVercelDemoTelegramCreds();
  if (!creds) {
    return {
      ok: false,
      error: 'Telegram is not configured. Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID on the server.',
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${creds.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: creds.chatId,
        text: lines.join('\n').slice(0, 3900),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      let description = `Telegram returned HTTP ${res.status}.`;
      try {
        const data = (await res.json()) as { description?: string };
        if (typeof data?.description === 'string' && data.description.trim()) {
          description = data.description.trim().slice(0, 200);
        }
      } catch {
        // Ignore parse failure
      }
      return { ok: false, error: description };
    }
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? 'Telegram request timed out.' : 'Failed to reach Telegram API.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

const vercelDemoTelegramCooldown = new Map<string, number>();
const vercelDemoTelegramTestCooldown = new Map<string, number>();

async function sendVercelDemoTelegramAlert(params: {
  eventType: 'page_view' | 'demo_started';
  businessName: string;
  slug: string;
  provider: string;
  location: DemoLocationInfo;
  deviceType?: string;
  clientIp: string;
  origin: string;
}): Promise<void> {
  if (!isVercelDemoTelegramConfigured()) return;
  const now = Date.now();
  const cooldownMs = 60 * 1000;
  const key = `${params.clientIp || 'unknown'}::${params.slug}::${params.eventType}`;
  if (now - (vercelDemoTelegramCooldown.get(key) || 0) < cooldownMs) return;
  vercelDemoTelegramCooldown.set(key, now);
  if (vercelDemoTelegramCooldown.size > 4000) {
    for (const [k, ts] of vercelDemoTelegramCooldown.entries()) {
      if (now - ts >= cooldownMs) vercelDemoTelegramCooldown.delete(k);
    }
  }
  const heading =
    params.eventType === 'demo_started'
      ? '🎙️ <b>Demo Played (Call Started)</b>'
      : '👀 <b>Demo Viewed</b>';
  const flag = demoCountryCodeToFlag(params.location.countryCode);
  const providerLabel =
    params.provider === 'retell' ? 'Retell AI' : params.provider === 'elevenlabs' ? 'ElevenLabs' : 'Vapi';
  const safeOrigin = /^https?:\/\/[^/\s]+/i.test(params.origin.trim())
    ? params.origin.trim().replace(/\/+$/, '')
    : '';
  const demoUrl = safeOrigin ? `${safeOrigin}/demo/${params.slug}` : `/demo/${params.slug}`;
  const utcTime = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const result = await postVercelDemoTelegramMessage([
    heading,
    `<b>Business:</b> ${escapeTelegramHtml(params.businessName)}`,
    `<b>Location:</b> ${flag} ${escapeTelegramHtml(params.location.location || 'Unknown')}`,
    `<b>Device:</b> ${escapeTelegramHtml(params.deviceType || 'Unknown')}`,
    `<b>Provider:</b> ${escapeTelegramHtml(providerLabel)}`,
    `<b>Demo Link:</b> ${escapeTelegramHtml(demoUrl)}`,
    `<b>Time:</b> ${escapeTelegramHtml(utcTime)} UTC`,
  ]);
  if (!result.ok) {
    console.error('[notify] Demo Telegram alert failed:', result.error);
  }
}

function sanitizeDemoForAdmin(demo: any, analyticsMap: Map<string, any>) {
  const { secretConfigEncrypted: _hidden, ...rest } = demo;
  return {
    ...rest,
    telegramAlertsMuted: Boolean(demo.telegramAlertsMuted),
    effectiveStatus: getEffectiveDemoStatus(demo),
    analytics: analyticsMap.get(demo.id) || emptyDemoAnalyticsCounts(),
  };
}

const vercelDemoRateWindow = new Map<string, number[]>();
function checkVercelDemoEventRateLimit(ip: string, slug: string, eventType: DemoEventType): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxReq = eventType === 'page_view' ? 20 : 30;
  const key = `${ip || 'unknown'}::${slug}::${eventType}`;
  const recent = (vercelDemoRateWindow.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxReq) return false;
  recent.push(now);
  vercelDemoRateWindow.set(key, recent);
  return true;
}

const vercelRetellRateWindow = new Map<string, number[]>();
function checkVercelRetellRateLimit(ip: string, slug: string): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const key = `${ip || 'unknown'}::${slug}`;
  const recent = (vercelRetellRateWindow.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 20) return false;
  recent.push(now);
  vercelRetellRateWindow.set(key, recent);
  return true;
}

function buildPublicDemoConfig(demo: any, options?: { previewMode?: boolean }) {
  const cfg: Record<string, any> = {};
  if (
    (demo.provider === 'vapi' || demo.provider === 'retell') &&
    demo.publicConfig?.publicApiKey
  ) {
    cfg.publicApiKey = demo.publicConfig.publicApiKey;
  }
  if (demo.provider === 'retell') {
    cfg.hasServerAuth =
      Boolean(demo.hasSecretConfig && demo.secretConfigEncrypted) ||
      Boolean((process.env.RETELL_API_KEY || '').trim());
  }
  if (options?.previewMode) {
    cfg.previewMode = true;
  }
  return cfg;
}

async function createVercelRetellWebCallSession(params: {
  slug: string;
  allowUnpublished?: boolean;
}) {
  const cleanSlug = String(params.slug || '').trim().toLowerCase();
  if (!cleanSlug || validateDemoSlug(cleanSlug) !== null) {
    return { ok: false as const, status: 404, error: 'Demo not found.' };
  }
  const store = await readDemosStore();
  const demo = store.demos.find((d) => d.slug === cleanSlug);
  if (!demo) {
    return { ok: false as const, status: 404, error: 'Demo not found.' };
  }
  if (!params.allowUnpublished) {
    const effective = getEffectiveDemoStatus(demo);
    if (effective === 'revoked') {
      return { ok: false as const, status: 410, error: 'This demo link has been revoked.' };
    }
    if (effective === 'expired') {
      return { ok: false as const, status: 410, error: 'This demo link has expired.' };
    }
    if (effective !== 'published') {
      return { ok: false as const, status: 404, error: 'This demo is not available.' };
    }
  }
  if (demo.provider !== 'retell') {
    return { ok: false as const, status: 400, error: 'This demo does not use the Retell provider.' };
  }
  const agentId = String(demo.assistantId || '').trim();
  if (!agentId) {
    return { ok: false as const, status: 400, error: 'Retell Agent ID is missing on this demo.' };
  }
  let retellApiKey = '';
  if (demo.hasSecretConfig && demo.secretConfigEncrypted) {
    try {
      const decrypted = decryptDemoSecretConfig(demo.secretConfigEncrypted);
      retellApiKey = String(decrypted?.apiKey || '').trim();
    } catch {
      return {
        ok: false as const,
        status: 500,
        error:
          'Stored Retell Server API Key could not be decrypted. Re-enter your Retell Server API Key in Admin and save.',
      };
    }
  }
  if (!retellApiKey) {
    retellApiKey = String(process.env.RETELL_API_KEY || '').trim();
  }
  if (!retellApiKey) {
    return {
      ok: false as const,
      status: 400,
      error: 'Retell Server API Key is not configured for this demo.',
    };
  }
  const response = await fetch('https://api.retellai.com/v3/create-web-call', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${retellApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ agent_id: agentId }),
    signal: AbortSignal.timeout(12000),
  });
  const rawText = await response.text();
  let parsed: any = {};
  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    parsed = {};
  }
  if (!response.ok || !parsed?.access_token || !parsed?.call_id) {
    const msg =
      String(parsed?.error_message || parsed?.message || parsed?.error || rawText || '').trim() ||
      `Retell returned HTTP ${response.status}.`;
    return {
      ok: false as const,
      status: response.status >= 400 && response.status < 600 ? response.status : 502,
      error: msg,
    };
  }
  return {
    ok: true as const,
    session: {
      callId: String(parsed.call_id),
      accessToken: String(parsed.access_token),
      ...(Array.isArray(parsed.ice_servers) ? { iceServers: parsed.ice_servers } : {}),
      ...(typeof parsed.transport === 'string' ? { transport: parsed.transport } : {}),
    },
  };
}

const DEMO_PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://va.vercel-scripts.com https://c.daily.co",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: mediastream:",
  "connect-src 'self' blob: data: https://api.vapi.ai wss://*.vapi.ai https://*.daily.co wss://*.daily.co https://cdn.vapi.ai https://*.retellai.com wss://*.retellai.com https://*.livekit.cloud wss://*.livekit.cloud https://*.googleapis.com https://*.firebaseio.com https://securetoken.googleapis.com https://va.vercel-scripts.com https://vitals.vercel-insights.com",
  "worker-src 'self' blob:",
  "frame-src 'self' https://*.daily.co",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

// ---------- File Validation & Signed URLs ----------
const ALLOWED_TYPES: Record<string, string[]> = {
  pdf: ['application/pdf'],
  zip: [
    'application/zip',
    'application/x-zip-compressed',
    'multipart/x-zip',
    'application/octet-stream',
  ],
  json: ['application/json', 'text/json', 'text/plain', 'application/octet-stream'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  csv: ['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain'],
  txt: ['text/plain'],
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
};

const BLOCKED_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'bash', 'zsh', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'php', 'py', 'rb', 'pl', 'msi', 'dll', 'scr', 'vbs', 'vbe', 'ps1', 'psm1',
  'html', 'htm', 'svg', 'jar', 'com', 'app', 'dmg', 'pkg', 'deb', 'rpm',
]);

function sanitizeDisplayFileName(rawName: string): string {
  const base = path.basename(rawName || 'download');
  const cleaned = base.replace(/[^\w.\-() ]+/g, '_').slice(0, 200);
  return cleaned || 'resource-file';
}

function validateFileBuffer(ext: string, buf: Buffer): string | null {
  if (!buf || buf.length === 0) return 'File is empty.';
  if (ext === 'pdf') {
    if (buf.subarray(0, 4).toString('ascii') !== '%PDF') {
      return 'File content does not match PDF signature.';
    }
  } else if (ext === 'png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) {
      return 'File content does not match PNG signature.';
    }
  } else if (ext === 'jpg' || ext === 'jpeg') {
    if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
      return 'File content does not match JPG signature.';
    }
  } else if (ext === 'zip' || ext === 'docx' || ext === 'xlsx') {
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      return `File content does not match ${ext.toUpperCase()} archive signature.`;
    }
  } else if (ext === 'json') {
    try {
      const cleaned = buf.toString('utf8').replace(/^\uFEFF/, '').trim();
      JSON.parse(cleaned);
    } catch {
      return 'JSON file contains invalid JSON syntax.';
    }
  }
  return null;
}

function signDownloadPayload(fileId: string, expMs: number, scope: string): string {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${fileId}.${scope}.${expMs}`)
    .digest('hex');
}

function createSignedDownloadUrl(
  fileId: string,
  expiresInMinutes = 10,
  scope = 'admin-test'
): { downloadUrl: string; expiresAt: string } {
  const expMs = Date.now() + Math.max(1, Math.min(60, expiresInMinutes)) * 60 * 1000;
  const sig = signDownloadPayload(fileId, expMs, scope);
  return {
    downloadUrl: `/api/download?fileId=${encodeURIComponent(fileId)}&scope=${encodeURIComponent(
      scope
    )}&exp=${expMs}&sig=${sig}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

// ---------- Firestore REST Helpers ----------
const FIRESTORE_DB_ID =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? firebaseConfig.firestoreDatabaseId
    : '(default)';
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${encodeURIComponent(
  FIRESTORE_DB_ID
)}/documents`;

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item: any) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDoc(docObj: any): Record<string, any> | null {
  if (!docObj || !docObj.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(docObj.fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  if (!out.id && typeof docObj.name === 'string') {
    out.id = docObj.name.split('/').pop() || '';
  }
  return out;
}

interface ResourceFileRef {
  fileId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

interface FirestoreResourceDoc {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  body: string;
  category: string;
  thumbnailUrl: string;
  status: 'draft' | 'published';
  deliveryType: 'file' | 'external' | 'none';
  storageFileId: string;
  storageFileName: string;
  storageFileSize: number;
  storageMimeType: string;
  files: ResourceFileRef[];
  externalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  noindex: boolean;
  ctaButtonText: string;
  successTitle: string;
  successMessage: string;
  downloadButtonText: string;
  requireName: boolean;
  requireCompany: boolean;
  requirePhone: boolean;
  dataRetentionNote: string;
  notifyOnSubmission: boolean;
  secondaryCtaLabel: string;
  secondaryCtaUrl: string;
  expiresAt: string;
  redirectUrl: string;
}

function normalizeResourceFields(raw: Record<string, any>): FirestoreResourceDoc {
  return {
    id: String(raw.id || ''),
    slug: String(raw.slug || ''),
    title: String(raw.title || ''),
    shortDescription: String(raw.shortDescription || ''),
    body: String(raw.body || ''),
    category: String(raw.category || ''),
    thumbnailUrl: String(raw.thumbnailUrl || ''),
    status: raw.status === 'published' ? 'published' : 'draft',
    deliveryType:
      raw.deliveryType === 'external' || raw.deliveryType === 'none'
        ? raw.deliveryType
        : 'file',
    storageFileId: String(raw.storageFileId || ''),
    storageFileName: String(raw.storageFileName || ''),
    storageFileSize: Number(raw.storageFileSize || 0),
    storageMimeType: String(raw.storageMimeType || ''),
    files: Array.isArray(raw.files) ? raw.files : [],
    externalUrl: String(raw.externalUrl || ''),
    ogTitle: String(raw.ogTitle || ''),
    ogDescription: String(raw.ogDescription || ''),
    ogImage: String(raw.ogImage || ''),
    noindex: Boolean(raw.noindex),
    ctaButtonText: String(raw.ctaButtonText || 'Get Free Resource'),
    successTitle: String(raw.successTitle || ''),
    successMessage: String(raw.successMessage || ''),
    downloadButtonText: String(raw.downloadButtonText || ''),
    requireName: raw.requireName !== undefined ? Boolean(raw.requireName) : true,
    requireCompany: Boolean(raw.requireCompany),
    requirePhone: Boolean(raw.requirePhone),
    dataRetentionNote: String(raw.dataRetentionNote || ''),
    notifyOnSubmission:
      raw.notifyOnSubmission !== undefined ? Boolean(raw.notifyOnSubmission) : true,
    secondaryCtaLabel: String(raw.secondaryCtaLabel || ''),
    secondaryCtaUrl: String(raw.secondaryCtaUrl || ''),
    expiresAt: String(raw.expiresAt || ''),
    redirectUrl: String(raw.redirectUrl || ''),
  };
}

function sanitizeSafeNavUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return '';
  }
  return '';
}

function isResourceExpired(expiresAt: string): boolean {
  const trimmed = String(expiresAt || '').trim();
  if (!trimmed) return false;
  const endOfDayIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T23:59:59.999Z` : trimmed;
  const ms = Date.parse(endOfDayIso);
  if (!Number.isFinite(ms)) return false;
  return Date.now() > ms;
}

async function lookupSlugRedirect(slug: string): Promise<string | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 60) {
    return null;
  }
  try {
    const res = await fetch(
      `${FIRESTORE_BASE_URL}/slug_redirects/${encodeURIComponent(slug)}?key=${encodeURIComponent(
        firebaseConfig.apiKey
      )}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const decoded = decodeFirestoreDoc(data);
    const target = decoded?.targetSlug;
    return typeof target === 'string' && target.trim() ? target.trim() : null;
  } catch {
    return null;
  }
}

async function lookupPublishedResourceBySlug(slug: string): Promise<FirestoreResourceDoc | null> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 60) {
    return null;
  }
  const runUrl = `${FIRESTORE_BASE_URL}:runQuery?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  try {
    const compositeRes = await fetch(runUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'resources' }],
          where: {
            compositeFilter: {
              op: 'AND',
              filters: [
                { fieldFilter: { field: { fieldPath: 'slug' }, op: 'EQUAL', value: { stringValue: slug } } },
                { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'published' } } },
              ],
            },
          },
          limit: 1,
        },
      }),
    });

    if (compositeRes.ok) {
      const rows = (await compositeRes.json()) as any[];
      for (const row of rows) {
        if (row?.document) {
          const decoded = decodeFirestoreDoc(row.document);
          if (decoded && decoded.status === 'published') return normalizeResourceFields(decoded);
        }
      }
      return null;
    }

    const fallbackRes = await fetch(runUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'resources' }],
          where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'published' } } },
        },
      }),
    });
    if (!fallbackRes.ok) return null;
    const rows = (await fallbackRes.json()) as any[];
    for (const row of rows) {
      if (row?.document) {
        const decoded = decodeFirestoreDoc(row.document);
        if (decoded && decoded.status === 'published' && decoded.slug === slug) {
          return normalizeResourceFields(decoded);
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

// ---------- Attribution, Rate Limit, CSV & Notifications ----------
const submitRateMap = new Map<string, { count: number; resetAt: number }>();

function checkResourceSubmitRateLimit(ip: string, slug: string): boolean {
  const key = `${ip}::${slug}`;
  const now = Date.now();
  const entry = submitRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    submitRateMap.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 8) return false;
  entry.count += 1;
  return true;
}

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|linkedinbot|facebookexternalhit|facebot|twitterbot|slackbot|whatsapp|telegrambot|discordbot|pinterest|curl|wget|python-requests|python-urllib|axios|node-fetch|undici|go-http-client|headlesschrome|phantomjs|lighthouse|pagespeed|pingdom|uptimerobot/i;

function isBotUserAgent(ua: string | undefined): boolean {
  return !ua || !ua.trim() || BOT_UA_REGEX.test(ua);
}

function cleanUtmField(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function escapeCsvCell(raw: string): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

function buildSubmissionsCsv(submissions: SubmissionRecord[]): string {
  const headers = [
    'Lead ID',
    'Submission Type',
    'Booking Type',
    'Booking Source',
    'Tag',
    'Referral Code Used',
    'Referred By Business',
    'Pilot Eligibility',
    'Referral Attribution Note',
    'Resource Title',
    'Resource Slug',
    'Email',
    'Name',
    'Company',
    'Phone',
    'Trade',
    'Website',
    'Services',
    'Monthly Calls',
    'Missed Call Handling',
    'Requested AI Tasks',
    'Repeat Requests',
    'Agreed Privacy Policy',
    'Marketing Consent',
    'Policy Version',
    'Consent Timestamp (UTC)',
    'UTM Source',
    'UTM Medium',
    'UTM Campaign',
    'UTM Content',
    'Referrer',
    'First Submitted At',
    'Last Requested At',
  ];
  const rows = submissions.map((s) =>
    [
      s.id,
      s.submissionType || 'resource',
      s.bookingType || '',
      s.bookingSource || '',
      s.tag || '',
      s.referralCodeUsed || '',
      s.referredByBusiness || '',
      s.pilotEligibility || '',
      s.referralAttributionNote || '',
      s.resourceTitle,
      s.resourceSlug,
      s.email,
      s.name,
      s.company,
      s.phone,
      s.trade || '',
      s.website || '',
      s.services || '',
      s.monthlyCalls || '',
      s.whenUnanswered || '',
      Array.isArray(s.handles) ? s.handles.join('; ') : '',
      String(s.repeatCount || 1),
      s.agreedPrivacy ? 'yes' : 'no',
      s.consentMarketing ? 'yes' : 'no',
      s.policyVersion,
      s.consentTimestamp,
      s.utmSource,
      s.utmMedium,
      s.utmCampaign,
      s.utmContent,
      s.referrer,
      s.createdAt,
      s.lastRequestedAt,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

function escapeTelegramHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function sendResourceLeadNotifications(submission: SubmissionRecord, isRepeatRequest: boolean) {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (botToken && chatId) {
    const lines = [
      isRepeatRequest ? '🔁 <b>Repeat Resource Request</b>' : '📥 <b>New Resource Lead</b>',
      `<b>Resource:</b> ${escapeTelegramHtml(submission.resourceTitle)} (/resources/${escapeTelegramHtml(submission.resourceSlug)})`,
      `<b>Email:</b> ${escapeTelegramHtml(submission.email)}`,
    ];
    if (submission.name) lines.push(`<b>Name:</b> ${escapeTelegramHtml(submission.name)}`);
    if (submission.company) lines.push(`<b>Company:</b> ${escapeTelegramHtml(submission.company)}`);
    if (submission.phone) lines.push(`<b>Phone:</b> ${escapeTelegramHtml(submission.phone)}`);
    lines.push(`<b>Marketing opt-in:</b> ${submission.consentMarketing ? 'Yes' : 'No'}`);
    if (submission.utmSource) {
      lines.push(
        `<b>UTM:</b> ${escapeTelegramHtml(
          [submission.utmSource, submission.utmMedium, submission.utmCampaign].filter(Boolean).join(' / ')
        )}`
      );
    }
    if (isRepeatRequest) lines.push(`<b>Total requests by this email:</b> ${submission.repeatCount}`);
    lines.push(`<b>Time (UTC):</b> ${submission.lastRequestedAt}`);

    try {
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: lines.join('\n').slice(0, 3900),
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      });
    } catch (err) {
      console.error('[notify] Telegram error:', err);
    }
  }

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const emailTo = (process.env.NOTIFICATION_EMAIL_TO || '').trim();
  const emailFrom = (process.env.NOTIFICATION_EMAIL_FROM || '').trim();

  if (resendKey && emailTo && emailFrom) {
    const subject = `${isRepeatRequest ? '[Repeat] ' : ''}New resource submission: ${submission.resourceTitle}`;
    const utmSummary = [
      submission.utmSource ? `source=${submission.utmSource}` : null,
      submission.utmMedium ? `medium=${submission.utmMedium}` : null,
      submission.utmCampaign ? `campaign=${submission.utmCampaign}` : null,
      submission.utmContent ? `content=${submission.utmContent}` : null,
    ]
      .filter(Boolean)
      .join(', ');

    const textBody = [
      `${isRepeatRequest ? 'Repeat resource submission' : 'New resource submission'} on Appsian`,
      ``,
      `Resource requested: ${submission.resourceTitle} (/resources/${submission.resourceSlug})`,
      submission.name ? `Visitor name: ${submission.name}` : null,
      `Visitor email: ${submission.email}`,
      submission.company ? `Company: ${submission.company}` : null,
      submission.phone ? `Phone: ${submission.phone}` : null,
      `Marketing opt-in: ${submission.consentMarketing ? 'Yes' : 'No'}`,
      utmSummary ? `UTM: ${utmSummary}` : null,
      submission.referrer ? `Referrer: ${submission.referrer}` : null,
      `Submission date (UTC): ${submission.lastRequestedAt}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: emailFrom, to: [emailTo], subject, text: textBody }),
      });
    } catch (err) {
      console.error('[notify] Resend error:', err);
    }
  }
}

// ---------- Founding Pilot Referral Helpers (Vercel Serverless Parity) ----------
const REFERRAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

function isValidReferralCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{6,12}$/.test(code);
}

function generateUniqueReferralCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += REFERRAL_ALPHABET[crypto.randomInt(0, REFERRAL_ALPHABET.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  return `FP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function generatePortalToken(): string {
  return `pt_${crypto.randomBytes(16).toString('hex')}`;
}

function toUtcDateString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function parseUtcDateString(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return dt;
}

function addCalendarDays(dateStr: string, days: number): string {
  const parsed = parseUtcDateString(dateStr);
  if (!parsed) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + days);
    return toUtcDateString(fallback);
  }
  return toUtcDateString(new Date(parsed.getTime() + days * 24 * 60 * 60 * 1000));
}

function appendAudit(store: LeadsStoreData, entry: Omit<ReferralAuditRecord, 'id' | 'createdAt'>): void {
  store.referralAuditLog.unshift({
    id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.referralAuditLog.length > 5000) {
    store.referralAuditLog = store.referralAuditLog.slice(0, 5000);
  }
}

function createParticipantFromSubmission(
  store: LeadsStoreData,
  sub: SubmissionRecord,
  options: {
    status: ParticipantStatus;
    startDate?: string | null;
    isReferred?: boolean;
    referredByParticipantId?: string;
    referredByCode?: string;
  }
): PilotParticipantRecord {
  const existingCodes = new Set(store.pilotParticipants.map((p) => p.referralCode));
  const nowIso = new Date().toISOString();
  const startDate =
    options.status === 'active'
      ? options.startDate && parseUtcDateString(options.startDate)
        ? options.startDate
        : toUtcDateString()
      : null;
  const baseEndDate = startDate ? addCalendarDays(startDate, 29) : null;

  const participant: PilotParticipantRecord = {
    id: `pp_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    submissionId: sub.id,
    businessName: sub.company || sub.name || sub.email,
    contactName: sub.name || '',
    email: sub.email,
    phone: sub.phone || '',
    trade: sub.trade || '',
    website: sub.website || '',
    status: options.status,
    referralCode: generateUniqueReferralCode(existingCodes),
    referralCodeActive: options.status !== 'rejected',
    portalToken: generatePortalToken(),
    basePilotDays: 30,
    pilotStartDate: startDate,
    basePilotEndDate: baseEndDate,
    pilotEndDate: baseEndDate,
    successfulReferralsCount: 0,
    earnedExtensionMonths: 0,
    earnedExtensionDays: 0,
    isReferredParticipant: Boolean(options.isReferred),
    ...(options.referredByParticipantId ? { referredByParticipantId: options.referredByParticipantId } : {}),
    ...(options.referredByCode ? { referredByCode: options.referredByCode } : {}),
    approvedAt: nowIso,
    activatedAt: options.status === 'active' ? nowIso : null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.pilotParticipants.unshift(participant);
  return participant;
}

async function sendTelegramNotice(lines: string[]): Promise<void> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n').slice(0, 3900),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
  } catch (err) {
    console.error('[notify] Telegram referral error:', err);
  }
}

async function sendResendEmail(params: { to: string[]; subject: string; text: string }): Promise<void> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const emailFrom = (process.env.NOTIFICATION_EMAIL_FROM || '').trim();
  if (!resendKey || !emailFrom || params.to.length === 0) return;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: emailFrom, to: params.to, subject: params.subject, text: params.text }),
    });
  } catch (err) {
    console.error('[notify] Resend referral email error:', err);
  }
}

async function notifyParticipantOnboarding(
  participant: PilotParticipantRecord,
  isReferred: boolean,
  originOverride?: string
): Promise<void> {
  const baseUrl = (originOverride || process.env.APP_URL || 'https://appsianai.digital').replace(/\/$/, '');
  const referralUrl = `${baseUrl}/founding-pilot?ref=${encodeURIComponent(participant.referralCode)}`;
  const portalUrl = `${baseUrl}/founding-pilot/portal?token=${encodeURIComponent(participant.portalToken)}`;

  await sendTelegramNotice([
    isReferred ? '✅ <b>Referred Pilot Business Approved</b>' : '✅ <b>Founding Pilot Participant Approved</b>',
    `<b>Business:</b> ${escapeTelegramHtml(participant.businessName)}`,
    `<b>Contact:</b> ${escapeTelegramHtml(participant.contactName)} (${escapeTelegramHtml(participant.email)})`,
    `<b>Personal Referral Code:</b> <code>${escapeTelegramHtml(participant.referralCode)}</code>`,
    `<b>Referral Link:</b> ${escapeTelegramHtml(referralUrl)}`,
    `<b>Client Portal Link:</b> ${escapeTelegramHtml(portalUrl)}`,
  ]);

  await sendResendEmail({
    to: [participant.email],
    subject: 'Your Appsian AI Founding Pilot Onboarding & Personal Referral Link',
    text: [
      `Hi ${participant.contactName || 'there'},`,
      '',
      `Your Founding Pilot application for ${participant.businessName} has been approved!`,
      '',
      'Your Founding Pilot includes 1 month (30 days) of access with €0 initial setup fee and €0 monthly management fee (actual AI processing and phone/telephony usage costs remain payable and will be confirmed with you before going live).',
      '',
      '--- Your Personal Referral Link ---',
      referralUrl,
      '',
      '--- Track Your Pilot & Referral Progress ---',
      portalUrl,
      '',
      'Best regards,',
      'Appsian AI Team',
    ].join('\n'),
  });
}

async function notifyReferralSuccessfulReward(
  referrer: PilotParticipantRecord,
  referredBusinessName: string,
  originOverride?: string
): Promise<void> {
  const baseUrl = (originOverride || process.env.APP_URL || 'https://appsianai.digital').replace(/\/$/, '');
  const referralUrl = `${baseUrl}/founding-pilot?ref=${encodeURIComponent(referrer.referralCode)}`;
  const portalUrl = `${baseUrl}/founding-pilot/portal?token=${encodeURIComponent(referrer.portalToken)}`;

  await sendTelegramNotice([
    '🎉 <b>Successful Referral Reward Credited (+1 Month)</b>',
    `<b>Referrer:</b> ${escapeTelegramHtml(referrer.businessName)} (${escapeTelegramHtml(referrer.email)})`,
    `<b>Referred Business Live:</b> ${escapeTelegramHtml(referredBusinessName)}`,
    `<b>Successful Referrals:</b> ${referrer.successfulReferralsCount}`,
    `<b>Total Extension Earned:</b> +${referrer.earnedExtensionMonths} month(s) (+${referrer.earnedExtensionDays} days)`,
    `<b>Updated Pilot End Date:</b> ${escapeTelegramHtml(referrer.pilotEndDate || 'Starts once pilot activates')}`,
  ]);

  await sendResendEmail({
    to: [referrer.email],
    subject: 'You earned +1 extra month of Appsian AI Founding Pilot access!',
    text: [
      `Hi ${referrer.contactName || 'there'},`,
      '',
      `Great news — ${referredBusinessName} has gone live on the Appsian AI Founding Pilot!`,
      'You have been credited with +1 additional month (+30 days) of pilot access.',
      '',
      `Successful referrals: ${referrer.successfulReferralsCount}`,
      `Total additional months earned: +${referrer.earnedExtensionMonths} month(s) (+${referrer.earnedExtensionDays} days)`,
      `Updated pilot end date: ${referrer.pilotEndDate || 'Will apply from pilot launch date'}`,
      '',
      `Your Referral Link: ${referralUrl}`,
      `View Your Referral Progress: ${portalUrl}`,
    ].join('\n'),
  });
}

// ---------- Revenue Calculator Click Tracking Helpers ----------
const CALC_TZ_COUNTRY_MAP: Record<string, string> = {
  'Europe/London': 'GB',
  'Europe/Belfast': 'GB',
  'Europe/Guernsey': 'GG',
  'Europe/Jersey': 'JE',
  'Europe/Isle_of_Man': 'IM',
  'Europe/Dublin': 'IE',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Phoenix': 'US',
  'America/Anchorage': 'US',
  'America/Detroit': 'US',
  'Pacific/Honolulu': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Edmonton': 'CA',
  'America/Winnipeg': 'CA',
  'America/Halifax': 'CA',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Pacific/Auckland': 'NZ',
  'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE',
  'Europe/Zurich': 'CH',
  'Europe/Vienna': 'AT',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Copenhagen': 'DK',
  'Europe/Helsinki': 'FI',
  'Europe/Warsaw': 'PL',
  'Europe/Lisbon': 'PT',
  'Europe/Athens': 'GR',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA',
  'Asia/Singapore': 'SG',
  'Asia/Dhaka': 'BD',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Karachi': 'PK',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Manila': 'PH',
  'Asia/Bangkok': 'TH',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Hong_Kong': 'HK',
  'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG',
  'Africa/Cairo': 'EG',
  'Africa/Nairobi': 'KE',
  'America/Sao_Paulo': 'BR',
  'America/Mexico_City': 'MX',
  'America/Argentina/Buenos_Aires': 'AR',
};

let calcRegionDisplayNames: Intl.DisplayNames | null = null;
function getCalcCountryName(code: string): string {
  if (!code || code === 'UNKNOWN') return 'Unknown';
  try {
    if (!calcRegionDisplayNames) {
      calcRegionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
    }
    return calcRegionDisplayNames.of(code) || code;
  } catch {
    return code;
  }
}

function resolveCalcCountry(headers: Record<string, any>, timeZone?: string): { countryCode: string; countryName: string } {
  const headerKeys = [
    'x-vercel-ip-country',
    'cf-ipcountry',
    'x-appengine-country',
    'cloudfront-viewer-country',
    'x-geo-country',
    'x-country-code',
  ];
  for (const key of headerKeys) {
    const rawVal = headers?.[key];
    const strVal = (Array.isArray(rawVal) ? rawVal[0] : rawVal || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(strVal) && strVal !== 'XX' && strVal !== 'ZZ' && strVal !== 'T1') {
      return { countryCode: strVal, countryName: getCalcCountryName(strVal) };
    }
  }
  const cleanTz = typeof timeZone === 'string' ? timeZone.trim().slice(0, 80) : '';
  if (cleanTz && CALC_TZ_COUNTRY_MAP[cleanTz]) {
    const code = CALC_TZ_COUNTRY_MAP[cleanTz];
    return { countryCode: code, countryName: getCalcCountryName(code) };
  }
  if (cleanTz.startsWith('Australia/')) return { countryCode: 'AU', countryName: getCalcCountryName('AU') };
  if (cleanTz.startsWith('US/')) return { countryCode: 'US', countryName: getCalcCountryName('US') };
  if (cleanTz.startsWith('Canada/')) return { countryCode: 'CA', countryName: getCalcCountryName('CA') };
  return { countryCode: 'UNKNOWN', countryName: 'Unknown' };
}

function parseCalcDeviceType(userAgent?: string | string[]): 'Mobile' | 'Tablet' | 'Desktop' {
  const ua = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (typeof ua !== 'string' || !ua.trim()) return 'Desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'Tablet';
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) return 'Mobile';
  return 'Desktop';
}

function canonicalizeCalcSourceSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .trim()
    .replace(/^@/, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  if (!clean) return '';
  const aliases: Record<string, string> = {
    li: 'linkedin',
    lnkd: 'linkedin',
    'lnkd.in': 'linkedin',
    'linkedin.com': 'linkedin',
    'www.linkedin.com': 'linkedin',
    ig: 'instagram',
    insta: 'instagram',
    'instagram.com': 'instagram',
    'l.instagram.com': 'instagram',
    'www.instagram.com': 'instagram',
    fb: 'facebook',
    'fb.com': 'facebook',
    'facebook.com': 'facebook',
    'l.facebook.com': 'facebook',
    'm.facebook.com': 'facebook',
    tw: 'x',
    twitter: 'x',
    'twitter.com': 'x',
    't.co': 'x',
    'x.com': 'x',
    wa: 'whatsapp',
    'wa.me': 'whatsapp',
    'whatsapp.com': 'whatsapp',
    mail: 'email',
    newsletter: 'email',
    yt: 'youtube',
    'youtube.com': 'youtube',
    'youtu.be': 'youtube',
    none: 'direct',
    '(direct)': 'direct',
    '(none)': 'direct',
  };
  return aliases[clean] || clean;
}

function resolveCalcSourceAndReferrer(params: {
  rawSource?: string;
  referrer?: string;
  userAgent?: string | string[];
  requestHost?: string;
}): { source: string; referrerHost: string } {
  let referrerHost = '';
  const rawRef = cleanUtmField(params.referrer || '', 300);
  if (rawRef) {
    try {
      const parsed = new URL(rawRef);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        referrerHost = parsed.hostname.replace(/^www\./, '').toLowerCase().slice(0, 120);
      }
    } catch {
      // ignore invalid referrer
    }
  }

  const explicit = canonicalizeCalcSourceSlug(cleanUtmField(params.rawSource || '', 60));
  if (explicit) return { source: explicit, referrerHost };

  const ownHost = (params.requestHost || '').split(':')[0].replace(/^www\./, '').toLowerCase();
  if (referrerHost && referrerHost !== ownHost) {
    if (referrerHost.includes('linkedin.com') || referrerHost === 'lnkd.in') return { source: 'linkedin', referrerHost };
    if (referrerHost.includes('instagram.com')) return { source: 'instagram', referrerHost };
    if (referrerHost.includes('facebook.com') || referrerHost === 'fb.com') return { source: 'facebook', referrerHost };
    if (referrerHost === 't.co' || referrerHost.includes('twitter.com') || referrerHost === 'x.com') return { source: 'x', referrerHost };
    if (referrerHost.includes('youtube.com') || referrerHost === 'youtu.be') return { source: 'youtube', referrerHost };
    if (referrerHost.includes('google.')) return { source: 'google', referrerHost };
    if (referrerHost === 'wa.me' || referrerHost.includes('whatsapp.com')) return { source: 'whatsapp', referrerHost };
    if (referrerHost.includes('reddit.com')) return { source: 'reddit', referrerHost };
    if (referrerHost.includes('tiktok.com')) return { source: 'tiktok', referrerHost };
    return { source: canonicalizeCalcSourceSlug(referrerHost) || 'referral', referrerHost };
  }

  const ua = Array.isArray(params.userAgent) ? params.userAgent[0] || '' : params.userAgent || '';
  if (/LinkedInApp/i.test(ua)) return { source: 'linkedin', referrerHost };
  if (/Instagram/i.test(ua)) return { source: 'instagram', referrerHost };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { source: 'facebook', referrerHost };
  if (/WhatsApp/i.test(ua)) return { source: 'whatsapp', referrerHost };

  return { source: 'direct', referrerHost };
}

const calcTrackRateMap = new Map<string, number[]>();
function checkCalcTrackRateLimit(ipAddress: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const key = ipAddress || 'unknown';
  const recent = (calcTrackRateMap.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 60) {
    calcTrackRateMap.set(key, recent);
    return false;
  }
  recent.push(now);
  calcTrackRateMap.set(key, recent);
  return true;
}

function buildCalculatorClicksAnalytics(
  store: LeadsStoreData,
  filters?: { timeframe?: string; from?: string; to?: string; source?: string; country?: string }
) {
  const trackingEnabled = store.calculatorTrackingEnabled !== false;
  const allClicks = Array.isArray(store.linkClicks) ? store.linkClicks : [];

  const allTimeLinkClicks = allClicks.filter((c) => c.eventType === 'link_click');
  const allTimeCtaClicks = allClicks.filter((c) => c.eventType === 'cta_click');
  const allTimeVisitors = new Set(allTimeLinkClicks.map((c) => c.visitorId).filter(Boolean));

  const sourceSet = new Set<string>();
  const countryLookup = new Map<string, string>();
  for (const c of allClicks) {
    if (c.source) sourceSet.add(c.source);
    if (c.countryCode) countryLookup.set(c.countryCode, c.countryName || c.countryCode);
  }

  const tfRaw = String(filters?.timeframe || '30d').toLowerCase();
  const timeframe = ['today', '7d', '30d', '90d', 'all', 'custom'].includes(tfRaw) ? tfRaw : '30d';
  const now = new Date();
  let startMs: number | null = null;
  let endMs: number | null = null;

  if (timeframe === 'today') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    startMs = start.getTime();
    endMs = now.getTime();
  } else if (timeframe === '7d') {
    startMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    endMs = now.getTime();
  } else if (timeframe === '30d') {
    startMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    endMs = now.getTime();
  } else if (timeframe === '90d') {
    startMs = now.getTime() - 90 * 24 * 60 * 60 * 1000;
    endMs = now.getTime();
  } else if (timeframe === 'custom') {
    const fromStr = String(filters?.from || '').trim();
    const toStr = String(filters?.to || '').trim();
    if (fromStr) {
      const parsedFrom = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(fromStr) ? `${fromStr}T00:00:00.000Z` : fromStr);
      if (Number.isFinite(parsedFrom)) startMs = parsedFrom;
    }
    if (toStr) {
      const parsedTo = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(toStr) ? `${toStr}T23:59:59.999Z` : toStr);
      if (Number.isFinite(parsedTo)) endMs = parsedTo;
    }
  }

  const sourceFilter = String(filters?.source || 'all').trim().toLowerCase();
  const countryFilter = String(filters?.country || 'all').trim().toUpperCase();

  const filtered = allClicks.filter((c) => {
    const ts = Date.parse(c.createdAt);
    if (startMs !== null && (Number.isNaN(ts) || ts < startMs)) return false;
    if (endMs !== null && (Number.isNaN(ts) || ts > endMs)) return false;
    if (sourceFilter && sourceFilter !== 'all' && c.source.toLowerCase() !== sourceFilter) return false;
    if (countryFilter && countryFilter !== 'ALL' && c.countryCode.toUpperCase() !== countryFilter) return false;
    return true;
  });

  const linkClickItems = filtered.filter((c) => c.eventType === 'link_click');
  const ctaClickItems = filtered.filter((c) => c.eventType === 'cta_click');
  const filteredVisitors = new Set(linkClickItems.map((c) => c.visitorId).filter(Boolean));

  const sourceMap = new Map<string, { source: string; clicks: number; visitors: Set<string>; ctaClicks: number }>();
  const countryMap = new Map<string, { countryCode: string; countryName: string; clicks: number; visitors: Set<string> }>();

  for (const item of filtered) {
    let sEntry = sourceMap.get(item.source);
    if (!sEntry) {
      sEntry = { source: item.source, clicks: 0, visitors: new Set<string>(), ctaClicks: 0 };
      sourceMap.set(item.source, sEntry);
    }
    if (item.eventType === 'link_click') {
      sEntry.clicks += 1;
      if (item.visitorId) sEntry.visitors.add(item.visitorId);
      let cEntry = countryMap.get(item.countryCode);
      if (!cEntry) {
        cEntry = { countryCode: item.countryCode, countryName: item.countryName || item.countryCode, clicks: 0, visitors: new Set<string>() };
        countryMap.set(item.countryCode, cEntry);
      }
      cEntry.clicks += 1;
      if (item.visitorId) cEntry.visitors.add(item.visitorId);
    } else {
      sEntry.ctaClicks += 1;
    }
  }

  const bySource = Array.from(sourceMap.values())
    .map((e) => ({ source: e.source, clicks: e.clicks, uniqueVisitors: e.visitors.size, ctaClicks: e.ctaClicks }))
    .sort((a, b) => b.clicks - a.clicks || b.ctaClicks - a.ctaClicks);

  const byCountry = Array.from(countryMap.values())
    .map((e) => ({ countryCode: e.countryCode, countryName: e.countryName, clicks: e.clicks, uniqueVisitors: e.visitors.size }))
    .sort((a, b) => b.clicks - a.clicks);

  const useHourlyBuckets = timeframe === 'today';
  const timelineMap = new Map<string, { bucket: string; label: string; clicks: number; visitors: Set<string> }>();

  if (timeframe === 'today') {
    for (let h = 0; h < 24; h += 1) {
      const hh = String(h).padStart(2, '0');
      const bucket = `${now.toISOString().slice(0, 10)}T${hh}`;
      timelineMap.set(bucket, { bucket, label: `${hh}:00`, clicks: 0, visitors: new Set<string>() });
    }
  } else if (timeframe === '7d' || timeframe === '30d') {
    const days = timeframe === '7d' ? 7 : 30;
    for (let i = days - 1; i >= 0; i -= 1) {
      const dt = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const bucket = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
      timelineMap.set(bucket, { bucket, label, clicks: 0, visitors: new Set<string>() });
    }
  }

  for (const item of linkClickItems) {
    const dt = new Date(item.createdAt);
    if (Number.isNaN(dt.getTime())) continue;
    const bucket = useHourlyBuckets ? item.createdAt.slice(0, 13) : item.createdAt.slice(0, 10);
    let tEntry = timelineMap.get(bucket);
    if (!tEntry) {
      const label = useHourlyBuckets
        ? `${bucket.slice(11, 13)}:00`
        : dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
      tEntry = { bucket, label, clicks: 0, visitors: new Set<string>() };
      timelineMap.set(bucket, tEntry);
    }
    tEntry.clicks += 1;
    if (item.visitorId) tEntry.visitors.add(item.visitorId);
  }

  const byTimeline = Array.from(timelineMap.values())
    .sort((a, b) => a.bucket.localeCompare(b.bucket))
    .map((e) => ({ bucket: e.bucket, label: e.label, clicks: e.clicks, uniqueVisitors: e.visitors.size }));

  const recentClicks = [...filtered].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 150);

  return {
    trackingEnabled,
    totals: { linkClicks: linkClickItems.length, uniqueVisitors: filteredVisitors.size, ctaClicks: ctaClickItems.length },
    allTimeTotals: { linkClicks: allTimeLinkClicks.length, uniqueVisitors: allTimeVisitors.size, ctaClicks: allTimeCtaClicks.length },
    bySource,
    byCountry,
    byTimeline,
    availableSources: Array.from(sourceSet).sort(),
    availableCountries: Array.from(countryLookup.entries())
      .map(([countryCode, countryName]) => ({ countryCode, countryName }))
      .sort((a, b) => a.countryName.localeCompare(b.countryName)),
    recentClicks,
  };
}

// ---------- HTML Template & OG Meta Injection ----------
let cachedIndexHtml: string | null = null;

async function resolveHtmlTemplate(req: any): Promise<string | null> {
  const distPath = path.resolve(process.cwd(), 'dist', 'index.html');
  if (fs.existsSync(distPath)) {
    return fs.readFileSync(distPath, 'utf8');
  }
  if (cachedIndexHtml) return cachedIndexHtml;

  const origin = getRequestOrigin(req);
  try {
    const res = await fetch(`${origin}/index.html`);
    if (!res.ok) return null;
    const html = await res.text();
    if (html && html.includes('<html')) {
      cachedIndexHtml = html;
      return html;
    }
  } catch {
    return null;
  }
  return null;
}

function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function injectMetaTagsIntoHtml(
  html: string,
  meta: {
    title: string;
    description: string;
    ogTitle: string;
    ogDescription: string;
    ogImage: string;
    ogUrl: string;
    noindex: boolean;
  }
): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeOgTitle = escapeHtmlAttr(meta.ogTitle);
  const safeOgDesc = escapeHtmlAttr(meta.ogDescription);
  const safeOgUrl = escapeHtmlAttr(meta.ogUrl);
  const safeOgImage = meta.ogImage ? escapeHtmlAttr(meta.ogImage) : '';

  const out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${safeDesc}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${safeOgTitle}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${safeOgDesc}" />`
    );

  const extraTags: string[] = [
    `<meta property="og:url" content="${safeOgUrl}" />`,
    `<meta name="twitter:title" content="${safeOgTitle}" />`,
    `<meta name="twitter:description" content="${safeOgDesc}" />`,
  ];
  if (safeOgImage) {
    extraTags.push(`<meta property="og:image" content="${safeOgImage}" />`);
    extraTags.push(`<meta name="twitter:image" content="${safeOgImage}" />`);
  }
  if (meta.noindex) {
    extraTags.push(`<meta name="robots" content="noindex, nofollow" />`);
  }

  return out.replace('</head>', `    ${extraTags.join('\n    ')}\n  </head>`);
}

// ---------- Main Serverless Request Router ----------
export default async function handler(req: any, res: any) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    const urlObj = new URL(req.url || '/', 'http://localhost');
    const rewrittenRoute = urlObj.searchParams.get('__route');
    if (rewrittenRoute && rewrittenRoute.startsWith('/')) {
      urlObj.searchParams.delete('__route');
      const remaining = urlObj.searchParams.toString();
      const restoredUrl = remaining ? `${rewrittenRoute}?${remaining}` : rewrittenRoute;
      urlObj.pathname = rewrittenRoute;
      req.url = restoredUrl;
    }

    const pathname = urlObj.pathname;
    const method = String(req.method || 'GET').toUpperCase();

    // 1. Public Resource Metadata: GET /api/public/resources/:slug
    const pubMatch = pathname.match(/^\/api\/public\/resources\/([^/]+)$/);
    if (pubMatch && method === 'GET') {
      const slug = decodeURIComponent(pubMatch[1]).trim().toLowerCase();
      const redirectTarget = await lookupSlugRedirect(slug);
      if (redirectTarget && redirectTarget !== slug) {
        return sendJson(res, 200, { ok: true, redirectTo: redirectTarget });
      }
      const resource = await lookupPublishedResourceBySlug(slug);
      if (!resource) {
        return sendJson(res, 404, { ok: false, error: 'Resource not found.' });
      }
      if (isResourceExpired(resource.expiresAt)) {
        return sendJson(res, 410, {
          ok: false,
          expired: true,
          error: 'This resource is no longer available.',
        });
      }
      const fileList =
        resource.files && resource.files.length > 0
          ? resource.files
          : resource.storageFileId
          ? [{ fileId: resource.storageFileId, fileName: resource.storageFileName }]
          : [];
      return sendJson(res, 200, {
        ok: true,
        resource: {
          id: resource.id,
          slug: resource.slug,
          title: resource.title,
          shortDescription: resource.shortDescription,
          body: resource.body,
          category: resource.category,
          thumbnailUrl: sanitizeSafeNavUrl(resource.thumbnailUrl),
          deliveryType: resource.deliveryType,
          fileCount: resource.deliveryType === 'file' ? fileList.length : 0,
          ctaButtonText: resource.ctaButtonText || 'Get Free Resource',
          successTitle: resource.successTitle,
          successMessage: resource.successMessage,
          downloadButtonText: resource.downloadButtonText,
          requireName: resource.requireName,
          requireCompany: resource.requireCompany,
          requirePhone: resource.requirePhone,
          dataRetentionNote: resource.dataRetentionNote,
          secondaryCtaLabel: resource.secondaryCtaLabel,
          secondaryCtaUrl: sanitizeSafeNavUrl(resource.secondaryCtaUrl),
          noindex: resource.noindex,
          ogTitle: resource.ogTitle,
          ogDescription: resource.ogDescription,
          ogImage: sanitizeSafeNavUrl(resource.ogImage),
        },
        turnstileSiteKey: (process.env.VITE_TURNSTILE_SITE_KEY || '').trim(),
      });
    }

    // 2. Anonymous View Tracking: POST /api/resources/:slug/view
    const viewMatch = pathname.match(/^\/api\/resources\/([^/]+)\/view$/);
    if (viewMatch && method === 'POST') {
      if (isBotUserAgent(req.headers?.['user-agent'])) {
        return sendJson(res, 200, { ok: true, ignored: 'bot' });
      }
      const slug = decodeURIComponent(viewMatch[1]).trim().toLowerCase();
      const body = await readJsonBody(req, 10240);
      const visitorId = cleanUtmField(body?.visitorId, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid visitor identifier' });
      }
      const resource = await lookupPublishedResourceBySlug(slug);
      if (!resource || isResourceExpired(resource.expiresAt)) {
        return sendJson(res, 404, { ok: false });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 200, { ok: true, recorded: false });
      }
      const store = await readLeadsStore();
      const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
      const already = store.events.some(
        (ev) =>
          ev.eventType === 'view' &&
          ev.resourceId === resource.id &&
          ev.visitorId === visitorId &&
          Date.parse(ev.createdAt) >= cutoffMs
      );
      if (already) return sendJson(res, 200, { ok: true, recorded: false });

      store.events.push({
        id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
        resourceId: resource.id,
        resourceSlug: resource.slug,
        eventType: 'view',
        visitorId,
        utmSource: cleanUtmField(body?.utmSource),
        utmMedium: cleanUtmField(body?.utmMedium),
        utmCampaign: cleanUtmField(body?.utmCampaign),
        utmContent: cleanUtmField(body?.utmContent),
        referrer: cleanUtmField(body?.referrer, 300),
        createdAt: new Date().toISOString(),
      });
      if (store.events.length > 50000) store.events = store.events.slice(-50000);
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, recorded: true });
    }

    // 2b. Public Funnel Tracking (Founding Pilot views & CTA clicks): POST /api/public/track
    if (pathname === '/api/public/track' && method === 'POST') {
      if (isBotUserAgent(req.headers?.['user-agent'])) {
        return sendJson(res, 200, { ok: true, ignored: 'bot' });
      }
      const body = await readJsonBody(req, 10240);
      const page = String(body?.page || '').trim();
      const eventType = String(body?.eventType || '').trim();
      if (page !== 'founding-pilot' || (eventType !== 'view' && eventType !== 'cta_click')) {
        return sendJson(res, 400, { ok: false, error: 'Unsupported tracking payload' });
      }
      const visitorId = cleanUtmField(body?.visitorId, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid visitor identifier' });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 200, { ok: true, recorded: false });
      }
      const store = await readLeadsStore();
      const resourceId = '__booking_founding_pilot__';
      const resourceSlug = 'founding-pilot';
      if (eventType === 'view') {
        const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
        const already = store.events.some(
          (ev) =>
            ev.eventType === 'view' &&
            ev.resourceId === resourceId &&
            ev.visitorId === visitorId &&
            Date.parse(ev.createdAt) >= cutoffMs
        );
        if (already) return sendJson(res, 200, { ok: true, recorded: false });
      }

      const location = cleanUtmField(body?.location, 80);
      store.events.push({
        id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
        resourceId,
        resourceSlug,
        eventType: eventType as 'view' | 'cta_click',
        visitorId,
        ...(location ? { location } : {}),
        utmSource: cleanUtmField(body?.utmSource),
        utmMedium: cleanUtmField(body?.utmMedium),
        utmCampaign: cleanUtmField(body?.utmCampaign),
        utmContent: cleanUtmField(body?.utmContent),
        referrer: cleanUtmField(body?.referrer, 300),
        createdAt: new Date().toISOString(),
      });
      if (store.events.length > 50000) store.events = store.events.slice(-50000);
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, recorded: true });
    }

    // 2b-calc. Public Calculator Click Tracking: POST /api/public/calculator-click
    if (pathname === '/api/public/calculator-click' && method === 'POST') {
      if (isBotUserAgent(req.headers?.['user-agent'])) {
        return sendJson(res, 200, { ok: true, ignored: 'bot' });
      }
      const clientIp = getClientIp(req);
      if (!checkCalcTrackRateLimit(clientIp)) {
        return sendJson(res, 429, { ok: false, error: 'Too many tracking requests.' });
      }
      const body = await readJsonBody(req, 8192);
      const eventType = String(body?.eventType || 'link_click').trim();
      if (eventType !== 'link_click' && eventType !== 'cta_click') {
        return sendJson(res, 400, { ok: false, error: 'Unsupported event type' });
      }
      const visitorId = cleanUtmField(body?.visitorId, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid visitor identifier' });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 200, { ok: true, recorded: false, trackingEnabled: true });
      }
      const store = await readLeadsStore();
      if (store.calculatorTrackingEnabled === false) {
        return sendJson(res, 200, { ok: true, recorded: false, trackingEnabled: false });
      }
      const list = Array.isArray(store.linkClicks) ? store.linkClicks : [];
      const rawSource = cleanUtmField(body?.utmSource || body?.source || body?.src || '', 60);
      const { source, referrerHost } = resolveCalcSourceAndReferrer({
        rawSource,
        referrer: cleanUtmField(body?.referrer || req.headers?.['referer'] || '', 300),
        userAgent: req.headers?.['user-agent'],
        requestHost: req.headers?.host || '',
      });
      const dedupeCutoffMs = Date.now() - 10 * 1000;
      const isRapidDup = list.some(
        (item) =>
          item.visitorId === visitorId &&
          item.eventType === eventType &&
          item.source === source &&
          Date.parse(item.createdAt) >= dedupeCutoffMs
      );
      if (isRapidDup) {
        return sendJson(res, 200, { ok: true, recorded: false, trackingEnabled: true });
      }
      const { countryCode, countryName } = resolveCalcCountry(
        req.headers || {},
        cleanUtmField(body?.timeZone, 80)
      );
      const deviceType = parseCalcDeviceType(req.headers?.['user-agent']);
      list.unshift({
        id: `clk_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        target: 'revenue-calculator',
        eventType: eventType as 'link_click' | 'cta_click',
        source,
        medium: cleanUtmField(body?.utmMedium || (source === 'direct' ? 'direct' : 'social'), 80),
        campaign: cleanUtmField(body?.utmCampaign || '', 120),
        content: cleanUtmField(body?.utmContent || '', 120),
        countryCode,
        countryName,
        deviceType,
        referrer: referrerHost,
        visitorId,
        createdAt: new Date().toISOString(),
      });
      store.linkClicks = list.slice(0, 50000);
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, recorded: true, trackingEnabled: true });
    }

    // 2c. Public Referral Validation (Zero PII): GET /api/public/referral/validate
    if (pathname === '/api/public/referral/validate' && method === 'GET') {
      const code = normalizeReferralCode(urlObj.searchParams.get('code') || '');
      if (!isValidReferralCodeFormat(code)) {
        return sendJson(res, 200, { ok: true, valid: false, code: '' });
      }
      const store = await readLeadsStore();
      const participant = store.pilotParticipants.find(
        (p) =>
          p.referralCode === code &&
          p.referralCodeActive &&
          p.status !== 'rejected' &&
          p.status !== 'completed'
      );
      if (!participant) {
        return sendJson(res, 200, { ok: true, valid: false, code: '' });
      }
      return sendJson(res, 200, { ok: true, valid: true, code: participant.referralCode });
    }

    // 2d. Public Accountless Client Referral Portal (Token-Gated): GET /api/public/referral/portal
    if (pathname === '/api/public/referral/portal' && method === 'GET') {
      const token = (urlObj.searchParams.get('token') || '').trim();
      if (!/^pt_[a-f0-9]{16,64}$/.test(token)) {
        return sendJson(res, 404, { ok: false, error: 'Referral portal link not found or invalid.' });
      }
      const store = await readLeadsStore();
      const participant = store.pilotParticipants.find((p) => p.portalToken === token);
      if (!participant) {
        return sendJson(res, 404, { ok: false, error: 'Referral portal link not found or invalid.' });
      }
      const myReferrals = store.referrals
        .filter((r) => r.referrerParticipantId === participant.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .map((r) => ({
          id: r.id,
          businessReferred: r.referredBusinessName,
          status: r.status,
          rewardLabel:
            r.status === 'successful' && r.rewardCredited
              ? '+1 month (+30 days)'
              : r.status === 'rejected'
              ? 'Not eligible'
              : 'Pending',
          applicationDate: r.applicationDate,
          successfulReferralDate: r.successfulReferralDate,
        }));
      return sendJson(res, 200, {
        ok: true,
        portal: {
          businessName: participant.businessName,
          contactName: participant.contactName,
          status: participant.status,
          referralCode: participant.referralCode,
          referralCodeActive: participant.referralCodeActive,
          pilotStartDate: participant.pilotStartDate,
          pilotEndDate: participant.pilotEndDate,
          currentPilotDurationDays: (participant.basePilotDays || 30) + (participant.earnedExtensionDays || 0),
          successfulReferralsCount: participant.successfulReferralsCount || 0,
          additionalMonthsEarned: participant.earnedExtensionMonths || 0,
          earnedExtensionDays: participant.earnedExtensionDays || 0,
          isReferredParticipant: participant.isReferredParticipant,
          referrals: myReferrals,
        },
      });
    }

    // 3. Lead Form Submission: POST /api/resources/:slug/submit
    const submitMatch = pathname.match(/^\/api\/resources\/([^/]+)\/submit$/);
    if (submitMatch && method === 'POST') {
      const slug = decodeURIComponent(submitMatch[1]).trim().toLowerCase();
      const body = await readJsonBody(req, 20480);

      if (typeof body?.hp === 'string' && body.hp.trim().length > 0) {
        return sendJson(res, 200, { ok: true, honeypot: true, downloads: [] });
      }

      const clientIp = getClientIp(req);
      if (!checkResourceSubmitRateLimit(clientIp, slug)) {
        return sendJson(res, 429, {
          ok: false,
          error: 'Too many requests for this resource. Please try again in 15 minutes.',
        });
      }

      const resource = await lookupPublishedResourceBySlug(slug);
      if (!resource) {
        return sendJson(res, 404, { ok: false, error: 'Resource not found.' });
      }
      if (isResourceExpired(resource.expiresAt)) {
        return sendJson(res, 410, {
          ok: false,
          error: 'This resource has expired and is no longer accepting submissions.',
        });
      }

      const turnstileSecret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
      if (turnstileSecret) {
        const token = typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : '';
        if (!token) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Please complete the security verification check.',
          });
        }
        const verifyRes = await fetch(
          'https://challenges.cloudflare.com/turnstile/v0/siteverify',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ secret: turnstileSecret, response: token, remoteip: clientIp }),
          }
        );
        const verifyJson = (await verifyRes.json()) as { success?: boolean };
        if (!verifyJson?.success) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Security verification failed. Please refresh and try again.',
          });
        }
      }

      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
      }
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 160) : '';
      const company = typeof body.company === 'string' ? body.company.trim().slice(0, 160) : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 60) : '';

      if (resource.requireName && !name) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your name.' });
      }
      if (resource.requireCompany && !company) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your company name.' });
      }
      if (resource.requirePhone && !phone) {
        return sendJson(res, 400, { ok: false, error: 'Please enter your phone number.' });
      }
      if (body.agreedPrivacy !== true) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Please agree to the Privacy Policy before continuing.',
        });
      }

      const consentMarketing = body.consentMarketing === true;
      const meta = await readFilesMeta();
      const downloads: {
        fileName: string;
        fileSize: number;
        downloadUrl: string;
        expiresAt: string;
      }[] = [];

      if (resource.deliveryType === 'file') {
        const candidateFiles: ResourceFileRef[] =
          resource.files && resource.files.length > 0
            ? resource.files
            : resource.storageFileId
            ? [
                {
                  fileId: resource.storageFileId,
                  fileName: resource.storageFileName || 'resource-file',
                  fileSize: resource.storageFileSize || 0,
                  mimeType: resource.storageMimeType || 'application/octet-stream',
                },
              ]
            : [];

        for (const f of candidateFiles) {
          if (!f.fileId) continue;
          const record = await resolvePrivateFileRecord(f.fileId, meta, f);
          if (record) {
            const signed = createSignedDownloadUrl(f.fileId, 10, resource.slug);
            downloads.push({
              fileName: record.fileName || f.fileName,
              fileSize: record.fileSize || f.fileSize,
              downloadUrl: signed.downloadUrl,
              expiresAt: signed.expiresAt,
            });
          }
        }
      }

      const externalUrl =
        resource.deliveryType === 'external' ? sanitizeSafeNavUrl(resource.externalUrl) : '';
      const redirectUrl = sanitizeSafeNavUrl(resource.redirectUrl);
      const downloadsIssuedCount =
        resource.deliveryType === 'file' ? downloads.length : externalUrl ? 1 : 0;

      const store = await readLeadsStore();
      const nowIso = new Date().toISOString();
      const existingIndex = store.submissions.findIndex(
        (s) => s.resourceId === resource.id && s.email === email
      );

      let submission: SubmissionRecord;
      let isRepeatRequest = false;
      const utmSource = cleanUtmField(body.utmSource);
      const utmMedium = cleanUtmField(body.utmMedium);
      const utmCampaign = cleanUtmField(body.utmCampaign);
      const utmContent = cleanUtmField(body.utmContent);
      const referrer = cleanUtmField(body.referrer, 300);

      if (existingIndex >= 0) {
        isRepeatRequest = true;
        const prev = store.submissions[existingIndex];
        submission = {
          ...prev,
          resourceSlug: resource.slug,
          resourceTitle: resource.title,
          name: name || prev.name,
          company: company || prev.company,
          phone: phone || prev.phone,
          agreedPrivacy: true,
          consentMarketing: prev.consentMarketing || consentMarketing,
          consentTimestamp: nowIso,
          policyVersion: POLICY_VERSION,
          utmSource: prev.utmSource || utmSource,
          utmMedium: prev.utmMedium || utmMedium,
          utmCampaign: prev.utmCampaign || utmCampaign,
          utmContent: prev.utmContent || utmContent,
          referrer: prev.referrer || referrer,
          repeatCount: (prev.repeatCount || 1) + 1,
          seen: false,
          lastRequestedAt: nowIso,
        };
        store.submissions[existingIndex] = submission;
      } else {
        submission = {
          id: `sub_${crypto.randomUUID().replace(/-/g, '')}`,
          resourceId: resource.id,
          resourceSlug: resource.slug,
          resourceTitle: resource.title,
          email,
          name,
          company,
          phone,
          agreedPrivacy: true,
          consentMarketing,
          consentTimestamp: nowIso,
          policyVersion: POLICY_VERSION,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          referrer,
          repeatCount: 1,
          seen: false,
          createdAt: nowIso,
          lastRequestedAt: nowIso,
        };
        store.submissions.unshift(submission);
      }

      for (let i = 0; i < downloadsIssuedCount; i++) {
        store.events.push({
          id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
          resourceId: resource.id,
          resourceSlug: resource.slug,
          eventType: 'download',
          visitorId: '',
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          referrer,
          createdAt: nowIso,
        });
      }
      if (store.events.length > 50000) store.events = store.events.slice(-50000);
      await writeLeadsStore(store);

      if (resource.notifyOnSubmission) {
        await sendResourceLeadNotifications(submission, isRepeatRequest);
      }

      return sendJson(res, 200, {
        ok: true,
        isRepeatRequest,
        deliveryType: resource.deliveryType,
        successTitle: resource.successTitle,
        successMessage: resource.successMessage,
        downloadButtonText: resource.downloadButtonText,
        downloads,
        externalUrl,
        redirectUrl,
      });
    }

    // 4. Admin Private File Upload: POST /api/admin/upload
    if (pathname === '/api/admin/upload' && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 503, { ok: false, error: getVercelBlobMissingMessage() });
      }

      const contentType = String(req.headers?.['content-type'] || '');
      if (!contentType.toLowerCase().includes('multipart/form-data')) {
        return sendJson(res, 400, { ok: false, error: 'Expected multipart/form-data upload.' });
      }

      let rawBuf: Buffer;
      try {
        rawBuf = await readRawBodyBuffer(req, MAX_UPLOAD_BYTES);
      } catch (err: any) {
        if (err?.message === 'PAYLOAD_TOO_LARGE') {
          return sendJson(res, 413, {
            ok: false,
            error: `File exceeds the ${MAX_UPLOAD_MB} MB size limit.`,
          });
        }
        throw err;
      }

      const form = await new Response(new Uint8Array(rawBuf), {
        headers: { 'content-type': contentType },
      }).formData();
      const uploadedEntry = form.get('file');
      if (!uploadedEntry || typeof uploadedEntry === 'string') {
        return sendJson(res, 400, { ok: false, error: 'No file provided.' });
      }

      const fileBuf = Buffer.from(await uploadedEntry.arrayBuffer());
      const displayName = sanitizeDisplayFileName(uploadedEntry.name || 'resource-file');
      const rawExt = path.extname(displayName).replace('.', '').toLowerCase();

      if (!rawExt || BLOCKED_EXTENSIONS.has(rawExt)) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Executable and script files are strictly blocked.',
        });
      }

      const allowedMimes = ALLOWED_TYPES[rawExt];
      if (!allowedMimes) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Unsupported file type. Allowed: pdf, zip, json, docx, xlsx, csv, txt, png, jpg.',
        });
      }

      const incomingMime = String(uploadedEntry.type || '').toLowerCase();
      if (incomingMime && !allowedMimes.includes(incomingMime)) {
        return sendJson(res, 400, {
          ok: false,
          error: `File MIME type (${incomingMime}) does not match .${rawExt}.`,
        });
      }

      const contentError = validateFileBuffer(rawExt, fileBuf);
      if (contentError) {
        return sendJson(res, 400, { ok: false, error: contentError });
      }

      const resolvedMime =
        rawExt === 'json' && (!incomingMime || incomingMime === 'application/octet-stream')
          ? 'application/json'
          : incomingMime || 'application/octet-stream';

      const safeExt = rawExt === 'jpeg' ? 'jpg' : rawExt;
      const fileId = `file_${crypto.randomUUID().replace(/-/g, '')}`;
      const storedName = `${fileId}.${safeExt}`;
      const targetPath = `${BLOB_FILES_PREFIX}${storedName}`;

      const uploadedBlob = await putBlobSmart(targetPath, fileBuf, resolvedMime, false);

      const meta = await readFilesMeta();
      meta[fileId] = {
        fileId,
        fileName: displayName,
        safeExt,
        mimeType: resolvedMime,
        fileSize: fileBuf.length,
        storedName,
        blobPathname: uploadedBlob.pathname,
        blobUrl: uploadedBlob.url,
        blobAccess: uploadedBlob.access,
        uploadedBy: authResult.user.uid,
        createdAt: new Date().toISOString(),
      };
      await writeFilesMeta(meta);

      return sendJson(res, 200, {
        ok: true,
        file: {
          fileId,
          fileName: displayName,
          fileSize: fileBuf.length,
          mimeType: resolvedMime,
        },
      });
    }

    // 5. Admin Delete File: DELETE /api/admin/files/:fileId
    const delFileMatch = pathname.match(/^\/api\/admin\/files\/([^/]+)$/);
    if (delFileMatch && method === 'DELETE') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const fileId = decodeURIComponent(delFileMatch[1]).trim();
      if (!/^file_[a-f0-9]{16,64}$/.test(fileId)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid file ID' });
      }
      const meta = await readFilesMeta();
      const record = meta[fileId];
      if (!record) return sendJson(res, 200, { ok: true });

      if (hasVercelBlobConfig() && (record.blobUrl || record.blobPathname)) {
        try {
          await blobDel(record.blobUrl || record.blobPathname!);
        } catch {
          // Ignore missing blob
        }
      }
      delete meta[fileId];
      await writeFilesMeta(meta);
      return sendJson(res, 200, { ok: true });
    }

    // 6. Admin Test Download URL: POST /api/admin/test-download-url
    if (pathname === '/api/admin/test-download-url' && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 503, { ok: false, error: getVercelBlobMissingMessage() });
      }
      const body = await readJsonBody(req, 10240);
      const fileId = String(body?.fileId || '').trim();
      if (!/^file_[a-f0-9]{16,64}$/.test(fileId)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid file ID' });
      }
      const meta = await readFilesMeta();
      const record = await resolvePrivateFileRecord(fileId, meta);
      if (!record) {
        return sendJson(res, 404, { ok: false, error: 'Private file not found' });
      }
      const signed = createSignedDownloadUrl(fileId, 10);
      return sendJson(res, 200, { ok: true, ...signed });
    }

    // 7. Admin Submissions List: GET /api/admin/submissions
    if (pathname === '/api/admin/submissions' && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const store = await readLeadsStore();
      const unseenCount = store.submissions.filter((s) => !s.seen).length;
      const resourceId = urlObj.searchParams.get('resourceId') || undefined;
      const search = urlObj.searchParams.get('search') || undefined;
      let items = [...store.submissions];
      if (resourceId && resourceId !== 'all') {
        items = items.filter((s) => s.resourceId === resourceId);
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        items = items.filter(
          (s) =>
            s.email.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q) ||
            s.company.toLowerCase().includes(q) ||
            s.resourceTitle.toLowerCase().includes(q) ||
            s.utmSource.toLowerCase().includes(q) ||
            (s.tag || '').toLowerCase().includes(q) ||
            (s.bookingSource || '').toLowerCase().includes(q) ||
            (s.trade || '').toLowerCase().includes(q)
        );
      }
      items.sort(
        (a, b) =>
          Date.parse(b.lastRequestedAt || b.createdAt) -
          Date.parse(a.lastRequestedAt || a.createdAt)
      );
      return sendJson(res, 200, { ok: true, submissions: items, unseenCount });
    }

    // 8. Admin Mark Submissions Seen: POST /api/admin/submissions/mark-seen
    if (pathname === '/api/admin/submissions/mark-seen' && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const body = await readJsonBody(req, 51200);
      const ids = Array.isArray(body?.ids) ? body.ids.map(String) : undefined;
      const store = await readLeadsStore();
      const idSet = ids && ids.length > 0 ? new Set(ids) : null;
      let changed = false;
      store.submissions = store.submissions.map((s) => {
        if (!s.seen && (!idSet || idSet.has(s.id))) {
          changed = true;
          return { ...s, seen: true };
        }
        return s;
      });
      if (changed) await writeLeadsStore(store);
      return sendJson(res, 200, {
        ok: true,
        unseenCount: store.submissions.filter((s) => !s.seen).length,
      });
    }

    // 9. Admin Delete Submission: DELETE /api/admin/submissions/:id
    const delSubMatch = pathname.match(/^\/api\/admin\/submissions\/([^/]+)$/);
    if (delSubMatch && method === 'DELETE') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const id = decodeURIComponent(delSubMatch[1]).trim();
      if (!/^sub_[a-f0-9]{16,64}$/.test(id)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid submission ID' });
      }
      const store = await readLeadsStore();
      const next = store.submissions.filter((s) => s.id !== id);
      if (next.length === store.submissions.length) {
        return sendJson(res, 404, { ok: false, error: 'Lead not found' });
      }
      store.submissions = next;
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true });
    }

    // 10. Admin Analytics: GET /api/admin/analytics
    if (pathname === '/api/admin/analytics' && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const store = await readLeadsStore();
      const resourceMap = new Map<string, any>();
      const globalVisitorKeys = new Set<string>();
      const globalSourceMap = new Map<string, number>();

      const defaultTitleForSlug = (resourceId: string, resourceSlug: string): string => {
        if (resourceId === '__booking_founding_pilot__') return '30-Day Founding Pilot';
        if (resourceId === '__booking_standard__') return 'Standard Demo Booking';
        return resourceSlug;
      };

      const ensureEntry = (resourceId: string, resourceSlug: string, resourceTitle?: string) => {
        let entry = resourceMap.get(resourceId);
        if (!entry) {
          entry = {
            resourceId,
            resourceSlug,
            resourceTitle: resourceTitle || defaultTitleForSlug(resourceId, resourceSlug),
            views: 0,
            visitorIds: new Set<string>(),
            downloads: 0,
            ctaClicks: 0,
            submissions: 0,
            sourceCounts: new Map<string, number>(),
          };
          resourceMap.set(resourceId, entry);
        } else if (resourceTitle && entry.resourceTitle === entry.resourceSlug) {
          entry.resourceTitle = resourceTitle;
        }
        return entry;
      };

      for (const ev of store.events) {
        const entry = ensureEntry(ev.resourceId, ev.resourceSlug);
        if (ev.eventType === 'view') {
          entry.views += 1;
          if (ev.visitorId) {
            entry.visitorIds.add(ev.visitorId);
            globalVisitorKeys.add(`${ev.resourceId}::${ev.visitorId}`);
          }
        } else if (ev.eventType === 'download') {
          entry.downloads += 1;
        } else if (ev.eventType === 'cta_click') {
          entry.ctaClicks += 1;
        }
      }

      for (const sub of store.submissions) {
        const entry = ensureEntry(sub.resourceId, sub.resourceSlug, sub.resourceTitle);
        entry.submissions += 1;
        const src = sub.utmSource || 'direct / unknown';
        entry.sourceCounts.set(src, (entry.sourceCounts.get(src) || 0) + 1);
        globalSourceMap.set(src, (globalSourceMap.get(src) || 0) + 1);
      }

      let totalViews = 0;
      let totalDownloads = 0;
      let totalCtaClicks = 0;
      const totalSubmissions = store.submissions.length;
      const byResource: any[] = [];
      for (const entry of resourceMap.values()) {
        totalViews += entry.views;
        totalDownloads += entry.downloads;
        totalCtaClicks += entry.ctaClicks;
        const uniqueCount = entry.visitorIds.size;
        byResource.push({
          resourceId: entry.resourceId,
          resourceSlug: entry.resourceSlug,
          resourceTitle: entry.resourceTitle,
          views: entry.views,
          uniqueVisitors: uniqueCount,
          downloads: entry.downloads,
          ctaClicks: entry.ctaClicks,
          submissions: entry.submissions,
          conversionRate: uniqueCount > 0 ? Math.round((entry.submissions / uniqueCount) * 1000) / 10 : 0,
          utmSources: Array.from(entry.sourceCounts.entries() as Iterable<[string, number]>)
            .map(([source, count]) => ({ source, count }))
            .sort((a, b) => b.count - a.count),
        });
      }
      byResource.sort((a, b) => b.submissions - a.submissions || b.uniqueVisitors - a.uniqueVisitors);
      const globalUnique = globalVisitorKeys.size;
      const bySource = Array.from(globalSourceMap.entries())
        .map(([source, submissions]) => ({ source, submissions }))
        .sort((a, b) => b.submissions - a.submissions);

      return sendJson(res, 200, {
        ok: true,
        totals: {
          views: totalViews,
          uniqueVisitors: globalUnique,
          downloads: totalDownloads,
          ctaClicks: totalCtaClicks,
          submissions: totalSubmissions,
          conversionRate: globalUnique > 0 ? Math.round((totalSubmissions / globalUnique) * 1000) / 10 : 0,
        },
        byResource,
        bySource,
      });
    }

    // 10b. Admin Calculator Link Click Analytics: GET /api/admin/calculator-clicks
    if (pathname === '/api/admin/calculator-clicks' && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const store = await readLeadsStore();
      const summary = buildCalculatorClicksAnalytics(store, {
        timeframe: urlObj.searchParams.get('timeframe') || '30d',
        from: urlObj.searchParams.get('from') || undefined,
        to: urlObj.searchParams.get('to') || undefined,
        source: urlObj.searchParams.get('source') || 'all',
        country: urlObj.searchParams.get('country') || 'all',
      });
      return sendJson(res, 200, { ok: true, ...summary });
    }

    // 10c. Admin Calculator Tracking Settings: PATCH /api/admin/calculator-clicks/settings
    if (pathname === '/api/admin/calculator-clicks/settings' && method === 'PATCH') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 503, { ok: false, error: getVercelBlobMissingMessage() });
      }
      const body = await readJsonBody(req, 4096);
      if (typeof body?.trackingEnabled !== 'boolean') {
        return sendJson(res, 400, { ok: false, error: 'trackingEnabled boolean is required.' });
      }
      const store = await readLeadsStore();
      store.calculatorTrackingEnabled = body.trackingEnabled;
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, trackingEnabled: store.calculatorTrackingEnabled });
    }

    // 10d. Admin Clear Calculator Click Logs: DELETE /api/admin/calculator-clicks
    if (pathname === '/api/admin/calculator-clicks' && method === 'DELETE') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 503, { ok: false, error: getVercelBlobMissingMessage() });
      }
      const store = await readLeadsStore();
      store.linkClicks = [];
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true });
    }

    // 11. Admin CSV Export: GET /api/admin/export-csv
    if (pathname === '/api/admin/export-csv' && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const store = await readLeadsStore();
      const resourceId = urlObj.searchParams.get('resourceId') || undefined;
      let items = [...store.submissions];
      if (resourceId && resourceId !== 'all') {
        items = items.filter((s) => s.resourceId === resourceId);
      }
      items.sort(
        (a, b) =>
          Date.parse(b.lastRequestedAt || b.createdAt) -
          Date.parse(a.lastRequestedAt || a.createdAt)
      );
      const csv = buildSubmissionsCsv(items);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="appsian-leads-${new Date().toISOString().slice(0, 10)}.csv"`
      );
      return res.end(csv);
    }

    // 11b. Admin Founding Pilot Referrals Dashboard: GET /api/admin/referrals
    if (pathname === '/api/admin/referrals' && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const store = await readLeadsStore();
      const participantSubIds = new Set(store.pilotParticipants.map((p) => p.submissionId));
      const unapprovedPilotSubmissions = store.submissions
        .filter(
          (s) =>
            (s.bookingType === 'founding_pilot' ||
              s.submissionType === 'founding_pilot' ||
              s.resourceId === '__booking_founding_pilot__') &&
            !participantSubIds.has(s.id)
        )
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      return sendJson(res, 200, {
        ok: true,
        overview: {
          totalReferralApplications: store.referrals.length,
          pendingReferrals: store.referrals.filter((r) => r.status === 'pending').length,
          approvedReferrals: store.referrals.filter((r) =>
            ['approved', 'onboarding', 'active'].includes(r.status)
          ).length,
          successfulReferrals: store.referrals.filter((r) => r.status === 'successful').length,
          rejectedReferrals: store.referrals.filter((r) => r.status === 'rejected').length,
          totalRewardMonthsEarned: store.referrals.reduce(
            (sum, r) => sum + (r.rewardCredited ? r.additionalPilotMonthsGranted || 0 : 0),
            0
          ),
          totalPilotExtensionsGrantedDays: store.referrals.reduce(
            (sum, r) => sum + (r.rewardCredited ? r.additionalPilotDaysGranted || 0 : 0),
            0
          ),
          activeParticipantsCount: store.pilotParticipants.filter((p) =>
            ['approved', 'onboarding', 'active'].includes(p.status)
          ).length,
        },
        participants: [...store.pilotParticipants].sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
        ),
        referrals: [...store.referrals].sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
        ),
        rewardTransactions: [...store.rewardTransactions].sort(
          (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
        ),
        auditLog: [...store.referralAuditLog].slice(0, 200),
        unapprovedPilotSubmissions,
      });
    }

    // 11c. Admin Approve Pilot Participant: POST /api/admin/referrals/participants/approve
    if (pathname === '/api/admin/referrals/participants/approve' && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const body = await readJsonBody(req, 20480);
      const submissionId = String(body?.submissionId || '').trim();
      if (!/^sub_[a-f0-9]{16,64}$/.test(submissionId)) {
        return sendJson(res, 400, { ok: false, error: 'Invalid submission ID.' });
      }
      const activateImmediately = body?.activateImmediately === true;
      const startDate = typeof body?.startDate === 'string' ? body.startDate.trim() : undefined;

      const store = await readLeadsStore();
      const sub = store.submissions.find((s) => s.id === submissionId);
      if (!sub) return sendJson(res, 400, { ok: false, error: 'Founding Pilot submission not found.' });

      const existing = store.pilotParticipants.find((p) => p.submissionId === sub.id);
      if (existing) {
        return sendJson(res, 200, { ok: true, participant: existing, created: false });
      }

      const linkedReferral = sub.referralId
        ? store.referrals.find((r) => r.id === sub.referralId)
        : undefined;
      if (linkedReferral && linkedReferral.status === 'rejected' && linkedReferral.abuseFlags.length > 0) {
        return sendJson(res, 400, {
          ok: false,
          error: 'This application has unresolved referral abuse flags. Resolve the referral dispute first before approving.',
        });
      }

      const nextStatus: ParticipantStatus = activateImmediately ? 'active' : 'approved';
      const participant = createParticipantFromSubmission(store, sub, {
        status: nextStatus,
        startDate: startDate || null,
        isReferred: Boolean(linkedReferral && linkedReferral.status !== 'rejected'),
        referredByParticipantId: linkedReferral?.referrerParticipantId,
        referredByCode: linkedReferral?.referralCode,
      });

      const nowIso = new Date().toISOString();
      if (linkedReferral && linkedReferral.status !== 'rejected') {
        linkedReferral.referredParticipantId = participant.id;
        linkedReferral.status = activateImmediately ? 'active' : 'approved';
        linkedReferral.approvedAt = linkedReferral.approvedAt || nowIso;
        if (activateImmediately) {
          linkedReferral.pilotActivationDate = linkedReferral.pilotActivationDate || nowIso;
          linkedReferral.referredPilotStartDate = participant.pilotStartDate;
          linkedReferral.referredPilotEndDate = participant.pilotEndDate;
        }
        linkedReferral.updatedAt = nowIso;
      }

      appendAudit(store, {
        action: activateImmediately ? 'participant_approved_and_live' : 'participant_approved',
        participantId: participant.id,
        referralId: linkedReferral?.id,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Approved ${participant.businessName} for Founding Pilot (code ${participant.referralCode})`,
      });
      await writeLeadsStore(store);

      await notifyParticipantOnboarding(
        participant,
        participant.isReferredParticipant,
        getRequestOrigin(req)
      );
      return sendJson(res, 200, { ok: true, participant, created: true });
    }

    // 11d. Admin Activate Participant: POST /api/admin/referrals/participants/:id/activate
    const actMatch = pathname.match(/^\/api\/admin\/referrals\/participants\/([^/]+)\/activate$/);
    if (actMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const participantId = decodeURIComponent(actMatch[1]).trim();
      const body = await readJsonBody(req, 10240);
      const store = await readLeadsStore();
      const participant = store.pilotParticipants.find((p) => p.id === participantId);
      if (!participant) return sendJson(res, 400, { ok: false, error: 'Pilot participant not found.' });

      const nowIso = new Date().toISOString();
      const rawStart = typeof body?.startDate === 'string' ? body.startDate.trim() : '';
      const start =
        rawStart && parseUtcDateString(rawStart)
          ? rawStart
          : participant.pilotStartDate || toUtcDateString();
      const baseEnd = addCalendarDays(start, (participant.basePilotDays || 30) - 1);
      const effectiveEnd = addCalendarDays(baseEnd, participant.earnedExtensionDays || 0);

      participant.status = 'active';
      participant.referralCodeActive = true;
      participant.pilotStartDate = start;
      participant.basePilotEndDate = baseEnd;
      participant.pilotEndDate = effectiveEnd;
      participant.activatedAt = participant.activatedAt || nowIso;
      participant.updatedAt = nowIso;

      const ref = store.referrals.find((r) => r.referredParticipantId === participant.id);
      if (ref && ref.status !== 'rejected' && ref.status !== 'successful') {
        ref.status = 'active';
        ref.pilotActivationDate = ref.pilotActivationDate || nowIso;
        ref.referredPilotStartDate = start;
        ref.referredPilotEndDate = effectiveEnd;
        ref.updatedAt = nowIso;
      }

      appendAudit(store, {
        action: 'participant_activated',
        participantId: participant.id,
        referralId: ref?.id,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Marked ${participant.businessName} live (${start} → ${effectiveEnd})`,
      });
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, participant });
    }

    // 11e. Admin Toggle Participant Code: POST /api/admin/referrals/participants/:id/toggle-code
    const toggleMatch = pathname.match(/^\/api\/admin\/referrals\/participants\/([^/]+)\/toggle-code$/);
    if (toggleMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const participantId = decodeURIComponent(toggleMatch[1]).trim();
      const body = await readJsonBody(req, 10240);
      const active = Boolean(body?.active);
      const store = await readLeadsStore();
      const participant = store.pilotParticipants.find((p) => p.id === participantId);
      if (!participant) return sendJson(res, 400, { ok: false, error: 'Pilot participant not found.' });

      participant.referralCodeActive = active;
      participant.updatedAt = new Date().toISOString();
      appendAudit(store, {
        action: active ? 'referral_code_enabled' : 'referral_code_disabled',
        participantId: participant.id,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `${active ? 'Enabled' : 'Disabled'} referral code ${participant.referralCode} for ${participant.businessName}`,
      });
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, participant });
    }

    // 11f. Admin Referral Status Update: POST /api/admin/referrals/:id/status
    const refStatusMatch = pathname.match(/^\/api\/admin\/referrals\/([^/]+)\/status$/);
    if (refStatusMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const referralId = decodeURIComponent(refStatusMatch[1]).trim();
      const body = await readJsonBody(req, 20480);
      const status = String(body?.status || '').trim();
      if (!['approved', 'onboarding', 'active', 'rejected'].includes(status)) {
        return sendJson(res, 400, { ok: false, error: 'Unsupported referral status transition.' });
      }
      const rejectionReason = typeof body?.rejectionReason === 'string' ? body.rejectionReason : '';
      const startDate = typeof body?.startDate === 'string' ? body.startDate.trim() : '';

      const store = await readLeadsStore();
      const referral = store.referrals.find((r) => r.id === referralId);
      if (!referral) return sendJson(res, 400, { ok: false, error: 'Referral record not found.' });
      if (referral.status === 'successful' || referral.rewardCredited) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Cannot alter a confirmed successful referral directly. Revoke the credited reward first.',
        });
      }
      if (status !== 'rejected' && referral.abuseFlags.length > 0 && referral.status === 'rejected') {
        return sendJson(res, 400, { ok: false, error: 'Resolve flagged referral dispute before approving.' });
      }

      const nowIso = new Date().toISOString();
      let newlyCreatedParticipant: PilotParticipantRecord | null = null;
      let referredParticipant = referral.referredParticipantId
        ? store.pilotParticipants.find((p) => p.id === referral.referredParticipantId)
        : store.pilotParticipants.find((p) => p.submissionId === referral.referredSubmissionId);

      if (status === 'rejected') {
        referral.status = 'rejected';
        referral.pilotEligibility = 'ineligible';
        referral.rejectedAt = nowIso;
        referral.rejectionReason = rejectionReason.trim() || 'Rejected by admin';
        referral.updatedAt = nowIso;
        if (referredParticipant) {
          referredParticipant.status = 'rejected';
          referredParticipant.referralCodeActive = false;
          referredParticipant.updatedAt = nowIso;
        }
        appendAudit(store, {
          action: 'referral_rejected',
          referralId: referral.id,
          participantId: referredParticipant?.id,
          actorEmail: authResult.user.email || ADMIN_EMAIL,
          summary: `Rejected referral for ${referral.referredBusinessName}: ${referral.rejectionReason}`,
        });
        await writeLeadsStore(store);
        return sendJson(res, 200, { ok: true, referral, newlyCreatedParticipant: null });
      }

      if (!referredParticipant) {
        const sub = store.submissions.find((s) => s.id === referral.referredSubmissionId);
        if (!sub) return sendJson(res, 400, { ok: false, error: 'Linked referred submission not found.' });
        referredParticipant = createParticipantFromSubmission(store, sub, {
          status: status as ParticipantStatus,
          startDate: startDate || null,
          isReferred: true,
          referredByParticipantId: referral.referrerParticipantId,
          referredByCode: referral.referralCode,
        });
        newlyCreatedParticipant = referredParticipant;
        referral.referredParticipantId = referredParticipant.id;
      } else {
        referredParticipant.status = status as ParticipantStatus;
        referredParticipant.referralCodeActive = true;
        referredParticipant.updatedAt = nowIso;
        if (status === 'active') {
          const start =
            startDate && parseUtcDateString(startDate)
              ? startDate
              : referredParticipant.pilotStartDate || toUtcDateString();
          const baseEnd = addCalendarDays(start, (referredParticipant.basePilotDays || 30) - 1);
          const effEnd = addCalendarDays(baseEnd, referredParticipant.earnedExtensionDays || 0);
          referredParticipant.pilotStartDate = start;
          referredParticipant.basePilotEndDate = baseEnd;
          referredParticipant.pilotEndDate = effEnd;
          referredParticipant.activatedAt = referredParticipant.activatedAt || nowIso;
        }
      }

      referral.status = status as ReferralStatus;
      referral.pilotEligibility = 'eligible_1_month';
      if (status === 'approved') referral.approvedAt = referral.approvedAt || nowIso;
      if (status === 'onboarding') {
        referral.approvedAt = referral.approvedAt || nowIso;
        referral.onboardingAt = referral.onboardingAt || nowIso;
      }
      if (status === 'active') {
        referral.approvedAt = referral.approvedAt || nowIso;
        referral.onboardingAt = referral.onboardingAt || nowIso;
        referral.pilotActivationDate = referral.pilotActivationDate || nowIso;
        referral.referredPilotStartDate = referredParticipant.pilotStartDate;
        referral.referredPilotEndDate = referredParticipant.pilotEndDate;
      }
      referral.updatedAt = nowIso;

      appendAudit(store, {
        action: `referral_${status}`,
        referralId: referral.id,
        participantId: referredParticipant.id,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Updated referral for ${referral.referredBusinessName} to "${status}"`,
      });
      await writeLeadsStore(store);

      if (newlyCreatedParticipant) {
        await notifyParticipantOnboarding(newlyCreatedParticipant, true, getRequestOrigin(req));
      }
      return sendJson(res, 200, { ok: true, referral, newlyCreatedParticipant });
    }

    // 11g. Admin Confirm Successful Referral & Credit +1 Month: POST /api/admin/referrals/:id/confirm
    const confirmMatch = pathname.match(/^\/api\/admin\/referrals\/([^/]+)\/confirm$/);
    if (confirmMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const referralId = decodeURIComponent(confirmMatch[1]).trim();
      const body = await readJsonBody(req, 10240);
      const startDateIfNotLive =
        typeof body?.startDateIfNotLive === 'string' ? body.startDateIfNotLive.trim() : undefined;

      const store = await readLeadsStore();
      const referral = store.referrals.find((r) => r.id === referralId);
      if (!referral) return sendJson(res, 400, { ok: false, error: 'Referral record not found.' });
      const referrer = store.pilotParticipants.find((p) => p.id === referral.referrerParticipantId);
      if (!referrer) return sendJson(res, 400, { ok: false, error: 'Referrer participant record not found.' });
      if (referral.status === 'rejected') {
        return sendJson(res, 400, {
          ok: false,
          error: 'Rejected or flagged referrals cannot be marked successful. Resolve any dispute first.',
        });
      }

      const idempotencyKey = `credit::${referral.id}`;
      const existingCreditTx = store.rewardTransactions.find(
        (tx) => tx.idempotencyKey === idempotencyKey && tx.type === 'credit'
      );
      if (referral.status === 'successful' || referral.rewardCredited || existingCreditTx) {
        return sendJson(res, 200, {
          ok: true,
          alreadyProcessed: true,
          referral,
          referrer,
          transaction: existingCreditTx || null,
        });
      }

      const nowIso = new Date().toISOString();
      let referredParticipant = referral.referredParticipantId
        ? store.pilotParticipants.find((p) => p.id === referral.referredParticipantId)
        : store.pilotParticipants.find((p) => p.submissionId === referral.referredSubmissionId);
      if (!referredParticipant) {
        const sub = store.submissions.find((s) => s.id === referral.referredSubmissionId);
        if (sub) {
          referredParticipant = createParticipantFromSubmission(store, sub, {
            status: 'active',
            startDate: startDateIfNotLive || toUtcDateString(),
            isReferred: true,
            referredByParticipantId: referrer.id,
            referredByCode: referral.referralCode,
          });
          referral.referredParticipantId = referredParticipant.id;
        }
      } else if (referredParticipant.status !== 'active') {
        const start =
          startDateIfNotLive && parseUtcDateString(startDateIfNotLive)
            ? startDateIfNotLive
            : referredParticipant.pilotStartDate || toUtcDateString();
        const baseEnd = addCalendarDays(start, (referredParticipant.basePilotDays || 30) - 1);
        const effEnd = addCalendarDays(baseEnd, referredParticipant.earnedExtensionDays || 0);
        referredParticipant.status = 'active';
        referredParticipant.referralCodeActive = true;
        referredParticipant.pilotStartDate = start;
        referredParticipant.basePilotEndDate = baseEnd;
        referredParticipant.pilotEndDate = effEnd;
        referredParticipant.activatedAt = referredParticipant.activatedAt || nowIso;
        referredParticipant.updatedAt = nowIso;
      }

      const prevEndDate = referrer.pilotEndDate;
      let newEndDate: string | null = prevEndDate;
      if (prevEndDate) {
        newEndDate = addCalendarDays(prevEndDate, 30);
      } else if (referrer.pilotStartDate) {
        const base =
          referrer.basePilotEndDate ||
          addCalendarDays(referrer.pilotStartDate, (referrer.basePilotDays || 30) - 1);
        newEndDate = addCalendarDays(base, (referrer.earnedExtensionDays || 0) + 30);
      }

      referrer.successfulReferralsCount = (referrer.successfulReferralsCount || 0) + 1;
      referrer.earnedExtensionMonths = (referrer.earnedExtensionMonths || 0) + 1;
      referrer.earnedExtensionDays = (referrer.earnedExtensionDays || 0) + 30;
      referrer.pilotEndDate = newEndDate;
      referrer.updatedAt = nowIso;

      const tx: RewardTransactionRecord = {
        id: `rtx_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        referralId: referral.id,
        referrerParticipantId: referrer.id,
        referrerBusinessName: referrer.businessName,
        referredBusinessName: referral.referredBusinessName,
        type: 'credit',
        monthsDelta: 1,
        daysDelta: 30,
        previousEndDate: prevEndDate,
        newEndDate,
        reason: `Successful referral live confirmation (${referral.referredBusinessName})`,
        performedBy: authResult.user.email || ADMIN_EMAIL,
        idempotencyKey,
        createdAt: nowIso,
      };
      store.rewardTransactions.unshift(tx);

      referral.status = 'successful';
      referral.pilotEligibility = 'eligible_1_month';
      referral.approvedAt = referral.approvedAt || nowIso;
      referral.onboardingAt = referral.onboardingAt || nowIso;
      referral.pilotActivationDate = referral.pilotActivationDate || nowIso;
      referral.referredPilotStartDate =
        referral.referredPilotStartDate || referredParticipant?.pilotStartDate || null;
      referral.referredPilotEndDate =
        referral.referredPilotEndDate || referredParticipant?.pilotEndDate || null;
      referral.successfulReferralDate = nowIso;
      referral.rewardCredited = true;
      referral.rewardTransactionId = tx.id;
      referral.additionalPilotMonthsGranted = 1;
      referral.additionalPilotDaysGranted = 30;
      referral.updatedAt = nowIso;

      appendAudit(store, {
        action: 'referral_confirmed_successful',
        referralId: referral.id,
        participantId: referrer.id,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Confirmed successful referral (${referral.referredBusinessName}) and credited +1 month (+30 days) to ${referrer.businessName}. New end date: ${newEndDate || 'pending start'}`,
        details: { previousEndDate: prevEndDate, newEndDate, txId: tx.id },
      });
      await writeLeadsStore(store);

      await notifyReferralSuccessfulReward(
        referrer,
        referral.referredBusinessName,
        getRequestOrigin(req)
      );
      return sendJson(res, 200, { ok: true, alreadyProcessed: false, referral, referrer, transaction: tx });
    }

    // 11h. Admin Revoke Referral Reward: POST /api/admin/referrals/:id/revoke
    const revokeMatch = pathname.match(/^\/api\/admin\/referrals\/([^/]+)\/revoke$/);
    if (revokeMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const referralId = decodeURIComponent(revokeMatch[1]).trim();
      const body = await readJsonBody(req, 10240);
      const cleanReason = String(body?.reason || '').trim();
      if (!cleanReason) {
        return sendJson(res, 400, { ok: false, error: 'A reason is required to revoke or correct a credited reward.' });
      }

      const store = await readLeadsStore();
      const referral = store.referrals.find((r) => r.id === referralId);
      if (!referral) return sendJson(res, 400, { ok: false, error: 'Referral record not found.' });
      if (!referral.rewardCredited) {
        return sendJson(res, 400, { ok: false, error: 'This referral does not currently have an active credited reward.' });
      }
      const referrer = store.pilotParticipants.find((p) => p.id === referral.referrerParticipantId);
      if (!referrer) return sendJson(res, 400, { ok: false, error: 'Referrer participant record not found.' });

      const nowIso = new Date().toISOString();
      const prevEndDate = referrer.pilotEndDate;
      referrer.successfulReferralsCount = Math.max(0, (referrer.successfulReferralsCount || 0) - 1);
      referrer.earnedExtensionMonths = Math.max(0, (referrer.earnedExtensionMonths || 0) - 1);
      referrer.earnedExtensionDays = Math.max(0, (referrer.earnedExtensionDays || 0) - 30);

      let newEndDate: string | null = prevEndDate;
      if (referrer.basePilotEndDate) {
        newEndDate = addCalendarDays(referrer.basePilotEndDate, referrer.earnedExtensionDays);
      } else if (prevEndDate) {
        newEndDate = addCalendarDays(prevEndDate, -30);
      }
      referrer.pilotEndDate = newEndDate;
      referrer.updatedAt = nowIso;

      const tx: RewardTransactionRecord = {
        id: `rtx_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        referralId: referral.id,
        referrerParticipantId: referrer.id,
        referrerBusinessName: referrer.businessName,
        referredBusinessName: referral.referredBusinessName,
        type: 'revoke',
        monthsDelta: -1,
        daysDelta: -30,
        previousEndDate: prevEndDate,
        newEndDate,
        reason: cleanReason,
        performedBy: authResult.user.email || ADMIN_EMAIL,
        idempotencyKey: `revoke::${referral.id}::${Date.now()}`,
        createdAt: nowIso,
      };
      store.rewardTransactions.unshift(tx);
      store.rewardTransactions = store.rewardTransactions.map((item) =>
        item.idempotencyKey === `credit::${referral.id}`
          ? { ...item, idempotencyKey: `${item.idempotencyKey}::revoked_${item.id}` }
          : item
      );

      referral.rewardCredited = false;
      referral.additionalPilotMonthsGranted = 0;
      referral.additionalPilotDaysGranted = 0;
      referral.status = 'rejected';
      referral.rejectedAt = nowIso;
      referral.rejectionReason = `Reward revoked: ${cleanReason}`;
      referral.updatedAt = nowIso;

      appendAudit(store, {
        action: 'reward_revoked',
        referralId: referral.id,
        participantId: referrer.id,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Revoked 1-month reward from ${referrer.businessName} for ${referral.referredBusinessName}: ${cleanReason}`,
        details: { previousEndDate: prevEndDate, newEndDate, txId: tx.id },
      });
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, referral, referrer, transaction: tx });
    }

    // 11i. Admin Resolve Referral Dispute: POST /api/admin/referrals/:id/resolve
    const resolveMatch = pathname.match(/^\/api\/admin\/referrals\/([^/]+)\/resolve$/);
    if (resolveMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) {
        return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      }
      const referralId = decodeURIComponent(resolveMatch[1]).trim();
      const body = await readJsonBody(req, 10240);
      const resolution = String(body?.resolution || '').trim();
      if (resolution !== 'clear_to_pending' && resolution !== 'confirm_reject') {
        return sendJson(res, 400, { ok: false, error: 'Invalid dispute resolution.' });
      }
      const cleanNote = String(body?.note || '').trim();
      if (!cleanNote) {
        return sendJson(res, 400, { ok: false, error: 'Please enter an audit note explaining this dispute resolution.' });
      }

      const store = await readLeadsStore();
      const referral = store.referrals.find((r) => r.id === referralId);
      if (!referral) return sendJson(res, 400, { ok: false, error: 'Referral record not found.' });
      if (referral.rewardCredited) {
        return sendJson(res, 400, { ok: false, error: 'Cannot alter dispute on an already rewarded referral.' });
      }

      const nowIso = new Date().toISOString();
      if (resolution === 'clear_to_pending') {
        referral.status = 'pending';
        referral.pilotEligibility = 'eligible_1_month';
        referral.rejectedAt = null;
        referral.rejectionReason = '';
        referral.abuseFlags = [];
        referral.adminNotes = cleanNote;
      } else {
        referral.status = 'rejected';
        referral.pilotEligibility = 'ineligible';
        referral.rejectedAt = referral.rejectedAt || nowIso;
        referral.rejectionReason = cleanNote;
        referral.adminNotes = cleanNote;
      }
      referral.updatedAt = nowIso;

      appendAudit(store, {
        action: 'dispute_resolved',
        referralId: referral.id,
        participantId: referral.referrerParticipantId,
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Resolved dispute (${resolution}) for ${referral.referredBusinessName}: ${cleanNote}`,
      });
      await writeLeadsStore(store);
      return sendJson(res, 200, { ok: true, referral });
    }

    // ---------------- VOICE AGENT DEMO BUILDER ROUTES ----------------

    // Public Demo Config: GET /api/public/demos/:slug
    const pubDemoMatch = pathname.match(/^\/api\/public\/demos\/([^/]+)$/);
    if (pubDemoMatch && method === 'GET') {
      const slug = decodeURIComponent(pubDemoMatch[1]).trim().toLowerCase();
      if (!slug || validateDemoSlug(slug) !== null) {
        return sendJson(res, 404, { ok: false, reason: 'not_found', error: 'This demo is not available.' });
      }
      const store = await readDemosStore();
      const demo = store.demos.find((d) => d.slug === slug);
      if (!demo) {
        return sendJson(res, 404, { ok: false, reason: 'not_found', error: 'This demo is not available.' });
      }
      const effective = getEffectiveDemoStatus(demo);
      if (effective !== 'published') {
        const status = effective === 'revoked' || effective === 'expired' ? 410 : 404;
        return sendJson(res, status, {
          ok: false,
          reason: effective,
          error:
            effective === 'revoked'
              ? 'This demo link has been revoked.'
              : effective === 'expired'
              ? 'This demo link has expired.'
              : 'This demo is not available.',
        });
      }
      return sendJson(res, 200, {
        ok: true,
        demo: {
          id: demo.id,
          businessName: demo.businessName,
          slug: demo.slug,
          headline: demo.headline || '',
          provider: demo.provider,
          assistantId: demo.assistantId,
          publicConfig: buildPublicDemoConfig(demo),
          showCta: Boolean(demo.showCta),
          ctaText: demo.ctaText || 'Get Your AI Receptionist Like This',
          ctaUrl: demo.ctaUrl || '',
        },
      });
    }

    // Public Retell Web Call Session: POST /api/public/demos/:slug/retell-web-call
    const pubRetellMatch = pathname.match(/^\/api\/public\/demos\/([^/]+)\/retell-web-call$/);
    if (pubRetellMatch && method === 'POST') {
      if (isBotUserAgent(req.headers['user-agent'])) {
        return sendJson(res, 403, { ok: false, error: 'Automated requests are not permitted.' });
      }
      const slug = decodeURIComponent(pubRetellMatch[1]).trim().toLowerCase();
      if (!checkVercelRetellRateLimit(getClientIp(req), slug)) {
        return sendJson(res, 429, {
          ok: false,
          error: 'Too many demo call attempts. Please wait a minute and try again.',
        });
      }
      try {
        const result = await createVercelRetellWebCallSession({ slug, allowUnpublished: false });
        if (result.ok === false) {
          return sendJson(res, result.status, { ok: false, error: result.error });
        }
        return sendJson(res, 200, { ok: true, session: result.session });
      } catch (err: any) {
        return sendJson(res, 502, {
          ok: false,
          error: err?.message || 'Failed to initialize Retell web call.',
        });
      }
    }

    // Public Demo Event: POST /api/public/demos/:slug/events
    const pubDemoEvMatch = pathname.match(/^\/api\/public\/demos\/([^/]+)\/events$/);
    if (pubDemoEvMatch && method === 'POST') {
      const slug = decodeURIComponent(pubDemoEvMatch[1]).trim().toLowerCase();
      const body = await readJsonBody(req, 8192);
      const eventType = String(body?.eventType || '').trim() as DemoEventType;
      if (!ALLOWED_DEMO_EVENT_TYPES.includes(eventType)) {
        return sendJson(res, 400, { ok: false, error: 'Unsupported demo event type.' });
      }
      if (isBotUserAgent(req.headers['user-agent'])) {
        return sendJson(res, 200, { ok: true, ignored: 'bot' });
      }
      const clientIp = getClientIp(req);
      if (!checkVercelDemoEventRateLimit(clientIp, slug, eventType)) {
        return sendJson(res, 429, { ok: false, error: 'Too many events recorded.' });
      }
      const store = await readDemosStore();
      const demo = store.demos.find((d) => d.slug === slug);
      if (!demo || getEffectiveDemoStatus(demo) !== 'published') {
        return sendJson(res, 404, { ok: false, error: 'Demo unavailable.' });
      }
      const safeReason =
        typeof body?.reasonCode === 'string'
          ? body.reasonCode.replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 60)
          : '';
      const timeZone =
        typeof body?.timeZone === 'string' ? body.timeZone.slice(0, 80) : undefined;
      const deviceType = parseVercelDemoDeviceType(req.headers['user-agent']);
      const location = resolveVercelDemoLocation(req.headers, timeZone);
      store.events.unshift({
        id: `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`,
        demoId: demo.id,
        slug: demo.slug,
        eventType,
        createdAt: new Date().toISOString(),
        metadata: {
          provider: demo.provider,
          ...(safeReason ? { reasonCode: safeReason } : {}),
          ...(deviceType ? { deviceType } : {}),
          countryCode: location.countryCode,
          countryName: location.countryName,
          ...(location.city ? { city: location.city } : {}),
          ...(location.region ? { region: location.region } : {}),
          location: location.location,
        },
      });
      await writeDemosStore(store);

      const settings = store.notificationSettings;
      const shouldNotify =
        Boolean(settings?.telegramEnabled) &&
        !demo.telegramAlertsMuted &&
        ((eventType === 'page_view' && Boolean(settings?.notifyOnView)) ||
          (eventType === 'demo_started' && Boolean(settings?.notifyOnPlay)));
      if (shouldNotify && (eventType === 'page_view' || eventType === 'demo_started')) {
        try {
          await sendVercelDemoTelegramAlert({
            eventType,
            businessName: String(demo.businessName || demo.slug),
            slug: String(demo.slug),
            provider: String(demo.provider || 'vapi'),
            location,
            deviceType,
            clientIp,
            origin: getRequestOrigin(req),
          });
        } catch {
          // Never fail analytics tracking because of Telegram delivery issues
        }
      }

      return sendJson(res, 200, { ok: true, recorded: true });
    }

    // Admin Demos List: GET /api/admin/demos
    if (pathname === '/api/admin/demos' && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      const store = await readDemosStore();
      const analyticsMap = computeDemoAnalyticsMap(store.events);
      const demos = [...store.demos]
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .map((d) => sanitizeDemoForAdmin(d, analyticsMap));
      return sendJson(res, 200, {
        ok: true,
        demos,
        auditLog: [...store.auditLog].slice(0, 120),
        notificationSettings: store.notificationSettings,
        telegramConfigured: isVercelDemoTelegramConfigured(),
      });
    }

    // Admin Demo Preview: GET /api/admin/demos/preview/:slug
    const adminPreviewMatch = pathname.match(/^\/api\/admin\/demos\/preview\/([^/]+)$/);
    if (adminPreviewMatch && method === 'GET') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      const slug = decodeURIComponent(adminPreviewMatch[1]).trim().toLowerCase();
      const store = await readDemosStore();
      const demo = store.demos.find((d) => d.slug === slug);
      if (!demo) return sendJson(res, 404, { ok: false, error: 'Demo not found.' });
      return sendJson(res, 200, {
        ok: true,
        demo: {
          id: demo.id,
          businessName: demo.businessName,
          slug: demo.slug,
          headline: demo.headline || '',
          provider: demo.provider,
          assistantId: demo.assistantId,
          publicConfig: buildPublicDemoConfig(demo, { previewMode: true }),
          showCta: Boolean(demo.showCta),
          ctaText: demo.ctaText || 'Get Your AI Receptionist Like This',
          ctaUrl: demo.ctaUrl || '',
        },
      });
    }

    // Admin Demo Preview Retell Web Call Session: POST /api/admin/demos/preview/:slug/retell-web-call
    const adminRetellPreviewMatch = pathname.match(
      /^\/api\/admin\/demos\/preview\/([^/]+)\/retell-web-call$/
    );
    if (adminRetellPreviewMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      const slug = decodeURIComponent(adminRetellPreviewMatch[1]).trim().toLowerCase();
      try {
        const result = await createVercelRetellWebCallSession({ slug, allowUnpublished: true });
        if (result.ok === false) {
          return sendJson(res, result.status, { ok: false, error: result.error });
        }
        return sendJson(res, 200, { ok: true, session: result.session });
      } catch (err: any) {
        return sendJson(res, 502, {
          ok: false,
          error: err?.message || 'Failed to initialize Retell preview web call.',
        });
      }
    }

    // Admin Demo Notification Settings (must match BEFORE /api/admin/demos/:id)
    if (pathname === '/api/admin/demos/settings' && (method === 'GET' || method === 'PATCH')) {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      if (method === 'GET') {
        const store = await readDemosStore();
        return sendJson(res, 200, {
          ok: true,
          settings: store.notificationSettings,
          telegramConfigured: isVercelDemoTelegramConfigured(),
        });
      }
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 503, { ok: false, error: 'Vercel Blob storage is not configured.' });
      }
      const b = await readJsonBody(req, 4096);
      const store = await readDemosStore();
      const prev = store.notificationSettings;
      const next: DemoNotificationSettings = {
        telegramEnabled:
          typeof b?.telegramEnabled === 'boolean' ? b.telegramEnabled : prev.telegramEnabled,
        notifyOnView: typeof b?.notifyOnView === 'boolean' ? b.notifyOnView : prev.notifyOnView,
        notifyOnPlay: typeof b?.notifyOnPlay === 'boolean' ? b.notifyOnPlay : prev.notifyOnPlay,
        updatedAt: new Date().toISOString(),
        updatedBy: authResult.user.email || ADMIN_EMAIL,
      };
      store.notificationSettings = next;
      await writeDemosStore(store);
      return sendJson(res, 200, {
        ok: true,
        settings: next,
        telegramConfigured: isVercelDemoTelegramConfigured(),
      });
    }

    if (pathname === '/api/admin/demos/settings/test-telegram' && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      if (!isVercelDemoTelegramConfigured()) {
        return sendJson(res, 400, {
          ok: false,
          error:
            'Telegram is not configured. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to your Vercel environment variables.',
        });
      }
      const now = Date.now();
      const key = (authResult.user.email || 'admin').toLowerCase();
      if (now - (vercelDemoTelegramTestCooldown.get(key) || 0) < 15 * 1000) {
        return sendJson(res, 429, {
          ok: false,
          error: 'Please wait a few seconds before sending another test notification.',
        });
      }
      vercelDemoTelegramTestCooldown.set(key, now);
      const store = await readDemosStore();
      const s = store.notificationSettings;
      const origin = getRequestOrigin(req);
      const safeOrigin = /^https?:\/\/[^/\s]+/i.test(origin.trim())
        ? origin.trim().replace(/\/+$/, '')
        : '';
      const utcTime = new Date().toISOString().replace('T', ' ').slice(0, 19);
      const result = await postVercelDemoTelegramMessage([
        '✅ <b>Demo Telegram Alerts Connected</b>',
        `<b>Status:</b> ${s.telegramEnabled ? 'Enabled' : 'Paused (toggle on in Demo Analytics)'}`,
        `<b>On Demo Viewed:</b> ${s.notifyOnView ? 'On' : 'Off'}`,
        `<b>On Demo Played:</b> ${s.notifyOnPlay ? 'On' : 'Off'}`,
        ...(safeOrigin ? [`<b>Admin Panel:</b> ${escapeTelegramHtml(safeOrigin)}/admin`] : []),
        `<b>Sent:</b> ${escapeTelegramHtml(utcTime)} UTC`,
      ]);
      if (!result.ok) {
        return sendJson(res, 502, { ok: false, error: result.error || 'Failed to send test alert.' });
      }
      return sendJson(res, 200, { ok: true });
    }

    // Admin Demo Per-Demo Notification Override (does NOT unpublish live demos)
    const adminDemoNotifMatch = pathname.match(/^\/api\/admin\/demos\/([^/]+)\/notifications$/);
    if (adminDemoNotifMatch && method === 'PATCH') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      if (!hasVercelBlobConfig()) {
        return sendJson(res, 503, { ok: false, error: 'Vercel Blob storage is not configured.' });
      }
      const id = decodeURIComponent(adminDemoNotifMatch[1]).trim();
      const b = await readJsonBody(req, 4096);
      const muted = b?.muted === true;
      const store = await readDemosStore();
      const idx = store.demos.findIndex((d) => d.id === id);
      if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Demo not found.' });
      const existing = store.demos[idx];
      const updated = { ...existing, telegramAlertsMuted: muted };
      store.demos[idx] = updated;
      store.auditLog.unshift({
        id: `daud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        demoId: updated.id,
        action: muted ? 'demo_telegram_muted' : 'demo_telegram_unmuted',
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: muted
          ? `Muted Telegram alerts for "${updated.businessName}"`
          : `Enabled Telegram alerts for "${updated.businessName}"`,
        createdAt: new Date().toISOString(),
      });
      await writeDemosStore(store);
      return sendJson(res, 200, {
        ok: true,
        demo: sanitizeDemoForAdmin(updated, computeDemoAnalyticsMap(store.events)),
      });
    }

    // Admin Demo Detail / Update / Delete: /api/admin/demos/:id
    const adminDemoIdMatch = pathname.match(/^\/api\/admin\/demos\/([^/]+)$/);
    if (adminDemoIdMatch) {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      const id = decodeURIComponent(adminDemoIdMatch[1]).trim();
      const store = await readDemosStore();

      if (method === 'GET') {
        const demo = store.demos.find((d) => d.id === id);
        if (!demo) return sendJson(res, 404, { ok: false, error: 'Demo not found.' });
        const analyticsMap = computeDemoAnalyticsMap(store.events);
        const recentEvents = store.events
          .filter((e) => e.demoId === id)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, 120)
          .map((e) => ({
            id: e.id,
            demoId: e.demoId,
            eventType: e.eventType,
            createdAt: e.createdAt,
            metadata: {
              ...(e.metadata?.provider ? { provider: e.metadata.provider } : {}),
              ...(e.metadata?.reasonCode ? { reasonCode: e.metadata.reasonCode } : {}),
              ...(e.metadata?.deviceType ? { deviceType: e.metadata.deviceType } : {}),
              ...(e.metadata?.countryCode ? { countryCode: e.metadata.countryCode } : {}),
              ...(e.metadata?.countryName ? { countryName: e.metadata.countryName } : {}),
              ...(e.metadata?.city ? { city: e.metadata.city } : {}),
              ...(e.metadata?.region ? { region: e.metadata.region } : {}),
              ...(e.metadata?.location ? { location: e.metadata.location } : {}),
            },
          }));
        return sendJson(res, 200, {
          ok: true,
          demo: sanitizeDemoForAdmin(demo, analyticsMap),
          auditLog: store.auditLog.filter((a) => a.demoId === id).slice(0, 50),
          recentEvents,
          notificationSettings: store.notificationSettings,
          telegramConfigured: isVercelDemoTelegramConfigured(),
        });
      }

      if (method === 'PATCH') {
        const idx = store.demos.findIndex((d) => d.id === id);
        if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Demo not found.' });
        const existing = store.demos[idx];
        if (existing.status === 'revoked') {
          return sendJson(res, 400, { ok: false, error: 'Revoked demos cannot be edited.' });
        }
        const b = await readJsonBody(req, 30720);
        const businessName = String(b?.businessName || '').trim().slice(0, 140);
        const slug = String(b?.slug || '').trim().toLowerCase();
        if (!businessName) return sendJson(res, 400, { ok: false, error: 'Business name is required.' });
        const slugErr = validateDemoSlug(slug);
        if (slugErr) return sendJson(res, 400, { ok: false, error: slugErr });
        if (store.demos.some((d) => d.id !== id && d.slug === slug)) {
          return sendJson(res, 400, { ok: false, error: `Slug "${slug}" is already used by another demo.` });
        }
        const showCta = b?.showCta !== false;
        const ctaText = (String(b?.ctaText || '').trim() || 'Get Your AI Receptionist Like This').slice(0, 100);
        let ctaUrl = String(b?.ctaUrl || '').trim().slice(0, 1000);
        if (showCta || ctaUrl) {
          const check = validateSafeDemoHttpUrl(ctaUrl);
          if (!check.valid) return sendJson(res, 400, { ok: false, error: check.error || 'Invalid CTA URL.' });
          ctaUrl = check.normalized;
        }
        let expiresAt: string | null = null;
        if (b?.expiresAt && String(b.expiresAt).trim()) {
          const parsed = Date.parse(String(b.expiresAt).trim());
          if (Number.isNaN(parsed)) return sendJson(res, 400, { ok: false, error: 'Invalid expiry date.' });
          expiresAt = new Date(parsed).toISOString();
        }
        const provider = ALLOWED_DEMO_PROVIDERS.includes(b?.provider) ? b.provider : 'vapi';
        const publicApiKey = typeof b?.publicApiKey === 'string' ? b.publicApiKey.trim().slice(0, 300) : '';
        const privateApiKey = typeof b?.privateApiKey === 'string' ? b.privateApiKey.trim().slice(0, 500) : '';
        const nextSecret = privateApiKey
          ? encryptDemoSecretConfig({ apiKey: privateApiKey })
          : existing.provider === provider
          ? existing.secretConfigEncrypted
          : null;
        const wasPublished = existing.status === 'published';
        const slugChanged = existing.slug !== slug;
        const nowIso = new Date().toISOString();
        const updated = {
          ...existing,
          businessName,
          slug,
          headline: typeof b?.headline === 'string' ? b.headline.trim().slice(0, 240) : '',
          provider,
          assistantId: String(b?.assistantId || '').trim().slice(0, 180),
          publicConfig: publicApiKey ? { publicApiKey } : {},
          secretConfigEncrypted: nextSecret,
          hasSecretConfig: Boolean(nextSecret),
          clientId: typeof b?.clientId === 'string' && b.clientId.trim() ? b.clientId.trim().slice(0, 120) : null,
          showCta,
          ctaText,
          ctaUrl,
          expiresAt,
          status: wasPublished ? 'unpublished' : existing.status,
          updatedAt: nowIso,
        };
        store.demos[idx] = updated;
        store.auditLog.unshift({
          id: `daud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
          demoId: updated.id,
          action: wasPublished ? 'demo_auto_unpublished_on_edit' : 'demo_updated',
          actorEmail: authResult.user.email || ADMIN_EMAIL,
          summary: wasPublished
            ? `Updated "${updated.businessName}" (/demo/${updated.slug}) and automatically unpublished pending review`
            : `Updated demo "${updated.businessName}" (/demo/${updated.slug})`,
          createdAt: nowIso,
        });
        await writeDemosStore(store);
        return sendJson(res, 200, {
          ok: true,
          demo: sanitizeDemoForAdmin(updated, computeDemoAnalyticsMap(store.events)),
          autoUnpublished: wasPublished,
          slugChanged,
        });
      }

      if (method === 'DELETE') {
        const target = store.demos.find((d) => d.id === id);
        if (!target) return sendJson(res, 404, { ok: false, error: 'Demo not found.' });
        store.demos = store.demos.filter((d) => d.id !== id);
        store.events = store.events.filter((e) => e.demoId !== id);
        store.auditLog.unshift({
          id: `daud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
          demoId: id,
          action: 'demo_deleted',
          actorEmail: authResult.user.email || ADMIN_EMAIL,
          summary: `Deleted demo "${target.businessName}" (/demo/${target.slug})`,
          createdAt: new Date().toISOString(),
        });
        await writeDemosStore(store);
        return sendJson(res, 200, { ok: true });
      }
    }

    // Admin Demo Create: POST /api/admin/demos
    if (pathname === '/api/admin/demos' && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      const b = await readJsonBody(req, 30720);
      const businessName = String(b?.businessName || '').trim().slice(0, 140);
      const slug = String(b?.slug || '').trim().toLowerCase();
      if (!businessName) return sendJson(res, 400, { ok: false, error: 'Business name is required.' });
      const slugErr = validateDemoSlug(slug);
      if (slugErr) return sendJson(res, 400, { ok: false, error: slugErr });

      const store = await readDemosStore();
      if (store.demos.some((d) => d.slug === slug)) {
        return sendJson(res, 400, { ok: false, error: `A demo with slug "${slug}" already exists.` });
      }
      const showCta = b?.showCta !== false;
      const ctaText = (String(b?.ctaText || '').trim() || 'Get Your AI Receptionist Like This').slice(0, 100);
      let ctaUrl = String(b?.ctaUrl || '').trim().slice(0, 1000);
      if (showCta || ctaUrl) {
        const check = validateSafeDemoHttpUrl(ctaUrl);
        if (!check.valid) return sendJson(res, 400, { ok: false, error: check.error || 'Invalid CTA URL.' });
        ctaUrl = check.normalized;
      }
      let expiresAt: string | null = null;
      if (b?.expiresAt && String(b.expiresAt).trim()) {
        const parsed = Date.parse(String(b.expiresAt).trim());
        if (Number.isNaN(parsed)) return sendJson(res, 400, { ok: false, error: 'Invalid expiry date.' });
        expiresAt = new Date(parsed).toISOString();
      }
      const provider = ALLOWED_DEMO_PROVIDERS.includes(b?.provider) ? b.provider : 'vapi';
      const publicApiKey = typeof b?.publicApiKey === 'string' ? b.publicApiKey.trim().slice(0, 300) : '';
      const privateApiKey = typeof b?.privateApiKey === 'string' ? b.privateApiKey.trim().slice(0, 500) : '';
      const secretEnc = privateApiKey ? encryptDemoSecretConfig({ apiKey: privateApiKey }) : null;
      const nowIso = new Date().toISOString();
      const record = {
        id: `demo_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        businessName,
        slug,
        headline: typeof b?.headline === 'string' ? b.headline.trim().slice(0, 240) : '',
        provider,
        assistantId: String(b?.assistantId || '').trim().slice(0, 180),
        publicConfig: publicApiKey ? { publicApiKey } : {},
        secretConfigEncrypted: secretEnc,
        hasSecretConfig: Boolean(secretEnc),
        clientId: typeof b?.clientId === 'string' && b.clientId.trim() ? b.clientId.trim().slice(0, 120) : null,
        showCta,
        ctaText,
        ctaUrl,
        status: 'draft',
        publishedAt: null,
        expiresAt,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.demos.unshift(record);
      store.auditLog.unshift({
        id: `daud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        demoId: record.id,
        action: 'demo_created',
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `Created draft demo "${record.businessName}" (/demo/${record.slug})`,
        createdAt: nowIso,
      });
      await writeDemosStore(store);
      return sendJson(res, 201, {
        ok: true,
        demo: sanitizeDemoForAdmin(record, computeDemoAnalyticsMap(store.events)),
      });
    }

    // Admin Demo Publish / Unpublish / Revoke
    const adminDemoActionMatch = pathname.match(/^\/api\/admin\/demos\/([^/]+)\/(publish|unpublish|revoke)$/);
    if (adminDemoActionMatch && method === 'POST') {
      const authResult = await authenticateAdmin(req);
      if (authResult.ok === false) return sendJson(res, authResult.status, { ok: false, error: authResult.error });
      const id = decodeURIComponent(adminDemoActionMatch[1]).trim();
      const action = adminDemoActionMatch[2];
      const store = await readDemosStore();
      const idx = store.demos.findIndex((d) => d.id === id);
      if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Demo not found.' });
      const existing = store.demos[idx];
      const nowIso = new Date().toISOString();

      if (action === 'publish') {
        if (existing.status === 'revoked') {
          return sendJson(res, 400, { ok: false, error: 'Revoked demos cannot be republished.' });
        }
        if (!existing.businessName?.trim() || !existing.assistantId?.trim()) {
          return sendJson(res, 400, { ok: false, error: 'Business name and Assistant ID are required.' });
        }
        if (existing.provider === 'vapi') {
          if (!existing.publicConfig?.publicApiKey?.trim()) {
            return sendJson(res, 400, { ok: false, error: 'Vapi Public API Key is required to publish.' });
          }
        } else if (existing.provider === 'retell') {
          const hasServerKey =
            Boolean(existing.hasSecretConfig && existing.secretConfigEncrypted) ||
            Boolean((process.env.RETELL_API_KEY || '').trim());
          const hasPublicKey = Boolean((existing.publicConfig?.publicApiKey || '').trim());
          if (!hasServerKey && !hasPublicKey) {
            return sendJson(res, 400, {
              ok: false,
              error: 'Retell Server API Key or Retell Public Key is required to publish.',
            });
          }
        } else {
          return sendJson(res, 400, {
            ok: false,
            error: `Provider "${existing.provider}" browser live-call adapter is not enabled yet. Select Vapi or Retell AI.`,
          });
        }
        if (existing.expiresAt && Date.parse(existing.expiresAt) <= Date.now()) {
          return sendJson(res, 400, { ok: false, error: 'Expiry date must be in the future.' });
        }
        store.demos[idx] = { ...existing, status: 'published', publishedAt: nowIso, updatedAt: nowIso };
      } else if (action === 'unpublish') {
        if (existing.status === 'revoked') {
          return sendJson(res, 400, { ok: false, error: 'Revoked demos cannot be unpublished.' });
        }
        store.demos[idx] = { ...existing, status: 'unpublished', updatedAt: nowIso };
      } else if (action === 'revoke') {
        store.demos[idx] = { ...existing, status: 'revoked', updatedAt: nowIso };
      }

      const updated = store.demos[idx];
      store.auditLog.unshift({
        id: `daud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        demoId: updated.id,
        action: `demo_${action}ed`.replace('revoked', 'revoked').replace('published', 'published'),
        actorEmail: authResult.user.email || ADMIN_EMAIL,
        summary: `${action.toUpperCase()} demo "${updated.businessName}" (/demo/${updated.slug})`,
        createdAt: nowIso,
      });
      await writeDemosStore(store);
      return sendJson(res, 200, {
        ok: true,
        demo: sanitizeDemoForAdmin(updated, computeDemoAnalyticsMap(store.events)),
      });
    }

    // 12. Signed File Download: GET /api/download
    if (pathname === '/api/download' && method === 'GET') {
      const fileId = (urlObj.searchParams.get('fileId') || '').trim();
      const scope = (urlObj.searchParams.get('scope') || '').trim().toLowerCase();
      const expStr = (urlObj.searchParams.get('exp') || '').trim();
      const sig = (urlObj.searchParams.get('sig') || '').trim();

      if (
        !/^[a-zA-Z0-9_-]{8,100}$/.test(fileId) ||
        !(scope === 'admin-test' || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scope)) ||
        !/^\d{10,16}$/.test(expStr) ||
        !/^[a-f0-9]{64}$/.test(sig)
      ) {
        return sendText(res, 400, 'Invalid download link.');
      }

      const expMs = Number(expStr);
      if (!Number.isFinite(expMs) || Date.now() > expMs) {
        return sendText(res, 410, 'This download link has expired. Please request a fresh link.');
      }

      const expectedSig = signDownloadPayload(fileId, expMs, scope);
      const sigBuf = Buffer.from(sig, 'hex');
      const expBuf = Buffer.from(expectedSig, 'hex');
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return sendText(res, 403, 'Invalid download signature.');
      }

      let matchedResourceFile: ResourceFileRef | undefined;
      if (scope !== 'admin-test') {
        const resource = await lookupPublishedResourceBySlug(scope);
        if (!resource || isResourceExpired(resource.expiresAt)) {
          return sendText(res, 410, 'This resource is no longer available for download.');
        }
        matchedResourceFile = Array.isArray(resource.files)
          ? resource.files.find((f) => f?.fileId === fileId)
          : undefined;
        const belongs = resource.storageFileId === fileId || Boolean(matchedResourceFile);
        if (!belongs) {
          return sendText(res, 403, 'This file is not associated with the requested resource.');
        }
        if (!matchedResourceFile && resource.storageFileId === fileId) {
          matchedResourceFile = {
            fileId: resource.storageFileId,
            fileName: resource.storageFileName || 'resource-file',
            fileSize: resource.storageFileSize || 0,
            mimeType: resource.storageMimeType || 'application/octet-stream',
          };
        }
      }

      if (!hasVercelBlobConfig()) {
        return sendText(res, 503, 'File storage is not configured.');
      }

      const meta = await readFilesMeta();
      const record = await resolvePrivateFileRecord(fileId, meta, matchedResourceFile);
      if (!record) return sendText(res, 404, 'File not found.');

      let fileBuf: Buffer | null = null;
      const target = record.blobPathname || `${BLOB_FILES_PREFIX}${record.storedName}`;
      if (record.blobAccess === 'public' && record.blobUrl) {
        const upstream = await fetch(record.blobUrl, { cache: 'no-store' });
        if (upstream.ok) fileBuf = Buffer.from(await upstream.arrayBuffer());
      } else {
        try {
          const blobRes = await blobGet(target, { access: 'private', useCache: false });
          if (blobRes?.stream) fileBuf = await readStreamToBuffer(blobRes.stream);
        } catch {
          try {
            const pubRes = await blobGet(target, { access: 'public', useCache: false });
            if (pubRes?.stream) fileBuf = await readStreamToBuffer(pubRes.stream);
          } catch {
            if (record.blobUrl) {
              const upstream = await fetch(record.blobUrl, { cache: 'no-store' });
              if (upstream.ok) fileBuf = Buffer.from(await upstream.arrayBuffer());
            }
          }
        }
      }

      if (!fileBuf) return sendText(res, 404, 'File is no longer available.');

      res.statusCode = 200;
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${record.fileName.replace(/"/g, '')}"`
      );
      return res.end(fileBuf);
    }

    // 13. LinkedIn / Crawler OG Meta SSR: GET /resources/:slug
    const pageMatch = pathname.match(/^\/resources\/([^/]+)$/);
    if (pageMatch && method === 'GET') {
      const slug = decodeURIComponent(pageMatch[1]).trim().toLowerCase();
      const redirectTarget = await lookupSlugRedirect(slug);
      if (redirectTarget && redirectTarget !== slug) {
        urlObj.searchParams.delete('__route');
        const qs = urlObj.searchParams.toString();
        res.statusCode = 301;
        res.setHeader('Location', `/resources/${encodeURIComponent(redirectTarget)}${qs ? `?${qs}` : ''}`);
        return res.end();
      }

      const html = await resolveHtmlTemplate(req);
      if (!html) return sendText(res, 404, 'Template not found.');

      const origin = getRequestOrigin(req);
      const resource = await lookupPublishedResourceBySlug(slug);
      if (!resource) {
        return sendText(
          res,
          404,
          injectMetaTagsIntoHtml(html, {
            title: 'Resource Not Found | Appsian',
            description: 'This resource page is not available.',
            ogTitle: 'Resource Not Found | Appsian',
            ogDescription: 'This resource page is not available.',
            ogImage: '',
            ogUrl: `${origin}/resources/${encodeURIComponent(slug)}`,
            noindex: true,
          }),
          'text/html; charset=utf-8'
        );
      }

      if (isResourceExpired(resource.expiresAt)) {
        return sendText(
          res,
          410,
          injectMetaTagsIntoHtml(html, {
            title: `${resource.title} (Unavailable) | Appsian`,
            description: 'This resource is no longer available.',
            ogTitle: resource.ogTitle || resource.title,
            ogDescription: 'This resource is no longer available.',
            ogImage: '',
            ogUrl: `${origin}/resources/${resource.slug}`,
            noindex: true,
          }),
          'text/html; charset=utf-8'
        );
      }

      const resolvedOgTitle = resource.ogTitle.trim() || resource.title;
      const resolvedOgDesc =
        resource.ogDescription.trim() ||
        resource.shortDescription.trim() ||
        'Practical resource for UK trades and service businesses.';
      const rawImage = resource.ogImage.trim() || resource.thumbnailUrl.trim();
      const safeRawImg = sanitizeSafeNavUrl(rawImage);
      const absoluteOgImage = safeRawImg
        ? safeRawImg.startsWith('/')
          ? `${origin}${safeRawImg}`
          : safeRawImg
        : '';

      return sendText(
        res,
        200,
        injectMetaTagsIntoHtml(html, {
          title: `${resource.title} | Appsian`,
          description: resource.shortDescription.trim() || resolvedOgDesc,
          ogTitle: resolvedOgTitle,
          ogDescription: resolvedOgDesc,
          ogImage: absoluteOgImage,
          ogUrl: `${origin}/resources/${resource.slug}`,
          noindex: resource.noindex,
        }),
        'text/html; charset=utf-8'
      );
    }

    // 14. Public Voice Demo Page SSR Meta & Security Headers: GET /demo/:slug
    const demoPageMatch = pathname.match(/^\/demo\/([^/]+)$/);
    if (demoPageMatch && (method === 'GET' || method === 'HEAD')) {
      const slug = decodeURIComponent(demoPageMatch[1]).trim().toLowerCase();
      const html = await resolveHtmlTemplate(req);
      if (!html) return sendText(res, 404, 'Template not found.');

      const origin = getRequestOrigin(req);
      res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
      res.setHeader('Content-Security-Policy', DEMO_PAGE_CSP);
      res.setHeader('Cache-Control', 'no-store');

      const store = await readDemosStore();
      const demo = store.demos.find((d) => d.slug === slug);
      const effective = demo ? getEffectiveDemoStatus(demo) : null;
      const isPreview = urlObj.searchParams.get('preview') === '1';

      if (!demo || effective !== 'published') {
        const status = isPreview ? 200 : effective === 'revoked' || effective === 'expired' ? 410 : 404;
        return sendText(
          res,
          status,
          injectMetaTagsIntoHtml(html, {
            title: isPreview ? 'Demo Preview | Appsian' : 'Demo Unavailable | Appsian',
            description: 'Personalised AI Voice Agent Demo by Appsian.',
            ogTitle: isPreview ? 'Demo Preview | Appsian' : 'Demo Unavailable | Appsian',
            ogDescription: 'Personalised AI Voice Agent Demo by Appsian.',
            ogImage: '',
            ogUrl: `${origin}/demo/${encodeURIComponent(slug)}`,
            noindex: true,
          }),
          'text/html; charset=utf-8'
        );
      }

      return sendText(
        res,
        200,
        injectMetaTagsIntoHtml(html, {
          title: `${demo.businessName} — Live AI Receptionist Demo | Appsian`,
          description: demo.headline || `Speak with a live AI receptionist tailored for ${demo.businessName}.`,
          ogTitle: `${demo.businessName} — Personalised AI Voice Demo`,
          ogDescription: demo.headline || `Interactive browser voice demo powered by Appsian.`,
          ogImage: '',
          ogUrl: `${origin}/demo/${demo.slug}`,
          noindex: true,
        }),
        'text/html; charset=utf-8'
      );
    }

    // 15. Shareable Revenue Calculator SSR Meta: GET /revenue-calculator
    if (pathname === '/revenue-calculator' && (method === 'GET' || method === 'HEAD')) {
      const html = await resolveHtmlTemplate(req);
      if (!html) return sendText(res, 404, 'Template not found.');
      const origin = getRequestOrigin(req);
      return sendText(
        res,
        200,
        injectMetaTagsIntoHtml(html, {
          title: 'Missed-Call Revenue Calculator for UK Trades | Appsian',
          description:
            'Free 5-input calculator for UK trade businesses. Estimate unrecovered enquiries, missed jobs, and weekly, monthly, and yearly revenue exposure — no signup required.',
          ogTitle: 'How Much Revenue Could Missed Calls Be Costing Your Business?',
          ogDescription:
            'Free calculator for UK trade businesses: enter 5 numbers to estimate missed enquiries, missed jobs, and weekly, monthly, and yearly revenue exposure. No signup required.',
          ogImage: '',
          ogUrl: `${origin}/revenue-calculator`,
          noindex: false,
        }),
        'text/html; charset=utf-8'
      );
    }

    return sendJson(res, 404, { ok: false, error: 'Endpoint not found.' });
  } catch (err: any) {
    console.error('[vercel-handler] Unhandled error:', err);
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Server error while handling request.',
    });
  }
}
