import {
  formatThaiLandArea,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyListing,
} from '../types/property';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export class SheetsAuthExpiredError extends Error {
  constructor(message = 'สิทธิ์การเชื่อมต่อ Google Sheets หมดอายุ กรุณาเชื่อมต่อบัญชี Google ใหม่อีกครั้ง') {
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
  appBaseUrl: string
): (string | number)[][] {
  const cleanBase = appBaseUrl.split('?')[0];
  const rows: (string | number)[][] = [MOD_PROPERTY_SHEET_HEADERS];

  for (const p of properties) {
    const propertyUrl = `${cleanBase}?property=${encodeURIComponent(p.id)}`;
    rows.push([
      p.productCode || '',
      p.title,
      PROPERTY_TYPE_LABELS[p.propertyType] || p.propertyType,
      PROPERTY_STATUS_LABELS[p.status] || p.status,
      p.visibility === 'public' ? 'เปิดแสดงผล' : 'ซ่อนประกาศ',
      p.price,
      p.areaSqm,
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
  const range = `${escapeSheetTitle(sheetTitle)}!A1:S${maxRows}`;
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

export async function syncPropertiesToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  properties: PropertyListing[],
  appBaseUrl: string
): Promise<{ updatedRows: number; range: string }> {
  const escaped = escapeSheetTitle(sheetTitle);
  const clearRange = `${escaped}!A1:S5000`;

  // 1. Clear target columns in the selected sheet tab before writing fresh rows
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

  // 2. Write headers + property rows
  const values = buildPropertySheetRows(properties, appBaseUrl);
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

export async function createModPropertySpreadsheet(
  accessToken: string,
  title: string,
  properties: PropertyListing[],
  appBaseUrl: string
): Promise<{ metadata: SpreadsheetMetadata; updatedRows: number }> {
  const cleanTitle = title.trim() || 'Mod-Property — รายการอสังหาริมทรัพย์';
  const defaultTabName = 'รายการโครงการ';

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
            title: defaultTabName,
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

  const tabTitle = created.sheets?.[0]?.properties?.title || defaultTabName;
  const syncResult = await syncPropertiesToSheet(
    accessToken,
    created.spreadsheetId,
    tabTitle,
    properties,
    appBaseUrl
  );

  const metadata: SpreadsheetMetadata = {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || cleanTitle,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    sheets: (created.sheets || []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || tabTitle,
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };

  return {
    metadata,
    updatedRows: syncResult.updatedRows,
  };
}
