import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import leadHandler from './api/lead.ts';
import {
  buildSubmissionsCsv,
  checkResourceSubmitRateLimit,
  cleanUtmField,
  deleteSubmissionById,
  getAnalyticsSummary,
  isBotUserAgent,
  listSubmissions,
  markSubmissionsSeen,
  recordAnonymousView,
  sendResourceLeadNotifications,
  upsertSubmissionAndLogDownloads,
} from './serverStore.ts';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'zuhayer92@gmail.com').trim().toLowerCase();
const MAX_UPLOAD_MB = Math.max(1, Math.min(200, Number(process.env.MAX_UPLOAD_MB) || 25));
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const SIGNING_SECRET =
  (process.env.SIGNED_URL_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const POLICY_VERSION = '2026-11';

const STORAGE_DIR = path.resolve(process.cwd(), '.private_storage');
const DATA_DIR = path.resolve(process.cwd(), '.private_data');
const FILES_META_PATH = path.resolve(DATA_DIR, 'files_meta.json');

fs.mkdirSync(STORAGE_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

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
  json: ['application/json', 'text/json', 'text/plain'],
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

function readFilesMeta(): Record<string, PrivateFileRecord> {
  try {
    if (!fs.existsSync(FILES_META_PATH)) return {};
    const raw = fs.readFileSync(FILES_META_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeFilesMeta(meta: Record<string, PrivateFileRecord>): void {
  const tmpPath = `${FILES_META_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(meta, null, 2), 'utf8');
  fs.renameSync(tmpPath, FILES_META_PATH);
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
      JSON.parse(buf.toString('utf8'));
    } catch {
      return 'JSON file contains invalid JSON syntax.';
    }
  }
  return null;
}

function signDownloadPayload(fileId: string, expMs: number, scope: string): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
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
    // Primary query: composite filter (slug == slug AND status == 'published')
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

    // Fallback: single-field query on status == 'published' (no composite index needed)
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

  let out = html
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Preserve existing lead submission endpoint
  app.post('/api/lead', express.json({ limit: '25kb' }), async (req, res) => {
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
      try {
        await leadHandler(req, res);
      } catch (err) {
        console.error('[lead] Handler error:', err);
        res.status(500).json({ ok: false, error: 'Could not deliver the message' });
      }
      return;
    }

    const body = req.body || {};
    if (!body.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) {
      return res.status(400).json({ ok: false, error: 'Invalid request' });
    }
    return res.status(200).json({ ok: true, devMode: true });
  });

  // ---------------- PUBLIC RESOURCE ENDPOINTS (PHASE 2) ----------------

  // 1. Fetch sanitized published resource metadata (never exposes private storage IDs or redirect URL before submit)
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

  // 2. Log anonymous view (bot-filtered + 24h visitor deduplicated)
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

      const result = recordAnonymousView({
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

  // 3. Submit resource lead form -> validate, Turnstile/honeypot/rate-limit, consent, upsert lead, issue 10-min signed URLs
  app.post(
    '/api/resources/:slug/submit',
    express.json({ limit: '20kb' }),
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const slug = String(req.params.slug || '').trim().toLowerCase();
      const body = req.body || {};

      // Honeypot check: silent success without saving or issuing download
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

      // Optional Cloudflare Turnstile verification when configured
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

      // Validate input fields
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

      // Required UK GDPR Privacy Policy consent
      if (body.agreedPrivacy !== true) {
        return res.status(400).json({
          ok: false,
          error: 'Please agree to the Privacy Policy before continuing.',
        });
      }

      // Optional separate marketing consent
      const consentMarketing = body.consentMarketing === true;

      // Build signed 10-minute download URLs for private files (supports multi-file Phase 4)
      const meta = readFilesMeta();
      const downloads: { fileName: string; fileSize: number; downloadUrl: string; expiresAt: string }[] = [];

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
          if (f.fileId && meta[f.fileId]) {
            const signed = createSignedDownloadUrl(f.fileId, 10, resource.slug);
            downloads.push({
              fileName: meta[f.fileId].fileName || f.fileName,
              fileSize: meta[f.fileId].fileSize || f.fileSize,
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

      const { submission, isRepeatRequest } = upsertSubmissionAndLogDownloads({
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
        void sendResourceLeadNotifications({ submission, isRepeatRequest });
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

  // Admin Private File Upload
  app.post(
    '/api/admin/upload',
    requireAdminAuth,
    (req: AdminAuthRequest, res: Response) => {
      uploadMiddleware.single('file')(req, res, (multerErr: any) => {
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
        if (!allowedMimes.includes(incomingMime)) {
          return res.status(400).json({
            ok: false,
            error: `File MIME type (${incomingMime || 'unknown'}) does not match .${rawExt}.`,
          });
        }

        const contentError = validateFileBuffer(rawExt, file.buffer);
        if (contentError) {
          return res.status(400).json({ ok: false, error: contentError });
        }

        const safeExt = rawExt === 'jpeg' ? 'jpg' : rawExt;
        const fileId = `file_${crypto.randomUUID().replace(/-/g, '')}`;
        const storedName = `${fileId}.${safeExt}`;
        const destPath = path.resolve(STORAGE_DIR, storedName);

        if (!destPath.startsWith(STORAGE_DIR + path.sep)) {
          return res.status(400).json({ ok: false, error: 'Invalid storage path.' });
        }

        fs.writeFileSync(destPath, file.buffer);

        const meta = readFilesMeta();
        meta[fileId] = {
          fileId,
          fileName: displayName,
          safeExt,
          mimeType: incomingMime,
          fileSize: file.size,
          storedName,
          uploadedBy: req.adminUser?.uid || 'admin',
          createdAt: new Date().toISOString(),
        };
        writeFilesMeta(meta);

        return res.status(200).json({
          ok: true,
          file: {
            fileId,
            fileName: displayName,
            fileSize: file.size,
            mimeType: incomingMime,
          },
        });
      });
    }
  );

  // Admin Private File Deletion
  app.delete(
    '/api/admin/files/:fileId',
    requireAdminAuth,
    (req: AdminAuthRequest, res: Response) => {
      const fileId = String(req.params.fileId || '').trim();
      if (!/^file_[a-f0-9]{16,64}$/.test(fileId)) {
        return res.status(400).json({ ok: false, error: 'Invalid file ID' });
      }

      const meta = readFilesMeta();
      const record = meta[fileId];
      if (!record) {
        return res.status(200).json({ ok: true });
      }

      const targetPath = path.resolve(STORAGE_DIR, record.storedName);
      if (targetPath.startsWith(STORAGE_DIR + path.sep) && fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      delete meta[fileId];
      writeFilesMeta(meta);

      return res.status(200).json({ ok: true });
    }
  );

  // Admin Signed Download URL Test Endpoint
  app.post(
    '/api/admin/test-download-url',
    requireAdminAuth,
    express.json({ limit: '10kb' }),
    (req: AdminAuthRequest, res: Response) => {
      const fileId = String(req.body?.fileId || '').trim();
      if (!/^file_[a-f0-9]{16,64}$/.test(fileId)) {
        return res.status(400).json({ ok: false, error: 'Invalid file ID' });
      }
      const meta = readFilesMeta();
      if (!meta[fileId]) {
        return res.status(404).json({ ok: false, error: 'Private file not found' });
      }
      const signed = createSignedDownloadUrl(fileId, 10);
      return res.status(200).json({ ok: true, ...signed });
    }
  );

  // Admin Submissions List (Phase 3)
  app.get('/api/admin/submissions', requireAdminAuth, (req: AdminAuthRequest, res: Response) => {
    const resourceId = typeof req.query.resourceId === 'string' ? req.query.resourceId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const result = listSubmissions({ resourceId, search });
    return res.status(200).json({ ok: true, ...result });
  });

  // Admin Mark Submissions Seen (Phase 3)
  app.post(
    '/api/admin/submissions/mark-seen',
    requireAdminAuth,
    express.json({ limit: '50kb' }),
    (req: AdminAuthRequest, res: Response) => {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : undefined;
      const result = markSubmissionsSeen(ids);
      return res.status(200).json({ ok: true, ...result });
    }
  );

  // Admin Delete Lead (GDPR erasure, Phase 3)
  app.delete(
    '/api/admin/submissions/:id',
    requireAdminAuth,
    (req: AdminAuthRequest, res: Response) => {
      const id = String(req.params.id || '').trim();
      if (!/^sub_[a-f0-9]{16,64}$/.test(id)) {
        return res.status(400).json({ ok: false, error: 'Invalid submission ID' });
      }
      const removed = deleteSubmissionById(id);
      if (!removed) {
        return res.status(404).json({ ok: false, error: 'Lead not found' });
      }
      return res.status(200).json({ ok: true });
    }
  );

  // Admin Analytics Summary (Phase 3)
  app.get('/api/admin/analytics', requireAdminAuth, (_req: AdminAuthRequest, res: Response) => {
    const summary = getAnalyticsSummary();
    return res.status(200).json({ ok: true, ...summary });
  });

  // Admin CSV Export (Phase 3, RFC-4180 + formula-injection escaped)
  app.get('/api/admin/export-csv', requireAdminAuth, (req: AdminAuthRequest, res: Response) => {
    const resourceId = typeof req.query.resourceId === 'string' ? req.query.resourceId : undefined;
    const { submissions } = listSubmissions({ resourceId });
    const csv = buildSubmissionsCsv(submissions);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="appsian-leads-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    return res.status(200).send(csv);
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
      return res.status(410).send('This download link has expired. Please request a fresh link.');
    }

    const expectedSig = signDownloadPayload(fileId, expMs, scope);
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return res.status(403).send('Invalid download signature.');
    }

    // Verify resource is still published, unexpired, and owns this file
    if (scope !== 'admin-test') {
      const resource = await lookupPublishedResourceBySlug(scope);
      if (!resource || isResourceExpired(resource.expiresAt)) {
        return res.status(410).send('This resource is no longer available for download.');
      }
      const belongsToResource =
        resource.storageFileId === fileId ||
        (Array.isArray(resource.files) && resource.files.some((f) => f?.fileId === fileId));
      if (!belongsToResource) {
        return res.status(403).send('This file is not associated with the requested resource.');
      }
    }

    const meta = readFilesMeta();
    const record = meta[fileId];
    if (!record) {
      return res.status(404).send('File not found.');
    }

    const filePath = path.resolve(STORAGE_DIR, record.storedName);
    if (!filePath.startsWith(STORAGE_DIR + path.sep) || !fs.existsSync(filePath)) {
      return res.status(404).send('File is no longer available.');
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${record.fileName.replace(/"/g, '')}"`
    );

    return res.sendFile(filePath);
  });

  let viteServer: ViteDevServer | null = null;
  if (!IS_PROD) {
    viteServer = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
  }

  // ---------------- SSR META INJECTION FOR LINKEDIN & CRAWLERS (/resources/:slug) ----------------
  app.get('/resources/:slug', async (req: Request, res: Response, next: NextFunction) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    // Skip Vite module/asset requests if any contain dots
    if (slug.includes('.')) {
      return next();
    }

    try {
      // Automatic permanent redirect when published slug changed
      const redirectTarget = await lookupSlugRedirect(slug);
      if (redirectTarget && redirectTarget !== slug) {
        const qIndex = req.originalUrl.indexOf('?');
        const querySuffix = qIndex >= 0 ? req.originalUrl.slice(qIndex) : '';
        return res.redirect(301, `/resources/${encodeURIComponent(redirectTarget)}${querySuffix}`);
      }

      const templatePath = IS_PROD
        ? path.resolve(process.cwd(), 'dist', 'index.html')
        : path.resolve(process.cwd(), 'index.html');
      let html = fs.readFileSync(templatePath, 'utf8');
      if (viteServer) {
        html = await viteServer.transformIndexHtml(req.originalUrl, html);
      }

      const resource = await lookupPublishedResourceBySlug(slug);
      const origin = getRequestOrigin(req);

      if (!resource) {
        const notFoundHtml = injectMetaTagsIntoHtml(html, {
          title: 'Resource Not Found | Appsian',
          description: 'The requested Appsian resource could not be found.',
          ogTitle: 'Resource Not Found | Appsian',
          ogDescription: 'The requested Appsian resource could not be found.',
          ogImage: '',
          ogUrl: `${origin}/resources/${slug}`,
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

  if (viteServer) {
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Appsian server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
