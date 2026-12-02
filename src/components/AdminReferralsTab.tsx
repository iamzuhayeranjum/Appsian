import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Gift,
  History,
  Link2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  activateAdminPilotParticipant,
  approveAdminPilotSubmission,
  confirmAdminReferralSuccess,
  resolveAdminReferralDispute,
  revokeAdminReferralReward,
  toggleAdminParticipantCode,
  updateAdminReferralStatus,
  type PilotParticipant,
  type PilotReferral,
  type ReferralStatus,
  type ReferralsDashboardData,
} from '../lib/resources';

interface AdminReferralsTabProps {
  data: ReferralsDashboardData | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00Z`) : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(/^\d{4}-\d{2}-\d{2}$/.test(iso)
      ? { timeZone: 'UTC' }
      : { hour: '2-digit', minute: '2-digit' }),
  });
}

function referralStatusBadge(status: ReferralStatus): string {
  switch (status) {
    case 'successful':
      return 'bg-[#E8FAF1] text-[#0F7A5A] border-[#A7F3D0]';
    case 'active':
      return 'bg-[#EEF4FF] text-[#1D4ED8] border-[#BFDBFE]';
    case 'onboarding':
      return 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]';
    case 'approved':
      return 'bg-[#EEF4FF] text-[#2563EB] border-[#C7D2FE]';
    case 'rejected':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

function participantStatusBadge(status: PilotParticipant['status']): string {
  switch (status) {
    case 'active':
      return 'bg-[#E8FAF1] text-[#0F7A5A] border-[#A7F3D0]';
    case 'onboarding':
      return 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]';
    case 'completed':
      return 'bg-gray-100 text-gray-700 border-gray-200';
    case 'rejected':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'approved':
    default:
      return 'bg-[#EEF4FF] text-[#1D4ED8] border-[#BFDBFE]';
  }
}

export const AdminReferralsTab: React.FC<AdminReferralsTabProps> = ({
  data,
  loading,
  onRefresh,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ReferralStatus | 'flagged'>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [subSection, setSubSection] = useState<'referrals' | 'participants' | 'ledger' | 'audit'>(
    'referrals'
  );

  // Modals state
  const [activateTarget, setActivateTarget] = useState<{
    kind: 'participant' | 'referral_active' | 'referral_confirm';
    id: string;
    title: string;
    defaultDate: string;
  } | null>(null);
  const [dateInput, setDateInput] = useState<string>(() => new Date().toISOString().slice(0, 10));

  const [rejectTarget, setRejectTarget] = useState<PilotReferral | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [revokeTarget, setRevokeTarget] = useState<PilotReferral | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const [disputeTarget, setDisputeTarget] = useState<PilotReferral | null>(null);
  const [disputeResolution, setDisputeResolution] = useState<'clear_to_pending' | 'confirm_reject'>(
    'clear_to_pending'
  );
  const [disputeNote, setDisputeNote] = useState('');

  const [detailsReferral, setDetailsReferral] = useState<PilotReferral | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(`${label} copied to clipboard.`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      onToast(text);
    }
  };

  const filteredReferrals = useMemo(() => {
    if (!data?.referrals) return [];
    return data.referrals.filter((r) => {
      if (statusFilter === 'flagged') {
        if (!r.abuseFlags || r.abuseFlags.length === 0) return false;
      } else if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          r.referralCode.toLowerCase().includes(q) ||
          r.referrerBusinessName.toLowerCase().includes(q) ||
          r.referredBusinessName.toLowerCase().includes(q) ||
          r.referredEmail.toLowerCase().includes(q) ||
          r.referredContactName.toLowerCase().includes(q) ||
          r.referredPhone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, statusFilter, searchQuery]);

  const filteredParticipants = useMemo(() => {
    if (!data?.participants) return [];
    if (!searchQuery.trim()) return data.participants;
    const q = searchQuery.trim().toLowerCase();
    return data.participants.filter(
      (p) =>
        p.businessName.toLowerCase().includes(q) ||
        p.contactName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.referralCode.toLowerCase().includes(q)
    );
  }, [data, searchQuery]);

  const handleApproveSubmission = async (submissionId: string, activateImmediately = false) => {
    setBusyKey(`approve:${submissionId}`);
    try {
      const res = await approveAdminPilotSubmission({ submissionId, activateImmediately });
      onToast(
        activateImmediately
          ? `Approved & launched ${res.participant.businessName} (Code: ${res.participant.referralCode}).`
          : `Approved ${res.participant.businessName}. Referral code: ${res.participant.referralCode}`
      );
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to approve pilot application.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleCode = async (participant: PilotParticipant) => {
    setBusyKey(`toggle:${participant.id}`);
    try {
      await toggleAdminParticipantCode({
        participantId: participant.id,
        active: !participant.referralCodeActive,
      });
      onToast(
        `Referral code ${participant.referralCode} ${
          !participant.referralCodeActive ? 'enabled' : 'paused'
        }.`
      );
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to toggle referral code.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleQuickReferralStatus = async (
    referral: PilotReferral,
    status: 'approved' | 'onboarding'
  ) => {
    setBusyKey(`status:${referral.id}:${status}`);
    try {
      await updateAdminReferralStatus({ referralId: referral.id, status });
      onToast(`Referral for ${referral.referredBusinessName} moved to ${status}.`);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update referral status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitDateAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activateTarget) return;
    const cleanDate = dateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      onToast('Please enter a valid YYYY-MM-DD date.');
      return;
    }

    setBusyKey(`modal:${activateTarget.id}`);
    try {
      if (activateTarget.kind === 'participant') {
        await activateAdminPilotParticipant({
          participantId: activateTarget.id,
          startDate: cleanDate,
        });
        onToast(`${activateTarget.title} marked live starting ${cleanDate}.`);
      } else if (activateTarget.kind === 'referral_active') {
        await updateAdminReferralStatus({
          referralId: activateTarget.id,
          status: 'active',
          startDate: cleanDate,
        });
        onToast(`${activateTarget.title} pilot marked active from ${cleanDate}.`);
      } else if (activateTarget.kind === 'referral_confirm') {
        const res = await confirmAdminReferralSuccess({
          referralId: activateTarget.id,
          startDateIfNotLive: cleanDate,
        });
        onToast(
          res.alreadyProcessed
            ? `Referral already credited for ${res.referrer.businessName}.`
            : `Confirmed! +1 month (+30 days) credited to ${res.referrer.businessName}.`
        );
      }
      setActivateTarget(null);
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyKey(`reject:${rejectTarget.id}`);
    try {
      await updateAdminReferralStatus({
        referralId: rejectTarget.id,
        status: 'rejected',
        rejectionReason: rejectReason.trim() || 'Rejected by admin',
      });
      onToast(`Marked ${rejectTarget.referredBusinessName} as rejected.`);
      setRejectTarget(null);
      setRejectReason('');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to reject referral.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    if (revokeReason.trim().length < 3) {
      onToast('Please enter a clear revocation reason (min 3 characters).');
      return;
    }
    setBusyKey(`revoke:${revokeTarget.id}`);
    try {
      const res = await revokeAdminReferralReward({
        referralId: revokeTarget.id,
        reason: revokeReason.trim(),
      });
      onToast(
        `Revoked -1 month (-30 days) from ${res.referrer.businessName}. End date updated.`
      );
      setRevokeTarget(null);
      setRevokeReason('');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to revoke reward.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget) return;
    if (disputeNote.trim().length < 3) {
      onToast('Please enter a resolution note (min 3 characters).');
      return;
    }
    setBusyKey(`dispute:${disputeTarget.id}`);
    try {
      await resolveAdminReferralDispute({
        referralId: disputeTarget.id,
        resolution: disputeResolution,
        note: disputeNote.trim(),
      });
      onToast(`Dispute resolved for ${disputeTarget.referredBusinessName}.`);
      setDisputeTarget(null);
      setDisputeNote('');
      await onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to resolve dispute.');
    } finally {
      setBusyKey(null);
    }
  };

  const overview = data?.overview;

  return (
    <div className="space-y-6 text-left">
      {/* Date Activation / Confirmation Modal */}
      {activateTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitDateAction}
            className="w-full max-w-[440px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-[#111827]">
                  {activateTarget.kind === 'referral_confirm'
                    ? 'Confirm Successful Referral'
                    : 'Set Pilot Live Date'}
                </h2>
                <p className="text-[13px] text-[#5B5F68] mt-1">{activateTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setActivateTarget(null)}
                className="p-1 rounded-lg text-[#6B7280] hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {activateTarget.kind === 'referral_confirm' && (
              <div className="p-3 rounded-[12px] bg-[#E8FAF1] border border-[#A7F3D0] text-[12.5px] text-[#065F46]">
                Confirming will mark this referral as <strong>successful</strong>, generate the
                referred business&apos;s own referral link &amp; 1-month pilot (if not already
                created), and credit <strong>+1 month (+30 days)</strong> to the referrer.
              </div>
            )}

            <div>
              <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                {activateTarget.kind === 'referral_confirm'
                  ? 'Referred Pilot Go-Live Start Date (UTC, if not already live)'
                  : 'Go-Live Start Date (UTC)'}
              </label>
              <input
                type="date"
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="w-full h-[40px] px-3 rounded-[10px] border border-black/15 text-[13.5px]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActivateTarget(null)}
                className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="h-[40px] px-4 rounded-[11px] bg-[#0F7A5A] text-white text-[13px] font-semibold cursor-pointer hover:opacity-95 disabled:opacity-60"
              >
                {busyKey
                  ? 'Processing…'
                  : activateTarget.kind === 'referral_confirm'
                  ? 'Confirm & Credit +1 Month'
                  : 'Save Live Start Date'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Referral Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReject}
            className="w-full max-w-[440px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl space-y-4"
          >
            <h2 className="text-[18px] font-semibold text-[#111827]">
              Reject referral for {rejectTarget.referredBusinessName}?
            </h2>
            <div>
              <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                Rejection Reason
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Outside UK trade criteria, unresponsive, or invalid duplicate"
                className="w-full p-3 rounded-[10px] border border-black/15 text-[13px]"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="h-[40px] px-4 rounded-[11px] bg-red-600 text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                Reject Referral
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Revoke Reward Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitRevoke}
            className="w-full max-w-[460px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl space-y-4"
          >
            <h2 className="text-[18px] font-semibold text-[#111827]">
              Revoke +1 Month Reward?
            </h2>
            <p className="text-[13px] text-[#5B5F68] leading-relaxed">
              This will deduct <strong>1 month (30 days)</strong> from{' '}
              <strong>{revokeTarget.referrerBusinessName}</strong>&apos;s pilot end date and log a
              negative adjustment transaction for referred business{' '}
              <strong>{revokeTarget.referredBusinessName}</strong>.
            </p>
            <div>
              <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                Mandatory Audit Reason *
              </label>
              <textarea
                rows={3}
                required
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Explain why this referral reward is being reversed…"
                className="w-full p-3 rounded-[10px] border border-black/15 text-[13px]"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="h-[40px] px-4 rounded-[11px] bg-red-600 text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                Revoke Reward (-30 Days)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Resolve Dispute Modal */}
      {disputeTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitDispute}
            className="w-full max-w-[460px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl space-y-4"
          >
            <h2 className="text-[18px] font-semibold text-[#111827]">
              Resolve Referral Dispute / Flags
            </h2>
            <p className="text-[13px] text-[#5B5F68]">
              Referral: <strong>{disputeTarget.referredBusinessName}</strong> (Code{' '}
              <code>{disputeTarget.referralCode}</code>). Flags:{' '}
              {disputeTarget.abuseFlags.join(', ') || 'None'}.
            </p>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-[13px] cursor-pointer">
                <input
                  type="radio"
                  name="disputeRes"
                  checked={disputeResolution === 'clear_to_pending'}
                  onChange={() => setDisputeResolution('clear_to_pending')}
                />
                <span>Clear abuse flags &amp; mark eligible for Pending review</span>
              </label>
              <label className="flex items-center gap-2 text-[13px] cursor-pointer">
                <input
                  type="radio"
                  name="disputeRes"
                  checked={disputeResolution === 'confirm_reject'}
                  onChange={() => setDisputeResolution('confirm_reject')}
                />
                <span>Confirm disqualification &amp; reject referral</span>
              </label>
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                Resolution Note *
              </label>
              <textarea
                rows={3}
                required
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
                placeholder="Document your verification outcome…"
                className="w-full p-3 rounded-[10px] border border-black/15 text-[13px]"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeTarget(null)}
                className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(busyKey)}
                className="h-[40px] px-4 rounded-[11px] bg-[#0A0A0A] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60"
              >
                Save Resolution
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Referral Details Modal */}
      {detailsReferral && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-[540px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-[#111827]">
                  Referral Attribution Details
                </h2>
                <p className="text-[12.5px] text-[#6B7280] font-mono">{detailsReferral.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsReferral(null)}
                className="p-1 rounded-lg text-[#6B7280] hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] bg-[#F8FAFC] p-4 rounded-[14px] border border-black/[0.05]">
              <div>
                <span className="text-[11.5px] text-[#6B7280] block">Referrer Business</span>
                <strong className="text-[#111827]">{detailsReferral.referrerBusinessName}</strong>
                <span className="block text-[12px] text-[#5B5F68]">
                  {detailsReferral.referrerEmail}
                </span>
              </div>
              <div>
                <span className="text-[11.5px] text-[#6B7280] block">Referred Business</span>
                <strong className="text-[#111827]">{detailsReferral.referredBusinessName}</strong>
                <span className="block text-[12px] text-[#5B5F68]">
                  {detailsReferral.referredContactName} · {detailsReferral.referredEmail}
                </span>
                <span className="block text-[12px] text-[#5B5F68]">
                  {detailsReferral.referredPhone} · {detailsReferral.referredTrade || 'Trade'}
                </span>
              </div>
              <div>
                <span className="text-[11.5px] text-[#6B7280] block">Applied</span>
                <span className="text-[#111827]">{formatDateTime(detailsReferral.applicationDate)}</span>
              </div>
              <div>
                <span className="text-[11.5px] text-[#6B7280] block">Referred Pilot Dates</span>
                <span className="text-[#111827]">
                  {detailsReferral.referredPilotStartDate
                    ? `${detailsReferral.referredPilotStartDate} → ${detailsReferral.referredPilotEndDate}`
                    : 'Not live yet'}
                </span>
              </div>
              <div>
                <span className="text-[11.5px] text-[#6B7280] block">Approved / Onboarding</span>
                <span className="text-[#111827]">
                  {formatDateTime(detailsReferral.approvedAt)} /{' '}
                  {formatDateTime(detailsReferral.onboardingAt)}
                </span>
              </div>
              <div>
                <span className="text-[11.5px] text-[#6B7280] block">Reward Status</span>
                <span className="text-[#111827]">
                  {detailsReferral.rewardCredited
                    ? `Credited +${detailsReferral.additionalPilotMonthsGranted} mo (+${detailsReferral.additionalPilotDaysGranted}d)`
                    : 'Not credited'}
                </span>
              </div>
            </div>

            {detailsReferral.abuseFlags.length > 0 && (
              <div className="p-3 rounded-[12px] bg-amber-50 border border-amber-200 text-[12.5px] text-amber-900">
                <strong>Abuse Flags:</strong> {detailsReferral.abuseFlags.join(', ')}
              </div>
            )}

            {detailsReferral.rejectionReason && (
              <div className="p-3 rounded-[12px] bg-red-50 border border-red-200 text-[12.5px] text-red-800">
                <strong>Rejection / Revocation Note:</strong> {detailsReferral.rejectionReason}
              </div>
            )}

            {detailsReferral.adminNotes && (
              <div className="p-3 rounded-[12px] bg-[#F3F4F6] text-[12.5px] text-[#374151] whitespace-pre-wrap">
                <strong>Admin Notes:</strong>
                {'\n'}
                {detailsReferral.adminNotes}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
            Founding Pilot &amp; Referrals
          </h1>
          <p className="text-[14px] text-[#5B5F68] mt-0.5">
            Approve Founding Pilot businesses, issue referral links, confirm live activations, and
            manage +1 month stacking rewards.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#111827] hover:bg-gray-50 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="bg-white rounded-[22px] p-12 border border-black/[0.06] text-center text-[14px] text-[#5B5F68]">
          Loading Founding Pilot referral data…
        </div>
      ) : (
        <>
          {/* Overview KPI Cards */}
          {overview && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white rounded-[18px] p-4 sm:p-5 border border-black/[0.06]">
                <p className="text-[12px] font-medium text-[#6B7280]">Referral Applications</p>
                <p className="mt-1.5 text-[26px] font-semibold text-[#111827] tabular-nums">
                  {overview.totalReferralApplications}
                </p>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  {overview.pendingReferrals} pending · {overview.approvedReferrals} in progress
                </p>
              </div>

              <div className="bg-white rounded-[18px] p-4 sm:p-5 border border-black/[0.06]">
                <p className="text-[12px] font-medium text-[#6B7280]">Successful Referrals</p>
                <p className="mt-1.5 text-[26px] font-semibold text-[#0F7A5A] tabular-nums">
                  {overview.successfulReferrals}
                </p>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  {overview.rejectedReferrals} rejected / ineligible
                </p>
              </div>

              <div className="bg-white rounded-[18px] p-4 sm:p-5 border border-black/[0.06]">
                <p className="text-[12px] font-medium text-[#6B7280]">Reward Months Earned</p>
                <p className="mt-1.5 text-[26px] font-semibold text-[#2563EB] tabular-nums">
                  +{overview.totalRewardMonthsEarned} mo
                </p>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  +{overview.totalPilotExtensionsGrantedDays} total extension days
                </p>
              </div>

              <div className="bg-white rounded-[18px] p-4 sm:p-5 border border-black/[0.06]">
                <p className="text-[12px] font-medium text-[#6B7280]">Approved Pilot Businesses</p>
                <p className="mt-1.5 text-[26px] font-semibold text-[#111827] tabular-nums">
                  {overview.activeParticipantsCount}
                </p>
                <p className="mt-1 text-[12px] text-[#6B7280]">
                  {data?.unapprovedPilotSubmissions.length || 0} awaiting pilot approval
                </p>
              </div>
            </div>
          )}

          {/* Unapproved Founding Pilot Queue */}
          {data && data.unapprovedPilotSubmissions.length > 0 && (
            <section className="bg-white rounded-[22px] p-5 border border-[#BFDBFE] shadow-[0_6px_24px_-12px_rgba(37,99,235,0.18)] space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-[#2563EB]" />
                  <h2 className="text-[16px] font-semibold text-[#111827]">
                    Pending Founding Pilot Applications ({data.unapprovedPilotSubmissions.length})
                  </h2>
                </div>
                <span className="text-[12px] text-[#5B5F68]">
                  Approving generates a personal referral code &amp; client portal link
                </span>
              </div>

              <div className="divide-y divide-black/[0.06]">
                {data.unapprovedPilotSubmissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-[14.5px] text-[#111827]">
                          {sub.company || sub.name || sub.email}
                        </strong>
                        <span className="text-[12.5px] text-[#5B5F68]">
                          {sub.name} · {sub.email} · {sub.phone}
                        </span>
                        {sub.trade && (
                          <span className="px-2 py-0.5 rounded-full bg-[#EEF4FF] text-[#1D4ED8] text-[11px] font-medium">
                            {sub.trade}
                          </span>
                        )}
                        {sub.referralCodeUsed && (
                          <span className="px-2 py-0.5 rounded-full bg-[#E8FAF1] text-[#0F7A5A] border border-[#A7F3D0] text-[11px] font-semibold">
                            Referred via {sub.referralCodeUsed}
                            {sub.referredByBusiness ? ` (${sub.referredByBusiness})` : ''}
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#6B7280]">
                        Applied {formatDateTime(sub.createdAt)}
                        {sub.referralAttributionNote ? ` · ${sub.referralAttributionNote}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleApproveSubmission(sub.id, false)}
                        className="h-9 px-3.5 rounded-[10px] bg-[#0A0A0A] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-60"
                      >
                        <UserCheck size={14} className="text-[#6EEDC2]" />
                        <span>Approve &amp; Issue Referral Link</span>
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleApproveSubmission(sub.id, true)}
                        className="h-9 px-3.5 rounded-[10px] bg-[#E8FAF1] border border-[#A7F3D0] text-[#0F7A5A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#d1fae5] disabled:opacity-60"
                      >
                        <PlayCircle size={14} />
                        <span>Approve &amp; Set Live</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Sub-section Switcher + Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3 rounded-[18px] border border-black/[0.06]">
            <div className="flex flex-wrap items-center gap-1 bg-[#F5F6F8] p-1 rounded-[10px]">
              {(
                [
                  { id: 'referrals', label: `Referrals (${data?.referrals.length || 0})` },
                  {
                    id: 'participants',
                    label: `Pilot Participants (${data?.participants.length || 0})`,
                  },
                  {
                    id: 'ledger',
                    label: `Reward Ledger (${data?.rewardTransactions.length || 0})`,
                  },
                  { id: 'audit', label: `Audit Log (${data?.auditLog.length || 0})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubSection(tab.id)}
                  className={`h-[32px] px-3 rounded-[8px] text-[12.5px] font-medium cursor-pointer transition-colors ${
                    subSection === tab.id
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#5B5F68] hover:text-[#111827]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 max-w-sm">
              <Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search business, email, phone, or code…"
                className="w-full h-[36px] pl-9 pr-3.5 rounded-[10px] bg-[#F5F6F8] text-[13px] text-[#111827] focus:outline-none"
              />
            </div>
          </div>

          {/* 1. REFERRALS LIST */}
          {subSection === 'referrals' && (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    'all',
                    'pending',
                    'approved',
                    'onboarding',
                    'active',
                    'successful',
                    'rejected',
                    'flagged',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`h-8 px-3 rounded-full text-[12px] font-medium capitalize cursor-pointer border transition-colors ${
                      statusFilter === st
                        ? 'bg-[#0A0A0A] text-white border-[#0A0A0A]'
                        : 'bg-white text-[#4B5563] border-black/[0.08] hover:bg-gray-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {filteredReferrals.length === 0 ? (
                <div className="bg-white rounded-[22px] p-10 border border-black/[0.06] text-center text-[13.5px] text-[#5B5F68]">
                  No referrals match the selected filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredReferrals.map((ref) => {
                    const hasHardBlocker =
                      ref.abuseFlags.includes('self_referral') ||
                      ref.abuseFlags.includes('duplicate_referral');
                    return (
                      <div
                        key={ref.id}
                        className="bg-white rounded-[20px] p-5 border border-black/[0.06] space-y-3"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold capitalize ${referralStatusBadge(
                                  ref.status
                                )}`}
                              >
                                {ref.status}
                              </span>
                              <span className="px-2 py-0.5 rounded-[7px] bg-[#EEF4FF] text-[#1D4ED8] font-mono text-[11.5px] font-bold">
                                {ref.referralCode}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] text-[11px] font-medium">
                                {ref.pilotEligibility === 'eligible_1_month'
                                  ? 'Eligible: 1-mo Pilot'
                                  : ref.pilotEligibility === 'pending_review'
                                  ? 'Needs Review'
                                  : 'Ineligible'}
                              </span>
                              {ref.rewardCredited && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#E8FAF1] text-[#0F7A5A] text-[11px] font-semibold">
                                  Reward Credited (+1 mo / +30d)
                                </span>
                              )}
                              {ref.abuseFlags.map((flag) => (
                                <span
                                  key={flag}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
                                >
                                  <AlertTriangle size={11} />
                                  {flag}
                                </span>
                              ))}
                            </div>

                            <div className="text-[14.5px] text-[#111827] flex flex-wrap items-center gap-1.5">
                              <span className="text-[#5B5F68] font-normal">Referrer:</span>
                              <strong>{ref.referrerBusinessName}</strong>
                              <span className="text-[#9CA3AF]">→</span>
                              <span className="text-[#5B5F68] font-normal">Referred:</span>
                              <strong>{ref.referredBusinessName}</strong>
                            </div>

                            <div className="text-[12.5px] text-[#5B5F68] flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span>
                                Contact: {ref.referredContactName || '—'} ({ref.referredEmail})
                              </span>
                              <span>Phone: {ref.referredPhone || '—'}</span>
                              <span>Applied: {formatDateTime(ref.applicationDate)}</span>
                              {ref.referredPilotStartDate && (
                                <span>
                                  Pilot: {ref.referredPilotStartDate} → {ref.referredPilotEndDate}
                                </span>
                              )}
                              {ref.successfulReferralDate && (
                                <span className="text-[#0F7A5A] font-medium">
                                  Confirmed: {formatDateTime(ref.successfulReferralDate)}
                                </span>
                              )}
                            </div>

                            {ref.rejectionReason && (
                              <p className="text-[12px] text-red-700">
                                Reason: {ref.rejectionReason}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setDetailsReferral(ref)}
                              className="h-8 px-3 rounded-[9px] bg-white border border-black/10 text-[12px] font-medium text-[#374151] hover:bg-gray-50 cursor-pointer"
                            >
                              Details
                            </button>

                            {ref.status === 'pending' && (
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => handleQuickReferralStatus(ref, 'approved')}
                                className="h-8 px-3 rounded-[9px] bg-[#EEF4FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#E0ECFF] cursor-pointer"
                              >
                                Approve
                              </button>
                            )}

                            {(ref.status === 'pending' || ref.status === 'approved') && (
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => handleQuickReferralStatus(ref, 'onboarding')}
                                className="h-8 px-3 rounded-[9px] bg-[#F0F9FF] text-[#0369A1] text-[12px] font-semibold hover:bg-[#E0F2FE] cursor-pointer"
                              >
                                Onboarding
                              </button>
                            )}

                            {['pending', 'approved', 'onboarding'].includes(ref.status) && (
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => {
                                  const today = new Date().toISOString().slice(0, 10);
                                  setDateInput(today);
                                  setActivateTarget({
                                    kind: 'referral_active',
                                    id: ref.id,
                                    title: `Referred Business: ${ref.referredBusinessName}`,
                                    defaultDate: today,
                                  });
                                }}
                                className="h-8 px-3 rounded-[9px] bg-white border border-[#BFDBFE] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#F4F8FF] cursor-pointer"
                              >
                                Mark Live
                              </button>
                            )}

                            {ref.status !== 'successful' &&
                              ref.status !== 'rejected' &&
                              !hasHardBlocker && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() => {
                                    const start =
                                      ref.referredPilotStartDate ||
                                      new Date().toISOString().slice(0, 10);
                                    setDateInput(start);
                                    setActivateTarget({
                                      kind: 'referral_confirm',
                                      id: ref.id,
                                      title: `${ref.referrerBusinessName} ← ${ref.referredBusinessName}`,
                                      defaultDate: start,
                                    });
                                  }}
                                  className="h-8 px-3 rounded-[9px] bg-[#0F7A5A] text-white text-[12px] font-semibold hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 size={13} />
                                  <span>Confirm Successful (+1 Mo)</span>
                                </button>
                              )}

                            {(ref.abuseFlags.length > 0 || ref.status === 'rejected') &&
                              !ref.rewardCredited && (
                                <button
                                  type="button"
                                  disabled={Boolean(busyKey)}
                                  onClick={() => {
                                    setDisputeTarget(ref);
                                    setDisputeResolution('clear_to_pending');
                                    setDisputeNote('');
                                  }}
                                  className="h-8 px-3 rounded-[9px] bg-amber-50 border border-amber-200 text-amber-800 text-[12px] font-semibold hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <ShieldAlert size={13} />
                                  <span>Resolve Dispute</span>
                                </button>
                              )}

                            {ref.status !== 'successful' && ref.status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => {
                                  setRejectTarget(ref);
                                  setRejectReason('');
                                }}
                                className="h-8 px-3 rounded-[9px] bg-white border border-red-200 text-red-600 text-[12px] font-medium hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={13} />
                                <span>Reject</span>
                              </button>
                            )}

                            {ref.status === 'successful' && ref.rewardCredited && (
                              <button
                                type="button"
                                disabled={Boolean(busyKey)}
                                onClick={() => {
                                  setRevokeTarget(ref);
                                  setRevokeReason('');
                                }}
                                className="h-8 px-3 rounded-[9px] bg-white border border-red-200 text-red-600 text-[12px] font-medium hover:bg-red-50 cursor-pointer"
                              >
                                Revoke Reward
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2. PILOT PARTICIPANTS */}
          {subSection === 'participants' && (
            <div className="space-y-3">
              {filteredParticipants.length === 0 ? (
                <div className="bg-white rounded-[22px] p-10 border border-black/[0.06] text-center text-[13.5px] text-[#5B5F68]">
                  No approved Founding Pilot participants yet. Approve an application above to issue
                  a personal referral link.
                </div>
              ) : (
                filteredParticipants.map((p) => {
                  const refUrl = `${origin}/founding-pilot?ref=${encodeURIComponent(p.referralCode)}`;
                  const portalUrl = `${origin}/founding-pilot/portal?token=${encodeURIComponent(
                    p.portalToken
                  )}`;
                  const totalDays = (p.basePilotDays || 30) + (p.earnedExtensionDays || 0);
                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-[20px] p-5 border border-black/[0.06] space-y-3"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold capitalize ${participantStatusBadge(
                                p.status
                              )}`}
                            >
                              {p.status}
                            </span>
                            <strong className="text-[16px] text-[#111827]">{p.businessName}</strong>
                            <span className="px-2.5 py-0.5 rounded-[7px] bg-[#EEF4FF] text-[#1D4ED8] font-mono text-[12px] font-bold">
                              {p.referralCode}
                            </span>
                            {!p.referralCodeActive && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                                Code Paused
                              </span>
                            )}
                            {p.isReferredParticipant && p.referredByCode && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E8FAF1] text-[#0F7A5A] text-[11px] font-semibold">
                                <Gift size={11} />
                                Referred ({p.referredByCode})
                              </span>
                            )}
                          </div>

                          <div className="text-[12.5px] text-[#5B5F68] flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>
                              {p.contactName} · {p.email} · {p.phone}
                            </span>
                            {p.trade && <span>Trade: {p.trade}</span>}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] pt-1">
                            <span>
                              <strong className="text-[#111827]">Successful referrals:</strong>{' '}
                              {p.successfulReferralsCount}
                            </span>
                            <span>
                              <strong className="text-[#0F7A5A]">Earned:</strong> +
                              {p.earnedExtensionMonths} mo (+{p.earnedExtensionDays}d)
                            </span>
                            <span>
                              <strong className="text-[#111827]">Duration:</strong> {totalDays} days
                            </span>
                            <span>
                              <strong className="text-[#111827]">Pilot window:</strong>{' '}
                              {p.pilotStartDate
                                ? `${formatDateTime(p.pilotStartDate)} → ${formatDateTime(
                                    p.pilotEndDate
                                  )}`
                                : 'Starts at go-live'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => copyText(`ref:${p.id}`, refUrl, 'Referral link')}
                            className="h-9 px-3 rounded-[10px] bg-[#EEF4FF] text-[#1D4ED8] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#E0ECFF]"
                          >
                            {copiedKey === `ref:${p.id}` ? (
                              <Check size={13} />
                            ) : (
                              <Link2 size={13} />
                            )}
                            <span>Copy Referral Link</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => copyText(`portal:${p.id}`, portalUrl, 'Client portal link')}
                            className="h-9 px-3 rounded-[10px] bg-[#F8FAFC] border border-black/10 text-[#111827] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-gray-100"
                          >
                            {copiedKey === `portal:${p.id}` ? (
                              <Check size={13} />
                            ) : (
                              <Copy size={13} />
                            )}
                            <span>Copy Portal Link</span>
                          </button>

                          <a
                            href={portalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-9 h-9 rounded-[10px] bg-white border border-black/10 text-[#4B5563] hover:text-[#111827] inline-flex items-center justify-center"
                            title="Open client portal"
                          >
                            <ExternalLink size={14} />
                          </a>

                          {!p.pilotStartDate && (
                            <button
                              type="button"
                              onClick={() => {
                                const today = new Date().toISOString().slice(0, 10);
                                setDateInput(today);
                                setActivateTarget({
                                  kind: 'participant',
                                  id: p.id,
                                  title: p.businessName,
                                  defaultDate: today,
                                });
                              }}
                              className="h-9 px-3 rounded-[10px] bg-[#0F7A5A] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <PlayCircle size={13} />
                              <span>Mark Live</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleToggleCode(p)}
                            className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[#374151] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-gray-50"
                          >
                            {p.referralCodeActive ? (
                              <>
                                <PauseCircle size={13} />
                                <span>Pause Code</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle size={13} className="text-[#0F7A5A]" />
                                <span>Enable Code</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* 3. REWARD TRANSACTIONS LEDGER */}
          {subSection === 'ledger' && (
            <div className="bg-white rounded-[22px] border border-black/[0.06] overflow-hidden">
              {!data || data.rewardTransactions.length === 0 ? (
                <div className="p-10 text-center text-[13.5px] text-[#5B5F68]">
                  No referral reward transactions logged yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-black/[0.06] text-[11.5px] uppercase tracking-[0.06em] text-[#6B7280]">
                        <th className="py-3.5 px-5">Date</th>
                        <th className="py-3.5 px-5">Referrer</th>
                        <th className="py-3.5 px-5">Referred</th>
                        <th className="py-3.5 px-5">Delta</th>
                        <th className="py-3.5 px-5">Pilot End Window</th>
                        <th className="py-3.5 px-5">Reason &amp; Actor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.06] text-[13px]">
                      {data.rewardTransactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-3.5 px-5 text-[#5B5F68] whitespace-nowrap">
                            {formatDateTime(tx.createdAt)}
                          </td>
                          <td className="py-3.5 px-5 font-medium text-[#111827]">
                            {tx.referrerBusinessName}
                          </td>
                          <td className="py-3.5 px-5 text-[#374151]">{tx.referredBusinessName}</td>
                          <td className="py-3.5 px-5">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                                tx.type === 'credit'
                                  ? 'bg-[#E8FAF1] text-[#0F7A5A]'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              <Award size={11} />
                              {tx.monthsDelta > 0 ? `+${tx.monthsDelta}` : tx.monthsDelta} mo (
                              {tx.daysDelta > 0 ? `+${tx.daysDelta}` : tx.daysDelta}d)
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-[#374151] whitespace-nowrap font-mono text-[12px]">
                            {tx.previousEndDate || 'pending'} → {tx.newEndDate || 'pending'}
                          </td>
                          <td className="py-3.5 px-5 text-[#5B5F68]">
                            <div>{tx.reason}</div>
                            <div className="text-[11.5px] text-[#9CA3AF]">By {tx.performedBy}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 4. AUDIT LOG */}
          {subSection === 'audit' && (
            <div className="bg-white rounded-[22px] border border-black/[0.06] divide-y divide-black/[0.06]">
              {!data || data.auditLog.length === 0 ? (
                <div className="p-10 text-center text-[13.5px] text-[#5B5F68]">
                  No referral audit events recorded yet.
                </div>
              ) : (
                data.auditLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="flex items-start gap-2.5">
                      <History size={15} className="text-[#2563EB] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-[#111827]">{entry.summary}</p>
                        <p className="text-[12px] text-[#6B7280]">
                          <code>{entry.action}</code> · Actor: {entry.actorEmail}
                        </p>
                      </div>
                    </div>
                    <span className="text-[12px] text-[#6B7280] whitespace-nowrap shrink-0 flex items-center gap-1">
                      <Clock size={12} />
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
