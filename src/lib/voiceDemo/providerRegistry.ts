import { RetellVoiceDemoAdapter } from './retellProvider';
import type {
  PublicVoiceDemoPayload,
  VoiceDemoAdapterCallbacks,
  VoiceDemoProviderAdapter,
  VoiceDemoProviderId,
  VoiceDemoProviderMetadata,
} from './types';
import { VapiVoiceDemoAdapter } from './vapiProvider';

export const VOICE_DEMO_PROVIDERS: Record<VoiceDemoProviderId, VoiceDemoProviderMetadata> = {
  vapi: {
    id: 'vapi',
    label: 'Vapi (Live Web SDK)',
    browserLiveSupported: true,
    assistantIdLabel: 'Vapi Assistant ID',
    assistantIdPlaceholder: 'e.g. asst_9f3c2d8a-...',
    assistantIdHelp: 'The Assistant UUID from your Vapi dashboard.',
    credentialMode: 'public_key',
    publicKeyLabel: 'Vapi Public API Key',
    publicKeyPlaceholder: 'Enter your Vapi Public Key (never Private Key)',
    publicKeyHelp:
      'Browser calls require your Public Key. In Vapi, restrict Allowed Origins to your Appsian domain and keep Private Keys strictly off public pages.',
    optionalPrivateKeyLabel: 'Optional Server API Key (encrypted, never exposed publicly)',
  },
  retell: {
    id: 'retell',
    label: 'Retell AI (Live Web SDK)',
    browserLiveSupported: true,
    assistantIdLabel: 'Retell Agent ID',
    assistantIdPlaceholder: 'e.g. agent_3f8a9c2b...',
    assistantIdHelp: 'The Agent ID from your Retell AI dashboard.',
    credentialMode: 'server_or_public_key',
    publicKeyLabel: 'Retell Public Key (optional if Server API Key is set)',
    publicKeyPlaceholder: 'Optional: key_public_... from Retell API Keys → Public Keys',
    publicKeyHelp:
      'Use either a Retell Server API Key (recommended — our server mints short-lived call tokens without exposing your key) or a domain-restricted Retell Public Key.',
    optionalPrivateKeyLabel: 'Retell Server API Key (recommended, encrypted at rest)',
  },
  elevenlabs: {
    id: 'elevenlabs',
    label: 'ElevenLabs Conversational AI (Coming Soon)',
    browserLiveSupported: false,
    assistantIdLabel: 'ElevenLabs Agent ID',
    assistantIdPlaceholder: 'e.g. agent_...',
    assistantIdHelp: 'ElevenLabs Conversational AI Agent ID.',
    credentialMode: 'server_session',
    optionalPrivateKeyLabel: 'ElevenLabs API Key (encrypted at rest)',
    futureSupportNote:
      'ElevenLabs private agents use signed WebSocket session URLs minted on the server. Use Vapi or Retell AI to publish live browser demos today.',
  },
};

class UnsupportedProviderAdapter implements VoiceDemoProviderAdapter {
  public readonly id: VoiceDemoProviderId;
  constructor(id: VoiceDemoProviderId) {
    this.id = id;
  }
  async startCall(_demo: PublicVoiceDemoPayload, callbacks: VoiceDemoAdapterCallbacks) {
    callbacks.onError(
      `Browser voice calling is not yet enabled for "${this.id}". Please contact the sender.`,
      'unsupported_provider'
    );
  }
  async endCall() {}
  dispose() {}
}

export function createVoiceDemoProviderAdapter(
  providerId: VoiceDemoProviderId
): VoiceDemoProviderAdapter {
  if (providerId === 'vapi') {
    return new VapiVoiceDemoAdapter();
  }
  if (providerId === 'retell') {
    return new RetellVoiceDemoAdapter();
  }
  return new UnsupportedProviderAdapter(providerId);
}
