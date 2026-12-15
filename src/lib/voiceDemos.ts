import { auth } from './firebase';
import type {
  DemoDeviceType,
  PublicVoiceDemoPayload,
  SanitizedAdminDemo,
  VoiceDemoAuditRecord,
  VoiceDemoEventRecord,
  VoiceDemoEventType,
  VoiceDemoProviderId,
} from './voiceDemo/types';

export type {
  DemoAnalyticsCounts,
  DemoDeviceType,
  PublicVoiceDemoPayload,
  SanitizedAdminDemo,
  VoiceDemoAuditRecord,
  VoiceDemoEventRecord,
  VoiceDemoEventType,
  VoiceDemoProviderId,
  VoiceDemoStatus,
  VoiceDemoUiState,
} from './voiceDemo/types';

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

export function slugifyDemoBusinessName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export function validateDemoSlugClient(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  if (clean.length < 3 || clean.length > 60) {
    return 'Slug must be between 3 and 60 characters.';
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean)) {
    return 'Use lowercase letters, numbers, and single hyphens only.';
  }
  if (RESERVED_DEMO_SLUGS.has(clean)) {
    return `"${clean}" is a reserved route and cannot be used as a demo slug.`;
  }
  return null;
}

export function getDefaultBookingCtaUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/booking`;
  }
  return 'https://appsianai.digital/booking';
}

export interface DemoFormInput {
  businessName: string;
  slug: string;
  headline: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicApiKey: string;
  privateApiKey: string;
  clientId: string;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
  expiresAt: string;
}

export function createEmptyDemoFormInput(): DemoFormInput {
  return {
    businessName: '',
    slug: '',
    headline: '',
    provider: 'vapi',
    assistantId: '',
    publicApiKey: '',
    privateApiKey: '',
    clientId: '',
    showCta: true,
    ctaText: DEFAULT_DEMO_CTA_TEXT,
    ctaUrl: getDefaultBookingCtaUrl(),
    expiresAt: '',
  };
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Admin sign-in is required.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`Unexpected server response (${res.status}).`);
  }
}

export async function listAdminDemos(): Promise<{
  demos: SanitizedAdminDemo[];
  auditLog: VoiceDemoAuditRecord[];
}> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin/demos', {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to load demos.');
  }
  return {
    demos: Array.isArray(data.demos) ? data.demos : [],
    auditLog: Array.isArray(data.auditLog) ? data.auditLog : [],
  };
}

export async function getAdminDemoDetail(id: string): Promise<{
  demo: SanitizedAdminDemo;
  auditLog: VoiceDemoAuditRecord[];
  recentEvents: VoiceDemoEventRecord[];
}> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/admin/demos/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers,
    cache: 'no-store',
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to load demo details.');
  }
  return {
    demo: data.demo,
    auditLog: Array.isArray(data.auditLog) ? data.auditLog : [],
    recentEvents: Array.isArray(data.recentEvents) ? data.recentEvents : [],
  };
}

export async function createAdminDemo(input: DemoFormInput): Promise<SanitizedAdminDemo> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/admin/demos', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...input,
      clientId: input.clientId.trim() || null,
      expiresAt: input.expiresAt.trim() || null,
    }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to create demo.');
  }
  return data.demo;
}

export async function updateAdminDemo(
  id: string,
  input: DemoFormInput
): Promise<{
  demo: SanitizedAdminDemo;
  autoUnpublished: boolean;
  slugChanged: boolean;
}> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/admin/demos/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      ...input,
      clientId: input.clientId.trim() || null,
      expiresAt: input.expiresAt.trim() || null,
    }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to update demo.');
  }
  return {
    demo: data.demo,
    autoUnpublished: Boolean(data.autoUnpublished),
    slugChanged: Boolean(data.slugChanged),
  };
}

export async function publishAdminDemo(id: string): Promise<SanitizedAdminDemo> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/admin/demos/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to publish demo.');
  }
  return data.demo;
}

export async function unpublishAdminDemo(id: string): Promise<SanitizedAdminDemo> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/admin/demos/${encodeURIComponent(id)}/unpublish`, {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to unpublish demo.');
  }
  return data.demo;
}

export async function revokeAdminDemo(id: string): Promise<SanitizedAdminDemo> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/admin/demos/${encodeURIComponent(id)}/revoke`, {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to revoke demo.');
  }
  return data.demo;
}

export async function deleteAdminDemo(id: string): Promise<void> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch(`/api/admin/demos/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to delete demo.');
  }
}

export async function fetchPublicDemoBySlug(slug: string): Promise<
  | { available: true; demo: PublicVoiceDemoPayload }
  | {
      available: false;
      reason: 'not_found' | 'unpublished' | 'revoked' | 'expired';
      error: string;
    }
> {
  const res = await fetch(`/api/public/demos/${encodeURIComponent(slug)}`, {
    method: 'GET',
    cache: 'no-store',
  });
  const data = await parseJsonSafe(res);
  if (res.ok && data?.ok && data?.demo) {
    return { available: true, demo: data.demo };
  }
  return {
    available: false,
    reason: data?.reason || (res.status === 410 ? 'expired' : 'not_found'),
    error: data?.error || 'This demo is not currently available.',
  };
}

export async function fetchAdminPreviewDemoBySlug(
  slug: string
): Promise<PublicVoiceDemoPayload | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const token = await user.getIdToken();
    const res = await fetch(`/api/admin/demos/preview/${encodeURIComponent(slug)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
    const data = await parseJsonSafe(res);
    if (res.ok && data?.ok && data?.demo) {
      return data.demo as PublicVoiceDemoPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export async function trackPublicDemoEvent(
  slug: string,
  eventType: VoiceDemoEventType,
  reasonCode?: string
): Promise<void> {
  try {
    await fetch(`/api/public/demos/${encodeURIComponent(slug)}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventType,
        ...(reasonCode ? { reasonCode } : {}),
      }),
      keepalive: true,
    });
  } catch {
    // Non-blocking analytics call
  }
}
