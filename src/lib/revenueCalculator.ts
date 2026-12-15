export interface RevenueCalculatorInputs {
  missedCallsPerWeek: number;
  genuineEnquiryPct: number;
  recoveredPct: number;
  conversionRatePct: number;
  averageJobValueGbp: number;
}

export interface RevenueCalculatorEstimate {
  genuineEnquiriesPerWeek: number;
  recoveredEnquiriesPerWeek: number;
  unrecoveredEnquiriesPerWeek: number;
  unrecoveredEnquiriesPerMonth: number;
  jobsMissedPerWeek: number;
  jobsMissedPerMonth: number;
  jobsMissedPerYear: number;
  weeklyExposureGbp: number;
  monthlyExposureGbp: number;
  yearlyExposureGbp: number;
}

export interface TradeCalculatorPreset {
  id: string;
  label: string;
  description: string;
  inputs: RevenueCalculatorInputs;
}

export const DEFAULT_CALCULATOR_INPUTS: RevenueCalculatorInputs = {
  missedCallsPerWeek: 12,
  genuineEnquiryPct: 70,
  recoveredPct: 20,
  conversionRatePct: 35,
  averageJobValueGbp: 650,
};

export const UK_TRADE_CALCULATOR_PRESETS: TradeCalculatorPreset[] = [
  {
    id: 'general',
    label: 'General Trade',
    description: 'Balanced baseline for UK local service businesses',
    inputs: { ...DEFAULT_CALCULATOR_INPUTS },
  },
  {
    id: 'roofing',
    label: 'Roofing',
    description: 'Roof repairs, leaks, and replacement quotes',
    inputs: {
      missedCallsPerWeek: 10,
      genuineEnquiryPct: 75,
      recoveredPct: 20,
      conversionRatePct: 30,
      averageJobValueGbp: 1450,
    },
  },
  {
    id: 'plumbing',
    label: 'Plumbing & Heating',
    description: 'Boiler callouts, repairs, and installations',
    inputs: {
      missedCallsPerWeek: 16,
      genuineEnquiryPct: 75,
      recoveredPct: 25,
      conversionRatePct: 45,
      averageJobValueGbp: 420,
    },
  },
  {
    id: 'electrical',
    label: 'Electrical',
    description: 'Consumer units, fault-finding, and rewires',
    inputs: {
      missedCallsPerWeek: 12,
      genuineEnquiryPct: 70,
      recoveredPct: 20,
      conversionRatePct: 40,
      averageJobValueGbp: 550,
    },
  },
  {
    id: 'building',
    label: 'Builders & Landscaping',
    description: 'Higher-ticket domestic building and groundworks',
    inputs: {
      missedCallsPerWeek: 8,
      genuineEnquiryPct: 65,
      recoveredPct: 25,
      conversionRatePct: 25,
      averageJobValueGbp: 3200,
    },
  },
];

function clampNum(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function sanitizeCalculatorInputs(
  raw: Partial<RevenueCalculatorInputs>
): RevenueCalculatorInputs {
  return {
    missedCallsPerWeek: Math.round(
      clampNum(
        Number(raw.missedCallsPerWeek),
        1,
        100,
        DEFAULT_CALCULATOR_INPUTS.missedCallsPerWeek
      )
    ),
    genuineEnquiryPct: Math.round(
      clampNum(
        Number(raw.genuineEnquiryPct),
        5,
        100,
        DEFAULT_CALCULATOR_INPUTS.genuineEnquiryPct
      )
    ),
    recoveredPct: Math.round(
      clampNum(Number(raw.recoveredPct), 0, 100, DEFAULT_CALCULATOR_INPUTS.recoveredPct)
    ),
    conversionRatePct: Math.round(
      clampNum(
        Number(raw.conversionRatePct),
        5,
        90,
        DEFAULT_CALCULATOR_INPUTS.conversionRatePct
      )
    ),
    averageJobValueGbp: Math.round(
      clampNum(
        Number(raw.averageJobValueGbp),
        50,
        25000,
        DEFAULT_CALCULATOR_INPUTS.averageJobValueGbp
      )
    ),
  };
}

export function calculateMissedCallExposure(
  rawInputs: RevenueCalculatorInputs
): RevenueCalculatorEstimate {
  const inputs = sanitizeCalculatorInputs(rawInputs);
  const weeksPerMonth = 52 / 12;

  const genuineEnquiriesPerWeek =
    inputs.missedCallsPerWeek * (inputs.genuineEnquiryPct / 100);
  const recoveredEnquiriesPerWeek =
    genuineEnquiriesPerWeek * (inputs.recoveredPct / 100);
  const unrecoveredEnquiriesPerWeek = Math.max(
    0,
    genuineEnquiriesPerWeek - recoveredEnquiriesPerWeek
  );
  const unrecoveredEnquiriesPerMonth = unrecoveredEnquiriesPerWeek * weeksPerMonth;

  const jobsMissedPerWeek =
    unrecoveredEnquiriesPerWeek * (inputs.conversionRatePct / 100);
  const jobsMissedPerMonth = jobsMissedPerWeek * weeksPerMonth;
  const jobsMissedPerYear = jobsMissedPerWeek * 52;

  const weeklyExposureGbp = jobsMissedPerWeek * inputs.averageJobValueGbp;
  const monthlyExposureGbp = weeklyExposureGbp * weeksPerMonth;
  const yearlyExposureGbp = weeklyExposureGbp * 52;

  return {
    genuineEnquiriesPerWeek,
    recoveredEnquiriesPerWeek,
    unrecoveredEnquiriesPerWeek,
    unrecoveredEnquiriesPerMonth,
    jobsMissedPerWeek,
    jobsMissedPerMonth,
    jobsMissedPerYear,
    weeklyExposureGbp,
    monthlyExposureGbp,
    yearlyExposureGbp,
  };
}

export function formatGbp(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `£${safe.toLocaleString('en-GB')}`;
}

export function formatCountEstimate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 10) return Math.round(value).toLocaleString('en-GB');
  const roundedOne = Math.round(value * 10) / 10;
  return Number.isInteger(roundedOne) ? String(roundedOne) : roundedOne.toFixed(1);
}

export function parseCalculatorFromSearch(search: string): {
  inputs: RevenueCalculatorInputs;
  presetId: string;
  businessLabel: string;
} {
  const params = new URLSearchParams(search || '');
  const tradeParam = (params.get('trade') || '').trim().toLowerCase();
  const matchedPreset = UK_TRADE_CALCULATOR_PRESETS.find((p) => p.id === tradeParam);
  const base = matchedPreset ? matchedPreset.inputs : DEFAULT_CALCULATOR_INPUTS;

  const numOrFallback = (key: string, fallback: number): number => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const inputs = sanitizeCalculatorInputs({
    missedCallsPerWeek: numOrFallback('missed', base.missedCallsPerWeek),
    genuineEnquiryPct: numOrFallback('enq', base.genuineEnquiryPct),
    recoveredPct: numOrFallback('rec', base.recoveredPct),
    conversionRatePct: numOrFallback('conv', base.conversionRatePct),
    averageJobValueGbp: numOrFallback('val', base.averageJobValueGbp),
  });

  const businessLabel = (params.get('business') || '')
    .replace(/[<>{}]/g, '')
    .trim()
    .slice(0, 80);

  return {
    inputs,
    presetId: matchedPreset ? matchedPreset.id : 'custom',
    businessLabel,
  };
}

export function buildRevenueCalculatorShareUrl(options: {
  origin: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  includePrefill?: boolean;
  inputs?: RevenueCalculatorInputs;
  presetId?: string;
  businessLabel?: string;
}): string {
  const baseUrl = `${options.origin.replace(/\/+$/, '')}/revenue-calculator`;
  const params = new URLSearchParams();

  if (options.includePrefill && options.inputs) {
    if (options.presetId && options.presetId !== 'custom') {
      params.set('trade', options.presetId);
    }
    params.set('missed', String(options.inputs.missedCallsPerWeek));
    params.set('enq', String(options.inputs.genuineEnquiryPct));
    params.set('rec', String(options.inputs.recoveredPct));
    params.set('conv', String(options.inputs.conversionRatePct));
    params.set('val', String(options.inputs.averageJobValueGbp));
  } else if (options.presetId && options.presetId !== 'general' && options.presetId !== 'custom') {
    params.set('trade', options.presetId);
  }

  const cleanBiz = (options.businessLabel || '').trim().slice(0, 80);
  if (cleanBiz) {
    params.set('business', cleanBiz);
  }

  const cleanSrc = (options.utmSource || '').trim();
  if (cleanSrc) {
    params.set('utm_source', cleanSrc);
    params.set('utm_medium', (options.utmMedium || '').trim() || (cleanSrc === 'direct' ? 'direct' : 'social'));
    params.set('utm_campaign', (options.utmCampaign || '').trim() || 'missed_call_calculator');
  } else if ((options.utmCampaign || '').trim()) {
    params.set('utm_campaign', (options.utmCampaign || '').trim());
  }

  const qs = params.toString();
  return qs ? `${baseUrl}?${qs}` : baseUrl;
}
