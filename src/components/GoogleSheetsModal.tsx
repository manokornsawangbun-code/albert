import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Table2,
  Unlink,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { PropertyListing } from '../types/property';
import {
  createModPropertySpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  fetchSheetValues,
  SheetsAuthExpiredError,
  syncPropertiesToSheet,
  type SheetPreviewData,
  type SpreadsheetMetadata,
} from '../utils/googleSheets';

const SAVED_SHEET_KEY = 'mod_property_linked_sheet_v1';

interface SavedSheetPreference {
  spreadsheetId: string;
  sheetTitle: string;
}

interface GoogleSheetsModalProps {
  isOpen: boolean;
  onClose: () => void;
  allProperties: PropertyListing[];
  filteredProperties: PropertyListing[];
  onLinkedStateChange?: (linked: boolean) => void;
}

type ExportScope = 'all' | 'filtered';
type PendingConfirmAction =
  | { type: 'create'; title: string; count: number }
  | { type: 'sync'; spreadsheetTitle: string; sheetTitle: string; count: number }
  | null;

function readSavedPreference(): SavedSheetPreference | null {
  try {
    const raw = window.localStorage.getItem(SAVED_SHEET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSheetPreference>;
    if (typeof parsed.spreadsheetId === 'string' && parsed.spreadsheetId.trim()) {
      return {
        spreadsheetId: parsed.spreadsheetId.trim(),
        sheetTitle: typeof parsed.sheetTitle === 'string' ? parsed.sheetTitle : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function savePreference(pref: SavedSheetPreference | null) {
  try {
    if (!pref) {
      window.localStorage.removeItem(SAVED_SHEET_KEY);
    } else {
      window.localStorage.setItem(SAVED_SHEET_KEY, JSON.stringify(pref));
    }
  } catch {
    // Ignore storage quota errors
  }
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

export function GoogleSheetsModal({
  isOpen,
  onClose,
  allProperties,
  filteredProperties,
  onLinkedStateChange,
}: GoogleSheetsModalProps) {
  const {
    user,
    sheetsAccessToken,
    isConnectingSheets,
    connectGoogleSheets,
    clearSheetsAccessToken,
  } = useFirebase();

  const [savedPref, setSavedPref] = useState<SavedSheetPreference | null>(() =>
    typeof window !== 'undefined' ? readSavedPreference() : null
  );
  const [sheetUrlInput, setSheetUrlInput] = useState(
    () => (typeof window !== 'undefined' ? readSavedPreference()?.spreadsheetId || '' : '')
  );
  const [newSheetTitle, setNewSheetTitle] = useState('Mod-Property — รายการอสังหาริมทรัพย์');
  const [exportScope, setExportScope] = useState<ExportScope>('all');

  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [previewData, setPreviewData] = useState<SheetPreviewData | null>(null);

  const [loadingSheet, setLoadingSheet] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executingMutation, setExecutingMutation] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const targetProperties = exportScope === 'filtered' ? filteredProperties : allProperties;

  useEffect(() => {
    onLinkedStateChange?.(Boolean(metadata || savedPref));
  }, [metadata, savedPref, onLinkedStateChange]);

  const loadPreviewForTab = useCallback(
    async (token: string, spreadsheetId: string, tabTitle: string) => {
      if (!tabTitle) return;
      setLoadingPreview(true);
      try {
        const preview = await fetchSheetValues(token, spreadsheetId, tabTitle, 20);
        setPreviewData(preview);
      } catch (err) {
        if (err instanceof SheetsAuthExpiredError) {
          clearSheetsAccessToken();
        }
        setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลจากชีตได้');
      } finally {
        setLoadingPreview(false);
      }
    },
    [clearSheetsAccessToken]
  );

  const loadSpreadsheet = useCallback(
    async (token: string, spreadsheetId: string, preferredTab?: string) => {
      setLoadingSheet(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      try {
        const meta = await fetchSpreadsheetMetadata(token, spreadsheetId);
        setMetadata(meta);
        const tabExists = preferredTab && meta.sheets.some((s) => s.title === preferredTab);
        const resolvedTab = tabExists ? preferredTab : meta.sheets[0]?.title || '';
        setSelectedTab(resolvedTab);

        const nextPref: SavedSheetPreference = {
          spreadsheetId: meta.spreadsheetId,
          sheetTitle: resolvedTab,
        };
        setSavedPref(nextPref);
        savePreference(nextPref);
        setSheetUrlInput(meta.spreadsheetUrl);

        if (resolvedTab) {
          await loadPreviewForTab(token, meta.spreadsheetId, resolvedTab);
        } else {
          setPreviewData(null);
        }
      } catch (err) {
        if (err instanceof SheetsAuthExpiredError) {
          clearSheetsAccessToken();
        }
        setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อไฟล์ Google Sheets ได้');
      } finally {
        setLoadingSheet(false);
      }
    },
    [clearSheetsAccessToken, loadPreviewForTab]
  );

  // Auto-load previously linked spreadsheet metadata when modal opens and token is available
  useEffect(() => {
    if (!isOpen || !sheetsAccessToken || metadata || !savedPref?.spreadsheetId) return;
    void loadSpreadsheet(sheetsAccessToken, savedPref.spreadsheetId, savedPref.sheetTitle);
  }, [isOpen, sheetsAccessToken, metadata, savedPref, loadSpreadsheet]);

  // Clear transient confirmation / messages when modal closes
  useEffect(() => {
    if (!isOpen) {
      setPendingConfirm(null);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleConnectGoogle() {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const token = await connectGoogleSheets();
      if (token && savedPref?.spreadsheetId) {
        await loadSpreadsheet(token, savedPref.spreadsheetId, savedPref.sheetTitle);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อบัญชี Google ได้');
    }
  }

  async function handleLinkExistingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!sheetsAccessToken) {
      setErrorMsg('กรุณาเชื่อมต่อบัญชี Google ก่อนเชื่อมโยงไฟล์ Google Sheets');
      return;
    }
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      setErrorMsg('รูปแบบลิงก์หรือรหัสไฟล์ Google Sheets ไม่ถูกต้อง กรุณาวางลิงก์เต็มจาก Google Sheets');
      return;
    }
    await loadSpreadsheet(sheetsAccessToken, id);
  }

  async function handleTabChange(nextTab: string) {
    setSelectedTab(nextTab);
    setPendingConfirm(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    if (metadata) {
      const nextPref: SavedSheetPreference = {
        spreadsheetId: metadata.spreadsheetId,
        sheetTitle: nextTab,
      };
      setSavedPref(nextPref);
      savePreference(nextPref);
      if (sheetsAccessToken) {
        await loadPreviewForTab(sheetsAccessToken, metadata.spreadsheetId, nextTab);
      }
    }
  }

  function handleUnlinkSheet() {
    setMetadata(null);
    setSelectedTab('');
    setPreviewData(null);
    setSheetUrlInput('');
    setSavedPref(null);
    savePreference(null);
    setPendingConfirm(null);
    setErrorMsg(null);
    setSuccessMsg('ยกเลิกการเชื่อมโยงไฟล์ Google Sheets เรียบร้อยแล้ว');
  }

  function requestCreateConfirmation() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'create',
      title: newSheetTitle.trim() || 'Mod-Property — รายการอสังหาริมทรัพย์',
      count: targetProperties.length,
    });
  }

  function requestSyncConfirmation() {
    if (!metadata || !selectedTab) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'sync',
      spreadsheetTitle: metadata.title,
      sheetTitle: selectedTab,
      count: targetProperties.length,
    });
  }

  async function executeConfirmedMutation() {
    if (!pendingConfirm || !sheetsAccessToken) return;
    const action = pendingConfirm;
    setExecutingMutation(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const appBaseUrl = typeof window !== 'undefined' ? window.location.href : '';

    try {
      if (action.type === 'create') {
        const result = await createModPropertySpreadsheet(
          sheetsAccessToken,
          action.title,
          targetProperties,
          appBaseUrl
        );
        const firstTab = result.metadata.sheets[0]?.title || 'รายการโครงการ';
        setMetadata(result.metadata);
        setSelectedTab(firstTab);
        setSheetUrlInput(result.metadata.spreadsheetUrl);
        const nextPref: SavedSheetPreference = {
          spreadsheetId: result.metadata.spreadsheetId,
          sheetTitle: firstTab,
        };
        setSavedPref(nextPref);
        savePreference(nextPref);
        setPendingConfirm(null);
        setSuccessMsg(
          `สร้างไฟล์ "${result.metadata.title}" และบันทึกข้อมูลโครงการ ${targetProperties.length} รายการลง Google Sheets เรียบร้อยแล้ว`
        );
        await loadPreviewForTab(sheetsAccessToken, result.metadata.spreadsheetId, firstTab);
      } else if (action.type === 'sync' && metadata) {
        await syncPropertiesToSheet(
          sheetsAccessToken,
          metadata.spreadsheetId,
          action.sheetTitle,
          targetProperties,
          appBaseUrl
        );
        setPendingConfirm(null);
        setSuccessMsg(
          `ซิงค์ข้อมูลโครงการ ${targetProperties.length} รายการไปยังแท็บ "${action.sheetTitle}" เรียบร้อยแล้ว`
        );
        await loadPreviewForTab(sheetsAccessToken, metadata.spreadsheetId, action.sheetTitle);
      }
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) {
        clearSheetsAccessToken();
      }
      setPendingConfirm(null);
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลไปยัง Google Sheets ได้');
    } finally {
      setExecutingMutation(false);
    }
  }

  const hasFilterDifference =
    filteredProperties.length !== allProperties.length && filteredProperties.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B272B]/34 backdrop-blur-[6px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-gradient-to-br from-[#ECFBFA]/82 via-[#D8F3F3]/68 to-[#E5F8F6]/76 backdrop-blur-2xl backdrop-saturate-200 border border-white/75 rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(13,148,136,0.14),0_32px_80px_-24px_rgba(11,58,66,0.34)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Liquid Glass Header */}
        <div className="sticky top-0 z-10 bg-gradient-to-b from-[#EEFBF9]/86 to-[#D9F3F2]/70 backdrop-blur-2xl backdrop-saturate-200 border-b border-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.94),0_6px_20px_-14px_rgba(13,74,82,0.18)] px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#0F9D58]/15 border border-[#0F9D58]/30 text-[#0F9D58] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-zinc-900 truncate">
                เชื่อมโยงกับ Google Sheets
              </h2>
              <p className="text-xs text-zinc-600 truncate">
                สร้างไฟล์ใหม่ เชื่อมโยงสเปรดชีตที่มีอยู่ และซิงค์ข้อมูลโครงการ Mod-Property แบบเรียลไทม์
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="ปิดหน้าต่าง Google Sheets"
            onClick={onClose}
            className="p-2 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-white/60 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-6">
          {/* Feedback Messages */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 bg-red-50/80 backdrop-blur-md border border-red-200/80 rounded-2xl px-4 py-3 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 bg-emerald-50/80 backdrop-blur-md border border-emerald-200/80 rounded-2xl px-4 py-3 text-xs text-[#1B4332]">
              <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#0F9D58]" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Step 1: Google Account Auth Gate */}
          {!sheetsAccessToken ? (
            <div className="ios-glass-panel rounded-2xl p-6 sm:p-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-[#0F9D58]/14 border border-[#0F9D58]/25 text-[#0F9D58] flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-6 h-6" />
              </div>

              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-zinc-900">
                  {user
                    ? 'ยืนยันการเชื่อมต่อบัญชี Google กับ Google Sheets'
                    : 'เข้าสู่ระบบด้วย Google เพื่อเชื่อมโยง Google Sheets'}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">
                  เชื่อมต่อด้วยบัญชี Google ของคุณเพื่อสร้างไฟล์สเปรดชีตใหม่ อ่านตารางข้อมูล
                  และซิงค์รายการโครงการอสังหาริมทรัพย์ ({allProperties.length} รายการ) ไปยัง Google Sheets
                </p>
              </div>

              <div className="flex flex-col items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleConnectGoogle()}
                  disabled={isConnectingSheets}
                  className="inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-50 active:bg-zinc-100 text-[#1F1F1F] border border-[#747775]/40 shadow-sm text-sm font-medium transition-all cursor-pointer disabled:opacity-60"
                >
                  {isConnectingSheets ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#4285F4]" />
                  ) : (
                    <GoogleLogoSvg />
                  )}
                  <span>
                    {isConnectingSheets ? 'กำลังเชื่อมต่อกับ Google...' : 'Sign in with Google'}
                  </span>
                </button>
                <p className="text-[11px] text-zinc-500">
                  ระบบจะขอสิทธิ์เฉพาะการเข้าถึง Google Sheets และขอคำยืนยันก่อนแก้ไขข้อมูลทุกครั้ง
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Connected Account Bar + Export Scope Selector */}
              <div className="ios-glass-subtle rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0F9D58] shrink-0 shadow-[0_0_0_4px_rgba(15,157,88,0.18)]" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 truncate">
                      เชื่อมต่อ Google Sheets แล้ว {user?.email ? `(${user.email})` : ''}
                    </p>
                    <p className="text-[11px] text-zinc-600">
                      พร้อมซิงค์ข้อมูลโครงการ {targetProperties.length} รายการ (19 คอลัมน์ครบถ้วน)
                    </p>
                  </div>
                </div>

                {hasFilterDifference && (
                  <div className="flex items-center gap-1 p-1 ios-segmented-track rounded-xl shrink-0">
                    <button
                      type="button"
                      onClick={() => setExportScope('all')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        exportScope === 'all'
                          ? 'bg-white/95 text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      ทั้งหมด ({allProperties.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportScope('filtered')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        exportScope === 'filtered'
                          ? 'bg-white/95 text-zinc-900 shadow-xs'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      ตามตัวกรอง ({filteredProperties.length})
                    </button>
                  </div>
                )}
              </div>

              {/* Mandatory Explicit Confirmation Dialog for Mutating Operations */}
              {pendingConfirm && (
                <div
                  role="alertdialog"
                  aria-modal="true"
                  className="bg-amber-50/88 backdrop-blur-xl border border-amber-300/90 rounded-2xl p-5 space-y-3.5 shadow-lg"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <h4 className="text-sm font-semibold text-zinc-900">
                        {pendingConfirm.type === 'create'
                          ? 'ยืนยันการสร้างไฟล์ Google Sheets ใหม่?'
                          : 'ยืนยันการซิงค์และเขียนทับข้อมูลใน Google Sheets?'}
                      </h4>
                      <p className="text-xs text-zinc-700 leading-relaxed">
                        {pendingConfirm.type === 'create' ? (
                          <>
                            ระบบจะสร้างไฟล์สเปรดชีตชื่อ{' '}
                            <strong className="text-zinc-900">&ldquo;{pendingConfirm.title}&rdquo;</strong>{' '}
                            ในบัญชี Google ของคุณ และเขียนข้อมูลโครงการจำนวน{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.count} รายการ
                            </strong>{' '}
                            (+ 1 แถวหัวตาราง)
                          </>
                        ) : (
                          <>
                            ระบบจะล้างข้อมูลเดิมในคอลัมน์ A–S ของแท็บ{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.sheetTitle}&rdquo;
                            </strong>{' '}
                            ในไฟล์{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.spreadsheetTitle}&rdquo;
                            </strong>{' '}
                            และเขียนทับด้วยข้อมูลโครงการจำนวน{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.count} รายการ
                            </strong>{' '}
                            (+ 1 แถวหัวตาราง)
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
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1B4332] hover:bg-[#143326] text-white rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {executingMutation ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>กำลังบันทึกไปยัง Google Sheets...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {pendingConfirm.type === 'create'
                              ? 'ยืนยันสร้างไฟล์และส่งออกข้อมูล'
                              : 'ยืนยันการซิงค์และเขียนทับข้อมูล'}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Active Linked Spreadsheet Card OR Setup Options */}
              {metadata ? (
                <div className="ios-glass-panel rounded-2xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="w-4 h-4 text-[#0F9D58] shrink-0" />
                        <h3 className="text-sm font-semibold text-zinc-900 truncate">
                          {metadata.title}
                        </h3>
                      </div>
                      <p className="text-[11px] font-mono text-zinc-600 truncate">
                        ID: {metadata.spreadsheetId}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={metadata.spreadsheetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/75 hover:bg-white border border-white/85 text-[#1B4332] rounded-xl shadow-xs transition-colors whitespace-nowrap"
                      >
                        <span>เปิดใน Google Sheets</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={handleUnlinkSheet}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/55 hover:bg-red-50/80 border border-white/75 text-zinc-700 hover:text-red-700 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        <span>เปลี่ยนไฟล์</span>
                      </button>
                    </div>
                  </div>

                  {/* Sheet Tab Picker & Sync Actions */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/60">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="google-sheet-tab-select"
                        className="text-xs font-medium text-zinc-700 whitespace-nowrap"
                      >
                        เลือกแท็บชีต:
                      </label>
                      <select
                        id="google-sheet-tab-select"
                        value={selectedTab}
                        onChange={(e) => void handleTabChange(e.target.value)}
                        className="px-3 py-1.5 text-xs font-medium bg-white/70 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 focus:outline-none focus:border-[#1B4332]"
                      >
                        {metadata.sheets.map((s) => (
                          <option key={s.sheetId} value={s.title}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label="รีเฟรชข้อมูลจาก Google Sheets"
                        disabled={loadingPreview}
                        onClick={() =>
                          void loadPreviewForTab(
                            sheetsAccessToken,
                            metadata.spreadsheetId,
                            selectedTab
                          )
                        }
                        className="p-2 bg-white/65 hover:bg-white border border-white/80 rounded-xl text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer disabled:opacity-50"
                        title="อ่านข้อมูลล่าสุดจาก Google Sheets"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${loadingPreview ? 'animate-spin' : ''}`}
                        />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!selectedTab || executingMutation}
                      onClick={requestSyncConfirmation}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium bg-[#1B4332] hover:bg-[#143326] text-white rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>ซิงค์ข้อมูลโครงการ ({targetProperties.length} รายการ) ไปยังชีตนี้</span>
                    </button>
                  </div>

                  {/* Live Preview Table of Linked Sheet */}
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs text-zinc-600">
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800">
                        <Table2 className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span>ตัวอย่างข้อมูลในแท็บ &ldquo;{selectedTab}&rdquo;</span>
                      </span>
                      {previewData && (
                        <span className="tabular-nums text-[11px]">
                          แสดง {previewData.rows.length} แถวแรก
                        </span>
                      )}
                    </div>

                    {loadingPreview ? (
                      <div className="bg-white/45 backdrop-blur-md border border-white/75 rounded-xl p-6 text-center text-xs text-zinc-600 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-[#1B4332]" />
                        <span>กำลังอ่านข้อมูลจาก Google Sheets...</span>
                      </div>
                    ) : previewData && previewData.rows.length > 0 ? (
                      <div className="bg-white/62 backdrop-blur-md border border-white/80 rounded-xl overflow-x-auto max-h-64">
                        <table className="min-w-full text-left text-xs border-collapse">
                          <thead className="bg-[#E6F7F5]/85 border-b border-white/80 sticky top-0">
                            <tr>
                              {previewData.rows[0].slice(0, 8).map((cell, cIdx) => (
                                <th
                                  key={`h-${cIdx}`}
                                  className="px-3 py-2 font-semibold text-zinc-800 whitespace-nowrap"
                                >
                                  {cell || `คอลัมน์ ${cIdx + 1}`}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/70">
                            {previewData.rows.slice(1, 12).map((row, rIdx) => (
                              <tr key={`r-${rIdx}`} className="hover:bg-white/50">
                                {previewData.rows[0].slice(0, 8).map((_, cIdx) => (
                                  <td
                                    key={`c-${rIdx}-${cIdx}`}
                                    className="px-3 py-2 text-zinc-700 whitespace-nowrap max-w-[200px] truncate tabular-nums"
                                  >
                                    {row[cIdx] ?? '—'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="bg-white/45 backdrop-blur-md border border-white/75 rounded-xl p-5 text-center text-xs text-zinc-600">
                        แท็บนี้ยังไม่มีข้อมูล — กดปุ่ม &ldquo;ซิงค์ข้อมูลโครงการ&rdquo; ด้านบนเพื่อส่งออกรายการจาก Mod-Property ได้เลย
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Option A: Create New Google Sheet */}
                  <div className="ios-glass-panel rounded-2xl p-5 space-y-4 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-xl bg-[#0F9D58]/14 text-[#0F9D58] flex items-center justify-center shrink-0">
                          <Plus className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-zinc-900">
                            สร้าง Google Sheets ใหม่
                          </h3>
                          <p className="text-[11px] text-zinc-600">
                            สร้างไฟล์ใหม่พร้อมหัวตารางและข้อมูลโครงการทันที
                          </p>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="new-sheet-title-input"
                          className="block text-xs font-medium text-zinc-800 mb-1"
                        >
                          ชื่อไฟล์ Google Sheets
                        </label>
                        <input
                          id="new-sheet-title-input"
                          type="text"
                          value={newSheetTitle}
                          onChange={(e) => setNewSheetTitle(e.target.value)}
                          placeholder="Mod-Property — รายการอสังหาริมทรัพย์"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white/62 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={executingMutation || loadingSheet}
                      onClick={requestCreateConfirmation}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#1B4332] hover:bg-[#143326] text-white text-xs sm:text-sm font-medium rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>สร้างชีตใหม่และส่งออก {targetProperties.length} โครงการ</span>
                    </button>
                  </div>

                  {/* Option B: Link Existing Google Sheet */}
                  <form
                    onSubmit={(e) => void handleLinkExistingSubmit(e)}
                    className="ios-glass-panel rounded-2xl p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-xl bg-teal-600/14 text-teal-800 flex items-center justify-center shrink-0">
                          <Link2 className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-zinc-900">
                            เชื่อมโยงไฟล์ Google Sheets ที่มีอยู่
                          </h3>
                          <p className="text-[11px] text-zinc-600">
                            วางลิงก์ URL หรือรหัสสเปรดชีตเพื่อดึงแท็บและซิงค์ข้อมูล
                          </p>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="existing-sheet-url-input"
                          className="block text-xs font-medium text-zinc-800 mb-1"
                        >
                          ลิงก์ URL หรือ Spreadsheet ID
                        </label>
                        <input
                          id="existing-sheet-url-input"
                          type="text"
                          value={sheetUrlInput}
                          onChange={(e) => setSheetUrlInput(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white/62 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={!sheetUrlInput.trim() || loadingSheet}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-white/75 hover:bg-white border border-white/85 text-zinc-900 text-xs sm:text-sm font-medium rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {loadingSheet ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-[#1B4332]" />
                          <span>กำลังเชื่อมต่อไฟล์...</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-4 h-4 text-[#1B4332]" />
                          <span>เชื่อมต่อไฟล์ Google Sheets นี้</span>
                        </>
                      )}
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
