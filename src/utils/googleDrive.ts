const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export class DriveAuthExpiredError extends Error {
  constructor(
    message = 'สิทธิ์การเชื่อมต่อ Google Drive หมดอายุ กรุณาเชื่อมต่อบัญชี Google ใหม่อีกครั้ง'
  ) {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
  modifiedTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
  parents?: string[];
  isFolder: boolean;
}

export type DriveMimeFilter = 'all' | 'folders' | 'images' | 'documents';

function escapeDriveQueryValue(input: string): string {
  return input.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function parseDriveError(res: Response): Promise<never> {
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    detail = body?.error?.message || '';
  } catch {
    // Ignore JSON parse errors
  }
  if (res.status === 403) {
    throw new Error(
      detail ||
        'ไม่มีสิทธิ์เข้าถึง Google Drive สำหรับรายการนี้ กรุณาตรวจสอบสิทธิ์หรือเชื่อมต่อบัญชี Google ใหม่'
    );
  }
  if (res.status === 404) {
    throw new Error('ไม่พบไฟล์หรือโฟลเดอร์ที่ต้องการใน Google Drive');
  }
  throw new Error(detail || `เกิดข้อผิดพลาดจาก Google Drive (รหัส ${res.status})`);
}

function mapRawDriveFile(raw: {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  iconLink?: string;
  parents?: string[];
}): DriveFileItem {
  const mimeType = raw.mimeType || 'application/octet-stream';
  const parsedSize = raw.size ? Number.parseInt(raw.size, 10) : undefined;
  return {
    id: raw.id || '',
    name: raw.name || 'ไม่มีชื่อ',
    mimeType,
    size: Number.isFinite(parsedSize) ? parsedSize : undefined,
    modifiedTime: raw.modifiedTime,
    webViewLink:
      raw.webViewLink ||
      (raw.id
        ? mimeType === DRIVE_FOLDER_MIME
          ? `https://drive.google.com/drive/folders/${raw.id}`
          : `https://drive.google.com/file/d/${raw.id}/view`
        : undefined),
    thumbnailLink: raw.thumbnailLink,
    iconLink: raw.iconLink,
    parents: raw.parents,
    isFolder: mimeType === DRIVE_FOLDER_MIME,
  };
}

export async function listDriveFiles(
  accessToken: string,
  options?: {
    folderId?: string;
    searchQuery?: string;
    mimeFilter?: DriveMimeFilter;
    pageSize?: number;
  }
): Promise<DriveFileItem[]> {
  const clauses: string[] = ['trashed = false'];
  const trimmedSearch = (options?.searchQuery || '').trim();
  const filter = options?.mimeFilter || 'all';

  if (trimmedSearch) {
    clauses.push(`name contains '${escapeDriveQueryValue(trimmedSearch)}'`);
  } else if (options?.folderId) {
    clauses.push(`'${escapeDriveQueryValue(options.folderId)}' in parents`);
  } else {
    clauses.push(`'root' in parents`);
  }

  if (filter === 'folders') {
    clauses.push(`mimeType = '${DRIVE_FOLDER_MIME}'`);
  } else if (filter === 'images') {
    clauses.push(`mimeType contains 'image/'`);
  } else if (filter === 'documents') {
    clauses.push(
      `(mimeType = 'application/pdf' or mimeType = 'application/vnd.google-apps.document' or mimeType = 'application/vnd.google-apps.spreadsheet' or mimeType = 'application/vnd.google-apps.presentation' or mimeType contains 'wordprocessingml' or mimeType contains 'spreadsheetml')`
    );
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options?.pageSize ?? 50),
    orderBy: 'folder,modifiedTime desc',
    fields:
      'files(id,name,mimeType,size,modifiedTime,webViewLink,thumbnailLink,iconLink,parents)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    await parseDriveError(res);
  }

  const data = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      mimeType?: string;
      size?: string;
      modifiedTime?: string;
      webViewLink?: string;
      thumbnailLink?: string;
      iconLink?: string;
      parents?: string[];
    }>;
  };

  return (data.files || []).filter((f) => Boolean(f.id)).map(mapRawDriveFile);
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentFolderId?: string
): Promise<DriveFileItem> {
  const cleanName = folderName.trim();
  if (!cleanName) {
    throw new Error('กรุณาระบุชื่อโฟลเดอร์');
  }

  const metadata: Record<string, unknown> = {
    name: cleanName,
    mimeType: DRIVE_FOLDER_MIME,
  };
  if (parentFolderId && parentFolderId !== 'root') {
    metadata.parents = [parentFolderId];
  }

  const fields = 'id,name,mimeType,modifiedTime,webViewLink,iconLink,parents';
  const res = await fetch(
    `${DRIVE_API_BASE}/files?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!res.ok) {
    await parseDriveError(res);
  }

  const created = (await res.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    modifiedTime?: string;
    webViewLink?: string;
    iconLink?: string;
    parents?: string[];
  };
  return mapRawDriveFile(created);
}

export async function uploadFileToDrive(
  accessToken: string,
  file: File,
  parentFolderId?: string
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
  };
  if (parentFolderId && parentFolderId !== 'root') {
    metadata.parents = [parentFolderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', file);

  const fields = 'id,name,mimeType,size,modifiedTime,webViewLink,thumbnailLink,iconLink,parents';
  const res = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (!res.ok) {
    await parseDriveError(res);
  }

  const created = (await res.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    modifiedTime?: string;
    webViewLink?: string;
    thumbnailLink?: string;
    iconLink?: string;
    parents?: string[];
  };
  return mapRawDriveFile(created);
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );

  if (!res.ok) {
    await parseDriveError(res);
  }
}

export function formatDriveFileSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDriveModifiedDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
