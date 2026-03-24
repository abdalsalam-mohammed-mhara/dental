// Firebase Authentication Service
import { initializeApp } from 'firebase/app';
import {
    getAuth,
    setPersistence,
    browserLocalPersistence,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    sendPasswordResetEmail,
    updatePassword,
    updateProfile
} from 'firebase/auth';
import {
    doc,
    setDoc,
    getDoc,
    deleteDoc,
    serverTimestamp,
    collection,
    query,
    where,
    getDocs
} from 'firebase/firestore';
import { auth, db } from '../config/firebase';

// We need the config to initialize a secondary app for admin creating users
const firebaseConfig = {
    apiKey: "AIzaSyBmHHcRAad9pF0wlTxG9T9xG92q0CK-brU",
    authDomain: "hertz-dental-system.firebaseapp.com",
    projectId: "hertz-dental-system",
    storageBucket: "hertz-dental-system.firebasestorage.app",
    messagingSenderId: "630990645049",
    appId: "1:630990645049:web:195a301787e223ec7caae8"
};

// Initialize Secondary App for User Creation without login
const secondaryApp = initializeApp(firebaseConfig, "SecondaryInstance");
const secondaryAuth = getAuth(secondaryApp);

/**
 * Firebase Authentication Service
 * Multi-tenant authentication with custom claims
 */

class FirebaseAuthService {

    constructor() {
        this.currentUser = null;
        this.orgId = null;
        this.pendingOrgSelection = null; // Track selected org during login to prevent race conditions

        // Ensure persistence is set to local
        // (Moved to firebase.js for earlier initialization)

        // persistence is set to local at the end of file for safety
        console.log('[AuthService] Constructor - instance created');
    }

    /**
     * Get user data from Firestore
     */
    async getUserData(uid) {
        console.log('[AuthService] Fetching user data for:', uid);
        try {
            // First, we need to find which organization this user belongs to
            // This is a simple implementation - in production you'd want to index this

            // For now, we'll store a mapping in a separate collection
            const userMappingRef = doc(db, 'userMappings', uid);
            const mappingSnap = await getDoc(userMappingRef);

            if (!mappingSnap.exists()) {
                return { success: false, error: 'User mapping not found' };
            }

            const { orgId } = mappingSnap.data();

            // Now get the user data from the organization
            const userRef = doc(db, 'organizations', orgId, 'users', uid);
            const userSnap = await getDoc(userRef);

            if (userSnap.exists()) {
                return {
                    success: true,
                    data: {
                        ...userSnap.data(),
                        orgId
                    }
                };
            } else {
                console.warn('[AuthService] User data not found in Firestore for UID:', uid);
                return { success: false, error: 'User data not found' };
            }
        } catch (error) {
            console.error('Error getting user data:', error);

            // Critical: If network fails, try to return cached data
            const cached = localStorage.getItem('cachedUserData');
            if (cached) {
                const parsed = JSON.parse(cached);
                if (parsed.uid === uid) {
                    console.log('[AuthService] Returning cached user data due to fetch error');
                    return { success: true, data: parsed, fromCache: true };
                }
            }

            return { success: false, error: error.message };
        }
    }

    /**
     * Register new user
     * @param {string} orgId - Organization ID
     * @param {string} email - User email
     * @param {string} password - User password
     * @param {object} userData - Additional user data (displayName, role, permissions, etc.)
     */
    async register(orgId, email, password, userData) {
        try {
            // Create auth user
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const { uid } = userCredential.user;

            // Update profile
            if (userData.displayName) {
                await updateProfile(userCredential.user, {
                    displayName: userData.displayName
                });
            }

            // Create user document in organization
            const userRef = doc(db, 'organizations', orgId, 'users', uid);
            await setDoc(userRef, {
                uid,
                email,
                displayName: userData.displayName || '',
                username: userData.username || '',
                role: userData.role || 'employee',
                branchId: userData.branchId || null,
                permissions: userData.permissions || {},
                isActive: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });

            // Create user mapping
            const mappingRef = doc(db, 'userMappings', uid);
            await setDoc(mappingRef, {
                orgId,
                email,
                createdAt: serverTimestamp()
            });

            return { success: true, user: userCredential.user };
        } catch (error) {
            console.error('Error registering user:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Register new user without logging them in (Admin action)
     * @param {string} orgId - Organization ID
     * @param {string} email - User email
     * @param {string} password - User password
     * @param {object} userData - Additional user data (displayName, role, permissions, etc.)
     */
    async registerWithoutLogin(orgId, email, password, userData) {
        try {
            // Create auth user using secondary auth to prevent logging out the current admin
            const userCredential = await createUserWithEmailAndPassword(secondaryAuth, email, password);
            const { uid } = userCredential.user;

            // Secondary app won't affect the primary app's auth state.
            // We can sign out the secondary auth immediately just to be clean
            await signOut(secondaryAuth);

            // Create user document in organization
            const userRef = doc(db, 'organizations', orgId, 'users', uid);
            await setDoc(userRef, {
                uid,
                email,
                displayName: userData.displayName || '',
                username: userData.username || '',
                role: userData.role || 'employee',
                branchId: userData.branchId || null,
                permissions: userData.permissions || {},
                isActive: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });

            // Create user mapping
            const mappingRef = doc(db, 'userMappings', uid);
            await setDoc(mappingRef, {
                orgId,
                email,
                createdAt: serverTimestamp()
            });

            return { success: true, user: { uid, email } };
        } catch (error) {
            console.error('Error registering user without login:', error);
            // Translate Firebase error messages slightly for UI friendliness
            let errorMessage = error.message;
            if (error.code === 'auth/email-already-in-use') {
                errorMessage = 'البريد الإلكتروني مسجل مسبقاً.';
            } else if (error.code === 'auth/weak-password') {
                errorMessage = 'كلمة المرور ضعيفة جداً.';
            }
            return { success: false, error: errorMessage };
        }
    }

    /**
     * Login user by username instead of email
     * Particularly useful for staff/workers in a multi-tenant setup
     */
    async loginByUsername(username, password, orgId, branchId = null) {
        try {
            // 1. Find the user in the organization to get their email
            const usersRef = collection(db, 'organizations', orgId, 'users');
            let q = query(usersRef, where('username', '==', username));

            // If branchId is provided, strictly search for the user in that branch
            // Note: Users with no branchId are considered "global" to the clinic
            const querySnapshot = await getDocs(q);

            if (querySnapshot.empty) {
                return { success: false, error: 'اسم المستخدم غير موجود في هذه العيادة' };
            }

            const userDoc = querySnapshot.docs[0];
            const userData = userDoc.data();

            // Verify branch if specified
            if (branchId && userData.branchId && userData.branchId !== branchId) {
                return { success: false, error: 'هذا المستخدم غير مصرح له بالدخول لهذا الفرع' };
            }

            const email = userData.email;

            if (!email) {
                return { success: false, error: 'لم يتم العثور على بريد إلكتروني لهذا المستخدم' };
            }

            // 2. Login with the found email
            return this.login(email, password, orgId, branchId);
        } catch (error) {
            console.error('Error logging in by username:', error);
            return { success: false, error: 'حدث خطأ أثناء محاولة تسجيل الدخول' };
        }
    }

    /**
     * Login user
     * @param {string} email
     * @param {string} password
     * @param {string|null} selectedOrgId - If provided, verify user belongs to this org
     * @param {string|null} selectedBranchId - If provided, verify user belongs to this branch
     */
    async login(email, password, selectedOrgId = null, selectedBranchId = null) {
        try {
            // Set pending org selection to verify in onAuthChange
            this.pendingOrgSelection = selectedOrgId;

            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const { uid } = userCredential.user;

            let userData;

            if (selectedOrgId) {
                // User selected a specific org — verify they belong to it
                const userRef = doc(db, 'organizations', selectedOrgId, 'users', uid);
                const userSnap = await getDoc(userRef);

                if (!userSnap.exists()) {
                    await signOut(auth);
                    return { success: false, error: 'هذا المستخدم غير مسجل في هذه العيادة' };
                }

                const data = userSnap.data();

                // BRANCH VERIFICATION: 
                // If branch selection is provided, and the user has a specific branch assigned, 
                // they must match. Users with no branchId in Firestore are admins/global.
                if (selectedBranchId && data.branchId && data.branchId !== selectedBranchId) {
                    await signOut(auth);
                    return { success: false, error: 'عذراً، أنت غير مصرح لك بالدخول إلى هذا الفرع' };
                }

                userData = {
                    success: true,
                    data: {
                        ...data,
                        orgId: selectedOrgId,
                        // Override branchId with selection if user is global, or keep assigned branchId
                        branchId: data.branchId || selectedBranchId
                    }
                };
            } else {
                // No org selected — use userMappings fallback
                userData = await this.getUserData(uid);
            }

            if (!userData.success) {
                await signOut(auth);
                return { success: false, error: 'بيانات المستخدم غير موجودة' };
            }

            // Check if user is active
            if (!userData.data.isActive) {
                await signOut(auth);
                return { success: false, error: 'حساب المستخدم معطّل' };
            }

            // Store orgId for the session
            this.orgId = userData.data.orgId;
            localStorage.setItem('cachedUserData', JSON.stringify({
                uid: userCredential.user.uid,
                email: userCredential.user.email,
                ...userData.data
            }));

            // Update last login
            const userRef = doc(db, 'organizations', userData.data.orgId, 'users', uid);
            await setDoc(userRef, {
                lastLogin: serverTimestamp()
            }, { merge: true });

            return {
                success: true,
                user: {
                    uid: userCredential.user.uid,
                    email: userCredential.user.email,
                    ...userData.data
                }
            };
        } catch (error) {
            console.error('Error logging in:', error);

            let errorMessage = 'خطأ في تسجيل الدخول';
            if (error.code === 'auth/user-not-found') {
                errorMessage = 'البريد الإلكتروني غير مسجل';
            } else if (error.code === 'auth/wrong-password') {
                errorMessage = 'كلمة المرور غير صحيحة';
            } else if (error.code === 'auth/invalid-email') {
                errorMessage = 'البريد الإلكتروني غير صحيح';
            } else if (error.code === 'auth/too-many-requests') {
                errorMessage = 'تم تجاوز عدد المحاولات. حاول لاحقاً';
            }

            return { success: false, error: errorMessage };
        }
    }

    /**
     * Logout user
     */
    async logout() {
        try {
            await signOut(auth);
            this.currentUser = null;
            this.orgId = null;
            localStorage.removeItem('cachedUserData');
            return { success: true };
        } catch (error) {
            console.error('Error logging out:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Get current user
     */
    getCurrentUser() {
        return this.currentUser;
    }

    /**
     * Get current organization ID
     */
    getOrgId() {
        return this.orgId;
    }

    /**
     * Reset password
     */
    async resetPassword(email) {
        try {
            await sendPasswordResetEmail(auth, email);
            return { success: true };
        } catch (error) {
            console.error('Error sending password reset email:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Update user password
     */
    async updateUserPassword(newPassword) {
        try {
            const user = auth.currentUser;
            if (!user) {
                return { success: false, error: 'No user logged in' };
            }

            await updatePassword(user, newPassword);
            return { success: true };
        } catch (error) {
            console.error('Error updating password:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Delete user
     */
    async deleteUser(orgId, userId) {
        try {
            // Hard delete - remove user document and mapping
            const userRef = doc(db, 'organizations', orgId, 'users', userId);
            await deleteDoc(userRef);

            // Also remove user mapping
            const mappingRef = doc(db, 'userMappings', userId);
            await deleteDoc(mappingRef);

            return { success: true };
        } catch (error) {
            console.error('Error deleting user:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Check user permissions
     */
    hasPermission(permission) {
        if (!this.currentUser) return false;
        if (this.currentUser.role === 'owner' || this.currentUser.role === 'admin') return true;

        return this.currentUser.permissions?.[permission] === true;
    }

    /**
     * Listen to auth state changes
     */
    onAuthChange(callback) {
        console.log('[AuthService] Setting up onAuthChange listener');
        return onAuthStateChanged(auth, async (user) => {
            console.log('[AuthService] onAuthStateChanged fired:', user ? `User UID: ${user.uid}` : 'No User');
            if (user) {
                // If we have a pending org selection, verify it immediately
                if (this.pendingOrgSelection) {
                    console.log('[AuthService] Checking pendingOrgSelection:', this.pendingOrgSelection);
                    try {
                        const userMappingRef = doc(db, 'userMappings', user.uid);
                        const mappingSnap = await getDoc(userMappingRef);

                        if (mappingSnap.exists()) {
                            const { orgId } = mappingSnap.data();
                            if (orgId !== this.pendingOrgSelection) {
                                console.warn('[AuthService] Org mismatch! Expected:', this.pendingOrgSelection, 'Got:', orgId);
                                this.pendingOrgSelection = null;
                                await signOut(auth);
                                callback(null);
                                return;
                            }
                        }
                    } catch (err) {
                        console.warn('[AuthService] Error checking user mapping during pending check:', err);
                        // Don't log out if it's just a network error, let getUserData handle it
                    }
                }

                // Reset pending selection after successful check or if none present
                this.pendingOrgSelection = null;

                const userData = await this.getUserData(user.uid);
                if (userData.success) {
                    const fullUser = {
                        uid: user.uid,
                        email: user.email,
                        ...userData.data
                    };
                    this.currentUser = fullUser;
                    this.orgId = userData.data.orgId;
                    console.log('[AuthService] Session restored successfully for:', fullUser.username);
                    callback(fullUser);
                } else {
                    console.error('[AuthService] Failed to get user data for UID:', user.uid, userData.error);
                    // CRITICAL: If we can't get data, don't necessarily log out if it's a network error
                    // but on initialization, if we have no user data, the app can't function.
                    // For now, let's pass a minimal user if we have a cache
                    const cached = localStorage.getItem('cachedUserData');
                    if (cached) {
                        const parsed = JSON.parse(cached);
                        if (parsed.uid === user.uid) {
                            console.log('[AuthService] Using emergency cached user in onAuthChange');
                            callback(parsed);
                            return;
                        }
                    }
                    callback(null);
                }
            } else {
                this.pendingOrgSelection = null;
                callback(null);
            }
        });
    }
}

// Create singleton instance
const firebaseAuthService = new FirebaseAuthService();

export default firebaseAuthService;
