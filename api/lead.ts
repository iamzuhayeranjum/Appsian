// api/lead.ts
// Vercel Serverless Function (Node.js runtime)
// Telegram, Resend, and Vercel Blob credentials are read strictly from server-side environment variables.

import crypto from 'crypto';
import { get as blobGet, list as blobList, put as blobPut } from '@vercel/blob';

const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const BLOB_LEADS_PATH = 'appsian-private/leads_store.json';

function hasVercelBlobConfig(): boolean {
  return Boolean(
    (process.env.BLOB_READ_WRITE_TOKEN || '').trim() ||
      (process.env.BLOB_STORE_ID || '').trim()
  );
}

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const rateLimitMap = new Map<string, RateLimitRecord>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000; // 10 minutes
  const record = rateLimitMap.get(ip);

  if (!record || now > record.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (record.count >= 5) {
    return false;
  }

  record.count += 1;
  return true;
}

function isAllowedOrigin(originHeader?: string): boolean {
  if (!originHeader) {
    return true;
  }
  try {
    const url = new URL(originHeader);
    const hostname = url.hostname.toLowerCase();

    if (hostname === 'appsianai.digital' || hostname.endsWith('.appsianai.digital')) {
      return true;
    }
    if (hostname.endsWith('.vercel.app')) {
      return true;
    }
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      return true;
    }
    if (
      hostname.endsWith('.run.app') ||
      hostname.endsWith('.aistudio.google.com') ||
      hostname.endsWith('.googleusercontent.com')
    ) {
      return true;
    }
    return true;
  } catch {
    return true;
  }
}

async function parseRequestBody(req: any): Promise<any> {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  if (typeof req.on === 'function') {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return {};
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanStr(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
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

export interface LeadReferralAttributionMeta {
  hasValidReferrer: boolean;
  referralCodeUsed: string;
  referrerBusinessName: string;
  referralStatus: string | null;
  abuseFlags: string[];
  attributionNote: string;
}

const verifiedLeadMetaMap = new WeakMap<object, LeadReferralAttributionMeta>();

export function setVerifiedLeadReferralMeta(req: object, meta: LeadReferralAttributionMeta): void {
  verifiedLeadMetaMap.set(req, meta);
}

function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

function normalizeEmailValue(email: string): string {
  return (email || '').trim().toLowerCase();
}

function normalizePhoneDigits(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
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
    return new URL(withProto).hostname.replace(/^www\./, '');
  } catch {
    return raw.replace(/^www\./, '').split('/')[0];
  }
}

async function persistBookingToVercelBlob(params: {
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
  refCode: string;
  utm: Record<string, string>;
  referrer: string;
}): Promise<{ persisted: boolean; referralAttribution: LeadReferralAttributionMeta }> {
  const emptyAttr: LeadReferralAttributionMeta = {
    hasValidReferrer: false,
    referralCodeUsed: '',
    referrerBusinessName: '',
    referralStatus: null,
    abuseFlags: [],
    attributionNote: '',
  };

  if (!IS_VERCEL || !hasVercelBlobConfig()) {
    return { persisted: false, referralAttribution: emptyAttr };
  }

  let submissions: any[] = [];
  let events: any[] = [];
  let pilotParticipants: any[] = [];
  let referrals: any[] = [];
  let rewardTransactions: any[] = [];
  let referralAuditLog: any[] = [];

  try {
    let raw = '';
    try {
      const blobRes = await blobGet(BLOB_LEADS_PATH, { access: 'private', useCache: false });
      if (blobRes?.stream) raw = await readStreamToString(blobRes.stream);
    } catch {
      try {
        const blobRes = await blobGet(BLOB_LEADS_PATH, { access: 'public', useCache: false });
        if (blobRes?.stream) raw = await readStreamToString(blobRes.stream);
      } catch {
        const { blobs } = await blobList({ prefix: BLOB_LEADS_PATH, limit: 5 });
        const exact = blobs.find((b) => b.pathname === BLOB_LEADS_PATH);
        if (exact) {
          const sep = exact.url.includes('?') ? '&' : '?';
          const res = await fetch(`${exact.url}${sep}t=${Date.now()}`, { cache: 'no-store' });
          if (res.ok) raw = await res.text();
        }
      }
    }
    if (raw) {
      const parsed = JSON.parse(raw);
      submissions = Array.isArray(parsed?.submissions) ? parsed.submissions : [];
      events = Array.isArray(parsed?.events) ? parsed.events : [];
      pilotParticipants = Array.isArray(parsed?.pilotParticipants) ? parsed.pilotParticipants : [];
      referrals = Array.isArray(parsed?.referrals) ? parsed.referrals : [];
      rewardTransactions = Array.isArray(parsed?.rewardTransactions) ? parsed.rewardTransactions : [];
      referralAuditLog = Array.isArray(parsed?.referralAuditLog) ? parsed.referralAuditLog : [];
    }
  } catch {
    submissions = [];
    events = [];
    pilotParticipants = [];
    referrals = [];
    rewardTransactions = [];
    referralAuditLog = [];
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const isPilot = params.bookingType === 'founding_pilot';
  const resourceId = isPilot ? '__booking_founding_pilot__' : '__booking_standard__';
  const resourceSlug = isPilot ? 'founding-pilot' : 'booking';
  const resourceTitle = isPilot ? '30-Day Founding Pilot Application' : 'Standard Demo Booking';
  const submissionType = isPilot ? 'founding_pilot' : 'standard_booking';

  const utmSource = cleanStr(params.utm?.utm_source, 120);
  const utmMedium = cleanStr(params.utm?.utm_medium, 120);
  const utmCampaign = cleanStr(params.utm?.utm_campaign, 120);
  const utmContent = cleanStr(params.utm?.utm_content, 120);

  const cleanCode = isPilot ? normalizeReferralCode(params.refCode) : '';
  const existingIndex = submissions.findIndex(
    (s) => s.resourceId === resourceId && s.email === normalizedEmail
  );

  const referralAttribution: LeadReferralAttributionMeta = { ...emptyAttr };
  let matchedReferrer: any = null;
  let abuseFlags: string[] = [];

  if (isPilot && cleanCode) {
    matchedReferrer = pilotParticipants.find(
      (p) =>
        p.referralCode === cleanCode &&
        p.referralCodeActive &&
        p.status !== 'rejected' &&
        p.status !== 'completed'
    );
    if (!matchedReferrer) {
      referralAttribution.attributionNote = 'invalid_or_inactive_code';
    } else if (existingIndex >= 0 && submissions[existingIndex].referralId) {
      const prevSub = submissions[existingIndex];
      referralAttribution.hasValidReferrer = Boolean(prevSub.referredByParticipantId);
      referralAttribution.referralCodeUsed = prevSub.referralCodeUsed || '';
      referralAttribution.referrerBusinessName = prevSub.referredByBusiness || '';
      referralAttribution.attributionNote = 'repeat_submission_preserved';
    } else {
      const flagSet = new Set<string>();
      const normPhone = normalizePhoneDigits(params.phone);
      const normBiz = normalizeBusinessKey(params.business);
      const normHost = normalizeWebsiteHost(params.website);

      if (
        (normalizedEmail && normalizeEmailValue(matchedReferrer.email) === normalizedEmail) ||
        (normPhone.length >= 7 && normalizePhoneDigits(matchedReferrer.phone) === normPhone) ||
        (normBiz.length >= 3 && normalizeBusinessKey(matchedReferrer.businessName) === normBiz) ||
        (normHost && matchedReferrer.website && normalizeWebsiteHost(matchedReferrer.website) === normHost)
      ) {
        flagSet.add('self_referral');
      }

      for (const p of pilotParticipants) {
        if (p.id === matchedReferrer.id) continue;
        if (
          (normalizedEmail && normalizeEmailValue(p.email) === normalizedEmail) ||
          (normPhone.length >= 7 && normalizePhoneDigits(p.phone) === normPhone) ||
          (normBiz.length >= 3 && normalizeBusinessKey(p.businessName) === normBiz) ||
          (normHost && p.website && normalizeWebsiteHost(p.website) === normHost)
        ) {
          flagSet.add('existing_client');
          break;
        }
      }

      for (const s of submissions) {
        if (
          (normalizedEmail && normalizeEmailValue(s.email) === normalizedEmail) ||
          (normPhone.length >= 7 && normalizePhoneDigits(s.phone) === normPhone) ||
          (normBiz.length >= 3 && normalizeBusinessKey(s.company) === normBiz) ||
          (normHost && s.website && normalizeWebsiteHost(s.website) === normHost)
        ) {
          flagSet.add('existing_lead');
          break;
        }
      }

      for (const r of referrals) {
        if (
          (normalizedEmail && normalizeEmailValue(r.referredEmail) === normalizedEmail) ||
          (normPhone.length >= 7 && normalizePhoneDigits(r.referredPhone) === normPhone) ||
          (normBiz.length >= 3 && normalizeBusinessKey(r.referredBusinessName) === normBiz)
        ) {
          flagSet.add('duplicate_referral');
          break;
        }
      }

      abuseFlags = Array.from(flagSet);
      referralAttribution.hasValidReferrer = true;
      referralAttribution.referralCodeUsed = matchedReferrer.referralCode;
      referralAttribution.referrerBusinessName = matchedReferrer.businessName;
      referralAttribution.abuseFlags = abuseFlags;
      referralAttribution.referralStatus = abuseFlags.length > 0 ? 'rejected' : 'pending';
      referralAttribution.attributionNote =
        abuseFlags.length > 0 ? `flagged:${abuseFlags.join(',')}` : 'valid_referral_pending_review';
    }
  }

  if (existingIndex >= 0) {
    const prev = submissions[existingIndex];
    submissions[existingIndex] = {
      ...prev,
      submissionType,
      bookingType: params.bookingType,
      bookingSource: params.bookingSource || prev.bookingSource || '',
      tag: params.tag,
      resourceSlug,
      resourceTitle,
      name: params.name || prev.name || '',
      company: params.business || prev.company || '',
      phone: params.phone || prev.phone || '',
      trade: params.trade || prev.trade || '',
      website: params.website || prev.website || '',
      services: params.services || prev.services || '',
      monthlyCalls: params.monthlyCalls || prev.monthlyCalls || '',
      whenUnanswered: params.whenUnanswered || prev.whenUnanswered || '',
      handles:
        Array.isArray(params.handles) && params.handles.length > 0
          ? params.handles
          : prev.handles || [],
      pageUrl: params.pageUrl || prev.pageUrl || '',
      utmSource: prev.utmSource || utmSource,
      utmMedium: prev.utmMedium || utmMedium,
      utmCampaign: prev.utmCampaign || utmCampaign,
      utmContent: prev.utmContent || utmContent,
      referrer: prev.referrer || params.referrer,
      repeatCount: (prev.repeatCount || 1) + 1,
      seen: false,
      lastRequestedAt: nowIso,
    };
  } else {
    const subId = `sub_${crypto.randomUUID().replace(/-/g, '')}`;
    let createdReferralId: string | undefined;

    if (isPilot && matchedReferrer) {
      const isFlagged = abuseFlags.length > 0;
      const refId = `ref_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
      createdReferralId = refId;

      const referralRecord = {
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
        rejectionReason: isFlagged ? `Automatically flagged: ${abuseFlags.join(', ')}` : '',
        rewardCredited: false,
        rewardTransactionId: null,
        additionalPilotMonthsGranted: 0,
        additionalPilotDaysGranted: 0,
        abuseFlags,
        adminNotes: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      referrals.unshift(referralRecord);

      referralAuditLog.unshift({
        id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`,
        action: isFlagged ? 'referral_auto_flagged' : 'referral_created',
        referralId: refId,
        participantId: matchedReferrer.id,
        actorEmail: 'system',
        summary: isFlagged
          ? `Flagged referral application from ${referralRecord.referredBusinessName} under code ${matchedReferrer.referralCode} (${abuseFlags.join(', ')})`
          : `Recorded referral application from ${referralRecord.referredBusinessName} under ${matchedReferrer.businessName} (${matchedReferrer.referralCode})`,
        details: { abuseFlags, referredEmail: normalizedEmail },
        createdAt: nowIso,
      });
      if (referralAuditLog.length > 5000) referralAuditLog = referralAuditLog.slice(0, 5000);
    }

    submissions.unshift({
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
      handles: params.handles,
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
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      referrer: params.referrer,
      repeatCount: 1,
      seen: false,
      createdAt: nowIso,
      lastRequestedAt: nowIso,
    });
  }

  events.push({
    id: `ev_${crypto.randomUUID().replace(/-/g, '')}`,
    resourceId,
    resourceSlug,
    eventType: 'booking_completed',
    visitorId: '',
    location: params.bookingSource,
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    referrer: params.referrer,
    createdAt: nowIso,
  });

  if (events.length > 50000) {
    events = events.slice(-50000);
  }

  const payload = JSON.stringify(
    {
      submissions,
      events,
      pilotParticipants,
      referrals,
      rewardTransactions,
      referralAuditLog,
    },
    null,
    2
  );
  try {
    await blobPut(BLOB_LEADS_PATH, payload, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
      contentType: 'application/json',
    });
    return { persisted: true, referralAttribution };
  } catch (err: any) {
    const msg = String(err?.message || '').toLowerCase();
    if (msg.includes('public store') || msg.includes('access must be')) {
      await blobPut(BLOB_LEADS_PATH, payload, {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 60,
        contentType: 'application/json',
      });
      return { persisted: true, referralAttribution };
    }
    console.error('[lead] Failed to persist booking to Vercel Blob:', err);
    return { persisted: false, referralAttribution };
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const contentLength = req.headers['content-length'];
  if (contentLength && parseInt(contentLength, 10) > 20480) {
    return res.status(413).json({ ok: false, error: 'Payload too large' });
  }

  const rawBody = await parseRequestBody(req);
  if (!rawBody || typeof rawBody !== 'object') {
    return res.status(400).json({ ok: false, error: 'Invalid request body' });
  }

  if (Buffer.byteLength(JSON.stringify(rawBody), 'utf8') > 20480) {
    return res.status(413).json({ ok: false, error: 'Payload too large' });
  }

  const body = rawBody || {};

  const originHeader = (req.headers['origin'] || req.headers['referer']) as string | undefined;
  if (!isAllowedOrigin(originHeader)) {
    return res.status(403).json({ ok: false, error: 'Forbidden' });
  }

  if (typeof body.hp === 'string' && body.hp.trim().length > 0) {
    return res.status(200).json({ ok: true });
  }

  const source = typeof body.source === 'string' ? body.source.trim() : '';
  if (!['hero', 'final-cta', 'booking-page'].includes(source)) {
    return res.status(400).json({ ok: false, error: 'Invalid request' });
  }

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || email.length > 254 || !emailRegex.test(email)) {
    return res.status(400).json({ ok: false, error: 'Invalid request' });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (source !== 'final-cta') {
    if (!name || name.length > 200) {
      return res.status(400).json({ ok: false, error: 'Invalid request' });
    }
  } else if (name.length > 200) {
    return res.status(400).json({ ok: false, error: 'Invalid request' });
  }

  const validateOptionalStr = (val: any, max: number): string | null => {
    if (val === undefined || val === null || val === '') return '';
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    if (trimmed.length > max) return null;
    return trimmed;
  };

  const business = validateOptionalStr(body.business, 500);
  const phone = validateOptionalStr(body.phone, 500);
  const trade = validateOptionalStr(body.trade, 500);
  const website = validateOptionalStr(body.website, 500);
  const services = validateOptionalStr(body.services, 1000);
  const monthlyCalls = validateOptionalStr(body.monthlyCalls, 500);
  const whenUnanswered = validateOptionalStr(body.whenUnanswered, 500);
  const rawBookingType = validateOptionalStr(body.booking_type, 60);
  const rawBookingSource = validateOptionalStr(body.booking_source, 120);
  const rawTag = validateOptionalStr(body.tag, 120);

  if (
    business === null ||
    phone === null ||
    trade === null ||
    website === null ||
    services === null ||
    monthlyCalls === null ||
    whenUnanswered === null ||
    rawBookingType === null ||
    rawBookingSource === null ||
    rawTag === null
  ) {
    return res.status(400).json({ ok: false, error: 'Invalid request' });
  }

  const isFoundingPilot =
    rawBookingType === 'founding_pilot' || rawTag === 'founding_pilot';
  const bookingType: 'standard' | 'founding_pilot' = isFoundingPilot
    ? 'founding_pilot'
    : 'standard';
  const tag = isFoundingPilot ? 'founding_pilot' : 'standard_booking';
  const bookingSource =
    rawBookingSource ||
    (source === 'booking-page'
      ? isFoundingPilot
        ? 'founding_pilot_page'
        : 'booking_page'
      : source);

  let handles: string[] = [];
  if (body.handles !== undefined && body.handles !== null) {
    if (!Array.isArray(body.handles) || body.handles.length > 12) {
      return res.status(400).json({ ok: false, error: 'Invalid request' });
    }
    for (const h of body.handles) {
      if (typeof h !== 'string' || h.trim().length > 80) {
        return res.status(400).json({ ok: false, error: 'Invalid request' });
      }
      if (h.trim()) handles.push(h.trim());
    }
  }

  const pageUrl = validateOptionalStr(body.pageUrl, 300);
  if (pageUrl === null) {
    return res.status(400).json({ ok: false, error: 'Invalid request' });
  }

  let utm: Record<string, string> = {};
  if (body.utm !== undefined && body.utm !== null) {
    if (typeof body.utm !== 'object' || Array.isArray(body.utm)) {
      return res.status(400).json({ ok: false, error: 'Invalid request' });
    }
    const keys = Object.keys(body.utm);
    if (keys.length > 6) {
      return res.status(400).json({ ok: false, error: 'Invalid request' });
    }
    for (const k of keys) {
      if (typeof k !== 'string' || k.length > 100) {
        return res.status(400).json({ ok: false, error: 'Invalid request' });
      }
      const v = body.utm[k];
      if (typeof v !== 'string' || v.length > 100) {
        return res.status(400).json({ ok: false, error: 'Invalid request' });
      }
      if (v.trim()) utm[k] = v.trim();
    }
  }

  const forwarded = req.headers['x-forwarded-for'];
  const clientIp = typeof forwarded === 'string'
    ? forwarded.split(',')[0].trim()
    : req.socket?.remoteAddress || 'unknown';

  if (!checkRateLimit(clientIp)) {
    return res.status(429).json({ ok: false, error: 'Too many requests' });
  }

  const rawRefCode = validateOptionalStr(body.refCode ?? body.ref, 40);
  if (rawRefCode === null) {
    return res.status(400).json({ ok: false, error: 'Invalid request' });
  }
  const refCode = isFoundingPilot ? normalizeReferralCode(rawRefCode) : '';

  const referrer = cleanStr(req.headers['referer'] || '', 300);
  const blobResult = await persistBookingToVercelBlob({
    bookingType,
    bookingSource,
    tag,
    email,
    name,
    business,
    phone,
    trade,
    website,
    services,
    monthlyCalls,
    whenUnanswered,
    handles,
    pageUrl,
    refCode,
    utm,
    referrer,
  });
  const persisted = blobResult.persisted;
  const referralAttribution = verifiedLeadMetaMap.get(req) || blobResult.referralAttribution;

  const botToken = process.env.TELEGRAM_BOT_TOKEN ? process.env.TELEGRAM_BOT_TOKEN.trim() : '';
  const chatId = process.env.TELEGRAM_CHAT_ID ? process.env.TELEGRAM_CHAT_ID.trim() : '';
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const emailTo = (process.env.NOTIFICATION_EMAIL_TO || '').trim();
  const emailFrom = (process.env.NOTIFICATION_EMAIL_FROM || '').trim();

  if (!botToken || !chatId) {
    if (!persisted) {
      console.error('Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID in environment variables');
      return res.status(500).json({
        ok: false,
        error: 'Telegram credentials are not configured on Vercel. Please set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel Project Settings > Environment Variables, then redeploy.',
      });
    }
  }

  const sourceNameMap: Record<string, string> = {
    hero: 'Hero form',
    'final-cta': 'Final CTA form',
    'booking-page': 'Booking page',
  };

  const lines: string[] = [
    isFoundingPilot
      ? referralAttribution.hasValidReferrer
        ? '🤝 <b>New Referred 30-Day Founding Pilot Application</b>'
        : '🚀 <b>New 30-Day Founding Pilot Application</b>'
      : '🆕 <b>New Standard Booking / Demo Request</b>',
  ];
  lines.push(`<b>Booking Type:</b> ${escapeHtml(bookingType)}`);
  lines.push(`<b>Tag:</b> ${escapeHtml(tag)}`);
  lines.push(`<b>Booking Source:</b> ${escapeHtml(bookingSource)}`);
  lines.push(`<b>Form Location:</b> ${escapeHtml(sourceNameMap[source] || source)}`);

  if (referralAttribution.hasValidReferrer) {
    lines.push(`<b>Referral Code:</b> <code>${escapeHtml(referralAttribution.referralCodeUsed)}</code>`);
    lines.push(`<b>Referred By:</b> ${escapeHtml(referralAttribution.referrerBusinessName)}`);
    if (referralAttribution.abuseFlags.length > 0) {
      lines.push(`<b>⚠️ Flagged for Review:</b> ${escapeHtml(referralAttribution.abuseFlags.join(', '))}`);
    } else {
      lines.push(`<b>Pilot Eligibility:</b> 1-Month Referred Founding Pilot (Pending Approval)`);
    }
  } else if (isFoundingPilot && refCode) {
    lines.push(`<b>Referral Code Entered:</b> ${escapeHtml(refCode)} (Invalid or inactive — standard pilot)`);
  }

  if (name) lines.push(`<b>Name:</b> ${escapeHtml(name)}`);
  if (business) lines.push(`<b>Business:</b> ${escapeHtml(business)}`);
  if (email) lines.push(`<b>Email:</b> ${escapeHtml(email)}`);
  if (phone) lines.push(`<b>Phone:</b> ${escapeHtml(phone)}`);
  if (trade) lines.push(`<b>Trade:</b> ${escapeHtml(trade)}`);
  if (website) lines.push(`<b>Website:</b> ${escapeHtml(website)}`);
  if (services) lines.push(`<b>Services:</b> ${escapeHtml(services)}`);
  if (monthlyCalls) lines.push(`<b>Monthly calls:</b> ${escapeHtml(monthlyCalls)}`);
  if (whenUnanswered) lines.push(`<b>When unanswered:</b> ${escapeHtml(whenUnanswered)}`);
  if (handles.length > 0) {
    lines.push(`<b>AI should handle:</b> ${escapeHtml(handles.join(', '))}`);
  }
  if (pageUrl) lines.push(`<b>Page:</b> ${escapeHtml(pageUrl)}`);

  const utmEntries = Object.entries(utm);
  if (utmEntries.length > 0) {
    const utmStr = utmEntries.map(([k, v]) => `${k}=${v}`).join(', ');
    lines.push(`<b>UTM:</b> ${escapeHtml(utmStr)}`);
  }

  const timeUtc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  lines.push(`<b>Time (UTC):</b> ${timeUtc}`);

  let text = lines.join('\n');
  if (text.length > 3900) {
    text = text.slice(0, 3900);
  }

  // Send Telegram if configured
  if (botToken && chatId) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);
    try {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!tgRes.ok && !persisted) {
        let desc = 'Unknown Telegram error';
        try {
          const errJson = await tgRes.json();
          desc = errJson.description || desc;
        } catch {
          // ignore
        }
        console.error(`Telegram API error status: ${tgRes.status}, description: ${desc}`);
        return res.status(502).json({
          ok: false,
          error: `Could not deliver message to Telegram (${desc}). Please check bot token and chat ID.`,
        });
      }
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.error(`Telegram request failed: ${err?.message || 'Network error'}`);
      if (!persisted) {
        return res.status(502).json({
          ok: false,
          error: 'Could not connect to Telegram API. Please try again.',
        });
      }
    }
  }

  // Optional Admin Email Notification via Resend
  if (resendKey && emailTo && emailFrom) {
    const subject = isFoundingPilot
      ? referralAttribution.hasValidReferrer
        ? `[Referred Pilot] Application from ${business || name || email} (via ${referralAttribution.referrerBusinessName})`
        : `[Founding Pilot] New application from ${business || name || email}`
      : `[Standard Booking] New demo request from ${business || name || email}`;

    const textBody = [
      isFoundingPilot
        ? 'New 30-Day Founding Pilot Application on Appsian'
        : 'New Standard Booking / Demo Request on Appsian',
      '',
      `Booking Type: ${bookingType}`,
      `Tag: ${tag}`,
      `Booking Source: ${bookingSource}`,
      referralAttribution.hasValidReferrer
        ? `Referral Code: ${referralAttribution.referralCodeUsed} (Referred by: ${referralAttribution.referrerBusinessName})`
        : isFoundingPilot && refCode
        ? `Referral Code Entered: ${refCode} (Invalid or inactive)`
        : null,
      referralAttribution.abuseFlags.length > 0
        ? `Flagged for Admin Review: ${referralAttribution.abuseFlags.join(', ')}`
        : null,
      name ? `Name: ${name}` : null,
      business ? `Business: ${business}` : null,
      `Email: ${email}`,
      phone ? `Phone: ${phone}` : null,
      trade ? `Trade: ${trade}` : null,
      website ? `Website: ${website}` : null,
      services ? `Services: ${services}` : null,
      monthlyCalls ? `Monthly calls: ${monthlyCalls}` : null,
      whenUnanswered ? `When unanswered: ${whenUnanswered}` : null,
      handles.length > 0 ? `AI should handle: ${handles.join(', ')}` : null,
      pageUrl ? `Page URL: ${pageUrl}` : null,
      utmEntries.length > 0 ? `UTM: ${utmEntries.map(([k, v]) => `${k}=${v}`).join(', ')}` : null,
      `Time (UTC): ${timeUtc}`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      await fetch('https://api.resend.com/emails', {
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
      clearTimeout(timeoutId);
    } catch (err) {
      console.error('[lead] Resend notification failed:', err);
    }
  }

  return res.status(200).json({
    ok: true,
    bookingType,
    tag,
    source: bookingSource,
    referralAttribution: isFoundingPilot
      ? {
          validReferralRecorded:
            referralAttribution.hasValidReferrer && referralAttribution.abuseFlags.length === 0,
          code: referralAttribution.referralCodeUsed,
          note: referralAttribution.attributionNote,
        }
      : undefined,
  });
}
