import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  Copy,
  ExternalLink,
  Globe2,
  Link2,
  MessageSquareText,
  MousePointerClick,
  RefreshCw,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  buildRevenueCalculatorShareUrl,
  DEFAULT_CALCULATOR_INPUTS,
  type RevenueCalculatorInputs,
} from '../lib/revenueCalculator';
import {
  CALCULATOR_SOURCE_PRESETS,
  clearAdminCalculatorClicks,
  countryCodeToFlagEmoji,
  formatClickSourceLabel,
  getAdminCalculatorClicks,
  setAdminCalculatorTrackingEnabled,
  type CalculatorClicksAnalytics,
  type CalculatorTimeframeFilter,
} from '../lib/calculatorTracking';
import { RevenueCalculatorWidget } from './RevenueCalculatorWidget';

interface AdminRevenueCalculatorTabProps {
  onToast: (msg: string) => void;
}

const TIMEFRAME_OPTIONS: { id: CalculatorTimeframeFilter; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: '90d', label: '90 Days' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' },
];

export const AdminRevenueCalculatorTab: React.FC<AdminRevenueCalculatorTabProps> = ({
  onToast,
}) => {
  const [inputs, setInputs] = useState<RevenueCalculatorInputs>(DEFAULT_CALCULATOR_INPUTS);
  const [presetId, setPresetId] = useState<string>('general');
  const [businessLabel, setBusinessLabel] = useState<string>('');
  const [includePrefill, setIncludePrefill] = useState<boolean>(false);

  // Source / campaign builder state
  const [selectedSource, setSelectedSource] = useState<string>('linkedin');
  const [customSourceSlug, setCustomSourceSlug] = useState<string>('');
  const [campaignTag, setCampaignTag] = useState<string>('missed_call_calculator');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Analytics & filters state
  const [analytics, setAnalytics] = useState<CalculatorClicksAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState<boolean>(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<CalculatorTimeframeFilter>('30d');
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const dt = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [countryFilter, setCountryFilter] = useState<string>('all');
  const [togglingTracking, setTogglingTracking] = useState<boolean>(false);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [clearing, setClearing] = useState<boolean>(false);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://appsianai.digital';

  const loadAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const data = await getAdminCalculatorClicks({
        timeframe,
        from: timeframe === 'custom' ? customFrom : undefined,
        to: timeframe === 'custom' ? customTo : undefined,
        source: sourceFilter,
        country: countryFilter,
      });
      setAnalytics(data);
    } catch (err: any) {
      setAnalyticsError(err?.message || 'Unable to load link tracking analytics.');
    } finally {
      setLoadingAnalytics(false);
    }
  }, [timeframe, customFrom, customTo, sourceFilter, countryFilter]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const effectiveSource = useMemo(() => {
    if (selectedSource === '__custom__') {
      return customSourceSlug
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    }
    return selectedSource;
  }, [selectedSource, customSourceSlug]);

  const effectiveMedium = useMemo(() => {
    const matched = CALCULATOR_SOURCE_PRESETS.find((p) => p.id === effectiveSource);
    return matched ? matched.medium : 'social';
  }, [effectiveSource]);

  const cleanShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
      }),
    [origin]
  );

  const directTrackedUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
        utmSource: 'direct',
        utmMedium: 'direct',
        utmCampaign: campaignTag.trim() || undefined,
      }),
    [origin, campaignTag]
  );

  const linkedinShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
        utmSource: 'linkedin',
        utmMedium: 'social',
        utmCampaign: campaignTag.trim() || undefined,
      }),
    [origin, campaignTag]
  );

  const instagramShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
        utmSource: 'instagram',
        utmMedium: 'social',
        utmCampaign: campaignTag.trim() || undefined,
      }),
    [origin, campaignTag]
  );

  const customShareUrl = useMemo(
    () =>
      buildRevenueCalculatorShareUrl({
        origin,
        utmSource: effectiveSource || undefined,
        utmMedium: effectiveMedium,
        utmCampaign: campaignTag.trim() || undefined,
        includePrefill,
        inputs,
        presetId,
        businessLabel,
      }),
    [origin, effectiveSource, effectiveMedium, campaignTag, includePrefill, inputs, presetId, businessLabel]
  );

  const dmReplySnippet = useMemo(() => {
    const cleanBiz = businessLabel.trim();
    const intro = cleanBiz
      ? `Here’s the free missed-call revenue calculator prepared for ${cleanBiz}:`
      : `Here’s the free missed-call revenue calculator for UK trades:`;
    return `${intro}\n\n${customShareUrl}\n\nNo signup required — just pop in your 5 numbers to see your weekly, monthly and yearly estimate.`;
  }, [businessLabel, customShareUrl]);

  const handleCopy = async (value: string, key: string, toastText: string) => {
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

  const handleToggleTracking = async () => {
    const current = analytics ? analytics.trackingEnabled : true;
    const next = !current;
    setTogglingTracking(true);
    try {
      const saved = await setAdminCalculatorTrackingEnabled(next);
      setAnalytics((prev) => (prev ? { ...prev, trackingEnabled: saved } : prev));
      onToast(
        saved
          ? 'Link click tracking enabled for the calculator.'
          : 'Link click tracking paused.'
      );
    } catch (err: any) {
      onToast(err?.message || 'Failed to update tracking setting.');
    } finally {
      setTogglingTracking(false);
    }
  };

  const handleClearClicks = async () => {
    setClearing(true);
    try {
      await clearAdminCalculatorClicks();
      setConfirmClear(false);
      onToast('Cleared calculator click tracking logs.');
      await loadAnalytics();
    } catch (err: any) {
      onToast(err?.message || 'Failed to clear click tracking logs.');
    } finally {
      setClearing(false);
    }
  };

  const trackingEnabled = analytics ? analytics.trackingEnabled : true;
  const maxSourceClicks = useMemo(
    () =>
      analytics && analytics.bySource.length > 0
        ? Math.max(1, ...analytics.bySource.map((s) => s.clicks))
        : 1,
    [analytics]
  );
  const maxCountryClicks = useMemo(
    () =>
      analytics && analytics.byCountry.length > 0
        ? Math.max(1, ...analytics.byCountry.map((c) => c.clicks))
        : 1,
    [analytics]
  );
  const maxTimelineClicks = useMemo(
    () =>
      analytics && analytics.byTimeline.length > 0
        ? Math.max(1, ...analytics.byTimeline.map((t) => t.clicks))
        : 1,
    [analytics]
  );

  const topSource = analytics?.bySource[0];
  const topCountry = analytics?.byCountry[0];

  return (
    <div className="space-y-6">
      {/* Header + Tracking Switch */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
            Revenue Calculator
          </h1>
          <p className="text-[14px] text-[#5B5F68] mt-0.5">
            Shareable UK trades missed-call revenue calculator with built-in click tracking by
            source, country, and timeframe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={trackingEnabled}
            disabled={togglingTracking}
            onClick={() => void handleToggleTracking()}
            className={`h-[40px] px-3.5 rounded-[11px] border text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              trackingEnabled
                ? 'bg-[#E8FAF1] border-[#A7F3D0] text-[#0F7A5A]'
                : 'bg-white border-black/10 text-[#5B5F68]'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                trackingEnabled ? 'bg-[#0F7A5A]' : 'bg-[#9CA3AF]'
              }`}
            />
            <span>Tracking: {trackingEnabled ? 'On' : 'Paused'}</span>
          </button>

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

      {/* Shareable Tracked Links & DM Builder Card */}
      <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Quick Tracked Links per Channel */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 size={15} className="text-[#3555F0]" />
                <h2 className="text-[15.5px] font-semibold text-[#111827]">
                  Tracked Links by Source
                </h2>
              </div>
              <span className="text-[12px] text-[#5B5F68]">
                Auto-detects source &amp; country
              </span>
            </div>

            <div className="space-y-3">
              {[
                {
                  key: 'linkedin',
                  label: 'LinkedIn Post / DM Link',
                  value: linkedinShareUrl,
                  toast: 'Copied LinkedIn tracked calculator link.',
                },
                {
                  key: 'instagram',
                  label: 'Instagram Bio / Story / DM Link',
                  value: instagramShareUrl,
                  toast: 'Copied Instagram tracked calculator link.',
                },
                {
                  key: 'direct',
                  label: 'Direct Tracked Link (Email / WhatsApp / Cold DM)',
                  value: directTrackedUrl,
                  toast: 'Copied direct tracked calculator link.',
                },
              ].map((item) => (
                <div key={item.key}>
                  <div className="flex items-center justify-between text-[12px] font-medium text-[#5B5F68] mb-1">
                    <span>{item.label}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={item.value}
                      aria-label={item.label}
                      className="flex-1 h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[12.5px] font-mono text-[#111827] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(item.value, item.key, item.toast)}
                      className="h-[38px] px-3.5 rounded-[10px] bg-[#EEF4FF] text-[#3555F0] text-[12.5px] font-medium hover:bg-[#E0EBFF] inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === item.key ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedKey === item.key ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Custom Tailored Link & DM Reply */}
          <div className="space-y-4 lg:border-l lg:border-black/[0.06] lg:pl-6">
            <div className="flex items-center gap-2">
              <MessageSquareText size={15} className="text-[#0F7A5A]" />
              <h2 className="text-[15.5px] font-semibold text-[#111827]">
                Custom Tracking Builder &amp; &lsquo;CALCULATOR&rsquo; DM Reply
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="admin-calc-source"
                  className="block text-[12px] font-medium text-[#5B5F68] mb-1"
                >
                  Channel / Source
                </label>
                <select
                  id="admin-calc-source"
                  value={selectedSource}
                  onChange={(e) => setSelectedSource(e.target.value)}
                  className="w-full h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[13px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                >
                  {CALCULATOR_SOURCE_PRESETS.map((src) => (
                    <option key={src.id} value={src.id}>
                      {src.label}
                    </option>
                  ))}
                  <option value="__custom__">Custom Source...</option>
                </select>
              </div>

              {selectedSource === '__custom__' ? (
                <div>
                  <label
                    htmlFor="admin-calc-custom-source"
                    className="block text-[12px] font-medium text-[#5B5F68] mb-1"
                  >
                    Custom Source Slug
                  </label>
                  <input
                    id="admin-calc-custom-source"
                    type="text"
                    value={customSourceSlug}
                    onChange={(e) => setCustomSourceSlug(e.target.value)}
                    placeholder="e.g. cold-outreach"
                    className="w-full h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[13px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="admin-calc-campaign"
                    className="block text-[12px] font-medium text-[#5B5F68] mb-1"
                  >
                    Campaign Tag (optional)
                  </label>
                  <input
                    id="admin-calc-campaign"
                    type="text"
                    value={campaignTag}
                    onChange={(e) => setCampaignTag(e.target.value)}
                    placeholder="e.g. uk_trades_post"
                    className="w-full h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[13px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-calc-business"
                  className="block text-[12px] font-medium text-[#5B5F68] mb-1"
                >
                  Prospect Business Name (optional)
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

              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-2 text-[12.5px] text-[#111827] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includePrefill}
                    onChange={(e) => setIncludePrefill(e.target.checked)}
                    className="w-4 h-4 rounded border-black/20 text-[#3555F0] focus:ring-[#3555F0]"
                  />
                  <span>Pre-fill current 5 inputs in URL</span>
                </label>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={customShareUrl}
                aria-label="Custom tracked calculator URL"
                className="flex-1 h-[36px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[12px] font-mono text-[#5B5F68] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void handleCopy(customShareUrl, 'custom', 'Copied tailored tracked URL.')
                }
                className="h-[38px] px-3.5 rounded-[10px] bg-white border border-black/10 text-[12.5px] font-medium text-[#111827] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'custom' ? (
                  <Check size={13} className="text-[#0F7A5A]" />
                ) : (
                  <Copy size={13} />
                )}
                <span>{copiedKey === 'custom' ? 'Custom URL Copied' : 'Copy Tracked URL'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void handleCopy(dmReplySnippet, 'dm', 'Copied DM reply message with tracked link.')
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

      {/* Link Click Tracking Analytics Dashboard */}
      <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 size={17} className="text-[#3555F0]" />
              <h2 className="text-[17px] font-semibold text-[#111827]">
                Link Click Analytics (Country, Timeframe &amp; Source)
              </h2>
            </div>
            <p className="text-[13px] text-[#5B5F68] mt-0.5">
              Tracks every calculator link open and booking CTA click across LinkedIn, Instagram,
              Direct, and custom campaigns.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAnalytics()}
              disabled={loadingAnalytics}
              className="h-[36px] px-3 rounded-[10px] bg-[#F5F6F8] border border-black/[0.06] text-[12.5px] font-medium text-[#111827] hover:bg-gray-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={loadingAnalytics ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>

            {confirmClear ? (
              <div className="inline-flex items-center gap-1.5 bg-[#FEF2F2] border border-[#FECACA] px-2.5 py-1 rounded-[10px]">
                <span className="text-[12px] font-medium text-[#B91C1C]">Reset all logs?</span>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClearClicks()}
                  className="text-[12px] font-semibold text-white bg-[#DC2626] px-2.5 py-1 rounded-[7px] cursor-pointer hover:bg-[#B91C1C]"
                >
                  {clearing ? 'Clearing...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="text-[12px] font-medium text-[#5B5F68] px-2 py-1 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-[36px] px-3 rounded-[10px] bg-white border border-black/10 text-[12.5px] font-medium text-[#5B5F68] hover:text-[#DC2626] hover:border-[#FECACA] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Reset Logs</span>
              </button>
            )}
          </div>
        </div>

        {/* Timeframe + Source + Country Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 border-t border-black/[0.06]">
          <div className="flex flex-wrap items-center gap-1.5 pt-3">
            {TIMEFRAME_OPTIONS.map((tf) => {
              const active = timeframe === tf.id;
              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTimeframe(tf.id)}
                  className={`h-[34px] px-3 rounded-[9px] text-[12.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0A0A0A] text-white'
                      : 'bg-[#F5F6F8] text-[#5B5F68] hover:text-[#111827] hover:bg-gray-200/60'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}

            {timeframe === 'custom' && (
              <div className="flex flex-wrap items-center gap-2 ml-1">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Filter from date"
                  className="h-[34px] px-2.5 rounded-[9px] bg-[#F5F6F8] border border-black/[0.08] text-[12.5px] text-[#111827]"
                />
                <span className="text-[12px] text-[#5B5F68]">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Filter to date"
                  className="h-[34px] px-2.5 rounded-[9px] bg-[#F5F6F8] border border-black/[0.08] text-[12.5px] text-[#111827]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1 lg:pt-3">
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label="Filter by source"
              className="h-[34px] px-3 rounded-[9px] bg-[#F5F6F8] border border-black/[0.06] text-[12.5px] font-medium text-[#111827] focus:outline-none focus:border-[#3555F0]"
            >
              <option value="all">All Sources</option>
              {Array.from(
                new Set([
                  'linkedin',
                  'instagram',
                  'direct',
                  ...(analytics?.availableSources || []),
                ])
              ).map((src) => (
                <option key={src} value={src}>
                  {formatClickSourceLabel(src)}
                </option>
              ))}
            </select>

            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label="Filter by country"
              className="h-[34px] px-3 rounded-[9px] bg-[#F5F6F8] border border-black/[0.06] text-[12.5px] font-medium text-[#111827] focus:outline-none focus:border-[#3555F0]"
            >
              <option value="all">All Countries</option>
              {(analytics?.availableCountries || []).map((c) => (
                <option key={c.countryCode} value={c.countryCode}>
                  {countryCodeToFlagEmoji(c.countryCode)} {c.countryName}
                </option>
              ))}
            </select>

            {(sourceFilter !== 'all' || countryFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSourceFilter('all');
                  setCountryFilter('all');
                }}
                className="h-[34px] px-2.5 rounded-[9px] text-[12px] font-medium text-[#3555F0] hover:bg-[#EEF4FF] cursor-pointer"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {analyticsError && (
          <div className="rounded-[12px] bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-[13px] text-[#B91C1C]">
            {analyticsError}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div className="rounded-[16px] bg-[#F5F6F8] border border-black/[0.05] p-4">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[#5B5F68]">
              <span>Link Clicks</span>
              <MousePointerClick size={15} className="text-[#3555F0]" />
            </div>
            <div className="mt-2 text-[26px] font-semibold tracking-tight text-[#111827] tabular-nums">
              {analytics ? analytics.totals.linkClicks.toLocaleString('en-GB') : '—'}
            </div>
            <p className="mt-1 text-[12px] text-[#5B5F68] tabular-nums">
              {analytics
                ? `${analytics.totals.ctaClicks.toLocaleString('en-GB')} CTA clicks in period`
                : 'Loading...'}
            </p>
          </div>

          <div className="rounded-[16px] bg-[#F5F6F8] border border-black/[0.05] p-4">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[#5B5F68]">
              <span>Unique Visitors</span>
              <Users size={15} className="text-[#0F7A5A]" />
            </div>
            <div className="mt-2 text-[26px] font-semibold tracking-tight text-[#111827] tabular-nums">
              {analytics ? analytics.totals.uniqueVisitors.toLocaleString('en-GB') : '—'}
            </div>
            <p className="mt-1 text-[12px] text-[#5B5F68] tabular-nums">
              {analytics
                ? `${analytics.allTimeTotals.linkClicks.toLocaleString('en-GB')} all-time clicks`
                : 'Loading...'}
            </p>
          </div>

          <div className="rounded-[16px] bg-[#F5F6F8] border border-black/[0.05] p-4">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[#5B5F68]">
              <span>Top Source</span>
              <Activity size={15} className="text-[#3555F0]" />
            </div>
            <div className="mt-2 text-[22px] font-semibold tracking-tight text-[#111827] truncate">
              {topSource ? formatClickSourceLabel(topSource.source) : 'No clicks yet'}
            </div>
            <p className="mt-1 text-[12px] text-[#5B5F68] tabular-nums">
              {topSource
                ? `${topSource.clicks.toLocaleString('en-GB')} clicks · ${topSource.uniqueVisitors.toLocaleString('en-GB')} unique`
                : 'Share a tracked link to start'}
            </p>
          </div>

          <div className="rounded-[16px] bg-[#F5F6F8] border border-black/[0.05] p-4">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[#5B5F68]">
              <span>Top Country</span>
              <Globe2 size={15} className="text-[#0F7A5A]" />
            </div>
            <div className="mt-2 text-[22px] font-semibold tracking-tight text-[#111827] truncate">
              {topCountry
                ? `${countryCodeToFlagEmoji(topCountry.countryCode)} ${topCountry.countryName}`
                : 'No data yet'}
            </div>
            <p className="mt-1 text-[12px] text-[#5B5F68] tabular-nums">
              {topCountry
                ? `${topCountry.clicks.toLocaleString('en-GB')} clicks from ${analytics?.byCountry.length || 1} ${(analytics?.byCountry.length || 1) === 1 ? 'country' : 'countries'}`
                : 'Country detected automatically'}
            </p>
          </div>
        </div>

        {/* Clicks Over Time Chart */}
        {analytics && analytics.byTimeline.length > 0 && (
          <div className="rounded-[16px] border border-black/[0.06] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold text-[#111827]">
                Clicks Over Time ({TIMEFRAME_OPTIONS.find((t) => t.id === timeframe)?.label})
              </h3>
              <span className="text-[12px] text-[#5B5F68] tabular-nums">
                {analytics.byTimeline.reduce((sum, d) => sum + d.clicks, 0)} total clicks shown
              </span>
            </div>

            <div className="flex items-end gap-1.5 h-[116px] pt-4 overflow-x-auto">
              {analytics.byTimeline.map((point) => {
                const pct =
                  point.clicks > 0 ? Math.max(10, Math.round((point.clicks / maxTimelineClicks) * 100)) : 4;
                return (
                  <div
                    key={point.bucket}
                    className="flex-1 min-w-[18px] h-full flex flex-col items-center justify-end group relative"
                    title={`${point.label}: ${point.clicks} clicks (${point.uniqueVisitors} unique)`}
                  >
                    <div
                      className={`w-full max-w-[26px] rounded-t-[6px] transition-all ${
                        point.clicks > 0
                          ? 'bg-[#3555F0] group-hover:bg-[#1D4ED8]'
                          : 'bg-black/[0.06]'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                    <span className="mt-1.5 text-[10px] text-[#5B5F68] truncate max-w-full tabular-nums">
                      {analytics.byTimeline.length <= 16
                        ? point.label
                        : point.label.split(' ')[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Source Breakdown + Country Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* By Source */}
          <div className="rounded-[16px] border border-black/[0.06] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-[#111827]">Clicks by Source</h3>
              <span className="text-[12px] text-[#5B5F68]">Click row to filter</span>
            </div>

            {!analytics || analytics.bySource.length === 0 ? (
              <p className="text-[13px] text-[#5B5F68] py-4">
                No source clicks recorded in this timeframe yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.bySource.map((item) => {
                  const widthPct = Math.max(4, Math.round((item.clicks / maxSourceClicks) * 100));
                  const isSelected = sourceFilter === item.source.toLowerCase();
                  return (
                    <button
                      key={item.source}
                      type="button"
                      onClick={() =>
                        setSourceFilter((prev) =>
                          prev === item.source.toLowerCase() ? 'all' : item.source.toLowerCase()
                        )
                      }
                      className={`w-full text-left p-2 rounded-[10px] transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#EEF4FF]' : 'hover:bg-[#F5F6F8]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[13px] mb-1">
                        <span className="font-medium text-[#111827]">
                          {formatClickSourceLabel(item.source)}
                        </span>
                        <span className="text-[#5B5F68] tabular-nums text-[12.5px]">
                          <strong className="text-[#111827]">{item.clicks}</strong> clicks ·{' '}
                          {item.uniqueVisitors} unique · {item.ctaClicks} CTA
                        </span>
                      </div>
                      <div className="h-[6px] w-full rounded-full bg-[#F5F6F8] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#3555F0]"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* By Country */}
          <div className="rounded-[16px] border border-black/[0.06] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-[#111827]">Clicks by Country</h3>
              <span className="text-[12px] text-[#5B5F68]">Click row to filter</span>
            </div>

            {!analytics || analytics.byCountry.length === 0 ? (
              <p className="text-[13px] text-[#5B5F68] py-4">
                No country click data recorded in this timeframe yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {analytics.byCountry.map((item) => {
                  const widthPct = Math.max(4, Math.round((item.clicks / maxCountryClicks) * 100));
                  const isSelected = countryFilter === item.countryCode.toUpperCase();
                  return (
                    <button
                      key={item.countryCode}
                      type="button"
                      onClick={() =>
                        setCountryFilter((prev) =>
                          prev === item.countryCode.toUpperCase()
                            ? 'all'
                            : item.countryCode.toUpperCase()
                        )
                      }
                      className={`w-full text-left p-2 rounded-[10px] transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#E8FAF1]' : 'hover:bg-[#F5F6F8]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[13px] mb-1">
                        <span className="font-medium text-[#111827]">
                          {countryCodeToFlagEmoji(item.countryCode)} {item.countryName}
                        </span>
                        <span className="text-[#5B5F68] tabular-nums text-[12.5px]">
                          <strong className="text-[#111827]">{item.clicks}</strong> clicks ·{' '}
                          {item.uniqueVisitors} unique
                        </span>
                      </div>
                      <div className="h-[6px] w-full rounded-full bg-[#F5F6F8] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0F7A5A]"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Recent Click Activity Table */}
        <div className="rounded-[16px] border border-black/[0.06] overflow-hidden">
          <div className="px-4 py-3 bg-[#F5F6F8] border-b border-black/[0.06] flex items-center justify-between">
            <h3 className="text-[13.5px] font-semibold text-[#111827]">
              Recent Click Activity
            </h3>
            <span className="text-[12px] text-[#5B5F68] tabular-nums">
              Showing {Math.min(analytics?.recentClicks.length || 0, 25)} latest events
            </span>
          </div>

          {!analytics || analytics.recentClicks.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-[#5B5F68]">
              No tracked link clicks match the current timeframe, source, or country filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-black/[0.06] text-[11.5px] uppercase tracking-wider text-[#5B5F68] bg-white">
                    <th className="py-2.5 px-4 font-semibold">Time</th>
                    <th className="py-2.5 px-4 font-semibold">Event</th>
                    <th className="py-2.5 px-4 font-semibold">Source</th>
                    <th className="py-2.5 px-4 font-semibold">Country</th>
                    <th className="py-2.5 px-4 font-semibold">Campaign</th>
                    <th className="py-2.5 px-4 font-semibold">Device</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05]">
                  {analytics.recentClicks.slice(0, 25).map((click) => {
                    const dt = new Date(click.createdAt);
                    const formattedTime = Number.isNaN(dt.getTime())
                      ? click.createdAt
                      : dt.toLocaleString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                    return (
                      <tr key={click.id} className="hover:bg-[#F5F6F8]/60">
                        <td className="py-2.5 px-4 text-[#5B5F68] whitespace-nowrap tabular-nums">
                          {formattedTime}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11.5px] font-medium ${
                              click.eventType === 'cta_click'
                                ? 'bg-[#E8FAF1] text-[#0F7A5A]'
                                : 'bg-[#EEF4FF] text-[#3555F0]'
                            }`}
                          >
                            {click.eventType === 'cta_click' ? 'CTA Click' : 'Link Click'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-medium text-[#111827] whitespace-nowrap">
                          {formatClickSourceLabel(click.source)}
                          {click.referrer ? (
                            <span className="ml-1.5 text-[11.5px] font-normal text-[#5B5F68]">
                              ({click.referrer})
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-4 text-[#111827] whitespace-nowrap">
                          {countryCodeToFlagEmoji(click.countryCode)} {click.countryName}
                        </td>
                        <td className="py-2.5 px-4 text-[#5B5F68] whitespace-nowrap">
                          {click.campaign || '—'}
                        </td>
                        <td className="py-2.5 px-4 text-[#5B5F68] whitespace-nowrap">
                          {click.deviceType}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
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
