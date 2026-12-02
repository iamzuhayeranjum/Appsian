export interface ClientReferralPortalItem {
  id: string;
  businessReferred: string;
  status: 'pending' | 'approved' | 'onboarding' | 'active' | 'successful' | 'rejected';
  rewardLabel: string;
  applicationDate: string;
  successfulReferralDate: string | null;
}

export interface ClientReferralPortalData {
  businessName: string;
  contactName: string;
  status: 'approved' | 'onboarding' | 'active' | 'completed' | 'rejected';
  referralCode: string;
  referralCodeActive: boolean;
  pilotStartDate: string | null;
  pilotEndDate: string | null;
  currentPilotDurationDays: number;
  successfulReferralsCount: number;
  additionalMonthsEarned: number;
  earnedExtensionDays: number;
  isReferredParticipant: boolean;
  referrals: ClientReferralPortalItem[];
}

const REF_STORAGE_KEY = 'appsian_founding_pilot_ref';
const REF_COOKIE_NAME = 'appsian_ref';
const REF_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export function normalizeReferralCodeClient(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function isValidReferralCodeFormatClient(code: string): boolean {
  return /^[A-Z0-9]{6,12}$/.test(code);
}

export function saveStoredReferralCode(rawCode: string): string {
  const code = normalizeReferralCodeClient(rawCode);
  if (!isValidReferralCodeFormatClient(code) || typeof window === 'undefined') {
    return '';
  }
  try {
    window.localStorage.setItem(REF_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
  try {
    document.cookie = `${REF_COOKIE_NAME}=${encodeURIComponent(
      code
    )}; Path=/; Max-Age=${REF_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`;
  } catch {
    // ignore cookie errors
  }
  return code;
}

export function getStoredReferralCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const ls = normalizeReferralCodeClient(window.localStorage.getItem(REF_STORAGE_KEY));
    if (isValidReferralCodeFormatClient(ls)) return ls;
  } catch {
    // ignore storage errors
  }
  try {
    const cookieStr = document.cookie || '';
    const match = cookieStr
      .split(';')
      .map((p) => p.trim())
      .find((p) => p.startsWith(`${REF_COOKIE_NAME}=`));
    if (match) {
      const val = normalizeReferralCodeClient(
        decodeURIComponent(match.slice(REF_COOKIE_NAME.length + 1))
      );
      if (isValidReferralCodeFormatClient(val)) return val;
    }
  } catch {
    // ignore cookie errors
  }
  return '';
}

export function clearStoredReferralCode(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(REF_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  try {
    document.cookie = `${REF_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
  } catch {
    // ignore cookie errors
  }
}

export async function validateReferralCodeApi(
  rawCode: string
): Promise<{ valid: boolean; code: string }> {
  const code = normalizeReferralCodeClient(rawCode);
  if (!isValidReferralCodeFormatClient(code)) {
    return { valid: false, code: '' };
  }
  try {
    const res = await fetch(
      `/api/public/referral/validate?code=${encodeURIComponent(code)}`,
      { cache: 'no-store' }
    );
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return { valid: false, code: '' };
    }
    return {
      valid: Boolean(data.valid),
      code: data.valid ? normalizeReferralCodeClient(data.code || code) : '',
    };
  } catch {
    return { valid: false, code: '' };
  }
}

export async function fetchClientReferralPortal(
  token: string
): Promise<{ found: boolean; portal?: ClientReferralPortalData; error?: string }> {
  const clean = token.trim();
  if (!/^pt_[a-f0-9]{16,64}$/.test(clean)) {
    return { found: false, error: 'Invalid referral portal link or access token.' };
  }
  const res = await fetch(
    `/api/public/referral/portal?token=${encodeURIComponent(clean)}`,
    { cache: 'no-store' }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok || !data?.portal) {
    return {
      found: false,
      error: data?.error || 'Referral portal could not be found for this link.',
    };
  }
  return { found: true, portal: data.portal as ClientReferralPortalData };
}
