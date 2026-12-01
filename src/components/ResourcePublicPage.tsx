import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { AppsianIcon } from './AppsianLogo';
import { MarkdownContent } from './MarkdownContent';
import { navigate } from '../lib/navigate';

interface PublicResourceData {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  body: string;
  category: string;
  thumbnailUrl: string;
  deliveryType: 'file' | 'external' | 'none';
  fileCount: number;
  ctaButtonText: string;
  successTitle: string;
  successMessage: string;
  downloadButtonText: string;
  requireName: boolean;
  requireCompany: boolean;
  requirePhone: boolean;
  dataRetentionNote: string;
  secondaryCtaLabel: string;
  secondaryCtaUrl: string;
  noindex: boolean;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
}

interface SignedDownloadItem {
  fileName: string;
  fileSize: number;
  downloadUrl: string;
  expiresAt: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
    };
  }
}

function getOrCreateVisitorId(): string {
  const key = 'appsian_anon_vid';
  try {
    const existing = window.localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `v_${crypto.randomUUID().replace(/-/g, '')}`
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  } catch {
    return `v_${Date.now().toString(36)}_fallback`;
  }
}

function captureAttribution(slug: string) {
  const storageKey = `appsian_utm_${slug}`;
  const params = new URLSearchParams(window.location.search);
  const fromUrl = {
    utmSource: params.get('utm_source')?.trim() || '',
    utmMedium: params.get('utm_medium')?.trim() || '',
    utmCampaign: params.get('utm_campaign')?.trim() || '',
    utmContent: params.get('utm_content')?.trim() || '',
    referrer: document.referrer || '',
  };

  try {
    const savedRaw = window.sessionStorage.getItem(storageKey);
    const saved = savedRaw ? JSON.parse(savedRaw) : {};
    const merged = {
      utmSource: fromUrl.utmSource || saved.utmSource || '',
      utmMedium: fromUrl.utmMedium || saved.utmMedium || '',
      utmCampaign: fromUrl.utmCampaign || saved.utmCampaign || '',
      utmContent: fromUrl.utmContent || saved.utmContent || '',
      referrer: fromUrl.referrer || saved.referrer || '',
    };
    window.sessionStorage.setItem(storageKey, JSON.stringify(merged));
    return merged;
  } catch {
    return fromUrl;
  }
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ResourcePublicPage: React.FC<{ slug: string }> = ({ slug }) => {
  const [loading, setLoading] = useState(true);
  const [statusState, setStatusState] = useState<'ready' | 'not-found' | 'expired'>('ready');
  const [resource, setResource] = useState<PublicResourceData | null>(null);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('');

  // Form state
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [hp, setHp] = useState(''); // Honeypot
  const [agreedPrivacy, setAgreedPrivacy] = useState(false);
  const [consentMarketing, setConsentMarketing] = useState(false); // Always unticked by default
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetId = useRef<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Delivery result state
  const [delivered, setDelivered] = useState<{
    isRepeatRequest: boolean;
    deliveryType: 'file' | 'external' | 'none';
    successTitle: string;
    successMessage: string;
    downloadButtonText: string;
    downloads: SignedDownloadItem[];
    externalUrl: string;
    redirectUrl: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setStatusState('ready');
    setResource(null);
    setDelivered(null);
    setSubmitError(null);

    async function loadResource() {
      try {
        const res = await fetch(`/api/public/resources/${encodeURIComponent(slug)}`);
        if (!active) return;

        if (res.status === 410) {
          setStatusState('expired');
          setLoading(false);
          return;
        }
        if (res.status === 404 || !res.ok) {
          setStatusState('not-found');
          setLoading(false);
          return;
        }

        const raw = await res.text();
        let data: any = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          setStatusState('not-found');
          setLoading(false);
          return;
        }
        if (!active) return;

        if (data.redirectTo) {
          const search = window.location.search || '';
          navigate(`/resources/${data.redirectTo}${search}`);
          return;
        }

        const loaded = data.resource as PublicResourceData;
        setResource(loaded);
        setTurnstileSiteKey(data.turnstileSiteKey || '');
        setLoading(false);

        document.title = `${loaded.title} | Appsian`;

        // Log anonymous 24h-deduplicated view (bot-filtered on server)
        const attr = captureAttribution(loaded.slug);
        const visitorId = getOrCreateVisitorId();
        fetch(`/api/resources/${encodeURIComponent(loaded.slug)}/view`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            visitorId,
            ...attr,
          }),
        }).catch(() => {});
      } catch {
        if (active) {
          setStatusState('not-found');
          setLoading(false);
        }
      }
    }

    loadResource();
    return () => {
      active = false;
    };
  }, [slug]);

  // Mount Cloudflare Turnstile only when site key is configured
  useEffect(() => {
    if (!turnstileSiteKey || !turnstileRef.current || delivered) return;
    let mounted = true;

    const renderWidget = () => {
      if (!mounted || !turnstileRef.current || !window.turnstile) return;
      turnstileRef.current.innerHTML = '';
      turnstileWidgetId.current = window.turnstile.render(turnstileRef.current, {
        sitekey: turnstileSiteKey,
        callback: (token: string) => setTurnstileToken(token),
        'expired-callback': () => setTurnstileToken(''),
        'error-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      renderWidget();
      return () => {
        mounted = false;
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[data-turnstile-script="true"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.turnstileScript = 'true';
      script.onload = renderWidget;
      document.head.appendChild(script);
    } else {
      existingScript.addEventListener('load', renderWidget);
    }

    return () => {
      mounted = false;
    };
  }, [turnstileSiteKey, delivered]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resource) return;
    setSubmitError(null);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setSubmitError('Please enter a valid email address.');
      return;
    }
    if (resource.requireName && !name.trim()) {
      setSubmitError('Please enter your name.');
      return;
    }
    if (resource.requireCompany && !company.trim()) {
      setSubmitError('Please enter your company name.');
      return;
    }
    if (resource.requirePhone && !phone.trim()) {
      setSubmitError('Please enter your phone number.');
      return;
    }
    if (!agreedPrivacy) {
      setSubmitError('Please agree to the Privacy Policy before continuing.');
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      setSubmitError('Please complete the security verification check.');
      return;
    }

    setSubmitting(true);
    try {
      const attr = captureAttribution(resource.slug);
      const res = await fetch(`/api/resources/${encodeURIComponent(resource.slug)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim(),
          company: company.trim(),
          phone: phone.trim(),
          hp,
          agreedPrivacy,
          consentMarketing,
          turnstileToken,
          ...attr,
        }),
      });

      const raw = await res.text();
      let data: any = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        setSubmitError(`Unexpected server response (HTTP ${res.status}). Please try again.`);
        return;
      }
      if (!res.ok || !data.ok) {
        if (turnstileWidgetId.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetId.current);
          setTurnstileToken('');
        }
        setSubmitError(data.error || 'Could not submit your request. Please try again.');
        return;
      }

      const result = {
        isRepeatRequest: Boolean(data.isRepeatRequest),
        deliveryType: data.deliveryType || resource.deliveryType,
        successTitle: String(data.successTitle || resource.successTitle || ''),
        successMessage: String(data.successMessage || resource.successMessage || ''),
        downloadButtonText: String(
          data.downloadButtonText || resource.downloadButtonText || ''
        ),
        downloads: Array.isArray(data.downloads) ? (data.downloads as SignedDownloadItem[]) : [],
        externalUrl: String(data.externalUrl || ''),
        redirectUrl: String(data.redirectUrl || ''),
      };

      setDelivered(result);

      if (result.redirectUrl) {
        setTimeout(() => {
          if (result.redirectUrl.startsWith('/')) {
            navigate(result.redirectUrl);
          } else {
            window.location.assign(result.redirectUrl);
          }
        }, 2500);
      }
    } catch {
      setSubmitError('Network error while unlocking resource. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderSecondaryCta = (secondaryLabel: string, secondaryUrl: string) => {
    if (!secondaryLabel || !secondaryUrl) return null;
    const isInternal = secondaryUrl.startsWith('/');

    const qMarkIdx = secondaryLabel.indexOf('?');
    const hasSplitPrompt = qMarkIdx > 6 && qMarkIdx < secondaryLabel.length - 4;
    const leadPrompt = hasSplitPrompt ? secondaryLabel.slice(0, qMarkIdx + 1).trim() : '';
    const actionText = hasSplitPrompt
      ? secondaryLabel.slice(qMarkIdx + 1).trim()
      : secondaryLabel.trim();

    const innerContent = (
      <>
        <div className="min-w-0 flex-1 text-left">
          {leadPrompt && (
            <p className="text-[12px] font-medium text-[#5B5F68] leading-snug mb-0.5">
              {leadPrompt}
            </p>
          )}
          <p className="text-[13.5px] font-semibold text-[#111827] group-hover:text-[#2341D8] leading-snug break-words transition-colors">
            {actionText}
          </p>
        </div>
        <span className="w-8 h-8 rounded-[9px] bg-white border border-black/[0.08] shadow-[0_1px_2px_rgba(15,23,42,0.05)] flex items-center justify-center shrink-0 text-[#3555F0] group-hover:border-[#3555F0]/35 group-hover:bg-[#3555F0] group-hover:text-white transition-all">
          {isInternal ? (
            <ArrowUpRight
              size={15}
              className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          ) : (
            <ExternalLink
              size={14}
              className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          )}
        </span>
      </>
    );

    const cardClass =
      'group w-full min-h-[52px] px-4 py-3 rounded-[14px] bg-[#F7F9FC] hover:bg-[#EEF3FF] border border-black/[0.08] hover:border-[#3555F0]/30 flex items-center justify-between gap-3 transition-all';

    return (
      <div className="pt-4 border-t border-black/[0.06]">
        {isInternal ? (
          <button
            type="button"
            onClick={() => navigate(secondaryUrl)}
            className={`${cardClass} cursor-pointer`}
          >
            {innerContent}
          </button>
        ) : (
          <a
            href={secondaryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cardClass}
          >
            {innerContent}
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] font-['Inter',sans-serif] flex flex-col">
      {/* Header */}
      <header className="w-full border-b border-black/[0.06] bg-white/95 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-[1080px] mx-auto px-5 h-[64px] flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 cursor-pointer hover:opacity-80 transition-opacity"
          >
            <AppsianIcon size={24} />
            <span className="text-[16px] font-semibold tracking-tight text-[#111827]">
              Appsian
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/booking')}
            className="h-[38px] px-4 rounded-[11px] bg-[#0A0A0A] text-white text-[13px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
          >
            Book a Free Demo
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1080px] w-full mx-auto px-5 py-10 sm:py-16">
        {loading ? (
          <div className="bg-white rounded-[26px] p-12 border border-black/[0.06] text-center text-[14.5px] text-[#5B5F68]">
            Loading resource…
          </div>
        ) : statusState === 'expired' ? (
          <div className="max-w-[540px] mx-auto bg-white rounded-[26px] p-9 border border-black/[0.06] text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
              <Clock size={22} />
            </div>
            <h1 className="text-[24px] font-semibold text-[#111827]">
              This resource is no longer available
            </h1>
            <p className="text-[14.5px] text-[#5B5F68] leading-relaxed">
              This guide or download offer has expired. Visit the Appsian homepage to see how we
              help UK trades recover missed calls.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-2 h-[42px] px-5 rounded-[12px] bg-[#0A0A0A] text-white text-[13.5px] font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Go to Appsian Home</span>
            </button>
          </div>
        ) : statusState === 'not-found' || !resource ? (
          <div className="max-w-[540px] mx-auto bg-white rounded-[26px] p-9 border border-black/[0.06] text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#EEF4FF] text-[#3555F0] flex items-center justify-center mx-auto">
              <FileText size={22} />
            </div>
            <h1 className="text-[24px] font-semibold text-[#111827]">Resource not found</h1>
            <p className="text-[14.5px] text-[#5B5F68] leading-relaxed">
              We couldn&apos;t find the resource you were looking for. It may have been moved or
              taken offline.
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-2 h-[42px] px-5 rounded-[12px] bg-[#0A0A0A] text-white text-[13.5px] font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Back to Appsian Home</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* LEFT: Resource Value Proposition & Preview */}
            <div className="lg:col-span-7 space-y-6">
              {resource.category && (
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#EEF4FF] text-[#3555F0] text-[12px] font-semibold tracking-wide uppercase">
                  {resource.category}
                </span>
              )}

              <h1 className="text-[32px] sm:text-[42px] font-semibold tracking-tight text-[#111827] leading-[1.12]">
                {resource.title}
              </h1>

              {resource.shortDescription && (
                <p className="text-[17px] text-[#4B5563] leading-relaxed">
                  {resource.shortDescription}
                </p>
              )}

              {resource.thumbnailUrl && (
                <div className="rounded-[22px] overflow-hidden border border-black/[0.07] bg-white shadow-[0_8px_24px_rgba(15,23,42,0.05)]">
                  <img
                    src={resource.thumbnailUrl}
                    alt={resource.title}
                    className="w-full max-h-[380px] object-cover"
                  />
                </div>
              )}

              {resource.body && (
                <div className="bg-white rounded-[24px] p-6 sm:p-8 border border-black/[0.06] shadow-[0_4px_18px_rgba(15,23,42,0.03)]">
                  {resource.body.trimStart().startsWith('#') ? (
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#6B7280] mb-4 pb-3 border-b border-black/[0.05]">
                      What&apos;s inside
                    </p>
                  ) : (
                    <h2 className="text-[17px] font-semibold text-[#111827] mb-3.5">
                      What&apos;s inside
                    </h2>
                  )}
                  <MarkdownContent content={resource.body} />
                </div>
              )}
            </div>

            {/* RIGHT: Gated Form / Signed Download Unlock Card */}
            <div className="lg:col-span-5 lg:sticky lg:top-24">
              <div className="bg-white rounded-[26px] p-6 sm:p-8 border border-black/[0.07] shadow-[0_14px_40px_rgba(15,23,42,0.06)] space-y-5">
                {delivered ? (
                  <div className="space-y-5">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-full bg-[#E8FAF1] text-[#0F9D6B] flex items-center justify-center shrink-0">
                        <CheckCircle2 size={20} />
                      </div>
                      <div>
                        <h2 className="text-[20px] font-semibold text-[#111827]">
                          {delivered.successTitle.trim() ||
                            (delivered.isRepeatRequest
                              ? 'Your Fresh Download Is Ready!'
                              : 'Your Download Is Ready!')}
                        </h2>
                        <p className="mt-1.5 text-[14px] text-[#4B5563] whitespace-pre-line leading-relaxed">
                          {delivered.successMessage.trim() ||
                            (delivered.deliveryType === 'file'
                              ? `Thanks for requesting ${resource.title}.\n\nYour resource is ready. Click below to download your ${
                                  delivered.downloads.length > 1 ? 'files' : 'file'
                                }.`
                              : delivered.deliveryType === 'external'
                              ? `Thanks for requesting ${resource.title}.\n\nClick below to open your resource.`
                              : 'Thank you — your request has been received.')}
                        </p>
                      </div>
                    </div>

                    {delivered.deliveryType === 'file' && (
                      <div className="space-y-2.5">
                        {delivered.downloads.length === 0 ? (
                          <div className="p-3.5 rounded-[12px] bg-amber-50 border border-amber-200 text-[13px] text-amber-800">
                            No downloadable files are currently attached to this resource.
                          </div>
                        ) : (
                          <>
                            {delivered.downloads.map((d, idx) => {
                              const buttonLabel = delivered.downloadButtonText.trim()
                                ? delivered.downloads.length > 1
                                  ? `${delivered.downloadButtonText.trim()} (${idx + 1})`
                                  : delivered.downloadButtonText.trim()
                                : 'Download';
                              return (
                                <a
                                  key={`${d.fileName}-${idx}`}
                                  href={d.downloadUrl}
                                  download
                                  className="flex items-center justify-between gap-3 p-3.5 rounded-[14px] bg-[#0A0A0A] text-white hover:opacity-90 transition-opacity"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <Download size={18} className="text-[#6EEDC2] shrink-0" />
                                    <div className="min-w-0">
                                      <p className="text-[14px] font-medium truncate">
                                        {delivered.downloads.length === 1 &&
                                        delivered.downloadButtonText.trim()
                                          ? delivered.downloadButtonText.trim()
                                          : d.fileName}
                                      </p>
                                      <p className="text-[11.5px] text-white/70 truncate">
                                        {delivered.downloads.length === 1 &&
                                        delivered.downloadButtonText.trim()
                                          ? `${d.fileName}${d.fileSize > 0 ? ` · ${formatBytes(d.fileSize)}` : ''} · Expires in 10 min`
                                          : `${d.fileSize > 0 ? `${formatBytes(d.fileSize)} · ` : ''}Expires in 10 min`}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="text-[12.5px] font-semibold text-[#6EEDC2] shrink-0">
                                    {delivered.downloads.length === 1 &&
                                    delivered.downloadButtonText.trim()
                                      ? 'Download'
                                      : buttonLabel}
                                  </span>
                                </a>
                              );
                            })}
                            <p className="text-[12px] text-[#6B7280] leading-relaxed">
                              Direct download links remain valid for 10 minutes. If your link expires,{' '}
                              <button
                                type="button"
                                onClick={() => setDelivered(null)}
                                className="text-[#3555F0] underline font-medium cursor-pointer"
                              >
                                submit the form again
                              </button>{' '}
                              for a fresh link.
                            </p>
                          </>
                        )}
                      </div>
                    )}

                    {delivered.deliveryType === 'external' && delivered.externalUrl && (
                      <a
                        href={delivered.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full h-[46px] px-5 rounded-[13px] bg-[#0A0A0A] text-white text-[14px] font-medium flex items-center justify-center gap-2 hover:opacity-90 transition-opacity"
                      >
                        <span>
                          {delivered.downloadButtonText.trim() || 'Open Resource'}
                        </span>
                        <ExternalLink size={15} className="text-[#6EEDC2]" />
                      </a>
                    )}

                    {delivered.redirectUrl && (
                      <p className="text-[12.5px] text-[#5B5F68]">
                        Redirecting you shortly…{' '}
                        <a
                          href={delivered.redirectUrl}
                          className="text-[#3555F0] underline font-medium"
                        >
                          Continue now
                        </a>
                      </p>
                    )}

                    {renderSecondaryCta(resource.secondaryCtaLabel, resource.secondaryCtaUrl)}
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    <div>
                      <div className="flex items-center gap-2 text-[12px] font-medium text-[#0F9D6B] mb-1">
                        <Lock size={13} />
                        <span>
                          {resource.deliveryType === 'file'
                            ? 'Instant private download'
                            : 'Free instant access'}
                        </span>
                      </div>
                      <h2 className="text-[20px] font-semibold text-[#111827]">
                        Get instant access
                      </h2>
                      <p className="mt-1 text-[13.5px] text-[#5B5F68]">
                        Enter your details below to unlock{' '}
                        {resource.fileCount > 1
                          ? `all ${resource.fileCount} files.`
                          : 'this resource.'}
                      </p>
                    </div>

                    {submitError && (
                      <div className="p-3 rounded-[12px] bg-red-50 border border-red-200 text-[13px] text-red-700">
                        {submitError}
                      </div>
                    )}

                    {/* Honeypot field hidden from human users */}
                    <div className="sr-only" aria-hidden="true">
                      <label htmlFor="resource_hp_field">Leave blank</label>
                      <input
                        id="resource_hp_field"
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={hp}
                        onChange={(e) => setHp(e.target.value)}
                      />
                    </div>

                    {resource.requireName && (
                      <div>
                        <label className="block text-[13px] font-medium text-[#374151] mb-1">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Tom Evans"
                          maxLength={160}
                          className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/12 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[13px] font-medium text-[#374151] mb-1">
                        Work Email *
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="tom@evansroofing.co.uk"
                        maxLength={254}
                        className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/12 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                      />
                    </div>

                    {resource.requireCompany && (
                      <div>
                        <label className="block text-[13px] font-medium text-[#374151] mb-1">
                          Company Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={company}
                          onChange={(e) => setCompany(e.target.value)}
                          placeholder="Evans Roofing Ltd"
                          maxLength={160}
                          className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/12 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                        />
                      </div>
                    )}

                    {resource.requirePhone && (
                      <div>
                        <label className="block text-[13px] font-medium text-[#374151] mb-1">
                          Phone Number *
                        </label>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="07700 900123"
                          maxLength={60}
                          className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/12 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                        />
                      </div>
                    )}

                    {/* UK GDPR Required Privacy Notice Agreement */}
                    <div className="space-y-2.5 pt-1">
                      <label className="flex items-start gap-2.5 cursor-pointer text-[12.5px] text-[#374151] leading-snug">
                        <input
                          type="checkbox"
                          checked={agreedPrivacy}
                          onChange={(e) => setAgreedPrivacy(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-[#3555F0] shrink-0"
                        />
                        <span>
                          I agree to the{' '}
                          <a
                            href="/privacy"
                            onClick={(e) => {
                              e.preventDefault();
                              navigate('/privacy');
                            }}
                            className="text-[#3555F0] underline font-medium"
                          >
                            Privacy Policy
                          </a>{' '}
                          to unlock and download this resource. *
                        </span>
                      </label>

                      {/* PECR Optional Separate Marketing Opt-In (unticked by default) */}
                      <label className="flex items-start gap-2.5 cursor-pointer text-[12.5px] text-[#4B5563] leading-snug">
                        <input
                          type="checkbox"
                          checked={consentMarketing}
                          onChange={(e) => setConsentMarketing(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-[#3555F0] shrink-0"
                        />
                        <span>Send me occasional tips and updates from Appsian</span>
                      </label>
                    </div>

                    {resource.dataRetentionNote && (
                      <p className="text-[11.5px] text-[#6B7280] leading-relaxed bg-[#F9FAFB] p-2.5 rounded-[10px] border border-black/[0.05]">
                        {resource.dataRetentionNote}
                      </p>
                    )}

                    {turnstileSiteKey && <div ref={turnstileRef} className="pt-1" />}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-[46px] rounded-[13px] bg-[#0A0A0A] text-white text-[14px] font-medium hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                    >
                      <ShieldCheck size={16} className="text-[#6EEDC2]" />
                      <span>
                        {submitting ? 'Unlocking…' : resource.ctaButtonText || 'Get Free Resource'}
                      </span>
                    </button>

                    {renderSecondaryCta(resource.secondaryCtaLabel, resource.secondaryCtaUrl)}
                  </form>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
