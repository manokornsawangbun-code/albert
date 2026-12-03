import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  Heart,
  Lock,
  Pause,
  Pencil,
  Play,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import type { InquiryFormInput } from '../hooks/useModPropertyData';
import {
  formatThaiLandArea,
  formatTHB,
  getPropertyDeedGallery,
  getPropertyGallery,
  INQUIRY_LIMITS,
  PROPERTY_LIMITS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyAdminSecret,
  type PropertyListing,
  type PropertyStatus,
  type VisibilityType,
} from '../types/property';
import { PropertyLocationMap } from './PropertyLocationMap';

interface PropertyDetailModalProps {
  property: PropertyListing | null;
  isFavorited: boolean;
  onClose: () => void;
  onToggleFavorite: (property: PropertyListing) => void;
  onCreateInquiry: (property: PropertyListing, input: InquiryFormInput) => Promise<string>;
  onUpdateStatus: (propertyId: string, status: PropertyStatus) => Promise<void>;
  onUpdateVisibility?: (propertyId: string, visibility: VisibilityType) => Promise<void>;
  onUpdateDeedPublic?: (
    property: PropertyListing,
    deedPublic: boolean,
    resolvedDeedImages?: string[]
  ) => Promise<void>;
  loadPrivateDeedImages?: (propertyId: string) => Promise<string[]>;
  loadAdminProjectSecret?: (propertyId: string) => Promise<PropertyAdminSecret | null>;
  onSaveAdminProjectSecret?: (
    propertyId: string,
    adminNotes: string,
    adminImageUrls: string[],
    ownerContactName?: string,
    ownerContactPhone?: string
  ) => Promise<void>;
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
  onUpdateVisibility,
  onUpdateDeedPublic,
  loadPrivateDeedImages,
  loadAdminProjectSecret,
  onSaveAdminProjectSecret,
  onUpdateLocation,
  onEditProperty,
  onDeleteProperty,
}: PropertyDetailModalProps) {
  const { user, userPrivate, isAdmin, isAgent, signInWithGoogle } = useFirebase();

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [erroredIndices, setErroredIndices] = useState<Record<number, boolean>>({});
  const [isAutoSliding, setIsAutoSliding] = useState(true);
  const [isHoveringCarousel, setIsHoveringCarousel] = useState(false);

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
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [updatingDeedPublic, setUpdatingDeedPublic] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<'idle' | 'copied' | 'error'>('idle');
  const shareTimerRef = useRef<number | null>(null);
  const [activeDeedIndex, setActiveDeedIndex] = useState<number | null>(null);
  const [privateDeedImages, setPrivateDeedImages] = useState<string[]>([]);
  const [adminSecret, setAdminSecret] = useState<PropertyAdminSecret | null>(null);
  const [loadingAdminSecret, setLoadingAdminSecret] = useState(false);
  const [editingAdminNotes, setEditingAdminNotes] = useState(false);
  const [draftOwnerContactName, setDraftOwnerContactName] = useState('');
  const [draftOwnerContactPhone, setDraftOwnerContactPhone] = useState('');
  const [draftAdminNotes, setDraftAdminNotes] = useState('');
  const [savingAdminSecret, setSavingAdminSecret] = useState(false);
  const [activeAdminImageIndex, setActiveAdminImageIndex] = useState<number | null>(null);

  const canManageProperty = Boolean(
    property && user && (isAdmin || (isAgent && property.ownerId === user.uid))
  );
  const canEditDetails = Boolean(
    property &&
      user &&
      (isAdmin || (isAgent && property.ownerId === user.uid && property.status !== 'sold'))
  );

  const gallery = property ? getPropertyGallery(property) : [];
  const publicDeedGallery = property ? getPropertyDeedGallery(property) : [];
  const isDeedPublic = property
    ? typeof property.deedPublic === 'boolean'
      ? property.deedPublic
      : publicDeedGallery.length > 0
    : false;
  const deedGallery = property
    ? canManageProperty
      ? privateDeedImages.length > 0
        ? privateDeedImages
        : publicDeedGallery
      : isDeedPublic
      ? publicDeedGallery
      : []
    : [];

  useEffect(() => {
    setActiveImageIndex(0);
    setErroredIndices({});
    setIsAutoSliding(true);
    setIsHoveringCarousel(false);
    setInquirySent(false);
    setFormError(null);
    setConfirmDelete(false);
    setShareFeedback('idle');
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = null;
    }
    setActiveDeedIndex(null);
    setPrivateDeedImages([]);
    setAdminSecret(null);
    setEditingAdminNotes(false);
    setDraftOwnerContactName('');
    setDraftOwnerContactPhone('');
    setDraftAdminNotes('');
    setActiveAdminImageIndex(null);
  }, [property?.id]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!property || !canManageProperty || !loadPrivateDeedImages) {
      setPrivateDeedImages([]);
      return;
    }
    let cancelled = false;
    void loadPrivateDeedImages(property.id).then((imgs) => {
      if (!cancelled) {
        setPrivateDeedImages(imgs);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [property?.id, property?.deedPublic, canManageProperty, loadPrivateDeedImages]);

  useEffect(() => {
    if (!property || !isAdmin || !loadAdminProjectSecret) {
      setAdminSecret(null);
      setLoadingAdminSecret(false);
      return;
    }
    let cancelled = false;
    setLoadingAdminSecret(true);
    void loadAdminProjectSecret(property.id)
      .then((secret) => {
        if (!cancelled) {
          setAdminSecret(secret);
          setDraftOwnerContactName(secret?.ownerContactName ?? '');
          setDraftOwnerContactPhone(secret?.ownerContactPhone ?? '');
          setDraftAdminNotes(secret?.adminNotes ?? '');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingAdminSecret(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [property?.id, isAdmin, loadAdminProjectSecret]);

  useEffect(() => {
    if (!property || gallery.length <= 1 || !isAutoSliding || isHoveringCarousel) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveImageIndex((prev) => (prev + 1) % gallery.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [property, gallery.length, isAutoSliding, isHoveringCarousel]);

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

  const pricePerSqm =
    property.price > 0 && property.areaSqm > 0 ? Math.round(property.price / property.areaSqm) : 0;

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
      setFormError('กรุณาระบุคำถามหรือข้อความถึงผู้ดูแลโครงการ');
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

  async function handleToggleVisibility() {
    if (!property || !onUpdateVisibility) return;
    const nextVisibility: VisibilityType =
      property.visibility === 'public' ? 'hidden' : 'public';
    setUpdatingVisibility(true);
    try {
      await onUpdateVisibility(property.id, nextVisibility);
    } finally {
      setUpdatingVisibility(false);
    }
  }

  async function handleToggleDeedPublic() {
    if (!property || !onUpdateDeedPublic) return;
    setUpdatingDeedPublic(true);
    try {
      if (deedGallery.length > 0) {
        setPrivateDeedImages(deedGallery);
      }
      await onUpdateDeedPublic(property, !isDeedPublic, deedGallery);
    } finally {
      setUpdatingDeedPublic(false);
    }
  }

  async function handleSaveInlineAdminNotes() {
    if (!property || !isAdmin || !onSaveAdminProjectSecret) return;
    setSavingAdminSecret(true);
    try {
      const existingImgs = adminSecret?.adminImageUrls ?? [];
      const cleanName = draftOwnerContactName.trim();
      const cleanPhone = draftOwnerContactPhone.trim();
      const cleanNotes = draftAdminNotes.trim();
      await onSaveAdminProjectSecret(
        property.id,
        cleanNotes,
        existingImgs,
        cleanName,
        cleanPhone
      );
      setAdminSecret({
        ownerContactName: cleanName,
        ownerContactPhone: cleanPhone,
        adminNotes: cleanNotes,
        adminImageUrls: existingImgs,
      });
      setEditingAdminNotes(false);
    } finally {
      setSavingAdminSecret(false);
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

    const copied = await copyUrlFallback(shareUrl);
    setShareFeedback(copied ? 'copied' : 'error');
    if (shareTimerRef.current !== null) {
      window.clearTimeout(shareTimerRef.current);
    }
    shareTimerRef.current = window.setTimeout(() => {
      setShareFeedback('idle');
      shareTimerRef.current = null;
    }, 2800);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B272B]/32 backdrop-blur-[6px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-gradient-to-br from-[#ECFBFA]/78 via-[#D8F3F3]/62 to-[#E5F8F6]/72 backdrop-blur-2xl backdrop-saturate-200 border border-white/75 rounded-3xl max-w-5xl w-full max-h-[90vh] overflow-y-auto shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(13,148,136,0.14),0_32px_80px_-24px_rgba(11,58,66,0.34)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="sticky top-0 z-10 bg-gradient-to-b from-[#EEFBF9]/80 to-[#D9F3F2]/64 backdrop-blur-2xl backdrop-saturate-200 border-b border-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.94),0_6px_20px_-14px_rgba(13,74,82,0.18)] px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-zinc-700 truncate">
            {property.productCode && (
              <>
                <span className="font-mono font-semibold tabular-nums text-zinc-900 shrink-0">
                  {property.productCode}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ios-glass-subtle rounded-xl text-zinc-800 hover:bg-white/75 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ios-glass-subtle rounded-xl text-zinc-800 hover:bg-white/75 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorited ? 'fill-red-600 text-red-600' : ''}`} />
              <span>{isFavorited ? 'บันทึกแล้ว' : 'บันทึกรายการโปรด'}</span>
            </button>
            <button
              type="button"
              aria-label="ปิดหน้าต่าง"
              onClick={onClose}
              className="p-2 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-white/60 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="p-6 lg:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start bg-gradient-to-b from-white/12 via-teal-50/15 to-cyan-50/18">
          {/* Left Column: Image Carousel, Thumbnails, Specs & Description */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              {/* Carousel Stage */}
              <div
                onMouseEnter={() => setIsHoveringCarousel(true)}
                onMouseLeave={() => setIsHoveringCarousel(false)}
                className="relative aspect-[4/3] rounded-2xl overflow-hidden bg-teal-950/10 border border-white/75 shadow-[0_14px_34px_-18px_rgba(13,74,82,0.28)]"
              >
                {gallery.length > 0 ? (
                  <motion.div
                    className="flex h-full w-full"
                    animate={{ x: `-${activeImageIndex * 100}%` }}
                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {gallery.map((url, idx) => (
                      <div
                        key={`slide-${idx}-${url.slice(0, 24)}`}
                        className="w-full h-full shrink-0"
                      >
                        {!erroredIndices[idx] && url ? (
                          <img
                            src={url}
                            alt={`${property.title} — ภาพที่ ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setErroredIndices((prev) => ({ ...prev, [idx]: true }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-stone-500">
                            <Building2 className="w-10 h-10 mb-2" />
                            <span className="text-sm">{property.title}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </motion.div>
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
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/70 backdrop-blur-xl border border-white/80 flex items-center justify-center text-zinc-900 hover:bg-white/90 shadow-md transition-colors cursor-pointer z-10"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="ภาพถัดไป"
                      onClick={() =>
                        setActiveImageIndex((prev) => (prev + 1) % gallery.length)
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/70 backdrop-blur-xl border border-white/80 flex items-center justify-center text-zinc-900 hover:bg-white/90 shadow-md transition-colors cursor-pointer z-10"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>

                    {/* Slide Dots Indicator */}
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#0E2F34]/45 backdrop-blur-md border border-white/25 z-10">
                      {gallery.map((_, idx) => (
                        <button
                          key={`dot-${idx}`}
                          type="button"
                          aria-label={`ไปยังภาพที่ ${idx + 1}`}
                          onClick={() => setActiveImageIndex(idx)}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            activeImageIndex === idx
                              ? 'w-5 bg-white'
                              : 'w-1.5 bg-white/55 hover:bg-white/80'
                          }`}
                        />
                      ))}
                    </div>

                    {/* Counter & Auto-Slide Toggle */}
                    <div className="absolute bottom-3 right-3 flex items-center gap-1.5 z-10">
                      <button
                        type="button"
                        aria-label={isAutoSliding ? 'หยุดสไลด์อัตโนมัติ' : 'เล่นสไลด์อัตโนมัติ'}
                        onClick={() => setIsAutoSliding((prev) => !prev)}
                        className="w-7 h-7 rounded-lg bg-[#0E2F34]/50 hover:bg-[#0E2F34]/70 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                        title={isAutoSliding ? 'หยุดสไลด์อัตโนมัติ' : 'เล่นสไลด์อัตโนมัติ'}
                      >
                        {isAutoSliding ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <div className="px-2.5 py-1 rounded-lg bg-[#0E2F34]/50 backdrop-blur-md border border-white/25 text-white text-xs font-medium tabular-nums">
                        {activeImageIndex + 1} / {gallery.length}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Thumbnail Grid */}
              {gallery.length > 1 && (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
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
                {property.addressSummary ? `${property.addressSummary} · ` : ''}ผู้ลงประกาศ: {property.sellerName}
              </p>
            </div>

            {/* Key Specifications Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 p-4 ios-glass-subtle rounded-2xl">
              <div>
                <p className="text-xs text-zinc-500">พื้นที่ใช้สอย</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {property.areaSqm > 0 ? `${property.areaSqm.toLocaleString('th-TH')} ตร.ม.` : 'ไม่ระบุ'}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500">ขนาดที่ดิน</p>
                <p className="mt-0.5 text-base font-semibold tabular-nums text-zinc-900">
                  {formatThaiLandArea(property.landSqw)}
                </p>
                {property.landSqw >= 100 && (
                  <p className="text-[11px] text-zinc-500 tabular-nums">
                    ({property.landSqw.toLocaleString('th-TH')} ตร.ว.)
                  </p>
                )}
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

            {/* Strictly Single-Admin-Only Special Details */}
            {isAdmin && (
              <div className="bg-amber-50/55 backdrop-blur-xl border border-amber-200/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#8C6D46]" />
                    <h3 className="text-sm font-semibold text-zinc-900">
                      รายละเอียดโครงการสำหรับ Admin* (ข้อมูลพิเศษ)
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8C6D46]">
                      <Lock className="w-3 h-3" />
                      <span>เฉพาะ Admin เท่านั้น</span>
                    </span>
                    {onSaveAdminProjectSecret && !editingAdminNotes && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftOwnerContactName(adminSecret?.ownerContactName ?? '');
                          setDraftOwnerContactPhone(adminSecret?.ownerContactPhone ?? '');
                          setDraftAdminNotes(adminSecret?.adminNotes ?? '');
                          setEditingAdminNotes(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-amber-200 rounded-md text-zinc-800 hover:border-amber-300 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>แก้ไข</span>
                      </button>
                    )}
                  </div>
                </div>

                {loadingAdminSecret ? (
                  <p className="text-xs text-zinc-500">กำลังโหลดข้อมูลสำหรับ Admin...</p>
                ) : editingAdminNotes ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-700 mb-1">
                          ชื่อเจ้าของ หรือ ผู้แนะนำ *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={PROPERTY_LIMITS.ownerContactNameMax}
                          value={draftOwnerContactName}
                          onChange={(e) => setDraftOwnerContactName(e.target.value)}
                          placeholder="เช่น คุณสมชาย ใจดี (เจ้าของ / ผู้แนะนำ)"
                          className="w-full px-3 py-1.5 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#8C6D46]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-zinc-700 mb-1">
                          เบอร์โทรเจ้าของ หรือ ผู้แนะนำ *
                        </label>
                        <input
                          type="tel"
                          required
                          maxLength={PROPERTY_LIMITS.ownerContactPhoneMax}
                          value={draftOwnerContactPhone}
                          onChange={(e) => setDraftOwnerContactPhone(e.target.value)}
                          placeholder="เช่น 081-234-5678"
                          className="w-full px-3 py-1.5 text-sm bg-white border border-amber-300 rounded-lg tabular-nums focus:outline-none focus:border-[#8C6D46]"
                        />
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={PROPERTY_LIMITS.adminNotesMax}
                      value={draftAdminNotes}
                      onChange={(e) => setDraftAdminNotes(e.target.value)}
                      placeholder="ระบุข้อมูลพิเศษเฉพาะ Admin เช่น เลขที่โฉนด ราคาสุทธิ เงื่อนไขลับ..."
                      className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#8C6D46]"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAdminNotes(false)}
                        className="px-3 py-1.5 text-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="button"
                        disabled={
                          savingAdminSecret ||
                          draftOwnerContactName.trim().length < PROPERTY_LIMITS.ownerContactNameMin ||
                          draftOwnerContactPhone.trim().length < PROPERTY_LIMITS.ownerContactPhoneMin
                        }
                        onClick={() => void handleSaveInlineAdminNotes()}
                        className="px-3.5 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#143326] cursor-pointer disabled:opacity-50"
                      >
                        {savingAdminSecret ? 'กำลังบันทึก...' : 'บันทึกข้อมูลสำหรับ Admin'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {(adminSecret?.ownerContactName || adminSecret?.ownerContactPhone) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white/80 border border-amber-200/70 rounded-lg p-3">
                        <div>
                          <p className="text-[11px] text-zinc-500">ชื่อเจ้าของ / ผู้แนะนำ</p>
                          <p className="text-sm font-semibold text-zinc-900 mt-0.5">
                            {adminSecret.ownerContactName || '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-zinc-500">เบอร์โทรติดต่อ</p>
                          {adminSecret.ownerContactPhone ? (
                            <a
                              href={`tel:${adminSecret.ownerContactPhone.replace(/\s+/g, '')}`}
                              className="inline-block text-sm font-semibold text-[#1B4332] hover:underline tabular-nums mt-0.5"
                            >
                              {adminSecret.ownerContactPhone}
                            </a>
                          ) : (
                            <p className="text-sm text-zinc-500 mt-0.5">—</p>
                          )}
                        </div>
                      </div>
                    )}

                    {adminSecret?.adminNotes ? (
                      <p className="text-sm text-zinc-800 leading-relaxed whitespace-pre-line bg-white/80 border border-amber-200/70 rounded-lg p-3.5">
                        {adminSecret.adminNotes}
                      </p>
                    ) : !adminSecret?.ownerContactName && !adminSecret?.ownerContactPhone ? (
                      <p className="text-xs text-zinc-500">
                        ยังไม่มีบันทึกข้อมูลพิเศษสำหรับ Admin (กดปุ่ม &ldquo;แก้ไข&rdquo; หรือแก้ไขประกาศเพื่อเพิ่มชื่อ-เบอร์โทรเจ้าของ/ผู้แนะนำ และข้อมูลลับ)
                      </p>
                    ) : null}
                  </div>
                )}

                {adminSecret?.adminImageUrls && adminSecret.adminImageUrls.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs font-medium text-zinc-700">
                      รูปภาพโฉนด / เอกสารลับเฉพาะ Admin ({adminSecret.adminImageUrls.length} รูป)
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {adminSecret.adminImageUrls.map((url, idx) => (
                        <button
                          key={`admin-detail-img-${idx}-${url.slice(0, 24)}`}
                          type="button"
                          onClick={() => setActiveAdminImageIndex(idx)}
                          className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-stone-100 border border-amber-200 hover:border-[#8C6D46] transition-all cursor-pointer"
                        >
                          <img
                            src={url}
                            alt={`เอกสารลับ Admin ที่ ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                          />
                          <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-medium">
                            Admin เท่านั้น #{idx + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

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

            {/* Land Title Deed Gallery */}
            {deedGallery.length > 0 && (
              <div className="ios-glass-subtle rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#1B4332]" />
                    <h3 className="text-sm font-semibold text-zinc-900">
                      รูปภาพโฉนดที่ดิน / เอกสารสิทธิ์ ({deedGallery.length} รูป)
                    </h3>
                  </div>
                  {canManageProperty && canEditDetails && onUpdateDeedPublic ? (
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          isDeedPublic ? 'text-[#1B4332]' : 'text-[#8C6D46]'
                        }`}
                      >
                        {isDeedPublic ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isDeedPublic ? 'คนทั่วไปดูได้' : 'ปิดไม่ให้คนทั่วไปดู'}
                        </span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isDeedPublic}
                        aria-label="เปิดหรือปิดการอนุญาตให้คนทั่วไปดูรูปโฉนดที่ดิน"
                        disabled={updatingDeedPublic}
                        onClick={() => void handleToggleDeedPublic()}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                          isDeedPublic ? 'bg-[#1B4332]' : 'bg-stone-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            isDeedPublic ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] text-zinc-500">คลิกที่รูปเพื่อขยายดูรายละเอียด</span>
                  )}
                </div>

                {canManageProperty && !isDeedPublic && (
                  <div className="flex items-center gap-2 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-900">
                    <EyeOff className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                    <span>
                      ซ่อนจากคนทั่วไปอยู่ — เฉพาะ Admin และเจ้าของประกาศเท่านั้นที่มองเห็นรูปโฉนดนี้ (กดสวิตช์ด้านบนเพื่อเปิดอนุญาต)
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {deedGallery.map((url, idx) => (
                    <button
                      key={`detail-deed-${idx}-${url.slice(0, 24)}`}
                      type="button"
                      onClick={() => setActiveDeedIndex(idx)}
                      className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-stone-100 border border-stone-200 hover:border-[#1B4332] transition-all cursor-pointer"
                    >
                      <img
                        src={url}
                        alt={`โฉนดที่ดินที่ ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                      <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/65 text-white text-[11px] font-medium">
                        โฉนดที่ {idx + 1}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Google Maps Location & Searchable Interface */}
            <PropertyLocationMap
              property={property}
              canSaveCoordinates={canEditDetails}
              onSaveCoordinates={
                onUpdateLocation
                  ? (lat, lng) => onUpdateLocation(property.id, lat, lng)
                  : undefined
              }
            />

            {/* Admin / Agent Management Controls */}
            {canManageProperty && (
              <div className="ios-glass-subtle rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">
                      {isAdmin ? 'จัดการประกาศ (ผู้ดูแลระบบ)' : 'จัดการประกาศของคุณ (Agent)'}
                    </p>
                    <p className="text-xs text-zinc-600">
                      {property.status === 'sold' && !isAdmin
                        ? 'ประกาศที่ปิดการขายแล้วถูกล็อกสถานะ (เฉพาะ Admin สามารถปลดล็อกแก้ไขได้)'
                        : 'อัปเดตสถานะการขาย แก้ไขข้อมูล ปรับพิกัดแผนที่ หรือลบประกาศ'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {canEditDetails && (
                      <button
                        type="button"
                        onClick={() => onEditProperty(property)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white/65 hover:bg-white/90 border border-white/75 text-zinc-800 rounded-xl shadow-xs transition-colors cursor-pointer"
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

                {canEditDetails && (
                  <div className="space-y-3 pt-3 border-t border-white/60">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-zinc-600 mr-1">เปลี่ยนสถานะ:</span>
                      {(['available', 'reserved', 'sold'] as PropertyStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={updatingStatus || property.status === st}
                          onClick={() => void handleStatusChange(st)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                            property.status === st
                              ? 'bg-[#1B4332] text-white shadow-xs'
                              : 'bg-white/60 border border-white/75 text-zinc-800 hover:bg-white/85'
                          }`}
                        >
                          {PROPERTY_STATUS_LABELS[st]}
                        </button>
                      ))}
                    </div>

                    {onUpdateVisibility && (
                      <div className="flex items-center justify-between gap-4 bg-white/48 backdrop-blur-md border border-white/70 rounded-xl px-3.5 py-2.5">
                        <div className="flex items-start gap-2">
                          {property.visibility === 'public' ? (
                            <Eye className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                          ) : (
                            <EyeOff className="w-4 h-4 text-[#8C6D46] shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className="text-xs font-semibold text-zinc-900">
                              เปิดให้คนทั่วไปเข้าชมประกาศนี้
                            </p>
                            <p className="text-[11px] text-zinc-500">
                              {property.visibility === 'public'
                                ? 'เปิดอยู่ — บุคคลทั่วไปสามารถค้นหาและดูประกาศนี้ได้'
                                : 'ปิดอยู่ — ซ่อนประกาศจากคนทั่วไป (เห็นเฉพาะผู้ดูแลและเจ้าของ)'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={property.visibility === 'public'}
                          aria-label="เปิดหรือปิดการแสดงผลประกาศต่อคนทั่วไป"
                          disabled={updatingVisibility}
                          onClick={() => void handleToggleVisibility()}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                            property.visibility === 'public' ? 'bg-[#1B4332]' : 'bg-stone-300'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                              property.visibility === 'public' ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Contiguous Purchase & Viewing Module */}
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            {/* Price Card */}
            <div className="ios-glass-panel rounded-2xl p-6">
              <div>
                {property.price > 0 ? (
                  <>
                    <p className="text-xs text-zinc-600">ราคาเสนอขาย</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums text-zinc-900">
                      {formatTHB(property.price)}
                    </p>
                    {typeof property.pricePerRai === 'number' && property.pricePerRai > 0 && (
                      <p className="mt-1.5 text-sm font-semibold text-[#1B4332] tabular-nums">
                        ราคาขายต่อไร่: {formatTHB(property.pricePerRai)}
                      </p>
                    )}
                    {pricePerSqm > 0 && (
                      <p className="mt-1 text-xs text-zinc-600 tabular-nums">
                        เฉลี่ย {formatTHB(pricePerSqm)} / ตร.ม.
                      </p>
                    )}
                  </>
                ) : typeof property.pricePerRai === 'number' && property.pricePerRai > 0 ? (
                  <>
                    <p className="text-xs text-zinc-600">ราคาขายต่อไร่</p>
                    <p className="mt-1 text-3xl font-semibold tabular-nums text-[#1B4332]">
                      {formatTHB(property.pricePerRai)}
                      <span className="text-base font-medium text-zinc-600"> / ไร่</span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-zinc-600">ราคาเสนอขาย</p>
                    <p className="mt-1 text-2xl font-semibold text-zinc-800">ติดต่อสอบถามราคา</p>
                  </>
                )}
              </div>
            </div>

            {/* Viewing Inquiry Form */}
            <div className="ios-glass-panel rounded-2xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-zinc-900">
                  นัดหมายเข้าชม / ส่งคำถามถึงโครงการ
                </h3>
                <p className="text-xs text-zinc-600 mt-0.5">
                  ข้อมูลและคำถามของคุณจะถูกส่งถึงผู้ดูแลโครงการโดยตรงผ่านระบบที่ปลอดภัย
                </p>
              </div>

              {!user ? (
                <div className="bg-white/48 backdrop-blur-md border border-white/75 rounded-xl p-4 space-y-3">
                  <p className="text-xs text-zinc-700 leading-relaxed">
                    เข้าสู่ระบบด้วยบัญชี Google (Gmail) เพื่อยืนยันตัวตนและส่งคำถามหรือนัดชมโครงการนี้
                  </p>
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-xl hover:bg-[#143326] shadow-sm transition-colors cursor-pointer"
                  >
                    เข้าสู่ระบบด้วย Gmail เพื่อส่งคำถาม / นัดชม
                  </button>
                </div>
              ) : inquirySent ? (
                <div className="bg-emerald-50/65 backdrop-blur-md border border-emerald-200/80 rounded-xl p-4 space-y-2">
                  <p className="text-sm font-semibold text-[#1B4332]">
                    ส่งคำถามและคำขอนัดชมโครงการสำเร็จ
                  </p>
                  <p className="text-xs text-zinc-700 leading-relaxed">
                    เราได้บันทึกคำถามและวันนัดชม ({preferredDate}) ลงในระบบเรียบร้อยแล้ว
                    คุณสามารถติดตามสถานะได้ที่เมนู &ldquo;นัดชมโครงการ&rdquo;
                  </p>
                </div>
              ) : (
                <form onSubmit={(e) => void handleInquirySubmit(e)} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-800 mb-1">
                      ชื่อผู้ติดต่อ
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={INQUIRY_LIMITS.buyerNameMax}
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white/58 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/80 focus:border-[#1B4332]/70 transition-colors"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-800 mb-1">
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
                        className="w-full px-3 py-2 text-sm bg-white/58 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/80 focus:border-[#1B4332]/70 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-800 mb-1">
                        วันที่สะดวกเข้าชม
                      </label>
                      <input
                        type="date"
                        required
                        value={preferredDate}
                        onChange={(e) => setPreferredDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white/58 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 focus:outline-none focus:bg-white/80 focus:border-[#1B4332]/70 transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-zinc-800 mb-1">
                      คำถามหรือข้อความเพิ่มเติม
                    </label>
                    <textarea
                      rows={3}
                      required
                      maxLength={INQUIRY_LIMITS.messageMax}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="พิมพ์คำถามเกี่ยวกับโครงการ ค่าส่วนกลาง เงื่อนไข หรือเวลาที่สะดวกเข้าชม..."
                      className="w-full px-3 py-2 text-sm bg-white/58 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/80 focus:border-[#1B4332]/70 transition-colors"
                    />
                  </div>

                  {formError && (
                    <p className="text-xs text-red-700 bg-red-50/80 backdrop-blur-md border border-red-200/80 rounded-xl px-3 py-2">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || property.status === 'sold'}
                    className="w-full py-2.5 px-4 bg-[#1B4332] text-white text-sm font-medium rounded-xl hover:bg-[#143326] shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {property.status === 'sold'
                      ? 'โครงการนี้ปิดการขายแล้ว'
                      : submitting
                      ? 'กำลังส่งข้อมูล...'
                      : 'ส่งคำถาม / นัดหมายเข้าชม'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Land Title Deed Lightbox */}
      {activeDeedIndex !== null && deedGallery[activeDeedIndex] && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setActiveDeedIndex(null);
          }}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-stone-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#1B4332]" />
                <span className="text-sm font-semibold text-zinc-900">
                  รูปภาพโฉนดที่ดินที่ {activeDeedIndex + 1} / {deedGallery.length}
                </span>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่างขยายรูปโฉนด"
                onClick={() => setActiveDeedIndex(null)}
                className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative bg-stone-100 flex items-center justify-center max-h-[75vh] min-h-[320px] p-4">
              <img
                src={deedGallery[activeDeedIndex]}
                alt={`โฉนดที่ดินที่ ${activeDeedIndex + 1}`}
                referrerPolicy="no-referrer"
                className="max-h-[68vh] w-auto object-contain rounded-lg"
              />
              {deedGallery.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="รูปโฉนดก่อนหน้า"
                    onClick={() =>
                      setActiveDeedIndex(
                        (prev) => ((prev ?? 0) - 1 + deedGallery.length) % deedGallery.length
                      )
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-stone-200 flex items-center justify-center text-zinc-800 hover:bg-white shadow-md cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="รูปโฉนดถัดไป"
                    onClick={() =>
                      setActiveDeedIndex((prev) => ((prev ?? 0) + 1) % deedGallery.length)
                    }
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-stone-200 flex items-center justify-center text-zinc-800 hover:bg-white shadow-md cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Admin-Only Secret Document Lightbox */}
      {isAdmin &&
        activeAdminImageIndex !== null &&
        adminSecret?.adminImageUrls?.[activeAdminImageIndex] && (
          <div
            className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={(e) => {
              e.stopPropagation();
              setActiveAdminImageIndex(null);
            }}
          >
            <div
              className="relative max-w-4xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-amber-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#8C6D46]" />
                  <span className="text-sm font-semibold text-zinc-900">
                    เอกสารลับเฉพาะ Admin ที่ {activeAdminImageIndex + 1} /{' '}
                    {adminSecret.adminImageUrls.length}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="ปิดหน้าต่างขยายรูปเอกสารลับ"
                  onClick={() => setActiveAdminImageIndex(null)}
                  className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-stone-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="relative bg-stone-100 flex items-center justify-center max-h-[75vh] min-h-[320px] p-4">
                <img
                  src={adminSecret.adminImageUrls[activeAdminImageIndex]}
                  alt={`เอกสารลับ Admin ที่ ${activeAdminImageIndex + 1}`}
                  referrerPolicy="no-referrer"
                  className="max-h-[68vh] w-auto object-contain rounded-lg"
                />
                {adminSecret.adminImageUrls.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="เอกสารลับก่อนหน้า"
                      onClick={() =>
                        setActiveAdminImageIndex(
                          (prev) =>
                            ((prev ?? 0) - 1 + adminSecret.adminImageUrls.length) %
                            adminSecret.adminImageUrls.length
                        )
                      }
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-stone-200 flex items-center justify-center text-zinc-800 hover:bg-white shadow-md cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      aria-label="เอกสารลับถัดไป"
                      onClick={() =>
                        setActiveAdminImageIndex(
                          (prev) => ((prev ?? 0) + 1) % adminSecret.adminImageUrls.length
                        )
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 border border-stone-200 flex items-center justify-center text-zinc-800 hover:bg-white shadow-md cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

      {shareFeedback !== 'idle' && (
        <div
          role="status"
          aria-live="polite"
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] ios-glass-panel rounded-2xl px-4 py-2.5 flex items-center gap-2.5 shadow-xl"
        >
          {shareFeedback === 'copied' ? (
            <>
              <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                <Check className="w-3.5 h-3.5" />
              </span>
              <span className="text-xs font-medium text-zinc-900 whitespace-nowrap">
                คัดลอกลิงก์โครงการไปยังคลิปบอร์ดแล้ว
              </span>
            </>
          ) : (
            <span className="text-xs font-medium text-red-700 whitespace-nowrap">
              ไม่สามารถคัดลอกลิงก์ได้ กรุณาลองใหม่อีกครั้ง
            </span>
          )}
        </div>
      )}
    </div>
  );
}
