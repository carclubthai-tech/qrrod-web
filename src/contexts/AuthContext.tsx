import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, getFriendlyFirestoreError, googleProvider } from '../lib/firebase';
import {
  getActiveClubId,
  getSavedClubIds,
  removeSavedClubId,
  saveClubId,
  setActiveClubId as persistActiveClubId,
} from '../lib/storage';
import { normalizeClubId, type CarRecord } from '../types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  myCars: CarRecord[];
  activeCar: CarRecord | null;
  loadingCars: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  refreshMyCars: (extraClubId?: string) => Promise<CarRecord[]>;
  selectActiveClub: (clubId: string) => void;
  registerLocalCar: (car: CarRecord) => void;
  removeLocalCar: (clubId: string) => void;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [myCars, setMyCars] = useState<CarRecord[]>([]);
  const [activeClubId, setActiveClubIdState] = useState<string | null>(null);
  const [loadingCars, setLoadingCars] = useState(false);

  const loadOwnedCars = useCallback(async (currentUser: User, extraClubId?: string): Promise<CarRecord[]> => {
    setLoadingCars(true);
    try {
      const saved = getSavedClubIds(currentUser.uid);
      const candidates = new Set<string>(saved);
      if (extraClubId) {
        const normalized = normalizeClubId(extraClubId);
        if (normalized) candidates.add(normalized);
      }

      const owned: CarRecord[] = [];
      // Strictly use getDoc per clubId because rules forbid listing the cars collection
      await Promise.all(
        Array.from(candidates).map(async (clubId) => {
          try {
            const snap = await getDoc(doc(db, 'cars', clubId));
            if (snap.exists()) {
              const data = snap.data() as CarRecord;
              if (data.ownerUid === currentUser.uid) {
                owned.push({ ...data, clubId: data.clubId || clubId });
                saveClubId(currentUser.uid, clubId);
              }
            }
          } catch {
            // Skip unreadable or missing entries silently
          }
        }),
      );

      owned.sort((a, b) => a.clubId.localeCompare(b.clubId));
      setMyCars(owned);

      const storedActive = getActiveClubId(currentUser.uid);
      const nextActive =
        (extraClubId && owned.find((c) => c.clubId === normalizeClubId(extraClubId))?.clubId) ||
        (storedActive && owned.find((c) => c.clubId === storedActive)?.clubId) ||
        owned[0]?.clubId ||
        null;

      setActiveClubIdState(nextActive);
      if (nextActive) {
        persistActiveClubId(currentUser.uid, nextActive);
      }
      return owned;
    } finally {
      setLoadingCars(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void loadOwnedCars(firebaseUser);
      } else {
        setMyCars([]);
        setActiveClubIdState(null);
      }
    });
    return unsub;
  }, [loadOwnedCars]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      return cred.user;
    } catch (err) {
      setAuthError(getFriendlyFirestoreError(err));
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const refreshMyCars = useCallback(
    async (extraClubId?: string) => {
      if (!user) return [];
      return loadOwnedCars(user, extraClubId);
    },
    [user, loadOwnedCars],
  );

  const selectActiveClub = useCallback(
    (clubId: string) => {
      const normalized = normalizeClubId(clubId);
      setActiveClubIdState(normalized);
      if (user) {
        persistActiveClubId(user.uid, normalized);
      }
    },
    [user],
  );

  const registerLocalCar = useCallback(
    (car: CarRecord) => {
      if (!user) return;
      saveClubId(user.uid, car.clubId);
      setMyCars((prev) => {
        const filtered = prev.filter((c) => c.clubId !== car.clubId);
        return [...filtered, car].sort((a, b) => a.clubId.localeCompare(b.clubId));
      });
      setActiveClubIdState(car.clubId);
      persistActiveClubId(user.uid, car.clubId);
    },
    [user],
  );

  const removeLocalCar = useCallback(
    (clubId: string) => {
      if (!user) return;
      const updatedIds = removeSavedClubId(user.uid, clubId);
      setMyCars((prev) => prev.filter((c) => c.clubId !== clubId));
      setActiveClubIdState((curr) => (curr === clubId ? updatedIds[0] ?? null : curr));
    },
    [user],
  );

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const activeCar = myCars.find((c) => c.clubId === activeClubId) ?? myCars[0] ?? null;

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        signingIn,
        authError,
        myCars,
        activeCar,
        loadingCars,
        signInWithGoogle,
        signOutUser,
        refreshMyCars,
        selectActiveClub,
        registerLocalCar,
        removeLocalCar,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
