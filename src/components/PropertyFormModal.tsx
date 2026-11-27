import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Star, Upload, X } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { PRESET_ARCHITECTURAL_IMAGES } from '../data/starterProperties';
import type { PropertyFormInput } from '../hooks/useModPropertyData';
import {
  getPropertyGallery,
  PROPERTY_LIMITS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyListing,
  type PropertyStatus,
  type PropertyType,
  type VisibilityType,
} from '../types/property';
import { PropertyLocationPicker } from './PropertyLocationPicker';

interface PropertyFormModalProps {
  isOpen: boolean;
  editingProperty: PropertyListing | null;
  onClose: () => void;
  onSave: (input: PropertyFormInput, editingId?: string) => Promise<void>;
}

async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('รูปแบบไฟล์รูปภาพไม่ถูกต้อง'));
    image.src = dataUrl;
  });

  const renderAttempt = (maxDim: number, quality: number): string => {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  let output = renderAttempt(880, 0.72);
  if (output.length > 185000) {
    output = renderAttempt(720, 0.58);
  }
  if (output.length > 195000) {
    throw new Error(`ไฟล์ "${file.name}" มีขนาดใหญ่เกินไปหลังการบีบอัด`);
  }
  return output;
}

export function PropertyFormModal({
  isOpen,
  editingProperty,
  onClose,
  onSave,
}: PropertyFormModalProps) {
  const { user, userPublic, signInWithGoogle } = useFirebase();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('house');
  const [status, setStatus] = useState<PropertyStatus>('available');
  const [visibility, setVisibility] = useState<VisibilityType>('public');
  const [price, setPrice] = useState('18500000');
  const [areaSqm, setAreaSqm] = useState('320');
  const [landSqw, setLandSqw] = useState('85');
  const [bedrooms, setBedrooms] = useState('4');
  const [bathrooms, setBathrooms] = useState('4');
  const [parkingSpaces, setParkingSpaces] = useState('2');
  const [province, setProvince] = useState('กรุงเทพมหานคร');
  const [district, setDistrict] = useState('วัฒนา');
  const [addressSummary, setAddressSummary] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [imageUrls, setImageUrls] = useState<string[]>([PRESET_ARCHITECTURAL_IMAGES[2].url]);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [processingImages, setProcessingImages] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [description, setDescription] = useState('');
  const [highlightsText, setHighlightsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCustomUrlInput('');
    if (editingProperty) {
      setTitle(editingProperty.title);
      setSellerName(editingProperty.sellerName);
      setPropertyType(editingProperty.propertyType);
      setStatus(editingProperty.status);
      setVisibility(editingProperty.visibility);
      setPrice(String(editingProperty.price));
      setAreaSqm(String(editingProperty.areaSqm));
      setLandSqw(String(editingProperty.landSqw));
      setBedrooms(String(editingProperty.bedrooms));
      setBathrooms(String(editingProperty.bathrooms));
      setParkingSpaces(String(editingProperty.parkingSpaces));
      setProvince(editingProperty.province);
      setDistrict(editingProperty.district);
      setAddressSummary(editingProperty.addressSummary);
      setLatitude(
        typeof editingProperty.latitude === 'number' ? editingProperty.latitude : null
      );
      setLongitude(
        typeof editingProperty.longitude === 'number' ? editingProperty.longitude : null
      );
      const gallery = getPropertyGallery(editingProperty);
      setImageUrls(gallery.length > 0 ? gallery : [PRESET_ARCHITECTURAL_IMAGES[2].url]);
      setDescription(editingProperty.description);
      setHighlightsText(editingProperty.highlights.join('\n'));
    } else {
      setTitle('');
      setSellerName(userPublic?.displayName || user?.displayName || '');
      setPropertyType('house');
      setStatus('available');
      setVisibility('public');
      setPrice('18500000');
      setAreaSqm('320');
      setLandSqw('85');
      setBedrooms('4');
      setBathrooms('4');
      setParkingSpaces('2');
      setProvince('กรุงเทพมหานคร');
      setDistrict('วัฒนา');
      setAddressSummary('');
      setLatitude(null);
      setLongitude(null);
      setImageUrls([PRESET_ARCHITECTURAL_IMAGES[2].url]);
      setDescription('');
      setHighlightsText('');
    }
  }, [isOpen, editingProperty, user, userPublic]);

  if (!isOpen) return null;

  async function handleFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);

    const remainingSlots = PROPERTY_LIMITS.imageUrlsMaxCount - imageUrls.length;
    if (remainingSlots <= 0) {
      setError(`อัปโหลดได้สูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปภาพต่อประกาศ`);
      return;
    }

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    const invalidFile = selectedFiles.find((f) => !f.type.startsWith('image/'));
    if (invalidFile) {
      setError(`ไฟล์ "${invalidFile.name}" ไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP`);
      return;
    }

    setProcessingImages(true);
    try {
      const compressed = await Promise.all(selectedFiles.map((file) => compressImageFile(file)));
      setImageUrls((prev) =>
        [...prev, ...compressed].slice(0, PROPERTY_LIMITS.imageUrlsMaxCount)
      );
      if (files.length > remainingSlots) {
        setError(`เพิ่มรูปภาพแล้ว ${remainingSlots} รูป (จำกัดสูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปต่อประกาศ)`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปภาพได้');
    } finally {
      setProcessingImages(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function handleAddPreset(url: string) {
    setError(null);
    if (imageUrls.includes(url)) {
      if (imageUrls.length > 1) {
        setImageUrls((prev) => prev.filter((u) => u !== url));
      }
      return;
    }
    if (imageUrls.length >= PROPERTY_LIMITS.imageUrlsMaxCount) {
      setError(`เพิ่มได้สูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปภาพ กรุณาลบรูปเดิมออกก่อน`);
      return;
    }
    setImageUrls((prev) => [...prev, url]);
  }

  function handleAddCustomUrl() {
    const trimmed = customUrlInput.trim();
    if (!trimmed) return;
    setError(null);
    if (imageUrls.length >= PROPERTY_LIMITS.imageUrlsMaxCount) {
      setError(`เพิ่มได้สูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปภาพ`);
      return;
    }
    if (imageUrls.includes(trimmed)) {
      setCustomUrlInput('');
      return;
    }
    setImageUrls((prev) => [...prev, trimmed]);
    setCustomUrlInput('');
  }

  function handleSetCover(index: number) {
    if (index === 0 || index >= imageUrls.length) return;
    setImageUrls((prev) => {
      const next = [...prev];
      const [picked] = next.splice(index, 1);
      return [picked, ...next];
    });
  }

  function handleRemoveImage(index: number) {
    setImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numPrice = Number(price);
    const numArea = Number(areaSqm);
    const numLand = Number(landSqw) || 0;

    if (title.trim().length < PROPERTY_LIMITS.titleMin) {
      setError(`ชื่อประกาศต้องมีอย่างน้อย ${PROPERTY_LIMITS.titleMin} ตัวอักษร`);
      return;
    }
    if (description.trim().length < PROPERTY_LIMITS.descriptionMin) {
      setError(`รายละเอียดโครงการต้องมีอย่างน้อย ${PROPERTY_LIMITS.descriptionMin} ตัวอักษร`);
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setError('กรุณาระบุราคาขายที่มากกว่า 0 บาท');
      return;
    }
    if (!Number.isFinite(numArea) || numArea <= 0) {
      setError('กรุณาระบุพื้นที่ใช้สอยที่มากกว่า 0 ตร.ม.');
      return;
    }
    if (addressSummary.trim().length < PROPERTY_LIMITS.addressSummaryMin) {
      setError('กรุณาระบุทำเลหรือถนนโดยสังเขป');
      return;
    }
    if (imageUrls.length === 0) {
      setError('กรุณาอัปโหลดหรือเลือกรูปภาพอย่างน้อย 1 รูป');
      return;
    }

    const highlights = highlightsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, PROPERTY_LIMITS.highlightsMaxCount);

    setSubmitting(true);
    try {
      await onSave(
        {
          title: title.trim(),
          sellerName: sellerName.trim() || user?.displayName || 'ผู้ขาย Mod-Property',
          propertyType,
          listingType: 'sale',
          status,
          visibility,
          price: numPrice,
          areaSqm: numArea,
          landSqw: numLand,
          bedrooms: Number(bedrooms) || 0,
          bathrooms: Number(bathrooms) || 0,
          parkingSpaces: Number(parkingSpaces) || 0,
          province: province.trim(),
          district: district.trim(),
          addressSummary: addressSummary.trim(),
          latitude,
          longitude,
          imageUrls,
          description: description.trim(),
          highlights,
        },
        editingProperty?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลลง Firebase ได้');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white border border-stone-200 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white border-b border-stone-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900">
            {editingProperty ? 'แก้ไขประกาศอสังหาริมทรัพย์' : 'ลงประกาศขายอสังหาริมทรัพย์ใหม่'}
          </h2>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!user ? (
          <div className="p-8 text-center space-y-4">
            <h3 className="text-lg font-semibold text-zinc-900">
              กรุณาเข้าสู่ระบบด้วย Google (Gmail)
            </h3>
            <p className="text-sm text-zinc-600 max-w-md mx-auto">
              เพื่อความปลอดภัยและความน่าเชื่อถือของประกาศ ระบบกำหนดให้ผู้ลงประกาศยืนยันตัวตนด้วยบัญชี Gmail ก่อนบันทึกข้อมูลลง Firebase
            </p>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer"
            >
              เข้าสู่ระบบด้วย Gmail
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-8">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  ชื่อประกาศ / ชื่อโครงการ *
                </label>
                <input
                  type="text"
                  required
                  minLength={PROPERTY_LIMITS.titleMin}
                  maxLength={PROPERTY_LIMITS.titleMax}
                  placeholder="เช่น บ้านเดี่ยวโมเดิร์นทรอปิคอล ย่านทองหล่อ"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  ชื่อผู้ขาย / เอเจนซี *
                </label>
                <input
                  type="text"
                  required
                  maxLength={PROPERTY_LIMITS.sellerNameMax}
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">ประเภท</label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
                >
                  {Object.entries(PROPERTY_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">สถานะ</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PropertyStatus)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
                >
                  {Object.entries(PROPERTY_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">การแสดงผล</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as VisibilityType)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
                >
                  <option value="public">เผยแพร่สาธารณะ</option>
                  <option value="hidden">ซ่อนชั่วคราว</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">ราคาขาย (บาท) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={PROPERTY_LIMITS.priceMax}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  พื้นที่ใช้สอย (ตร.ม.) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={PROPERTY_LIMITS.areaMax}
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  ที่ดิน (ตร.ว.)
                </label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.areaMax}
                  value={landSqw}
                  onChange={(e) => setLandSqw(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">ห้องนอน</label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.roomMax}
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">ห้องน้ำ</label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.roomMax}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">ที่จอดรถ</label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.roomMax}
                  value={parkingSpaces}
                  onChange={(e) => setParkingSpaces(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">จังหวัด *</label>
                <input
                  type="text"
                  required
                  minLength={PROPERTY_LIMITS.provinceMin}
                  maxLength={PROPERTY_LIMITS.provinceMax}
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">เขต / อำเภอ *</label>
                <input
                  type="text"
                  required
                  minLength={PROPERTY_LIMITS.districtMin}
                  maxLength={PROPERTY_LIMITS.districtMax}
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  ทำเลโดยสังเขป / ถนน *
                </label>
                <input
                  type="text"
                  required
                  minLength={PROPERTY_LIMITS.addressSummaryMin}
                  maxLength={PROPERTY_LIMITS.addressSummaryMax}
                  placeholder="เช่น ซอยสุขุมวิท 55 ใกล้ BTS ทองหล่อ"
                  value={addressSummary}
                  onChange={(e) => setAddressSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
                />
              </div>
            </div>

            <PropertyLocationPicker
              addressSummary={addressSummary}
              district={district}
              province={province}
              latitude={latitude}
              longitude={longitude}
              onChange={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
              }}
            />

            {/* Multi-Image Upload & Thumbnail Grid */}
            <div className="space-y-3 bg-[#FAFAF8] border border-stone-200 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-900">
                    แกลเลอรีรูปภาพโครงการ *
                  </label>
                  <p className="text-[11px] text-zinc-500">
                    อัปโหลดได้หลายไฟล์ หรือเลือกจากคลังภาพ (สูงสุด {PROPERTY_LIMITS.imageUrlsMaxCount} รูป · รูปแรกเป็นภาพปก)
                  </p>
                </div>
                <span className="text-xs font-medium text-zinc-600 tabular-nums shrink-0">
                  {imageUrls.length}/{PROPERTY_LIMITS.imageUrlsMaxCount} รูป
                </span>
              </div>

              {/* Thumbnail Grid */}
              {imageUrls.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {imageUrls.map((url, idx) => (
                    <div
                      key={`${idx}-${url.slice(0, 32)}`}
                      className={`group relative aspect-[4/3] rounded-lg overflow-hidden bg-stone-200 border ${
                        idx === 0 ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20' : 'border-stone-200'
                      }`}
                    >
                      <img
                        src={url}
                        alt={`รูปที่ ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2 flex items-center justify-between gap-1">
                        {idx === 0 ? (
                          <span className="text-[11px] font-medium text-white">ภาพปก</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetCover(idx)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-white/90 hover:text-white cursor-pointer"
                          >
                            <Star className="w-3 h-3" />
                            <span>ตั้งเป็นภาพปก</span>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`ลบรูปที่ ${idx + 1}`}
                        onClick={() => handleRemoveImage(idx)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-700 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* File Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFilesSelected(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#1B4332] bg-[#1B4332]/5'
                    : 'border-stone-300 bg-white hover:border-[#1B4332]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleFilesSelected(e.target.files)}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-1.5">
                  <Upload className="w-5 h-5 text-[#1B4332]" />
                  <p className="text-xs font-medium text-zinc-800">
                    {processingImages
                      ? 'กำลังประมวลผลและย่อขนาดรูปภาพ...'
                      : 'คลิกเพื่อเลือกหลายไฟล์รูปภาพ หรือลากไฟล์มาวางที่นี่'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    รองรับ JPG, PNG, WebP (ระบบจะบีบอัดขนาดอัตโนมัติเพื่อเก็บใน Firebase)
                  </p>
                </div>
              </div>

              {/* Architectural Preset Picker */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-zinc-600">
                  หรือคลิกเพิ่ม/นำออกจากคลังภาพสถาปัตยกรรม:
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PRESET_ARCHITECTURAL_IMAGES.map((preset) => {
                    const selected = imageUrls.includes(preset.url);
                    return (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => handleAddPreset(preset.url)}
                        className={`relative aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                          selected
                            ? 'border-[#1B4332] ring-2 ring-[#1B4332]/20'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                        title={preset.label}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {!selected && (
                          <span className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center">
                            <ImagePlus className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Add Custom Image URL */}
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomUrl();
                    }
                  }}
                  placeholder="หรือวางลิงก์ URL รูปภาพเพิ่มเติม (https://...)"
                  className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-stone-200 rounded-lg focus:outline-none focus:border-[#1B4332]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomUrl}
                  disabled={!customUrlInput.trim() || imageUrls.length >= PROPERTY_LIMITS.imageUrlsMaxCount}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white border border-stone-200 rounded-lg text-zinc-800 hover:border-stone-300 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรูป</span>
                </button>
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs font-medium text-zinc-700">
                  รายละเอียดโครงการ *
                </label>
                <span className="text-[11px] text-zinc-400 tabular-nums">
                  {description.length}/{PROPERTY_LIMITS.descriptionMax}
                </span>
              </div>
              <textarea
                rows={4}
                required
                minLength={PROPERTY_LIMITS.descriptionMin}
                maxLength={PROPERTY_LIMITS.descriptionMax}
                placeholder="บรรยายจุดเด่นด้านสถาปัตยกรรม วัสดุ สิ่งอำนวยความสะดวก และศักยภาพของทำเล..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                จุดเด่นเพิ่มเติม (บรรทัดละ 1 ข้อ สูงสุด 8 ข้อ)
              </label>
              <textarea
                rows={3}
                placeholder={'สระว่ายน้ำระบบเกลือส่วนตัว\nใกล้รถไฟฟ้า BTS 400 เมตร\nระบบรักษาความปลอดภัย 24 ชั่วโมง'}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg"
              />
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="pt-2 border-t border-stone-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-zinc-600 hover:text-zinc-900 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={submitting || processingImages}
                className="px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting
                  ? 'กำลังบันทึก...'
                  : editingProperty
                  ? 'บันทึกการแก้ไข'
                  : 'เผยแพร่ประกาศลง Firebase'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
