import { useState, useEffect } from 'react';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Pencil,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { InquiryFormInput } from '../hooks/useModPropertyData';
import {
  formatTHB,
  getPropertyGallery,
  INQUIRY_LIMITS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyListing,
  type PropertyStatus,
} from '../types/property';
import { PropertyLocationMap } from './PropertyLocationMap';

interface PropertyDetailModalProps {
  property: PropertyListing | null;
  isFavorited: boolean;
  onClose: () => void;
  onToggleFavorite: (property: PropertyListing) => void;
  onCreateInquiry: (property: PropertyListing, input: InquiryFormInput) => Promise<string>;
  onUpdateStatus: (propertyId: string, status: PropertyStatus) => Promise<void>;
  onUpdateLocation?: (propertyId: string, latitude: number, longitude: number) => Promise<void>;
  onEditProperty: (property: PropertyListing) => void;
  onDeleteProperty: (propertyId: string) => Promise<void>;
}

export function PropertyDetailModal({
  property,
  isFavorited,
  onClose,
  onToggleFavorite,
  onCreateInquiry,
  onUpdateStatus,
  onUpdateLocation,
  onEditProperty,
  onDeleteProperty,
}: PropertyDetailModalProps) {
  const { user, userPrivate, isAdmin, signInWithGoogle } = useFirebase();

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [downPercent, setDownPercent] = useState(20);
  const [loanYears, setLoanYears] = useState(25);
  const [interestRate, setInterestRate] = useState(4.2);

  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [preferredDate, setPreferredDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().split('T')[0];
  });
  const [message, setMessage] = useState('สนใจนัดเข้าชมโครงการและขอรายละเอียดเพิ่มเติมครับ/ค่ะ');
  const [submitting, setSubmitting] = useState(false);
  const [inquirySent, setInquirySent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'copied' | 'error'>('idle');

  const gallery = property ? getPropertyGallery(property) : [];

  useEffect(() => {
    setActiveImageIndex(0);
    setImgError(false);
    setInquirySent(false);
    setFormError(null);
    setConfirmDelete(false);
    setShareFeedback('idle');
  }, [property?.id]);

  useEffect(() => {
    setImgError(false);
  }, [activeImageIndex]);

  useEffect(() => {
    if (!property || gallery.length <= 1) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'ArrowLeft') {
        setActiveImageIndex((prev) => (prev - 1 + gallery.length) % gallery.length);
      } else if (e.key === 'ArrowRight') {
        setActiveImageIndex((prev) => (prev + 1) % gallery.length);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [property, gallery.length]);

  useEffect(() => {
    if (user) {
      setBuyerName(user.displayName || user.email?.split('@')[0] || '');
      setBuyerPhone(userPrivate?.phone || '');
    }
  }, [user, userPrivate]);

  if (!property) return null;

  const activeImageUrl = gallery[activeImageIndex] || gallery[0] || '';
  const isOwnerOrAdmin = Boolean(user && (user.uid === property.ownerId || isAdmin));
  const canEditAsOwner = Boolean(
    user && (isAdmin || (user.uid === property.ownerId && property.status !== 'sold'))
  );

  // Monthly mortgage math
  const loanPrincipal = property.price * (1 - downPercent / 100);
  const monthlyRate = interestRate / 100 / 12;
  const totalMonths = loanYears * 12;
  const monthlyPayment =
    monthlyRate > 0
      ? (loanPrincipal * monthlyRate * Math.pow(1 + monthlyRate, totalMonths)) /
        (Math.pow(1 + monthlyRate, totalMonths) - 1)
      : loanPrincipal / totalMonths;

  const pricePerSqm = property.areaSqm > 0 ? Math.round(property.price / property.areaSqm) : 0;

  async function handleInquirySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!property) return;
    setFormError(null);

    if (!user) {
      await signInWithGoogle();
      return;
    }

    const cleanName = buyerName.trim();
    const cleanPhone = buyerPhone.trim();
    const cleanMsg = message.trim();

    if (cleanName.length < INQUIRY_LIMITS.buyerNameMin) {
      setFormError('กรุณาระบุชื่อผู้ติดต่อ');
      return;
    }
    if (cleanPhone.length < INQUIRY_LIMITS.buyerPhoneMin) {
      setFormError('กรุณาระบุเบอร์โทรศัพท์ติดต่อที่ถูกต้อง (อย่างน้อย 8 หลัก)');
      return;
    }
    if (!preferredDate) {
      setFormError('กรุณาเลือกวันที่สะดวกเข้าชม');
      return;
    }
    if (cleanMsg.length < INQUIRY_LIMITS.messageMin) {
      setFormError('กรุณาระบุข้อความถึงผู้ขาย');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateInquiry(property, {
        buyerName: cleanName,
        buyerPhone: cleanPhone,
        preferredDate,
        message: cleanMsg,
      });
      setInquirySent(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอนัดชมได้');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(nextStatus: PropertyStatus) {
    if (!property) return;
    setUpdatingStatus(true);
    try {
      await onUpdateStatus(property.id, nextStatus);
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function copyUrlFallback(text: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fall through to execCommand fallback
      }
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  async function handleShare() {
    if (!property) return;
    const url = new URL(window.location.href);
    url.searchParams.set('property', property.id);
    const shareUrl = url.toString();

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: property.title,
          text: `${property.title} · ${formatTHB(property.price)} (${property.district}, ${property.province})`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }

    const copied = await copyUrlFallback(shareUrl);
    setShareFeedback(copied ? 'copied' : 'error');
    window.setTimeout(() => {
      setShareFeedback('idle');
    }, 2500);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-[#FAFAF8] border border-stone-200 rounded-2xl max-w-5xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="sticky top-0 z-10 bg-[#FAFAF8]/95 backdrop-blur-sm border-b border-stone-200 px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-zinc-500 truncate">
            <span>{PROPERTY_TYPE_LABELS[property.propertyType]}</span>
            <span aria-hidden="true">·</span>
            <span>
              {property.district}, {property.province}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-zinc-900">
              {PROPERTY_STATUS_LABELS[property.status]}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="แชร์ลิงก์ประกาศ"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-stone-200 rounded-lg text-zinc-700 hover:border-stone-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {shareFeedback === 'copied' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1B4332]" />
                  <span className="text-[#1B4332]">คัดลอกลิงก์แล้ว</span>
                </>
              ) : shareFeedback === 'error' ? (
                <span>ไม่สามารถคัดลอกได้</span>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" />
                  <span>แชร์</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onToggleFavorite(property)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-stone-200 rounded-lg text-zinc-700 hover:border-stone-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorited ? 'fill-red-600 text-red-600' : ''}`} />
              <span>{isFavorited ? 'บันทึกแล้ว' : 'บันทึกรายการโปรด'}</span>
            </button>
            <button
              type="button"
              aria-label="ปิดหน้าต่าง"
              onClick={onClose}
              className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-stone-200/60 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Image Carousel, Thumbnails, Specs & Description */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              {/* Carousel Stage */}
              <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-stone-200 border border-stone-200">
                {!imgError && activeImageUrl ? (
                  <img
                    src={activeImageUrl}
                    alt={`${property.title} — ภาพที่ ${activeImageIndex + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-stone-500">
                    <Building2 className="w-10 h-10 mb-2" />
                    <span className="text-sm">{property.title}</span>
                  </div>
                )}

                {gallery.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="ภาพก่อนหน้า"
                      onClick={() =>
                        setActiveImageIndex((prev) => (prev - 1 + gallery.length) % gallery.length)
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 border border-stone-200 flex items-center justify-center text-zinc-800 hover:bg-white shadow-sm cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="ภาพถัดไป"
                      onClick={() =>
                        setActiveImageIndex((prev) => (prev + 1) % gallery.length)
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 border border-stone-200 flex items-center justify-center text-zinc-800 hover:bg-white shadow-sm cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-black/65 text-white text-xs font-medium tabular-nums">
                      {activeImageIndex + 1} / {gallery.length}
                    </div>
                  </>
                )}
              </div>

              {/* Thumbnail Grid */}
              {gallery.length > 1 && (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {gallery.map((url, idx) => (
                    <button
                      key={`${idx}-${url.slice(0, 24)}`}
                      type="button"
                      aria-label={`ดูภาพที่ ${idx + 1}`}
                      onClick={() => setActiveImageIndex(idx)}
                      className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                        activeImageIndex === idx
                          ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`ภาพย่อที่ ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <h2 className="text-2xl font-semibold text-zinc-900 leading-snug">
                {property.title}
              </h2>
              <p className="text-sm text-zinc-600">
                {property.addressSummary} · ผู้ลงประกาศ: {property.sellerName}
              </p>
            </div>

            {/* Key Specifications Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 py-4 border-y border-stone-200">
              <div>
                <p className="text-xs text-zinc-500">พื้นที่ใช้สอย</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {property.areaSqm.toLocaleString('th-TH')} ตร.ม.
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">ขนาดที่ดิน</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {property.landSqw > 0 ? `${property.landSqw.toLocaleString('th-TH')} ตร.ว.` : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">ห้องนอน</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {property.bedrooms} ห้อง
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">ห้องน้ำ</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {property.bathrooms} ห้อง
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">ที่จอดรถ</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {property.parkingSpaces} คัน
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-zinc-900">รายละเอียดโครงการ</h3>
              <p className="text-sm text-zinc-700 leading-relaxed whitespace-pre-line">
                {property.description}
              </p>
            </div>

            {property.highlights && property.highlights.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-zinc-900">จุดเด่นสำคัญ</h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {property.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-sm text-zinc-700">
                      <Check className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Google Maps Location & Searchable Interface */}
            <PropertyLocationMap
              property={property}
              canSaveCoordinates={canEditAsOwner}
              onSaveCoordinates={
                onUpdateLocation
                  ? (lat, lng) => onUpdateLocation(property.id, lat, lng)
                  : undefined
              }
            />

            {/* Owner Management Controls */}
            {isOwnerOrAdmin && (
              <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">จัดการประกาศของคุณ</p>
                    <p className="text-xs text-zinc-500">
                      {property.status === 'sold' && !isAdmin
                        ? 'ประกาศที่ปิดการขายแล้วถูกล็อกสถานะเพื่อความถูกต้องของข้อมูล'
                        : 'อัปเดตสถานะการขาย แก้ไขข้อมูล หรือลบประกาศ'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canEditAsOwner && (
                      <button
                        type="button"
                        onClick={() => onEditProperty(property)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-zinc-800 rounded-lg cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>แก้ไขประกาศ</span>
                      </button>
                    )}
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>ลบประกาศ</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProperty(property.id);
                            onClose();
                          }}
                          className="px-3 py-1.5 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 cursor-pointer"
                        >
                          ยืนยันลบ
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-2.5 py-1.5 text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {canEditAsOwner && (
                  <div className="flex items-center gap-2 pt-2 border-t border-stone-100">
                    <span className="text-xs text-zinc-500 mr-1">เปลี่ยนสถานะ:</span>
                    {(['available', 'reserved', 'sold'] as PropertyStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={updatingStatus || property.status === st}
                        onClick={() => void handleStatusChange(st)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                          property.status === st
                            ? 'bg-[#1B4332] text-white'
                            : 'bg-stone-100 text-zinc-700 hover:bg-stone-200'
                        }`}
                      >
                        {PROPERTY_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Contiguous Purchase & Viewing Module */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            {/* Price & Mortgage Card */}
            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
              <div>
                <p className="text-xs text-zinc-500">ราคาเสนอขาย</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums text-zinc-900">
                  {formatTHB(property.price)}
                </p>
                {pricePerSqm > 0 && (
                  <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                    เฉลี่ย {formatTHB(pricePerSqm)} / ตร.ม.
                  </p>
                )}
              </div>

              {/* Interactive Mortgage Calculator */}
              <div className="pt-4 border-t border-stone-100 space-y-4">
                <div className="flex items-baseline justify-between">
                  <p className="text-xs font-semibold text-zinc-900">คำนวณผ่อนชำระเบื้องต้น</p>
                  <p className="text-sm font-semibold tabular-nums text-[#1B4332]">
                    {formatTHB(Math.round(monthlyPayment))} / เดือน
                  </p>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex justify-between text-zinc-600 mb-1">
                      <span>เงินดาวน์ ({downPercent}%)</span>
                      <span className="tabular-nums">
                        {formatTHB(Math.round((property.price * downPercent) / 100))}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={50}
                      step={5}
                      value={downPercent}
                      onChange={(e) => setDownPercent(Number(e.target.value))}
                      className="w-full accent-[#1B4332]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-zinc-600 mb-1">ระยะเวลากู้ (ปี)</label>
                      <select
                        value={loanYears}
                        onChange={(e) => setLoanYears(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 bg-[#FAFAF8] border border-stone-200 rounded-lg text-zinc-900 tabular-nums"
                      >
                        <option value={15}>15 ปี</option>
                        <option value={20}>20 ปี</option>
                        <option value={25}>25 ปี</option>
                        <option value={30}>30 ปี</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-zinc-600 mb-1">ดอกเบี้ยต่อปี (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="1.5"
                        max="10"
                        value={interestRate}
                        onChange={(e) => setInterestRate(Number(e.target.value) || 4.0)}
                        className="w-full px-2.5 py-1.5 bg-[#FAFAF8] border border-stone-200 rounded-lg text-zinc-900 tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Viewing Inquiry Form */}
            <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-zinc-900">นัดหมายเข้าชมโครงการ</h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  ข้อมูลการติดต่อจะถูกส่งถึงเจ้าของประกาศโดยตรงผ่านระบบที่ปลอดภัย
                </p>
              </div>

              {!user ? (
                <div className="bg-[#FAFAF8] border border-stone-200 rounded-lg p-4 space-y-3">
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    เข้าสู่ระบบด้วยบัญชี Google (Gmail) เพื่อยืนยันตัวตนและนัดหมายเข้าชมโครงการนี้
                  </p>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer"
                  >
                    เข้าสู่ระบบด้วย Gmail เพื่อนัดชม
                  </button>
                </div>
              ) : inquirySent ? (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-4 space-y-2">
                  <p className="text-sm font-semibold text-[#1B4332]">ส่งคำขอนัดชมโครงการสำเร็จ</p>
                  <p className="text-xs text-zinc-700 leading-relaxed">
                    เราได้บันทึกคำขอนัดชมในวันที่ {preferredDate} ลงในระบบเรียบร้อยแล้ว
                    คุณสามารถติดตามสถานะได้ที่เมนู &ldquo;นัดชมโครงการ&rdquo;
                  </p>
                </div>
              ) : (
                <form onSubmit={(e) => void handleInquirySubmit(e)} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      ชื่อผู้ติดต่อ
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={INQUIRY_LIMITS.buyerNameMax}
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">
                        เบอร์โทรศัพท์
                      </label>
                      <input
                        type="tel"
                        required
                        minLength={INQUIRY_LIMITS.buyerPhoneMin}
                        maxLength={INQUIRY_LIMITS.buyerPhoneMax}
                        placeholder="08X-XXX-XXXX"
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-700 mb-1">
                        วันที่สะดวกเข้าชม
                      </label>
                      <input
                        type="date"
                        required
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-700 mb-1">
                      ข้อความเพิ่มเติม
                    </label>
                    <textarea
                      rows={3}
                      required
                      maxLength={INQUIRY_LIMITS.messageMax}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>

                  {formError && (
                    <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || property.status === 'sold'}
                    className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {property.status === 'sold'
                      ? 'โครงการนี้ปิดการขายแล้ว'
                      : submitting
                      ? 'กำลังบันทึกนัดหมาย...'
                      : 'ส่งคำขอนัดชมโครงการ'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
