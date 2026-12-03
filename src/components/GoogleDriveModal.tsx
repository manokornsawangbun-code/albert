import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { PropertyListing } from '../types/property';
import {
  createDriveFolder,
  DriveAuthExpiredError,
  formatDriveFileSize,
  formatDriveModifiedDate,
  listDriveFiles,
  trashDriveFile,
  uploadFileToDrive,
  type DriveFileItem,
  type DriveMimeFilter,
} from '../utils/googleDrive';

interface BreadcrumbFolder {
  id: string;
  name: string;
}

type PendingDriveConfirm =
  | {
      type: 'create-folder';
      folderName: string;
      parentName: string;
      parentId: string;
    }
  | {
      type: 'upload-files';
      files: File[];
      parentName: string;
      parentId: string;
    }
  | {
      type: 'trash-file';
      file: DriveFileItem;
    }
  | null;

interface GoogleDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  properties: PropertyListing[];
}

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-5 h-5 shrink-0 block"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

function DriveItemIcon({ item }: { item: DriveFileItem }) {
  if (item.isFolder) {
    return <Folder className="w-5 h-5 text-amber-600 shrink-0" />;
  }
  if (item.mimeType.startsWith('image/')) {
    return <FileImage className="w-5 h-5 text-teal-700 shrink-0" />;
  }
  if (
    item.mimeType.includes('spreadsheet') ||
    item.mimeType.includes('excel') ||
    item.mimeType.includes('csv')
  ) {
    return <FileSpreadsheet className="w-5 h-5 text-[#0F9D58] shrink-0" />;
  }
  if (item.mimeType === 'application/pdf' || item.mimeType.includes('document')) {
    return <FileText className="w-5 h-5 text-blue-600 shrink-0" />;
  }
  return <File className="w-5 h-5 text-zinc-500 shrink-0" />;
}

export function GoogleDriveModal({ isOpen, onClose, properties }: GoogleDriveModalProps) {
  const {
    user,
    driveAccessToken,
    isConnectingDrive,
    connectGoogleDrive,
    clearDriveAccessToken,
  } = useFirebase();

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbFolder[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [mimeFilter, setMimeFilter] = useState<DriveMimeFilter>('all');

  const [loadingFiles, setLoadingFiles] = useState(false);
  const [executingMutation, setExecutingMutation] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(
    null
  );

  const [newFolderName, setNewFolderName] = useState('');
  const [selectedPropertyTemplateId, setSelectedPropertyTemplateId] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState<PendingDriveConfirm>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || { id: 'root', name: 'My Drive' };

  const loadFiles = useCallback(
    async (
      token: string,
      folderId: string,
      searchQuery: string,
      filter: DriveMimeFilter
    ) => {
      setLoadingFiles(true);
      setErrorMsg(null);
      try {
        const list = await listDriveFiles(token, {
          folderId,
          searchQuery,
          mimeFilter: filter,
          pageSize: 60,
        });
        setFiles(list);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          clearDriveAccessToken();
        }
        setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการไฟล์จาก Google Drive ได้');
      } finally {
        setLoadingFiles(false);
      }
    },
    [clearDriveAccessToken]
  );

  useEffect(() => {
    if (!isOpen) {
      setPendingConfirm(null);
      setErrorMsg(null);
      setSuccessMsg(null);
      setUploadProgress(null);
      return;
    }
    if (driveAccessToken) {
      void loadFiles(driveAccessToken, currentFolder.id, activeSearch, mimeFilter);
    }
  }, [isOpen, driveAccessToken, currentFolder.id, activeSearch, mimeFilter, loadFiles]);

  if (!isOpen) return null;

  async function handleConnectDrive() {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const token = await connectGoogleDrive();
      if (token) {
        await loadFiles(token, currentFolder.id, activeSearch, mimeFilter);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Drive ได้');
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setActiveSearch(searchInput.trim());
  }

  function handleOpenFolder(folder: DriveFileItem) {
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  }

  function handleNavigateBreadcrumb(index: number) {
    setActiveSearch('');
    setSearchInput('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  }

  function handleSelectPropertyTemplate(propertyId: string) {
    setSelectedPropertyTemplateId(propertyId);
    const prop = properties.find((p) => p.id === propertyId);
    if (prop) {
      const prefix = prop.productCode ? `${prop.productCode} ` : '';
      setNewFolderName(`Mod-Property - ${prefix}${prop.title}`.slice(0, 100));
    }
  }

  function requestCreateFolderConfirmation(e: React.FormEvent) {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) {
      setErrorMsg('กรุณาระบุชื่อโฟลเดอร์ที่ต้องการสร้าง');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'create-folder',
      folderName: clean,
      parentName: currentFolder.name,
      parentId: currentFolder.id,
    });
  }

  function handleFileSelectionForUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (selected.length === 0) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'upload-files',
      files: selected,
      parentName: currentFolder.name,
      parentId: currentFolder.id,
    });
  }

  function requestTrashConfirmation(file: DriveFileItem) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'trash-file',
      file,
    });
  }

  async function executeConfirmedMutation() {
    if (!pendingConfirm || !driveAccessToken) return;
    const action = pendingConfirm;
    setExecutingMutation(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (action.type === 'create-folder') {
        const created = await createDriveFolder(
          driveAccessToken,
          action.folderName,
          action.parentId
        );
        setNewFolderName('');
        setSelectedPropertyTemplateId('');
        setPendingConfirm(null);
        setSuccessMsg(
          `สร้างโฟลเดอร์ "${created.name}" ใน "${action.parentName}" เรียบร้อยแล้ว`
        );
        await loadFiles(driveAccessToken, currentFolder.id, activeSearch, mimeFilter);
      } else if (action.type === 'upload-files') {
        setUploadProgress({ current: 0, total: action.files.length });
        const uploadedNames: string[] = [];
        for (let i = 0; i < action.files.length; i++) {
          setUploadProgress({ current: i + 1, total: action.files.length });
          const created = await uploadFileToDrive(
            driveAccessToken,
            action.files[i],
            action.parentId
          );
          uploadedNames.push(created.name);
        }
        setUploadProgress(null);
        setPendingConfirm(null);
        setSuccessMsg(
          `อัปโหลด ${uploadedNames.length} ไฟล์ไปยัง "${action.parentName}" ใน Google Drive เรียบร้อยแล้ว`
        );
        await loadFiles(driveAccessToken, currentFolder.id, activeSearch, mimeFilter);
      } else if (action.type === 'trash-file') {
        await trashDriveFile(driveAccessToken, action.file.id);
        setPendingConfirm(null);
        setSuccessMsg(`ย้าย "${action.file.name}" ไปยังถังขยะ Google Drive เรียบร้อยแล้ว`);
        await loadFiles(driveAccessToken, currentFolder.id, activeSearch, mimeFilter);
      }
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        clearDriveAccessToken();
      }
      setPendingConfirm(null);
      setUploadProgress(null);
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถดำเนินการบน Google Drive ได้');
    } finally {
      setExecutingMutation(false);
    }
  }

  async function handleCopyLink(item: DriveFileItem) {
    if (!item.webViewLink) return;
    try {
      await navigator.clipboard.writeText(item.webViewLink);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setErrorMsg('ไม่สามารถคัดลอกลิงก์ได้');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B272B]/34 backdrop-blur-[6px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-gradient-to-br from-[#ECFBFA]/86 via-[#D8F3F3]/72 to-[#E5F8F6]/80 backdrop-blur-2xl backdrop-saturate-200 border border-white/75 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(13,148,136,0.14),0_32px_80px_-24px_rgba(11,58,66,0.34)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-10 bg-gradient-to-b from-[#EEFBF9]/88 to-[#D9F3F2]/74 backdrop-blur-2xl backdrop-saturate-200 border-b border-white/70 px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-blue-600/12 border border-blue-600/25 text-blue-700 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-zinc-900 truncate">
                จัดการไฟล์โครงการและเอกสารบน Google Drive
              </h2>
              <p className="text-xs text-zinc-600 truncate">
                จัดเก็บโฉนด รูปภาพความละเอียดสูง สัญญาซื้อขาย และโฟลเดอร์โครงการเชื่อมต่อกับบัญชี Google
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="ปิดหน้าต่าง Google Drive"
            onClick={onClose}
            className="p-2 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-white/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {errorMsg && (
            <div className="flex items-start gap-2.5 bg-red-50/85 backdrop-blur-md border border-red-200/80 rounded-2xl px-4 py-3 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 bg-emerald-50/85 backdrop-blur-md border border-emerald-200/80 rounded-2xl px-4 py-3 text-xs text-[#1B4332]">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#0F9D58]" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Auth Gate */}
          {!driveAccessToken ? (
            <div className="ios-glass-panel rounded-2xl p-6 sm:p-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-blue-600/12 border border-blue-600/20 text-blue-700 flex items-center justify-center mx-auto">
                <HardDrive className="w-6 h-6" />
              </div>

              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-zinc-900">
                  {user
                    ? 'ยืนยันการเชื่อมต่อบัญชี Google กับ Google Drive'
                    : 'เข้าสู่ระบบด้วย Google เพื่อใช้งาน Google Drive'}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                  เชื่อมต่อ Google Drive ของคุณเพื่อเรียกดูไฟล์ สร้างโฟลเดอร์แยกตามรหัสโครงการ Po-XX
                  และอัปโหลดรูปภาพหรือเอกสารโฉนดได้โดยตรงจาก Mod-Property
                </p>
              </div>

              <div className="flex flex-col items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleConnectDrive()}
                  disabled={isConnectingDrive}
                  className="inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-50 active:bg-zinc-100 text-[#1F1F1F] border border-[#747775]/40 shadow-sm text-sm font-medium transition-all cursor-pointer disabled:opacity-60"
                >
                  {isConnectingDrive ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#4285F4]" />
                  ) : (
                    <GoogleLogoSvg />
                  )}
                  <span>
                    {isConnectingDrive ? 'กำลังเชื่อมต่อกับ Google...' : 'Sign in with Google'}
                  </span>
                </button>
                <p className="text-[11px] text-zinc-500">
                  ระบบจะขอคำยืนยันทุกครั้งก่อนสร้างโฟลเดอร์ อัปโหลด หรือย้ายไฟล์ไปยังถังขยะ
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Connected Bar */}
              <div className="ios-glass-subtle rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shrink-0 shadow-[0_0_0_4px_rgba(37,99,235,0.16)]" />
                  <p className="text-xs font-semibold text-zinc-900 truncate">
                    เชื่อมต่อ Google Drive แล้ว {user?.email ? `(${user.email})` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileSelectionForUpload}
                  />
                  <button
                    type="button"
                    disabled={executingMutation}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1B4332] hover:bg-[#143326] text-white rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>อัปโหลดไฟล์ไปยังโฟลเดอร์นี้</span>
                  </button>
                  <button
                    type="button"
                    aria-label="รีเฟรชรายการไฟล์"
                    disabled={loadingFiles}
                    onClick={() =>
                      void loadFiles(driveAccessToken, currentFolder.id, activeSearch, mimeFilter)
                    }
                    className="p-2 bg-white/75 hover:bg-white border border-white/85 rounded-xl text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer disabled:opacity-50"
                    title="โหลดรายการไฟล์ล่าสุด"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Mandatory Confirmation Dialog for Mutating Drive Operations */}
              {pendingConfirm && (
                <div
                  role="alertdialog"
                  aria-modal="true"
                  className="bg-amber-50/90 backdrop-blur-xl border border-amber-300/90 rounded-2xl p-5 space-y-3.5 shadow-lg"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-zinc-900">
                        {pendingConfirm.type === 'create-folder'
                          ? 'ยืนยันการสร้างโฟลเดอร์ใหม่ใน Google Drive?'
                          : pendingConfirm.type === 'upload-files'
                          ? `ยืนยันการอัปโหลด ${pendingConfirm.files.length} ไฟล์ไปยัง Google Drive?`
                          : 'ยืนยันการย้ายไฟล์ไปยังถังขยะ Google Drive?'}
                      </h4>
                      <p className="text-xs text-zinc-700 leading-relaxed">
                        {pendingConfirm.type === 'create-folder' ? (
                          <>
                            ระบบจะสร้างโฟลเดอร์ชื่อ{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.folderName}&rdquo;
                            </strong>{' '}
                            ภายในโฟลเดอร์{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.parentName}&rdquo;
                            </strong>
                          </>
                        ) : pendingConfirm.type === 'upload-files' ? (
                          <>
                            ระบบจะอัปโหลดจำนวน{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.files.length} ไฟล์
                            </strong>{' '}
                            ไปยังโฟลเดอร์{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.parentName}&rdquo;
                            </strong>
                            :{' '}
                            <span className="text-zinc-800">
                              {pendingConfirm.files
                                .slice(0, 5)
                                .map((f) => f.name)
                                .join(', ')}
                              {pendingConfirm.files.length > 5
                                ? ` และอีก ${pendingConfirm.files.length - 5} ไฟล์`
                                : ''}
                            </span>
                          </>
                        ) : (
                          <>
                            ระบบจะย้าย{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.file.name}&rdquo;
                            </strong>{' '}
                            ไปยังถังขยะของ Google Drive (คุณสามารถกู้คืนได้จากถังขยะ Google Drive ภายหลัง)
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={executingMutation}
                      onClick={() => setPendingConfirm(null)}
                      className="px-4 py-2 text-xs font-medium bg-white/80 hover:bg-white border border-stone-200 text-zinc-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={executingMutation}
                      onClick={() => void executeConfirmedMutation()}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50 ${
                        pendingConfirm.type === 'trash-file'
                          ? 'bg-red-700 hover:bg-red-800'
                          : 'bg-[#1B4332] hover:bg-[#143326]'
                      }`}
                    >
                      {executingMutation ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>
                            {uploadProgress
                              ? `กำลังอัปโหลด ${uploadProgress.current}/${uploadProgress.total}...`
                              : 'กำลังดำเนินการ...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {pendingConfirm.type === 'create-folder'
                              ? 'ยืนยันสร้างโฟลเดอร์'
                              : pendingConfirm.type === 'upload-files'
                              ? `ยืนยันอัปโหลด ${pendingConfirm.files.length} ไฟล์`
                              : 'ยืนยันย้ายไปถังขยะ'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Create Folder Bar (with quick Mod-Property listing selector) */}
              <form
                onSubmit={requestCreateFolderConfirmation}
                className="ios-glass-panel rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="drive-new-folder-input"
                    className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5"
                  >
                    <FolderPlus className="w-4 h-4 text-[#1B4332]" />
                    <span>สร้างโฟลเดอร์ใหม่ใน &ldquo;{currentFolder.name}&rdquo;</span>
                  </label>
                  {properties.length > 0 && (
                    <select
                      aria-label="ตั้งชื่อโฟลเดอร์ตามโครงการ"
                      value={selectedPropertyTemplateId}
                      onChange={(e) => handleSelectPropertyTemplate(e.target.value)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-white/80 border border-stone-200 rounded-lg text-zinc-800 max-w-[260px] focus:outline-none focus:border-[#1B4332]"
                    >
                      <option value="">เลือกชื่อจากโครงการในเว็บ (ทางลัด)...</option>
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.productCode ? `${p.productCode} — ` : ''}
                          {p.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="drive-new-folder-input"
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    placeholder="เช่น Mod-Property - Po-01 เอกสารและรูปภาพโครงการ"
                    className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white/75 border border-white/90 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                  />
                  <button
                    type="submit"
                    disabled={!newFolderName.trim() || executingMutation}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-white/85 hover:bg-white border border-stone-200 text-zinc-900 rounded-xl shadow-2xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <FolderPlus className="w-3.5 h-3.5 text-[#1B4332]" />
                    <span>สร้างโฟลเดอร์</span>
                  </button>
                </div>
              </form>

              {/* Browser Toolbar: Breadcrumbs + Search + Mime Filter */}
              <div className="ios-glass-panel rounded-2xl p-4 space-y-3.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* Breadcrumbs */}
                  <nav aria-label="ตำแหน่งโฟลเดอร์" className="flex flex-wrap items-center gap-1 text-xs">
                    {breadcrumbs.map((crumb, idx) => (
                      <div key={crumb.id} className="inline-flex items-center gap-1">
                        {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />}
                        <button
                          type="button"
                          onClick={() => handleNavigateBreadcrumb(idx)}
                          className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                            idx === breadcrumbs.length - 1 && !activeSearch
                              ? 'bg-[#1B4332]/12 text-[#1B4332] font-semibold'
                              : 'text-zinc-700 hover:bg-white/70'
                          }`}
                        >
                          {crumb.name}
                        </button>
                      </div>
                    ))}
                    {activeSearch && (
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-800 font-medium">
                        ค้นหา: &ldquo;{activeSearch}&rdquo;
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSearch('');
                            setSearchInput('');
                          }}
                          className="hover:text-blue-950 cursor-pointer"
                          aria-label="ล้างคำค้นหา"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                  </nav>

                  {/* Search Form */}
                  <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
                    <div className="relative flex-1 sm:w-56">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="ค้นหาชื่อไฟล์ใน Drive..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs bg-white/75 border border-white/90 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-3 py-1.5 text-xs font-medium bg-white/80 hover:bg-white border border-stone-200 text-zinc-800 rounded-xl transition-colors cursor-pointer"
                    >
                      ค้นหา
                    </button>
                  </form>
                </div>

                {/* Filter Tabs */}
                <div className="flex items-center gap-1 p-1 ios-segmented-track rounded-xl w-fit">
                  {(
                    [
                      { id: 'all', label: 'ทั้งหมด' },
                      { id: 'folders', label: 'โฟลเดอร์' },
                      { id: 'images', label: 'รูปภาพ' },
                      { id: 'documents', label: 'เอกสาร/ชีต' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setMimeFilter(tab.id)}
                      className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        mimeFilter === tab.id
                          ? 'bg-white/95 text-zinc-900 shadow-2xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Files List */}
                {loadingFiles ? (
                  <div className="py-10 flex items-center justify-center gap-2.5 text-xs text-zinc-600">
                    <Loader2 className="w-4 h-4 animate-spin text-[#1B4332]" />
                    <span>กำลังโหลดไฟล์จาก Google Drive...</span>
                  </div>
                ) : files.length === 0 ? (
                  <div className="bg-white/55 border border-white/80 rounded-xl p-8 text-center space-y-1.5">
                    <p className="text-xs font-semibold text-zinc-800">
                      ไม่พบไฟล์หรือโฟลเดอร์ในตำแหน่งนี้
                    </p>
                    <p className="text-[11px] text-zinc-600">
                      คุณสามารถสร้างโฟลเดอร์โครงการใหม่หรืออัปโหลดรูปภาพและเอกสารจากเครื่องได้เลย
                    </p>
                  </div>
                ) : (
                  <div className="bg-white/70 border border-white/85 rounded-xl divide-y divide-stone-200/70 max-h-80 overflow-y-auto">
                    {files.map((item) => (
                      <div
                        key={item.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/90 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          {item.thumbnailLink && item.mimeType.startsWith('image/') ? (
                            <img
                              src={item.thumbnailLink}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-stone-200 shrink-0 bg-stone-100"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-lg bg-stone-100/90 border border-stone-200/80 flex items-center justify-center shrink-0">
                              <DriveItemIcon item={item} />
                            </span>
                          )}

                          <div className="min-w-0 flex-1">
                            {item.isFolder ? (
                              <button
                                type="button"
                                onClick={() => handleOpenFolder(item)}
                                className="text-left text-xs font-semibold text-zinc-900 hover:text-[#1B4332] hover:underline truncate block max-w-full cursor-pointer"
                              >
                                {item.name}
                              </button>
                            ) : (
                              <p className="text-xs font-medium text-zinc-900 truncate">
                                {item.name}
                              </p>
                            )}
                            <p className="text-[11px] text-zinc-500 tabular-nums">
                              {item.isFolder ? 'โฟลเดอร์' : formatDriveFileSize(item.size)} · แก้ไขเมื่อ{' '}
                              {formatDriveModifiedDate(item.modifiedTime)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.webViewLink && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleCopyLink(item)}
                                title="คัดลอกลิงก์ Google Drive"
                                className="p-1.5 rounded-lg text-zinc-600 hover:text-zinc-900 hover:bg-stone-100 transition-colors cursor-pointer"
                              >
                                {copiedId === item.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#0F9D58]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <a
                                href={item.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="เปิดใน Google Drive"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white hover:bg-stone-50 border border-stone-200 text-zinc-800 rounded-lg transition-colors"
                              >
                                <span>เปิด</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={executingMutation}
                            onClick={() => requestTrashConfirmation(item)}
                            title="ย้ายไปถังขยะ Google Drive"
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
