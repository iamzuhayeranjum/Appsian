/**
 * Content file for Appsian Marketing Website
 * All copy, pricing data, testimonials, and FAQs are centralized here.
 */

export const BUILD_STAMP = '2026-10-10T16:00:00Z';

export interface PricingPlan {
  id: string;
  name: string;
  description: string;
  monthlyPrice: number;
  minutesLabel: string;
  callsLabel: string;
  popular?: boolean;
  highlightCurtain?: boolean;
  features: string[];
  ctaLabel: string;
  pilotDescription: string;
}

export interface Testimonial {
  id: string;
  quote: string;
  name: string;
  role: string;
  company: string;
  initials: string;
  avatarGradient: string;
  rating: number;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const content = {
  hero: {
    nav: {
      brand: 'Appsian',
      links: [
        { label: 'Product', href: '#features' },
        { label: 'Pricing', href: '#pricing' },
        { label: 'How it works', href: '#how-it-works' },
      ],
      loginLabel: 'Log In',
      ctaLabel: 'Book a Demo',
    },
    h1Line1: 'AI Phone Agents',
    h1Line2: 'That Bring Extra',
    h1Line3: 'Revenue.',
    h1: 'AI Phone Agents That Bring Extra Revenue.',
    subline: 'Your AI receptionist answers every call, qualifies the caller and books the job, day or night.',
    linkText: 'See how it works',
    primaryCta: "Let's Talk",
    secondaryCta: 'See Results',
  },

  integrations: {
    caption: 'Works with the tools you already use',
    // TODO: Swap in verified brand SVG logos when available
    tools: [
      { name: 'Google Calendar' },
      { name: 'HubSpot' },
      { name: 'Calendly' },
      { name: 'Cal.com' },
      { name: 'Zoho CRM' },
      { name: 'Salesforce' },
    ],
  },

  features: {
    h2: 'Save hours and keep jobs moving',
    bigCard: {
      title: 'Never lose a lead to voicemail',
      blurb: 'Appsian picks up on your existing number, talks to callers naturally and captures every detail, even at 2am on a Sunday.',
    },
    card1: {
      title: 'Reclaim your time',
      blurb: 'Stop playing phone tag. Get a clear summary of every call.',
    },
    card2: {
      title: 'Stay on top of every call',
      blurb: 'Every call, booking and caller detail in one simple dashboard.',
    },
  },

  darkBand1: {
    h2Line1: 'Made for busy trades,',
    h2Line2: 'built for booked jobs',
    card1: {
      title: 'More opportunities captured',
      blurb: 'Answers incoming calls when your team is on-site, driving, with another customer or outside working hours so enquiries are captured.',
    },
    card2: {
      title: 'More enquiries progress towards booked jobs',
      blurb: 'Collects customer details, qualifies the enquiry and arranges an appointment when booking is configured.',
    },
  },

  trustRow: {
    h2Line1: 'Reliable. Human-friendly.',
    h2Line2: 'Built for local business.',
    columns: [
      {
        title: 'Always on',
        blurb: 'Nights, weekends and holidays are answered the same as a Tuesday afternoon.',
      },
      {
        title: 'A human, on demand',
        blurb: "Callers can say 'human' at any point and your team takes over.",
      },
      {
        title: 'Your rules',
        blurb: 'Qualification is scored against your own rules, services and service areas.',
      },
    ],
  },

  pricing: {
    h2: 'Plans to suit the way you work',
    transparencyNote:
      'Each plan includes a monthly allowance of call minutes. Estimated call volumes are approximate and depend on the average length of each conversation.',
    plans: [
      {
        id: 'starter',
        name: 'Starter',
        description:
          'Best for: Smaller trade businesses that need reliable call answering and enquiry capture.',
        monthlyPrice: 299,
        minutesLabel: '300 minutes/month',
        callsLabel: '(60-75 calls)',
        ctaLabel: 'Get Started',
        features: [
          '24/7 AI call answering',
          'Natural customer conversations',
          'Enquiry qualification',
          'Customer detail capture',
          'Appointment and estimate booking',
          'Call recordings and AI-generated summaries',
        ],
        pilotDescription: '',
      },
      {
        id: 'growth',
        name: 'Growth',
        description:
          'Best for: Growing trade businesses handling more inbound enquiries and wanting better visibility into their call activity.',
        monthlyPrice: 499,
        minutesLabel: '600 minutes/month',
        callsLabel: '(120-150 calls)',
        popular: true,
        highlightCurtain: true,
        ctaLabel: 'Book a Demo',
        features: [
          'Everything in Starter',
          'Call analytics',
        ],
        pilotDescription: '',
      },
      {
        id: 'scale',
        name: 'Scale',
        description:
          'Best for: Larger or multi-crew businesses that need higher call capacity, advanced workflows and tailored integrations.',
        monthlyPrice: 999,
        minutesLabel: '1,600 minutes/month',
        callsLabel: '(320-400 calls)',
        ctaLabel: 'Contact sales',
        features: [
          'Everything in Growth',
          'Advanced call analytics',
          'Advanced call workflows',
          'Custom integration triggers',
          'Dedicated account engineer',
        ],
        pilotDescription: '',
      },
    ] as PricingPlan[],
  },

  testimonials: [
    // PLACEHOLDER: replace with a real founding-client quote
    {
      id: 'testimonial-1',
      quote:
        'Appsian answers every after-hours emergency call and books jobs straight onto our calendar while our technicians sleep. We have seen zero missed inquiries since launch.',
      name: 'Marcus Vance',
      role: 'Owner & Master Electrician',
      company: 'Vance Electrical Works',
      initials: 'MV',
      avatarGradient: 'from-blue-600 via-indigo-600 to-cyan-400',
      rating: 5,
    },
    // PLACEHOLDER: replace with a real founding-client quote
    {
      id: 'testimonial-2',
      quote:
        'Our phones used to ring off the hook while we were on roofs and under sinks. Appsian handles the questions, weeds out spam, and captures the exact job scope every time.',
      name: 'Sarah Mitchell',
      role: 'Managing Director',
      company: 'Apex Plumbing & Heating',
      initials: 'SM',
      avatarGradient: 'from-indigo-600 via-purple-600 to-pink-400',
      rating: 5,
    },
    // PLACEHOLDER: replace with a real founding-client quote
    {
      id: 'testimonial-3',
      quote:
        'Callers genuinely believe they are speaking with our front-desk coordinator. The call summaries let our estimators prepare quotes in minutes instead of phone tag.',
      name: 'David Chen',
      role: 'Operations Head',
      company: 'Precision Air HVAC',
      initials: 'DC',
      avatarGradient: 'from-teal-600 via-emerald-600 to-cyan-400',
      rating: 5,
    },
  ] as Testimonial[],

  faq: {
    h2: 'Questions you may have',
    leftColumn: [
      {
        id: 'faq-1',
        question: 'Who is Appsian designed for?',
        answer:
          'Appsian is designed for UK roofing, plumbing and electrical companies, particularly businesses whose teams are frequently working on-site, driving or unavailable to answer incoming calls.',
      },
      {
        id: 'faq-2',
        question: 'Will the AI receptionist sound robotic?',
        answer:
          'Appsian is designed for natural, clear customer conversations without awkward pauses. Try the live sample in the website demo or request a personalised demo to hear how it handles a typical enquiry.',
      },
      {
        id: 'faq-3',
        question: 'Can callers speak to a real person?',
        answer:
          'Yes. Callers can be transferred or handed off to a member of your team, with call-routing options tailored to your business configuration and staff availability.',
      },
      {
        id: 'faq-4',
        question: 'Can I keep my existing business phone number?',
        answer:
          'Setup depends on your existing phone provider and call-routing arrangement. During onboarding, we review how your current number is managed and confirm the routing setup with you.',
      },
    ] as FaqItem[],
    rightColumn: [
      {
        id: 'faq-5',
        question: 'Which tools and calendars does Appsian integrate with?',
        answer:
          'Integration availability depends on your business requirements and configuration, including calendar booking and team notifications. We confirm which tools and workflows are available for your setup during your demo.',
      },
      {
        id: 'faq-6',
        question: 'How do monthly minutes and pricing work?',
        answer:
          'Each plan includes the monthly allowance of call minutes shown in our pricing plans (300, 600 or 1,600 minutes per month). Estimated call volumes are approximate and depend on the average length of each conversation.',
      },
      {
        id: 'faq-7',
        question: 'What happens when someone calls outside business hours?',
        answer:
          'The AI receptionist can answer incoming calls outside your normal working hours, collect the caller’s enquiry details and send the information to your business according to your configured workflow.',
      },
      {
        id: 'faq-8',
        question: 'What happens if the AI cannot answer a question?',
        answer:
          'The receptionist follows your configured fallback instructions, such as transferring the caller to a team member where available or capturing the enquiry details for your team to follow up.',
      },
      {
        id: 'faq-9',
        question: 'What do I need to get started?',
        answer:
          'You will need to share relevant details about your business, including your services, service areas, common customer questions, call-handling preferences and booking requirements.',
      },
    ] as FaqItem[],
  },

  finalCta: {
    h2: 'Answer every call. Book every job.',
    subline: 'Hear your AI receptionist take a real call for your business before you decide anything.',
    checks: ['Book a free demo', 'Hear it on your own calls', 'Start your 30-day pilot'],
    emailPlaceholder: 'Work email',
    buttonLabel: 'Book a Demo',
  },

  footer: {
    tagline: 'Every call answered. Every job booked.',
    backToTop: 'Back to top',
    brand: 'Appsian',
    legal: 'Privacy Policy · Terms of Service · ©2026 Appsian. All Rights Reserved.',
  },
};
