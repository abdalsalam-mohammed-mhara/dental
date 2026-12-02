// Firebase Service - Branch-Isolated Multi-Tenant Architecture
// كل فرع له بيانات منفصلة تماماً في Firebase
import {
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    limit,
    startAfter,
    Timestamp,
    serverTimestamp
} from 'firebase/firestore';
import { db } from '../config/firebase';
import firebaseAuthService from './firebaseAuthService';

// ==================== Helper Functions ====================

const generateId = () => {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
};

// Collections that are org-level (shared across branches)
const ORG_LEVEL_COLLECTIONS = ['users', 'branches', 'settings'];

// Collections that are branch-level (isolated per branch)
const BRANCH_LEVEL_COLLECTIONS = [
    'products', 'patients', 'invoices', 'expenses', 'categories',
    'suppliers', 'employees', 'assets', 'assetCategories',
    'bankAccounts', 'insuranceCompanies', 'inventoryLogs', 'maintenanceLogs',
    'appointments', 'returnedInvoices', 'rentals', 'stockMovements',
    'productTransfers', 'deliveryCompanies'
];

/**
 * Get the correct Firestore collection reference based on scope
 * - Org-level: organizations/{orgId}/{collection}
 * - Branch-level: organizations/{orgId}/branches/{branchId}/{collection}
 */
const getCollectionRef = (orgId, collectionName, branchId = null) => {
    if (ORG_LEVEL_COLLECTIONS.includes(collectionName)) {
        // Org-level collection
        return collection(db, 'organizations', orgId, collectionName);
    } else if (branchId) {
        // Branch-scoped collection
        return collection(db, 'organizations', orgId, 'branches', branchId, collectionName);
    } else {
        // Fallback: org-level (for cases without branchId)
        return collection(db, 'organizations', orgId, collectionName);
    }
};

/**
 * Get a document reference based on scope
 */
const getDocRef = (orgId, collectionName, docId, branchId = null) => {
    let docRef;
    // Special case: Root organization document is at organizations/{orgId}
    if (collectionName === 'organizations' && docId === orgId) {
        docRef = doc(db, 'organizations', orgId);
    } else if (ORG_LEVEL_COLLECTIONS.includes(collectionName)) {
        docRef = doc(db, 'organizations', orgId, collectionName, docId);
    } else if (branchId) {
        docRef = doc(db, 'organizations', orgId, 'branches', branchId, collectionName, docId);
    } else {
        docRef = doc(db, 'organizations', orgId, collectionName, docId);
    }

    // Debug log to verify path across devices
    console.log(`[Firebase] Target Path: ${docRef.path}`);
    return docRef;
};

/**
 * Convert Firestore timestamps to ISO strings
 */
const convertTimestamps = (data) => ({
    ...data,
    createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString() || data.updatedAt,
    nextPaymentDate: data.nextPaymentDate?.toDate?.()?.toISOString() || data.nextPaymentDate,
});

// ==================== Firebase Service ====================

export const firebaseService = {

    /**
     * Get all documents from a collection
     * @param {string} orgId - Organization ID
     * @param {string} collectionName - Collection name
     * @param {string|null} branchId - Branch ID (required for branch-level collections)
     */
    getAll: async (orgId, collectionName, branchId = null) => {
        try {
            const colRef = getCollectionRef(orgId, collectionName, branchId);
            console.log(`[firebaseService] Fetching ${collectionName} from path: ${colRef.path}`);

            const snapshot = await getDocs(colRef);
            const items = snapshot.docs.map(docSnap => ({
                id: docSnap.id,
                ...convertTimestamps(docSnap.data()),
            }));

            return { success: true, data: items };
        } catch (error) {
            console.error(`[Firebase] Error getting ${collectionName}:`, error);
            return { success: false, error: error.message, data: [] };
        }
    },

    /**
     * Get one document by ID
     */
    getOne: async (orgId, collectionName, docId, branchId = null) => {
        try {
            const docRef = getDocRef(orgId, collectionName, docId, branchId);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                return {
                    success: true,
                    data: {
                        id: docSnap.id,
                        ...convertTimestamps(docSnap.data()),
                    }
                };
            } else {
                return { success: false, error: "Document not found" };
            }
        } catch (error) {
            console.error(`[Firebase] Error getting document from ${collectionName}:`, error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Add new document with auto-generated ID
     */
    add: async (orgId, collectionName, data, branchId = null) => {
        try {
            const colRef = getCollectionRef(orgId, collectionName, branchId);
            const newDoc = {
                ...data,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };

            const docRef = await addDoc(colRef, newDoc);
            return { success: true, id: docRef.id };
        } catch (error) {
            console.error(`[Firebase] Error adding to ${collectionName}:`, error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Set document with specific ID (create or replace)
     */
    set: async (orgId, collectionName, docId, data, branchId = null) => {
        try {
            const docRef = getDocRef(orgId, collectionName, docId, branchId);
            const docData = {
                ...data,
                id: docId,
                updatedAt: serverTimestamp()
            };

            const docSnap = await getDoc(docRef);
            if (!docSnap.exists()) {
                docData.createdAt = serverTimestamp();
            }

            await setDoc(docRef, docData, { merge: true });
            return { success: true, id: docId };
        } catch (error) {
            console.error(`[Firebase] Error setting document in ${collectionName}:`, error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Update existing document
     */
    update: async (orgId, collectionName, docId, data, branchId = null) => {
        try {
            const docRef = getDocRef(orgId, collectionName, docId, branchId);
            const updateData = {
                ...data,
                updatedAt: serverTimestamp()
            };

            await updateDoc(docRef, updateData);
            return { success: true };
        } catch (error) {
            console.error(`[Firebase] Error updating ${collectionName}:`, error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Delete document
     */
    delete: async (orgId, collectionName, docId, branchId = null) => {
        try {
            const docRef = getDocRef(orgId, collectionName, docId, branchId);
            await deleteDoc(docRef);
            return { success: true };
        } catch (error) {
            console.error(`[Firebase] Error deleting from ${collectionName}:`, error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Query with multiple filters, ordering, and limits
     * @param {string} orgId 
     * @param {string} collectionName 
     * @param {Array} filters - Array of { field, operator, value }
     * @param {Object} options - { orderByField, orderDirection, limitCount }
     * @param {string|null} branchId 
     */
    query: async (orgId, collectionName, filters = [], options = {}, branchId = null) => {
        try {
            const colRef = getCollectionRef(orgId, collectionName, branchId);
            let q = colRef;

            // Apply filters
            if (Array.isArray(filters) && filters.length > 0) {
                const whereClauses = filters.map(f => where(f.field, f.operator, f.value));
                q = query(q, ...whereClauses);
            } else if (typeof filters === 'object' && filters.field) {
                // Backward compatibility for single filter object
                q = query(q, where(filters.field, filters.operator, filters.value));
            }

            // Apply ordering
            if (options.orderByField) {
                q = query(q, orderBy(options.orderByField, options.orderDirection || 'asc'));
            }

            // Apply pagination cursor
            if (options.lastVisible) {
                q = query(q, startAfter(options.lastVisible));
            }

            // Apply limit
            if (options.limitCount) {
                q = query(q, limit(options.limitCount));
            }

            const snapshot = await getDocs(q);
            const lastDoc = snapshot.docs[snapshot.docs.length - 1];

            const items = snapshot.docs.map(docSnap => ({
                id: docSnap.id,
                ...convertTimestamps(docSnap.data()),
            }));

            return {
                success: true,
                data: items,
                lastVisible: lastDoc || null
            };
        } catch (error) {
            console.error(`[Firebase] Error querying ${collectionName}:`, error);
            return { success: false, error: error.message, data: [] };
        }
    },

    // ==================== Settings (Org-Level) ====================

    settings: {
        get: async (orgId) => {
            try {
                const docRef = doc(db, 'organizations', orgId, 'settings', 'config');
                const docSnap = await getDoc(docRef);

                if (docSnap.exists()) {
                    return { success: true, data: docSnap.data() };
                } else {
                    return { success: true, data: {} };
                }
            } catch (error) {
                return { success: false, error: error.message };
            }
        },
        save: async (orgId, settings) => {
            try {
                const docRef = doc(db, 'organizations', orgId, 'settings', 'config');
                await setDoc(docRef, {
                    ...settings,
                    updatedAt: serverTimestamp()
                }, { merge: true });
                return { success: true };
            } catch (error) {
                return { success: false, error: error.message };
            }
        }
    },

    // ==================== Utility ====================

    /**
     * Check if a collection is branch-level
     */
    isBranchLevel: (collectionName) => {
        return BRANCH_LEVEL_COLLECTIONS.includes(collectionName);
    },

    /**
     * Check if a collection is org-level
     */
    isOrgLevel: (collectionName) => {
        return ORG_LEVEL_COLLECTIONS.includes(collectionName);
    },

    // ==================== Super Admin Operations (Root Level) ====================

    /**
     * Get all organizations
     */
    getAllOrganizations: async () => {
        try {
            const colRef = collection(db, 'organizations');
            const snapshot = await getDocs(colRef);
            return snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
        } catch (error) {
            console.error('[Firebase] Error getting all organizations:', error);
            return [];
        }
    },

    /**
     * Create a new organization and initialize its first branch with subscription data
     */
    createOrganization: async (orgId, orgData) => {
        try {
            const orgRef = doc(db, 'organizations', orgId);

            // Calculate next payment date (30 days from now)
            const nextPayment = new Date();
            nextPayment.setDate(nextPayment.getDate() + 30);

            const dataWithTime = {
                ...orgData,
                isActive: true, // Manual activation toggle
                phone: orgData.phone || '', // Owner phone number
                subscriptionStatus: 'active',
                subscriptionStartDate: serverTimestamp(),
                lastPaymentDate: serverTimestamp(),
                nextPaymentDate: Timestamp.fromDate(nextPayment),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            };

            await setDoc(orgRef, dataWithTime);

            // Auto-create branch_main with its own subscription
            const nextPaymentBranch = new Date();
            nextPaymentBranch.setDate(nextPaymentBranch.getDate() + 30);

            const branchRef = doc(db, 'organizations', orgId, 'branches', 'branch_main');
            await setDoc(branchRef, {
                id: 'branch_main',
                name: 'الفرع الرئيسي',
                isActive: true,
                subscriptionStatus: 'active',
                nextPaymentDate: Timestamp.fromDate(nextPaymentBranch),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });

            return { success: true };
        } catch (error) {
            console.error('[Firebase] Error creating organization:', error);
            return { success: false, error: error.message };
        }
    },

    /**
     * Update organization subscription (e.g., extend by 30 days)
     */
    extendSubscription: async (orgId, daysOrEndDate = 30) => {
        try {
            const orgRef = doc(db, 'organizations', orgId);
            const orgSnap = await getDoc(orgRef);

            if (!orgSnap.exists()) return { success: false, error: 'Organization not found' };

            let newExpiry;
            if (typeof daysOrEndDate === 'number') {
                const currentData = orgSnap.data();
                let startDate = new Date();
                const currentExpiry = currentData.nextPaymentDate?.toDate();
                if (currentExpiry && currentExpiry > new Date()) {
                    startDate = currentExpiry;
                }
                newExpiry = new Date(startDate);
                newExpiry.setDate(newExpiry.getDate() + daysOrEndDate);
            } else {
                newExpiry = new Date(daysOrEndDate);
            }

            await updateDoc(orgRef, {
                nextPaymentDate: Timestamp.fromDate(newExpiry),
                subscriptionStatus: 'active',
                lastPaymentDate: serverTimestamp(),
                updatedAt: serverTimestamp()
            });

            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    },

    /**
     * Toggle organization active status
     */
    toggleOrganizationStatus: async (orgId, isActive) => {
        try {
            const orgRef = doc(db, 'organizations', orgId);
            await updateDoc(orgRef, {
                isActive,
                updatedAt: serverTimestamp()
            });
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    },

    /**
     * Add a branch to an existing organization with its own subscription
     */
    createBranch: async (orgId, branchId, branchData) => {
        try {
            const nextPayment = new Date();
            nextPayment.setDate(nextPayment.getDate() + 30);

            const branchRef = doc(db, 'organizations', orgId, 'branches', branchId);
            await setDoc(branchRef, {
                ...branchData,
                id: branchId,
                isActive: true,
                subscriptionStatus: 'active',
                nextPaymentDate: Timestamp.fromDate(nextPayment),
                updatedAt: serverTimestamp(),
                createdAt: serverTimestamp()
            });
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    },

    /**
     * Toggle branch active status
     */
    toggleBranchStatus: async (orgId, branchId, isActive) => {
        try {
            const branchRef = doc(db, 'organizations', orgId, 'branches', branchId);
            await updateDoc(branchRef, {
                isActive,
                updatedAt: serverTimestamp()
            });
            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    },

    /**
     * Extend branch subscription (e.g., extend by 30 days)
     */
    extendBranchSubscription: async (orgId, branchId, daysOrEndDate = 30) => {
        try {
            const branchRef = doc(db, 'organizations', orgId, 'branches', branchId);
            const branchSnap = await getDoc(branchRef);

            if (!branchSnap.exists()) return { success: false, error: 'Branch not found' };

            let newExpiry;
            if (typeof daysOrEndDate === 'number') {
                const currentData = branchSnap.data();
                let startDate = new Date();
                const currentExpiry = currentData.nextPaymentDate?.toDate();
                if (currentExpiry && currentExpiry > new Date()) {
                    startDate = currentExpiry;
                }
                newExpiry = new Date(startDate);
                newExpiry.setDate(newExpiry.getDate() + daysOrEndDate);
            } else {
                newExpiry = new Date(daysOrEndDate);
            }

            await updateDoc(branchRef, {
                nextPaymentDate: Timestamp.fromDate(newExpiry),
                subscriptionStatus: 'active',
                updatedAt: serverTimestamp()
            });

            return { success: true };
        } catch (error) {
            return { success: false, error: error.message };
        }
    },

    /**
     * Get branches for a specific organization
     */
    getOrgBranches: async (orgId) => {
        try {
            const colRef = collection(db, 'organizations', orgId, 'branches');
            const snapshot = await getDocs(colRef);
            return snapshot.docs.map(d => ({
                id: d.id,
                ...d.data()
            }));
        } catch (error) {
            console.error('[Firebase] Error getting org branches:', error);
            return [];
        }
    },

    /**
     * Get all users for an organization (for employee login dropdown)
     * @param {string} orgId - Organization ID
     * @param {string|null} branchId - Optional branch filter
     */
    getOrgUsers: async (orgId, branchId = null) => {
        try {
            const colRef = collection(db, 'organizations', orgId, 'users');
            let q = colRef;

            if (branchId) {
                // Return users directly assigned to this branch OR global users (no branchId)
                // Note: Firestore doesn't support OR queries across different fields easily in 
                // a single simple check here without composite indexes or multiple queries.
                // We will fetch all and filter, or just query for the specific branch.
                // High security: query for the branch.
                q = query(colRef, where('branchId', '==', branchId));

                // We also want global users (admins etc) to appear in the list?
                // For "WorkerLogin", usually it's just the branch staff.
            }

            const snapshot = await getDocs(q);
            let users = snapshot.docs
                .map(d => ({
                    id: d.id,
                    username: d.data().username || d.data().displayName || '',
                    role: d.data().role || 'employee',
                    branchId: d.data().branchId || null,
                    isActive: d.data().isActive !== false
                }))
                .filter(u => u.isActive && u.role !== 'admin' && u.username);

            // If we didn't filter by branch in the query (due to OR complexity), filter now
            if (branchId) {
                // In a real app, global users (null branchId) might be allowed to log into any branch
                users = users.filter(u => u.branchId === branchId || !u.branchId);
            }

            return users;
        } catch (error) {
            console.error('[Firebase] Error getting org users:', error);
            return [];
        }
    },

    /**
     * Create administrative user for an organization
     */
    registerAdmin: async (orgId, email, password, userData) => {
        return firebaseAuthService.register(orgId, email, password, userData);
    }
};

export default firebaseService;
