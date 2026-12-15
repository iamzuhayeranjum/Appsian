import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  MessageSquareText,
  Share2,
} from 'lucide-react';
import {
  buildRevenueCalculatorShareUrl,
  DEFAULT_CALCULATOR_INPUTS,
  type RevenueCalculatorInputs,
} from '../lib/revenueCalculator';
import { RevenueCalculatorWidget } from './RevenueCalculatorWidget';

interface AdminRevenueCalculatorTabProps {
  onToast: (msg: string) => void;
}

export const AdminRevenueCalculatorTab: React.FC<AdminRevenueCalculatorTabProps> = ({
  onToast,
}) => {
  const [inputs, setInputs] = useState<RevenueCalculatorInputs>(DEFAULT_CALCULATOR_INPUTS);
  const [presetId, setPresetId] = useState<string>('general');
  const [businessLabel, setBusinessLabel] = useState<string>('');
  const [includePrefill, setIncludePrefill] = useState<boolean>(false);
  const [includeLinkedinUtm, setIncludeLinkedinUtm] = useState<boolean>(true);
  const [copiedKey, setCopiedKey] = useState<'clean' | 'linkedin' | 'custom' | 'dm' | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://appsianai.digital';

  const cleanShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
      }),
    [origin]
  );

  const linkedinShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
        utmSource: 'linkedin',
      }),
    [origin]
  );

  const customShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
        utmSource: includeLinkedinUtm ? 'linkedin' : undefined,
        includePrefill,
        inputs,
        presetId,
        businessLabel,
      }),
    [origin, includeLinkedinUtm, includePrefill, inputs, presetId, businessLabel]
  );

  const dmReplySnippet = useMemo(() => {
    const cleanBiz = businessLabel.trim();
    const intro = cleanBiz
      ? `Here’s the free missed-call revenue calculator prepared for ${cleanBiz}:`
      : `Here’s the free missed-call revenue calculator for UK trades:`;
    return `${intro}\n\n${customShareUrl}\n\nNo signup required — just pop in your 5 numbers to see your weekly, monthly and yearly estimate.`;
  }, [businessLabel, customShareUrl]);

  const handleCopy = async (
    value: string,
    key: 'clean' | 'linkedin' | 'custom' | 'dm',
    toastText: string
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast(toastText);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2400);
    } catch {
      onToast(value);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
            Revenue Calculator
          </h1>
          <p className="text-[14px] text-[#5B5F68] mt-0.5">
            Shareable UK trades missed-call revenue calculator — ready for your LinkedIn post and
            DM replies, with no signup required for visitors.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={customShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#111827] hover:bg-gray-50 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ExternalLink size={14} />
            <span>Open Public Page</span>
          </a>

          <button
            type="button"
            onClick={() =>
              void handleCopy(cleanShareUrl, 'clean', 'Copied clean calculator link.')
            }
            className="h-[40px] px-4 rounded-[11px] bg-[#0A0A0A] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap"
          >
            {copiedKey === 'clean' ? (
              <Check size={14} className="text-[#6EEDC2]" />
            ) : (
              <Share2 size={14} className="text-[#6EEDC2]" />
            )}
            <span>{copiedKey === 'clean' ? 'Link Copied' : 'Copy Public Link'}</span>
          </button>
        </div>
      </div>

      {/* Shareable Links & DM Builder Card */}
      <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Quick Links */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Link2 size={15} className="text-[#3555F0]" />
              <h2 className="text-[15.5px] font-semibold text-[#111827]">
                Ready-to-Share Links
              </h2>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between text-[12px] font-medium text-[#5B5F68] mb-1">
                  <span>Direct Public Link (Post or DM)</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={cleanShareUrl}
                    aria-label="Direct public calculator URL"
                    className="flex-1 h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[12.5px] font-mono text-[#111827] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(cleanShareUrl, 'clean', 'Copied direct calculator link.')
                    }
                    className="h-[38px] px-3.5 rounded-[10px] bg-[#EEF4FF] text-[#3555F0] text-[12.5px] font-medium hover:bg-[#E0EBFF] inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'clean' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedKey === 'clean' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[12px] font-medium text-[#5B5F68] mb-1">
                  <span>LinkedIn Post / DM Link (with UTM tracking)</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={linkedinShareUrl}
                    aria-label="LinkedIn UTM calculator URL"
                    className="flex-1 h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[12.5px] font-mono text-[#111827] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(
                        linkedinShareUrl,
                        'linkedin',
                        'Copied LinkedIn tracking link.'
                      )
                    }
                    className="h-[38px] px-3.5 rounded-[10px] bg-[#EEF4FF] text-[#3555F0] text-[12.5px] font-medium hover:bg-[#E0EBFF] inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'linkedin' ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedKey === 'linkedin' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Custom Tailored Link & DM Reply */}
          <div className="space-y-4 lg:border-l lg:border-black/[0.06] lg:pl-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareText size={15} className="text-[#0F7A5A]" />
                <h2 className="text-[15.5px] font-semibold text-[#111827]">
                  Personalise &amp; Reply to &lsquo;CALCULATOR&rsquo; DMs
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="admin-calc-business"
                  className="block text-[12px] font-medium text-[#5B5F68] mb-1"
                >
                  Prospect business name (optional)
                </label>
                <input
                  id="admin-calc-business"
                  type="text"
                  value={businessLabel}
                  onChange={(e) => setBusinessLabel(e.target.value)}
                  placeholder="e.g. Oakridge Roofing"
                  className="w-full h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[13px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                />
              </div>

              <div className="flex flex-col justify-end gap-1.5 pb-1">
                <label className="flex items-center gap-2 text-[12.5px] text-[#111827] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includePrefill}
                    onChange={(e) => setIncludePrefill(e.target.checked)}
                    className="w-4 h-4 rounded border-black/20 text-[#3555F0] focus:ring-[#3555F0]"
                  />
                  <span>Pre-fill current 5 inputs in URL</span>
                </label>

                <label className="flex items-center gap-2 text-[12.5px] text-[#111827] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeLinkedinUtm}
                    onChange={(e) => setIncludeLinkedinUtm(e.target.checked)}
                    className="w-4 h-4 rounded border-black/20 text-[#3555F0] focus:ring-[#3555F0]"
                  />
                  <span>Include LinkedIn UTM tags</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void handleCopy(customShareUrl, 'custom', 'Copied tailored calculator URL.')
                }
                className="h-[38px] px-3.5 rounded-[10px] bg-white border border-black/10 text-[12.5px] font-medium text-[#111827] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'custom' ? (
                  <Check size={13} className="text-[#0F7A5A]" />
                ) : (
                  <Copy size={13} />
                )}
                <span>{copiedKey === 'custom' ? 'Custom URL Copied' : 'Copy Custom URL'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopy(dmReplySnippet, 'dm', 'Copied DM reply message with link.')
                }
                className="h-[38px] px-3.5 rounded-[10px] bg-[#E8FAF1] border border-[#A7F3D0] text-[12.5px] font-medium text-[#0F7A5A] hover:bg-[#DCF7E9] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'dm' ? <Check size={13} /> : <MessageSquareText size={13} />}
                <span>{copiedKey === 'dm' ? 'DM Reply Copied' : 'Copy DM Reply + Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Interactive Calculator Preview */}
      <RevenueCalculatorWidget
        inputs={inputs}
        presetId={presetId}
        onInputsChange={(nextInputs, nextPreset) => {
          setInputs(nextInputs);
          setPresetId(nextPreset);
        }}
        onPresetChange={setPresetId}
        showPrimaryCta={false}
        showShareScenarioButton={true}
        onCopySuccess={() =>
          onToast('Copied pre-filled calculator link with current numbers.')
        }
      />
    </div>
  );
};
