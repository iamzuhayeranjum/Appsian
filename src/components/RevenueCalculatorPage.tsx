import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Calculator, CheckCircle2, Info } from 'lucide-react';
import { HeroCurtainBackground } from './HeroCurtainBackground';
import { AppsianMark } from './AppsianLogo';
import { SectionTag } from './SectionTag';
import { Footer } from './Footer';
import { RevenueCalculatorWidget } from './RevenueCalculatorWidget';
import {
  parseCalculatorFromSearch,
  type RevenueCalculatorInputs,
} from '../lib/revenueCalculator';
import { initGlitterTiles } from '../lib/glitterTiles';
import { navigate } from '../lib/navigate';
import { trackCalculatorEvent } from '../lib/calculatorTracking';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const RevenueCalculatorPage: React.FC = () => {
  const reduceMotion = useReducedMotion();
  const initialParsed = parseCalculatorFromSearch(
    typeof window !== 'undefined' ? window.location.search : ''
  );

  const [inputs, setInputs] = useState<RevenueCalculatorInputs>(initialParsed.inputs);
  const [presetId, setPresetId] = useState<string>(initialParsed.presetId);
  const [businessLabel] = useState<string>(initialParsed.businessLabel);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    initGlitterTiles();
    window.scrollTo(0, 0);

    const prevTitle = document.title;
    const descEl = document.querySelector('meta[name="description"]');
    const prevDesc = descEl?.getAttribute('content') || '';

    document.title = businessLabel
      ? `${businessLabel} — Missed-Call Revenue Calculator | Appsian`
      : 'Missed-Call Revenue Calculator for UK Trades | Appsian';
    if (descEl) {
      descEl.setAttribute(
        'content',
        'Free 5-input calculator for UK trade businesses. Estimate unrecovered enquiries, missed jobs, and weekly, monthly, and yearly revenue exposure — no signup required.'
      );
    }

    return () => {
      document.title = prevTitle;
      if (descEl && prevDesc) {
        descEl.setAttribute('content', prevDesc);
      }
    };
  }, [businessLabel]);

  useEffect(() => {
    void trackCalculatorEvent({ eventType: 'link_click' });
  }, []);

  const handleBookDemoCta = (ctaLocation: string) => {
    void trackCalculatorEvent({ eventType: 'cta_click', ctaLocation });
    navigate('/booking?source=revenue_calculator');
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col relative overflow-x-clip font-sans">
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0A0A0A] text-white px-4 py-3 rounded-[14px] shadow-xl text-[13.5px] font-medium flex items-center gap-2">
          <CheckCircle2 size={16} className="text-[#6EEDC2]" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Floating White Top Bar (3-zone contract matching website Navbar) */}
      <header
        role="banner"
        aria-label="Top Navigation"
        className="fixed top-0 left-0 right-0 w-full z-50 pointer-events-none"
      >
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

          <nav aria-label="Calculator Navigation" className="header-nav">
            <a
              href="#calculator-tool"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('calculator-tool');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Calculator
            </a>
            <a
              href="#how-calculated"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('how-calculated');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="/founding-pilot"
              onClick={(e) => {
                e.preventDefault();
                navigate('/founding-pilot');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Founding Pilot
            </a>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              className="header-nav-link whitespace-nowrap shrink-0"
            >
              Main Site
            </a>
          </nav>

          <div className="header-desktop-cta">
            <button
              type="button"
              onClick={() => handleBookDemoCta('navbar_desktop')}
              className="btn-premium btn-premium--dark h-[38px] px-[16px] rounded-[10px] text-[13.5px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563eb] focus-visible:outline-offset-[3px]"
            >
              <span>Book Free Demo</span>
              <ArrowRight className="btn-arrow w-3.5 h-3.5" strokeWidth={2.2} />
            </button>
          </div>

          <div className="header-mobile-controls">
            <button
              type="button"
              onClick={() => handleBookDemoCta('navbar_mobile')}
              className="btn-premium btn-premium--dark h-[34px] px-3 rounded-[9px] text-[12.5px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Book Demo</span>
              <ArrowRight className="w-3 h-3" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section with Signature Blue Curtain Gradient */}
      <section className="relative w-full pt-[108px] sm:pt-[124px] pb-[48px] sm:pb-[64px]">
        <div
          className="absolute inset-x-0 top-0 h-[560px] sm:h-[620px] pointer-events-none overflow-hidden"
          aria-hidden="true"
        >
          <HeroCurtainBackground />
        </div>

        <div className="relative z-10 max-w-[1180px] mx-auto px-4 sm:px-6">
          <motion.div
            initial={reduceMotion ? undefined : { opacity: 0, y: 14 }}
            animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: EASE }}
            className="flex flex-col items-center text-center max-w-3xl mx-auto"
          >
            <SectionTag
              label="FREE UK TRADES CALCULATOR"
              icon="badge-dollar-sign"
              variant="dark"
            />

            {businessLabel && (
              <p className="mt-4 text-[13px] font-medium text-white/90 tracking-wide">
                Prepared for {businessLabel}
              </p>
            )}

            <h1 className="mt-5 font-display font-medium text-[32px] sm:text-[46px] md:text-[52px] leading-[1.1] tracking-[-0.03em] text-white text-balance">
              How much revenue could missed calls be costing your business?
            </h1>

            <p className="mt-4 text-[16px] sm:text-[18px] leading-[1.6] text-white/85 max-w-2xl">
              Built for UK trade businesses to estimate unrecovered enquiries, missed jobs,
              and weekly, monthly, and yearly revenue exposure — no spreadsheets, no signup
              required.
            </p>
          </motion.div>

          {/* Calculator Container */}
          <motion.div
            id="calculator-tool"
            initial={reduceMotion ? undefined : { opacity: 0, y: 18 }}
            animate={reduceMotion ? undefined : { opacity: 1, y: 0 }}
            transition={{ duration: 0.75, delay: 0.08, ease: EASE }}
            className="mt-9 sm:mt-11 scroll-mt-[84px]"
          >
            <RevenueCalculatorWidget
              inputs={inputs}
              presetId={presetId}
              onInputsChange={(nextInputs, nextPreset) => {
                setInputs(nextInputs);
                setPresetId(nextPreset);
              }}
              onPresetChange={setPresetId}
              onPrimaryCtaClick={() => handleBookDemoCta('calculator_panel')}
              onCopySuccess={() =>
                showToast('Copied pre-filled calculator link to clipboard.')
              }
            />
          </motion.div>
        </div>
      </section>

      {/* Transparent Formula Explanation Section */}
      <section
        id="how-calculated"
        className="w-full max-w-[1180px] mx-auto px-4 sm:px-6 pb-16 scroll-mt-[84px]"
      >
        <div className="bg-white rounded-[26px] border border-black/[0.06] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-medium text-[22px] sm:text-[26px] text-[#0b1530] tracking-tight">
                How your estimate is calculated
              </h2>
              <p className="mt-1 text-[14.5px] text-[#51607f]">
                Every figure comes straight from the five numbers you enter—no hidden weights or inflated multipliers.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#1d4ed8] shrink-0">
              <Calculator size={15} />
              <span>52 weeks / 12 months basis</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-black/[0.06]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#2563eb]">
                01. Unrecovered Enquiries
              </p>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#2D283C]">
                We multiply weekly missed calls by your genuine enquiry rate, then subtract the
                percentage you manage to call back and recover in time.
              </p>
            </div>

            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#2563eb]">
                02. Potential Missed Jobs
              </p>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#2D283C]">
                We apply your enquiry-to-job conversion rate to those unrecovered enquiries to
                estimate how many booked jobs could be slipping away.
              </p>
            </div>

            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#2563eb]">
                03. Revenue Exposure
              </p>
              <p className="mt-1.5 text-[14.5px] leading-relaxed text-[#2D283C]">
                Potential missed jobs are multiplied by your average UK job value (£) across
                weekly, monthly, and annualised timeframes.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px] text-[#51607f]">
            <div className="flex items-start gap-2">
              <Info size={15} className="text-[#51607f] shrink-0 mt-0.5" />
              <span>
                Note: These are illustrative estimates to help size the opportunity, not
                guaranteed lost revenue.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                void trackCalculatorEvent({ eventType: 'cta_click', ctaLocation: 'founding_pilot_link' });
                navigate('/founding-pilot');
              }}
              className="text-[13px] font-semibold text-[#1d4ed8] hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
            >
              Explore the 30-Day Founding Pilot →
            </button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};
