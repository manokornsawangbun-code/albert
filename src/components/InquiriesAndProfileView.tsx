import { useEffect, useState } from 'react';
import { Calendar, Check, Mail, Phone, X } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  INQUIRY_STATUS_LABELS,
  USER_LIMITS,
  USER_ROLE_LABELS,
  type InquiryStatus,
  type ViewingInquiry,
} from '../types/property';

interface InquiriesAndProfileViewProps {
  buyerInquiries: ViewingInquiry[];
  sellerInquiries: ViewingInquiry[];
  onUpdateInquiryStatus: (inquiryId: string, status: InquiryStatus) => Promise<void>;
  onOpenPropertyById: (propertyId: string) => void;
}

export function InquiriesAndProfileView({
  buyerInquiries,
  sellerInquiries,
  onUpdateInquiryStatus,
  onOpenPropertyById,
}: InquiriesAndProfileViewProps) {
  const {
    user,
    userPrivate,
    userRole,
    isAdmin,
    canManageListings,
    signInWithGoogle,
    updatePrivateContact,
  } = useFirebase();
  const [tab, setTab] = useState<'buyer' | 'seller'>('buyer');
  const [phone, setPhone] = useState('');
  const [preferredProvince, setPreferredProvince] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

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
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
          <h2 className="text-2xl font-semibold text-zinc-900">
            คำถาม นัดชมโครงการ และข้อมูลติดต่อ
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed">
            เข้าสู่ระบบด้วยบัญชี Google (Gmail) เพื่อตรวจสอบสถานะคำถามและการนัดชมโครงการที่คุณส่งไว้
            และบันทึกข้อมูลติดต่อส่วนตัว
          </p>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="px-6 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer"
          >
            เข้าสู่ระบบด้วย Gmail
          </button>
        </div>
      </section>
    );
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

  const activeList = tab === 'buyer' ? buyerInquiries : sellerInquiries;

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-10 space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Inquiries Management */}
        <div className="lg:col-span-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
            <div>
              <h2 className="text-2xl font-semibold text-zinc-900">
                {canManageListings ? 'จัดการคำถามและนัดชมโครงการ' : 'คำถามและนัดชมโครงการของคุณ'}
              </h2>
              <p className="text-sm text-zinc-500 mt-0.5">
                {isAdmin
                  ? 'ติดตามคำขอชมโครงการและตอบรับคำถามจากผู้สนใจทั้งหมดแบบเรียลไทม์'
                  : canManageListings
                  ? 'ติดตามคำถามและตอบรับนัดหมายเข้าชมโครงการที่คุณดูแลแบบเรียลไทม์'
                  : 'ติดตามสถานะคำถามและวันนัดหมายเข้าชมโครงการที่คุณส่งถึงผู้ดูแล'}
              </p>
            </div>

            {canManageListings && (
              <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => setTab('buyer')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    tab === 'buyer'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  นัดชมของฉัน ({buyerInquiries.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('seller')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    tab === 'seller'
                      ? 'bg-white text-zinc-900 shadow-sm'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  {isAdmin
                    ? `คำขอชมโครงการทั้งหมด (${sellerInquiries.length})`
                    : `ผู้สนใจประกาศของคุณ (${sellerInquiries.length})`}
                </button>
              </div>
            )}
          </div>

          {activeList.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-zinc-900">
                {tab === 'buyer'
                  ? 'ยังไม่มีคำถามหรือรายการนัดชมที่คุณส่งไว้'
                  : 'ยังไม่มีผู้ติดต่อส่งคำถามหรือขอนัดชมโครงการ'}
              </p>
              <p className="text-xs text-zinc-500">
                {tab === 'buyer'
                  ? 'เลือกดูโครงการที่สนใจแล้วส่งคำถามหรือนัดชมได้ทันที'
                  : 'เมื่อมีผู้สนใจส่งคำถามหรือนัดชมในโครงการ รายการจะปรากฏที่นี่'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {activeList.map((inq) => (
                <div
                  key={inq.id}
                  className="bg-white border border-stone-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenPropertyById(inq.propertyId)}
                        className="text-base font-semibold text-zinc-900 hover:text-[#1B4332] text-left cursor-pointer"
                      >
                        {inq.propertyTitle}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>วันที่นัด: {inq.preferredDate}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            inq.status === 'confirmed'
                              ? 'text-[#1B4332] font-medium'
                              : inq.status === 'cancelled'
                              ? 'text-red-700 font-medium'
                              : 'text-zinc-800 font-medium'
                          }
                        >
                          {INQUIRY_STATUS_LABELS[inq.status]}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {tab === 'buyer' && inq.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void onUpdateInquiryStatus(inq.id, 'cancelled')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>ยกเลิกนัด</span>
                        </button>
                      )}

                      {tab === 'seller' &&
                        (inq.status === 'pending' || inq.status === 'confirmed') && (
                          <>
                            {inq.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => void onUpdateInquiryStatus(inq.id, 'confirmed')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>ยืนยันนัดชม</span>
                              </button>
                            )}
                            {inq.status === 'confirmed' && (
                              <button
                                type="button"
                                onClick={() => void onUpdateInquiryStatus(inq.id, 'completed')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>เข้าชมเสร็จสิ้น</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void onUpdateInquiryStatus(inq.id, 'cancelled')}
                              className="px-3 py-1.5 text-xs font-medium text-zinc-600 bg-stone-100 hover:bg-stone-200 rounded-lg cursor-pointer"
                            >
                              ปฏิเสธ
                            </button>
                          </>
                        )}
                    </div>
                  </div>

                  <p className="text-sm text-zinc-700 bg-[#FAFAF8] border border-stone-100 rounded-lg p-3">
                    {inq.message}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-600">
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
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Isolated Private User Info Card */}
        <aside className="lg:col-span-4 bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-zinc-900">ข้อมูลติดต่อส่วนตัว</h3>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-stone-100 text-zinc-700">
                {USER_ROLE_LABELS[userRole]}
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              เก็บแยกอย่างปลอดภัยเฉพาะบัญชีของคุณบน Firebase
            </p>
          </div>

          <form onSubmit={(e) => void handleProfileSave(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                อีเมล (Gmail)
              </label>
              <input
                type="email"
                disabled
                value={user.email || ''}
                className="w-full px-3 py-2 text-sm bg-stone-100 border border-stone-200 rounded-lg text-zinc-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                เบอร์โทรศัพท์เริ่มต้น
              </label>
              <input
                type="tel"
                maxLength={USER_LIMITS.phoneMax}
                placeholder="08X-XXX-XXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                จังหวัดที่สนใจ
              </label>
              <input
                type="text"
                maxLength={USER_LIMITS.preferredProvinceMax}
                placeholder="เช่น กรุงเทพมหานคร, ภูเก็ต"
                value={preferredProvince}
                onChange={(e) => setPreferredProvince(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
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
              className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer disabled:opacity-50"
            >
              {savingProfile ? 'กำลังบันทึก...' : 'บันทึกข้อมูลติดต่อ'}
            </button>
          </form>
        </aside>
      </div>
    </section>
  );
}
