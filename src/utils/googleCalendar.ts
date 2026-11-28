import { INQUIRY_STATUS_LABELS, type ViewingInquiry } from '../types/property';

const CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const BANGKOK_TIMEZONE = 'Asia/Bangkok';
const BANGKOK_OFFSET = '+07:00';

export class CalendarAuthExpiredError extends Error {
  constructor(
    message = 'สิทธิ์การเชื่อมต่อ Google Calendar หมดอายุ กรุณาเข้าสู่ระบบด้วย Google ใหม่อีกครั้ง'
  ) {
    super(message);
    this.name = 'CalendarAuthExpiredError';
  }
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  htmlLink: string;
  dateKey: string; // YYYY-MM-DD
  startTimeLabel: string; // HH:mm or 'ทั้งวัน'
  endTimeLabel: string;
  location: string;
  description: string;
  inquiryId: string | null;
  projectCode: string | null;
}

export interface CreateCalendarViewingPayload {
  inquiryId: string;
  projectCode: string;
  summary: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  durationMinutes: number;
  location: string;
  description: string;
}

interface RawCalendarEvent {
  id?: string;
  summary?: string;
  htmlLink?: string;
  location?: string;
  description?: string;
  start?: {
    date?: string;
    dateTime?: string;
  };
  end?: {
    date?: string;
    dateTime?: string;
  };
  extendedProperties?: {
    private?: Record<string, string>;
  };
}

export function formatDateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function addMinutesToTimeString(timeHHmm: string, minutesToAdd: number): {
  endTime: string;
  dayOffset: number;
} {
  const match = /^(\d{2}):(\d{2})$/.exec(timeHHmm);
  const baseHours = match ? Number(match[1]) : 10;
  const baseMinutes = match ? Number(match[2]) : 0;
  const totalMinutes = baseHours * 60 + baseMinutes + minutesToAdd;
  const dayOffset = Math.floor(totalMinutes / (24 * 60));
  const normalizedMinutes = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hh = String(Math.floor(normalizedMinutes / 60)).padStart(2, '0');
  const mm = String(normalizedMinutes % 60).padStart(2, '0');
  return { endTime: `${hh}:${mm}`, dayOffset };
}

function addDaysToDateKey(dateKey: string, days: number): string {
  if (!days) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const next = new Date(y, m - 1, d + days);
  return formatDateKeyLocal(next);
}

function extractTimeLabel(isoDateTime?: string): string {
  if (!isoDateTime) return '';
  const match = /T(\d{2}:\d{2})/.exec(isoDateTime);
  return match ? match[1] : '';
}

function normalizeRawEvent(raw: RawCalendarEvent): GoogleCalendarEventItem | null {
  if (!raw.id) return null;
  const rawStartDate = raw.start?.date;
  const rawStartDateTime = raw.start?.dateTime;
  const dateKey = rawStartDate
    ? rawStartDate.slice(0, 10)
    : rawStartDateTime
    ? rawStartDateTime.slice(0, 10)
    : '';
  if (!isValidDateKey(dateKey)) return null;

  const isAllDay = Boolean(rawStartDate && !rawStartDateTime);
  const startTimeLabel = isAllDay ? 'ทั้งวัน' : extractTimeLabel(rawStartDateTime) || '—';
  const endTimeLabel = isAllDay ? '' : extractTimeLabel(raw.end?.dateTime);

  return {
    id: raw.id,
    summary: raw.summary?.trim() || '(ไม่มีชื่อกิจกรรม)',
    htmlLink: raw.htmlLink || 'https://calendar.google.com/calendar',
    dateKey,
    startTimeLabel,
    endTimeLabel,
    location: raw.location || '',
    description: raw.description || '',
    inquiryId: raw.extendedProperties?.private?.modPropertyInquiryId || null,
    projectCode: raw.extendedProperties?.private?.modPropertyProjectCode || null,
  };
}

async function calendarFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (response.status === 401 || response.status === 403) {
    throw new CalendarAuthExpiredError();
  }

  if (!response.ok) {
    let detail = '';
    try {
      const errBody = (await response.json()) as { error?: { message?: string } };
      detail = errBody?.error?.message || '';
    } catch {
      // ignore parse failure
    }
    throw new Error(
      detail
        ? `Google Calendar API ผิดพลาด: ${detail}`
        : `ไม่สามารถติดต่อ Google Calendar ได้ (รหัส ${response.status})`
    );
  }

  return (await response.json()) as T;
}

export async function listMonthCalendarEvents(
  accessToken: string,
  year: number,
  monthIndex: number
): Promise<GoogleCalendarEventItem[]> {
  const startOfMonth = new Date(year, monthIndex, 1, 0, 0, 0);
  const endOfMonth = new Date(year, monthIndex + 1, 0, 23, 59, 59);
  const timeMin = `${formatDateKeyLocal(startOfMonth)}T00:00:00${BANGKOK_OFFSET}`;
  const timeMax = `${formatDateKeyLocal(endOfMonth)}T23:59:59${BANGKOK_OFFSET}`;

  const params = new URLSearchParams({
    timeMin,
    timeMax,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '150',
  });

  const data = await calendarFetch<{ items?: RawCalendarEvent[] }>(
    `${CALENDAR_API_BASE}/calendars/primary/events?${params.toString()}`,
    accessToken,
    { method: 'GET' }
  );

  return (data.items || [])
    .map(normalizeRawEvent)
    .filter((item): item is GoogleCalendarEventItem => item !== null);
}

export async function createViewingCalendarEvent(
  accessToken: string,
  payload: CreateCalendarViewingPayload
): Promise<GoogleCalendarEventItem> {
  const { endTime, dayOffset } = addMinutesToTimeString(
    payload.startTime,
    payload.durationMinutes
  );
  const endDateKey = addDaysToDateKey(payload.date, dayOffset);

  const body = {
    summary: payload.summary.trim(),
    location: payload.location.trim() || undefined,
    description: payload.description.trim(),
    start: {
      dateTime: `${payload.date}T${payload.startTime}:00${BANGKOK_OFFSET}`,
      timeZone: BANGKOK_TIMEZONE,
    },
    end: {
      dateTime: `${endDateKey}T${endTime}:00${BANGKOK_OFFSET}`,
      timeZone: BANGKOK_TIMEZONE,
    },
    extendedProperties: {
      private: {
        modPropertyInquiryId: payload.inquiryId,
        modPropertyProjectCode: payload.projectCode,
      },
    },
  };

  const created = await calendarFetch<RawCalendarEvent>(
    `${CALENDAR_API_BASE}/calendars/primary/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  const normalized = normalizeRawEvent(created);
  if (!normalized) {
    return {
      id: created.id || `event-${Date.now()}`,
      summary: payload.summary,
      htmlLink: created.htmlLink || 'https://calendar.google.com/calendar',
      dateKey: payload.date,
      startTimeLabel: payload.startTime,
      endTimeLabel: endTime,
      location: payload.location,
      description: payload.description,
      inquiryId: payload.inquiryId,
      projectCode: payload.projectCode,
    };
  }
  return normalized;
}

export function buildDefaultCalendarDraft(
  inquiry: ViewingInquiry,
  projectCode: string,
  projectLocation?: string
): CreateCalendarViewingPayload {
  const safeCode = projectCode.trim() || inquiry.propertyId;
  const safeDate = isValidDateKey(inquiry.preferredDate)
    ? inquiry.preferredDate
    : formatDateKeyLocal(new Date());

  const lines: string[] = [
    `รหัสโครงการ: ${safeCode}`,
    `โครงการ: ${inquiry.propertyTitle}`,
    `สถานะนัดหมาย: ${INQUIRY_STATUS_LABELS[inquiry.status]}`,
    `ผู้ติดต่อ: ${inquiry.buyerName}`,
    `เบอร์โทร: ${inquiry.buyerPhone}`,
    `อีเมล: ${inquiry.buyerEmail}`,
  ];

  if (inquiry.confirmedByName?.trim()) {
    const rolePart = inquiry.confirmedByRole?.trim()
      ? ` (${inquiry.confirmedByRole.trim()})`
      : '';
    const phonePart = inquiry.confirmedByPhone?.trim()
      ? ` โทร ${inquiry.confirmedByPhone.trim()}`
      : '';
    lines.push(`ยืนยันนัดหมายโดย: ${inquiry.confirmedByName.trim()}${rolePart}${phonePart}`);
  }

  if (inquiry.confirmationNote?.trim()) {
    lines.push(`หมายเหตุผู้ดูแล: ${inquiry.confirmationNote.trim()}`);
  }

  if (inquiry.message?.trim()) {
    lines.push(`ข้อความจากผู้สนใจ: ${inquiry.message.trim()}`);
  }

  lines.push('— บันทึกจาก Mod-Property (Admin Calendar)');

  return {
    inquiryId: inquiry.id,
    projectCode: safeCode,
    summary: `นัดชม [${safeCode}] ${inquiry.propertyTitle} — ${inquiry.buyerName}`,
    date: safeDate,
    startTime: '10:00',
    durationMinutes: 60,
    location: projectLocation?.trim() || inquiry.propertyTitle,
    description: lines.join('\n'),
  };
}
