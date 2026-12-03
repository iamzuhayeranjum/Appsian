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
    label: 'Retell AI (Coming Soon)',
    browserLiveSupported: false,
    assistantIdLabel: 'Retell Agent ID',
    assistantIdPlaceholder: 'e.g. agent_...',
    assistantIdHelp: 'Retell agent identifier.',
    credentialMode: 'server_session',
    optionalPrivateKeyLabel: 'Retell Server API Key (encrypted at rest)',
    futureSupportNote:
      'Retell web calls require a server-minted short-lived call access token. Use Vapi to publish live browser demos today.',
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
      'ElevenLabs private agents use signed WebSocket session URLs minted on the server. Use Vapi to publish live browser demos today.',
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
  return new UnsupportedProviderAdapter(providerId);
}
