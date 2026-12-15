import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { get as blobGet, list as blobList, put as blobPut } from '@vercel/blob';

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const LEADS_BLOB_PATH = 'appsian-private/leads_store.json';

function hasVercelBlobConfig(): boolean {
  return Boolean(
    (process.env.BLOB_READ_WRITE_TOKEN || '').trim() ||
      (process.env.BLOB_STORE_ID || '').trim()
  );
}

function getLocalStorePaths() {
  const dataDir = path.resolve(process.cwd(), '.private_data');
  const storePath = path.resolve(dataDir, 'leads_store.json');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return { dataDir, storePath };
}

export interface SubmissionRecord {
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

export type ReferralStatus =
  | 'pending'
  | 'approved'
  | 'onboarding'
  | 'active'
  | 'successful'
  | 'rejected';

export type ParticipantStatus = 'approved' | 'onboarding' | 'active' | 'completed' | 'rejected';

export interface PilotParticipantRecord {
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

export interface ReferralRecord {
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

export interface RewardTransactionRecord {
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

export interface ReferralAuditRecord {
  id: string;
  action: string;
  referralId?: string;
  participantId?: string;
  actorEmail: string;
  summary: string;
  details?: Record<string, any>;
  createdAt: string;
}

export interface ResourceEventRecord {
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

export interface LinkClickRecord {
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
    const msg = String(err?.message || '');
    if (msg.toLowerCase().includes('public store') || msg.toLowerCase().includes('access must be')) {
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

function emptyStore(): LeadsStoreData {
  return {
    submissions: [],
    events: [],
    pilotParticipants: [],
    referrals: [],
    rewardTransactions: [],
    referralAuditLog: [],
    linkClicks: [],
    calculatorTrackingEnabled: true,
  };
}

async function readStore(): Promise<LeadsStoreData> {
  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) {
      return emptyStore();
    }
    try {
      let raw = '';
      try {
        const res = await blobGet(LEADS_BLOB_PATH, { access: 'private', useCache: false });
        if (res?.stream) {
          raw = await readStreamToString(res.stream);
        }
      } catch {
        try {
          const res = await blobGet(LEADS_BLOB_PATH, { access: 'public', useCache: false });
          if (res?.stream) {
            raw = await readStreamToString(res.stream);
          }
        } catch {
          const { blobs } = await blobList({ prefix: LEADS_BLOB_PATH, limit: 5 });
          const exact = blobs.find((b) => b.pathname === LEADS_BLOB_PATH);
          if (!exact) return emptyStore();
          const sep = exact.url.includes('?') ? '&' : '?';
          const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, { cache: 'no-store' });
          if (res.ok) raw = await res.text();
        }
      }
      if (!raw) return emptyStore();
      const parsed = JSON.parse(raw);
      return {
        submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
        events: Array.isArray(parsed?.events) ? parsed.events : [],
        pilotParticipants: Array.isArray(parsed?.pilotParticipants) ? parsed.pilotParticipants : [],
        referrals: Array.isArray(parsed?.referrals) ? parsed.referrals : [],
        rewardTransactions: Array.isArray(parsed?.rewardTransactions) ? parsed.rewardTransactions : [],
        referralAuditLog: Array.isArray(parsed?.referralAuditLog) ? parsed.referralAuditLog : [],
        linkClicks: Array.isArray(parsed?.linkClicks) ? parsed.linkClicks : [],
        calculatorTrackingEnabled:
          typeof parsed?.calculatorTrackingEnabled === 'boolean'
            ? parsed.calculatorTrackingEnabled
            : true,
      };
    } catch {
      return emptyStore();
    }
  }

  try {
    const { storePath } = getLocalStorePaths();
    if (!fs.existsSync(storePath)) {
      return emptyStore();
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
      events: Array.isArray(parsed?.events) ? parsed.events : [],
      pilotParticipants: Array.isArray(parsed?.pilotParticipants) ? parsed.pilotParticipants : [],
      referrals: Array.isArray(parsed?.referrals) ? parsed.referrals : [],
      rewardTransactions: Array.isArray(parsed?.rewardTransactions) ? parsed.rewardTransactions : [],
      referralAuditLog: Array.isArray(parsed?.referralAuditLog) ? parsed.referralAuditLog : [],
      linkClicks: Array.isArray(parsed?.linkClicks) ? parsed.linkClicks : [],
      calculatorTrackingEnabled:
        typeof parsed?.calculatorTrackingEnabled === 'boolean'
          ? parsed.calculatorTrackingEnabled
          : true,
    };
  } catch {
    return emptyStore();
  }
}

async function writeStore(data: LeadsStoreData): Promise<void> {
  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) {
      return;
    }
    await putBlobJson(LEADS_BLOB_PATH, data);
    return;
  }

  const { storePath } = getLocalStorePaths();
  const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

// Serialized in-process queue so read-modify-write mutations are atomic and race-free
let storeMutex: Promise<unknown> = Promise.resolve();
function withStoreLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = storeMutex.then(fn, fn);
  storeMutex = run.catch(() => undefined);
  return run;
}

// Per IP + per resource rate limiter (in-memory sliding window)
const submitRateMap = new Map<string, { count: number; resetAt: number }>();

export function checkResourceSubmitRateLimit(
  ip: string,
  slug: string,
  maxRequests = 8,
  windowMinutes = 15
): boolean {
  const key = `${ip}::${slug}`;
  const now = Date.now();
  const windowMs = windowMinutes * 60 * 1000;
  const entry = submitRateMap.get(key);
  if (!entry || now > entry.resetAt) {
    submitRateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

// Bot / automated crawler UA filter for accurate human visitor tracking
const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|linkedinbot|facebookexternalhit|facebot|twitterbot|slackbot|whatsapp|telegrambot|discordbot|pinterest|curl|wget|python-requests|python-urllib|axios|node-fetch|undici|go-http-client|headlesschrome|phantomjs|lighthouse|pagespeed|pingdom|uptimerobot/i;

export function isBotUserAgent(ua: string | undefined): boolean {
  if (!ua || !ua.trim()) return true;
  return BOT_UA_REGEX.test(ua);
}

export function cleanUtmField(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

export async function recordAnonymousView(params: {
  resourceId: string;
  resourceSlug: string;
  visitorId: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
}): Promise<{ recorded: boolean }> {
  return recordAnonymousEvent({ ...params, eventType: 'view' });
}

export async function recordAnonymousEvent(params: {
  resourceId: string;
  resourceSlug: string;
  eventType: 'view' | 'cta_click';
  visitorId: string;
  location?: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
}): Promise<{ recorded: boolean }> {
  const store = await readStore();
  if (params.eventType === 'view') {
    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
    const alreadyViewedRecently = store.events.some(
      (ev) =>
        ev.eventType === 'view' &&
        ev.resourceId === params.resourceId &&
        ev.visitorId === params.visitorId &&
        Date.parse(ev.createdAt) >= cutoffMs
    );
    if (alreadyViewedRecently) {
      return { recorded: false };
    }
  }

  store.events.push({
    id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
    resourceId: params.resourceId,
    resourceSlug: params.resourceSlug,
    eventType: params.eventType,
    visitorId: params.visitorId,
    ...(params.location ? { location: params.location } : {}),
    utmSource: params.utmSource,
    utmMedium: params.utmMedium,
    utmCampaign: params.utmCampaign,
    utmContent: params.utmContent,
    referrer: params.referrer,
    createdAt: new Date().toISOString(),
  });

  if (store.events.length > 50000) {
    store.events = store.events.slice(-50000);
  }

  await writeStore(store);
  return { recorded: true };
}

export async function upsertSubmissionAndLogDownloads(params: {
  resourceId: string;
  resourceSlug: string;
  resourceTitle: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  agreedPrivacy: boolean;
  consentMarketing: boolean;
  policyVersion: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
  downloadsIssuedCount: number;
}): Promise<{ submission: SubmissionRecord; isRepeatRequest: boolean }> {
  const store = await readStore();
  const normalizedEmail = params.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  const existingIndex = store.submissions.findIndex(
    (s) => s.resourceId === params.resourceId && s.email === normalizedEmail
  );

  let savedSubmission: SubmissionRecord;
  let isRepeatRequest = false;

  if (existingIndex >= 0) {
    isRepeatRequest = true;
    const prev = store.submissions[existingIndex];
    savedSubmission = {
      ...prev,
      submissionType: 'resource',
      resourceSlug: params.resourceSlug,
      resourceTitle: params.resourceTitle,
      name: params.name || prev.name,
      company: params.company || prev.company,
      phone: params.phone || prev.phone,
      agreedPrivacy: true,
      consentMarketing: prev.consentMarketing || params.consentMarketing,
      consentTimestamp: nowIso,
      policyVersion: params.policyVersion,
      utmSource: prev.utmSource || params.utmSource,
      utmMedium: prev.utmMedium || params.utmMedium,
      utmCampaign: prev.utmCampaign || params.utmCampaign,
      utmContent: prev.utmContent || params.utmContent,
      referrer: prev.referrer || params.referrer,
      repeatCount: (prev.repeatCount || 1) + 1,
      seen: false,
      lastRequestedAt: nowIso,
    };
    store.submissions[existingIndex] = savedSubmission;
  } else {
    savedSubmission = {
      id: `sub_${crypto.randomUUID().replace(/-/g, '')}`,
      resourceId: params.resourceId,
      resourceSlug: params.resourceSlug,
      resourceTitle: params.resourceTitle,
      submissionType: 'resource',
      email: normalizedEmail,
      name: params.name,
      company: params.company,
      phone: params.phone,
      agreedPrivacy: params.agreedPrivacy,
      consentMarketing: params.consentMarketing,
      consentTimestamp: nowIso,
      policyVersion: params.policyVersion,
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      utmCampaign: params.utmCampaign,
      utmContent: params.utmContent,
      referrer: params.referrer,
      repeatCount: 1,
      seen: false,
      createdAt: nowIso,
      lastRequestedAt: nowIso,
    };
    store.submissions.unshift(savedSubmission);
  }

  for (let i = 0; i < params.downloadsIssuedCount; i++) {
    store.events.push({
      id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
      resourceId: params.resourceId,
      resourceSlug: params.resourceSlug,
      eventType: 'download',
      visitorId: '',
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      utmCampaign: params.utmCampaign,
      utmContent: params.utmContent,
      referrer: params.referrer,
      createdAt: nowIso,
    });
  }

  if (store.events.length > 50000) {
    store.events = store.events.slice(-50000);
  }

  await writeStore(store);
  return { submission: savedSubmission, isRepeatRequest };
}

// ---------- Referral Date Math, Identity Normalization & Code Helpers ----------
const REFERRAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function isValidReferralCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{6,12}$/.test(code);
}

function generateUniqueReferralCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += REFERRAL_ALPHABET[crypto.randomInt(0, REFERRAL_ALPHABET.length)];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return `FP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function generatePortalToken(): string {
  return `pt_${crypto.randomBytes(16).toString('hex')}`;
}

export function toUtcDateString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function parseUtcDateString(dateStr: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function addCalendarDays(dateStr: string, days: number): string {
  const parsed = parseUtcDateString(dateStr);
  if (!parsed) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + days);
    return toUtcDateString(fallback);
  }
  const ms = parsed.getTime() + days * 24 * 60 * 60 * 1000;
  return toUtcDateString(new Date(ms));
}

function normalizeEmailValue(email: string): string {
  return (email || '').trim().toLowerCase();
}

function normalizePhoneDigits(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function normalizeBusinessKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\b(ltd|limited|inc|llc|co|plc|uk|services|group)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function normalizeWebsiteHost(site: string): string {
  const raw = (site || '').trim().toLowerCase();
  if (!raw) return '';
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const u = new URL(withProto);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return raw.replace(/^www\./, '').split('/')[0];
  }
}

function appendAudit(
  store: LeadsStoreData,
  entry: Omit<ReferralAuditRecord, 'id' | 'createdAt'>
): void {
  store.referralAuditLog.unshift({
    id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
    ...entry,
    createdAt: new Date().toISOString(),
  });
  if (store.referralAuditLog.length > 5000) {
    store.referralAuditLog = store.referralAuditLog.slice(0, 5000);
  }
}

function computeAbuseFlagsForBooking(params: {
  store: LeadsStoreData;
  referrer: PilotParticipantRecord;
  email: string;
  phone: string;
  business: string;
  website: string;
}): string[] {
  const flags = new Set<string>();
  const normEmail = normalizeEmailValue(params.email);
  const normPhone = normalizePhoneDigits(params.phone);
  const normBiz = normalizeBusinessKey(params.business);
  const normHost = normalizeWebsiteHost(params.website);

  // 1. Self-referral check against referrer
  if (
    (normEmail && normalizeEmailValue(params.referrer.email) === normEmail) ||
    (normPhone.length >= 7 && normalizePhoneDigits(params.referrer.phone) === normPhone) ||
    (normBiz.length >= 3 && normalizeBusinessKey(params.referrer.businessName) === normBiz) ||
    (normHost && params.referrer.website && normalizeWebsiteHost(params.referrer.website) === normHost)
  ) {
    flags.add('self_referral');
  }

  // 2. Existing client / participant check
  for (const p of params.store.pilotParticipants) {
    if (p.id === params.referrer.id) continue;
    const match =
      (normEmail && normalizeEmailValue(p.email) === normEmail) ||
      (normPhone.length >= 7 && normalizePhoneDigits(p.phone) === normPhone) ||
      (normBiz.length >= 3 && normalizeBusinessKey(p.businessName) === normBiz) ||
      (normHost && p.website && normalizeWebsiteHost(p.website) === normHost);
    if (match) {
      flags.add('existing_client');
      break;
    }
  }

  // 3. Existing lead / prior submission check
  for (const s of params.store.submissions) {
    const match =
      (normEmail && normalizeEmailValue(s.email) === normEmail) ||
      (normPhone.length >= 7 && normalizePhoneDigits(s.phone) === normPhone) ||
      (normBiz.length >= 3 && normalizeBusinessKey(s.company) === normBiz) ||
      (normHost && s.website && normalizeWebsiteHost(s.website) === normHost);
    if (match) {
      flags.add('existing_lead');
      break;
    }
  }

  // 4. Duplicate referral check (one referred business can only generate one referral)
  for (const r of params.store.referrals) {
    const match =
      (normEmail && normalizeEmailValue(r.referredEmail) === normEmail) ||
      (normPhone.length >= 7 && normalizePhoneDigits(r.referredPhone) === normPhone) ||
      (normBiz.length >= 3 && normalizeBusinessKey(r.referredBusinessName) === normBiz);
    if (match) {
      flags.add('duplicate_referral');
      break;
    }
  }

  return Array.from(flags);
}

export interface BookingAttributionSummary {
  hasValidReferrer: boolean;
  referralCodeUsed: string;
  referrerBusinessName: string;
  referralStatus: ReferralStatus | null;
  abuseFlags: string[];
  attributionNote: string;
}

export async function upsertBookingSubmission(params: {
  bookingType: 'standard' | 'founding_pilot';
  bookingSource: string;
  tag: string;
  email: string;
  name: string;
  business: string;
  phone: string;
  trade: string;
  website: string;
  services: string;
  monthlyCalls: string;
  whenUnanswered: string;
  handles?: string[];
  pageUrl: string;
  refCode?: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
}): Promise<{
  submission: SubmissionRecord;
  isRepeatRequest: boolean;
  referralAttribution: BookingAttributionSummary;
}> {
  return withStoreLock(async () => {
    const store = await readStore();
    const normalizedEmail = params.email.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    const isPilot = params.bookingType === 'founding_pilot';
    const resourceId = isPilot ? '__booking_founding_pilot__' : '__booking_standard__';
    const resourceSlug = isPilot ? 'founding-pilot' : 'booking';
    const resourceTitle = isPilot
      ? '30-Day Founding Pilot Application'
      : 'Standard Demo Booking';
    const submissionType: SubmissionRecord['submissionType'] = isPilot
      ? 'founding_pilot'
      : 'standard_booking';

    const cleanCode = isPilot ? normalizeReferralCode(params.refCode) : '';
    const existingIndex = store.submissions.findIndex(
      (s) => s.resourceId === resourceId && s.email === normalizedEmail
    );

    const referralAttribution: BookingAttributionSummary = {
      hasValidReferrer: false,
      referralCodeUsed: '',
      referrerBusinessName: '',
      referralStatus: null,
      abuseFlags: [],
      attributionNote: '',
    };

    let matchedReferrer: PilotParticipantRecord | undefined;
    let abuseFlags: string[] = [];

    if (isPilot && cleanCode) {
      matchedReferrer = store.pilotParticipants.find(
        (p) =>
          p.referralCode === cleanCode &&
          p.referralCodeActive &&
          p.status !== 'rejected' &&
          p.status !== 'completed'
      );

      if (!matchedReferrer) {
        referralAttribution.attributionNote = 'invalid_or_inactive_code';
      } else if (existingIndex >= 0 && store.submissions[existingIndex].referralId) {
        // Repeat submission by same email already has a referral record — do not create duplicates
        const prevSub = store.submissions[existingIndex];
        referralAttribution.hasValidReferrer = Boolean(prevSub.referredByParticipantId);
        referralAttribution.referralCodeUsed = prevSub.referralCodeUsed || '';
        referralAttribution.referrerBusinessName = prevSub.referredByBusiness || '';
        referralAttribution.attributionNote = 'repeat_submission_preserved';
      } else {
        abuseFlags = computeAbuseFlagsForBooking({
          store,
          referrer: matchedReferrer,
          email: normalizedEmail,
          phone: params.phone,
          business: params.business,
          website: params.website,
        });
        referralAttribution.hasValidReferrer = true;
        referralAttribution.referralCodeUsed = matchedReferrer.referralCode;
        referralAttribution.referrerBusinessName = matchedReferrer.businessName;
        referralAttribution.abuseFlags = abuseFlags;
        referralAttribution.referralStatus = abuseFlags.length > 0 ? 'rejected' : 'pending';
        referralAttribution.attributionNote =
          abuseFlags.length > 0 ? `flagged:${abuseFlags.join(',')}` : 'valid_referral_pending_review';
      }
    }

    let savedSubmission: SubmissionRecord;
    let isRepeatRequest = false;

    if (existingIndex >= 0) {
      isRepeatRequest = true;
      const prev = store.submissions[existingIndex];
      savedSubmission = {
        ...prev,
        submissionType,
        bookingType: params.bookingType,
        bookingSource: params.bookingSource || prev.bookingSource,
        tag: params.tag,
        resourceSlug,
        resourceTitle,
        name: params.name || prev.name,
        company: params.business || prev.company,
        phone: params.phone || prev.phone,
        trade: params.trade || prev.trade,
        website: params.website || prev.website,
        services: params.services || prev.services,
        monthlyCalls: params.monthlyCalls || prev.monthlyCalls,
        whenUnanswered: params.whenUnanswered || prev.whenUnanswered,
        handles:
          Array.isArray(params.handles) && params.handles.length > 0
            ? params.handles
            : prev.handles || [],
        pageUrl: params.pageUrl || prev.pageUrl,
        utmSource: prev.utmSource || params.utmSource,
        utmMedium: prev.utmMedium || params.utmMedium,
        utmCampaign: prev.utmCampaign || params.utmCampaign,
        utmContent: prev.utmContent || params.utmContent,
        referrer: prev.referrer || params.referrer,
        repeatCount: (prev.repeatCount || 1) + 1,
        seen: false,
        lastRequestedAt: nowIso,
      };
      store.submissions[existingIndex] = savedSubmission;
    } else {
      const subId = `sub_${crypto.randomUUID().replace(/-/g, '')}`;
      let createdReferralId: string | undefined;

      if (isPilot && matchedReferrer) {
        const isFlagged = abuseFlags.length > 0;
        const refId = `ref_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
        createdReferralId = refId;

        const referralRecord: ReferralRecord = {
          id: refId,
          referralCode: matchedReferrer.referralCode,
          referrerParticipantId: matchedReferrer.id,
          referrerSubmissionId: matchedReferrer.submissionId,
          referrerBusinessName: matchedReferrer.businessName,
          referrerContactName: matchedReferrer.contactName,
          referrerEmail: matchedReferrer.email,
          referrerPhone: matchedReferrer.phone,
          referredSubmissionId: subId,
          referredParticipantId: null,
          referredBusinessName: params.business || params.name || normalizedEmail,
          referredContactName: params.name,
          referredEmail: normalizedEmail,
          referredPhone: params.phone,
          referredTrade: params.trade,
          referralSource: 'founding_pilot_referral_link',
          status: isFlagged ? 'rejected' : 'pending',
          pilotEligibility: isFlagged ? 'ineligible' : 'eligible_1_month',
          referredPilotStartDate: null,
          referredPilotEndDate: null,
          applicationDate: nowIso,
          approvedAt: null,
          onboardingAt: null,
          pilotActivationDate: null,
          successfulReferralDate: null,
          rejectedAt: isFlagged ? nowIso : null,
          rejectionReason: isFlagged
            ? `Automatically flagged: ${abuseFlags.join(', ')}`
            : '',
          rewardCredited: false,
          rewardTransactionId: null,
          additionalPilotMonthsGranted: 0,
          additionalPilotDaysGranted: 0,
          abuseFlags,
          adminNotes: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.referrals.unshift(referralRecord);

        appendAudit(store, {
          action: isFlagged ? 'referral_auto_flagged' : 'referral_created',
          referralId: refId,
          participantId: matchedReferrer.id,
          actorEmail: 'system',
          summary: isFlagged
            ? `Flagged referral application from ${referralRecord.referredBusinessName} under code ${matchedReferrer.referralCode} (${abuseFlags.join(', ')})`
            : `Recorded referral application from ${referralRecord.referredBusinessName} under ${matchedReferrer.businessName} (${matchedReferrer.referralCode})`,
          details: { abuseFlags, referredEmail: normalizedEmail },
        });
      }

      savedSubmission = {
        id: subId,
        resourceId,
        resourceSlug,
        resourceTitle,
        submissionType,
        bookingType: params.bookingType,
        bookingSource: params.bookingSource,
        tag: params.tag,
        email: normalizedEmail,
        name: params.name,
        company: params.business,
        phone: params.phone,
        trade: params.trade,
        website: params.website,
        services: params.services,
        monthlyCalls: params.monthlyCalls,
        whenUnanswered: params.whenUnanswered,
        handles: Array.isArray(params.handles) ? params.handles : [],
        pageUrl: params.pageUrl,
        ...(matchedReferrer
          ? {
              referralCodeUsed: matchedReferrer.referralCode,
              referredByParticipantId: matchedReferrer.id,
              referredBySubmissionId: matchedReferrer.submissionId,
              referredByBusiness: matchedReferrer.businessName,
              referralId: createdReferralId,
              referralSource: 'founding_pilot_referral_link',
              pilotEligibility: abuseFlags.length > 0 ? 'ineligible' : 'eligible_1_month',
              referralAttributionNote: referralAttribution.attributionNote,
            }
          : isPilot && cleanCode
          ? {
              referralAttributionNote: 'invalid_or_inactive_code',
              pilotEligibility: 'standard_pilot',
            }
          : isPilot
          ? {
              pilotEligibility: 'standard_pilot',
            }
          : {}),
        agreedPrivacy: false,
        consentMarketing: false,
        consentTimestamp: nowIso,
        policyVersion: '2026-11',
        utmSource: params.utmSource,
        utmMedium: params.utmMedium,
        utmCampaign: params.utmCampaign,
        utmContent: params.utmContent,
        referrer: params.referrer,
        repeatCount: 1,
        seen: false,
        createdAt: nowIso,
        lastRequestedAt: nowIso,
      };
      store.submissions.unshift(savedSubmission);
    }

    store.events.push({
      id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
      resourceId,
      resourceSlug,
      eventType: 'booking_completed',
      visitorId: '',
      location: params.bookingSource,
      utmSource: params.utmSource,
      utmMedium: params.utmMedium,
      utmCampaign: params.utmCampaign,
      utmContent: params.utmContent,
      referrer: params.referrer,
      createdAt: nowIso,
    });

    if (store.events.length > 50000) {
      store.events = store.events.slice(-50000);
    }

    await writeStore(store);
    return { submission: savedSubmission, isRepeatRequest, referralAttribution };
  });
}

export async function listSubmissions(filter?: {
  resourceId?: string;
  search?: string;
}): Promise<{
  submissions: SubmissionRecord[];
  unseenCount: number;
}> {
  const store = await readStore();
  const unseenCount = store.submissions.filter((s) => !s.seen).length;
  let items = [...store.submissions];

  if (filter?.resourceId && filter.resourceId !== 'all') {
    items = items.filter((s) => s.resourceId === filter.resourceId);
  }
  if (filter?.search && filter.search.trim()) {
    const q = filter.search.trim().toLowerCase();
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

  return { submissions: items, unseenCount };
}

export async function markSubmissionsSeen(ids?: string[]): Promise<{ unseenCount: number }> {
  const store = await readStore();
  const idSet = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
  let changed = false;
  store.submissions = store.submissions.map((s) => {
    if (!s.seen && (!idSet || idSet.has(s.id))) {
      changed = true;
      return { ...s, seen: true };
    }
    return s;
  });
  if (changed) await writeStore(store);
  return { unseenCount: store.submissions.filter((s) => !s.seen).length };
}

export async function deleteSubmissionById(id: string): Promise<boolean> {
  const store = await readStore();
  const next = store.submissions.filter((s) => s.id !== id);
  if (next.length === store.submissions.length) return false;
  store.submissions = next;
  await writeStore(store);
  return true;
}

export interface ResourceAnalyticsSummary {
  resourceId: string;
  resourceSlug: string;
  resourceTitle: string;
  views: number;
  uniqueVisitors: number;
  downloads: number;
  ctaClicks: number;
  submissions: number;
  conversionRate: number;
  utmSources: { source: string; count: number }[];
}

export async function getAnalyticsSummary(): Promise<{
  totals: {
    views: number;
    uniqueVisitors: number;
    downloads: number;
    ctaClicks: number;
    submissions: number;
    conversionRate: number;
  };
  byResource: ResourceAnalyticsSummary[];
  bySource: { source: string; submissions: number }[];
}> {
  const store = await readStore();
  const resourceMap = new Map<
    string,
    {
      resourceId: string;
      resourceSlug: string;
      resourceTitle: string;
      views: number;
      visitorIds: Set<string>;
      downloads: number;
      ctaClicks: number;
      submissions: number;
      sourceCounts: Map<string, number>;
    }
  >();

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

  const globalVisitorKeys = new Set<string>();
  const globalSourceMap = new Map<string, number>();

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

  const byResource: ResourceAnalyticsSummary[] = [];
  for (const entry of resourceMap.values()) {
    totalViews += entry.views;
    totalDownloads += entry.downloads;
    totalCtaClicks += entry.ctaClicks;
    const uniqueCount = entry.visitorIds.size;
    const conversionRate =
      uniqueCount > 0 ? Math.round((entry.submissions / uniqueCount) * 1000) / 10 : 0;

    byResource.push({
      resourceId: entry.resourceId,
      resourceSlug: entry.resourceSlug,
      resourceTitle: entry.resourceTitle,
      views: entry.views,
      uniqueVisitors: uniqueCount,
      downloads: entry.downloads,
      ctaClicks: entry.ctaClicks,
      submissions: entry.submissions,
      conversionRate,
      utmSources: Array.from(entry.sourceCounts.entries())
        .map(([source, count]) => ({ source, count }))
        .sort((a, b) => b.count - a.count),
    });
  }

  byResource.sort((a, b) => b.submissions - a.submissions || b.uniqueVisitors - a.uniqueVisitors);

  const globalUnique = globalVisitorKeys.size;
  const overallConversion =
    globalUnique > 0 ? Math.round((totalSubmissions / globalUnique) * 1000) / 10 : 0;

  const bySource = Array.from(globalSourceMap.entries())
    .map(([source, submissions]) => ({ source, submissions }))
    .sort((a, b) => b.submissions - a.submissions);

  return {
    totals: {
      views: totalViews,
      uniqueVisitors: globalUnique,
      downloads: totalDownloads,
      ctaClicks: totalCtaClicks,
      submissions: totalSubmissions,
      conversionRate: overallConversion,
    },
    byResource,
    bySource,
  };
}

function escapeCsvCell(raw: string): string {
  let str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSubmissionsCsv(submissions: SubmissionRecord[]): string {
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

export async function sendResourceLeadNotifications(params: {
  submission: SubmissionRecord;
  isRepeatRequest: boolean;
}): Promise<void> {
  const { submission, isRepeatRequest } = params;

  // 1. Existing Telegram Bot notification (if configured)
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  if (botToken && chatId) {
    const lines = [
      isRepeatRequest
        ? '🔁 <b>Repeat Resource Request</b>'
        : '📥 <b>New Resource Lead</b>',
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
          [submission.utmSource, submission.utmMedium, submission.utmCampaign]
            .filter(Boolean)
            .join(' / ')
        )}`
      );
    }
    if (isRepeatRequest) {
      lines.push(`<b>Total requests by this email:</b> ${submission.repeatCount}`);
    }
    lines.push(`<b>Time (UTC):</b> ${submission.lastRequestedAt}`);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: lines.join('\n').slice(0, 3900),
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
    } catch (err) {
      console.error('[notify] Telegram error:', err);
    }
  }

  // 2. Optional Admin Email Notification via Resend (Admin-only: never emails visitors, never blocks downloads)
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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: emailFrom,
          to: [emailTo],
          subject,
          text: textBody,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!emailRes.ok) {
        const errText = await emailRes.text().catch(() => '');
        console.error(`[notify] Resend returned ${emailRes.status}:`, errText.slice(0, 300));
      }
    } catch (err) {
      console.error('[notify] Resend error:', err);
    }
  }
}

// ---------- Founding Pilot Referral Program: Public & Admin Operations ----------

async function sendTelegramNotice(lines: string[]): Promise<void> {
  const botToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!botToken || !chatId) return;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n').slice(0, 3900),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
  } catch (err) {
    console.error('[notify] Telegram referral error:', err);
  }
}

async function sendResendEmail(params: {
  to: string[];
  subject: string;
  text: string;
}): Promise<void> {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const emailFrom = (process.env.NOTIFICATION_EMAIL_FROM || '').trim();
  if (!resendKey || !emailFrom || params.to.length === 0) return;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: emailFrom,
        to: params.to,
        subject: params.subject,
        text: params.text,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);
  } catch (err) {
    console.error('[notify] Resend referral email error:', err);
  }
}

function getConfiguredAppBaseUrl(originOverride?: string): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (originOverride) return originOverride.replace(/\/$/, '');
  if (envUrl) return envUrl;
  return 'https://appsianai.digital';
}

async function notifyParticipantOnboarding(params: {
  participant: PilotParticipantRecord;
  isReferred: boolean;
  origin?: string;
}): Promise<void> {
  const baseUrl = getConfiguredAppBaseUrl(params.origin);
  const referralUrl = `${baseUrl}/founding-pilot?ref=${encodeURIComponent(
    params.participant.referralCode
  )}`;
  const portalUrl = `${baseUrl}/founding-pilot/portal?token=${encodeURIComponent(
    params.participant.portalToken
  )}`;

  const tgLines = [
    params.isReferred
      ? '✅ <b>Referred Pilot Business Approved</b>'
      : '✅ <b>Founding Pilot Participant Approved</b>',
    `<b>Business:</b> ${escapeTelegramHtml(params.participant.businessName)}`,
    `<b>Contact:</b> ${escapeTelegramHtml(params.participant.contactName)} (${escapeTelegramHtml(params.participant.email)})`,
    `<b>Personal Referral Code:</b> <code>${escapeTelegramHtml(params.participant.referralCode)}</code>`,
    `<b>Referral Link:</b> ${escapeTelegramHtml(referralUrl)}`,
    `<b>Client Portal Link:</b> ${escapeTelegramHtml(portalUrl)}`,
  ];
  await sendTelegramNotice(tgLines);

  const adminTo = (process.env.NOTIFICATION_EMAIL_TO || '').trim();
  const recipients = Array.from(
    new Set([params.participant.email, adminTo].filter(Boolean))
  );
  if (recipients.length > 0) {
    await sendResendEmail({
      to: [params.participant.email],
      subject: 'Your Appsian AI Founding Pilot Onboarding & Personal Referral Link',
      text: [
        `Hi ${params.participant.contactName || 'there'},`,
        '',
        `Your Founding Pilot application for ${params.participant.businessName} has been approved!`,
        '',
        params.isReferred
          ? 'Because you joined through a Founding Pilot referral link, you receive 1 month of Founding Pilot access with €0 initial setup fee and €0 monthly management fee (actual AI processing and phone/telephony usage costs remain payable and will be confirmed with you before going live).'
          : 'Your Founding Pilot includes 1 month (30 days) of access with €0 initial setup fee and €0 monthly management fee (actual AI processing and phone/telephony usage costs remain payable and will be confirmed with you before going live).',
        '',
        '--- Your Personal Referral Link ---',
        referralUrl,
        '',
        'Share this link with other trade businesses. For every referred business that goes live, you earn +1 extra month (+30 days) of pilot access with no referral limit.',
        '',
        '--- Track Your Pilot & Referral Progress ---',
        portalUrl,
        '',
        'Best regards,',
        'Appsian AI Team',
      ].join('\n'),
    });
  }
}

async function notifyReferralSuccessfulReward(params: {
  referrer: PilotParticipantRecord;
  referredBusinessName: string;
  origin?: string;
}): Promise<void> {
  const baseUrl = getConfiguredAppBaseUrl(params.origin);
  const referralUrl = `${baseUrl}/founding-pilot?ref=${encodeURIComponent(
    params.referrer.referralCode
  )}`;
  const portalUrl = `${baseUrl}/founding-pilot/portal?token=${encodeURIComponent(
    params.referrer.portalToken
  )}`;

  await sendTelegramNotice([
    '🎉 <b>Successful Referral Reward Credited (+1 Month)</b>',
    `<b>Referrer:</b> ${escapeTelegramHtml(params.referrer.businessName)} (${escapeTelegramHtml(params.referrer.email)})`,
    `<b>Referred Business Live:</b> ${escapeTelegramHtml(params.referredBusinessName)}`,
    `<b>Successful Referrals:</b> ${params.referrer.successfulReferralsCount}`,
    `<b>Total Extension Earned:</b> +${params.referrer.earnedExtensionMonths} month(s) (+${params.referrer.earnedExtensionDays} days)`,
    `<b>Updated Pilot End Date:</b> ${escapeTelegramHtml(params.referrer.pilotEndDate || 'Starts once pilot activates')}`,
  ]);

  const adminTo = (process.env.NOTIFICATION_EMAIL_TO || '').trim();
  await sendResendEmail({
    to: [params.referrer.email],
    subject: 'You earned +1 extra month of Appsian AI Founding Pilot access!',
    text: [
      `Hi ${params.referrer.contactName || 'there'},`,
      '',
      `Great news — ${params.referredBusinessName} has gone live on the Appsian AI Founding Pilot!`,
      '',
      'You have been credited with +1 additional month (+30 days) of pilot access.',
      '',
      `Successful referrals: ${params.referrer.successfulReferralsCount}`,
      `Total additional months earned: +${params.referrer.earnedExtensionMonths} month(s) (+${params.referrer.earnedExtensionDays} days)`,
      `Updated pilot end date: ${params.referrer.pilotEndDate || 'Will apply from pilot launch date'}`,
      '',
      `Your Referral Link: ${referralUrl}`,
      `View Your Referral Progress: ${portalUrl}`,
      '',
      'Thank you for spreading the word!',
      'Appsian AI Team',
    ].join('\n'),
  });

  if (adminTo && adminTo.toLowerCase() !== params.referrer.email.toLowerCase()) {
    await sendResendEmail({
      to: [adminTo],
      subject: `[Referral Credited] +1 month granted to ${params.referrer.businessName}`,
      text: `Referral confirmed successful for ${params.referredBusinessName}. Credited +1 month (+30 days) to ${params.referrer.businessName}. New end date: ${params.referrer.pilotEndDate || 'pending activation'}.`,
    });
  }
}

export async function validatePublicReferralCode(rawCode: string): Promise<{
  valid: boolean;
  code: string;
}> {
  const code = normalizeReferralCode(rawCode);
  if (!isValidReferralCodeFormat(code)) {
    return { valid: false, code: '' };
  }
  const store = await readStore();
  const participant = store.pilotParticipants.find(
    (p) =>
      p.referralCode === code &&
      p.referralCodeActive &&
      p.status !== 'rejected' &&
      p.status !== 'completed'
  );
  if (!participant) {
    return { valid: false, code: '' };
  }
  return { valid: true, code: participant.referralCode };
}

export async function getClientReferralPortalByToken(rawToken: string): Promise<{
  found: boolean;
  portal?: {
    businessName: string;
    contactName: string;
    status: ParticipantStatus;
    referralCode: string;
    referralCodeActive: boolean;
    pilotStartDate: string | null;
    pilotEndDate: string | null;
    currentPilotDurationDays: number;
    successfulReferralsCount: number;
    additionalMonthsEarned: number;
    earnedExtensionDays: number;
    isReferredParticipant: boolean;
    referrals: Array<{
      id: string;
      businessReferred: string;
      status: ReferralStatus;
      rewardLabel: string;
      applicationDate: string;
      successfulReferralDate: string | null;
    }>;
  };
}> {
  const token = (rawToken || '').trim();
  if (!/^pt_[a-f0-9]{16,64}$/.test(token)) {
    return { found: false };
  }
  const store = await readStore();
  const participant = store.pilotParticipants.find((p) => p.portalToken === token);
  if (!participant) {
    return { found: false };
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

  const currentPilotDurationDays =
    (participant.basePilotDays || 30) + (participant.earnedExtensionDays || 0);

  return {
    found: true,
    portal: {
      businessName: participant.businessName,
      contactName: participant.contactName,
      status: participant.status,
      referralCode: participant.referralCode,
      referralCodeActive: participant.referralCodeActive,
      pilotStartDate: participant.pilotStartDate,
      pilotEndDate: participant.pilotEndDate,
      currentPilotDurationDays,
      successfulReferralsCount: participant.successfulReferralsCount || 0,
      additionalMonthsEarned: participant.earnedExtensionMonths || 0,
      earnedExtensionDays: participant.earnedExtensionDays || 0,
      isReferredParticipant: participant.isReferredParticipant,
      referrals: myReferrals,
    },
  };
}

export async function getAdminReferralsDashboard(): Promise<{
  overview: {
    totalReferralApplications: number;
    pendingReferrals: number;
    approvedReferrals: number;
    successfulReferrals: number;
    rejectedReferrals: number;
    totalRewardMonthsEarned: number;
    totalPilotExtensionsGrantedDays: number;
    activeParticipantsCount: number;
  };
  participants: PilotParticipantRecord[];
  referrals: ReferralRecord[];
  rewardTransactions: RewardTransactionRecord[];
  auditLog: ReferralAuditRecord[];
  unapprovedPilotSubmissions: SubmissionRecord[];
}> {
  const store = await readStore();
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

  const totalReferralApplications = store.referrals.length;
  const pendingReferrals = store.referrals.filter((r) => r.status === 'pending').length;
  const approvedReferrals = store.referrals.filter((r) =>
    ['approved', 'onboarding', 'active'].includes(r.status)
  ).length;
  const successfulReferrals = store.referrals.filter((r) => r.status === 'successful').length;
  const rejectedReferrals = store.referrals.filter((r) => r.status === 'rejected').length;

  const totalRewardMonthsEarned = store.referrals.reduce(
    (sum, r) => sum + (r.rewardCredited ? r.additionalPilotMonthsGranted || 0 : 0),
    0
  );
  const totalPilotExtensionsGrantedDays = store.referrals.reduce(
    (sum, r) => sum + (r.rewardCredited ? r.additionalPilotDaysGranted || 0 : 0),
    0
  );

  const activeParticipantsCount = store.pilotParticipants.filter((p) =>
    ['approved', 'onboarding', 'active'].includes(p.status)
  ).length;

  return {
    overview: {
      totalReferralApplications,
      pendingReferrals,
      approvedReferrals,
      successfulReferrals,
      rejectedReferrals,
      totalRewardMonthsEarned,
      totalPilotExtensionsGrantedDays,
      activeParticipantsCount,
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
  };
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
    ...(options.referredByParticipantId
      ? { referredByParticipantId: options.referredByParticipantId }
      : {}),
    ...(options.referredByCode ? { referredByCode: options.referredByCode } : {}),
    approvedAt: nowIso,
    activatedAt: options.status === 'active' ? nowIso : null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.pilotParticipants.unshift(participant);
  return participant;
}

export async function approvePilotSubmission(params: {
  submissionId: string;
  actorEmail: string;
  activateImmediately?: boolean;
  startDate?: string;
  origin?: string;
}): Promise<{ participant: PilotParticipantRecord; created: boolean }> {
  const outcome = await withStoreLock(async () => {
    const store = await readStore();
    const sub = store.submissions.find((s) => s.id === params.submissionId);
    if (!sub) {
      throw new Error('Founding Pilot submission not found.');
    }

    const existing = store.pilotParticipants.find((p) => p.submissionId === sub.id);
    if (existing) {
      return { participant: existing, created: false, isReferred: existing.isReferredParticipant };
    }

    const linkedReferral = sub.referralId
      ? store.referrals.find((r) => r.id === sub.referralId)
      : undefined;

    if (linkedReferral && linkedReferral.status === 'rejected' && linkedReferral.abuseFlags.length > 0) {
      throw new Error(
        'This application has unresolved referral abuse flags. Resolve the referral dispute first before approving.'
      );
    }

    const nextStatus: ParticipantStatus = params.activateImmediately ? 'active' : 'approved';
    const participant = createParticipantFromSubmission(store, sub, {
      status: nextStatus,
      startDate: params.startDate || null,
      isReferred: Boolean(linkedReferral && linkedReferral.status !== 'rejected'),
      referredByParticipantId: linkedReferral?.referrerParticipantId,
      referredByCode: linkedReferral?.referralCode,
    });

    const nowIso = new Date().toISOString();
    if (linkedReferral && linkedReferral.status !== 'rejected') {
      linkedReferral.referredParticipantId = participant.id;
      linkedReferral.status = params.activateImmediately ? 'active' : 'approved';
      linkedReferral.approvedAt = linkedReferral.approvedAt || nowIso;
      if (params.activateImmediately) {
        linkedReferral.pilotActivationDate = linkedReferral.pilotActivationDate || nowIso;
        linkedReferral.referredPilotStartDate = participant.pilotStartDate;
        linkedReferral.referredPilotEndDate = participant.pilotEndDate;
      }
      linkedReferral.updatedAt = nowIso;
    }

    appendAudit(store, {
      action: params.activateImmediately ? 'participant_approved_and_live' : 'participant_approved',
      participantId: participant.id,
      referralId: linkedReferral?.id,
      actorEmail: params.actorEmail,
      summary: `Approved ${participant.businessName} for Founding Pilot (code ${participant.referralCode})`,
    });

    await writeStore(store);
    return {
      participant,
      created: true,
      isReferred: participant.isReferredParticipant,
    };
  });

  if (outcome.created) {
    await notifyParticipantOnboarding({
      participant: outcome.participant,
      isReferred: outcome.isReferred,
      origin: params.origin,
    });
  }

  return { participant: outcome.participant, created: outcome.created };
}

export async function activatePilotParticipant(params: {
  participantId: string;
  startDate?: string;
  actorEmail: string;
}): Promise<PilotParticipantRecord> {
  return withStoreLock(async () => {
    const store = await readStore();
    const participant = store.pilotParticipants.find((p) => p.id === params.participantId);
    if (!participant) throw new Error('Pilot participant not found.');

    const nowIso = new Date().toISOString();
    const start =
      params.startDate && parseUtcDateString(params.startDate)
        ? params.startDate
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

    // Sync any linked referral where this participant is the referred business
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
      actorEmail: params.actorEmail,
      summary: `Marked ${participant.businessName} live (${start} → ${effectiveEnd})`,
    });

    await writeStore(store);
    return participant;
  });
}

export async function toggleParticipantReferralCode(params: {
  participantId: string;
  active: boolean;
  actorEmail: string;
}): Promise<PilotParticipantRecord> {
  return withStoreLock(async () => {
    const store = await readStore();
    const participant = store.pilotParticipants.find((p) => p.id === params.participantId);
    if (!participant) throw new Error('Pilot participant not found.');
    participant.referralCodeActive = params.active;
    participant.updatedAt = new Date().toISOString();

    appendAudit(store, {
      action: params.active ? 'referral_code_enabled' : 'referral_code_disabled',
      participantId: participant.id,
      actorEmail: params.actorEmail,
      summary: `${params.active ? 'Enabled' : 'Disabled'} referral code ${participant.referralCode} for ${participant.businessName}`,
    });

    await writeStore(store);
    return participant;
  });
}

export async function updateReferralLifecycleStatus(params: {
  referralId: string;
  status: 'approved' | 'onboarding' | 'active' | 'rejected';
  rejectionReason?: string;
  startDate?: string;
  actorEmail: string;
  origin?: string;
}): Promise<{ referral: ReferralRecord; newlyCreatedParticipant: PilotParticipantRecord | null }> {
  const result = await withStoreLock(async () => {
    const store = await readStore();
    const referral = store.referrals.find((r) => r.id === params.referralId);
    if (!referral) throw new Error('Referral record not found.');

    if (referral.status === 'successful' || referral.rewardCredited) {
      throw new Error(
        'Cannot alter a confirmed successful referral directly. Revoke the credited reward first if a correction is required.'
      );
    }

    if (
      params.status !== 'rejected' &&
      referral.abuseFlags.length > 0 &&
      referral.status === 'rejected'
    ) {
      throw new Error('Resolve flagged referral dispute before approving.');
    }

    const nowIso = new Date().toISOString();
    let newlyCreatedParticipant: PilotParticipantRecord | null = null;
    let referredParticipant = referral.referredParticipantId
      ? store.pilotParticipants.find((p) => p.id === referral.referredParticipantId)
      : store.pilotParticipants.find((p) => p.submissionId === referral.referredSubmissionId);

    if (params.status === 'rejected') {
      referral.status = 'rejected';
      referral.pilotEligibility = 'ineligible';
      referral.rejectedAt = nowIso;
      referral.rejectionReason = (params.rejectionReason || '').trim() || 'Rejected by admin';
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
        actorEmail: params.actorEmail,
        summary: `Rejected referral for ${referral.referredBusinessName}: ${referral.rejectionReason}`,
      });

      await writeStore(store);
      return { referral, newlyCreatedParticipant: null };
    }

    // Ensure referred business gets its own PilotParticipant + referral code upon approval
    if (!referredParticipant) {
      const sub = store.submissions.find((s) => s.id === referral.referredSubmissionId);
      if (!sub) throw new Error('Linked referred submission not found.');
      referredParticipant = createParticipantFromSubmission(store, sub, {
        status: params.status,
        startDate: params.startDate || null,
        isReferred: true,
        referredByParticipantId: referral.referrerParticipantId,
        referredByCode: referral.referralCode,
      });
      newlyCreatedParticipant = referredParticipant;
      referral.referredParticipantId = referredParticipant.id;
    } else {
      referredParticipant.status = params.status;
      referredParticipant.referralCodeActive = true;
      referredParticipant.updatedAt = nowIso;
      if (params.status === 'active') {
        const start =
          params.startDate && parseUtcDateString(params.startDate)
            ? params.startDate
            : referredParticipant.pilotStartDate || toUtcDateString();
        const baseEnd = addCalendarDays(start, (referredParticipant.basePilotDays || 30) - 1);
        const effEnd = addCalendarDays(baseEnd, referredParticipant.earnedExtensionDays || 0);
        referredParticipant.pilotStartDate = start;
        referredParticipant.basePilotEndDate = baseEnd;
        referredParticipant.pilotEndDate = effEnd;
        referredParticipant.activatedAt = referredParticipant.activatedAt || nowIso;
      }
    }

    referral.status = params.status;
    referral.pilotEligibility = 'eligible_1_month';
    if (params.status === 'approved') {
      referral.approvedAt = referral.approvedAt || nowIso;
    } else if (params.status === 'onboarding') {
      referral.approvedAt = referral.approvedAt || nowIso;
      referral.onboardingAt = referral.onboardingAt || nowIso;
    } else if (params.status === 'active') {
      referral.approvedAt = referral.approvedAt || nowIso;
      referral.onboardingAt = referral.onboardingAt || nowIso;
      referral.pilotActivationDate = referral.pilotActivationDate || nowIso;
      referral.referredPilotStartDate = referredParticipant.pilotStartDate;
      referral.referredPilotEndDate = referredParticipant.pilotEndDate;
    }
    referral.updatedAt = nowIso;

    appendAudit(store, {
      action: `referral_${params.status}`,
      referralId: referral.id,
      participantId: referredParticipant.id,
      actorEmail: params.actorEmail,
      summary: `Updated referral for ${referral.referredBusinessName} to "${params.status}"`,
    });

    await writeStore(store);
    return { referral, newlyCreatedParticipant };
  });

  if (result.newlyCreatedParticipant) {
    await notifyParticipantOnboarding({
      participant: result.newlyCreatedParticipant,
      isReferred: true,
      origin: params.origin,
    });
  }

  return result;
}

export async function confirmSuccessfulReferralAndCredit(params: {
  referralId: string;
  actorEmail: string;
  startDateIfNotLive?: string;
  origin?: string;
}): Promise<{
  alreadyProcessed: boolean;
  referral: ReferralRecord;
  referrer: PilotParticipantRecord;
  transaction: RewardTransactionRecord | null;
}> {
  const outcome = await withStoreLock(async () => {
    const store = await readStore();
    const referral = store.referrals.find((r) => r.id === params.referralId);
    if (!referral) throw new Error('Referral record not found.');

    const referrer = store.pilotParticipants.find((p) => p.id === referral.referrerParticipantId);
    if (!referrer) throw new Error('Referrer participant record not found.');

    if (referral.status === 'rejected') {
      throw new Error(
        'Rejected or flagged referrals cannot be marked successful. Resolve any dispute first.'
      );
    }

    const idempotencyKey = `credit::${referral.id}`;
    const existingCreditTx = store.rewardTransactions.find(
      (tx) => tx.idempotencyKey === idempotencyKey && tx.type === 'credit'
    );

    if (referral.status === 'successful' || referral.rewardCredited || existingCreditTx) {
      return {
        alreadyProcessed: true,
        referral,
        referrer,
        transaction: existingCreditTx || null,
      };
    }

    const nowIso = new Date().toISOString();

    // Ensure referred business exists & is marked active (live) with 1-month dates
    let referredParticipant = referral.referredParticipantId
      ? store.pilotParticipants.find((p) => p.id === referral.referredParticipantId)
      : store.pilotParticipants.find((p) => p.submissionId === referral.referredSubmissionId);

    if (!referredParticipant) {
      const sub = store.submissions.find((s) => s.id === referral.referredSubmissionId);
      if (sub) {
        referredParticipant = createParticipantFromSubmission(store, sub, {
          status: 'active',
          startDate: params.startDateIfNotLive || toUtcDateString(),
          isReferred: true,
          referredByParticipantId: referrer.id,
          referredByCode: referral.referralCode,
        });
        referral.referredParticipantId = referredParticipant.id;
      }
    } else if (referredParticipant.status !== 'active') {
      const start =
        params.startDateIfNotLive && parseUtcDateString(params.startDateIfNotLive)
          ? params.startDateIfNotLive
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

    // Stack +1 month (+30 days) onto referrer's current effective pilot end date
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
      performedBy: params.actorEmail,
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
      actorEmail: params.actorEmail,
      summary: `Confirmed successful referral (${referral.referredBusinessName}) and credited +1 month (+30 days) to ${referrer.businessName}. New end date: ${newEndDate || 'pending start'}`,
      details: { previousEndDate: prevEndDate, newEndDate, txId: tx.id },
    });

    await writeStore(store);
    return {
      alreadyProcessed: false,
      referral,
      referrer,
      transaction: tx,
    };
  });

  if (!outcome.alreadyProcessed) {
    await notifyReferralSuccessfulReward({
      referrer: outcome.referrer,
      referredBusinessName: outcome.referral.referredBusinessName,
      origin: params.origin,
    });
  }

  return outcome;
}

export async function revokeReferralReward(params: {
  referralId: string;
  reason: string;
  actorEmail: string;
}): Promise<{
  referral: ReferralRecord;
  referrer: PilotParticipantRecord;
  transaction: RewardTransactionRecord;
}> {
  const cleanReason = (params.reason || '').trim();
  if (!cleanReason) {
    throw new Error('A reason is required to revoke or correct a credited reward.');
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const referral = store.referrals.find((r) => r.id === params.referralId);
    if (!referral) throw new Error('Referral record not found.');
    if (!referral.rewardCredited) {
      throw new Error('This referral does not currently have an active credited reward.');
    }

    const referrer = store.pilotParticipants.find((p) => p.id === referral.referrerParticipantId);
    if (!referrer) throw new Error('Referrer participant record not found.');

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
      performedBy: params.actorEmail,
      idempotencyKey: `revoke::${referral.id}::${Date.now()}`,
      createdAt: nowIso,
    };
    store.rewardTransactions.unshift(tx);

    // Allow future re-credit if needed later by clearing credit idempotency only on explicit revoke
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
      actorEmail: params.actorEmail,
      summary: `Revoked 1-month reward from ${referrer.businessName} for ${referral.referredBusinessName}: ${cleanReason}`,
      details: { previousEndDate: prevEndDate, newEndDate, txId: tx.id },
    });

    await writeStore(store);
    return { referral, referrer, transaction: tx };
  });
}

export async function resolveReferralDispute(params: {
  referralId: string;
  resolution: 'clear_to_pending' | 'confirm_reject';
  note: string;
  actorEmail: string;
}): Promise<ReferralRecord> {
  const cleanNote = (params.note || '').trim();
  if (!cleanNote) {
    throw new Error('Please enter an audit note explaining this dispute resolution.');
  }

  return withStoreLock(async () => {
    const store = await readStore();
    const referral = store.referrals.find((r) => r.id === params.referralId);
    if (!referral) throw new Error('Referral record not found.');
    if (referral.rewardCredited) {
      throw new Error('Cannot alter dispute on an already rewarded referral.');
    }

    const nowIso = new Date().toISOString();
    if (params.resolution === 'clear_to_pending') {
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
      actorEmail: params.actorEmail,
      summary: `Resolved dispute (${params.resolution}) for ${referral.referredBusinessName}: ${cleanNote}`,
    });

    await writeStore(store);
    return referral;
  });
}

// ---------- Revenue Calculator Link Click Tracking (Country, Timeframe, Source) ----------

const TZ_COUNTRY_MAP: Record<string, string> = {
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

let regionDisplayNames: Intl.DisplayNames | null = null;
function getCountryDisplayName(code: string): string {
  if (!code || code === 'UNKNOWN') return 'Unknown';
  try {
    if (!regionDisplayNames) {
      regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
    }
    return regionDisplayNames.of(code) || code;
  } catch {
    return code;
  }
}

export function resolveCountryFromHeadersAndTz(
  headers: Record<string, string | string[] | undefined>,
  timeZone?: string
): { countryCode: string; countryName: string } {
  const headerKeys = [
    'x-vercel-ip-country',
    'cf-ipcountry',
    'x-appengine-country',
    'cloudfront-viewer-country',
    'x-geo-country',
    'x-country-code',
  ];

  for (const key of headerKeys) {
    const rawVal = headers[key];
    const strVal = (Array.isArray(rawVal) ? rawVal[0] : rawVal || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(strVal) && strVal !== 'XX' && strVal !== 'ZZ' && strVal !== 'T1') {
      return {
        countryCode: strVal,
        countryName: getCountryDisplayName(strVal),
      };
    }
  }

  const cleanTz = typeof timeZone === 'string' ? timeZone.trim().slice(0, 80) : '';
  if (cleanTz && TZ_COUNTRY_MAP[cleanTz]) {
    const code = TZ_COUNTRY_MAP[cleanTz];
    return {
      countryCode: code,
      countryName: getCountryDisplayName(code),
    };
  }
  if (cleanTz.startsWith('Australia/')) {
    return { countryCode: 'AU', countryName: getCountryDisplayName('AU') };
  }
  if (cleanTz.startsWith('US/')) {
    return { countryCode: 'US', countryName: getCountryDisplayName('US') };
  }
  if (cleanTz.startsWith('Canada/')) {
    return { countryCode: 'CA', countryName: getCountryDisplayName('CA') };
  }

  return { countryCode: 'UNKNOWN', countryName: 'Unknown' };
}

export function parseLinkClickDeviceType(
  userAgent?: string | string[]
): 'Mobile' | 'Tablet' | 'Desktop' {
  const ua = Array.isArray(userAgent) ? userAgent[0] : userAgent;
  if (typeof ua !== 'string' || !ua.trim()) return 'Desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return 'Tablet';
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) return 'Mobile';
  return 'Desktop';
}

function canonicalizeSourceSlug(raw: string): string {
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

export function resolveClickSourceAndReferrer(params: {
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
      // ignore invalid referrer URL
    }
  }

  const explicit = canonicalizeSourceSlug(cleanUtmField(params.rawSource || '', 60));
  if (explicit) {
    return { source: explicit, referrerHost };
  }

  const ownHost = (params.requestHost || '').split(':')[0].replace(/^www\./, '').toLowerCase();
  if (referrerHost && referrerHost !== ownHost) {
    if (referrerHost.includes('linkedin.com') || referrerHost === 'lnkd.in') {
      return { source: 'linkedin', referrerHost };
    }
    if (referrerHost.includes('instagram.com')) {
      return { source: 'instagram', referrerHost };
    }
    if (referrerHost.includes('facebook.com') || referrerHost === 'fb.com') {
      return { source: 'facebook', referrerHost };
    }
    if (referrerHost === 't.co' || referrerHost.includes('twitter.com') || referrerHost === 'x.com') {
      return { source: 'x', referrerHost };
    }
    if (referrerHost.includes('youtube.com') || referrerHost === 'youtu.be') {
      return { source: 'youtube', referrerHost };
    }
    if (referrerHost.includes('google.')) {
      return { source: 'google', referrerHost };
    }
    if (referrerHost === 'wa.me' || referrerHost.includes('whatsapp.com')) {
      return { source: 'whatsapp', referrerHost };
    }
    if (referrerHost.includes('reddit.com')) {
      return { source: 'reddit', referrerHost };
    }
    if (referrerHost.includes('tiktok.com')) {
      return { source: 'tiktok', referrerHost };
    }
    return { source: canonicalizeSourceSlug(referrerHost) || 'referral', referrerHost };
  }

  const ua = Array.isArray(params.userAgent) ? params.userAgent[0] || '' : params.userAgent || '';
  if (/LinkedInApp/i.test(ua)) return { source: 'linkedin', referrerHost };
  if (/Instagram/i.test(ua)) return { source: 'instagram', referrerHost };
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { source: 'facebook', referrerHost };
  if (/WhatsApp/i.test(ua)) return { source: 'whatsapp', referrerHost };

  return { source: 'direct', referrerHost };
}

const calcTrackRateWindow = new Map<string, number[]>();

export function checkCalculatorTrackRateLimit(ipAddress: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 1000;
  const key = ipAddress || 'unknown';
  const recent = (calcTrackRateWindow.get(key) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 60) {
    calcTrackRateWindow.set(key, recent);
    return false;
  }
  recent.push(now);
  calcTrackRateWindow.set(key, recent);
  if (calcTrackRateWindow.size > 4000) {
    for (const [k, list] of calcTrackRateWindow.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) {
        calcTrackRateWindow.delete(k);
      }
    }
  }
  return true;
}

export async function recordCalculatorClick(params: {
  eventType: 'link_click' | 'cta_click';
  rawSource?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  referrer?: string;
  visitorId: string;
  headers: Record<string, string | string[] | undefined>;
  timeZone?: string;
  requestHost?: string;
}): Promise<{ recorded: boolean; trackingEnabled: boolean }> {
  return withStoreLock(async () => {
    const store = await readStore();
    const trackingEnabled = store.calculatorTrackingEnabled !== false;
    if (!trackingEnabled) {
      return { recorded: false, trackingEnabled: false };
    }

    const list = Array.isArray(store.linkClicks) ? store.linkClicks : [];
    const { source, referrerHost } = resolveClickSourceAndReferrer({
      rawSource: params.rawSource,
      referrer: params.referrer,
      userAgent: params.headers['user-agent'],
      requestHost: params.requestHost,
    });

    // Deduplicate rapid double-fires within 10 seconds for the same visitor + source + eventType
    const dedupeCutoffMs = Date.now() - 10 * 1000;
    const isRapidDuplicate = list.some(
      (item) =>
        item.visitorId === params.visitorId &&
        item.eventType === params.eventType &&
        item.source === source &&
        Date.parse(item.createdAt) >= dedupeCutoffMs
    );
    if (isRapidDuplicate) {
      return { recorded: false, trackingEnabled: true };
    }

    const { countryCode, countryName } = resolveCountryFromHeadersAndTz(
      params.headers,
      params.timeZone
    );
    const deviceType = parseLinkClickDeviceType(params.headers['user-agent']);

    const record: LinkClickRecord = {
      id: `clk_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
      target: 'revenue-calculator',
      eventType: params.eventType,
      source,
      medium: cleanUtmField(params.medium || (source === 'direct' ? 'direct' : 'social'), 80),
      campaign: cleanUtmField(params.campaign || '', 120),
      content: cleanUtmField(params.content || '', 120),
      countryCode,
      countryName,
      deviceType,
      referrer: referrerHost,
      visitorId: params.visitorId,
      createdAt: new Date().toISOString(),
    };

    list.unshift(record);
    store.linkClicks = list.slice(0, 50000);
    await writeStore(store);

    return { recorded: true, trackingEnabled: true };
  });
}

export type CalculatorTimeframeFilter = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom';

export interface CalculatorClicksAnalyticsResult {
  trackingEnabled: boolean;
  totals: {
    linkClicks: number;
    uniqueVisitors: number;
    ctaClicks: number;
  };
  allTimeTotals: {
    linkClicks: number;
    uniqueVisitors: number;
    ctaClicks: number;
  };
  bySource: {
    source: string;
    clicks: number;
    uniqueVisitors: number;
    ctaClicks: number;
  }[];
  byCountry: {
    countryCode: string;
    countryName: string;
    clicks: number;
    uniqueVisitors: number;
  }[];
  byTimeline: {
    bucket: string;
    label: string;
    clicks: number;
    uniqueVisitors: number;
  }[];
  availableSources: string[];
  availableCountries: { countryCode: string; countryName: string }[];
  recentClicks: LinkClickRecord[];
}

export async function getCalculatorClicksAnalytics(filters?: {
  timeframe?: string;
  from?: string;
  to?: string;
  source?: string;
  country?: string;
}): Promise<CalculatorClicksAnalyticsResult> {
  const store = await readStore();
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
  const timeframe: CalculatorTimeframeFilter = ['today', '7d', '30d', '90d', 'all', 'custom'].includes(tfRaw)
    ? (tfRaw as CalculatorTimeframeFilter)
    : '30d';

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
    if (sourceFilter && sourceFilter !== 'all' && c.source.toLowerCase() !== sourceFilter) {
      return false;
    }
    if (countryFilter && countryFilter !== 'ALL' && c.countryCode.toUpperCase() !== countryFilter) {
      return false;
    }
    return true;
  });

  const linkClickItems = filtered.filter((c) => c.eventType === 'link_click');
  const ctaClickItems = filtered.filter((c) => c.eventType === 'cta_click');
  const filteredVisitors = new Set(linkClickItems.map((c) => c.visitorId).filter(Boolean));

  const sourceMap = new Map<
    string,
    { source: string; clicks: number; visitors: Set<string>; ctaClicks: number }
  >();
  const countryMap = new Map<
    string,
    { countryCode: string; countryName: string; clicks: number; visitors: Set<string> }
  >();

  for (const item of filtered) {
    let sEntry = sourceMap.get(item.source);
    if (!sEntry) {
      sEntry = {
        source: item.source,
        clicks: 0,
        visitors: new Set<string>(),
        ctaClicks: 0,
      };
      sourceMap.set(item.source, sEntry);
    }
    if (item.eventType === 'link_click') {
      sEntry.clicks += 1;
      if (item.visitorId) sEntry.visitors.add(item.visitorId);
    } else {
      sEntry.ctaClicks += 1;
    }

    if (item.eventType === 'link_click') {
      let cEntry = countryMap.get(item.countryCode);
      if (!cEntry) {
        cEntry = {
          countryCode: item.countryCode,
          countryName: item.countryName || item.countryCode,
          clicks: 0,
          visitors: new Set<string>(),
        };
        countryMap.set(item.countryCode, cEntry);
      }
      cEntry.clicks += 1;
      if (item.visitorId) cEntry.visitors.add(item.visitorId);
    }
  }

  const bySource = Array.from(sourceMap.values())
    .map((e) => ({
      source: e.source,
      clicks: e.clicks,
      uniqueVisitors: e.visitors.size,
      ctaClicks: e.ctaClicks,
    }))
    .sort((a, b) => b.clicks - a.clicks || b.ctaClicks - a.ctaClicks);

  const byCountry = Array.from(countryMap.values())
    .map((e) => ({
      countryCode: e.countryCode,
      countryName: e.countryName,
      clicks: e.clicks,
      uniqueVisitors: e.visitors.size,
    }))
    .sort((a, b) => b.clicks - a.clicks);

  const useHourlyBuckets = timeframe === 'today';
  const timelineMap = new Map<
    string,
    { bucket: string; label: string; clicks: number; visitors: Set<string> }
  >();

  if (timeframe === 'today') {
    for (let h = 0; h < 24; h += 1) {
      const hh = String(h).padStart(2, '0');
      const bucket = `${now.toISOString().slice(0, 10)}T${hh}`;
      timelineMap.set(bucket, {
        bucket,
        label: `${hh}:00`,
        clicks: 0,
        visitors: new Set<string>(),
      });
    }
  } else if (timeframe === '7d' || timeframe === '30d') {
    const days = timeframe === '7d' ? 7 : 30;
    for (let i = days - 1; i >= 0; i -= 1) {
      const dt = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const bucket = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        timeZone: 'UTC',
      });
      timelineMap.set(bucket, {
        bucket,
        label,
        clicks: 0,
        visitors: new Set<string>(),
      });
    }
  }

  for (const item of linkClickItems) {
    const dt = new Date(item.createdAt);
    if (Number.isNaN(dt.getTime())) continue;
    const bucket = useHourlyBuckets
      ? item.createdAt.slice(0, 13)
      : item.createdAt.slice(0, 10);
    let tEntry = timelineMap.get(bucket);
    if (!tEntry) {
      const label = useHourlyBuckets
        ? `${bucket.slice(11, 13)}:00`
        : dt.toLocaleDateString('en-GB', {
            day: '2-digit',
            month: 'short',
            timeZone: 'UTC',
          });
      tEntry = { bucket, label, clicks: 0, visitors: new Set<string>() };
      timelineMap.set(bucket, tEntry);
    }
    tEntry.clicks += 1;
    if (item.visitorId) tEntry.visitors.add(item.visitorId);
  }

  const byTimeline = Array.from(timelineMap.values())
    .sort((a, b) => a.bucket.localeCompare(b.bucket))
    .map((e) => ({
      bucket: e.bucket,
      label: e.label,
      clicks: e.clicks,
      uniqueVisitors: e.visitors.size,
    }));

  const recentClicks = [...filtered]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 150);

  return {
    trackingEnabled,
    totals: {
      linkClicks: linkClickItems.length,
      uniqueVisitors: filteredVisitors.size,
      ctaClicks: ctaClickItems.length,
    },
    allTimeTotals: {
      linkClicks: allTimeLinkClicks.length,
      uniqueVisitors: allTimeVisitors.size,
      ctaClicks: allTimeCtaClicks.length,
    },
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

export async function setCalculatorTrackingEnabled(enabled: boolean): Promise<boolean> {
  return withStoreLock(async () => {
    const store = await readStore();
    store.calculatorTrackingEnabled = Boolean(enabled);
    await writeStore(store);
    return store.calculatorTrackingEnabled;
  });
}

export async function clearCalculatorClicks(): Promise<void> {
  return withStoreLock(async () => {
    const store = await readStore();
    store.linkClicks = [];
    await writeStore(store);
  });
}

