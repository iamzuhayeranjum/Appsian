/**
 * Shared client helper for demo request submissions across all forms.
 * Sends payload to serverless endpoint /api/lead which safely forwards to Telegram.
 */

import {
  getStoredReferralCode,
  isValidReferralCodeFormatClient,
  normalizeReferralCodeClient,
} from './referral';

export interface SubmitDemoRequestPayload {
  source: 'hero' | 'final-cta' | 'booking-page';
  bookingType?: 'standard' | 'founding_pilot';
  bookingSource?: string;
  tag?: string;
  refCode?: string;
  name?: string;
  email: string;
  business?: string;
  phone?: string;
  trade?: string;
  website?: string;
  services?: string;
  monthlyCalls?: string;
  whenUnanswered?: string;
  handles?: string[];
  hp?: string;
  pageUrl?: string;
  utm?: Record<string, string>;
}

// Backwards-compatible interface alias
export type DemoRequestPayload = SubmitDemoRequestPayload;

export interface LeadReferralAttributionResponse {
  validReferralRecorded: boolean;
  code: string;
  note: string;
}

export async function submitDemoRequest(
  payload: SubmitDemoRequestPayload
): Promise<{
  ok: boolean;
  success?: boolean;
  bookingType?: string;
  tag?: string;
  referralAttribution?: LeadReferralAttributionResponse | null;
}> {
  // Extract UTM parameters and booking metadata from window.location if not explicitly passed
  let utm: Record<string, string> = { ...(payload.utm || {}) };
  let urlBookingType = '';
  let urlBookingSource = '';
  let urlRefCode = '';
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search);
      if (!payload.utm || Object.keys(payload.utm).length === 0) {
        const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
        for (const k of utmKeys) {
          const val = params.get(k);
          if (val && val.trim()) {
            utm[k] = val.trim();
          }
        }
      }
      urlBookingType = (params.get('booking_type') || '').trim();
      urlBookingSource = (params.get('source') || '').trim();
      urlRefCode = (params.get('ref') || '').trim();
    } catch {
      // ignore query parsing errors
    }
  }

  const pageUrl =
    payload.pageUrl || (typeof window !== 'undefined' ? window.location.href : '');

  const resolvedBookingType =
    payload.bookingType || (urlBookingType === 'founding_pilot' ? 'founding_pilot' : 'standard');
  const resolvedBookingSource =
    payload.bookingSource ||
    urlBookingSource ||
    (payload.source === 'booking-page'
      ? resolvedBookingType === 'founding_pilot'
        ? 'founding_pilot_page'
        : 'booking_page'
      : payload.source);
  const resolvedTag =
    payload.tag ||
    (resolvedBookingType === 'founding_pilot' ? 'founding_pilot' : 'standard_booking');

  const resolvedRefCandidate =
    resolvedBookingType === 'founding_pilot'
      ? normalizeReferralCodeClient(payload.refCode || urlRefCode || getStoredReferralCode())
      : '';

  // Build clean payload with only non-empty fields
  const body: Record<string, any> = {
    source: payload.source,
    booking_type: resolvedBookingType,
    booking_source: resolvedBookingSource,
    tag: resolvedTag,
    email: payload.email.trim(),
  };

  if (resolvedBookingType === 'founding_pilot' && isValidReferralCodeFormatClient(resolvedRefCandidate)) {
    body.refCode = resolvedRefCandidate;
  }

  if (payload.name && payload.name.trim()) body.name = payload.name.trim();
  if (payload.business && payload.business.trim()) body.business = payload.business.trim();
  if (payload.phone && payload.phone.trim()) body.phone = payload.phone.trim();
  if (payload.trade && payload.trade.trim()) body.trade = payload.trade.trim();
  if (payload.website && payload.website.trim()) body.website = payload.website.trim();
  if (payload.services && payload.services.trim()) body.services = payload.services.trim();
  if (payload.monthlyCalls && payload.monthlyCalls.trim()) body.monthlyCalls = payload.monthlyCalls.trim();
  if (payload.whenUnanswered && payload.whenUnanswered.trim()) body.whenUnanswered = payload.whenUnanswered.trim();
  if (payload.handles && payload.handles.length > 0) body.handles = payload.handles;
  if (payload.hp !== undefined) body.hp = payload.hp;
  if (pageUrl) body.pageUrl = pageUrl;
  if (Object.keys(utm).length > 0) body.utm = utm;

  let res: Response;
  try {
    res = await fetch('/api/lead', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err: any) {
    console.error('[lead] Network fetch error:', err);
    throw new Error('Network error: unable to reach the server. Please check your internet connection.');
  }

  // Attempt to parse JSON response
  let data: any = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      // ignore JSON parse failure
    }
  }

  // Success
  if (res.ok && data?.ok) {
    return {
      ok: true,
      success: true,
      bookingType: data.bookingType || resolvedBookingType,
      tag: data.tag || resolvedTag,
      referralAttribution: data.referralAttribution || null,
    };
  }

  // If the server returned a specific error message, show it
  if (data?.error) {
    throw new Error(data.error);
  }

  // Handle common HTTP error codes when body is non-JSON or missing error field
  if (res.status === 429) {
    throw new Error('Too many requests, please try again in a few minutes.');
  }

  if (res.status === 404) {
    throw new Error('API route /api/lead was not found. Please verify that your Vercel project includes the /api directory.');
  }

  if (res.status === 500) {
    throw new Error('Server configuration error. Please ensure TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set in Vercel environment variables.');
  }

  if (res.status === 502) {
    throw new Error('Could not deliver message to Telegram. Please check your Telegram bot token and chat ID.');
  }

  throw new Error('Something went wrong. Please try again.');
}
