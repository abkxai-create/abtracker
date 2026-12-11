import React, { createContext, useContext, useEffect, useRef, useState, ReactNode, useCallback } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  getRedirectResult,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  onSnapshot,
} from 'firebase/firestore';
import {
  auth,
  googleProvider,
  db,
  COLLECTIONS,
  testConnection,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { UserProfile, UserRole, UserApprovalStatus } from '../types';
import {
  FormattedAuthError,
  formatFirebaseAuthError,
  getCurrentHostname,
} from '../utils/authErrors';

const ROOT_ADMIN_EMAIL = 'abkxai@gmail.com';

export interface AuthUserIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

const toAuthUserIdentity = (fbUser: FirebaseUser | null): AuthUserIdentity | null => {
  if (!fbUser) return null;
  return {
    uid: fbUser.uid,
    email: fbUser.email ?? null,
    displayName: fbUser.displayName ?? null,
    photoURL: fbUser.photoURL ?? null,
  };
};

interface AuthContextType {
  currentUser: AuthUserIdentity | null;
  userProfile: UserProfile | null;
  loading: boolean;
  signingIn: boolean;
  profileLoading: boolean;
  authError: FormattedAuthError | null;
  profileError: FormattedAuthError | null;
  clearAuthError: () => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  allUsers: UserProfile[];
  pendingUsersCount: number;
  updateUserRole: (uid: string, role: UserRole) => Promise<void>;
  updateUserSalesperson: (uid: string, salespersonId: string, salespersonName: string) => Promise<void>;
  updateUserStatus: (uid: string, status: UserApprovalStatus) => Promise<void>;
  approveUser: (uid: string, role?: UserRole, salespersonId?: string, salespersonName?: string) => Promise<void>;
  rejectUser: (uid: string) => Promise<void>;
  removeUser: (uid: string) => Promise<void>;
  previewSalespersonId: string | null;
  previewSalespersonName: string | null;
  setPreviewSalesperson: (spId: string | null, spName?: string | null) => void;
  activeSalespersonId: string | undefined;
  activeSalespersonName: string | undefined;
  isSalespersonRole: boolean;
  isAdminRole: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<AuthUserIdentity | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<FormattedAuthError | null>(null);
  const [profileError, setProfileError] = useState<FormattedAuthError | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  // Admin preview switcher for testing salesperson view
  const [previewSalespersonId, setPreviewSalespersonId] = useState<string | null>(null);
  const [previewSalespersonName, setPreviewSalespersonName] = useState<string | null>(null);

  const activeUidRef = useRef<string | null>(null);
  const inFlightProfileLoadRef = useRef<Map<string, Promise<UserProfile>>>(new Map());

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  // Load or create user profile from Firestore upon Google sign-in (deduped per UID)
  const loadOrCreateUserProfile = useCallback(async (fbUser: AuthUserIdentity): Promise<UserProfile> => {
    const existingPromise = inFlightProfileLoadRef.current.get(fbUser.uid);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async (): Promise<UserProfile> => {
      const userDocRef = doc(db, COLLECTIONS.USERS, fbUser.uid);
      const userSnapshot = await getDoc(userDocRef);

      const now = new Date().toISOString();
      const cleanEmail = (fbUser.email || '').toLowerCase().trim();
      const isRootAdmin = cleanEmail === ROOT_ADMIN_EMAIL;

      if (userSnapshot.exists()) {
        const existingData = userSnapshot.data() as UserProfile;

        const effectiveRole: UserRole = isRootAdmin ? 'ADMIN' : (existingData.role || 'SALESPERSON');
        const effectiveStatus: UserApprovalStatus = isRootAdmin
          ? 'APPROVED'
          : (existingData.approvalStatus || 'PENDING');

        const updatedData: UserProfile = {
          ...existingData,
          name: existingData.name || fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
          email: fbUser.email || existingData.email || '',
          photoURL: fbUser.photoURL || existingData.photoURL || '',
          role: effectiveRole,
          approvalStatus: effectiveStatus,
          isFirstUser: isRootAdmin ? true : (existingData.isFirstUser ?? false),
          updatedAt: now,
        };

        const needsRootAdminSync =
          isRootAdmin &&
          (existingData.role !== 'ADMIN' ||
            existingData.approvalStatus !== 'APPROVED' ||
            existingData.isFirstUser !== true);

        const needsBasicSync =
          existingData.photoURL !== updatedData.photoURL ||
          existingData.email !== updatedData.email ||
          !existingData.name;

        if (needsRootAdminSync) {
          await updateDoc(userDocRef, {
            photoURL: updatedData.photoURL,
            email: updatedData.email,
            name: updatedData.name,
            role: 'ADMIN',
            approvalStatus: 'APPROVED',
            isFirstUser: true,
            updatedAt: now,
          });
        } else if (needsBasicSync) {
          // Only update safe profile metadata fields so Firestore rules on role/approvalStatus/isFirstUser are preserved
          updateDoc(userDocRef, {
            photoURL: updatedData.photoURL,
            email: updatedData.email,
            name: updatedData.name,
            updatedAt: now,
          }).catch((err) => {
            console.warn('Non-blocking profile metadata sync notice:', err);
          });
        }

        if (activeUidRef.current === fbUser.uid) {
          setUserProfile(updatedData);
        }
        return updatedData;
      }

      // New User Profile Creation
      const newProfile: UserProfile = {
        uid: fbUser.uid,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
        email: fbUser.email || '',
        photoURL: fbUser.photoURL || '',
        authMethod: 'GOOGLE',
        role: isRootAdmin ? 'ADMIN' : 'SALESPERSON',
        approvalStatus: isRootAdmin ? 'APPROVED' : 'PENDING',
        isFirstUser: isRootAdmin,
        createdAt: now,
        updatedAt: now,
      };

      await setDoc(userDocRef, newProfile);
      if (activeUidRef.current === fbUser.uid) {
        setUserProfile(newProfile);
      }
      return newProfile;
    })();

    inFlightProfileLoadRef.current.set(fbUser.uid, promise);
    try {
      return await promise;
    } finally {
      inFlightProfileLoadRef.current.delete(fbUser.uid);
    }
  }, []);

  // Test connection and capture any redirect sign-in errors on mount
  useEffect(() => {
    testConnection();
    getRedirectResult(auth).catch((err) => {
      console.error('Google redirect result error:', err);
      setAuthError(formatFirebaseAuthError(err, getCurrentHostname()));
    });
  }, []);

  // Listen to Auth State and subscribe to real-time self profile changes
  useEffect(() => {
    let unsubSelfProfile: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubSelfProfile) {
        unsubSelfProfile();
        unsubSelfProfile = null;
      }

      activeUidRef.current = fbUser?.uid ?? null;
      setCurrentUser(toAuthUserIdentity(fbUser));

      if (fbUser) {
        setAuthError(null);
        setProfileError(null);
        setProfileLoading(true);
        // Boot auth resolution is known once onAuthStateChanged fires
        setAuthLoading(false);

        try {
          await loadOrCreateUserProfile(fbUser);
          if (activeUidRef.current === fbUser.uid) {
            setProfileError(null);
          }
        } catch (err) {
          console.error('Failed to load or create profile:', err);
          if (activeUidRef.current === fbUser.uid) {
            setProfileError(formatFirebaseAuthError(err, getCurrentHostname()));
          }
        } finally {
          if (activeUidRef.current === fbUser.uid) {
            setProfileLoading(false);
          }
        }

        // Real-time listener on own profile doc so approvals trigger immediate entry
        if (activeUidRef.current === fbUser.uid) {
          try {
            const selfDocRef = doc(db, COLLECTIONS.USERS, fbUser.uid);
            unsubSelfProfile = onSnapshot(
              selfDocRef,
              (snap) => {
                if (snap.exists() && activeUidRef.current === fbUser.uid) {
                  const profile = snap.data() as UserProfile;
                  setUserProfile(profile);
                  setProfileError(null);
                }
              },
              (err) => {
                console.warn('Real-time self profile listener notice:', err.message);
                if (activeUidRef.current === fbUser.uid) {
                  setProfileError((prev) => prev || formatFirebaseAuthError(err, getCurrentHostname()));
                }
              }
            );
          } catch (err) {
            console.warn('Could not attach self profile listener:', err);
          }
        }
      } else {
        setUserProfile(null);
        setProfileError(null);
        setProfileLoading(false);
        setPreviewSalespersonId(null);
        setPreviewSalespersonName(null);
        setAuthLoading(false);
      }
    });

    return () => {
      unsubscribe();
      if (unsubSelfProfile) {
        unsubSelfProfile();
      }
    };
  }, [loadOrCreateUserProfile]);

  // Listen to Users collection in real-time for Admins
  useEffect(() => {
    if (!currentUser) {
      setAllUsers([]);
      return;
    }

    const cleanEmail = (currentUser.email || '').toLowerCase().trim();
    const isRootAdmin = cleanEmail === ROOT_ADMIN_EMAIL;
    const isProfileAdmin = userProfile?.role === 'ADMIN' && userProfile?.approvalStatus === 'APPROVED';

    if (!isRootAdmin && !isProfileAdmin) {
      setAllUsers([]);
      return;
    }

    try {
      const usersColRef = collection(db, COLLECTIONS.USERS);
      const unsub = onSnapshot(
        usersColRef,
        (snapshot) => {
          const users: UserProfile[] = [];
          snapshot.forEach((d) => {
            users.push(d.data() as UserProfile);
          });
          users.sort(
            (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
          );
          setAllUsers(users);

          const myUpdatedProfile = users.find((u) => u.uid === currentUser.uid);
          if (myUpdatedProfile) {
            setUserProfile(myUpdatedProfile);
          }
        },
        (error) => {
          console.warn('Users snapshot listener notice:', error.message);
        }
      );

      return () => unsub();
    } catch (err) {
      console.error('Error attaching users listener:', err);
    }
  }, [currentUser?.uid, currentUser?.email, userProfile?.role, userProfile?.approvalStatus]);

  /**
   * Primary Login: Google OAuth Popup (preserves AuthScreen mounted so errors remain visible)
   */
  const loginWithGoogle = async () => {
    setAuthError(null);
    setProfileError(null);
    setSigningIn(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        activeUidRef.current = result.user.uid;
        setProfileLoading(true);
        try {
          const identity = toAuthUserIdentity(result.user);
          if (identity) {
            await loadOrCreateUserProfile(identity);
          }
        } catch (profileErr) {
          console.error('Profile load error after Google sign-in:', profileErr);
          setProfileError(formatFirebaseAuthError(profileErr, getCurrentHostname()));
        } finally {
          setProfileLoading(false);
        }
      }
    } catch (err) {
      console.error('Google Sign-In Error:', err);
      const formatted = formatFirebaseAuthError(err, getCurrentHostname());
      setAuthError(formatted);
    } finally {
      setSigningIn(false);
    }
  };

  const logout = async () => {
    setSigningIn(false);
    setProfileLoading(false);
    setAuthError(null);
    setProfileError(null);
    try {
      await signOut(auth);
      activeUidRef.current = null;
      setUserProfile(null);
      setCurrentUser(null);
      setPreviewSalespersonId(null);
      setPreviewSalespersonName(null);
    } catch (err) {
      console.error('Sign out error:', err);
      setAuthError(formatFirebaseAuthError(err, getCurrentHostname()));
    }
  };

  const refreshProfile = async () => {
    if (!currentUser) return;
    setProfileLoading(true);
    setProfileError(null);
    try {
      await loadOrCreateUserProfile(currentUser);
    } catch (err) {
      console.error('Error refreshing profile:', err);
      setProfileError(formatFirebaseAuthError(err, getCurrentHostname()));
    } finally {
      setProfileLoading(false);
    }
  };

  const cleanEmail = (currentUser?.email || '').toLowerCase().trim();
  const isRootAdmin = cleanEmail === ROOT_ADMIN_EMAIL;
  const isAdminRole = isRootAdmin || (userProfile?.role === 'ADMIN' && userProfile?.approvalStatus === 'APPROVED');
  const isSalespersonRole = !isAdminRole && userProfile?.role === 'SALESPERSON';

  const assertAdmin = () => {
    if (!currentUser || !isAdminRole) {
      throw new Error('Administrator authorization is required for user management.');
    }
  };

  // Administrator: Update User Role (ADMIN, SALESPERSON, STAFF)
  const updateUserRole = async (uid: string, role: UserRole) => {
    assertAdmin();
    const docRef = doc(db, COLLECTIONS.USERS, uid);
    try {
      await updateDoc(docRef, { role, updatedAt: new Date().toISOString() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.USERS}/${uid}`);
    }
  };

  // Administrator: Link or Change Salesperson profile for a user
  const updateUserSalesperson = async (uid: string, salespersonId: string, salespersonName: string) => {
    assertAdmin();
    const docRef = doc(db, COLLECTIONS.USERS, uid);
    try {
      await updateDoc(docRef, {
        salespersonId: salespersonId || '',
        salespersonName: salespersonName || '',
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.USERS}/${uid}`);
    }
  };

  // Administrator: Update Approval Status (APPROVED, DISABLED, REJECTED, PENDING)
  const updateUserStatus = async (uid: string, status: UserApprovalStatus) => {
    assertAdmin();
    const docRef = doc(db, COLLECTIONS.USERS, uid);
    try {
      await updateDoc(docRef, { approvalStatus: status, updatedAt: new Date().toISOString() });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.USERS}/${uid}`);
    }
  };

  // Administrator: Approve User (sets approvalStatus to 'APPROVED', optional role & salesperson)
  const approveUser = async (
    uid: string,
    role?: UserRole,
    salespersonId?: string,
    salespersonName?: string
  ) => {
    assertAdmin();
    const docRef = doc(db, COLLECTIONS.USERS, uid);
    const updates: Partial<UserProfile> = {
      approvalStatus: 'APPROVED',
      updatedAt: new Date().toISOString(),
    };
    if (role) updates.role = role;
    if (salespersonId !== undefined) updates.salespersonId = salespersonId;
    if (salespersonName !== undefined) updates.salespersonName = salespersonName;
    try {
      await updateDoc(docRef, updates);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.USERS}/${uid}`);
    }
  };

  // Administrator: Reject User
  const rejectUser = async (uid: string) => {
    assertAdmin();
    const docRef = doc(db, COLLECTIONS.USERS, uid);
    try {
      await updateDoc(docRef, {
        approvalStatus: 'REJECTED',
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.USERS}/${uid}`);
    }
  };

  // Administrator: Remove User
  const removeUser = async (uid: string) => {
    assertAdmin();
    if (currentUser?.uid === uid) {
      throw new Error('Administrators cannot delete their own user document.');
    }
    const docRef = doc(db, COLLECTIONS.USERS, uid);
    try {
      await deleteDoc(docRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${COLLECTIONS.USERS}/${uid}`);
    }
  };

  // Administrator Preview Switcher (Allows Admins to preview salesperson project isolation)
  const setPreviewSalesperson = (spId: string | null, spName?: string | null) => {
    setPreviewSalespersonId(spId);
    setPreviewSalespersonName(spName || null);
  };

  const activeSalespersonId = isSalespersonRole
    ? userProfile?.salespersonId
    : previewSalespersonId || undefined;

  const activeSalespersonName = isSalespersonRole
    ? userProfile?.salespersonName
    : previewSalespersonName || (isAdminRole ? 'Administrator' : undefined);

  const pendingUsersCount = allUsers.filter((u) => u.approvalStatus === 'PENDING').length;

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading: authLoading,
        signingIn,
        profileLoading,
        authError,
        profileError,
        clearAuthError,
        loginWithGoogle,
        logout,
        refreshProfile,
        allUsers,
        pendingUsersCount,
        updateUserRole,
        updateUserSalesperson,
        updateUserStatus,
        approveUser,
        rejectUser,
        removeUser,
        previewSalespersonId,
        previewSalespersonName,
        setPreviewSalesperson,
        activeSalespersonId,
        activeSalespersonName,
        isSalespersonRole,
        isAdminRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
