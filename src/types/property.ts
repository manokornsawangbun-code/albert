import type { Timestamp } from 'firebase/firestore';

export type PropertyType = 'house' | 'condo' | 'townhome' | 'villa' | 'land';
export type ListingType = 'sale' | 'rent';
export type PropertyStatus = 'available' | 'reserved' | 'sold';
export type VisibilityType = 'public' | 'hidden';
export type InquiryStatus = 'pending' | 'confirmed' | 'waiting' | 'completed' | 'cancelled';

export type UserRole = 'admin' | 'agent' | 'customer' | 'member';
export type AssignableRole = 'admin' | 'agent' | 'customer';
export type EffectiveRole = 'admin' | 'agent' | 'customer';
export const MAX_ADMIN_COUNT = 2;

export const USER_ROLE_LABELS: Record<EffectiveRole, string> = {
  admin: 'ผู้ดูแลระบบ (Admin)',
  agent: 'นายหน้า (Agent)',
  customer: 'ลูกค้า (Customer)',
};

export function normalizeUserRole(
  role?: string | null,
  isAdminUser?: boolean
): EffectiveRole {
  if (isAdminUser) return 'admin';
  if (role === 'agent') return 'agent';
  return 'customer';
}

export interface UserPublic {
  uid: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ManagedUserRecord extends UserPublic {
  email?: string;
}

export interface UserPrivate {
  uid: string;
  email: string;
  phone: string;
  preferredProvince: string;
  updatedAt?: Timestamp;
}

export interface PropertyListing {
  id: string;
  productCode?: string;
  ownerId: string;
  sellerName: string;
  title: string;
  description: string;
  propertyType: PropertyType;
  listingType: ListingType;
  status: PropertyStatus;
  visibility: VisibilityType;
  price: number;
  pricePerRai?: number;
  areaSqm: number;
  landSqw: number;
  bedrooms: number;
  bathrooms: number;
  parkingSpaces: number;
  province: string;
  district: string;
  addressSummary: string;
  latitude?: number;
  longitude?: number;
  imageUrl: string;
  imageUrls?: string[];
  deedImageUrls?: string[];
  deedPublic?: boolean;
  highlights: string[];
  featured: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PropertyAdminSecret {
  ownerContactName?: string;
  ownerContactPhone?: string;
  adminNotes: string;
  adminImageUrls: string[];
  updatedAt?: Timestamp;
}

export interface FavoriteItem {
  propertyId: string;
  userId: string;
  propertyTitle: string;
  propertyPrice: number;
  propertyImageUrl: string;
  propertyDistrict: string;
  createdAt?: Timestamp;
}

export interface ViewingInquiry {
  id: string;
  propertyId: string;
  propertyTitle: string;
  propertyOwnerId: string;
  buyerId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  preferredDate: string;
  message: string;
  status: InquiryStatus;
  confirmedByUid?: string;
  confirmedByName?: string;
  confirmedByRole?: string;
  confirmedByPhone?: string;
  confirmationNote?: string;
  completedByUid?: string;
  completedByName?: string;
  completedByRole?: string;
  completedByPhone?: string;
  completionNote?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InquiryConfirmationInput {
  preferredDate?: string;
  confirmedByName: string;
  confirmedByRole?: string;
  confirmedByPhone?: string;
  confirmationNote?: string;
}

export interface InquiryCompletionInput {
  completedByName: string;
  completedByRole?: string;
  completedByPhone?: string;
  completionNote?: string;
}

export const PROPERTY_LIMITS = {
  idMax: 128,
  productCodeMax: 32,
  sellerNameMin: 1,
  sellerNameMax: 80,
  titleMin: 3,
  titleMax: 140,
  descriptionMin: 10,
  descriptionMax: 2000,
  provinceMin: 2,
  provinceMax: 80,
  districtMin: 2,
  districtMax: 80,
  addressSummaryMin: 0,
  addressSummaryMax: 200,
  imageUrlMin: 1,
  imageUrlMax: 200000,
  imageUrlsMaxCount: 25,
  deedImageUrlsMaxCount: 10,
  ownerContactNameMin: 1,
  ownerContactNameMax: 100,
  ownerContactPhoneMin: 8,
  ownerContactPhoneMax: 30,
  adminNotesMax: 4000,
  adminImageUrlsMaxCount: 10,
  highlightsMaxCount: 8,
  highlightItemMax: 100,
  priceMax: 10000000000,
  areaMax: 1000000,
  roomMax: 50,
} as const;

export const INQUIRY_LIMITS = {
  buyerNameMin: 1,
  buyerNameMax: 80,
  buyerEmailMin: 3,
  buyerEmailMax: 120,
  buyerPhoneMin: 8,
  buyerPhoneMax: 25,
  preferredDateMin: 4,
  preferredDateMax: 30,
  messageMin: 1,
  messageMax: 1000,
  confirmedByNameMin: 1,
  confirmedByNameMax: 80,
  confirmedByRoleMax: 60,
  confirmedByPhoneMax: 30,
  confirmationNoteMax: 300,
  completedByNameMin: 1,
  completedByNameMax: 80,
  completedByRoleMax: 60,
  completedByPhoneMax: 30,
  completionNoteMax: 300,
} as const;

export const USER_LIMITS = {
  displayNameMin: 1,
  displayNameMax: 80,
  photoUrlMax: 500,
  phoneMax: 30,
  preferredProvinceMax: 80,
} as const;

export const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  house: 'บ้านเดี่ยว',
  condo: 'คอนโดมิเนียม',
  townhome: 'ทาวน์โฮม',
  villa: 'พูลวิลล่า',
  land: 'ที่ดินเปล่า',
};

export const PROPERTY_STATUS_LABELS: Record<PropertyStatus, string> = {
  available: 'พร้อมขาย',
  reserved: 'ติดจอง',
  sold: 'ขายแล้ว',
};

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  pending: 'รอยืนยันนัดหมาย',
  confirmed: 'ยืนยันการนัดชม',
  waiting: 'รอการเข้าชม',
  completed: 'เข้าชมเสร็จสิ้น',
  cancelled: 'ยกเลิกแล้ว',
};

export function sanitizeText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function formatTHB(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now()}-${randomPart}`.slice(0, 120);
}

export function getPropertyGallery(
  property: Pick<PropertyListing, 'imageUrl' | 'imageUrls'>
): string[] {
  const list = Array.isArray(property.imageUrls)
    ? property.imageUrls.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];
  if (list.length > 0) return list;
  return property.imageUrl ? [property.imageUrl] : [];
}

export function getPropertyDeedGallery(
  property: Pick<PropertyListing, 'deedImageUrls'>
): string[] {
  const list = Array.isArray(property.deedImageUrls)
    ? property.deedImageUrls.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];
  return list.slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount);
}

export function splitLandSqw(totalSqw: number): { rai: number; ngan: number; wah: number } {
  if (!Number.isFinite(totalSqw) || totalSqw <= 0) {
    return { rai: 0, ngan: 0, wah: 0 };
  }
  const safeTotal = Math.round(totalSqw * 100) / 100;
  const rai = Math.floor(safeTotal / 400);
  const remAfterRai = safeTotal - rai * 400;
  const ngan = Math.floor(remAfterRai / 100);
  const wah = Math.round((remAfterRai - ngan * 100) * 100) / 100;
  return { rai, ngan, wah };
}

export function combineLandSqw(rai: number, ngan: number, wah: number): number {
  const safeRai = Number.isFinite(rai) && rai > 0 ? rai : 0;
  const safeNgan = Number.isFinite(ngan) && ngan > 0 ? ngan : 0;
  const safeWah = Number.isFinite(wah) && wah > 0 ? wah : 0;
  return Math.round((safeRai * 400 + safeNgan * 100 + safeWah) * 100) / 100;
}

export function formatThaiLandArea(totalSqw: number): string {
  if (!Number.isFinite(totalSqw) || totalSqw <= 0) return '—';
  const { rai, ngan, wah } = splitLandSqw(totalSqw);
  const parts: string[] = [];
  if (rai > 0) parts.push(`${rai.toLocaleString('th-TH')} ไร่`);
  if (ngan > 0) parts.push(`${ngan.toLocaleString('th-TH')} งาน`);
  if (wah > 0) parts.push(`${wah.toLocaleString('th-TH')} ตร.ว.`);
  return parts.length > 0 ? parts.join(' ') : '—';
}

export const PRODUCT_CODE_PREFIX = 'Po-';

export function formatProductCode(sequence: number): string {
  const safeNum = Math.max(1, Math.floor(Number.isFinite(sequence) ? sequence : 1));
  return `${PRODUCT_CODE_PREFIX}${String(safeNum).padStart(2, '0')}`;
}

export function parseProductCodeNumber(code?: string | null): number {
  if (!code) return 0;
  const match = /^(?:Po|MP)-(\d+)$/.exec(code.trim());
  if (!match) return 0;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}


