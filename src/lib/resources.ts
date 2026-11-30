import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';

export const RESERVED_SLUGS = [
  'admin',
  'api',
  'login',
  'new',
  'book',
  'privacy',
  'resources',
  'terms',
] as const;

export const ALLOWED_FILE_EXTENSIONS = [
  'pdf',
  'zip',
  'json',
  'docx',
  'xlsx',
  'csv',
  'txt',
  'png',
  'jpg',
] as const;

export type ResourceStatus = 'draft' | 'published';
export type DeliveryType = 'file' | 'external' | 'none';

export interface ResourceFileItem {
  fileId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

export interface Resource {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  body: string;
  category: string;
  thumbnailUrl: string;
  status: ResourceStatus;
  deliveryType: DeliveryType;
  storageFileId: string;
  storageFileName: string;
  storageFileSize: number;
  storageMimeType: string;
  files: ResourceFileItem[];
  externalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  noindex: boolean;
  ctaButtonText: string;
  successTitle: string;
  successMessage: string;
  downloadButtonText: string;
  requireName: boolean;
  requireCompany: boolean;
  requirePhone: boolean;
  dataRetentionNote: string;
  notifyOnSubmission: boolean;
  secondaryCtaLabel: string;
  secondaryCtaUrl: string;
  expiresAt: string;
  redirectUrl: string;
  ownerUid: string;
  publishedAt?: Timestamp | string | null;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export type ResourceInput = Omit<
  Resource,
  'id' | 'ownerUid' | 'createdAt' | 'updatedAt' | 'publishedAt'
>;

export function slugifyTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export function validateSlug(slug: string): string | null {
  const clean = slug.trim();
  if (clean.length < 3 || clean.length > 60) {
    return 'Slug must be between 3 and 60 characters.';
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(clean)) {
    return 'Slug must be lowercase letters, numbers, and single hyphens only.';
  }
  if ((RESERVED_SLUGS as readonly string[]).includes(clean)) {
    return `"${clean}" is a reserved system path and cannot be used as a slug.`;
  }
  return null;
}

export function isValidHttpOrRelativeUrl(url: string, allowRelative = true): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function createEmptyResourceInput(): ResourceInput {
  return {
    slug: '',
    title: '',
    shortDescription: '',
    body: '',
    category: 'Guide',
    thumbnailUrl: '',
    status: 'draft',
    deliveryType: 'file',
    storageFileId: '',
    storageFileName: '',
    storageFileSize: 0,
    storageMimeType: '',
    files: [],
    externalUrl: '',
    ogTitle: '',
    ogDescription: '',
    ogImage: '',
    noindex: false,
    ctaButtonText: 'Get Free Resource',
    successTitle: '',
    successMessage: '',
    downloadButtonText: '',
    requireName: true,
    requireCompany: false,
    requirePhone: false,
    dataRetentionNote: '',
    notifyOnSubmission: true,
    secondaryCtaLabel: '',
    secondaryCtaUrl: '',
    expiresAt: '',
    redirectUrl: '',
  };
}

function generateResourceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `res_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  }
  return `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeResourceDoc(id: string, data: Record<string, any>): Resource {
  return {
    id,
    slug: String(data.slug || ''),
    title: String(data.title || ''),
    shortDescription: String(data.shortDescription || ''),
    body: String(data.body || ''),
    category: String(data.category || ''),
    thumbnailUrl: String(data.thumbnailUrl || ''),
    status: data.status === 'published' ? 'published' : 'draft',
    deliveryType:
      data.deliveryType === 'external' || data.deliveryType === 'none'
        ? data.deliveryType
        : 'file',
    storageFileId: String(data.storageFileId || ''),
    storageFileName: String(data.storageFileName || ''),
    storageFileSize: Number(data.storageFileSize || 0),
    storageMimeType: String(data.storageMimeType || ''),
    files: Array.isArray(data.files) ? data.files : [],
    externalUrl: String(data.externalUrl || ''),
    ogTitle: String(data.ogTitle || ''),
    ogDescription: String(data.ogDescription || ''),
    ogImage: String(data.ogImage || ''),
    noindex: Boolean(data.noindex),
    ctaButtonText: String(data.ctaButtonText || 'Get Free Resource'),
    successTitle: String(data.successTitle || ''),
    successMessage: String(data.successMessage || ''),
    downloadButtonText: String(data.downloadButtonText || ''),
    requireName: data.requireName !== undefined ? Boolean(data.requireName) : true,
    requireCompany: Boolean(data.requireCompany),
    requirePhone: Boolean(data.requirePhone),
    dataRetentionNote: String(data.dataRetentionNote || ''),
    notifyOnSubmission:
      data.notifyOnSubmission !== undefined ? Boolean(data.notifyOnSubmission) : true,
    secondaryCtaLabel: String(data.secondaryCtaLabel || ''),
    secondaryCtaUrl: String(data.secondaryCtaUrl || ''),
    expiresAt: String(data.expiresAt || ''),
    redirectUrl: String(data.redirectUrl || ''),
    ownerUid: String(data.ownerUid || ''),
    publishedAt: data.publishedAt ?? null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

export async function listAdminResources(): Promise<Resource[]> {
  const path = 'resources';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => normalizeResourceDoc(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function isSlugAvailable(
  slug: string,
  excludeResourceId?: string
): Promise<boolean> {
  const clean = slug.trim();
  if (validateSlug(clean) !== null) return false;
  const path = 'resources';
  try {
    const q = query(collection(db, path), where('slug', '==', clean));
    const snap = await getDocs(q);
    const takenByResource = snap.docs.some((d) => d.id !== excludeResourceId);
    if (takenByResource) return false;

    // Also check if another resource owns a redirect on this slug
    const redirectRef = doc(db, 'slug_redirects', clean);
    const redirectSnap = await getDoc(redirectRef);
    if (redirectSnap.exists()) {
      const rData = redirectSnap.data();
      if (rData.resourceId !== excludeResourceId) {
        return false;
      }
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function sanitizeFileItems(files: ResourceFileItem[] | undefined): ResourceFileItem[] {
  return (files || []).slice(0, 10).map((f) => ({
    fileId: String(f.fileId || '').trim().slice(0, 128),
    fileName: String(f.fileName || '').trim().slice(0, 255),
    fileSize: Number.isFinite(Number(f.fileSize))
      ? Math.max(0, Math.round(Number(f.fileSize)))
      : 0,
    mimeType: String(f.mimeType || '').trim().slice(0, 120),
  }));
}

function buildNormalizedResourceFields(input: ResourceInput) {
  return {
    slug: input.slug.trim().slice(0, 60),
    title: input.title.trim().slice(0, 160),
    shortDescription: input.shortDescription.trim().slice(0, 500),
    body: input.body.trim().slice(0, 20000),
    category: input.category.trim().slice(0, 80),
    thumbnailUrl: input.thumbnailUrl.trim().slice(0, 4096),
    status: input.status,
    deliveryType: input.deliveryType,
    storageFileId: input.storageFileId.trim().slice(0, 128),
    storageFileName: input.storageFileName.trim().slice(0, 255),
    storageFileSize: Number.isFinite(Number(input.storageFileSize))
      ? Math.max(0, Math.round(Number(input.storageFileSize)))
      : 0,
    storageMimeType: input.storageMimeType.trim().slice(0, 120),
    files: sanitizeFileItems(input.files),
    externalUrl: input.externalUrl.trim().slice(0, 4096),
    ogTitle: input.ogTitle.trim().slice(0, 160),
    ogDescription: input.ogDescription.trim().slice(0, 500),
    ogImage: input.ogImage.trim().slice(0, 4096),
    noindex: Boolean(input.noindex),
    ctaButtonText: (input.ctaButtonText.trim() || 'Get Free Resource').slice(0, 80),
    successTitle: input.successTitle.trim().slice(0, 160),
    successMessage: input.successMessage.trim().slice(0, 600),
    downloadButtonText: input.downloadButtonText.trim().slice(0, 80),
    requireName: Boolean(input.requireName),
    requireCompany: Boolean(input.requireCompany),
    requirePhone: Boolean(input.requirePhone),
    dataRetentionNote: input.dataRetentionNote.trim().slice(0, 500),
    notifyOnSubmission: Boolean(input.notifyOnSubmission),
    secondaryCtaLabel: input.secondaryCtaLabel.trim().slice(0, 120),
    secondaryCtaUrl: input.secondaryCtaUrl.trim().slice(0, 4096),
    expiresAt: input.expiresAt.trim().slice(0, 40),
    redirectUrl: input.redirectUrl.trim().slice(0, 4096),
  };
}

function assertValidResourceFields(fields: ReturnType<typeof buildNormalizedResourceFields>): void {
  if (!fields.title || fields.title.length > 160) {
    throw new Error('Title must be between 1 and 160 characters.');
  }
  const slugErr = validateSlug(fields.slug);
  if (slugErr) {
    throw new Error(slugErr);
  }
  if (fields.files.length > 10) {
    throw new Error('A maximum of 10 private files can be attached.');
  }
  for (const f of fields.files) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(f.fileId)) {
      throw new Error(`Attached file "${f.fileName || 'file'}" has an invalid storage ID.`);
    }
  }
}

function summarizePayloadShape(payload: Record<string, any>) {
  const allowedKeys = new Set([
    'id', 'slug', 'title', 'shortDescription', 'body', 'category', 'thumbnailUrl',
    'status', 'deliveryType', 'storageFileId', 'storageFileName', 'storageFileSize',
    'storageMimeType', 'files', 'externalUrl', 'ogTitle', 'ogDescription', 'ogImage',
    'noindex', 'ctaButtonText', 'successTitle', 'successMessage', 'downloadButtonText',
    'requireName', 'requireCompany', 'requirePhone',
    'dataRetentionNote', 'notifyOnSubmission', 'secondaryCtaLabel', 'secondaryCtaUrl',
    'expiresAt', 'redirectUrl', 'ownerUid', 'publishedAt', 'createdAt', 'updatedAt',
  ]);
  const keys = Object.keys(payload);
  const extraKeys = keys.filter((k) => !allowedKeys.has(k));
  const stringLengths: Record<string, number> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (typeof v === 'string') stringLengths[k] = v.length;
  }
  const filesSummary = Array.isArray(payload.files)
    ? payload.files.map((f: any) => ({
        keys: f && typeof f === 'object' ? Object.keys(f) : [],
        fileIdValid: typeof f?.fileId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(f.fileId),
        fileNameLen: typeof f?.fileName === 'string' ? f.fileName.length : -1,
        fileSizeIsInt: Number.isInteger(f?.fileSize) && f.fileSize >= 0,
        mimeTypeLen: typeof f?.mimeType === 'string' ? f.mimeType.length : -1,
      }))
    : 'not-array';
  return {
    host: typeof window !== 'undefined' ? window.location.hostname : 'server',
    keysCount: keys.length,
    extraKeys,
    status: payload.status,
    deliveryType: payload.deliveryType,
    storageFileSizeIsInt: Number.isInteger(payload.storageFileSize) && payload.storageFileSize >= 0,
    filesSummary,
    stringLengths,
  };
}

function buildWritableResourcePayload(
  id: string,
  ownerUid: string,
  input: ResourceInput
) {
  const normalized = buildNormalizedResourceFields(input);
  assertValidResourceFields(normalized);
  return {
    id,
    ...normalized,
    ownerUid,
  };
}

export async function createResource(input: ResourceInput): Promise<Resource> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');

  const id = generateResourceId();
  const path = `resources/${id}`;
  const payload = {
    ...buildWritableResourcePayload(id, user.uid, input),
    publishedAt: input.status === 'published' ? serverTimestamp() : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'resources', id), payload);
    const snap = await getDoc(doc(db, 'resources', id));
    return normalizeResourceDoc(id, snap.data() || payload);
  } catch (error) {
    const shape = summarizePayloadShape(payload);
    handleFirestoreError(error, OperationType.CREATE, path, shape);
  }
}

export async function updateResource(
  existing: Resource,
  input: ResourceInput
): Promise<Resource> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');

  const path = `resources/${existing.id}`;
  const normalized = buildNormalizedResourceFields(input);
  assertValidResourceFields(normalized);
  const cleanNewSlug = normalized.slug;
  const oldSlug = existing.slug.trim();
  const wasEverPublished =
    existing.status === 'published' || Boolean(existing.publishedAt);

  const payload = {
    ...normalized,
    publishedAt:
      input.status === 'published'
        ? existing.publishedAt || serverTimestamp()
        : existing.publishedAt ?? null,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'resources', existing.id), payload);

    // If a published resource's slug changed, preserve an automatic redirect from oldSlug -> newSlug
    if (wasEverPublished && oldSlug && cleanNewSlug !== oldSlug) {
      const redirectRef = doc(db, 'slug_redirects', oldSlug);
      const existingRedirect = await getDoc(redirectRef);
      if (existingRedirect.exists()) {
        await updateDoc(redirectRef, {
          targetSlug: cleanNewSlug,
          resourceId: existing.id,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(redirectRef, {
          oldSlug,
          targetSlug: cleanNewSlug,
          resourceId: existing.id,
          ownerUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // If a redirect exists on the newly reclaimed slug pointing to this resource, remove it
    if (cleanNewSlug !== oldSlug) {
      const reclaimedRef = doc(db, 'slug_redirects', cleanNewSlug);
      const reclaimedSnap = await getDoc(reclaimedRef);
      if (reclaimedSnap.exists() && reclaimedSnap.data()?.resourceId === existing.id) {
        await deleteDoc(reclaimedRef);
      }
    }

    const updatedSnap = await getDoc(doc(db, 'resources', existing.id));
    return normalizeResourceDoc(existing.id, updatedSnap.data() || payload);
  } catch (error) {
    const shape = summarizePayloadShape(payload);
    handleFirestoreError(error, OperationType.UPDATE, path, shape);
  }
}

export async function togglePublishResource(resource: Resource): Promise<Resource> {
  const nextStatus: ResourceStatus =
    resource.status === 'published' ? 'draft' : 'published';
  const path = `resources/${resource.id}`;
  try {
    await updateDoc(doc(db, 'resources', resource.id), {
      status: nextStatus,
      publishedAt:
        nextStatus === 'published'
          ? resource.publishedAt || serverTimestamp()
          : resource.publishedAt ?? null,
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(doc(db, 'resources', resource.id));
    return normalizeResourceDoc(resource.id, snap.data() || { ...resource, status: nextStatus });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateResource(source: Resource): Promise<Resource> {
  const baseSlug = `${source.slug}-copy`.slice(0, 56);
  let candidateSlug = baseSlug;
  let counter = 2;
  while (!(await isSlugAvailable(candidateSlug))) {
    const suffix = `-${counter}`;
    candidateSlug = `${baseSlug.slice(0, 60 - suffix.length)}${suffix}`;
    counter += 1;
  }

  const cloneInput: ResourceInput = {
    slug: candidateSlug,
    title: `${source.title} (Copy)`.slice(0, 160),
    shortDescription: source.shortDescription,
    body: source.body,
    category: source.category,
    thumbnailUrl: source.thumbnailUrl,
    status: 'draft',
    deliveryType: source.deliveryType,
    storageFileId: source.storageFileId,
    storageFileName: source.storageFileName,
    storageFileSize: source.storageFileSize,
    storageMimeType: source.storageMimeType,
    files: source.files || [],
    externalUrl: source.externalUrl,
    ogTitle: source.ogTitle,
    ogDescription: source.ogDescription,
    ogImage: source.ogImage,
    noindex: source.noindex,
    ctaButtonText: source.ctaButtonText,
    successTitle: source.successTitle,
    successMessage: source.successMessage,
    downloadButtonText: source.downloadButtonText,
    requireName: source.requireName,
    requireCompany: source.requireCompany,
    requirePhone: source.requirePhone,
    dataRetentionNote: source.dataRetentionNote,
    notifyOnSubmission: source.notifyOnSubmission,
    secondaryCtaLabel: source.secondaryCtaLabel,
    secondaryCtaUrl: source.secondaryCtaUrl,
    expiresAt: source.expiresAt,
    redirectUrl: source.redirectUrl,
  };

  return createResource(cloneInput);
}

export async function deleteResource(resource: Resource): Promise<void> {
  const path = `resources/${resource.id}`;
  try {
    // Delete any slug redirects pointing to this resource
    const redirectsQuery = query(
      collection(db, 'slug_redirects'),
      where('resourceId', '==', resource.id)
    );
    const redirectsSnap = await getDocs(redirectsQuery);
    for (const rDoc of redirectsSnap.docs) {
      await deleteDoc(doc(db, 'slug_redirects', rDoc.id));
    }

    await deleteDoc(doc(db, 'resources', resource.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function getAuthToken(): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  return user.getIdToken();
}

async function parseJsonResponse(res: Response, fallbackMessage: string): Promise<any> {
  const raw = await res.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    if (res.status === 413) {
      throw new Error('File exceeds the server upload limit (4.5 MB on Vercel serverless).');
    }
    const snippet = raw.replace(/\s+/g, ' ').trim().slice(0, 140);
    throw new Error(
      `${fallbackMessage} (HTTP ${res.status}${snippet ? `: ${snippet}` : ''})`
    );
  }
}

export async function uploadPrivateFile(file: File): Promise<ResourceFileItem> {
  const token = await getAuthToken();
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  const data = await parseJsonResponse(res, 'Upload failed');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Upload failed (HTTP ${res.status})`);
  }
  return data.file as ResourceFileItem;
}

export async function deletePrivateFile(fileId: string): Promise<void> {
  if (!fileId) return;
  const token = await getAuthToken();
  const res = await fetch(`/api/admin/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    const data = await parseJsonResponse(res, 'Failed to delete private file');
    throw new Error(data.error || 'Failed to delete private file');
  }
}

export async function generateTestSignedDownloadUrl(
  fileId: string,
  expiresInMinutes = 10
): Promise<{ downloadUrl: string; expiresAt: string }> {
  const token = await getAuthToken();
  const res = await fetch('/api/admin/test-download-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ fileId, expiresInMinutes }),
  });
  const data = await parseJsonResponse(res, 'Could not generate signed download URL');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Could not generate signed download URL');
  }
  return { downloadUrl: data.downloadUrl, expiresAt: data.expiresAt };
}

export interface AdminSubmission {
  id: string;
  resourceId: string;
  resourceSlug: string;
  resourceTitle: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  agreedPrivacy: boolean;
  consentMarketing: boolean;
  consentTimestamp: string;
  policyVersion: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrer: string;
  repeatCount: number;
  seen: boolean;
  createdAt: string;
  lastRequestedAt: string;
}

export interface ResourceAnalyticsItem {
  resourceId: string;
  resourceSlug: string;
  resourceTitle: string;
  views: number;
  uniqueVisitors: number;
  downloads: number;
  submissions: number;
  conversionRate: number;
  utmSources: { source: string; count: number }[];
}

export interface AdminAnalyticsData {
  totals: {
    views: number;
    uniqueVisitors: number;
    downloads: number;
    submissions: number;
    conversionRate: number;
  };
  byResource: ResourceAnalyticsItem[];
  bySource: { source: string; submissions: number }[];
}

export async function listAdminSubmissions(filter?: {
  resourceId?: string;
  search?: string;
}): Promise<{ submissions: AdminSubmission[]; unseenCount: number }> {
  const token = await getAuthToken();
  const params = new URLSearchParams();
  if (filter?.resourceId && filter.resourceId !== 'all') {
    params.set('resourceId', filter.resourceId);
  }
  if (filter?.search?.trim()) {
    params.set('search', filter.search.trim());
  }
  const qs = params.toString();
  const res = await fetch(`/api/admin/submissions${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonResponse(res, 'Failed to load submissions');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to load submissions');
  }
  return {
    submissions: data.submissions || [],
    unseenCount: Number(data.unseenCount || 0),
  };
}

export async function markAdminSubmissionsSeen(ids?: string[]): Promise<number> {
  const token = await getAuthToken();
  const res = await fetch('/api/admin/submissions/mark-seen', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ids }),
  });
  const data = await parseJsonResponse(res, 'Failed to mark submissions as seen');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to mark submissions as seen');
  }
  return Number(data.unseenCount || 0);
}

export async function deleteAdminSubmission(id: string): Promise<void> {
  const token = await getAuthToken();
  const res = await fetch(`/api/admin/submissions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonResponse(res, 'Failed to delete lead');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to delete lead');
  }
}

export async function getAdminAnalytics(): Promise<AdminAnalyticsData> {
  const token = await getAuthToken();
  const res = await fetch('/api/admin/analytics', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonResponse(res, 'Failed to load analytics');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to load analytics');
  }
  return {
    totals: data.totals,
    byResource: data.byResource || [],
    bySource: data.bySource || [],
  };
}

export async function downloadAdminCsv(resourceId?: string): Promise<void> {
  const token = await getAuthToken();
  const params = new URLSearchParams();
  if (resourceId && resourceId !== 'all') {
    params.set('resourceId', resourceId);
  }
  const qs = params.toString();
  const res = await fetch(`/api/admin/export-csv${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error('Failed to export CSV');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `appsian-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
