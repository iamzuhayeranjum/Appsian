import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { track } from '@vercel/analytics';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  MapPin,
  Minus,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Plus,
  ShieldCheck,
  Sparkles,
  User,
  Video,
  Wrench,
} from 'lucide-react';
import { HeroCurtainBackground } from './HeroCurtainBackground';
import { AppsianMark } from './AppsianLogo';
import { SectionTag } from './SectionTag';
import { Footer } from './Footer';
import { navigate } from '../lib/navigate';
import { trackPublicFunnelEvent } from '../lib/resources';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const BOOKING_PILOT_URL = '/booking?booking_type=founding_pilot&source=founding_pilot_page';

interface TradeCallScenario {
  id: 'plumbing' | 'roofing' | 'electrical';
  tradeLabel: string;
  businessName: string;
  callerLine: string;
  aiLine: string;
  issue: string;
  caller: string;
  location: string;
  timing: string;
  duration: string;
  statusNote: string;
}

const TRADE_SCENARIOS: TradeCallScenario[] = [
  {
    id: 'plumbing',
    tradeLabel: 'Plumbing & Heating',
    businessName: 'Thames Valley Heating',
    callerLine:
      'Hi, our boiler pressure just dropped and we have no hot water. Can someone come out tomorrow morning?',
    aiLine:
      "I can log that straight away for the team. Could I take your name, postcode, and best number so an engineer can confirm tomorrow's slot?",
    issue: 'Boiler pressure loss · No hot water',
    caller: 'David Miller · 07700 900412',
    location: 'SW18, London',
    timing: 'Next available morning visit',
    duration: '0:42',
    statusNote: 'Enquiry captured & sent',
  },
  {
    id: 'roofing',
    tradeLabel: 'Roofing',
    businessName: 'Northern Ridge Roofing',
    callerLine:
      "After last night's wind, two tiles slipped near the chimney and water is dripping into the loft. Do you cover Leeds?",
    aiLine:
      "Yes, Leeds is within our service area. I'm taking your address and contact details now so our surveyor can follow up on an inspection.",
    issue: 'Storm-damaged tiles · Loft leak',
    caller: 'Claire Bennett · 07700 900834',
    location: 'LS6, Leeds',
    timing: 'Urgent roof inspection',
    duration: '0:48',
    statusNote: 'Enquiry captured & sent',
  },
  {
    id: 'electrical',
    tradeLabel: 'Electrical',
    businessName: 'Midlands Spark Electrical',
    callerLine:
      'Our consumer unit keeps tripping whenever the kitchen sockets are used. Are you taking bookings for this week?',
    aiLine:
      "We can pass that directly to our duty electrician. Let me take your name, postcode, and brief summary so we can confirm availability.",
    issue: 'Tripping RCD · Kitchen circuit',
    caller: 'Tom Patel · 07700 900195',
    location: 'B15, Birmingham',
    timing: 'This week · Daytime callback',
    duration: '0:39',
    statusNote: 'Enquiry captured & sent',
  },
];

const WHY_OFFERING_SITUATIONS = [
  {
    title: 'When engineers are out on jobs',
    description:
      'Calls are answered while your team is on tools, up a ladder, or under a sink instead of going unanswered.',
  },
  {
    title: 'When the owner is driving or unavailable',
    description:
      'Keep enquiries moving cleanly without pulling over mid-journey or trying to remember caller details hours later.',
  },
  {
    title: 'When multiple calls arrive at once',
    description:
      'Overflow calls routed to your AI receptionist are picked up promptly rather than hitting engaged tones or voicemail.',
  },
  {
    title: 'When customers call outside normal working hours',
    description:
      'Evening and weekend callers receive clear answers based on your approved business details and can leave full job enquiries.',
  },
  {
    title: 'When nobody is available to answer the phone',
    description:
      'Every routed call receives a consistent greeting, structured question handling, and clear enquiry capture according to your setup.',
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

const PRICING_ROWS = [
  { item: 'Initial setup', cost: '£0', muted: false },
  { item: 'Monthly management fee', cost: '£0', muted: false },
  { item: 'Actual AI usage', cost: 'Paid by the client', muted: true },
  { item: 'Actual phone/telephony usage', cost: 'Paid by the client', muted: true },
];

const CLIENT_REQUIREMENTS = [
  'Basic business and service information.',
  'Service areas and operating hours.',
  'Answers to common customer questions.',
  'Preferred contact and call-transfer details, where applicable.',
  'Any specific instructions for handling enquiries.',
  'Cooperation during testing and feedback.',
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
      'No. While we waive the initial setup fee (£0) and monthly management fee (£0) for 30 days, you pay the actual AI processing and phone/telephony usage generated by your receptionist. Exact applicable usage rates are explained and agreed before anything goes live.',
  },
  {
    id: 'pfaq-2',
    question: 'Do I approve everything before my receptionist goes live?',
    answer:
      'Yes. We build and test your AI receptionist together first. You must review and approve the call flow, approved answers, and phone routing before live calls are routed to it. Your 30-day pilot period only starts once approved and live.',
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
  const [activeScenarioId, setActiveScenarioId] = useState<'plumbing' | 'roofing' | 'electrical'>('plumbing');
  const [openFaqId, setOpenFaqId] = useState<string | null>('pfaq-1');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeScenario =
    TRADE_SCENARIOS.find((s) => s.id === activeScenarioId) || TRADE_SCENARIOS[0];

  useEffect(() => {
    window.scrollTo(0, 0);

    const prevTitle = document.title;
    const descEl = document.querySelector('meta[name="description"]');
    const prevDesc = descEl?.getAttribute('content') || '';

    document.title = '30-Day Founding Pilot for UK Trade Businesses | Appsian AI';
    if (descEl) {
      descEl.setAttribute(
        'content',
        'Try an AI receptionist in your UK trade business for 30 days. £0 setup fee and £0 monthly management fee — only pay actual AI and phone usage.'
      );
    }

    try {
      track('founding_pilot_view', { path: '/founding-pilot' });
    } catch {
      // ignore client analytics failure
    }
    trackPublicFunnelEvent({ page: 'founding-pilot', eventType: 'view' });

    return () => {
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
    navigate(BOOKING_PILOT_URL);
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
          className="w-full min-h-[70px] px-5 sm:px-6 py-4 flex items-center justify-between text-left cursor-pointer focus:outline-none"
          aria-expanded={isOpen}
        >
          <span className="text-[15px] sm:text-[16px] font-display font-[500] text-[#0B0B0F] pr-4 leading-snug">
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
          TOP FLOATING NAVIGATION BAR (Matches site Navbar)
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
            <span className="text-[18px] font-bold tracking-[-0.02em] text-[#0b1530] leading-none">
              Appsian
            </span>
          </button>

          <nav aria-label="Pilot Page Navigation" className="header-nav">
            <a
              href="#how-pilot-works"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('how-pilot-works');
              }}
              className="header-nav-link"
            >
              How it works
            </a>
            <a
              href="#pilot-pricing"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pilot-pricing');
              }}
              className="header-nav-link"
            >
              Pricing &amp; usage
            </a>
            <a
              href="#pilot-faq"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('pilot-faq');
              }}
              className="header-nav-link"
            >
              FAQ
            </a>
          </nav>

          <div className="header-desktop-cta">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="h-[38px] px-[14px] rounded-[10px] bg-white text-[#0b1530] border border-[rgba(11,21,48,0.14)] text-[13px] font-medium inline-flex items-center justify-center hover:bg-[#f8fafc] transition-colors whitespace-nowrap cursor-pointer"
            >
              Main Site
            </button>
            <button
              type="button"
              onClick={() => handleContinueToBooking('navbar')}
              className="btn-premium btn-premium--dark h-[38px] px-[16px] rounded-[10px] text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>Continue to Booking</span>
              <ArrowRight className="btn-arrow w-[14px] h-[14px] text-white" strokeWidth={2.2} />
            </button>
          </div>

          <div className="header-mobile-controls">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="w-[38px] h-[38px] min-w-[38px] rounded-[10px] border border-[rgba(11,21,48,0.12)] bg-[#f8fafc] flex items-center justify-center cursor-pointer"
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
            <div className="absolute right-0 top-[64px] z-50 w-[250px] bg-white rounded-[18px] shadow-[0_14px_36px_rgba(11,21,48,0.16)] p-2 border border-[rgba(11,21,48,0.08)] flex flex-col">
              <button
                type="button"
                onClick={() => scrollToSection('how-pilot-works')}
                className="text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                How it works
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pilot-pricing')}
                className="text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                Pricing &amp; usage
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pilot-faq')}
                className="text-left px-4 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[#0b1530] hover:bg-slate-50 cursor-pointer"
              >
                FAQ
              </button>
              <div className="h-[1px] bg-slate-100 my-1.5" />
              <button
                type="button"
                onClick={() => handleContinueToBooking('mobile_menu')}
                className="btn-premium btn-premium--dark w-full h-[38px] px-4 rounded-[10px] text-[13.5px] font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Continue to Booking</span>
                <ArrowRight className="w-3.5 h-3.5 text-white" strokeWidth={2.2} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* =================================================================
          SECTION 1: HERO (Curtain gradient + Interactive Trade Call Visual)
         ================================================================= */}
      <section
        className="relative w-full pt-[108px] md:pt-[124px] pb-16 md:pb-24 px-4 sm:px-6 overflow-hidden"
        style={{
          background:
            'linear-gradient(180deg, #082a6b 0%, #0b3d99 18%, #1263d6 42%, #2e86f0 64%, #8dc3f9 80%, #d9ecff 92%, #f5f6f8 100%)',
        }}
      >
        <HeroCurtainBackground />

        <div className="relative z-10 w-full max-w-[1187px] mx-auto">
          {/* Breadcrumb */}
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0.2 : 0.5, ease: EASE }}
            className="flex justify-center mb-6"
          >
            <div
              className="h-[28px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-sans"
              style={{
                background: 'rgba(255, 255, 255, 0.14)',
                border: '1px solid rgba(255, 255, 255, 0.28)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
              }}
            >
              <button
                type="button"
                onClick={() => navigate('/')}
                className="text-white/80 hover:text-white transition-colors cursor-pointer font-medium"
              >
                Home
              </button>
              <ChevronRight className="w-3 h-3 text-white/60" strokeWidth={2.2} aria-hidden="true" />
              <span className="text-white font-semibold">30-Day Founding Pilot</span>
            </div>
          </motion.div>

          {/* Centered Headline + Copy */}
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0.2 : 0.65, delay: 0.06, ease: EASE }}
            className="max-w-[820px] mx-auto text-center"
          >
            <h1 className="font-display font-semibold text-[clamp(36px,4.8vw,60px)] leading-[1.06] tracking-[-0.035em] text-white">
              Try an AI Receptionist in Your Business for 30 Days.
            </h1>

            <p className="mt-5 text-[16px] sm:text-[18px] leading-[1.6] text-white/90 font-normal max-w-[660px] mx-auto">
              We&apos;re inviting selected trade businesses to experience how an AI receptionist can
              answer incoming calls, capture customer enquiries, and help prevent opportunities from
              being missed.
            </p>

            {/* 4 Offer Highlights */}
            <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-w-[780px] mx-auto text-left">
              {[
                '30-day pilot',
                'No setup fee',
                'No monthly management fee',
                'Only pay actual AI and phone usage',
              ].map((highlight) => (
                <div
                  key={highlight}
                  className="px-3.5 py-2.5 rounded-[12px] flex items-center gap-2.5 text-[13px] font-medium text-white"
                  style={{
                    background: 'rgba(255, 255, 255, 0.13)',
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    backdropFilter: 'blur(10px)',
                    WebkitBackdropFilter: 'blur(10px)',
                  }}
                >
                  <span className="w-5 h-5 rounded-full bg-[#6eedc2] text-[#053b29] flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                  <span className="leading-snug">{highlight}</span>
                </div>
              ))}
            </div>

            {/* Primary CTA */}
            <div className="mt-8 flex flex-col items-center">
              <button
                type="button"
                onClick={() => handleContinueToBooking('hero')}
                className="btn-premium btn-premium--mint btn-glitter group h-[54px] px-8 rounded-[14px] text-[15.5px] font-semibold cursor-pointer select-none flex items-center justify-center gap-2.5 shadow-[0_18px_40px_-12px_rgba(110,237,194,0.55)]"
              >
                <span>Continue to Booking</span>
                <ArrowRight className="btn-arrow w-4 h-4" strokeWidth={2.2} />
              </button>
              <p className="mt-3 text-[13px] text-white/85 font-medium">
                No commitment to continue with a paid plan after the pilot.
              </p>
            </div>
          </motion.div>

          {/* Hero Visual: Frosted Glass Incoming Call Showcase */}
          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0.25 : 0.7, delay: 0.16, ease: EASE }}
            className="mt-11 md:mt-14 max-w-[1040px] mx-auto"
          >
            <div
              className="w-full rounded-[28px] p-2.5 sm:p-3.5"
              style={{
                background: 'rgba(255, 255, 255, 0.45)',
                backdropFilter: 'blur(22px) saturate(160%)',
                WebkitBackdropFilter: 'blur(22px) saturate(160%)',
                border: '1px solid rgba(255, 255, 255, 0.75)',
                boxShadow:
                  '0 36px 90px -28px rgba(4, 30, 100, 0.4), 0 8px 24px -12px rgba(4, 30, 100, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
              }}
            >
              <div className="w-full rounded-[22px] bg-white border border-[rgba(11,21,48,0.08)] overflow-hidden">
                {/* Console Top Bar + Trade Selector */}
                <div className="px-5 py-4 border-b border-[#eceff5] flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-[12px] flex items-center justify-center shrink-0"
                      style={{
                        background: 'linear-gradient(145deg, #7aa9ff, #1d4ed8)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), 0 6px 14px -6px rgba(29,78,216,0.4)',
                      }}
                    >
                      <PhoneIncoming className="w-4 h-4 text-white stroke-[2.2]" />
                    </div>
                    <div className="text-left">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[15.5px] font-bold text-[#0b1530]">
                          Incoming customer call
                        </span>
                        <span className="h-[22px] px-2.5 rounded-[7px] bg-[#dcfce7] text-[#15803d] text-[11.5px] font-semibold inline-flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]" />
                          <span>Answered</span>
                        </span>
                      </div>
                      <p className="text-[12.5px] text-[#64748b] mt-0.5">
                        {activeScenario.businessName} · Illustrative UK trade call-handling flow
                      </p>
                    </div>
                  </div>

                  {/* Trade Scenario Switcher */}
                  <div
                    className="bg-[#f3f5fa] rounded-[12px] p-1 inline-flex flex-wrap gap-1"
                    role="tablist"
                    aria-label="Select trade example"
                  >
                    {TRADE_SCENARIOS.map((sc) => {
                      const active = sc.id === activeScenarioId;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveScenarioId(sc.id)}
                          className={`h-[34px] px-3 rounded-[9px] text-[12.5px] font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-white text-[#0b1530] shadow-[0_2px_8px_rgba(30,60,160,0.12)]'
                              : 'text-[#64748b] hover:text-[#0b1530]'
                          }`}
                        >
                          {sc.tradeLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Console Body: 3 Columns mirroring HeroCallConsole */}
                <div className="grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_280px]">
                  {/* Column 1: Receptionist Call Status */}
                  <div
                    className="p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-[#eceff5] flex flex-row lg:flex-col items-center justify-between lg:justify-center text-left lg:text-center gap-4"
                    style={{ background: 'linear-gradient(180deg, #f8faff 0%, #eef3ff 100%)' }}
                  >
                    <div className="flex lg:flex-col items-center gap-3.5">
                      <div
                        className="w-14 h-14 lg:w-20 lg:h-20 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          background: 'linear-gradient(145deg, #7aa9ff, #1d4ed8)',
                          border: '1px solid rgba(255, 255, 255, 0.5)',
                          boxShadow: '0 18px 34px -16px rgba(29, 78, 216, 0.55)',
                        }}
                      >
                        <AppsianMark size={30} fill="#ffffff" />
                      </div>
                      <div>
                        <p className="text-[15.5px] font-bold text-[#0b1530]">AI Receptionist</p>
                        <p className="text-[12.5px] text-[#15803d] font-medium mt-0.5 flex items-center lg:justify-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] inline-block" />
                          <span>Routed call · {activeScenario.duration}</span>
                        </p>
                      </div>
                    </div>

                    <div className="hidden lg:flex items-center gap-3 mt-4">
                      <div className="w-11 h-11 rounded-full bg-[#dcfce7] text-[#15803d] flex items-center justify-center border border-[#bbf7d0]">
                        <Phone className="w-4 h-4 stroke-[2.2]" />
                      </div>
                      <div className="w-11 h-11 rounded-full bg-white text-[#94a3b8] flex items-center justify-center border border-[#e2e8f0]">
                        <PhoneOff className="w-4 h-4 stroke-[2]" />
                      </div>
                    </div>
                  </div>

                  {/* Column 2: Call Conversation Exchange */}
                  <div className="p-5 sm:p-6 bg-white flex flex-col justify-between gap-4 border-b lg:border-b-0">
                    <div className="flex items-center justify-between text-[12px] text-[#64748b]">
                      <span className="font-semibold text-[#0b1530] text-[13.5px]">
                        Example call exchange
                      </span>
                      <span className="tabular-nums px-2.5 py-1 rounded-[8px] bg-[#f3f5fa] font-medium">
                        {activeScenario.tradeLabel}
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div className="rounded-[14px] bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 text-left">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748b] block mb-1">
                          Incoming caller
                        </span>
                        <p className="text-[13.5px] leading-[1.55] text-[#0b1530]">
                          &ldquo;{activeScenario.callerLine}&rdquo;
                        </p>
                      </div>

                      <div className="rounded-[14px] bg-[#EEF4FF] border border-[#D4E2FF] p-3.5 text-left">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#1d4ed8] block mb-1">
                          Your AI receptionist
                        </span>
                        <p className="text-[13.5px] leading-[1.55] text-[#0b1530]">
                          &ldquo;{activeScenario.aiLine}&rdquo;
                        </p>
                      </div>
                    </div>

                    <p className="text-[12px] text-[#64748b] text-left">
                      Configured specifically around your services, service areas, FAQs, and agreed call-handling rules.
                    </p>
                  </div>

                  {/* Column 3: Captured Enquiry Record */}
                  <div className="p-5 bg-[#fafbff] lg:border-l border-[#eceff5] flex flex-col justify-between gap-3 text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[14px] font-bold text-[#0b1530]">Enquiry details</span>
                      <span className="bg-[#e8f0ff] text-[#1d4ed8] text-[11px] font-semibold rounded-[7px] px-2 py-1">
                        4 of 4 captured
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {[
                        { label: 'ISSUE', val: activeScenario.issue, Icon: Wrench },
                        { label: 'CALLER', val: activeScenario.caller, Icon: User },
                        { label: 'AREA', val: activeScenario.location, Icon: MapPin },
                        { label: 'TIMING', val: activeScenario.timing, Icon: CalendarClock },
                      ].map(({ label, val, Icon }) => (
                        <div
                          key={label}
                          className="rounded-[12px] px-3 py-2.5 border border-[#eef1f7] bg-white flex items-center gap-2.5"
                        >
                          <span className="w-8 h-8 rounded-[9px] bg-[#eef4ff] text-[#2563eb] flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4 stroke-[2]" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#94a3b8] leading-none">
                              {label}
                            </div>
                            <div className="text-[13px] font-semibold text-[#0b1530] leading-snug mt-0.5 truncate">
                              {val}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2.5 border-t border-[#eceff5] flex items-center justify-between text-[12px]">
                      <span className="text-[#64748b] font-medium">Outcome</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] bg-[#dcfce7] text-[#15803d] font-semibold">
                        <Check className="w-3 h-3 stroke-[2.5]" />
                        <span>{activeScenario.statusNote}</span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* =================================================================
          SECTION 2: WHY WE'RE OFFERING THIS
         ================================================================= */}
      <section className="w-full py-16 md:py-24 px-4 sm:px-6">
        <div className="max-w-[1187px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-10 lg:gap-14 items-start">
            <div className="text-left lg:sticky lg:top-24">
              <SectionTag label="Why This Pilot Exists" icon="sparkles" className="mb-5" />
              <h2 className="font-display font-semibold text-[clamp(30px,3.6vw,46px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530]">
                Experience It in Your Own Business. Not Just in a Demo.
              </h2>
              <p className="mt-5 text-[16px] leading-[1.65] text-[#4B5563]">
                Short demos rarely show how a system performs when real customers ring in during a
                busy week. We run this 30-day pilot so genuine trade businesses can test an AI
                receptionist in day-to-day operations.
              </p>
              <p className="mt-4 text-[15.5px] leading-[1.65] text-[#4B5563]">
                The AI receptionist can handle calls routed to it, answer configured questions,
                collect customer details, and capture enquiries according to the agreed setup.
              </p>
              <div className="mt-6 p-4 rounded-[16px] bg-white border border-[rgba(11,21,48,0.08)]">
                <p className="text-[13.5px] leading-[1.55] text-[#5B5F68]">
                  <strong className="text-[#0b1530]">Straightforward expectations:</strong> We
                  don&apos;t promise guaranteed jobs, revenue, or bookings. The goal of the 30 days
                  is to show you accurately how it handles real calls for your trade.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5">
              {WHY_OFFERING_SITUATIONS.map((item, index) => (
                <div
                  key={item.title}
                  className="bg-white rounded-[20px] p-5 sm:p-6 border border-[rgba(11,21,48,0.07)] shadow-[0_6px_24px_-10px_rgba(11,21,48,0.06)] flex items-start gap-4 text-left"
                >
                  <div className="w-9 h-9 rounded-[11px] bg-[#EEF4FF] text-[#1d4ed8] font-display font-semibold text-[14px] tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                    0{index + 1}
                  </div>
                  <div>
                    <h3 className="text-[16.5px] font-semibold text-[#0b1530] leading-snug">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-[14.5px] leading-[1.6] text-[#5B5F68]">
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
          SECTION 3: HOW THE 30-DAY PILOT WORKS (White Rounded Container)
         ================================================================= */}
      <section id="how-pilot-works" className="w-full px-4 sm:px-6 py-4">
        <div className="max-w-[1187px] mx-auto bg-white rounded-[28px] md:rounded-[36px] border border-[rgba(11,21,48,0.07)] px-6 sm:px-10 md:px-14 py-14 md:py-20 shadow-[0_12px_40px_-18px_rgba(11,21,48,0.06)]">
          <div className="max-w-[680px] mx-auto text-center mb-12 md:mb-14">
            <SectionTag label="Pilot Process" icon="rocket" className="mb-5" />
            <h2 className="font-display font-semibold text-[clamp(30px,3.6vw,46px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530]">
              How the 30-Day Pilot Works
            </h2>
            <p className="mt-4 text-[16px] leading-[1.6] text-[#5B5F68]">
              Four structured stages from learning your business to testing live calls and reviewing
              your results at the end of 30 days.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {PILOT_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-[22px] bg-[#F8FAFC] border border-[#E2E8F0] p-6 sm:p-7 flex flex-col justify-between text-left"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="h-8 px-3 rounded-[9px] bg-[#EEF4FF] border border-[#D4E2FF] text-[#1d4ed8] text-[12.5px] font-semibold tabular-nums inline-flex items-center">
                      Step {item.step}
                    </span>
                    {item.step === '03' && (
                      <span className="text-[12px] font-medium text-[#0f7a5a] bg-[#E8FAF1] px-2.5 py-1 rounded-[7px]">
                        Clock starts after approval
                      </span>
                    )}
                  </div>
                  <h3 className="font-display font-semibold text-[20px] sm:text-[22px] text-[#0b1530] tracking-[-0.02em] leading-tight">
                    {item.label}
                  </h3>
                  <p className="mt-3 text-[15px] leading-[1.65] text-[#4B5563]">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 4: WHAT'S INCLUDED
         ================================================================= */}
      <section className="w-full py-16 md:py-24 px-4 sm:px-6">
        <div className="max-w-[1187px] mx-auto">
          <div className="max-w-[700px] mx-auto text-center mb-12">
            <SectionTag label="Included In The Pilot" icon="layout-grid" className="mb-5" />
            <h2 className="font-display font-semibold text-[clamp(30px,3.6vw,46px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530]">
              Everything You Need to Test Your AI Receptionist.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {WHATS_INCLUDED_ITEMS.map((item) => (
              <div
                key={item}
                className="bg-white rounded-[20px] p-5 sm:p-6 border border-[rgba(11,21,48,0.07)] shadow-[0_6px_22px_-12px_rgba(11,21,48,0.08)] flex flex-col justify-between gap-4 text-left"
              >
                <div className="w-9 h-9 rounded-[10px] bg-[#EEF4FF] text-[#2563eb] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 stroke-[2]" />
                </div>
                <p className="text-[15px] font-medium leading-[1.55] text-[#0b1530]">{item}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 5: PRICING & WHAT YOU'LL PAY
         ================================================================= */}
      <section id="pilot-pricing" className="w-full px-4 sm:px-6 pb-16 md:pb-24">
        <div className="max-w-[1000px] mx-auto bg-white rounded-[28px] md:rounded-[34px] border border-[rgba(11,21,48,0.08)] p-6 sm:p-10 md:p-12 shadow-[0_20px_50px_-28px_rgba(11,21,48,0.14)]">
          <div className="text-center max-w-[640px] mx-auto">
            <SectionTag label="Transparent Pricing" icon="badge-dollar-sign" className="mb-5" />
            <h2 className="font-display font-semibold text-[clamp(30px,3.6vw,44px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530]">
              No Setup Fee. No Monthly Management Fee.
            </h2>
            <p className="mt-3.5 text-[15.5px] leading-[1.6] text-[#5B5F68]">
              During the 30-day pilot, our build and management fees are waived in full. Here is
              the exact cost breakdown:
            </p>
          </div>

          {/* Clean Tabular Breakdown Table */}
          <div className="mt-8 overflow-hidden rounded-[20px] border border-[#E2E8F0]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <th className="py-3.5 px-5 sm:px-6 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[#64748b]">
                    Item
                  </th>
                  <th className="py-3.5 px-5 sm:px-6 text-[12.5px] font-semibold uppercase tracking-[0.06em] text-[#64748b] text-right">
                    Cost
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F7] bg-white">
                {PRICING_ROWS.map((row) => (
                  <tr key={row.item}>
                    <td className="py-4 px-5 sm:px-6 text-[15px] sm:text-[16px] font-medium text-[#0b1530]">
                      {row.item}
                    </td>
                    <td
                      className={`py-4 px-5 sm:px-6 text-[15px] sm:text-[16px] text-right tabular-nums ${
                        row.muted
                          ? 'font-medium text-[#334155]'
                          : 'font-bold text-[#0f7a5a]'
                      }`}
                    >
                      {row.cost}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
            <div className="rounded-[16px] bg-[#F8FAFC] border border-[#E2E8F0] p-5">
              <p className="text-[14.5px] leading-[1.6] text-[#334155]">
                <strong className="text-[#0b1530]">Actual usage only:</strong> You only cover the
                actual costs of AI processing and phone usage generated by your receptionist during
                the pilot.
              </p>
            </div>
            <div className="rounded-[16px] bg-[#EEF4FF] border border-[#D4E2FF] p-5">
              <p className="text-[14.5px] leading-[1.6] text-[#1e3a8a]">
                <strong className="text-[#0b1530]">Agreed upfront:</strong> The exact applicable
                usage rates will be explained and agreed with you before the system goes live.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 6: WHAT WE NEED FROM YOU
         ================================================================= */}
      <section className="w-full px-4 sm:px-6 pb-16 md:pb-24">
        <div className="max-w-[1187px] mx-auto bg-white rounded-[28px] md:rounded-[36px] border border-[rgba(11,21,48,0.07)] p-6 sm:p-10 md:p-14">
          <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.05fr] gap-10 items-start">
            <div className="text-left">
              <SectionTag label="Getting Ready" icon="list-checks" className="mb-5" />
              <h2 className="font-display font-semibold text-[clamp(28px,3.4vw,42px)] leading-[1.1] tracking-[-0.03em] text-[#0b1530]">
                A Few Things We Need to Get Started.
              </h2>
              <p className="mt-4 text-[15.5px] leading-[1.65] text-[#5B5F68]">
                To configure an accurate AI receptionist that reflects how your business operates, we
                ask you to provide a few straightforward details during onboarding.
              </p>

              {/* Required Approval Callout */}
              <div className="mt-6 rounded-[18px] bg-[#F5F8FF] border border-[#D4E2FF] p-5 flex items-start gap-3.5">
                <span className="w-9 h-9 rounded-[10px] bg-[#2563eb] text-white flex items-center justify-center shrink-0 mt-0.5">
                  <FileCheck2 className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#0b1530]">
                    Your approval before going live
                  </h3>
                  <p className="mt-1 text-[14px] leading-[1.6] text-[#475569]">
                    You must review and approve your call flow, responses, and phone routing before
                    the AI receptionist goes live. Nothing starts handling customer calls without your
                    sign-off.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {CLIENT_REQUIREMENTS.map((reqText, idx) => (
                <div
                  key={reqText}
                  className="rounded-[18px] bg-[#F8FAFC] border border-[#E2E8F0] p-5 text-left flex items-start gap-3"
                >
                  <span className="w-7 h-7 rounded-full bg-white border border-[#CBD5E1] text-[#0b1530] text-[12px] font-semibold tabular-nums flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <p className="text-[14.5px] leading-[1.55] text-[#1e293b] font-medium">
                    {reqText}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTIONS 7 & 8: AFTER 30 DAYS + WHAT WE ASK IN RETURN
         ================================================================= */}
      <section className="w-full px-4 sm:px-6 pb-16 md:pb-24">
        <div className="max-w-[1187px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Section 7: What Happens After 30 Days? */}
          <div className="bg-white rounded-[28px] border border-[rgba(11,21,48,0.08)] p-7 sm:p-10 flex flex-col justify-between text-left shadow-[0_10px_34px_-18px_rgba(11,21,48,0.08)]">
            <div>
              <div className="w-11 h-11 rounded-[12px] bg-[#EEF4FF] text-[#2563eb] flex items-center justify-center mb-5">
                <ShieldCheck className="w-5 h-5 stroke-[2]" />
              </div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#2563eb]">
                What Happens After 30 Days?
              </p>
              <h2 className="mt-2 font-display font-semibold text-[clamp(26px,2.8vw,34px)] leading-[1.12] tracking-[-0.025em] text-[#0b1530]">
                No Automatic Subscription. You Decide.
              </h2>
              <p className="mt-4 text-[15.5px] leading-[1.65] text-[#4B5563]">
                When the 30-day pilot finishes, there is no automatic rollover, no surprise invoice,
                and no commitment to stay. We review how the receptionist performed together.
              </p>
            </div>

            <div className="mt-6 pt-5 border-t border-[#EEF1F7] space-y-2.5 text-[14.5px] text-[#334155]">
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#2563eb] shrink-0 mt-1" strokeWidth={2.4} />
                <span>
                  <strong className="text-[#0b1530]">If you want to continue:</strong> You manually
                  select a plan, complete payment, and complete account verification and activation.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#2563eb] shrink-0 mt-1" strokeWidth={2.4} />
                <span>
                  <strong className="text-[#0b1530]">If you decide not to continue:</strong> We
                  simply disable the call routing at the end of your 30 days.
                </span>
              </div>
            </div>
          </div>

          {/* Section 8: What We Ask in Return */}
          <div className="bg-[#0b1530] text-white rounded-[28px] p-7 sm:p-10 flex flex-col justify-between text-left relative overflow-hidden shadow-[0_18px_46px_-22px_rgba(11,21,48,0.45)]">
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(80% 70% at 100% 0%, rgba(46,134,240,0.28), rgba(11,21,48,0) 70%)',
              }}
            />
            <div className="relative z-10">
              <div className="w-11 h-11 rounded-[12px] bg-white/10 border border-white/15 text-[#6eedc2] flex items-center justify-center mb-5">
                <Video className="w-5 h-5 stroke-[2]" />
              </div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6eedc2]">
                What We Ask in Return
              </p>
              <h2 className="mt-2 font-display font-semibold text-[clamp(26px,2.8vw,34px)] leading-[1.12] tracking-[-0.025em] text-white">
                A Fair Exchange.
              </h2>
              <p className="mt-4 text-[15.5px] leading-[1.65] text-white/85">
                Because we waive both our setup fee and monthly management fee for 30 days, we ask
                for something simple and fair in return.
              </p>
              <p className="mt-3 text-[15.5px] leading-[1.65] text-white/85">
                If you complete the 30-day pilot and have a genuine positive experience with how your
                AI receptionist handled calls for your business, we ask that you record a short,
                honest video testimonial sharing your real feedback.
              </p>
            </div>

            <div className="relative z-10 mt-6 pt-5 border-t border-white/15 flex items-center gap-2.5 text-[13.5px] text-white/80">
              <Sparkles className="w-4 h-4 text-[#6eedc2] shrink-0" />
              <span>Real feedback from real UK trades — never scripted.</span>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          SECTION 9: FAQ (Matches FaqSection layout)
         ================================================================= */}
      <section id="pilot-faq" className="w-full pb-16 md:pb-24 px-4 sm:px-6">
        <div className="max-w-[1187px] mx-auto">
          <div className="max-w-[680px] mx-auto text-center mb-12">
            <SectionTag label="Pilot Questions" icon="circle-help" className="mb-5" />
            <h2 className="font-display font-semibold text-[clamp(30px,3.6vw,46px)] leading-[1.08] tracking-[-0.03em] text-[#0b1530]">
              Questions About the 30-Day Pilot
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
            <div className="flex flex-col gap-3.5">
              {PILOT_FAQS_LEFT.map((item) => renderFaqRow(item))}
            </div>
            <div className="flex flex-col gap-3.5">
              {PILOT_FAQS_RIGHT.map((item) => renderFaqRow(item))}
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
          FINAL CTA BAND (Matches site FinalCtaBand)
         ================================================================= */}
      <section className="w-full px-4 sm:px-6 pb-20 md:pb-28">
        <div
          className="max-w-[1187px] mx-auto rounded-[28px] md:rounded-[36px] px-6 sm:px-10 py-14 md:py-20 text-center text-white relative overflow-hidden"
          style={{
            background:
              'linear-gradient(155deg, #082a6b 0%, #0b3d99 30%, #1263d6 68%, #2e86f0 100%)',
          }}
        >
          <HeroCurtainBackground />
          <div className="relative z-10 max-w-[660px] mx-auto flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[12px] font-medium text-white mb-5">
              <Clock className="w-3.5 h-3.5 text-[#6eedc2]" />
              <span>30-Day Founding Pilot · £0 Setup &amp; £0 Management Fee</span>
            </div>
            <h2 className="font-display font-semibold text-[clamp(30px,3.8vw,48px)] leading-[1.08] tracking-[-0.03em] text-white">
              Ready to Test an AI Receptionist on Real Calls?
            </h2>
            <p className="mt-4 text-[16px] leading-[1.6] text-white/88 max-w-[540px]">
              Tell us about your trade business on the next page. We&apos;ll confirm usage rates,
              prepare your custom setup, and review everything with you before going live.
            </p>
            <button
              type="button"
              onClick={() => handleContinueToBooking('bottom_cta')}
              className="mt-8 btn-premium btn-premium--mint btn-glitter group h-[54px] px-8 rounded-[14px] text-[15.5px] font-semibold cursor-pointer select-none flex items-center justify-center gap-2.5 shadow-[0_18px_40px_-12px_rgba(110,237,194,0.5)]"
            >
              <span>Continue to Booking</span>
              <ArrowRight className="btn-arrow w-4 h-4" strokeWidth={2.2} />
            </button>
            <p className="mt-3 text-[13px] text-white/80">
              No automatic subscription after 30 days. Actual AI and phone usage paid by the client.
            </p>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};
