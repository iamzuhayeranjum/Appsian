export type VoiceDemoProviderId = 'vapi' | 'retell' | 'elevenlabs';

export type VoiceDemoStatus =
  | 'draft'
  | 'published'
  | 'unpublished'
  | 'revoked'
  | 'expired';

export type VoiceDemoUiState =
  | 'ready'
  | 'connecting'
  | 'live'
  | 'ended'
  | 'error';

export type VoiceDemoEventType =
  | 'page_view'
  | 'demo_started'
  | 'demo_completed'
  | 'contact_clicked'
  | 'call_failed';

export interface DemoPublicConfig {
  publicApiKey?: string;
  hasServerAuth?: boolean;
  previewMode?: boolean;
}

export interface PublicVoiceDemoPayload {
  id: string;
  businessName: string;
  slug: string;
  headline: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicConfig: DemoPublicConfig;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
}

export type DemoDeviceType = 'Mobile' | 'Tablet' | 'Desktop';

export interface DemoAnalyticsLocationCount {
  location: string;
  countryCode: string;
  count: number;
}

export interface DemoAnalyticsCounts {
  pageViews: number;
  callsStarted: number;
  callsCompleted: number;
  ctaClicks: number;
  callsFailed: number;
  lastViewedAt?: string | null;
  lastLocation?: string | null;
  lastCountryCode?: string | null;
  topLocations?: DemoAnalyticsLocationCount[];
}

export interface DemoNotificationSettings {
  telegramEnabled: boolean;
  notifyOnView: boolean;
  notifyOnPlay: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface VoiceDemoEventRecord {
  id: string;
  demoId: string;
  eventType: VoiceDemoEventType;
  createdAt: string;
  metadata?: {
    reasonCode?: string;
    provider?: string;
    deviceType?: DemoDeviceType;
    countryCode?: string;
    countryName?: string;
    city?: string;
    region?: string;
    location?: string;
  };
}

export interface VoiceDemoAuditRecord {
  id: string;
  demoId: string;
  action: string;
  actorEmail: string;
  summary: string;
  createdAt: string;
}

export interface SanitizedAdminDemo {
  id: string;
  businessName: string;
  slug: string;
  headline: string;
  provider: VoiceDemoProviderId;
  assistantId: string;
  publicConfig: DemoPublicConfig;
  hasSecretConfig: boolean;
  clientId: string | null;
  showCta: boolean;
  ctaText: string;
  ctaUrl: string;
  status: VoiceDemoStatus;
  effectiveStatus: VoiceDemoStatus;
  telegramAlertsMuted?: boolean;
  publishedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  analytics: DemoAnalyticsCounts;
}

export interface VoiceDemoAdapterCallbacks {
  onCallStarted: () => void;
  onCallEnded: () => void;
  onVolumeLevel?: (level: number) => void;
  onLocalVolumeLevel?: (level: number) => void;
  onSpeechStateChange?: (isAssistantSpeaking: boolean) => void;
  onUserSpeechStateChange?: (isUserSpeaking: boolean) => void;
  onError: (message: string, reasonCode?: string) => void;
}

export interface VoiceDemoProviderAdapter {
  readonly id: VoiceDemoProviderId;
  startCall: (
    demo: PublicVoiceDemoPayload,
    callbacks: VoiceDemoAdapterCallbacks
  ) => Promise<void>;
  endCall: () => Promise<void>;
  dispose: () => void;
}

export interface VoiceDemoProviderMetadata {
  id: VoiceDemoProviderId;
  label: string;
  browserLiveSupported: boolean;
  assistantIdLabel: string;
  assistantIdPlaceholder: string;
  assistantIdHelp: string;
  credentialMode: 'public_key' | 'server_session' | 'server_or_public_key';
  publicKeyLabel?: string;
  publicKeyPlaceholder?: string;
  publicKeyHelp?: string;
  optionalPrivateKeyLabel?: string;
  futureSupportNote?: string;
}
