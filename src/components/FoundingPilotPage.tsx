import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { track } from '@vercel/analytics';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileCheck2,
  Gift,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Video,
} from 'lucide-react';
import { HeroCurtainBackground } from './HeroCurtainBackground';
import { AppsianMark } from './AppsianLogo';
import { SectionTag } from './SectionTag';
import { Headline } from './design-system';
import { Footer } from './Footer';
import { navigate } from '../lib/navigate';
import { trackPublicFunnelEvent } from '../lib/resources';
import { initGlitterTiles } from '../lib/glitterTiles';
import {
  clearStoredReferralCode,
  getStoredReferralCode,
  normalizeReferralCodeClient,
  saveStoredReferralCode,
  validateReferralCodeApi,
} from '../lib/referral';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const BOOKING_PILOT_URL = '/booking?booking_type=founding_pilot&source=founding_pilot_page';

const OFFER_HIGHLIGHTS = [
  '30-day pilot',
  'No setup fee',
  'No monthly management fee',
  'Only pay actual AI and phone usage',
];

const WHY_OFFERING_SITUATIONS = [
  {
    title: 'When engineers are out on jobs',
    description:
      'Calls are answered while your team is on tools, up a ladder, or on-site instead of ringing out.',
  },
  {
    title: 'When the owner is driving or unavailable',
    description:
      'Enquiries are logged cleanly without pulling over mid-journey or chasing missed voicemails later.',
  },
  {
    title: 'When multiple calls arrive at once',
    description:
      'Overflow calls routed to your AI receptionist are answered promptly rather than hitting engaged tones.',
  },
  {
    title: 'When customers call outside normal working hours',
    description:
      'Evening and weekend callers get clear answers from your approved business details and leave job enquiries.',
  },
  {
    title: 'When nobody is available to answer the phone',
    description:
      'Every routed call receives a consistent greeting, structured question handling, and reliable enquiry capture.',
  },
];

const PILOT_STEPS = [
  {
    step: '01',
    label: 'Step 1 — Discovery & Onboarding',
    description:
      'We learn about your business, services, service areas, common customer questions, and how you currently handle incoming calls.',
  },
  {
    step: '02',
    label: 'Step 2 — Build & Setup',
    description:
      'We configure your AI receptionist around your business information and agreed call-handling requirements. We also configure the required phone routing.',
  },
  {
    step: '03',
    label: 'Step 3 — Go Live for 30 Days',
    note: '30-day clock starts once approved & live',
    description:
      'Your AI receptionist starts handling calls routed to it. You can experience how it answers callers, collects enquiries, and handles conversations. The 30-day pilot period starts when the receptionist is approved and goes live.',
  },
  {
    step: '04',
    label: 'Step 4 — Review Your Results',
    description:
      "At the end of the pilot, we'll review how it performed, discuss your experience, and decide whether continuing makes sense for your business.",
  },
];

const WHATS_INCLUDED_ITEMS = [
  'A personalised AI receptionist configured for your business.',
  'Business-specific information and FAQ configuration.',
  'Agreed call-handling and enquiry collection flows.',
  'Phone integration and routing configuration.',
  'Testing before going live.',
  '30 days of live usage.',
  'Access to available call records and reporting.',
  'Support with reasonable adjustments during the pilot.',
];

const PRICING_ROWS: Array<{
  item: string;
  cost: string;
  anchoredCost?: string;
  waived: boolean;
}> = [
  { item: 'Initial setup', anchoredCost: '€1,000', cost: '€0', waived: true },
  { item: 'Monthly management fee', anchoredCost: '€300/mo', cost: '€0', waived: true },
  { item: 'Actual AI usage', cost: 'Paid by the client', waived: false },
  { item: 'Actual phone/telephony usage', cost: 'Paid by the client', waived: false },
];

const CLIENT_REQUIREMENTS = [
  'Basic business and service information.',
  'Service areas and operating hours.',
  'Answers to common customer questions.',
  'Preferred contact and call-transfer details, where applicable.',
  'Any specific instructions for handling enquiries.',
  'Cooperation during testing and feedback.',
];

const REFERRAL_REWARD_CARDS = [
  {
    tier: 'Refer 1 Business',
    reward: 'Earn 1 extra month.',
    total: '60 days total pilot access',
    detail: '30-day pilot + 1 earned month',
  },
  {
    tier: 'Refer 2 Businesses',
    reward: 'Earn 2 extra months.',
    total: '90 days total pilot access',
    detail: '30-day pilot + 2 earned months',
  },
  {
    tier: 'Refer 3 Businesses',
    reward: 'Earn 3 extra months.',
    total: '120 days total pilot access',
    detail: '30-day pilot + 3 earned months',
  },
  {
    tier: 'Refer More',
    reward: 'Keep earning one additional month for every successful referral.',
    total: 'Unlimited pilot extensions',
    detail: 'No maximum limit (+30 days each)',
  },
];

const REFERRAL_HOW_IT_WORKS_STEPS = [
  {
    step: 'Step 1',
    title: 'Step 1 — Share Your Referral Link',
    description:
      "Once your Founding Pilot application is approved, you'll receive your personal referral link. Share it with other trade business owners.",
  },
  {
    step: 'Step 2',
    title: 'Step 2 — They Join the Pilot',
    description:
      'When another business applies through your link, their application is connected to your referral. They receive one month of Founding Pilot access, subject to acceptance and onboarding.',
  },
  {
    step: 'Step 3',
    title: 'Step 3 — You Earn Another Month',
    description:
      'Once their AI receptionist is approved and goes live, you receive another month of pilot access. Every additional successful referral earns another month.',
  },
];

interface PilotFaqItem {
  id: string;
  question: string;
  answer: string;
}

const PILOT_FAQS_LEFT: PilotFaqItem[] = [
  {
    id: 'pfaq-1',
    question: 'Is the 30-day pilot completely free?',
    answer:
      'No. While we waive the initial setup fee (€1,000 → €0) and monthly management fee (€300/mo → €0) for 30 days, you pay the actual AI processing and phone/telephony usage generated by your receptionist. Exact applicable usage rates are explained and agreed before anything goes live.',
  },
  {
    id: 'pfaq-2',
    question: 'Do I approve everything before my receptionist goes live?',
    answer:
      'Yes. We build and test your AI receptionist together first. You must review and approve the call flow, approved responses, and phone routing before live calls are routed to it. Your 30-day pilot period only starts once approved and live.',
  },
  {
    id: 'pfaq-3',
    question: 'Can it work with my existing business phone setup?',
    answer:
      'Yes — during Discovery & Onboarding and Build & Setup, we review your current phone setup and configure the required phone routing or forwarding so calls route cleanly according to the agreed rules.',
  },
  {
    id: 'pfaq-4',
    question: 'Will the AI receptionist guarantee new jobs or revenue?',
    answer:
      'No. We never promise guaranteed jobs or revenue. The AI receptionist handles calls routed to it, answers configured questions, collects customer details, and captures enquiries according to your agreed setup so fewer calls go unanswered.',
  },
  {
    id: 'pfaq-5',
    question: 'Can we make changes if callers ask something unexpected?',
    answer:
      'Yes. Reasonable adjustments to your FAQ answers, enquiry prompts, and agreed call-handling flow are included throughout the 30-day pilot period.',
  },
];

const PILOT_FAQS_RIGHT: PilotFaqItem[] = [
  {
    id: 'pfaq-6',
    question: 'Am I automatically charged or moved onto a paid plan after 30 days?',
    answer:
      'No. There is no automatic subscription, auto-renewal, or surprise billing at the end of the 30 days. We review your results together and you decide whether continuing makes sense.',
  },
  {
    id: 'pfaq-7',
    question: 'What happens if I decide to continue after the pilot?',
    answer:
      'Continuing onto a paid plan is completely manual. If you decide to keep using Appsian AI, you manually select a plan, complete payment, and finish account verification and activation.',
  },
  {
    id: 'pfaq-8',
    question: 'What do you ask for in return for waiving setup and management fees?',
    answer:
      'In exchange for the waived setup and monthly management fees during the 30-day pilot, if you have a genuine positive experience with the service, we ask for an honest short video testimonial sharing your real experience.',
  },
  {
    id: 'pfaq-9',
    question: 'Which UK businesses is the Founding Pilot suited for?',
    answer:
      'It is designed for UK trade and local service businesses — including plumbing, heating, HVAC, roofing, electrical, drainage, and similar contractors — that receive regular incoming customer calls.',
  },
];

export const FoundingPilotPage: React.FC = () => {
  const reduceMotion = useReducedMotion();
  const [openFaqId, setOpenFaqId] = useState<string | null>('pfaq-1');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [activeRefCode, setActiveRefCode] = useState<string>('');
  const [invalidUrlRefWarning, setInvalidUrlRefWarning] = useState<boolean>(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(target) &&
        menuButtonRef.current &&
        !menuButtonRef.current.contains(target)
      ) {
        setMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    window.scrollTo(0, 0);
    initGlitterTiles();

    let cancelled = false;
    const inspectReferral = async () => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      const urlRefRaw = params.get('ref');
      const storedRef = getStoredReferralCode();
      const candidate = normalizeReferralCodeClient(urlRefRaw || storedRef);
      if (!candidate) return;

      const result = await validateReferralCodeApi(candidate);
      if (cancelled) return;
      if (result.valid && result.code) {
        saveStoredReferralCode(result.code);
        setActiveRefCode(result.code);
        setInvalidUrlRefWarning(false);
      } else if (urlRefRaw && urlRefRaw.trim()) {
        // Explicit invalid/inactive referral parameter in URL
        clearStoredReferralCode();
        setActiveRefCode('');
        setInvalidUrlRefWarning(true);
      } else if (storedRef) {
        clearStoredReferralCode();
        setActiveRefCode('');
      }
    };
    inspectReferral();

    const prevTitle = document.title;
    const descEl = document.querySelector('meta[name="description"]');
    const prevDesc = descEl?.getAttribute('content') || '';

    document.title = '30-Day Founding Pilot for UK Trade Businesses | Appsian AI';
    if (descEl) {
      descEl.setAttribute(
        'content',
        'Try an AI receptionist in your UK trade business for 30 days. €0 setup fee (usually €1,000) and €0 monthly management fee (usually €300/mo) — only pay actual AI and phone usage.'
      );
    }

    try {
      track('founding_pilot_view', { path: '/founding-pilot' });
    } catch {
      // ignore client analytics failure
    }
    trackPublicFunnelEvent({ page: 'founding-pilot', eventType: 'view' });

    return () => {
      cancelled = true;
      document.title = prevTitle;
      if (descEl && prevDesc) {
        descEl.setAttribute('content', prevDesc);
      }
    };
  }, []);

  const handleContinueToBooking = (location: string) => {
    try {
      track('founding_pilot_cta_click', { location });
    } catch {
      // ignore analytics errors
    }
    trackPublicFunnelEvent({
      page: 'founding-pilot',
      eventType: 'cta_click',
      location,
    });
    const targetUrl = activeRefCode
      ? `${BOOKING_PILOT_URL}&ref=${encodeURIComponent(activeRefCode)}`
      : BOOKING_PILOT_URL;
    navigate(targetUrl);
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const renderFaqRow = (item: PilotFaqItem) => {
    const isOpen = openFaqId === item.id;
    return (
      <div
        key={item.id}
        className="w-full bg-white border border-[rgba(11,11,15,0.08)] rounded-[14px] transition-all duration-200 overflow-hidden shadow-1 hover:shadow-2"
      >
        <button
          type="button"
          onClick={() => setOpenFaqId((prev) => (prev === item.id ? null : item.id))}
          className="w-full min-h-[60px] sm:min-h-[70px] px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-inset"
          aria-expanded={isOpen}
        >
          <span className="text-[14.5px] sm:text-[16px] font-display font-[500] text-[#0B0B0F] pr-3 sm:pr-4 leading-snug">
            {item.question}
          </span>
          <div className="w-7 h-7 rounded-[8px] bg-[#EEF0F2] flex items-center justify-center shrink-0 text-[#0B0B0F] transition-all duration-200">
            {isOpen ? (
              <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
            ) : (
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            )}
          </div>
        </button>

        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="px-5 sm:px-6 pb-5 pt-2 text-[14px] leading-[23px] text-[#5B5F68] font-sans border-t border-[rgba(11,11,15,0.04)]">
                {item.answer}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col relative overflow-x-clip font-sans">
      {/* =================================================================
          TOP FLOATING NAVIGATION BAR (Matches site Navbar 3-zone layout)
         ================================================================= */}
      <header role="banner" aria-label="Top Navigation" className="fixed top-0 left-0 right-0 w-full z-50 pointer-events-none">
        <div className="header-row">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="header-logo-group flex items-center gap-[9px] cursor-pointer select-none border-0 bg-transparent p-0 text-left group focus-visible:outline-2 focus-visible:outline-[#2563eb] focus-visible:outline-offset-[3px] rounded-[8px]"
            aria-label="Appsian Home"
          >
            <div className="transition-transform duration-200 group-hover:scale-105">
              <AppsianMark size={24} fill="#0b1530" />
            </div>
            <span className="text-[18px] font-bold tracking-[-0.02em] text-[#0b1530] leading-none whitespace-nowrap shrink-0">
              Appsian
            </span>
          </button>

          <nav aria-label="Pilot Page Navigation" className="header-nav">
            <a
              href="#why-pilot"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('why-pilot');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Why This Pilot
            </a>
            <a
              href="#how-pilot-works"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('how-pilot-works');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#pilot-referrals"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pilot-referrals');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Referral Rewards
            </a>
            <a
              href="#pilot-pricing"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pilot-pricing');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Pricing &amp; Usage
            </a>
            <a
              href="#pilot-faq"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pilot-faq');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              FAQ
            </a>
          </nav>

          <div className="header-desktop-cta">
            <button
              type="button"
              onClick={() => handleContinueToBooking('navbar')}
              className="btn-premium btn-premium--dark h-[38px] px-[16px] rounded-[10px] text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563eb] focus-visible:outline-offset-[3px]"
            >
              <span>Continue to Booking</span>
              <ArrowRight className="btn-arrow w-[14px] h-[14px] text-white" strokeWidth={2.2} />
            </button>
          </div>

          <div className="header-mobile-controls">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="w-[40px] h-[40px] min-w-[40px] rounded-[10px] border border-[rgba(11,21,48,0.12)] bg-[#f8fafc] flex items-center justify-center cursor-pointer"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="#0b1530" strokeWidth="2" strokeLinecap="round">
                {mobileMenuOpen ? (
                  <>
                    <line x1="4" y1="4" x2="14" y2="14" />
                    <line x1="14" y1="4" x2="4" y2="14" />
                  </>
                ) : (
                  <>
                    <line x1="3" y1="6" x2="15" y2="6" />
                    <line x1="3" y1="12" x2="15" y2="12" />
                  </>
                )}
              </svg>
            </button>
          </div>

          {mobileMenuOpen && (
            <div
              ref={mobileMenuRef}
              className="absolute right-0 top-[64px] z-50 w-[min(260px,calc(100vw-24px))] bg-white rounded-[18px] shadow-[0_14px_36px_rgba(11,21,48,0.16)] p-2 border border-[rgba(11,21,48,0.08)] flex flex-col pointer-events-auto"
            >
              <button
                type="button"
                onClick={() => scrollToSection('why-pilot')}
                className="min-h-[44px] flex items-center text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                Why This Pilot
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('how-pilot-works')}
                className="min-h-[44px] flex items-center text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pilot-referrals')}
                className="min-h-[44px] flex items-center text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                Referral Rewards
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pilot-pricing')}
                className="min-h-[44px] flex items-center text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                Pricing &amp; Usage
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pilot-faq')}
                className="min-h-[44px] flex items-center text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                FAQ
              </button>
              <div className="h-[1px] bg-slate-100 my-1.5" />
              <button
                type="button"
                onClick={() => handleContinueToBooking('mobile_menu')}
                className="btn-premium btn-premium--dark w-full h-[44px] px-4 rounded-[10px] text-[13.5px] font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Continue to Booking</span>
                <ArrowRight className="w-3.5 h-3.5 text-white" strokeWidth={2.2} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* =================================================================
          SECTION 1: OFFER LANDING HERO (Matches Hero.tsx Luminous Curtain)
         ================================================================= */}
      <section
        className="relative z-20 w-full overflow-hidden rounded-b-[24px] sm:rounded-b-[28px] md:rounded-b-[48px] pt-[84px] sm:pt-[108px] md:pt-[128px] pb-12 sm:pb-14 md:pb-20 px-4 sm:px-6"
        style={{ backgroundColor: '#F5F6F8' }}
      >
        <HeroCurtainBackground flip />

        <div className="relative z-10 w-full max-w-[1180px] mx-auto">
          {activeRefCode && (
            <div className="mb-6 rounded-[16px] bg-white/92 backdrop-blur-md border border-[#bbf7d0] px-4 sm:px-5 py-3 shadow-[0_10px_28px_-14px_rgba(15,122,90,0.2)] flex items-start sm:items-center gap-3 text-left">
              <span className="w-7 h-7 rounded-[9px] bg-[#E8FAF1] text-[#0f7a5a] flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <Gift className="w-4 h-4" />
              </span>
              <p className="text-[13px] sm:text-[13.5px] leading-snug text-[#0b1530]">
                <strong className="text-[#0f7a5a]">
                  Referral Invitation Applied ({activeRefCode}):
                </strong>{' '}
                You&apos;re invited to the Founding Pilot — includes 1 month of pilot access (€0
                setup fee &amp; €0 monthly management fee; actual AI and phone usage remains
                payable).
              </p>
            </div>
          )}

          {!activeRefCode && invalidUrlRefWarning && (
            <div className="mb-6 rounded-[16px] bg-white/90 backdrop-blur-md border border-amber-200 px-4 sm:px-5 py-3 flex items-start sm:items-center gap-3 text-left">
              <span className="w-7 h-7 rounded-[9px] bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <AlertCircle className="w-4 h-4" />
              </span>
              <p className="text-[13px] sm:text-[13.5px] leading-snug text-[#475569]">
                That referral link is invalid or no longer active — you can still apply for the
                standard 30-day Founding Pilot below.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-8 sm:gap-10 lg:gap-12 items-center">
            {/* LEFT: Offer Proposition + Primary CTA */}
            <motion.div
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0.2 : 0.6, ease: EASE }}
              className="flex flex-col text-left min-w-0"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4 sm:mb-5">
                <SectionTag label="30-Day Founding Pilot" icon="appsian" />
                <span className="text-[12px] sm:text-[12.5px] font-medium text-[#475569] leading-snug">
                  UK Trades · Plumbing · Roofing · Electrical · HVAC
                </span>
              </div>

              <h1 className="font-display font-medium text-[clamp(28px,7.8vw,40px)] sm:text-[clamp(36px,4.5vw,56px)] leading-[1.08] tracking-[-0.03em] sm:tracking-[-0.035em] text-[#0b1530] text-balance">
                <span className="glitter-text">Try an AI Receptionist in Your Business </span>
                <span className="glitter-blue inline-block pb-[0.06em]">for 30 Days.</span>
              </h1>

              <p className="mt-4 sm:mt-5 text-[15.5px] sm:text-[17.5px] leading-[1.6] text-[#475569] max-w-[600px]">
                We&apos;re inviting selected trade businesses to experience how an AI receptionist can
                answer incoming calls, capture customer enquiries, and help prevent opportunities from
                being missed.
              </p>

              {/* 4 Offer Highlights */}
              <div className="mt-6 sm:mt-7 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 sm:gap-y-3 max-w-[560px]">
                {OFFER_HIGHLIGHTS.map((highlight) => (
                  <div
                    key={highlight}
                    className="flex items-center gap-2.5 text-[14px] sm:text-[14.5px] font-medium text-[#0b1530]"
                  >
                    <span className="w-5 h-5 rounded-[6px] bg-[#E8FAF1] border border-[#bbf7d0] text-[#0f7a5a] flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    </span>
                    <span>{highlight}</span>
                  </div>
                ))}
              </div>

              {/* Single Dominant Primary CTA */}
              <div className="mt-7 sm:mt-8 flex flex-col items-stretch sm:items-start w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleContinueToBooking('hero')}
                  className="btn-premium btn-premium--blue btn-glitter group w-full sm:w-auto h-[52px] sm:h-[54px] px-6 sm:px-8 rounded-[14px] text-[15.5px] font-semibold text-white cursor-pointer select-none inline-flex items-center justify-center gap-2.5 shadow-[0_18px_38px_-14px_rgba(37,99,235,0.48)]"
                >
                  <span>Continue to Booking</span>
                  <ArrowRight className="btn-arrow w-4 h-4 text-white" strokeWidth={2.2} />
                </button>
                <p className="mt-3 text-[13px] text-[#475569] font-medium text-center sm:text-left">
                  No commitment to continue with a paid plan after the pilot.
                </p>
              </div>
            </motion.div>

            {/* RIGHT: Clean White Offer Terms Sheet */}
            <motion.div
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0.2 : 0.65, delay: 0.1, ease: EASE }}
              className="w-full min-w-0"
            >
              <div
                className="rounded-[22px] sm:rounded-[28px] p-1.5 sm:p-2.5"
                style={{
                  background: 'rgba(255, 255, 255, 0.72)',
                  backdropFilter: 'blur(20px) saturate(150%)',
                  WebkitBackdropFilter: 'blur(20px) saturate(150%)',
                  border: '1px solid rgba(255, 255, 255, 0.9)',
                  boxShadow:
                    '0 32px 76px -28px rgba(11, 21, 48, 0.25), 0 6px 20px -10px rgba(11, 21, 48, 0.08)',
                }}
              >
                <div className="rounded-[18px] sm:rounded-[22px] bg-white border border-[rgba(11,21,48,0.08)] text-[#0b1530] p-5 sm:p-8 text-left relative overflow-hidden">
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(85% 65% at 100% 0%, rgba(37, 99, 235, 0.05), rgba(255, 255, 255, 0) 70%)',
                    }}
                  />

                  <div className="relative z-10">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5 pb-4 sm:pb-5 border-b border-[#EEF1F7]">
                      <div>
                        <p className="text-[11.5px] sm:text-[12px] font-semibold tracking-[0.06em] uppercase text-[#2563eb]">
                          Founding Pilot Offer
                        </p>
                        <h2 className="mt-1 font-display font-semibold text-[20px] sm:text-[24px] tracking-[-0.02em] text-[#0b1530]">
                          Pilot Summary at a Glance
                        </h2>
                      </div>
                      <span className="text-[12px] sm:text-[12.5px] font-medium text-[#64748b] tabular-nums shrink-0">
                        30 Days Live
                      </span>
                    </div>

                    <dl className="divide-y divide-[#EEF1F7] mt-1.5 sm:mt-2">
                      <div className="py-3 sm:py-3.5 flex items-center justify-between gap-3 sm:gap-4">
                        <dt className="text-[13.5px] sm:text-[14px] leading-snug text-[#475569] min-w-0">
                          Initial setup &amp; configuration
                        </dt>
                        <dd className="inline-flex items-baseline justify-end gap-2 tabular-nums shrink-0 text-right">
                          <span className="text-[13.5px] sm:text-[14px] font-medium text-[#94a3b8] line-through decoration-[#94a3b8]/80 decoration-[1.5px]">
                            €1,000
                          </span>
                          <span className="text-[16px] sm:text-[17px] font-bold text-[#0f7a5a]">
                            €0
                          </span>
                        </dd>
                      </div>
                      <div className="py-3 sm:py-3.5 flex items-center justify-between gap-3 sm:gap-4">
                        <dt className="text-[13.5px] sm:text-[14px] leading-snug text-[#475569] min-w-0">
                          Monthly management fee (30 days)
                        </dt>
                        <dd className="inline-flex items-baseline justify-end gap-2 tabular-nums shrink-0 text-right">
                          <span className="text-[13.5px] sm:text-[14px] font-medium text-[#94a3b8] line-through decoration-[#94a3b8]/80 decoration-[1.5px]">
                            €300/mo
                          </span>
                          <span className="text-[16px] sm:text-[17px] font-bold text-[#0f7a5a]">
                            €0
                          </span>
                        </dd>
                      </div>
                      <div className="py-3 sm:py-3.5 flex items-center justify-between gap-3 sm:gap-4">
                        <dt className="text-[13.5px] sm:text-[14px] leading-snug text-[#475569] min-w-0">
                          Actual AI &amp; phone usage
                        </dt>
                        <dd className="text-[13.5px] sm:text-[14px] font-semibold text-[#0b1530] shrink-0 text-right">
                          Paid by client
                        </dd>
                      </div>
                      <div className="py-3 sm:py-3.5 flex items-center justify-between gap-3 sm:gap-4">
                        <dt className="text-[13.5px] sm:text-[14px] leading-snug text-[#475569] min-w-0">
                          Pre-launch sign-off
                        </dt>
                        <dd className="text-[13.5px] sm:text-[14px] font-semibold text-[#0b1530] shrink-0 text-right">
                          Client approved
                        </dd>
                      </div>
                      <div className="py-3 sm:py-3.5 flex items-center justify-between gap-3 sm:gap-4">
                        <dt className="text-[13.5px] sm:text-[14px] leading-snug text-[#475569] min-w-0">
                          After 30 days
                        </dt>
                        <dd className="text-[13.5px] sm:text-[14px] font-semibold text-[#0b1530] shrink-0 text-right">
                          No auto-renewal
                        </dd>
                      </div>
                    </dl>

                    <div className="mt-4 sm:mt-5 pt-4 border-t border-[#EEF1F7] flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                      <p className="text-[12.5px] leading-[1.5] text-[#64748b]">
                        Exact usage rates explained &amp; agreed before going live.
                      </p>
                      <button
                        type="button"
                        onClick={() => scrollToSection('pilot-pricing')}
                        className="min-h-[40px] sm:min-h-0 inline-flex items-center text-[13px] font-semibold text-[#2563eb] hover:text-[#1d4ed8] transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left sm:text-right"
                      >
                        Full pricing details ↓
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 2: WHY WE'RE OFFERING THIS
         ================================================================= */}
      <section id="why-pilot" className="w-full py-12 sm:py-16 md:py-24 px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-[0.92fr_1.08fr] gap-8 sm:gap-10 lg:gap-14 items-start">
            <div className="text-left lg:sticky lg:top-24 min-w-0">
              <SectionTag label="Why We're Offering This" icon="sparkles" className="mb-4 sm:mb-5" />
              <h2 className="font-display font-semibold text-[clamp(26px,6.8vw,38px)] md:text-[clamp(32px,3.6vw,46px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530] text-balance">
                Experience It in Your Own Business. Not Just in a Demo.
              </h2>
              <p className="mt-4 sm:mt-5 text-[15.5px] sm:text-[16px] leading-[1.65] text-[#4B5563]">
                Short demos rarely show how a system performs during a busy working week. We want real
                trade businesses to experience how an AI receptionist performs in actual day-to-day
                operations.
              </p>
              <p className="mt-3.5 sm:mt-4 text-[15px] sm:text-[15.5px] leading-[1.65] text-[#4B5563]">
                The AI receptionist can handle calls routed to it, answer configured questions,
                collect customer details, and capture enquiries according to the agreed setup.
              </p>
              <div className="mt-5 sm:mt-6 p-4 sm:p-5 rounded-[18px] bg-white border border-[rgba(11,21,48,0.08)]">
                <p className="text-[14px] leading-[1.6] text-[#5B5F68]">
                  <strong className="text-[#0b1530]">Realistic expectations:</strong> We do not
                  promise guaranteed jobs, revenue, or results. The pilot lets you test how it
                  handles real calls routed from your business.
                </p>
              </div>
            </div>

            <div className="bg-white rounded-[22px] sm:rounded-[24px] border border-[rgba(11,21,48,0.08)] shadow-[0_10px_32px_-16px_rgba(11,21,48,0.08)] divide-y divide-[#EEF1F7] overflow-hidden min-w-0">
              {WHY_OFFERING_SITUATIONS.map((item, index) => (
                <div key={item.title} className="p-4 sm:px-7 sm:py-6 flex items-start gap-3.5 sm:gap-4 text-left">
                  <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] bg-[#EEF4FF] text-[#1d4ed8] font-display font-semibold text-[13.5px] sm:text-[14px] tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                    0{index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15.5px] sm:text-[16.5px] font-semibold text-[#0b1530] leading-snug">
                      {item.title}
                    </h3>
                    <p className="mt-1 sm:mt-1.5 text-[14px] sm:text-[14.5px] leading-[1.6] text-[#5B5F68]">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 3: HOW THE 30-DAY PILOT WORKS (White Panel matching site)
         ================================================================= */}
      <section id="how-pilot-works" className="w-full px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto bg-white rounded-[24px] md:rounded-[40px] border border-[rgba(11,21,48,0.07)] px-4 sm:px-10 md:px-14 py-10 sm:py-14 md:py-20 shadow-[0_12px_40px_-20px_rgba(11,21,48,0.06)]">
          <div className="max-w-[680px] mx-auto text-center mb-8 sm:mb-12 md:mb-14">
            <SectionTag label="Pilot Roadmap" icon="rocket" className="mb-4 sm:mb-5" />
            <Headline
              as="h2"
              theme="light"
              segments={[
                { text: 'How the 30-Day', weight: 'light' },
                { text: 'Pilot Works', weight: 'strong' },
              ]}
              className="text-[clamp(28px,7vw,38px)] md:text-[clamp(34px,3.8vw,48px)] tracking-[-0.03em] leading-[1.08]"
            />
            <p className="mt-3.5 sm:mt-4 text-[15px] sm:text-[16px] leading-[1.6] text-[#5B5F68]">
              Four clear stages from learning your business to running live calls and reviewing your
              results after 30 days.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {PILOT_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-[18px] sm:rounded-[22px] bg-[#F8FAFC] border border-[#E2E8F0] p-5 sm:p-7 flex flex-col justify-between text-left"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-3 sm:mb-4">
                    <span className="text-[13px] font-semibold text-[#1d4ed8] tabular-nums">
                      {item.step} · Pilot Stage
                    </span>
                    {item.note && (
                      <span className="text-[12px] sm:text-[12.5px] font-medium text-[#0f7a5a]">
                        {item.note}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display font-semibold text-[18.5px] sm:text-[22px] text-[#0b1530] tracking-[-0.02em] leading-tight">
                    {item.label}
                  </h3>
                  <p className="mt-2.5 sm:mt-3 text-[14.5px] sm:text-[15px] leading-[1.65] text-[#4B5563]">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 4: WHAT'S INCLUDED (Offer Deliverables Checklist)
         ================================================================= */}
      <section className="w-full py-12 sm:py-16 md:py-24 px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto bg-white rounded-[24px] md:rounded-[36px] border border-[rgba(11,21,48,0.08)] p-5 sm:p-10 md:p-14 shadow-[0_12px_40px_-22px_rgba(11,21,48,0.08)]">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-6 pb-6 sm:pb-8 border-b border-[#EEF1F7]">
            <div className="text-left max-w-[660px]">
              <SectionTag label="What's Included" icon="layout-grid" className="mb-4 sm:mb-5" />
              <h2 className="font-display font-semibold text-[clamp(26px,6.8vw,36px)] md:text-[clamp(32px,3.6vw,44px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530] text-balance">
                Everything You Need to Test Your AI Receptionist.
              </h2>
            </div>
            <p className="text-[14px] sm:text-[14.5px] leading-[1.6] text-[#5B5F68] max-w-[340px] text-left">
              Built around your actual trade services and approved before any live calls route through.
            </p>
          </div>

          <div className="mt-6 sm:mt-8 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-3.5 sm:gap-y-5 text-left">
            {WHATS_INCLUDED_ITEMS.map((item) => (
              <div
                key={item}
                className="flex items-start gap-3 sm:gap-3.5 py-1 sm:py-1.5"
              >
                <span className="w-6 h-6 rounded-[8px] bg-[#EEF4FF] text-[#2563eb] flex items-center justify-center shrink-0 mt-0.5">
                  <CheckCircle2 className="w-4 h-4 stroke-[2.2]" />
                </span>
                <p className="text-[14.5px] sm:text-[15.5px] font-medium leading-[1.55] text-[#0b1530]">{item}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 4B: REFERRAL REWARDS PROGRAM
         ================================================================= */}
      <section id="pilot-referrals" className="w-full pb-12 sm:pb-16 md:pb-24 px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto bg-white rounded-[24px] md:rounded-[40px] border border-[rgba(11,21,48,0.07)] px-4 sm:px-10 md:px-14 py-10 sm:py-14 md:py-20 shadow-[0_12px_40px_-20px_rgba(11,21,48,0.06)]">
          {/* Header */}
          <div className="max-w-[700px] mx-auto text-center">
            <SectionTag label="Referral Rewards" icon="sparkles" className="mb-4 sm:mb-5" />
            <h2 className="font-display font-semibold text-[clamp(26px,6.8vw,38px)] md:text-[clamp(34px,3.8vw,48px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530] text-balance">
              Get More Time. Help Another Business Too.
            </h2>
            <p className="mt-4 text-[15px] sm:text-[16.5px] leading-[1.65] text-[#4B5563]">
              Know another trade business that misses customer calls? Refer them to Appsian AI.
              When they join the Founding Pilot and their AI receptionist goes live, you&apos;ll
              earn another month of pilot access.
            </p>
            <p className="mt-2.5 text-[15px] sm:text-[16px] leading-[1.6] font-medium text-[#0b1530]">
              And the business you refer gets one month of pilot access too.
            </p>
            <p className="mt-2.5 text-[13px] sm:text-[13.5px] leading-[1.55] text-[#64748b]">
              Referred businesses receive the same Founding Pilot terms: €0 initial setup fee and
              €0 monthly management fee — only actual AI and phone/telephony usage costs are
              payable.
            </p>
          </div>

          {/* Key Rule Highlight + Cumulative Visual Timeline */}
          <div className="mt-8 sm:mt-10 rounded-[20px] sm:rounded-[24px] bg-[#F8FAFC] border border-[#E2E8F0] p-5 sm:p-7 text-left">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-[12px] bg-[#E8FAF1] border border-[#bbf7d0] text-[#0f7a5a] flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-[18px] sm:text-[21px] text-[#0b1530] tracking-[-0.02em]">
                    1 Successful Referral = 1 Extra Month of Pilot Access
                  </h3>
                  <p className="mt-1 text-[14px] text-[#4B5563]">
                    No referral limit. Every successful referral adds another month to your pilot.
                  </p>
                </div>
              </div>
              <span className="self-start lg:self-center px-3 py-1 rounded-[10px] bg-[#E8FAF1] border border-[#bbf7d0] text-[#0f7a5a] text-[12px] font-semibold whitespace-nowrap shrink-0">
                Rewards Stack Automatically
              </span>
            </div>

            {/* Accumulation progression strip */}
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="rounded-[12px] bg-white border border-[#E2E8F0] px-3.5 py-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#64748b] block">
                  Base Pilot
                </span>
                <span className="text-[15px] font-bold text-[#0b1530] tabular-nums">30 days</span>
              </div>
              <div className="rounded-[12px] bg-white border border-[#BFDBFE] px-3.5 py-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#2563eb] block">
                  After 1 Referral
                </span>
                <span className="text-[15px] font-bold text-[#0b1530] tabular-nums">
                  60 days total
                </span>
              </div>
              <div className="rounded-[12px] bg-white border border-[#BFDBFE] px-3.5 py-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#2563eb] block">
                  After 2 Referrals
                </span>
                <span className="text-[15px] font-bold text-[#0b1530] tabular-nums">
                  90 days total
                </span>
              </div>
              <div className="rounded-[12px] bg-[#EEF4FF] border border-[#93C5FD] px-3.5 py-2.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#1d4ed8] block">
                  After 3+ Referrals
                </span>
                <span className="text-[15px] font-bold text-[#1d4ed8] tabular-nums">
                  120+ days (+30d each)
                </span>
              </div>
            </div>
          </div>

          {/* 4 Visual Reward Cards */}
          <div className="mt-6 sm:mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left">
            {REFERRAL_REWARD_CARDS.map((card, idx) => (
              <div
                key={card.tier}
                className={`rounded-[20px] p-5 sm:p-6 border flex flex-col justify-between transition-shadow ${
                  idx === 3
                    ? 'bg-[#0b1530] text-white border-[#0b1530] shadow-[0_14px_34px_-18px_rgba(11,21,48,0.45)]'
                    : 'bg-[#F8FAFC] text-[#0b1530] border-[#E2E8F0]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`text-[12px] font-semibold uppercase tracking-[0.06em] ${
                        idx === 3 ? 'text-[#6eedc2]' : 'text-[#2563eb]'
                      }`}
                    >
                      {idx < 3 ? `Tier 0${idx + 1}` : 'Unlimited'}
                    </span>
                    <span
                      className={`text-[12px] font-semibold tabular-nums px-2 py-0.5 rounded-[7px] ${
                        idx === 3
                          ? 'bg-white/10 text-[#6eedc2]'
                          : 'bg-[#E8FAF1] text-[#0f7a5a]'
                      }`}
                    >
                      {idx < 3 ? `+${idx + 1} mo` : '+1 mo / each'}
                    </span>
                  </div>
                  <h3
                    className={`font-display font-semibold text-[18px] sm:text-[19px] tracking-[-0.02em] ${
                      idx === 3 ? 'text-white' : 'text-[#0b1530]'
                    }`}
                  >
                    {card.tier}
                  </h3>
                  <p
                    className={`mt-2 text-[14px] sm:text-[14.5px] leading-[1.55] font-medium ${
                      idx === 3 ? 'text-white/90' : 'text-[#334155]'
                    }`}
                  >
                    {card.reward}
                  </p>
                </div>

                <div
                  className={`mt-4 pt-3.5 border-t text-[12.5px] ${
                    idx === 3
                      ? 'border-white/15 text-white/75'
                      : 'border-[#E2E8F0] text-[#64748b]'
                  }`}
                >
                  <strong className={idx === 3 ? 'text-white' : 'text-[#0b1530]'}>
                    {card.total}
                  </strong>
                  <span className="block mt-0.5 text-[12px]">{card.detail}</span>
                </div>
              </div>
            ))}
          </div>

          {/* How It Works — 3 Steps */}
          <div className="mt-10 sm:mt-12 pt-8 sm:pt-10 border-t border-[#EEF1F7] text-left">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#2563eb]">
                  Simple 3-Step Process
                </p>
                <h3 className="mt-1 font-display font-semibold text-[22px] sm:text-[26px] text-[#0b1530] tracking-[-0.025em]">
                  How Founding Pilot Referrals Work
                </h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/founding-pilot/portal')}
                className="text-[13.5px] font-semibold text-[#2563eb] hover:text-[#1d4ed8] inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto"
              >
                <span>Already approved? Open your Referral Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              {REFERRAL_HOW_IT_WORKS_STEPS.map((item, idx) => (
                <div
                  key={item.title}
                  className="rounded-[18px] bg-[#F8FAFC] border border-[#E2E8F0] p-5 sm:p-6 flex flex-col justify-between"
                >
                  <div>
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-[10px] bg-[#EEF4FF] text-[#1d4ed8] font-display font-semibold text-[13px] tabular-nums mb-3.5">
                      0{idx + 1}
                    </span>
                    <h4 className="font-display font-semibold text-[17px] sm:text-[18px] text-[#0b1530] leading-snug">
                      {item.title}
                    </h4>
                    <p className="mt-2 text-[14px] leading-[1.6] text-[#4B5563]">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 sm:mt-10 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => handleContinueToBooking('referral_section')}
              className="btn-premium btn-premium--blue btn-glitter group w-full sm:w-auto h-[50px] px-7 rounded-[14px] text-[15px] font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-2 shadow-[0_14px_34px_-14px_rgba(37,99,235,0.45)]"
            >
              <span>Continue to Booking</span>
              <ArrowRight className="btn-arrow w-4 h-4 text-white" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 5: PRICING & WHAT YOU'LL PAY (Signature Dark Offer Section)
         ================================================================= */}
      <section
        id="pilot-pricing"
        data-theme="dark"
        className="w-full bg-[#050507] text-white rounded-[24px] md:rounded-[48px] py-12 sm:py-16 md:py-24 px-4 sm:px-6 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(55% 45% at 50% 0%, rgba(37, 99, 235, 0.16), transparent 72%)',
          }}
        />

        <div className="relative z-10 max-w-[920px] mx-auto">
          <div className="text-center max-w-[660px] mx-auto">
            <SectionTag
              label="Transparent Pricing"
              icon="badge-dollar-sign"
              variant="dark"
              className="mb-4 sm:mb-5"
            />
            <h2 className="font-display font-semibold text-[clamp(26px,6.8vw,38px)] md:text-[clamp(32px,3.8vw,46px)] leading-[1.08] tracking-[-0.03em] text-white text-balance">
              No Setup Fee. No Monthly Management Fee.
            </h2>
            <p className="mt-3.5 sm:mt-4 text-[15px] sm:text-[15.5px] leading-[1.6] text-white/70">
              During the 30-day pilot, our €1,000 setup fee and €300/mo management fee are reduced
              to €0. Here is the exact cost breakdown:
            </p>
          </div>

          <div className="mt-7 sm:mt-9 rounded-[20px] sm:rounded-[24px] bg-[#0B0C10] border border-white/12 overflow-hidden shadow-[0_28px_70px_-28px_rgba(0,0,0,0.85)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white/[0.03] border-b border-white/10">
                  <th className="py-3.5 sm:py-4 px-4 sm:px-7 text-[11.5px] sm:text-[12px] font-semibold uppercase tracking-[0.06em] text-white/55">
                    Item
                  </th>
                  <th className="py-3.5 sm:py-4 px-4 sm:px-7 text-[11.5px] sm:text-[12px] font-semibold uppercase tracking-[0.06em] text-white/55 text-right">
                    Cost
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {PRICING_ROWS.map((row) => (
                  <tr key={row.item}>
                    <td className="py-3.5 sm:py-4 px-4 sm:px-7 text-[14px] sm:text-[16px] font-medium text-white leading-snug">
                      {row.item}
                    </td>
                    <td
                      className={`py-3.5 sm:py-4 px-4 sm:px-7 text-[14px] sm:text-[16px] text-right tabular-nums whitespace-nowrap ${
                        row.waived ? 'font-bold text-[#6EEDC2]' : 'font-medium text-white/85'
                      }`}
                    >
                      {row.anchoredCost ? (
                        <span className="inline-flex items-baseline justify-end gap-2">
                          <span className="text-[13px] sm:text-[14.5px] font-medium text-white/45 line-through decoration-white/50 decoration-[1.5px]">
                            {row.anchoredCost}
                          </span>
                          <span className="text-[15px] sm:text-[17px] font-bold text-[#6EEDC2]">
                            {row.cost}
                          </span>
                        </span>
                      ) : (
                        row.cost
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="px-4 sm:px-7 py-5 sm:py-6 bg-white/[0.02] border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 text-left">
              <p className="text-[13.5px] sm:text-[14px] leading-[1.6] text-white/75">
                <strong className="text-white">Actual usage only:</strong> You only cover the actual
                costs of AI processing and phone usage generated by your receptionist during the
                pilot.
              </p>
              <p className="text-[13.5px] sm:text-[14px] leading-[1.6] text-white/75">
                <strong className="text-white">Agreed before go-live:</strong> The exact applicable
                usage rates will be explained and agreed before the system goes live.
              </p>
            </div>
          </div>

          <div className="mt-7 sm:mt-9 flex flex-col items-stretch sm:items-center text-center w-full sm:w-auto">
            <button
              type="button"
              onClick={() => handleContinueToBooking('pricing_offer')}
              className="btn-premium btn-premium--mint btn-glitter group w-full sm:w-auto h-[52px] sm:h-[54px] px-6 sm:px-8 rounded-[14px] text-[15.5px] font-semibold cursor-pointer select-none inline-flex items-center justify-center gap-2.5 shadow-[0_18px_40px_-12px_rgba(110,237,194,0.4)]"
            >
              <span>Continue to Booking</span>
              <ArrowRight className="btn-arrow w-4 h-4" strokeWidth={2.2} />
            </button>
            <p className="mt-3 text-[13px] text-white/65">
              No commitment to continue with a paid plan after the pilot.
            </p>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 6: WHAT WE NEED FROM YOU
         ================================================================= */}
      <section className="w-full py-12 sm:py-16 md:py-24 px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-5 sm:gap-6 items-stretch">
          <div className="bg-white rounded-[22px] sm:rounded-[28px] border border-[rgba(11,21,48,0.08)] p-5 sm:p-10 text-left shadow-[0_10px_32px_-18px_rgba(11,21,48,0.08)]">
            <SectionTag label="What We Need From You" icon="list-checks" className="mb-4 sm:mb-5" />
            <h2 className="font-display font-semibold text-[clamp(26px,6.5vw,36px)] md:text-[clamp(30px,3.3vw,40px)] leading-[1.1] tracking-[-0.03em] text-[#0b1530]">
              A Few Things We Need to Get Started.
            </h2>
            <p className="mt-3 sm:mt-3.5 text-[15px] sm:text-[15.5px] leading-[1.6] text-[#5B5F68]">
              To configure an accurate AI receptionist around your trade business, please be ready
              to share:
            </p>

            <div className="mt-6 sm:mt-7 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3.5 sm:gap-y-4">
              {CLIENT_REQUIREMENTS.map((reqText, idx) => (
                <div key={reqText} className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-[8px] bg-[#EEF4FF] text-[#1d4ed8] text-[12.5px] font-semibold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                    0{idx + 1}
                  </span>
                  <p className="text-[14px] sm:text-[14.5px] leading-[1.55] text-[#1e293b] font-medium">
                    {reqText}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#EEF4FF] rounded-[22px] sm:rounded-[28px] border border-[#D4E2FF] p-5 sm:p-10 flex flex-col justify-between text-left">
            <div>
              <div className="w-11 h-11 rounded-[12px] bg-[#2563eb] text-white flex items-center justify-center mb-4 sm:mb-5">
                <FileCheck2 className="w-5 h-5 stroke-[2]" />
              </div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#1d4ed8]">
                Pre-Launch Control
              </p>
              <h3 className="mt-2 font-display font-semibold text-[22px] sm:text-[28px] leading-[1.15] tracking-[-0.025em] text-[#0b1530]">
                You Approve Before Anything Goes Live.
              </h3>
              <p className="mt-3.5 sm:mt-4 text-[14.5px] sm:text-[15px] leading-[1.65] text-[#334155]">
                Before your AI receptionist starts answering customer calls, we test the setup with
                you and ask you to approve both the call flow and phone routing.
              </p>
            </div>

            <div className="mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-[#D4E2FF] text-[13.5px] sm:text-[14px] leading-[1.6] text-[#1e3a8a]">
              No live calls are routed without your explicit approval, and the 30-day pilot clock only
              begins once you confirm go-live.
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTIONS 7 & 8: AFTER 30 DAYS + WHAT WE ASK IN RETURN
         ================================================================= */}
      <section className="w-full px-4 sm:px-6 pb-12 sm:pb-16 md:pb-24">
        <div className="max-w-[1180px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-stretch">
          {/* Section 7: What Happens After 30 Days? */}
          <div className="bg-white rounded-[22px] sm:rounded-[28px] border border-[rgba(11,21,48,0.08)] p-5 sm:p-8 md:p-10 flex flex-col justify-between text-left shadow-[0_10px_34px_-18px_rgba(11,21,48,0.08)]">
            <div>
              <div className="w-11 h-11 rounded-[12px] bg-[#EEF4FF] text-[#2563eb] flex items-center justify-center mb-4 sm:mb-5">
                <ShieldCheck className="w-5 h-5 stroke-[2]" />
              </div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#2563eb]">
                What Happens After 30 Days?
              </p>
              <h2 className="mt-2 font-display font-semibold text-[clamp(24px,6vw,32px)] md:text-[clamp(26px,2.8vw,34px)] leading-[1.12] tracking-[-0.025em] text-[#0b1530]">
                No Automatic Subscription. You Decide.
              </h2>
              <p className="mt-3.5 sm:mt-4 text-[15px] sm:text-[15.5px] leading-[1.65] text-[#4B5563]">
                When your 30-day pilot ends, there is no automatic rollover, auto-renewal, or
                hidden commitment. We review your results together first.
              </p>
            </div>

            <div className="mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-[#EEF1F7] space-y-2.5 text-[14px] sm:text-[14.5px] text-[#334155]">
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#2563eb] shrink-0 mt-1" strokeWidth={2.4} />
                <span>
                  <strong className="text-[#0b1530]">If you decide to continue:</strong> You
                  manually select a plan, complete payment, and complete account verification and
                  activation.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#2563eb] shrink-0 mt-1" strokeWidth={2.4} />
                <span>
                  <strong className="text-[#0b1530]">If you decide not to continue:</strong> We
                  simply disable call routing at the end of the 30 days.
                </span>
              </div>
            </div>
          </div>

          {/* Section 8: What We Ask in Return */}
          <div className="bg-[#0b1530] text-white rounded-[22px] sm:rounded-[28px] p-5 sm:p-8 md:p-10 flex flex-col justify-between text-left relative overflow-hidden shadow-[0_18px_46px_-22px_rgba(11,21,48,0.45)]">
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(80% 70% at 100% 0%, rgba(46,134,240,0.28), rgba(11,21,48,0) 70%)',
              }}
            />
            <div className="relative z-10">
              <div className="w-11 h-11 rounded-[12px] bg-white/10 border border-white/15 text-[#6eedc2] flex items-center justify-center mb-4 sm:mb-5">
                <Video className="w-5 h-5 stroke-[2]" />
              </div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6eedc2]">
                What We Ask in Return
              </p>
              <h2 className="mt-2 font-display font-semibold text-[clamp(24px,6vw,32px)] md:text-[clamp(26px,2.8vw,34px)] leading-[1.12] tracking-[-0.025em] text-white">
                A Fair Exchange.
              </h2>
              <p className="mt-3.5 sm:mt-4 text-[15px] sm:text-[15.5px] leading-[1.65] text-white/85">
                Because we waive both our initial setup fee and monthly management fee during the
                30-day pilot, we ask for one straightforward thing in return.
              </p>
              <p className="mt-3 text-[15px] sm:text-[15.5px] leading-[1.65] text-white/85">
                If you have a genuine positive experience with how the AI receptionist performed for
                your business, we ask you to record a short, honest video testimonial.
              </p>
            </div>

            <div className="relative z-10 mt-5 sm:mt-6 pt-4 sm:pt-5 border-t border-white/15 text-[13.5px] text-white/75">
              Genuine feedback from real UK trade owners — only requested if you are pleased with the
              service.
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 9: FAQ (Matches FaqSection layout)
         ================================================================= */}
      <section id="pilot-faq" className="w-full pb-12 sm:pb-16 md:pb-24 px-4 sm:px-6">
        <div className="max-w-[1180px] mx-auto">
          <div className="max-w-[680px] mx-auto text-center mb-8 sm:mb-12">
            <SectionTag label="Pilot FAQ" icon="circle-help" className="mb-4 sm:mb-5" />
            <Headline
              as="h2"
              theme="light"
              segments={[
                { text: 'Questions About', weight: 'light' },
                { text: 'the 30-Day Pilot', weight: 'strong' },
              ]}
              className="text-[clamp(28px,6.8vw,38px)] md:text-[clamp(32px,3.8vw,46px)] tracking-[-0.03em] leading-[1.08]"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-3.5 items-start">
            <div className="flex flex-col gap-3 sm:gap-3.5">
              {PILOT_FAQS_LEFT.map((item) => renderFaqRow(item))}
            </div>
            <div className="flex flex-col gap-3 sm:gap-3.5">
              {PILOT_FAQS_RIGHT.map((item) => renderFaqRow(item))}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          FINAL OFFER CTA BAND (Matches FinalCtaBand dark tile-grid style)
         ================================================================= */}
      <section
        data-theme="dark"
        className="relative w-full bg-[#000000] overflow-hidden py-14 sm:py-20 md:py-28 px-4 sm:px-6 flex flex-col items-center justify-center text-center text-white"
      >
        <div
          className="absolute inset-0 pointer-events-none z-0"
          style={{
            background:
              'radial-gradient(ellipse 50% 45% at 50% 45%, rgba(37, 99, 235, 0.18), transparent 70%)',
          }}
        />
        <div className="absolute inset-0 pointer-events-none z-0 overflow-hidden">
          <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <defs>
              <pattern id="pilot-cta-tile-grid" width="72" height="72" patternUnits="userSpaceOnUse">
                <rect
                  x="4"
                  y="4"
                  width="64"
                  height="64"
                  rx="12"
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.05)"
                  strokeWidth="1"
                />
              </pattern>
              <radialGradient id="pilot-cta-grid-mask" cx="50%" cy="50%" r="55%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </radialGradient>
              <mask id="pilot-cta-mask">
                <rect width="100%" height="100%" fill="url(#pilot-cta-grid-mask)" />
              </mask>
            </defs>
            <rect width="100%" height="100%" fill="url(#pilot-cta-tile-grid)" mask="url(#pilot-cta-mask)" />
          </svg>
        </div>

        <div
          className="absolute bottom-0 left-0 right-0 h-24 pointer-events-none z-0"
          style={{ background: 'linear-gradient(180deg, transparent 0%, #050608 100%)' }}
        />

        <div className="relative z-10 w-full max-w-[700px] mx-auto flex flex-col items-center">
          <SectionTag label="30-Day Founding Pilot" icon="sparkles" variant="dark" className="mb-5 sm:mb-6" />
          <Headline
            as="h2"
            theme="dark"
            segments={[
              { text: 'Test It in Your Business.', weight: 'light' },
              { text: 'Zero Setup Fee.', weight: 'strong' },
            ]}
            className="text-[clamp(28px,7vw,40px)] md:text-[clamp(34px,4vw,50px)] tracking-tight leading-[1.1]"
          />
          <p className="mt-3.5 sm:mt-4 text-[15px] sm:text-[16px] leading-[1.6] text-white/70 max-w-[560px]">
            Continue to the booking form to apply for the 30-day pilot. We&apos;ll explain exact
            usage rates and review your call flow with you before anything goes live.
          </p>

          <button
            type="button"
            onClick={() => handleContinueToBooking('bottom_cta')}
            className="mt-7 sm:mt-8 btn-premium btn-premium--mint btn-glitter group w-full sm:w-auto h-[52px] sm:h-[54px] px-6 sm:px-8 rounded-[14px] text-[15.5px] font-semibold cursor-pointer select-none inline-flex items-center justify-center gap-2.5 shadow-[0_18px_40px_-12px_rgba(110,237,194,0.45)]"
          >
            <span>Continue to Booking</span>
            <ArrowRight className="btn-arrow w-4 h-4" strokeWidth={2.2} />
          </button>
          <p className="mt-3 text-[13px] text-white/60">
            No commitment to continue with a paid plan after the pilot.
          </p>
        </div>
      </section>

      <Footer />
    </div>
  );
};
