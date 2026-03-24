import firebaseService from './firebaseService';
import firebaseAuthService from './firebaseAuthService';

const generateId = () => {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
};

const getTimestamp = () => new Date().toISOString();

const getCollection = (collectionName) => {
  try {
    const data = localStorage.getItem(collectionName);
    return data ? JSON.parse(data) : [];
  } catch (error) {
    console.error(`Error reading ${collectionName}:`, error);
    return [];
  }
};

const saveCollection = (collectionName, data) => {
  try {
    localStorage.setItem(collectionName, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error(`Error saving ${collectionName}:`, error);
    return false;
  }
};

// --- FIREBASE SYNC HELPERS ---
const getOrgId = () => {
  const authOrgId = firebaseAuthService.getOrgId();
  const storageOrgId = localStorage.getItem('currentOrgId');
  const finalOrgId = authOrgId || storageOrgId;
  if (!finalOrgId) {
    console.warn('[LocalStorage] getOrgId returned null! Auth:', authOrgId, 'Storage:', storageOrgId);
  }
  return finalOrgId;
};
const getActiveBranchId = () => localStorage.getItem('activeBranchId') || null;

// Map localStorage collection names → Firebase collection names
const localToFirebaseMap = {
  'customers': 'patients',
  'dental_clinic_bank_accounts': 'bankAccounts',
  'dental_clinic_insurance_companies': 'insuranceCompanies',
  'inventory_logs': 'inventoryLogs',
  'stock_movements': 'stockMovements',
  'product_transfers': 'productTransfers',
};

const toFirebaseName = (localName) => localToFirebaseMap[localName] || localName;

const getFinalBranchId = (collectionName, branchIdInput) => {
  const firebaseName = toFirebaseName(collectionName);
  const isBranchLevel = firebaseService.isBranchLevel(firebaseName);
  if (!isBranchLevel) return null;

  const branchId = branchIdInput || getActiveBranchId();
  return branchId || 'branch_main';
};

const syncToFirebaseAsync = async (operation, collectionName, id, data, branchIdInput) => {
  try {
    const orgId = getOrgId();
    if (!orgId) return; // No org assigned yet

    const firebaseName = toFirebaseName(collectionName);
    const finalBranchId = getFinalBranchId(collectionName, branchIdInput);

    if (operation === 'add' || operation === 'update' || operation === 'set') {
      const finalData = { ...data, id, branchId: finalBranchId || data?.branchId };
      const result = await firebaseService.set(orgId, firebaseName, id, finalData, finalBranchId);
      if (result.success) {
        console.log(`[Firebase Sync] ✅ ${operation} ${firebaseName}/${id} success.`);
      } else {
        console.error(`[Firebase Sync] ❌ ${operation} ${firebaseName}/${id} failed:`, result.error);
      }
    } else if (operation === 'delete') {
      const result = await firebaseService.delete(orgId, firebaseName, id, finalBranchId);
      if (result.success) {
        console.log(`[Firebase Sync] ✅ ${operation} ${firebaseName}/${id} success.`);
      } else {
        console.error(`[Firebase Sync] ❌ ${operation} ${firebaseName}/${id} failed:`, result.error);
      }
    }
  } catch (e) {
    console.warn(`[Firebase Sync] ${operation} ${collectionName}/${id} failed:`, e);
  }
};

export const localStorageService = {
  getAll: async (collectionName) => {
    try {
      const items = getCollection(collectionName);
      return { success: true, data: items };
    } catch (error) {
      console.error(`Error getting ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  getOne: async (collectionName, docId) => {
    try {
      const items = getCollection(collectionName);
      const item = items.find(i => i.id === docId);
      if (item) {
        return { success: true, data: item };
      } else {
        return { success: false, error: "Document not found" };
      }
    } catch (error) {
      console.error(`Error getting document from ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  add: async (collectionName, data) => {
    try {
      const items = getCollection(collectionName);
      const finalBranchId = getFinalBranchId(collectionName, data.branchId);
      const newItem = {
        ...data,
        id: generateId(),
        branchId: finalBranchId || data.branchId || null,
        createdAt: getTimestamp(),
        updatedAt: getTimestamp()
      };
      items.push(newItem);
      saveCollection(collectionName, items);

      // Sync to Firebase (Background)
      syncToFirebaseAsync('add', collectionName, newItem.id, newItem, newItem.branchId);

      return { success: true, id: newItem.id };
    } catch (error) {
      console.error(`Error adding to ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  set: async (collectionName, docId, data) => {
    try {
      const items = getCollection(collectionName);
      const index = items.findIndex(i => i.id === docId);

      const finalBranchId = getFinalBranchId(collectionName, data.branchId);
      const updatedItem = {
        ...data,
        id: docId,
        branchId: finalBranchId || data.branchId || null,
        updatedAt: getTimestamp()
      };

      if (index >= 0) {
        items[index] = { ...items[index], ...updatedItem };
      } else {
        updatedItem.createdAt = getTimestamp();
        items.push(updatedItem);
      }

      saveCollection(collectionName, items);

      // Sync to Firebase (Background)
      syncToFirebaseAsync('set', collectionName, docId, updatedItem, updatedItem.branchId);

      return { success: true, id: docId };
    } catch (error) {
      console.error(`Error setting document in ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  update: async (collectionName, docId, data) => {
    try {
      const items = getCollection(collectionName);
      const index = items.findIndex(i => i.id === docId);

      if (index >= 0) {
        const finalBranchId = getFinalBranchId(collectionName, data.branchId || items[index].branchId);
        items[index] = {
          ...items[index],
          ...data,
          id: docId,
          branchId: finalBranchId || items[index].branchId || null,
          updatedAt: getTimestamp()
        };
        saveCollection(collectionName, items);

        // Sync to Firebase (Background)
        syncToFirebaseAsync('update', collectionName, docId, items[index], items[index].branchId);

        return { success: true };
      } else {
        return { success: false, error: "Document not found" };
      }
    } catch (error) {
      console.error(`Error updating ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  delete: async (collectionName, docId) => {
    try {
      const items = getCollection(collectionName);

      // Get the item first to know its branchId
      const itemToDelete = items.find(i => i.id === docId);
      const branchIdForDelete = itemToDelete ? itemToDelete.branchId : null;

      const filteredItems = items.filter(i => i.id !== docId);

      if (filteredItems.length === items.length) {
        return { success: false, error: "Document not found" };
      }

      saveCollection(collectionName, filteredItems);

      // Sync to Firebase (Background)
      syncToFirebaseAsync('delete', collectionName, docId, null, branchIdForDelete);

      return { success: true };
    } catch (error) {
      console.error(`Error deleting from ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  getByBranch: async (collectionName, branchId) => {
    try {
      const items = getCollection(collectionName);
      const filtered = items.filter(item => item.branchId === branchId);
      return { success: true, data: filtered };
    } catch (error) {
      console.error(`Error getting ${collectionName} by branch:`, error);
      return { success: false, error: error.message };
    }
  },

  query: async (collectionName, field, operator, value) => {
    try {
      const items = getCollection(collectionName);
      let filtered = items;

      switch (operator) {
        case '==':
          filtered = items.filter(item => item[field] === value);
          break;
        case '!=':
          filtered = items.filter(item => item[field] !== value);
          break;
        case '>':
          filtered = items.filter(item => item[field] > value);
          break;
        case '>=':
          filtered = items.filter(item => item[field] >= value);
          break;
        case '<':
          filtered = items.filter(item => item[field] < value);
          break;
        case '<=':
          filtered = items.filter(item => item[field] <= value);
          break;
        case 'array-contains':
          filtered = items.filter(item => Array.isArray(item[field]) && item[field].includes(value));
          break;
        default:
          filtered = items;
      }

      return { success: true, data: filtered };
    } catch (error) {
      console.error(`Error querying ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  products: {
    getAll: async () => localStorageService.getAll('products'),
    getOne: async (id) => localStorageService.getOne('products', id),
    add: async (data) => localStorageService.add('products', data),
    update: async (id, data) => localStorageService.update('products', id, data),
    delete: async (id) => localStorageService.delete('products', id)
  },

  invoices: {
    getAll: async () => localStorageService.getAll('invoices'),
    getOne: async (id) => localStorageService.getOne('invoices', id),
    add: async (data) => localStorageService.add('invoices', data),
    update: async (id, data) => localStorageService.update('invoices', id, data),
    delete: async (id) => localStorageService.delete('invoices', id)
  },

  customers: {
    getAll: async () => localStorageService.getAll('customers'),
    getOne: async (id) => localStorageService.getOne('customers', id),
    add: async (data) => localStorageService.add('customers', data),
    update: async (id, data) => localStorageService.update('customers', id, data),
    delete: async (id) => localStorageService.delete('customers', id)
  },

  suppliers: {
    getAll: async () => localStorageService.getAll('suppliers'),
    getOne: async (id) => localStorageService.getOne('suppliers', id),
    add: async (data) => localStorageService.add('suppliers', data),
    update: async (id, data) => localStorageService.update('suppliers', id, data),
    delete: async (id) => localStorageService.delete('suppliers', id)
  },

  expenses: {
    getAll: async () => localStorageService.getAll('expenses'),
    getOne: async (id) => localStorageService.getOne('expenses', id),
    add: async (data) => localStorageService.add('expenses', data),
    update: async (id, data) => localStorageService.update('expenses', id, data),
    delete: async (id) => localStorageService.delete('expenses', id)
  },

  categories: {
    getAll: async () => localStorageService.getAll('categories'),
    getOne: async (id) => localStorageService.getOne('categories', id),
    add: async (data) => localStorageService.add('categories', data),
    update: async (id, data) => localStorageService.update('categories', id, data),
    delete: async (id) => localStorageService.delete('categories', id)
  },

  branches: {
    getAll: async () => localStorageService.getAll('branches'),
    getOne: async (id) => localStorageService.getOne('branches', id),
    add: async (data) => localStorageService.add('branches', data),
    update: async (id, data) => localStorageService.update('branches', id, data),
    delete: async (id) => localStorageService.delete('branches', id)
  },

  rentals: {
    getAll: async () => localStorageService.getAll('rentals'),
    getOne: async (id) => localStorageService.getOne('rentals', id),
    add: async (data) => localStorageService.add('rentals', data),
    update: async (id, data) => localStorageService.update('rentals', id, data),
    delete: async (id) => localStorageService.delete('rentals', id)
  },

  settings: {
    get: async () => {
      try {
        const data = localStorage.getItem('appSettings');
        return { success: true, data: data ? JSON.parse(data) : {} };
      } catch (error) {
        return { success: false, error: error.message };
      }
    },
    save: async (settings) => {
      try {
        localStorage.setItem('appSettings', JSON.stringify(settings));
        return { success: true };
      } catch (error) {
        return { success: false, error: error.message };
      }
    }
  },

  incrementField: async (collectionName, docId, fieldName, incrementValue = 1) => {
    try {
      const items = getCollection(collectionName);
      const index = items.findIndex(i => i.id === docId);

      if (index >= 0) {
        const currentValue = items[index][fieldName] || 0;
        items[index][fieldName] = currentValue + incrementValue;
        items[index].updatedAt = getTimestamp();
        saveCollection(collectionName, items);

        // Sync to Firebase (Background)
        syncToFirebaseAsync('update', collectionName, docId, items[index], items[index].branchId);

        return { success: true, newValue: items[index][fieldName] };
      } else {
        return { success: false, error: "Document not found" };
      }
    } catch (error) {
      console.error(`Error incrementing field in ${collectionName}:`, error);
      return { success: false, error: error.message };
    }
  },

  decrementRemainingAmountSafe: async (docId, amount) => {
    try {
      const items = getCollection('invoices');
      const index = items.findIndex(i => i.id === docId);

      if (index >= 0) {
        const invoice = items[index];
        const currentRemaining = invoice.remainingAmount || 0;
        const actualDecrease = Math.min(amount, currentRemaining);

        if (actualDecrease > 0) {
          items[index].remainingAmount = currentRemaining - actualDecrease;
          items[index].netRemainingAmount = items[index].remainingAmount;
          items[index].updatedAt = getTimestamp();
          saveCollection('invoices', items);

          // Sync to Firebase (Background)
          syncToFirebaseAsync('update', 'invoices', docId, items[index], items[index].branchId);

          return { success: true, appliedAmount: actualDecrease };
        }
        return { success: true, appliedAmount: 0 };
      } else {
        return { success: false, error: "Invoice not found", appliedAmount: 0 };
      }
    } catch (error) {
      console.error('Error decrementing remaining amount:', error);
      return { success: false, error: error.message, appliedAmount: 0 };
    }
  }
};

export default localStorageService;
