import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Bell,
  BellOff,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  History,
  Lock,
  MapPin,
  Mic,
  Monitor,
  MousePointerClick,
  PhoneCall,
  PhoneIncoming,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import { countryCodeToFlagEmoji } from '../lib/calculatorTracking';
import { VOICE_DEMO_PROVIDERS } from '../lib/voiceDemo/providerRegistry';
import {
  DEFAULT_DEMO_NOTIFICATION_SETTINGS,
  createAdminDemo,
  createEmptyDemoFormInput,
  deleteAdminDemo,
  getAdminDemoDetail,
  getAdminDemoNotificationSettings,
  getDefaultBookingCtaUrl,
  publishAdminDemo,
  revokeAdminDemo,
  sendAdminDemoTestTelegram,
  setAdminDemoTelegramMuted,
  slugifyDemoBusinessName,
  unpublishAdminDemo,
  updateAdminDemo,
  updateAdminDemoNotificationSettings,
  validateDemoSlugClient,
  type DemoFormInput,
  type DemoNotificationSettings,
  type SanitizedAdminDemo,
  type VoiceDemoAuditRecord,
  type VoiceDemoEventRecord,
  type VoiceDemoEventType,
  type VoiceDemoProviderId,
  type VoiceDemoStatus,
} from '../lib/voiceDemos';

interface AdminDemosTabProps {
  demos: SanitizedAdminDemo[];
  auditLog: VoiceDemoAuditRecord[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateTimeWithSeconds(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return formatDateTime(iso);
}

function eventDisplayMeta(eventType: VoiceDemoEventType): {
  label: string;
  badgeCls: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
} {
  switch (eventType) {
    case 'page_view':
      return {
        label: 'Page Viewed',
        badgeCls: 'bg-[#EEF4FF] text-[#1D4ED8] border-[#BFDBFE]',
        Icon: Eye,
      };
    case 'demo_started':
      return {
        label: 'Call Started',
        badgeCls: 'bg-[#E8FAF1] text-[#0F7A5A] border-[#A7F3D0]',
        Icon: PhoneIncoming,
      };
    case 'demo_completed':
      return {
        label: 'Call Completed',
        badgeCls: 'bg-gray-100 text-[#111827] border-gray-200',
        Icon: PhoneCall,
      };
    case 'contact_clicked':
      return {
        label: 'CTA Clicked',
        badgeCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
        Icon: MousePointerClick,
      };
    case 'call_failed':
    default:
      return {
        label: 'Call Failed',
        badgeCls: 'bg-red-50 text-red-700 border-red-200',
        Icon: AlertTriangle,
      };
  }
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function statusBadgeStyle(status: VoiceDemoStatus): string {
  switch (status) {
    case 'published':
      return 'bg-[#E8FAF1] text-[#0F7A5A] border-[#A7F3D0]';
    case 'unpublished':
      return 'bg-[#EEF4FF] text-[#1D4ED8] border-[#BFDBFE]';
    case 'revoked':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'expired':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'draft':
    default:
      return 'bg-gray-100 text-[#4B5563] border-gray-200';
  }
}

function statusLabel(status: VoiceDemoStatus): string {
  switch (status) {
    case 'published':
      return 'Published';
    case 'unpublished':
      return 'Unpublished';
    case 'revoked':
      return 'Revoked';
    case 'expired':
      return 'Expired';
    case 'draft':
    default:
      return 'Draft';
  }
}

function demoToFormInput(demo: SanitizedAdminDemo): DemoFormInput {
  return {
    businessName: demo.businessName,
    slug: demo.slug,
    headline: demo.headline || '',
    provider: demo.provider,
    assistantId: demo.assistantId || '',
    publicApiKey: demo.publicConfig?.publicApiKey || '',
    privateApiKey: '',
    clientId: demo.clientId || '',
    showCta: demo.showCta,
    ctaText: demo.ctaText || 'Get Your AI Receptionist Like This',
    ctaUrl: demo.ctaUrl || getDefaultBookingCtaUrl(),
    expiresAt: toDatetimeLocalValue(demo.expiresAt),
  };
}

export const AdminDemosTab: React.FC<AdminDemosTabProps> = ({
  demos,
  auditLog,
  loading,
  onRefresh,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | VoiceDemoStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<DemoFormInput>(() => createEmptyDemoFormInput());
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);

  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [showPublicKey, setShowPublicKey] = useState(false);

  const [selectedAudit, setSelectedAudit] = useState<VoiceDemoAuditRecord[]>([]);
  const [recentEvents, setRecentEvents] = useState<VoiceDemoEventRecord[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventFilter, setEventFilter] = useState<'views' | 'all'>('views');
  const [confirmAction, setConfirmAction] = useState<'revoke' | 'delete' | null>(null);

  const [notificationSettings, setNotificationSettings] = useState<DemoNotificationSettings>(
    DEFAULT_DEMO_NOTIFICATION_SETTINGS
  );
  const [telegramConfigured, setTelegramConfigured] = useState<boolean | null>(null);
  const [notifBusy, setNotifBusy] = useState(false);
  const [testTelegramBusy, setTestTelegramBusy] = useState(false);
  const [muteBusy, setMuteBusy] = useState(false);
  const [mutedOverrides, setMutedOverrides] = useState<Record<string, boolean>>({});

  const selectedDemo = useMemo(
    () => (selectedId ? demos.find((d) => d.id === selectedId) || null : null),
    [demos, selectedId]
  );

  const isDemoMuted = (demo: SanitizedAdminDemo): boolean =>
    demo.id in mutedOverrides ? mutedOverrides[demo.id] : Boolean(demo.telegramAlertsMuted);

  const loadNotificationSettings = async () => {
    try {
      const res = await getAdminDemoNotificationSettings();
      setNotificationSettings(res.settings);
      setTelegramConfigured(res.telegramConfigured);
    } catch {
      // Leave current state intact on transient error
    }
  };

  useEffect(() => {
    void loadNotificationSettings();
  }, []);

  // Keep form synced when selecting an existing demo or deleting it
  useEffect(() => {
    if (!selectedId) return;
    const match = demos.find((d) => d.id === selectedId);
    if (!match) {
      setSelectedId(null);
      setForm(createEmptyDemoFormInput());
      setSlugManuallyEdited(false);
      setSelectedAudit([]);
      setRecentEvents([]);
      return;
    }
  }, [demos, selectedId]);

  const loadDemoDetail = async (id: string, fallbackDemo?: SanitizedAdminDemo) => {
    setEventsLoading(true);
    try {
      const detail = await getAdminDemoDetail(id);
      setForm(demoToFormInput(detail.demo));
      setSelectedAudit(detail.auditLog);
      setRecentEvents(detail.recentEvents);
      setNotificationSettings(detail.notificationSettings);
      setTelegramConfigured(detail.telegramConfigured);
      setMutedOverrides((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch {
      if (fallbackDemo) {
        setSelectedAudit(auditLog.filter((a) => a.demoId === fallbackDemo.id));
      }
      setRecentEvents([]);
    } finally {
      setEventsLoading(false);
    }
  };

  const handleSelectDemo = async (demo: SanitizedAdminDemo) => {
    setSelectedId(demo.id);
    setForm(demoToFormInput(demo));
    setSlugManuallyEdited(true);
    setFormError(null);
    setConfirmAction(null);
    setRecentEvents([]);
    await loadDemoDetail(demo.id, demo);
  };

  const handleRefreshAll = async () => {
    await Promise.all([onRefresh(), loadNotificationSettings()]);
    if (selectedId) {
      await loadDemoDetail(selectedId);
    }
  };

  const handleUpdateNotificationSettings = async (
    patch: Partial<Pick<DemoNotificationSettings, 'telegramEnabled' | 'notifyOnView' | 'notifyOnPlay'>>,
    successMsg?: string
  ) => {
    if (notifBusy) return;
    setNotifBusy(true);
    try {
      const res = await updateAdminDemoNotificationSettings(patch);
      setNotificationSettings(res.settings);
      setTelegramConfigured(res.telegramConfigured);
      if (successMsg) onToast(successMsg);
    } catch (err: any) {
      onToast(err?.message || 'Failed to update Telegram notification settings.');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleToggleDemoMuted = async (demo: SanitizedAdminDemo) => {
    if (muteBusy) return;
    const nextMuted = !isDemoMuted(demo);
    setMuteBusy(true);
    setMutedOverrides((prev) => ({ ...prev, [demo.id]: nextMuted }));
    try {
      await setAdminDemoTelegramMuted(demo.id, nextMuted);
      onToast(
        nextMuted
          ? `Telegram alerts muted for ${demo.businessName}.`
          : `Telegram alerts enabled for ${demo.businessName}.`
      );
      await onRefresh();
    } catch (err: any) {
      setMutedOverrides((prev) => {
        const next = { ...prev };
        delete next[demo.id];
        return next;
      });
      onToast(err?.message || 'Failed to update demo alert preference.');
    } finally {
      setMuteBusy(false);
    }
  };

  const handleSendTestTelegram = async () => {
    if (testTelegramBusy) return;
    setTestTelegramBusy(true);
    try {
      await sendAdminDemoTestTelegram();
      onToast('Test Telegram alert sent.');
    } catch (err: any) {
      onToast(err?.message || 'Could not send test Telegram alert.');
    } finally {
      setTestTelegramBusy(false);
    }
  };

  const handleNewDemo = () => {
    setSelectedId(null);
    setForm(createEmptyDemoFormInput());
    setSlugManuallyEdited(false);
    setFormError(null);
    setConfirmAction(null);
    setSelectedAudit([]);
    setRecentEvents([]);
  };

  const filteredDemos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return demos.filter((d) => {
      if (statusFilter !== 'all' && d.effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        d.businessName.toLowerCase().includes(q) ||
        d.slug.toLowerCase().includes(q) ||
        (d.headline || '').toLowerCase().includes(q) ||
        d.provider.toLowerCase().includes(q) ||
        (d.clientId || '').toLowerCase().includes(q)
      );
    });
  }, [demos, searchQuery, statusFilter]);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://appsianai.digital';

  const cleanSlug = form.slug.trim().toLowerCase();
  const slugValidationError = cleanSlug ? validateDemoSlugClient(cleanSlug) : null;
  const slugConflict = useMemo(() => {
    if (!cleanSlug) return false;
    return demos.some((d) => d.slug === cleanSlug && d.id !== selectedId);
  }, [demos, cleanSlug, selectedId]);

  const publicUrl = cleanSlug ? `${origin}/demo/${cleanSlug}` : `${origin}/demo/...`;
  const previewUrl = cleanSlug ? `${origin}/demo/${cleanSlug}?preview=1` : '';

  const providerMeta = VOICE_DEMO_PROVIDERS[form.provider];
  const isRevoked = selectedDemo?.effectiveStatus === 'revoked';

  const validateClientForm = (): string | null => {
    if (!form.businessName.trim()) {
      return 'Business name is required.';
    }
    if (!cleanSlug) {
      return 'URL slug is required.';
    }
    const slugErr = validateDemoSlugClient(cleanSlug);
    if (slugErr) return slugErr;
    if (slugConflict) {
      return `Slug "${cleanSlug}" is already assigned to another demo.`;
    }
    if (!form.assistantId.trim()) {
      return `${providerMeta.assistantIdLabel} is required.`;
    }
    if (form.provider === 'vapi' && !form.publicApiKey.trim()) {
      return 'Vapi Public API Key is required for live browser calls.';
    }
    if (form.provider === 'retell') {
      const keepsRetellServerKey =
        selectedDemo?.provider === 'retell' && Boolean(selectedDemo?.hasSecretConfig);
      if (!form.privateApiKey.trim() && !keepsRetellServerKey && !form.publicApiKey.trim()) {
        return 'Enter a Retell Server API Key (recommended) or a Retell Public Key.';
      }
    }
    if (form.showCta) {
      if (!form.ctaText.trim()) {
        return 'CTA button text is required when the CTA button is enabled.';
      }
      try {
        const parsed = new URL(form.ctaUrl.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          return 'CTA button link must start with https:// or http://.';
        }
      } catch {
        return 'Enter a valid HTTP or HTTPS URL for the CTA button.';
      }
    }
    return null;
  };

  const handleSave = async (opts?: { publishAfterSave?: boolean }) => {
    setFormError(null);
    const errMsg = validateClientForm();
    if (errMsg) {
      setFormError(errMsg);
      return;
    }

    setSaving(true);
    try {
      const payload: DemoFormInput = {
        ...form,
        slug: cleanSlug,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : '',
      };

      let savedDemo: SanitizedAdminDemo;
      if (!selectedId) {
        savedDemo = await createAdminDemo(payload);
        if (opts?.publishAfterSave) {
          savedDemo = await publishAdminDemo(savedDemo.id);
          onToast(`Created & published "${savedDemo.businessName}".`);
        } else {
          onToast(`Saved draft demo "${savedDemo.businessName}".`);
        }
      } else {
        const res = await updateAdminDemo(selectedId, payload);
        savedDemo = res.demo;
        if (opts?.publishAfterSave) {
          savedDemo = await publishAdminDemo(savedDemo.id);
          onToast(`Saved and published "${savedDemo.businessName}".`);
        } else if (res.autoUnpublished) {
          onToast(
            'Changes saved. Published demo was automatically unpublished pending review.'
          );
        } else {
          onToast(`Updated "${savedDemo.businessName}".`);
        }
      }

      await onRefresh();
      setSelectedId(savedDemo.id);
      setForm(demoToFormInput(savedDemo));
      setSlugManuallyEdited(true);
      await loadDemoDetail(savedDemo.id, savedDemo);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save demo.');
    } finally {
      setSaving(false);
    }
  };

  const handleLifecycleAction = async (
    action: 'publish' | 'unpublish' | 'revoke' | 'delete'
  ) => {
    if (!selectedDemo) return;
    setActionBusy(action);
    setFormError(null);
    try {
      if (action === 'delete') {
        await deleteAdminDemo(selectedDemo.id);
        onToast(`Deleted "${selectedDemo.businessName}".`);
        setConfirmAction(null);
        await onRefresh();
        handleNewDemo();
        return;
      }

      let updated: SanitizedAdminDemo;
      if (action === 'publish') {
        updated = await publishAdminDemo(selectedDemo.id);
        onToast(`Published /demo/${updated.slug}`);
      } else if (action === 'unpublish') {
        updated = await unpublishAdminDemo(selectedDemo.id);
        onToast(`Unpublished "${updated.businessName}".`);
      } else {
        updated = await revokeAdminDemo(selectedDemo.id);
        setConfirmAction(null);
        onToast(`Revoked "${updated.businessName}". Link is permanently invalidated.`);
      }

      await onRefresh();
      setForm(demoToFormInput(updated));
      await loadDemoDetail(updated.id, updated);
    } catch (err: any) {
      setFormError(err?.message || `Failed to ${action} demo.`);
    } finally {
      setActionBusy(null);
    }
  };

  const handleCopyPublicUrl = async () => {
    if (!cleanSlug) return;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedSlug(true);
      onToast(`Copied ${publicUrl}`);
      window.setTimeout(() => setCopiedSlug(false), 2500);
    } catch {
      onToast('Could not copy link automatically.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
            AI Voice Agent Demos
          </h1>
          <p className="text-[14px] text-[#5B5F68] mt-0.5">
            Build standalone, personalised live voice assistant demo pages for any prospect—no
            client record required.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={loading || eventsLoading}
            className="h-[40px] px-3.5 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading || eventsLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={handleNewDemo}
            className="h-[40px] px-4 rounded-[11px] bg-[#0A0A0A] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
          >
            <Plus size={15} className="text-[#6EEDC2]" />
            <span>New Demo</span>
          </button>
        </div>
      </div>

      {/* Main 2-Panel Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT PANEL: All demos */}
        <aside className="lg:col-span-4 bg-white rounded-[22px] border border-black/[0.06] overflow-hidden">
          <div className="p-4 border-b border-black/[0.06] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#111827]">
                All demos{' '}
                <span className="text-[#6B7280] font-normal tabular-nums">
                  ({demos.length})
                </span>
              </h2>
              <button
                type="button"
                onClick={handleNewDemo}
                className="text-[12.5px] font-medium text-[#3555F0] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} />
                <span>New Demo</span>
              </button>
            </div>

            <div className="relative">
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search business or slug…"
                className="w-full h-[36px] pl-8.5 pr-3 rounded-[10px] bg-[#F5F6F8] text-[13px] text-[#111827] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(['all', 'published', 'draft', 'unpublished', 'revoked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-[26px] px-2.5 rounded-[7px] text-[11.5px] font-medium capitalize cursor-pointer transition-colors ${
                    statusFilter === st
                      ? 'bg-[#0A0A0A] text-white'
                      : 'bg-[#F5F6F8] text-[#5B5F68] hover:text-[#111827]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[640px] overflow-y-auto divide-y divide-black/[0.05]">
            {loading && demos.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-[#5B5F68]">
                Loading demos…
              </div>
            ) : filteredDemos.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-[13.5px] font-medium text-[#111827]">
                  {demos.length === 0 ? 'No demos created yet' : 'No matching demos'}
                </p>
                <p className="mt-1 text-[12.5px] text-[#6B7280]">
                  {demos.length === 0
                    ? 'Click "New Demo" to configure your first personalised AI voice demo.'
                    : 'Try adjusting your search or filter.'}
                </p>
              </div>
            ) : (
              filteredDemos.map((d) => {
                const isSelected = d.id === selectedId;
                const badgeCls = statusBadgeStyle(d.effectiveStatus);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => void handleSelectDemo(d)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer block ${
                      isSelected
                        ? 'bg-[#EEF4FF]/70 border-l-2 border-l-[#3555F0]'
                        : 'hover:bg-[#F9FAFB]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[14px] font-semibold text-[#111827] truncate">
                        {d.businessName}
                      </p>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${badgeCls}`}
                      >
                        {statusLabel(d.effectiveStatus)}
                      </span>
                    </div>

                    <p className="mt-1 text-[12px] text-[#3555F0] font-mono truncate">
                      /demo/{d.slug}
                    </p>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px] text-[#6B7280]">
                      <span className="inline-flex items-center gap-1.5 uppercase tracking-wide font-medium text-[#4B5563]">
                        <span>{d.provider}</span>
                        {notificationSettings.telegramEnabled && isDemoMuted(d) && (
                          <span title="Telegram alerts muted for this demo" className="text-[#9CA3AF]">
                            <BellOff size={11} />
                          </span>
                        )}
                      </span>
                      <span className="truncate">
                        {d.analytics.lastViewedAt
                          ? `Viewed ${formatRelativeTime(d.analytics.lastViewedAt)}`
                          : `Updated ${formatDateTime(d.updatedAt)}`}
                      </span>
                    </div>
                    {d.analytics.lastLocation && (
                      <div className="mt-1 flex items-center gap-1 text-[11px] text-[#6B7280] truncate">
                        <span>{countryCodeToFlagEmoji(d.analytics.lastCountryCode || '')}</span>
                        <span className="truncate">{d.analytics.lastLocation}</span>
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: Create or edit demo */}
        <section className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 sm:p-7 space-y-6">
            {/* Panel Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-black/[0.06]">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-[19px] font-semibold text-[#111827]">
                    {selectedDemo ? `Edit: ${selectedDemo.businessName}` : 'Create New Demo'}
                  </h2>
                  {selectedDemo && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusBadgeStyle(
                        selectedDemo.effectiveStatus
                      )}`}
                    >
                      {statusLabel(selectedDemo.effectiveStatus)}
                    </span>
                  )}
                </div>
                <p className="text-[13px] text-[#6B7280] mt-0.5">
                  {selectedDemo
                    ? `Public URL: ${origin}/demo/${selectedDemo.slug}`
                    : 'Configure business details, voice agent credentials, and CTA settings.'}
                </p>
              </div>

              {selectedDemo && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[12.5px] font-medium text-[#111827] hover:bg-gray-50 inline-flex items-center gap-1.5"
                  >
                    <Eye size={13} />
                    <span>Preview</span>
                    <ExternalLink size={11} className="text-[#6B7280]" />
                  </a>

                  <button
                    type="button"
                    onClick={() => void handleCopyPublicUrl()}
                    className="h-9 px-3 rounded-[10px] bg-[#EEF4FF] text-[#3555F0] text-[12.5px] font-medium hover:bg-[#E0EBFF] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedSlug ? <Check size={13} /> : <Copy size={13} />}
                    <span>{copiedSlug ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Editing Published Demo Notice */}
            {selectedDemo?.effectiveStatus === 'published' && (
              <div className="p-3.5 rounded-[14px] bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-[13px] text-amber-900">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <span className="font-semibold">Live published demo:</span> Saving edits
                  automatically sets this demo to <strong>Unpublished</strong> until you review
                  and republish it. Changing the slug immediately invalidates the old URL.
                </div>
              </div>
            )}

            {/* Revoked Notice */}
            {isRevoked && (
              <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 flex items-start gap-2.5 text-[13px] text-red-800">
                <Ban size={16} className="shrink-0 mt-0.5 text-red-600" />
                <div>
                  <span className="font-semibold">This demo link has been permanently revoked.</span>{' '}
                  Create a new demo if you want to generate another link for this business.
                </div>
              </div>
            )}

            {formError && (
              <div className="p-3.5 rounded-[14px] bg-red-50 border border-red-200 flex items-start gap-2.5 text-[13px] text-red-700">
                <AlertTriangle size={16} className="shrink-0 mt-0.5 text-red-600" />
                <span>{formError}</span>
              </div>
            )}

            {/* 1. Business Information */}
            <fieldset disabled={isRevoked || saving} className="space-y-4">
              <div className="text-[12px] font-semibold uppercase tracking-wider text-[#6B7280]">
                1. Business Information
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                    Business name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.businessName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        businessName: nextName,
                        slug:
                          !selectedId && !slugManuallyEdited
                            ? slugifyDemoBusinessName(nextName)
                            : prev.slug,
                      }));
                    }}
                    placeholder="e.g. All Metal Roofing"
                    className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                    URL slug <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.slug}
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setForm((prev) => ({
                        ...prev,
                        slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''),
                      }));
                    }}
                    placeholder="all-metal-roofing"
                    className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] font-mono text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                  <div className="mt-1 text-[11.5px] leading-snug">
                    {slugValidationError ? (
                      <span className="text-red-600">{slugValidationError}</span>
                    ) : slugConflict ? (
                      <span className="text-red-600">
                        Slug "{cleanSlug}" is already taken by another demo.
                      </span>
                    ) : (
                      <span className="text-[#6B7280] font-mono break-all">{publicUrl}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                    Headline <span className="text-[#6B7280] font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={form.headline}
                    onChange={(e) => setForm((prev) => ({ ...prev, headline: e.target.value }))}
                    placeholder="24/7 AI Receptionist Experience"
                    className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                    Associated client{' '}
                    <span className="text-[#6B7280] font-normal">(optional, never required)</span>
                  </label>
                  <input
                    type="text"
                    value={form.clientId}
                    onChange={(e) => setForm((prev) => ({ ...prev, clientId: e.target.value }))}
                    placeholder="Leave blank for standalone prospect demo"
                    className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                </div>
              </div>

              {/* 2. Voice-agent configuration */}
              <div className="pt-3 border-t border-black/[0.06] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    2. Voice-Agent Configuration
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#0F7A5A]">
                    <ShieldCheck size={13} />
                    <span>No private secrets exposed publicly</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                      Provider <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={form.provider}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          provider: e.target.value as VoiceDemoProviderId,
                        }))
                      }
                      className="w-full h-[42px] px-3 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                    >
                      {Object.values(VOICE_DEMO_PROVIDERS).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                      {providerMeta.assistantIdLabel} <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={form.assistantId}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, assistantId: e.target.value }))
                      }
                      placeholder={providerMeta.assistantIdPlaceholder}
                      className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] font-mono text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                    />
                    <p className="mt-1 text-[11.5px] text-[#6B7280]">
                      {providerMeta.assistantIdHelp}
                    </p>
                  </div>
                </div>

                {providerMeta.futureSupportNote && (
                  <div className="p-3 rounded-[12px] bg-[#EEF4FF] border border-[#BFDBFE] text-[12.5px] text-[#1E40AF]">
                    {providerMeta.futureSupportNote}
                  </div>
                )}

                {(providerMeta.credentialMode === 'public_key' ||
                  providerMeta.credentialMode === 'server_or_public_key') && (
                  <div>
                    <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                      {providerMeta.publicKeyLabel}{' '}
                      {providerMeta.credentialMode === 'public_key' && (
                        <span className="text-red-500">*</span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        type={showPublicKey ? 'text' : 'password'}
                        value={form.publicApiKey}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, publicApiKey: e.target.value }))
                        }
                        placeholder={providerMeta.publicKeyPlaceholder}
                        className="w-full h-[42px] pl-3.5 pr-10 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] font-mono text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPublicKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827] p-1 cursor-pointer"
                        title={showPublicKey ? 'Hide key' : 'Show key'}
                      >
                        {showPublicKey ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                    <p className="mt-1 text-[11.5px] text-[#6B7280]">
                      {providerMeta.publicKeyHelp}
                    </p>
                    {form.provider === 'vapi' &&
                      form.publicApiKey.trim() &&
                      form.assistantId.trim() &&
                      form.publicApiKey.trim() === form.assistantId.trim() && (
                        <p className="mt-1.5 text-[12px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-[9px] px-2.5 py-1.5">
                          This looks identical to your Assistant ID. Copy your Vapi{' '}
                          <strong>Public API Key</strong> from Vapi → Organization Settings → API
                          Keys so browser calls authenticate cleanly.
                        </p>
                      )}
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-medium text-[#111827] inline-flex items-center gap-1.5">
                      <Lock size={13} className="text-[#6B7280]" />
                      <span>{providerMeta.optionalPrivateKeyLabel}</span>
                    </label>
                    {selectedDemo?.hasSecretConfig && selectedDemo.provider === form.provider && (
                      <span className="text-[11px] font-medium text-[#0F7A5A]">
                        Encrypted key stored on server
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={form.privateApiKey}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, privateApiKey: e.target.value }))
                    }
                    placeholder={
                      selectedDemo?.hasSecretConfig && selectedDemo.provider === form.provider
                        ? 'Leave blank to keep existing encrypted server key'
                        : form.provider === 'retell'
                        ? 'key_... (AES-256-GCM encrypted at rest on server — never exposed publicly)'
                        : 'Optional — AES-256-GCM encrypted at rest on server'
                    }
                    className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] font-mono text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                  {form.provider === 'retell' && (
                    <p className="mt-1 text-[11.5px] text-[#6B7280]">
                      Your Retell Server API Key stays encrypted on the server and mints a
                      single-use call token when a visitor clicks Initiate Call.
                    </p>
                  )}
                </div>
              </div>

              {/* 3. Call-to-Action & Expiry */}
              <div className="pt-3 border-t border-black/[0.06] space-y-4">
                <div className="text-[12px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  3. Call-To-Action & Link Lifecycle
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.showCta}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, showCta: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-black/20 text-[#3555F0] focus:ring-[#3555F0]"
                  />
                  <span className="text-[13.5px] font-medium text-[#111827]">
                    Show the call-to-action button on the demo page
                  </span>
                </label>

                {form.showCta && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                        CTA button text
                      </label>
                      <input
                        type="text"
                        value={form.ctaText}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, ctaText: e.target.value }))
                        }
                        placeholder="Get Your AI Receptionist Like This"
                        className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                        CTA destination URL
                      </label>
                      <input
                        type="url"
                        value={form.ctaUrl}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, ctaUrl: e.target.value }))
                        }
                        placeholder={`${origin}/booking`}
                        className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                      />
                    </div>
                  </div>
                )}

                <div className="max-w-xs">
                  <label className="block text-[13px] font-medium text-[#111827] mb-1.5">
                    Expiry date & time{' '}
                    <span className="text-[#6B7280] font-normal">(optional)</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expiresAt}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, expiresAt: e.target.value }))
                    }
                    className="w-full h-[42px] px-3.5 rounded-[11px] bg-[#F5F6F8] border border-black/[0.06] text-[13.5px] text-[#111827] focus:outline-none focus:border-[#3555F0] focus:bg-white"
                  />
                </div>
              </div>
            </fieldset>

            {/* Primary Save & Publish Controls */}
            <div className="pt-4 border-t border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {!isRevoked && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleSave()}
                      disabled={saving || Boolean(actionBusy)}
                      className="h-[42px] px-5 rounded-[11px] bg-[#0A0A0A] text-white text-[13.5px] font-medium hover:opacity-90 cursor-pointer disabled:opacity-50"
                    >
                      {saving
                        ? 'Saving…'
                        : selectedDemo
                        ? 'Save Changes'
                        : 'Save Draft'}
                    </button>

                    {(!selectedDemo || selectedDemo.effectiveStatus !== 'published') && (
                      <button
                        type="button"
                        onClick={() => void handleSave({ publishAfterSave: true })}
                        disabled={saving || Boolean(actionBusy)}
                        className="h-[42px] px-5 rounded-[11px] bg-[#3555F0] text-white text-[13.5px] font-medium hover:bg-[#2744D6] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Globe size={14} />
                        <span>Save & Publish</span>
                      </button>
                    )}
                  </>
                )}

                {selectedDemo && selectedDemo.effectiveStatus === 'published' && (
                  <button
                    type="button"
                    onClick={() => void handleLifecycleAction('unpublish')}
                    disabled={saving || Boolean(actionBusy)}
                    className="h-[42px] px-4 rounded-[11px] bg-white border border-black/10 text-[#111827] text-[13.5px] font-medium hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <EyeOff size={14} />
                    <span>{actionBusy === 'unpublish' ? 'Unpublishing…' : 'Unpublish'}</span>
                  </button>
                )}
              </div>

              {selectedDemo && (
                <div className="flex flex-wrap items-center gap-2">
                  {!isRevoked && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction('revoke')}
                      disabled={saving || Boolean(actionBusy)}
                      className="h-[38px] px-3.5 rounded-[10px] bg-white border border-amber-200 text-amber-800 text-[12.5px] font-medium hover:bg-amber-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Ban size={13} />
                      <span>Revoke Link</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmAction('delete')}
                    disabled={saving || Boolean(actionBusy)}
                    className="h-[38px] px-3.5 rounded-[10px] bg-white border border-red-200 text-red-700 text-[12.5px] font-medium hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>

            {/* Inline Confirmation Prompt for Revoke or Delete */}
            {selectedDemo && confirmAction && (
              <div className="p-4 rounded-[14px] bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-[13px] text-red-800 leading-relaxed">
                  {confirmAction === 'revoke'
                    ? `Permanently revoke "${selectedDemo.businessName}"? The link /demo/${selectedDemo.slug} will stop working immediately and cannot be republished.`
                    : `Permanently delete "${selectedDemo.businessName}" and all of its analytics events?`}
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="h-8 px-3 rounded-[8px] bg-white border border-black/10 text-[12px] font-medium text-[#374151] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLifecycleAction(confirmAction)}
                    disabled={Boolean(actionBusy)}
                    className="h-8 px-3 rounded-[8px] bg-red-600 text-white text-[12px] font-medium cursor-pointer hover:bg-red-700 disabled:opacity-60"
                  >
                    {actionBusy === confirmAction
                      ? 'Working…'
                      : confirmAction === 'revoke'
                      ? 'Confirm Revoke'
                      : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Analytics Summary for Selected Demo */}
          {selectedDemo && (() => {
            const viewEvents = recentEvents.filter((ev) => ev.eventType === 'page_view');
            const displayedEvents = eventFilter === 'views' ? viewEvents : recentEvents;
            const topLocations = selectedDemo.analytics.topLocations || [];
            const demoMuted = isDemoMuted(selectedDemo);
            const tgEnabled = notificationSettings.telegramEnabled;
            return (
              <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BarChart3 size={16} className="text-[#3555F0]" />
                    <h3 className="text-[15.5px] font-semibold text-[#111827]">
                      Demo Analytics
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6B7280]">
                    <span className="inline-flex items-center gap-1 text-[#374151] font-medium">
                      <Clock size={12} className="text-[#3555F0]" />
                      <span>
                        Last viewed:{' '}
                        {selectedDemo.analytics.lastViewedAt
                          ? `${formatRelativeTime(
                              selectedDemo.analytics.lastViewedAt
                            )} (${formatDateTimeWithSeconds(
                              selectedDemo.analytics.lastViewedAt
                            )})`
                          : 'Never'}
                        {selectedDemo.analytics.lastLocation
                          ? ` · ${countryCodeToFlagEmoji(
                              selectedDemo.analytics.lastCountryCode || ''
                            )} ${selectedDemo.analytics.lastLocation}`
                          : ''}
                      </span>
                    </span>
                    <span className="hidden sm:inline text-black/15">|</span>
                    <span>Approximate location only · No visitor IPs or audio recorded</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    {
                      label: 'Page Views',
                      value: selectedDemo.analytics.pageViews,
                      icon: Eye,
                    },
                    {
                      label: 'Calls Started',
                      value: selectedDemo.analytics.callsStarted,
                      icon: PhoneIncoming,
                    },
                    {
                      label: 'Calls Completed',
                      value: selectedDemo.analytics.callsCompleted,
                      icon: PhoneCall,
                    },
                    {
                      label: 'CTA Clicks',
                      value: selectedDemo.analytics.ctaClicks,
                      icon: MousePointerClick,
                    },
                    {
                      label: 'Call Failures',
                      value: selectedDemo.analytics.callsFailed,
                      icon: AlertTriangle,
                    },
                  ].map((metric) => {
                    const Icon = metric.icon;
                    return (
                      <div
                        key={metric.label}
                        className="rounded-[14px] bg-[#F5F6F8] border border-black/[0.05] p-3.5"
                      >
                        <div className="flex items-center justify-between text-[#6B7280]">
                          <span className="text-[11.5px] font-medium">{metric.label}</span>
                          <Icon size={13} />
                        </div>
                        <div className="mt-1.5 text-[22px] font-semibold text-[#111827] tabular-nums">
                          {metric.value}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Telegram Notifications Control */}
                <div className="rounded-[14px] bg-[#F5F6F8] border border-black/[0.05] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-[9px] flex items-center justify-center shrink-0 ${
                          tgEnabled && !demoMuted
                            ? 'bg-[#E8FAF1] text-[#0F7A5A]'
                            : 'bg-white text-[#6B7280] border border-black/[0.06]'
                        }`}
                      >
                        {tgEnabled && !demoMuted ? <Bell size={15} /> : <BellOff size={15} />}
                      </div>
                      <div>
                        <p className="text-[13.5px] font-semibold text-[#111827]">
                          Telegram Notifications
                        </p>
                        <p className="text-[12px] text-[#5B5F68]">
                          Receive instant alerts in Telegram when prospects view or play live demos.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleSendTestTelegram()}
                        disabled={testTelegramBusy || telegramConfigured === false}
                        className="h-[32px] px-3 rounded-[8px] bg-white border border-black/10 text-[12px] font-medium text-[#374151] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Send size={12} />
                        <span>{testTelegramBusy ? 'Sending…' : 'Send Test'}</span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={tgEnabled}
                        aria-label="Enable Telegram demo notifications"
                        disabled={notifBusy}
                        onClick={() =>
                          void handleUpdateNotificationSettings(
                            { telegramEnabled: !tgEnabled },
                            !tgEnabled
                              ? 'Telegram demo alerts enabled.'
                              : 'Telegram demo alerts paused.'
                          )
                        }
                        className={`relative inline-flex h-[26px] w-[46px] items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                          tgEnabled ? 'bg-[#0F7A5A]' : 'bg-black/20'
                        }`}
                      >
                        <span
                          className={`inline-block h-[20px] w-[20px] transform rounded-full bg-white shadow-xs transition-transform ${
                            tgEnabled ? 'translate-x-[23px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-black/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[12.5px]">
                    <div
                      className={`flex flex-wrap items-center gap-4 ${
                        tgEnabled ? 'text-[#111827]' : 'text-[#6B7280]'
                      }`}
                    >
                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={notificationSettings.notifyOnView}
                          disabled={notifBusy}
                          onChange={(e) =>
                            void handleUpdateNotificationSettings({
                              notifyOnView: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-black/20 accent-[#3555F0] cursor-pointer"
                        />
                        <span>When demo is viewed</span>
                      </label>

                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={notificationSettings.notifyOnPlay}
                          disabled={notifBusy}
                          onChange={(e) =>
                            void handleUpdateNotificationSettings({
                              notifyOnPlay: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded border-black/20 accent-[#3555F0] cursor-pointer"
                        />
                        <span>When demo is played</span>
                      </label>
                    </div>

                    <label className="inline-flex items-center gap-2 text-[#4B5563] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={demoMuted}
                        disabled={muteBusy}
                        onChange={() => void handleToggleDemoMuted(selectedDemo)}
                        className="h-4 w-4 rounded border-black/20 accent-[#0A0A0A] cursor-pointer"
                      />
                      <span>Mute alerts for this demo</span>
                    </label>
                  </div>

                  {telegramConfigured === false && (
                    <div className="rounded-[10px] bg-amber-50 border border-amber-200 px-3 py-2 text-[12px] text-amber-900">
                      Telegram is not configured on this server yet. Add{' '}
                      <span className="font-mono font-medium">TELEGRAM_BOT_TOKEN</span> and{' '}
                      <span className="font-mono font-medium">TELEGRAM_CHAT_ID</span> to your
                      environment variables to deliver alerts.
                    </div>
                  )}
                </div>

                {/* Visitor Locations Breakdown */}
                <div className="rounded-[14px] bg-[#F9FAFB] border border-black/[0.05] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      <MapPin size={13} className="text-[#3555F0]" />
                      <span>Visitor Locations</span>
                    </div>
                    {topLocations.length > 0 && (
                      <span className="text-[11.5px] text-[#6B7280]">
                        Top {topLocations.length} by page views
                      </span>
                    )}
                  </div>

                  {topLocations.length === 0 ? (
                    <p className="text-[12.5px] text-[#6B7280]">
                      Location breakdown will appear here as new demo views are recorded.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {topLocations.map((item) => (
                        <div
                          key={`${item.countryCode}-${item.location}`}
                          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[10px] bg-white border border-black/[0.07] text-[12.5px]"
                        >
                          <span>{countryCodeToFlagEmoji(item.countryCode)}</span>
                          <span className="text-[#111827] font-medium">{item.location}</span>
                          <span className="text-[#6B7280] font-semibold tabular-nums">
                            {item.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* View & Interaction Timestamps */}
                <div className="pt-3 border-t border-black/[0.06] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      <Eye size={13} />
                      <span>View & Interaction Timestamps</span>
                      {recentEvents.length >= 120 && (
                        <span className="text-[11px] font-normal normal-case tracking-normal text-[#9CA3AF]">
                          (latest 120 events)
                        </span>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1 bg-[#F5F6F8] p-1 rounded-[9px] self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setEventFilter('views')}
                        className={`h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-medium cursor-pointer transition-colors ${
                          eventFilter === 'views'
                            ? 'bg-white text-[#111827] shadow-xs'
                            : 'text-[#5B5F68] hover:text-[#111827]'
                        }`}
                      >
                        Views ({viewEvents.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEventFilter('all')}
                        className={`h-[26px] px-2.5 rounded-[6px] text-[11.5px] font-medium cursor-pointer transition-colors ${
                          eventFilter === 'all'
                            ? 'bg-white text-[#111827] shadow-xs'
                            : 'text-[#5B5F68] hover:text-[#111827]'
                        }`}
                      >
                        All Activity ({recentEvents.length})
                      </button>
                    </div>
                  </div>

                  {eventsLoading ? (
                    <div className="py-5 text-center text-[12.5px] text-[#6B7280]">
                      Loading view timestamps…
                    </div>
                  ) : displayedEvents.length === 0 ? (
                    <div className="py-5 px-4 rounded-[12px] bg-[#F9FAFB] border border-black/[0.04] text-center text-[12.5px] text-[#6B7280]">
                      {eventFilter === 'views'
                        ? 'No page views recorded yet for this demo.'
                        : 'No visitor interactions recorded yet for this demo.'}
                    </div>
                  ) : (
                    <div className="max-h-[240px] overflow-y-auto space-y-1.5 pr-0.5">
                      {displayedEvents.map((ev) => {
                        const meta = eventDisplayMeta(ev.eventType);
                        const EventIcon = meta.Icon;
                        const device = ev.metadata?.deviceType;
                        const DeviceIcon =
                          device === 'Mobile'
                            ? Smartphone
                            : device === 'Tablet'
                            ? Tablet
                            : Monitor;
                        const evLocation =
                          ev.metadata?.location || ev.metadata?.countryName || '';
                        const evCountryCode = ev.metadata?.countryCode || '';
                        return (
                          <div
                            key={ev.id}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[12.5px] py-2 px-3 rounded-[10px] bg-[#F9FAFB] border border-black/[0.04]"
                          >
                            <div className="flex items-center flex-wrap gap-2">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] text-[11px] font-semibold border ${meta.badgeCls}`}
                              >
                                <EventIcon size={11} />
                                <span>{meta.label}</span>
                              </span>

                              {evLocation && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] text-[11px] font-medium bg-white text-[#374151] border border-black/[0.07]">
                                  <span>{countryCodeToFlagEmoji(evCountryCode)}</span>
                                  <span>{evLocation}</span>
                                </span>
                              )}

                              {device && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[7px] text-[11px] font-medium bg-white text-[#4B5563] border border-black/[0.07]">
                                  <DeviceIcon size={11} className="text-[#6B7280]" />
                                  <span>{device}</span>
                                </span>
                              )}

                              {ev.metadata?.reasonCode && (
                                <span className="text-[11px] font-mono text-red-600">
                                  {ev.metadata.reasonCode}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-[11.5px] text-[#6B7280] shrink-0 tabular-nums">
                              <span className="font-medium text-[#374151]">
                                {formatRelativeTime(ev.createdAt)}
                              </span>
                              <span className="text-black/15">·</span>
                              <span>{formatDateTimeWithSeconds(ev.createdAt)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Audit History */}
                {selectedAudit.length > 0 && (
                  <div className="pt-3 border-t border-black/[0.06]">
                    <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-[#6B7280] mb-2.5">
                      <History size={13} />
                      <span>Admin Activity History</span>
                    </div>
                    <div className="max-h-[180px] overflow-y-auto space-y-2">
                      {selectedAudit.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[12.5px] py-1.5 px-3 rounded-[10px] bg-[#F9FAFB] border border-black/[0.04]"
                        >
                          <span className="text-[#111827]">{entry.summary}</span>
                          <span className="text-[11.5px] text-[#6B7280] shrink-0">
                            {formatDateTime(entry.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Global Demo Readiness Hint & Telegram Toggle when creating new demo */}
          {!selectedDemo && (
            <div className="space-y-4">
              <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${
                      notificationSettings.telegramEnabled
                        ? 'bg-[#E8FAF1] text-[#0F7A5A]'
                        : 'bg-[#F5F6F8] text-[#6B7280]'
                    }`}
                  >
                    {notificationSettings.telegramEnabled ? (
                      <Bell size={16} />
                    ) : (
                      <BellOff size={16} />
                    )}
                  </div>
                  <div className="text-[13px] text-[#5B5F68]">
                    <p className="font-semibold text-[#111827]">Telegram Demo Alerts</p>
                    <p className="mt-0.5">
                      {notificationSettings.telegramEnabled
                        ? 'Alerts are active for all demos (select any demo to mute it individually).'
                        : 'Turn on to get notified in Telegram whenever someone views or plays a demo.'}
                    </p>
                    {telegramConfigured === false && (
                      <p className="mt-1 text-[12px] text-amber-800">
                        Configure TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in server environment
                        variables to deliver alerts.
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSendTestTelegram()}
                    disabled={testTelegramBusy || telegramConfigured === false}
                    className="h-[32px] px-3 rounded-[8px] bg-white border border-black/10 text-[12px] font-medium text-[#374151] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send size={12} />
                    <span>{testTelegramBusy ? 'Sending…' : 'Send Test'}</span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationSettings.telegramEnabled}
                    aria-label="Enable Telegram demo notifications"
                    disabled={notifBusy}
                    onClick={() =>
                      void handleUpdateNotificationSettings(
                        { telegramEnabled: !notificationSettings.telegramEnabled },
                        !notificationSettings.telegramEnabled
                          ? 'Telegram demo alerts enabled.'
                          : 'Telegram demo alerts paused.'
                      )
                    }
                    className={`relative inline-flex h-[26px] w-[46px] items-center rounded-full transition-colors cursor-pointer disabled:opacity-60 ${
                      notificationSettings.telegramEnabled ? 'bg-[#0F7A5A]' : 'bg-black/20'
                    }`}
                  >
                    <span
                      className={`inline-block h-[20px] w-[20px] transform rounded-full bg-white shadow-xs transition-transform ${
                        notificationSettings.telegramEnabled
                          ? 'translate-x-[23px]'
                          : 'translate-x-[3px]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-[22px] border border-black/[0.06] p-5 flex items-start gap-3">
                <div className="w-9 h-9 rounded-[10px] bg-[#EEF4FF] text-[#3555F0] flex items-center justify-center shrink-0">
                  <Mic size={17} />
                </div>
                <div className="text-[13px] text-[#5B5F68] leading-relaxed">
                  <p className="font-semibold text-[#111827]">
                    How browser voice demos stay safe & authentic
                  </p>
                  <p className="mt-1">
                    Public demo pages connect directly from the prospect’s browser microphone to
                    your configured AI assistant via Vapi (Public Key) or Retell AI (server-minted
                    short-lived web call token or Retell Public Key). Private server keys remain
                    encrypted on the server and are never exposed on public pages.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
