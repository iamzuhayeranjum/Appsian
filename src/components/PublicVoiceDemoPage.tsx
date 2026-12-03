import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  Loader2,
  Mic,
  Phone,
  PhoneOff,
  RotateCcw,
} from 'lucide-react';
import { HeroCurtainBackground } from './HeroCurtainBackground';
import { AppsianMark } from './AppsianLogo';
import { SectionTag } from './SectionTag';
import { initGlitterTiles } from '../lib/glitterTiles';
import { auth, checkIsAdminUser } from '../lib/firebase';
import { createVoiceDemoProviderAdapter } from '../lib/voiceDemo/providerRegistry';
import type { VoiceDemoProviderAdapter } from '../lib/voiceDemo/types';
import {
  fetchAdminPreviewDemoBySlug,
  fetchPublicDemoBySlug,
  trackPublicDemoEvent,
  type PublicVoiceDemoPayload,
  type VoiceDemoUiState,
} from '../lib/voiceDemos';
import { navigate } from '../lib/navigate';

interface PublicVoiceDemoPageProps {
  slug: string;
}

function sanitizeClientHttpUrl(rawUrl: string): string {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function formatCallDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const PublicVoiceDemoPage: React.FC<PublicVoiceDemoPageProps> = ({ slug }) => {
  const prefersReducedMotion = useReducedMotion();
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState<PublicVoiceDemoPayload | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<
    'not_found' | 'unpublished' | 'revoked' | 'expired' | null
  >(null);
  const [unavailableMessage, setUnavailableMessage] = useState<string>('');
  const [isAdminPreview, setIsAdminPreview] = useState(false);

  const [callState, setCallState] = useState<VoiceDemoUiState>('ready');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [volumeLevel, setVolumeLevel] = useState<number>(0);
  const [assistantSpeaking, setAssistantSpeaking] = useState<boolean>(false);
  const [callSeconds, setCallSeconds] = useState<number>(0);

  const adapterRef = useRef<VoiceDemoProviderAdapter | null>(null);
  const viewTrackedSlugRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const isPreviewRequested = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('preview') === '1';
  }, [slug]);

  useEffect(() => {
    initGlitterTiles();
  }, [loading, callState, demo]);

  // Dispose active call & adapter cleanly on unmount or slug switch
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (adapterRef.current) {
        adapterRef.current.dispose();
        adapterRef.current = null;
      }
    };
  }, [slug]);

  // Call duration timer while call is live
  useEffect(() => {
    if (callState === 'live') {
      setCallSeconds(0);
      timerRef.current = window.setInterval(() => {
        setCallSeconds((prev) => prev + 1);
      }, 1000);
      return () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
      };
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    return undefined;
  }, [callState]);

  // Load demo config (supports public published view and authenticated admin ?preview=1)
  useEffect(() => {
    let active = true;
    setLoading(true);
    setDemo(null);
    setUnavailableReason(null);
    setUnavailableMessage('');
    setIsAdminPreview(false);
    setCallState('ready');
    setErrorMessage('');
    setVolumeLevel(0);
    setAssistantSpeaking(false);

    const load = async () => {
      const cleanSlug = slug.trim().toLowerCase();
      if (!cleanSlug) {
        if (!active) return;
        setUnavailableReason('not_found');
        setUnavailableMessage('This demo link could not be found.');
        setLoading(false);
        return;
      }

      if (isPreviewRequested) {
        // Wait briefly for Firebase Auth state if user came from /admin
        const previewDemo = await new Promise<PublicVoiceDemoPayload | null>((resolve) => {
          let resolved = false;
          const unsub = onAuthStateChanged(auth, async (user) => {
            if (resolved) return;
            resolved = true;
            unsub();
            if (!user) {
              resolve(null);
              return;
            }
            const ok = await checkIsAdminUser(user);
            if (!ok) {
              resolve(null);
              return;
            }
            const fetched = await fetchAdminPreviewDemoBySlug(cleanSlug);
            resolve(fetched);
          });
          window.setTimeout(() => {
            if (!resolved) {
              resolved = true;
              unsub();
              resolve(null);
            }
          }, 2500);
        });

        if (!active) return;
        if (previewDemo) {
          setDemo(previewDemo);
          setIsAdminPreview(true);
          setLoading(false);
          return;
        }
      }

      const res = await fetchPublicDemoBySlug(cleanSlug);
      if (!active) return;
      if (res.available) {
        setDemo(res.demo);
        if (viewTrackedSlugRef.current !== res.demo.slug) {
          viewTrackedSlugRef.current = res.demo.slug;
          void trackPublicDemoEvent(res.demo.slug, 'page_view');
        }
      } else {
        setUnavailableReason(res.reason);
        setUnavailableMessage(res.error);
      }
      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [slug, isPreviewRequested]);

  const safeCtaUrl = useMemo(
    () => (demo?.showCta ? sanitizeClientHttpUrl(demo.ctaUrl) : ''),
    [demo]
  );

  const handleInitiateCall = async () => {
    if (!demo || callState === 'connecting' || callState === 'live') return;

    setErrorMessage('');
    setVolumeLevel(0);
    setAssistantSpeaking(false);
    setCallState('connecting');

    if (adapterRef.current) {
      adapterRef.current.dispose();
    }
    const adapter = createVoiceDemoProviderAdapter(demo.provider);
    adapterRef.current = adapter;

    await adapter.startCall(demo, {
      onCallStarted: () => {
        setCallState('live');
        if (!isAdminPreview) {
          void trackPublicDemoEvent(demo.slug, 'demo_started');
        }
      },
      onCallEnded: () => {
        setCallState('ended');
        setVolumeLevel(0);
        setAssistantSpeaking(false);
        if (!isAdminPreview) {
          void trackPublicDemoEvent(demo.slug, 'demo_completed');
        }
      },
      onVolumeLevel: (lvl) => {
        setVolumeLevel(lvl);
      },
      onSpeechStateChange: (speaking) => {
        setAssistantSpeaking(speaking);
      },
      onError: (msg, reasonCode) => {
        setCallState('error');
        setErrorMessage(msg || 'Unable to connect the live voice call.');
        setVolumeLevel(0);
        setAssistantSpeaking(false);
        if (!isAdminPreview) {
          void trackPublicDemoEvent(demo.slug, 'call_failed', reasonCode);
        }
      },
    });
  };

  const handleEndCall = async () => {
    if (!adapterRef.current) {
      setCallState('ended');
      return;
    }
    await adapterRef.current.endCall();
    setCallState('ended');
    setVolumeLevel(0);
    setAssistantSpeaking(false);
  };

  const handleCtaClick = () => {
    if (!demo || isAdminPreview) return;
    void trackPublicDemoEvent(demo.slug, 'contact_clicked');
  };

  // Orb visual dynamics
  const dynamicOrbScale =
    prefersReducedMotion
      ? 1
      : callState === 'live'
      ? 1 + Math.min(0.22, volumeLevel * 0.24 + (assistantSpeaking ? 0.05 : 0))
      : 1;

  const isConnecting = callState === 'connecting';
  const isLive = callState === 'live';
  const isEnded = callState === 'ended';
  const isError = callState === 'error';

  return (
    <div className="relative min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col justify-between overflow-x-clip font-['Inter',sans-serif]">
      {/* Subtle curtain wash at top fading seamlessly into #F5F6F8 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[320px] sm:h-[380px] overflow-hidden opacity-25">
        <HeroCurtainBackground uDrift={0.01} uWaveAmp={0.03} uWaveSpeed={0.08} />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(245,246,248,0.1) 0%, rgba(245,246,248,0.75) 65%, #F5F6F8 100%)',
          }}
        />
      </div>

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-[960px] mx-auto px-5 sm:px-8 pt-6 pb-2 flex items-center justify-between gap-4">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate('/');
          }}
          className="inline-flex items-center gap-2 text-[#0b1530] hover:opacity-80 transition-opacity"
        >
          <AppsianMark size={22} />
          <span className="font-display font-semibold text-[16px] tracking-[-0.02em]">
            Appsian
          </span>
        </a>

        {isAdminPreview && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[12px] font-medium">
            <Eye size={13} />
            <span>Admin Preview Mode</span>
          </div>
        )}
      </header>

      {/* Main Centered Stage */}
      <main className="relative z-10 flex-1 w-full max-w-[760px] mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col items-center justify-center">
        {loading ? (
          <div className="w-full max-w-[540px] bg-white rounded-[26px] border border-black/[0.06] soft-card-shadow p-10 sm:p-14 flex flex-col items-center text-center">
            <Loader2 size={28} className="text-[#2563EB] animate-spin mb-3" />
            <p className="text-[14px] text-[#5B5F68]">Loading live voice demo…</p>
          </div>
        ) : !demo ? (
          <div className="w-full max-w-[540px] bg-white rounded-[26px] border border-black/[0.06] soft-card-shadow p-8 sm:p-12 text-center">
            <div className="w-12 h-12 rounded-full bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center mx-auto mb-4">
              <AlertCircle size={22} />
            </div>
            <h1 className="font-display text-[24px] sm:text-[28px] font-semibold text-[#0b1530] tracking-[-0.03em]">
              {unavailableReason === 'revoked'
                ? 'Demo link revoked'
                : unavailableReason === 'expired'
                ? 'Demo link expired'
                : 'Demo unavailable'}
            </h1>
            <p className="mt-2.5 text-[15px] text-[#5B5F68] leading-relaxed max-w-[400px] mx-auto">
              {unavailableMessage ||
                'This personalised voice assistant demo is not currently active.'}
            </p>
            <div className="mt-7">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/');
                }}
                className="btn-premium btn-premium--blue btn-glitter inline-flex items-center justify-center gap-2 h-[46px] px-6 rounded-[14px] text-[14px] font-semibold text-white"
              >
                <span>Visit Appsian</span>
                <ArrowUpRight size={15} className="btn-arrow-diag" />
              </a>
            </div>
          </div>
        ) : (
          <div className="w-full flex flex-col items-center text-center">
            {/* Top Tag + Business Name + Optional Headline */}
            <SectionTag label="PERSONALIZED DEMO" icon="sparkles" variant="light" />

            <h1 className="mt-5 font-display text-[32px] sm:text-[44px] leading-[1.1] font-semibold text-[#0b1530] tracking-[-0.035em] max-w-[680px]">
              {demo.businessName}
            </h1>

            {demo.headline && (
              <p className="mt-3 text-[16px] sm:text-[18px] text-[#4B5563] leading-relaxed max-w-[560px]">
                {demo.headline}
              </p>
            )}

            {/* Main White Interactive Card */}
            <div className="mt-8 w-full max-w-[540px] bg-white rounded-[26px] sm:rounded-[30px] border border-black/[0.06] soft-card-shadow p-7 sm:p-10 flex flex-col items-center">
              {/* Animated Voice Orb */}
              <div className="relative flex items-center justify-center w-[156px] h-[156px] sm:w-[172px] sm:h-[172px] my-1">
                {/* Ambient Outer Halo */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full transition-all duration-150"
                  style={{
                    transform: `scale(${dynamicOrbScale})`,
                    background: isError
                      ? 'radial-gradient(circle, rgba(239,68,68,0.18) 0%, rgba(239,68,68,0.03) 65%, transparent 100%)'
                      : isLive
                      ? 'radial-gradient(circle, rgba(37,99,235,0.28) 0%, rgba(110,237,194,0.22) 48%, transparent 74%)'
                      : isConnecting
                      ? 'radial-gradient(circle, rgba(37,99,235,0.22) 0%, rgba(125,185,248,0.14) 55%, transparent 75%)'
                      : 'radial-gradient(circle, rgba(37,99,235,0.14) 0%, rgba(125,185,248,0.08) 55%, transparent 75%)',
                  }}
                />

                {/* Expanding Pulse Ring when Connecting or Speaking */}
                {!prefersReducedMotion && (isConnecting || isLive) && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-4 rounded-full border ${
                      isLive
                        ? 'border-[#3B82F6]/35 animate-ping'
                        : 'border-[#2563EB]/25 animate-pulse'
                    }`}
                    style={{ animationDuration: isLive && assistantSpeaking ? '1.2s' : '2s' }}
                  />
                )}

                {/* Core Orb Sphere */}
                <div
                  className="relative w-[108px] h-[108px] sm:w-[116px] sm:h-[116px] rounded-full flex items-center justify-center transition-all duration-200 shadow-[0_18px_40px_-14px_rgba(37,99,235,0.42)]"
                  style={{
                    transform:
                      isLive && !prefersReducedMotion
                        ? `scale(${1 + Math.min(0.1, volumeLevel * 0.12)})`
                        : 'scale(1)',
                    background: isError
                      ? 'linear-gradient(155deg, #FEF2F2 0%, #FEE2E2 100%)'
                      : isLive
                      ? 'linear-gradient(155deg, #0B3D99 0%, #2563EB 52%, #6EEDC2 100%)'
                      : 'linear-gradient(155deg, #0B3D99 0%, #1D4ED8 48%, #60A5FA 100%)',
                    boxShadow: isError
                      ? 'inset 0 1px 1px rgba(255,255,255,0.8), 0 12px 26px -12px rgba(220,38,38,0.3)'
                      : 'inset 0 2px 6px rgba(255,255,255,0.45), 0 18px 40px -14px rgba(37,99,235,0.48)',
                  }}
                >
                  {isConnecting ? (
                    <Loader2 size={32} className="text-white animate-spin" />
                  ) : isError ? (
                    <AlertCircle size={32} className="text-red-600" />
                  ) : isLive ? (
                    <div className="flex items-center gap-1.5" aria-hidden="true">
                      {[0.45, 0.85, 1, 0.75, 0.5].map((barWeight, idx) => {
                        const heightPx =
                          12 +
                          Math.round(
                            (assistantSpeaking
                              ? 18 * barWeight
                              : 8 + volumeLevel * 22 * barWeight)
                          );
                        return (
                          <span
                            key={idx}
                            className="w-1.5 rounded-full bg-white transition-all duration-100"
                            style={{ height: `${Math.min(38, Math.max(10, heightPx))}px` }}
                          />
                        );
                      })}
                    </div>
                  ) : isEnded ? (
                    <CheckCircle2 size={32} className="text-white" />
                  ) : (
                    <Mic size={32} className="text-white" />
                  )}
                </div>
              </div>

              {/* Live / Ended Status Line */}
              <div className="mt-3 min-h-[24px] flex items-center justify-center gap-2">
                {isLive && (
                  <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[#0F7A5A]">
                    <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                    <span>
                      {assistantSpeaking ? 'Assistant speaking' : 'Listening — speak naturally'}
                    </span>
                    <span className="text-[#6B7280] tabular-nums">
                      · {formatCallDuration(callSeconds)}
                    </span>
                  </span>
                )}
                {isConnecting && (
                  <span className="text-[13px] font-medium text-[#2563EB]">
                    Requesting microphone & connecting…
                  </span>
                )}
                {isEnded && (
                  <span className="text-[13px] font-medium text-[#4B5563]">
                    Call ended ({formatCallDuration(callSeconds)})
                  </span>
                )}
                {callState === 'ready' && (
                  <span className="text-[12.5px] font-medium text-[#6B7280]">
                    Microphone permission required when you start
                  </span>
                )}
              </div>

              {/* Instruction Copy */}
              <p className="mt-4 text-[15px] sm:text-[15.5px] text-[#374151] leading-[1.6] max-w-[430px]">
                This is a live AI assistant. Speak naturally. It can answer questions, take
                messages and book appointments.
              </p>

              {/* Inline Error Notice */}
              {isError && errorMessage && (
                <div
                  role="alert"
                  className="mt-5 w-full rounded-[14px] bg-red-50 border border-red-200 px-4 py-3 text-left flex items-start gap-2.5 text-[13.5px] text-red-700 leading-relaxed"
                >
                  <AlertCircle size={17} className="shrink-0 mt-0.5 text-red-600" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Primary Call Action Button */}
              <div className="mt-7 w-full flex flex-col sm:flex-row items-center justify-center gap-3">
                {isLive ? (
                  <button
                    type="button"
                    onClick={handleEndCall}
                    className="w-full sm:w-auto min-w-[220px] h-[52px] px-7 rounded-[14px] bg-[#0A0A0A] hover:bg-[#1E2028] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer transition-colors shadow-[0_14px_30px_-14px_rgba(10,10,10,0.45)]"
                  >
                    <PhoneOff size={18} className="text-red-400" />
                    <span>End Call</span>
                  </button>
                ) : isConnecting ? (
                  <button
                    type="button"
                    disabled
                    className="btn-premium btn-premium--blue w-full sm:w-auto min-w-[220px] h-[52px] px-7 rounded-[14px] text-[15px] font-semibold text-white inline-flex items-center justify-center gap-2.5 opacity-85 cursor-not-allowed"
                  >
                    <Loader2 size={18} className="animate-spin" />
                    <span>Connecting...</span>
                  </button>
                ) : isEnded || isError ? (
                  <button
                    type="button"
                    onClick={handleInitiateCall}
                    className="btn-premium btn-premium--blue btn-glitter w-full sm:w-auto min-w-[220px] h-[52px] px-7 rounded-[14px] text-[15px] font-semibold text-white inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-[0_18px_36px_-14px_rgba(37,99,235,0.46)]"
                  >
                    <RotateCcw size={17} />
                    <span>{isError ? 'Retry Call' : 'Call Again'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleInitiateCall}
                    className="btn-premium btn-premium--blue btn-glitter w-full sm:w-auto min-w-[220px] h-[52px] px-7 rounded-[14px] text-[15px] font-semibold text-white inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-[0_18px_36px_-14px_rgba(37,99,235,0.46)]"
                  >
                    <Phone size={18} />
                    <span>Initiate Call</span>
                  </button>
                )}
              </div>
            </div>

            {/* Optional Call-To-Action Button below the main card */}
            {demo.showCta && safeCtaUrl && (
              <div className="mt-6">
                <a
                  href={safeCtaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCtaClick}
                  className="inline-flex items-center justify-center gap-2 h-[46px] px-6 rounded-[14px] bg-white border border-black/[0.08] text-[#0b1530] text-[14.5px] font-medium hover:border-black/20 hover:bg-[#FAFAFC] transition-all shadow-[0_4px_14px_-6px_rgba(15,23,42,0.1)]"
                >
                  <span>{demo.ctaText || 'Get Your AI Receptionist Like This'}</span>
                  <ArrowUpRight size={15} className="text-[#2563EB]" />
                </a>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Clean Brand Footer */}
      <footer className="relative z-10 w-full py-6 px-4 text-center border-t border-black/[0.05] bg-white/40">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            navigate('/');
          }}
          className="inline-flex items-center gap-2 text-[13px] text-[#5B5F68] hover:text-[#0b1530] transition-colors"
        >
          <AppsianMark size={15} />
          <span>Powered by Appsian - AI voice assistants for local businesses</span>
        </a>
      </footer>
    </div>
  );
};
