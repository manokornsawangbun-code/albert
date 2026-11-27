import type { Timestamp } from 'firebase/firestore';

export type PropertyType = 'house' | 'condo' | 'townhome' | 'villa' | 'land';
export type ListingType = 'sale' | 'rent';
export type PropertyStatus = 'available' | 'reserved' | 'sold';
export type VisibilityType = 'public' | 'hidden';
export type InquiryStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled';

export interface UserPublic {
  uid: string;
  displayName: string;
  photoURL: string;
  role: 'member' | 'admin';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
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
  ownerId: string;
  sellerName: string;
  title: string;
  description: string;
  propertyType: PropertyType;
  listingType: ListingType;
  status: PropertyStatus;
  visibility: VisibilityType;
  price: number;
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
  highlights: string[];
  featured: boolean;
  createdAt?: Timestamp;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const PROPERTY_LIMITS = {
  idMax: 128,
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
  addressSummaryMin: 3,
  addressSummaryMax: 200,
  imageUrlMin: 1,
  imageUrlMax: 200000,
  imageUrlsMaxCount: 6,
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
  confirmed: 'ยืนยันนัดชมแล้ว',
  completed: 'เข้าชมเรียบร้อย',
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
