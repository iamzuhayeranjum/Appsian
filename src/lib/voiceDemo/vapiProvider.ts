import * as VapiModule from '@vapi-ai/web';
import type VapiType from '@vapi-ai/web';
import type {
  PublicVoiceDemoPayload,
  VoiceDemoAdapterCallbacks,
  VoiceDemoProviderAdapter,
} from './types';

function resolveVapiConstructor(): typeof VapiType {
  const mod = VapiModule as unknown as Record<string, any>;
  const candidates: unknown[] = [
    mod?.default?.default,
    mod?.default,
    mod?.Vapi,
    mod,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'function') {
      return candidate as typeof VapiType;
    }
  }
  throw new Error('Could not initialize the Vapi Web SDK constructor.');
}

function extractErrorDetails(err: unknown): { message: string; code: string } {
  if (!err) {
    return { message: 'Could not connect to the voice assistant.', code: 'unknown' };
  }

  if (typeof err === 'string') {
    return { message: err, code: 'provider_error' };
  }

  const anyErr = err as Record<string, any>;
  const status = Number(anyErr?.status || anyErr?.error?.status || 0);
  const name = String(anyErr?.name || '').toLowerCase();
  const rawMessage = String(
    anyErr?.error?.message ||
      anyErr?.errorMsg ||
      anyErr?.message ||
      (typeof anyErr?.error === 'string' ? anyErr.error : '') ||
      ''
  ).trim();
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
    lower.includes('invalid key') ||
    lower.includes('401') ||
    lower.includes('403')
  ) {
    return {
      message:
        'Voice authentication failed (401). Confirm that this demo uses your Vapi Public API Key (not your Assistant ID or Private Key) and that Allowed Origins permits this domain.',
      code: 'auth_failed',
    };
  }

  if (lower.includes('assistant') && (lower.includes('not found') || lower.includes('404'))) {
    return {
      message: 'The configured voice assistant was not found. Please contact the demo sender.',
      code: 'assistant_not_found',
    };
  }

  if (
    lower.includes('network') ||
    lower.includes('websocket') ||
    lower.includes('timeout') ||
    lower.includes('failed to fetch')
  ) {
    return {
      message:
        'Connection failed due to a network issue. Check your internet connection and try again.',
      code: 'network_error',
    };
  }

  return {
    message: rawMessage || 'Could not start the voice call. Please try again.',
    code: 'call_failed',
  };
}

export class VapiVoiceDemoAdapter implements VoiceDemoProviderAdapter {
  public readonly id = 'vapi' as const;
  private instance: VapiType | null = null;
  private disposed = false;
  private activeCall = false;
  private endedExplicitly = false;
  private userSpeakingTimeout: ReturnType<typeof setTimeout> | null = null;
  private isUserSpeaking = false;

  public async startCall(
    demo: PublicVoiceDemoPayload,
    callbacks: VoiceDemoAdapterCallbacks
  ): Promise<void> {
    this.dispose();
    this.disposed = false;
    this.activeCall = false;
    this.endedExplicitly = false;

    const publicApiKey = String(demo.publicConfig?.publicApiKey || '').trim();
    const assistantId = String(demo.assistantId || '').trim();

    if (!publicApiKey || !assistantId) {
      const msg = 'This demo is missing its Vapi Assistant ID or Public Key configuration.';
      callbacks.onError(msg, 'missing_config');
      return;
    }

    if (publicApiKey === assistantId) {
      callbacks.onError(
        'The Vapi Public API Key matches the Assistant ID. Update this demo in Admin with your Vapi Public API Key from Vapi Organization Settings -> API Keys.',
        'auth_failed'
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

    // Explicit microphone permission check prior to opening the Vapi session
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
    } catch (micErr) {
      const parsed = extractErrorDetails(micErr);
      callbacks.onError(parsed.message, parsed.code);
      return;
    }

    if (this.disposed) return;

    try {
      // avoidEval: true ensures Daily WebRTC avoids eval() so CSP stays strict
      const VapiCtor = resolveVapiConstructor();
      const vapi = new VapiCtor(publicApiKey, undefined, {
        avoidEval: true,
        alwaysIncludeMicInPermissionPrompt: true,
      });
      this.instance = vapi;

      const clearUserSpeaking = () => {
        if (this.userSpeakingTimeout) {
          clearTimeout(this.userSpeakingTimeout);
          this.userSpeakingTimeout = null;
        }
        if (this.isUserSpeaking) {
          this.isUserSpeaking = false;
          callbacks.onUserSpeechStateChange?.(false);
        }
      };

      const markUserSpeaking = () => {
        if (!this.isUserSpeaking) {
          this.isUserSpeaking = true;
          callbacks.onUserSpeechStateChange?.(true);
        }
        if (this.userSpeakingTimeout) {
          clearTimeout(this.userSpeakingTimeout);
        }
        this.userSpeakingTimeout = setTimeout(() => {
          this.userSpeakingTimeout = null;
          if (!this.disposed && this.isUserSpeaking) {
            this.isUserSpeaking = false;
            callbacks.onUserSpeechStateChange?.(false);
          }
        }, 480);
      };

      vapi.on('call-start', () => {
        if (this.disposed) return;
        this.activeCall = true;
        callbacks.onCallStarted();
      });

      vapi.on('call-end', () => {
        if (this.disposed) return;
        const hadStarted = this.activeCall;
        this.activeCall = false;
        clearUserSpeaking();
        callbacks.onVolumeLevel?.(0);
        callbacks.onLocalVolumeLevel?.(0);
        callbacks.onSpeechStateChange?.(false);
        if (hadStarted || this.endedExplicitly) {
          callbacks.onCallEnded();
        }
      });

      vapi.on('volume-level', (level: number) => {
        if (this.disposed) return;
        const clamped = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
        callbacks.onVolumeLevel?.(clamped);
      });

      vapi.on('local-volume-level', (level: number) => {
        if (this.disposed || !this.activeCall) return;
        const clamped = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
        callbacks.onLocalVolumeLevel?.(clamped);
        if (clamped > 0.035) {
          markUserSpeaking();
        }
      });

      vapi.on('local-audio-level-observer-error', () => {
        // Non-fatal: server speech-update events still drive user speech indicators if available
      });

      vapi.on('speech-start', () => {
        if (this.disposed) return;
        callbacks.onSpeechStateChange?.(true);
      });

      vapi.on('speech-end', () => {
        if (this.disposed) return;
        callbacks.onSpeechStateChange?.(false);
      });

      vapi.on('message', (msg: any) => {
        if (this.disposed || !msg || typeof msg !== 'object') return;
        if (msg.type === 'speech-update') {
          if (msg.role === 'user') {
            if (msg.status === 'started') {
              markUserSpeaking();
            } else if (msg.status === 'stopped') {
              clearUserSpeaking();
            }
          } else if (msg.role === 'assistant') {
            if (msg.status === 'started') {
              callbacks.onSpeechStateChange?.(true);
            } else if (msg.status === 'stopped') {
              callbacks.onSpeechStateChange?.(false);
            }
          }
        }
      });

      let failureNotified = false;
      const reportFailure = (errObj: unknown) => {
        if (this.disposed || this.endedExplicitly || failureNotified) return;
        const typeStr = String((errObj as any)?.type || '');
        if (
          typeStr === 'audio-processing-setup-error' ||
          typeStr === 'audio-observer-setup-error' ||
          typeStr === 'audio-processor-recovery-error'
        ) {
          return;
        }
        failureNotified = true;
        this.activeCall = false;
        clearUserSpeaking();
        const parsed = extractErrorDetails(errObj);
        callbacks.onError(parsed.message, parsed.code);
      };

      vapi.on('call-start-failed', (evt) => {
        reportFailure(evt?.error || evt);
      });

      vapi.on('error', (err) => {
        reportFailure(err);
      });

      await vapi.start(assistantId);
    } catch (err) {
      if (this.disposed) return;
      this.activeCall = false;
      const parsed = extractErrorDetails(err);
      callbacks.onError(parsed.message, parsed.code);
    }
  }

  public async endCall(): Promise<void> {
    this.endedExplicitly = true;
    const current = this.instance;
    if (!current) return;
    try {
      current.end();
    } catch {
      try {
        await current.stop();
      } catch {
        // Ignore teardown failures
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.endedExplicitly = true;
    this.activeCall = false;
    this.isUserSpeaking = false;
    if (this.userSpeakingTimeout) {
      clearTimeout(this.userSpeakingTimeout);
      this.userSpeakingTimeout = null;
    }
    const current = this.instance;
    this.instance = null;
    if (!current) return;
    try {
      current.removeAllListeners();
      void current.stop();
    } catch {
      // Ignore cleanup errors on unmount
    }
  }
}
