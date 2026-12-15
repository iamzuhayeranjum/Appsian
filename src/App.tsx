/**
 * Appsian Marketing Website
 * Pixel-for-pixel recreation of UI, UX and animation matching the reference video.
 * @license Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import Lenis from 'lenis';
import { Hero } from './components/Hero';
import { IntegrationsStrip } from './components/IntegrationsStrip';
import { MissedCallCalculator } from './components/MissedCallCalculator';
import { MeetAppsian } from './components/MeetAppsian';
import { Benefits } from './components/Benefits';
import { FeaturesSection } from './components/FeaturesSection';
import { HowItWorks } from './components/HowItWorks';
import { DarkBand1 } from './components/DarkBand1';
import { TrustRow } from './components/TrustRow';
import { WhyAppsian } from './components/WhyAppsian';
import { GettingStarted } from './components/GettingStarted';
import { PricingSection } from './components/PricingSection';
import { FaqSection } from './components/FaqSection';
import { FinalCtaBand } from './components/FinalCtaBand';
import { Footer } from './components/Footer';
import { VoiceDemoModal } from './components/VoiceDemoModal';
import { Navbar } from './components/Navbar';
import { BottomNav } from './components/BottomNav';
import { useHeroPast } from './hooks/useHeroPast';
import { Preloader, useAppReady, setGlobalAppReady, restorePageScroll } from './components/Preloader';
import { Analytics } from '@vercel/analytics/react';
import { usePathname, navigate } from './lib/navigate';
import { BookingPage } from './components/BookingPage';
import { FoundingPilotPage } from './components/FoundingPilotPage';
import { PilotReferralPortalPage } from './components/PilotReferralPortalPage';
import { AdminPage } from './components/AdminPage';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { ResourcePublicPage } from './components/ResourcePublicPage';
import { PublicVoiceDemoPage } from './components/PublicVoiceDemoPage';
import { RevenueCalculatorPage } from './components/RevenueCalculatorPage';
import { ErrorBoundary } from './components/ErrorBoundary';

export default function App() {
  const pathname = usePathname();
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);
  const pastHero = useHeroPast();
  const appReady = useAppReady();

  // Top-level failsafe: if appReady has not become true after 6.5s, force it true as a last resort
  useEffect(() => {
    const timer = setTimeout(() => {
      setGlobalAppReady(true);
      restorePageScroll();
    }, 6500);
    return () => clearTimeout(timer);
  }, []);

  // Initialize Lenis smooth scroll - control with app readiness
  useEffect(() => {
    if (
      pathname === '/booking' ||
      pathname === '/founding-pilot' ||
      pathname === '/founding-pilot/portal' ||
      pathname === '/admin' ||
      pathname === '/login' ||
      pathname === '/privacy' ||
      pathname === '/revenue-calculator' ||
      pathname === '/resources' ||
      pathname.startsWith('/resources/') ||
      pathname.startsWith('/demo/')
    ) {
      return;
    }

    const isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReducedMotion) return;

    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      orientation: 'vertical',
      gestureOrientation: 'vertical',
      smoothWheel: true,
      wheelMultiplier: 1.0,
      touchMultiplier: 1.5,
    });

    if (!appReady) {
      lenis.stop();
    } else {
      lenis.start();
    }

    let rafId = 0;
    function raf(time: number) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }

    rafId = requestAnimationFrame(raf);

    return () => {
      cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, [appReady, pathname]);

  const handleOpenDemoModal = () => {
    navigate('/booking');
  };

  const handleCloseDemoModal = () => {
    setIsDemoModalOpen(false);
  };

  const handlePlanSelect = (_planName: string) => {
    navigate('/booking');
  };

  // Client Founding Pilot Referral Portal
  if (pathname === '/founding-pilot/portal') {
    return (
      <ErrorBoundary>
        <PilotReferralPortalPage />
        <Analytics />
      </ErrorBoundary>
    );
  }

  // Dedicated 30-Day Founding Pilot landing page
  if (pathname === '/founding-pilot') {
    return (
      <ErrorBoundary>
        <FoundingPilotPage />
        <Analytics />
      </ErrorBoundary>
    );
  }

  // If path is '/booking', render the standalone BookingPage
  if (pathname === '/booking') {
    return (
      <>
        <BookingPage />
        <Analytics />
      </>
    );
  }

  // Admin resources workspace
  if (pathname === '/admin' || pathname === '/login') {
    return (
      <ErrorBoundary>
        <AdminPage />
      </ErrorBoundary>
    );
  }

  // UK GDPR Privacy Policy
  if (pathname === '/privacy') {
    return (
      <>
        <PrivacyPolicyPage />
        <Analytics />
      </>
    );
  }

  // Dynamic public gated resource page (/resources/[slug])
  if (pathname === '/resources' || pathname.startsWith('/resources/')) {
    const slug =
      pathname === '/resources'
        ? ''
        : pathname.slice('/resources/'.length).split('/')[0].toLowerCase();
    return (
      <ErrorBoundary>
        <ResourcePublicPage slug={slug} />
        <Analytics />
      </ErrorBoundary>
    );
  }

  // Personalised live AI voice agent demo (/demo/:slug)
  if (pathname.startsWith('/demo/')) {
    const slug = pathname.slice('/demo/'.length).split('/')[0].toLowerCase();
    return (
      <ErrorBoundary>
        <PublicVoiceDemoPage slug={slug} />
        <Analytics />
      </ErrorBoundary>
    );
  }

  // Shareable UK Trades Missed-Call Revenue Calculator (/revenue-calculator)
  if (pathname === '/revenue-calculator') {
    return (
      <ErrorBoundary>
        <RevenueCalculatorPage />
        <Analytics />
      </ErrorBoundary>
    );
  }

  return (
    <>
      {/* 0. Fullscreen Preloader overlay (z-index 1000) */}
      <Preloader />

      <div
        className="w-full min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col items-center"
        inert={!appReady ? true : undefined}
      >
        {/* Top Header Navigation (active while hero is in view) */}
        <Navbar onBookDemoClick={handleOpenDemoModal} pastHero={pastHero} />

      {/* 1. Hero (full viewport height, curtain gradient, flush to top) */}
      <Hero
        onBookDemoClick={handleOpenDemoModal}
        onPlayClick={handleOpenDemoModal}
      />

      {/* 2. Integrations Strip */}
      <IntegrationsStrip />

      {/* Missed-call calculator: The cost of a missed call */}
      <MissedCallCalculator />

      {/* Meet Appsian */}
      <MeetAppsian />

      {/* Benefits: Sticky stacking pastel cards */}
      <Benefits onBookDemoClick={handleOpenDemoModal} />

      {/* 3. Features (white section with 987px big card & two 485px cards) */}
      <FeaturesSection />

      {/* How it works: problem + animated call flow */}
      <HowItWorks />

      {/* 4. Dark Band 1 (sky-blue curtain variant, 1187px wide) */}
      <DarkBand1 />

      {/* 5. Three-Column Trust Row (1187px wide) */}
      <TrustRow />

      {/* Why Appsian comparison table */}
      <WhyAppsian />


      {/* 6. Pricing (1187px wide) */}
      <PricingSection onPlanSelect={handlePlanSelect} />

      {/* Getting Started (4-step timeline) */}
      <GettingStarted onSuccessDemo={handleOpenDemoModal} />

      {/* 8. FAQ (two columns, 28px radius rows) */}
      <FaqSection />

      {/* 9. Final CTA Band (curtain gradient, 1187px wide, 440px tall) */}
      <FinalCtaBand onSuccessDemo={handleOpenDemoModal} />

      {/* 10. Footer (tagline, back-to-top, giant gradient wordmark, legal pill) */}
      <Footer />

      {/* Voice Demo Modal: "Live voice demo goes here" */}
      <VoiceDemoModal
        isOpen={isDemoModalOpen}
        onClose={handleCloseDemoModal}
      />

      {/* Floating Bottom Navigation Dock (active when scrolled past hero) */}
      <BottomNav onCtaClick={handleOpenDemoModal} pastHero={pastHero} />

      <Analytics />
      </div>
    </>
  );
}
