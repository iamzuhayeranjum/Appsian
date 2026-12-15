import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Copy,
  Check,
  Globe,
  EyeOff,
  Upload,
  FileText,
  ExternalLink,
  AlertTriangle,
  LogOut,
  ArrowLeft,
  Bell,
  Share2,
  Download,
  BarChart3,
  Inbox,
  FolderOpen,
  ShieldCheck,
  X,
  Gift,
  UserCheck,
  Mic,
  Calculator,
} from 'lucide-react';
import {
  auth,
  checkIsAdminUser,
  signInWithGoogle,
  signOutAdmin,
  testConnection,
  ADMIN_EMAIL,
  FIREBASE_PROJECT_ID,
} from '../lib/firebase';
import {
  ALLOWED_FILE_EXTENSIONS,
  approveAdminPilotSubmission,
  createEmptyResourceInput,
  createResource,
  deleteAdminSubmission,
  deletePrivateFile,
  deleteResource,
  downloadAdminCsv,
  duplicateResource,
  generateTestSignedDownloadUrl,
  getAdminAnalytics,
  getAdminReferralsDashboard,
  isSlugAvailable,
  isValidHttpOrRelativeUrl,
  listAdminResources,
  listAdminSubmissions,
  markAdminSubmissionsSeen,
  slugifyTitle,
  togglePublishResource,
  updateResource,
  uploadPrivateFile,
  validateSlug,
  type AdminAnalyticsData,
  type AdminSubmission,
  type DeliveryType,
  type ReferralsDashboardData,
  type Resource,
  type ResourceFileItem,
  type ResourceInput,
} from '../lib/resources';
import { AppsianIcon } from './AppsianLogo';
import { AdminReferralsTab } from './AdminReferralsTab';
import { AdminDemosTab } from './AdminDemosTab';
import { AdminRevenueCalculatorTab } from './AdminRevenueCalculatorTab';
import {
  listAdminDemos,
  type SanitizedAdminDemo,
  type VoiceDemoAuditRecord,
} from '../lib/voiceDemos';
import { navigate } from '../lib/navigate';

type AdminTab =
  | 'resources'
  | 'demos'
  | 'calculator'
  | 'submissions'
  | 'referrals'
  | 'analytics';
type StatusFilter = 'all' | 'published' | 'draft';

function formatShortDate(iso?: string): string {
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

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminPage: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('resources');
  const [resources, setResources] = useState<Resource[]>([]);
  const [loadingResources, setLoadingResources] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [editingResource, setEditingResource] = useState<Resource | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [form, setForm] = useState<ResourceInput>(createEmptyResourceInput());
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [testingDownloadId, setTestingDownloadId] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<Resource | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Phase 3: Submissions & Analytics state
  const [submissions, setSubmissions] = useState<AdminSubmission[]>([]);
  const [unseenCount, setUnseenCount] = useState(0);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [submissionsResourceFilter, setSubmissionsResourceFilter] = useState('all');
  const [submissionsSearch, setSubmissionsSearch] = useState('');
  const [deleteLeadTarget, setDeleteLeadTarget] = useState<AdminSubmission | null>(null);
  const [deletingLead, setDeletingLead] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const [referralsData, setReferralsData] = useState<ReferralsDashboardData | null>(null);
  const [loadingReferrals, setLoadingReferrals] = useState(false);
  const [approvingSubId, setApprovingSubId] = useState<string | null>(null);

  const [demos, setDemos] = useState<SanitizedAdminDemo[]>([]);
  const [demoAuditLog, setDemoAuditLog] = useState<VoiceDemoAuditRecord[]>([]);
  const [loadingDemos, setLoadingDemos] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        const ok = await checkIsAdminUser(nextUser);
        setIsAdmin(ok);
      } else {
        setIsAdmin(false);
      }
      setAuthChecked(true);
    });
    return () => unsub();
  }, []);

  const refreshResources = async () => {
    setLoadingResources(true);
    setLoadError(null);
    try {
      const list = await listAdminResources();
      setResources(list);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to load resources.');
    } finally {
      setLoadingResources(false);
    }
  };

  const refreshSubmissions = async () => {
    setLoadingSubmissions(true);
    try {
      const data = await listAdminSubmissions();
      setSubmissions(data.submissions);
      setUnseenCount(data.unseenCount);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load submissions.');
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const refreshAnalytics = async () => {
    setLoadingAnalytics(true);
    try {
      const data = await getAdminAnalytics();
      setAnalytics(data);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load analytics.');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const refreshReferrals = async () => {
    setLoadingReferrals(true);
    try {
      const data = await getAdminReferralsDashboard();
      setReferralsData(data);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load referrals.');
    } finally {
      setLoadingReferrals(false);
    }
  };

  const refreshDemos = async () => {
    setLoadingDemos(true);
    try {
      const data = await listAdminDemos();
      setDemos(data.demos);
      setDemoAuditLog(data.auditLog);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load demos.');
    } finally {
      setLoadingDemos(false);
    }
  };

  useEffect(() => {
    if (authChecked && isAdmin) {
      refreshResources();
      refreshSubmissions();
      refreshReferrals();
      refreshDemos();
    }
  }, [authChecked, isAdmin]);

  useEffect(() => {
    if (!authChecked || !isAdmin) return;
    if (activeTab === 'submissions') {
      refreshSubmissions();
      refreshReferrals();
    } else if (activeTab === 'demos') {
      refreshDemos();
    } else if (activeTab === 'referrals') {
      refreshReferrals();
    } else if (activeTab === 'analytics') {
      refreshAnalytics();
    }
  }, [activeTab, authChecked, isAdmin]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      const code = err?.code || '';
      const msg = err?.message || '';
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Domain "${host}" is not in Firebase Auth's Authorized domains list for project "${FIREBASE_PROJECT_ID}". Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains.`
        );
      } else {
        setAuthError(msg || 'Sign-in cancelled or failed.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleOpenCreate = () => {
    setEditingResource(null);
    setForm(createEmptyResourceInput());
    setSlugManuallyEdited(false);
    setFormError(null);
    setUploadError(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (res: Resource) => {
    setEditingResource(res);
    setForm({
      slug: res.slug,
      title: res.title,
      shortDescription: res.shortDescription,
      body: res.body,
      category: res.category,
      thumbnailUrl: res.thumbnailUrl,
      status: res.status,
      deliveryType: res.deliveryType,
      storageFileId: res.storageFileId,
      storageFileName: res.storageFileName,
      storageFileSize: res.storageFileSize,
      storageMimeType: res.storageMimeType,
      files: res.files || [],
      externalUrl: res.externalUrl,
      ogTitle: res.ogTitle,
      ogDescription: res.ogDescription,
      ogImage: res.ogImage,
      noindex: res.noindex,
      ctaButtonText: res.ctaButtonText || 'Get Free Resource',
      successTitle: res.successTitle || '',
      successMessage: res.successMessage || '',
      downloadButtonText: res.downloadButtonText || '',
      requireName: res.requireName,
      requireCompany: res.requireCompany,
      requirePhone: res.requirePhone,
      dataRetentionNote: res.dataRetentionNote,
      notifyOnSubmission: res.notifyOnSubmission,
      secondaryCtaLabel: res.secondaryCtaLabel,
      secondaryCtaUrl: res.secondaryCtaUrl,
      expiresAt: res.expiresAt,
      redirectUrl: res.redirectUrl,
    });
    setSlugManuallyEdited(true);
    setFormError(null);
    setUploadError(null);
    setIsEditorOpen(true);
  };

  const handleTitleChange = (val: string) => {
    setForm((prev) => ({
      ...prev,
      title: val,
      slug: !slugManuallyEdited ? slugifyTitle(val) : prev.slug,
    }));
  };

  const handleSlugChange = (val: string) => {
    setSlugManuallyEdited(true);
    setForm((prev) => ({
      ...prev,
      slug: val.toLowerCase().replace(/[^a-z0-9-]/g, ''),
    }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const selected = fileList[0];
    e.target.value = '';

    setUploadingFile(true);
    setUploadError(null);
    try {
      const uploaded = await uploadPrivateFile(selected);
      setForm((prev) => {
        const nextFiles: ResourceFileItem[] = [...(prev.files || [])];
        if (nextFiles.length < 10) {
          nextFiles.push(uploaded);
        }
        return {
          ...prev,
          deliveryType: 'file',
          storageFileId: prev.storageFileId || uploaded.fileId,
          storageFileName: prev.storageFileName || uploaded.fileName,
          storageFileSize: prev.storageFileSize || uploaded.fileSize,
          storageMimeType: prev.storageMimeType || uploaded.mimeType,
          files: nextFiles,
        };
      });
      showToast(`Uploaded ${uploaded.fileName} to private storage.`);
    } catch (err: any) {
      setUploadError(err?.message || 'File upload failed.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleRemoveUploadedFile = async (fileId: string) => {
    try {
      await deletePrivateFile(fileId);
    } catch {
      // Proceed updating form state even if file was already pruned
    }
    setForm((prev) => {
      const remaining = (prev.files || []).filter((f) => f.fileId !== fileId);
      const primary = remaining[0];
      return {
        ...prev,
        files: remaining,
        storageFileId: primary ? primary.fileId : '',
        storageFileName: primary ? primary.fileName : '',
        storageFileSize: primary ? primary.fileSize : 0,
        storageMimeType: primary ? primary.mimeType : '',
      };
    });
  };

  const handleTestSignedDownload = async (fileId: string) => {
    setTestingDownloadId(fileId);
    try {
      const { downloadUrl } = await generateTestSignedDownloadUrl(fileId, 10);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast('10-minute signed download URL issued.');
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to test signed download URL.');
    } finally {
      setTestingDownloadId(null);
    }
  };

  const handleSave = async (targetStatus?: 'draft' | 'published') => {
    setFormError(null);
    const nextInput: ResourceInput = {
      ...form,
      status: targetStatus || form.status,
    };

    if (!nextInput.title.trim()) {
      setFormError('Title is required.');
      return;
    }

    const slugErr = validateSlug(nextInput.slug);
    if (slugErr) {
      setFormError(slugErr);
      return;
    }

    if (!isValidHttpOrRelativeUrl(nextInput.thumbnailUrl) || nextInput.thumbnailUrl.trim().length > 4096) {
      setFormError('Thumbnail URL must be a valid http(s) URL or relative path (max 4096 characters).');
      return;
    }
    if (!isValidHttpOrRelativeUrl(nextInput.ogImage) || nextInput.ogImage.trim().length > 4096) {
      setFormError('Social preview image URL must be a valid http(s) URL or relative path (max 4096 characters).');
      return;
    }
    if (nextInput.deliveryType === 'external') {
      if (
        !nextInput.externalUrl.trim() ||
        !isValidHttpOrRelativeUrl(nextInput.externalUrl, false) ||
        nextInput.externalUrl.trim().length > 4096
      ) {
        setFormError('Please enter a valid http(s) external download URL (max 4096 characters).');
        return;
      }
    }
    if (nextInput.deliveryType === 'file' && nextInput.status === 'published') {
      if (!nextInput.storageFileId && (!nextInput.files || nextInput.files.length === 0)) {
        setFormError('Upload a private file before publishing, or switch delivery type.');
        return;
      }
    }
    if (
      nextInput.secondaryCtaUrl &&
      (!isValidHttpOrRelativeUrl(nextInput.secondaryCtaUrl) || nextInput.secondaryCtaUrl.trim().length > 4096)
    ) {
      setFormError('Secondary CTA URL must be a valid http(s) URL or relative path (max 4096 characters).');
      return;
    }
    if (
      nextInput.redirectUrl &&
      (!isValidHttpOrRelativeUrl(nextInput.redirectUrl) || nextInput.redirectUrl.trim().length > 4096)
    ) {
      setFormError('Post-submit redirect URL must be a valid http(s) URL or relative path (max 4096 characters).');
      return;
    }

    setSaving(true);
    try {
      const available = await isSlugAvailable(nextInput.slug, editingResource?.id);
      if (!available) {
        setFormError(
          `The slug "${nextInput.slug}" is already used by another resource or redirect.`
        );
        setSaving(false);
        return;
      }

      if (editingResource) {
        const slugChanged =
          editingResource.slug !== nextInput.slug.trim() &&
          (editingResource.status === 'published' || Boolean(editingResource.publishedAt));
        await updateResource(editingResource, nextInput);
        showToast(
          slugChanged
            ? 'Resource updated and redirect from old slug preserved.'
            : 'Resource updated.'
        );
      } else {
        await createResource(nextInput);
        showToast(
          nextInput.status === 'published'
            ? 'Resource published.'
            : 'Draft resource created.'
        );
      }

      setIsEditorOpen(false);
      await refreshResources();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save resource.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (res: Resource) => {
    try {
      const updated = await togglePublishResource(res);
      setResources((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      showToast(
        updated.status === 'published'
          ? `"${updated.title}" is now published.`
          : `"${updated.title}" moved to draft.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update status.');
    }
  };

  const handleDuplicate = async (res: Resource) => {
    try {
      const cloned = await duplicateResource(res);
      setResources((prev) => [cloned, ...prev]);
      showToast(`Duplicated "${res.title}" as draft.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to duplicate resource.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    setDeleting(true);
    try {
      // Remove attached private files from storage unless shared by another resource
      const targetFiles = new Set<string>();
      if (deleteConfirmTarget.storageFileId) {
        targetFiles.add(deleteConfirmTarget.storageFileId);
      }
      (deleteConfirmTarget.files || []).forEach((f) => targetFiles.add(f.fileId));

      const otherResourceFileIds = new Set<string>();
      resources
        .filter((r) => r.id !== deleteConfirmTarget.id)
        .forEach((r) => {
          if (r.storageFileId) otherResourceFileIds.add(r.storageFileId);
          (r.files || []).forEach((f) => otherResourceFileIds.add(f.fileId));
        });

      for (const fileId of targetFiles) {
        if (!otherResourceFileIds.has(fileId)) {
          await deletePrivateFile(fileId).catch(() => {});
        }
      }

      await deleteResource(deleteConfirmTarget);
      setResources((prev) => prev.filter((r) => r.id !== deleteConfirmTarget.id));
      showToast(`Deleted "${deleteConfirmTarget.title}".`);
      setDeleteConfirmTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete resource.');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyLinkedInLink = async (slug: string, id: string) => {
    const origin = window.location.origin;
    const url = `${origin}/resources/${slug}?utm_source=linkedin&utm_medium=social&utm_campaign=${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      showToast('LinkedIn tracking link copied.');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      showToast(url);
    }
  };

  const filteredResources = useMemo(() => {
    return resources.filter((res) => {
      if (statusFilter !== 'all' && res.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          res.title.toLowerCase().includes(q) ||
          res.slug.toLowerCase().includes(q) ||
          res.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [resources, statusFilter, searchQuery]);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((sub) => {
      if (submissionsResourceFilter !== 'all' && sub.resourceId !== submissionsResourceFilter) {
        return false;
      }
      if (submissionsSearch.trim()) {
        const q = submissionsSearch.toLowerCase();
        return (
          sub.email.toLowerCase().includes(q) ||
          sub.name.toLowerCase().includes(q) ||
          sub.company.toLowerCase().includes(q) ||
          sub.resourceTitle.toLowerCase().includes(q) ||
          sub.utmSource.toLowerCase().includes(q) ||
          (sub.tag || '').toLowerCase().includes(q) ||
          (sub.bookingSource || '').toLowerCase().includes(q) ||
          (sub.trade || '').toLowerCase().includes(q) ||
          (sub.referralCodeUsed || '').toLowerCase().includes(q) ||
          (sub.referredByBusiness || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [submissions, submissionsResourceFilter, submissionsSearch]);

  const approvedParticipantSubIds = useMemo(() => {
    return new Set((referralsData?.participants || []).map((p) => p.submissionId));
  }, [referralsData]);

  const referralsAttentionCount =
    (referralsData?.overview.pendingReferrals || 0) +
    (referralsData?.unapprovedPilotSubmissions.length || 0);

  const handleQuickApproveSubmission = async (subId: string) => {
    setApprovingSubId(subId);
    try {
      const res = await approveAdminPilotSubmission({ submissionId: subId });
      showToast(
        `Approved ${res.participant.businessName}. Referral code: ${res.participant.referralCode}`
      );
      await refreshReferrals();
    } catch (err: any) {
      showToast(err?.message || 'Failed to approve pilot application.');
    } finally {
      setApprovingSubId(null);
    }
  };

  const handleMarkSeen = async (ids?: string[]) => {
    try {
      const nextUnseen = await markAdminSubmissionsSeen(ids);
      setUnseenCount(nextUnseen);
      const idSet = ids && ids.length > 0 ? new Set(ids) : null;
      setSubmissions((prev) =>
        prev.map((s) => (!idSet || idSet.has(s.id) ? { ...s, seen: true } : s))
      );
      showToast(ids ? 'Lead marked as seen.' : 'All leads marked as seen.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to mark seen.');
    }
  };

  const handleConfirmDeleteLead = async () => {
    if (!deleteLeadTarget) return;
    setDeletingLead(true);
    try {
      await deleteAdminSubmission(deleteLeadTarget.id);
      setSubmissions((prev) => prev.filter((s) => s.id !== deleteLeadTarget.id));
      if (!deleteLeadTarget.seen) {
        setUnseenCount((c) => Math.max(0, c - 1));
      }
      showToast(`Lead "${deleteLeadTarget.email}" permanently deleted.`);
      setDeleteLeadTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete lead.');
    } finally {
      setDeletingLead(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      await downloadAdminCsv(submissionsResourceFilter);
      showToast('CSV exported.');
    } catch (err: any) {
      showToast(err?.message || 'Could not export CSV.');
    } finally {
      setExportingCsv(false);
    }
  };

  const effectiveOgTitle =
    form.ogTitle.trim() || form.title.trim() || 'Untitled Appsian Resource';
  const effectiveOgDesc =
    form.ogDescription.trim() ||
    form.shortDescription.trim() ||
    'Practical guide for UK trades and service businesses.';
  const effectiveOgImage = form.ogImage.trim() || form.thumbnailUrl.trim();
  const isEditingPublishedSlug =
    Boolean(editingResource) &&
    (editingResource!.status === 'published' || Boolean(editingResource!.publishedAt)) &&
    form.slug.trim() !== editingResource!.slug;

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] flex items-center justify-center font-['Inter',sans-serif]">
        <div className="text-[14px] text-[#5B5F68]">Checking session…</div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col items-center justify-center p-6 font-['Inter',sans-serif]">
        <div className="w-full max-w-[420px] bg-white rounded-[24px] p-8 border border-black/[0.06] shadow-[0_12px_36px_rgba(15,23,42,0.06)]">
          <div className="flex items-center gap-2.5 mb-6">
            <AppsianIcon size={28} />
            <span className="text-[18px] font-semibold tracking-tight text-[#111827]">
              Appsian Resources Admin
            </span>
          </div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#111827]">
            Sign in to manage resources
          </h1>
          <p className="mt-2 text-[14px] text-[#5B5F68] leading-relaxed">
            Create gated lead-magnet pages, upload private files, and review submissions.
          </p>
          {authError && (
            <div className="mt-4 p-3 rounded-[12px] bg-red-50 border border-red-200 text-[13px] text-red-700 leading-relaxed">
              <p>{authError}</p>
              {authError.includes('Authorized domains') && (
                <a
                  href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 font-medium underline hover:opacity-80"
                >
                  Open Firebase Authorized Domains
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="mt-6 w-full h-[46px] rounded-[12px] bg-[#0A0A0A] text-white text-[14px] font-medium flex items-center justify-center gap-2.5 cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60"
          >
            <ShieldCheck size={16} className="text-[#6EEDC2]" />
            <span>{signingIn ? 'Signing in…' : 'Continue with Google'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="mt-3 w-full h-[40px] rounded-[12px] text-[13px] text-[#5B5F68] hover:text-[#111827] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>Back to Appsian website</span>
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] flex flex-col items-center justify-center p-6 font-['Inter',sans-serif]">
        <div className="w-full max-w-[440px] bg-white rounded-[24px] p-8 border border-black/[0.06] shadow-sm text-center">
          <div className="w-11 h-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
            <AlertTriangle size={20} />
          </div>
          <h1 className="text-[20px] font-semibold text-[#111827]">
            Admin access required
          </h1>
          <p className="mt-2 text-[14px] text-[#5B5F68]">
            Signed in as <span className="font-medium text-[#111827]">{user.email}</span>.
            Only verified admin accounts ({ADMIN_EMAIL}) can access this workspace.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => signOutAdmin()}
              className="h-[42px] px-4 rounded-[12px] bg-[#0A0A0A] text-white text-[13px] font-medium cursor-pointer"
            >
              Sign out
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="h-[42px] px-4 rounded-[12px] bg-white border border-black/10 text-[#111827] text-[13px] font-medium cursor-pointer"
            >
              Back home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] font-['Inter',sans-serif]">
      {/* Toast banner */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#0A0A0A] text-white px-4 py-2.5 rounded-[12px] shadow-lg text-[13px] font-medium flex items-center gap-2">
          <Check size={15} className="text-[#6EEDC2]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-[420px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              Delete "{deleteConfirmTarget.title}"?
            </h2>
            <p className="mt-2 text-[13.5px] text-[#5B5F68] leading-relaxed">
              This permanently removes the resource page, any slug redirects pointing to it,
              and its private storage files if unused elsewhere.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                disabled={deleting}
                className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] cursor-pointer hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="h-[40px] px-4 rounded-[11px] bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Delete resource'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete lead confirmation modal (UK GDPR erasure) */}
      {deleteLeadTarget && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-[420px] bg-white rounded-[22px] p-6 border border-black/[0.08] shadow-xl">
            <h2 className="text-[18px] font-semibold text-[#111827]">
              Delete lead permanently?
            </h2>
            <p className="mt-2 text-[13.5px] text-[#5B5F68] leading-relaxed">
              This permanently removes <strong>{deleteLeadTarget.email}</strong> for{' '}
              <strong>{deleteLeadTarget.resourceTitle}</strong> from your stored leads (UK GDPR
              right to erasure). Aggregate analytics remain anonymous.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteLeadTarget(null)}
                disabled={deletingLead}
                className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#374151] cursor-pointer hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteLead}
                disabled={deletingLead}
                className="h-[40px] px-4 rounded-[11px] bg-red-600 text-white text-[13px] font-medium cursor-pointer hover:bg-red-700 disabled:opacity-60"
              >
                {deletingLead ? 'Deleting…' : 'Delete lead'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-black/[0.06]">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 h-[64px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-2 cursor-pointer hover:opacity-80"
              title="Back to main site"
            >
              <AppsianIcon size={24} />
              <span className="text-[16px] font-semibold tracking-tight text-[#111827]">
                Appsian
              </span>
            </button>
            <span className="text-black/20">/</span>
            <span className="text-[14px] font-medium text-[#5B5F68] truncate">
              Resources Admin
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-[#F3F4F6] p-1 rounded-[12px]">
            <button
              type="button"
              onClick={() => {
                setActiveTab('resources');
                setIsEditorOpen(false);
              }}
              className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'resources'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#5B5F68] hover:text-[#111827]'
              }`}
            >
              <FolderOpen size={14} />
              <span>Resources</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('demos');
                setIsEditorOpen(false);
              }}
              className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'demos'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#5B5F68] hover:text-[#111827]'
              }`}
            >
              <Mic size={14} />
              <span>Demos</span>
              {demos.length > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#3555F0] text-[10.5px] font-semibold leading-none tabular-nums">
                  {demos.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('calculator');
                setIsEditorOpen(false);
              }}
              className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'calculator'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#5B5F68] hover:text-[#111827]'
              }`}
            >
              <Calculator size={14} />
              <span>Calculator</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('submissions');
                setIsEditorOpen(false);
              }}
              className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'submissions'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#5B5F68] hover:text-[#111827]'
              }`}
            >
              <Inbox size={14} />
              <span>Submissions</span>
              {unseenCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#3555F0] text-white text-[10.5px] font-semibold leading-none">
                  {unseenCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('referrals');
                setIsEditorOpen(false);
              }}
              className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'referrals'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#5B5F68] hover:text-[#111827]'
              }`}
            >
              <Gift size={14} />
              <span>Referrals</span>
              {referralsAttentionCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#0F7A5A] text-white text-[10.5px] font-semibold leading-none">
                  {referralsAttentionCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('analytics');
                setIsEditorOpen(false);
              }}
              className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#5B5F68] hover:text-[#111827]'
              }`}
            >
              <BarChart3 size={14} />
              <span>Analytics</span>
            </button>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab('submissions');
                setIsEditorOpen(false);
              }}
              title={unseenCount > 0 ? `${unseenCount} unseen leads` : 'No unseen leads'}
              className="relative w-9 h-9 rounded-[10px] border border-black/[0.07] bg-white flex items-center justify-center text-[#5B5F68] hover:text-[#111827] cursor-pointer"
            >
              <Bell size={16} />
              {unseenCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#3555F0] text-white text-[10px] font-semibold flex items-center justify-center">
                  {unseenCount > 99 ? '99+' : unseenCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => signOutAdmin()}
              className="h-9 px-3 rounded-[10px] border border-black/[0.07] bg-white text-[13px] font-medium text-[#374151] hover:bg-gray-50 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1220px] mx-auto px-4 sm:px-6 py-8">
        {/* Mobile Tab Switcher */}
        <div className="flex md:hidden items-center gap-1 bg-white p-1 rounded-[12px] border border-black/[0.06] mb-6 overflow-x-auto">
          {(
            [
              { id: 'resources', label: 'Resources' },
              { id: 'demos', label: demos.length > 0 ? `Demos (${demos.length})` : 'Demos' },
              { id: 'calculator', label: 'Calculator' },
              { id: 'submissions', label: unseenCount > 0 ? `Leads (${unseenCount})` : 'Leads' },
              {
                id: 'referrals',
                label: referralsAttentionCount > 0 ? `Referrals (${referralsAttentionCount})` : 'Referrals',
              },
              { id: 'analytics', label: 'Analytics' },
            ] as { id: AdminTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                setIsEditorOpen(false);
              }}
              className={`flex-1 min-w-[82px] h-[34px] px-2 rounded-[9px] text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                activeTab === t.id ? 'bg-[#0A0A0A] text-white' : 'text-[#5B5F68]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === 'submissions' ? (
          /* ================= SUBMISSIONS TAB ================= */
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
                  Lead Submissions
                </h1>
                <p className="text-[14px] text-[#5B5F68] mt-0.5">
                  Review captured leads, consent audit trail, UTM attribution, and export CSV.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {unseenCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleMarkSeen()}
                    className="h-[40px] px-4 rounded-[11px] bg-white border border-black/10 text-[13px] font-medium text-[#111827] hover:bg-gray-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check size={14} className="text-[#0F9D6B]" />
                    <span>Mark all seen ({unseenCount})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={exportingCsv || submissions.length === 0}
                  className="h-[40px] px-4 rounded-[11px] bg-[#0A0A0A] text-white text-[13px] font-medium flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  <Download size={14} className="text-[#6EEDC2]" />
                  <span>{exportingCsv ? 'Exporting…' : 'Export CSV'}</span>
                </button>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-[18px] border border-black/[0.06]">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
                />
                <input
                  type="text"
                  value={submissionsSearch}
                  onChange={(e) => setSubmissionsSearch(e.target.value)}
                  placeholder="Search email, name, company, tag, trade, or UTM source…"
                  className="w-full h-[38px] pl-9 pr-3.5 rounded-[10px] bg-[#F5F6F8] text-[13.5px] text-[#111827] focus:outline-none"
                />
              </div>

              <select
                value={submissionsResourceFilter}
                onChange={(e) => setSubmissionsResourceFilter(e.target.value)}
                className="h-[38px] px-3 rounded-[10px] bg-[#F5F6F8] text-[13px] text-[#111827] focus:outline-none"
              >
                <option value="all">All submissions & resources</option>
                <option value="__booking_founding_pilot__">Founding Pilot Applications</option>
                <option value="__booking_standard__">Standard Demo Bookings</option>
                {resources.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </div>

            {loadingSubmissions ? (
              <div className="bg-white rounded-[22px] p-12 border border-black/[0.06] text-center text-[14px] text-[#5B5F68]">
                Loading submissions…
              </div>
            ) : filteredSubmissions.length === 0 ? (
              <div className="bg-white rounded-[22px] p-12 border border-black/[0.06] text-center">
                <div className="w-12 h-12 rounded-full bg-[#EEF4FF] text-[#3555F0] flex items-center justify-center mx-auto mb-3">
                  <Inbox size={22} />
                </div>
                <h2 className="text-[17px] font-semibold text-[#111827]">
                  {submissions.length === 0 ? 'No leads captured yet' : 'No matching leads'}
                </h2>
                <p className="mt-1.5 text-[13.5px] text-[#5B5F68] max-w-md mx-auto">
                  {submissions.length === 0
                    ? 'When visitors submit a booking, pilot application, or resource form, their details appear here.'
                    : 'Try clearing your filter or search query.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredSubmissions.map((sub) => {
                  const isPilot =
                    sub.bookingType === 'founding_pilot' ||
                    sub.submissionType === 'founding_pilot' ||
                    sub.resourceId === '__booking_founding_pilot__';
                  const isStandardBooking =
                    !isPilot &&
                    (sub.bookingType === 'standard' ||
                      sub.submissionType === 'standard_booking' ||
                      sub.resourceId === '__booking_standard__');
                  const isBookingLead = isPilot || isStandardBooking;

                  return (
                  <div
                    key={sub.id}
                    className={`bg-white rounded-[20px] p-5 border transition-colors ${
                      !sub.seen
                        ? 'border-[#3555F0]/40 shadow-[0_4px_18px_rgba(53,85,240,0.06)]'
                        : 'border-black/[0.06]'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {!sub.seen && (
                            <span className="px-2 py-0.5 rounded-full bg-[#3555F0] text-white text-[11px] font-semibold">
                              New
                            </span>
                          )}
                          {isPilot ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#E8FAF1] text-[#0F7A5A] border border-[#A7F3D0] text-[11px] font-semibold">
                              Founding Pilot
                            </span>
                          ) : isStandardBooking ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#1D4ED8] border border-[#BFDBFE] text-[11px] font-semibold">
                              Standard Booking
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] text-[11px] font-semibold">
                              Resource
                            </span>
                          )}
                          <span className="text-[15.5px] font-semibold text-[#111827]">
                            {sub.name || sub.email}
                          </span>
                          {sub.name && (
                            <span className="text-[13.5px] text-[#3555F0] font-medium">
                              {sub.email}
                            </span>
                          )}
                          {sub.company && (
                            <span className="text-[13px] text-[#5B5F68]">· {sub.company}</span>
                          )}
                          {sub.phone && (
                            <span className="text-[13px] text-[#5B5F68]">· {sub.phone}</span>
                          )}
                          {sub.repeatCount > 1 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11.5px] font-medium">
                              Requested {sub.repeatCount}×
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-[#5B5F68]">
                          <span>
                            {isBookingLead ? 'Flow:' : 'Resource:'}{' '}
                            <strong className="text-[#111827]">{sub.resourceTitle}</strong>
                          </span>
                          <span>·</span>
                          <span>Last requested: {formatShortDate(sub.lastRequestedAt)}</span>
                          {sub.trade && (
                            <>
                              <span>·</span>
                              <span>Trade: <strong className="text-[#111827]">{sub.trade}</strong></span>
                            </>
                          )}
                          {sub.monthlyCalls && (
                            <>
                              <span>·</span>
                              <span>{sub.monthlyCalls} calls/mo</span>
                            </>
                          )}
                        </div>

                        {(sub.services || sub.whenUnanswered || sub.website || (sub.handles && sub.handles.length > 0)) && (
                          <div className="text-[12.5px] text-[#5B5F68] space-y-0.5 bg-[#F8FAFC] border border-black/[0.04] rounded-[10px] px-3 py-2">
                            {sub.services && (
                              <p><span className="font-medium text-[#374151]">Services:</span> {sub.services}</p>
                            )}
                            {sub.whenUnanswered && (
                              <p><span className="font-medium text-[#374151]">Unanswered flow:</span> {sub.whenUnanswered}</p>
                            )}
                            {sub.handles && sub.handles.length > 0 && (
                              <p><span className="font-medium text-[#374151]">Tasks:</span> {sub.handles.join(', ')}</p>
                            )}
                            {sub.website && (
                              <p><span className="font-medium text-[#374151]">Website:</span> {sub.website}</p>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {isBookingLead ? (
                            <>
                              {sub.tag && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] text-[11.5px] font-mono">
                                  tag: {sub.tag}
                                </span>
                              )}
                              {sub.bookingSource && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] text-[11.5px]">
                                  source: {sub.bookingSource}
                                </span>
                              )}
                              {sub.referralCodeUsed && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#E8FAF1] text-[#0F7A5A] border border-[#A7F3D0] text-[11.5px] font-semibold">
                                  ref: {sub.referralCodeUsed}
                                  {sub.referredByBusiness ? ` (${sub.referredByBusiness})` : ''}
                                </span>
                              )}
                              {sub.pilotEligibility === 'eligible_1_month' && (
                                <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#1D4ED8] text-[11.5px] font-medium">
                                  Eligible: 1-mo Pilot
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] text-[#374151] text-[11.5px]">
                                Privacy v{sub.policyVersion}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-medium ${
                                  sub.consentMarketing
                                    ? 'bg-[#E8FAF1] text-[#0F9D6B]'
                                    : 'bg-gray-100 text-[#6B7280]'
                                }`}
                              >
                                Marketing: {sub.consentMarketing ? 'Opted in' : 'No'}
                              </span>
                            </>
                          )}
                          {sub.utmSource && (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#3555F0] text-[11.5px] font-medium">
                              utm: {sub.utmSource}
                              {sub.utmMedium ? ` / ${sub.utmMedium}` : ''}
                              {sub.utmCampaign ? ` (${sub.utmCampaign})` : ''}
                            </span>
                          )}
                          {sub.referrer && (
                            <span className="text-[11.5px] text-[#6B7280] truncate max-w-xs">
                              Ref: {sub.referrer}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isPilot && !approvedParticipantSubIds.has(sub.id) && (
                          <button
                            type="button"
                            disabled={approvingSubId === sub.id}
                            onClick={() => handleQuickApproveSubmission(sub.id)}
                            className="h-9 px-3 rounded-[10px] bg-[#0F7A5A] text-white text-[12.5px] font-semibold hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <UserCheck size={13} />
                            <span>
                              {approvingSubId === sub.id ? 'Approving…' : 'Approve Pilot'}
                            </span>
                          </button>
                        )}
                        {isPilot && approvedParticipantSubIds.has(sub.id) && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('referrals')}
                            className="h-9 px-3 rounded-[10px] bg-[#E8FAF1] border border-[#A7F3D0] text-[#0F7A5A] text-[12px] font-semibold cursor-pointer"
                          >
                            Pilot Approved →
                          </button>
                        )}
                        {!sub.seen && (
                          <button
                            type="button"
                            onClick={() => handleMarkSeen([sub.id])}
                            className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[12.5px] font-medium text-[#111827] hover:bg-gray-50 cursor-pointer"
                          >
                            Mark seen
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteLeadTarget(sub)}
                          className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[12.5px] font-medium text-red-600 hover:bg-red-50 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>Delete lead</span>
                        </button>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'demos' ? (
          /* ================= AI VOICE DEMOS TAB ================= */
          <AdminDemosTab
            demos={demos}
            auditLog={demoAuditLog}
            loading={loadingDemos}
            onRefresh={refreshDemos}
            onToast={showToast}
          />
        ) : activeTab === 'calculator' ? (
          /* ================= UK TRADES REVENUE CALCULATOR TAB ================= */
          <AdminRevenueCalculatorTab onToast={showToast} />
        ) : activeTab === 'referrals' ? (
          /* ================= FOUNDING PILOT REFERRALS TAB ================= */
          <AdminReferralsTab
            data={referralsData}
            loading={loadingReferrals}
            onRefresh={refreshReferrals}
            onToast={showToast}
          />
        ) : activeTab === 'analytics' ? (
          /* ================= ANALYTICS TAB ================= */
          <div className="space-y-6">
            <div>
              <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
                Resource Analytics
              </h1>
              <p className="text-[14px] text-[#5B5F68] mt-0.5">
                Track unique visitors, signed downloads issued, conversion rates, and LinkedIn campaign attribution.
              </p>
            </div>

            {loadingAnalytics || !analytics ? (
              <div className="bg-white rounded-[22px] p-12 border border-black/[0.06] text-center text-[14px] text-[#5B5F68]">
                Loading analytics…
              </div>
            ) : (
              <>
                {/* Summary KPI Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-[20px] p-5 border border-black/[0.06]">
                    <p className="text-[12.5px] font-medium text-[#6B7280]">
                      Unique Visitors (24h deduped)
                    </p>
                    <p className="mt-2 text-[28px] font-semibold text-[#111827]">
                      {analytics.totals.uniqueVisitors}
                    </p>
                    <p className="mt-1 text-[12px] text-[#6B7280]">
                      {analytics.totals.views} total view events
                    </p>
                  </div>

                  <div className="bg-white rounded-[20px] p-5 border border-black/[0.06]">
                    <p className="text-[12.5px] font-medium text-[#6B7280]">
                      Signed Downloads Issued
                    </p>
                    <p className="mt-2 text-[28px] font-semibold text-[#111827]">
                      {analytics.totals.downloads}
                    </p>
                    <p className="mt-1 text-[12px] text-[#6B7280]">
                      10-min expiring URLs generated
                    </p>
                  </div>

                  <div className="bg-white rounded-[20px] p-5 border border-black/[0.06]">
                    <p className="text-[12.5px] font-medium text-[#6B7280]">
                      Unique Leads
                    </p>
                    <p className="mt-2 text-[28px] font-semibold text-[#111827]">
                      {analytics.totals.submissions}
                    </p>
                    <p className="mt-1 text-[12px] text-[#6B7280]">
                      Deduplicated per email + resource
                    </p>
                  </div>

                  <div className="bg-white rounded-[20px] p-5 border border-black/[0.06]">
                    <p className="text-[12.5px] font-medium text-[#6B7280]">
                      Conversion Rate
                    </p>
                    <p className="mt-2 text-[28px] font-semibold text-[#0F9D6B]">
                      {analytics.totals.conversionRate}%
                    </p>
                    <p className="mt-1 text-[12px] text-[#6B7280]">
                      Leads / unique visitors
                    </p>
                  </div>
                </div>

                {/* Submissions by UTM Source + How this is measured */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-[22px] p-6 border border-black/[0.06] space-y-4">
                    <h2 className="text-[16px] font-semibold text-[#111827]">
                      Submissions by UTM Source
                    </h2>
                    {analytics.bySource.length === 0 ? (
                      <p className="text-[13.5px] text-[#6B7280]">
                        No submission source data yet. Share your LinkedIn tracking link to see attribution here.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {analytics.bySource.map((item) => {
                          const pct =
                            analytics.totals.submissions > 0
                              ? Math.round((item.submissions / analytics.totals.submissions) * 100)
                              : 0;
                          return (
                            <div key={item.source} className="space-y-1">
                              <div className="flex items-center justify-between text-[13px]">
                                <span className="font-medium text-[#111827]">{item.source}</span>
                                <span className="text-[#5B5F68]">
                                  {item.submissions} ({pct}%)
                                </span>
                              </div>
                              <progress
                                value={pct}
                                max={100}
                                aria-label={`${item.source}: ${pct}%`}
                                className="w-full h-2 rounded-full overflow-hidden appearance-none [&::-webkit-progress-bar]:bg-[#F3F4F6] [&::-webkit-progress-value]:bg-[#3555F0] [&::-moz-progress-bar]:bg-[#3555F0]"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-[22px] p-6 border border-black/[0.06] space-y-2.5">
                    <h2 className="text-[16px] font-semibold text-[#111827]">
                      How this is measured
                    </h2>
                    <ul className="text-[13px] text-[#5B5F68] leading-relaxed space-y-2 list-disc pl-4">
                      <li>
                        <strong>Unique visitors</strong> are counted using an anonymous random
                        browser <code>localStorage</code> ID, deduplicated once per resource every
                        24 hours without storing IP addresses or tracking cookies.
                      </li>
                      <li>
                        <strong>Bot filtering</strong> excludes known crawlers and social link
                        scanners (such as LinkedInBot and Googlebot) by User-Agent.
                      </li>
                      <li>
                        <strong>Downloads</strong> count short-lived signed download URLs (or
                        external resource unlocks) issued after a validated form submission.
                      </li>
                      <li>
                        Visitors using strict privacy browsers, incognito sessions, or script
                        blockers may block client view pings or count as fresh visitors across
                        sessions.
                      </li>
                    </ul>
                  </div>
                </div>

                {/* Per-Resource & Funnel Breakdown */}
                <div className="bg-white rounded-[22px] p-6 border border-black/[0.06] space-y-4 overflow-x-auto">
                  <h2 className="text-[16px] font-semibold text-[#111827]">
                    Performance by Resource & Funnel
                  </h2>
                  {analytics.byResource.length === 0 ? (
                    <p className="text-[13.5px] text-[#6B7280]">
                      No resource or funnel activity recorded yet.
                    </p>
                  ) : (
                    <table className="w-full text-left border-collapse min-w-[740px]">
                      <thead>
                        <tr className="border-b border-black/[0.06] text-[12px] font-semibold text-[#6B7280] uppercase tracking-wider">
                          <th className="py-2.5 pr-4">Page / Resource</th>
                          <th className="py-2.5 px-3">Unique Visitors</th>
                          <th className="py-2.5 px-3">CTA Clicks</th>
                          <th className="py-2.5 px-3">Downloads</th>
                          <th className="py-2.5 px-3">Leads</th>
                          <th className="py-2.5 px-3">Conversion</th>
                          <th className="py-2.5 pl-3 text-right">Share Link</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.05] text-[13.5px]">
                        {analytics.byResource.map((row) => {
                          const isBookingFunnel =
                            row.resourceId === '__booking_founding_pilot__' ||
                            row.resourceId === '__booking_standard__';
                          const routePath = isBookingFunnel
                            ? `/${row.resourceSlug}`
                            : `/resources/${row.resourceSlug}`;
                          return (
                          <tr key={row.resourceId}>
                            <td className="py-3 pr-4">
                              <p className="font-medium text-[#111827]">{row.resourceTitle}</p>
                              <code className="text-[12px] text-[#3555F0]">
                                {routePath}
                              </code>
                            </td>
                            <td className="py-3 px-3 text-[#374151] tabular-nums">{row.uniqueVisitors}</td>
                            <td className="py-3 px-3 text-[#374151] tabular-nums">{row.ctaClicks ?? 0}</td>
                            <td className="py-3 px-3 text-[#374151] tabular-nums">{row.downloads}</td>
                            <td className="py-3 px-3 font-medium text-[#111827] tabular-nums">
                              {row.submissions}
                            </td>
                            <td className="py-3 px-3 font-medium text-[#0F9D6B] tabular-nums">
                              {row.conversionRate}%
                            </td>
                            <td className="py-3 pl-3 text-right">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isBookingFunnel) {
                                    const url = `${window.location.origin}${routePath}?utm_source=linkedin&utm_medium=social&utm_campaign=${encodeURIComponent(row.resourceSlug)}`;
                                    try {
                                      await navigator.clipboard.writeText(url);
                                      setCopiedId(row.resourceId);
                                      showToast('Tracking link copied.');
                                      setTimeout(() => setCopiedId((prev) => (prev === row.resourceId ? null : prev)), 2000);
                                    } catch {
                                      showToast(url);
                                    }
                                  } else {
                                    handleCopyLinkedInLink(row.resourceSlug, row.resourceId);
                                  }
                                }}
                                className="h-8 px-3 rounded-[9px] bg-[#EEF4FF] text-[#3555F0] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#E0EBFF]"
                              >
                                {copiedId === row.resourceId ? (
                                  <Check size={12} />
                                ) : (
                                  <Share2 size={12} />
                                )}
                                <span>
                                  {copiedId === row.resourceId
                                    ? 'Copied'
                                    : 'Copy LinkedIn link'}
                                </span>
                              </button>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </>
            )}
          </div>
        ) : isEditorOpen ? (
          /* ================= RESOURCE CREATE / EDIT WORKSPACE ================= */
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="w-9 h-9 rounded-[10px] bg-white border border-black/[0.08] flex items-center justify-center text-[#374151] hover:bg-gray-50 cursor-pointer"
                >
                  <ArrowLeft size={16} />
                </button>
                <div>
                  <h1 className="text-[22px] font-semibold tracking-tight text-[#111827]">
                    {editingResource ? `Edit: ${editingResource.title}` : 'Create New Resource'}
                  </h1>
                  <p className="text-[13px] text-[#5B5F68]">
                    Public URL: <code className="text-[#3555F0]">/resources/{form.slug || 'your-slug'}</code>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSave('draft')}
                  disabled={saving}
                  className="h-[42px] px-4 rounded-[11px] bg-white border border-black/10 text-[13.5px] font-medium text-[#111827] hover:bg-gray-50 cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save Draft'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSave('published')}
                  disabled={saving}
                  className="h-[42px] px-5 rounded-[11px] bg-[#0A0A0A] text-white text-[13.5px] font-medium hover:opacity-90 cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Publishing…' : form.status === 'published' ? 'Save & Keep Published' : 'Publish Resource'}
                </button>
              </div>
            </div>

            {formError && (
              <div className="p-4 rounded-[14px] bg-red-50 border border-red-200 text-[13.5px] text-red-700 flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* LEFT 2 COLUMNS */}
              <div className="lg:col-span-2 space-y-6">
                {/* 1. Core Details */}
                <section className="bg-white rounded-[22px] p-6 border border-black/[0.06] space-y-4">
                  <h2 className="text-[16px] font-semibold text-[#111827]">
                    1. Resource Details
                  </h2>

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Title *
                    </label>
                    <input
                      type="text"
                      value={form.title}
                      onChange={(e) => handleTitleChange(e.target.value)}
                      placeholder="e.g. UK Roofing & Plumbing Missed-Call Recovery Playbook"
                      maxLength={160}
                      className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                        Slug * <span className="text-[#6B7280] font-normal">(3–60 lowercase chars)</span>
                      </label>
                      <input
                        type="text"
                        value={form.slug}
                        onChange={(e) => handleSlugChange(e.target.value)}
                        placeholder="missed-call-recovery-playbook"
                        maxLength={60}
                        className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] font-mono text-[#111827] focus:outline-none focus:border-[#3555F0]"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                        Category
                      </label>
                      <input
                        type="text"
                        value={form.category}
                        onChange={(e) => setForm({ ...form, category: e.target.value })}
                        placeholder="Playbook, Checklist, Calculator…"
                        maxLength={80}
                        className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                      />
                    </div>
                  </div>

                  {isEditingPublishedSlug && (
                    <div className="p-3.5 rounded-[12px] bg-amber-50 border border-amber-200 text-[13px] text-amber-900 flex items-start gap-2.5">
                      <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">
                          Warning: This resource has already been published.
                        </p>
                        <p className="mt-0.5 text-amber-800">
                          Changing its slug from <code>{editingResource?.slug}</code> to{' '}
                          <code>{form.slug}</code> will automatically create a permanent redirect
                          so old LinkedIn links keep working.
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Short Description
                    </label>
                    <textarea
                      value={form.shortDescription}
                      onChange={(e) =>
                        setForm({ ...form, shortDescription: e.target.value })
                      }
                      rows={2}
                      maxLength={500}
                      placeholder="1–2 sentence summary shown above the fold and used as the default social preview description."
                      className="w-full p-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Page Content / What's Inside
                    </label>
                    <textarea
                      value={form.body}
                      onChange={(e) => setForm({ ...form, body: e.target.value })}
                      rows={7}
                      maxLength={20000}
                      placeholder="Supports Markdown (## Headings, **bold**, - bullet points, [links](https://...))."
                      className="w-full p-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                    <p className="mt-1 text-[11.5px] text-[#6B7280]">
                      Supports Markdown formatting: headings (##, ###), **bold**, *italic*, - bullet
                      lists, and [links](url).
                    </p>
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Thumbnail Image URL
                    </label>
                    <input
                      type="url"
                      value={form.thumbnailUrl}
                      onChange={(e) => setForm({ ...form, thumbnailUrl: e.target.value })}
                      placeholder="https://... or /assets/cover.png"
                      maxLength={4096}
                      className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                  </div>
                </section>

                {/* 2. Private Download & Delivery */}
                <section className="bg-white rounded-[22px] p-6 border border-black/[0.06] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold text-[#111827]">
                      2. Download Delivery & Private Storage
                    </h2>
                    <span className="text-[12px] text-[#065F46] bg-[#E8FAF1] px-2.5 py-1 rounded-full font-medium">
                      Signed 10-min URLs
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-1 rounded-[12px] bg-[#F3F4F6]">
                    {(
                      [
                        { value: 'file', label: 'Private File Upload' },
                        { value: 'external', label: 'External URL' },
                        { value: 'none', label: 'No File (Page Only)' },
                      ] as { value: DeliveryType; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setForm({ ...form, deliveryType: opt.value })}
                        className={`h-[36px] rounded-[9px] text-[13px] font-medium cursor-pointer transition-colors ${
                          form.deliveryType === opt.value
                            ? 'bg-white text-[#111827] shadow-xs'
                            : 'text-[#5B5F68] hover:text-[#111827]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {form.deliveryType === 'file' && (
                    <div className="space-y-3">
                      <label className="flex flex-col items-center justify-center rounded-[16px] border-2 border-dashed border-black/15 bg-[#FAFAFB] hover:border-[#3555F0]/50 p-6 text-center cursor-pointer transition-colors">
                        <Upload size={22} className="text-[#3555F0] mb-2" />
                        <span className="text-[14px] font-medium text-[#111827]">
                          {uploadingFile ? 'Uploading to private storage…' : 'Click to upload private file'}
                        </span>
                        <span className="mt-1 text-[12px] text-[#6B7280]">
                          Allowed: {ALLOWED_FILE_EXTENSIONS.join(', ')} · Max 25 MB · Executables blocked
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          disabled={uploadingFile}
                          accept=".pdf,.zip,.json,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg"
                          onChange={handleFileUpload}
                        />
                      </label>

                      {uploadError && (
                        <div className="p-3 rounded-[11px] bg-red-50 border border-red-200 text-[13px] text-red-700">
                          {uploadError}
                        </div>
                      )}

                      {(form.files?.length > 0 || form.storageFileId) && (
                        <div className="space-y-2">
                          {(form.files && form.files.length > 0
                            ? form.files
                            : [
                                {
                                  fileId: form.storageFileId,
                                  fileName: form.storageFileName || 'Attached file',
                                  fileSize: form.storageFileSize,
                                  mimeType: form.storageMimeType,
                                },
                              ]
                          ).map((f) => (
                            <div
                              key={f.fileId}
                              className="flex items-center justify-between gap-3 p-3 rounded-[12px] bg-[#F8FAFC] border border-black/[0.06]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-[8px] bg-[#EEF4FF] text-[#3555F0] flex items-center justify-center shrink-0">
                                  <FileText size={15} />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-[13px] font-medium text-[#111827] truncate">
                                    {f.fileName}
                                  </p>
                                  <p className="text-[11.5px] text-[#6B7280]">
                                    {formatBytes(f.fileSize)} · Private storage ID: {f.fileId.slice(0, 12)}…
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleTestSignedDownload(f.fileId)}
                                  disabled={testingDownloadId === f.fileId}
                                  className="h-8 px-2.5 rounded-[8px] bg-white border border-black/10 text-[12px] font-medium text-[#111827] hover:bg-gray-50 flex items-center gap-1 cursor-pointer"
                                >
                                  <Download size={12} />
                                  <span>
                                    {testingDownloadId === f.fileId ? 'Signing…' : 'Test Signed URL'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveUploadedFile(f.fileId)}
                                  className="w-8 h-8 rounded-[8px] text-[#6B7280] hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                                  title="Remove file"
                                >
                                  <X size={15} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {form.deliveryType === 'external' && (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-[12px] bg-amber-50 border border-amber-200 text-[13px] text-amber-900 flex items-start gap-2.5">
                        <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Security notice:</strong> External links cannot be access-controlled
                          or protected by expiring signed URLs. Anyone with the URL can share or download it directly.
                        </span>
                      </div>
                      <div>
                        <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                          External Download URL *
                        </label>
                        <input
                          type="url"
                          value={form.externalUrl}
                          onChange={(e) => setForm({ ...form, externalUrl: e.target.value })}
                          placeholder="https://drive.google.com/... or https://notion.so/..."
                          maxLength={4096}
                          className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                        />
                      </div>
                    </div>
                  )}
                </section>

                {/* 3. Social Preview (LinkedIn) & Search Indexing */}
                <section className="bg-white rounded-[22px] p-6 border border-black/[0.06] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold text-[#111827]">
                      3. LinkedIn & Social Link Preview
                    </h2>
                    <a
                      href="https://www.linkedin.com/post-inspector/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[12.5px] font-medium text-[#3555F0] hover:underline inline-flex items-center gap-1"
                    >
                      <span>LinkedIn Post Inspector</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Social preview title
                    </label>
                    <input
                      type="text"
                      value={form.ogTitle}
                      onChange={(e) => setForm({ ...form, ogTitle: e.target.value })}
                      placeholder={form.title || 'Defaults to page title when left empty'}
                      maxLength={160}
                      className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Social preview description
                    </label>
                    <textarea
                      value={form.ogDescription}
                      onChange={(e) => setForm({ ...form, ogDescription: e.target.value })}
                      rows={2}
                      maxLength={500}
                      placeholder={
                        form.shortDescription || 'Defaults to short description when left empty'
                      }
                      className="w-full p-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] font-medium text-[#374151] mb-1.5">
                      Social preview image URL
                    </label>
                    <input
                      type="url"
                      value={form.ogImage}
                      onChange={(e) => setForm({ ...form, ogImage: e.target.value })}
                      placeholder={form.thumbnailUrl || 'Defaults to thumbnail URL when left empty'}
                      maxLength={4096}
                      className="w-full h-[42px] px-3.5 rounded-[11px] border border-black/10 text-[14px] text-[#111827] focus:outline-none focus:border-[#3555F0]"
                    />
                    <p className="mt-1.5 text-[12px] text-[#6B7280]">
                      Recommended: <strong>1200 × 627 px</strong> (1.91:1), PNG or JPG, under 5 MB.
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.noindex}
                      onChange={(e) => setForm({ ...form, noindex: e.target.checked })}
                      className="w-4 h-4 rounded border-black/20 accent-[#3555F0]"
                    />
                    <span className="text-[13.5px] text-[#374151]">
                      Hide from search engines (<code>noindex, nofollow</code>)
                    </span>
                  </label>
                </section>
              </div>

              {/* RIGHT COLUMN: LinkedIn Live Preview + Form & Notification Settings */}
              <div className="space-y-6">
                {/* Preview how it looks on LinkedIn */}
                <section className="bg-white rounded-[22px] p-5 border border-black/[0.06] space-y-3">
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[#111827]">
                    <Share2 size={15} className="text-[#3555F0]" />
                    <span>Preview how it looks on LinkedIn</span>
                  </div>

                  <div className="rounded-[12px] border border-black/10 overflow-hidden bg-[#F9FAFB]">
                    <div className="aspect-[1200/627] bg-[#EEF4FF] flex items-center justify-center overflow-hidden">
                      {effectiveOgImage ? (
                        <img
                          src={effectiveOgImage}
                          alt="LinkedIn share card preview"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-[12px] text-[#6B7280] px-4 text-center">
                          1200 × 627 social preview image
                        </span>
                      )}
                    </div>
                    <div className="p-3 bg-white border-t border-black/[0.06]">
                      <p className="text-[13.5px] font-semibold text-[#111827] line-clamp-2">
                        {effectiveOgTitle}
                      </p>
                      <p className="mt-1 text-[11.5px] text-[#6B7280] line-clamp-2">
                        {effectiveOgDesc}
                      </p>
                      <p className="mt-1 text-[11px] text-[#9CA3AF]">
                        appsian.co.uk · /resources/{form.slug || 'your-slug'}
                      </p>
                    </div>
                  </div>

                  <p className="text-[12px] text-[#5B5F68] leading-relaxed">
                    After publishing, paste the public link into{' '}
                    <a
                      href="https://www.linkedin.com/post-inspector/"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#3555F0] underline"
                    >
                      LinkedIn Post Inspector
                    </a>{' '}
                    to verify cached OpenGraph tags.
                  </p>
                </section>

                {/* Form, Consent, Notifications & Secondary CTA */}
                <section className="bg-white rounded-[22px] p-5 border border-black/[0.06] space-y-4">
                  <h2 className="text-[15px] font-semibold text-[#111827]">
                    Form, Consent & Alerts
                  </h2>

                  <div>
                    <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                      Submit Button Label
                    </label>
                    <input
                      type="text"
                      value={form.ctaButtonText}
                      onChange={(e) => setForm({ ...form, ctaButtonText: e.target.value })}
                      placeholder="Get Free Resource"
                      maxLength={80}
                      className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13.5px]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                      Success Heading (shown immediately after submit)
                    </label>
                    <input
                      type="text"
                      value={form.successTitle}
                      onChange={(e) => setForm({ ...form, successTitle: e.target.value })}
                      placeholder="Your Download Is Ready!"
                      maxLength={160}
                      className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13.5px]"
                    />
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                      Success Message (shown immediately after submit)
                    </label>
                    <textarea
                      value={form.successMessage}
                      onChange={(e) => setForm({ ...form, successMessage: e.target.value })}
                      rows={3}
                      maxLength={600}
                      placeholder={
                        form.title
                          ? `Thanks for requesting ${form.title}. Your resource is ready. Click below to download your file.`
                          : 'Thanks for requesting this resource. Click below to download your file.'
                      }
                      className="w-full p-2.5 rounded-[10px] border border-black/10 text-[13px]"
                    />
                  </div>

                  {form.deliveryType !== 'none' && (
                    <div>
                      <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                        Download Button Label
                      </label>
                      <input
                        type="text"
                        value={form.downloadButtonText}
                        onChange={(e) =>
                          setForm({ ...form, downloadButtonText: e.target.value })
                        }
                        placeholder="Download Your Free Resource"
                        maxLength={80}
                        className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13.5px]"
                      />
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <span className="block text-[12.5px] font-medium text-[#374151]">
                      Form Fields (Email always required)
                    </span>
                    <label className="flex items-center gap-2 text-[13px] text-[#374151] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.requireName}
                        onChange={(e) => setForm({ ...form, requireName: e.target.checked })}
                        className="w-4 h-4 accent-[#3555F0]"
                      />
                      <span>Require Name</span>
                    </label>
                    <label className="flex items-center gap-2 text-[13px] text-[#374151] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.requireCompany}
                        onChange={(e) => setForm({ ...form, requireCompany: e.target.checked })}
                        className="w-4 h-4 accent-[#3555F0]"
                      />
                      <span>Ask for Company Name</span>
                    </label>
                    <label className="flex items-center gap-2 text-[13px] text-[#374151] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.requirePhone}
                        onChange={(e) => setForm({ ...form, requirePhone: e.target.checked })}
                        className="w-4 h-4 accent-[#3555F0]"
                      />
                      <span>Ask for Phone Number</span>
                    </label>
                  </div>

                  <div>
                    <label className="block text-[12.5px] font-medium text-[#374151] mb-1">
                      Data Retention Note (optional)
                    </label>
                    <textarea
                      value={form.dataRetentionNote}
                      onChange={(e) =>
                        setForm({ ...form, dataRetentionNote: e.target.value })
                      }
                      rows={2}
                      maxLength={500}
                      placeholder="e.g. We keep download records for 12 months and delete on request."
                      className="w-full p-2.5 rounded-[10px] border border-black/10 text-[13px]"
                    />
                  </div>

                  <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
                    <span className="text-[13px] font-medium text-[#111827]">
                      Notify me on new leads
                    </span>
                    <input
                      type="checkbox"
                      checked={form.notifyOnSubmission}
                      onChange={(e) =>
                        setForm({ ...form, notifyOnSubmission: e.target.checked })
                      }
                      className="w-4 h-4 accent-[#3555F0]"
                    />
                  </label>

                  <div className="pt-2 border-t border-black/[0.06] space-y-3">
                    <span className="block text-[12.5px] font-semibold text-[#111827]">
                      Optional Secondary CTA
                    </span>
                    <input
                      type="text"
                      value={form.secondaryCtaLabel}
                      onChange={(e) =>
                        setForm({ ...form, secondaryCtaLabel: e.target.value })
                      }
                      placeholder="Want me to set it up? Book a free call"
                      maxLength={120}
                      className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13px]"
                    />
                    <input
                      type="text"
                      value={form.secondaryCtaUrl}
                      onChange={(e) =>
                        setForm({ ...form, secondaryCtaUrl: e.target.value })
                      }
                      placeholder="/booking or https://..."
                      maxLength={4096}
                      className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13px]"
                    />
                  </div>

                  <div className="pt-2 border-t border-black/[0.06] space-y-3">
                    <span className="block text-[12.5px] font-semibold text-[#111827]">
                      Optional Expiry & Redirect
                    </span>
                    <div>
                      <label className="block text-[11.5px] text-[#6B7280] mb-1">
                        Page Expiry Date (optional)
                      </label>
                      <input
                        type="date"
                        value={form.expiresAt}
                        onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                        className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11.5px] text-[#6B7280] mb-1">
                        Post-submit Redirect URL (optional)
                      </label>
                      <input
                        type="text"
                        value={form.redirectUrl}
                        onChange={(e) => setForm({ ...form, redirectUrl: e.target.value })}
                        placeholder="https://... or /booking"
                        maxLength={4096}
                        className="w-full h-[38px] px-3 rounded-[10px] border border-black/10 text-[13px]"
                      />
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        ) : (
          /* ================= RESOURCES LIST VIEW ================= */
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-[26px] font-semibold tracking-tight text-[#111827]">
                  Gated Resources
                </h1>
                <p className="text-[14px] text-[#5B5F68] mt-0.5">
                  Create lead magnets with private signed downloads, LinkedIn link previews, and slug redirects.
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenCreate}
                className="h-[44px] px-5 rounded-[12px] bg-[#0A0A0A] text-white text-[14px] font-medium flex items-center justify-center gap-2 cursor-pointer hover:opacity-90 transition-opacity shrink-0"
              >
                <Plus size={16} className="text-[#6EEDC2]" />
                <span>New Resource</span>
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-[18px] border border-black/[0.06]">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by title, slug, or category…"
                  className="w-full h-[38px] pl-9 pr-3.5 rounded-[10px] bg-[#F5F6F8] text-[13.5px] text-[#111827] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 bg-[#F5F6F8] p-1 rounded-[10px]">
                {(['all', 'published', 'draft'] as StatusFilter[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`h-[30px] px-3 rounded-[8px] text-[12.5px] font-medium capitalize cursor-pointer ${
                      statusFilter === st
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#5B5F68] hover:text-[#111827]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {loadError && (
              <div className="p-4 rounded-[14px] bg-red-50 border border-red-200 text-[13.5px] text-red-700">
                {loadError}
              </div>
            )}

            {loadingResources ? (
              <div className="bg-white rounded-[22px] p-12 border border-black/[0.06] text-center text-[14px] text-[#5B5F68]">
                Loading resources…
              </div>
            ) : filteredResources.length === 0 ? (
              <div className="bg-white rounded-[22px] p-12 border border-black/[0.06] text-center">
                <div className="w-12 h-12 rounded-full bg-[#EEF4FF] text-[#3555F0] flex items-center justify-center mx-auto mb-3">
                  <FolderOpen size={22} />
                </div>
                <h2 className="text-[17px] font-semibold text-[#111827]">
                  {resources.length === 0
                    ? 'No resources yet'
                    : 'No matching resources'}
                </h2>
                <p className="mt-1.5 text-[13.5px] text-[#5B5F68] max-w-md mx-auto">
                  {resources.length === 0
                    ? 'Create your first gated resource with a private file upload and LinkedIn preview.'
                    : 'Try clearing your search filter.'}
                </p>
                {resources.length === 0 && (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="mt-5 h-[42px] px-5 rounded-[12px] bg-[#0A0A0A] text-white text-[13.5px] font-medium inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Plus size={15} className="text-[#6EEDC2]" />
                    <span>Create first resource</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5">
                {filteredResources.map((res) => (
                  <div
                    key={res.id}
                    className="bg-white rounded-[20px] p-5 border border-black/[0.06] flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-black/[0.12] transition-colors"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold ${
                            res.status === 'published'
                              ? 'bg-[#E8FAF1] text-[#0F9D6B]'
                              : 'bg-gray-100 text-[#4B5563]'
                          }`}
                        >
                          {res.status === 'published' ? (
                            <Globe size={11} />
                          ) : (
                            <EyeOff size={11} />
                          )}
                          <span>
                            {res.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                        </span>

                        {res.category && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#3555F0] text-[11.5px] font-medium">
                            {res.category}
                          </span>
                        )}

                        {res.noindex && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-medium">
                            noindex
                          </span>
                        )}

                        <span className="text-[12px] text-[#6B7280]">
                          {res.deliveryType === 'file'
                            ? res.files?.length > 1
                              ? `${res.files.length} private files`
                              : res.storageFileName || 'Private file'
                            : res.deliveryType === 'external'
                            ? 'External link'
                            : 'Page only'}
                        </span>
                      </div>

                      <h3 className="text-[17px] font-semibold text-[#111827] truncate">
                        {res.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-[#5B5F68]">
                        <code className="text-[#3555F0]">/resources/{res.slug}</code>
                        {res.shortDescription && (
                          <span className="truncate max-w-xl">{res.shortDescription}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyLinkedInLink(res.slug, res.id)}
                        className="h-9 px-3 rounded-[10px] bg-[#EEF4FF] text-[#3555F0] text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer hover:bg-[#E0EBFF]"
                      >
                        {copiedId === res.id ? <Check size={13} /> : <Share2 size={13} />}
                        <span>{copiedId === res.id ? 'Copied' : 'Copy LinkedIn link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTogglePublish(res)}
                        className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[#111827] text-[12.5px] font-medium cursor-pointer hover:bg-gray-50"
                      >
                        {res.status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEdit(res)}
                        className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[#111827] text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer hover:bg-gray-50"
                      >
                        <Edit3 size={13} />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDuplicate(res)}
                        className="h-9 px-3 rounded-[10px] bg-white border border-black/10 text-[#374151] text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer hover:bg-gray-50"
                        title="Duplicate as draft"
                      >
                        <Copy size={13} />
                        <span className="hidden sm:inline">Duplicate</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteConfirmTarget(res)}
                        className="w-9 h-9 rounded-[10px] bg-white border border-black/10 text-[#6B7280] hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer"
                        title="Delete resource"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
