import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { del as blobDel, get as blobGet, list as blobList, put as blobPut } from '@vercel/blob';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import leadHandler, { setVerifiedLeadReferralMeta } from './api/lead.ts';
import {
  activatePilotParticipant,
  approvePilotSubmission,
  buildSubmissionsCsv,
  checkCalculatorTrackRateLimit,
  checkResourceSubmitRateLimit,
  cleanUtmField,
  clearCalculatorClicks,
  confirmSuccessfulReferralAndCredit,
  deleteSubmissionById,
  getAdminReferralsDashboard,
  getAnalyticsSummary,
  getCalculatorClicksAnalytics,
  getClientReferralPortalByToken,
  isBotUserAgent,
  listSubmissions,
  markSubmissionsSeen,
  recordAnonymousEvent,
  recordAnonymousView,
  recordCalculatorClick,
  resolveReferralDispute,
  revokeReferralReward,
  sendResourceLeadNotifications,
  setCalculatorTrackingEnabled,
  toggleParticipantReferralCode,
  updateReferralLifecycleStatus,
  upsertBookingSubmission,
  upsertSubmissionAndLogDownloads,
  validatePublicReferralCode,
} from './serverStore.ts';
import {
  ALLOWED_DEMO_EVENT_TYPES,
  checkDemoEventRateLimit,
  checkRetellWebCallRateLimit,
  createRetellWebCallSession,
  createVoiceDemo,
  deleteVoiceDemo,
  getAdminPreviewVoiceDemoBySlug,
  getAdminVoiceDemoById,
  getDemoNotificationSettings,
  getPublicVoiceDemoBySlug,
  listAdminVoiceDemos,
  parseDemoDeviceType,
  publishVoiceDemo,
  recordPublicVoiceDemoEvent,
  resolveDemoLocationFromHeadersAndTz,
  revokeVoiceDemo,
  sendDemoTelegramAlert,
  sendTestDemoTelegramAlert,
  unpublishVoiceDemo,
  updateDemoNotificationOverride,
  updateDemoNotificationSettings,
  updateVoiceDemo,
  type VoiceDemoEventType,
  type VoiceDemoProviderId,
} from './serverDemoStore.ts';

export const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'zuhayer92@gmail.com').trim().toLowerCase();
const MAX_UPLOAD_MB = Math.max(1, Math.min(200, Number(process.env.MAX_UPLOAD_MB) || 25));
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const POLICY_VERSION = '2026-11';

const BLOB_FILES_META_PATH = 'appsian-private/files_meta.json';
const BLOB_FILES_PREFIX = 'appsian-private/files/';

function hasVercelBlobConfig(): boolean {
  return Boolean(
    (process.env.BLOB_READ_WRITE_TOKEN || '').trim() ||
      (process.env.BLOB_STORE_ID || '').trim()
  );
}

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const configured = (process.env.SIGNED_URL_SECRET || '').trim();
  if (configured) return configured;
  const blobToken = (process.env.BLOB_READ_WRITE_TOKEN || '').trim();
  if (IS_VERCEL && blobToken) {
    return crypto.createHmac('sha256', blobToken).update('appsian-signed-url-v1').digest('hex');
  }
  return RUNTIME_FALLBACK_SECRET;
}

function getLocalStoragePaths() {
  const storageDir = path.resolve(process.cwd(), '.private_storage');
  const dataDir = path.resolve(process.cwd(), '.private_data');
  const filesMetaPath = path.resolve(dataDir, 'files_meta.json');
  if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true });
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return { storageDir, dataDir, filesMetaPath };
}

// Initialize Firebase Admin ONLY for verifyIdToken (requires no IAM role)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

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

const ALLOWED_TYPES: Record<string, string[]> = {
  pdf: ['application/pdf'],
  zip: [
    'application/zip',
    'application/x-zip-compressed',
    'multipart/x-zip',
    'application/octet-stream',
  ],
  json: ['application/json', 'text/json', 'text/plain', 'application/octet-stream'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  xlsx: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ],
  csv: ['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain'],
  txt: ['text/plain'],
  png: ['image/png'],
  jpg: ['image/jpeg', 'image/jpg'],
  jpeg: ['image/jpeg', 'image/jpg'],
};

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'sh',
  'bash',
  'zsh',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'php',
  'py',
  'rb',
  'pl',
  'msi',
  'dll',
  'scr',
  'vbs',
  'vbe',
  'ps1',
  'psm1',
  'html',
  'htm',
  'svg',
  'jar',
  'com',
  'app',
  'dmg',
  'pkg',
  'deb',
  'rpm',
]);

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

async function putBlobWithPrivateFallback(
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

async function readFilesMeta(): Promise<Record<string, PrivateFileRecord>> {
  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) return {};
    try {
      let raw = '';
      try {
        const res = await blobGet(BLOB_FILES_META_PATH, { access: 'private', useCache: false });
        if (res?.stream) {
          raw = (await readStreamToBuffer(res.stream)).toString('utf8');
        }
      } catch {
        try {
          const res = await blobGet(BLOB_FILES_META_PATH, { access: 'public', useCache: false });
          if (res?.stream) {
            raw = (await readStreamToBuffer(res.stream)).toString('utf8');
          }
        } catch {
          const { blobs } = await blobList({ prefix: BLOB_FILES_META_PATH, limit: 5 });
          const exact = blobs.find((b) => b.pathname === BLOB_FILES_META_PATH);
          if (!exact) return {};
          const sep = exact.url.includes('?') ? '&' : '?';
          const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, { cache: 'no-store' });
          if (res.ok) raw = await res.text();
        }
      }
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  try {
    const { filesMetaPath } = getLocalStoragePaths();
    if (!fs.existsSync(filesMetaPath)) return {};
    const raw = fs.readFileSync(filesMetaPath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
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

  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) return null;
    try {
      const prefix = `${BLOB_FILES_PREFIX}${fileId}.`;
      const { blobs } = await blobList({ prefix, limit: 5 });
      const matched = blobs.find((b) => b.pathname.startsWith(prefix));
      if (!matched) return null;
      const storedName = path.basename(matched.pathname);
      const safeExt = path.extname(storedName).replace('.', '').toLowerCase() || 'bin';
      const inferredMime = MIME_BY_EXT[safeExt] || 'application/octet-stream';
      return {
        fileId,
        fileName: fallbackRef?.fileName ? sanitizeDisplayFileName(fallbackRef.fileName) : storedName,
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

  try {
    const { storageDir } = getLocalStoragePaths();
    const entries = fs.readdirSync(storageDir);
    const matchedName = entries.find((entry) => entry.startsWith(`${fileId}.`));
    if (!matchedName) return null;
    const safeExt = path.extname(matchedName).replace('.', '').toLowerCase() || 'bin';
    const stat = fs.statSync(path.resolve(storageDir, matchedName));
    return {
      fileId,
      fileName: fallbackRef?.fileName ? sanitizeDisplayFileName(fallbackRef.fileName) : matchedName,
      safeExt,
      mimeType: (fallbackRef?.mimeType || '').trim() || MIME_BY_EXT[safeExt] || 'application/octet-stream',
      fileSize: Number(fallbackRef?.fileSize || stat.size || 0),
      storedName: matchedName,
      uploadedBy: 'recovered',
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

async function writeFilesMeta(meta: Record<string, PrivateFileRecord>): Promise<void> {
  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) {
      throw new Error('Vercel Blob storage is not configured.');
    }
    await putBlobWithPrivateFallback(
      BLOB_FILES_META_PATH,
      JSON.stringify(meta, null, 2),
      'application/json',
      true
    );
    return;
  }

  const { filesMetaPath } = getLocalStoragePaths();
  const tmpPath = `${filesMetaPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(meta, null, 2), 'utf8');
  fs.renameSync(tmpPath, filesMetaPath);
}

function sanitizeDisplayFileName(rawName: string): string {
  const base = path.basename(rawName || 'download');
  const cleaned = base.replace(/[^\w.\-() ]+/g, '_').slice(0, 200);
  return cleaned || 'resource-file';
}

function validateFileBuffer(ext: string, buf: Buffer): string | null {
  if (!buf || buf.length === 0) {
    return 'File is empty.';
  }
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

export function createSignedDownloadUrl(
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

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getRequestOrigin(req: Request): string {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto =
    typeof protoHeader === 'string' && protoHeader.trim()
      ? protoHeader.split(',')[0].trim()
      : req.protocol || 'https';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeNavUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function isResourceExpired(expiresAt: string): boolean {
  const trimmed = String(expiresAt || '').trim();
  if (!trimmed) return false;
  const endOfDayIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T23:59:59.999Z`
    : trimmed;
  const ms = Date.parse(endOfDayIso);
  if (!Number.isFinite(ms)) return false;
  return Date.now() > ms;
}

// ---------- Firestore REST API Helpers (no IAM role needed, honors firestore.rules) ----------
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

async function lookupPublishedResourceBySlug(
  slug: string
): Promise<FirestoreResourceDoc | null> {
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
                {
                  fieldFilter: {
                    field: { fieldPath: 'slug' },
                    op: 'EQUAL',
                    value: { stringValue: slug },
                  },
                },
                {
                  fieldFilter: {
                    field: { fieldPath: 'status' },
                    op: 'EQUAL',
                    value: { stringValue: 'published' },
                  },
                },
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
          if (decoded && decoded.status === 'published') {
            return normalizeResourceFields(decoded);
          }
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
          where: {
            fieldFilter: {
              field: { fieldPath: 'status' },
              op: 'EQUAL',
              value: { stringValue: 'published' },
            },
          },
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
  } catch (err) {
    console.error('[firestore-rest] lookupPublishedResourceBySlug failed:', err);
    return null;
  }
}

interface AdminAuthRequest extends Request {
  adminUser?: DecodedIdToken;
}

async function requireAdminAuth(
  req: AdminAuthRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Unauthorized: missing token' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified || decoded.email?.toLowerCase() !== ADMIN_EMAIL) {
      return res.status(403).json({ ok: false, error: 'Forbidden: admin access required' });
    }
    req.adminUser = decoded;
    next();
  } catch {
    return res.status(401).json({ ok: false, error: 'Unauthorized: invalid token' });
  }
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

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

function getVercelBlobMissingErrorMessage(): string {
  return 'Vercel Blob storage is not configured yet. In Vercel Dashboard → Storage, create a Private Blob store (adds BLOB_READ_WRITE_TOKEN) and set SIGNED_URL_SECRET in Environment Variables, then redeploy.';
}

export function mountResourceBackendRoutes(
  app: Express,
  options: {
    resolveHtmlTemplate: (req: Request) => Promise<string | null>;
  }
): void {
  // Preserve existing lead submission endpoint & persist bookings/pilots locally
  app.post('/api/lead', express.json({ limit: '25kb' }), async (req, res) => {
    const body = req.body || {};

    if (typeof body.hp === 'string' && body.hp.trim().length > 0) {
      return res.status(200).json({ ok: true });
    }

    const source = typeof body.source === 'string' ? body.source.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (
      !['hero', 'final-cta', 'booking-page'].includes(source) ||
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (source !== 'final-cta' && (!name || name.length > 200))
    ) {
      return res.status(400).json({ ok: false, error: 'Invalid request' });
    }

    const rawBookingType = typeof body.booking_type === 'string' ? body.booking_type.trim() : '';
    const rawBookingSource = typeof body.booking_source === 'string' ? body.booking_source.trim() : '';
    const rawTag = typeof body.tag === 'string' ? body.tag.trim() : '';
    const isFoundingPilot = rawBookingType === 'founding_pilot' || rawTag === 'founding_pilot';
    const bookingType: 'standard' | 'founding_pilot' = isFoundingPilot ? 'founding_pilot' : 'standard';
    const tag = isFoundingPilot ? 'founding_pilot' : 'standard_booking';
    const bookingSource =
      rawBookingSource ||
      (source === 'booking-page'
        ? isFoundingPilot
          ? 'founding_pilot_page'
          : 'booking_page'
        : source);

    const handles = Array.isArray(body.handles)
      ? body.handles
          .filter((h: unknown) => typeof h === 'string' && h.trim())
          .map((h: string) => h.trim().slice(0, 80))
          .slice(0, 12)
      : [];
    const utm = body.utm && typeof body.utm === 'object' ? body.utm : {};

    const rawRefCode = typeof (body.refCode ?? body.ref) === 'string' ? String(body.refCode ?? body.ref).trim().slice(0, 40) : '';
    let localAttribution:
      | {
          hasValidReferrer: boolean;
          referralCodeUsed: string;
          referrerBusinessName: string;
          referralStatus: string | null;
          abuseFlags: string[];
          attributionNote: string;
        }
      | undefined;

    // In local Express/Node mode, persist directly into .private_data/leads_store.json.
    // On Vercel, leadHandler persists directly into appsian-private/leads_store.json.
    if (!IS_VERCEL) {
      try {
        const result = await upsertBookingSubmission({
          bookingType,
          bookingSource,
          tag,
          email,
          name: cleanUtmField(body.name, 200),
          business: cleanUtmField(body.business, 500),
          phone: cleanUtmField(body.phone, 500),
          trade: cleanUtmField(body.trade, 500),
          website: cleanUtmField(body.website, 500),
          services: cleanUtmField(body.services, 1000),
          monthlyCalls: cleanUtmField(body.monthlyCalls, 500),
          whenUnanswered: cleanUtmField(body.whenUnanswered, 500),
          handles,
          pageUrl: cleanUtmField(body.pageUrl, 300),
          refCode: rawRefCode,
          utmSource: cleanUtmField(utm.utm_source),
          utmMedium: cleanUtmField(utm.utm_medium),
          utmCampaign: cleanUtmField(utm.utm_campaign),
          utmContent: cleanUtmField(utm.utm_content),
          referrer: cleanUtmField(req.headers['referer'] || '', 300),
        });
        localAttribution = result.referralAttribution;
        setVerifiedLeadReferralMeta(req, result.referralAttribution);
      } catch (err) {
        console.error('[lead] Failed to persist local booking submission:', err);
      }
    }

    if (IS_VERCEL || (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID)) {
      try {
        await leadHandler(req, res);
      } catch (err) {
        console.error('[lead] Handler error:', err);
        res.status(500).json({ ok: false, error: 'Could not deliver the message' });
      }
      return;
    }

    return res.status(200).json({
      ok: true,
      devMode: true,
      bookingType,
      tag,
      source: bookingSource,
      referralAttribution:
        isFoundingPilot && localAttribution
          ? {
              validReferralRecorded:
                localAttribution.hasValidReferrer && localAttribution.abuseFlags.length === 0,
              code: localAttribution.referralCodeUsed,
              note: localAttribution.attributionNote,
            }
          : undefined,
    });
  });

  // Public funnel tracking for /founding-pilot views and CTA clicks
  app.post('/api/public/track', express.json({ limit: '10kb' }), async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isBotUserAgent(req.headers['user-agent'])) {
      return res.status(200).json({ ok: true, ignored: 'bot' });
    }
    const page = String(req.body?.page || '').trim();
    const eventType = String(req.body?.eventType || '').trim();
    if (page !== 'founding-pilot' || (eventType !== 'view' && eventType !== 'cta_click')) {
      return res.status(400).json({ ok: false, error: 'Unsupported tracking payload' });
    }
    const visitorId = cleanUtmField(req.body?.visitorId, 80);
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
      return res.status(400).json({ ok: false, error: 'Invalid visitor identifier' });
    }

    const result = await recordAnonymousEvent({
      resourceId: '__booking_founding_pilot__',
      resourceSlug: 'founding-pilot',
      eventType,
      visitorId,
      location: cleanUtmField(req.body?.location, 80),
      utmSource: cleanUtmField(req.body?.utmSource),
      utmMedium: cleanUtmField(req.body?.utmMedium),
      utmCampaign: cleanUtmField(req.body?.utmCampaign),
      utmContent: cleanUtmField(req.body?.utmContent),
      referrer: cleanUtmField(req.body?.referrer, 300),
    });

    return res.status(200).json({ ok: true, ...result });
  });

  // Public tracking for /revenue-calculator link clicks & CTA clicks (country, timeframe, source)
  app.post(
    '/api/public/calculator-click',
    express.json({ limit: '8kb' }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (isBotUserAgent(req.headers['user-agent'])) {
        return res.status(200).json({ ok: true, ignored: 'bot' });
      }
      const clientIp = getClientIp(req);
      if (!checkCalculatorTrackRateLimit(clientIp)) {
        return res.status(429).json({ ok: false, error: 'Too many tracking requests.' });
      }

      const body = req.body || {};
      const eventType = String(body.eventType || 'link_click').trim();
      if (eventType !== 'link_click' && eventType !== 'cta_click') {
        return res.status(400).json({ ok: false, error: 'Unsupported event type' });
      }

      const visitorId = cleanUtmField(body.visitorId, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
        return res.status(400).json({ ok: false, error: 'Invalid visitor identifier' });
      }

      const rawSource = cleanUtmField(
        body.utmSource || body.source || body.src || '',
        60
      );
      const timeZone = cleanUtmField(body.timeZone, 80);
      const result = await recordCalculatorClick({
        eventType,
        rawSource,
        medium: cleanUtmField(body.utmMedium, 80),
        campaign: cleanUtmField(body.utmCampaign, 120),
        content: cleanUtmField(body.utmContent, 120),
        referrer: cleanUtmField(body.referrer || req.headers['referer'] || '', 300),
        visitorId,
        headers: req.headers,
        timeZone,
        requestHost: req.get('host') || '',
      });

      return res.status(200).json({ ok: true, ...result });
    }
  );

  // Public referral code validation (strictly zero PII returned)
  app.get('/api/public/referral/validate', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const code = String(req.query.code || '').trim();
    const result = await validatePublicReferralCode(code);
    return res.status(200).json({ ok: true, ...result });
  });

  // Public accountless client referral progress portal (token-gated)
  app.get('/api/public/referral/portal', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = String(req.query.token || '').trim();
    const result = await getClientReferralPortalByToken(token);
    if (!result.found || !result.portal) {
      return res.status(404).json({ ok: false, error: 'Referral portal link not found or invalid.' });
    }
    return res.status(200).json({ ok: true, portal: result.portal });
  });

  // ---------------- PUBLIC RESOURCE ENDPOINTS ----------------

  app.get('/api/public/resources/:slug', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const slug = String(req.params.slug || '').trim().toLowerCase();

    const redirectTarget = await lookupSlugRedirect(slug);
    if (redirectTarget && redirectTarget !== slug) {
      return res.status(200).json({ ok: true, redirectTo: redirectTarget });
    }

    const resource = await lookupPublishedResourceBySlug(slug);
    if (!resource) {
      return res.status(404).json({ ok: false, error: 'Resource not found.' });
    }

    if (isResourceExpired(resource.expiresAt)) {
      return res.status(410).json({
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

    return res.status(200).json({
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
  });

  app.post(
    '/api/resources/:slug/view',
    express.json({ limit: '10kb' }),
    async (req: Request, res: Response) => {
      if (isBotUserAgent(req.headers['user-agent'])) {
        return res.status(200).json({ ok: true, ignored: 'bot' });
      }

      const slug = String(req.params.slug || '').trim().toLowerCase();
      const visitorId = cleanUtmField(req.body?.visitorId, 80);
      if (!/^[a-zA-Z0-9_-]{8,80}$/.test(visitorId)) {
        return res.status(400).json({ ok: false, error: 'Invalid visitor identifier' });
      }

      const resource = await lookupPublishedResourceBySlug(slug);
      if (!resource || isResourceExpired(resource.expiresAt)) {
        return res.status(404).json({ ok: false });
      }

      const result = await recordAnonymousView({
        resourceId: resource.id,
        resourceSlug: resource.slug,
        visitorId,
        utmSource: cleanUtmField(req.body?.utmSource),
        utmMedium: cleanUtmField(req.body?.utmMedium),
        utmCampaign: cleanUtmField(req.body?.utmCampaign),
        utmContent: cleanUtmField(req.body?.utmContent),
        referrer: cleanUtmField(req.body?.referrer, 300),
      });

      return res.status(200).json({ ok: true, ...result });
    }
  );

  app.post(
    '/api/resources/:slug/submit',
    express.json({ limit: '20kb' }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const slug = String(req.params.slug || '').trim().toLowerCase();
      const body = req.body || {};

      if (typeof body.hp === 'string' && body.hp.trim().length > 0) {
        return res.status(200).json({ ok: true, honeypot: true, downloads: [] });
      }

      const clientIp = getClientIp(req);
      if (!checkResourceSubmitRateLimit(clientIp, slug, 8, 15)) {
        return res.status(429).json({
          ok: false,
          error: 'Too many requests for this resource. Please try again in 15 minutes.',
        });
      }

      const resource = await lookupPublishedResourceBySlug(slug);
      if (!resource) {
        return res.status(404).json({ ok: false, error: 'Resource not found.' });
      }

      if (isResourceExpired(resource.expiresAt)) {
        return res.status(410).json({
          ok: false,
          error: 'This resource has expired and is no longer accepting submissions.',
        });
      }

      const turnstileSecret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
      if (turnstileSecret) {
        const token = typeof body.turnstileToken === 'string' ? body.turnstileToken.trim() : '';
        if (!token) {
          return res.status(400).json({
            ok: false,
            error: 'Please complete the security verification check.',
          });
        }
        try {
          const verifyRes = await fetch(
            'https://challenges.cloudflare.com/turnstile/v0/siteverify',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({
                secret: turnstileSecret,
                response: token,
                remoteip: clientIp,
              }),
            }
          );
          const verifyJson = (await verifyRes.json()) as { success?: boolean };
          if (!verifyJson?.success) {
            return res.status(400).json({
              ok: false,
              error: 'Security verification failed. Please refresh and try again.',
            });
          }
        } catch (err) {
          console.error('[turnstile] Verification error:', err);
          return res.status(502).json({
            ok: false,
            error: 'Could not verify security challenge. Please try again.',
          });
        }
      }

      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      }

      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 160) : '';
      const company = typeof body.company === 'string' ? body.company.trim().slice(0, 160) : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 60) : '';

      if (resource.requireName && !name) {
        return res.status(400).json({ ok: false, error: 'Please enter your name.' });
      }
      if (resource.requireCompany && !company) {
        return res.status(400).json({ ok: false, error: 'Please enter your company name.' });
      }
      if (resource.requirePhone && !phone) {
        return res.status(400).json({ ok: false, error: 'Please enter your phone number.' });
      }

      if (body.agreedPrivacy !== true) {
        return res.status(400).json({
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

      const { submission, isRepeatRequest } = await upsertSubmissionAndLogDownloads({
        resourceId: resource.id,
        resourceSlug: resource.slug,
        resourceTitle: resource.title,
        email,
        name,
        company,
        phone,
        agreedPrivacy: true,
        consentMarketing,
        policyVersion: POLICY_VERSION,
        utmSource: cleanUtmField(body.utmSource),
        utmMedium: cleanUtmField(body.utmMedium),
        utmCampaign: cleanUtmField(body.utmCampaign),
        utmContent: cleanUtmField(body.utmContent),
        referrer: cleanUtmField(body.referrer, 300),
        downloadsIssuedCount,
      });

      if (resource.notifyOnSubmission) {
        await sendResourceLeadNotifications({ submission, isRepeatRequest });
      }

      return res.status(200).json({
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
  );

  // ---------------- ADMIN PRIVATE FILE & LEAD ENDPOINTS ----------------

  app.post(
    '/api/admin/upload',
    requireAdminAuth,
    (req: AdminAuthRequest, res: Response) => {
      if (IS_VERCEL && !hasVercelBlobConfig()) {
        return res.status(503).json({
          ok: false,
          error: getVercelBlobMissingErrorMessage(),
        });
      }

      uploadMiddleware.single('file')(req, res, async (multerErr: any) => {
        try {
          if (multerErr) {
            if (multerErr.code === 'LIMIT_FILE_SIZE') {
              return res.status(413).json({
                ok: false,
                error: `File exceeds the ${MAX_UPLOAD_MB} MB size limit.`,
              });
            }
            return res.status(400).json({
              ok: false,
              error: multerErr.message || 'Invalid file upload',
            });
          }

          const file = req.file;
          if (!file) {
            return res.status(400).json({ ok: false, error: 'No file provided.' });
          }

          const displayName = sanitizeDisplayFileName(file.originalname);
          const rawExt = path.extname(displayName).replace('.', '').toLowerCase();

          if (!rawExt || BLOCKED_EXTENSIONS.has(rawExt)) {
            return res.status(400).json({
              ok: false,
              error: 'Executable and script files are strictly blocked.',
            });
          }

          const allowedMimes = ALLOWED_TYPES[rawExt];
          if (!allowedMimes) {
            return res.status(400).json({
              ok: false,
              error:
                'Unsupported file type. Allowed: pdf, zip, json, docx, xlsx, csv, txt, png, jpg.',
            });
          }

          const incomingMime = (file.mimetype || '').toLowerCase();
          if (incomingMime && !allowedMimes.includes(incomingMime)) {
            return res.status(400).json({
              ok: false,
              error: `File MIME type (${incomingMime || 'unknown'}) does not match .${rawExt}.`,
            });
          }

          const contentError = validateFileBuffer(rawExt, file.buffer);
          if (contentError) {
            return res.status(400).json({ ok: false, error: contentError });
          }

          const resolvedMime =
            rawExt === 'json' && (!incomingMime || incomingMime === 'application/octet-stream')
              ? 'application/json'
              : incomingMime || 'application/octet-stream';

          const safeExt = rawExt === 'jpeg' ? 'jpg' : rawExt;
          const fileId = `file_${crypto.randomUUID().replace(/-/g, '')}`;
          const storedName = `${fileId}.${safeExt}`;

          let blobPathname: string | undefined;
          let blobUrl: string | undefined;
          let blobAccess: 'private' | 'public' | undefined;

          if (IS_VERCEL) {
            const targetPath = `${BLOB_FILES_PREFIX}${storedName}`;
            const uploaded = await putBlobWithPrivateFallback(
              targetPath,
              file.buffer,
              resolvedMime,
              false
            );
            blobPathname = uploaded.pathname;
            blobUrl = uploaded.url;
            blobAccess = uploaded.access;
          } else {
            const { storageDir } = getLocalStoragePaths();
            const destPath = path.resolve(storageDir, storedName);
            if (!destPath.startsWith(storageDir + path.sep)) {
              return res.status(400).json({ ok: false, error: 'Invalid storage path.' });
            }
            fs.writeFileSync(destPath, file.buffer);
          }

          const meta = await readFilesMeta();
          meta[fileId] = {
            fileId,
            fileName: displayName,
            safeExt,
            mimeType: resolvedMime,
            fileSize: file.size,
            storedName,
            blobPathname,
            blobUrl,
            blobAccess,
            uploadedBy: req.adminUser?.uid || 'admin',
            createdAt: new Date().toISOString(),
          };
          await writeFilesMeta(meta);

          return res.status(200).json({
            ok: true,
            file: {
              fileId,
              fileName: displayName,
              fileSize: file.size,
              mimeType: resolvedMime,
            },
          });
        } catch (err: any) {
          console.error('[upload] Error:', err);
          return res.status(500).json({
            ok: false,
            error: err?.message || 'Upload failed on server.',
          });
        }
      });
    }
  );

  app.delete(
    '/api/admin/files/:fileId',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      const fileId = String(req.params.fileId || '').trim();
      if (!/^file_[a-f0-9]{16,64}$/.test(fileId)) {
        return res.status(400).json({ ok: false, error: 'Invalid file ID' });
      }

      const meta = await readFilesMeta();
      const record = meta[fileId];
      if (!record) {
        return res.status(200).json({ ok: true });
      }

      if (IS_VERCEL) {
        if (hasVercelBlobConfig() && (record.blobUrl || record.blobPathname)) {
          try {
            await blobDel(record.blobUrl || record.blobPathname!);
          } catch {
            // Ignore already-deleted blob
          }
        }
      } else {
        const { storageDir } = getLocalStoragePaths();
        const targetPath = path.resolve(storageDir, record.storedName);
        if (targetPath.startsWith(storageDir + path.sep) && fs.existsSync(targetPath)) {
          fs.unlinkSync(targetPath);
        }
      }

      delete meta[fileId];
      await writeFilesMeta(meta);

      return res.status(200).json({ ok: true });
    }
  );

  app.post(
    '/api/admin/test-download-url',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      if (IS_VERCEL && !hasVercelBlobConfig()) {
        return res.status(503).json({ ok: false, error: getVercelBlobMissingErrorMessage() });
      }
      const fileId = String(req.body?.fileId || '').trim();
      if (!/^file_[a-f0-9]{16,64}$/.test(fileId)) {
        return res.status(400).json({ ok: false, error: 'Invalid file ID' });
      }
      const meta = await readFilesMeta();
      const record = await resolvePrivateFileRecord(fileId, meta);
      if (!record) {
        return res.status(404).json({ ok: false, error: 'Private file not found' });
      }
      const signed = createSignedDownloadUrl(fileId, 10);
      return res.status(200).json({ ok: true, ...signed });
    }
  );

  app.get(
    '/api/admin/submissions',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      if (IS_VERCEL && !hasVercelBlobConfig()) {
        return res.status(200).json({ ok: true, submissions: [], unseenCount: 0 });
      }
      const resourceId =
        typeof req.query.resourceId === 'string' ? req.query.resourceId : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const result = await listSubmissions({ resourceId, search });
      return res.status(200).json({ ok: true, ...result });
    }
  );

  app.post(
    '/api/admin/submissions/mark-seen',
    requireAdminAuth,
    express.json({ limit: '50kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      if (IS_VERCEL && !hasVercelBlobConfig()) {
        return res.status(503).json({ ok: false, error: getVercelBlobMissingErrorMessage() });
      }
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : undefined;
      const result = await markSubmissionsSeen(ids);
      return res.status(200).json({ ok: true, ...result });
    }
  );

  app.delete(
    '/api/admin/submissions/:id',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      if (IS_VERCEL && !hasVercelBlobConfig()) {
        return res.status(503).json({ ok: false, error: getVercelBlobMissingErrorMessage() });
      }
      const id = String(req.params.id || '').trim();
      if (!/^sub_[a-f0-9]{16,64}$/.test(id)) {
        return res.status(400).json({ ok: false, error: 'Invalid submission ID' });
      }
      const removed = await deleteSubmissionById(id);
      if (!removed) {
        return res.status(404).json({ ok: false, error: 'Lead not found' });
      }
      return res.status(200).json({ ok: true });
    }
  );

  app.get(
    '/api/admin/analytics',
    requireAdminAuth,
    async (_req: AdminAuthRequest, res: Response) => {
      const summary = await getAnalyticsSummary();
      return res.status(200).json({ ok: true, ...summary });
    }
  );

  app.get(
    '/api/admin/calculator-clicks',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const timeframe = typeof req.query.timeframe === 'string' ? req.query.timeframe : '30d';
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' ? req.query.to : undefined;
      const source = typeof req.query.source === 'string' ? req.query.source : 'all';
      const country = typeof req.query.country === 'string' ? req.query.country : 'all';
      const summary = await getCalculatorClicksAnalytics({
        timeframe,
        from,
        to,
        source,
        country,
      });
      return res.status(200).json({ ok: true, ...summary });
    }
  );

  app.patch(
    '/api/admin/calculator-clicks/settings',
    requireAdminAuth,
    express.json({ limit: '4kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (typeof req.body?.trackingEnabled !== 'boolean') {
        return res.status(400).json({ ok: false, error: 'trackingEnabled boolean is required.' });
      }
      const trackingEnabled = await setCalculatorTrackingEnabled(req.body.trackingEnabled);
      return res.status(200).json({ ok: true, trackingEnabled });
    }
  );

  app.delete(
    '/api/admin/calculator-clicks',
    requireAdminAuth,
    async (_req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      await clearCalculatorClicks();
      return res.status(200).json({ ok: true });
    }
  );

  app.get(
    '/api/admin/export-csv',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      const resourceId =
        typeof req.query.resourceId === 'string' ? req.query.resourceId : undefined;
      const { submissions } = await listSubmissions({ resourceId });
      const csv = buildSubmissionsCsv(submissions);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="appsian-leads-${new Date().toISOString().slice(0, 10)}.csv"`
      );
      return res.status(200).send(csv);
    }
  );

  // ---------------- ADMIN FOUNDING PILOT REFERRAL ENDPOINTS ----------------

  app.get(
    '/api/admin/referrals',
    requireAdminAuth,
    async (_req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const data = await getAdminReferralsDashboard();
      return res.status(200).json({ ok: true, ...data });
    }
  );

  app.post(
    '/api/admin/referrals/participants/approve',
    requireAdminAuth,
    express.json({ limit: '20kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const submissionId = String(req.body?.submissionId || '').trim();
        if (!/^sub_[a-f0-9]{16,64}$/.test(submissionId)) {
          return res.status(400).json({ ok: false, error: 'Invalid submission ID.' });
        }
        const activateImmediately = req.body?.activateImmediately === true;
        const startDate =
          typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : undefined;
        const result = await approvePilotSubmission({
          submissionId,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
          activateImmediately,
          startDate,
          origin: getRequestOrigin(req),
        });
        return res.status(200).json({ ok: true, ...result });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to approve pilot application.' });
      }
    }
  );

  app.post(
    '/api/admin/referrals/participants/:id/activate',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const participantId = String(req.params.id || '').trim();
        const startDate =
          typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : undefined;
        const participant = await activatePilotParticipant({
          participantId,
          startDate,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, participant });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to activate participant.' });
      }
    }
  );

  app.post(
    '/api/admin/referrals/participants/:id/toggle-code',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const participantId = String(req.params.id || '').trim();
        const active = Boolean(req.body?.active);
        const participant = await toggleParticipantReferralCode({
          participantId,
          active,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, participant });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to update referral code.' });
      }
    }
  );

  app.post(
    '/api/admin/referrals/:id/status',
    requireAdminAuth,
    express.json({ limit: '20kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const referralId = String(req.params.id || '').trim();
        const status = String(req.body?.status || '').trim();
        if (!['approved', 'onboarding', 'active', 'rejected'].includes(status)) {
          return res.status(400).json({ ok: false, error: 'Unsupported referral status transition.' });
        }
        const rejectionReason =
          typeof req.body?.rejectionReason === 'string' ? req.body.rejectionReason : undefined;
        const startDate =
          typeof req.body?.startDate === 'string' ? req.body.startDate.trim() : undefined;
        const result = await updateReferralLifecycleStatus({
          referralId,
          status: status as 'approved' | 'onboarding' | 'active' | 'rejected',
          rejectionReason,
          startDate,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
          origin: getRequestOrigin(req),
        });
        return res.status(200).json({ ok: true, ...result });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to update referral status.' });
      }
    }
  );

  app.post(
    '/api/admin/referrals/:id/confirm',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const referralId = String(req.params.id || '').trim();
        const startDateIfNotLive =
          typeof req.body?.startDateIfNotLive === 'string'
            ? req.body.startDateIfNotLive.trim()
            : undefined;
        const result = await confirmSuccessfulReferralAndCredit({
          referralId,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
          startDateIfNotLive,
          origin: getRequestOrigin(req),
        });
        return res.status(200).json({ ok: true, ...result });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to confirm successful referral.' });
      }
    }
  );

  app.post(
    '/api/admin/referrals/:id/revoke',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const referralId = String(req.params.id || '').trim();
        const reason = String(req.body?.reason || '').trim();
        const result = await revokeReferralReward({
          referralId,
          reason,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, ...result });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to revoke reward.' });
      }
    }
  );

  app.post(
    '/api/admin/referrals/:id/resolve',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const referralId = String(req.params.id || '').trim();
        const resolution = String(req.body?.resolution || '').trim();
        if (resolution !== 'clear_to_pending' && resolution !== 'confirm_reject') {
          return res.status(400).json({ ok: false, error: 'Invalid dispute resolution.' });
        }
        const note = String(req.body?.note || '').trim();
        const referral = await resolveReferralDispute({
          referralId,
          resolution,
          note,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, referral });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to resolve dispute.' });
      }
    }
  );

  // ---------------- VOICE AGENT DEMO BUILDER ENDPOINTS ----------------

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

  // Public Demo Config: GET /api/public/demos/:slug
  app.get('/api/public/demos/:slug', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const result = await getPublicVoiceDemoBySlug(slug);
    if (result.available === false) {
      const status = result.reason === 'revoked' || result.reason === 'expired' ? 410 : 404;
      return res.status(status).json({
        ok: false,
        reason: result.reason,
        error:
          result.reason === 'revoked'
            ? 'This demo link has been revoked.'
            : result.reason === 'expired'
            ? 'This demo link has expired.'
            : 'This demo is not available.',
      });
    }
    return res.status(200).json({ ok: true, demo: result.demo });
  });

  // Public Retell Web Call Session: POST /api/public/demos/:slug/retell-web-call
  app.post('/api/public/demos/:slug/retell-web-call', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isBotUserAgent(req.headers['user-agent'])) {
      return res.status(403).json({ ok: false, error: 'Automated requests are not permitted.' });
    }
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const ip = getClientIp(req);
    if (!checkRetellWebCallRateLimit(ip, slug)) {
      return res.status(429).json({
        ok: false,
        error: 'Too many demo call attempts. Please wait a minute and try again.',
      });
    }
    try {
      const result = await createRetellWebCallSession({ slug, allowUnpublished: false });
      if (result.ok === false) {
        return res.status(result.status).json({ ok: false, error: result.error });
      }
      return res.status(200).json({ ok: true, session: result.session });
    } catch (err: any) {
      return res.status(502).json({
        ok: false,
        error: err?.message || 'Failed to initialize Retell web call.',
      });
    }
  });

  // Public Demo Event Tracking: POST /api/public/demos/:slug/events
  app.post(
    '/api/public/demos/:slug/events',
    express.json({ limit: '8kb' }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const slug = String(req.params.slug || '').trim().toLowerCase();
      const eventType = String(req.body?.eventType || '').trim() as VoiceDemoEventType;
      if (!ALLOWED_DEMO_EVENT_TYPES.includes(eventType)) {
        return res.status(400).json({ ok: false, error: 'Unsupported demo event type.' });
      }
      if (isBotUserAgent(req.headers['user-agent'])) {
        return res.status(200).json({ ok: true, ignored: 'bot' });
      }
      const ip = getClientIp(req);
      if (!checkDemoEventRateLimit(ip, slug, eventType)) {
        return res.status(429).json({ ok: false, error: 'Too many events recorded.' });
      }
      const reasonCode =
        typeof req.body?.reasonCode === 'string' ? req.body.reasonCode : undefined;
      const timeZone =
        typeof req.body?.timeZone === 'string' ? req.body.timeZone.slice(0, 80) : undefined;
      const deviceType = parseDemoDeviceType(req.headers['user-agent']);
      const location = resolveDemoLocationFromHeadersAndTz(req.headers, timeZone);
      const result = await recordPublicVoiceDemoEvent({
        slug,
        eventType,
        reasonCode,
        deviceType,
        location,
      });
      if (!result.recorded) {
        return res.status(404).json({ ok: false, error: 'Demo unavailable.' });
      }

      const settings = result.notificationSettings;
      const demoMeta = result.demo;
      const shouldNotify =
        Boolean(settings?.telegramEnabled) &&
        Boolean(demoMeta && !demoMeta.telegramAlertsMuted) &&
        ((eventType === 'page_view' && Boolean(settings?.notifyOnView)) ||
          (eventType === 'demo_started' && Boolean(settings?.notifyOnPlay)));

      if (shouldNotify && demoMeta && (eventType === 'page_view' || eventType === 'demo_started')) {
        try {
          await sendDemoTelegramAlert({
            eventType,
            businessName: demoMeta.businessName,
            slug: demoMeta.slug,
            provider: demoMeta.provider,
            location,
            deviceType,
            clientIp: ip,
            origin: getRequestOrigin(req),
          });
        } catch {
          // Never fail analytics tracking because of Telegram delivery issues
        }
      }

      return res.status(200).json({ ok: true, recorded: true });
    }
  );

  // Admin Demo List: GET /api/admin/demos
  app.get('/api/admin/demos', requireAdminAuth, async (_req: AdminAuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const data = await listAdminVoiceDemos();
      return res.status(200).json({ ok: true, ...data });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Failed to load demos.' });
    }
  });

  // Admin Demo Preview (allows admin to preview draft/unpublished demo before publishing)
  app.get(
    '/api/admin/demos/preview/:slug',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const slug = String(req.params.slug || '').trim().toLowerCase();
      const demo = await getAdminPreviewVoiceDemoBySlug(slug);
      if (!demo) {
        return res.status(404).json({ ok: false, error: 'Demo not found.' });
      }
      return res.status(200).json({ ok: true, demo });
    }
  );

  // Admin Demo Preview Retell Web Call Session
  app.post(
    '/api/admin/demos/preview/:slug/retell-web-call',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const slug = String(req.params.slug || '').trim().toLowerCase();
      try {
        const result = await createRetellWebCallSession({ slug, allowUnpublished: true });
        if (result.ok === false) {
          return res.status(result.status).json({ ok: false, error: result.error });
        }
        return res.status(200).json({ ok: true, session: result.session });
      } catch (err: any) {
        return res.status(502).json({
          ok: false,
          error: err?.message || 'Failed to initialize Retell preview web call.',
        });
      }
    }
  );

  // Admin Demo Notification Settings (must be registered BEFORE /api/admin/demos/:id)
  app.get(
    '/api/admin/demos/settings',
    requireAdminAuth,
    async (_req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const data = await getDemoNotificationSettings();
        return res.status(200).json({ ok: true, ...data });
      } catch (err: any) {
        return res
          .status(500)
          .json({ ok: false, error: err?.message || 'Failed to load demo notification settings.' });
      }
    }
  );

  app.patch(
    '/api/admin/demos/settings',
    requireAdminAuth,
    express.json({ limit: '4kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const b = req.body || {};
        const patch: {
          telegramEnabled?: boolean;
          notifyOnView?: boolean;
          notifyOnPlay?: boolean;
        } = {};
        if (typeof b.telegramEnabled === 'boolean') patch.telegramEnabled = b.telegramEnabled;
        if (typeof b.notifyOnView === 'boolean') patch.notifyOnView = b.notifyOnView;
        if (typeof b.notifyOnPlay === 'boolean') patch.notifyOnPlay = b.notifyOnPlay;
        const data = await updateDemoNotificationSettings({
          patch,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, ...data });
      } catch (err: any) {
        return res
          .status(400)
          .json({ ok: false, error: err?.message || 'Failed to update notification settings.' });
      }
    }
  );

  app.post(
    '/api/admin/demos/settings/test-telegram',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const result = await sendTestDemoTelegramAlert({
        actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        origin: getRequestOrigin(req),
      });
      if (!result.ok) {
        return res.status(result.status).json({ ok: false, error: result.error });
      }
      return res.status(200).json({ ok: true });
    }
  );

  // Admin Demo Detail: GET /api/admin/demos/:id
  app.get('/api/admin/demos/:id', requireAdminAuth, async (req: AdminAuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const id = String(req.params.id || '').trim();
      const data = await getAdminVoiceDemoById(id);
      return res.status(200).json({ ok: true, ...data });
    } catch (err: any) {
      return res.status(404).json({ ok: false, error: err?.message || 'Demo not found.' });
    }
  });

  // Admin Demo Create: POST /api/admin/demos
  app.post(
    '/api/admin/demos',
    requireAdminAuth,
    express.json({ limit: '30kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const b = req.body || {};
        const demo = await createVoiceDemo({
          input: {
            businessName: String(b.businessName || ''),
            slug: String(b.slug || ''),
            headline: typeof b.headline === 'string' ? b.headline : '',
            provider: (String(b.provider || 'vapi').trim().toLowerCase() as VoiceDemoProviderId) || 'vapi',
            assistantId: String(b.assistantId || ''),
            publicApiKey: typeof b.publicApiKey === 'string' ? b.publicApiKey : '',
            privateApiKey: typeof b.privateApiKey === 'string' ? b.privateApiKey : '',
            clientId: typeof b.clientId === 'string' ? b.clientId : null,
            showCta: b.showCta !== false,
            ctaText: typeof b.ctaText === 'string' ? b.ctaText : '',
            ctaUrl: typeof b.ctaUrl === 'string' ? b.ctaUrl : '',
            expiresAt: typeof b.expiresAt === 'string' ? b.expiresAt : null,
          },
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(201).json({ ok: true, demo });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to create demo.' });
      }
    }
  );

  // Admin Demo Update: PATCH /api/admin/demos/:id
  app.patch(
    '/api/admin/demos/:id',
    requireAdminAuth,
    express.json({ limit: '30kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const id = String(req.params.id || '').trim();
        const b = req.body || {};
        const result = await updateVoiceDemo({
          id,
          input: {
            businessName: String(b.businessName || ''),
            slug: String(b.slug || ''),
            headline: typeof b.headline === 'string' ? b.headline : '',
            provider: (String(b.provider || 'vapi').trim().toLowerCase() as VoiceDemoProviderId) || 'vapi',
            assistantId: String(b.assistantId || ''),
            publicApiKey: typeof b.publicApiKey === 'string' ? b.publicApiKey : '',
            privateApiKey: typeof b.privateApiKey === 'string' ? b.privateApiKey : '',
            clientId: typeof b.clientId === 'string' ? b.clientId : null,
            showCta: b.showCta !== false,
            ctaText: typeof b.ctaText === 'string' ? b.ctaText : '',
            ctaUrl: typeof b.ctaUrl === 'string' ? b.ctaUrl : '',
            expiresAt: typeof b.expiresAt === 'string' ? b.expiresAt : null,
          },
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, ...result });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to update demo.' });
      }
    }
  );

  // Admin Demo Per-Demo Notification Override (does NOT unpublish live demos)
  app.patch(
    '/api/admin/demos/:id/notifications',
    requireAdminAuth,
    express.json({ limit: '4kb' }),
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const id = String(req.params.id || '').trim();
        const muted = req.body?.muted === true;
        const demo = await updateDemoNotificationOverride({
          id,
          muted,
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, demo });
      } catch (err: any) {
        const status = String(err?.message || '').toLowerCase().includes('not found') ? 404 : 400;
        return res
          .status(status)
          .json({ ok: false, error: err?.message || 'Failed to update demo alert preference.' });
      }
    }
  );

  // Admin Demo Publish / Unpublish / Revoke / Delete
  app.post(
    '/api/admin/demos/:id/publish',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const demo = await publishVoiceDemo({
          id: String(req.params.id || '').trim(),
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, demo });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to publish demo.' });
      }
    }
  );

  app.post(
    '/api/admin/demos/:id/unpublish',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const demo = await unpublishVoiceDemo({
          id: String(req.params.id || '').trim(),
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, demo });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to unpublish demo.' });
      }
    }
  );

  app.post(
    '/api/admin/demos/:id/revoke',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const demo = await revokeVoiceDemo({
          id: String(req.params.id || '').trim(),
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        return res.status(200).json({ ok: true, demo });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to revoke demo.' });
      }
    }
  );

  app.delete(
    '/api/admin/demos/:id',
    requireAdminAuth,
    async (req: AdminAuthRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const deleted = await deleteVoiceDemo({
          id: String(req.params.id || '').trim(),
          actorEmail: req.adminUser?.email || ADMIN_EMAIL,
        });
        if (!deleted) {
          return res.status(404).json({ ok: false, error: 'Demo not found.' });
        }
        return res.status(200).json({ ok: true });
      } catch (err: any) {
        return res.status(400).json({ ok: false, error: err?.message || 'Failed to delete demo.' });
      }
    }
  );

  // SSR Meta & Security Headers (CSP + Microphone Permissions-Policy) for /demo/:slug
  app.get('/demo/:slug', async (req: Request, res: Response, next: NextFunction) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (slug.includes('.')) return next();

    try {
      const html = await options.resolveHtmlTemplate(req);
      if (!html) return next();

      const origin = getRequestOrigin(req);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
      res.setHeader('Content-Security-Policy', DEMO_PAGE_CSP);

      const result = await getPublicVoiceDemoBySlug(slug);
      if (result.available === false) {
        const isPreview = String(req.query.preview || '') === '1';
        const status = isPreview
          ? 200
          : result.reason === 'revoked' || result.reason === 'expired'
          ? 410
          : 404;
        const unavailableHtml = injectMetaTagsIntoHtml(html, {
          title: isPreview ? 'Demo Preview | Appsian' : 'Demo Unavailable | Appsian',
          description: isPreview
            ? 'Authenticated admin preview of your personalised Appsian AI voice demo.'
            : 'This AI voice agent demo is not currently available.',
          ogTitle: isPreview ? 'Demo Preview | Appsian' : 'Demo Unavailable | Appsian',
          ogDescription: isPreview
            ? 'Authenticated admin preview of your personalised Appsian AI voice demo.'
            : 'This AI voice agent demo is not currently available.',
          ogImage: '',
          ogUrl: `${origin}/demo/${encodeURIComponent(slug)}`,
          noindex: true,
        });
        return res.status(status).send(unavailableHtml);
      }

      const injected = injectMetaTagsIntoHtml(html, {
        title: `${result.demo.businessName} — Live AI Receptionist Demo | Appsian`,
        description:
          result.demo.headline ||
          `Speak directly with a live AI receptionist tailored for ${result.demo.businessName}.`,
        ogTitle: `${result.demo.businessName} — Personalised AI Voice Demo`,
        ogDescription:
          result.demo.headline ||
          `Interactive browser voice demo powered by Appsian.`,
        ogImage: '',
        ogUrl: `${origin}/demo/${result.demo.slug}`,
        noindex: true,
      });
      return res.status(200).send(injected);
    } catch (err) {
      return next(err);
    }
  });

  // SSR Meta Injection for Shareable Revenue Calculator (/revenue-calculator)
  app.get('/revenue-calculator', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const html = await options.resolveHtmlTemplate(req);
      if (!html) return next();

      const origin = getRequestOrigin(req);
      const injected = injectMetaTagsIntoHtml(html, {
        title: 'Missed-Call Revenue Calculator for UK Trades | Appsian',
        description:
          'Free 5-input calculator for UK trade businesses. Estimate unrecovered enquiries, missed jobs, and weekly, monthly, and yearly revenue exposure — no signup required.',
        ogTitle: 'How Much Revenue Could Missed Calls Be Costing Your Business?',
        ogDescription:
          'Free calculator for UK trade businesses: enter 5 numbers to estimate missed enquiries, missed jobs, and weekly, monthly, and yearly revenue exposure. No signup required.',
        ogImage: '',
        ogUrl: `${origin}/revenue-calculator`,
        noindex: false,
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      return res.status(200).send(injected);
    } catch (err) {
      return next(err);
    }
  });

  // Signed Private File Download Delivery
  app.get('/api/download', async (req: Request, res: Response) => {
    const fileId = String(req.query.fileId || '').trim();
    const scope = String(req.query.scope || '').trim().toLowerCase();
    const expStr = String(req.query.exp || '').trim();
    const sig = String(req.query.sig || '').trim();

    if (
      !/^[a-zA-Z0-9_-]{8,100}$/.test(fileId) ||
      !(scope === 'admin-test' || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(scope)) ||
      !/^\d{10,16}$/.test(expStr) ||
      !/^[a-f0-9]{64}$/.test(sig)
    ) {
      return res.status(400).send('Invalid download link.');
    }

    const expMs = Number(expStr);
    if (!Number.isFinite(expMs) || Date.now() > expMs) {
      return res
        .status(410)
        .send('This download link has expired. Please request a fresh link.');
    }

    const expectedSig = signDownloadPayload(fileId, expMs, scope);
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(403).send('Invalid download signature.');
    }

    let matchedResourceFile: ResourceFileRef | undefined;
    if (scope !== 'admin-test') {
      const resource = await lookupPublishedResourceBySlug(scope);
      if (!resource || isResourceExpired(resource.expiresAt)) {
        return res.status(410).send('This resource is no longer available for download.');
      }
      matchedResourceFile = Array.isArray(resource.files)
        ? resource.files.find((f) => f?.fileId === fileId)
        : undefined;
      const belongsToResource = resource.storageFileId === fileId || Boolean(matchedResourceFile);
      if (!belongsToResource) {
        return res.status(403).send('This file is not associated with the requested resource.');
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

    const meta = await readFilesMeta();
    const record = await resolvePrivateFileRecord(fileId, meta, matchedResourceFile);
    if (!record) {
      return res.status(404).send('File not found.');
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${record.fileName.replace(/"/g, '')}"`
    );

    if (IS_VERCEL) {
      if (!hasVercelBlobConfig()) {
        return res.status(503).send('File storage is not configured.');
      }
      try {
        const target = record.blobPathname || `${BLOB_FILES_PREFIX}${record.storedName}`;
        if (record.blobAccess === 'public' && record.blobUrl) {
          const upstream = await fetch(record.blobUrl, { cache: 'no-store' });
          if (!upstream.ok) return res.status(404).send('File is no longer available.');
          const buf = Buffer.from(await upstream.arrayBuffer());
          return res.status(200).send(buf);
        }
        try {
          const blobRes = await blobGet(target, { access: 'private', useCache: false });
          if (blobRes?.stream) {
            const buf = await readStreamToBuffer(blobRes.stream);
            return res.status(200).send(buf);
          }
        } catch {
          const pubRes = await blobGet(target, { access: 'public', useCache: false });
          if (pubRes?.stream) {
            const buf = await readStreamToBuffer(pubRes.stream);
            return res.status(200).send(buf);
          }
        }
        return res.status(404).send('File is no longer available.');
      } catch (err) {
        console.error('[download] Vercel Blob read failed:', err);
        return res.status(404).send('File is no longer available.');
      }
    }

    const { storageDir } = getLocalStoragePaths();
    const filePath = path.resolve(storageDir, record.storedName);
    if (!filePath.startsWith(storageDir + path.sep) || !fs.existsSync(filePath)) {
      return res.status(404).send('File is no longer available.');
    }
    return res.sendFile(filePath);
  });

  // ---------------- SSR META INJECTION FOR LINKEDIN & CRAWLERS (/resources/:slug) ----------------
  app.get('/resources/:slug', async (req: Request, res: Response, next: NextFunction) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (slug.includes('.')) {
      return next();
    }

    try {
      const redirectTarget = await lookupSlugRedirect(slug);
      if (redirectTarget && redirectTarget !== slug) {
        const qIndex = req.originalUrl.indexOf('?');
        const querySuffix = qIndex >= 0 ? req.originalUrl.slice(qIndex) : '';
        return res.redirect(
          301,
          `/resources/${encodeURIComponent(redirectTarget)}${querySuffix}`
        );
      }

      const html = await options.resolveHtmlTemplate(req);
      if (!html) {
        return next();
      }

      const origin = getRequestOrigin(req);
      const resource = await lookupPublishedResourceBySlug(slug);

      if (!resource) {
        const notFoundHtml = injectMetaTagsIntoHtml(html, {
          title: 'Resource Not Found | Appsian',
          description: 'This resource page is not available.',
          ogTitle: 'Resource Not Found | Appsian',
          ogDescription: 'This resource page is not available.',
          ogImage: '',
          ogUrl: `${origin}/resources/${encodeURIComponent(slug)}`,
          noindex: true,
        });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.status(404).send(notFoundHtml);
      }

      if (isResourceExpired(resource.expiresAt)) {
        const expiredHtml = injectMetaTagsIntoHtml(html, {
          title: `${resource.title} (Unavailable) | Appsian`,
          description: 'This resource is no longer available.',
          ogTitle: resource.ogTitle || resource.title,
          ogDescription: 'This resource is no longer available.',
          ogImage: '',
          ogUrl: `${origin}/resources/${resource.slug}`,
          noindex: true,
        });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.status(410).send(expiredHtml);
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

      const injectedHtml = injectMetaTagsIntoHtml(html, {
        title: `${resource.title} | Appsian`,
        description: resource.shortDescription.trim() || resolvedOgDesc,
        ogTitle: resolvedOgTitle,
        ogDescription: resolvedOgDesc,
        ogImage: absoluteOgImage,
        ogUrl: `${origin}/resources/${resource.slug}`,
        noindex: resource.noindex,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      return res.status(200).send(injectedHtml);
    } catch (err) {
      return next(err);
    }
  });

  // Ensure unmatched /api/* routes always return JSON (never HTML/text)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });
}
