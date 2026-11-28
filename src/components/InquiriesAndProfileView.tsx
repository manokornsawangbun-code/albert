import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  INQUIRY_LIMITS,
  INQUIRY_STATUS_LABELS,
  USER_LIMITS,
  USER_ROLE_LABELS,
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
    confirmation?: InquiryConfirmationInput
  ) => Promise<void>;
  onOpenPropertyById: (propertyId: string) => void;
}

export function InquiriesAndProfileView({
  properties,
  buyerInquiries,
  sellerInquiries,
  onUpdateInquiryStatus,
  onOpenPropertyById,
}: InquiriesAndProfileViewProps) {
  const {
    user,
    userPublic,
    userPrivate,
    userRole,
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

  // Inline Agent / Staff confirmation form state
  const [confirmingInquiryId, setConfirmingInquiryId] = useState<string | null>(null);
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [confirmNote, setConfirmNote] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [submittingConfirm, setSubmittingConfirm] = useState(false);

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

  function openConfirmationForm(inq: ViewingInquiry) {
    const defaultRole =
      userRole === 'admin' ? 'ผู้ดูแลระบบ' : 'นายหน้า (Agent)';
    setConfirmingInquiryId(inq.id);
    setStaffName(
      inq.confirmedByName?.trim() ||
        userPublic?.displayName?.trim() ||
        user?.displayName?.trim() ||
        ''
    );
    setStaffRole(inq.confirmedByRole?.trim() || defaultRole);
    setStaffPhone(inq.confirmedByPhone?.trim() || userPrivate?.phone?.trim() || '');
    setConfirmNote(inq.confirmationNote?.trim() || '');
    setConfirmError(null);
  }

  function closeConfirmationForm() {
    setConfirmingInquiryId(null);
    setConfirmError(null);
  }

  async function handleSubmitConfirmation(e: React.FormEvent, inq: ViewingInquiry) {
    e.preventDefault();
    const trimmedName = staffName.trim();
    if (!trimmedName) {
      setConfirmError('กรุณาระบุชื่อ Agent หรือพนักงานผู้ยืนยันนัดหมาย');
      return;
    }

    const targetStatus: InquiryStatus =
      inq.status === 'waiting' ? 'waiting' : 'confirmed';

    setSubmittingConfirm(true);
    setConfirmError(null);
    try {
      await onUpdateInquiryStatus(inq.id, targetStatus, {
        confirmedByName: trimmedName,
        confirmedByRole: staffRole.trim(),
        confirmedByPhone: staffPhone.trim(),
        confirmationNote: confirmNote.trim(),
      });
      setConfirmingInquiryId(null);
    } catch (err) {
      setConfirmError(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถบันทึกการยืนยันนัดหมายได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSubmittingConfirm(false);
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
                    closeConfirmationForm();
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
                const isConfirmFormOpen = confirmingInquiryId === inq.id;
                const hasConfirmedByInfo = Boolean(inq.confirmedByName?.trim());

                return (
                  <div
                    key={inq.id}
                    className="ios-glass-panel rounded-2xl p-5 space-y-3"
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

                      <div className="flex items-center gap-2">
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
                                      ? closeConfirmationForm()
                                      : openConfirmationForm(inq)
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
                                    if (isConfirmFormOpen) closeConfirmationForm();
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
                                  onClick={() => {
                                    if (isConfirmFormOpen) closeConfirmationForm();
                                    void onUpdateInquiryStatus(inq.id, 'completed');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-xs transition-colors cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>เข้าชมเสร็จสิ้น</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  if (isConfirmFormOpen) closeConfirmationForm();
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

                              return (
                                <div
                                  key={step.key}
                                  className="flex items-center gap-2 min-w-0"
                                >
                                  <span
                                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 transition-colors ${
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
                                  <span
                                    className={`text-xs truncate ${
                                      isCurrentStep
                                        ? 'font-semibold text-[#1B4332]'
                                        : isCompletedStep
                                        ? 'font-medium text-zinc-800'
                                        : 'text-zinc-500'
                                    }`}
                                  >
                                    {step.label}
                                  </span>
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

                    <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-700">
                      <span>ผู้ติดต่อ: {inq.buyerName}</span>
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        <span>{inq.buyerPhone}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" />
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
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B4332]">
                                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>ยืนยันนัดหมายโดย: {inq.confirmedByName}</span>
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
                                  onClick={() => openConfirmationForm(inq)}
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

                    {/* Inline Agent / Staff Confirmation Form */}
                    {effectiveTab === 'seller' && isConfirmFormOpen && (
                      <form
                        onSubmit={(e) => void handleSubmitConfirmation(e, inq)}
                        className="bg-[#DEF4F1]/75 backdrop-blur-xl border border-white/85 rounded-2xl p-4 space-y-3.5 shadow-sm"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1B4332]">
                              <ShieldCheck className="w-4 h-4 shrink-0" />
                              <span>
                                {inq.status === 'confirmed' || inq.status === 'waiting'
                                  ? 'แก้ไขข้อมูล Agent / พนักงานผู้ยืนยันนัดหมาย'
                                  : 'ระบุข้อมูล Agent / พนักงานผู้ยืนยันนัดหมาย'}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-600">
                              กรุณาระบุชื่อผู้รับผิดชอบในการยืนยันนัดชม เพื่อให้ลูกค้าและทีมงานตรวจสอบได้ชัดเจน
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={closeConfirmationForm}
                            aria-label="ปิดฟอร์มยืนยันนัดหมาย"
                            className="p-1 text-zinc-600 hover:text-zinc-900 rounded-lg hover:bg-white/60 transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-zinc-800 mb-1">
                              ชื่อ Agent หรือ พนักงานผู้ยืนยัน{' '}
                              <span className="text-red-600">*</span>
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={INQUIRY_LIMITS.confirmedByNameMax}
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
                              maxLength={INQUIRY_LIMITS.confirmedByPhoneMax}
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
                            maxLength={INQUIRY_LIMITS.confirmedByRoleMax}
                            placeholder="หรือระบุตำแหน่ง / รหัสพนักงานเอง เช่น ที่ปรึกษาการขาย (ID: AG-04)"
                            value={staffRole}
                            onChange={(e) => setStaffRole(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-white/75 backdrop-blur-md border border-white/85 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/95 focus:border-[#1B4332]/70 transition-colors"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-zinc-800 mb-1">
                            หมายเหตุการนัดหมาย (ไม่บังคับ)
                          </label>
                          <input
                            type="text"
                            maxLength={INQUIRY_LIMITS.confirmationNoteMax}
                            placeholder="เช่น นัดพบหน้าสำนักงานขาย เวลา 10:00 น."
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
                            onClick={closeConfirmationForm}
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

        {/* Right: Isolated Private User Info Card */}
        <aside className="lg:col-span-4 ios-glass-panel rounded-2xl p-6 space-y-4">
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
        </aside>
      </div>
    </section>
  );
}
