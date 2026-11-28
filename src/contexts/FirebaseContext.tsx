import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleCalendarProvider,
  googleProvider,
  googleSheetsProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  normalizeUserRole,
  sanitizeText,
  USER_LIMITS,
  type EffectiveRole,
  type UserPrivate,
  type UserPublic,
} from '../types/property';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'manokornsawangbun@gmail.com';

interface FirebaseContextValue {
  user: User | null;
  userPublic: UserPublic | null;
  userPrivate: UserPrivate | null;
  authReady: boolean;
  userRole: EffectiveRole;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  coAdminUid: string | null;
  isAgent: boolean;
  canManageListings: boolean;
  isSigningIn: boolean;
  isConnectingSheets: boolean;
  sheetsAccessToken: string | null;
  isConnectingCalendar: boolean;
  calendarAccessToken: string | null;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  connectGoogleSheets: () => Promise<string | null>;
  clearSheetsAccessToken: () => void;
  connectGoogleCalendar: () => Promise<string | null>;
  clearCalendarAccessToken: () => void;
  signOutUser: () => Promise<void>;
  updatePrivateContact: (phone: string, preferredProvince: string) => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue | undefined>(undefined);

// In-memory access token caches (never persisted to localStorage or sessionStorage)
let cachedSheetsAccessToken: string | null = null;
let cachedCalendarAccessToken: string | null = null;

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userPublic, setUserPublic] = useState<UserPublic | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [coAdminUid, setCoAdminUid] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isConnectingSheets, setIsConnectingSheets] = useState(false);
  const [sheetsAccessToken, setSheetsAccessToken] = useState<string | null>(
    cachedSheetsAccessToken
  );
  const [isConnectingCalendar, setIsConnectingCalendar] = useState(false);
  const [calendarAccessToken, setCalendarAccessToken] = useState<string | null>(
    cachedCalendarAccessToken
  );
  const [authError, setAuthError] = useState<string | null>(null);

  const ensureUserProfiles = useCallback(async (firebaseUser: User) => {
    const publicRef = doc(db, 'users', firebaseUser.uid);
    const privateRef = doc(db, 'users', firebaseUser.uid, 'private', 'info');

    const safeName = sanitizeText(
      firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'สมาชิก Mod-Property',
      USER_LIMITS.displayNameMax
    );
    const safePhoto = sanitizeText(firebaseUser.photoURL || '', USER_LIMITS.photoUrlMax);
    const safeEmail = sanitizeText(firebaseUser.email || '', 120);

    try {
      const publicSnap = await getDoc(publicRef);
      if (!publicSnap.exists()) {
        await setDoc(publicRef, {
          uid: firebaseUser.uid,
          displayName: safeName,
          photoURL: safePhoto,
          role: 'customer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(publicRef, {
          displayName: safeName,
          photoURL: safePhoto,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
    }

    try {
      const privateSnap = await getDoc(privateRef);
      if (!privateSnap.exists()) {
        await setDoc(privateRef, {
          uid: firebaseUser.uid,
          email: safeEmail,
          phone: '',
          preferredProvince: '',
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privateRef, {
          email: safeEmail,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/private/info`);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        cachedSheetsAccessToken = null;
        cachedCalendarAccessToken = null;
        setSheetsAccessToken(null);
        setCalendarAccessToken(null);
        setUserPublic(null);
        setUserPrivate(null);
        setCoAdminUid(null);
        setAuthReady(true);
        return;
      }

      setAuthReady(true);
      if (nextUser.emailVerified) {
        try {
          await ensureUserProfiles(nextUser);
        } catch (err) {
          console.error('Profile sync failed:', err);
        }
      }
    });

    return () => unsubscribe();
  }, [ensureUserProfiles]);

  useEffect(() => {
    if (!authReady || !user) return;

    const publicRef = doc(db, 'users', user.uid);
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');

    const unsubPublic = onSnapshot(
      publicRef,
      (snap) => {
        if (snap.exists()) {
          setUserPublic(snap.data() as UserPublic);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
    );

    const unsubPrivate = onSnapshot(
      privateRef,
      (snap) => {
        if (snap.exists()) {
          setUserPrivate(snap.data() as UserPrivate);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}/private/info`)
    );

    return () => {
      unsubPublic();
      unsubPrivate();
    };
  }, [authReady, user]);

  const isPrimaryAdmin = Boolean(
    user &&
      user.emailVerified &&
      user.email === BOOTSTRAPPED_ADMIN_EMAIL
  );

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setCoAdminUid(null);
      return;
    }
    const shouldCheckCoAdmin = isPrimaryAdmin || userPublic?.role === 'admin';
    if (!shouldCheckCoAdmin) {
      setCoAdminUid(null);
      return;
    }

    const coAdminRef = doc(db, 'admins', 'coAdmin');
    const unsubCoAdmin = onSnapshot(
      coAdminRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { uid?: unknown };
          setCoAdminUid(typeof data.uid === 'string' && data.uid.trim() ? data.uid : null);
        } else {
          setCoAdminUid(null);
        }
      },
      () => {
        setCoAdminUid(null);
      }
    );

    return () => unsubCoAdmin();
  }, [authReady, user, isPrimaryAdmin, userPublic?.role]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('คุณปิดหน้าต่างเข้าสู่ระบบ Google ก่อนดำเนินการเสร็จสิ้น');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('เบราว์เซอร์บล็อกป๊อปอัป กรุณาอนุญาตป๊อปอัปเพื่อเข้าสู่ระบบด้วย Gmail');
      } else {
        setAuthError('ไม่สามารถเข้าสู่ระบบด้วย Google ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const clearSheetsAccessToken = useCallback(() => {
    cachedSheetsAccessToken = null;
    setSheetsAccessToken(null);
  }, []);

  const connectGoogleSheets = useCallback(async (): Promise<string | null> => {
    setAuthError(null);
    setIsConnectingSheets(true);
    try {
      const result = await signInWithPopup(auth, googleSheetsProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('ไม่สามารถรับสิทธิ์เข้าถึง Google Sheets ได้ กรุณาลองใหม่อีกครั้ง');
      }
      cachedSheetsAccessToken = credential.accessToken;
      setSheetsAccessToken(credential.accessToken);
      return credential.accessToken;
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        throw new Error('คุณปิดหน้าต่างยืนยันสิทธิ์ Google ก่อนดำเนินการเสร็จสิ้น');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('เบราว์เซอร์บล็อกป๊อปอัป กรุณาอนุญาตป๊อปอัปเพื่อเชื่อมต่อ Google Sheets');
      }
      if (error instanceof Error && error.message) {
        throw error;
      }
      throw new Error('ไม่สามารถเชื่อมต่อกับ Google Sheets ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsConnectingSheets(false);
    }
  }, []);

  const clearCalendarAccessToken = useCallback(() => {
    cachedCalendarAccessToken = null;
    setCalendarAccessToken(null);
  }, []);

  const connectGoogleCalendar = useCallback(async (): Promise<string | null> => {
    setAuthError(null);
    setIsConnectingCalendar(true);
    try {
      const result = await signInWithPopup(auth, googleCalendarProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('ไม่สามารถรับสิทธิ์เข้าถึง Google Calendar ได้ กรุณาลองใหม่อีกครั้ง');
      }
      cachedCalendarAccessToken = credential.accessToken;
      setCalendarAccessToken(credential.accessToken);
      return credential.accessToken;
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        throw new Error('คุณปิดหน้าต่างยืนยันสิทธิ์ Google ก่อนดำเนินการเสร็จสิ้น');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('เบราว์เซอร์บล็อกป๊อปอัป กรุณาอนุญาตป๊อปอัปเพื่อเชื่อมต่อ Google Calendar');
      }
      if (error instanceof Error && error.message) {
        throw error;
      }
      throw new Error('ไม่สามารถเชื่อมต่อกับ Google Calendar ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setIsConnectingCalendar(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    cachedSheetsAccessToken = null;
    cachedCalendarAccessToken = null;
    setSheetsAccessToken(null);
    setCalendarAccessToken(null);
    await signOut(auth);
  }, []);

  const updatePrivateContact = useCallback(
    async (phone: string, preferredProvince: string) => {
      if (!user) return;
      const privateRef = doc(db, 'users', user.uid, 'private', 'info');
      try {
        await updateDoc(privateRef, {
          email: sanitizeText(user.email || '', 120),
          phone: sanitizeText(phone, USER_LIMITS.phoneMax),
          preferredProvince: sanitizeText(preferredProvince, USER_LIMITS.preferredProvinceMax),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/info`);
      }
    },
    [user]
  );

  const isCoAdmin = Boolean(
    user &&
      user.emailVerified &&
      !isPrimaryAdmin &&
      coAdminUid === user.uid
  );
  const isAdmin = isPrimaryAdmin || isCoAdmin;
  const isAgent = Boolean(
    user &&
      user.emailVerified &&
      !isAdmin &&
      userPublic?.role === 'agent'
  );
  const canManageListings = isAdmin || isAgent;
  const userRole: EffectiveRole = normalizeUserRole(userPublic?.role, isAdmin);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        userPublic,
        userPrivate,
        authReady,
        userRole,
        isAdmin,
        isPrimaryAdmin,
        coAdminUid,
        isAgent,
        canManageListings,
        isSigningIn,
        isConnectingSheets,
        sheetsAccessToken,
        isConnectingCalendar,
        calendarAccessToken,
        authError,
        clearAuthError: () => setAuthError(null),
        signInWithGoogle,
        connectGoogleSheets,
        clearSheetsAccessToken,
        connectGoogleCalendar,
        clearCalendarAccessToken,
        signOutUser,
        updatePrivateContact,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
