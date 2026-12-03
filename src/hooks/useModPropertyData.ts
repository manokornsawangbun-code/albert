import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useFirebase } from '../contexts/FirebaseContext';
import { STARTER_PROPERTIES } from '../data/starterProperties';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatProductCode,
  generateSafeId,
  getPropertyGallery,
  INQUIRY_LIMITS,
  parseProductCodeNumber,
  PROPERTY_LIMITS,
  sanitizeText,
  USER_LIMITS,
  VALID_ID_REGEX,
  type AssignableRole,
  type FavoriteItem,
  type InquiryCompletionInput,
  type InquiryConfirmationInput,
  type InquiryStatus,
  type ListingType,
  type ManagedUserRecord,
  type PropertyAdminSecret,
  type PropertyListing,
  type PropertyStatus,
  type PropertyType,
  type UserPrivate,
  type UserPublic,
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
  pricePerRai?: number | null;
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
  deedImageUrls?: string[];
  deedPublic?: boolean;
  ownerContactName?: string;
  ownerContactPhone?: string;
  adminNotes?: string;
  adminImageUrls?: string[];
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
  const {
    user,
    userPublic,
    authReady,
    roleReady,
    isAdmin,
    isPrimaryAdmin,
    coAdminUid,
    isAgent,
    canManageListings,
  } = useFirebase();
  const [publicProperties, setPublicProperties] = useState<PropertyListing[]>([]);
  const [ownedProperties, setOwnedProperties] = useState<PropertyListing[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [buyerInquiries, setBuyerInquiries] = useState<ViewingInquiry[]>([]);
  const [sellerInquiries, setSellerInquiries] = useState<ViewingInquiry[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUserRecord[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingProperties, setLoadingProperties] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [lastProductCodeNumber, setLastProductCodeNumber] = useState(0);
  const autoSeededRef = useRef(false);
  const userEmailCacheRef = useRef<Map<string, string>>(new Map());
  const deedCacheRef = useRef<Map<string, string[]>>(new Map());
  const adminSecretCacheRef = useRef<Map<string, PropertyAdminSecret | null>>(new Map());

  // Merge public and owned properties cleanly (deduplicated by id, sorted newest first)
  const properties: PropertyListing[] = useMemo(() => {
    const map = new Map<string, PropertyListing>();
    for (const p of publicProperties) map.set(p.id, p);
    for (const p of ownedProperties) map.set(p.id, p);
    return Array.from(map.values()).sort((a, b) => {
      const aSec = a.createdAt?.seconds ?? 0;
      const bSec = b.createdAt?.seconds ?? 0;
      return bSec - aSec;
    });
  }, [publicProperties, ownedProperties]);

  const maxExistingCodeNumber = properties.reduce((max, item) => {
    const num = parseProductCodeNumber(item.productCode);
    return num > max ? num : max;
  }, 0);
  const nextProductCode = formatProductCode(
    Math.max(lastProductCodeNumber, maxExistingCodeNumber) + 1
  );

  // Initial public catalog fetch via getDocs (safe before auth; only runs for signed-out visitors after authReady)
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

  const seedStarterCatalog = useCallback(async () => {
    if (!user || !isAdmin) return;
    setIsSeeding(true);
    try {
      const sellerName = sanitizeText(
        userPublic?.displayName || user.displayName || 'Mod-Property Curated',
        PROPERTY_LIMITS.sellerNameMax
      );
      const counterRef = doc(db, 'counters', 'propertyCode');
      for (const template of STARTER_PROPERTIES) {
        const ref = doc(db, 'properties', template.id);
        await runTransaction(db, async (tx) => {
          const existingProp = await tx.get(ref);
          if (existingProp.exists()) return;

          const counterSnap = await tx.get(counterRef);
          const currentLast =
            counterSnap.exists() && typeof counterSnap.data().lastNumber === 'number'
              ? counterSnap.data().lastNumber
              : 0;
          const nextNum = currentLast + 1;
          const allocatedCode = formatProductCode(nextNum);

          if (counterSnap.exists()) {
            tx.update(counterRef, {
              lastNumber: nextNum,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(counterRef, {
              lastNumber: nextNum,
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(ref, {
            id: template.id,
            productCode: allocatedCode,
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
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'properties');
    } finally {
      setIsSeeding(false);
    }
  }, [user, userPublic, isAdmin]);

  const seedStarterCatalogRef = useRef(seedStarterCatalog);
  seedStarterCatalogRef.current = seedStarterCatalog;

  const userId = user?.uid ?? null;
  const userEmailVerified = Boolean(user?.emailVerified);

  // Fetch public catalog ONCE for unauthenticated visitors after authReady (no unauthenticated onSnapshot)
  useEffect(() => {
    if (!authReady || userId) return;
    void refreshPublicProperties();
  }, [authReady, userId, refreshPublicProperties]);

  // Attach real-time onSnapshot listeners ONLY when auth & role are ready and user is signed in
  useEffect(() => {
    if (!authReady || !roleReady) {
      return;
    }

    if (!userId) {
      userEmailCacheRef.current.clear();
      deedCacheRef.current.clear();
      adminSecretCacheRef.current.clear();
      setOwnedProperties([]);
      setFavorites([]);
      setBuyerInquiries([]);
      setSellerInquiries([]);
      setManagedUsers([]);
      setLoadingUsers(false);
      setLastProductCodeNumber(0);
      return;
    }

    let unsubPublic: () => void = () => {};
    let unsubOwned: () => void = () => {};

    if (isAdmin) {
      // Admin receives ALL properties (public + hidden) via a SINGLE listener (no duplicate publicQuery read)
      setOwnedProperties([]);
      unsubPublic = onSnapshot(
        collection(db, 'properties'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as PropertyListing);
          setPublicProperties(list);
          setLoadingProperties(false);

          if (list.length === 0 && !autoSeededRef.current && userEmailVerified) {
            autoSeededRef.current = true;
            void seedStarterCatalogRef.current();
          }
        },
        (err) => {
          setLoadingProperties(false);
          handleFirestoreError(err, OperationType.LIST, 'properties');
        }
      );
    } else {
      const publicQuery = query(
        collection(db, 'properties'),
        where('visibility', '==', 'public')
      );
      unsubPublic = onSnapshot(
        publicQuery,
        (snap) => {
          const list = snap.docs.map((d) => d.data() as PropertyListing);
          setPublicProperties(list);
          setLoadingProperties(false);
        },
        (err) => {
          setLoadingProperties(false);
          handleFirestoreError(err, OperationType.LIST, 'properties');
        }
      );

      if (isAgent) {
        const ownedQuery = query(
          collection(db, 'properties'),
          where('ownerId', '==', userId)
        );
        unsubOwned = onSnapshot(
          ownedQuery,
          (snap) => {
            setOwnedProperties(snap.docs.map((d) => d.data() as PropertyListing));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'properties')
        );
      } else {
        setOwnedProperties([]);
      }
    }

    const favRef = collection(db, 'users', userId, 'favorites');
    const unsubFav = onSnapshot(
      favRef,
      (snap) => {
        setFavorites(snap.docs.map((d) => d.data() as FavoriteItem));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${userId}/favorites`)
    );

    let unsubBuyerInq: () => void = () => {};
    let unsubSellerInq: () => void = () => {};
    if (isAdmin || isAgent) {
      // Admin/Agent receives ALL inquiries via a SINGLE listener and derives buyerInquiries locally
      unsubSellerInq = onSnapshot(
        collection(db, 'inquiries'),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as ViewingInquiry)
            .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setSellerInquiries(list);
          setBuyerInquiries(list.filter((item) => item.buyerId === userId));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'inquiries')
      );
    } else {
      setSellerInquiries([]);
      const buyerInqQuery = query(
        collection(db, 'inquiries'),
        where('buyerId', '==', userId)
      );
      unsubBuyerInq = onSnapshot(
        buyerInqQuery,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as ViewingInquiry)
            .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
          setBuyerInquiries(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'inquiries')
      );
    }

    let unsubUsers: () => void = () => {};
    if (isAdmin) {
      setLoadingUsers(true);
      unsubUsers = onSnapshot(
        collection(db, 'users'),
        async (snap) => {
          const publicUsers = snap.docs.map((d) => d.data() as UserPublic);
          const enriched = await Promise.all(
            publicUsers.map(async (u) => {
              if (userEmailCacheRef.current.has(u.uid)) {
                return {
                  ...u,
                  email: userEmailCacheRef.current.get(u.uid) ?? '',
                } as ManagedUserRecord;
              }
              try {
                const privSnap = await getDoc(doc(db, 'users', u.uid, 'private', 'info'));
                const email = privSnap.exists()
                  ? (privSnap.data() as UserPrivate).email
                  : '';
                userEmailCacheRef.current.set(u.uid, email);
                return { ...u, email } as ManagedUserRecord;
              } catch {
                return { ...u, email: '' } as ManagedUserRecord;
              }
            })
          );
          setManagedUsers(enriched);
          setLoadingUsers(false);
        },
        (err) => {
          setLoadingUsers(false);
          handleFirestoreError(err, OperationType.LIST, 'users');
        }
      );
    } else {
      setManagedUsers([]);
      setLoadingUsers(false);
    }

    let unsubCounter: () => void = () => {};
    if (userEmailVerified && canManageListings) {
      unsubCounter = onSnapshot(
        doc(db, 'counters', 'propertyCode'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as { lastNumber?: unknown };
            setLastProductCodeNumber(
              typeof data.lastNumber === 'number' && Number.isFinite(data.lastNumber)
                ? data.lastNumber
                : 0
            );
          } else {
            setLastProductCodeNumber(0);
          }
        },
        () => {
          setLastProductCodeNumber(0);
        }
      );
    } else {
      setLastProductCodeNumber(0);
    }

    return () => {
      unsubPublic();
      unsubOwned();
      unsubFav();
      unsubBuyerInq();
      unsubSellerInq();
      unsubUsers();
      unsubCounter();
    };
  }, [authReady, roleReady, userId, userEmailVerified, isAdmin, isAgent, canManageListings]);

  const createPropertyWithCode = useCallback(
    async (input: PropertyFormInput): Promise<{ id: string; productCode: string }> => {
      if (!user) throw new Error('กรุณาเข้าสู่ระบบด้วย Gmail ก่อนลงประกาศ');
      if (!canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถเพิ่มประกาศได้');
      }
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

      const cleanDeedImageUrls = (input.deedImageUrls ?? [])
        .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
        .filter((u) => u.length > 0)
        .slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount);
      const deedPublic = Boolean(input.deedPublic);
      const cleanOwnerContactName = isAdmin
        ? sanitizeText(input.ownerContactName ?? '', PROPERTY_LIMITS.ownerContactNameMax)
        : '';
      const cleanOwnerContactPhone = isAdmin
        ? sanitizeText(input.ownerContactPhone ?? '', PROPERTY_LIMITS.ownerContactPhoneMax)
        : '';
      const cleanAdminNotes = isAdmin
        ? sanitizeText(input.adminNotes ?? '', PROPERTY_LIMITS.adminNotesMax)
        : '';
      const cleanAdminImageUrls = isAdmin
        ? (input.adminImageUrls ?? [])
            .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
            .filter((u) => u.length > 0)
            .slice(0, PROPERTY_LIMITS.adminImageUrlsMaxCount)
        : [];

      const hasValidCoords =
        typeof input.latitude === 'number' &&
        Number.isFinite(input.latitude) &&
        input.latitude >= -90 &&
        input.latitude <= 90 &&
        typeof input.longitude === 'number' &&
        Number.isFinite(input.longitude) &&
        input.longitude >= -180 &&
        input.longitude <= 180;

      const hasValidPricePerRai =
        typeof input.pricePerRai === 'number' &&
        Number.isFinite(input.pricePerRai) &&
        input.pricePerRai > 0;

      const safeBedrooms = Math.min(
        Math.max(0, Math.round(Number(input.bedrooms) || 0)),
        PROPERTY_LIMITS.roomMax
      );
      const parsedAreaSqm = Number(input.areaSqm);
      const safeAreaSqm =
        Number.isFinite(parsedAreaSqm) && parsedAreaSqm > 0
          ? Math.min(parsedAreaSqm, PROPERTY_LIMITS.areaMax)
          : 0;
      if (safeAreaSqm <= 0 && safeBedrooms <= 0) {
        throw new Error('กรุณาระบุพื้นที่ใช้สอยที่มากกว่า 0 ตร.ม. หรือระบุจำนวนห้องนอนอย่างน้อย 1 ห้อง');
      }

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
        price: Math.min(Math.max(0, Math.round(input.price)), PROPERTY_LIMITS.priceMax),
        ...(hasValidPricePerRai
          ? {
              pricePerRai: Math.min(
                Math.max(1, Math.round(input.pricePerRai!)),
                PROPERTY_LIMITS.priceMax
              ),
            }
          : {}),
        areaSqm: safeAreaSqm,
        landSqw: Math.min(Math.max(0, Number(input.landSqw)), PROPERTY_LIMITS.areaMax),
        bedrooms: safeBedrooms,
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
        deedImageUrls: deedPublic ? cleanDeedImageUrls : [],
        deedPublic,
        highlights: cleanHighlights,
        featured: isAdmin ? Boolean(input.featured) : false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        const counterRef = doc(db, 'counters', 'propertyCode');
        const propertyRef = doc(db, 'properties', id);
        let finalAllocatedCode = '';

        await runTransaction(db, async (tx) => {
          const counterSnap = await tx.get(counterRef);
          const nextNum =
            counterSnap.exists() && typeof counterSnap.data().lastNumber === 'number'
              ? counterSnap.data().lastNumber + 1
              : Math.max(1, maxExistingCodeNumber + 1);
          const allocatedCode = formatProductCode(nextNum);
          finalAllocatedCode = allocatedCode;

          if (counterSnap.exists()) {
            tx.update(counterRef, {
              lastNumber: nextNum,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(counterRef, {
              lastNumber: nextNum,
              updatedAt: serverTimestamp(),
            });
          }

          tx.set(propertyRef, {
            ...payload,
            productCode: allocatedCode,
          });

          if (cleanDeedImageUrls.length > 0) {
            tx.set(doc(db, 'properties', id, 'private', 'deed'), {
              deedImageUrls: cleanDeedImageUrls,
              updatedAt: serverTimestamp(),
            });
          }
          if (
            isAdmin &&
            (cleanOwnerContactName.length > 0 ||
              cleanOwnerContactPhone.length > 0 ||
              cleanAdminNotes.length > 0 ||
              cleanAdminImageUrls.length > 0)
          ) {
            tx.set(doc(db, 'properties', id, 'admin', 'secret'), {
              ownerContactName: cleanOwnerContactName,
              ownerContactPhone: cleanOwnerContactPhone,
              adminNotes: cleanAdminNotes,
              adminImageUrls: cleanAdminImageUrls,
              updatedAt: serverTimestamp(),
            });
          }
        });
        deedCacheRef.current.set(id, cleanDeedImageUrls);
        if (isAdmin) {
          const hasAdminSecret =
            cleanOwnerContactName.length > 0 ||
            cleanOwnerContactPhone.length > 0 ||
            cleanAdminNotes.length > 0 ||
            cleanAdminImageUrls.length > 0;
          adminSecretCacheRef.current.set(
            id,
            hasAdminSecret
              ? {
                  ownerContactName: cleanOwnerContactName,
                  ownerContactPhone: cleanOwnerContactPhone,
                  adminNotes: cleanAdminNotes,
                  adminImageUrls: cleanAdminImageUrls,
                }
              : null
          );
        }
        return { id, productCode: finalAllocatedCode };
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `properties/${id}`);
      }
    },
    [user, userPublic, isAdmin, canManageListings, maxExistingCodeNumber]
  );

  const createProperty = useCallback(
    async (input: PropertyFormInput): Promise<string> => {
      const result = await createPropertyWithCode(input);
      return result.id;
    },
    [createPropertyWithCode]
  );

  const updateProperty = useCallback(
    async (propertyId: string, input: PropertyFormInput): Promise<void> => {
      if (!user) throw new Error('กรุณาเข้าสู่ระบบด้วย Gmail ก่อนแก้ไขประกาศ');
      if (!canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถแก้ไขประกาศได้');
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

      const cleanDeedImageUrls = (input.deedImageUrls ?? [])
        .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
        .filter((u) => u.length > 0)
        .slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount);
      const deedPublic = Boolean(input.deedPublic);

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
        const propertyRef = doc(db, 'properties', propertyId);
        const counterRef = doc(db, 'counters', 'propertyCode');

        await runTransaction(db, async (tx) => {
          const propSnap = await tx.get(propertyRef);
          const existingCode =
            propSnap.exists() && typeof propSnap.data().productCode === 'string'
              ? propSnap.data().productCode.trim()
              : '';

          let allocatedCode: string | null = null;
          if (!existingCode) {
            const counterSnap = await tx.get(counterRef);
            const nextNum =
              counterSnap.exists() && typeof counterSnap.data().lastNumber === 'number'
                ? counterSnap.data().lastNumber + 1
                : Math.max(1, maxExistingCodeNumber + 1);
            allocatedCode = formatProductCode(nextNum);

            if (counterSnap.exists()) {
              tx.update(counterRef, {
                lastNumber: nextNum,
                updatedAt: serverTimestamp(),
              });
            } else {
              tx.set(counterRef, {
                lastNumber: nextNum,
                updatedAt: serverTimestamp(),
              });
            }
          }

          const hasValidPricePerRai =
            typeof input.pricePerRai === 'number' &&
            Number.isFinite(input.pricePerRai) &&
            input.pricePerRai > 0;

          const safeBedrooms = Math.min(
            Math.max(0, Math.round(Number(input.bedrooms) || 0)),
            PROPERTY_LIMITS.roomMax
          );
          const parsedAreaSqm = Number(input.areaSqm);
          const safeAreaSqm =
            Number.isFinite(parsedAreaSqm) && parsedAreaSqm > 0
              ? Math.min(parsedAreaSqm, PROPERTY_LIMITS.areaMax)
              : 0;
          if (safeAreaSqm <= 0 && safeBedrooms <= 0) {
            throw new Error(
              'กรุณาระบุพื้นที่ใช้สอยที่มากกว่า 0 ตร.ม. หรือระบุจำนวนห้องนอนอย่างน้อย 1 ห้อง'
            );
          }

          tx.update(propertyRef, {
            ...(allocatedCode ? { productCode: allocatedCode } : {}),
            sellerName: sanitizeText(input.sellerName, PROPERTY_LIMITS.sellerNameMax),
            title: sanitizeText(input.title, PROPERTY_LIMITS.titleMax),
            description: sanitizeText(input.description, PROPERTY_LIMITS.descriptionMax),
            propertyType: input.propertyType,
            listingType: input.listingType,
            status: input.status,
            visibility: input.visibility,
            price: Math.min(Math.max(0, Math.round(input.price)), PROPERTY_LIMITS.priceMax),
            ...(hasValidPricePerRai
              ? {
                  pricePerRai: Math.min(
                    Math.max(1, Math.round(input.pricePerRai!)),
                    PROPERTY_LIMITS.priceMax
                  ),
                }
              : input.pricePerRai === null
              ? { pricePerRai: deleteField() }
              : {}),
            areaSqm: safeAreaSqm,
            landSqw: Math.min(Math.max(0, Number(input.landSqw)), PROPERTY_LIMITS.areaMax),
            bedrooms: safeBedrooms,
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
            deedImageUrls: deedPublic ? cleanDeedImageUrls : [],
            deedPublic,
            highlights: cleanHighlights,
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'properties', propertyId, 'private', 'deed'), {
            deedImageUrls: cleanDeedImageUrls,
            updatedAt: serverTimestamp(),
          });

          if (
            isAdmin &&
            (input.ownerContactName !== undefined ||
              input.ownerContactPhone !== undefined ||
              input.adminNotes !== undefined ||
              input.adminImageUrls !== undefined)
          ) {
            const cleanOwnerContactName = sanitizeText(
              input.ownerContactName ?? '',
              PROPERTY_LIMITS.ownerContactNameMax
            );
            const cleanOwnerContactPhone = sanitizeText(
              input.ownerContactPhone ?? '',
              PROPERTY_LIMITS.ownerContactPhoneMax
            );
            const cleanAdminNotes = sanitizeText(input.adminNotes ?? '', PROPERTY_LIMITS.adminNotesMax);
            const cleanAdminImageUrls = (input.adminImageUrls ?? [])
              .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
              .filter((u) => u.length > 0)
              .slice(0, PROPERTY_LIMITS.adminImageUrlsMaxCount);
            tx.set(doc(db, 'properties', propertyId, 'admin', 'secret'), {
              ownerContactName: cleanOwnerContactName,
              ownerContactPhone: cleanOwnerContactPhone,
              adminNotes: cleanAdminNotes,
              adminImageUrls: cleanAdminImageUrls,
              updatedAt: serverTimestamp(),
            });
          }
        });
        deedCacheRef.current.set(propertyId, cleanDeedImageUrls);
        if (
          isAdmin &&
          (input.ownerContactName !== undefined ||
            input.ownerContactPhone !== undefined ||
            input.adminNotes !== undefined ||
            input.adminImageUrls !== undefined)
        ) {
          adminSecretCacheRef.current.delete(propertyId);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}`);
      }
    },
    [user, isAdmin, canManageListings, maxExistingCodeNumber]
  );

  const updatePropertyLocation = useCallback(
    async (propertyId: string, latitude: number, longitude: number): Promise<void> => {
      if (!user || !canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถบันทึกพิกัดแผนที่ได้');
      }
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
    [user, canManageListings]
  );

  const updatePropertyStatus = useCallback(
    async (propertyId: string, status: PropertyStatus): Promise<void> => {
      if (!user || !canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถเปลี่ยนสถานะประกาศได้');
      }
      try {
        await updateDoc(doc(db, 'properties', propertyId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}`);
      }
    },
    [user, canManageListings]
  );

  const bulkUpdatePropertyStatus = useCallback(
    async (propertyIds: string[], status: PropertyStatus): Promise<number> => {
      if (!user || !isAdmin) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถเปลี่ยนสถานะหลายรายการพร้อมกันได้');
      }
      const uniqueIds = Array.from(
        new Set(propertyIds.filter((id) => typeof id === 'string' && VALID_ID_REGEX.test(id)))
      );
      if (uniqueIds.length === 0) return 0;

      const CHUNK_SIZE = 450;
      try {
        for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
          const chunk = uniqueIds.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          for (const propertyId of chunk) {
            batch.update(doc(db, 'properties', propertyId), {
              status,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
        return uniqueIds.length;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'properties/bulkStatus');
      }
    },
    [user, isAdmin]
  );

  const getPrivateDeedImages = useCallback(
    async (propertyId: string): Promise<string[]> => {
      if (!user || !canManageListings || !VALID_ID_REGEX.test(propertyId)) return [];
      if (deedCacheRef.current.has(propertyId)) {
        return deedCacheRef.current.get(propertyId) ?? [];
      }
      try {
        const snap = await getDoc(doc(db, 'properties', propertyId, 'private', 'deed'));
        if (!snap.exists()) {
          deedCacheRef.current.set(propertyId, []);
          return [];
        }
        const data = snap.data() as { deedImageUrls?: unknown };
        if (!Array.isArray(data.deedImageUrls)) {
          deedCacheRef.current.set(propertyId, []);
          return [];
        }
        const result = data.deedImageUrls
          .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
          .slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount);
        deedCacheRef.current.set(propertyId, result);
        return result;
      } catch {
        return [];
      }
    },
    [user, canManageListings]
  );

  const updatePropertyVisibility = useCallback(
    async (propertyId: string, visibility: VisibilityType): Promise<void> => {
      if (!user || !canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถเปิด/ปิดการแสดงผลประกาศได้');
      }
      try {
        await updateDoc(doc(db, 'properties', propertyId), {
          visibility,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}`);
      }
    },
    [user, canManageListings]
  );

  const updateDeedPublic = useCallback(
    async (
      property: PropertyListing,
      deedPublic: boolean,
      resolvedDeedImages?: string[]
    ): Promise<void> => {
      if (!user || !canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถเปิด/ปิดการแสดงรูปโฉนดได้');
      }
      let finalDeedImages = (resolvedDeedImages ?? [])
        .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
        .filter((u) => u.length > 0)
        .slice(0, PROPERTY_LIMITS.deedImageUrlsMaxCount);

      if (finalDeedImages.length === 0) {
        const fromPrivate = await getPrivateDeedImages(property.id);
        const fromPublic = Array.isArray(property.deedImageUrls)
          ? property.deedImageUrls.filter((u) => typeof u === 'string' && u.trim().length > 0)
          : [];
        finalDeedImages = (fromPrivate.length > 0 ? fromPrivate : fromPublic).slice(
          0,
          PROPERTY_LIMITS.deedImageUrlsMaxCount
        );
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'properties', property.id), {
          deedPublic,
          deedImageUrls: deedPublic ? finalDeedImages : [],
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'properties', property.id, 'private', 'deed'), {
          deedImageUrls: finalDeedImages,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        deedCacheRef.current.set(property.id, finalDeedImages);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${property.id}`);
      }
    },
    [user, canManageListings, getPrivateDeedImages]
  );

  const getAdminProjectSecret = useCallback(
    async (propertyId: string): Promise<PropertyAdminSecret | null> => {
      if (!user || !isAdmin || !VALID_ID_REGEX.test(propertyId)) return null;
      if (adminSecretCacheRef.current.has(propertyId)) {
        return adminSecretCacheRef.current.get(propertyId) ?? null;
      }
      try {
        const snap = await getDoc(doc(db, 'properties', propertyId, 'admin', 'secret'));
        if (!snap.exists()) {
          adminSecretCacheRef.current.set(propertyId, null);
          return null;
        }
        const data = snap.data() as {
          ownerContactName?: unknown;
          ownerContactPhone?: unknown;
          adminNotes?: unknown;
          adminImageUrls?: unknown;
          updatedAt?: PropertyAdminSecret['updatedAt'];
        };
        const parsed: PropertyAdminSecret = {
          ownerContactName: typeof data.ownerContactName === 'string' ? data.ownerContactName : '',
          ownerContactPhone:
            typeof data.ownerContactPhone === 'string' ? data.ownerContactPhone : '',
          adminNotes: typeof data.adminNotes === 'string' ? data.adminNotes : '',
          adminImageUrls: Array.isArray(data.adminImageUrls)
            ? data.adminImageUrls
                .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
                .slice(0, PROPERTY_LIMITS.adminImageUrlsMaxCount)
            : [],
          updatedAt: data.updatedAt,
        };
        adminSecretCacheRef.current.set(propertyId, parsed);
        return parsed;
      } catch {
        return null;
      }
    },
    [user, isAdmin]
  );

  const saveAdminProjectSecret = useCallback(
    async (
      propertyId: string,
      adminNotes: string,
      adminImageUrls: string[],
      ownerContactName = '',
      ownerContactPhone = ''
    ): Promise<void> => {
      if (!user || !isAdmin) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถจัดการข้อมูลพิเศษนี้ได้');
      }
      if (!VALID_ID_REGEX.test(propertyId)) {
        throw new Error('รหัสประกาศไม่ถูกต้อง');
      }
      const cleanOwnerName = sanitizeText(ownerContactName, PROPERTY_LIMITS.ownerContactNameMax);
      const cleanOwnerPhone = sanitizeText(ownerContactPhone, PROPERTY_LIMITS.ownerContactPhoneMax);
      const cleanNotes = sanitizeText(adminNotes, PROPERTY_LIMITS.adminNotesMax);
      const cleanImages = adminImageUrls
        .map((u) => sanitizeText(u, PROPERTY_LIMITS.imageUrlMax))
        .filter((u) => u.length > 0)
        .slice(0, PROPERTY_LIMITS.adminImageUrlsMaxCount);
      try {
        await setDoc(doc(db, 'properties', propertyId, 'admin', 'secret'), {
          ownerContactName: cleanOwnerName,
          ownerContactPhone: cleanOwnerPhone,
          adminNotes: cleanNotes,
          adminImageUrls: cleanImages,
          updatedAt: serverTimestamp(),
        });
        adminSecretCacheRef.current.set(propertyId, {
          ownerContactName: cleanOwnerName,
          ownerContactPhone: cleanOwnerPhone,
          adminNotes: cleanNotes,
          adminImageUrls: cleanImages,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `properties/${propertyId}/admin/secret`);
      }
    },
    [user, isAdmin]
  );

  const deleteProperty = useCallback(
    async (propertyId: string): Promise<void> => {
      if (!user || !canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถลบประกาศได้');
      }
      try {
        const batch = writeBatch(db);
        if (isAdmin) {
          batch.delete(doc(db, 'properties', propertyId, 'admin', 'secret'));
        }
        batch.delete(doc(db, 'properties', propertyId, 'private', 'deed'));
        batch.delete(doc(db, 'properties', propertyId));
        await batch.commit();
        deedCacheRef.current.delete(propertyId);
        adminSecretCacheRef.current.delete(propertyId);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `properties/${propertyId}`);
      }
    },
    [user, isAdmin, canManageListings]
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
    async (
      inquiryId: string,
      status: InquiryStatus,
      confirmation?: InquiryConfirmationInput,
      completion?: InquiryCompletionInput
    ): Promise<void> => {
      if (!user) return;
      try {
        if (status === 'completed' || completion) {
          const cleanName = sanitizeText(
            completion?.completedByName ?? '',
            INQUIRY_LIMITS.completedByNameMax
          );
          if (cleanName.length < INQUIRY_LIMITS.completedByNameMin) {
            throw new Error('กรุณาระบุชื่อ Agent หรือพนักงานผู้ดูแลการเข้าชมเสร็จสิ้น');
          }
          const cleanRole = sanitizeText(
            completion?.completedByRole ?? '',
            INQUIRY_LIMITS.completedByRoleMax
          );
          const cleanPhone = sanitizeText(
            completion?.completedByPhone ?? '',
            INQUIRY_LIMITS.completedByPhoneMax
          );
          const cleanNote = sanitizeText(
            completion?.completionNote ?? '',
            INQUIRY_LIMITS.completionNoteMax
          );

          await updateDoc(doc(db, 'inquiries', inquiryId), {
            status,
            completedByUid: user.uid,
            completedByName: cleanName,
            completedByRole: cleanRole,
            completedByPhone: cleanPhone,
            completionNote: cleanNote,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        if (status === 'confirmed' || confirmation) {
          const cleanName = sanitizeText(
            confirmation?.confirmedByName ?? '',
            INQUIRY_LIMITS.confirmedByNameMax
          );
          if (cleanName.length < INQUIRY_LIMITS.confirmedByNameMin) {
            throw new Error('กรุณาระบุชื่อ Agent หรือพนักงานผู้ยืนยันนัดหมาย');
          }
          const cleanRole = sanitizeText(
            confirmation?.confirmedByRole ?? '',
            INQUIRY_LIMITS.confirmedByRoleMax
          );
          const cleanPhone = sanitizeText(
            confirmation?.confirmedByPhone ?? '',
            INQUIRY_LIMITS.confirmedByPhoneMax
          );
          const cleanNote = sanitizeText(
            confirmation?.confirmationNote ?? '',
            INQUIRY_LIMITS.confirmationNoteMax
          );
          const cleanDate = confirmation?.preferredDate
            ? sanitizeText(confirmation.preferredDate, INQUIRY_LIMITS.preferredDateMax)
            : '';

          await updateDoc(doc(db, 'inquiries', inquiryId), {
            status,
            ...(cleanDate.length >= INQUIRY_LIMITS.preferredDateMin
              ? { preferredDate: cleanDate }
              : {}),
            confirmedByUid: user.uid,
            confirmedByName: cleanName,
            confirmedByRole: cleanRole,
            confirmedByPhone: cleanPhone,
            confirmationNote: cleanNote,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        await updateDoc(doc(db, 'inquiries', inquiryId), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes('กรุณาระบุชื่อ Agent')) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, `inquiries/${inquiryId}`);
      }
    },
    [user]
  );

  const updateInquiryDate = useCallback(
    async (
      inquiryId: string,
      preferredDate: string,
      confirmation?: InquiryConfirmationInput,
      nextStatus?: 'confirmed' | 'waiting'
    ): Promise<void> => {
      if (!user) return;
      if (!canManageListings) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) หรือนายหน้า (Agent) เท่านั้นที่สามารถเปลี่ยนวันนัดชมได้');
      }
      const cleanDate = sanitizeText(preferredDate, INQUIRY_LIMITS.preferredDateMax);
      if (cleanDate.length < INQUIRY_LIMITS.preferredDateMin) {
        throw new Error('กรุณาเลือกวันที่นัดหมายที่ถูกต้อง');
      }
      try {
        if (confirmation) {
          const cleanName = sanitizeText(
            confirmation.confirmedByName ?? '',
            INQUIRY_LIMITS.confirmedByNameMax
          );
          if (cleanName.length < INQUIRY_LIMITS.confirmedByNameMin) {
            throw new Error('กรุณาระบุชื่อ Agent หรือพนักงานผู้ยืนยันการเปลี่ยนวันนัด');
          }
          const cleanRole = sanitizeText(
            confirmation.confirmedByRole ?? '',
            INQUIRY_LIMITS.confirmedByRoleMax
          );
          const cleanPhone = sanitizeText(
            confirmation.confirmedByPhone ?? '',
            INQUIRY_LIMITS.confirmedByPhoneMax
          );
          const cleanNote = sanitizeText(
            confirmation.confirmationNote ?? '',
            INQUIRY_LIMITS.confirmationNoteMax
          );

          await updateDoc(doc(db, 'inquiries', inquiryId), {
            ...(nextStatus ? { status: nextStatus } : {}),
            preferredDate: cleanDate,
            confirmedByUid: user.uid,
            confirmedByName: cleanName,
            confirmedByRole: cleanRole,
            confirmedByPhone: cleanPhone,
            confirmationNote: cleanNote,
            updatedAt: serverTimestamp(),
          });
          return;
        }

        await updateDoc(doc(db, 'inquiries', inquiryId), {
          preferredDate: cleanDate,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message.includes('กรุณาระบุชื่อ Agent') ||
            error.message.includes('กรุณาเลือกวันที่นัดหมาย'))
        ) {
          throw error;
        }
        handleFirestoreError(error, OperationType.UPDATE, `inquiries/${inquiryId}`);
      }
    },
    [user, canManageListings]
  );

  const updateUserRole = useCallback(
    async (targetUid: string, nextRole: AssignableRole): Promise<void> => {
      if (!user || !isAdmin) {
        throw new Error('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถกำหนดสิทธิ์ผู้ใช้ได้');
      }
      if (!VALID_ID_REGEX.test(targetUid)) {
        throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
      }
      if (targetUid === user.uid && isPrimaryAdmin) {
        throw new Error('ไม่สามารถเปลี่ยนสิทธิ์ของ Admin หลักได้');
      }

      const targetIsCurrentCoAdmin = coAdminUid === targetUid;
      if ((nextRole === 'admin' || targetIsCurrentCoAdmin) && !isPrimaryAdmin) {
        throw new Error('เฉพาะ Admin หลักเท่านั้นที่สามารถแต่งตั้งหรือถอดถอน Admin คนที่ 2 ได้');
      }
      if (nextRole === 'admin' && coAdminUid && coAdminUid !== targetUid) {
        throw new Error('ระบบรองรับ Admin สูงสุด 2 คนเท่านั้น กรุณาลดสิทธิ์ Admin คนที่ 2 คนปัจจุบันก่อนแต่งตั้งคนใหม่');
      }

      try {
        if (nextRole === 'admin') {
          const batch = writeBatch(db);
          batch.update(doc(db, 'users', targetUid), {
            role: 'admin',
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'admins', 'coAdmin'), {
            uid: targetUid,
            assignedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
        } else if (targetIsCurrentCoAdmin) {
          const batch = writeBatch(db);
          batch.update(doc(db, 'users', targetUid), {
            role: nextRole,
            updatedAt: serverTimestamp(),
          });
          batch.delete(doc(db, 'admins', 'coAdmin'));
          await batch.commit();
        } else {
          await updateDoc(doc(db, 'users', targetUid), {
            role: nextRole,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${targetUid}`);
      }
    },
    [user, isAdmin, isPrimaryAdmin, coAdminUid]
  );

  return {
    properties,
    nextProductCode,
    favorites,
    buyerInquiries,
    sellerInquiries,
    managedUsers,
    loadingUsers,
    loadingProperties,
    isSeeding,
    seedStarterCatalog,
    createProperty,
    createPropertyWithCode,
    updateProperty,
    updatePropertyLocation,
    updatePropertyStatus,
    bulkUpdatePropertyStatus,
    updatePropertyVisibility,
    updateDeedPublic,
    getPrivateDeedImages,
    getAdminProjectSecret,
    saveAdminProjectSecret,
    deleteProperty,
    toggleFavorite,
    createInquiry,
    updateInquiryStatus,
    updateInquiryDate,
    updateUserRole,
    USER_LIMITS,
  };
}
