import { auth } from './firebase';
import { getOrCreateAnonymousVisitorId } from './resources';

export type CalculatorTimeframeFilter = 'today' | '7d' | '30d' | '90d' | 'all' | 'custom';

export interface CalculatorLinkClickRecord {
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

export interface CalculatorClicksAnalytics {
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
  recentClicks: CalculatorLinkClickRecord[];
}

export const CALCULATOR_SOURCE_PRESETS: { id: string; label: string; medium: string }[] = [
  { id: 'linkedin', label: 'LinkedIn', medium: 'social' },
  { id: 'instagram', label: 'Instagram', medium: 'social' },
  { id: 'direct', label: 'Direct', medium: 'direct' },
  { id: 'whatsapp', label: 'WhatsApp', medium: 'messaging' },
  { id: 'email', label: 'Email', medium: 'email' },
  { id: 'facebook', label: 'Facebook', medium: 'social' },
  { id: 'x', label: 'X (Twitter)', medium: 'social' },
];

export function formatClickSourceLabel(source: string): string {
  const clean = (source || 'direct').trim().toLowerCase();
  const labels: Record<string, string> = {
    linkedin: 'LinkedIn',
    instagram: 'Instagram',
    direct: 'Direct',
    whatsapp: 'WhatsApp',
    email: 'Email',
    facebook: 'Facebook',
    x: 'X (Twitter)',
    youtube: 'YouTube',
    google: 'Google',
    tiktok: 'TikTok',
    reddit: 'Reddit',
  };
  if (labels[clean]) return labels[clean];
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function countryCodeToFlagEmoji(countryCode: string): string {
  const code = (countryCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'ZZ') {
    return '🌐';
  }
  const offset = 0x1f1e6 - 65;
  return String.fromCodePoint(code.charCodeAt(0) + offset, code.charCodeAt(1) + offset);
}

export async function trackCalculatorEvent(params: {
  eventType: 'link_click' | 'cta_click';
  ctaLocation?: string;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const q = new URLSearchParams(window.location.search);
    const timeZone =
      typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        : '';

    await fetch('/api/public/calculator-click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        eventType: params.eventType,
        visitorId: getOrCreateAnonymousVisitorId(),
        utmSource: q.get('utm_source') || q.get('src') || q.get('source') || '',
        utmMedium: q.get('utm_medium') || '',
        utmCampaign: q.get('utm_campaign') || '',
        utmContent: params.ctaLocation || q.get('utm_content') || '',
        referrer: document.referrer || '',
        timeZone,
      }),
    });
  } catch {
    // Non-blocking link tracking
  }
}

async function getAdminBearerToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Admin authentication required.');
  }
  return user.getIdToken();
}

export async function getAdminCalculatorClicks(filters?: {
  timeframe?: CalculatorTimeframeFilter;
  from?: string;
  to?: string;
  source?: string;
  country?: string;
}): Promise<CalculatorClicksAnalytics> {
  const token = await getAdminBearerToken();
  const params = new URLSearchParams();
  if (filters?.timeframe) params.set('timeframe', filters.timeframe);
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.source && filters.source !== 'all') params.set('source', filters.source);
  if (filters?.country && filters.country !== 'all') params.set('country', filters.country);

  const qs = params.toString();
  const res = await fetch(`/api/admin/calculator-clicks${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to load calculator link tracking');
  }
  return {
    trackingEnabled: data.trackingEnabled !== false,
    totals: data.totals || { linkClicks: 0, uniqueVisitors: 0, ctaClicks: 0 },
    allTimeTotals: data.allTimeTotals || { linkClicks: 0, uniqueVisitors: 0, ctaClicks: 0 },
    bySource: Array.isArray(data.bySource) ? data.bySource : [],
    byCountry: Array.isArray(data.byCountry) ? data.byCountry : [],
    byTimeline: Array.isArray(data.byTimeline) ? data.byTimeline : [],
    availableSources: Array.isArray(data.availableSources) ? data.availableSources : [],
    availableCountries: Array.isArray(data.availableCountries) ? data.availableCountries : [],
    recentClicks: Array.isArray(data.recentClicks) ? data.recentClicks : [],
  };
}

export async function setAdminCalculatorTrackingEnabled(enabled: boolean): Promise<boolean> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/calculator-clicks/settings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ trackingEnabled: Boolean(enabled) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to update tracking setting');
  }
  return data.trackingEnabled !== false;
}

export async function clearAdminCalculatorClicks(): Promise<void> {
  const token = await getAdminBearerToken();
  const res = await fetch('/api/admin/calculator-clicks', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to clear click logs');
  }
}
