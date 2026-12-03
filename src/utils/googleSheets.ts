import { PRESET_ARCHITECTURAL_IMAGES } from '../data/starterProperties';
import type { PropertyFormInput } from '../hooks/useModPropertyData';
import {
  combineLandSqw,
  formatThaiLandArea,
  INQUIRY_STATUS_LABELS,
  PROPERTY_LIMITS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyAdminSecret,
  type PropertyListing,
  type PropertyStatus,
  type PropertyType,
  type ViewingInquiry,
  type VisibilityType,
} from '../types/property';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const PROPERTIES_TAB_TITLE = 'รายการโครงการ';
export const INQUIRIES_TAB_TITLE = 'รายการนัดชมโครงการ';

export class SheetsAuthExpiredError extends Error {
  constructor(
    message = 'สิทธิ์การเชื่อมต่อ Google Sheets หมดอายุ กรุณาเชื่อมต่อบัญชี Google ใหม่อีกครั้ง'
  ) {
    super(message);
    this.name = 'SheetsAuthExpiredError';
  }
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabInfo[];
}

export interface SheetPreviewData {
  range: string;
  rows: string[][];
}

export const MOD_PROPERTY_SHEET_HEADERS = [
  'รหัสสินค้า',
  'ชื่อโครงการ',
  'ประเภท',
  'สถานะ',
  'การแสดงผล',
  'ราคาขาย (บาท)',
  'ราคาขายต่อไร่ (บาท)',
  'พื้นที่ใช้สอย (ตร.ม.)',
  'ขนาดที่ดิน',
  'ที่ดินรวม (ตร.ว.)',
  'ห้องนอน',
  'ห้องน้ำ',
  'ที่จอดรถ',
  'เขต/อำเภอ',
  'จังหวัด',
  'ที่อยู่โดยสังเขป',
  'ผู้ลงประกาศ',
  'พิกัด Lat',
  'พิกัด Lng',
  'ลิงก์โครงการ',
  'ชื่อเจ้าของ/ผู้แนะนำ (Admin)',
  'เบอร์โทรเจ้าของ/ผู้แนะนำ (Admin)',
  'บันทึกพิเศษ (Admin)',
];

export const MOD_PROPERTY_INQUIRY_HEADERS = [
  'รหัสนัดชม',
  'รหัสโครงการ',
  'ชื่อโครงการ',
  'วันที่นัดเข้าชม',
  'สถานะนัดหมาย',
  'ชื่อผู้ติดต่อ (ลูกค้า)',
  'เบอร์โทรลูกค้า',
  'อีเมลลูกค้า',
  'ข้อความจากลูกค้า',
  'ผู้ยืนยันนัดหมาย',
  'ตำแหน่งผู้ยืนยัน',
  'เบอร์โทรผู้ยืนยัน',
  'หมายเหตุการยืนยัน',
  'ผู้พาเข้าชมเสร็จสิ้น',
  'ตำแหน่งผู้พาเข้าชม',
  'สรุปผลการเข้าชม',
];

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  // Raw spreadsheet ID fallback (typically 20-80 alphanumeric/hyphen/underscore chars)
  if (/^[a-zA-Z0-9-_]{15,100}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function escapeSheetTitle(sheetTitle: string): string {
  return `'${sheetTitle.replace(/'/g, "''")}'`;
}

async function parseSheetsError(res: Response): Promise<never> {
  if (res.status === 401) {
    throw new SheetsAuthExpiredError();
  }
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string; status?: string } };
    detail = body?.error?.message || '';
  } catch {
    // Ignore JSON parse error
  }

  if (res.status === 403) {
    throw new Error(
      detail ||
        'ไม่มีสิทธิ์เข้าถึง Google Sheets ไฟล์นี้ กรุณาตรวจสอบสิทธิ์การแก้ไขไฟล์หรือเชื่อมต่อบัญชี Google ใหม่'
    );
  }
  if (res.status === 404) {
    throw new Error('ไม่พบไฟล์ Google Sheets ตามลิงก์หรือรหัสที่ระบุ กรุณาตรวจสอบลิงก์อีกครั้ง');
  }
  throw new Error(detail || `เกิดข้อผิดพลาดจาก Google Sheets (รหัส ${res.status})`);
}

export function buildPropertySheetRows(
  properties: PropertyListing[],
  appBaseUrl: string,
  adminSecretsByPropertyId?: Record<string, PropertyAdminSecret | null>
): (string | number)[][] {
  const cleanBase = appBaseUrl.split('?')[0];
  const rows: (string | number)[][] = [MOD_PROPERTY_SHEET_HEADERS];

  for (const p of properties) {
    const propertyUrl = `${cleanBase}?property=${encodeURIComponent(p.id)}`;
    const secret = adminSecretsByPropertyId?.[p.id] ?? null;
    rows.push([
      p.productCode || '',
      p.title,
      PROPERTY_TYPE_LABELS[p.propertyType] || p.propertyType,
      PROPERTY_STATUS_LABELS[p.status] || p.status,
      p.visibility === 'public' ? 'เปิดแสดงผล' : 'ซ่อนประกาศ',
      p.price > 0 ? p.price : '',
      typeof p.pricePerRai === 'number' && p.pricePerRai > 0 ? p.pricePerRai : '',
      p.areaSqm > 0 ? p.areaSqm : '',
      formatThaiLandArea(p.landSqw),
      p.landSqw,
      p.bedrooms,
      p.bathrooms,
      p.parkingSpaces,
      p.district,
      p.province,
      p.addressSummary || '',
      p.sellerName || '',
      typeof p.latitude === 'number' ? p.latitude : '',
      typeof p.longitude === 'number' ? p.longitude : '',
      propertyUrl,
      secret?.ownerContactName || '',
      secret?.ownerContactPhone || '',
      secret?.adminNotes || '',
    ]);
  }

  return rows;
}

export function buildInquirySheetRows(
  inquiries: ViewingInquiry[],
  properties: PropertyListing[]
): (string | number)[][] {
  const codeByPropertyId = new Map<string, string>();
  for (const p of properties) {
    if (p.productCode?.trim()) {
      codeByPropertyId.set(p.id, p.productCode.trim());
    }
  }

  const rows: (string | number)[][] = [MOD_PROPERTY_INQUIRY_HEADERS];

  for (const inq of inquiries) {
    rows.push([
      inq.id,
      codeByPropertyId.get(inq.propertyId) || inq.propertyId,
      inq.propertyTitle,
      inq.preferredDate,
      INQUIRY_STATUS_LABELS[inq.status] || inq.status,
      inq.buyerName,
      inq.buyerPhone,
      inq.buyerEmail,
      inq.message,
      inq.confirmedByName || '',
      inq.confirmedByRole || '',
      inq.confirmedByPhone || '',
      inq.confirmationNote || '',
      inq.completedByName || '',
      inq.completedByRole || '',
      inq.completionNote || '',
    ]);
  }

  return rows;
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const fields =
    'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties)';
  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent(fields)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseSheetsError(res);
  }

  const data = (await res.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  const sheets: SheetTabInfo[] = (data.sheets || [])
    .filter((s) => typeof s.properties?.title === 'string')
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || 'Sheet1',
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    }));

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Google Sheets',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets,
  };
}

export async function fetchSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  maxRows = 25
): Promise<SheetPreviewData> {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:W${maxRows}`;
  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseSheetsError(res);
  }

  const data = (await res.json()) as {
    range?: string;
    values?: string[][];
  };

  return {
    range: data.range || range,
    rows: Array.isArray(data.values) ? data.values : [],
  };
}

async function clearAndWriteRows(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  endColumnLetter: string,
  values: (string | number)[][]
): Promise<{ updatedRows: number; range: string }> {
  const escaped = escapeSheetTitle(sheetTitle);
  const clearRange = `${escaped}!A1:${endColumnLetter}5000`;

  const clearRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    }
  );

  if (!clearRes.ok) {
    await parseSheetsError(clearRes);
  }

  const updateRange = `${escaped}!A1`;
  const updateRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(updateRange)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range: updateRange,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  if (!updateRes.ok) {
    await parseSheetsError(updateRes);
  }

  const updated = (await updateRes.json()) as {
    updatedRows?: number;
    updatedRange?: string;
  };

  return {
    updatedRows: updated.updatedRows ?? values.length,
    range: updated.updatedRange ?? updateRange,
  };
}

export async function ensureSheetTabsExist(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  requiredTabTitles: string[]
): Promise<SpreadsheetMetadata> {
  const existingTitles = new Set(metadata.sheets.map((s) => s.title));
  const missingTitles = requiredTabTitles.filter((title) => !existingTitles.has(title));

  if (missingTitles.length === 0) {
    return metadata;
  }

  const requests = missingTitles.map((title) => ({
    addSheet: {
      properties: {
        title,
        gridProperties: {
          frozenRowCount: 1,
        },
      },
    },
  }));

  const batchRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(metadata.spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );

  if (!batchRes.ok) {
    await parseSheetsError(batchRes);
  }

  return fetchSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}

export async function syncPropertiesToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  properties: PropertyListing[],
  appBaseUrl: string,
  adminSecretsByPropertyId?: Record<string, PropertyAdminSecret | null>
): Promise<{ updatedRows: number; range: string }> {
  const values = buildPropertySheetRows(properties, appBaseUrl, adminSecretsByPropertyId);
  return clearAndWriteRows(accessToken, spreadsheetId, sheetTitle, 'W', values);
}

export async function syncInquiriesToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  inquiries: ViewingInquiry[],
  properties: PropertyListing[]
): Promise<{ updatedRows: number; range: string }> {
  const values = buildInquirySheetRows(inquiries, properties);
  return clearAndWriteRows(accessToken, spreadsheetId, sheetTitle, 'P', values);
}

export async function syncAllDataToSpreadsheet(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  properties: PropertyListing[],
  inquiries: ViewingInquiry[],
  appBaseUrl: string,
  adminSecretsByPropertyId?: Record<string, PropertyAdminSecret | null>
): Promise<{
  metadata: SpreadsheetMetadata;
  propertiesUpdatedRows: number;
  inquiriesUpdatedRows: number;
}> {
  const refreshedMeta = await ensureSheetTabsExist(accessToken, metadata, [
    PROPERTIES_TAB_TITLE,
    INQUIRIES_TAB_TITLE,
  ]);

  const [propRes, inqRes] = await Promise.all([
    syncPropertiesToSheet(
      accessToken,
      refreshedMeta.spreadsheetId,
      PROPERTIES_TAB_TITLE,
      properties,
      appBaseUrl,
      adminSecretsByPropertyId
    ),
    syncInquiriesToSheet(
      accessToken,
      refreshedMeta.spreadsheetId,
      INQUIRIES_TAB_TITLE,
      inquiries,
      properties
    ),
  ]);

  return {
    metadata: refreshedMeta,
    propertiesUpdatedRows: propRes.updatedRows,
    inquiriesUpdatedRows: inqRes.updatedRows,
  };
}

export async function createModPropertySpreadsheet(
  accessToken: string,
  title: string,
  properties: PropertyListing[],
  inquiries: ViewingInquiry[],
  appBaseUrl: string,
  adminSecretsByPropertyId?: Record<string, PropertyAdminSecret | null>
): Promise<{
  metadata: SpreadsheetMetadata;
  propertiesUpdatedRows: number;
  inquiriesUpdatedRows: number;
}> {
  const cleanTitle = title.trim() || 'Mod-Property — ข้อมูลโครงการและนัดชมทั้งหมด';

  const createRes = await fetch(SHEETS_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: cleanTitle,
        locale: 'th_TH',
      },
      sheets: [
        {
          properties: {
            title: PROPERTIES_TAB_TITLE,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            title: INQUIRIES_TAB_TITLE,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    await parseSheetsError(createRes);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  const metadata: SpreadsheetMetadata = {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || cleanTitle,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: (created.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || PROPERTIES_TAB_TITLE,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };

  const [propRes, inqRes] = await Promise.all([
    syncPropertiesToSheet(
      accessToken,
      metadata.spreadsheetId,
      PROPERTIES_TAB_TITLE,
      properties,
      appBaseUrl,
      adminSecretsByPropertyId
    ),
    syncInquiriesToSheet(
      accessToken,
      metadata.spreadsheetId,
      INQUIRIES_TAB_TITLE,
      inquiries,
      properties
    ),
  ]);

  return {
    metadata,
    propertiesUpdatedRows: propRes.updatedRows,
    inquiriesUpdatedRows: inqRes.updatedRows,
  };
}

// ============================================================================
// Import New Listings From Google Sheets (Bot / External Automation Workflow)
// ============================================================================

export interface ParsedSheetImportRow {
  sheetRowNumber: number; // 1-based row number in Google Sheets
  input: PropertyFormInput;
  warnings: string[];
  validationErrors: string[];
  isPossibleDuplicate: boolean;
  usedFallbackImage: boolean;
  hasAdminSecret: boolean;
  sheetVisibility: VisibilityType;
}

export interface SheetImportScanResult {
  sheetTitle: string;
  totalDataRows: number;
  skippedWithCodeCount: number;
  newRows: ParsedSheetImportRow[];
  codeColumnLetter: string;
  linkColumnLetter: string | null;
}

export interface SheetRowCodeWriteback {
  sheetRowNumber: number;
  productCode: string;
  propertyUrl?: string;
}

function columnIndexToLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

function normalizeHeader(cell: string): string {
  return cell.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findColumnIndex(
  headers: string[] | null,
  aliases: string[],
  fallbackIndex: number | null
): number | null {
  if (headers && headers.length > 0) {
    const normalizedHeaders = headers.map(normalizeHeader);
    for (const alias of aliases) {
      const target = normalizeHeader(alias);
      const exactIdx = normalizedHeaders.findIndex((h) => h === target);
      if (exactIdx !== -1) return exactIdx;
    }
    for (const alias of aliases) {
      const target = normalizeHeader(alias);
      const partialIdx = normalizedHeaders.findIndex((h) => h.includes(target));
      if (partialIdx !== -1) return partialIdx;
    }
  }
  return fallbackIndex;
}

function parseNumericCell(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw
    .trim()
    .replace(/,/g, '')
    .replace(/฿|บาท|ตร\.ม\.|ตร\.ว\.|sqm|sqw/gi, '')
    .trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return 0;

  // Handle Thai "ล้าน" shorthand e.g. "5.5 ล้าน"
  const millionMatch = /^([0-9]+(?:\.[0-9]+)?)\s*(?:ล้าน|m|mb)$/i.exec(cleaned);
  if (millionMatch) {
    const val = Number.parseFloat(millionMatch[1]);
    return Number.isFinite(val) ? Math.round(val * 1_000_000) : 0;
  }

  const numMatch = /-?[0-9]+(?:\.[0-9]+)?/.exec(cleaned);
  if (!numMatch) return 0;
  const parsed = Number.parseFloat(numMatch[0]);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseOptionalCoord(raw: string | undefined, min: number, max: number): number | null {
  if (!raw || !raw.trim()) return null;
  const parsed = Number.parseFloat(raw.trim().replace(/,/g, ''));
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function parseThaiLandTextToSqw(raw: string | undefined): number {
  if (!raw) return 0;
  const text = raw.trim().replace(/,/g, '');
  if (!text || text === '-' || text === '—') return 0;

  const raiMatch = /([0-9]+(?:\.[0-9]+)?)\s*(?:ไร่|rai)/i.exec(text);
  const nganMatch = /([0-9]+(?:\.[0-9]+)?)\s*(?:งาน|ngan)/i.exec(text);
  const wahMatch = /([0-9]+(?:\.[0-9]+)?)\s*(?:ตร\.?ว\.?|ตารางวา|sqw|wah)/i.exec(text);

  if (raiMatch || nganMatch || wahMatch) {
    const rai = raiMatch ? Number.parseFloat(raiMatch[1]) : 0;
    const ngan = nganMatch ? Number.parseFloat(nganMatch[1]) : 0;
    const wah = wahMatch ? Number.parseFloat(wahMatch[1]) : 0;
    return combineLandSqw(rai, ngan, wah);
  }

  // Fallback: hyphen format like "2-1-50" (rai-ngan-wah)
  const dashMatch = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(text);
  if (dashMatch) {
    return combineLandSqw(
      Number.parseFloat(dashMatch[1]),
      Number.parseFloat(dashMatch[2]),
      Number.parseFloat(dashMatch[3])
    );
  }

  return 0;
}

function parsePropertyTypeFromCell(
  raw: string | undefined,
  pricePerRai: number,
  bedrooms: number
): PropertyType {
  const val = (raw || '').trim().toLowerCase();
  if (val.includes('คอนโด') || val.includes('condo') || val.includes('เพนท์เฮาส์') || val.includes('penthouse')) {
    return 'condo';
  }
  if (val.includes('ทาวน์') || val.includes('townhome') || val.includes('townhouse')) {
    return 'townhome';
  }
  if (val.includes('วิลล่า') || val.includes('villa')) {
    return 'villa';
  }
  if (val.includes('ที่ดิน') || val.includes('land') || val.includes('แปลง')) {
    return 'land';
  }
  if (val.includes('บ้าน') || val.includes('house') || val.includes('คฤหาสน์')) {
    return 'house';
  }
  if (pricePerRai > 0 && bedrooms === 0) {
    return 'land';
  }
  return 'house';
}

function parsePropertyStatusFromCell(raw: string | undefined): PropertyStatus {
  const val = (raw || '').trim().toLowerCase();
  if (val.includes('ขายแล้ว') || val === 'sold') return 'sold';
  if (val.includes('จอง') || val === 'reserved') return 'reserved';
  return 'available';
}

function parseVisibilityFromCell(raw: string | undefined): VisibilityType {
  const val = (raw || '').trim().toLowerCase();
  if (val.includes('ซ่อน') || val === 'hidden' || val === 'draft' || val === 'ปิด') {
    return 'hidden';
  }
  return 'public';
}

function parseImageUrlsFromCell(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => /^(https?:\/\/|\/src\/assets\/|data:image\/)/i.test(s))
    .slice(0, PROPERTY_LIMITS.imageUrlsMaxCount);
}

function parseHighlightsFromCell(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/[\n,|•]+/)
    .map((s) => s.trim().slice(0, PROPERTY_LIMITS.highlightItemMax))
    .filter((s) => s.length > 0)
    .slice(0, PROPERTY_LIMITS.highlightsMaxCount);
}

function getDefaultImageForPropertyType(type: PropertyType): string {
  switch (type) {
    case 'villa':
      return PRESET_ARCHITECTURAL_IMAGES[0]?.url || '/src/assets/images/hero_modern_villa_1795795203028.jpg';
    case 'condo':
      return PRESET_ARCHITECTURAL_IMAGES[1]?.url || '/src/assets/images/prop_sukhumvit_penthouse_1795795204319.jpg';
    case 'townhome':
      return PRESET_ARCHITECTURAL_IMAGES[4]?.url || '/src/assets/images/prop_ari_townhome_1795795205284.jpg';
    case 'land':
      return PRESET_ARCHITECTURAL_IMAGES[5]?.url || '/src/assets/images/prop_chiangmai_estate_1795795205651.jpg';
    case 'house':
    default:
      return PRESET_ARCHITECTURAL_IMAGES[2]?.url || '/src/assets/images/prop_thonglor_residence_1795795204394.jpg';
  }
}

export async function fetchSheetRowsForImport(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  maxRows = 1000
): Promise<string[][]> {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:Z${maxRows}`;
  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    await parseSheetsError(res);
  }

  const data = (await res.json()) as {
    values?: string[][];
  };

  return Array.isArray(data.values) ? data.values : [];
}

export function scanNewPropertiesFromSheetRows(
  rows: string[][],
  sheetTitle: string,
  existingProperties: PropertyListing[],
  defaultSellerName: string
): SheetImportScanResult {
  if (rows.length === 0) {
    return {
      sheetTitle,
      totalDataRows: 0,
      skippedWithCodeCount: 0,
      newRows: [],
      codeColumnLetter: 'A',
      linkColumnLetter: 'T',
    };
  }

  const firstRow = rows[0] || [];
  const firstRowNormalized = firstRow.map(normalizeHeader);
  const looksLikeHeader = firstRowNormalized.some(
    (h) =>
      h.includes('รหัสสินค้า') ||
      h.includes('ชื่อโครงการ') ||
      h.includes('ราคาขาย') ||
      h === 'title' ||
      h === 'productcode' ||
      h === 'product_code'
  );

  const headers = looksLikeHeader ? firstRow : null;
  const startRowIdx = looksLikeHeader ? 1 : 0;

  const colCode = findColumnIndex(headers, ['รหัสสินค้า', 'รหัสประกาศ', 'productCode', 'code'], 0) ?? 0;
  const colTitle = findColumnIndex(headers, ['ชื่อโครงการ', 'ชื่อประกาศ', 'title', 'name'], 1) ?? 1;
  const colType = findColumnIndex(headers, ['ประเภท', 'propertyType', 'type'], 2) ?? 2;
  const colStatus = findColumnIndex(headers, ['สถานะ', 'status'], 3) ?? 3;
  const colVisibility = findColumnIndex(headers, ['การแสดงผล', 'visibility'], 4) ?? 4;
  const colPrice = findColumnIndex(headers, ['ราคาขาย (บาท)', 'ราคาขาย', 'ราคา', 'price'], 5) ?? 5;
  const colPricePerRai = findColumnIndex(
    headers,
    ['ราคาขายต่อไร่ (บาท)', 'ราคาขายต่อไร่', 'ราคาต่อไร่', 'pricePerRai'],
    6
  );
  const colAreaSqm = findColumnIndex(
    headers,
    ['พื้นที่ใช้สอย (ตร.ม.)', 'พื้นที่ใช้สอย', 'พื้นที่', 'areaSqm'],
    7
  );
  const colLandText = findColumnIndex(headers, ['ขนาดที่ดิน', 'landArea'], 8);
  const colLandSqw = findColumnIndex(
    headers,
    ['ที่ดินรวม (ตร.ว.)', 'ที่ดินรวม', 'ตารางวา', 'landSqw'],
    9
  );
  const colBedrooms = findColumnIndex(headers, ['ห้องนอน', 'bedrooms'], 10);
  const colBathrooms = findColumnIndex(headers, ['ห้องน้ำ', 'bathrooms'], 11);
  const colParking = findColumnIndex(headers, ['ที่จอดรถ', 'parkingSpaces', 'parking'], 12);
  const colDistrict = findColumnIndex(headers, ['เขต/อำเภอ', 'อำเภอ', 'เขต', 'district'], 13);
  const colProvince = findColumnIndex(headers, ['จังหวัด', 'province'], 14);
  const colAddress = findColumnIndex(headers, ['ที่อยู่โดยสังเขป', 'ที่อยู่', 'addressSummary', 'address'], 15);
  const colSeller = findColumnIndex(headers, ['ผู้ลงประกาศ', 'sellerName', 'seller'], 16);
  const colLat = findColumnIndex(headers, ['พิกัด Lat', 'latitude', 'lat'], 17);
  const colLng = findColumnIndex(headers, ['พิกัด Lng', 'longitude', 'lng', 'lon'], 18);
  const colLink = findColumnIndex(headers, ['ลิงก์โครงการ', 'ลิงก์', 'url', 'link'], 19);
  const colOwnerName = findColumnIndex(
    headers,
    ['ชื่อเจ้าของ/ผู้แนะนำ (Admin)', 'ชื่อเจ้าของ', 'ownerContactName'],
    20
  );
  const colOwnerPhone = findColumnIndex(
    headers,
    ['เบอร์โทรเจ้าของ/ผู้แนะนำ (Admin)', 'เบอร์โทรเจ้าของ', 'เบอร์เจ้าของ', 'ownerContactPhone'],
    21
  );
  const colAdminNotes = findColumnIndex(
    headers,
    ['บันทึกพิเศษ (Admin)', 'บันทึกพิเศษ', 'adminNotes', 'หมายเหตุ'],
    22
  );
  // Optional extra columns bots can append (X, Y, Z or custom header names)
  const colDescription = findColumnIndex(
    headers,
    ['รายละเอียด', 'รายละเอียดโครงการ', 'คำอธิบาย', 'description'],
    23
  );
  const colImages = findColumnIndex(
    headers,
    ['ลิงก์รูปภาพ', 'รูปภาพ', 'imageUrls', 'imageUrl', 'images'],
    24
  );
  const colHighlights = findColumnIndex(
    headers,
    ['จุดเด่น', 'ไฮไลท์', 'highlights'],
    25
  );

  const existingTitleSet = new Set(
    existingProperties.map((p) => p.title.trim().toLowerCase()).filter(Boolean)
  );

  let totalDataRows = 0;
  let skippedWithCodeCount = 0;
  const newRows: ParsedSheetImportRow[] = [];

  const getCell = (row: string[], idx: number | null): string =>
    idx !== null && idx >= 0 && idx < row.length ? (row[idx] ?? '').trim() : '';

  for (let i = startRowIdx; i < rows.length; i++) {
    const row = rows[i] || [];
    const hasAnyContent = row.some((c) => typeof c === 'string' && c.trim().length > 0);
    if (!hasAnyContent) continue;

    totalDataRows++;
    const rawCode = getCell(row, colCode);
    if (rawCode.length > 0) {
      skippedWithCodeCount++;
      continue;
    }

    const sheetRowNumber = i + 1;
    const warnings: string[] = [];
    const validationErrors: string[] = [];

    const title = getCell(row, colTitle).slice(0, PROPERTY_LIMITS.titleMax);
    if (title.length < PROPERTY_LIMITS.titleMin) {
      validationErrors.push('กรุณาระบุชื่อโครงการอย่างน้อย 3 ตัวอักษร (คอลัมน์ B)');
    }

    const rawPrice = parseNumericCell(getCell(row, colPrice));
    const price = Math.min(Math.max(0, Math.round(rawPrice)), PROPERTY_LIMITS.priceMax);

    const rawPricePerRai = parseNumericCell(getCell(row, colPricePerRai));
    const pricePerRai =
      rawPricePerRai > 0
        ? Math.min(Math.round(rawPricePerRai), PROPERTY_LIMITS.priceMax)
        : null;

    const bedrooms = Math.min(
      Math.max(0, Math.round(parseNumericCell(getCell(row, colBedrooms)))),
      PROPERTY_LIMITS.roomMax
    );
    const bathrooms = Math.min(
      Math.max(0, Math.round(parseNumericCell(getCell(row, colBathrooms)))),
      PROPERTY_LIMITS.roomMax
    );
    const parkingSpaces = Math.min(
      Math.max(0, Math.round(parseNumericCell(getCell(row, colParking)))),
      PROPERTY_LIMITS.roomMax
    );

    const propertyType = parsePropertyTypeFromCell(getCell(row, colType), pricePerRai ?? 0, bedrooms);
    const status = parsePropertyStatusFromCell(getCell(row, colStatus));
    const sheetVisibility = parseVisibilityFromCell(getCell(row, colVisibility));

    let landSqw = parseNumericCell(getCell(row, colLandSqw));
    if (landSqw <= 0) {
      landSqw = parseThaiLandTextToSqw(getCell(row, colLandText));
    }
    landSqw = Math.min(Math.max(0, Math.round(landSqw * 100) / 100), PROPERTY_LIMITS.areaMax);

    let areaSqm = parseNumericCell(getCell(row, colAreaSqm));
    if (areaSqm <= 0 && landSqw > 0 && bedrooms <= 0) {
      areaSqm = Math.round(landSqw * 4 * 100) / 100;
    }
    if (areaSqm <= 0) {
      if (bedrooms > 0) {
        areaSqm = 0;
      } else {
        areaSqm = 100;
        warnings.push('ไม่พบพื้นที่ใช้สอย จึงตั้งค่าเริ่มต้น 100 ตร.ม. (แก้ไขภายหลังได้)');
      }
    } else {
      areaSqm = Math.min(Math.max(0.01, Math.round(areaSqm * 100) / 100), PROPERTY_LIMITS.areaMax);
    }

    if (landSqw <= 0 && propertyType === 'land' && areaSqm > 0) {
      landSqw = Math.min(Math.round((areaSqm / 4) * 100) / 100, PROPERTY_LIMITS.areaMax);
    }

    let district = getCell(row, colDistrict).slice(0, PROPERTY_LIMITS.districtMax);
    let province = getCell(row, colProvince).slice(0, PROPERTY_LIMITS.provinceMax);
    if (district.length < PROPERTY_LIMITS.districtMin) {
      district = 'ไม่ระบุ';
      warnings.push('ไม่ได้ระบุเขต/อำเภอ (ตั้งค่าเริ่มต้น "ไม่ระบุ")');
    }
    if (province.length < PROPERTY_LIMITS.provinceMin) {
      province = 'ไม่ระบุ';
      warnings.push('ไม่ได้ระบุจังหวัด (ตั้งค่าเริ่มต้น "ไม่ระบุ")');
    }

    const addressSummary = getCell(row, colAddress).slice(0, PROPERTY_LIMITS.addressSummaryMax);
    const sellerName = (getCell(row, colSeller) || defaultSellerName || 'Mod-Property').slice(
      0,
      PROPERTY_LIMITS.sellerNameMax
    );

    const latitude = parseOptionalCoord(getCell(row, colLat), -90, 90);
    const longitude = parseOptionalCoord(getCell(row, colLng), -180, 180);

    const ownerContactName = getCell(row, colOwnerName).slice(0, PROPERTY_LIMITS.ownerContactNameMax);
    const ownerContactPhone = getCell(row, colOwnerPhone).slice(0, PROPERTY_LIMITS.ownerContactPhoneMax);
    const adminNotes = getCell(row, colAdminNotes).slice(0, PROPERTY_LIMITS.adminNotesMax);
    const hasAdminSecret = Boolean(ownerContactName || ownerContactPhone || adminNotes);

    const parsedImages = parseImageUrlsFromCell(getCell(row, colImages));
    const usedFallbackImage = parsedImages.length === 0;
    const imageUrls = usedFallbackImage
      ? [getDefaultImageForPropertyType(propertyType)]
      : parsedImages;
    if (usedFallbackImage) {
      warnings.push('ยังไม่มีลิงก์รูปภาพ ระบบจะใส่ภาพตัวอย่างให้ก่อน (อัปโหลดรูปจริงเพิ่มภายหลังได้)');
    }

    const highlights = parseHighlightsFromCell(getCell(row, colHighlights));

    let description = getCell(row, colDescription).slice(0, PROPERTY_LIMITS.descriptionMax);
    if (description.length < PROPERTY_LIMITS.descriptionMin) {
      const landSummary = landSqw > 0 ? ` ขนาดที่ดิน ${formatThaiLandArea(landSqw)}` : '';
      const locSummary =
        district !== 'ไม่ระบุ' || province !== 'ไม่ระบุ'
          ? ` ทำเล${district !== 'ไม่ระบุ' ? ` ${district}` : ''}${province !== 'ไม่ระบุ' ? ` ${province}` : ''}`
          : '';
      const addrPart = addressSummary ? ` (${addressSummary})` : '';
      const areaPart =
        areaSqm > 0
          ? ` พื้นที่ใช้สอย ${areaSqm.toLocaleString('th-TH')} ตร.ม.`
          : bedrooms > 0
          ? ` ${bedrooms} ห้องนอน`
          : '';
      description = `${PROPERTY_TYPE_LABELS[propertyType]} "${title || 'โครงการใหม่'}"${locSummary}${addrPart}${areaPart}${landSummary} นำเข้าข้อมูลจาก Google Sheets`.slice(
        0,
        PROPERTY_LIMITS.descriptionMax
      );
    }

    const isPossibleDuplicate = title.length >= 3 && existingTitleSet.has(title.toLowerCase());
    if (isPossibleDuplicate) {
      warnings.push('พบชื่อโครงการซ้ำกับรายการที่มีอยู่ในเว็บแล้ว');
    }

    newRows.push({
      sheetRowNumber,
      input: {
        title,
        description,
        propertyType,
        listingType: 'sale',
        status,
        visibility: sheetVisibility,
        price,
        pricePerRai,
        areaSqm,
        landSqw,
        bedrooms,
        bathrooms,
        parkingSpaces,
        province,
        district,
        addressSummary,
        latitude: latitude !== null && longitude !== null ? latitude : null,
        longitude: latitude !== null && longitude !== null ? longitude : null,
        imageUrls,
        deedImageUrls: [],
        deedPublic: false,
        ownerContactName,
        ownerContactPhone,
        adminNotes,
        adminImageUrls: [],
        highlights,
        sellerName,
        featured: false,
      },
      warnings,
      validationErrors,
      isPossibleDuplicate,
      usedFallbackImage,
      hasAdminSecret,
      sheetVisibility,
    });
  }

  return {
    sheetTitle,
    totalDataRows,
    skippedWithCodeCount,
    newRows,
    codeColumnLetter: columnIndexToLetter(colCode),
    linkColumnLetter: colLink !== null ? columnIndexToLetter(colLink) : null,
  };
}

export async function writeBackImportedCodesToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  codeColumnLetter: string,
  linkColumnLetter: string | null,
  updates: SheetRowCodeWriteback[]
): Promise<{ updatedCells: number }> {
  if (updates.length === 0) return { updatedCells: 0 };

  const escaped = escapeSheetTitle(sheetTitle);
  const data: Array<{ range: string; values: string[][] }> = [];

  for (const item of updates) {
    data.push({
      range: `${escaped}!${codeColumnLetter}${item.sheetRowNumber}`,
      values: [[item.productCode]],
    });
    if (linkColumnLetter && item.propertyUrl) {
      data.push({
        range: `${escaped}!${linkColumnLetter}${item.sheetRowNumber}`,
        values: [[item.propertyUrl]],
      });
    }
  }

  const res = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );

  if (!res.ok) {
    await parseSheetsError(res);
  }

  const json = (await res.json()) as { totalUpdatedCells?: number };
  return {
    updatedCells: json.totalUpdatedCells ?? data.length,
  };
}
