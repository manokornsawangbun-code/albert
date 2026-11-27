import { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useFirebase } from '../contexts/FirebaseContext';
import { STARTER_PROPERTIES } from '../data/starterProperties';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  generateSafeId,
  getPropertyGallery,
  INQUIRY_LIMITS,
  PROPERTY_LIMITS,
  sanitizeText,
  USER_LIMITS,
  VALID_ID_REGEX,
  type FavoriteItem,
  type InquiryStatus,
  type ListingType,
  type PropertyListing,
  type PropertyStatus,
  type PropertyType,
  type ViewingInquiry,
  type VisibilityType,
} from '../types/property';

export interface PropertyFormInput {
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
  latitude?: number | null;
  longitude?: number | null;
  imageUrls: string[];
  highlights: string[];
  sellerName: string;
  featured?: boolean;
}

export interface InquiryFormInput {
  buyerName: string;
  buyerPhone: string;
  preferredDate: string;
  message: string;
}

export function useModPropertyData() {
  const { user, userPublic, authReady, isAdmin } = useFirebase();
  const [publicProperties, setPublicProperties] = useState<PropertyListing[]>([]);
  const [ownedProperties, setOwnedProperties] = useState<PropertyListing[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [buyerInquiries, setBuyerInquiries] = useState<ViewingInquiry[]>([]);
  const [sellerInquiries, setSellerInquiries] = useState<ViewingInquiry[]>([]);
  const [loadingProperties, setLoadingProperties] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const autoSeededRef = useRef(false);

  // Merge public and owned properties cleanly (deduplicated by id, sorted newest first)
  const properties: PropertyListing[] = (() => {
    const map = new Map<string, PropertyListing>();
    for (const p of publicProperties) map.set(p.id, p);
    for (const p of ownedProperties) map.set(p.id, p);
    return Array.from(map.values()).sort((a, b) => {
      const aSec = a.createdAt?.seconds ?? 0;
      const bSec = b.createdAt?.seconds ?? 0;
      return bSec - aSec;
    });
  })();

  // Initial public catalog fetch via getDocs (safe before auth; no unauthenticated onSnapshot)
  const refreshPublicProperties = useCallback(async () => {
    setLoadingProperties(true);
    try {
      const q = query(
        collection(db, 'properties'),
        where('visibility', '==', 'public')
      );
      const snapshot = await getDocs(q);
      const items = snapshot.docs.map((d) => d.data() as PropertyListing);
      setPublicProperties(items);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'properties');
    } finally {
      setLoadingProperties(false);
    }
  }, []);

  useEffect(() => {
    void refreshPublicProperties();
  }, [refreshPublicProperties]);

  const seedStarterCatalog = useCallback(async () => {
    if (!user) return;
    setIsSeeding(true);
    try {
      const sellerName = sanitizeText(
        userPublic?.displayName || user.displayName || 'Mod-Property Curated',
        PROPERTY_LIMITS.sellerNameMax
      );
      for (const template of STARTER_PROPERTIES) {
        const ref = doc(db, 'properties', template.id);
        await setDoc(ref, {
          id: template.id,
          ownerId: user.uid,
          sellerName,
          title: sanitizeText(template.title, PROPERTY_LIMITS.titleMax),
          description: sanitizeText(template.description, PROPERTY_LIMITS.descriptionMax),
          propertyType: template.propertyType,
          listingType: template.listingType,
          status: template.status,
          visibility: template.visibility,
          price: template.price,
          areaSqm: template.areaSqm,
          landSqw: template.landSqw,
          bedrooms: template.bedrooms,
          bathrooms: template.bathrooms,
          parkingSpaces: template.parkingSpaces,
          province: sanitizeText(template.province, PROPERTY_LIMITS.provinceMax),
          district: sanitizeText(template.district, PROPERTY_LIMITS.districtMax),
          addressSummary: sanitizeText(template.addressSummary, PROPERTY_LIMITS.addressSummaryMax),
          imageUrl: sanitizeText(template.imageUrl, PROPERTY_LIMITS.imageUrlMax),
          imageUrls: template.imageUrls
            .slice(0, PROPERTY_LIMITS.imageUrlsMaxCount)
            .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax)),
          highlights: template.highlights
            .slice(0, PROPERTY_LIMITS.highlightsMaxCount)
            .map((h) => sanitizeText(h, PROPERTY_LIMITS.highlightItemMax)),
          featured: isAdmin ? template.featured : false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await refreshPublicProperties();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'properties');
    } finally {
      setIsSeeding(false);
    }
  }, [user, userPublic, isAdmin, refreshPublicProperties]);

  // Attach real-time onSnapshot listeners ONLY when auth is ready & user is signed in
  useEffect(() => {
    if (!authReady || !user) {
      setOwnedProperties([]);
      setFavorites([]);
      setBuyerInquiries([]);
      setSellerInquiries([]);
      return;
    }

    const publicQuery = query(
      collection(db, 'properties'),
      where('visibility', '==', 'public')
    );
    const unsubPublic = onSnapshot(
      publicQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PropertyListing);
        setPublicProperties(list);
        setLoadingProperties(false);

        if (list.length === 0 && !autoSeededRef.current && user.emailVerified) {
          autoSeededRef.current = true;
          void seedStarterCatalog();
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'properties')
    );

    const ownedQuery = query(
      collection(db, 'properties'),
      where('ownerId', '==', user.uid)
    );
    const unsubOwned = onSnapshot(
      ownedQuery,
      (snap) => {
        setOwnedProperties(snap.docs.map((d) => d.data() as PropertyListing));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'properties')
    );

    const favRef = collection(db, 'users', user.uid, 'favorites');
    const unsubFav = onSnapshot(
      favRef,
      (snap) => {
        setFavorites(snap.docs.map((d) => d.data() as FavoriteItem));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/favorites`)
    );

    const buyerInqQuery = query(
      collection(db, 'inquiries'),
      where('buyerId', '==', user.uid)
    );
    const unsubBuyerInq = onSnapshot(
      buyerInqQuery,
      (snap) => {
        setBuyerInquiries(snap.docs.map((d) => d.data() as ViewingInquiry));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'inquiries')
    );

    const sellerInqQuery = query(
      collection(db, 'inquiries'),
      where('propertyOwnerId', '==', user.uid)
    );
    const unsubSellerInq = onSnapshot(
      sellerInqQuery,
      (snap) => {
        setSellerInquiries(snap.docs.map((d) => d.data() as ViewingInquiry));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'inquiries')
    );

    return () => {
      unsubPublic();
      unsubOwned();
      unsubFav();
      unsubBuyerInq();
      unsubSellerInq();
    };
  }, [authReady, user, seedStarterCatalog]);

  const createProperty = useCallback(
    async (input: PropertyFormInput): Promise<string> => {
      if (!user) throw new Error('กรุณาเข้าสู่ระบบด้วย Gmail ก่อนลงประกาศ');
      const id = generateSafeId('prop');
      if (!VALID_ID_REGEX.test(id)) {
        throw new Error('รหัสประกาศไม่ถูกต้อง');
      }

      const cleanHighlights = input.highlights
        .map((h) => sanitizeText(h, PROPERTY_LIMITS.highlightItemMax))
        .filter((h) => h.length > 0)
        .slice(0, PROPERTY_LIMITS.highlightsMaxCount);

      const cleanImageUrls = input.imageUrls
        .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
        .filter((u) => u.length > 0)
        .slice(0, PROPERTY_LIMITS.imageUrlsMaxCount);

      if (cleanImageUrls.length === 0) {
        throw new Error('กรุณาเพิ่มรูปภาพโครงการอย่างน้อย 1 รูป');
      }

      const hasValidCoords =
        typeof input.latitude === 'number' &&
        Number.isFinite(input.latitude) &&
        input.latitude >= -90 &&
        input.latitude <= 90 &&
        typeof input.longitude === 'number' &&
        Number.isFinite(input.longitude) &&
        input.longitude >= -180 &&
        input.longitude <= 180;

      const payload: Record<string, unknown> = {
        id,
        ownerId: user.uid,
        sellerName: sanitizeText(
          input.sellerName || userPublic?.displayName || user.displayName || 'สมาชิก Mod-Property',
          PROPERTY_LIMITS.sellerNameMax
        ),
        title: sanitizeText(input.title, PROPERTY_LIMITS.titleMax),
        description: sanitizeText(input.description, PROPERTY_LIMITS.descriptionMax),
        propertyType: input.propertyType,
        listingType: input.listingType,
        status: input.status,
        visibility: input.visibility,
        price: Math.min(Math.max(1, Math.round(input.price)), PROPERTY_LIMITS.priceMax),
        areaSqm: Math.min(Math.max(1, Number(input.areaSqm)), PROPERTY_LIMITS.areaMax),
        landSqw: Math.min(Math.max(0, Number(input.landSqw)), PROPERTY_LIMITS.areaMax),
        bedrooms: Math.min(Math.max(0, Math.round(input.bedrooms)), PROPERTY_LIMITS.roomMax),
        bathrooms: Math.min(Math.max(0, Math.round(input.bathrooms)), PROPERTY_LIMITS.roomMax),
        parkingSpaces: Math.min(Math.max(0, Math.round(input.parkingSpaces)), PROPERTY_LIMITS.roomMax),
        province: sanitizeText(input.province, PROPERTY_LIMITS.provinceMax),
        district: sanitizeText(input.district, PROPERTY_LIMITS.districtMax),
        addressSummary: sanitizeText(input.addressSummary, PROPERTY_LIMITS.addressSummaryMax),
        ...(hasValidCoords
          ? {
              latitude: Number(input.latitude!.toFixed(6)),
              longitude: Number(input.longitude!.toFixed(6)),
            }
          : {}),
        imageUrl: cleanImageUrls[0],
        imageUrls: cleanImageUrls,
        highlights: cleanHighlights,
        featured: isAdmin ? Boolean(input.featured) : false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'properties', id), payload);
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `properties/${id}`);
      }
    },
    [user, userPublic, isAdmin]
  );

  const updateProperty = useCallback(
    async (propertyId: string, input: PropertyFormInput): Promise<void> => {
      if (!user) throw new Error('กรุณาเข้าสู่ระบบด้วย Gmail ก่อนแก้ไขประกาศ');
      const cleanHighlights = input.highlights
        .map((h) => sanitizeText(h, PROPERTY_LIMITS.highlightItemMax))
        .filter((h) => h.length > 0)
        .slice(0, PROPERTY_LIMITS.highlightsMaxCount);

      const cleanImageUrls = input.imageUrls
        .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
        .filter((u) => u.length > 0)
        .slice(0, PROPERTY_LIMITS.imageUrlsMaxCount);

      if (cleanImageUrls.length === 0) {
        throw new Error('กรุณาเพิ่มรูปภาพโครงการอย่างน้อย 1 รูป');
      }

      const hasValidCoords =
        typeof input.latitude === 'number' &&
        Number.isFinite(input.latitude) &&
        input.latitude >= -90 &&
        input.latitude <= 90 &&
        typeof input.longitude === 'number' &&
        Number.isFinite(input.longitude) &&
        input.longitude >= -180 &&
        input.longitude <= 180;

      try {
        await updateDoc(doc(db, 'properties', propertyId), {
          sellerName: sanitizeText(input.sellerName, PROPERTY_LIMITS.sellerNameMax),
          title: sanitizeText(input.title, PROPERTY_LIMITS.titleMax),
          description: sanitizeText(input.description, PROPERTY_LIMITS.descriptionMax),
          propertyType: input.propertyType,
          listingType: input.listingType,
          status: input.status,
          visibility: input.visibility,
          price: Math.min(Math.max(1, Math.round(input.price)), PROPERTY_LIMITS.priceMax),
          areaSqm: Math.min(Math.max(1, Number(input.areaSqm)), PROPERTY_LIMITS.areaMax),
          landSqw: Math.min(Math.max(0, Number(input.landSqw)), PROPERTY_LIMITS.areaMax),
          bedrooms: Math.min(Math.max(0, Math.round(input.bedrooms)), PROPERTY_LIMITS.roomMax),
          bathrooms: Math.min(Math.max(0, Math.round(input.bathrooms)), PROPERTY_LIMITS.roomMax),
          parkingSpaces: Math.min(Math.max(0, Math.round(input.parkingSpaces)), PROPERTY_LIMITS.roomMax),
          province: sanitizeText(input.province, PROPERTY_LIMITS.provinceMax),
          district: sanitizeText(input.district, PROPERTY_LIMITS.districtMax),
          addressSummary: sanitizeText(input.addressSummary, PROPERTY_LIMITS.addressSummaryMax),
          ...(hasValidCoords
            ? {
                latitude: Number(input.latitude!.toFixed(6)),
                longitude: Number(input.longitude!.toFixed(6)),
              }
            : input.latitude === null && input.longitude === null
            ? {
                latitude: deleteField(),
                longitude: deleteField(),
              }
            : {}),
          imageUrl: cleanImageUrls[0],
          imageUrls: cleanImageUrls,
          highlights: cleanHighlights,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}`);
      }
    },
    [user]
  );

  const updatePropertyLocation = useCallback(
    async (propertyId: string, latitude: number, longitude: number): Promise<void> => {
      if (!user) return;
      if (
        !Number.isFinite(latitude) ||
        latitude < -90 ||
        latitude > 90 ||
        !Number.isFinite(longitude) ||
        longitude < -180 ||
        longitude > 180
      ) {
        throw new Error('พิกัดละติจูด/ลองจิจูดไม่ถูกต้อง');
      }
      try {
        await updateDoc(doc(db, 'properties', propertyId), {
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6)),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}`);
      }
    },
    [user]
  );

  const updatePropertyStatus = useCallback(
    async (propertyId: string, status: PropertyStatus): Promise<void> => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'properties', propertyId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}`);
      }
    },
    [user]
  );

  const deleteProperty = useCallback(
    async (propertyId: string): Promise<void> => {
      if (!user) return;
      try {
        await deleteDoc(doc(db, 'properties', propertyId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `properties/${propertyId}`);
      }
    },
    [user]
  );

  const toggleFavorite = useCallback(
    async (property: PropertyListing): Promise<boolean> => {
      if (!user) return false;
      const favRef = doc(db, 'users', user.uid, 'favorites', property.id);
      const isFav = favorites.some((f) => f.propertyId === property.id);
      try {
        if (isFav) {
          await deleteDoc(favRef);
          return false;
        } else {
          const coverImage = getPropertyGallery(property)[0] || property.imageUrl;
          await setDoc(favRef, {
            propertyId: property.id,
            userId: user.uid,
            propertyTitle: sanitizeText(property.title, PROPERTY_LIMITS.titleMax),
            propertyPrice: property.price,
            propertyImageUrl: sanitizeText(coverImage, PROPERTY_LIMITS.imageUrlMax),
            propertyDistrict: sanitizeText(
              `${property.district}, ${property.province}`,
              PROPERTY_LIMITS.districtMax
            ),
            createdAt: serverTimestamp(),
          });
          return true;
        }
      } catch (error) {
        handleFirestoreError(
          error,
          isFav ? OperationType.DELETE : OperationType.CREATE,
          `users/${user.uid}/favorites/${property.id}`
        );
      }
    },
    [user, favorites]
  );

  const createInquiry = useCallback(
    async (property: PropertyListing, input: InquiryFormInput): Promise<string> => {
      if (!user) throw new Error('กรุณาเข้าสู่ระบบด้วย Gmail ก่อนนัดชมโครงการ');
      const id = generateSafeId('inq');
      const payload = {
        id,
        propertyId: property.id,
        propertyTitle: sanitizeText(property.title, PROPERTY_LIMITS.titleMax),
        propertyOwnerId: property.ownerId,
        buyerId: user.uid,
        buyerName: sanitizeText(
          input.buyerName || user.displayName || 'ผู้สนใจ',
          INQUIRY_LIMITS.buyerNameMax
        ),
        buyerEmail: sanitizeText(user.email || '', INQUIRY_LIMITS.buyerEmailMax),
        buyerPhone: sanitizeText(input.buyerPhone, INQUIRY_LIMITS.buyerPhoneMax),
        preferredDate: sanitizeText(input.preferredDate, INQUIRY_LIMITS.preferredDateMax),
        message: sanitizeText(input.message, INQUIRY_LIMITS.messageMax),
        status: 'pending' as InquiryStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(doc(db, 'inquiries', id), payload);
        return id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `inquiries/${id}`);
      }
    },
    [user]
  );

  const updateInquiryStatus = useCallback(
    async (inquiryId: string, status: InquiryStatus): Promise<void> => {
      if (!user) return;
      try {
        await updateDoc(doc(db, 'inquiries', inquiryId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `inquiries/${inquiryId}`);
      }
    },
    [user]
  );

  return {
    properties,
    favorites,
    buyerInquiries,
    sellerInquiries,
    loadingProperties,
    isSeeding,
    seedStarterCatalog,
    createProperty,
    updateProperty,
    updatePropertyLocation,
    updatePropertyStatus,
    deleteProperty,
    toggleFavorite,
    createInquiry,
    updateInquiryStatus,
    USER_LIMITS,
  };
}
