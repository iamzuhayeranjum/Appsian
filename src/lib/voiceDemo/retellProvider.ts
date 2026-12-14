import { RetellClient, RetellWebClient, type WebCallSession } from 'retell-client-js-sdk';
import { auth } from '../firebase';
import type {
  PublicVoiceDemoPayload,
  VoiceDemoAdapterCallbacks,
  VoiceDemoProviderAdapter,
} from './types';

interface RetellMintedSession {
  callId: string;
  accessToken: string;
  iceServers?: RTCIceServer[];
  transport?: 'gateway' | 'livekit';
}

function extractRetellErrorDetails(err: unknown): { message: string; code: string } {
  if (!err) {
    return { message: 'Could not connect to the Retell voice assistant.', code: 'unknown' };
  }

  const rawMessage =
    typeof err === 'string'
      ? err
      : String(
          (err as any)?.message ||
            (err as any)?.error_message ||
            (err as any)?.error ||
            ''
        ).trim();
  const status = Number((err as any)?.status || 0);
  const name = String((err as any)?.name || '').toLowerCase();
  const lower = `${name} ${rawMessage} ${status || ''}`.toLowerCase();

  if (
    name.includes('notallowed') ||
    lower.includes('permission denied') ||
    lower.includes('notallowederror') ||
    lower.includes('permission dismissed')
  ) {
    return {
      message:
        'Microphone access was denied. Please allow microphone permission in your browser settings and try again.',
      code: 'mic_denied',
    };
  }

  if (
    name.includes('notfound') ||
    lower.includes('requested device not found') ||
    lower.includes('no microphone') ||
    lower.includes('devices not found')
  ) {
    return {
      message:
        'No microphone was detected on this device. Connect a microphone and try again.',
      code: 'mic_not_found',
    };
  }

  if (name.includes('notreadable') || lower.includes('could not start audio source')) {
    return {
      message:
        'Your microphone is currently busy in another app. Close other audio apps and retry.',
      code: 'mic_busy',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('unauthorized') ||
    lower.includes('forbidden') ||
    lower.includes('invalid api key') ||
    lower.includes('origin')
  ) {
    return {
      message:
        'Retell authentication failed. Verify the Retell API Key / Public Key and Allowed Domains configuration in Admin.',
      code: 'auth_failed',
    };
  }

  if (lower.includes('agent') && (lower.includes('not found') || lower.includes('404'))) {
    return {
      message: 'The configured Retell agent was not found. Check the Retell Agent ID in Admin.',
      code: 'assistant_not_found',
    };
  }

  if (
    lower.includes('network') ||
    lower.includes('websocket') ||
    lower.includes('ice') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout')
  ) {
    return {
      message:
        'Connection failed due to a network issue. Check your internet connection and try again.',
      code: 'network_error',
    };
  }

  return {
    message: rawMessage || 'Could not start the Retell voice call. Please try again.',
    code: 'call_failed',
  };
}

function computeRms(samples: Float32Array): number {
  if (!samples || samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

async function mintServerRetellWebCall(
  demo: PublicVoiceDemoPayload
): Promise<RetellMintedSession> {
  const cleanSlug = encodeURIComponent(demo.slug);
  const isPreview = Boolean(
    demo.publicConfig?.previewMode ||
      (typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('preview') === '1')
  );

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  let endpoint = `/api/public/demos/${cleanSlug}/retell-web-call`;

  if (isPreview && auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
    endpoint = `/api/admin/demos/preview/${cleanSlug}/retell-web-call`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    cache: 'no-store',
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }

  if (!res.ok || !data?.ok || !data?.session?.accessToken || !data?.session?.callId) {
    const err = new Error(data?.error || `Retell session request failed (${res.status}).`);
    (err as any).status = res.status;
    throw err;
  }

  return data.session as RetellMintedSession;
}

export class RetellVoiceDemoAdapter implements VoiceDemoProviderAdapter {
  public readonly id = 'retell' as const;
  private legacyClient: RetellWebClient | null = null;
  private publicSession: WebCallSession | null = null;
  private disposed = false;
  private activeCall = false;
  private endedExplicitly = false;

  private assistantSpeaking = false;
  private assistantSpeechTimeout: ReturnType<typeof setTimeout> | null = null;
  private lastRemoteAudioEmitAt = 0;

  private userSpeaking = false;
  private userSpeechTimeout: ReturnType<typeof setTimeout> | null = null;
  private micMonitorInterval: ReturnType<typeof setInterval> | null = null;
  private micAudioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;

  public async startCall(
    demo: PublicVoiceDemoPayload,
    callbacks: VoiceDemoAdapterCallbacks
  ): Promise<void> {
    this.dispose();
    this.disposed = false;
    this.activeCall = false;
    this.endedExplicitly = false;

    const agentId = String(demo.assistantId || '').trim();
    const publicApiKey = String(demo.publicConfig?.publicApiKey || '').trim();
    const hasServerAuth = Boolean(demo.publicConfig?.hasServerAuth);

    if (!agentId) {
      callbacks.onError('This demo is missing its Retell Agent ID.', 'missing_config');
      return;
    }

    if (!hasServerAuth && !publicApiKey) {
      callbacks.onError(
        'This Retell demo is missing its Retell Server API Key or Public Key configuration.',
        'missing_config'
      );
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      callbacks.onError(
        'Your browser does not support live microphone calls. Try Chrome, Edge, or Safari over HTTPS.',
        'unsupported_browser'
      );
      return;
    }

    // Explicit microphone permission check prior to opening the Retell session
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch (micErr) {
      const parsed = extractRetellErrorDetails(micErr);
      callbacks.onError(parsed.message, parsed.code);
      return;
    }

    if (this.disposed) return;

    const clearAssistantSpeaking = () => {
      if (this.assistantSpeechTimeout) {
        clearTimeout(this.assistantSpeechTimeout);
        this.assistantSpeechTimeout = null;
      }
      if (this.assistantSpeaking) {
        this.assistantSpeaking = false;
        callbacks.onSpeechStateChange?.(false);
      }
      callbacks.onVolumeLevel?.(0);
    };

    const markAssistantSpeaking = (level: number) => {
      if (!this.assistantSpeaking) {
        this.assistantSpeaking = true;
        callbacks.onSpeechStateChange?.(true);
      }
      if (this.assistantSpeechTimeout) {
        clearTimeout(this.assistantSpeechTimeout);
      }
      this.assistantSpeechTimeout = setTimeout(() => {
        this.assistantSpeechTimeout = null;
        if (!this.disposed && this.assistantSpeaking) {
          this.assistantSpeaking = false;
          callbacks.onSpeechStateChange?.(false);
          callbacks.onVolumeLevel?.(0);
        }
      }, 380);
      callbacks.onVolumeLevel?.(level);
    };

    const clearUserSpeaking = () => {
      if (this.userSpeechTimeout) {
        clearTimeout(this.userSpeechTimeout);
        this.userSpeechTimeout = null;
      }
      if (this.userSpeaking) {
        this.userSpeaking = false;
        callbacks.onUserSpeechStateChange?.(false);
      }
      callbacks.onLocalVolumeLevel?.(0);
    };

    const markUserSpeaking = (level: number) => {
      if (!this.userSpeaking) {
        this.userSpeaking = true;
        callbacks.onUserSpeechStateChange?.(true);
      }
      if (this.userSpeechTimeout) {
        clearTimeout(this.userSpeechTimeout);
      }
      this.userSpeechTimeout = setTimeout(() => {
        this.userSpeechTimeout = null;
        if (!this.disposed && this.userSpeaking) {
          this.userSpeaking = false;
          callbacks.onUserSpeechStateChange?.(false);
        }
      }, 480);
      callbacks.onLocalVolumeLevel?.(level);
    };

    const handleRemoteAudioSamples = (samples: Float32Array) => {
      if (this.disposed || !this.activeCall) return;
      const now = performance.now();
      if (now - this.lastRemoteAudioEmitAt < 50) return;
      this.lastRemoteAudioEmitAt = now;

      const rms = computeRms(samples);
      const level = Math.max(0, Math.min(1, rms * 5.2));
      if (rms > 0.012) {
        markAssistantSpeaking(level);
      } else {
        callbacks.onVolumeLevel?.(level);
      }
    };

    const startLocalMicMonitor = async () => {
      if (this.disposed || !this.activeCall) return;
      try {
        const AudioCtx =
          (window as any).AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;

        const monitorStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (this.disposed || !this.activeCall) {
          monitorStream.getTracks().forEach((t) => t.stop());
          return;
        }

        const ctx: AudioContext = new AudioCtx();
        void ctx.resume().catch(() => {});
        const source = ctx.createMediaStreamSource(monitorStream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        this.micStream = monitorStream;
        this.micAudioCtx = ctx;

        const buffer = new Float32Array(analyser.fftSize);
        this.micMonitorInterval = setInterval(() => {
          if (this.disposed || !this.activeCall) return;
          analyser.getFloatTimeDomainData(buffer);
          const rms = computeRms(buffer);
          const normalized = Math.max(0, Math.min(1, rms * 4.5));
          callbacks.onLocalVolumeLevel?.(normalized);
          if (rms > 0.024 && !this.assistantSpeaking) {
            markUserSpeaking(normalized);
          }
        }, 90);
      } catch {
        // Optional local mic meter: never fail the call if browser restricts a passive analyser stream
      }
    };

    let failureNotified = false;
    const reportFailure = (errObj: unknown) => {
      if (this.disposed || this.endedExplicitly || failureNotified) return;
      failureNotified = true;
      this.activeCall = false;
      this.stopLocalMicMonitor();
      clearAssistantSpeaking();
      clearUserSpeaking();
      const parsed = extractRetellErrorDetails(errObj);
      callbacks.onError(parsed.message, parsed.code);
    };

    try {
      if (hasServerAuth) {
        // Path 1: Secure server-minted Retell v3 session via GatewayTransport
        const session = await mintServerRetellWebCall(demo);
        if (this.disposed) return;

        const client = new RetellWebClient();
        this.legacyClient = client;

        client.on('call_started', () => {
          if (this.disposed || this.activeCall) return;
          this.activeCall = true;
          callbacks.onCallStarted();
          void client.startAudioPlayback().catch(() => {});
          void startLocalMicMonitor();
        });

        client.on('call_ready', () => {
          if (this.disposed) return;
          void client.startAudioPlayback().catch(() => {});
        });

        client.on('audio', (samples: Float32Array) => {
          handleRemoteAudioSamples(samples);
        });

        client.on('agent_start_talking', () => {
          if (this.disposed || !this.activeCall) return;
          markAssistantSpeaking(0.45);
        });

        client.on('agent_stop_talking', () => {
          if (this.disposed) return;
          clearAssistantSpeaking();
        });

        client.on('call_ended', () => {
          if (this.disposed) return;
          const hadStarted = this.activeCall;
          this.activeCall = false;
          this.stopLocalMicMonitor();
          clearAssistantSpeaking();
          clearUserSpeaking();
          if ((hadStarted || this.endedExplicitly) && !failureNotified) {
            callbacks.onCallEnded();
          }
        });

        client.on('error', (errMsg: unknown) => {
          reportFailure(errMsg);
        });

        await client.startCall({
          accessToken: session.accessToken,
          callId: session.callId,
          iceServers: session.iceServers,
          emitRawAudioSamples: true,
        });
      } else {
        // Path 2: Browser-scoped Retell Public Key via RetellClient v3
        const sdk = new RetellClient({ key: publicApiKey });
        const session = sdk.createWebCall({
          agent_id: agentId,
          audio: {
            emitRawAudioSamples: true,
          },
        });
        this.publicSession = session;

        session.on('status', (status) => {
          if (this.disposed) return;
          if (status === 'live' && !this.activeCall) {
            this.activeCall = true;
            callbacks.onCallStarted();
            void session.startAudioPlayback().catch(() => {});
            void startLocalMicMonitor();
          }
        });

        session.on('audio', (samples) => {
          handleRemoteAudioSamples(samples);
        });

        session.on('agent_start_talking', () => {
          if (this.disposed || !this.activeCall) return;
          markAssistantSpeaking(0.45);
        });

        session.on('agent_stop_talking', () => {
          if (this.disposed) return;
          clearAssistantSpeaking();
        });

        session.on('end', () => {
          if (this.disposed) return;
          const hadStarted = this.activeCall;
          this.activeCall = false;
          this.stopLocalMicMonitor();
          clearAssistantSpeaking();
          clearUserSpeaking();
          if ((hadStarted || this.endedExplicitly) && !failureNotified) {
            callbacks.onCallEnded();
          }
        });

        session.on('error', (err) => {
          reportFailure(err);
        });

        await session.ready;
      }
    } catch (err) {
      reportFailure(err);
    }
  }

  private stopLocalMicMonitor(): void {
    if (this.micMonitorInterval) {
      clearInterval(this.micMonitorInterval);
      this.micMonitorInterval = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.micStream = null;
    }
    if (this.micAudioCtx) {
      void this.micAudioCtx.close().catch(() => {});
      this.micAudioCtx = null;
    }
  }

  public async endCall(): Promise<void> {
    this.endedExplicitly = true;
    this.stopLocalMicMonitor();
    if (this.legacyClient) {
      try {
        this.legacyClient.stopCall();
      } catch {
        // Ignore teardown failures
      }
    }
    if (this.publicSession) {
      try {
        await this.publicSession.end();
      } catch {
        try {
          this.publicSession.disconnect();
        } catch {
          // Ignore teardown failures
        }
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.endedExplicitly = true;
    this.activeCall = false;
    this.assistantSpeaking = false;
    this.userSpeaking = false;

    if (this.assistantSpeechTimeout) {
      clearTimeout(this.assistantSpeechTimeout);
      this.assistantSpeechTimeout = null;
    }
    if (this.userSpeechTimeout) {
      clearTimeout(this.userSpeechTimeout);
      this.userSpeechTimeout = null;
    }
    this.stopLocalMicMonitor();

    const legacy = this.legacyClient;
    this.legacyClient = null;
    if (legacy) {
      try {
        legacy.removeAllListeners();
        legacy.stopCall();
      } catch {
        // Ignore cleanup errors on unmount
      }
    }

    const session = this.publicSession;
    this.publicSession = null;
    if (session) {
      try {
        session.removeAllListeners();
        session.disconnect();
      } catch {
        // Ignore cleanup errors on unmount
      }
    }
  }
}
