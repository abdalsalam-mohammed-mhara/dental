import { localStorageService } from '../services/localStorageService';
import firebaseService from '../services/firebaseService';
import firebaseAuthService from '../services/firebaseAuthService';

// ========== مفاتيح التخزين المحلي ==========
export const storageKeys = {
  PRODUCTS: 'products',
  INVOICES: 'invoices',
  CUSTOMERS: 'customers',
  SUPPLIERS: 'suppliers',
  USERS: 'users',
  SETTINGS: 'settings',
  CATEGORIES: 'categories',
  EXPENSES: 'expenses',
  BRANCHES: 'branches',
  BANK_ACCOUNTS: 'dental_clinic_bank_accounts',   // مفتاح مستقل
  RENTALS: 'rentals',
  PRODUCT_TRANSFERS: 'product_transfers',
  DELIVERY_COMPANIES: 'deliveryCompanies',
  INVENTORY_LOGS: 'inventory_logs',
  STOCK_MOVEMENTS: 'stock_movements',
  ASSETS: 'assets',
  ASSET_CATEGORIES: 'assetCategories',
  MAINTENANCE_LOGS: 'maintenanceLogs',
  INSURANCE_COMPANIES: 'dental_clinic_insurance_companies', // مفتاح مستقل
  APPOINTMENTS: 'appointments'
};

// ========== دوال مساعدة للـ localStorage المباشر ==========
const getLocalData = (key) => {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : [];
  } catch (error) {
    console.error(`Error reading ${key} from localStorage:`, error);
    return [];
  }
};

const setLocalData = (key, data) => {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (error) {
    console.error(`Error writing ${key} to localStorage:`, error);
    throw error;
  }
};

// ========== BANK ACCOUNTS – تنفيذ مباشر باستخدام localStorage ==========
export const getBankAccounts = async (branchId = null) => {
  try {
    let accounts = getLocalData(storageKeys.BANK_ACCOUNTS);
    if (branchId) {
      accounts = accounts.filter(acc => acc.branchId === branchId);
    }
    // ترتيب حسب تاريخ الإنشاء (الأحدث أولاً)
    return accounts.sort((a, b) => {
      const dateA = a.createdAt || a.date || 0;
      const dateB = b.createdAt || b.date || 0;
      return new Date(dateB) - new Date(dateA);
    });
  } catch (error) {
    console.error('Error in getBankAccounts:', error);
    return [];
  }
};

export const addBankAccount = async (account) => {
  try {
    const { id, ...accountData } = account;
    const result = await localStorageService.add(storageKeys.BANK_ACCOUNTS, accountData);
    if (!result.success) throw new Error(result.error);
    const newAccount = { ...accountData, id: result.id, createdAt: new Date().toISOString() };
    return { success: true, data: newAccount, id: result.id };
  } catch (error) {
    console.error('Error in addBankAccount:', error);
    throw new Error(error.message || 'فشل في إضافة الحساب المصرفي');
  }
};

export const updateBankAccount = async (id, updatedData) => {
  try {
    const result = await localStorageService.update(storageKeys.BANK_ACCOUNTS, id, updatedData);
    if (!result.success) throw new Error(result.error || 'الحساب المصرفي غير موجود');

    // Fetch to return full data
    const accounts = await getBankAccounts();
    const updatedAccount = accounts.find(acc => acc.id === id);
    return { success: true, data: updatedAccount };
  } catch (error) {
    console.error('Error in updateBankAccount:', error);
    throw new Error(error.message || 'فشل في تحديث الحساب المصرفي');
  }
};

export const deleteBankAccount = async (id) => {
  try {
    const result = await localStorageService.delete(storageKeys.BANK_ACCOUNTS, id);
    if (!result.success) throw new Error(result.error);
    return { success: true };
  } catch (error) {
    console.error('Error in deleteBankAccount:', error);
    throw new Error(error.message || 'فشل في حذف الحساب المصرفي');
  }
};

// ========== INSURANCE COMPANIES – تنفيذ مباشر باستخدام localStorage ==========
export const getInsuranceCompanies = async (branchId = null) => {
  try {
    let companies = getLocalData(storageKeys.INSURANCE_COMPANIES);
    if (branchId) {
      companies = companies.filter(c => c.branchId === branchId);
    }
    return companies.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } catch (error) {
    console.error('Error in getInsuranceCompanies:', error);
    return [];
  }
};

export const addInsuranceCompany = async (company) => {
  try {
    const { id, ...companyData } = company;
    const result = await localStorageService.add(storageKeys.INSURANCE_COMPANIES, companyData);
    if (!result.success) throw new Error(result.error);
    return { success: true, data: { ...companyData, id: result.id }, id: result.id };
  } catch (error) {
    console.error('Error in addInsuranceCompany:', error);
    throw new Error(error.message || 'فشل في إضافة شركة التأمين');
  }
};

export const updateInsuranceCompany = async (id, updatedData) => {
  try {
    const result = await localStorageService.update(storageKeys.INSURANCE_COMPANIES, id, updatedData);
    if (!result.success) throw new Error(result.error || 'شركة التأمين غير موجودة');

    // Fetch to return full data
    const companies = await getInsuranceCompanies();
    const updatedCompany = companies.find(c => c.id === id);
    return { success: true, data: updatedCompany };
  } catch (error) {
    console.error('Error in updateInsuranceCompany:', error);
    throw new Error(error.message || 'فشل في تحديث شركة التأمين');
  }
};

export const deleteInsuranceCompany = async (id) => {
  try {
    const result = await localStorageService.delete(storageKeys.INSURANCE_COMPANIES, id);
    if (!result.success) throw new Error(result.error);
    return { success: true };
  } catch (error) {
    console.error('Error in deleteInsuranceCompany:', error);
    throw new Error(error.message || 'فشل في حذف شركة التأمين');
  }
};

// ========== FUNCTIONS ==========
// جميع الدوال التالية تستخدم localStorageService كما كانت

export const getProducts = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('products', branchId)
    : await localStorageService.products.getAll();
  return result.success ? result.data : [];
};

export const saveProducts = async (products) => {
  return true;
};

export const addProduct = async (product) => {
  const { id, ...productData } = product;
  const result = await localStorageService.products.add(productData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة المنتج');
  }
  return result;
};

export const updateProduct = async (id, product) => {
  const result = await localStorageService.products.update(id, product);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث المنتج');
  }
  return result;
};

export const deleteProduct = async (id) => {
  const result = await localStorageService.products.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف المنتج');
  }
  return result;
};

export const getInvoices = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('invoices', branchId)
    : await localStorageService.invoices.getAll();
  return result.success ? result.data : [];
};

export const saveInvoices = async (invoices) => {
  return true;
};

export const addInvoice = async (invoice) => {
  const { id, ...invoiceData } = invoice;
  const result = await localStorageService.invoices.add(invoiceData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة الفاتورة');
  }
  return result;
};

export const updateInvoice = async (id, invoice) => {
  const result = await localStorageService.invoices.update(id, invoice);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث الفاتورة');
  }
  return result;
};

export const deleteInvoice = async (id) => {
  const result = await localStorageService.delete('invoices', id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف الفاتورة');
  }
  return result;
};

export const getInvoice = async (id) => {
  const result = await localStorageService.invoices.getOne(id);
  return result.success ? result.data : null;
};

export const decrementInvoiceRemainingAmountSafe = async (id, maxAmount) => {
  return await localStorageService.decrementRemainingAmountSafe(id, maxAmount);
};

export const getCustomers = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('customers', branchId)
    : await localStorageService.customers.getAll();
  return result.success ? result.data : [];
};

export const saveCustomers = async (customers) => {
  return true;
};

export const addCustomer = async (customer) => {
  const { id, ...customerData } = customer;
  const result = await localStorageService.customers.add(customerData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة العميل');
  }
  return result;
};

export const updateCustomer = async (id, customer) => {
  const result = await localStorageService.customers.update(id, customer);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث العميل');
  }
  return result;
};

export const deleteCustomer = async (id) => {
  const result = await localStorageService.customers.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف العميل');
  }
  return result;
};

export const getSuppliers = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('suppliers', branchId)
    : await localStorageService.suppliers.getAll();
  return result.success ? result.data : [];
};

export const saveSuppliers = async (suppliers) => {
  return true;
};

export const addSupplier = async (supplier) => {
  const { id, ...supplierData } = supplier;
  const result = await localStorageService.suppliers.add(supplierData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة المورد');
  }
  return result;
};

export const updateSupplier = async (id, supplier) => {
  const result = await localStorageService.suppliers.update(id, supplier);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث المورد');
  }
  return result;
};

export const deleteSupplier = async (id) => {
  const result = await localStorageService.suppliers.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف المورد');
  }
  return result;
};

export const getUsers = async () => {
  const result = await localStorageService.getAll('users');
  return result.success ? result.data : [];
};

export const saveUsers = async (users) => {
  return true;
};

export const addUser = async (user) => {
  const { id, ...userData } = user;
  const result = await localStorageService.add('users', userData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة المستخدم');
  }
  return result;
};

export const updateUser = async (id, user) => {
  const result = await localStorageService.update('users', id, user);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث المستخدم');
  }
  return result;
};

export const deleteUser = async (id) => {
  const result = await localStorageService.delete('users', id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف المستخدم');
  }
  return result;
};

export const getSettings = async () => {
  const result = await localStorageService.settings.get();
  return result.success ? result.data : {};
};

export const saveSettings = async (settings) => {
  const result = await localStorageService.settings.save(settings);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حفظ الإعدادات');
  }
  return result;
};

export const getCategories = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('categories', branchId)
    : await localStorageService.categories.getAll();
  return result.success ? result.data : [];
};

export const saveCategories = async (categories) => {
  return true;
};

export const addCategory = async (category) => {
  const { id, ...categoryData } = category;
  const result = await localStorageService.categories.add(categoryData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة الفئة');
  }
  return result;
};

export const updateCategory = async (id, category) => {
  const result = await localStorageService.categories.update(id, category);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث الفئة');
  }
  return result;
};

export const deleteCategory = async (id) => {
  const result = await localStorageService.categories.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف الفئة');
  }
  return result;
};

export const getExpenses = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('expenses', branchId)
    : await localStorageService.expenses.getAll();
  return result.success ? result.data : [];
};

export const saveExpenses = async (expenses) => {
  return true;
};

export const addExpense = async (expense) => {
  const { id, ...expenseData } = expense;
  const result = await localStorageService.expenses.add(expenseData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة المصروف');
  }
  return result;
};

export const updateExpense = async (id, expense) => {
  const result = await localStorageService.expenses.update(id, expense);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث المصروف');
  }
  return result;
};

export const deleteExpense = async (id) => {
  const result = await localStorageService.expenses.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف المصروف');
  }
  return result;
};

export const getCustomerPurchases = async (customerName) => {
  const invoices = await getInvoices();
  return invoices.filter(invoice =>
    invoice.customerName === customerName &&
    !invoice.isDebtPayment
  ).length;
};

export const getGiftSettings = async () => {
  const settings = await getSettings();
  return settings.giftSettings || {
    enabled: false,
    purchasesRequired: 5,
    discountType: 'percentage',
    discountValue: 10
  };
};

export const saveGiftSettings = async (giftSettings) => {
  const settings = await getSettings();
  settings.giftSettings = giftSettings;
  return await saveSettings(settings);
};

export const getBranches = async () => {
  const result = await localStorageService.branches.getAll();
  return result.success ? result.data : [];
};

export const addBranch = async (branch) => {
  const { id, ...branchData } = branch;
  const result = await localStorageService.branches.add(branchData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة الفرع');
  }
  return result;
};

export const updateBranch = async (id, branch) => {
  const result = await localStorageService.branches.update(id, branch);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث الفرع');
  }
  return result;
};

export const deleteBranch = async (id) => {
  const result = await localStorageService.branches.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف الفرع');
  }
  return result;
};

export const transferProduct = async (productId, fromBranchId, toBranchId, quantity) => {
  try {
    const sourceResult = await localStorageService.products.getOne(productId);
    if (!sourceResult.success) {
      return { success: false, error: 'المنتج غير موجود' };
    }

    const sourceProduct = sourceResult.data;
    if (sourceProduct.quantity < quantity) {
      return { success: false, error: 'الكمية غير متوفرة' };
    }

    await localStorageService.products.update(productId, {
      quantity: sourceProduct.quantity - quantity
    });

    const allProducts = await localStorageService.products.getAll();
    const destProduct = allProducts.data.find(p =>
      p.name === sourceProduct.name && p.branchId === toBranchId
    );

    if (destProduct) {
      await localStorageService.products.update(destProduct.id, {
        quantity: destProduct.quantity + quantity
      });
    } else {
      const { id, ...newProduct } = sourceProduct;
      await localStorageService.products.add({
        ...newProduct,
        quantity: quantity,
        branchId: toBranchId
      });
    }

    await localStorageService.add('product_transfers', {
      productId,
      productName: sourceProduct.name,
      fromBranchId,
      toBranchId,
      quantity,
      date: new Date().toISOString()
    });

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
};

export const getProductTransfers = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('product_transfers', branchId)
    : await localStorageService.getAll('product_transfers');
  return result.success ? result.data : [];
};

export const addProductTransfer = async (transfer) => {
  const { id, ...transferData } = transfer;
  const result = await localStorageService.add('product_transfers', transferData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة سجل النقل');
  }
  return result;
};

// ========== ملاحظة: دوال الحسابات المصرفية وشركات التأمين تم تنفيذها أعلاه بشكل مستقل ==========

export const getDeliveryCompanies = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('deliveryCompanies', branchId)
    : await localStorageService.getAll('deliveryCompanies');
  return result.success ? result.data : [];
};

export const addDeliveryCompany = async (company) => {
  const { id, ...companyData } = company;
  const result = await localStorageService.add('deliveryCompanies', companyData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة شركة التوصيل');
  }
  return result;
};

export const updateDeliveryCompany = async (id, company) => {
  const result = await localStorageService.update('deliveryCompanies', id, company);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث شركة التوصيل');
  }
  return result;
};

export const deleteDeliveryCompany = async (id) => {
  const result = await localStorageService.delete('deliveryCompanies', id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف شركة التوصيل');
  }
  return result;
};

export const markDeliveryCompleted = async (invoiceId) => {
  const result = await localStorageService.update('invoices', invoiceId, {
    deliveryStatus: 'completed',
    deliveryCompletedAt: new Date().toISOString()
  });
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث حالة التوصيل');
  }
  return result;
};

export const getRentals = async (branchId = null) => {
  const result = branchId
    ? await localStorageService.getByBranch('rentals', branchId)
    : await localStorageService.rentals.getAll();
  return result.success ? result.data : [];
};

export const addRental = async (rental) => {
  const { id, ...rentalData } = rental;
  const result = await localStorageService.rentals.add(rentalData);
  if (!result.success) {
    throw new Error(result.error || 'فشل في إضافة الإيجار');
  }
  return result;
};

export const updateRental = async (id, rental) => {
  const result = await localStorageService.rentals.update(id, rental);
  if (!result.success) {
    throw new Error(result.error || 'فشل في تحديث الإيجار');
  }
  return result;
};

export const deleteRental = async (id) => {
  const result = await localStorageService.rentals.delete(id);
  if (!result.success) {
    throw new Error(result.error || 'فشل في حذف الإيجار');
  }
  return result;
};

export const getActiveRentals = async (branchId = null) => {
  const rentals = await getRentals(branchId);
  return rentals.filter(rental => rental.status === 'active');
};

export const generateId = () => {
  return Date.now().toString() + Math.random().toString(36).substr(2, 9);
};

// ========== INVOICE NUMBER GENERATOR (NEW) ==========
/**
 * توليد رقم فاتورة تسلسلي جديد
 * @param {string|null} branchId - معرف الفرع (اختياري)
 * @returns {Promise<string>} رقم الفاتورة بصيغة 6 أرقام (مثال: "000001")
 */
export const generateInvoiceNumber = async (branchId = null) => {
  try {
    const invoices = await getInvoices(branchId);
    let maxNumber = 0;
    invoices.forEach(inv => {
      const num = parseInt(inv.invoiceNumber, 10);
      if (!isNaN(num) && num > maxNumber) {
        maxNumber = num;
      }
    });
    const nextNumber = maxNumber + 1;
    return nextNumber.toString().padStart(6, '0');
  } catch (error) {
    console.error('Error generating invoice number:', error);
    // Fallback: رقم يعتمد على الوقت الحالي
    const timestamp = Date.now();
    return timestamp.toString().slice(-6);
  }
};

// ========== INVENTORY LOGS ==========

export const addInventoryLog = async (logData) => {
  try {
    const { id, ...logPayload } = logData;
    const result = await localStorageService.add(storageKeys.INVENTORY_LOGS, logPayload);
    if (!result.success) throw new Error(result.error);
    return { success: true, id: result.id };
  } catch (error) {
    console.error('Error adding inventory log:', error);
    return { success: false, error };
  }
};

export const getInventoryLogs = async (productId = null, branchId = null) => {
  try {
    const logs = JSON.parse(localStorage.getItem(storageKeys.INVENTORY_LOGS) || '[]');

    let filteredLogs = logs;

    if (productId) {
      filteredLogs = filteredLogs.filter(log => log.productId === productId);
    }

    if (branchId) {
      filteredLogs = filteredLogs.filter(log => log.branchId === branchId);
    }

    return filteredLogs.sort((a, b) => new Date(b.date) - new Date(a.date));
  } catch (error) {
    console.error('Error getting inventory logs:', error);
    return [];
  }
};

export const deleteInventoryLog = async (logId) => {
  try {
    const result = await localStorageService.delete(storageKeys.INVENTORY_LOGS, logId);
    if (!result.success) throw new Error(result.error);
    return { success: true };
  } catch (error) {
    console.error('Error deleting inventory log:', error);
    return { success: false, error };
  }
};

// ========== RETURNED INVOICES ==========

export const getReturnedInvoices = async (branchId) => {
  try {
    const invoices = await getInvoices(branchId);
    const returnedInvoices = invoices.filter(invoice =>
      invoice.returnStatus === 'returned' ||
      invoice.status === 'returned' ||
      invoice.invoiceType === 'return'
    );
    return returnedInvoices || [];
  } catch (error) {
    console.error('Error getting returned invoices:', error);
    return [];
  }
};

export const addReturnedInvoice = async (returnInvoice) => {
  try {
    const invoices = await getInvoices(returnInvoice.branchId) || [];
    const newInvoice = {
      ...returnInvoice,
      id: generateId(),
      invoiceType: 'return',
      status: 'completed',
      date: new Date().toISOString()
    };
    invoices.push(newInvoice);
    await saveInvoices(invoices, returnInvoice.branchId);
    return newInvoice;
  } catch (error) {
    console.error('Error adding returned invoice:', error);
    throw error;
  }
};

// ========== DAILY REVENUE ==========

export const updateDailyRevenue = async (branchId, returnData) => {
  try {
    const today = new Date().toISOString().split('T')[0];

    const invoices = await getInvoices(branchId) || [];

    const todayInvoices = invoices.filter(inv => {
      const invoiceDate = new Date(inv.date).toISOString().split('T')[0];
      return invoiceDate === today && inv.status === 'completed';
    });

    const dailyRevenue = todayInvoices.reduce((total, inv) => {
      return total + (inv.paidAmount || 0);
    }, 0);

    const updatedRevenue = Math.max(0, dailyRevenue - (returnData.returnedAmount || 0));
    const revenueData = {
      branchId,
      date: today,
      totalRevenue: updatedRevenue,
      returns: returnData.returnedAmount || 0,
      originalRevenue: dailyRevenue,
      returnDetails: returnData
    };

    const dailyRevenueKey = `daily_revenue_${branchId}_${today}`;
    localStorage.setItem(dailyRevenueKey, JSON.stringify(revenueData));

    // Sync to Firebase (Background)
    try {
      const orgId = firebaseAuthService.getOrgId();
      if (orgId) {
        const revId = `${branchId}_${today}`;
        const finalBranchId = branchId || localStorage.getItem('activeBranchId') || 'branch_main';
        firebaseService.set(orgId, 'daily_revenue', revId, {
          ...revenueData,
          branchId: finalBranchId,
          updatedAt: new Date().toISOString()
        }, finalBranchId).catch(console.warn);
      }
    } catch (e) {
      console.warn('Failed to sync daily revenue to Firebase', e);
    }

    return { success: true, updatedRevenue };
  } catch (error) {
    console.error('Error updating daily revenue:', error);
    return { success: false, error };
  }
};

// ========== STOCK MOVEMENTS ==========

export const getStockMovements = async (branchId = null) => {
  try {
    const result = branchId
      ? await localStorageService.getByBranch('stockMovements', branchId)
      : await localStorageService.getAll('stockMovements');
    return result.success ? result.data : [];
  } catch (error) {
    console.error('Error getting stock movements:', error);
    return [];
  }
};

export const addStockMovement = async (movement) => {
  try {
    const { id, ...movementData } = movement;
    const result = await localStorageService.add('stockMovements', {
      ...movementData,
      date: movementData.date || new Date().toISOString(),
      createdAt: new Date().toISOString()
    });

    if (!result.success) {
      throw new Error(result.error || 'فشل في إضافة حركة المخزون');
    }
    return result;
  } catch (error) {
    console.error('Error adding stock movement:', error);
    throw error;
  }
};

export const deleteExpiredProducts = async (branchId) => {
  try {
    const products = await getProducts(branchId);
    const now = new Date();

    const expiredProducts = products.filter(product =>
      product.type === 'material' &&
      product.expiryDateTo &&
      new Date(product.expiryDateTo) < now
    );

    const validProducts = products.filter(product =>
      !(product.type === 'material' &&
        product.expiryDateTo &&
        new Date(product.expiryDateTo) < now)
    );

    for (const product of expiredProducts) {
      await addStockMovement({
        productId: product.id,
        productName: product.name,
        category: product.category,
        type: 'حذف',
        quantity: product.quantity || 0,
        previousQuantity: product.quantity || 0,
        newQuantity: 0,
        reason: 'انتهاء الصلاحية',
        notes: 'حذف تلقائي للمواد المنتهية الصلاحية',
        date: new Date().toISOString(),
        branchId: branchId,
        userId: 'system',
        expiryDateFrom: product.expiryDateFrom || null,
        expiryDateTo: product.expiryDateTo || null
      });
    }

    const productTransfers = await getProductTransfers(branchId);

    for (const product of validProducts) {
      await updateProduct(product.id, product);
    }

    for (const product of expiredProducts) {
      await deleteProduct(product.id);
    }

    return {
      deletedCount: expiredProducts.length,
      deletedProducts: expiredProducts
    };
  } catch (error) {
    console.error('Error deleting expired products:', error);
    throw error;
  }
};

export const getProductStockMovements = async (productId, branchId = null) => {
  try {
    const movements = await getStockMovements(branchId);
    return movements.filter(movement => movement.productId === productId);
  } catch (error) {
    console.error('Error getting product stock movements:', error);
    return [];
  }
};

export const getStockMovementsByDateRange = async (startDate, endDate, branchId = null) => {
  try {
    const movements = await getStockMovements(branchId);
    return movements.filter(movement => {
      const movementDate = new Date(movement.date || movement.createdAt);
      return movementDate >= new Date(startDate) && movementDate <= new Date(endDate);
    });
  } catch (error) {
    console.error('Error getting stock movements by date range:', error);
    return [];
  }
};

export const getStockMovementsByType = async (type, branchId = null) => {
  try {
    const movements = await getStockMovements(branchId);
    return movements.filter(movement => movement.type === type);
  } catch (error) {
    console.error('Error getting stock movements by type:', error);
    return [];
  }
};

// ========== ASSETS FUNCTIONS ==========

export const getAssets = async (branchId = null) => {
  try {
    const result = branchId
      ? await localStorageService.getByBranch('assets', branchId)
      : await localStorageService.getAll('assets');
    return result.success ? result.data : [];
  } catch (error) {
    console.error('Error getting assets:', error);
    return [];
  }
};

export const addAsset = async (asset) => {
  try {
    const { id, ...assetData } = asset;
    const result = await localStorageService.add('assets', {
      ...assetData,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    if (!result.success) {
      throw new Error(result.error || 'فشل في إضافة الأصل');
    }
    return result;
  } catch (error) {
    console.error('Error adding asset:', error);
    throw error;
  }
};

export const updateAsset = async (id, asset) => {
  try {
    const result = await localStorageService.update('assets', id, {
      ...asset,
      updatedAt: new Date().toISOString()
    });
    if (!result.success) {
      throw new Error(result.error || 'فشل في تحديث الأصل');
    }
    return result;
  } catch (error) {
    console.error('Error updating asset:', error);
    throw error;
  }
};

export const deleteAsset = async (id) => {
  try {
    const result = await localStorageService.delete('assets', id);
    if (!result.success) {
      throw new Error(result.error || 'فشل في حذف الأصل');
    }
    return result;
  } catch (error) {
    console.error('Error deleting asset:', error);
    throw error;
  }
};

export const getAssetCategories = async (branchId = null) => {
  try {
    const result = branchId
      ? await localStorageService.getByBranch('assetCategories', branchId)
      : await localStorageService.getAll('assetCategories');
    return result.success ? result.data : [];
  } catch (error) {
    console.error('Error getting asset categories:', error);
    return [];
  }
};

export const addAssetCategory = async (category) => {
  try {
    const { id, ...categoryData } = category;
    const result = await localStorageService.add('assetCategories', categoryData);
    if (!result.success) {
      throw new Error(result.error || 'فشل في إضافة فئة الأصل');
    }
    return result;
  } catch (error) {
    console.error('Error adding asset category:', error);
    throw error;
  }
};

export const updateAssetCategory = async (id, category) => {
  try {
    const result = await localStorageService.update('assetCategories', id, category);
    if (!result.success) {
      throw new Error(result.error || 'فشل في تحديث فئة الأصل');
    }
    return result;
  } catch (error) {
    console.error('Error updating asset category:', error);
    throw error;
  }
};

export const deleteAssetCategory = async (id) => {
  try {
    const result = await localStorageService.delete('assetCategories', id);
    if (!result.success) {
      throw new Error(result.error || 'فشل في حذف فئة الأصل');
    }
    return result;
  } catch (error) {
    console.error('Error deleting asset category:', error);
    throw error;
  }
};

export const getMaintenanceLogs = async (branchId = null) => {
  try {
    const result = branchId
      ? await localStorageService.getByBranch('maintenanceLogs', branchId)
      : await localStorageService.getAll('maintenanceLogs');
    return result.success ? result.data : [];
  } catch (error) {
    console.error('Error getting maintenance logs:', error);
    return [];
  }
};

export const addMaintenanceLog = async (maintenanceLog) => {
  try {
    const { id, ...logData } = maintenanceLog;
    const result = await localStorageService.add('maintenanceLogs', {
      ...logData,
      createdAt: new Date().toISOString()
    });
    if (!result.success) {
      throw new Error(result.error || 'فشل في إضافة سجل الصيانة');
    }
    return result;
  } catch (error) {
    console.error('Error adding maintenance log:', error);
    throw error;
  }
};

export const updateMaintenanceLog = async (id, maintenanceLog) => {
  try {
    const result = await localStorageService.update('maintenanceLogs', id, maintenanceLog);
    if (!result.success) {
      throw new Error(result.error || 'فشل في تحديث سجل الصيانة');
    }
    return result;
  } catch (error) {
    console.error('Error updating maintenance log:', error);
    throw error;
  }
};

export const deleteMaintenanceLog = async (id) => {
  try {
    const result = await localStorageService.delete('maintenanceLogs', id);
    if (!result.success) {
      throw new Error(result.error || 'فشل في حذف سجل الصيانة');
    }
    return result;
  } catch (error) {
    console.error('Error deleting maintenance log:', error);
    throw error;
  }
};

export const getEmployees = async () => {
  try {
    const users = await getUsers();
    return users.filter(user => {
      return user.role && !['customer', 'supplier'].includes(user.role.toLowerCase());
    });
  } catch (error) {
    console.error('Error getting employees:', error);
    return [];
  }
};

// ========== CLINIC DATA ISOLATION ==========

/**
 * Clear all clinic-specific data from localStorage
 * Called when switching between organizations/clinics
 */
export const clearClinicData = () => {
  // Get all keys from standard storage keys
  const standardKeys = Object.values(storageKeys);

  // Additional keys that might be missed or are named differently
  const additionalKeys = [
    'appSettings',
    'clinicSettings',
    'storeSettings',
    'lastSyncDate',
    'currentOrgId',
    'activeBranchId',
    'isOffline',
    'pendingActions',
    'orgData'         // Clear org specific data
  ];

  const keysToRemove = [...new Set([...standardKeys, ...additionalKeys])];

  keysToRemove.forEach(key => {
    localStorage.removeItem(key);
  });

  console.log('[Storage] Cleared clinic data from localStorage');
};

/**
 * Full cleanup for logout
 */
export const clearAllDataOnLogout = () => {
  clearClinicData();
  localStorage.removeItem('cachedUserData');
  localStorage.removeItem('currentOrgId');
  localStorage.removeItem('activeBranchId');
  console.log('[Storage] Full logout cleanup complete');
};

/**
 * Load all data from Firebase for a specific organization and branch
 * Populates localStorage with the fetched data
 * @param {string} orgId - Organization ID
 * @param {string} branchId - Branch ID
 */
export const loadClinicDataFromFirebase = async (orgId, branchId) => {
  if (!orgId) {
    console.warn('[Storage] No orgId provided, skipping Firebase data load');
    return;
  }

  const lastSyncDate = localStorage.getItem('lastSyncDate');
  console.log(`[Storage] Syncing from Firebase: org=${orgId}, branch=${branchId}, lastSync=${lastSyncDate || 'never'}`);

  // Branch-level collections to fetch
  const branchCollections = [
    { firebaseName: 'products', localKey: storageKeys.PRODUCTS },
    { firebaseName: 'invoices', localKey: storageKeys.INVOICES },
    { firebaseName: 'patients', localKey: storageKeys.CUSTOMERS },
    { firebaseName: 'suppliers', localKey: storageKeys.SUPPLIERS },
    { firebaseName: 'categories', localKey: storageKeys.CATEGORIES },
    { firebaseName: 'expenses', localKey: storageKeys.EXPENSES },
    { firebaseName: 'bankAccounts', localKey: storageKeys.BANK_ACCOUNTS },
    { firebaseName: 'insuranceCompanies', localKey: storageKeys.INSURANCE_COMPANIES },
    { firebaseName: 'rentals', localKey: storageKeys.RENTALS },
    { firebaseName: 'assets', localKey: storageKeys.ASSETS },
    { firebaseName: 'assetCategories', localKey: storageKeys.ASSET_CATEGORIES },
    { firebaseName: 'inventoryLogs', localKey: storageKeys.INVENTORY_LOGS },
    { firebaseName: 'maintenanceLogs', localKey: storageKeys.MAINTENANCE_LOGS },
    { firebaseName: 'stockMovements', localKey: storageKeys.STOCK_MOVEMENTS },
    { firebaseName: 'deliveryCompanies', localKey: storageKeys.DELIVERY_COMPANIES },
    { firebaseName: 'appointments', localKey: storageKeys.APPOINTMENTS },
  ];

  // Org-level collections
  const orgCollections = [
    { firebaseName: 'users', localKey: storageKeys.USERS },
    { firebaseName: 'branches', localKey: storageKeys.BRANCHES },
  ];

  const now = new Date().toISOString();

  try {
    const fetchAndMerge = async (firebaseName, localKey, bId) => {
      try {
        let result;
        if (lastSyncDate) {
          // Incremental fetch: only get items updated since last sync
          // Use new Date() to ensure Firestore compares correctly with Timestamp fields
          result = await firebaseService.query(orgId, firebaseName,
            [{ field: 'updatedAt', operator: '>', value: new Date(lastSyncDate) }],
            { orderByField: 'updatedAt' },
            bId
          );
        } else {
          // First time sync: fetch all
          result = await firebaseService.getAll(orgId, firebaseName, bId);
        }

        if (result.success && result.data.length > 0) {
          const existingData = JSON.parse(localStorage.getItem(localKey) || '[]');
          const newItems = result.data.map(item => ({ ...item, branchId: bId || item.branchId || null }));

          // Merge logic: replace existing by ID or add new
          const mergedData = [...existingData];
          newItems.forEach(newItem => {
            const index = mergedData.findIndex(i => i.id === newItem.id);
            if (index >= 0) {
              mergedData[index] = newItem;
            } else {
              mergedData.push(newItem);
            }
          });

          localStorage.setItem(localKey, JSON.stringify(mergedData));
          console.log(`[Storage] Synced ${newItems.length} ${firebaseName} (Merged total: ${mergedData.length})`);
        }
      } catch (e) {
        console.warn(`[Storage] Failed to sync ${firebaseName}:`, e);
      }
    };

    // Org-level data
    const orgPromises = orgCollections.map(({ firebaseName, localKey }) => fetchAndMerge(firebaseName, localKey, null));

    // Branch-level data
    const branchPromises = branchCollections.map(({ firebaseName, localKey }) => fetchAndMerge(firebaseName, localKey, branchId));

    // Fetch settings (org-level)
    const settingsPromise = (async () => {
      try {
        const result = await firebaseService.settings.get(orgId);
        if (result.success && result.data && Object.keys(result.data).length > 0) {
          localStorage.setItem('appSettings', JSON.stringify(result.data));
        }
      } catch (e) {
        console.warn('[Storage] Failed to sync settings:', e);
      }
    })();

    await Promise.all([...orgPromises, ...branchPromises, settingsPromise]);

    localStorage.setItem('lastSyncDate', now);
    console.log('[Storage] ✅ Incremental sync complete at:', now);
  } catch (error) {
    console.error('[Storage] Error during incremental sync:', error);
  }
};