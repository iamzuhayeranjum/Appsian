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
  'book',
  'booking',
  'founding-pilot',
  'login',
  'new',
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

function findRuleViolations(payload: Record<string, any>, uid: string): string[] {
  const violations: string[] = [];
  const allowedKeys = new Set([
    'id', 'slug', 'title', 'shortDescription', 'body', 'category', 'thumbnailUrl',
    'status', 'deliveryType', 'storageFileId', 'storageFileName', 'storageFileSize',
    'storageMimeType', 'files', 'externalUrl', 'ogTitle', 'ogDescription', 'ogImage',
    'noindex', 'ctaButtonText', 'successTitle', 'successMessage', 'downloadButtonText',
    'requireName', 'requireCompany', 'requirePhone',
    'dataRetentionNote', 'notifyOnSubmission', 'secondaryCtaLabel', 'secondaryCtaUrl',
    'expiresAt', 'redirectUrl', 'ownerUid', 'publishedAt', 'createdAt', 'updatedAt',
  ]);
  const requiredKeys = [
    'id', 'slug', 'title', 'status', 'deliveryType',
    'noindex', 'notifyOnSubmission', 'ownerUid', 'createdAt', 'updatedAt',
  ];
  for (const k of requiredKeys) {
    if (!(k in payload)) violations.push(`missing:${k}`);
  }
  for (const k of Object.keys(payload)) {
    if (!allowedKeys.has(k)) violations.push(`extra:${k}`);
  }
  if (typeof payload.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.id)) {
    violations.push('invalid:id');
  }
  if (
    typeof payload.slug !== 'string' ||
    payload.slug.length < 3 ||
    payload.slug.length > 60 ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(payload.slug) ||
    (RESERVED_SLUGS as readonly string[]).includes(payload.slug)
  ) {
    violations.push(`invalid:slug(${String(payload.slug).length})`);
  }
  if (typeof payload.title === 'string' && payload.title.length < 1) {
    violations.push('empty:title');
  }
  if (typeof payload.ownerUid !== 'string' || payload.ownerUid.length < 1) {
    violations.push('empty:ownerUid');
  }
  if (payload.status !== 'draft' && payload.status !== 'published') {
    violations.push(`bad:status:${String(payload.status)}`);
  }
  if (payload.deliveryType !== 'file' && payload.deliveryType !== 'external' && payload.deliveryType !== 'none') {
    violations.push(`bad:deliveryType:${String(payload.deliveryType)}`);
  }
  for (const bk of ['noindex', 'notifyOnSubmission', 'requireName', 'requireCompany', 'requirePhone']) {
    if (typeof payload[bk] !== 'boolean') {
      violations.push(`nonbool:${bk}:${typeof payload[bk]}`);
    }
  }
  if (payload.ownerUid !== uid) violations.push('mismatch:ownerUid');
  const maxLens: Record<string, number> = {
    title: 160, shortDescription: 500, body: 20000, category: 80, thumbnailUrl: 4096,
    storageFileId: 128, storageFileName: 255, storageMimeType: 120, externalUrl: 4096,
    ogTitle: 160, ogDescription: 500, ogImage: 4096, ctaButtonText: 80,
    successTitle: 160, successMessage: 600, downloadButtonText: 80,
    dataRetentionNote: 500, secondaryCtaLabel: 120, secondaryCtaUrl: 4096,
    expiresAt: 40, redirectUrl: 4096, ownerUid: 128,
  };
  for (const [k, max] of Object.entries(maxLens)) {
    const val = payload[k];
    if (typeof val !== 'string') violations.push(`nonstring:${k}:${typeof val}`);
    else if (val.length > max) violations.push(`toolong:${k}:${val.length}>${max}`);
  }
  if (!Number.isInteger(payload.storageFileSize) || payload.storageFileSize < 0) {
    violations.push(`badInt:storageFileSize:${String(payload.storageFileSize)}`);
  }
  if (!Array.isArray(payload.files) || payload.files.length > 10) {
    violations.push('bad:filesArray');
  } else if (payload.files.length > 0) {
    const f = payload.files[0];
    if (!f || typeof f !== 'object') violations.push('bad:files[0]');
    else {
      const fKeys = Object.keys(f).sort().join(',');
      if (fKeys !== 'fileId,fileName,fileSize,mimeType') violations.push(`bad:files[0].keys:${fKeys}`);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(String(f.fileId || ''))) violations.push('bad:files[0].fileId');
      if (typeof f.fileName !== 'string' || f.fileName.length > 255) violations.push('bad:files[0].fileName');
      if (!Number.isInteger(f.fileSize) || f.fileSize < 0) violations.push('bad:files[0].fileSize');
      if (typeof f.mimeType !== 'string' || f.mimeType.length > 120) violations.push('bad:files[0].mimeType');
    }
  }
  return violations;
}

async function collectDiagnosticDetails(payload: Record<string, any>, uid: string, targetId?: string) {
  let adminGet = 'unknown';
  let connGet = 'unknown';
  let listProbe = 'unknown';
  let docGetProbe = 'skipped';
  try {
    const s = await getDoc(doc(db, 'admins', uid));
    adminGet = s.exists() ? 'exists' : 'missing';
  } catch (e: any) {
    adminGet = `err:${e?.code || e?.message || 'fail'}`;
  }
  try {
    const c = await getDoc(doc(db, 'test', 'connection'));
    connGet = c.exists() ? 'exists' : 'missing';
  } catch (e: any) {
    connGet = `err:${e?.code || e?.message || 'fail'}`;
  }
  try {
    const ls = await getDocs(query(collection(db, 'resources'), where('slug', '==', '__diag_probe__')));
    listProbe = `ok:${ls.size}`;
  } catch (e: any) {
    listProbe = `err:${e?.code || e?.message || 'fail'}`;
  }
  if (targetId) {
    try {
      const dg = await getDoc(doc(db, 'resources', targetId));
      docGetProbe = dg.exists() ? 'exists' : 'missing';
    } catch (e: any) {
      docGetProbe = `err:${e?.code || e?.message || 'fail'}`;
    }
  }
  return {
    host: typeof window !== 'undefined' ? window.location.hostname : 'server',
    adminGet,
    connGet,
    listProbe,
    docGetProbe,
    violations: findRuleViolations(payload, uid),
    status: payload.status,
    deliveryType: payload.deliveryType,
    filesCount: Array.isArray(payload.files) ? payload.files.length : -1,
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
    ...(input.status === 'published' ? { publishedAt: serverTimestamp() } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'resources', id), payload);
    const snap = await getDoc(doc(db, 'resources', id));
    return normalizeResourceDoc(id, snap.data() || payload);
  } catch (error) {
    const details = await collectDiagnosticDetails(payload, user.uid, id);
    handleFirestoreError(error, OperationType.CREATE, path, details);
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
    const details = await collectDiagnosticDetails(payload, user.uid, existing.id);
    handleFirestoreError(error, OperationType.UPDATE, path, details);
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
  submissionType?: 'resource' | 'standard_booking' | 'founding_pilot';
  bookingType?: 'standard' | 'founding_pilot';
  bookingSource?: string;
  tag?: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  trade?: string;
  website?: string;
  services?: string;
  monthlyCalls?: string;
  whenUnanswered?: string;
  handles?: string[];
  pageUrl?: string;
  referralCodeUsed?: string;
  referredByParticipantId?: string;
  referredBySubmissionId?: string;
  referredByBusiness?: string;
  referralId?: string;
  referralSource?: string;
  pilotEligibility?: 'eligible_1_month' | 'standard_pilot' | 'pending_review' | 'ineligible';
  referralAttributionNote?: string;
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
  ctaClicks?: number;
  submissions: number;
  conversionRate: number;
  utmSources: { source: string; count: number }[];
}

export interface AdminAnalyticsData {
  totals: {
    views: number;
    uniqueVisitors: number;
    downloads: number;
    ctaClicks?: number;
    submissions: number;
    conversionRate: number;
  };
  byResource: ResourceAnalyticsItem[];
  bySource: { source: string; submissions: number }[];
}

export function getOrCreateAnonymousVisitorId(): string {
  if (typeof window === 'undefined') return 'server_anon';
  try {
    const key = 'appsian_anon_visitor_id';
    let id = window.localStorage.getItem(key) || '';
    if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
      id = `v_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      window.localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }
}

export async function trackPublicFunnelEvent(params: {
  page: 'founding-pilot';
  eventType: 'view' | 'cta_click';
  location?: string;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const q = new URLSearchParams(window.location.search);
    await fetch('/api/public/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        page: params.page,
        eventType: params.eventType,
        location: params.location || '',
        visitorId: getOrCreateAnonymousVisitorId(),
        utmSource: q.get('utm_source') || '',
        utmMedium: q.get('utm_medium') || '',
        utmCampaign: q.get('utm_campaign') || '',
        utmContent: q.get('utm_content') || '',
        referrer: document.referrer || '',
      }),
    });
  } catch {
    // Non-blocking funnel analytics
  }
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

// ---------------- ADMIN FOUNDING PILOT REFERRAL API ----------------

export type ReferralStatus =
  | 'pending'
  | 'approved'
  | 'onboarding'
  | 'active'
  | 'successful'
  | 'rejected';

export type ParticipantStatus =
  | 'approved'
  | 'onboarding'
  | 'active'
  | 'completed'
  | 'rejected';

export interface PilotParticipant {
  id: string;
  submissionId: string;
  businessName: string;
  contactName: string;
  email: string;
  phone: string;
  trade: string;
  website?: string;
  status: ParticipantStatus;
  referralCode: string;
  referralCodeActive: boolean;
  portalToken: string;
  basePilotDays: number;
  pilotStartDate: string | null;
  basePilotEndDate: string | null;
  pilotEndDate: string | null;
  successfulReferralsCount: number;
  earnedExtensionMonths: number;
  earnedExtensionDays: number;
  isReferredParticipant: boolean;
  referredByParticipantId?: string;
  referredByCode?: string;
  approvedAt: string;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PilotReferral {
  id: string;
  referralCode: string;
  referrerParticipantId: string;
  referrerSubmissionId: string;
  referrerBusinessName: string;
  referrerContactName: string;
  referrerEmail: string;
  referrerPhone: string;
  referredSubmissionId: string;
  referredParticipantId: string | null;
  referredBusinessName: string;
  referredContactName: string;
  referredEmail: string;
  referredPhone: string;
  referredTrade: string;
  referralSource: string;
  status: ReferralStatus;
  pilotEligibility: 'eligible_1_month' | 'pending_review' | 'ineligible';
  referredPilotStartDate: string | null;
  referredPilotEndDate: string | null;
  applicationDate: string;
  approvedAt: string | null;
  onboardingAt: string | null;
  pilotActivationDate: string | null;
  successfulReferralDate: string | null;
  rejectedAt: string | null;
  rejectionReason: string;
  rewardCredited: boolean;
  rewardTransactionId: string | null;
  additionalPilotMonthsGranted: number;
  additionalPilotDaysGranted: number;
  abuseFlags: string[];
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface RewardTransaction {
  id: string;
  referralId: string;
  referrerParticipantId: string;
  referrerBusinessName: string;
  referredBusinessName: string;
  type: 'credit' | 'revoke';
  monthsDelta: number;
  daysDelta: number;
  previousEndDate: string | null;
  newEndDate: string | null;
  reason: string;
  performedBy: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface ReferralAuditEntry {
  id: string;
  action: string;
  referralId?: string;
  participantId?: string;
  actorEmail: string;
  summary: string;
  details?: Record<string, any>;
  createdAt: string;
}

export interface ReferralsDashboardData {
  overview: {
    totalReferralApplications: number;
    pendingReferrals: number;
    approvedReferrals: number;
    successfulReferrals: number;
    rejectedReferrals: number;
    totalRewardMonthsEarned: number;
    totalPilotExtensionsGrantedDays: number;
    activeParticipantsCount: number;
  };
  participants: PilotParticipant[];
  referrals: PilotReferral[];
  rewardTransactions: RewardTransaction[];
  auditLog: ReferralAuditEntry[];
  unapprovedPilotSubmissions: AdminSubmission[];
}

export async function getAdminReferralsDashboard(): Promise<ReferralsDashboardData> {
  const token = await getAuthToken();
  const res = await fetch('/api/admin/referrals', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJsonResponse(res, 'Failed to load referral dashboard');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to load referral dashboard');
  }
  return {
    overview: data.overview,
    participants: data.participants || [],
    referrals: data.referrals || [],
    rewardTransactions: data.rewardTransactions || [],
    auditLog: data.auditLog || [],
    unapprovedPilotSubmissions: data.unapprovedPilotSubmissions || [],
  };
}

export async function approveAdminPilotSubmission(params: {
  submissionId: string;
  activateImmediately?: boolean;
  startDate?: string;
}): Promise<{ participant: PilotParticipant; created: boolean }> {
  const token = await getAuthToken();
  const res = await fetch('/api/admin/referrals/participants/approve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(params),
  });
  const data = await parseJsonResponse(res, 'Failed to approve Founding Pilot submission');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to approve Founding Pilot submission');
  }
  return { participant: data.participant, created: Boolean(data.created) };
}

export async function activateAdminPilotParticipant(params: {
  participantId: string;
  startDate?: string;
}): Promise<PilotParticipant> {
  const token = await getAuthToken();
  const res = await fetch(
    `/api/admin/referrals/participants/${encodeURIComponent(params.participantId)}/activate`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ startDate: params.startDate }),
    }
  );
  const data = await parseJsonResponse(res, 'Failed to mark pilot participant live');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to mark pilot participant live');
  }
  return data.participant;
}

export async function toggleAdminParticipantCode(params: {
  participantId: string;
  active: boolean;
}): Promise<PilotParticipant> {
  const token = await getAuthToken();
  const res = await fetch(
    `/api/admin/referrals/participants/${encodeURIComponent(params.participantId)}/toggle-code`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ active: params.active }),
    }
  );
  const data = await parseJsonResponse(res, 'Failed to update referral code status');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to update referral code status');
  }
  return data.participant;
}

export async function updateAdminReferralStatus(params: {
  referralId: string;
  status: 'approved' | 'onboarding' | 'active' | 'rejected';
  rejectionReason?: string;
  startDate?: string;
}): Promise<{ referral: PilotReferral; referredParticipant?: PilotParticipant | null }> {
  const token = await getAuthToken();
  const res = await fetch(
    `/api/admin/referrals/${encodeURIComponent(params.referralId)}/status`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        status: params.status,
        rejectionReason: params.rejectionReason,
        startDate: params.startDate,
      }),
    }
  );
  const data = await parseJsonResponse(res, 'Failed to update referral status');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to update referral status');
  }
  return {
    referral: data.referral,
    referredParticipant: data.referredParticipant || null,
  };
}

export async function confirmAdminReferralSuccess(params: {
  referralId: string;
  startDateIfNotLive?: string;
}): Promise<{
  referral: PilotReferral;
  referrer: PilotParticipant;
  transaction: RewardTransaction;
  alreadyProcessed: boolean;
}> {
  const token = await getAuthToken();
  const res = await fetch(
    `/api/admin/referrals/${encodeURIComponent(params.referralId)}/confirm`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ startDateIfNotLive: params.startDateIfNotLive }),
    }
  );
  const data = await parseJsonResponse(res, 'Failed to confirm successful referral');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to confirm successful referral');
  }
  return {
    referral: data.referral,
    referrer: data.referrer,
    transaction: data.transaction,
    alreadyProcessed: Boolean(data.alreadyProcessed),
  };
}

export async function revokeAdminReferralReward(params: {
  referralId: string;
  reason: string;
}): Promise<{
  referral: PilotReferral;
  referrer: PilotParticipant;
  transaction: RewardTransaction;
}> {
  const token = await getAuthToken();
  const res = await fetch(
    `/api/admin/referrals/${encodeURIComponent(params.referralId)}/revoke`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ reason: params.reason }),
    }
  );
  const data = await parseJsonResponse(res, 'Failed to revoke referral reward');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to revoke referral reward');
  }
  return {
    referral: data.referral,
    referrer: data.referrer,
    transaction: data.transaction,
  };
}

export async function resolveAdminReferralDispute(params: {
  referralId: string;
  resolution: 'clear_to_pending' | 'confirm_reject';
  note: string;
}): Promise<PilotReferral> {
  const token = await getAuthToken();
  const res = await fetch(
    `/api/admin/referrals/${encodeURIComponent(params.referralId)}/resolve`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ resolution: params.resolution, note: params.note }),
    }
  );
  const data = await parseJsonResponse(res, 'Failed to resolve referral dispute');
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Failed to resolve referral dispute');
  }
  return data.referral;
}
