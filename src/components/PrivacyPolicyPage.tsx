import React, { useEffect } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { AppsianIcon } from './AppsianLogo';
import { navigate } from '../lib/navigate';

export const POLICY_VERSION = '2026-11';

export const PrivacyPolicyPage: React.FC = () => {
  useEffect(() => {
    document.title = 'Privacy Policy | Appsian';
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] font-['Inter',sans-serif] flex flex-col">
      <header className="w-full border-b border-black/[0.06] bg-white/90 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-[920px] mx-auto px-5 h-[64px] flex items-center justify-between">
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
            onClick={() => navigate('/')}
            className="h-[36px] px-3.5 rounded-[10px] border border-black/10 bg-white text-[13px] font-medium text-[#111827] flex items-center gap-1.5 hover:bg-gray-50 cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back to Home</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[820px] w-full mx-auto px-5 py-12 sm:py-16">
        <div className="bg-white rounded-[28px] p-7 sm:p-11 border border-black/[0.06] shadow-[0_12px_36px_rgba(15,23,42,0.04)] space-y-8">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EEF4FF] text-[#3555F0] text-[12px] font-medium mb-4">
              <ShieldCheck size={14} />
              <span>UK GDPR & PECR · Policy Version {POLICY_VERSION}</span>
            </div>
            <h1 className="text-[30px] sm:text-[36px] font-semibold tracking-tight text-[#111827] leading-tight">
              Appsian Privacy Policy
            </h1>
            <p className="mt-2 text-[14px] text-[#5B5F68]">
              Effective date: November 2026
            </p>
          </div>

          <section className="space-y-2.5 text-[15px] leading-relaxed text-[#374151]">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              1. Who we are and what this notice covers
            </h2>
            <p>
              Appsian provides AI inbound call reception and booking solutions for UK trade and
              service businesses. This Privacy Policy explains how we handle personal information
              when you request a resource, download a guide, book a demo, or visit our website.
            </p>
          </section>

          <section className="space-y-2.5 text-[15px] leading-relaxed text-[#374151]">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              2. Information you provide
            </h2>
            <p>
              When you submit a resource download or demo enquiry form, we collect the fields
              you enter — such as your email address, and where requested or provided, your name,
              company name, and phone number — together with the campaign link parameters (such
              as UTM tags) and your consent preferences.
            </p>
          </section>

          <section className="space-y-2.5 text-[15px] leading-relaxed text-[#374151]">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              3. How we use your details & marketing consent
            </h2>
            <p>
              We use your submitted details strictly to deliver the specific resource or demo
              you asked for. We only send occasional marketing tips, updates, or promotional
              follow-ups if you actively tick the separate optional marketing consent box on a
              resource form, in accordance with UK GDPR and PECR.
            </p>
          </section>

          <section className="space-y-2.5 text-[15px] leading-relaxed text-[#374151]">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              4. Resource page measurement & private downloads
            </h2>
            <p>
              To measure which guides are useful without using third-party tracking cookies,
              resource pages store a random anonymous visitor identifier in your browser&apos;s
              localStorage so repeated visits within 24 hours are not double-counted. Private
              download files are delivered via short-lived, signed expiring links (10 minutes).
            </p>
          </section>

          <section className="space-y-2.5 text-[15px] leading-relaxed text-[#374151]">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              5. Retention & your UK GDPR rights
            </h2>
            <p>
              We keep resource enquiry records only as long as needed for resource delivery,
              requested follow-ups, or statutory compliance (unless a shorter retention period
              is noted on a specific resource page). You have the right to request access to,
              correction of, or permanent deletion of your personal data at any time.
            </p>
            <p>
              To request deletion or ask any privacy question, email{' '}
              <a
                href="mailto:zuhayer92@gmail.com"
                className="text-[#3555F0] underline font-medium"
              >
                zuhayer92@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
};
