import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { get as blobGet, list as blobList, put as blobPut } from '@vercel/blob';
import { resolveCountryFromHeadersAndTz } from './serverStore.ts';

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const DEMOS_BLOB_PATH = 'appsian-private/demos_store.json';

export type VoiceDemoProviderId = 'vapi' | 'retell' | 'elevenlabs';
export type VoiceDemoStatus = 'draft' | 'published' | 'unpublished' | 'revoked' | 'expired';
export type VoiceDemoEventType =
  | 'page_view'
  | 'demo_started'
  | 'demo_completed'
  | 'contact_clicked'
  | 'call_failed';

export const ALLOWED_DEMO_PROVIDERS: VoiceDemoProviderId[] = ['vapi', 'retell', 'elevenlabs'];
export const ALLOWED_DEMO_EVENT_TYPES: VoiceDemoEventType[] = [
  'page_view',
  'demo_started',
  'demo_completed',
  'contact_clicked',
  'call_failed',
];

export const DEFAULT_DEMO_CTA_TEXT = 'Get Your AI Receptionist Like This';

const RESERVED_DEMO_SLUGS = new Set([
  'admin',
  'api',
  'assets',
  'audio',
  'book',
  'booking',
  'demo',
  'demos',
  'favicon',
  'founding-pilot',
  'login',
  'logos',
  'new',
  'privacy',
  'resources',
  'terms',
]);

export interface EncryptedSecretPayload {
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface DemoPublicConfig {
  publicApiKey?: string;
  hasServerAuth?: boolean;
  previewMode?: boolean;
}

export interface VoiceAgentDemoRecord {
  id: string;
  businessName: string;
  slug: string;
  headline: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicConfig: DemoPublicConfig;
  secretConfigEncrypted: EncryptedSecretPayload | null;
  hasSecretConfig: boolean;
  clientId: string | null;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
  status: VoiceDemoStatus;
  telegramAlertsMuted?: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DemoDeviceType = 'Mobile' | 'Tablet' | 'Desktop';

export interface DemoLocationInfo {
  countryCode: string;
  countryName: string;
  city?: string;
  region?: string;
  location: string;
}

export interface DemoNotificationSettings {
  telegramEnabled: boolean;
  notifyOnView: boolean;
  notifyOnPlay: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface VoiceAgentDemoEventRecord {
  id: string;
  demoId: string;
  slug: string;
  eventType: VoiceDemoEventType;
  createdAt: string;
  metadata: {
    reasonCode?: string;
    provider?: string;
    deviceType?: DemoDeviceType;
    countryCode?: string;
    countryName?: string;
    city?: string;
    region?: string;
    location?: string;
  };
}

export interface SanitizedDemoEventRecord {
  id: string;
  demoId: string;
  eventType: VoiceDemoEventType;
  createdAt: string;
  metadata: {
    reasonCode?: string;
    provider?: string;
    deviceType?: DemoDeviceType;
    countryCode?: string;
    countryName?: string;
    city?: string;
    region?: string;
    location?: string;
  };
}

export interface VoiceDemoAuditRecord {
  id: string;
  demoId: string;
  action: string;
  actorEmail: string;
  summary: string;
  createdAt: string;
}

export interface DemoAnalyticsLocationCount {
  location: string;
  countryCode: string;
  count: number;
}

export interface DemoAnalyticsCounts {
  pageViews: number;
  callsStarted: number;
  callsCompleted: number;
  ctaClicks: number;
  callsFailed: number;
  lastViewedAt: string | null;
  lastLocation: string | null;
  lastCountryCode: string | null;
  topLocations: DemoAnalyticsLocationCount[];
}

export interface SanitizedAdminDemo extends Omit<VoiceAgentDemoRecord, 'secretConfigEncrypted'> {
  effectiveStatus: VoiceDemoStatus;
  analytics: DemoAnalyticsCounts;
}

export interface PublicVoiceDemoPayload {
  id: string;
  businessName: string;
  slug: string;
  headline: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicConfig: DemoPublicConfig;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
}

interface DemosStoreData {
  demos: VoiceAgentDemoRecord[];
  events: VoiceAgentDemoEventRecord[];
  auditLog: VoiceDemoAuditRecord[];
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

function emptyDemosStore(): DemosStoreData {
  return {
    demos: [],
    events: [],
    auditLog: [],
    notificationSettings: defaultDemoNotificationSettings(),
  };
}

function hasVercelBlobConfig(): boolean {
  return Boolean(
    (process.env.BLOB_READ_WRITE_TOKEN || '').trim() ||
      (process.env.BLOB_STORE_ID || '').trim()
  );
}

function getLocalDemosStorePath(): { dataDir: string; storePath: string } {
  const dataDir = path.resolve(process.cwd(), '.private_data');
  const storePath = path.resolve(dataDir, 'demos_store.json');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return { dataDir, storePath };
}

const RUNTIME_FALLBACK_DEMO_KEY = crypto.randomBytes(32);

function deriveEncryptionKey(): Buffer {
  const explicit = (process.env.DEMO_SECRET_ENCRYPTION_KEY || '').trim();
  if (explicit) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const signedSecret = (process.env.SIGNED_URL_SECRET || '').trim();
  if (signedSecret) {
    return crypto
      .createHmac('sha256', signedSecret)
      .update('appsian-demo-secrets-v1')
      .digest();
  }
  const blobToken = (process.env.BLOB_READ_WRITE_TOKEN || '').trim();
  if (IS_VERCEL && blobToken) {
    return crypto
      .createHmac('sha256', blobToken)
      .update('appsian-demo-secrets-v1')
      .digest();
  }
  return RUNTIME_FALLBACK_DEMO_KEY;
}

export function encryptDemoSecretConfig(secretObj: Record<string, string>): EncryptedSecretPayload {
  const key = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(secretObj);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptDemoSecretConfig(
  payload: EncryptedSecretPayload
): Record<string, string> {
  const key = deriveEncryptionKey();
  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  return JSON.parse(plaintext) as Record<string, string>;
}

async function readStreamToString(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function putBlobJson(pathname: string, payload: unknown): Promise<void> {
  const body = JSON.stringify(payload, null, 2);
  try {
    await blobPut(pathname, body, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      contentType: 'application/json',
    });
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (msg.includes('public store') || msg.includes('access must be')) {
      await blobPut(pathname, body, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 60,
        contentType: 'application/json',
      });
      return;
    }
    throw err;
  }
}

async function readDemosStore(): Promise<DemosStoreData> {
  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) return emptyDemosStore();
    try {
      let raw = '';
      try {
        const res = await blobGet(DEMOS_BLOB_PATH, { access: 'private', useCache: false });
        if (res?.stream) raw = await readStreamToString(res.stream);
      } catch {
        try {
          const res = await blobGet(DEMOS_BLOB_PATH, { access: 'public', useCache: false });
          if (res?.stream) raw = await readStreamToString(res.stream);
        } catch {
          const { blobs } = await blobList({ prefix: DEMOS_BLOB_PATH, limit: 5 });
          const exact = blobs.find((b) => b.pathname === DEMOS_BLOB_PATH);
          if (!exact) return emptyDemosStore();
          const sep = exact.url.includes('?') ? '&' : '?';
          const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, { cache: 'no-store' });
          if (res.ok) raw = await res.text();
        }
      }
      if (!raw) return emptyDemosStore();
      const parsed = JSON.parse(raw);
      return {
        demos: Array.isArray(parsed?.demos) ? parsed.demos : [],
        events: Array.isArray(parsed?.events) ? parsed.events : [],
        auditLog: Array.isArray(parsed?.auditLog) ? parsed.auditLog : [],
        notificationSettings: normalizeDemoNotificationSettings(parsed?.notificationSettings),
      };
    } catch {
      return emptyDemosStore();
    }
  }

  const { storePath } = getLocalDemosStorePath();
  if (!fs.existsSync(storePath)) return emptyDemosStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    return {
      demos: Array.isArray(parsed?.demos) ? parsed.demos : [],
      events: Array.isArray(parsed?.events) ? parsed.events : [],
      auditLog: Array.isArray(parsed?.auditLog) ? parsed.auditLog : [],
      notificationSettings: normalizeDemoNotificationSettings(parsed?.notificationSettings),
    };
  } catch {
    return emptyDemosStore();
  }
}

async function writeDemosStore(store: DemosStoreData): Promise<void> {
  const trimmed: DemosStoreData = {
    demos: store.demos,
    events: store.events.slice(0, 50000),
    auditLog: store.auditLog.slice(0, 2000),
    notificationSettings: normalizeDemoNotificationSettings(store.notificationSettings),
  };

  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) {
      throw new Error('Vercel Blob storage is not configured.');
    }
    await putBlobJson(DEMOS_BLOB_PATH, trimmed);
    return;
  }

  const { dataDir, storePath } = getLocalDemosStorePath();
  const tmpPath = path.resolve(dataDir, `demos_store.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(trimmed, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

let demoLockQueue: Promise<void> = Promise.resolve();

function withDemoStoreLock<T>(task: () => Promise<T>): Promise<T> {
  const next = demoLockQueue.then(task, task);
  demoLockQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

// ---------- Validation & Normalization Helpers ----------

export function slugifyBusinessName(name: string): string {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export function validateDemoSlug(slug: string): string | null {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return 'URL slug is required.';
  if (clean.length < 3 || clean.length > 60) {
    return 'URL slug must be between 3 and 60 characters.';
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(clean)) {
    return 'URL slug may only contain lowercase letters, numbers, and single hyphens.';
  }
  if (RESERVED_DEMO_SLUGS.has(clean)) {
    return `The slug "${clean}" is reserved and cannot be used.`;
  }
  return null;
}

export function validateSafeHttpUrl(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'CTA destination URL is required when CTA is enabled.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalized: '',
        error: 'CTA destination must use http:// or https://.',
      };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Please enter a valid HTTP or HTTPS URL (e.g. https://appsianai.digital/booking).',
    };
  }
}

export function isDemoExpired(demo: Pick<VoiceAgentDemoRecord, 'status' | 'expiresAt'>): boolean {
  if (demo.status === 'expired') return true;
  if (!demo.expiresAt) return false;
  const ts = Date.parse(demo.expiresAt);
  if (Number.isNaN(ts)) return false;
  return ts <= Date.now();
}

export function getEffectiveDemoStatus(demo: VoiceAgentDemoRecord): VoiceDemoStatus {
  if (demo.status === 'revoked') return 'revoked';
  if (demo.status === 'published' && isDemoExpired(demo)) return 'expired';
  return demo.status;
}

function appendDemoAudit(
  store: DemosStoreData,
  entry: Omit<VoiceDemoAuditRecord, 'id' | 'createdAt'>
): void {
  store.auditLog.unshift({
    id: `daud_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
}

function emptyAnalyticsCounts(): DemoAnalyticsCounts {
  return {
    pageViews: 0,
    callsStarted: 0,
    callsCompleted: 0,
    ctaClicks: 0,
    callsFailed: 0,
    lastViewedAt: null,
    lastLocation: null,
    lastCountryCode: null,
    topLocations: [],
  };
}

function computeAnalyticsByDemoId(
  events: VoiceAgentDemoEventRecord[]
): Map<string, DemoAnalyticsCounts> {
  const map = new Map<string, DemoAnalyticsCounts>();
  const locMaps = new Map<string, Map<string, { location: string; countryCode: string; count: number }>>();
  for (const ev of events) {
    let counts = map.get(ev.demoId);
    if (!counts) {
      counts = emptyAnalyticsCounts();
      map.set(ev.demoId, counts);
    }
    if (ev.eventType === 'page_view') {
      counts.pageViews += 1;
      const evLocation = (ev.metadata?.location || ev.metadata?.countryName || '').trim();
      const evCountryCode = (ev.metadata?.countryCode || '').trim().toUpperCase();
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

function sanitizeDemoForAdmin(
  demo: VoiceAgentDemoRecord,
  analyticsMap: Map<string, DemoAnalyticsCounts>
): SanitizedAdminDemo {
  const { secretConfigEncrypted: _hidden, ...rest } = demo;
  return {
    ...rest,
    telegramAlertsMuted: Boolean(demo.telegramAlertsMuted),
    effectiveStatus: getEffectiveDemoStatus(demo),
    analytics: analyticsMap.get(demo.id) || emptyAnalyticsCounts(),
  };
}

function validateProviderFieldsForPublish(demo: VoiceAgentDemoRecord): void {
  if (!demo.businessName.trim()) {
    throw new Error('Business name is required before publishing.');
  }
  const slugErr = validateDemoSlug(demo.slug);
  if (slugErr) {
    throw new Error(slugErr);
  }
  if (!demo.assistantId.trim()) {
    throw new Error('Assistant ID is required before publishing.');
  }
  if (demo.provider === 'vapi') {
    if (!(demo.publicConfig?.publicApiKey || '').trim()) {
      throw new Error('Vapi Public API Key is required before publishing.');
    }
  } else if (demo.provider === 'retell') {
    const hasServerKey =
      Boolean(demo.hasSecretConfig && demo.secretConfigEncrypted) ||
      Boolean((process.env.RETELL_API_KEY || '').trim());
    const hasPublicKey = Boolean((demo.publicConfig?.publicApiKey || '').trim());
    if (!hasServerKey && !hasPublicKey) {
      throw new Error('Retell Server API Key or Retell Public Key is required before publishing.');
    }
  } else {
    throw new Error(
      `Provider "${demo.provider}" browser live-call adapter is not enabled yet. Select Vapi or Retell AI to publish live browser voice demos.`
    );
  }
  if (demo.showCta) {
    if (!demo.ctaText.trim()) {
      throw new Error('CTA button text is required when CTA is enabled.');
    }
    const urlCheck = validateSafeHttpUrl(demo.ctaUrl);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error || 'Valid HTTP/HTTPS CTA URL is required.');
    }
  }
  if (demo.expiresAt) {
    const expMs = Date.parse(demo.expiresAt);
    if (Number.isNaN(expMs)) {
      throw new Error('Expiry date must be a valid date.');
    }
    if (expMs <= Date.now()) {
      throw new Error('Expiry date must be in the future before publishing.');
    }
  }
}

// ---------- Rate Limiting for Public Demo Events ----------

const demoEventRateWindow = new Map<string, number[]>();

export function checkDemoEventRateLimit(
  ipAddress: string,
  slug: string,
  eventType: VoiceDemoEventType
): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = eventType === 'page_view' ? 20 : 30;
  const key = `${ipAddress || 'unknown'}::${slug}::${eventType}`;
  const recent = (demoEventRateWindow.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= maxRequests) {
    demoEventRateWindow.set(key, recent);
    return false;
  }
  recent.push(now);
  demoEventRateWindow.set(key, recent);
  if (demoEventRateWindow.size > 4000) {
    for (const [k, list] of demoEventRateWindow.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) {
        demoEventRateWindow.delete(k);
      }
    }
  }
  return true;
}

// ---------- Admin Operations ----------

export interface CreateOrUpdateDemoInput {
  businessName: string;
  slug: string;
  headline?: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicApiKey?: string;
  privateApiKey?: string;
  clientId?: string | null;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
  expiresAt?: string | null;
}

function normalizeAndValidateInput(
  input: CreateOrUpdateDemoInput,
  options: { requireMinimumDraft?: boolean }
): {
  businessName: string;
  slug: string;
  headline: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicConfig: DemoPublicConfig;
  privateApiKey: string;
  clientId: string | null;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
  expiresAt: string | null;
} {
  const businessName = String(input.businessName || '').trim().slice(0, 140);
  if (!businessName) {
    throw new Error('Business name is required.');
  }

  const slug = String(input.slug || '').trim().toLowerCase();
  const slugErr = validateDemoSlug(slug);
  if (slugErr) {
    throw new Error(slugErr);
  }

  const headline = String(input.headline || '').trim().slice(0, 240);
  const provider = ALLOWED_DEMO_PROVIDERS.includes(input.provider) ? input.provider : 'vapi';
  const assistantId = String(input.assistantId || '').trim().slice(0, 180);
  const publicApiKey = String(input.publicApiKey || '').trim().slice(0, 300);
  const privateApiKey = String(input.privateApiKey || '').trim().slice(0, 500);
  const clientIdRaw = typeof input.clientId === 'string' ? input.clientId.trim().slice(0, 120) : '';
  const clientId = clientIdRaw || null;

  if (!options.requireMinimumDraft) {
    if (!assistantId) {
      throw new Error('Assistant ID is required.');
    }
    if (provider === 'vapi' && !publicApiKey) {
      throw new Error('Vapi Public API Key is required.');
    }
  }

  const showCta = Boolean(input.showCta);
  const ctaText = (String(input.ctaText || '').trim() || DEFAULT_DEMO_CTA_TEXT).slice(0, 100);
  let ctaUrl = String(input.ctaUrl || '').trim().slice(0, 1000);

  if (showCta) {
    const urlCheck = validateSafeHttpUrl(ctaUrl);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error || 'Invalid CTA URL.');
    }
    ctaUrl = urlCheck.normalized;
  } else if (ctaUrl) {
    const urlCheck = validateSafeHttpUrl(ctaUrl);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error || 'Invalid CTA URL.');
    }
    ctaUrl = urlCheck.normalized;
  }

  let expiresAt: string | null = null;
  if (input.expiresAt && String(input.expiresAt).trim()) {
    const parsed = Date.parse(String(input.expiresAt).trim());
    if (Number.isNaN(parsed)) {
      throw new Error('Invalid expiry date.');
    }
    expiresAt = new Date(parsed).toISOString();
  }

  return {
    businessName,
    slug,
    headline,
    provider,
    assistantId,
    publicConfig: publicApiKey ? { publicApiKey } : {},
    privateApiKey,
    clientId,
    showCta,
    ctaText,
    ctaUrl,
    expiresAt,
  };
}

export async function listAdminVoiceDemos(): Promise<{
  demos: SanitizedAdminDemo[];
  auditLog: VoiceDemoAuditRecord[];
  notificationSettings: DemoNotificationSettings;
  telegramConfigured: boolean;
}> {
  const store = await readDemosStore();
  const analyticsMap = computeAnalyticsByDemoId(store.events);
  const demos = [...store.demos]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map((d) => sanitizeDemoForAdmin(d, analyticsMap));
  return {
    demos,
    auditLog: [...store.auditLog].slice(0, 120),
    notificationSettings: store.notificationSettings,
    telegramConfigured: isDemoTelegramConfigured(),
  };
}

export async function getAdminVoiceDemoById(id: string): Promise<{
  demo: SanitizedAdminDemo;
  auditLog: VoiceDemoAuditRecord[];
  recentEvents: SanitizedDemoEventRecord[];
  notificationSettings: DemoNotificationSettings;
  telegramConfigured: boolean;
}> {
  const store = await readDemosStore();
  const demo = store.demos.find((d) => d.id === id);
  if (!demo) {
    throw new Error('Demo not found.');
  }
  const analyticsMap = computeAnalyticsByDemoId(store.events);
  const demoAudit = store.auditLog.filter((a) => a.demoId === id).slice(0, 50);
  const recentEvents: SanitizedDemoEventRecord[] = store.events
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
  return {
    demo: sanitizeDemoForAdmin(demo, analyticsMap),
    auditLog: demoAudit,
    recentEvents,
    notificationSettings: store.notificationSettings,
    telegramConfigured: isDemoTelegramConfigured(),
  };
}

function buildPublicDemoConfig(
  demo: VoiceAgentDemoRecord,
  options?: { previewMode?: boolean }
): DemoPublicConfig {
  const cfg: DemoPublicConfig = {};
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

export async function getAdminPreviewVoiceDemoBySlug(
  slug: string
): Promise<PublicVoiceDemoPayload | null> {
  const cleanSlug = String(slug || '').trim().toLowerCase();
  if (!cleanSlug) return null;
  const store = await readDemosStore();
  const demo = store.demos.find((d) => d.slug === cleanSlug);
  if (!demo) return null;
  return {
    id: demo.id,
    businessName: demo.businessName,
    slug: demo.slug,
    headline: demo.headline,
    provider: demo.provider,
    assistantId: demo.assistantId,
    publicConfig: buildPublicDemoConfig(demo, { previewMode: true }),
    showCta: demo.showCta,
    ctaText: demo.ctaText,
    ctaUrl: demo.ctaUrl,
  };
}

export async function createVoiceDemo(params: {
  input: CreateOrUpdateDemoInput;
  actorEmail: string;
}): Promise<SanitizedAdminDemo> {
  const normalized = normalizeAndValidateInput(params.input, { requireMinimumDraft: true });

  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    if (store.demos.some((d) => d.slug === normalized.slug)) {
      throw new Error(`A demo with slug "${normalized.slug}" already exists. Please choose another slug.`);
    }

    const nowIso = new Date().toISOString();
    const secretConfigEncrypted = normalized.privateApiKey
      ? encryptDemoSecretConfig({ apiKey: normalized.privateApiKey })
      : null;

    const record: VoiceAgentDemoRecord = {
      id: `demo_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
      businessName: normalized.businessName,
      slug: normalized.slug,
      headline: normalized.headline,
      provider: normalized.provider,
      assistantId: normalized.assistantId,
      publicConfig: normalized.publicConfig,
      secretConfigEncrypted,
      hasSecretConfig: Boolean(secretConfigEncrypted),
      clientId: normalized.clientId,
      showCta: normalized.showCta,
      ctaText: normalized.ctaText,
      ctaUrl: normalized.ctaUrl,
      status: 'draft',
      publishedAt: null,
      expiresAt: normalized.expiresAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.demos.unshift(record);
    appendDemoAudit(store, {
      demoId: record.id,
      action: 'demo_created',
      actorEmail: params.actorEmail,
      summary: `Created draft demo "${record.businessName}" (/demo/${record.slug})`,
    });

    await writeDemosStore(store);
    return sanitizeDemoForAdmin(record, computeAnalyticsByDemoId(store.events));
  });
}

export async function updateVoiceDemo(params: {
  id: string;
  input: CreateOrUpdateDemoInput;
  actorEmail: string;
}): Promise<{ demo: SanitizedAdminDemo; autoUnpublished: boolean; slugChanged: boolean }> {
  const normalized = normalizeAndValidateInput(params.input, { requireMinimumDraft: true });

  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const idx = store.demos.findIndex((d) => d.id === params.id);
    if (idx < 0) {
      throw new Error('Demo not found.');
    }

    const existing = store.demos[idx];
    if (existing.status === 'revoked') {
      throw new Error('Revoked demos are permanently invalidated and cannot be edited.');
    }

    if (store.demos.some((d) => d.id !== params.id && d.slug === normalized.slug)) {
      throw new Error(`Slug "${normalized.slug}" is already used by another demo.`);
    }

    const slugChanged = existing.slug !== normalized.slug;
    const wasPublished = existing.status === 'published';

    const nextSecretEncrypted = normalized.privateApiKey
      ? encryptDemoSecretConfig({ apiKey: normalized.privateApiKey })
      : existing.provider === normalized.provider
      ? existing.secretConfigEncrypted
      : null;

    const nowIso = new Date().toISOString();
    const nextStatus: VoiceDemoStatus = wasPublished ? 'unpublished' : existing.status;

    const updated: VoiceAgentDemoRecord = {
      ...existing,
      businessName: normalized.businessName,
      slug: normalized.slug,
      headline: normalized.headline,
      provider: normalized.provider,
      assistantId: normalized.assistantId,
      publicConfig: normalized.publicConfig,
      secretConfigEncrypted: nextSecretEncrypted,
      hasSecretConfig: Boolean(nextSecretEncrypted),
      clientId: normalized.clientId,
      showCta: normalized.showCta,
      ctaText: normalized.ctaText,
      ctaUrl: normalized.ctaUrl,
      expiresAt: normalized.expiresAt,
      status: nextStatus,
      updatedAt: nowIso,
    };

    store.demos[idx] = updated;
    appendDemoAudit(store, {
      demoId: updated.id,
      action: wasPublished ? 'demo_auto_unpublished_on_edit' : 'demo_updated',
      actorEmail: params.actorEmail,
      summary: wasPublished
        ? `Updated "${updated.businessName}" (/demo/${updated.slug}) and automatically unpublished pending review${slugChanged ? ` (slug changed from ${existing.slug})` : ''}`
        : `Updated demo "${updated.businessName}" (/demo/${updated.slug})${slugChanged ? ` (slug changed from ${existing.slug})` : ''}`,
    });

    await writeDemosStore(store);
    return {
      demo: sanitizeDemoForAdmin(updated, computeAnalyticsByDemoId(store.events)),
      autoUnpublished: wasPublished,
      slugChanged,
    };
  });
}

export async function publishVoiceDemo(params: {
  id: string;
  actorEmail: string;
}): Promise<SanitizedAdminDemo> {
  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const idx = store.demos.findIndex((d) => d.id === params.id);
    if (idx < 0) throw new Error('Demo not found.');
    const existing = store.demos[idx];
    if (existing.status === 'revoked') {
      throw new Error('Revoked demos cannot be republished. Create a new demo instead.');
    }
    if (store.demos.some((d) => d.id !== existing.id && d.slug === existing.slug)) {
      throw new Error(`Slug "${existing.slug}" conflicts with another demo.`);
    }
    validateProviderFieldsForPublish(existing);

    const nowIso = new Date().toISOString();
    const updated: VoiceAgentDemoRecord = {
      ...existing,
      status: 'published',
      publishedAt: nowIso,
      updatedAt: nowIso,
    };
    store.demos[idx] = updated;

    appendDemoAudit(store, {
      demoId: updated.id,
      action: 'demo_published',
      actorEmail: params.actorEmail,
      summary: `Published demo "${updated.businessName}" at /demo/${updated.slug}`,
    });

    await writeDemosStore(store);
    return sanitizeDemoForAdmin(updated, computeAnalyticsByDemoId(store.events));
  });
}

export async function unpublishVoiceDemo(params: {
  id: string;
  actorEmail: string;
}): Promise<SanitizedAdminDemo> {
  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const idx = store.demos.findIndex((d) => d.id === params.id);
    if (idx < 0) throw new Error('Demo not found.');
    const existing = store.demos[idx];
    if (existing.status === 'revoked') {
      throw new Error('Revoked demos cannot be unpublished.');
    }

    const nowIso = new Date().toISOString();
    const updated: VoiceAgentDemoRecord = {
      ...existing,
      status: 'unpublished',
      updatedAt: nowIso,
    };
    store.demos[idx] = updated;

    appendDemoAudit(store, {
      demoId: updated.id,
      action: 'demo_unpublished',
      actorEmail: params.actorEmail,
      summary: `Unpublished demo "${updated.businessName}" (/demo/${updated.slug})`,
    });

    await writeDemosStore(store);
    return sanitizeDemoForAdmin(updated, computeAnalyticsByDemoId(store.events));
  });
}

export async function revokeVoiceDemo(params: {
  id: string;
  actorEmail: string;
}): Promise<SanitizedAdminDemo> {
  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const idx = store.demos.findIndex((d) => d.id === params.id);
    if (idx < 0) throw new Error('Demo not found.');
    const existing = store.demos[idx];

    const nowIso = new Date().toISOString();
    const updated: VoiceAgentDemoRecord = {
      ...existing,
      status: 'revoked',
      updatedAt: nowIso,
    };
    store.demos[idx] = updated;

    appendDemoAudit(store, {
      demoId: updated.id,
      action: 'demo_revoked',
      actorEmail: params.actorEmail,
      summary: `Permanently revoked public link for "${updated.businessName}" (/demo/${updated.slug})`,
    });

    await writeDemosStore(store);
    return sanitizeDemoForAdmin(updated, computeAnalyticsByDemoId(store.events));
  });
}

export async function deleteVoiceDemo(params: {
  id: string;
  actorEmail: string;
}): Promise<boolean> {
  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const target = store.demos.find((d) => d.id === params.id);
    if (!target) return false;

    store.demos = store.demos.filter((d) => d.id !== params.id);
    store.events = store.events.filter((e) => e.demoId !== params.id);
    appendDemoAudit(store, {
      demoId: target.id,
      action: 'demo_deleted',
      actorEmail: params.actorEmail,
      summary: `Deleted demo "${target.businessName}" (/demo/${target.slug})`,
    });

    await writeDemosStore(store);
    return true;
  });
}

// ---------- Public Demo Endpoints ----------

export async function getPublicVoiceDemoBySlug(rawSlug: string): Promise<
  | { available: true; demo: PublicVoiceDemoPayload }
  | { available: false; reason: 'not_found' | 'unpublished' | 'revoked' | 'expired' }
> {
  const cleanSlug = String(rawSlug || '').trim().toLowerCase();
  if (!cleanSlug || validateDemoSlug(cleanSlug) !== null) {
    return { available: false, reason: 'not_found' };
  }

  const store = await readDemosStore();
  const demo = store.demos.find((d) => d.slug === cleanSlug);
  if (!demo) {
    return { available: false, reason: 'not_found' };
  }

  const effective = getEffectiveDemoStatus(demo);
  if (effective === 'revoked') {
    return { available: false, reason: 'revoked' };
  }
  if (effective === 'expired') {
    return { available: false, reason: 'expired' };
  }
  if (effective !== 'published') {
    return { available: false, reason: 'unpublished' };
  }

  return {
    available: true,
    demo: {
      id: demo.id,
      businessName: demo.businessName,
      slug: demo.slug,
      headline: demo.headline,
      provider: demo.provider,
      assistantId: demo.assistantId,
      publicConfig: buildPublicDemoConfig(demo),
      showCta: demo.showCta,
      ctaText: demo.ctaText,
      ctaUrl: demo.ctaUrl,
    },
  };
}

const retellWebCallRateWindow = new Map<string, number[]>();

export function checkRetellWebCallRateLimit(ipAddress: string, slug: string): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const key = `${ipAddress || 'unknown'}::${slug}`;
  const recent = (retellWebCallRateWindow.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 20) {
    retellWebCallRateWindow.set(key, recent);
    return false;
  }
  recent.push(now);
  retellWebCallRateWindow.set(key, recent);
  if (retellWebCallRateWindow.size > 4000) {
    for (const [k, list] of retellWebCallRateWindow.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) {
        retellWebCallRateWindow.delete(k);
      }
    }
  }
  return true;
}

export async function createRetellWebCallSession(params: {
  slug: string;
  allowUnpublished?: boolean;
}): Promise<{
  ok: true;
  session: {
    callId: string;
    accessToken: string;
    iceServers?: unknown[];
    transport?: string;
  };
} | {
  ok: false;
  status: number;
  error: string;
}> {
  const cleanSlug = String(params.slug || '').trim().toLowerCase();
  if (!cleanSlug || validateDemoSlug(cleanSlug) !== null) {
    return { ok: false, status: 404, error: 'Demo not found.' };
  }

  const store = await readDemosStore();
  const demo = store.demos.find((d) => d.slug === cleanSlug);
  if (!demo) {
    return { ok: false, status: 404, error: 'Demo not found.' };
  }

  if (!params.allowUnpublished) {
    const effective = getEffectiveDemoStatus(demo);
    if (effective === 'revoked') {
      return { ok: false, status: 410, error: 'This demo link has been revoked.' };
    }
    if (effective === 'expired') {
      return { ok: false, status: 410, error: 'This demo link has expired.' };
    }
    if (effective !== 'published') {
      return { ok: false, status: 404, error: 'This demo is not available.' };
    }
  }

  if (demo.provider !== 'retell') {
    return { ok: false, status: 400, error: 'This demo does not use the Retell provider.' };
  }

  const agentId = String(demo.assistantId || '').trim();
  if (!agentId) {
    return { ok: false, status: 400, error: 'Retell Agent ID is missing on this demo.' };
  }

  let retellApiKey = '';
  if (demo.hasSecretConfig && demo.secretConfigEncrypted) {
    try {
      const decrypted = decryptDemoSecretConfig(demo.secretConfigEncrypted);
      retellApiKey = String(decrypted?.apiKey || '').trim();
    } catch {
      return {
        ok: false,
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
      ok: false,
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
      ok: false,
      status: response.status >= 400 && response.status < 600 ? response.status : 502,
      error: msg,
    };
  }

  return {
    ok: true,
    session: {
      callId: String(parsed.call_id),
      accessToken: String(parsed.access_token),
      ...(Array.isArray(parsed.ice_servers) ? { iceServers: parsed.ice_servers } : {}),
      ...(typeof parsed.transport === 'string' ? { transport: parsed.transport } : {}),
    },
  };
}

export function parseDemoDeviceType(
  userAgent?: string | string[]
): DemoDeviceType | undefined {
  const ua = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (typeof ua !== 'string' || !ua.trim()) return undefined;
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return 'Tablet';
  }
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    return 'Mobile';
  }
  return 'Desktop';
}

function sanitizeGeoHeaderValue(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== 'string') return '';
  let decoded = first.trim();
  if (!decoded) return '';
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep raw trimmed string if malformed percent-encoding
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

export function resolveDemoLocationFromHeadersAndTz(
  headers: Record<string, string | string[] | undefined>,
  timeZone?: string
): DemoLocationInfo {
  const { countryCode, countryName } = resolveCountryFromHeadersAndTz(headers, timeZone);

  const cityKeys = [
    'x-vercel-ip-city',
    'cf-ipcity',
    'x-appengine-city',
    'cloudfront-viewer-city',
  ];
  const regionKeys = [
    'x-vercel-ip-country-region',
    'cf-region',
    'x-appengine-region',
    'cloudfront-viewer-country-region',
  ];

  let city = '';
  for (const key of cityKeys) {
    city = sanitizeGeoHeaderValue(headers[key]);
    if (city) break;
  }

  let region = '';
  for (const key of regionKeys) {
    region = sanitizeGeoHeaderValue(headers[key]);
    if (region) break;
  }

  const parts: string[] = [];
  const seen = new Set<string>();
  const addPart = (val: string) => {
    const clean = val.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    parts.push(clean);
  };

  if (city) addPart(city);
  if (region) addPart(region);
  if (countryCode !== 'UNKNOWN' && countryName && countryName !== 'Unknown') {
    addPart(countryName);
  }

  return {
    countryCode,
    countryName,
    ...(city ? { city } : {}),
    ...(region ? { region } : {}),
    location: parts.length > 0 ? parts.join(', ') : 'Unknown',
  };
}

function escapeDemoTelegramHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function countryCodeToFlag(countryCode?: string): string {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'UNKNOWN') return '🌍';
  return String.fromCodePoint(
    0x1f1e6 + (code.charCodeAt(0) - 65),
    0x1f1e6 + (code.charCodeAt(1) - 65)
  );
}

function formatDemoProviderLabel(provider: VoiceDemoProviderId): string {
  if (provider === 'retell') return 'Retell AI';
  if (provider === 'elevenlabs') return 'ElevenLabs';
  return 'Vapi';
}

function getValidatedTelegramCredentials(): { botToken: string; chatId: string } | null {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) return null;
  if (!/^[A-Za-z0-9:_-]{10,200}$/.test(botToken)) return null;
  return { botToken, chatId };
}

export function isDemoTelegramConfigured(): boolean {
  return Boolean(getValidatedTelegramCredentials());
}

export async function getDemoNotificationSettings(): Promise<{
  settings: DemoNotificationSettings;
  telegramConfigured: boolean;
}> {
  const store = await readDemosStore();
  return {
    settings: store.notificationSettings,
    telegramConfigured: isDemoTelegramConfigured(),
  };
}

export async function updateDemoNotificationSettings(params: {
  patch: Partial<Pick<DemoNotificationSettings, 'telegramEnabled' | 'notifyOnView' | 'notifyOnPlay'>>;
  actorEmail: string;
}): Promise<{ settings: DemoNotificationSettings; telegramConfigured: boolean }> {
  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const prev = store.notificationSettings;
    const next: DemoNotificationSettings = {
      telegramEnabled:
        typeof params.patch.telegramEnabled === 'boolean'
          ? params.patch.telegramEnabled
          : prev.telegramEnabled,
      notifyOnView:
        typeof params.patch.notifyOnView === 'boolean'
          ? params.patch.notifyOnView
          : prev.notifyOnView,
      notifyOnPlay:
        typeof params.patch.notifyOnPlay === 'boolean'
          ? params.patch.notifyOnPlay
          : prev.notifyOnPlay,
      updatedAt: new Date().toISOString(),
      updatedBy: params.actorEmail,
    };
    store.notificationSettings = next;
    await writeDemosStore(store);
    return {
      settings: next,
      telegramConfigured: isDemoTelegramConfigured(),
    };
  });
}

export async function updateDemoNotificationOverride(params: {
  id: string;
  muted: boolean;
  actorEmail: string;
}): Promise<SanitizedAdminDemo> {
  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const idx = store.demos.findIndex((d) => d.id === params.id);
    if (idx < 0) {
      throw new Error('Demo not found.');
    }
    const existing = store.demos[idx];
    const updated: VoiceAgentDemoRecord = {
      ...existing,
      telegramAlertsMuted: Boolean(params.muted),
    };
    store.demos[idx] = updated;
    appendDemoAudit(store, {
      demoId: updated.id,
      action: params.muted ? 'demo_telegram_muted' : 'demo_telegram_unmuted',
      actorEmail: params.actorEmail,
      summary: params.muted
        ? `Muted Telegram alerts for "${updated.businessName}"`
        : `Enabled Telegram alerts for "${updated.businessName}"`,
    });
    await writeDemosStore(store);
    return sanitizeDemoForAdmin(updated, computeAnalyticsByDemoId(store.events));
  });
}

async function postTelegramMessage(lines: string[]): Promise<{ ok: boolean; error?: string }> {
  const creds = getValidatedTelegramCredentials();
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
    const isAbort = err?.name === 'AbortError';
    return {
      ok: false,
      error: isAbort ? 'Telegram request timed out.' : 'Failed to reach Telegram API.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

const demoTelegramCooldown = new Map<string, number>();
const demoTelegramTestCooldown = new Map<string, number>();

export async function sendDemoTelegramAlert(params: {
  eventType: 'page_view' | 'demo_started';
  businessName: string;
  slug: string;
  provider: VoiceDemoProviderId;
  location?: DemoLocationInfo;
  deviceType?: DemoDeviceType;
  clientIp?: string;
  origin?: string;
}): Promise<void> {
  if (!isDemoTelegramConfigured()) return;
  const now = Date.now();
  const cooldownMs = 60 * 1000;
  const key = `${params.clientIp || 'unknown'}::${params.slug}::${params.eventType}`;
  const lastSent = demoTelegramCooldown.get(key) || 0;
  if (now - lastSent < cooldownMs) return;
  demoTelegramCooldown.set(key, now);
  if (demoTelegramCooldown.size > 4000) {
    for (const [k, ts] of demoTelegramCooldown.entries()) {
      if (now - ts >= cooldownMs) demoTelegramCooldown.delete(k);
    }
  }

  const heading =
    params.eventType === 'demo_started'
      ? '🎙️ <b>Demo Played (Call Started)</b>'
      : '👀 <b>Demo Viewed</b>';
  const flag = countryCodeToFlag(params.location?.countryCode);
  const locationText = params.location?.location || 'Unknown';
  const safeOrigin =
    typeof params.origin === 'string' && /^https?:\/\/[^/\s]+/i.test(params.origin.trim())
      ? params.origin.trim().replace(/\/+$/, '')
      : '';
  const demoUrl = safeOrigin ? `${safeOrigin}/demo/${params.slug}` : `/demo/${params.slug}`;
  const utcTime = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const lines = [
    heading,
    `<b>Business:</b> ${escapeDemoTelegramHtml(params.businessName)}`,
    `<b>Location:</b> ${flag} ${escapeDemoTelegramHtml(locationText)}`,
    `<b>Device:</b> ${escapeDemoTelegramHtml(params.deviceType || 'Unknown')}`,
    `<b>Provider:</b> ${escapeDemoTelegramHtml(formatDemoProviderLabel(params.provider))}`,
    `<b>Demo Link:</b> ${escapeDemoTelegramHtml(demoUrl)}`,
    `<b>Time:</b> ${escapeDemoTelegramHtml(utcTime)} UTC`,
  ];

  const result = await postTelegramMessage(lines);
  if (!result.ok) {
    console.error('[notify] Demo Telegram alert failed:', result.error);
  }
}

export async function sendTestDemoTelegramAlert(params: {
  actorEmail: string;
  origin?: string;
}): Promise<{ ok: boolean; status: number; error?: string }> {
  if (!isDemoTelegramConfigured()) {
    return {
      ok: false,
      status: 400,
      error:
        'Telegram is not configured. Add TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID to your server environment variables.',
    };
  }
  const now = Date.now();
  const key = (params.actorEmail || 'admin').toLowerCase();
  const last = demoTelegramTestCooldown.get(key) || 0;
  if (now - last < 15 * 1000) {
    return {
      ok: false,
      status: 429,
      error: 'Please wait a few seconds before sending another test notification.',
    };
  }
  demoTelegramTestCooldown.set(key, now);

  const store = await readDemosStore();
  const s = store.notificationSettings;
  const safeOrigin =
    typeof params.origin === 'string' && /^https?:\/\/[^/\s]+/i.test(params.origin.trim())
      ? params.origin.trim().replace(/\/+$/, '')
      : '';
  const utcTime = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const lines = [
    '✅ <b>Demo Telegram Alerts Connected</b>',
    `<b>Status:</b> ${s.telegramEnabled ? 'Enabled' : 'Paused (toggle on in Demo Analytics)'}`,
    `<b>On Demo Viewed:</b> ${s.notifyOnView ? 'On' : 'Off'}`,
    `<b>On Demo Played:</b> ${s.notifyOnPlay ? 'On' : 'Off'}`,
    ...(safeOrigin ? [`<b>Admin Panel:</b> ${escapeDemoTelegramHtml(safeOrigin)}/admin`] : []),
    `<b>Sent:</b> ${escapeDemoTelegramHtml(utcTime)} UTC`,
  ];

  const result = await postTelegramMessage(lines);
  if (!result.ok) {
    return { ok: false, status: 502, error: result.error || 'Failed to send test alert.' };
  }
  return { ok: true, status: 200 };
}

export async function recordPublicVoiceDemoEvent(params: {
  slug: string;
  eventType: VoiceDemoEventType;
  reasonCode?: string;
  deviceType?: DemoDeviceType;
  location?: DemoLocationInfo;
}): Promise<{
  recorded: boolean;
  status?: string;
  demo?: {
    id: string;
    businessName: string;
    slug: string;
    provider: VoiceDemoProviderId;
    telegramAlertsMuted: boolean;
  };
  notificationSettings?: DemoNotificationSettings;
}> {
  const cleanSlug = String(params.slug || '').trim().toLowerCase();
  if (!cleanSlug || !ALLOWED_DEMO_EVENT_TYPES.includes(params.eventType)) {
    return { recorded: false, status: 'invalid_payload' };
  }

  return withDemoStoreLock(async () => {
    const store = await readDemosStore();
    const demo = store.demos.find((d) => d.slug === cleanSlug);
    if (!demo || getEffectiveDemoStatus(demo) !== 'published') {
      return { recorded: false, status: 'unavailable' };
    }

    const safeReason =
      typeof params.reasonCode === 'string'
        ? params.reasonCode.replace(/[^a-zA-Z0-9_:-]/g, '').slice(0, 60)
        : '';

    const safeDevice: DemoDeviceType | undefined =
      params.deviceType === 'Mobile' ||
      params.deviceType === 'Tablet' ||
      params.deviceType === 'Desktop'
        ? params.deviceType
        : undefined;

    const loc = params.location;
    const locationMeta = loc
      ? {
          countryCode: loc.countryCode,
          countryName: loc.countryName,
          ...(loc.city ? { city: loc.city } : {}),
          ...(loc.region ? { region: loc.region } : {}),
          location: loc.location,
        }
      : {};

    store.events.unshift({
      id: `dev_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`,
      demoId: demo.id,
      slug: demo.slug,
      eventType: params.eventType,
      createdAt: new Date().toISOString(),
      metadata: {
        provider: demo.provider,
        ...(safeReason ? { reasonCode: safeReason } : {}),
        ...(safeDevice ? { deviceType: safeDevice } : {}),
        ...locationMeta,
      },
    });

    await writeDemosStore(store);
    return {
      recorded: true,
      demo: {
        id: demo.id,
        businessName: demo.businessName,
        slug: demo.slug,
        provider: demo.provider,
        telegramAlertsMuted: Boolean(demo.telegramAlertsMuted),
      },
      notificationSettings: store.notificationSettings,
    };
  });
}
