import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Table2,
  Unlink,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { PropertyFormInput } from '../hooks/useModPropertyData';
import {
  formatThaiLandArea,
  formatTHB,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyAdminSecret,
  type PropertyListing,
  type ViewingInquiry,
} from '../types/property';
import {
  createModPropertySpreadsheet,
  extractSpreadsheetId,
  fetchSheetRowsForImport,
  fetchSheetValues,
  fetchSpreadsheetMetadata,
  INQUIRIES_TAB_TITLE,
  MOD_PROPERTY_SHEET_HEADERS,
  PROPERTIES_TAB_TITLE,
  scanNewPropertiesFromSheetRows,
  SheetsAuthExpiredError,
  syncAllDataToSpreadsheet,
  syncInquiriesToSheet,
  syncPropertiesToSheet,
  writeBackImportedCodesToSheet,
  type ParsedSheetImportRow,
  type SheetImportScanResult,
  type SheetPreviewData,
  type SheetRowCodeWriteback,
  type SpreadsheetMetadata,
} from '../utils/googleSheets';

const SAVED_SHEET_KEY = 'mod_property_linked_sheet_v1';

interface SavedSheetPreference {
  spreadsheetId: string;
  sheetTitle: string;
}

export type GoogleSheetsModalMode = 'overview' | 'import';

interface ImportedPropertySummary {
  id: string;
  productCode: string;
  title: string;
  sheetRowNumber: number;
}

interface GoogleSheetsModalProps {
  isOpen: boolean;
  initialMode?: GoogleSheetsModalMode;
  onClose: () => void;
  allProperties: PropertyListing[];
  filteredProperties: PropertyListing[];
  inquiries: ViewingInquiry[];
  loadAdminProjectSecret?: (propertyId: string) => Promise<PropertyAdminSecret | null>;
  onImportProperty?: (input: PropertyFormInput) => Promise<{ id: string; productCode: string }>;
  onOpenImportedProperty?: (propertyId: string) => void;
  onLinkedStateChange?: (linked: boolean) => void;
}

type ExportScope = 'all' | 'filtered';
type ImportVisibilityMode = 'hidden' | 'sheet';
type PendingConfirmAction =
  | { type: 'create'; title: string; propertyCount: number; inquiryCount: number }
  | {
      type: 'sync-all';
      spreadsheetTitle: string;
      propertyCount: number;
      inquiryCount: number;
    }
  | {
      type: 'sync-properties';
      spreadsheetTitle: string;
      sheetTitle: string;
      propertyCount: number;
    }
  | {
      type: 'sync-inquiries';
      spreadsheetTitle: string;
      sheetTitle: string;
      inquiryCount: number;
    }
  | {
      type: 'import-properties';
      spreadsheetTitle: string;
      sheetTitle: string;
      rows: ParsedSheetImportRow[];
      visibilityMode: ImportVisibilityMode;
      writeBackToSheet: boolean;
      codeColumnLetter: string;
      linkColumnLetter: string | null;
    }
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
  initialMode = 'overview',
  onClose,
  allProperties,
  filteredProperties,
  inquiries,
  loadAdminProjectSecret,
  onImportProperty,
  onOpenImportedProperty,
  onLinkedStateChange,
}: GoogleSheetsModalProps) {
  const {
    user,
    userPublic,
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
  const [newSheetTitle, setNewSheetTitle] = useState(
    'Mod-Property — ข้อมูลโครงการและนัดชมทั้งหมด'
  );
  const [exportScope, setExportScope] = useState<ExportScope>('all');

  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [previewData, setPreviewData] = useState<SheetPreviewData | null>(null);

  const [loadingSheet, setLoadingSheet] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [executingMutation, setExecutingMutation] = useState(false);

  // Import-from-Sheets state
  const [importPanelOpen, setImportPanelOpen] = useState(false);
  const [scanningImport, setScanningImport] = useState(false);
  const [scanResult, setScanResult] = useState<SheetImportScanResult | null>(null);
  const [selectedImportRows, setSelectedImportRows] = useState<Set<number>>(new Set());
  const [importVisibilityMode, setImportVisibilityMode] = useState<ImportVisibilityMode>('hidden');
  const [writeBackCodes, setWriteBackCodes] = useState(true);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [importedSummaries, setImportedSummaries] = useState<ImportedPropertySummary[]>([]);
  const [showBotGuide, setShowBotGuide] = useState(false);
  const [copiedHeaders, setCopiedHeaders] = useState(false);
  const autoScannedSessionRef = useRef(false);

  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const targetProperties = exportScope === 'filtered' ? filteredProperties : allProperties;
  const defaultSellerName =
    userPublic?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Mod-Property';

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

  const scanSheetForNewListings = useCallback(
    async (token: string, meta: SpreadsheetMetadata, explicitTab?: string) => {
      const hasDefaultPropTab = meta.sheets.some((s) => s.title === PROPERTIES_TAB_TITLE);
      const tabToScan =
        explicitTab ||
        (selectedTab && selectedTab !== INQUIRIES_TAB_TITLE
          ? selectedTab
          : hasDefaultPropTab
          ? PROPERTIES_TAB_TITLE
          : meta.sheets[0]?.title || '');

      if (!tabToScan) return;

      setImportPanelOpen(true);
      setScanningImport(true);
      setErrorMsg(null);
      setPendingConfirm(null);

      try {
        const rawRows = await fetchSheetRowsForImport(token, meta.spreadsheetId, tabToScan, 1000);
        const result = scanNewPropertiesFromSheetRows(
          rawRows,
          tabToScan,
          allProperties,
          defaultSellerName
        );
        setScanResult(result);
        // Auto-select valid non-duplicate rows so Admin can review and uncheck if needed
        const defaultSelected = new Set<number>(
          result.newRows
            .filter((r) => r.validationErrors.length === 0 && !r.isPossibleDuplicate)
            .map((r) => r.sheetRowNumber)
        );
        setSelectedImportRows(defaultSelected);
      } catch (err) {
        if (err instanceof SheetsAuthExpiredError) {
          clearSheetsAccessToken();
        }
        setErrorMsg(
          err instanceof Error ? err.message : 'ไม่สามารถสแกนแถวประกาศใหม่จาก Google Sheets ได้'
        );
      } finally {
        setScanningImport(false);
      }
    },
    [allProperties, clearSheetsAccessToken, defaultSellerName, selectedTab]
  );

  useEffect(() => {
    if (!isOpen || !sheetsAccessToken || metadata || !savedPref?.spreadsheetId) return;
    void loadSpreadsheet(sheetsAccessToken, savedPref.spreadsheetId, savedPref.sheetTitle);
  }, [isOpen, sheetsAccessToken, metadata, savedPref, loadSpreadsheet]);

  useEffect(() => {
    if (!isOpen) {
      setPendingConfirm(null);
      setErrorMsg(null);
      setSuccessMsg(null);
      setImportProgress(null);
      autoScannedSessionRef.current = false;
      return;
    }
    if (
      initialMode === 'import' &&
      sheetsAccessToken &&
      metadata &&
      !autoScannedSessionRef.current
    ) {
      autoScannedSessionRef.current = true;
      void scanSheetForNewListings(sheetsAccessToken, metadata);
    }
  }, [isOpen, initialMode, sheetsAccessToken, metadata, scanSheetForNewListings]);

  const fetchAdminSecretsMap = useCallback(
    async (propsList: PropertyListing[]): Promise<Record<string, PropertyAdminSecret | null>> => {
      if (!loadAdminProjectSecret || propsList.length === 0) return {};
      const entries = await Promise.all(
        propsList.map(async (p) => {
          try {
            const secret = await loadAdminProjectSecret(p.id);
            return [p.id, secret] as const;
          } catch {
            return [p.id, null] as const;
          }
        })
      );
      return Object.fromEntries(entries);
    },
    [loadAdminProjectSecret]
  );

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
    setImportPanelOpen(false);
    setScanResult(null);
    setSelectedImportRows(new Set());
    setImportedSummaries([]);
    setErrorMsg(null);
    setSuccessMsg('ยกเลิกการเชื่อมโยงไฟล์ Google Sheets เรียบร้อยแล้ว');
  }

  function toggleImportRowSelection(sheetRowNumber: number) {
    setSelectedImportRows((prev) => {
      const next = new Set(prev);
      if (next.has(sheetRowNumber)) {
        next.delete(sheetRowNumber);
      } else {
        next.add(sheetRowNumber);
      }
      return next;
    });
  }

  function handleSelectAllValidImportRows() {
    if (!scanResult) return;
    const validRowNums = scanResult.newRows
      .filter((r) => r.validationErrors.length === 0)
      .map((r) => r.sheetRowNumber);
    const allSelected =
      validRowNums.length > 0 && validRowNums.every((n) => selectedImportRows.has(n));
    if (allSelected) {
      setSelectedImportRows(new Set());
    } else {
      setSelectedImportRows(new Set(validRowNums));
    }
  }

  function requestImportConfirmation() {
    if (!metadata || !scanResult || !onImportProperty) return;
    const chosenRows = scanResult.newRows.filter(
      (r) => selectedImportRows.has(r.sheetRowNumber) && r.validationErrors.length === 0
    );
    if (chosenRows.length === 0) {
      setErrorMsg('กรุณาเลือกอย่างน้อย 1 แถวที่ข้อมูลถูกต้องเพื่อนำเข้า');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'import-properties',
      spreadsheetTitle: metadata.title,
      sheetTitle: scanResult.sheetTitle,
      rows: chosenRows,
      visibilityMode: importVisibilityMode,
      writeBackToSheet: writeBackCodes,
      codeColumnLetter: scanResult.codeColumnLetter,
      linkColumnLetter: scanResult.linkColumnLetter,
    });
  }

  async function handleCopyBotHeaders() {
    const headerLine = [...MOD_PROPERTY_SHEET_HEADERS, 'รายละเอียด', 'ลิงก์รูปภาพ', 'จุดเด่น'].join(
      '\t'
    );
    try {
      await navigator.clipboard.writeText(headerLine);
      setCopiedHeaders(true);
      setTimeout(() => setCopiedHeaders(false), 2000);
    } catch {
      setErrorMsg('ไม่สามารถคัดลอกหัวตารางอัตโนมัติได้ กรุณาคัดลอกจากตารางตัวอย่าง');
    }
  }

  function requestCreateConfirmation() {
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'create',
      title: newSheetTitle.trim() || 'Mod-Property — ข้อมูลโครงการและนัดชมทั้งหมด',
      propertyCount: targetProperties.length,
      inquiryCount: inquiries.length,
    });
  }

  function requestSyncAllConfirmation() {
    if (!metadata) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'sync-all',
      spreadsheetTitle: metadata.title,
      propertyCount: targetProperties.length,
      inquiryCount: inquiries.length,
    });
  }

  function requestSyncPropertiesConfirmation() {
    if (!metadata || !selectedTab) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'sync-properties',
      spreadsheetTitle: metadata.title,
      sheetTitle: selectedTab,
      propertyCount: targetProperties.length,
    });
  }

  function requestSyncInquiriesConfirmation() {
    if (!metadata || !selectedTab) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setPendingConfirm({
      type: 'sync-inquiries',
      spreadsheetTitle: metadata.title,
      sheetTitle: selectedTab,
      inquiryCount: inquiries.length,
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
        const secretsMap = await fetchAdminSecretsMap(targetProperties);
        const result = await createModPropertySpreadsheet(
          sheetsAccessToken,
          action.title,
          targetProperties,
          inquiries,
          appBaseUrl,
          secretsMap
        );
        const firstTab = result.metadata.sheets[0]?.title || PROPERTIES_TAB_TITLE;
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
          `สร้างไฟล์ "${result.metadata.title}" พร้อมอัปเดตข้อมูลโครงการ ${targetProperties.length} รายการ (รวมข้อมูลเจ้าของทรัพย์ Admin) และรายการนัดชม ${inquiries.length} รายการลง 2 แท็บเรียบร้อยแล้ว`
        );
        await loadPreviewForTab(sheetsAccessToken, result.metadata.spreadsheetId, firstTab);
      } else if (action.type === 'sync-all' && metadata) {
        const secretsMap = await fetchAdminSecretsMap(targetProperties);
        const result = await syncAllDataToSpreadsheet(
          sheetsAccessToken,
          metadata,
          targetProperties,
          inquiries,
          appBaseUrl,
          secretsMap
        );
        setMetadata(result.metadata);
        const nextPreviewTab =
          selectedTab === INQUIRIES_TAB_TITLE ? INQUIRIES_TAB_TITLE : PROPERTIES_TAB_TITLE;
        setSelectedTab(nextPreviewTab);
        const nextPref: SavedSheetPreference = {
          spreadsheetId: result.metadata.spreadsheetId,
          sheetTitle: nextPreviewTab,
        };
        setSavedPref(nextPref);
        savePreference(nextPref);
        setPendingConfirm(null);
        setSuccessMsg(
          `อัปเดตข้อมูลทั้งหมดสำเร็จ: โครงการ ${targetProperties.length} รายการ (แท็บ "${PROPERTIES_TAB_TITLE}") และรายการนัดชม ${inquiries.length} รายการ (แท็บ "${INQUIRIES_TAB_TITLE}")`
        );
        await loadPreviewForTab(
          sheetsAccessToken,
          result.metadata.spreadsheetId,
          nextPreviewTab
        );
      } else if (action.type === 'sync-properties' && metadata) {
        const secretsMap = await fetchAdminSecretsMap(targetProperties);
        await syncPropertiesToSheet(
          sheetsAccessToken,
          metadata.spreadsheetId,
          action.sheetTitle,
          targetProperties,
          appBaseUrl,
          secretsMap
        );
        setPendingConfirm(null);
        setSuccessMsg(
          `อัปเดตข้อมูลโครงการ ${targetProperties.length} รายการ (23 คอลัมน์รวมข้อมูล Admin) ไปยังแท็บ "${action.sheetTitle}" เรียบร้อยแล้ว`
        );
        await loadPreviewForTab(sheetsAccessToken, metadata.spreadsheetId, action.sheetTitle);
      } else if (action.type === 'sync-inquiries' && metadata) {
        await syncInquiriesToSheet(
          sheetsAccessToken,
          metadata.spreadsheetId,
          action.sheetTitle,
          inquiries,
          allProperties
        );
        setPendingConfirm(null);
        setSuccessMsg(
          `อัปเดตรายการนัดชมโครงการ ${inquiries.length} รายการ (16 คอลัมน์) ไปยังแท็บ "${action.sheetTitle}" เรียบร้อยแล้ว`
        );
        await loadPreviewForTab(sheetsAccessToken, metadata.spreadsheetId, action.sheetTitle);
      } else if (action.type === 'import-properties' && metadata && onImportProperty) {
        const cleanBase = appBaseUrl.split('?')[0];
        const createdList: ImportedPropertySummary[] = [];
        const writebacks: SheetRowCodeWriteback[] = [];
        const failedRows: string[] = [];

        setImportProgress({ current: 0, total: action.rows.length });

        for (let idx = 0; idx < action.rows.length; idx++) {
          const row = action.rows[idx];
          setImportProgress({ current: idx + 1, total: action.rows.length });

          const finalInput: PropertyFormInput = {
            ...row.input,
            visibility:
              action.visibilityMode === 'hidden' ? 'hidden' : row.sheetVisibility,
          };

          try {
            const { id, productCode } = await onImportProperty(finalInput);
            createdList.push({
              id,
              productCode,
              title: finalInput.title,
              sheetRowNumber: row.sheetRowNumber,
            });
            writebacks.push({
              sheetRowNumber: row.sheetRowNumber,
              productCode,
              propertyUrl: cleanBase
                ? `${cleanBase}?property=${encodeURIComponent(id)}`
                : undefined,
            });
          } catch (rowErr) {
            const reason =
              rowErr instanceof Error ? rowErr.message : 'บันทึกไม่สำเร็จ';
            failedRows.push(`แถวที่ ${row.sheetRowNumber} (${row.input.title}): ${reason}`);
          }
        }

        let writebackNote = '';
        if (action.writeBackToSheet && writebacks.length > 0) {
          try {
            await writeBackImportedCodesToSheet(
              sheetsAccessToken,
              metadata.spreadsheetId,
              action.sheetTitle,
              action.codeColumnLetter,
              action.linkColumnLetter,
              writebacks
            );
            writebackNote = ` และเขียนรหัส Po-XX กลับลงคอลัมน์ ${action.codeColumnLetter} ใน Google Sheets แล้ว`;
          } catch (wbErr) {
            if (wbErr instanceof SheetsAuthExpiredError) {
              clearSheetsAccessToken();
            }
            writebackNote =
              ' (สร้างประกาศในเว็บสำเร็จ แต่ไม่สามารถเขียนรหัสกลับลง Google Sheets ได้ — กด "อัปเดตทั้งหมดลง Google Sheets" เพื่อซิงค์รหัสอีกครั้ง)';
          }
        }

        setPendingConfirm(null);
        setImportProgress(null);

        if (createdList.length > 0) {
          setImportedSummaries((prev) => [...createdList, ...prev]);
          const importedRowNumSet = new Set(createdList.map((c) => c.sheetRowNumber));
          setScanResult((prev) =>
            prev
              ? {
                  ...prev,
                  skippedWithCodeCount: prev.skippedWithCodeCount + createdList.length,
                  newRows: prev.newRows.filter((r) => !importedRowNumSet.has(r.sheetRowNumber)),
                }
              : null
          );
          setSelectedImportRows((prev) => {
            const next = new Set(prev);
            for (const rowNum of importedRowNumSet) next.delete(rowNum);
            return next;
          });

          const visLabel =
            action.visibilityMode === 'hidden'
              ? 'สถานะ "ซ่อนประกาศ (ฉบับร่าง)" เพื่อให้ Admin ตรวจสอบก่อนเผยแพร่'
              : 'ตามสถานะการแสดงผลในชีต';

          setSuccessMsg(
            `นำเข้าประกาศใหม่สำเร็จ ${createdList.length} รายการ (${createdList
              .map((c) => c.productCode)
              .join(', ')}) โดยตั้งค่าเป็น ${visLabel}${writebackNote}`
          );

          if (sheetsAccessToken) {
            await loadPreviewForTab(
              sheetsAccessToken,
              metadata.spreadsheetId,
              selectedTab || action.sheetTitle
            );
          }
        }

        if (failedRows.length > 0) {
          setErrorMsg(`มี ${failedRows.length} แถวที่นำเข้าไม่สำเร็จ: ${failedRows.join(' | ')}`);
        }
      }
    } catch (err) {
      if (err instanceof SheetsAuthExpiredError) {
        clearSheetsAccessToken();
      }
      setPendingConfirm(null);
      setImportProgress(null);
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
                เชื่อมโยงและอัปเดตข้อมูลลง Google Sheets
              </h2>
              <p className="text-xs text-zinc-600 truncate">
                ซิงค์ครบทุกข้อมูล: โครงการ + ข้อมูลเจ้าของทรัพย์ (Admin) + รายการนัดชมโครงการทั้งหมด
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
                  เชื่อมต่อด้วยบัญชี Google ของคุณเพื่อสร้างไฟล์และอัปเดตข้อมูลทั้งหมด ทั้งรายการโครงการ
                  ({allProperties.length} รายการ รวมข้อมูลเจ้าของทรัพย์ Admin) และรายการนัดชมโครงการ
                  ({inquiries.length} รายการ)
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
                      พร้อมอัปเดตโครงการ {targetProperties.length} รายการ (23 คอลัมน์รวมข้อมูล Admin) และรายการนัดชม {inquiries.length} รายการ (16 คอลัมน์)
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
                          ? 'ยืนยันการสร้างไฟล์ Google Sheets ใหม่และส่งออกข้อมูลทั้งหมด?'
                          : pendingConfirm.type === 'sync-all'
                          ? 'ยืนยันการอัปเดตข้อมูลทั้งหมดลง Google Sheets?'
                          : pendingConfirm.type === 'sync-inquiries'
                          ? 'ยืนยันการอัปเดตรายการนัดชมโครงการลง Google Sheets?'
                          : pendingConfirm.type === 'import-properties'
                          ? `ยืนยันการนำเข้าประกาศใหม่ ${pendingConfirm.rows.length} รายการจาก Google Sheets?`
                          : 'ยืนยันการอัปเดตข้อมูลโครงการลง Google Sheets?'}
                      </h4>
                      <p className="text-xs text-zinc-700 leading-relaxed">
                        {pendingConfirm.type === 'create' ? (
                          <>
                            ระบบจะสร้างไฟล์สเปรดชีตชื่อ{' '}
                            <strong className="text-zinc-900">&ldquo;{pendingConfirm.title}&rdquo;</strong>{' '}
                            พร้อม 2 แท็บ คือ{' '}
                            <strong className="text-zinc-900">&ldquo;{PROPERTIES_TAB_TITLE}&rdquo;</strong>{' '}
                            ({pendingConfirm.propertyCount} โครงการ รวมข้อมูลเจ้าของทรัพย์ Admin) และ{' '}
                            <strong className="text-zinc-900">&ldquo;{INQUIRIES_TAB_TITLE}&rdquo;</strong>{' '}
                            ({pendingConfirm.inquiryCount} รายการนัดชม)
                          </>
                        ) : pendingConfirm.type === 'sync-all' ? (
                          <>
                            ระบบจะอัปเดตไฟล์{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.spreadsheetTitle}&rdquo;
                            </strong>{' '}
                            ทั้ง 2 แท็บ (สร้างแท็บอัตโนมัติหากยังไม่มี) ได้แก่{' '}
                            <strong className="text-zinc-900">&ldquo;{PROPERTIES_TAB_TITLE}&rdquo;</strong>{' '}
                            ({pendingConfirm.propertyCount} โครงการ คอลัมน์ A–W รวมข้อมูลเจ้าของทรัพย์ Admin) และ{' '}
                            <strong className="text-zinc-900">&ldquo;{INQUIRIES_TAB_TITLE}&rdquo;</strong>{' '}
                            ({pendingConfirm.inquiryCount} รายการนัดชม คอลัมน์ A–P)
                          </>
                        ) : pendingConfirm.type === 'sync-inquiries' ? (
                          <>
                            ระบบจะล้างข้อมูลเดิมในคอลัมน์ A–P ของแท็บ{' '}
                            <strong className="text-zinc-900">&ldquo;{pendingConfirm.sheetTitle}&rdquo;</strong>{' '}
                            ในไฟล์{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.spreadsheetTitle}&rdquo;
                            </strong>{' '}
                            และเขียนทับด้วยรายการนัดชมจำนวน{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.inquiryCount} รายการ
                            </strong>{' '}
                            (+ 1 แถวหัวตาราง)
                          </>
                        ) : pendingConfirm.type === 'import-properties' ? (
                          <>
                            ระบบจะสร้างประกาศขายใหม่จำนวน{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.rows.length} รายการ
                            </strong>{' '}
                            เข้าสู่ Mod-Property พร้อมรันรหัส <strong className="text-zinc-900">Po-XX</strong>{' '}
                            อัตโนมัติ โดยตั้งค่าเริ่มต้นเป็น{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.visibilityMode === 'hidden'
                                ? 'ซ่อนประกาศ (ฉบับร่างเพื่อตรวจสอบก่อนเผยแพร่)'
                                : 'ตามค่าการแสดงผลในชีต'}
                            </strong>
                            {pendingConfirm.writeBackToSheet ? (
                              <>
                                {' '}และจะเขียนรหัสสินค้าลงคอลัมน์{' '}
                                <strong className="text-zinc-900">{pendingConfirm.codeColumnLetter}</strong>
                                {pendingConfirm.linkColumnLetter
                                  ? ` และลิงก์โครงการลงคอลัมน์ ${pendingConfirm.linkColumnLetter}`
                                  : ''}{' '}
                                ในแท็บ{' '}
                                <strong className="text-zinc-900">
                                  &ldquo;{pendingConfirm.sheetTitle}&rdquo;
                                </strong>{' '}
                                ของไฟล์{' '}
                                <strong className="text-zinc-900">
                                  &ldquo;{pendingConfirm.spreadsheetTitle}&rdquo;
                                </strong>{' '}
                                เพื่อป้องกันการนำเข้าซ้ำ
                              </>
                            ) : (
                              ' (โดยไม่แก้ไขข้อมูลในไฟล์ Google Sheets)'
                            )}
                          </>
                        ) : (
                          <>
                            ระบบจะล้างข้อมูลเดิมในคอลัมน์ A–W ของแท็บ{' '}
                            <strong className="text-zinc-900">&ldquo;{pendingConfirm.sheetTitle}&rdquo;</strong>{' '}
                            ในไฟล์{' '}
                            <strong className="text-zinc-900">
                              &ldquo;{pendingConfirm.spreadsheetTitle}&rdquo;
                            </strong>{' '}
                            และเขียนทับด้วยข้อมูลโครงการจำนวน{' '}
                            <strong className="text-zinc-900">
                              {pendingConfirm.propertyCount} รายการ
                            </strong>{' '}
                            (รวมข้อมูลเจ้าของทรัพย์และบันทึกพิเศษ Admin + 1 แถวหัวตาราง)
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
                          <span>
                            {importProgress
                              ? `กำลังนำเข้า ${importProgress.current}/${importProgress.total} รายการ...`
                              : 'กำลังดำเนินการ...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {pendingConfirm.type === 'create'
                              ? 'ยืนยันสร้างไฟล์และส่งออกทั้งหมด'
                              : pendingConfirm.type === 'sync-all'
                              ? 'ยืนยันอัปเดตข้อมูลทั้งหมด (2 แท็บ)'
                              : pendingConfirm.type === 'import-properties'
                              ? `ยืนยันนำเข้า ${pendingConfirm.rows.length} รายการ`
                              : 'ยืนยันการอัปเดตข้อมูล'}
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

                  {/* Primary Action Banners: Import from Bot & Full Sync Out */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* Import New Listings From Google Sheets (Bot Workflow) */}
                    {onImportProperty && (
                      <div className="bg-gradient-to-br from-teal-50/90 to-emerald-50/75 border border-teal-700/20 rounded-2xl p-4 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-[#11362E] flex items-center gap-1.5">
                            <Download className="w-4 h-4 text-teal-700 shrink-0" />
                            <span>นำเข้าประกาศใหม่จาก Google Sheets</span>
                          </p>
                          <p className="text-[11px] text-zinc-700 leading-relaxed">
                            ดึงเฉพาะแถวที่บอทเพิ่มใหม่ (คอลัมน์ &ldquo;รหัสสินค้า&rdquo; ยังว่าง) มาตรวจสอบก่อนสร้างประกาศพร้อมรันรหัส{' '}
                            <strong className="text-zinc-900">Po-XX</strong> อัตโนมัติ
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={scanningImport || executingMutation}
                            onClick={() =>
                              void scanSheetForNewListings(sheetsAccessToken, metadata)
                            }
                            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-teal-800 hover:bg-teal-900 text-white rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            {scanningImport ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>กำลังสแกนแถวใหม่...</span>
                              </>
                            ) : (
                              <>
                                <Download className="w-3.5 h-3.5" />
                                <span>นำเข้าประกาศใหม่จาก Google Sheets</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowBotGuide((prev) => !prev)}
                            className="inline-flex items-center gap-1 px-2.5 py-2 text-[11px] font-medium text-teal-900 hover:bg-white/70 rounded-xl transition-colors cursor-pointer"
                          >
                            <Bot className="w-3.5 h-3.5" />
                            <span>คู่มือบอท</span>
                            {showBotGuide ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Full-Sync Out Banner */}
                    <div className="bg-[#DCF4EC]/70 border border-[#1B4332]/20 rounded-2xl p-4 flex flex-col justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[#143326] flex items-center gap-1.5">
                          <Layers className="w-4 h-4 text-[#1B4332] shrink-0" />
                          <span>อัปเดตข้อมูลทั้งหมดลง Google Sheets</span>
                        </p>
                        <p className="text-[11px] text-zinc-700 leading-relaxed">
                          ซิงค์ทั้งแท็บ &ldquo;{PROPERTIES_TAB_TITLE}&rdquo; ({targetProperties.length} โครงการ + ข้อมูล Admin) และแท็บ &ldquo;{INQUIRIES_TAB_TITLE}&rdquo; ({inquiries.length} นัดชม)
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          disabled={executingMutation}
                          onClick={requestSyncAllConfirmation}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-[#1B4332] hover:bg-[#143326] text-white rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>อัปเดตทั้งหมดลง Google Sheets</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Collapsible Bot Configuration Guide */}
                  {showBotGuide && (
                    <div className="bg-white/75 backdrop-blur-md border border-teal-700/20 rounded-2xl p-4 space-y-2.5 text-xs text-zinc-700">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-zinc-900 flex items-center gap-1.5">
                          <Bot className="w-4 h-4 text-teal-700 shrink-0" />
                          <span>วิธีตั้งค่าบอท (LINE Bot / n8n / Make / AI Agent) เพื่อเพิ่มประกาศใหม่</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => void handleCopyBotHeaders()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-teal-50 hover:bg-teal-100 text-teal-900 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                        >
                          {copiedHeaders ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#0F9D58]" />
                              <span>คัดลอกหัวตารางแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>คัดลอกหัวตาราง (A–Z)</span>
                            </>
                          )}
                        </button>
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed text-zinc-700">
                        <li>
                          ให้บอทเพิ่มแถวใหม่ต่อท้ายในแท็บ{' '}
                          <strong className="text-zinc-900">&ldquo;{PROPERTIES_TAB_TITLE}&rdquo;</strong>{' '}
                          โดย <strong className="text-teal-900">เว้นคอลัมน์ A (รหัสสินค้า) ว่างไว้</strong>
                        </li>
                        <li>
                          ใส่ข้อมูลอย่างน้อยคอลัมน์ <strong className="text-zinc-900">B (ชื่อโครงการ)</strong> — ส่วนคอลัมน์อื่น เช่น ประเภท (C), ราคาขาย (F), ราคาขายต่อไร่ (G), ตร.ม. (H), ขนาดที่ดิน เช่น &ldquo;2 ไร่ 1 งาน 50 ตร.ว.&rdquo; (I), ตร.ว. (J), อำเภอ (N), จังหวัด (O), พิกัด Lat/Lng (R–S) และข้อมูลเจ้าของ Admin (U–W) กรอกเพิ่มได้ตามต้องการ
                        </li>
                        <li>
                          สามารถเพิ่มคอลัมน์เสริมท้ายตารางได้: <strong className="text-zinc-900">X = รายละเอียด</strong>,{' '}
                          <strong className="text-zinc-900">Y = ลิงก์รูปภาพ</strong> (คั่นหลายลิงก์ด้วยลูกน้ำ),{' '}
                          <strong className="text-zinc-900">Z = จุดเด่น</strong> (คั่นด้วยลูกน้ำ)
                        </li>
                        <li>
                          เมื่อบอทเพิ่มแถวแล้ว กดปุ่ม{' '}
                          <strong className="text-zinc-900">&ldquo;นำเข้าประกาศใหม่จาก Google Sheets&rdquo;</strong>{' '}
                          เพื่อตรวจสอบและรันรหัส <strong className="text-zinc-900">Po-XX</strong> พร้อมเขียนรหัสกลับลงคอลัมน์ A อัตโนมัติ
                        </li>
                      </ol>
                    </div>
                  )}

                  {/* Newly Imported Properties Quick Links */}
                  {importedSummaries.length > 0 && (
                    <div className="bg-emerald-50/85 border border-emerald-300/70 rounded-2xl p-4 space-y-2.5">
                      <p className="text-xs font-semibold text-[#143326]">
                        ประกาศที่เพิ่งนำเข้าสำเร็จ ({importedSummaries.length} รายการ) — กดเพื่อตรวจสอบ แก้ไข หรือเปิดเผยแพร่:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {importedSummaries.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => onOpenImportedProperty?.(item.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white hover:bg-emerald-100/60 border border-emerald-200 text-zinc-900 rounded-xl shadow-2xs transition-colors cursor-pointer"
                          >
                            <span className="font-mono font-semibold text-[#1B4332]">
                              {item.productCode}
                            </span>
                            <span className="max-w-[180px] truncate">{item.title}</span>
                            <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Import Review Panel */}
                  {importPanelOpen && onImportProperty && (
                    <div className="bg-white/75 backdrop-blur-md border border-teal-800/20 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-teal-900/10 pb-3">
                        <div className="space-y-0.5">
                          <h4 className="text-sm font-semibold text-zinc-900 flex items-center gap-2">
                            <Download className="w-4 h-4 text-teal-700 shrink-0" />
                            <span>ตรวจสอบรายการประกาศใหม่จาก Google Sheets</span>
                          </h4>
                          {scanResult && (
                            <p className="text-[11px] text-zinc-600">
                              สแกนแท็บ <strong className="text-zinc-900">&ldquo;{scanResult.sheetTitle}&rdquo;</strong>{' '}
                              พบแถวใหม่ที่ยังไม่มีรหัส{' '}
                              <strong className="text-teal-800">{scanResult.newRows.length} รายการ</strong>{' '}
                              (ข้ามแถวที่มีรหัสแล้ว {scanResult.skippedWithCodeCount} รายการ จากทั้งหมด {scanResult.totalDataRows} แถว)
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            aria-label="เลือกแท็บที่จะสแกนประกาศใหม่"
                            value={scanResult?.sheetTitle || selectedTab}
                            disabled={scanningImport || executingMutation}
                            onChange={(e) =>
                              void scanSheetForNewListings(
                                sheetsAccessToken,
                                metadata,
                                e.target.value
                              )
                            }
                            className="px-2.5 py-1.5 text-xs font-medium bg-white border border-stone-200 rounded-xl text-zinc-900 focus:outline-none focus:border-teal-700"
                          >
                            {metadata.sheets.map((s) => (
                              <option key={s.sheetId} value={s.title}>
                                แท็บ: {s.title}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={scanningImport || executingMutation}
                            onClick={() =>
                              void scanSheetForNewListings(
                                sheetsAccessToken,
                                metadata,
                                scanResult?.sheetTitle
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white hover:bg-stone-50 border border-stone-200 text-zinc-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${scanningImport ? 'animate-spin' : ''}`}
                            />
                            <span>สแกนใหม่</span>
                          </button>
                          <button
                            type="button"
                            aria-label="ปิดหน้าต่างตรวจสอบการนำเข้า"
                            onClick={() => setImportPanelOpen(false)}
                            className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-stone-100 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {scanningImport ? (
                        <div className="py-8 flex items-center justify-center gap-2.5 text-xs text-zinc-600">
                          <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
                          <span>กำลังตรวจสอบแถวที่ยังไม่มีรหัสประกาศใน Google Sheets...</span>
                        </div>
                      ) : !scanResult || scanResult.newRows.length === 0 ? (
                        <div className="bg-stone-50/90 border border-stone-200/80 rounded-xl p-5 text-center space-y-2">
                          <p className="text-xs font-semibold text-zinc-900">
                            ยังไม่พบแถวประกาศใหม่ที่เว้นว่างคอลัมน์ &ldquo;รหัสสินค้า&rdquo;
                          </p>
                          <p className="text-[11px] text-zinc-600 max-w-lg mx-auto leading-relaxed">
                            หากให้บอทหรือทีมงานเพิ่มข้อมูลประกาศใหม่ลงในแท็บ{' '}
                            <strong>&ldquo;{scanResult?.sheetTitle || PROPERTIES_TAB_TITLE}&rdquo;</strong>{' '}
                            โดยเว้นคอลัมน์ A (รหัสสินค้า) ว่างไว้ จากนั้นกด &ldquo;สแกนใหม่&rdquo; รายการใหม่จะปรากฏที่นี่ให้ตรวจสอบก่อนขึ้นเว็บทันที
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Import Settings: Draft Visibility & Po-XX Writeback */}
                          <div className="bg-teal-50/60 border border-teal-200/70 rounded-xl p-3.5 space-y-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <span className="text-xs font-medium text-zinc-800">
                                การแสดงผลหลังนำเข้า:
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setImportVisibilityMode('hidden')}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                                    importVisibilityMode === 'hidden'
                                      ? 'bg-teal-800 text-white border-teal-800 shadow-2xs'
                                      : 'bg-white text-zinc-700 border-stone-200 hover:bg-stone-50'
                                  }`}
                                >
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>ซ่อนประกาศไว้ก่อน (ตรวจสอบก่อนขึ้นเว็บ — แนะนำ)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setImportVisibilityMode('sheet')}
                                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                                    importVisibilityMode === 'sheet'
                                      ? 'bg-[#1B4332] text-white border-[#1B4332] shadow-2xs'
                                      : 'bg-white text-zinc-700 border-stone-200 hover:bg-stone-50'
                                  }`}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>ใช้ตามคอลัมน์ &ldquo;การแสดงผล&rdquo; ในชีต</span>
                                </button>
                              </div>
                            </div>

                            <label className="flex items-start gap-2.5 text-xs text-zinc-800 cursor-pointer pt-1 border-t border-teal-900/10">
                              <input
                                type="checkbox"
                                checked={writeBackCodes}
                                onChange={(e) => setWriteBackCodes(e.target.checked)}
                                className="mt-0.5 rounded border-stone-300 text-teal-800 focus:ring-teal-700"
                              />
                              <span>
                                <strong>เขียนรหัส Po-XX และลิงก์โครงการกลับลง Google Sheets อัตโนมัติ</strong>{' '}
                                <span className="text-[11px] text-zinc-600">
                                  (ลงคอลัมน์ {scanResult.codeColumnLetter}
                                  {scanResult.linkColumnLetter
                                    ? ` และ ${scanResult.linkColumnLetter}`
                                    : ''}{' '}
                                  เพื่อป้องกันไม่ให้นำเข้าแถวเดิมซ้ำในการสแกนรอบถัดไป)
                                </span>
                              </span>
                            </label>
                          </div>

                          {/* Candidate Rows List */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <button
                                type="button"
                                onClick={handleSelectAllValidImportRows}
                                className="font-medium text-teal-800 hover:underline cursor-pointer"
                              >
                                เลือก / ยกเลิกเลือกแถวที่พร้อมนำเข้าทั้งหมด
                              </button>
                              <span className="text-zinc-600 tabular-nums">
                                เลือกแล้ว{' '}
                                <strong className="text-zinc-900">
                                  {
                                    scanResult.newRows.filter(
                                      (r) =>
                                        selectedImportRows.has(r.sheetRowNumber) &&
                                        r.validationErrors.length === 0
                                    ).length
                                  }
                                </strong>{' '}
                                / {scanResult.newRows.length} รายการ
                              </span>
                            </div>

                            <div className="max-h-72 overflow-y-auto divide-y divide-stone-200/80 border border-stone-200 rounded-xl bg-white">
                              {scanResult.newRows.map((row) => {
                                const hasError = row.validationErrors.length > 0;
                                const isChecked =
                                  !hasError && selectedImportRows.has(row.sheetRowNumber);
                                return (
                                  <label
                                    key={row.sheetRowNumber}
                                    className={`flex items-start gap-3 p-3 text-xs transition-colors ${
                                      hasError
                                        ? 'bg-red-50/50 cursor-not-allowed'
                                        : isChecked
                                        ? 'bg-teal-50/45 hover:bg-teal-50/70 cursor-pointer'
                                        : 'hover:bg-stone-50 cursor-pointer'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      disabled={hasError || executingMutation}
                                      checked={isChecked}
                                      onChange={() =>
                                        toggleImportRowSelection(row.sheetRowNumber)
                                      }
                                      className="mt-1 rounded border-stone-300 text-teal-800 focus:ring-teal-700 shrink-0"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <span className="px-1.5 py-0.5 rounded bg-stone-100 text-[10px] font-mono font-semibold text-zinc-600">
                                          แถว {row.sheetRowNumber}
                                        </span>
                                        <span className="font-semibold text-zinc-900 truncate">
                                          {row.input.title || '(ยังไม่ได้ระบุชื่อโครงการ)'}
                                        </span>
                                        <span className="text-[11px] text-zinc-500">
                                          · {PROPERTY_TYPE_LABELS[row.input.propertyType]} ·{' '}
                                          {PROPERTY_STATUS_LABELS[row.input.status]}
                                        </span>
                                        {row.hasAdminSecret && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-900 text-[10px] font-medium">
                                            มีข้อมูลเจ้าของ (Admin)
                                          </span>
                                        )}
                                        {row.isPossibleDuplicate && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                                            ชื่อโครงการซ้ำในระบบ
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-600 tabular-nums">
                                        <span>
                                          ราคา:{' '}
                                          <strong className="text-zinc-900">
                                            {row.input.price > 0
                                              ? formatTHB(row.input.price)
                                              : row.input.pricePerRai
                                              ? `ไร่ละ ${formatTHB(row.input.pricePerRai)}`
                                              : 'สอบถามราคา'}
                                          </strong>
                                          {row.input.price > 0 && row.input.pricePerRai
                                            ? ` (ไร่ละ ${formatTHB(row.input.pricePerRai)})`
                                            : ''}
                                        </span>
                                        <span>
                                          {row.input.areaSqm > 0
                                            ? `พื้นที่: ${row.input.areaSqm.toLocaleString('th-TH')} ตร.ม.${
                                                row.input.landSqw > 0
                                                  ? ` (${formatThaiLandArea(row.input.landSqw)})`
                                                  : ''
                                              }`
                                            : `${row.input.bedrooms} ห้องนอน${
                                                row.input.landSqw > 0
                                                  ? ` · ที่ดิน ${formatThaiLandArea(row.input.landSqw)}`
                                                  : ''
                                              }`}
                                        </span>
                                        <span>
                                          ทำเล: {row.input.district}, {row.input.province}
                                        </span>
                                      </div>

                                      {hasError && (
                                        <p className="text-[11px] font-medium text-red-700">
                                          ไม่สามารถนำเข้าได้: {row.validationErrors.join(' · ')}
                                        </p>
                                      )}

                                      {!hasError && row.warnings.length > 0 && (
                                        <p className="text-[11px] text-amber-800">
                                          หมายเหตุ: {row.warnings.join(' · ')}
                                        </p>
                                      )}
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          {/* Import Action Footer */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                            <p className="text-[11px] text-zinc-600">
                              ระบบจะรันรหัส <strong>Po-XX</strong> ต่อเนื่องจากรหัสล่าสุดให้อัตโนมัติทีละรายการ
                            </p>
                            <button
                              type="button"
                              disabled={
                                executingMutation ||
                                scanResult.newRows.filter(
                                  (r) =>
                                    selectedImportRows.has(r.sheetRowNumber) &&
                                    r.validationErrors.length === 0
                                ).length === 0
                              }
                              onClick={requestImportConfirmation}
                              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium bg-teal-800 hover:bg-teal-900 text-white rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>
                                นำเข้าที่เลือก (
                                {
                                  scanResult.newRows.filter(
                                    (r) =>
                                      selectedImportRows.has(r.sheetRowNumber) &&
                                      r.validationErrors.length === 0
                                  ).length
                                }{' '}
                                รายการ) และรันรหัส Po-XX
                              </span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Sheet Tab Picker & Per-Tab Sync Actions */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-white/60">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="google-sheet-tab-select"
                        className="text-xs font-medium text-zinc-700 whitespace-nowrap"
                      >
                        ดูตัวอย่างแท็บ:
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

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!selectedTab || executingMutation}
                        onClick={requestSyncPropertiesConfirmation}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/75 hover:bg-white border border-white/85 text-zinc-900 rounded-xl shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F9D58]" />
                        <span>ซิงค์เฉพาะโครงการลงแท็บนี้</span>
                      </button>
                      <button
                        type="button"
                        disabled={!selectedTab || executingMutation}
                        onClick={requestSyncInquiriesConfirmation}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/75 hover:bg-white border border-white/85 text-zinc-900 rounded-xl shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Calendar className="w-3.5 h-3.5 text-[#1B4332]" />
                        <span>ซิงค์เฉพาะนัดชมลงแท็บนี้</span>
                      </button>
                    </div>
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
                          แสดง {previewData.rows.length} แถวแรก · เลื่อนดูทุกคอลัมน์ได้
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
                              {previewData.rows[0].map((cell, cIdx) => (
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
                            {previewData.rows.slice(1, 15).map((row, rIdx) => (
                              <tr key={`r-${rIdx}`} className="hover:bg-white/50">
                                {previewData.rows[0].map((_, cIdx) => (
                                  <td
                                    key={`c-${rIdx}-${cIdx}`}
                                    className="px-3 py-2 text-zinc-700 whitespace-nowrap max-w-[220px] truncate tabular-nums"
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
                        แท็บนี้ยังไม่มีข้อมูล — กดปุ่ม &ldquo;อัปเดตทั้งหมดลง Google Sheets&rdquo; ด้านบนเพื่อส่งออกข้อมูลจาก Mod-Property ได้เลย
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
                            สร้าง Google Sheets ใหม่ (ครบ 2 แท็บ)
                          </h3>
                          <p className="text-[11px] text-zinc-600">
                            สร้างไฟล์ใหม่พร้อมแท็บรายการโครงการ (+ข้อมูล Admin) และแท็บรายการนัดชมทันที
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
                          placeholder="Mod-Property — ข้อมูลโครงการและนัดชมทั้งหมด"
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
                      <span>
                        สร้างไฟล์ใหม่ ({targetProperties.length} โครงการ + {inquiries.length} นัดชม)
                      </span>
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
                            วางลิงก์ URL หรือรหัสสเปรดชีตเพื่ออัปเดตทั้งโครงการและรายการนัดชม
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
