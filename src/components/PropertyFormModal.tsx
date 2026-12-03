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

const IMAGE_EXTENSION_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

function isLikelyImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) return true;
  return IMAGE_EXTENSION_REGEX.test(file.name);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('รูปแบบไฟล์รูปภาพไม่รองรับ (แนะนำใช้ไฟล์ JPG, PNG หรือ WebP)'));
    image.src = src;
  });
}

async function compressDataUrlToTarget(
  dataUrl: string,
  targetBytes: number,
  hardMaxBytes = PROPERTY_LIMITS.imageUrlMax - 10000
): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return dataUrl;
  if (dataUrl.length <= targetBytes) return dataUrl;

  const img = await loadImageElement(dataUrl);

  const renderAttempt = (maxDim: number, quality: number): string => {
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 1) * scale));
    const height = Math.max(1, Math.round((img.height || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  const steps: Array<[number, number]> = [
    [960, 0.74],
    [820, 0.66],
    [700, 0.58],
    [600, 0.5],
    [520, 0.44],
    [440, 0.38],
    [380, 0.34],
    [320, 0.3],
    [260, 0.26],
  ];

  let best = dataUrl;
  for (const [maxDim, quality] of steps) {
    const attempt = renderAttempt(maxDim, quality);
    if (attempt.length < best.length) {
      best = attempt;
    }
    if (attempt.length <= targetBytes) {
      return attempt;
    }
  }

  if (best.length <= hardMaxBytes) {
    return best;
  }

  throw new Error('ไฟล์มีขนาดใหญ่เกินไปหลังการบีบอัด');
}

async function compressImageFile(file: File, targetBytes = 42000): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`ไม่สามารถอ่านไฟล์ "${file.name}" ได้`));
    reader.readAsDataURL(file);
  });

  try {
    return await compressDataUrlToTarget(
      dataUrl,
      targetBytes,
      PROPERTY_LIMITS.imageUrlMax - 10000
    );
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `ไฟล์ "${file.name}": ${err.message}`
        : `ไม่สามารถประมวลผลไฟล์ "${file.name}" ได้`
    );
  }
}

async function fitImageListToBudget(
  urls: string[],
  maxTotalBytes: number,
  extraCopyFirst = false
): Promise<string[]> {
  const calcTotal = (list: string[]) => {
    const base = list.reduce((sum, u) => sum + u.length, 0);
    return extraCopyFirst && list.length > 0 ? base + list[0].length : base;
  };

  if (calcTotal(urls) <= maxTotalBytes) {
    return urls;
  }

  const dataUriIndices = urls
    .map((u, idx) => (u.startsWith('data:image/') ? idx : -1))
    .filter((idx) => idx >= 0);

  if (dataUriIndices.length === 0) {
    return urls;
  }

  const nonDataBytes = urls.reduce(
    (sum, u, idx) =>
      u.startsWith('data:image/')
        ? sum
        : sum + u.length * (extraCopyFirst && idx === 0 ? 2 : 1),
    0
  );
  const availableForData = Math.max(80000, maxTotalBytes - nonDataBytes);
  const weightedSlots =
    dataUriIndices.length + (extraCopyFirst && urls[0]?.startsWith('data:image/') ? 1 : 0);
  const perImageTarget = Math.max(
    14000,
    Math.floor(availableForData / Math.max(1, weightedSlots)) - 1200
  );

  const next = [...urls];
  await Promise.all(
    dataUriIndices.map(async (idx) => {
      if (next[idx].length > perImageTarget) {
        try {
          next[idx] = await compressDataUrlToTarget(
            next[idx],
            perImageTarget,
            PROPERTY_LIMITS.imageUrlMax - 10000
          );
        } catch {
          // Keep existing compressed image if further recompression fails
        }
      }
    })
  );

  return next;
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
  const initializedModalKeyRef = useRef<string | null>(null);

  const [title, setTitle] = useState('');
  const [sellerName, setSellerName] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>('house');
  const [status, setStatus] = useState<PropertyStatus>('available');
  const [visibility, setVisibility] = useState<VisibilityType>('public');
  const [enablePrice, setEnablePrice] = useState(true);
  const [price, setPrice] = useState('18500000');
  const [enablePricePerRai, setEnablePricePerRai] = useState(false);
  const [pricePerRai, setPricePerRai] = useState('');
  const [areaSqm, setAreaSqm] = useState('320');
  const [landRai, setLandRai] = useState('0');
  const [landNgan, setLandNgan] = useState('0');
  const [landWah, setLandWah] = useState('80');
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
  const [galleryNotice, setGalleryNotice] = useState<string | null>(null);
  const [deedImageUrls, setDeedImageUrls] = useState<string[]>([]);
  const [deedPublic, setDeedPublic] = useState(false);
  const [deedCustomUrlInput, setDeedCustomUrlInput] = useState('');
  const [processingDeedImages, setProcessingDeedImages] = useState(false);
  const [isDraggingDeed, setIsDraggingDeed] = useState(false);
  const [deedNotice, setDeedNotice] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [ownerContactName, setOwnerContactName] = useState('');
  const [ownerContactPhone, setOwnerContactPhone] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [adminImageUrls, setAdminImageUrls] = useState<string[]>([]);
  const [adminCustomUrlInput, setAdminCustomUrlInput] = useState('');
  const [processingAdminImages, setProcessingAdminImages] = useState(false);
  const [isDraggingAdmin, setIsDraggingAdmin] = useState(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [highlightsText, setHighlightsText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      initializedModalKeyRef.current = null;
      return;
    }
    const modalKey = editingProperty?.id ?? '__new__';
    if (initializedModalKeyRef.current === modalKey) {
      return;
    }
    initializedModalKeyRef.current = modalKey;

    let cancelled = false;
    setError(null);
    setGalleryNotice(null);
    setDeedNotice(null);
    setAdminNotice(null);
    setCustomUrlInput('');
    setDeedCustomUrlInput('');
    setAdminCustomUrlInput('');
    if (editingProperty) {
      setTitle(editingProperty.title);
      setSellerName(editingProperty.sellerName);
      setPropertyType(editingProperty.propertyType);
      setStatus(editingProperty.status);
      setVisibility(editingProperty.visibility);
      const hasTotalPrice =
        typeof editingProperty.price === 'number' && editingProperty.price > 0;
      setEnablePrice(hasTotalPrice);
      setPrice(hasTotalPrice ? String(editingProperty.price) : '');
      const hasPerRai =
        typeof editingProperty.pricePerRai === 'number' && editingProperty.pricePerRai > 0;
      setEnablePricePerRai(hasPerRai);
      setPricePerRai(hasPerRai ? String(editingProperty.pricePerRai) : '');
      setAreaSqm(editingProperty.areaSqm > 0 ? String(editingProperty.areaSqm) : '');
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
      setEnablePrice(true);
      setPrice('18500000');
      setEnablePricePerRai(false);
      setPricePerRai('');
      setAreaSqm('320');
      setLandRai('0');
      setLandNgan('0');
      setLandWah('80');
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
    setGalleryNotice(null);

    const fileList = Array.from(files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    const remainingSlots = PROPERTY_LIMITS.imageUrlsMaxCount - imageUrls.length;
    if (remainingSlots <= 0) {
      setGalleryNotice(
        `อัปโหลดครบสูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปแล้ว กรุณาลบรูปเดิมบางรูปก่อนเพิ่มรูปใหม่`
      );
      return;
    }

    const validFiles = fileList.filter((f) => isLikelyImageFile(f));
    const skippedInvalid = fileList.length - validFiles.length;
    if (validFiles.length === 0) {
      setGalleryNotice('ไฟล์ที่เลือกไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP');
      return;
    }

    const selectedFiles = validFiles.slice(0, remainingSlots);
    const targetPerImage = imageUrls.length + selectedFiles.length > 15 ? 30000 : 42000;

    setProcessingImages(true);
    try {
      const results = await Promise.allSettled(
        selectedFiles.map((file) => compressImageFile(file, targetPerImage))
      );
      const succeeded: string[] = [];
      const failedMessages: string[] = [];

      for (const res of results) {
        if (res.status === 'fulfilled') {
          succeeded.push(res.value);
        } else {
          failedMessages.push(
            res.reason instanceof Error ? res.reason.message : 'ไม่สามารถประมวลผลรูปภาพบางไฟล์ได้'
          );
        }
      }

      if (succeeded.length > 0) {
        setImageUrls((prev) =>
          [...prev, ...succeeded].slice(0, PROPERTY_LIMITS.imageUrlsMaxCount)
        );
      }

      const notices: string[] = [];
      if (validFiles.length > remainingSlots) {
        notices.push(
          `เพิ่มได้อีก ${remainingSlots} รูป (จำกัดสูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปต่อประกาศ)`
        );
      }
      if (skippedInvalid > 0) {
        notices.push(`ข้ามไฟล์ที่ไม่ใช่รูปภาพ ${skippedInvalid} ไฟล์`);
      }
      if (failedMessages.length > 0) {
        notices.push(failedMessages[0]);
      }
      if (notices.length > 0) {
        setGalleryNotice(notices.join(' · '));
      }
    } finally {
      setProcessingImages(false);
    }
  }

  function handleAddPreset(url: string) {
    setError(null);
    setGalleryNotice(null);
    if (imageUrls.includes(url)) {
      if (imageUrls.length > 1) {
        setImageUrls((prev) => prev.filter((u) => u !== url));
      }
      return;
    }
    if (imageUrls.length >= PROPERTY_LIMITS.imageUrlsMaxCount) {
      setGalleryNotice(`เพิ่มได้สูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปภาพ กรุณาลบรูปเดิมออกก่อน`);
      return;
    }
    setImageUrls((prev) => [...prev, url]);
  }

  function handleAddCustomUrl() {
    const trimmed = customUrlInput.trim();
    if (!trimmed) return;
    setError(null);
    setGalleryNotice(null);
    if (imageUrls.length >= PROPERTY_LIMITS.imageUrlsMaxCount) {
      setGalleryNotice(`เพิ่มได้สูงสุด ${PROPERTY_LIMITS.imageUrlsMaxCount} รูปภาพ`);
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
    setGalleryNotice(null);
    setImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleDeedFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setDeedNotice(null);

    const fileList = Array.from(files);
    if (deedFileInputRef.current) {
      deedFileInputRef.current.value = '';
    }

    const remainingSlots = PROPERTY_LIMITS.deedImageUrlsMaxCount - deedImageUrls.length;
    if (remainingSlots <= 0) {
      setDeedNotice(
        `อัปโหลดรูปโฉนดที่ดินครบสูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูปแล้ว กรุณาลบรูปเดิมก่อน`
      );
      return;
    }

    const validFiles = fileList.filter((f) => isLikelyImageFile(f));
    const skippedInvalid = fileList.length - validFiles.length;
    if (validFiles.length === 0) {
      setDeedNotice('ไฟล์ที่เลือกไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP');
      return;
    }

    const selectedFiles = validFiles.slice(0, remainingSlots);

    setProcessingDeedImages(true);
    try {
      const results = await Promise.allSettled(
        selectedFiles.map((file) => compressImageFile(file, 45000))
      );
      const succeeded: string[] = [];
      const failedMessages: string[] = [];

      for (const res of results) {
        if (res.status === 'fulfilled') {
          succeeded.push(res.value);
        } else {
          failedMessages.push(
            res.reason instanceof Error
              ? res.reason.message
              : 'ไม่สามารถประมวลผลรูปภาพโฉนดที่ดินบางไฟล์ได้'
          );
        }
      }

      if (succeeded.length > 0) {
        setDeedImageUrls((prev) =>
          [...prev, ...succeeded].slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount)
        );
      }

      const notices: string[] = [];
      if (validFiles.length > remainingSlots) {
        notices.push(
          `เพิ่มรูปโฉนดได้อีก ${remainingSlots} รูป (จำกัดสูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูปต่อประกาศ)`
        );
      }
      if (skippedInvalid > 0) {
        notices.push(`ข้ามไฟล์ที่ไม่ใช่รูปภาพ ${skippedInvalid} ไฟล์`);
      }
      if (failedMessages.length > 0) {
        notices.push(failedMessages[0]);
      }
      if (notices.length > 0) {
        setDeedNotice(notices.join(' · '));
      }
    } finally {
      setProcessingDeedImages(false);
    }
  }

  function handleAddDeedCustomUrl() {
    const trimmed = deedCustomUrlInput.trim();
    if (!trimmed) return;
    setError(null);
    setDeedNotice(null);
    if (deedImageUrls.length >= PROPERTY_LIMITS.deedImageUrlsMaxCount) {
      setDeedNotice(`เพิ่มรูปภาพโฉนดที่ดินได้สูงสุด ${PROPERTY_LIMITS.deedImageUrlsMaxCount} รูป`);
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
    setDeedNotice(null);
    setDeedImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleAdminFilesSelected(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setAdminNotice(null);

    const fileList = Array.from(files);
    if (adminFileInputRef.current) {
      adminFileInputRef.current.value = '';
    }

    const remainingSlots = PROPERTY_LIMITS.adminImageUrlsMaxCount - adminImageUrls.length;
    if (remainingSlots <= 0) {
      setAdminNotice(
        `อัปโหลดรูปเอกสารลับเฉพาะ Admin ครบสูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูปแล้ว กรุณาลบรูปเดิมก่อน`
      );
      return;
    }

    const validFiles = fileList.filter((f) => isLikelyImageFile(f));
    const skippedInvalid = fileList.length - validFiles.length;
    if (validFiles.length === 0) {
      setAdminNotice('ไฟล์ที่เลือกไม่ใช่รูปภาพ กรุณาเลือกไฟล์ JPG, PNG หรือ WebP');
      return;
    }

    const selectedFiles = validFiles.slice(0, remainingSlots);

    setProcessingAdminImages(true);
    try {
      const results = await Promise.allSettled(
        selectedFiles.map((file) => compressImageFile(file, 45000))
      );
      const succeeded: string[] = [];
      const failedMessages: string[] = [];

      for (const res of results) {
        if (res.status === 'fulfilled') {
          succeeded.push(res.value);
        } else {
          failedMessages.push(
            res.reason instanceof Error
              ? res.reason.message
              : 'ไม่สามารถประมวลผลรูปภาพลับเฉพาะ Admin บางไฟล์ได้'
          );
        }
      }

      if (succeeded.length > 0) {
        setAdminImageUrls((prev) =>
          [...prev, ...succeeded].slice(0, PROPERTY_LIMITS.adminImageUrlsMaxCount)
        );
      }

      const notices: string[] = [];
      if (validFiles.length > remainingSlots) {
        notices.push(
          `เพิ่มรูปเอกสารลับได้อีก ${remainingSlots} รูป (จำกัดสูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป)`
        );
      }
      if (skippedInvalid > 0) {
        notices.push(`ข้ามไฟล์ที่ไม่ใช่รูปภาพ ${skippedInvalid} ไฟล์`);
      }
      if (failedMessages.length > 0) {
        notices.push(failedMessages[0]);
      }
      if (notices.length > 0) {
        setAdminNotice(notices.join(' · '));
      }
    } finally {
      setProcessingAdminImages(false);
    }
  }

  function handleAddAdminCustomUrl() {
    const trimmed = adminCustomUrlInput.trim();
    if (!trimmed) return;
    setError(null);
    setAdminNotice(null);
    if (adminImageUrls.length >= PROPERTY_LIMITS.adminImageUrlsMaxCount) {
      setAdminNotice(`เพิ่มรูปเอกสารลับเฉพาะ Admin ได้สูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป`);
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
    setAdminNotice(null);
    setAdminImageUrls((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleAreaSqmChange(nextValue: string) {
    setAreaSqm(nextValue);
    const trimmed = nextValue.trim();
    if (trimmed === '') {
      if ((Number(bedrooms) || 0) <= 0) {
        setLandRai('0');
        setLandNgan('0');
        setLandWah('0');
      }
      return;
    }
    const parsedSqm = Number(trimmed);
    if (!Number.isFinite(parsedSqm) || parsedSqm < 0) {
      return;
    }
    const { rai, ngan, wah } = splitLandSqw(parsedSqm / 4);
    setLandRai(String(rai));
    setLandNgan(String(ngan));
    setLandWah(String(wah));
  }

  function handleLandChange(field: 'rai' | 'ngan' | 'wah', nextValue: string) {
    const nextRai = field === 'rai' ? nextValue : landRai;
    const nextNgan = field === 'ngan' ? nextValue : landNgan;
    const nextWah = field === 'wah' ? nextValue : landWah;

    if (field === 'rai') setLandRai(nextValue);
    if (field === 'ngan') setLandNgan(nextValue);
    if (field === 'wah') setLandWah(nextValue);

    if (nextRai.trim() === '' && nextNgan.trim() === '' && nextWah.trim() === '') {
      setAreaSqm('');
      return;
    }

    const totalSqw = combineLandSqw(
      Number(nextRai) || 0,
      Number(nextNgan) || 0,
      Number(nextWah) || 0
    );
    const calculatedSqm = Math.round(totalSqw * 4 * 100) / 100;
    setAreaSqm(String(calculatedSqm));
  }

  function handleTogglePricePerRai() {
    setEnablePricePerRai((prev) => {
      const next = !prev;
      if (next && pricePerRai.trim() === '') {
        const numPrice = Number(price);
        const totalSqw = combineLandSqw(
          Number(landRai) || 0,
          Number(landNgan) || 0,
          Number(landWah) || 0
        );
        if (Number.isFinite(numPrice) && numPrice > 0 && totalSqw > 0) {
          setPricePerRai(String(Math.round((numPrice / totalSqw) * 400)));
        }
      }
      return next;
    });
  }

  function handleTogglePrice() {
    setEnablePrice((prev) => {
      const next = !prev;
      if (next && price.trim() === '') {
        const numPerRai = Number(pricePerRai);
        const totalSqw = combineLandSqw(
          Number(landRai) || 0,
          Number(landNgan) || 0,
          Number(landWah) || 0
        );
        if (enablePricePerRai && Number.isFinite(numPerRai) && numPerRai > 0 && totalSqw > 0) {
          setPrice(String(Math.round((numPerRai * totalSqw) / 400)));
        }
      }
      return next;
    });
  }

  function handleAutoCalcTotalPrice() {
    const numPerRai = Number(pricePerRai);
    const totalSqw = combineLandSqw(
      Number(landRai) || 0,
      Number(landNgan) || 0,
      Number(landWah) || 0
    );
    if (Number.isFinite(numPerRai) && numPerRai > 0 && totalSqw > 0) {
      setPrice(String(Math.round((numPerRai * totalSqw) / 400)));
    }
  }

  function handleAutoCalcPricePerRai() {
    const numPrice = Number(price);
    const totalSqw = combineLandSqw(
      Number(landRai) || 0,
      Number(landNgan) || 0,
      Number(landWah) || 0
    );
    if (Number.isFinite(numPrice) && numPrice > 0 && totalSqw > 0) {
      setPricePerRai(String(Math.round((numPrice / totalSqw) * 400)));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const numPrice = enablePrice ? Number(price) : 0;
    const numPricePerRai = enablePricePerRai ? Number(pricePerRai) : null;
    const numBedrooms = Math.max(0, Math.round(Number(bedrooms) || 0));
    const trimmedArea = areaSqm.trim();
    const numArea = trimmedArea === '' ? 0 : Number(trimmedArea);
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
    if (
      enablePrice &&
      (!Number.isFinite(numPrice) || numPrice <= 0 || numPrice > PROPERTY_LIMITS.priceMax)
    ) {
      setError('กรุณาระบุราคาขายที่มากกว่า 0 บาท หรือปิดสวิตช์ช่องนี้');
      return;
    }
    if (
      enablePricePerRai &&
      (numPricePerRai === null ||
        !Number.isFinite(numPricePerRai) ||
        numPricePerRai <= 0 ||
        numPricePerRai > PROPERTY_LIMITS.priceMax)
    ) {
      setError('กรุณาระบุราคาขายต่อไร่ที่มากกว่า 0 บาท หรือปิดสวิตช์ช่องนี้');
      return;
    }
    if (!Number.isFinite(numArea) || numArea < 0 || numArea > PROPERTY_LIMITS.areaMax) {
      setError(`กรุณาระบุพื้นที่ใช้สอยให้ถูกต้อง (ไม่เกิน ${PROPERTY_LIMITS.areaMax.toLocaleString('th-TH')} ตร.ม.)`);
      return;
    }
    if (numArea <= 0 && numBedrooms <= 0) {
      setError('กรุณาระบุพื้นที่ใช้สอยที่มากกว่า 0 ตร.ม. หรือระบุจำนวนห้องนอนอย่างน้อย 1 ห้อง');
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

    if (isAdmin) {
      if (ownerContactName.trim().length < PROPERTY_LIMITS.ownerContactNameMin) {
        setError('กรุณาระบุชื่อเจ้าของ หรือ ผู้แนะนำ (ช่องข้อมูลสำหรับ Admin)');
        return;
      }
      if (ownerContactPhone.trim().length < PROPERTY_LIMITS.ownerContactPhoneMin) {
        setError('กรุณาระบุเบอร์โทรเจ้าของ หรือ ผู้แนะนำ ให้ถูกต้อง (อย่างน้อย 8 หลัก)');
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
      // Automatically fit base64 images cleanly inside Firestore's 1MB per-document budget
      let finalDeedImageUrls = await fitImageListToBudget(deedImageUrls, 820000, false);
      const deedBytesInMainDoc = deedPublic
        ? finalDeedImageUrls.reduce((sum, u) => sum + u.length, 0)
        : 0;
      const galleryBudget = Math.max(240000, 840000 - deedBytesInMainDoc);
      let finalImageUrls = await fitImageListToBudget(imageUrls, galleryBudget, true);

      // If both gallery + public deeds are very full, rebalance both lists together
      const combinedMainBytes =
        finalImageUrls.reduce((sum, u) => sum + u.length, 0) +
        (finalImageUrls[0]?.length ?? 0) +
        (deedPublic ? finalDeedImageUrls.reduce((sum, u) => sum + u.length, 0) : 0);

      if (combinedMainBytes > 860000 && deedPublic && finalDeedImageUrls.length > 0) {
        const halfDeedBudget = Math.min(260000, Math.floor(840000 * 0.3));
        finalDeedImageUrls = await fitImageListToBudget(finalDeedImageUrls, halfDeedBudget, false);
        const updatedDeedBytes = finalDeedImageUrls.reduce((sum, u) => sum + u.length, 0);
        finalImageUrls = await fitImageListToBudget(
          finalImageUrls,
          Math.max(240000, 840000 - updatedDeedBytes),
          true
        );
      }

      const finalMainBytes =
        finalImageUrls.reduce((sum, u) => sum + u.length, 0) +
        (finalImageUrls[0]?.length ?? 0) +
        (deedPublic ? finalDeedImageUrls.reduce((sum, u) => sum + u.length, 0) : 0);
      if (finalMainBytes > 920000) {
        setError('ขนาดรวมของรูปภาพทั้งหมดยังเกินขีดจำกัดฐานข้อมูล กรุณาลดจำนวนรูปบางส่วนหรือใช้ลิงก์ URL รูปภาพ');
        return;
      }

      let finalAdminImageUrls = adminImageUrls;
      if (isAdmin && adminImageUrls.length > 0) {
        finalAdminImageUrls = await fitImageListToBudget(adminImageUrls, 820000, false);
        const totalAdminBytes = finalAdminImageUrls.reduce((sum, u) => sum + u.length, 0);
        if (totalAdminBytes > 900000) {
          setError('ขนาดรวมของรูปภาพลับเฉพาะ Admin เกินขีดจำกัดฐานข้อมูล กรุณาลดจำนวนรูปหรือใช้ลิงก์ URL');
          return;
        }
      }

      await onSave(
        {
          title: title.trim(),
          sellerName: sellerName.trim() || user?.displayName || 'ผู้ขาย Mod-Property',
          propertyType,
          listingType: 'sale',
          status,
          visibility,
          price: numPrice,
          pricePerRai: enablePricePerRai ? numPricePerRai : null,
          areaSqm: numArea > 0 ? numArea : 0,
          landSqw: numLand,
          bedrooms: numBedrooms,
          bathrooms: Number(bathrooms) || 0,
          parkingSpaces: Number(parkingSpaces) || 0,
          province: province.trim(),
          district: district.trim(),
          addressSummary: addressSummary.trim(),
          latitude,
          longitude,
          imageUrls: finalImageUrls,
          deedImageUrls: finalDeedImageUrls,
          deedPublic,
          ...(isAdmin
            ? {
                ownerContactName: ownerContactName.trim(),
                ownerContactPhone: ownerContactPhone.trim(),
                adminNotes: adminNotes.trim(),
                adminImageUrls: finalAdminImageUrls,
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

  const hasBedrooms = (Number(bedrooms) || 0) > 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#0B272B]/32 backdrop-blur-[6px] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="bg-gradient-to-br from-[#ECFBFA]/80 via-[#D8F3F3]/66 to-[#E5F8F6]/74 backdrop-blur-2xl backdrop-saturate-200 border border-white/75 rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-[inset_0_1.5px_0_rgba(255,255,255,0.95),inset_0_-1px_0_rgba(13,148,136,0.14),0_32px_80px_-24px_rgba(11,58,66,0.34)]">
        <div className="sticky top-0 z-10 bg-gradient-to-b from-[#EEFBF9]/84 to-[#D9F3F2]/68 backdrop-blur-2xl backdrop-saturate-200 border-b border-white/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.94),0_6px_20px_-14px_rgba(13,74,82,0.18)] px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900">
            {editingProperty ? 'แก้ไขประกาศอสังหาริมทรัพย์' : 'ลงประกาศขายอสังหาริมทรัพย์ใหม่'}
          </h2>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            disabled={submitting}
            onClick={onClose}
            className="p-2 text-zinc-600 hover:text-zinc-900 rounded-xl hover:bg-white/60 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-zinc-800">
                    ราคาขาย (บาท){enablePrice ? ' *' : ''}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-zinc-600">
                      {enablePrice ? 'เปิด' : 'ปิด'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enablePrice}
                      aria-label="เปิดหรือปิดช่องราคาขาย"
                      onClick={handleTogglePrice}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        enablePrice ? 'bg-[#1B4332]' : 'bg-stone-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          enablePrice ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  required={enablePrice}
                  disabled={!enablePrice}
                  min={1}
                  max={PROPERTY_LIMITS.priceMax}
                  placeholder={enablePrice ? 'ระบุราคาขายรวม (บาท)' : 'ปิดใช้งานช่องราคาขาย'}
                  value={enablePrice ? price : ''}
                  onChange={(e) => setPrice(e.target.value)}
                  className={`w-full px-3 py-2 text-sm backdrop-blur-md border border-white/80 rounded-xl tabular-nums focus:outline-none transition-colors ${
                    enablePrice
                      ? 'bg-white/60 text-zinc-900 placeholder:text-zinc-500 focus:bg-white/85 focus:border-[#1B4332]/70'
                      : 'bg-white/30 text-zinc-400 placeholder:text-zinc-400 cursor-not-allowed'
                  }`}
                />
                {enablePrice &&
                  enablePricePerRai &&
                  combineLandSqw(
                    Number(landRai) || 0,
                    Number(landNgan) || 0,
                    Number(landWah) || 0
                  ) > 0 &&
                  Number(pricePerRai) > 0 && (
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-600">แสดงราคาขายรวมในหน้าประกาศ</span>
                      <button
                        type="button"
                        onClick={handleAutoCalcTotalPrice}
                        className="text-[11px] font-medium text-[#1B4332] hover:underline cursor-pointer"
                      >
                        คำนวณจากราคาต่อไร่
                      </button>
                    </div>
                  )}
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-zinc-800">
                    ราคาขายต่อไร่ (บาท){enablePricePerRai ? ' *' : ''}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-zinc-600">
                      {enablePricePerRai ? 'เปิด' : 'ปิด'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enablePricePerRai}
                      aria-label="เปิดหรือปิดช่องราคาขายต่อไร่"
                      onClick={handleTogglePricePerRai}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        enablePricePerRai ? 'bg-[#1B4332]' : 'bg-stone-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          enablePricePerRai ? 'translate-x-5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  required={enablePricePerRai}
                  disabled={!enablePricePerRai}
                  min={1}
                  max={PROPERTY_LIMITS.priceMax}
                  placeholder={
                    enablePricePerRai ? 'ระบุราคาขายต่อไร่ (บาท)' : 'ปิดใช้งานช่องราคาขายต่อไร่'
                  }
                  value={enablePricePerRai ? pricePerRai : ''}
                  onChange={(e) => setPricePerRai(e.target.value)}
                  className={`w-full px-3 py-2 text-sm backdrop-blur-md border border-white/80 rounded-xl tabular-nums focus:outline-none transition-colors ${
                    enablePricePerRai
                      ? 'bg-white/60 text-zinc-900 placeholder:text-zinc-500 focus:bg-white/85 focus:border-[#1B4332]/70'
                      : 'bg-white/30 text-zinc-400 placeholder:text-zinc-400 cursor-not-allowed'
                  }`}
                />
                {enablePricePerRai &&
                  enablePrice &&
                  combineLandSqw(
                    Number(landRai) || 0,
                    Number(landNgan) || 0,
                    Number(landWah) || 0
                  ) > 0 &&
                  Number(price) > 0 && (
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-600">
                        แสดงราคาขายต่อไร่ในหน้าประกาศ
                      </span>
                      <button
                        type="button"
                        onClick={handleAutoCalcPricePerRai}
                        className="text-[11px] font-medium text-[#1B4332] hover:underline cursor-pointer"
                      >
                        คำนวณจากราคารวม
                      </button>
                    </div>
                  )}
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-4">
              <div className="col-span-3 sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-800 mb-1">
                  พื้นที่ใช้สอย (ตร.ม.){hasBedrooms ? ' (ไม่บังคับ)' : ' *'}
                </label>
                <input
                  type="number"
                  required={!hasBedrooms}
                  min={hasBedrooms ? 0 : 0.01}
                  step="any"
                  max={PROPERTY_LIMITS.areaMax}
                  placeholder={hasBedrooms ? 'ไม่ระบุได้เมื่อมีห้องนอน' : 'ระบุพื้นที่ (ตร.ม.)'}
                  value={areaSqm}
                  onChange={(e) => handleAreaSqmChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                />
                {hasBedrooms && (
                  <p className="mt-1 text-[11px] text-zinc-600">
                    เว้นว่างได้ เนื่องจากระบุห้องนอนแล้ว
                  </p>
                )}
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
                      step="any"
                      aria-label="จำนวนไร่"
                      placeholder="1"
                      value={landRai}
                      onChange={(e) => handleLandChange('rai', e.target.value)}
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
                      step="any"
                      aria-label="จำนวนงาน"
                      placeholder="1"
                      value={landNgan}
                      onChange={(e) => handleLandChange('ngan', e.target.value)}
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
                      onChange={(e) => handleLandChange('wah', e.target.value)}
                      className="w-full pl-3 pr-12 py-2 text-sm bg-white/60 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 tabular-nums focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-600">
                      ตร.ว.
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-zinc-600 tabular-nums">
                  คำนวณอัตโนมัติ (1 ไร่ = 1,600 ตร.ม.) · รวม{' '}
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
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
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

              {galleryNotice && (
                <p className="text-xs text-amber-900 bg-amber-50/85 border border-amber-200/90 rounded-xl px-3 py-2">
                  {galleryNotice}
                </p>
              )}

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

              <input
                ref={deedFileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleDeedFilesSelected(e.target.files)}
                className="hidden"
              />
              <div
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    deedFileInputRef.current?.click();
                  }
                }}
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

              {deedNotice && (
                <p className="text-xs text-amber-900 bg-amber-50/85 border border-amber-200/90 rounded-xl px-3 py-2">
                  {deedNotice}
                </p>
              )}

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

                  <input
                    ref={adminFileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => void handleAdminFilesSelected(e.target.files)}
                    className="hidden"
                  />
                  <div
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        adminFileInputRef.current?.click();
                      }
                    }}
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
                    <div className="flex items-center justify-center gap-2 text-xs text-zinc-700">
                      <Upload className="w-4 h-4 text-[#8C6D46]" />
                      <span>
                        {processingAdminImages
                          ? 'กำลังประมวลผลรูปภาพลับ...'
                          : `อัปโหลดรูปโฉนด / เอกสารลับเฉพาะ Admin (สูงสุด ${PROPERTY_LIMITS.adminImageUrlsMaxCount} รูป)`}
                      </span>
                    </div>
                  </div>

                  {adminNotice && (
                    <p className="text-xs text-amber-900 bg-amber-50/85 border border-amber-200/90 rounded-xl px-3 py-2">
                      {adminNotice}
                    </p>
                  )}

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
