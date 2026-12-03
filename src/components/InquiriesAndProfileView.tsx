import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { AdminMiniCalendar } from './AdminMiniCalendar';
import {
  INQUIRY_LIMITS,
  INQUIRY_STATUS_LABELS,
  USER_LIMITS,
  USER_ROLE_LABELS,
  type InquiryCompletionInput,
  type InquiryConfirmationInput,
  type InquiryStatus,
  type PropertyListing,
  type ViewingInquiry,
} from '../types/property';

const STAFF_ROLE_PRESETS = [
  'นายหน้า (Agent)',
  'พนักงานขาย',
  'ผู้ดูแลโครงการ',
  'ผู้ดูแลระบบ',
] as const;

const APPOINTMENT_STEPS: ReadonlyArray<{
  key: 'confirmed' | 'waiting' | 'completed';
  stepNumber: number;
  label: string;
}> = [
  { key: 'confirmed', stepNumber: 1, label: 'ยืนยันการนัดชม' },
  { key: 'waiting', stepNumber: 2, label: 'รอการเข้าชม' },
  { key: 'completed', stepNumber: 3, label: 'เข้าชมเสร็จสิ้น' },
];

function getAppointmentStepRank(status: InquiryStatus): number {
  if (status === 'confirmed') return 1;
  if (status === 'waiting') return 2;
  if (status === 'completed') return 3;
  return 0;
}

interface InquiriesAndProfileViewProps {
  properties: PropertyListing[];
  buyerInquiries: ViewingInquiry[];
  sellerInquiries: ViewingInquiry[];
  onUpdateInquiryStatus: (
    inquiryId: string,
    status: InquiryStatus,
    confirmation?: InquiryConfirmationInput,
    completion?: InquiryCompletionInput
  ) => Promise<void>;
  onUpdateInquiryDate: (
    inquiryId: string,
    preferredDate: string,
    confirmation?: InquiryConfirmationInput,
    nextStatus?: 'confirmed' | 'waiting'
  ) => Promise<void>;
  onOpenPropertyById: (propertyId: string) => void;
  focusInquiryId?: string | null;
  onClearFocusInquiry?: () => void;
}

export function InquiriesAndProfileView({
  properties,
  buyerInquiries,
  sellerInquiries,
  onUpdateInquiryStatus,
  onUpdateInquiryDate,
  onOpenPropertyById,
  focusInquiryId,
  onClearFocusInquiry,
}: InquiriesAndProfileViewProps) {
  const {
    user,
    userPublic,
    userPrivate,
    userRole,
    isAdmin,
    canManageListings,
    signInWithGoogle,
    updatePrivateContact,
  } = useFirebase();
  const [tab, setTab] = useState<'buyer' | 'seller'>(() =>
    canManageListings ? 'seller' : 'buyer'
  );
  const [phone, setPhone] = useState('');
  const [preferredProvince, setPreferredProvince] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  // Inline Agent / Staff form state (shared by Step 1 confirm & Step 3 complete)
  const [staffFormState, setStaffFormState] = useState<{
    inquiryId: string;
    mode: 'confirm' | 'complete';
  } | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [confirmDate, setConfirmDate] = useState('');
  const [confirmNote, setConfirmNote] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

  // Admin-only Google Calendar quick-link trigger & synced links map
  const [calendarRequestInquiry, setCalendarRequestInquiry] =
    useState<ViewingInquiry | null>(null);
  const [calendarSyncedLinks, setCalendarSyncedLinks] = useState<Record<string, string>>(
    {}
  );
  const handleClearCalendarRequest = useCallback(() => {
    setCalendarRequestInquiry(null);
  }, []);

  useEffect(() => {
    if (!focusInquiryId) return;
    if (canManageListings) {
      setTab('seller');
    }
    const scrollTimer = window.setTimeout(() => {
      const el = document.getElementById(`inquiry-card-${focusInquiryId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    const clearTimer = window.setTimeout(() => {
      onClearFocusInquiry?.();
    }, 4500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [focusInquiryId, canManageListings, onClearFocusInquiry]);

  // Inline viewing date reschedule + confirmation workflow state (for 'confirmed' & 'waiting')
  const [editingDateInquiryId, setEditingDateInquiryId] = useState<string | null>(null);
  const [rescheduleStep, setRescheduleStep] = useState<'edit' | 'confirm'>('edit');
  const [nextPreferredDate, setNextPreferredDate] = useState('');
  const [rescheduleStaffName, setRescheduleStaffName] = useState('');
  const [rescheduleStaffRole, setRescheduleStaffRole] = useState('');
  const [rescheduleStaffPhone, setRescheduleStaffPhone] = useState('');
  const [rescheduleNote, setRescheduleNote] = useState('');
  const [rescheduleTargetStatus, setRescheduleTargetStatus] = useState<'confirmed' | 'waiting'>(
    'confirmed'
  );
  const [savingDate, setSavingDate] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);

  const propertyCodeById = useMemo(() => {
    const map = new Map<string, string>();
    for (const property of properties) {
      const code = property.productCode?.trim();
      if (code) map.set(property.id, code);
    }
    return map;
  }, [properties]);

  useEffect(() => {
    if (!canManageListings && tab === 'seller') {
      setTab('buyer');
    }
  }, [canManageListings, tab]);

  useEffect(() => {
    if (userPrivate) {
      setPhone(userPrivate.phone || '');
      setPreferredProvince(userPrivate.preferredProvince || '');
    }
  }, [userPrivate]);

  if (!user) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-16">
        <div className="ios-glass-panel rounded-3xl p-10 text-center max-w-xl mx-auto space-y-4">
          <h2 className="text-2xl font-semibold text-zinc-900">
            คำถาม นัดชมโครงการ และข้อมูลติดต่อ
          </h2>
          <p className="text-sm text-zinc-700 leading-relaxed">
            เข้าสู่ระบบด้วยบัญชี Google (Gmail) เพื่อตรวจสอบสถานะคำถามและการนัดชมโครงการที่คุณส่งไว้
            และบันทึกข้อมูลติดต่อส่วนตัว
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="px-6 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-xl hover:bg-[#143326] shadow-sm transition-colors cursor-pointer"
          >
            เข้าสู่ระบบด้วย Gmail
          </button>
        </div>
      </section>
    );
  }

  function openStaffForm(inq: ViewingInquiry, mode: 'confirm' | 'complete') {
    const defaultRole =
      userRole === 'admin' ? 'ผู้ดูแลระบบ' : 'นายหน้า (Agent)';
    setStaffFormState({ inquiryId: inq.id, mode });
    if (mode === 'complete') {
      setStaffName(
        inq.completedByName?.trim() ||
          inq.confirmedByName?.trim() ||
          userPublic?.displayName?.trim() ||
          user?.displayName?.trim() ||
          ''
      );
      setStaffRole(
        inq.completedByRole?.trim() ||
          inq.confirmedByRole?.trim() ||
          defaultRole
      );
      setStaffPhone(
        inq.completedByPhone?.trim() ||
          inq.confirmedByPhone?.trim() ||
          userPrivate?.phone?.trim() ||
          ''
      );
      setConfirmDate(inq.preferredDate || '');
      setConfirmNote(inq.completionNote?.trim() || '');
    } else {
      setStaffName(
        inq.confirmedByName?.trim() ||
          userPublic?.displayName?.trim() ||
          user?.displayName?.trim() ||
          ''
      );
      setStaffRole(inq.confirmedByRole?.trim() || defaultRole);
      setStaffPhone(inq.confirmedByPhone?.trim() || userPrivate?.phone?.trim() || '');
      setConfirmDate(inq.preferredDate || '');
      setConfirmNote(inq.confirmationNote?.trim() || '');
    }
    setConfirmError(null);
  }

  function closeStaffForm() {
    setStaffFormState(null);
    setConfirmError(null);
  }

  async function handleSubmitStaffForm(
    e: React.FormEvent,
    inq: ViewingInquiry,
    mode: 'confirm' | 'complete'
  ) {
    e.preventDefault();
    const trimmedName = staffName.trim();
    if (!trimmedName) {
      setConfirmError(
        mode === 'complete'
          ? 'กรุณาระบุชื่อ Agent หรือพนักงานผู้ดูแลการเข้าชมเสร็จสิ้น'
          : 'กรุณาระบุชื่อ Agent หรือพนักงานผู้ยืนยันนัดหมาย'
      );
      return;
    }

    if (mode === 'confirm' && !confirmDate.trim()) {
      setConfirmError('กรุณาระบุวันที่นัดเข้าชมโครงการ');
      return;
    }

    setSubmittingConfirm(true);
    setConfirmError(null);
    try {
      if (mode === 'complete') {
        await onUpdateInquiryStatus(inq.id, 'completed', undefined, {
          completedByName: trimmedName,
          completedByRole: staffRole.trim(),
          completedByPhone: staffPhone.trim(),
          completionNote: confirmNote.trim(),
        });
      } else {
        const targetStatus: InquiryStatus =
          inq.status === 'waiting' ? 'waiting' : 'confirmed';
        await onUpdateInquiryStatus(inq.id, targetStatus, {
          preferredDate: confirmDate.trim() || inq.preferredDate,
          confirmedByName: trimmedName,
          confirmedByRole: staffRole.trim(),
          confirmedByPhone: staffPhone.trim(),
          confirmationNote: confirmNote.trim(),
        });
      }
      setStaffFormState(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSubmittingConfirm(false);
    }
  }

  function openDateEditor(inq: ViewingInquiry) {
    if (inq.status !== 'confirmed' && inq.status !== 'waiting') return;
    const defaultRole =
      userRole === 'admin' ? 'ผู้ดูแลระบบ' : 'นายหน้า (Agent)';
    setEditingDateInquiryId(inq.id);
    setRescheduleStep('edit');
    setNextPreferredDate(inq.preferredDate || '');
    setRescheduleStaffName(
      inq.confirmedByName?.trim() ||
        userPublic?.displayName?.trim() ||
        user?.displayName?.trim() ||
        ''
    );
    setRescheduleStaffRole(inq.confirmedByRole?.trim() || defaultRole);
    setRescheduleStaffPhone(
      inq.confirmedByPhone?.trim() || userPrivate?.phone?.trim() || ''
    );
    setRescheduleNote(inq.confirmationNote?.trim() || '');
    setRescheduleTargetStatus('confirmed');
    setDateError(null);
  }

  function closeDateEditor() {
    setEditingDateInquiryId(null);
    setRescheduleStep('edit');
    setNextPreferredDate('');
    setDateError(null);
  }

  function handleProceedToDateConfirmation(e: React.FormEvent, inq: ViewingInquiry) {
    e.preventDefault();
    if (inq.status !== 'confirmed' && inq.status !== 'waiting') {
      setDateError('สามารถเปลี่ยนแปลงวันที่นัดชมได้เฉพาะในขั้นตอนยืนยันการนัดชม และรอการเข้าชมเท่านั้น');
      return;
    }
    if (!nextPreferredDate.trim()) {
      setDateError('กรุณาเลือกวันที่นัดเข้าชมใหม่');
      return;
    }
    if (!rescheduleStaffName.trim()) {
      setDateError('กรุณาระบุชื่อ Agent หรือพนักงานผู้ยืนยันการเปลี่ยนวันนัด');
      return;
    }
    setDateError(null);
    setRescheduleStep('confirm');
  }

  async function handleConfirmRescheduledDate(inq: ViewingInquiry) {
    if (inq.status !== 'confirmed' && inq.status !== 'waiting') {
      setDateError('สามารถเปลี่ยนแปลงวันที่นัดชมได้เฉพาะในขั้นตอนยืนยันการนัดชม และรอการเข้าชมเท่านั้น');
      return;
    }
    const trimmedDate = nextPreferredDate.trim();
    const trimmedStaff = rescheduleStaffName.trim();
    if (!trimmedDate || !trimmedStaff) {
      setDateError('กรุณากรอกวันที่นัดหมายใหม่และชื่อผู้ยืนยันให้ครบถ้วน');
      setRescheduleStep('edit');
      return;
    }
    setSavingDate(true);
    setDateError(null);
    try {
      await onUpdateInquiryDate(
        inq.id,
        trimmedDate,
        {
          preferredDate: trimmedDate,
          confirmedByName: trimmedStaff,
          confirmedByRole: rescheduleStaffRole.trim(),
          confirmedByPhone: rescheduleStaffPhone.trim(),
          confirmationNote: rescheduleNote.trim(),
        },
        rescheduleTargetStatus
      );
      setEditingDateInquiryId(null);
      setRescheduleStep('edit');
      setNextPreferredDate('');
    } catch (err) {
      setDateError(
        err instanceof Error ? err.message : 'ไม่สามารถยืนยันการเปลี่ยนวันที่นัดชมได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSavingDate(false);
    }
  }

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSaved(false);
    try {
      await updatePrivateContact(phone, preferredProvince);
      setProfileSaved(true);
    } finally {
      setSavingProfile(false);
    }
  }

  const effectiveTab: 'buyer' | 'seller' = canManageListings ? tab : 'buyer';
  const ownBuyerInquiries = buyerInquiries.filter((inq) => inq.buyerId === user.uid);
  const activeList = effectiveTab === 'seller' ? sellerInquiries : ownBuyerInquiries;

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-10 space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Inquiries Management */}
        <div className="lg:col-span-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/65 pb-4">
            <div>
              <h2 className="text-2xl font-semibold text-zinc-900">
                {canManageListings ? 'จัดการคำถามและนัดชมโครงการ' : 'นัดชมโครงการที่คุณส่งไว้'}
              </h2>
              <p className="text-sm text-zinc-600 mt-0.5">
                {canManageListings
                  ? 'ติดตามคำขอชมโครงการและยืนยันนัดหมายจากผู้สนใจทั้งหมดแบบเรียลไทม์'
                  : 'แสดงเฉพาะรายการคำถามและนัดชมโครงการที่คุณเป็นผู้ส่งเท่านั้น'}
              </p>
            </div>

            {canManageListings && (
              <div className="flex items-center gap-1 p-1 ios-segmented-track rounded-xl self-start">
                <button
                  type="button"
                  onClick={() => {
                    setTab('buyer');
                    closeStaffForm();
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                    tab === 'buyer'
                      ? 'bg-white/95 text-zinc-900 shadow-sm'
                      : 'text-zinc-700 hover:text-zinc-900'
                  }`}
                >
                  นัดชมของฉัน ({buyerInquiries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('seller')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                    tab === 'seller'
                      ? 'bg-white/95 text-zinc-900 shadow-sm'
                      : 'text-zinc-700 hover:text-zinc-900'
                  }`}
                >
                  คำขอชมโครงการทั้งหมด ({sellerInquiries.length})
                </button>
              </div>
            )}
          </div>

          {activeList.length === 0 ? (
            <div className="ios-glass-panel rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-900">
                {effectiveTab === 'buyer'
                  ? 'ยังไม่มีคำถามหรือรายการนัดชมที่คุณส่งไว้'
                  : 'ยังไม่มีผู้ติดต่อส่งคำถามหรือขอนัดชมโครงการ'}
              </p>
              <p className="text-xs text-zinc-600">
                {effectiveTab === 'buyer'
                  ? 'เลือกดูโครงการที่สนใจแล้วส่งคำถามหรือนัดชมได้ทันที'
                  : 'เมื่อมีผู้สนใจส่งคำถามหรือนัดชมในโครงการ รายการจะปรากฏที่นี่'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeList.map((inq) => {
                const activeFormMode =
                  staffFormState?.inquiryId === inq.id ? staffFormState.mode : null;
                const isConfirmFormOpen = activeFormMode === 'confirm';
                const isCompleteFormOpen = activeFormMode === 'complete';
                const isAnyStaffFormOpen = activeFormMode !== null;
                const hasConfirmedByInfo = Boolean(inq.confirmedByName?.trim());
                const hasCompletedByInfo = Boolean(inq.completedByName?.trim());

                const isFocused = focusInquiryId === inq.id;

                return (
                  <div
                    key={inq.id}
                    id={`inquiry-card-${inq.id}`}
                    className={`ios-glass-panel rounded-2xl p-5 space-y-3 transition-all duration-300 ${
                      isFocused
                        ? 'ring-2 ring-[#1B4332] bg-emerald-50/75 shadow-[0_14px_34px_-12px_rgba(27,67,50,0.38)]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenPropertyById(inq.propertyId)}
                          className="inline-flex flex-wrap items-center gap-2 text-base font-semibold text-zinc-900 hover:text-[#1B4332] text-left transition-colors cursor-pointer"
                        >
                          <span className="font-mono text-xs font-semibold tracking-wide tabular-nums px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-[#1B4332] to-[#1F5E4E] text-[#F2FBF8] border border-white/35 shadow-[0_4px_12px_-4px_rgba(27,67,50,0.5)] shrink-0">
                            {propertyCodeById.get(inq.propertyId) || inq.propertyId}
                          </span>
                          <span>{inq.propertyTitle}</span>
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>วันที่นัด: {inq.preferredDate}</span>
                          </span>
                          {effectiveTab === 'seller' &&
                            (inq.status === 'confirmed' || inq.status === 'waiting') && (
                              <button
                                type="button"
                                onClick={() =>
                                  editingDateInquiryId === inq.id
                                    ? closeDateEditor()
                                    : openDateEditor(inq)
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#1B4332] bg-white/75 hover:bg-white border border-[#1B4332]/25 rounded-lg transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>
                                  {editingDateInquiryId === inq.id ? 'ปิดแก้ไขวันที่' : 'เปลี่ยนวันนัด'}
                                </span>
                              </button>
                            )}
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              inq.status === 'confirmed' || inq.status === 'completed'
                                ? 'text-[#1B4332] font-medium'
                                : inq.status === 'waiting'
                                ? 'text-teal-800 font-medium'
                                : inq.status === 'cancelled'
                                ? 'text-red-700 font-medium'
                                : 'text-zinc-900 font-medium'
                            }
                          >
                            {INQUIRY_STATUS_LABELS[inq.status]}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isAdmin &&
                          effectiveTab === 'seller' &&
                          inq.status !== 'cancelled' &&
                          (calendarSyncedLinks[inq.id] ? (
                            <a
                              href={calendarSyncedLinks[inq.id]}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1B4332] bg-[#DCF4EC]/85 hover:bg-[#DCF4EC] border border-[#1B4332]/25 rounded-xl transition-colors"
                              title="เปิดดูรายการนี้ใน Google Calendar"
                            >
                              <CalendarCheck2 className="w-3.5 h-3.5 text-[#0F9D58]" />
                              <span>อยู่ใน Calendar แล้ว</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCalendarRequestInquiry(inq)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1B4332] bg-white/72 hover:bg-white border border-[#1B4332]/25 rounded-xl shadow-2xs transition-colors cursor-pointer"
                              title="บันทึกรายการนัดหมายนี้ลง Google Calendar (เฉพาะ Admin)"
                            >
                              <CalendarPlus className="w-3.5 h-3.5" />
                              <span>ลง Calendar</span>
                            </button>
                          ))}

                        {effectiveTab === 'buyer' && inq.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void onUpdateInquiryStatus(inq.id, 'cancelled')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50/80 hover:bg-red-100/90 border border-red-200/70 rounded-xl transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>ยกเลิกนัด</span>
                          </button>
                        )}

                        {effectiveTab === 'seller' &&
                          (inq.status === 'pending' ||
                            inq.status === 'confirmed' ||
                            inq.status === 'waiting') && (
                            <>
                              {inq.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isConfirmFormOpen
                                      ? closeStaffForm()
                                      : openStaffForm(inq, 'confirm')
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>
                                    {isConfirmFormOpen ? 'ซ่อนฟอร์มยืนยัน' : 'ยืนยันการนัดชม'}
                                  </span>
                                </button>
                              )}
                              {inq.status === 'confirmed' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isAnyStaffFormOpen) closeStaffForm();
                                    void onUpdateInquiryStatus(inq.id, 'waiting');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>รอการเข้าชม</span>
                                </button>
                              )}
                              {inq.status === 'waiting' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    isCompleteFormOpen
                                      ? closeStaffForm()
                                      : openStaffForm(inq, 'complete')
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>
                                    {isCompleteFormOpen ? 'ซ่อนฟอร์มปิดงาน' : 'เข้าชมเสร็จสิ้น'}
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (isAnyStaffFormOpen) closeStaffForm();
                                  void onUpdateInquiryStatus(inq.id, 'cancelled');
                                }}
                                className="px-3 py-1.5 text-xs font-medium text-zinc-800 bg-white/60 hover:bg-white/85 border border-white/75 rounded-xl transition-colors cursor-pointer"
                              >
                                ปฏิเสธ
                              </button>
                            </>
                          )}
                      </div>
                    </div>

                    {/* 2-Step Inline Date Reschedule + Viewing Date Confirmation Workflow ('confirmed' & 'waiting') */}
                    {effectiveTab === 'seller' &&
                      editingDateInquiryId === inq.id &&
                      (inq.status === 'confirmed' || inq.status === 'waiting') && (
                        <div className="bg-[#DEF4F1]/82 backdrop-blur-xl border border-white/85 rounded-2xl p-4 space-y-3.5 shadow-sm">
                          {/* Step Header */}
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1B4332]">
                                <Calendar className="w-4 h-4 shrink-0" />
                                <span>ขบวนการเปลี่ยนแปลงและยืนยันวันนัดเข้าชม</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                                    rescheduleStep === 'edit'
                                      ? 'bg-[#1B4332] text-white'
                                      : 'bg-[#DCF4EC] text-[#1B4332]'
                                  }`}
                                >
                                  <span>1. เลือกวันนัดใหม่</span>
                                </span>
                                <span className="text-zinc-400">→</span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${
                                    rescheduleStep === 'confirm'
                                      ? 'bg-[#1B4332] text-white'
                                      : 'bg-white/75 text-zinc-600'
                                  }`}
                                >
                                  <span>2. ยืนยันการนัดวันเข้าชม</span>
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={savingDate}
                              onClick={closeDateEditor}
                              aria-label="ปิดหน้าต่างเปลี่ยนวันนัด"
                              className="p-1 text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-white/60 transition-colors cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          {rescheduleStep === 'edit' ? (
                            <form
                              onSubmit={(e) => handleProceedToDateConfirmation(e, inq)}
                              className="space-y-3"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-zinc-800 mb-1">
                                    วันที่นัดเข้าชมใหม่ <span className="text-red-600">*</span>
                                  </label>
                                  <input
                                    type="date"
                                    required
                                    aria-label="เลือกวันที่นัดหมายใหม่"
                                    value={nextPreferredDate}
                                    onChange={(e) => {
                                      setNextPreferredDate(e.target.value);
                                      if (dateError) setDateError(null);
                                    }}
                                    className="w-full px-3 py-2 text-sm bg-white/85 border border-white/90 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                                  />
                                  <p className="mt-1 text-[11px] text-zinc-600">
                                    วันนัดเดิม: <span className="font-medium text-zinc-800">{inq.preferredDate}</span>
                                  </p>
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-zinc-800 mb-1">
                                    ผู้ยืนยันการเปลี่ยนวันนัด <span className="text-red-600">*</span>
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    maxLength={INQUIRY_LIMITS.confirmedByNameMax}
                                    placeholder="ชื่อ Agent หรือพนักงานผู้ยืนยัน"
                                    value={rescheduleStaffName}
                                    onChange={(e) => {
                                      setRescheduleStaffName(e.target.value);
                                      if (dateError) setDateError(null);
                                    }}
                                    className="w-full px-3 py-2 text-sm bg-white/85 border border-white/90 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-medium text-zinc-800 mb-1">
                                    ตำแหน่ง / บทบาท
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={INQUIRY_LIMITS.confirmedByRoleMax}
                                    placeholder="เช่น นายหน้า (Agent), ผู้ดูแลระบบ"
                                    value={rescheduleStaffRole}
                                    onChange={(e) => setRescheduleStaffRole(e.target.value)}
                                    className="w-full px-3 py-2 text-sm bg-white/85 border border-white/90 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                                  />
                                </div>

                                <div>
                                  <label className="block text-xs font-medium text-zinc-800 mb-1">
                                    เบอร์โทรติดต่อผู้ยืนยัน
                                  </label>
                                  <input
                                    type="tel"
                                    maxLength={INQUIRY_LIMITS.confirmedByPhoneMax}
                                    placeholder="08X-XXX-XXXX"
                                    value={rescheduleStaffPhone}
                                    onChange={(e) => setRescheduleStaffPhone(e.target.value)}
                                    className="w-full px-3 py-2 text-sm bg-white/85 border border-white/90 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-xs font-medium text-zinc-800 mb-1">
                                  หมายเหตุ / เหตุผลการเปลี่ยนวันนัด (ไม่บังคับ)
                                </label>
                                <input
                                  type="text"
                                  maxLength={INQUIRY_LIMITS.confirmationNoteMax}
                                  placeholder="เช่น ลูกค้าขอเลื่อนนัดเข้าชมเป็นช่วงบ่าย เวลา 14:00 น."
                                  value={rescheduleNote}
                                  onChange={(e) => setRescheduleNote(e.target.value)}
                                  className="w-full px-3 py-2 text-sm bg-white/85 border border-white/90 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white focus:border-[#1B4332]"
                                />
                              </div>

                              {inq.status === 'waiting' && (
                                <div className="space-y-1.5">
                                  <p className="text-xs font-medium text-zinc-800">
                                    สถานะหลังยืนยันวันนัดใหม่
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setRescheduleTargetStatus('confirmed')}
                                      className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                                        rescheduleTargetStatus === 'confirmed'
                                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                          : 'bg-white/75 text-zinc-800 border-white/90 hover:bg-white'
                                      }`}
                                    >
                                      ยืนยันการนัดชมใหม่ (เริ่มขั้นที่ 1)
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setRescheduleTargetStatus('waiting')}
                                      className={`px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                                        rescheduleTargetStatus === 'waiting'
                                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                          : 'bg-white/75 text-zinc-800 border-white/90 hover:bg-white'
                                      }`}
                                    >
                                      คงสถานะรอการเข้าชม (ขั้นที่ 2)
                                    </button>
                                  </div>
                                </div>
                              )}

                              {dateError && (
                                <p className="text-xs font-medium text-red-700 bg-red-50/85 border border-red-200/70 rounded-lg px-2.5 py-1.5">
                                  {dateError}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={closeDateEditor}
                                  className="px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white/75 hover:bg-white border border-white/85 rounded-xl transition-colors cursor-pointer"
                                >
                                  ยกเลิก
                                </button>
                                <button
                                  type="submit"
                                  disabled={!nextPreferredDate.trim() || !rescheduleStaffName.trim()}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>ตรวจสอบเพื่อยืนยันการนัดวันเข้าชม</span>
                                </button>
                              </div>
                            </form>
                          ) : (
                            <div className="space-y-3">
                              <div className="bg-amber-50/88 border border-amber-300/85 rounded-xl p-3.5 space-y-2 text-xs">
                                <p className="font-semibold text-zinc-900 flex items-center gap-1.5">
                                  <ShieldCheck className="w-4 h-4 text-[#1B4332] shrink-0" />
                                  <span>ยืนยันการนัดวันเข้าชมโครงการใหม่ใช่หรือไม่?</span>
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-zinc-800">
                                  <div className="bg-white/80 rounded-lg px-3 py-2 border border-white">
                                    <span className="block text-[11px] text-zinc-500">วันนัดเดิม</span>
                                    <span className="font-medium text-zinc-700 line-through">
                                      {inq.preferredDate}
                                    </span>
                                  </div>
                                  <div className="bg-[#DCF4EC]/85 rounded-lg px-3 py-2 border border-[#1B4332]/20">
                                    <span className="block text-[11px] text-[#1B4332]">วันนัดเข้าชมใหม่</span>
                                    <span className="font-bold text-[#143326] text-sm">
                                      {nextPreferredDate}
                                    </span>
                                  </div>
                                </div>
                                <div className="space-y-0.5 text-zinc-700 pt-1">
                                  <p>
                                    ผู้ยืนยันการนัดวันเข้าชม:{' '}
                                    <strong className="text-zinc-950">{rescheduleStaffName}</strong>
                                    {rescheduleStaffRole ? ` (${rescheduleStaffRole})` : ''}
                                    {rescheduleStaffPhone ? ` · โทร ${rescheduleStaffPhone}` : ''}
                                  </p>
                                  <p>
                                    สถานะหลังยืนยัน:{' '}
                                    <strong className="text-[#1B4332]">
                                      {INQUIRY_STATUS_LABELS[rescheduleTargetStatus]}
                                    </strong>
                                  </p>
                                  {rescheduleNote.trim() && (
                                    <p>หมายเหตุ: {rescheduleNote.trim()}</p>
                                  )}
                                </div>
                              </div>

                              {dateError && (
                                <p className="text-xs font-medium text-red-700 bg-red-50/85 border border-red-200/70 rounded-lg px-2.5 py-1.5">
                                  {dateError}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={savingDate}
                                  onClick={() => setRescheduleStep('edit')}
                                  className="px-3.5 py-2 text-xs font-medium text-zinc-700 bg-white/75 hover:bg-white border border-white/85 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  ย้อนกลับแก้ไข
                                </button>
                                <button
                                  type="button"
                                  disabled={savingDate}
                                  onClick={() => void handleConfirmRescheduledDate(inq)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>
                                    {savingDate
                                      ? 'กำลังบันทึกและยืนยัน...'
                                      : 'ยืนยันการนัดวันเข้าชมใหม่'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                    {/* 3-Step Appointment Progress Indicator */}
                    {inq.status !== 'cancelled' && (() => {
                      const currentRank = getAppointmentStepRank(inq.status);
                      return (
                        <div className="bg-white/48 backdrop-blur-md border border-white/80 rounded-xl px-3.5 py-2.5">
                          <div className="grid grid-cols-3 gap-2">
                            {APPOINTMENT_STEPS.map((step) => {
                              const isCompletedStep = currentRank >= step.stepNumber;
                              const isCurrentStep = currentRank === step.stepNumber;
                              const isNextActionable =
                                effectiveTab === 'seller' &&
                                currentRank === step.stepNumber - 1;
                              const stepActorName =
                                step.key === 'confirmed'
                                  ? inq.confirmedByName?.trim()
                                  : step.key === 'completed'
                                  ? inq.completedByName?.trim() ||
                                    (inq.status === 'completed'
                                      ? inq.confirmedByName?.trim()
                                      : '')
                                  : '';

                              return (
                                <div
                                  key={step.key}
                                  className="flex items-start gap-2 min-w-0"
                                >
                                  <span
                                    className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 transition-colors ${
                                      isCompletedStep
                                        ? 'bg-[#1B4332] text-white shadow-xs'
                                        : isNextActionable
                                        ? 'bg-[#DCF4EC] text-[#1B4332] border border-[#1B4332]/40'
                                        : 'bg-white/75 text-zinc-500 border border-zinc-300/70'
                                    }`}
                                  >
                                    {isCompletedStep ? (
                                      <Check className="w-3 h-3" />
                                    ) : (
                                      step.stepNumber
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <span
                                      className={`block text-xs truncate ${
                                        isCurrentStep
                                          ? 'font-semibold text-[#1B4332]'
                                          : isCompletedStep
                                          ? 'font-medium text-zinc-800'
                                          : 'text-zinc-500'
                                      }`}
                                    >
                                      {step.label}
                                    </span>
                                    {isCompletedStep && stepActorName && (
                                      <span className="block text-[10px] text-zinc-600 truncate">
                                        โดย {stepActorName}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    <p className="text-sm text-zinc-800 bg-white/52 backdrop-blur-md border border-white/75 rounded-xl p-3">
                      {inq.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 bg-[#E6F7F5]/42 backdrop-blur-xl border border-white/80 rounded-xl px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)]">
                      <span className="inline-flex items-center gap-2 text-sm sm:text-[15px] text-zinc-900">
                        <span className="w-7 h-7 rounded-lg bg-[#1B4332]/90 text-white flex items-center justify-center shrink-0 shadow-xs">
                          <User className="w-4 h-4" />
                        </span>
                        <span className="font-medium text-zinc-600">ผู้ติดต่อ:</span>
                        <span className="font-semibold text-zinc-950">{inq.buyerName}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/50 backdrop-blur-md border border-white/80 text-sm sm:text-[15px] font-semibold tabular-nums text-[#143326]">
                        <Phone className="w-4 h-4 text-[#1B4332] shrink-0" />
                        <span>{inq.buyerPhone}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-800 break-all">
                        <Mail className="w-4 h-4 text-teal-800 shrink-0" />
                        <span>{inq.buyerEmail}</span>
                      </span>
                    </div>

                    {/* Confirmed Agent / Staff Summary Strip (visible to both Buyer and Seller/Admin) */}
                    {hasConfirmedByInfo &&
                      (inq.status === 'confirmed' ||
                        inq.status === 'waiting' ||
                        inq.status === 'completed') &&
                      !isConfirmFormOpen && (
                        <div className="bg-[#DCF4EC]/72 backdrop-blur-md border border-[#1B4332]/20 rounded-xl p-3.5 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                <UserCheck className="w-4 h-4 shrink-0 text-[#1B4332]" />
                                <span className="inline-flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-medium text-teal-900/75">
                                    ยืนยันนัดหมายโดย:
                                  </span>
                                  <span className="text-[13px] font-bold text-zinc-950 bg-white/85 border border-[#1B4332]/20 px-2 py-0.5 rounded-lg shadow-2xs">
                                    {inq.confirmedByName}
                                  </span>
                                </span>
                              </span>
                              {inq.confirmedByRole && (
                                <span className="px-2 py-0.5 text-[11px] font-medium rounded-lg bg-white/75 border border-white/85 text-zinc-800">
                                  {inq.confirmedByRole}
                                </span>
                              )}
                              {inq.confirmedByPhone && (
                                <span className="inline-flex items-center gap-1 text-zinc-700">
                                  <Phone className="w-3 h-3" />
                                  <span>{inq.confirmedByPhone}</span>
                                </span>
                              )}
                            </div>

                            {effectiveTab === 'seller' &&
                              (inq.status === 'confirmed' || inq.status === 'waiting') && (
                                <button
                                  type="button"
                                  onClick={() => openStaffForm(inq, 'confirm')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1B4332] bg-white/65 hover:bg-white/90 border border-white/80 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>แก้ไขข้อมูลผู้ยืนยัน</span>
                                </button>
                              )}
                          </div>

                          {inq.confirmationNote && (
                            <p className="text-xs text-zinc-700 leading-relaxed pl-5">
                              หมายเหตุ: {inq.confirmationNote}
                            </p>
                          )}
                        </div>
                      )}

                    {/* Completed Viewing Agent / Staff Summary Strip (visible to both Buyer and Seller/Admin) */}
                    {inq.status === 'completed' &&
                      (hasCompletedByInfo || (effectiveTab === 'seller' && isAdmin)) &&
                      !isCompleteFormOpen && (
                        <div className="bg-[#D4F0EB]/78 backdrop-blur-md border border-teal-800/20 rounded-xl p-3.5 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#143326]">
                                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#1B4332]" />
                                <span>
                                  {hasCompletedByInfo
                                    ? `พาเข้าชมเสร็จสิ้นโดย: ${inq.completedByName}`
                                    : 'ยังไม่ได้ระบุชื่อ Agent / พนักงานผู้ปิดงานเข้าชม'}
                                </span>
                              </span>
                              {inq.completedByRole && (
                                <span className="px-2 py-0.5 text-[11px] font-medium rounded-lg bg-white/75 border border-white/85 text-zinc-800">
                                  {inq.completedByRole}
                                </span>
                              )}
                              {inq.completedByPhone && (
                                <span className="inline-flex items-center gap-1 text-zinc-700">
                                  <Phone className="w-3 h-3" />
                                  <span>{inq.completedByPhone}</span>
                                </span>
                              )}
                            </div>

                            {effectiveTab === 'seller' && isAdmin && (
                              <button
                                type="button"
                                onClick={() => openStaffForm(inq, 'complete')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1B4332] bg-white/65 hover:bg-white/90 border border-white/80 rounded-lg transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>
                                  {hasCompletedByInfo ? 'แก้ไขผู้ดูแลการเข้าชม' : 'ระบุผู้ดูแลการเข้าชม'}
                                </span>
                              </button>
                            )}
                          </div>

                          {inq.completionNote && (
                            <p className="text-xs text-zinc-700 leading-relaxed pl-5">
                              สรุปผลการเข้าชม: {inq.completionNote}
                            </p>
                          )}
                        </div>
                      )}

                    {/* Inline Agent / Staff Form (Step 1 Confirm OR Step 3 Complete) */}
                    {effectiveTab === 'seller' && activeFormMode && (
                      <form
                        onSubmit={(e) => void handleSubmitStaffForm(e, inq, activeFormMode)}
                        className="bg-[#DEF4F1]/75 backdrop-blur-xl border border-white/85 rounded-2xl p-4 space-y-3.5 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1B4332]">
                              <ShieldCheck className="w-4 h-4 shrink-0" />
                              <span>
                                {activeFormMode === 'complete'
                                  ? 'ระบุข้อมูล Agent / พนักงานผู้ดูแลการเข้าชมเสร็จสิ้น'
                                  : inq.status === 'confirmed' || inq.status === 'waiting'
                                  ? 'แก้ไขข้อมูล Agent / พนักงานผู้ยืนยันนัดหมาย'
                                  : 'ระบุข้อมูล Agent / พนักงานผู้ยืนยันนัดหมาย'}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-600">
                              {activeFormMode === 'complete'
                                ? 'กรุณาระบุชื่อ Agent หรือพนักงานที่ดูแลการเข้าชมโครงการเสร็จสิ้น เพื่อบันทึกประวัติการทำงานของทีม'
                                : 'กรุณาระบุชื่อผู้รับผิดชอบในการยืนยันนัดชม เพื่อให้ลูกค้าและทีมงานตรวจสอบได้ชัดเจน'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={closeStaffForm}
                            aria-label="ปิดฟอร์มระบุข้อมูลผู้รับผิดชอบ"
                            className="p-1 text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-white/60 transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {activeFormMode === 'confirm' && (
                          <div className="bg-white/62 backdrop-blur-md border border-white/85 rounded-xl p-3 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="block text-xs font-semibold text-[#1B4332]">
                                วันที่นัดเข้าชมโครงการ (สามารถปรับเปลี่ยนได้ในขั้นตอนนี้){' '}
                                <span className="text-red-600">*</span>
                              </label>
                              {confirmDate && confirmDate !== inq.preferredDate && (
                                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#DCF4EC] text-[#1B4332]">
                                  เปลี่ยนจาก {inq.preferredDate} → {confirmDate}
                                </span>
                              )}
                            </div>
                            <input
                              type="date"
                              required
                              aria-label="วันที่นัดเข้าชมโครงการ"
                              value={confirmDate}
                              onChange={(e) => {
                                setConfirmDate(e.target.value);
                                if (confirmError) setConfirmError(null);
                              }}
                              className="w-full sm:w-auto px-3 py-2 text-sm bg-white/85 border border-white/90 rounded-xl text-zinc-900 focus:outline-none focus:bg-white focus:border-[#1B4332] transition-colors"
                            />
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-zinc-800 mb-1">
                              {activeFormMode === 'complete'
                                ? 'ชื่อ Agent หรือ พนักงานที่พาเข้าชม '
                                : 'ชื่อ Agent หรือ พนักงานผู้ยืนยัน '}
                              <span className="text-red-600">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={
                                activeFormMode === 'complete'
                                  ? INQUIRY_LIMITS.completedByNameMax
                                  : INQUIRY_LIMITS.confirmedByNameMax
                              }
                              placeholder="เช่น คุณสมชาย ใจดี"
                              value={staffName}
                              onChange={(e) => {
                                setStaffName(e.target.value);
                                if (confirmError) setConfirmError(null);
                              }}
                              className="w-full px-3 py-2 text-sm bg-white/75 backdrop-blur-md border border-white/85 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/95 focus:border-[#1B4332]/70 transition-colors"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-zinc-800 mb-1">
                              เบอร์โทรติดต่อ Agent / พนักงาน
                            </label>
                            <input
                              type="tel"
                              maxLength={
                                activeFormMode === 'complete'
                                  ? INQUIRY_LIMITS.completedByPhoneMax
                                  : INQUIRY_LIMITS.confirmedByPhoneMax
                              }
                              placeholder="08X-XXX-XXXX"
                              value={staffPhone}
                              onChange={(e) => setStaffPhone(e.target.value)}
                              className="w-full px-3 py-2 text-sm bg-white/75 backdrop-blur-md border border-white/85 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/95 focus:border-[#1B4332]/70 transition-colors"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-medium text-zinc-800">
                            ตำแหน่ง / บทบาท (Agent หรือ พนักงาน)
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {STAFF_ROLE_PRESETS.map((preset) => {
                              const active = staffRole === preset;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setStaffRole(preset)}
                                  className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-[#1B4332] text-white border-[#1B4332]'
                                      : 'bg-white/65 text-zinc-700 border-white/85 hover:bg-white/90'
                                  }`}
                                >
                                  {preset}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            type="text"
                            maxLength={
                              activeFormMode === 'complete'
                                ? INQUIRY_LIMITS.completedByRoleMax
                                : INQUIRY_LIMITS.confirmedByRoleMax
                            }
                            placeholder="หรือระบุตำแหน่ง / รหัสพนักงานเอง เช่น ที่ปรึกษาการขาย (ID: AG-04)"
                            value={staffRole}
                            onChange={(e) => setStaffRole(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white/75 backdrop-blur-md border border-white/85 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/95 focus:border-[#1B4332]/70 transition-colors"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-zinc-800 mb-1">
                            {activeFormMode === 'complete'
                              ? 'สรุปผลการเข้าชม / หมายเหตุ (ไม่บังคับ)'
                              : 'หมายเหตุการนัดหมาย (ไม่บังคับ)'}
                          </label>
                          <input
                            type="text"
                            maxLength={
                              activeFormMode === 'complete'
                                ? INQUIRY_LIMITS.completionNoteMax
                                : INQUIRY_LIMITS.confirmationNoteMax
                            }
                            placeholder={
                              activeFormMode === 'complete'
                                ? 'เช่น เข้าชมโครงการเรียบร้อย ลูกค้าสนใจแปลงมุม'
                                : 'เช่น นัดพบหน้าสำนักงานขาย เวลา 10:00 น.'
                            }
                            value={confirmNote}
                            onChange={(e) => setConfirmNote(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white/75 backdrop-blur-md border border-white/85 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/95 focus:border-[#1B4332]/70 transition-colors"
                          />
                        </div>

                        {confirmError && (
                          <p className="text-xs font-medium text-red-700 bg-red-50/85 border border-red-200/70 rounded-xl px-3 py-2">
                            {confirmError}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={closeStaffForm}
                            disabled={submittingConfirm}
                            className="px-3.5 py-2 text-xs font-medium text-zinc-800 bg-white/65 hover:bg-white/90 border border-white/80 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="submit"
                            disabled={submittingConfirm}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {submittingConfirm
                                ? 'กำลังบันทึก...'
                                : activeFormMode === 'complete'
                                ? inq.status === 'completed'
                                  ? 'บันทึกข้อมูลผู้ดูแลการเข้าชม'
                                  : 'บันทึกและยืนยันเข้าชมเสร็จสิ้น'
                                : inq.status === 'confirmed' || inq.status === 'waiting'
                                ? 'บันทึกข้อมูลผู้ยืนยัน'
                                : 'บันทึกและยืนยันการนัดชม'}
                            </span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Admin-Only Mini Calendar + Isolated Private User Info Card */}
        <aside className="lg:col-span-4 space-y-6">
          {isAdmin && (
            <AdminMiniCalendar
              inquiries={sellerInquiries}
              properties={properties}
              requestedInquiry={calendarRequestInquiry}
              onClearRequestedInquiry={handleClearCalendarRequest}
              onOpenPropertyById={onOpenPropertyById}
              onSyncedLinksChange={setCalendarSyncedLinks}
            />
          )}

          <div className="ios-glass-panel rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-zinc-900">ข้อมูลติดต่อส่วนตัว</h3>
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-lg bg-white/62 backdrop-blur-md border border-white/80 text-zinc-800">
                  {USER_ROLE_LABELS[userRole]}
                </span>
              </div>
              <p className="text-xs text-zinc-600">
                เก็บแยกอย่างปลอดภัยเฉพาะบัญชีของคุณบน Firebase
              </p>
            </div>

            <form onSubmit={(e) => void handleProfileSave(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  อีเมล (Gmail)
                </label>
                <input
                  type="email"
                  disabled
                  value={user.email || ''}
                  className="w-full px-3 py-2 text-sm bg-[#DEF4F2]/65 backdrop-blur-md border border-white/75 rounded-xl text-zinc-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  เบอร์โทรศัพท์เริ่มต้น
                </label>
                <input
                  type="tel"
                  maxLength={USER_LIMITS.phoneMax}
                  placeholder="08X-XXX-XXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  จังหวัดที่สนใจ
                </label>
                <input
                  type="text"
                  maxLength={USER_LIMITS.preferredProvinceMax}
                  placeholder="เช่น กรุงเทพมหานคร, ภูเก็ต"
                  value={preferredProvince}
                  onChange={(e) => setPreferredProvince(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>

              {profileSaved && (
                <p className="text-xs text-[#1B4332] font-medium">
                  บันทึกข้อมูลติดต่อส่วนตัวเรียบร้อยแล้ว
                </p>
              )}

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-xl hover:bg-[#143326] shadow-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                {savingProfile ? 'กำลังบันทึก...' : 'บันทึกข้อมูลติดต่อ'}
              </button>
            </form>
          </div>
        </aside>
      </div>
    </section>
  );
}
