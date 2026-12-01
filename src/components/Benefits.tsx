import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  Check,
  ArrowUpRight,
  Moon,
  Calendar,
  MessageSquare,
  PhoneCall,
  Phone,
  Clock,
  Sparkles,
  Users,
} from 'lucide-react';
import { AppsianIcon } from './AppsianLogo';
import { SectionTag } from './SectionTag';
import { navigate } from '../lib/navigate';

interface BenefitsProps {
  onBookDemoClick?: () => void;
}

interface BenefitCardData {
  tag: string;
  bg: string;
  accent: string;
  headlineLine1: string;
  headlineLine2: string;
  description: string;
  chips: string[];
}

const CARDS_DATA: BenefitCardData[] = [
  {
    tag: 'ANSWER',
    bg: '#EEF4FF',
    accent: '#3555F0',
    headlineLine1: 'Pick up every call,',
    headlineLine2: 'day or night',
    description:
      "Appsian answers the moment the phone rings, even after hours and while you're up a ladder, so callers never reach voicemail.",
    chips: ['24/7 coverage', 'After-hours included', 'No voicemail'],
  },
  {
    tag: 'QUALIFY',
    bg: '#FFF1EA',
    accent: '#C2490B',
    headlineLine1: 'Only the jobs',
    headlineLine2: 'that fit your rules',
    description:
      'It asks about the job type, urgency, location and timeline, so you see qualified jobs instead of guesswork.',
    chips: ['Your own rules', 'Urgency flagged', 'Service area check'],
  },
  {
    tag: 'BOOK',
    bg: '#E8FAF1',
    accent: '#0F9D6B',
    headlineLine1: 'Estimates booked',
    headlineLine2: 'straight into your calendar',
    description:
      'Appsian puts the estimate on your calendar while you work, so the next job is already scheduled when you finish.',
    chips: ['Calendar booking', 'No back-and-forth', 'Reminders sent'],
  },
  {
    tag: 'HANDOFF',
    bg: '#F5EEFF',
    accent: '#7C3AED',
    headlineLine1: 'A real person',
    headlineLine2: 'when it matters',
    description:
      'If a caller asks for a person, Appsian hands the call to you right away, and sends you a short summary of what was said.',
    chips: ['Human on demand', 'Call summary', 'You stay in control'],
  },
];

export const Benefits: React.FC<BenefitsProps> = ({ onBookDemoClick }) => {
  const [isReducedMotion, setIsReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  const [visibleCards, setVisibleCards] = useState<boolean[]>([false, false, false, false]);
  const [cardProgress, setCardProgress] = useState<number[]>([0, 0, 0, 0]);

  const sectionRef = useRef<HTMLElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Check prefers-reduced-motion and viewport width
  useEffect(() => {
    const mqMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    setIsReducedMotion(mqMotion.matches);
    const handleMotion = (e: MediaQueryListEvent) => setIsReducedMotion(e.matches);
    mqMotion.addEventListener('change', handleMotion);

    const checkViewport = () => {
      const w = window.innerWidth;
      const nextMobile = w < 768;
      const nextTablet = w >= 768 && w < 1024;
      setIsMobile((prev) => (prev === nextMobile ? prev : nextMobile));
      setIsTablet((prev) => (prev === nextTablet ? prev : nextTablet));
    };
    checkViewport();
    window.addEventListener('resize', checkViewport);

    return () => {
      mqMotion.removeEventListener('change', handleMotion);
      window.removeEventListener('resize', checkViewport);
    };
  }, []);

  // IntersectionObserver for entrance animations (once)
  useEffect(() => {
    const observers: IntersectionObserver[] = [];
    cardRefs.current.forEach((el, index) => {
      if (!el) return;
      const obs = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setVisibleCards((prev) => {
              if (prev[index]) return prev;
              const next = [...prev];
              next[index] = true;
              return next;
            });
            obs.disconnect();
          }
        },
        { threshold: 0.15 }
      );
      obs.observe(el);
      observers.push(obs);
    });

    return () => {
      observers.forEach((obs) => obs.disconnect());
    };
  }, []);

  // requestAnimationFrame scroll listener for card depth stacking effect
  useEffect(() => {
    if (isReducedMotion || isMobile) {
      setCardProgress((prev) => (prev.every((v) => v === 0) ? prev : [0, 0, 0, 0]));
      return;
    }

    let rafId: number;
    const handleScroll = () => {
      rafId = requestAnimationFrame(() => {
        const newProgress = [0, 0, 0, 0];
        const cards = cardRefs.current;

        for (let i = 0; i < cards.length - 1; i++) {
          const current = cards[i];
          const next = cards[i + 1];
          if (!current || !next) continue;

          const currentRect = current.getBoundingClientRect();
          const nextRect = next.getBoundingClientRect();

          // How far next card has traveled up over the current card
          // Transition occurs as nextRect.top goes from window.innerHeight to currentRect.top + 50
          const startCover = window.innerHeight;
          const endCover = currentRect.top + 60;
          const totalDistance = startCover - endCover;

          if (totalDistance > 0) {
            const currentTravel = startCover - nextRect.top;
            const p = Math.min(Math.max(currentTravel / totalDistance, 0), 1);
            newProgress[i] = p;
          }
        }

        setCardProgress((prev) =>
          prev.length === newProgress.length &&
          prev.every((v, i) => v === newProgress[i])
            ? prev
            : newProgress
        );
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isReducedMotion, isMobile]);

  const handleCtaClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (onBookDemoClick) {
      onBookDemoClick();
    } else {
      navigate('/booking');
    }
  };

  const handleSecondaryClick = (e: React.MouseEvent) => {
    e.preventDefault();
    const target = document.querySelector('#how-it-works');
    if (target) {
      const yOffset = -70;
      const y = target.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  return (
    <section
      ref={sectionRef}
      className="relative w-full bg-white pt-[64px] pb-[64px] md:pt-[96px] md:pb-[96px] select-none"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      {/* 1) SECTION HEADER */}
      <div className="max-w-[1100px] mx-auto px-4 sm:px-6 flex flex-col items-center text-center mb-[56px]">
        {/* Eyebrow Pill: "BENEFITS" */}
        <SectionTag label="Benefits" icon="sparkles" className="mb-4" />

        {/* Heading: "What changes when Appsian picks up" */}
        <h2 className="text-3xl sm:text-4xl md:text-[44px] lg:text-[48px] font-display font-light text-[#2D283C] tracking-[-0.03em] leading-[1.15] text-balance">
          What changes when Appsian picks up
        </h2>

        {/* Subline: "Every call answered, every caller qualified, every estimate booked." */}
        <p className="mt-4 text-[15px] sm:text-[17px] leading-[26px] text-[#5B5F68] max-w-xl mx-auto font-normal text-balance">
          Every call answered, every caller qualified, every estimate booked.
        </p>
      </div>

      {/* 2) THE STACK (4 CARDS) */}
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 relative">
        <div className="flex flex-col gap-4 sm:gap-8">
          {CARDS_DATA.map((card, i) => {
            const isCardVisible = visibleCards[i] || isReducedMotion;
            const progress = cardProgress[i] || 0;
            const scale = isReducedMotion || isMobile ? 1 : 1 - progress * 0.035;

            // Desktop sticky top: 24px + i * 14px
            // Tablet sticky top: 20px + i * 10px
            // Mobile: normal static flow
            const topOffset = isMobile
              ? undefined
              : isTablet
              ? `${20 + i * 10}px`
              : `${24 + i * 14}px`;

            const cardStyle: React.CSSProperties = {
              backgroundColor: card.bg,
              position: isMobile ? 'relative' : 'sticky',
              top: topOffset,
              zIndex: 10 + i * 10,
              transform: isReducedMotion || isMobile ? 'none' : `scale(${scale})`,
              transformOrigin: 'top center',
              transition: isReducedMotion ? 'none' : 'transform 0.1s ease-out',
            };

            return (
              <div
                key={card.tag}
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                style={cardStyle}
                className="relative w-full rounded-[24px] sm:rounded-[32px] p-[18px] sm:p-6 lg:h-[min(620px,calc(100svh-150px))] shadow-[0_12px_40px_rgba(15,23,42,0.06)] border border-black/[0.04] overflow-hidden"
              >
                {/* Subtle dark depth overlay that dims the card when covered */}
                {!isReducedMotion && !isMobile && i < CARDS_DATA.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none transition-opacity duration-150 rounded-[32px] z-30"
                    style={{
                      backgroundColor: 'rgba(15, 23, 42, 0.05)',
                      opacity: progress,
                    }}
                  />
                )}

                {/* Card Content Grid: Text 46% | Panel 54% */}
                <div className="relative z-10 w-full h-full flex flex-col lg:flex-row gap-6 lg:gap-8">
                  {/* LEFT COLUMN */}
                  <div
                    className={`w-full lg:w-[46%] flex flex-col justify-between transition-all duration-500 ease-out ${
                      isCardVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
                    }`}
                  >
                    <div>
                      {/* Tag pill with two overlapping lighter pills behind it */}
                      <div className="relative inline-flex items-center">
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 translate-x-[12px] rounded-full pointer-events-none"
                          style={{ backgroundColor: card.accent, opacity: 0.12 }}
                        />
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 translate-x-[6px] rounded-full pointer-events-none"
                          style={{ backgroundColor: card.accent, opacity: 0.25 }}
                        />
                        <span
                          className="relative z-10 inline-flex items-center justify-center px-3 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-[0.08em] text-white select-none shadow-xs"
                          style={{ backgroundColor: card.accent }}
                        >
                          {card.tag}
                        </span>
                      </div>

                      {/* Headline: Line 1 near-black, Line 2 in card accent */}
                      <h3 className="mt-5 text-[28px] sm:text-[34px] lg:text-[clamp(32px,3.4vw,48px)] font-display font-medium tracking-[-0.02em] leading-[1.08]">
                        <span className="block text-[#0B0F19]">{card.headlineLine1}</span>
                        <span className="block" style={{ color: card.accent }}>
                          {card.headlineLine2}
                        </span>
                      </h3>

                      {/* Description */}
                      <p className="mt-5 text-[15px] sm:text-[17px] leading-[1.5] text-[#1F2937] max-w-[420px]">
                        {card.description}
                      </p>
                    </div>

                    {/* Lower Area: Capability chips + Buttons */}
                    <div className="mt-6 lg:mt-auto pt-4">
                      {/* Capability Chips */}
                      <div className="flex flex-wrap gap-2 mb-6">
                        {card.chips.map((chip) => (
                          <div
                            key={chip}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-black/[0.06] shadow-xs text-[13px] font-medium text-[#374151] select-none"
                          >
                            <Check size={14} strokeWidth={2.5} style={{ color: card.accent }} />
                            <span>{chip}</span>
                          </div>
                        ))}
                      </div>

                      {/* Action Buttons Row */}
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                        <button
                          type="button"
                          onClick={handleCtaClick}
                          style={{ fontFamily: 'inherit' }}
                          className="btn-premium btn-premium--dark btn-glitter group h-[50px] px-5 rounded-[14px] text-[15px] font-medium flex items-center justify-center gap-3 cursor-pointer"
                        >
                          <span>Get Free Demo</span>
                          <ArrowUpRight
                            size={16}
                            strokeWidth={2}
                            className="btn-arrow-diag text-[#6EEDC2]"
                          />
                        </button>

                        <a
                          href="#how-it-works"
                          onClick={handleSecondaryClick}
                          style={{ fontFamily: 'inherit' }}
                          className="btn-premium btn-premium--light btn-glitter btn-glitter--light h-[50px] px-5 rounded-[14px] text-[15px] font-medium flex items-center justify-center cursor-pointer"
                        >
                          <span>See how it works</span>
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* RIGHT COLUMN: Illustration Studio Panel */}
                  <div
                    className={`w-full lg:w-[54%] ${
                      i === 3
                        ? 'min-h-[460px] sm:min-h-[480px] lg:min-h-0 lg:h-full'
                        : 'h-[280px] sm:h-[300px] lg:h-full'
                    } rounded-[24px] overflow-hidden relative flex items-center justify-center transition-all duration-600 ease-out ${
                      isCardVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.96]'
                    }`}
                    style={{
                      background:
                        'linear-gradient(180deg, #F3EEE6 0%, #F3EEE6 55%, #E6DECF 55%, #E6DECF 100%)',
                    }}
                  >
                    {/* Faint subtle grid/noise texture on studio floor */}
                    <div
                      className="absolute inset-0 pointer-events-none opacity-40 mix-blend-multiply"
                      style={{
                        backgroundImage:
                          'radial-gradient(circle at 50% 50%, rgba(0,0,0,0.03) 1px, transparent 1px)',
                        backgroundSize: '16px 16px',
                      }}
                    />

                    {/* Studio Mockup per Card */}
                    {i === 0 && (
                      <Card1Mockup accent={card.accent} isReducedMotion={isReducedMotion} />
                    )}
                    {i === 1 && (
                      <Card2Mockup accent={card.accent} isReducedMotion={isReducedMotion} />
                    )}
                    {i === 2 && (
                      <Card3Mockup accent={card.accent} isReducedMotion={isReducedMotion} />
                    )}
                    {i === 3 && (
                      <Card4Mockup accent={card.accent} isReducedMotion={isReducedMotion} />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

/* ========================================================================= */
/* CARD 1 MOCKUP: Phone-style Incoming Call + Sound Wave + After Hours pill  */
/* ========================================================================= */
const Card1Mockup: React.FC<{ accent: string; isReducedMotion: boolean }> = ({
  accent,
  isReducedMotion,
}) => {
  return (
    <div className="relative w-full h-full flex items-center justify-center p-4">
      <style>{`
        @keyframes bobCard1 {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
        @keyframes soundWave {
          0%, 100% { height: 8px; }
          50% { height: 26px; }
        }
      `}</style>

      {/* Main incoming call card (width ~250px, radius 28px) */}
      <div
        className="w-[250px] bg-white rounded-[28px] p-5 shadow-[0_18px_40px_rgba(60,45,20,0.14)] border border-black/[0.05] flex flex-col items-center text-center relative z-10"
        style={{
          animation: isReducedMotion ? 'none' : 'bobCard1 5s ease-in-out infinite',
        }}
      >
        <span className="text-[11px] font-medium text-[#6B7280]">
          Incoming call · 2:14 AM
        </span>
        <span className="mt-1 text-[16px] font-semibold text-[#0B0F19]">
          Mark · Roof leak
        </span>

        {/* Mint badge: "Answered by Appsian" with AppsianIcon */}
        <div className="mt-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#E6FBF2] text-[#062B20] border border-[#6EEDC2]/50 shadow-xs">
          <AppsianIcon size={18} />
          <span className="text-[11px] font-medium">Answered by Appsian</span>
        </div>

        {/* Animated sound-wave: 9 vertical bars */}
        <div className="mt-5 flex items-center justify-center gap-1.5 h-[30px]">
          {[12, 22, 16, 28, 14, 26, 18, 24, 10].map((h, idx) => (
            <span
              key={idx}
              className="w-[3px] rounded-full"
              style={{
                backgroundColor: accent,
                height: `${h}px`,
                animation: isReducedMotion
                  ? 'none'
                  : `soundWave 1.2s ease-in-out infinite ${idx * 0.12}s`,
              }}
            />
          ))}
        </div>
      </div>

      {/* Smaller floating card at lower right: "After hours · No voicemail" with moon icon */}
      <div
        className="absolute bottom-4 right-4 sm:bottom-6 sm:right-6 bg-white rounded-[14px] px-3.5 py-2 text-[12px] font-medium text-[#0B0F19] shadow-[0_14px_30px_rgba(60,45,20,0.14)] border border-black/[0.05] flex items-center gap-2 z-20"
        style={{
          animation: isReducedMotion ? 'none' : 'bobCard1 5s ease-in-out infinite 0.8s',
        }}
      >
        <div className="w-6 h-6 rounded-full bg-[#EEF2FF] flex items-center justify-center text-[#3555F0]">
          <Moon size={13} className="fill-[#3555F0]" />
        </div>
        <span>After hours · No voicemail</span>
      </div>
    </div>
  );
};

/* ========================================================================= */
/* CARD 2 MOCKUP: Job details card (4 rows + status dots) + Your rules pill  */
/* ========================================================================= */
const Card2Mockup: React.FC<{ accent: string; isReducedMotion: boolean }> = ({
  accent,
  isReducedMotion,
}) => {
  return (
    <div className="relative w-full h-full flex items-center justify-center p-4">
      <style>{`
        @keyframes bobCard2 {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
      `}</style>

      {/* Floating pill at top right: "Your rules ✓" */}
      <div
        className="absolute top-4 right-4 sm:top-6 sm:right-8 bg-white rounded-full px-3 py-1.5 text-[12px] font-medium text-[#0B0F19] shadow-[0_14px_30px_rgba(60,45,20,0.12)] border border-black/[0.05] flex items-center gap-1.5 z-20"
        style={{
          animation: isReducedMotion ? 'none' : 'bobCard2 5s ease-in-out infinite 0.5s',
        }}
      >
        <span>Your rules</span>
        <span className="text-[#C2490B] font-bold">✓</span>
      </div>

      {/* Main "Job details" card (width ~300px) */}
      <div
        className="w-[290px] sm:w-[310px] bg-white rounded-[22px] p-4 sm:p-5 shadow-[0_18px_40px_rgba(60,45,20,0.14)] border border-black/[0.05] relative z-10"
        style={{
          animation: isReducedMotion ? 'none' : 'bobCard2 5s ease-in-out infinite',
        }}
      >
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-black/[0.06]">
          <span className="text-[13px] font-semibold text-[#0B0F19]">Job details</span>
          <span className="text-[11px] font-medium text-[#6B7280]">Verified</span>
        </div>

        <div className="flex flex-col gap-2.5 text-[12px]">
          {/* Row 1: Job type */}
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Job type</span>
            <span className="font-medium text-[#0B0F19]">Roof leak</span>
          </div>

          {/* Row 2: Urgency */}
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Urgency</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FEF3C7] text-[#92400E]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
              Emergency
            </span>
          </div>

          {/* Row 3: Location */}
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Location</span>
            <span className="inline-flex items-center gap-1 text-[#047857] font-medium">
              <Check size={12} strokeWidth={3} />
              In service area
            </span>
          </div>

          {/* Row 4: Timeline */}
          <div className="flex items-center justify-between">
            <span className="text-[#6B7280]">Timeline</span>
            <span className="font-medium text-[#0B0F19]">This week</span>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ========================================================================= */
/* CARD 3 MOCKUP: Mini Week Calendar card + Synced to your calendar pill     */
/* ========================================================================= */
const Card3Mockup: React.FC<{ accent: string; isReducedMotion: boolean }> = ({
  accent,
  isReducedMotion,
}) => {
  return (
    <div className="relative w-full h-full flex items-center justify-center p-4">
      <style>{`
        @keyframes bobCard3 {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
      `}</style>

      {/* Main Mini Week Calendar (width ~320px) */}
      <div
        className="w-[290px] sm:w-[320px] bg-white rounded-[22px] p-4 shadow-[0_18px_40px_rgba(60,45,20,0.14)] border border-black/[0.05] relative z-10"
        style={{
          animation: isReducedMotion ? 'none' : 'bobCard3 5s ease-in-out infinite',
        }}
      >
        <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-black/[0.06]">
          <span className="text-[13px] font-semibold text-[#0B0F19]">This week</span>
          <span className="text-[11px] font-medium text-[#0F9D6B] bg-[#E8FAF1] px-2 py-0.5 rounded-full">
            Auto-booked
          </span>
        </div>

        {/* 5 Day Columns */}
        <div className="grid grid-cols-5 gap-1.5 text-center text-[11px] font-medium text-[#6B7280] mb-2">
          <span>Mon</span>
          <span className="text-[#0F9D6B] font-bold">Tue</span>
          <span>Wed</span>
          <span>Thu</span>
          <span>Fri</span>
        </div>

        {/* Calendar Grid Area with Tuesday Event */}
        <div className="relative h-[90px] rounded-[10px] bg-[#F9FAFB] border border-black/[0.04] p-1.5 flex flex-col justify-center">
          {/* Hour guide lines */}
          <div className="absolute inset-x-0 top-[30px] border-b border-black/[0.04]" />
          <div className="absolute inset-x-0 top-[60px] border-b border-black/[0.04]" />

          {/* Highlighted Booking Block */}
          <div className="relative z-10 mx-auto w-full max-w-[260px] bg-[#E8FAF1] border border-[#0F9D6B]/30 rounded-[8px] p-2 flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-[#0F9D6B] shrink-0" />
            <div className="flex flex-col text-left">
              <span className="text-[11px] font-bold text-[#0F9D6B] leading-tight">
                9:00 AM · Roof leak estimate
              </span>
              <span className="text-[10px] text-[#065F46]">Confirmed with Mark</span>
            </div>
          </div>
        </div>
      </div>

      {/* Floating pill below: "Synced to your calendar" with Calendar icon */}
      <div
        className="absolute bottom-3 left-4 sm:bottom-4 sm:left-6 bg-white rounded-full px-3 py-1.5 text-[12px] font-medium text-[#0B0F19] shadow-[0_14px_30px_rgba(60,45,20,0.12)] border border-black/[0.05] flex items-center gap-1.5 z-20"
        style={{
          animation: isReducedMotion ? 'none' : 'bobCard3 5s ease-in-out infinite 0.7s',
        }}
      >
        <Calendar size={13} className="text-[#0F9D6B]" />
        <span>Synced to your calendar</span>
      </div>
    </div>
  );
};

/* ========================================================================= */
/* CARD 4 MOCKUP: Animated Human-First Call-Routing Diagram                  */
/* ========================================================================= */

type RouteNodeId =
  | 'customer'
  | 'hours'
  | 'team'
  | 'stays'
  | 'closed'
  | 'ai'
  | 'person'
  | 'transfer'
  | 'message';

type RoutePathId =
  | 'pCustomerToHours'
  | 'pHoursToTeam'
  | 'pHoursToClosed'
  | 'pTeamToStays'
  | 'pTeamToAi'
  | 'pClosedToAi'
  | 'pAiToPerson'
  | 'pPersonToTransfer'
  | 'pPersonToMessage';

interface RouteSegmentSpec {
  pathId: RoutePathId;
  toNode: RouteNodeId;
  startT: number;
  endT: number;
}

interface ScenarioSpec {
  id: string;
  caption: string;
  durationMs: number;
  initialNode: RouteNodeId;
  segments: RouteSegmentSpec[];
  showToastAfterT: number | null;
}

const ROUTING_SCENARIOS: ScenarioSpec[] = [
  {
    id: 'after-hours-transfer',
    caption: 'After hours · Caller asks for a person',
    durationMs: 8600,
    initialNode: 'customer',
    segments: [
      { pathId: 'pCustomerToHours', toNode: 'hours', startT: 0.06, endT: 0.16 },
      { pathId: 'pHoursToClosed', toNode: 'closed', startT: 0.20, endT: 0.34 },
      { pathId: 'pClosedToAi', toNode: 'ai', startT: 0.38, endT: 0.52 },
      { pathId: 'pAiToPerson', toNode: 'person', startT: 0.56, endT: 0.65 },
      { pathId: 'pPersonToTransfer', toNode: 'transfer', startT: 0.69, endT: 0.82 },
    ],
    showToastAfterT: 0.81,
  },
  {
    id: 'open-hours-answered',
    caption: 'Open hours · Your team answers',
    durationMs: 6800,
    initialNode: 'customer',
    segments: [
      { pathId: 'pCustomerToHours', toNode: 'hours', startT: 0.08, endT: 0.22 },
      { pathId: 'pHoursToTeam', toNode: 'team', startT: 0.28, endT: 0.48 },
      { pathId: 'pTeamToStays', toNode: 'stays', startT: 0.54, endT: 0.74 },
    ],
    showToastAfterT: null,
  },
  {
    id: 'open-hours-fallback',
    caption: 'Open hours · Nobody picks up',
    durationMs: 8200,
    initialNode: 'customer',
    segments: [
      { pathId: 'pCustomerToHours', toNode: 'hours', startT: 0.06, endT: 0.16 },
      { pathId: 'pHoursToTeam', toNode: 'team', startT: 0.20, endT: 0.33 },
      { pathId: 'pTeamToAi', toNode: 'ai', startT: 0.37, endT: 0.52 },
      { pathId: 'pAiToPerson', toNode: 'person', startT: 0.56, endT: 0.65 },
      { pathId: 'pPersonToMessage', toNode: 'message', startT: 0.69, endT: 0.82 },
    ],
    showToastAfterT: 0.81,
  },
];

interface Point {
  x: number;
  y: number;
}

interface MeasuredDiagramGeometry {
  width: number;
  height: number;
  paths: Record<RoutePathId, string>;
  arrows: Record<RoutePathId, Point>;
}

function buildRoundedOrthogonalPath(pts: Point[], radius = 10): string {
  if (pts.length < 2) return '';
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);

    if (len1 < 0.5 || len2 < 0.5) {
      d += ` L ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
      continue;
    }

    const r = Math.min(radius, len1 * 0.48, len2 * 0.48);
    const sx = curr.x - (dx1 / len1) * r;
    const sy = curr.y - (dy1 / len1) * r;
    const ex = curr.x + (dx2 / len2) * r;
    const ey = curr.y + (dy2 / len2) * r;

    d += ` L ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

const Card4Mockup: React.FC<{ accent: string; isReducedMotion: boolean }> = ({
  isReducedMotion,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  const customerRef = useRef<HTMLDivElement>(null);
  const hoursRef = useRef<HTMLDivElement>(null);
  const teamRef = useRef<HTMLDivElement>(null);
  const staysRef = useRef<HTMLDivElement>(null);
  const closedRef = useRef<HTMLDivElement>(null);
  const aiRef = useRef<HTMLDivElement>(null);
  const personRef = useRef<HTMLDivElement>(null);
  const transferRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  const pathRefs = useRef<Partial<Record<RoutePathId, SVGPathElement | null>>>({});
  const pulseGroupRef = useRef<SVGGElement>(null);

  const [isInView, setIsInView] = useState(false);
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [activeStage, setActiveStage] = useState(0);
  const [showToast, setShowToast] = useState(isReducedMotion);
  const [geometry, setGeometry] = useState<MeasuredDiagramGeometry | null>(null);

  // Measure DOM node boxes to generate mathematically exact SVG paths
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const measure = () => {
      const nodes = {
        customer: customerRef.current,
        hours: hoursRef.current,
        team: teamRef.current,
        stays: staysRef.current,
        closed: closedRef.current,
        ai: aiRef.current,
        person: personRef.current,
        transfer: transferRef.current,
        message: messageRef.current,
      };

      if (Object.values(nodes).some((el) => !el)) return;

      const cRect = canvas.getBoundingClientRect();
      if (cRect.width < 10 || cRect.height < 10) return;

      const box = (el: HTMLDivElement) => {
        const r = el.getBoundingClientRect();
        return {
          left: r.left - cRect.left,
          right: r.right - cRect.left,
          top: r.top - cRect.top,
          bottom: r.bottom - cRect.top,
          width: r.width,
          height: r.height,
          cx: r.left - cRect.left + r.width / 2,
          cy: r.top - cRect.top + r.height / 2,
        };
      };

      const bCustomer = box(nodes.customer!);
      const bHours = box(nodes.hours!);
      const bTeam = box(nodes.team!);
      const bStays = box(nodes.stays!);
      const bClosed = box(nodes.closed!);
      const bAi = box(nodes.ai!);
      const bPerson = box(nodes.person!);
      const bTransfer = box(nodes.transfer!);
      const bMessage = box(nodes.message!);

      const mergeY = bAi.top - Math.max(9, Math.min(14, (bAi.top - Math.max(bTeam.bottom, bClosed.bottom)) * 0.26));
      const splitHoursY = bHours.bottom + Math.max(6, (bTeam.top - bHours.bottom) * 0.28);
      const splitPersonY = bPerson.bottom + Math.max(6, (bTransfer.top - bPerson.bottom) * 0.34);

      const teamLeftExitX = Math.max(bTeam.left + 16, Math.min(bTeam.cx - 8, bStays.cx));
      const teamRightExitX = bTeam.left + bTeam.width * 0.78;
      const aiLeftEntryX = bAi.cx - Math.min(22, bAi.width * 0.14);
      const aiRightEntryX = bAi.cx + Math.min(22, bAi.width * 0.14);

      const ptsCustomerToHours: Point[] = [
        { x: bCustomer.cx, y: bCustomer.bottom },
        { x: bHours.cx, y: bHours.top - 1 },
      ];
      const ptsHoursToTeam: Point[] = [
        { x: bHours.cx - 8, y: bHours.bottom },
        { x: bHours.cx - 8, y: splitHoursY },
        { x: bTeam.cx, y: splitHoursY },
        { x: bTeam.cx, y: bTeam.top - 1 },
      ];
      const ptsHoursToClosed: Point[] = [
        { x: bHours.cx + 8, y: bHours.bottom },
        { x: bHours.cx + 8, y: splitHoursY },
        { x: bClosed.cx, y: splitHoursY },
        { x: bClosed.cx, y: bClosed.top - 1 },
      ];
      const ptsTeamToStays: Point[] = [
        { x: teamLeftExitX, y: bTeam.bottom },
        ...(Math.abs(teamLeftExitX - bStays.cx) < 1.5
          ? [{ x: teamLeftExitX, y: bStays.top - 1 }]
          : [
              { x: teamLeftExitX, y: bTeam.bottom + Math.max(5, (bStays.top - bTeam.bottom) * 0.32) },
              { x: bStays.cx, y: bTeam.bottom + Math.max(5, (bStays.top - bTeam.bottom) * 0.32) },
              { x: bStays.cx, y: bStays.top - 1 },
            ]),
      ];
      const ptsTeamToAi: Point[] = [
        { x: teamRightExitX, y: bTeam.bottom },
        { x: teamRightExitX, y: mergeY },
        { x: aiLeftEntryX, y: mergeY },
        { x: aiLeftEntryX, y: bAi.top - 1 },
      ];
      const ptsClosedToAi: Point[] = [
        { x: bClosed.cx, y: bClosed.bottom },
        { x: bClosed.cx, y: mergeY },
        { x: aiRightEntryX, y: mergeY },
        { x: aiRightEntryX, y: bAi.top - 1 },
      ];
      const ptsAiToPerson: Point[] = [
        { x: bAi.cx, y: bAi.bottom },
        { x: bPerson.cx, y: bPerson.top - 1 },
      ];
      const ptsPersonToTransfer: Point[] = [
        { x: bPerson.cx - 8, y: bPerson.bottom },
        { x: bPerson.cx - 8, y: splitPersonY },
        { x: bTransfer.cx, y: splitPersonY },
        { x: bTransfer.cx, y: bTransfer.top - 1 },
      ];
      const ptsPersonToMessage: Point[] = [
        { x: bPerson.cx + 8, y: bPerson.bottom },
        { x: bPerson.cx + 8, y: splitPersonY },
        { x: bMessage.cx, y: splitPersonY },
        { x: bMessage.cx, y: bMessage.top - 1 },
      ];

      const next: MeasuredDiagramGeometry = {
        width: cRect.width,
        height: cRect.height,
        paths: {
          pCustomerToHours: buildRoundedOrthogonalPath(ptsCustomerToHours, 8),
          pHoursToTeam: buildRoundedOrthogonalPath(ptsHoursToTeam, 9),
          pHoursToClosed: buildRoundedOrthogonalPath(ptsHoursToClosed, 9),
          pTeamToStays: buildRoundedOrthogonalPath(ptsTeamToStays, 8),
          pTeamToAi: buildRoundedOrthogonalPath(ptsTeamToAi, 10),
          pClosedToAi: buildRoundedOrthogonalPath(ptsClosedToAi, 10),
          pAiToPerson: buildRoundedOrthogonalPath(ptsAiToPerson, 8),
          pPersonToTransfer: buildRoundedOrthogonalPath(ptsPersonToTransfer, 9),
          pPersonToMessage: buildRoundedOrthogonalPath(ptsPersonToMessage, 9),
        },
        arrows: {
          pCustomerToHours: ptsCustomerToHours[ptsCustomerToHours.length - 1],
          pHoursToTeam: ptsHoursToTeam[ptsHoursToTeam.length - 1],
          pHoursToClosed: ptsHoursToClosed[ptsHoursToClosed.length - 1],
          pTeamToStays: ptsTeamToStays[ptsTeamToStays.length - 1],
          pTeamToAi: ptsTeamToAi[ptsTeamToAi.length - 1],
          pClosedToAi: ptsClosedToAi[ptsClosedToAi.length - 1],
          pAiToPerson: ptsAiToPerson[ptsAiToPerson.length - 1],
          pPersonToTransfer: ptsPersonToTransfer[ptsPersonToTransfer.length - 1],
          pPersonToMessage: ptsPersonToMessage[ptsPersonToMessage.length - 1],
        },
      };

      setGeometry((prev) => {
        if (
          prev &&
          Math.abs(prev.width - next.width) < 0.5 &&
          Math.abs(prev.height - next.height) < 0.5 &&
          prev.paths.pClosedToAi === next.paths.pClosedToAi &&
          prev.paths.pPersonToTransfer === next.paths.pPersonToTransfer
        ) {
          return prev;
        }
        return next;
      });
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(canvas);
    window.addEventListener('resize', measure);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Observe card panel visibility to run animation only while visible
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        setIsInView(entry.isIntersecting);
      },
      { threshold: 0.2 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // 60fps SVG pulse dot motion with discrete milestone updates (~5/scenario)
  useEffect(() => {
    if (isReducedMotion) {
      setScenarioIdx(0);
      setActiveStage(ROUTING_SCENARIOS[0].segments.length);
      setShowToast(true);
      if (pulseGroupRef.current) {
        pulseGroupRef.current.setAttribute('opacity', '0');
      }
      return;
    }

    if (!isInView || !geometry) {
      if (pulseGroupRef.current) {
        pulseGroupRef.current.setAttribute('opacity', '0');
      }
      return;
    }

    let rafId = 0;
    let currentIdx = 0;
    let elapsedInScenario = 0;
    let lastTimestamp = performance.now();
    let lastStage = 0;
    let lastToast = false;

    setScenarioIdx(0);
    setActiveStage(0);
    setShowToast(false);

    const tick = (now: number) => {
      const dt = Math.min(now - lastTimestamp, 80);
      lastTimestamp = now;
      elapsedInScenario += dt;

      let scenario = ROUTING_SCENARIOS[currentIdx];
      if (elapsedInScenario >= scenario.durationMs) {
        elapsedInScenario = elapsedInScenario % scenario.durationMs;
        currentIdx = (currentIdx + 1) % ROUTING_SCENARIOS.length;
        scenario = ROUTING_SCENARIOS[currentIdx];
        lastStage = -1;
        lastToast = false;
        setScenarioIdx(currentIdx);
        setShowToast(false);
      }

      const t = elapsedInScenario / scenario.durationMs;

      // Discrete stage progress (only updates React state on milestone crossings)
      let stage = 0;
      for (let i = 0; i < scenario.segments.length; i++) {
        if (t >= scenario.segments[i].endT) {
          stage = i + 1;
        }
      }
      if (stage !== lastStage) {
        lastStage = stage;
        setActiveStage(stage);
      }

      const nextToast =
        scenario.showToastAfterT !== null && t >= scenario.showToastAfterT;
      if (nextToast !== lastToast) {
        lastToast = nextToast;
        setShowToast(nextToast);
      }

      // Continuous 60fps DOM transform for glowing pulse dot along active SVG path
      const pulseEl = pulseGroupRef.current;
      if (pulseEl) {
        const activeSeg = scenario.segments.find(
          (seg) => t >= seg.startT && t <= seg.endT
        );
        if (activeSeg) {
          const pathEl = pathRefs.current[activeSeg.pathId];
          if (pathEl) {
            const totalLen = pathEl.getTotalLength();
            if (totalLen > 1) {
              const localP = Math.min(
                1,
                Math.max(0, (t - activeSeg.startT) / (activeSeg.endT - activeSeg.startT))
              );
              const pt = pathEl.getPointAtLength(localP * totalLen);
              pulseEl.setAttribute(
                'transform',
                `translate(${pt.x.toFixed(1)}, ${pt.y.toFixed(1)})`
              );
              pulseEl.setAttribute('opacity', '1');
            }
          }
        } else {
          pulseEl.setAttribute('opacity', '0');
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isReducedMotion, isInView, geometry]);

  const currentScenario = ROUTING_SCENARIOS[isReducedMotion ? 0 : scenarioIdx];

  // Compute which nodes & paths are currently lit up to 100%
  const litNodes = new Set<RouteNodeId>([currentScenario.initialNode]);
  const litPaths = new Set<RoutePathId>();

  const stageLimit = isReducedMotion
    ? currentScenario.segments.length
    : activeStage;

  for (let i = 0; i < currentScenario.segments.length; i++) {
    const seg = currentScenario.segments[i];
    if (i < stageLimit) {
      litPaths.add(seg.pathId);
      litNodes.add(seg.toNode);
    } else if (i === stageLimit && !isReducedMotion) {
      // Light up current traveling line segment immediately
      litPaths.add(seg.pathId);
    }
  }

  const isTransferActive = litNodes.has('transfer');

  const nodeCardClass = (active: boolean, extra = '') =>
    `relative z-10 rounded-[13px] sm:rounded-[14px] transition-all duration-350 border ${
      active
        ? 'opacity-100 border-[#7C3AED]/45 shadow-[0_10px_24px_rgba(124,58,237,0.13)]'
        : 'opacity-[0.48] border-[#14122B]/[0.08] shadow-[0_4px_14px_rgba(60,45,20,0.06)]'
    } ${extra}`;

  const pillDecisionClass = (active: boolean) =>
    `relative z-10 inline-flex items-center justify-center rounded-full px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10.5px] sm:text-[11px] font-semibold border transition-all duration-350 ${
      active
        ? 'opacity-100 bg-white text-[#14122B] border-[#7C3AED]/45 shadow-[0_6px_16px_rgba(124,58,237,0.12)]'
        : 'opacity-[0.52] bg-white/95 text-[#14122B] border-[#14122B]/10 shadow-xs'
    }`;

  const renderPath = (id: RoutePathId) => {
    if (!geometry) return null;
    const d = geometry.paths[id];
    const arrowPt = geometry.arrows[id];
    const active = litPaths.has(id);

    return (
      <g
        key={id}
        style={{
          opacity: active ? 1 : 0.45,
          transition: isReducedMotion ? 'none' : 'opacity 320ms ease',
        }}
      >
        <path
          ref={(el) => {
            pathRefs.current[id] = el;
          }}
          d={d}
          fill="none"
          stroke={active ? '#7C3AED' : '#C9B8F5'}
          strokeWidth={active ? 2 : 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={`M ${(arrowPt.x - 3.6).toFixed(1)} ${(arrowPt.y - 4.4).toFixed(1)} L ${arrowPt.x.toFixed(1)} ${arrowPt.y.toFixed(1)} L ${(arrowPt.x + 3.6).toFixed(1)} ${(arrowPt.y - 4.4).toFixed(1)}`}
          fill="none"
          stroke={active ? '#7C3AED' : '#C9B8F5'}
          strokeWidth={active ? 1.9 : 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  };

  return (
    <div
      ref={panelRef}
      className="relative w-full h-full flex flex-col justify-between px-3 py-2.5 sm:px-5 sm:py-3"
    >
      <style>{`
        @keyframes handoffRingPulse {
          0% { transform: scale(0.95); opacity: 0.75; }
          100% { transform: scale(1.65); opacity: 0; }
        }
      `}</style>

      {/* Top Scenario Caption Pill */}
      <div className="relative z-20 flex items-center justify-center shrink-0">
        <div className="inline-flex items-center gap-2 px-3 py-0.5 sm:py-1 rounded-full bg-white/95 border border-[#7C3AED]/20 shadow-[0_6px_18px_rgba(60,45,20,0.07)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#7C3AED] shrink-0" />
          <span
            key={currentScenario.id}
            className="text-[11px] sm:text-[11.5px] font-medium text-[#14122B] whitespace-nowrap"
          >
            {currentScenario.caption}
          </span>
        </div>
      </div>

      {/* Main 4-Row Routing Diagram Canvas */}
      <div
        ref={canvasRef}
        className="relative flex-1 w-full max-w-[560px] mx-auto flex flex-col items-center justify-center py-1"
      >
        {/* SVG Connectors + Animated Pulse Dot */}
        {geometry && (
          <svg
            width={geometry.width}
            height={geometry.height}
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            className="absolute inset-0 pointer-events-none z-0 overflow-visible"
            aria-hidden="true"
          >
            {(
              [
                'pCustomerToHours',
                'pHoursToTeam',
                'pHoursToClosed',
                'pTeamToStays',
                'pTeamToAi',
                'pClosedToAi',
                'pAiToPerson',
                'pPersonToTransfer',
                'pPersonToMessage',
              ] as RoutePathId[]
            ).map(renderPath)}

            {!isReducedMotion && (
              <g ref={pulseGroupRef} opacity="0">
                <circle r="7.5" fill="#7C3AED" fillOpacity="0.22" />
                <circle r="4" fill="#7C3AED" />
                <circle r="1.6" fill="#FFFFFF" />
              </g>
            )}
          </svg>
        )}

        {/* ROW 1: Customer calls */}
        <div
          ref={customerRef}
          className={nodeCardClass(
            litNodes.has('customer'),
            'bg-white px-3 py-1.5 sm:px-4 sm:py-1.5 flex items-center gap-2.5'
          )}
        >
          <div className="w-6 h-6 rounded-full bg-[#F5EEFF] text-[#7C3AED] flex items-center justify-center shrink-0">
            <Phone size={12} strokeWidth={2.2} />
          </div>
          <div className="text-left">
            <div className="text-[12px] sm:text-[12.5px] font-semibold text-[#14122B] leading-tight">
              Customer calls
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#645E7A] leading-tight mt-0.5">
              Your existing business number
            </div>
          </div>
        </div>

        {/* SPLIT 1: Business hours? */}
        <div ref={hoursRef} className={`mt-2 sm:mt-2.5 ${pillDecisionClass(litNodes.has('hours'))}`}>
          Business hours?
        </div>

        {/* ROW 2: Open hours | Closed hours */}
        <div className="w-full grid grid-cols-2 gap-2.5 sm:gap-5 mt-2 sm:mt-2.5 items-start">
          {/* LEFT LANE: Open hours -> Rings your team first -> Stays with team / No answer */}
          <div className="flex flex-col items-center">
            <span
              className={`relative z-10 inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold mb-1.5 transition-opacity duration-300 ${
                litPaths.has('pHoursToTeam')
                  ? 'opacity-100 bg-[#EDE3FF] text-[#7C3AED]'
                  : 'opacity-65 bg-[#EFE7FF] text-[#7C3AED]'
              }`}
            >
              Open hours
            </span>

            <div
              ref={teamRef}
              className={nodeCardClass(
                litNodes.has('team'),
                'bg-white w-full max-w-[210px] px-2.5 py-1.5 sm:px-3 sm:py-1.5 flex items-center gap-2'
              )}
            >
              <div className="w-6 h-6 rounded-full bg-[#F5EEFF] text-[#7C3AED] flex items-center justify-center shrink-0">
                <Users size={12} strokeWidth={2.2} />
              </div>
              <span className="text-[11px] sm:text-[12px] font-semibold text-[#14122B] leading-tight text-left">
                Rings your team first
              </span>
            </div>

            {/* Sub-outcomes below Rings your team first */}
            <div className="w-full max-w-[225px] flex items-start justify-between gap-1.5 mt-2">
              <div className="flex flex-col items-center flex-1 min-w-0">
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded-full text-[10.5px] font-medium mb-1 bg-[#F3EEE6] transition-opacity duration-300 ${
                    litPaths.has('pTeamToStays')
                      ? 'opacity-100 text-[#7C3AED]'
                      : 'opacity-70 text-[#645E7A]'
                  }`}
                >
                  Answered
                </span>
                <div
                  ref={staysRef}
                  className={nodeCardClass(
                    litNodes.has('stays'),
                    'bg-white px-2 py-1 sm:px-2.5 sm:py-1 text-center w-full'
                  )}
                >
                  <span className="text-[10.5px] sm:text-[11px] font-semibold text-[#14122B] leading-tight block sm:whitespace-nowrap">
                    Stays with your team
                  </span>
                </div>
              </div>

              <div className="w-[33%] sm:w-[34%] flex flex-col items-center pt-0.5 shrink-0">
                <span
                  className={`relative z-10 px-1.5 py-0.5 rounded-full text-[10.5px] font-medium bg-[#F3EEE6] whitespace-nowrap transition-opacity duration-300 ${
                    litPaths.has('pTeamToAi')
                      ? 'opacity-100 text-[#7C3AED]'
                      : 'opacity-70 text-[#645E7A]'
                  }`}
                >
                  No answer
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT LANE: Closed hours -> Evenings, weekends, holidays */}
          <div className="flex flex-col items-center">
            <span
              className={`relative z-10 inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold mb-1.5 transition-opacity duration-300 ${
                litPaths.has('pHoursToClosed')
                  ? 'opacity-100 bg-[#EDE3FF] text-[#7C3AED]'
                  : 'opacity-65 bg-[#EFE7FF] text-[#7C3AED]'
              }`}
            >
              Closed hours
            </span>

            <div
              ref={closedRef}
              className={nodeCardClass(
                litNodes.has('closed'),
                'bg-white w-full max-w-[232px] px-2.5 py-1.5 sm:px-3 sm:py-1.5 flex items-center gap-2'
              )}
            >
              <div className="w-6 h-6 rounded-full bg-[#F5EEFF] text-[#7C3AED] flex items-center justify-center shrink-0">
                <Clock size={12} strokeWidth={2.2} />
              </div>
              <span className="text-[11px] sm:text-[12px] font-semibold text-[#14122B] leading-tight text-left">
                Evenings, weekends, holidays
              </span>
            </div>
          </div>
        </div>

        {/* ROW 3: Appsian AI answers (Merged center node) */}
        <div
          ref={aiRef}
          className={`mt-2 sm:mt-2.5 ${nodeCardClass(
            litNodes.has('ai'),
            'bg-[#FAF6FF] px-3.5 py-1.5 sm:px-4 sm:py-1.5 flex items-center gap-2.5'
          )}`}
        >
          <div className="w-6 h-6 rounded-full bg-[#EDE3FF] text-[#7C3AED] flex items-center justify-center shrink-0">
            <Sparkles size={12} strokeWidth={2.2} />
          </div>
          <div className="text-left">
            <div className="text-[12px] sm:text-[12.5px] font-semibold text-[#14122B] leading-tight">
              Appsian AI answers
            </div>
            <div className="text-[10.5px] sm:text-[11px] text-[#645E7A] leading-tight mt-0.5">
              Answers · Qualifies · Books
            </div>
          </div>
        </div>

        {/* SPLIT 2: Caller needs a person? */}
        <div ref={personRef} className={`mt-2 sm:mt-2.5 ${pillDecisionClass(litNodes.has('person'))}`}>
          Caller needs a person?
        </div>

        {/* ROW 4: Transfers to you | AI takes a message */}
        <div className="w-full grid grid-cols-2 gap-2.5 sm:gap-5 mt-2 items-start">
          {/* LEFT OUTCOME: Transfers to you (Hero node) */}
          <div className="flex flex-col items-center">
            <span
              className={`relative z-10 px-2 py-0.5 rounded-full text-[10.5px] font-semibold mb-1.5 bg-[#EFE7FF] text-[#7C3AED] transition-opacity duration-300 ${
                litPaths.has('pPersonToTransfer') ? 'opacity-100' : 'opacity-65'
              }`}
            >
              Someone's free
            </span>

            <div
              ref={transferRef}
              className={nodeCardClass(
                isTransferActive,
                `w-full max-w-[230px] min-h-[44px] sm:min-h-[46px] px-2.5 py-1.5 sm:px-3 sm:py-1.5 flex items-center gap-2 ${
                  isTransferActive
                    ? 'bg-white ring-1 ring-[#7C3AED]/20'
                    : 'bg-white'
                }`
              )}
            >
              <div className="relative flex items-center justify-center shrink-0">
                {isTransferActive && !isReducedMotion && (
                  <span
                    className="absolute w-6 h-6 rounded-full border-2 border-[#7C3AED]/45"
                    style={{
                      animation:
                        'handoffRingPulse 1.8s cubic-bezier(0, 0.2, 0.8, 1) infinite',
                    }}
                  />
                )}
                <div
                  className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition-colors duration-300 ${
                    isTransferActive
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#F5EEFF] text-[#7C3AED]'
                  }`}
                >
                  <PhoneCall size={12} strokeWidth={2.2} />
                </div>
              </div>
              <div className="text-left min-w-0">
                <div className="text-[11px] sm:text-[12.5px] font-semibold text-[#14122B] leading-tight sm:whitespace-nowrap">
                  {isTransferActive ? 'Transferring to you…' : 'Transfers to you'}
                </div>
                <div className="text-[10.5px] text-[#645E7A] leading-tight mt-0.5 sm:whitespace-nowrap">
                  {isTransferActive ? 'Mark · (555) 234-8901' : 'Live handoff to you'}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT OUTCOME: AI takes a message */}
          <div className="flex flex-col items-center">
            <span
              className={`relative z-10 px-2 py-0.5 rounded-full text-[10.5px] font-semibold mb-1.5 bg-white/95 border border-[#14122B]/[0.06] transition-opacity duration-300 ${
                litPaths.has('pPersonToMessage')
                  ? 'opacity-100 text-[#7C3AED]'
                  : 'opacity-70 text-[#645E7A]'
              }`}
            >
              Nobody free
            </span>

            <div
              ref={messageRef}
              className={nodeCardClass(
                litNodes.has('message'),
                'bg-white w-full max-w-[230px] min-h-[44px] sm:min-h-[46px] px-2.5 py-1.5 sm:px-3 sm:py-1.5 flex items-center gap-2'
              )}
            >
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#F5EEFF] text-[#7C3AED] flex items-center justify-center shrink-0">
                <MessageSquare size={12} strokeWidth={2.2} />
              </div>
              <div className="text-left min-w-0">
                <div className="text-[11px] sm:text-[12.5px] font-semibold text-[#14122B] leading-tight">
                  AI takes a message
                </div>
                <div className="text-[10.5px] text-[#645E7A] leading-tight mt-0.5">
                  Captures details for callback
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Right Floating Toast: "Call summary sent to your phone" */}
      <div className="relative z-20 h-[32px] sm:h-[34px] w-full flex items-center justify-end shrink-0 mt-1">
        <div
          className={`bg-white rounded-[12px] px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-[11.5px] font-medium text-[#14122B] shadow-[0_10px_24px_rgba(60,45,20,0.12)] border border-black/[0.06] flex items-center gap-2 transition-all duration-400 ${
            showToast
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-2 pointer-events-none'
          }`}
        >
          <div className="w-5 h-5 rounded-full bg-[#F5EEFF] flex items-center justify-center text-[#7C3AED] shrink-0">
            <MessageSquare size={11} />
          </div>
          <span>Call summary sent to your phone</span>
        </div>
      </div>
    </div>
  );
};
