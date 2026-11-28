import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarCheck2,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Shield,
  Unlink,
  User,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  INQUIRY_STATUS_LABELS,
  type PropertyListing,
  type ViewingInquiry,
} from '../types/property';
import {
  addMinutesToTimeString,
  buildDefaultCalendarDraft,
  CalendarAuthExpiredError,
  createViewingCalendarEvent,
  formatDateKeyLocal,
  isValidDateKey,
  listMonthCalendarEvents,
  type CreateCalendarViewingPayload,
  type GoogleCalendarEventItem,
} from '../utils/googleCalendar';

const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
] as const;

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

const THAI_WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] as const;

const DURATION_OPTIONS = [
  { label: '30 นาที', minutes: 30 },
  { label: '1 ชม.', minutes: 60 },
  { label: '1.5 ชม.', minutes: 90 },
  { label: '2 ชม.', minutes: 120 },
] as const;

function GoogleLogoSvg() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0 block"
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

function formatThaiFullDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  return `${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
}

function formatThaiShortDate(dateKey: string): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [, m, d] = dateKey.split('-').map(Number);
  return `${d} ${THAI_SHORT_MONTHS[m - 1]}`;
}

interface AdminMiniCalendarProps {
  inquiries: ViewingInquiry[];
  properties: PropertyListing[];
  requestedInquiry: ViewingInquiry | null;
  onClearRequestedInquiry: () => void;
  onOpenPropertyById: (propertyId: string) => void;
  onSyncedLinksChange?: (linksByInquiryId: Record<string, string>) => void;
}

export function AdminMiniCalendar({
  inquiries,
  properties,
  requestedInquiry,
  onClearRequestedInquiry,
  onOpenPropertyById,
  onSyncedLinksChange,
}: AdminMiniCalendarProps) {
  const {
    user,
    isAdmin,
    calendarAccessToken,
    isConnectingCalendar,
    connectGoogleCalendar,
    clearCalendarAccessToken,
  } = useFirebase();

  const todayKey = useMemo(() => formatDateKeyLocal(new Date()), []);

  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  const [monthEvents, setMonthEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);

  // Local map of inquiryId -> Google Calendar event link (merged with live fetched events)
  const [localSyncedLinks, setLocalSyncedLinks] = useState<Record<string, string>>({});

  // Mandatory explicit confirmation modal state before creating a Calendar event
  const [draftPayload, setDraftPayload] = useState<CreateCalendarViewingPayload | null>(null);
  const [draftInquiry, setDraftInquiry] = useState<ViewingInquiry | null>(null);
  const [savingToCalendar, setSavingToCalendar] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const propertyById = useMemo(() => {
    const map = new Map<string, PropertyListing>();
    for (const property of properties) {
      map.set(property.id, property);
    }
    return map;
  }, [properties]);

  const inquiriesByDate = useMemo(() => {
    const map = new Map<string, ViewingInquiry[]>();
    for (const inq of inquiries) {
      if (inq.status === 'cancelled') continue;
      if (!isValidDateKey(inq.preferredDate)) continue;
      const list = map.get(inq.preferredDate) || [];
      list.push(inq);
      map.set(inq.preferredDate, list);
    }
    return map;
  }, [inquiries]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, GoogleCalendarEventItem[]>();
    for (const ev of monthEvents) {
      const list = map.get(ev.dateKey) || [];
      list.push(ev);
      map.set(ev.dateKey, list);
    }
    return map;
  }, [monthEvents]);

  const syncedLinksByInquiryId = useMemo(() => {
    const merged: Record<string, string> = { ...localSyncedLinks };
    for (const ev of monthEvents) {
      if (ev.inquiryId && ev.htmlLink) {
        merged[ev.inquiryId] = ev.htmlLink;
      }
    }
    return merged;
  }, [localSyncedLinks, monthEvents]);

  useEffect(() => {
    onSyncedLinksChange?.(syncedLinksByInquiryId);
  }, [syncedLinksByInquiryId, onSyncedLinksChange]);

  const fetchVisibleMonthEvents = useCallback(
    async (token: string, year: number, month: number) => {
      setLoadingEvents(true);
      setCalendarError(null);
      try {
        const items = await listMonthCalendarEvents(token, year, month);
        setMonthEvents(items);
      } catch (err) {
        if (err instanceof CalendarAuthExpiredError) {
          clearCalendarAccessToken();
          setMonthEvents([]);
        }
        setCalendarError(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดรายการจาก Google Calendar ได้'
        );
      } finally {
        setLoadingEvents(false);
      }
    },
    [clearCalendarAccessToken]
  );

  useEffect(() => {
    if (!isAdmin || !calendarAccessToken) return;
    void fetchVisibleMonthEvents(calendarAccessToken, viewMonth.year, viewMonth.month);
  }, [isAdmin, calendarAccessToken, viewMonth.year, viewMonth.month, fetchVisibleMonthEvents]);

  const openConfirmationForInquiry = useCallback(
    (inq: ViewingInquiry) => {
      const prop = propertyById.get(inq.propertyId);
      const projectCode = prop?.productCode?.trim() || inq.propertyId;
      const locationText = prop
        ? [prop.title, prop.district, prop.province].filter(Boolean).join(', ')
        : inq.propertyTitle;

      const draft = buildDefaultCalendarDraft(inq, projectCode, locationText);
      setDraftInquiry(inq);
      setDraftPayload(draft);
      setModalError(null);

      if (isValidDateKey(inq.preferredDate)) {
        const [y, m] = inq.preferredDate.split('-').map(Number);
        setSelectedDate(inq.preferredDate);
        setViewMonth({ year: y, month: m - 1 });
      }
    },
    [propertyById]
  );

  // Sync external trigger from appointment cards in InquiriesAndProfileView
  useEffect(() => {
    if (!isAdmin || !requestedInquiry) return;
    openConfirmationForInquiry(requestedInquiry);
    onClearRequestedInquiry();
  }, [isAdmin, requestedInquiry, openConfirmationForInquiry, onClearRequestedInquiry]);

  // Quick-jump date chips for scheduled appointments
  const upcomingDateChips = useMemo(() => {
    const keys = Array.from(inquiriesByDate.keys()).sort();
    const fromToday = keys.filter((k) => k >= todayKey);
    const chosen = fromToday.length > 0 ? fromToday.slice(0, 4) : keys.slice(-4).reverse();
    return chosen.map((dateKey) => ({
      dateKey,
      count: inquiriesByDate.get(dateKey)?.length || 0,
    }));
  }, [inquiriesByDate, todayKey]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewMonth.year, viewMonth.month, 1);
    const startWeekday = firstDayOfMonth.getDay();
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();

    const cells: Array<{ dateKey: string; day: number } | null> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const mm = String(viewMonth.month + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      cells.push({
        dateKey: `${viewMonth.year}-${mm}-${dd}`,
        day,
      });
    }
    return cells;
  }, [viewMonth.year, viewMonth.month]);

  if (!isAdmin) return null;

  const selectedDayInquiries = inquiriesByDate.get(selectedDate) || [];
  const selectedDayCalendarEvents = eventsByDate.get(selectedDate) || [];

  function shiftMonth(delta: number) {
    setViewMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function jumpToDate(dateKey: string) {
    if (!isValidDateKey(dateKey)) return;
    const [y, m] = dateKey.split('-').map(Number);
    setViewMonth({ year: y, month: m - 1 });
    setSelectedDate(dateKey);
  }

  async function handleConnectCalendar() {
    setCalendarError(null);
    setModalError(null);
    setCalendarNotice(null);
    try {
      const token = await connectGoogleCalendar();
      if (token) {
        setCalendarNotice('เชื่อมต่อ Google Calendar เรียบร้อยแล้ว');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Calendar ได้';
      if (draftPayload) {
        setModalError(msg);
      } else {
        setCalendarError(msg);
      }
    }
  }

  function handleDisconnectCalendar() {
    clearCalendarAccessToken();
    setMonthEvents([]);
    setCalendarError(null);
    setCalendarNotice('ยกเลิกการเชื่อมต่อ Google Calendar ชั่วคราวแล้ว');
  }

  async function handleConfirmCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!draftPayload || !calendarAccessToken) return;
    if (!draftPayload.summary.trim()) {
      setModalError('กรุณาระบุชื่อกิจกรรมก่อนบันทึกลง Google Calendar');
      return;
    }
    if (!isValidDateKey(draftPayload.date)) {
      setModalError('กรุณาระบุวันที่นัดหมายให้ถูกต้อง');
      return;
    }

    setSavingToCalendar(true);
    setModalError(null);
    setCalendarError(null);
    setCalendarNotice(null);

    try {
      const created = await createViewingCalendarEvent(calendarAccessToken, draftPayload);
      setLocalSyncedLinks((prev) => ({
        ...prev,
        [draftPayload.inquiryId]: created.htmlLink,
      }));
      setMonthEvents((prev) => {
        const filtered = prev.filter((item) => item.id !== created.id);
        return [...filtered, created];
      });
      setCalendarNotice(`บันทึกรายการ "${created.summary}" ลง Google Calendar เรียบร้อยแล้ว`);
      setDraftPayload(null);
      setDraftInquiry(null);
    } catch (err) {
      if (err instanceof CalendarAuthExpiredError) {
        clearCalendarAccessToken();
      }
      setModalError(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกลง Google Calendar ได้'
      );
    } finally {
      setSavingToCalendar(false);
    }
  }

  const previewEndTime = draftPayload
    ? addMinutesToTimeString(draftPayload.startTime, draftPayload.durationMinutes).endTime
    : '';

  return (
    <>
      <div className="ios-glass-panel rounded-2xl p-5 space-y-4">
        {/* Header */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#1B4332]/12 border border-[#1B4332]/20 text-[#1B4332] flex items-center justify-center shrink-0">
                <CalendarIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-900 truncate">
                  ปฏิทินนัดหมาย Admin
                </h3>
                <p className="text-[11px] text-zinc-600 truncate">
                  ดูวันนัดและบันทึกลง Google Calendar
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#1B4332] text-white text-[10px] font-medium shrink-0">
              <Shield className="w-3 h-3" />
              <span>เฉพาะ Admin</span>
            </span>
          </div>
        </div>

        {/* Google Calendar Connection Status Bar */}
        <div className="bg-white/52 backdrop-blur-md border border-white/80 rounded-xl p-3 space-y-2">
          {!calendarAccessToken ? (
            <div className="space-y-2.5">
              <p className="text-[11px] text-zinc-700 leading-relaxed">
                เชื่อมต่อบัญชี Google เพื่อดูคิวงานและบันทึกการนัดชมโครงการลงใน Google Calendar ของคุณโดยตรง
              </p>
              <button
                type="button"
                disabled={isConnectingCalendar}
                onClick={() => void handleConnectCalendar()}
                className="w-full inline-flex items-center justify-center gap-2.5 px-3.5 py-2 rounded-xl bg-white hover:bg-zinc-50 active:bg-zinc-100 text-[#1F1F1F] border border-[#747775]/40 shadow-2xs text-xs font-medium transition-all cursor-pointer disabled:opacity-60"
              >
                {isConnectingCalendar ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
                ) : (
                  <GoogleLogoSvg />
                )}
                <span>
                  {isConnectingCalendar ? 'กำลังเชื่อมต่อ...' : 'Sign in with Google'}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#0F9D58] shrink-0 shadow-[0_0_0_3px_rgba(15,157,88,0.18)]" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-zinc-900 truncate">
                    เชื่อมต่อ Google Calendar แล้ว
                  </p>
                  {user?.email && (
                    <p className="text-[10px] text-zinc-600 truncate">{user.email}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={loadingEvents}
                  onClick={() =>
                    void fetchVisibleMonthEvents(
                      calendarAccessToken,
                      viewMonth.year,
                      viewMonth.month
                    )
                  }
                  aria-label="รีเฟรชกิจกรรมจาก Google Calendar"
                  title="รีเฟรชกิจกรรมจาก Google Calendar"
                  className="p-1.5 rounded-lg bg-white/70 hover:bg-white border border-white/85 text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectCalendar}
                  aria-label="ยกเลิกการเชื่อมต่อ Google Calendar"
                  title="ยกเลิกการเชื่อมต่อ Google Calendar"
                  className="p-1.5 rounded-lg bg-white/70 hover:bg-red-50/90 border border-white/85 text-zinc-600 hover:text-red-700 transition-colors cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inline Feedback */}
        {calendarError && (
          <div className="flex items-start gap-2 bg-red-50/85 border border-red-200/80 rounded-xl px-3 py-2 text-[11px] text-red-800">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
            <span>{calendarError}</span>
          </div>
        )}
        {calendarNotice && (
          <div className="flex items-start gap-2 bg-emerald-50/85 border border-emerald-200/80 rounded-xl px-3 py-2 text-[11px] text-[#1B4332]">
            <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0F9D58]" />
            <span>{calendarNotice}</span>
          </div>
        )}

        {/* Mini Calendar Grid */}
        <div className="bg-white/48 backdrop-blur-md border border-white/80 rounded-xl p-3 space-y-2.5">
          {/* Month Controls */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="เดือนก่อนหน้า"
              className="p-1.5 rounded-lg bg-white/70 hover:bg-white border border-white/80 text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-zinc-900 tabular-nums truncate">
                {THAI_MONTHS[viewMonth.month]} {viewMonth.year + 543}
              </span>
              <button
                type="button"
                onClick={() => jumpToDate(todayKey)}
                className="px-2 py-0.5 text-[10px] font-medium rounded-md bg-white/75 hover:bg-white border border-white/85 text-[#1B4332] transition-colors cursor-pointer"
              >
                วันนี้
              </button>
            </div>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="เดือนถัดไป"
              className="p-1.5 rounded-lg bg-white/70 hover:bg-white border border-white/80 text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Weekday Labels */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {THAI_WEEKDAYS.map((dayLabel) => (
              <span
                key={dayLabel}
                className="text-[10px] font-semibold text-zinc-500 py-0.5"
              >
                {dayLabel}
              </span>
            ))}
          </div>

          {/* Day Cells */}
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-8" />;
              }

              const dayInquiries = inquiriesByDate.get(cell.dateKey) || [];
              const dayEvents = eventsByDate.get(cell.dateKey) || [];
              const isSelected = selectedDate === cell.dateKey;
              const isToday = todayKey === cell.dateKey;
              const hasInquiries = dayInquiries.length > 0;
              const hasPending = dayInquiries.some((i) => i.status === 'pending');
              const hasConfirmed = dayInquiries.some(
                (i) =>
                  i.status === 'confirmed' ||
                  i.status === 'waiting' ||
                  i.status === 'completed'
              );
              const hasCalendarEv = dayEvents.length > 0;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateKey)}
                  title={`${formatThaiFullDate(cell.dateKey)}${
                    hasInquiries ? ` — นัดชม ${dayInquiries.length} รายการ` : ''
                  }${hasCalendarEv ? ` — Google Calendar ${dayEvents.length} รายการ` : ''}`}
                  className={`relative h-8 rounded-lg flex flex-col items-center justify-center text-xs tabular-nums transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#1B4332] text-white font-semibold shadow-sm'
                      : isToday
                      ? 'bg-[#DCF4EC]/90 text-[#1B4332] font-semibold ring-1 ring-[#1B4332]/45 hover:bg-[#DCF4EC]'
                      : hasInquiries
                      ? 'bg-white/85 text-zinc-900 font-semibold hover:bg-white border border-[#1B4332]/20'
                      : 'text-zinc-700 hover:bg-white/75'
                  }`}
                >
                  <span className="leading-none">{cell.day}</span>
                  {(hasInquiries || hasCalendarEv) && (
                    <span className="flex items-center gap-0.5 mt-0.5">
                      {hasPending && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-amber-300' : 'bg-amber-500'
                          }`}
                        />
                      )}
                      {hasConfirmed && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-emerald-300' : 'bg-[#1B4332]'
                          }`}
                        />
                      )}
                      {hasCalendarEv && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-sky-200' : 'bg-[#4285F4]'
                          }`}
                        />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Compact Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/70 text-[10px] text-zinc-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              <span>รอยืนยัน</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1B4332]" />
              <span>ยืนยันแล้ว</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4285F4]" />
              <span>ใน Google Calendar</span>
            </span>
          </div>
        </div>

        {/* Quick Jump to Dates with Appointments */}
        {upcomingDateChips.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-zinc-700">วันที่มีนัดชมโครงการ:</p>
            <div className="flex flex-wrap gap-1.5">
              {upcomingDateChips.map((chip) => {
                const active = selectedDate === chip.dateKey;
                return (
                  <button
                    key={chip.dateKey}
                    type="button"
                    onClick={() => jumpToDate(chip.dateKey)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer tabular-nums ${
                      active
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white/65 hover:bg-white text-zinc-800 border-white/85'
                    }`}
                  >
                    {formatThaiShortDate(chip.dateKey)} ({chip.count})
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Date Agenda */}
        <div className="space-y-2.5 pt-1 border-t border-white/65">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-zinc-900">
              ตารางวันที่ {formatThaiFullDate(selectedDate)}
            </h4>
            <span className="text-[11px] text-zinc-600 tabular-nums">
              {selectedDayInquiries.length} นัดชม
            </span>
          </div>

          {selectedDayInquiries.length === 0 ? (
            <div className="bg-white/45 border border-white/75 rounded-xl px-3.5 py-3 text-center text-[11px] text-zinc-600">
              ไม่มีรายการนัดชมโครงการในวันที่เลือก
            </div>
          ) : (
            <div className="space-y-2">
              {selectedDayInquiries.map((inq) => {
                const prop = propertyById.get(inq.propertyId);
                const code = prop?.productCode?.trim() || inq.propertyId;
                const syncedUrl = syncedLinksByInquiryId[inq.id];

                return (
                  <div
                    key={inq.id}
                    className="bg-white/65 backdrop-blur-md border border-white/85 rounded-xl p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenPropertyById(inq.propertyId)}
                        className="text-left group cursor-pointer min-w-0"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#1B4332] text-white">
                            {code}
                          </span>
                          <span className="text-xs font-semibold text-zinc-900 group-hover:text-[#1B4332] transition-colors line-clamp-1">
                            {inq.propertyTitle}
                          </span>
                        </div>
                      </button>
                      <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#E6F7F5] text-[#1B4332] shrink-0">
                        {INQUIRY_STATUS_LABELS[inq.status]}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-700">
                      <span className="inline-flex items-center gap-1">
                        <User className="w-3 h-3 text-zinc-500" />
                        <span className="font-medium text-zinc-900">{inq.buyerName}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Phone className="w-3 h-3 text-zinc-500" />
                        <span>{inq.buyerPhone}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {syncedUrl ? (
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1B4332]">
                            <CalendarCheck2 className="w-3.5 h-3.5 text-[#0F9D58]" />
                            <span>บันทึกใน Calendar แล้ว</span>
                          </span>
                          <a
                            href={syncedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-[#E6F7F5] border border-[#1B4332]/25 text-[#1B4332] rounded-lg transition-colors"
                          >
                            <span>เปิดดู</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openConfirmationForInquiry(inq)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium bg-[#1B4332] hover:bg-[#143326] text-white rounded-lg shadow-2xs transition-colors cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>บันทึกลง Google Calendar</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Existing Google Calendar Events on Selected Date */}
          {calendarAccessToken && selectedDayCalendarEvents.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-medium text-zinc-700">
                กิจกรรมใน Google Calendar วันนี้ ({selectedDayCalendarEvents.length})
              </p>
              <div className="space-y-1.5">
                {selectedDayCalendarEvents.map((ev) => (
                  <a
                    key={ev.id}
                    href={ev.htmlLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 bg-[#EEF6FF]/75 hover:bg-[#E3F0FF]/90 border border-[#4285F4]/25 rounded-xl px-3 py-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-zinc-900 truncate">
                        {ev.summary}
                      </p>
                      <p className="text-[10px] text-zinc-600 tabular-nums">
                        {ev.startTimeLabel}
                        {ev.endTimeLabel ? ` – ${ev.endTimeLabel} น.` : ''}
                      </p>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-[#4285F4] shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mandatory Explicit Confirmation Dialog Before Writing to Google Calendar */}
      {draftPayload && (
        <div
          className="fixed inset-0 z-50 bg-[#0B272B]/35 backdrop-blur-[6px] flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            if (!savingToCalendar) {
              setDraftPayload(null);
              setDraftInquiry(null);
              setModalError(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="admin-calendar-confirm-title"
            className="bg-gradient-to-br from-[#ECFBFA]/92 via-[#D8F3F3]/86 to-[#E5F8F6]/90 backdrop-blur-2xl backdrop-saturate-200 border border-white/80 rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),0_32px_80px_-24px_rgba(11,58,66,0.38)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-white/70 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                  <CalendarPlus className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3
                    id="admin-calendar-confirm-title"
                    className="text-sm sm:text-base font-semibold text-zinc-900 truncate"
                  >
                    ยืนยันการบันทึกลง Google Calendar
                  </h3>
                  <p className="text-[11px] text-zinc-600 truncate">
                    ตรวจสอบรายละเอียดนัดหมายก่อนสร้างกิจกรรมในปฏิทินของคุณ
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingToCalendar}
                aria-label="ปิดหน้าต่างยืนยันการบันทึกลงปฏิทิน"
                onClick={() => {
                  setDraftPayload(null);
                  setDraftInquiry(null);
                  setModalError(null);
                }}
                className="p-2 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-white/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleConfirmCreateEvent(e)} className="p-6 space-y-4">
              {modalError && (
                <div className="flex items-start gap-2 bg-red-50/90 border border-red-200 rounded-xl px-3.5 py-2.5 text-xs text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{modalError}</span>
                </div>
              )}

              {/* Google Calendar Auth Gate inside confirmation modal if not yet connected */}
              {!calendarAccessToken ? (
                <div className="bg-white/65 border border-white/85 rounded-2xl p-5 text-center space-y-3">
                  <p className="text-xs font-medium text-zinc-800">
                    กรุณาเชื่อมต่อบัญชี Google Calendar ก่อนยืนยันการบันทึกนัดหมายนี้
                  </p>
                  <button
                    type="button"
                    disabled={isConnectingCalendar}
                    onClick={() => void handleConnectCalendar()}
                    className="inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-50 text-[#1F1F1F] border border-[#747775]/40 shadow-sm text-xs sm:text-sm font-medium transition-all cursor-pointer disabled:opacity-60"
                  >
                    {isConnectingCalendar ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
                    ) : (
                      <GoogleLogoSvg />
                    )}
                    <span>
                      {isConnectingCalendar ? 'กำลังเชื่อมต่อ...' : 'Sign in with Google'}
                    </span>
                  </button>
                </div>
              ) : (
                <>
                  {/* Event Summary */}
                  <div>
                    <label
                      htmlFor="cal-event-summary"
                      className="block text-xs font-medium text-zinc-800 mb-1"
                    >
                      ชื่อกิจกรรมใน Google Calendar
                    </label>
                    <input
                      id="cal-event-summary"
                      type="text"
                      required
                      value={draftPayload.summary}
                      onChange={(e) =>
                        setDraftPayload((prev) =>
                          prev ? { ...prev, summary: e.target.value } : prev
                        )
                      }
                      className="w-full px-3 py-2 text-sm bg-white/75 border border-white/85 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                    />
                  </div>

                  {/* Date + Start Time + Duration */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="cal-event-date"
                        className="block text-xs font-medium text-zinc-800 mb-1"
                      >
                        วันที่นัดหมาย
                      </label>
                      <input
                        id="cal-event-date"
                        type="date"
                        required
                        value={draftPayload.date}
                        onChange={(e) =>
                          setDraftPayload((prev) =>
                            prev ? { ...prev, date: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white/75 border border-white/85 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="cal-event-time"
                        className="block text-xs font-medium text-zinc-800 mb-1"
                      >
                        เวลาเริ่ม (น.)
                      </label>
                      <input
                        id="cal-event-time"
                        type="time"
                        required
                        value={draftPayload.startTime}
                        onChange={(e) =>
                          setDraftPayload((prev) =>
                            prev ? { ...prev, startTime: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white/75 border border-white/85 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="cal-event-duration"
                        className="block text-xs font-medium text-zinc-800 mb-1"
                      >
                        ระยะเวลา
                      </label>
                      <select
                        id="cal-event-duration"
                        value={draftPayload.durationMinutes}
                        onChange={(e) =>
                          setDraftPayload((prev) =>
                            prev
                              ? { ...prev, durationMinutes: Number(e.target.value) }
                              : prev
                          )
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white/75 border border-white/85 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                      >
                        {DURATION_OPTIONS.map((opt) => (
                          <option key={opt.minutes} value={opt.minutes}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Location */}
                  <div>
                    <label
                      htmlFor="cal-event-location"
                      className="block text-xs font-medium text-zinc-800 mb-1"
                    >
                      สถานที่ / โครงการ
                    </label>
                    <div className="relative">
                      <MapPin className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="cal-event-location"
                        type="text"
                        value={draftPayload.location}
                        onChange={(e) =>
                          setDraftPayload((prev) =>
                            prev ? { ...prev, location: e.target.value } : prev
                          )
                        }
                        className="w-full pl-8 pr-3 py-2 text-sm bg-white/75 border border-white/85 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                      />
                    </div>
                  </div>

                  {/* Description */}
                  <div>
                    <label
                      htmlFor="cal-event-desc"
                      className="block text-xs font-medium text-zinc-800 mb-1"
                    >
                      รายละเอียดกิจกรรม
                    </label>
                    <textarea
                      id="cal-event-desc"
                      rows={4}
                      value={draftPayload.description}
                      onChange={(e) =>
                        setDraftPayload((prev) =>
                          prev ? { ...prev, description: e.target.value } : prev
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-white/75 border border-white/85 rounded-xl text-zinc-900 leading-relaxed focus:outline-none focus:bg-white focus:border-[#1B4332]"
                    />
                  </div>

                  {/* Explicit Confirmation Summary Box */}
                  <div className="bg-amber-50/88 border border-amber-300/80 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-zinc-800">
                    <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-zinc-900">
                        ยืนยันการสร้างกิจกรรมใหม่ใน Google Calendar ของคุณ?
                      </p>
                      <p className="text-zinc-700">
                        วันที่ {formatThaiFullDate(draftPayload.date)} เวลา{' '}
                        {draftPayload.startTime} – {previewEndTime} น. (Asia/Bangkok)
                        {draftInquiry ? ` • ลูกค้า: ${draftInquiry.buyerName}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={savingToCalendar}
                      onClick={() => {
                        setDraftPayload(null);
                        setDraftInquiry(null);
                        setModalError(null);
                      }}
                      className="px-4 py-2 text-xs font-medium bg-white/80 hover:bg-white border border-stone-200 text-zinc-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={savingToCalendar}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1B4332] hover:bg-[#143326] text-white rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {savingToCalendar ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>กำลังบันทึก...</span>
                        </>
                      ) : (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>ยืนยันบันทึกลง Google Calendar</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </>
  );
}
