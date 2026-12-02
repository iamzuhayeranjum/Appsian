import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  Clock,
  Copy,
  Gift,
  KeyRound,
  Link2,
  Mail,
  MessageSquareShare,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import { AppsianMark } from './AppsianLogo';
import { HeroCurtainBackground } from './HeroCurtainBackground';
import { SectionTag } from './SectionTag';
import { Footer } from './Footer';
import { navigate } from '../lib/navigate';
import {
  fetchClientReferralPortal,
  type ClientReferralPortalData,
  type ClientReferralPortalItem,
} from '../lib/referral';

function formatDisplayDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00Z`)
    : new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getReferralStatusDisplay(status: ClientReferralPortalItem['status']): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'successful':
      return {
        label: 'Successful',
        badgeClass: 'bg-[#E8FAF1] text-[#0f7a5a] border-[#bbf7d0]',
      };
    case 'active':
      return {
        label: 'Pilot Active',
        badgeClass: 'bg-[#EEF4FF] text-[#1d4ed8] border-[#bfdbfe]',
      };
    case 'onboarding':
      return {
        label: 'Onboarding',
        badgeClass: 'bg-[#F0F9FF] text-[#0369a1] border-[#bae6fd]',
      };
    case 'approved':
      return {
        label: 'Approved',
        badgeClass: 'bg-[#EEF4FF] text-[#2563eb] border-[#c7d2fe]',
      };
    case 'rejected':
      return {
        label: 'Not Eligible',
        badgeClass: 'bg-[#FEF2F2] text-[#b91c1c] border-[#fecaca]',
      };
    case 'pending':
    default:
      return {
        label: 'Pending',
        badgeClass: 'bg-[#FFFBEB] text-[#b45309] border-[#fde68a]',
      };
  }
}

function getParticipantStatusDisplay(status: ClientReferralPortalData['status']): {
  label: string;
  badgeClass: string;
} {
  switch (status) {
    case 'active':
      return {
        label: 'Pilot Live',
        badgeClass: 'bg-[#E8FAF1] text-[#0f7a5a] border-[#bbf7d0]',
      };
    case 'onboarding':
      return {
        label: 'Onboarding in Progress',
        badgeClass: 'bg-[#F0F9FF] text-[#0369a1] border-[#bae6fd]',
      };
    case 'completed':
      return {
        label: 'Pilot Completed',
        badgeClass: 'bg-[#F1F5F9] text-[#475569] border-[#cbd5e1]',
      };
    case 'rejected':
      return {
        label: 'Inactive',
        badgeClass: 'bg-[#FEF2F2] text-[#b91c1c] border-[#fecaca]',
      };
    case 'approved':
    default:
      return {
        label: 'Approved · Awaiting Go-Live',
        badgeClass: 'bg-[#EEF4FF] text-[#1d4ed8] border-[#bfdbfe]',
      };
  }
}

export const PilotReferralPortalPage: React.FC = () => {
  const [token, setToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('token')?.trim() || '';
  });
  const [manualTokenInput, setManualTokenInput] = useState('');
  const [portal, setPortal] = useState<ClientReferralPortalData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadPortal = async (targetToken: string) => {
    const clean = targetToken.trim();
    if (!clean) {
      setPortal(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchClientReferralPortal(clean);
      if (!res.found || !res.portal) {
        setPortal(null);
        setError(res.error || 'We could not find a Founding Pilot portal for that link.');
      } else {
        setPortal(res.portal);
      }
    } catch (err: any) {
      setPortal(null);
      setError(err?.message || 'Unable to load your referral dashboard right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    window.scrollTo(0, 0);
    const prevTitle = document.title;
    document.title = 'Founding Pilot Referral Portal | Appsian AI';
    if (token) {
      loadPortal(token);
    }
    return () => {
      document.title = prevTitle;
    };
  }, [token]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let extracted = manualTokenInput.trim();
    if (!extracted) return;
    try {
      if (extracted.includes('token=')) {
        const parsed = new URL(
          extracted.startsWith('http') ? extracted : `https://appsian.ai${extracted}`
        );
        const param = parsed.searchParams.get('token');
        if (param) extracted = param.trim();
      }
    } catch {
      // use trimmed string
    }
    if (typeof window !== 'undefined') {
      const nextUrl = `/founding-pilot/portal?token=${encodeURIComponent(extracted)}`;
      window.history.replaceState({}, '', nextUrl);
    }
    setToken(extracted);
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.appsian.co.uk';
  const personalReferralUrl = portal
    ? `${origin}/founding-pilot?ref=${encodeURIComponent(portal.referralCode)}`
    : '';

  const handleCopyReferralLink = async () => {
    if (!personalReferralUrl) return;
    try {
      await navigator.clipboard.writeText(personalReferralUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // fallback: select not required if clipboard denied
    }
  };

  const handleCopyCode = async () => {
    if (!portal?.referralCode) return;
    try {
      await navigator.clipboard.writeText(portal.referralCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore
    }
  };

  const shareText = portal
    ? `I'm testing Appsian AI's AI receptionist for trade businesses on their Founding Pilot. If you'd like to try it for 1 month (no setup fee or monthly management fee — you just cover actual AI and phone usage), apply through my referral link: ${personalReferralUrl}`
    : '';

  const mailtoShareHref = portal
    ? `mailto:?subject=${encodeURIComponent(
        'Try Appsian AI Receptionist — 1-Month Founding Pilot Referral'
      )}&body=${encodeURIComponent(shareText)}`
    : '#';

  const whatsappShareHref = portal
    ? `https://wa.me/?text=${encodeURIComponent(shareText)}`
    : '#';

  const participantBadge = portal ? getParticipantStatusDisplay(portal.status) : null;

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col relative overflow-x-clip font-sans">
      {/* Top Floating Navbar */}
      <header
        role="banner"
        aria-label="Referral Portal Navigation"
        className="fixed top-0 left-0 right-0 w-full z-50 pointer-events-none"
      >
        <div className="header-row">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="header-logo-group flex items-center gap-[9px] cursor-pointer select-none border-0 bg-transparent p-0 text-left group rounded-[8px]"
            aria-label="Appsian Home"
          >
            <div className="transition-transform duration-200 group-hover:scale-105">
              <AppsianMark size={24} fill="#0b1530" />
            </div>
            <span className="text-[18px] font-bold tracking-[-0.02em] text-[#0b1530] leading-none whitespace-nowrap shrink-0">
              Appsian
            </span>
          </button>

          <nav aria-label="Portal Navigation" className="header-nav">
            <a
              href="/founding-pilot"
              onClick={(e) => {
                e.preventDefault();
                navigate('/founding-pilot');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Founding Pilot Overview
            </a>
            <a
              href="/founding-pilot#pilot-referrals"
              onClick={(e) => {
                e.preventDefault();
                navigate('/founding-pilot#pilot-referrals');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Referral Program Rules
            </a>
          </nav>

          <div className="header-desktop-cta">
            <button
              type="button"
              onClick={() => navigate('/founding-pilot')}
              className="btn-premium btn-premium--dark h-[38px] px-[16px] rounded-[10px] text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Pilot Details</span>
              <ArrowRight className="btn-arrow w-[14px] h-[14px] text-white" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      {/* Top Curtain Banner */}
      <section
        className="relative z-10 w-full overflow-hidden rounded-b-[24px] sm:rounded-b-[28px] md:rounded-b-[40px] pt-[92px] sm:pt-[110px] pb-12 sm:pb-14 px-4 sm:px-6"
        style={{ backgroundColor: '#F5F6F8' }}
      >
        <HeroCurtainBackground flip />

        <div className="relative z-10 max-w-[1060px] mx-auto text-left">
          <SectionTag label="Founding Pilot · Referral Portal" icon="sparkles" className="mb-4" />
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-display font-semibold text-[clamp(28px,6vw,44px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530]">
                {portal ? `${portal.businessName}` : 'Your Pilot Referral Portal'}
              </h1>
              <p className="mt-2.5 text-[15px] sm:text-[16.5px] leading-[1.6] text-[#475569] max-w-[660px]">
                Share your personal referral link with other trade businesses. Every successful
                referral earns you one additional month (+30 days) of AI receptionist pilot access,
                with no referral limit.
              </p>
            </div>
            {portal && participantBadge && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[12.5px] font-semibold ${participantBadge.badgeClass}`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {participantBadge.label}
                </span>
                <button
                  type="button"
                  onClick={() => loadPortal(token)}
                  disabled={loading}
                  className="h-9 px-3 rounded-[10px] bg-white/80 border border-[rgba(11,21,48,0.1)] text-[12.5px] font-medium text-[#0b1530] hover:bg-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="Refresh referral progress"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="relative z-10 w-full max-w-[1060px] mx-auto px-4 sm:px-6 py-8 sm:py-12 flex-1">
        {loading && !portal ? (
          <div className="bg-white rounded-[24px] border border-[rgba(11,21,48,0.08)] p-10 text-center shadow-[0_12px_36px_-18px_rgba(11,21,48,0.08)]">
            <RefreshCw className="w-6 h-6 text-[#2563eb] animate-spin mx-auto mb-3" />
            <p className="text-[15px] font-medium text-[#0b1530]">
              Loading your Founding Pilot referral portal…
            </p>
          </div>
        ) : !portal ? (
          <div className="max-w-[560px] mx-auto bg-white rounded-[24px] border border-[rgba(11,21,48,0.08)] p-6 sm:p-9 shadow-[0_16px_44px_-22px_rgba(11,21,48,0.12)] text-left">
            <div className="w-11 h-11 rounded-[12px] bg-[#EEF4FF] text-[#2563eb] flex items-center justify-center mb-4">
              <KeyRound className="w-5 h-5" />
            </div>
            <h2 className="font-display font-semibold text-[22px] text-[#0b1530] tracking-[-0.02em]">
              Open Your Founding Pilot Referral Dashboard
            </h2>
            <p className="mt-2 text-[14.5px] leading-[1.6] text-[#475569]">
              Once your Founding Pilot application is approved, we send you a private portal link
              containing your personal referral code and progress tracker. Paste your portal link or
              access token below to view it.
            </p>

            {error && (
              <div className="mt-4 p-3.5 rounded-[12px] bg-[#FEF2F2] border border-[#FECACA] text-[13.5px] text-[#991B1B] flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleManualSubmit} className="mt-5 space-y-3">
              <label
                htmlFor="portal-token-input"
                className="block text-[13px] font-semibold text-[#0b1530]"
              >
                Portal Link or Access Token
              </label>
              <input
                id="portal-token-input"
                type="text"
                value={manualTokenInput}
                onChange={(e) => setManualTokenInput(e.target.value)}
                placeholder="Paste your ?token=pt_... link or pt_... token"
                className="w-full h-[44px] px-3.5 rounded-[12px] bg-[#F8FAFC] border border-[#CBD5E1] text-[14px] text-[#0b1530] placeholder-[#94a3b8] focus:outline-none focus:border-[#2563eb]"
              />
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="submit"
                  className="btn-premium btn-premium--blue h-[44px] px-5 rounded-[12px] text-[14px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>View Referral Progress</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/founding-pilot')}
                  className="h-[44px] px-5 rounded-[12px] bg-white border border-[rgba(11,21,48,0.12)] text-[14px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
                >
                  Apply for Founding Pilot
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="space-y-6">
            {portal.isReferredParticipant && (
              <div className="rounded-[18px] bg-[#E8FAF1] border border-[#A7F3D0] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left">
                <div className="flex items-start sm:items-center gap-2.5 text-[13.5px] text-[#065F46]">
                  <Gift className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0 text-[#0f7a5a]" />
                  <span>
                    <strong>1-Month Referred Founding Pilot:</strong> Your account includes 1 month
                    of Founding Pilot access (€0 initial setup &amp; €0 monthly management fee;
                    actual AI and phone usage remains payable).
                  </span>
                </div>
              </div>
            )}

            {/* 1. YOUR REFERRAL LINK CARD */}
            <section className="bg-white rounded-[24px] border border-[rgba(11,21,48,0.08)] p-5 sm:p-8 shadow-[0_12px_36px_-18px_rgba(11,21,48,0.08)] text-left">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#EEF1F7]">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#2563eb]">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Your Referral Link</span>
                  </div>
                  <h2 className="mt-1 font-display font-semibold text-[21px] sm:text-[24px] tracking-[-0.02em] text-[#0b1530]">
                    Share &amp; Earn +1 Month per Successful Referral
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[12.5px] font-medium text-[#64748b]">Personal code:</span>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#EEF4FF] border border-[#BFDBFE] text-[#1d4ed8] font-mono text-[13.5px] font-bold cursor-pointer hover:bg-[#E0ECFF] transition-colors"
                    title="Copy referral code"
                  >
                    <span>{portal.referralCode}</span>
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {!portal.referralCodeActive && (
                <div className="mt-4 p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 text-[13.5px] text-amber-900 flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    Your referral code is currently paused by the Appsian team, so new
                    applications using this link will not be credited until re-enabled.
                  </span>
                </div>
              )}

              <div className="mt-5 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
                <div className="flex-1 min-w-0 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[14px] px-4 py-3.5 flex items-center justify-between gap-3">
                  <code className="text-[13.5px] sm:text-[14.5px] font-mono text-[#0b1530] truncate">
                    {personalReferralUrl}
                  </code>
                </div>

                <button
                  type="button"
                  onClick={handleCopyReferralLink}
                  className="btn-premium btn-premium--blue h-[48px] px-6 rounded-[14px] text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 shadow-[0_14px_30px_-14px_rgba(37,99,235,0.5)]"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-[#6eedc2]" strokeWidth={2.5} />
                      <span>LINK COPIED!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>COPY MY REFERRAL LINK</span>
                    </>
                  )}
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#EEF1F7]">
                <p className="text-[13px] text-[#5B5F68] leading-relaxed">
                  1 Successful Referral = 1 Extra Month (+30 days) of Pilot Access. No limit.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={mailtoShareHref}
                    className="h-9 px-3.5 rounded-[10px] bg-white border border-[rgba(11,21,48,0.12)] text-[12.5px] font-medium text-[#0b1530] hover:bg-slate-50 inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5 text-[#2563eb]" />
                    <span>Share via Email</span>
                  </a>
                  <a
                    href={whatsappShareHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-[10px] bg-[#E8FAF1] border border-[#bbf7d0] text-[12.5px] font-semibold text-[#0f7a5a] hover:bg-[#d1fae5] inline-flex items-center gap-1.5"
                  >
                    <MessageSquareShare className="w-3.5 h-3.5" />
                    <span>Share via WhatsApp</span>
                  </a>
                </div>
              </div>
            </section>

            {/* 2. YOUR REFERRAL PROGRESS */}
            <section className="text-left">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 px-1">
                <h2 className="font-display font-semibold text-[19px] sm:text-[21px] text-[#0b1530]">
                  Your Referral Progress
                </h2>
                <span className="text-[12.5px] text-[#64748b] font-medium">
                  Base 30 days + earned extensions stack automatically
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
                <div className="bg-white rounded-[20px] border border-[rgba(11,21,48,0.08)] p-5 shadow-[0_8px_28px_-18px_rgba(11,21,48,0.08)]">
                  <div className="flex items-center justify-between text-[#64748b] mb-3">
                    <span className="text-[12.5px] font-medium">Successful referrals</span>
                    <Users className="w-4 h-4 text-[#2563eb]" />
                  </div>
                  <p className="font-display font-semibold text-[30px] leading-none text-[#0b1530] tabular-nums">
                    {portal.successfulReferralsCount}
                  </p>
                  <p className="mt-2 text-[12px] text-[#64748b]">
                    Confirmed live &amp; active
                  </p>
                </div>

                <div className="bg-white rounded-[20px] border border-[rgba(11,21,48,0.08)] p-5 shadow-[0_8px_28px_-18px_rgba(11,21,48,0.08)]">
                  <div className="flex items-center justify-between text-[#64748b] mb-3">
                    <span className="text-[12.5px] font-medium">Additional months earned</span>
                    <Sparkles className="w-4 h-4 text-[#0f7a5a]" />
                  </div>
                  <p className="font-display font-semibold text-[30px] leading-none text-[#0f7a5a] tabular-nums">
                    +{portal.additionalMonthsEarned}{' '}
                    <span className="text-[16px] font-medium">
                      {portal.additionalMonthsEarned === 1 ? 'month' : 'months'}
                    </span>
                  </p>
                  <p className="mt-2 text-[12px] text-[#64748b]">
                    +{portal.earnedExtensionDays} extension days added
                  </p>
                </div>

                <div className="bg-white rounded-[20px] border border-[rgba(11,21,48,0.08)] p-5 shadow-[0_8px_28px_-18px_rgba(11,21,48,0.08)]">
                  <div className="flex items-center justify-between text-[#64748b] mb-3">
                    <span className="text-[12.5px] font-medium">Current pilot duration</span>
                    <Clock className="w-4 h-4 text-[#2563eb]" />
                  </div>
                  <p className="font-display font-semibold text-[30px] leading-none text-[#0b1530] tabular-nums">
                    {portal.currentPilotDurationDays}{' '}
                    <span className="text-[16px] font-medium text-[#475569]">days</span>
                  </p>
                  <p className="mt-2 text-[12px] text-[#64748b]">
                    30d base + {portal.earnedExtensionDays}d earned
                  </p>
                </div>

                <div className="bg-white rounded-[20px] border border-[rgba(11,21,48,0.08)] p-5 shadow-[0_8px_28px_-18px_rgba(11,21,48,0.08)]">
                  <div className="flex items-center justify-between text-[#64748b] mb-3">
                    <span className="text-[12.5px] font-medium">Current pilot end date</span>
                    <Calendar className="w-4 h-4 text-[#2563eb]" />
                  </div>
                  {portal.pilotEndDate ? (
                    <>
                      <p className="font-display font-semibold text-[22px] sm:text-[24px] leading-tight text-[#0b1530] tabular-nums">
                        {formatDisplayDate(portal.pilotEndDate)}
                      </p>
                      <p className="mt-2 text-[12px] text-[#64748b]">
                        Started {formatDisplayDate(portal.pilotStartDate)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-display font-semibold text-[16px] leading-snug text-[#0b1530]">
                        Starts at go-live
                      </p>
                      <p className="mt-1.5 text-[12px] text-[#64748b]">
                        {portal.currentPilotDurationDays} days total once approved &amp; live
                      </p>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* 3. REFERRAL HISTORY TABLE */}
            <section className="bg-white rounded-[24px] border border-[rgba(11,21,48,0.08)] overflow-hidden shadow-[0_12px_36px_-18px_rgba(11,21,48,0.08)] text-left">
              <div className="px-5 sm:px-7 py-5 border-b border-[#EEF1F7] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-semibold text-[19px] sm:text-[21px] text-[#0b1530]">
                    Referral History
                  </h2>
                  <p className="text-[13px] text-[#64748b] mt-0.5">
                    Businesses that applied using your referral link and their current reward status.
                  </p>
                </div>
                <span className="text-[12.5px] font-medium text-[#475569] tabular-nums">
                  {portal.referrals.length}{' '}
                  {portal.referrals.length === 1 ? 'referred business' : 'referred businesses'}
                </span>
              </div>

              {portal.referrals.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <div className="w-12 h-12 rounded-full bg-[#EEF4FF] text-[#2563eb] flex items-center justify-center mx-auto mb-3">
                    <Users className="w-5 h-5" />
                  </div>
                  <h3 className="text-[16px] font-semibold text-[#0b1530]">No referrals yet</h3>
                  <p className="mt-1.5 text-[13.5px] text-[#64748b] max-w-[420px] mx-auto">
                    Copy your referral link above and share it with another trade business. As soon as
                    they apply through it, they&apos;ll appear here.
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#EEF1F7]">
                          <th className="py-3.5 px-7 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#64748b]">
                            Business referred
                          </th>
                          <th className="py-3.5 px-6 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#64748b]">
                            Status
                          </th>
                          <th className="py-3.5 px-7 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[#64748b] text-right">
                            Reward
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EEF1F7]">
                        {portal.referrals.map((refItem) => {
                          const st = getReferralStatusDisplay(refItem.status);
                          return (
                            <tr key={refItem.id} className="hover:bg-[#FAFBFC] transition-colors">
                              <td className="py-4 px-7">
                                <p className="text-[14.5px] font-semibold text-[#0b1530]">
                                  {refItem.businessReferred}
                                </p>
                                <p className="text-[12px] text-[#64748b] mt-0.5">
                                  Applied {formatDisplayDate(refItem.applicationDate)}
                                  {refItem.successfulReferralDate
                                    ? ` · Confirmed ${formatDisplayDate(refItem.successfulReferralDate)}`
                                    : ''}
                                </p>
                              </td>
                              <td className="py-4 px-6">
                                <span
                                  className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[12px] font-semibold ${st.badgeClass}`}
                                >
                                  {st.label}
                                </span>
                              </td>
                              <td className="py-4 px-7 text-right">
                                <span
                                  className={`text-[13.5px] font-semibold ${
                                    refItem.status === 'successful'
                                      ? 'text-[#0f7a5a]'
                                      : refItem.status === 'rejected'
                                      ? 'text-[#64748b]'
                                      : 'text-[#475569]'
                                  }`}
                                >
                                  {refItem.rewardLabel}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="sm:hidden divide-y divide-[#EEF1F7]">
                    {portal.referrals.map((refItem) => {
                      const st = getReferralStatusDisplay(refItem.status);
                      return (
                        <div key={refItem.id} className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[14.5px] font-semibold text-[#0b1530]">
                              {refItem.businessReferred}
                            </p>
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold shrink-0 ${st.badgeClass}`}
                            >
                              {st.label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[12.5px] text-[#64748b]">
                            <span>Applied {formatDisplayDate(refItem.applicationDate)}</span>
                            <span
                              className={`font-semibold ${
                                refItem.status === 'successful' ? 'text-[#0f7a5a]' : 'text-[#475569]'
                              }`}
                            >
                              {refItem.rewardLabel}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};
