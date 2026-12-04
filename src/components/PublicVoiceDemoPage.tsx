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
  Sparkles,
  User,
} from 'lucide-react';
import { HeroCurtainBackground } from './HeroCurtainBackground';
import { AppsianMark } from './AppsianLogo';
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
  const [localVolumeLevel, setLocalVolumeLevel] = useState<number>(0);
  const [assistantSpeaking, setAssistantSpeaking] = useState<boolean>(false);
  const [userSpeaking, setUserSpeaking] = useState<boolean>(false);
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
    setLocalVolumeLevel(0);
    setAssistantSpeaking(false);
    setUserSpeaking(false);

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
    setLocalVolumeLevel(0);
    setAssistantSpeaking(false);
    setUserSpeaking(false);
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
        setLocalVolumeLevel(0);
        setAssistantSpeaking(false);
        setUserSpeaking(false);
        if (!isAdminPreview) {
          void trackPublicDemoEvent(demo.slug, 'demo_completed');
        }
      },
      onVolumeLevel: (lvl) => {
        setVolumeLevel(lvl);
      },
      onLocalVolumeLevel: (lvl) => {
        setLocalVolumeLevel(lvl);
      },
      onSpeechStateChange: (speaking) => {
        setAssistantSpeaking(speaking);
      },
      onUserSpeechStateChange: (speaking) => {
        setUserSpeaking(speaking);
      },
      onError: (msg, reasonCode) => {
        setCallState('error');
        setErrorMessage(msg || 'Unable to connect the live voice call.');
        setVolumeLevel(0);
        setLocalVolumeLevel(0);
        setAssistantSpeaking(false);
        setUserSpeaking(false);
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
    setLocalVolumeLevel(0);
    setAssistantSpeaking(false);
    setUserSpeaking(false);
  };

  const handleCtaClick = () => {
    if (!demo || isAdminPreview) return;
    void trackPublicDemoEvent(demo.slug, 'contact_clicked');
  };

  const isConnecting = callState === 'connecting';
  const isLive = callState === 'live';
  const isEnded = callState === 'ended';
  const isError = callState === 'error';
  const canInitiateFromMic = callState === 'ready' || isEnded || isError;

  const activeSpeaker: 'ai' | 'user' | 'idle' = !isLive
    ? 'idle'
    : assistantSpeaking
    ? 'ai'
    : userSpeaking
    ? 'user'
    : 'idle';

  const activeLevel =
    activeSpeaker === 'ai'
      ? volumeLevel
      : activeSpeaker === 'user'
      ? Math.min(1, localVolumeLevel * 3.5)
      : 0;

  const dynamicOrbScale =
    prefersReducedMotion
      ? 1
      : isLive
      ? 1 + Math.min(0.24, activeLevel * 0.22 + (activeSpeaker !== 'idle' ? 0.06 : 0))
      : 1;

  return (
    <div className="min-h-screen w-full bg-[#F5F6F8] text-[#2D283C] flex flex-col justify-between overflow-x-clip font-['Inter',sans-serif]">
      {/* =================================================================
          1. BLUE CURTAIN TOP BANNER (Matches BookingPage & Hero Curtain)
         ================================================================= */}
      <section
        className="relative w-full h-auto md:min-h-[420px] pt-6 pb-[148px] md:pb-[172px] px-5 overflow-hidden flex flex-col items-center justify-start select-none"
        style={{
          background:
            'linear-gradient(180deg, #082a6b 0%, #0b3d99 16%, #1263d6 38%, #2e86f0 60%, #7db9f8 76%, #cfe8ff 88%, #f4faff 96%, #f5f6f8 100%)',
        }}
      >
        <HeroCurtainBackground />

        <div className="relative z-10 w-full max-w-[960px] mx-auto flex flex-col items-center text-center">
          {/* Top Logo + Optional Preview Badge */}
          <div className="w-full flex items-center justify-center relative">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2.5 cursor-pointer group text-left outline-none select-none border-0 bg-transparent p-0"
              aria-label="Appsian Home"
            >
              <div className="transition-transform duration-200 group-hover:scale-105">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="260 296 694 569"
                  fill="none"
                  aria-label="Appsian"
                  width={28}
                  height={23}
                  className="block shrink-0"
                >
                  <defs>
                    <linearGradient id="demo-nav-logo-white-grad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="100%" stopColor="#bfe0ff" />
                    </linearGradient>
                  </defs>
                  <path
                    fill="url(#demo-nav-logo-white-grad)"
                    d="M633 301 949 860H698L536 568C516 532 510 497 523 468 530 452 538 442 546 431Z"
                  />
                  <path
                    fill="url(#demo-nav-logo-white-grad)"
                    d="M265 860 323 766C345 732 366 708 395 690 430 666 490 656 534 687 562 708 574 732 576 752 579 780 575 797 567 815 562 826 556 834 552 842 548 852 544 857 538 860Z"
                  />
                </svg>
              </div>
              <span className="text-[20px] font-semibold tracking-[-0.01em] text-white leading-none">
                Appsian
              </span>
            </button>

            {isAdminPreview && (
              <div className="sm:absolute sm:right-0 ml-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-300/20 border border-amber-200/50 text-white text-[11.5px] font-medium backdrop-blur-md">
                <Eye size={13} />
                <span>Admin Preview</span>
              </div>
            )}
          </div>

          {/* PERSONALIZED DEMO Glass Tag */}
          {!loading && demo && (
            <>
              <div
                className="mt-6 h-[28px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase text-white"
                style={{
                  background: 'rgba(255, 255, 255, 0.14)',
                  border: '1px solid rgba(255, 255, 255, 0.28)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                }}
              >
                <Sparkles size={12} className="text-[#6EEDC2]" />
                <span>PERSONALIZED DEMO</span>
              </div>

              <h1 className="mt-5 font-display text-[clamp(30px,5vw,48px)] leading-[1.08] font-semibold text-white tracking-[-0.035em] max-w-[720px] drop-shadow-[0_2px_16px_rgba(8,42,107,0.28)]">
                {demo.businessName}
              </h1>

              {demo.headline && (
                <p className="mt-3 text-[16px] sm:text-[18px] text-white/90 font-medium leading-relaxed max-w-[580px]">
                  {demo.headline}
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {/* =================================================================
          2. MAIN DEMO CARD (Overlaps the Blue Banner like BookingPage)
         ================================================================= */}
      <main className="relative z-10 flex-1 w-full max-w-[680px] mx-auto px-4 sm:px-6 -mt-[114px] md:-mt-[138px] pb-12 flex flex-col items-center">
        {loading ? (
          <div className="w-full max-w-[540px] bg-white rounded-[28px] border border-[rgba(15,23,42,0.05)] shadow-[0_50px_100px_-50px_rgba(20,40,120,0.45),0_10px_30px_-18px_rgba(20,40,120,0.18)] p-10 sm:p-14 flex flex-col items-center text-center">
            <Loader2 size={28} className="text-[#2563EB] animate-spin mb-3" />
            <p className="text-[14px] text-[#5B5F68]">Loading live voice demo…</p>
          </div>
        ) : !demo ? (
          <div className="w-full max-w-[540px] bg-white rounded-[28px] border border-[rgba(15,23,42,0.05)] shadow-[0_50px_100px_-50px_rgba(20,40,120,0.45),0_10px_30px_-18px_rgba(20,40,120,0.18)] p-8 sm:p-12 text-center">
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
            {/* Main White Interactive Card */}
            <div className="w-full max-w-[540px] bg-white rounded-[28px] sm:rounded-[32px] border border-[rgba(15,23,42,0.05)] shadow-[0_50px_100px_-50px_rgba(20,40,120,0.45),0_10px_30px_-18px_rgba(20,40,120,0.18)] p-7 sm:p-10 flex flex-col items-center">
              {/* Interactive Voice Orb Button (Hover animates, Click triggers Initiate Call) */}
              <button
                type="button"
                onClick={canInitiateFromMic ? handleInitiateCall : undefined}
                disabled={!canInitiateFromMic}
                aria-label={
                  isConnecting
                    ? 'Connecting voice call'
                    : isLive
                    ? 'Voice call live'
                    : 'Initiate Call'
                }
                title={canInitiateFromMic ? 'Click to initiate call' : undefined}
                className={`demo-mic-btn group/mic relative flex items-center justify-center w-[160px] h-[160px] sm:w-[176px] sm:h-[176px] my-1 rounded-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-[#2563EB] focus-visible:outline-offset-4 ${
                  canInitiateFromMic ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {/* Ambient Outer Halo */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 rounded-full transition-all duration-300 ${
                    canInitiateFromMic
                      ? 'group-hover/mic:scale-[1.2] group-hover/mic:opacity-100 opacity-85'
                      : ''
                  }`}
                  style={{
                    transform: isLive ? `scale(${dynamicOrbScale})` : undefined,
                    background: isError
                      ? 'radial-gradient(circle, rgba(239,68,68,0.2) 0%, rgba(239,68,68,0.04) 65%, transparent 100%)'
                      : activeSpeaker === 'user'
                      ? 'radial-gradient(circle, rgba(16,185,129,0.32) 0%, rgba(110,237,194,0.22) 52%, transparent 76%)'
                      : activeSpeaker === 'ai'
                      ? 'radial-gradient(circle, rgba(37,99,235,0.34) 0%, rgba(110,237,194,0.24) 48%, transparent 74%)'
                      : isLive
                      ? 'radial-gradient(circle, rgba(37,99,235,0.22) 0%, rgba(125,185,248,0.14) 48%, transparent 74%)'
                      : isConnecting
                      ? 'radial-gradient(circle, rgba(37,99,235,0.24) 0%, rgba(125,185,248,0.16) 55%, transparent 75%)'
                      : 'radial-gradient(circle, rgba(37,99,235,0.18) 0%, rgba(125,185,248,0.1) 55%, transparent 75%)',
                  }}
                />

                {/* Hover Expanding Ripple Rings when ready / ended / error */}
                {!prefersReducedMotion && canInitiateFromMic && (
                  <>
                    <span
                      aria-hidden="true"
                      className="demo-mic-hover-ring pointer-events-none absolute inset-4 rounded-full border-2 border-[#2563EB]/35 opacity-0"
                    />
                    <span
                      aria-hidden="true"
                      className="demo-mic-hover-ring--delayed pointer-events-none absolute inset-4 rounded-full border border-[#6EEDC2]/50 opacity-0"
                    />
                  </>
                )}

                {/* Expanding Pulse Ring when Connecting or Live */}
                {!prefersReducedMotion && (isConnecting || isLive) && (
                  <span
                    aria-hidden="true"
                    className={`absolute inset-4 rounded-full border ${
                      activeSpeaker === 'user'
                        ? 'border-[#10B981]/45 animate-ping'
                        : activeSpeaker === 'ai'
                        ? 'border-[#3B82F6]/45 animate-ping'
                        : isLive
                        ? 'border-[#3B82F6]/25 animate-pulse'
                        : 'border-[#2563EB]/25 animate-pulse'
                    }`}
                    style={{
                      animationDuration: activeSpeaker !== 'idle' ? '1.15s' : '2.2s',
                    }}
                  />
                )}

                {/* Core Orb Sphere */}
                <div
                  className={`relative w-[108px] h-[108px] sm:w-[116px] sm:h-[116px] rounded-full flex flex-col items-center justify-center transition-all duration-300 ${
                    canInitiateFromMic
                      ? 'group-hover/mic:scale-[1.08] group-active/mic:scale-[0.97] group-hover/mic:shadow-[0_22px_48px_-12px_rgba(37,99,235,0.62)]'
                      : ''
                  }`}
                  style={{
                    transform:
                      isLive && !prefersReducedMotion
                        ? `scale(${1 + Math.min(0.12, activeLevel * 0.14)})`
                        : undefined,
                    background: isError
                      ? 'linear-gradient(155deg, #FEF2F2 0%, #FEE2E2 100%)'
                      : activeSpeaker === 'user'
                      ? 'linear-gradient(155deg, #065F46 0%, #059669 52%, #6EEDC2 100%)'
                      : activeSpeaker === 'ai'
                      ? 'linear-gradient(155deg, #082A6B 0%, #2563EB 52%, #6EEDC2 100%)'
                      : 'linear-gradient(155deg, #0B3D99 0%, #1D4ED8 48%, #60A5FA 100%)',
                    boxShadow: isError
                      ? 'inset 0 1px 1px rgba(255,255,255,0.8), 0 12px 26px -12px rgba(220,38,38,0.3)'
                      : activeSpeaker === 'user'
                      ? 'inset 0 2px 6px rgba(255,255,255,0.45), 0 18px 42px -12px rgba(16,185,129,0.52)'
                      : 'inset 0 2px 6px rgba(255,255,255,0.45), 0 18px 40px -14px rgba(37,99,235,0.48)',
                  }}
                >
                  {isConnecting ? (
                    <Loader2 size={32} className="text-white animate-spin" />
                  ) : isError ? (
                    <AlertCircle size={32} className="text-red-600 demo-mic-glyph" />
                  ) : activeSpeaker === 'ai' ? (
                    <div className="flex flex-col items-center gap-1.5" aria-hidden="true">
                      <Sparkles size={15} className="text-[#9CF8E0]" />
                      <div className="flex items-center gap-1.5">
                        {[0.5, 0.9, 1, 0.8, 0.55].map((barWeight, idx) => {
                          const heightPx = 12 + Math.round((0.35 + volumeLevel * 0.65) * 20 * barWeight);
                          return (
                            <span
                              key={idx}
                              className="w-1.5 rounded-full bg-white transition-all duration-100"
                              style={{ height: `${Math.min(34, Math.max(10, heightPx))}px` }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : activeSpeaker === 'user' ? (
                    <div className="flex flex-col items-center gap-1.5" aria-hidden="true">
                      <User size={16} className="text-white" />
                      <div className="flex items-center gap-1.5">
                        {[0.45, 0.85, 1, 0.75, 0.5].map((barWeight, idx) => {
                          const heightPx = 10 + Math.round((0.3 + activeLevel * 0.7) * 20 * barWeight);
                          return (
                            <span
                              key={idx}
                              className="w-1.5 rounded-full bg-white transition-all duration-100"
                              style={{ height: `${Math.min(32, Math.max(9, heightPx))}px` }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ) : isLive ? (
                    <Mic size={32} className="text-white/95" />
                  ) : isEnded ? (
                    <CheckCircle2
                      size={32}
                      className="text-white demo-mic-glyph transition-transform duration-200"
                    />
                  ) : (
                    <Mic
                      size={32}
                      className="text-white demo-mic-glyph transition-transform duration-200"
                    />
                  )}
                </div>
              </button>

              {/* Live / Ended Status Line */}
              <div className="mt-3 min-h-[26px] flex items-center justify-center gap-2">
                {isLive && (
                  <span
                    className={`inline-flex items-center gap-2 text-[13px] font-semibold ${
                      activeSpeaker === 'ai'
                        ? 'text-[#1D4ED8]'
                        : activeSpeaker === 'user'
                        ? 'text-[#059669]'
                        : 'text-[#0F7A5A]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full animate-pulse ${
                        activeSpeaker === 'ai'
                          ? 'bg-[#2563EB]'
                          : activeSpeaker === 'user'
                          ? 'bg-[#10B981]'
                          : 'bg-[#10B981]'
                      }`}
                    />
                    <span>
                      {activeSpeaker === 'ai'
                        ? 'AI speaking'
                        : activeSpeaker === 'user'
                        ? 'Human speaking'
                        : 'Listening — speak naturally'}
                    </span>
                    <span className="text-[#6B7280] font-medium tabular-nums">
                      · {formatCallDuration(callSeconds)}
                    </span>
                  </span>
                )}
                {isConnecting && (
                  <span className="text-[13px] font-medium text-[#2563EB]">
                    Requesting microphone &amp; connecting…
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

            {/* Optional Call-To-Action Button below the main card (Rainbow-bordered Black Button) */}
            {demo.showCta && safeCtaUrl && (
              <div className="mt-7">
                <a
                  href={safeCtaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCtaClick}
                  className="btn-rainbow-cta"
                >
                  <span className="btn-rainbow-cta-inner">
                    {demo.ctaText || 'Get Your AI Receptionist Like This'}
                  </span>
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
