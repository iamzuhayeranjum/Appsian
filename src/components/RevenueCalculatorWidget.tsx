import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  Copy,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  buildRevenueCalculatorShareUrl,
  calculateMissedCallExposure,
  DEFAULT_CALCULATOR_INPUTS,
  formatCountEstimate,
  formatGbp,
  sanitizeCalculatorInputs,
  UK_TRADE_CALCULATOR_PRESETS,
  type RevenueCalculatorInputs,
} from '../lib/revenueCalculator';

interface RevenueCalculatorWidgetProps {
  inputs?: RevenueCalculatorInputs;
  onInputsChange?: (next: RevenueCalculatorInputs, presetId: string) => void;
  presetId?: string;
  onPresetChange?: (presetId: string) => void;
  showPrimaryCta?: boolean;
  onPrimaryCtaClick?: () => void;
  showShareScenarioButton?: boolean;
  onCopySuccess?: (copiedUrl: string) => void;
}

function useAnimatedNumber(target: number): number {
  const [display, setDisplay] = useState<number>(Math.round(target));

  useEffect(() => {
    const roundedTarget = Math.round(target);
    const isReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReduced) {
      setDisplay(roundedTarget);
      return;
    }

    const startValue = display;
    const diff = roundedTarget - startValue;
    if (diff === 0) return;

    const startTime = performance.now();
    const duration = 380;
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(startValue + diff * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return display;
}

export const RevenueCalculatorWidget: React.FC<RevenueCalculatorWidgetProps> = ({
  inputs: controlledInputs,
  onInputsChange,
  presetId: controlledPresetId,
  onPresetChange,
  showPrimaryCta = true,
  onPrimaryCtaClick,
  showShareScenarioButton = true,
  onCopySuccess,
}) => {
  const [internalInputs, setInternalInputs] = useState<RevenueCalculatorInputs>(
    DEFAULT_CALCULATOR_INPUTS
  );
  const [internalPresetId, setInternalPresetId] = useState<string>('general');
  const [copiedScenario, setCopiedScenario] = useState(false);

  const inputs = controlledInputs ?? internalInputs;
  const activePresetId = controlledPresetId ?? internalPresetId;

  const updateInputs = (patch: Partial<RevenueCalculatorInputs>, nextPreset = 'custom') => {
    const sanitized = sanitizeCalculatorInputs({ ...inputs, ...patch });
    if (onInputsChange) {
      onInputsChange(sanitized, nextPreset);
    } else {
      setInternalInputs(sanitized);
    }
    if (onPresetChange) {
      onPresetChange(nextPreset);
    } else {
      setInternalPresetId(nextPreset);
    }
  };

  const applyPreset = (id: string) => {
    const preset = UK_TRADE_CALCULATOR_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    const next = { ...preset.inputs };
    if (onInputsChange) {
      onInputsChange(next, preset.id);
    } else {
      setInternalInputs(next);
    }
    if (onPresetChange) {
      onPresetChange(preset.id);
    } else {
      setInternalPresetId(preset.id);
    }
  };

  const handleReset = () => {
    applyPreset('general');
  };

  const estimate = useMemo(() => calculateMissedCallExposure(inputs), [inputs]);
  const animatedWeekly = useAnimatedNumber(estimate.weeklyExposureGbp);
  const animatedMonthly = useAnimatedNumber(estimate.monthlyExposureGbp);
  const animatedYearly = useAnimatedNumber(estimate.yearlyExposureGbp);

  const handleCopyScenarioLink = async () => {
    if (typeof window === 'undefined') return;
    const url = buildRevenueCalculatorShareUrl({
      origin: window.location.origin,
      includePrefill: true,
      inputs,
      presetId: activePresetId,
    });
    try {
      await navigator.clipboard.writeText(url);
      setCopiedScenario(true);
      onCopySuccess?.(url);
      window.setTimeout(() => setCopiedScenario(false), 2400);
    } catch {
      onCopySuccess?.(url);
    }
  };

  // Percentage helpers for track fills
  const pctMissed = Math.max(0, Math.min(100, ((inputs.missedCallsPerWeek - 1) / 59) * 100));
  const pctGenuine = Math.max(0, Math.min(100, ((inputs.genuineEnquiryPct - 5) / 95) * 100));
  const pctRecovered = Math.max(0, Math.min(100, inputs.recoveredPct));
  const pctConv = Math.max(0, Math.min(100, ((inputs.conversionRatePct - 5) / 85) * 100));
  const pctJobVal = Math.max(
    0,
    Math.min(100, ((inputs.averageJobValueGbp - 50) / 9950) * 100)
  );

  // Funnel widths for clear visual proportionality
  const unrecoveredShareOfMissed =
    inputs.missedCallsPerWeek > 0
      ? Math.round((estimate.unrecoveredEnquiriesPerWeek / inputs.missedCallsPerWeek) * 100)
      : 0;
  const jobsShareOfMissed =
    inputs.missedCallsPerWeek > 0
      ? Math.round((estimate.jobsMissedPerWeek / inputs.missedCallsPerWeek) * 100)
      : 0;

  return (
    <div
      className="w-full p-[6px] rounded-[34px] sm:rounded-[40px]"
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.7)',
        border: '1px solid rgba(10, 10, 20, 0.06)',
        boxShadow: '0 24px 60px -24px rgba(11, 21, 48, 0.16)',
      }}
    >
      <style>{`
        .appsian-calc-slider::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: #FFFFFF;
          border: 1.5px solid rgba(37, 99, 235, 0.25);
          box-shadow: 0 1px 3px rgba(10, 10, 20, 0.14), 0 4px 12px rgba(37, 99, 235, 0.15);
          cursor: pointer;
          transition: transform 0.15s ease;
        }
        .appsian-calc-slider::-moz-range-thumb {
          width: 20px;
          height: 20px;
          border-radius: 50%;
          background: #FFFFFF;
          border: 1.5px solid rgba(37, 99, 235, 0.25);
          box-shadow: 0 1px 3px rgba(10, 10, 20, 0.14), 0 4px 12px rgba(37, 99, 235, 0.15);
          cursor: pointer;
        }
        .appsian-calc-slider:active::-webkit-slider-thumb {
          transform: scale(1.1);
        }
      `}</style>

      <div
        className="w-full bg-[#F9FAFB] rounded-[28px] sm:rounded-[34px] overflow-hidden"
        style={{
          border: '1px solid rgba(10, 10, 20, 0.06)',
        }}
      >
        {/* Top Bar inside Calculator */}
        <div className="px-5 sm:px-8 py-4 sm:py-5 border-b border-[rgba(10,10,20,0.07)] bg-white/80 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-[11px] bg-white flex items-center justify-center text-[#1d4ed8] shrink-0"
              style={{
                boxShadow: '0 1px 2px rgba(10,10,20,.05), 0 4px 12px rgba(10,10,20,.04)',
                border: '1px solid rgba(10,10,20,0.05)',
              }}
            >
              <Calculator className="w-5 h-5 stroke-[1.75]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-medium text-[18px] sm:text-[20px] text-[#0b1530] tracking-tight truncate">
                Missed-Call Revenue Calculator
              </h2>
              <p className="text-[12.5px] text-[#51607f] truncate">
                5 inputs · Instant UK (£) estimate · No signup required
              </p>
            </div>
          </div>

          {/* Interactive Trade Presets + Reset */}
          <div className="flex items-center flex-wrap gap-1.5">
            <div className="flex items-center flex-wrap gap-1 p-1 rounded-[11px] bg-[#F1F4F9] border border-black/[0.04]">
              {UK_TRADE_CALCULATOR_PRESETS.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`h-[30px] px-2.5 rounded-[8px] text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-white text-[#0b1530] shadow-xs'
                        : 'text-[#51607f] hover:text-[#0b1530]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleReset}
              title="Reset to default numbers"
              className="h-[34px] px-3 rounded-[10px] bg-white border border-black/[0.08] text-[12px] font-medium text-[#51607f] hover:text-[#0b1530] hover:bg-gray-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Main 2-Column Interactive Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT COLUMN: 5 Inputs */}
          <div className="lg:col-span-7 divide-y divide-[rgba(10,10,20,0.06)] lg:border-r border-[rgba(10,10,20,0.07)] bg-white">
            {/* Input 1 */}
            <div className="p-5 sm:px-8 sm:py-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="calc-missed-calls"
                    className="block text-[15px] font-semibold text-[#0b1530]"
                  >
                    1. Average missed calls per week
                  </label>
                  <p className="text-[13px] text-[#51607f] mt-0.5 leading-snug">
                    Calls unanswered while on-site, driving, on another call, or after hours.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 bg-[#F8FAFC] border border-slate-200 rounded-[10px] px-3 py-1.5">
                  <input
                    id="calc-missed-calls"
                    type="number"
                    min={1}
                    max={100}
                    value={inputs.missedCallsPerWeek}
                    onChange={(e) =>
                      updateInputs({
                        missedCallsPerWeek: Math.max(
                          1,
                          Math.min(100, Number(e.target.value) || 1)
                        ),
                      })
                    }
                    className="w-12 text-right font-sans tabular-nums font-semibold text-[15px] text-[#0b1530] bg-transparent focus:outline-none"
                  />
                  <span className="text-[12px] text-[#51607f] whitespace-nowrap">calls/wk</span>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={60}
                  step={1}
                  value={Math.min(60, inputs.missedCallsPerWeek)}
                  onChange={(e) =>
                    updateInputs({ missedCallsPerWeek: Number(e.target.value) })
                  }
                  aria-label="Average missed calls per week"
                  className="appsian-calc-slider w-full h-1.5 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #2563eb 0%, #6EEDC2 ${pctMissed}%, #E2E8F0 ${pctMissed}%, #E2E8F0 100%)`,
                  }}
                />
              </div>
            </div>

            {/* Input 2 */}
            <div className="p-5 sm:px-8 sm:py-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="calc-genuine-enq"
                    className="block text-[15px] font-semibold text-[#0b1530]"
                  >
                    2. How many might be genuine enquiries
                  </label>
                  <p className="text-[13px] text-[#51607f] mt-0.5 leading-snug">
                    Excluding spam, wrong numbers, or existing customers chasing updates.{' '}
                    <span className="font-medium text-[#1d4ed8] tabular-nums">
                      (~{formatCountEstimate(estimate.genuineEnquiriesPerWeek)} genuine/wk)
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0 bg-[#F8FAFC] border border-slate-200 rounded-[10px] px-3 py-1.5">
                  <input
                    id="calc-genuine-enq"
                    type="number"
                    min={5}
                    max={100}
                    value={inputs.genuineEnquiryPct}
                    onChange={(e) =>
                      updateInputs({
                        genuineEnquiryPct: Math.max(
                          5,
                          Math.min(100, Number(e.target.value) || 5)
                        ),
                      })
                    }
                    className="w-11 text-right font-sans tabular-nums font-semibold text-[15px] text-[#0b1530] bg-transparent focus:outline-none"
                  />
                  <span className="text-[12px] text-[#51607f]">%</span>
                </div>
              </div>

              <div className="mt-4">
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={5}
                  value={inputs.genuineEnquiryPct}
                  onChange={(e) =>
                    updateInputs({ genuineEnquiryPct: Number(e.target.value) })
                  }
                  aria-label="Percentage of missed calls that are genuine enquiries"
                  className="appsian-calc-slider w-full h-1.5 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #2563eb 0%, #6EEDC2 ${pctGenuine}%, #E2E8F0 ${pctGenuine}%, #E2E8F0 100%)`,
                  }}
                />
              </div>
            </div>

            {/* Input 3 */}
            <div className="p-5 sm:px-8 sm:py-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="calc-recovered-pct"
                    className="block text-[15px] font-semibold text-[#0b1530]"
                  >
                    3. How many missed callers you manage to recover
                  </label>
                  <p className="text-[13px] text-[#51607f] mt-0.5 leading-snug">
                    Callers you reach back before they book with another tradesperson.{' '}
                    <span className="font-medium text-[#0f7a5a] tabular-nums">
                      (~{formatCountEstimate(estimate.recoveredEnquiriesPerWeek)} recovered/wk)
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0 bg-[#F8FAFC] border border-slate-200 rounded-[10px] px-3 py-1.5">
                  <input
                    id="calc-recovered-pct"
                    type="number"
                    min={0}
                    max={100}
                    value={inputs.recoveredPct}
                    onChange={(e) =>
                      updateInputs({
                        recoveredPct: Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        ),
                      })
                    }
                    className="w-11 text-right font-sans tabular-nums font-semibold text-[15px] text-[#0b1530] bg-transparent focus:outline-none"
                  />
                  <span className="text-[12px] text-[#51607f]">%</span>
                </div>
              </div>

              <div className="mt-4">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={inputs.recoveredPct}
                  onChange={(e) => updateInputs({ recoveredPct: Number(e.target.value) })}
                  aria-label="Percentage of genuine missed callers you recover"
                  className="appsian-calc-slider w-full h-1.5 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #2563eb 0%, #6EEDC2 ${pctRecovered}%, #E2E8F0 ${pctRecovered}%, #E2E8F0 100%)`,
                  }}
                />
              </div>
            </div>

            {/* Input 4 */}
            <div className="p-5 sm:px-8 sm:py-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="calc-conversion-rate"
                    className="block text-[15px] font-semibold text-[#0b1530]"
                  >
                    4. Your enquiry-to-job conversion rate
                  </label>
                  <p className="text-[13px] text-[#51607f] mt-0.5 leading-snug">
                    Approximate share of genuine enquiries that turn into booked work.
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0 bg-[#F8FAFC] border border-slate-200 rounded-[10px] px-3 py-1.5">
                  <input
                    id="calc-conversion-rate"
                    type="number"
                    min={5}
                    max={90}
                    value={inputs.conversionRatePct}
                    onChange={(e) =>
                      updateInputs({
                        conversionRatePct: Math.max(
                          5,
                          Math.min(90, Number(e.target.value) || 5)
                        ),
                      })
                    }
                    className="w-11 text-right font-sans tabular-nums font-semibold text-[15px] text-[#0b1530] bg-transparent focus:outline-none"
                  />
                  <span className="text-[12px] text-[#51607f]">%</span>
                </div>
              </div>

              <div className="mt-4">
                <input
                  type="range"
                  min={5}
                  max={90}
                  step={5}
                  value={inputs.conversionRatePct}
                  onChange={(e) =>
                    updateInputs({ conversionRatePct: Number(e.target.value) })
                  }
                  aria-label="Enquiry to job conversion rate"
                  className="appsian-calc-slider w-full h-1.5 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #2563eb 0%, #6EEDC2 ${pctConv}%, #E2E8F0 ${pctConv}%, #E2E8F0 100%)`,
                  }}
                />
              </div>
            </div>

            {/* Input 5 */}
            <div className="p-5 sm:px-8 sm:py-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <label
                    htmlFor="calc-job-value"
                    className="block text-[15px] font-semibold text-[#0b1530]"
                  >
                    5. Your average job value
                  </label>
                  <p className="text-[13px] text-[#51607f] mt-0.5 leading-snug">
                    Typical invoice value for a standard booked trade job.
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0 bg-[#F8FAFC] border border-slate-200 rounded-[10px] px-3 py-1.5">
                  <span className="text-[13px] font-medium text-[#51607f]">£</span>
                  <input
                    id="calc-job-value"
                    type="number"
                    min={50}
                    max={25000}
                    step={50}
                    value={inputs.averageJobValueGbp}
                    onChange={(e) =>
                      updateInputs({
                        averageJobValueGbp: Math.max(
                          50,
                          Math.min(25000, Number(e.target.value) || 50)
                        ),
                      })
                    }
                    className="w-16 text-right font-sans tabular-nums font-semibold text-[15px] text-[#0b1530] bg-transparent focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-4">
                <input
                  type="range"
                  min={50}
                  max={10000}
                  step={50}
                  value={Math.min(10000, inputs.averageJobValueGbp)}
                  onChange={(e) =>
                    updateInputs({ averageJobValueGbp: Number(e.target.value) })
                  }
                  aria-label="Average job value in pounds"
                  className="appsian-calc-slider w-full h-1.5 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: `linear-gradient(to right, #2563eb 0%, #6EEDC2 ${pctJobVal}%, #E2E8F0 ${pctJobVal}%, #E2E8F0 100%)`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Live Estimates & Exposure Summary */}
          <div className="lg:col-span-5 p-5 sm:p-8 flex flex-col justify-between bg-[#F6F8FC] space-y-6">
            <div className="space-y-6">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-wider text-[#2563eb]">
                  Estimated Revenue Exposure
                </p>
                <div className="mt-2 flex items-baseline gap-2.5 flex-wrap">
                  <span className="font-display font-semibold text-[44px] sm:text-[52px] leading-none tracking-tight text-[#0b1530] tabular-nums">
                    {formatGbp(animatedMonthly)}
                  </span>
                  <span className="text-[15px] text-[#51607f] font-medium">per month</span>
                </div>

                {/* Weekly / Monthly / Yearly breakdown row */}
                <div className="mt-5 grid grid-cols-3 gap-2.5 pt-4 border-t border-[rgba(11,21,48,0.08)]">
                  <div>
                    <p className="text-[11.5px] font-medium text-[#51607f]">Weekly</p>
                    <p className="mt-0.5 font-display font-semibold text-[18px] sm:text-[20px] text-[#0b1530] tabular-nums">
                      {formatGbp(animatedWeekly)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11.5px] font-medium text-[#51607f]">Monthly</p>
                    <p className="mt-0.5 font-display font-semibold text-[18px] sm:text-[20px] text-[#1d4ed8] tabular-nums">
                      {formatGbp(animatedMonthly)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11.5px] font-medium text-[#51607f]">Yearly</p>
                    <p className="mt-0.5 font-display font-semibold text-[18px] sm:text-[20px] text-[#0b1530] tabular-nums">
                      {formatGbp(animatedYearly)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Funnel Outcomes: Potential enquiries not recovered + Potential jobs missed */}
              <div className="pt-5 border-t border-[rgba(11,21,48,0.08)] space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-[12px] font-medium text-[#51607f]">
                      Potential enquiries not recovered
                    </p>
                    <p className="mt-1 font-display font-semibold text-[26px] leading-tight text-[#0b1530] tabular-nums">
                      {formatCountEstimate(estimate.unrecoveredEnquiriesPerWeek)}
                      <span className="text-[13px] font-normal text-[#51607f] ml-1">
                        / week
                      </span>
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#51607f] tabular-nums">
                      ~{formatCountEstimate(estimate.unrecoveredEnquiriesPerMonth)} per month
                    </p>
                  </div>

                  <div>
                    <p className="text-[12px] font-medium text-[#51607f]">
                      Potential jobs missed
                    </p>
                    <p className="mt-1 font-display font-semibold text-[26px] leading-tight text-[#0b1530] tabular-nums">
                      {formatCountEstimate(estimate.jobsMissedPerWeek)}
                      <span className="text-[13px] font-normal text-[#51607f] ml-1">
                        / week
                      </span>
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#51607f] tabular-nums">
                      ~{formatCountEstimate(estimate.jobsMissedPerMonth)} per month · ~
                      {formatCountEstimate(estimate.jobsMissedPerYear)} / yr
                    </p>
                  </div>
                </div>

                {/* Clean proportional breakdown bar */}
                <div className="pt-2 space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between text-[11.5px] text-[#51607f] mb-1">
                      <span>Weekly missed calls</span>
                      <span className="font-semibold text-[#0b1530] tabular-nums">
                        {inputs.missedCallsPerWeek} calls
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div className="h-full w-full bg-slate-400 rounded-full" />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11.5px] text-[#51607f] mb-1">
                      <span>Unrecovered genuine enquiries</span>
                      <span className="font-semibold text-[#1d4ed8] tabular-nums">
                        {formatCountEstimate(estimate.unrecoveredEnquiriesPerWeek)} calls ({unrecoveredShareOfMissed}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-[#3b82f6] rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, unrecoveredShareOfMissed))}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11.5px] text-[#51607f] mb-1">
                      <span>Estimated missed booked jobs</span>
                      <span className="font-semibold text-[#0f7a5a] tabular-nums">
                        {formatCountEstimate(estimate.jobsMissedPerWeek)} jobs ({jobsShareOfMissed}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#2563eb] to-[#6EEDC2] rounded-full transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, jobsShareOfMissed))}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Disclaimer & Actions */}
            <div className="pt-5 border-t border-[rgba(11,21,48,0.08)] space-y-4">
              <div className="flex items-start gap-2.5 text-[12.5px] leading-relaxed text-[#51607f]">
                <Info size={15} className="text-[#2563eb] shrink-0 mt-0.5" />
                <p>
                  <strong className="font-semibold text-[#0b1530]">
                    These are estimates, not guaranteed lost revenue.
                  </strong>{' '}
                  Actual figures vary by call quality, seasonality, and available engineer capacity.
                </p>
              </div>

              {(showPrimaryCta || showShareScenarioButton) && (
                <div className="flex flex-col gap-2.5">
                  {showPrimaryCta && onPrimaryCtaClick && (
                    <button
                      type="button"
                      onClick={onPrimaryCtaClick}
                      className="btn-premium btn-premium--mint btn-glitter group w-full min-h-[46px] px-5 py-2.5 rounded-[12px] text-[14px] font-medium flex items-center justify-center gap-2 text-center leading-snug cursor-pointer"
                    >
                      <span>See How Appsian Answers Missed Calls</span>
                      <ArrowRight className="btn-arrow w-4 h-4 shrink-0" strokeWidth={2} />
                    </button>
                  )}

                  {showShareScenarioButton && (
                    <button
                      type="button"
                      onClick={() => void handleCopyScenarioLink()}
                      className="w-full h-[42px] px-4 rounded-[12px] bg-white border border-black/[0.08] text-[13px] font-medium text-[#0b1530] hover:bg-gray-50 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {copiedScenario ? (
                        <Check size={14} className="text-[#0f7a5a]" />
                      ) : (
                        <Copy size={14} className="text-[#51607f]" />
                      )}
                      <span>{copiedScenario ? 'Link Copied' : 'Copy Estimate Link'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
