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

interface LeadsStoreData {
  submissions: SubmissionRecord[];
  events: ResourceEventRecord[];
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

async function readStore(): Promise<LeadsStoreData> {
  if (IS_VERCEL) {
    if (!hasVercelBlobConfig()) {
      return { submissions: [], events: [] };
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
          if (!exact) return { submissions: [], events: [] };
          const sep = exact.url.includes('?') ? '&' : '?';
          const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, { cache: 'no-store' });
          if (res.ok) raw = await res.text();
        }
      }
      if (!raw) return { submissions: [], events: [] };
      const parsed = JSON.parse(raw);
      return {
        submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
        events: Array.isArray(parsed?.events) ? parsed.events : [],
      };
    } catch {
      return { submissions: [], events: [] };
    }
  }

  try {
    const { storePath } = getLocalStorePaths();
    if (!fs.existsSync(storePath)) {
      return { submissions: [], events: [] };
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      submissions: Array.isArray(parsed?.submissions) ? parsed.submissions : [],
      events: Array.isArray(parsed?.events) ? parsed.events : [],
    };
  } catch {
    return { submissions: [], events: [] };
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
  handles: string[];
  pageUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
}): Promise<{ submission: SubmissionRecord; isRepeatRequest: boolean }> {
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

  const existingIndex = store.submissions.findIndex(
    (s) => s.resourceId === resourceId && s.email === normalizedEmail
  );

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
      handles: params.handles.length > 0 ? params.handles : prev.handles,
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
    savedSubmission = {
      id: `sub_${crypto.randomUUID().replace(/-/g, '')}`,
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
      handles: params.handles,
      pageUrl: params.pageUrl,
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
  return { submission: savedSubmission, isRepeatRequest };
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
