import { useEffect, useRef, useState } from 'react';
import { Eye, FileText, ImagePlus, Lock, Plus, ShieldCheck, Star, Upload, X } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { PRESET_ARCHITECTURAL_IMAGES } from '../data/starterProperties';
import type { PropertyFormInput } from '../hooks/useModPropertyData';
import {
  combineLandSqw,
  getPropertyDeedGallery,
  getPropertyGallery,
  PROPERTY_LIMITS,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  splitLandSqw,
  type PropertyAdminSecret,
  type PropertyListing,
  type PropertyStatus,
  type PropertyType,
  type VisibilityType,
} from '../types/property';
import { PropertyLocationPicker } from './PropertyLocationPicker';

interface PropertyFormModalProps {
  isOpen: boolean;
  editingProperty: PropertyListing | null;
  nextProductCode: string;
  loadPrivateDeedImages?: (propertyId: string) => Promise<string[]>;
  loadAdminProjectSecret?: (propertyId: string) => Promise<PropertyAdminSecret | null>;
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

  let output = renderAttempt(780, 0.66);
  if (output.length > 52000) {
    output = renderAttempt(660, 0.56);
  }
  if (output.length > 52000) {
    output = renderAttempt(560, 0.48);
  }
  if (output.length > 65000) {
    throw new Error(`ไฟล์ "${file.name}" มีขนาดใหญ่เกินไปหลังการบีบอัด`);
  }
  return output;
}

export function PropertyFormModal({
  isOpen,
  editingProperty,
  nextProductCode,
  loadPrivateDeedImages,
  loadAdminProjectSecret,
  onClose,
  onSave,
}: PropertyFormModalProps) {
  const { user, userPublic, isAdmin, canManageListings, signInWithGoogle } = useFirebase();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const deedFileInputRef = useRef<HTMLInputElement>(null);
  const adminFileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('house');
  const [status, setStatus] = useState<PropertyStatus>('available');
  const [visibility, setVisibility] = useState<VisibilityType>('public');
  const [price, setPrice] = useState('18500000');
  const [areaSqm, setAreaSqm] = useState('320');
  const [landRai, setLandRai] = useState('0');
  const [landNgan, setLandNgan] = useState('0');
  const [landWah, setLandWah] = useState('85');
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
  const [deedImageUrls, setDeedImageUrls] = useState<string[]>([]);
  const [deedPublic, setDeedPublic] = useState(false);
  const [deedCustomUrlInput, setDeedCustomUrlInput] = useState('');
  const [processingDeedImages, setProcessingDeedImages] = useState(false);
  const [isDraggingDeed, setIsDraggingDeed] = useState(false);
  const [description, setDescription] = useState('');
  const [ownerContactName, setOwnerContactName] = useState('');
  const [ownerContactPhone, setOwnerContactPhone] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [adminImageUrls, setAdminImageUrls] = useState<string[]>([]);
  const [adminCustomUrlInput, setAdminCustomUrlInput] = useState('');
  const [processingAdminImages, setProcessingAdminImages] = useState(false);
  const [isDraggingAdmin, setIsDraggingAdmin] = useState(false);
  const [highlightsText, setHighlightsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setError(null);
    setCustomUrlInput('');
    setDeedCustomUrlInput('');
    setAdminCustomUrlInput('');
    if (editingProperty) {
      setTitle(editingProperty.title);
      setSellerName(editingProperty.sellerName);
      setPropertyType(editingProperty.propertyType);
      setStatus(editingProperty.status);
      setVisibility(editingProperty.visibility);
      setPrice(String(editingProperty.price));
      setAreaSqm(String(editingProperty.areaSqm));
      const landParts = splitLandSqw(editingProperty.landSqw);
      setLandRai(String(landParts.rai));
      setLandNgan(String(landParts.ngan));
      setLandWah(String(landParts.wah));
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
      const publicDeeds = getPropertyDeedGallery(editingProperty);
      setDeedImageUrls(publicDeeds);
      setDeedPublic(
        typeof editingProperty.deedPublic === 'boolean'
          ? editingProperty.deedPublic
          : publicDeeds.length > 0
      );
      setDescription(editingProperty.description);
      setOwnerContactName('');
      setOwnerContactPhone('');
      setAdminNotes('');
      setAdminImageUrls([]);
      setHighlightsText(editingProperty.highlights.join('\n'));

      if (loadPrivateDeedImages && canManageListings) {
        void loadPrivateDeedImages(editingProperty.id).then((privateDeeds) => {
          if (!cancelled && privateDeeds.length > 0) {
            setDeedImageUrls(privateDeeds);
          }
        });
      }

      if (isAdmin && loadAdminProjectSecret) {
        void loadAdminProjectSecret(editingProperty.id).then((secret) => {
          if (!cancelled && secret) {
            setOwnerContactName(secret.ownerContactName || '');
            setOwnerContactPhone(secret.ownerContactPhone || '');
            setAdminNotes(secret.adminNotes || '');
            setAdminImageUrls(secret.adminImageUrls || []);
          }
        });
      }
    } else {
      setTitle('');
      setSellerName(userPublic?.displayName || user?.displayName || '');
      setPropertyType('house');
      setStatus('available');
      setVisibility('public');
      setPrice('18500000');
      setAreaSqm('320');
      setLandRai('0');
      setLandNgan('0');
      setLandWah('85');
      setBedrooms('4');
      setBathrooms('4');
      setParkingSpaces('2');
      setProvince('กรุงเทพมหานคร');
      setDistrict('วัฒนา');
      setAddressSummary('');
      setLatitude(null);
      setLongitude(null);
      setImageUrls([PRESET_ARCHITECTURAL_IMAGES[2].url]);
      setDeedImageUrls([]);
      setDeedPublic(false);
      setDescription('');
      setOwnerContactName('');
      setOwnerContactPhone('');
      setAdminNotes('');
      setAdminImageUrls([]);
      setHighlightsText('');
    }
    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    editingProperty,
    user,
    userPublic,
    isAdmin,
    canManageListings,
    loadPrivateDeedImages,
    loadAdminProjectSecret,
  ]);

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

  async function handleDeedFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);

    const remainingSlots = PROPERTY_LIMITS.deedImageUrlsMaxCount - deedImageUrls.length;
    if (remainingSlots <= 0) {
      setError(`อัปโหลดรูปภาพโฉนดที่ดินได้สูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูปต่อประกาศ`);
      return;
    }

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    const invalidFile = selectedFiles.find((f) => !f.type.startsWith('image/'));
    if (invalidFile) {
      setError(`ไฟล์ "${invalidFile.name}" ไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP`);
      return;
    }

    setProcessingDeedImages(true);
    try {
      const compressed = await Promise.all(selectedFiles.map((file) => compressImageFile(file)));
      setDeedImageUrls((prev) =>
        [...prev, ...compressed].slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount)
      );
      if (files.length > remainingSlots) {
        setError(
          `เพิ่มรูปโฉนดที่ดินแล้ว ${remainingSlots} รูป (จำกัดสูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูปต่อประกาศ)`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปภาพโฉนดที่ดินได้');
    } finally {
      setProcessingDeedImages(false);
      if (deedFileInputRef.current) {
        deedFileInputRef.current.value = '';
      }
    }
  }

  function handleAddDeedCustomUrl() {
    const trimmed = deedCustomUrlInput.trim();
    if (!trimmed) return;
    setError(null);
    if (deedImageUrls.length >= PROPERTY_LIMITS.deedImageUrlsMaxCount) {
      setError(`เพิ่มรูปภาพโฉนดที่ดินได้สูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูป`);
      return;
    }
    if (deedImageUrls.includes(trimmed)) {
      setDeedCustomUrlInput('');
      return;
    }
    setDeedImageUrls((prev) => [...prev, trimmed]);
    setDeedCustomUrlInput('');
  }

  function handleRemoveDeedImage(index: number) {
    setDeedImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleAdminFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);

    const remainingSlots = PROPERTY_LIMITS.adminImageUrlsMaxCount - adminImageUrls.length;
    if (remainingSlots <= 0) {
      setError(`อัปโหลดรูปภาพลับเฉพาะ Admin ได้สูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูปต่อประกาศ`);
      return;
    }

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    const invalidFile = selectedFiles.find((f) => !f.type.startsWith('image/'));
    if (invalidFile) {
      setError(`ไฟล์ "${invalidFile.name}" ไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP`);
      return;
    }

    setProcessingAdminImages(true);
    try {
      const compressed = await Promise.all(selectedFiles.map((file) => compressImageFile(file)));
      setAdminImageUrls((prev) =>
        [...prev, ...compressed].slice(0, PROPERTY_LIMITS.adminImageUrlsMaxCount)
      );
      if (files.length > remainingSlots) {
        setError(
          `เพิ่มรูปเอกสารลับเฉพาะ Admin แล้ว ${remainingSlots} รูป (จำกัดสูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป)`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถประมวลผลรูปภาพลับเฉพาะ Admin ได้');
    } finally {
      setProcessingAdminImages(false);
      if (adminFileInputRef.current) {
        adminFileInputRef.current.value = '';
      }
    }
  }

  function handleAddAdminCustomUrl() {
    const trimmed = adminCustomUrlInput.trim();
    if (!trimmed) return;
    setError(null);
    if (adminImageUrls.length >= PROPERTY_LIMITS.adminImageUrlsMaxCount) {
      setError(`เพิ่มรูปเอกสารลับเฉพาะ Admin ได้สูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป`);
      return;
    }
    if (adminImageUrls.includes(trimmed)) {
      setAdminCustomUrlInput('');
      return;
    }
    setAdminImageUrls((prev) => [...prev, trimmed]);
    setAdminCustomUrlInput('');
  }

  function handleRemoveAdminImage(index: number) {
    setAdminImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numPrice = Number(price);
    const numArea = Number(areaSqm);
    const numLand = combineLandSqw(
      Number(landRai) || 0,
      Number(landNgan) || 0,
      Number(landWah) || 0
    );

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
    if (!Number.isFinite(numLand) || numLand > PROPERTY_LIMITS.areaMax) {
      setError(`ขนาดที่ดินรวมต้องไม่เกิน ${PROPERTY_LIMITS.areaMax.toLocaleString('th-TH')} ตารางวา`);
      return;
    }
    if (imageUrls.length === 0) {
      setError('กรุณาอัปโหลดหรือเลือกรูปภาพอย่างน้อย 1 รูป');
      return;
    }

    const totalImageBytes =
      imageUrls.reduce((sum, u) => sum + u.length, 0) +
      deedImageUrls.reduce((sum, u) => sum + u.length, 0);
    if (totalImageBytes > 860000) {
      setError('ขนาดรวมของรูปภาพทั้งหมด (รวมรูปโฉนดที่ดิน) เกินขีดจำกัดฐานข้อมูล กรุณาลดจำนวนหรือใช้ลิงก์ URL รูปภาพ');
      return;
    }

    if (isAdmin) {
      if (ownerContactName.trim().length < PROPERTY_LIMITS.ownerContactNameMin) {
        setError('กรุณาระบุชื่อเจ้าของ หรือ ผู้แนะนำ (ช่องข้อมูลสำหรับ Admin)');
        return;
      }
      if (ownerContactPhone.trim().length < PROPERTY_LIMITS.ownerContactPhoneMin) {
        setError('กรุณาระบุเบอร์โทรเจ้าของ หรือ ผู้แนะนำ ให้ถูกต้อง (อย่างน้อย 8 หลัก)');
        return;
      }
      const totalAdminBytes = adminImageUrls.reduce((sum, u) => sum + u.length, 0);
      if (totalAdminBytes > 650000) {
        setError('ขนาดรวมของรูปภาพลับเฉพาะ Admin เกินขีดจำกัดฐานข้อมูล กรุณาลดจำนวนรูปหรือใช้ลิงก์ URL');
        return;
      }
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
          deedImageUrls,
          deedPublic,
          ...(isAdmin
            ? {
                ownerContactName: ownerContactName.trim(),
                ownerContactPhone: ownerContactPhone.trim(),
                adminNotes: adminNotes.trim(),
                adminImageUrls,
              }
            : {}),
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
      className="fixed inset-0 z-50 bg-[#0B272B]/32 backdrop-blur-[6px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-gradient-to-br from-[#ECFBFA]/80 via-[#D8F3F3]/66 to-[#E5F8F6]/74 backdrop-blur-2xl backdrop-saturate-200 border border-white/75 rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(13,148,136,0.14),0_32px_80px_-24px_rgba(11,58,66,0.34)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-gradient-to-b from-[#EEFBF9]/84 to-[#D9F3F2]/68 backdrop-blur-2xl backdrop-saturate-200 border-b border-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.94),0_6px_20px_-14px_rgba(13,74,82,0.18)] px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900">
            {editingProperty ? 'แก้ไขประกาศอสังหาริมทรัพย์' : 'ลงประกาศขายอสังหาริมทรัพย์ใหม่'}
          </h2>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="p-2 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-white/60 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!user ? (
          <div className="p-8 text-center space-y-4">
            <h3 className="text-lg font-semibold text-zinc-900">
              กรุณาเข้าสู่ระบบด้วยบัญชี Admin หรือ Agent
            </h3>
            <p className="text-sm text-zinc-700 max-w-md mx-auto">
              การสร้างและแก้ไขประกาศโครงการสงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) และนายหน้า (Agent) ที่ได้รับอนุญาตเท่านั้น
            </p>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-xl hover:bg-[#143326] shadow-sm transition-colors cursor-pointer"
            >
              เข้าสู่ระบบด้วย Gmail
            </button>
          </div>
        ) : !canManageListings ? (
          <div className="p-8 text-center space-y-4">
            <h3 className="text-lg font-semibold text-zinc-900">
              ไม่มีสิทธิ์แก้ไขข้อมูลโครงการ
            </h3>
            <p className="text-sm text-zinc-700 max-w-md mx-auto">
              บัญชีของคุณอยู่ในระดับลูกค้า (Customer) คุณสามารถเข้าชมรายละเอียดโครงการ ดูแผนที่ และส่งคำถามหรือนัดชมโครงการได้ที่หน้าโครงการ หากต้องการสิทธิ์ Agent กรุณาติดต่อผู้ดูแลระบบ
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 ios-glass-subtle text-zinc-900 text-sm font-medium rounded-xl hover:bg-white/80 transition-colors cursor-pointer"
            >
              กลับไปหน้าโครงการ
            </button>
          </div>
        ) : editingProperty && !isAdmin && editingProperty.ownerId !== user.uid ? (
          <div className="p-8 text-center space-y-4">
            <h3 className="text-lg font-semibold text-zinc-900">
              ไม่สามารถแก้ไขประกาศของผู้อื่นได้
            </h3>
            <p className="text-sm text-zinc-700 max-w-md mx-auto">
              นายหน้า (Agent) สามารถแก้ไขและจัดการได้เฉพาะประกาศโครงการของตนเองเท่านั้น
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 ios-glass-subtle text-zinc-900 text-sm font-medium rounded-xl hover:bg-white/80 transition-colors cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="p-6 space-y-5 bg-gradient-to-b from-white/10 via-teal-50/14 to-cyan-50/18"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">การแสดงผล</label>
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-white/58 backdrop-blur-md border border-white/80 rounded-xl">
                  <span className="text-xs font-medium text-zinc-800 truncate">
                    {visibility === 'public' ? 'เปิด' : 'ปิด'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={visibility === 'public'}
                    aria-label="เปิดหรือปิดการแสดงผลประกาศ"
                    onClick={() =>
                      setVisibility((prev) => (prev === 'public' ? 'hidden' : 'public'))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      visibility === 'public' ? 'bg-[#1B4332]' : 'bg-stone-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        visibility === 'public' ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">ID สินค้า</label>
                <div
                  title="ID สินค้ารันอัตโนมัติแบบถาวร (เช่น Po-01, Po-02) ไม่สามารถนำรหัสเดิมที่ขายหรือลบไปแล้วกลับมาใช้ซ้ำได้"
                  className="flex items-center justify-between gap-1.5 px-3 py-2 bg-[#DEF4F2]/75 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 select-all"
                >
                  <span className="text-sm font-mono font-semibold tabular-nums tracking-tight truncate">
                    {editingProperty?.productCode || nextProductCode}
                  </span>
                  <Lock className="w-3.5 h-3.5 text-teal-800/60 shrink-0" />
                </div>
                <p className="mt-1 text-[10px] text-zinc-600 whitespace-nowrap">
                  {editingProperty?.productCode ? 'รหัสถาวร · ไม่ซ้ำ' : 'รันอัตโนมัติ · ไม่ใช้ซ้ำ'}
                </p>
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-zinc-800 mb-1">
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
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  ชื่อผู้ขาย / เอเจนซี *
                </label>
                <input
                  type="text"
                  required
                  maxLength={PROPERTY_LIMITS.sellerNameMax}
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">ประเภท</label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                >
                  {Object.entries(PROPERTY_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">สถานะ</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PropertyStatus)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                >
                  {Object.entries(PROPERTY_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">ราคาขาย (บาท) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={PROPERTY_LIMITS.priceMax}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-4">
              <div className="col-span-3 sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  พื้นที่ใช้สอย (ตร.ม.) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={PROPERTY_LIMITS.areaMax}
                  value={areaSqm}
                  onChange={(e) => setAreaSqm(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
              <div className="col-span-3 sm:col-span-4">
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  ที่ดิน (ไร่ / งาน / ตารางวา)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label="จำนวนไร่"
                      placeholder="1"
                      value={landRai}
                      onChange={(e) => setLandRai(e.target.value)}
                      className="w-full pl-3 pr-10 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-600">
                      ไร่
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label="จำนวนงาน"
                      placeholder="1"
                      value={landNgan}
                      onChange={(e) => setLandNgan(e.target.value)}
                      className="w-full pl-3 pr-11 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-600">
                      งาน
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      aria-label="จำนวนตารางวา"
                      placeholder="10"
                      value={landWah}
                      onChange={(e) => setLandWah(e.target.value)}
                      className="w-full pl-3 pr-12 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-600">
                      ตร.ว.
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-zinc-600 tabular-nums">
                  ตัวอย่าง: 1 ไร่ 1 งาน 10 ตร.ว. · รวม{' '}
                  {combineLandSqw(
                    Number(landRai) || 0,
                    Number(landNgan) || 0,
                    Number(landWah) || 0
                  ).toLocaleString('th-TH')}{' '}
                  ตร.ว.
                </p>
              </div>
              <div className="col-span-1 sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">ห้องนอน</label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.roomMax}
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
              <div className="col-span-1 sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">ห้องน้ำ</label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.roomMax}
                  value={bathrooms}
                  onChange={(e) => setBathrooms(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
              <div className="col-span-1 sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">ที่จอดรถ</label>
                <input
                  type="number"
                  min={0}
                  max={PROPERTY_LIMITS.roomMax}
                  value={parkingSpaces}
                  onChange={(e) => setParkingSpaces(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">จังหวัด *</label>
                <input
                  type="text"
                  required
                  minLength={PROPERTY_LIMITS.provinceMin}
                  maxLength={PROPERTY_LIMITS.provinceMax}
                  value={province}
                  onChange={(e) => setProvince(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">เขต / อำเภอ *</label>
                <input
                  type="text"
                  required
                  minLength={PROPERTY_LIMITS.districtMin}
                  maxLength={PROPERTY_LIMITS.districtMax}
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  บ้านเลขที่ / ถนน (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  maxLength={PROPERTY_LIMITS.addressSummaryMax}
                  placeholder="เช่น 99/12 ถนนสุขุมวิท 55 (เว้นว่างได้)"
                  value={addressSummary}
                  onChange={(e) => setAddressSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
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
            <div className="space-y-3 ios-glass-subtle rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-900">
                    แกลเลอรีรูปภาพโครงการ *
                  </label>
                  <p className="text-[11px] text-zinc-600">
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
                className={`border border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#1B4332] bg-[#1B4332]/10'
                    : 'border-teal-800/25 bg-white/52 backdrop-blur-md hover:border-[#1B4332] hover:bg-white/75'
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
                  className="flex-1 px-3 py-2 text-xs font-mono bg-white/62 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70"
                />
                <button
                  type="button"
                  onClick={handleAddCustomUrl}
                  disabled={!customUrlInput.trim() || imageUrls.length >= PROPERTY_LIMITS.imageUrlsMaxCount}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white/70 hover:bg-white border border-white/80 rounded-xl text-zinc-800 shadow-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรูป</span>
                </button>
              </div>
            </div>

            {/* Land Title Deed Multi-Image Upload (Max 6) */}
            <div className="space-y-3 ios-glass-subtle rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <FileText className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                  <div>
                    <label className="block text-xs font-semibold text-zinc-900">
                      รูปภาพโฉนดที่ดิน / เอกสารสิทธิ์ที่ดิน (ไม่บังคับ)
                    </label>
                    <p className="text-[11px] text-zinc-600">
                      อัปโหลดรูปภาพโฉนดที่ดิน น.ส.4 จ. หรือผังแปลงที่ดินได้สูงสุด {PROPERTY_LIMITS.deedImageUrlsMaxCount} รูป
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-zinc-700 tabular-nums shrink-0">
                  {deedImageUrls.length}/{PROPERTY_LIMITS.deedImageUrlsMaxCount} รูป
                </span>
              </div>

              {/* Public / Private Deed Permission Toggle Switch */}
              <div className="flex items-center justify-between gap-4 bg-white/52 backdrop-blur-md border border-white/75 rounded-xl px-3.5 py-2.5">
                <div className="flex items-start gap-2.5">
                  {deedPublic ? (
                    <Eye className="w-4 h-4 text-[#1B4332] shrink-0 mt-0.5" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#8C6D46] shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="text-xs font-semibold text-zinc-900">
                      อนุญาตให้คนทั่วไปดูรูปภาพโฉนดที่ดิน
                    </p>
                    <p className="text-[11px] text-zinc-600">
                      {deedPublic
                        ? 'เปิดอยู่ — ผู้เข้าชมทั่วไปสามารถเปิดดูรูปโฉนดที่ดินของประกาศนี้ได้'
                        : 'ปิดอยู่ — ซ่อนจากคนทั่วไป (เห็นได้เฉพาะผู้ดูแลระบบและเจ้าของประกาศ)'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={deedPublic}
                  aria-label="อนุญาตให้คนทั่วไปดูรูปภาพโฉนดที่ดิน"
                  onClick={() => setDeedPublic((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    deedPublic ? 'bg-[#1B4332]' : 'bg-stone-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      deedPublic ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {deedImageUrls.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {deedImageUrls.map((url, idx) => (
                    <div
                      key={`deed-${idx}-${url.slice(0, 32)}`}
                      className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-stone-200 border border-stone-200"
                    >
                      <img
                        src={url}
                        alt={`โฉนดที่ดินที่ ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2">
                        <span className="text-[11px] font-medium text-white">
                          โฉนดที่ {idx + 1}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label={`ลบรูปโฉนดที่ดินที่ ${idx + 1}`}
                        onClick={() => handleRemoveDeedImage(idx)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-700 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingDeed(true);
                }}
                onDragLeave={() => setIsDraggingDeed(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingDeed(false);
                  void handleDeedFilesSelected(e.dataTransfer.files);
                }}
                onClick={() => deedFileInputRef.current?.click()}
                className={`border border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
                  isDraggingDeed
                    ? 'border-[#1B4332] bg-[#1B4332]/10'
                    : 'border-teal-800/25 bg-white/52 backdrop-blur-md hover:border-[#1B4332] hover:bg-white/75'
                }`}
              >
                <input
                  ref={deedFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handleDeedFilesSelected(e.target.files)}
                  className="hidden"
                />
                <div className="flex flex-col items-center gap-1.5">
                  <Upload className="w-5 h-5 text-[#1B4332]" />
                  <p className="text-xs font-medium text-zinc-800">
                    {processingDeedImages
                      ? 'กำลังประมวลผลรูปภาพโฉนดที่ดิน...'
                      : `คลิกเพื่ออัปโหลดรูปภาพโฉนดที่ดิน หรือลากไฟล์มาวางที่นี่ (สูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูป)`}
                  </p>
                  <p className="text-[11px] text-zinc-600">
                    รองรับ JPG, PNG, WebP (จำกัดไม่เกิน {PROPERTY_LIMITS.deedImageUrlsMaxCount} รูปต่อประกาศ)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={deedCustomUrlInput}
                  onChange={(e) => setDeedCustomUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDeedCustomUrl();
                    }
                  }}
                  placeholder="หรือวางลิงก์ URL รูปภาพโฉนดที่ดินเพิ่มเติม (https://...)"
                  className="flex-1 px-3 py-2 text-xs font-mono bg-white/62 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70"
                />
                <button
                  type="button"
                  onClick={handleAddDeedCustomUrl}
                  disabled={
                    !deedCustomUrlInput.trim() ||
                    deedImageUrls.length >= PROPERTY_LIMITS.deedImageUrlsMaxCount
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium bg-white/70 hover:bg-white border border-white/80 rounded-xl text-zinc-800 shadow-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มรูปโฉนด</span>
                </button>
              </div>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label className="text-xs font-medium text-zinc-800">
                  รายละเอียดโครงการ *
                </label>
                <span className="text-[11px] text-zinc-600 tabular-nums">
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
                className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-800 mb-1">
                จุดเด่นเพิ่มเติม (บรรทัดละ 1 ข้อ สูงสุด 8 ข้อ)
              </label>
              <textarea
                rows={3}
                placeholder={'สระว่ายน้ำระบบเกลือส่วนตัว\nใกล้รถไฟฟ้า BTS 400 เมตร\nระบบรักษาความปลอดภัย 24 ชั่วโมง'}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
              />
            </div>

            {isAdmin && (
              <div className="space-y-3 bg-amber-50/58 backdrop-blur-xl border border-amber-200/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#8C6D46] shrink-0 mt-0.5" />
                    <div>
                      <label className="block text-xs font-semibold text-zinc-900">
                        รายละเอียดโครงการสำหรับ Admin* (ข้อมูลพิเศษ — เฉพาะ Admin สูงสุด 2 คน)
                      </label>
                      <p className="text-[11px] text-zinc-600">
                        ข้อมูลลับเฉพาะผู้ดูแลระบบ (Admin) เท่านั้น (คนทั่วไปและนายหน้าจะมองไม่เห็น) เหมาะสำหรับชื่อ-เบอร์เจ้าของ เลขที่โฉนด หรือเงื่อนไขพิเศษ
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                    {adminNotes.length}/{PROPERTY_LIMITS.adminNotesMax}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-800 mb-1">
                      ชื่อเจ้าของ หรือ ผู้แนะนำ *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={PROPERTY_LIMITS.ownerContactNameMin}
                      maxLength={PROPERTY_LIMITS.ownerContactNameMax}
                      placeholder="เช่น คุณสมชาย ใจดี (เจ้าของ) หรือ คุณวิภา (ผู้แนะนำ)"
                      value={ownerContactName}
                      onChange={(e) => setOwnerContactName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white/70 backdrop-blur-md border border-amber-200/85 rounded-xl focus:outline-none focus:bg-white/90 focus:border-[#8C6D46]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-800 mb-1">
                      เบอร์โทรเจ้าของ หรือ ผู้แนะนำ *
                    </label>
                    <input
                      type="tel"
                      required
                      minLength={PROPERTY_LIMITS.ownerContactPhoneMin}
                      maxLength={PROPERTY_LIMITS.ownerContactPhoneMax}
                      placeholder="เช่น 081-234-5678"
                      value={ownerContactPhone}
                      onChange={(e) => setOwnerContactPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white/70 backdrop-blur-md border border-amber-200/85 rounded-xl tabular-nums focus:outline-none focus:bg-white/90 focus:border-[#8C6D46]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-800 mb-1">
                    หมายเหตุ / รายละเอียดพิเศษเพิ่มเติม (ไม่บังคับ)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={PROPERTY_LIMITS.adminNotesMax}
                    placeholder="ระบุข้อมูลพิเศษสำหรับ Admin เช่น เลขที่โฉนดที่ดิน ราคาสุทธิ หรือเงื่อนไขลับ (เว้นว่างได้หากไม่มี)..."
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white/70 backdrop-blur-md border border-amber-200/85 rounded-xl focus:outline-none focus:bg-white/90 focus:border-[#8C6D46]"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-medium text-zinc-700">
                      รูปภาพโฉนด / เอกสารลับเฉพาะ Admin (ไม่บังคับ)
                    </p>
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {adminImageUrls.length}/{PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป
                    </span>
                  </div>

                  {adminImageUrls.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {adminImageUrls.map((url, idx) => (
                        <div
                          key={`admin-img-${idx}-${url.slice(0, 24)}`}
                          className="group relative aspect-[4/3] rounded-lg overflow-hidden bg-stone-200 border border-amber-200"
                        >
                          <img
                            src={url}
                            alt={`เอกสารลับ Admin ที่ ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2">
                            <span className="text-[11px] font-medium text-white">
                              Admin เท่านั้น #{idx + 1}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`ลบรูปเอกสารลับ Admin ที่ ${idx + 1}`}
                            onClick={() => handleRemoveAdminImage(idx)}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-red-700 transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingAdmin(true);
                    }}
                    onDragLeave={() => setIsDraggingAdmin(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingAdmin(false);
                      void handleAdminFilesSelected(e.dataTransfer.files);
                    }}
                    onClick={() => adminFileInputRef.current?.click()}
                    className={`border border-dashed rounded-xl p-3 text-center cursor-pointer transition-colors ${
                      isDraggingAdmin
                        ? 'border-[#8C6D46] bg-amber-50/80'
                        : 'border-amber-300/80 bg-white/60 backdrop-blur-md hover:border-[#8C6D46] hover:bg-white/80'
                    }`}
                  >
                    <input
                      ref={adminFileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => void handleAdminFilesSelected(e.target.files)}
                      className="hidden"
                    />
                    <div className="flex items-center justify-center gap-2 text-xs text-zinc-700">
                      <Upload className="w-4 h-4 text-[#8C6D46]" />
                      <span>
                        {processingAdminImages
                          ? 'กำลังประมวลผลรูปภาพลับ...'
                          : `อัปโหลดรูปโฉนด / เอกสารลับเฉพาะ Admin (สูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป)`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={adminCustomUrlInput}
                      onChange={(e) => setAdminCustomUrlInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddAdminCustomUrl();
                        }
                      }}
                      placeholder="หรือวาง URL เอกสารลับเฉพาะ Admin (https://...)"
                      className="flex-1 px-3 py-1.5 text-xs font-mono bg-white/70 backdrop-blur-md border border-amber-200/85 rounded-xl focus:outline-none focus:bg-white/90 focus:border-[#8C6D46]"
                    />
                    <button
                      type="button"
                      onClick={handleAddAdminCustomUrl}
                      disabled={
                        !adminCustomUrlInput.trim() ||
                        adminImageUrls.length >= PROPERTY_LIMITS.adminImageUrlsMaxCount
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white/75 hover:bg-white border border-amber-200/85 rounded-xl text-zinc-800 hover:border-amber-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>เพิ่มรูป</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <p className="text-xs text-red-700 bg-red-50/80 backdrop-blur-md border border-red-200/80 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="pt-3 border-t border-white/65 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-zinc-700 hover:text-zinc-900 rounded-xl hover:bg-white/55 transition-colors cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={submitting || processingImages || processingDeedImages || processingAdminImages}
                className="px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-xl hover:bg-[#143326] shadow-sm transition-colors cursor-pointer disabled:opacity-50"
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
