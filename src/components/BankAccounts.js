// components/BankAccounts.js - Dental Clinic Financial Management
import React, { useState, useEffect, useCallback } from 'react';
import {
  getBankAccounts,
  addBankAccount,
  updateBankAccount,
  deleteBankAccount,
  getInvoices,
  getSettings,
  getBranches,
  getSuppliers,
  getExpenses,
  getCustomers
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import { useDraggableScroll } from '../hooks/useDraggableScroll';

const BankAccounts = () => {
  const { activeBranch } = useBranch();
  const { showSuccess, showError, showDeleteConfirm } = useModal();
  const [bankAccounts, setBankAccounts] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [patients, setPatients] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [settings, setSettings] = useState({});

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTransactionsModal, setShowTransactionsModal] = useState(false);
  const [showPatientDetailsModal, setShowPatientDetailsModal] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedAccountTransactions, setSelectedAccountTransactions] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('all');
  const [insuranceSubMethodFilter, setInsuranceSubMethodFilter] = useState('all');
  const [transactionTypeFilter, setTransactionTypeFilter] = useState('all');
  const [formData, setFormData] = useState({
    bankName: '',
    accountNumber: '',
    description: ''
  });

  const accountsScroll = useDraggableScroll();
  const transactionsScroll = useDraggableScroll();
  const patientTransactionsScroll = useDraggableScroll();

  // أنواع الحسابات المصرفية
  const accountTypes = [
    { value: 'current', label: 'حساب جاري' },
    { value: 'savings', label: 'حساب توفير' },
    { value: 'investment', label: 'حساب استثماري' },
    { value: 'payroll', label: 'حساب الرواتب' },
    { value: 'operational', label: 'حساب التشغيل' },
    { value: 'emergency', label: 'حساب الطوارئ' },
    { value: 'patient_deposit', label: 'حساب ودائع المرضى' }
  ];

  // أنواع المعاملات
  const transactionTypes = [
    { value: 'all', label: 'جميع المعاملات' },
    { value: 'patient_payment', label: 'دفعات المرضى' },
    { value: 'supplier_payment', label: 'دفعات الموردين' },
    { value: 'salary_payment', label: 'دفع الرواتب' },
    { value: 'equipment_purchase', label: 'شراء معدات' },
    { value: 'medication_purchase', label: 'شراء أدوية' },
    { value: 'rent_payment', label: 'دفع الإيجار' },
    { value: 'utility_payment', label: 'دفع فواتير الخدمات' },
    { value: 'deposit', label: 'إيداع' },
    { value: 'withdrawal', label: 'سحب' }
  ];

  // طرق الدفع الأساسية + التأمين (تم إزالة نقدي من الفلتر)
  const paymentMethods = [
    { value: 'all', label: 'جميع طرق الدفع' },
    { value: 'card', label: 'بطاقة' },
    { value: 'bank_transfer', label: 'حوالة' },
    { value: 'check', label: 'شيك' },
    { value: 'insurance', label: 'تأمين' }
  ];

  // الطرق الفرعية للتأمين
  const insuranceSubMethods = [
    { value: 'all', label: 'جميع طرق دفع التأمين' },
    { value: 'transfer', label: 'حوالة' },
    { value: 'check', label: 'شيك' },
    { value: 'card', label: 'بطاقة' },
    { value: 'cash', label: 'نقدي' }
  ];

  const getPaymentMethodLabel = (method) => {
    const map = {
      'cash': 'نقدي',
      'card': 'بطاقة',
      'bank_transfer': 'حوالة',
      'transfer': 'حوالة',
      'check': 'شيك',
      'insurance': 'تأمين'
    };
    return map[method] || method;
  };

  const getInsuranceSubMethodLabel = (subMethod) => {
    const map = {
      'transfer': 'حوالة',
      'check': 'شيك',
      'card': 'بطاقة',
      'cash': 'نقدي'
    };
    return map[subMethod] || subMethod;
  };

  // ========== دوال تحميل البيانات ==========
  const loadBankAccounts = useCallback(async () => {
    try {
      const data = await getBankAccounts(null);
      const sortedData = [...(data || [])].sort((a, b) => {
        const dateA = a.createdAt || a.date;
        const dateB = b.createdAt || b.date;
        if (dateA && dateB) return new Date(dateB) - new Date(dateA);
        if (dateA && !dateB) return -1;
        if (!dateA && dateB) return 1;
        return 0;
      });
      setBankAccounts(sortedData);
    } catch (error) {
      console.error('Error loading bank accounts:', error);
      await showError('خطأ في تحميل الحسابات المصرفية');
    }
  }, [showError]);


  const loadInvoices = useCallback(async () => {
    try {
      const data = await getInvoices(null);
      setInvoices(data || []);
    } catch (error) {
      console.error('Error loading invoices:', error);
    }
  }, []);

  const loadPatients = useCallback(async () => {
    try {
      const data = await getCustomers();
      setPatients(data || []);
    } catch (error) {
      console.error('Error loading patients:', error);
    }
  }, []);

  const loadSuppliers = useCallback(async () => {
    try {
      const data = await getSuppliers();
      setSuppliers(data || []);
    } catch (error) {
      console.error('Error loading suppliers:', error);
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    try {
      const data = await getExpenses();
      setExpenses(data || []);
    } catch (error) {
      console.error('Error loading expenses:', error);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      setSettings(settingsData?.[0] || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  // تحميل كل البيانات
  const loadData = useCallback(async () => {
    await Promise.all([
      loadBankAccounts(),
      loadInvoices(),
      loadPatients(),
      loadSuppliers(),
      loadExpenses(),
      loadSettings()
    ]);
  }, [loadBankAccounts, loadInvoices, loadPatients, loadSuppliers, loadExpenses, loadSettings]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ========== دوال الحسابات البنكية ==========
  const handleAddAccount = async () => {
    if (!formData.bankName || !formData.accountNumber) {
      await showError('يرجى إدخال اسم البنك ورقم الحساب');
      return;
    }

    try {
      const defaultValues = {
        accountHolder: settings.clinicName || settings.storeName || 'عيادة الأسنان',
        accountType: 'current',
        balance: 0,
        currency: 'LYD',
        iban: '',
        swiftCode: '',
        branchCode: '',
        isActive: true,
        overdraftLimit: 0,
        interestRate: 0,
        currentBalance: 0,
        openingBalance: 0,
        branchId: activeBranch?.id || 'main',
        createdAt: new Date().toISOString()
      };

      await addBankAccount({
        ...defaultValues,
        ...formData
      });

      await loadBankAccounts();
      setShowAddModal(false);
      setFormData({ bankName: '', accountNumber: '', description: '' });
      await showSuccess('تمت إضافة الحساب المصرفي بنجاح!');
    } catch (error) {
      console.error('Error adding bank account:', error);
      await showError(error.message || 'خطأ في إضافة الحساب المصرفي');
    }
  };

  const handleEditAccount = async () => {
    if (!formData.bankName || !formData.accountNumber) {
      await showError('يرجى إدخال اسم البنك ورقم الحساب');
      return;
    }

    try {
      const updatedAccount = {
        ...selectedAccount,
        ...formData,
        updatedAt: new Date().toISOString()
      };
      await updateBankAccount(selectedAccount.id, updatedAccount);
      await loadBankAccounts();
      setShowEditModal(false);
      setSelectedAccount(null);
      setFormData({ bankName: '', accountNumber: '', description: '' });
      await showSuccess('تم تحديث الحساب المصرفي بنجاح!');
    } catch (error) {
      console.error('Error updating bank account:', error);
      await showError(error.message || 'خطأ في تحديث الحساب المصرفي');
    }
  };

  const handleDeleteAccount = async (id) => {
    const account = bankAccounts.find(acc => acc.id === id);
    if (!account) return;
    const confirmed = await showDeleteConfirm(`هل أنت متأكد من حذف الحساب المصرفي ${account.bankName} - ${account.accountNumber}؟`);
    if (!confirmed) return;
    try {
      await deleteBankAccount(id);
      await loadBankAccounts();
      await showSuccess('تم حذف الحساب المصرفي بنجاح!');
    } catch (error) {
      console.error('Error deleting bank account:', error);
      await showError(error.message || 'خطأ في حذف الحساب المصرفي');
    }
  };

  const openEditModal = (account) => {
    setSelectedAccount(account);
    setFormData({
      bankName: account.bankName || '',
      accountNumber: account.accountNumber || '',
      description: account.description || ''
    });
    setShowEditModal(true);
  };

  const openTransactionsModal = (account) => {
    setSelectedAccount(account);
    const transactions = getAllTransactionsForAccount(account.id);
    setSelectedAccountTransactions(transactions);
    setTransactionTypeFilter('all');
    setShowTransactionsModal(true);
  };

  const openOutgoingTransactionsModal = (account) => {
    setSelectedAccount(account);
    const transactions = getAllTransactionsForAccount(account.id);
    setSelectedAccountTransactions(transactions);
    setTransactionTypeFilter('outgoing');
    setShowTransactionsModal(true);
  };

  const openPatientDetailsModal = (patient, account) => {
    setSelectedPatient({
      ...patient,
      accountName: account.bankName,
      accountNumber: account.accountNumber
    });
    setShowPatientDetailsModal(true);
  };

  // الحصول على كل معاملات حساب معين (بما في ذلك فواتير تسديد الدين)
  const getAllTransactionsForAccount = (accountId) => {
    const allTransactions = [];

    // مدفوعات المرضى من الفواتير (بما في ذلك فواتير تسديد الدين)
    const patientPayments = invoices
      .filter(inv => inv.bankAccountId === accountId) // إزالة الشرط !inv.isDebtPayment
      .map(inv => {
        const patient = patients.find(p => p.id === inv.patientId) || {};
        const paymentDetails = inv.paymentDetails || {};

        // تحديد وصف مناسب (فاتورة عادية أم تسديد دين)
        let description = `دفعة من المريض: ${inv.patientName || patient.name || 'مريض'}`;
        if (inv.isDebtPayment) {
          description = `تسديد دين - فاتورة رقم ${inv.originalInvoiceNumber || ''}`;
        }

        return {
          id: inv.id,
          date: inv.date,
          type: 'patient_payment',
          description: description,
          invoiceNumber: inv.invoiceNumber,
          amount: inv.paidAmount || inv.total || 0,
          reference: `INV-${inv.invoiceNumber}`,
          status: inv.remainingAmount > 0 ? 'partial' : 'completed',
          paymentMethod: paymentDetails.paymentMethod || inv.paymentMethod || 'cash',
          patientId: inv.patientId,
          patientName: inv.patientName || patient.name || 'مريض',
          patientPhone: patient.phone || patient.mobile || '',
          cardNumber: paymentDetails.cardNumber || inv.cardNumber || '',
          cardType: paymentDetails.cardType || inv.cardType || '',
          bankName: paymentDetails.bankName || inv.bankName || '',
          checkNumber: paymentDetails.checkNumber || inv.checkNumber || '',
          transferNumber: paymentDetails.transferNumber || inv.transferNumber || '',
          depositSlipNumber: paymentDetails.depositSlipNumber || inv.depositSlipNumber || '',
          onlinePaymentReference: paymentDetails.onlinePaymentReference || inv.onlinePaymentReference || '',
          insuranceCompany: paymentDetails.insuranceCompany || inv.insuranceCompany || '',
          policyNumber: paymentDetails.policyNumber || inv.policyNumber || '',
          claimNumber: paymentDetails.claimNumber || inv.claimNumber || '',
          insuranceSubMethod: paymentDetails.insuranceSubMethod || inv.insuranceSubMethod || '',
          notes: paymentDetails.notes || inv.notes || '',
          isDebtPayment: inv.isDebtPayment || false,
          originalInvoiceNumber: inv.originalInvoiceNumber
        };
      });

    // المدفوعات الصادرة (كافة المصروفات)
    const outgoingExpenses = expenses
      .filter(exp => exp.bankAccountId === accountId)
      .map(exp => {
        const isSalary = exp.category === 'salary';
        const supplier = suppliers.find(s => s.id === exp.supplierId) || {};
        const paymentDetails = exp.paymentDetails || {};
        
        let description = exp.description || exp.notes || '';
        if (isSalary) {
           description = `دفع راتب/مستحقات: ${exp.supplierName || exp.description || 'موظف'}`;
        } else if (exp.supplierId) {
           description = `دفعة للمورد: ${exp.supplierName || supplier.name || 'مورد'}`;
        } else {
           description = `مصروف (${exp.category || 'عام'}): ${description}`;
        }

        return {
          id: exp.id,
          date: exp.date,
          type: isSalary ? 'salary_payment' : (exp.supplierId ? 'supplier_payment' : 'expense_payment'),
          description: description,
          amount: -Math.abs(exp.amount || 0),
          reference: `EXP-${exp.id}`,
          status: 'completed',
          paymentMethod: paymentDetails.paymentMethod || exp.paymentMethod || 'cash',
          supplierId: exp.supplierId,
          supplierName: !isSalary && exp.supplierId ? (exp.supplierName || supplier.name || 'مورد') : undefined,
          employeeName: isSalary ? (exp.description || exp.supplierName || 'موظف') : undefined,
          cardNumber: paymentDetails.cardNumber || exp.cardNumber || '',
          cardType: paymentDetails.cardType || exp.cardType || '',
          bankName: paymentDetails.bankName || exp.bankName || '',
          checkNumber: paymentDetails.checkNumber || exp.checkNumber || '',
          transferNumber: paymentDetails.transferNumber || exp.transferNumber || '',
          depositSlipNumber: paymentDetails.depositSlipNumber || exp.depositSlipNumber || '',
          notes: paymentDetails.notes || exp.notes || ''
        };
      });

    allTransactions.push(
      ...patientPayments,
      ...outgoingExpenses
    );

    // ترتيب من الأحدث إلى الأقدم
    return allTransactions.sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  // الحصول على معاملات مريض معين
  const getPatientTransactions = (patientId) => {
    const patientInvoices = invoices.filter(inv => inv.patientId === patientId);
    const transactions = [];

    patientInvoices.forEach(inv => {
      if (inv.bankAccountId) {
        const paymentDetails = inv.paymentDetails || {};
        transactions.push({
          id: inv.id,
          date: inv.date,
          type: 'payment',
          description: inv.isDebtPayment
            ? `تسديد دين للفاتورة ${inv.originalInvoiceNumber}`
            : `دفعة للفاتورة ${inv.invoiceNumber}`,
          amount: inv.paidAmount || 0,
          reference: `INV-${inv.invoiceNumber}`,
          bankAccount: bankAccounts.find(acc => acc.id === inv.bankAccountId)?.bankName || '',
          paymentMethod: paymentDetails.paymentMethod || inv.paymentMethod || 'cash',
          cardNumber: paymentDetails.cardNumber || inv.cardNumber || '',
          checkNumber: paymentDetails.checkNumber || inv.checkNumber || '',
          transferNumber: paymentDetails.transferNumber || inv.transferNumber || '',
          insuranceCompany: paymentDetails.insuranceCompany || inv.insuranceCompany || '',
          insuranceSubMethod: paymentDetails.insuranceSubMethod || inv.insuranceSubMethod || '',
          notes: paymentDetails.notes || inv.notes || '',
          isDebtPayment: inv.isDebtPayment
        });
      }
    });

    return transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
  };

  const getAccountTypeLabel = (type) => {
    const accountType = accountTypes.find(t => t.value === type);
    return accountType ? accountType.label : type;
  };

  const getTransactionTypeLabel = (type) => {
    const transactionType = transactionTypes.find(t => t.value === type);
    return transactionType ? transactionType.label : type;
  };

  // رصيد الحساب
  const getAccountBalance = (accountId) => {
    const transactions = getAllTransactionsForAccount(accountId);
    const account = bankAccounts.find(acc => acc.id === accountId);
    const openingBalance = account?.openingBalance || 0;
    const totalTransactions = transactions.reduce((sum, t) => sum + (t.amount || 0), 0);
    return openingBalance + totalTransactions;
  };

  // إجمالي الوارد
  const getAccountTotalIncoming = (accountId) => {
    const transactions = getAllTransactionsForAccount(accountId);
    return transactions
      .filter(t => t.amount > 0)
      .reduce((sum, t) => sum + t.amount, 0);
  };

  // إجمالي الصادر
  const getAccountTotalOutgoing = (accountId) => {
    const transactions = getAllTransactionsForAccount(accountId);
    return transactions
      .filter(t => t.amount < 0)
      .reduce((sum, t) => sum + Math.abs(t.amount), 0);
  };


  // فلترة الحسابات البنكية
  const filteredAccounts = bankAccounts.filter(account => {
    const matchesSearch = account.bankName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      account.accountNumber.includes(searchTerm) ||
      (account.description && account.description.toLowerCase().includes(searchTerm.toLowerCase()));
    return matchesSearch;
  });

  // فلترة المعاملات مع دعم التأمين والطرق الفرعية
  const filteredTransactions = selectedAccountTransactions.filter(transaction => {
    let matches = true;
    if (startDate) {
      matches = matches && new Date(transaction.date) >= new Date(startDate);
    }
    if (endDate) {
      matches = matches && new Date(transaction.date) <= new Date(endDate + 'T23:59:59');
    }
    if (paymentMethodFilter !== 'all') {
      if (paymentMethodFilter === 'insurance') {
        matches = matches && transaction.paymentMethod === 'insurance';
        if (matches && insuranceSubMethodFilter !== 'all') {
          matches = matches && transaction.insuranceSubMethod === insuranceSubMethodFilter;
        }
      } else {
        matches = matches && transaction.paymentMethod === paymentMethodFilter;
      }
    }
    
    if (transactionTypeFilter === 'incoming') {
      matches = matches && transaction.amount > 0;
    } else if (transactionTypeFilter === 'outgoing') {
      matches = matches && transaction.amount < 0;
    }

    return matches;
  });

  // ========== دوال الطباعة ==========
  const formatDate = (dateString) => {
    if (!dateString) return 'غير محدد';
    const date = new Date(dateString);
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatTime = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  // طباعة كشف حساب البنك (مع الفلاتر)
  const generateAccountStatement = (account) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const currency = account.currency || 'LYD';
    const transactions = filteredTransactions; // حسب الفلاتر الحالية
    const openingBalance = account.openingBalance || 0;
    const totalIncoming = transactions.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0);

    // حساب ملخص طرق الدفع من المعاملات المفلترة
    const paymentSummary = {};
    transactions.forEach(t => {
      const method = t.paymentMethod || 'cash';
      if (!paymentSummary[method]) {
        paymentSummary[method] = { count: 0, total: 0 };
      }
      paymentSummary[method].count++;
      paymentSummary[method].total += Math.abs(t.amount);
    });

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>كشف حساب مفصل - ${account.bankName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 20px;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.6;
          }
          .header { 
            text-align: center; 
            margin-bottom: 30px;
            padding: 25px 20px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 15px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.1);
          }
          .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
            font-weight: bold;
          }
          .header h2 {
            font-size: 22px;
            margin-bottom: 15px;
            font-weight: 600;
          }
          .clinic-info {
            background: #f8f9fa;
            padding: 15px;
            margin-bottom: 20px;
            border-radius: 10px;
            border-right: 4px solid #4a90e2;
          }
          .account-summary {
            background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
            padding: 20px;
            margin: 25px 0;
            border-radius: 12px;
            border: 2px solid #4a90e2;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
          }
          .summary-item {
            background: white;
            padding: 15px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
          }
          .summary-item .label {
            color: #666;
            font-size: 14px;
            margin-bottom: 8px;
            display: block;
          }
          .summary-item .value {
            font-size: 18px;
            font-weight: bold;
            color: #4a90e2;
          }
          .summary-item.balance .value {
            font-size: 24px;
            color: #28a745;
          }
          .payment-summary {
            background: linear-gradient(135deg, #e3f2fd 0%, #bbdefb 100%);
            padding: 20px;
            margin: 25px 0;
            border-radius: 12px;
            border: 2px solid #2196f3;
          }
          .payment-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 10px;
          }
          .payment-item {
            background: white;
            padding: 12px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 6px rgba(0,0,0,0.05);
          }
          .payment-item .method {
            color: #555;
            font-size: 13px;
            margin-bottom: 5px;
            display: block;
          }
          .payment-item .count {
            font-size: 16px;
            font-weight: bold;
            color: #2196f3;
          }
          .payment-item .amount {
            font-size: 14px;
            color: #4caf50;
            margin-top: 5px;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 20px 0;
            font-size: 12px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 8px 6px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-weight: bold;
            font-size: 13px;
          }
          tbody tr:nth-child(even) {
            background-color: #f8f9fa;
          }
          .income { color: #28a745; }
          .expense { color: #dc3545; }
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 13px;
          }
          .card-details, .check-details, .transfer-details, .insurance-details {
            font-size: 11px;
            color: #666;
            margin-top: 3px;
          }
          @media print {
            body { 
              padding: 10px;
              font-size: 11px;
            }
            .header, th { 
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            @page {
              margin: 0.5cm;
            }
            table {
              font-size: 10px;
            }
            th, td {
              padding: 6px 4px;
            }
            .payment-grid {
              grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>كشف حساب مصرفي مفصل</h2>
          <p>${account.bankName} - ${account.accountNumber}</p>
          <p>الفترة: ${startDate ? formatDate(startDate) : 'البداية'} إلى ${endDate ? formatDate(endDate) : formatDate(new Date())}</p>
        </div>
        
        <div class="clinic-info">
          <p><strong>اسم العيادة:</strong> ${clinicName}</p>
          ${clinicPhone ? `<p><strong>هاتف العيادة:</strong> ${clinicPhone}</p>` : ''}
          <p><strong>اسم البنك:</strong> ${account.bankName}</p>
          <p><strong>رقم الحساب:</strong> ${account.accountNumber}</p>
          <p><strong>تاريخ الطباعة:</strong> ${formatDate(new Date())} - ${formatTime(new Date())}</p>
        </div>
        
        <div class="account-summary">
          <div class="summary-grid">
            <div class="summary-item">
              <span class="label">إجمالي الوارد</span>
              <span class="value income">+${totalIncoming.toFixed(2)} ${currency}</span>
            </div>
            <div class="summary-item balance">
              <span class="label">الرصيد الحالي (الفترة)</span>
              <span class="value">${(openingBalance + transactions.reduce((sum, t) => sum + t.amount, 0)).toFixed(2)} ${currency}</span>
            </div>
          </div>
        </div>
        
        <div class="payment-summary">
          <h3 style="color: #2196f3; margin-bottom: 15px;">ملخص طرق الدفع</h3>
          <div class="payment-grid">
            ${Object.entries(paymentSummary).map(([method, data]) => `
              <div class="payment-item">
                <span class="method">${getPaymentMethodLabel(method)}</span>
                <span class="count">${data.count} معاملة</span>
                <span class="amount">${data.total.toFixed(2)} ${currency}</span>
              </div>
            `).join('')}
          </div>
        </div>
        
        <h3 style="color: #4a90e2; margin: 20px 0; border-bottom: 2px solid #4a90e2; padding-bottom: 10px;">
          سجل المعاملات (${transactions.length})
        </h3>
        
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>نوع المعاملة</th>
              <th>الوصف</th>
              <th>طريقة الدفع</th>
              <th>تفاصيل الدفع</th>
              <th>المبلغ</th>
              <th>الرصيد</th>
            </tr>
          </thead>
          <tbody>
            ${(() => {
        let runningBalance = openingBalance;
        // ترتيب المعاملات تصاعدياً لحساب الرصيد التراكمي
        const sorted = [...transactions].sort((a, b) => new Date(a.date) - new Date(b.date));
        return sorted.map((transaction, index) => {
          runningBalance += transaction.amount;
          const isIncome = transaction.amount > 0;
          let paymentDetails = '';

          if (transaction.cardNumber) {
            paymentDetails = `<div class="card-details">البطاقة: ${transaction.cardNumber} (${transaction.cardType || ''})</div>`;
          } else if (transaction.checkNumber) {
            paymentDetails = `<div class="check-details">رقم الشيك: ${transaction.checkNumber}</div>`;
          } else if (transaction.transferNumber) {
            paymentDetails = `<div class="transfer-details">رقم الحوالة: ${transaction.transferNumber}</div>`;
          } else if (transaction.depositSlipNumber) {
            paymentDetails = `<div class="transfer-details">رقم الإيداع: ${transaction.depositSlipNumber}</div>`;
          } else if (transaction.insuranceCompany) {
            let sub = transaction.insuranceSubMethod ? ` (${getInsuranceSubMethodLabel(transaction.insuranceSubMethod)})` : '';
            paymentDetails = `<div class="insurance-details">شركة التأمين: ${transaction.insuranceCompany}${sub}</div>`;
          }

          return `
                  <tr>
                    <td>${formatDate(transaction.date)}<br><small>${formatTime(transaction.date)}</small></td>
                    <td>${getTransactionTypeLabel(transaction.type)}</td>
                    <td>${transaction.description}<br><small>${transaction.reference}</small></td>
                    <td>${getPaymentMethodLabel(transaction.paymentMethod)}</td>
                    <td>${paymentDetails}</td>
                    <td class="${isIncome ? 'income' : 'expense'}">
                      ${isIncome ? '+' : '-'}${Math.abs(transaction.amount).toFixed(2)} ${currency}
                    </td>
                    <td>${runningBalance.toFixed(2)} ${currency}</td>
                  </tr>
                `;
        }).join('');
      })()}
          </tbody>
        </table>
        
        <div class="footer">
          <p><strong>كشف حساب مصرفي مفصل - ${account.bankName}</strong></p>
          <p>تم إنشاء هذا الكشف بواسطة نظام إدارة عيادة الأسنان</p>
          <p style="margin-top: 20px; font-size: 12px; color: #999;">
            🏥 العناية بصحتكم المالية هي جزء من خدمتنا 🏥
          </p>
        </div>
        
        <script>
          window.onload = function() { 
            setTimeout(function() {
              window.print(); 
              setTimeout(function() {
                window.close();
              }, 500);
            }, 500);
          }
        <\/script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // طباعة كشف مريض مع تطبيق الفلاتر الحالية
  const generateFilteredPatientStatement = (patient) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    // جلب جميع معاملات المريض ثم تطبيق الفلاتر الحالية
    let patientTransactions = getPatientTransactions(patient.patientId);

    // تطبيق الفلاتر الزمنية
    if (startDate) {
      patientTransactions = patientTransactions.filter(t => new Date(t.date) >= new Date(startDate));
    }
    if (endDate) {
      patientTransactions = patientTransactions.filter(t => new Date(t.date) <= new Date(endDate + 'T23:59:59'));
    }
    // تطبيق فلتر طريقة الدفع والطريقة الفرعية للتأمين
    if (paymentMethodFilter !== 'all') {
      if (paymentMethodFilter === 'insurance') {
        patientTransactions = patientTransactions.filter(t => t.paymentMethod === 'insurance');
        if (insuranceSubMethodFilter !== 'all') {
          patientTransactions = patientTransactions.filter(t => t.insuranceSubMethod === insuranceSubMethodFilter);
        }
      } else {
        patientTransactions = patientTransactions.filter(t => t.paymentMethod === paymentMethodFilter);
      }
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const patientFullInfo = patients.find(p => p.id === patient.patientId) || {};
    const totalPaid = patientTransactions.reduce((sum, t) => sum + (t.amount || 0), 0);
    const currency = selectedAccount?.currency || settings.currency || 'LYD';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>كشف حساب مريض - ${patient.patientName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 20px;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.6;
          }
          .header { 
            text-align: center; 
            margin-bottom: 30px;
            padding: 25px 20px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 15px;
            box-shadow: 0 4px 15px rgba(0,0,0,0.1);
          }
          .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
            font-weight: bold;
          }
          .header h2 {
            font-size: 22px;
            margin-bottom: 15px;
            font-weight: 600;
          }
          .patient-info {
            background: #f8f9fa;
            padding: 20px;
            margin-bottom: 20px;
            border-radius: 10px;
            border-right: 4px solid #4a90e2;
          }
          .info-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 15px;
          }
          .info-item {
            margin-bottom: 10px;
          }
          .info-item strong {
            color: #4a90e2;
            margin-left: 10px;
          }
          .account-summary {
            background: linear-gradient(135deg, #e3f2fd 0%, #bbdefb 100%);
            padding: 20px;
            margin: 25px 0;
            border-radius: 12px;
            border: 2px solid #2196f3;
            text-align: center;
          }
          .summary-value {
            font-size: 32px;
            font-weight: bold;
            color: #28a745;
            margin: 10px 0;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 20px 0;
            font-size: 12px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 8px 6px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-weight: bold;
            font-size: 13px;
          }
          tbody tr:nth-child(even) {
            background-color: #f8f9fa;
          }
          .payment-method {
            font-size: 11px;
            color: #666;
          }
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 13px;
          }
          @media print {
            body { 
              padding: 10px;
              font-size: 11px;
            }
            .header, th { 
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            @page {
              margin: 0.5cm;
            }
            table {
              font-size: 10px;
            }
            th, td {
              padding: 6px 4px;
            }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>كشف حساب المريض</h2>
          <p>${patient.patientName}</p>
          <p>الحساب: ${selectedAccount?.bankName || patient.accountName} - ${selectedAccount?.accountNumber || patient.accountNumber}</p>
          <p>الفترة: ${startDate ? formatDate(startDate) : 'البداية'} إلى ${endDate ? formatDate(endDate) : formatDate(new Date())}</p>
        </div>
        
        <div class="patient-info">
          <div class="info-grid">
            <div>
              <div class="info-item"><strong>اسم المريض:</strong> ${patient.patientName}</div>
              ${patientFullInfo.phone ? `<div class="info-item"><strong>رقم الهاتف:</strong> ${patientFullInfo.phone}</div>` : ''}
              ${patientFullInfo.mobile ? `<div class="info-item"><strong>رقم الجوال:</strong> ${patientFullInfo.mobile}</div>` : ''}
            </div>
            <div>
              <div class="info-item"><strong>رقم الملف:</strong> ${patientFullInfo.fileNumber || 'غير محدد'}</div>
              ${patientFullInfo.nationalId ? `<div class="info-item"><strong>رقم الهوية:</strong> ${patientFullInfo.nationalId}</div>` : ''}
            </div>
            <div>
              <div class="info-item"><strong>آخر دفعة:</strong> ${patientTransactions.length > 0 ? formatDate(patientTransactions[0].date) : 'لا توجد'}</div>
              <div class="info-item"><strong>عدد المعاملات:</strong> ${patientTransactions.length}</div>
            </div>
          </div>
        </div>
        
        <div class="account-summary">
          <h3 style="color: #2196f3; margin-bottom: 10px;">إجمالي المدفوعات</h3>
          <div class="summary-value">${totalPaid.toFixed(2)} ${currency}</div>
          <p>إجمالي المبالغ التي دفعها المريض خلال الفترة المحددة</p>
        </div>
        
        <h3 style="color: #4a90e2; margin: 20px 0; border-bottom: 2px solid #4a90e2; padding-bottom: 10px;">
          سجل مدفوعات المريض (${patientTransactions.length})
        </h3>
        
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>الوصف</th>
              <th>المرجع</th>
              <th>طريقة الدفع</th>
              <th>الحساب البنكي</th>
              <th>المبلغ</th>
            </tr>
          </thead>
          <tbody>
            ${patientTransactions.map((transaction, index) => {
      const paymentMethodLabel = getPaymentMethodLabel(transaction.paymentMethod);
      let paymentDetails = '';

      if (transaction.cardNumber) {
        paymentDetails = `<br><small>رقم البطاقة: ${transaction.cardNumber}</small>`;
      } else if (transaction.checkNumber) {
        paymentDetails = `<br><small>رقم الشيك: ${transaction.checkNumber}</small>`;
      } else if (transaction.transferNumber) {
        paymentDetails = `<br><small>رقم الحوالة: ${transaction.transferNumber}</small>`;
      } else if (transaction.insuranceCompany) {
        let sub = transaction.insuranceSubMethod ? ` (${getInsuranceSubMethodLabel(transaction.insuranceSubMethod)})` : '';
        paymentDetails = `<br><small>تأمين: ${transaction.insuranceCompany}${sub}</small>`;
      }

      return `
                <tr>
                  <td>${formatDate(transaction.date)}<br><small>${formatTime(transaction.date)}</small></td>
                  <td>${transaction.description}</td>
                  <td>${transaction.reference}</td>
                  <td class="payment-method">${paymentMethodLabel}${paymentDetails}</td>
                  <td>${transaction.bankAccount}</td>
                  <td style="color: #28a745; font-weight: bold;">${transaction.amount.toFixed(2)} ${currency}</td>
                </tr>
              `;
    }).join('')}
            ${patientTransactions.length === 0 ? `
              <tr>
                <td colspan="6" class="text-center" style="padding: 20px; color: #666;">
                  لا توجد مدفوعات مسجلة لهذا المريض ضمن الفترة المحددة
                </td>
              </tr>
            ` : ''}
          </tbody>
        </table>
        
        <div class="footer">
          <p><strong>كشف حساب المريض - ${patient.patientName}</strong></p>
          <p>تم إنشاء هذا الكشف بواسطة نظام إدارة عيادة الأسنان</p>
          <p style="margin-top: 20px; font-size: 12px; color: #999;">
            🏥 نحرص على توثيق جميع المعاملات المالية بدقة 🏥
          </p>
        </div>
        
        <script>
          window.onload = function() { 
            setTimeout(function() {
              window.print(); 
              setTimeout(function() {
                window.close();
              }, 500);
            }, 500);
          }
        <\/script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const currencySymbol = settings.currency || 'د.ل';

  // ========== عرض الصفحة الرئيسية للحسابات البنكية ==========
  const renderBankAccountsView = () => (
    <>
      {/* إحصائيات مالية */}
      <div className="row mb-4">
        <div className="col-lg-4 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(74, 144, 226, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-university"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {bankAccounts.length}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  إجمالي الحسابات
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-4 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #28a745 0%, #20c997 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(40, 167, 69, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-money-bill-wave"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {bankAccounts.reduce((sum, acc) => sum + getAccountBalance(acc.id), 0).toFixed(2)}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  إجمالي الأرصدة
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-4 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c61 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(255, 107, 53, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-arrow-down"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {bankAccounts.reduce((sum, acc) => sum + getAccountTotalIncoming(acc.id), 0).toFixed(2)}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  إجمالي الوارد
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* البحث والتصفية */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-filter me-2"></i>
            البحث والتصفية
          </h5>
        </div>
        <div className="card-body">
          <div className="row">
            <div className="col-md-6 mb-3">
              <input
                type="text"
                className="form-control"
                placeholder="ابحث باسم البنك، رقم الحساب، أو الوصف..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="col-md-3 mb-3">
              <select
                className="form-control"
                value={searchTerm ? 'search' : ''}
                onChange={(e) => {
                  if (e.target.value === 'active') {
                    setSearchTerm('');
                  }
                }}
              >
                <option value="">جميع الحسابات</option>
                <option value="active">الحسابات النشطة فقط</option>
              </select>
            </div>
            <div className="col-md-3 mb-3 d-flex align-items-end">
              <button
                className="btn btn-secondary w-100"
                onClick={() => setSearchTerm('')}
              >
                <i className="fas fa-times me-2"></i>
                مسح البحث
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* جدول الحسابات البنكية - تم إزالة عمود عدد المرضى */}
      <div className="card">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-list me-2"></i>
            قائمة الحسابات البنكية ({filteredAccounts.length})
          </h5>
        </div>
        <div className="card-body p-0">
          <div className="table-scroll-container">
            <div 
              className={`table-responsive ${accountsScroll.className}`}
            ref={accountsScroll.ref}
            onMouseDown={accountsScroll.onMouseDown}
            onMouseLeave={accountsScroll.onMouseLeave}
            onMouseUp={accountsScroll.onMouseUp}
            onMouseMove={accountsScroll.onMouseMove}
            style={accountsScroll.style}
          >
            <table className="table table-hover mb-0" style={{ minWidth: '800px' }}>
              <thead>
                <tr>
                  <th>البنك</th>
                  <th>رقم الحساب</th>
                  <th>الوصف</th>
                  <th>نوع الحساب</th>
                  <th>الرصيد الحالي</th>
                  <th>إجمالي الوارد</th>
                  <th>إجمالي الصادر</th>
                  <th>الحالة</th>
                  <th className="text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredAccounts.map(account => {
                  const balance = getAccountBalance(account.id);
                  const incoming = getAccountTotalIncoming(account.id);

                  return (
                    <tr key={account.id} className={!account.isActive ? 'table-secondary' : ''}>
                      <td>
                        <div className="d-flex align-items-center">
                          <div style={{
                            width: '30px',
                            height: '30px',
                            borderRadius: '50%',
                            background: 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginLeft: '10px',
                            color: 'white'
                          }}>
                            <i className="fas fa-university"></i>
                          </div>
                          <div>
                            <strong>{account.bankName}</strong>
                            {account.branchCode && (
                              <small className="d-block text-muted">فرع: {account.branchCode}</small>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="badge bg-secondary">{account.accountNumber}</span>
                        {account.iban && (
                          <small className="d-block text-muted">IBAN: ${account.iban}</small>
                        )}
                      </td>
                      <td>{account.description || '-'}</td>
                      <td>
                        <span className={`badge ${account.accountType === 'current' ? 'bg-primary' :
                            account.accountType === 'savings' ? 'bg-success' :
                              account.accountType === 'payroll' ? 'bg-warning' : 'bg-secondary'
                          }`}>
                          {getAccountTypeLabel(account.accountType)}
                        </span>
                      </td>
                      <td>
                        <span className={`fw-bold ${balance >= 0 ? 'text-success' : 'text-danger'}`}>
                          {balance.toFixed(2)} {account.currency || currencySymbol}
                        </span>
                      </td>
                      <td>
                        <span className="text-success">
                          <i className="fas fa-arrow-down me-1"></i>
                          {incoming.toFixed(2)}
                        </span>
                      </td>
                      <td>
                        <span className="text-danger">
                          <i className="fas fa-arrow-up me-1"></i>
                          {getAccountTotalOutgoing(account.id).toFixed(2)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${account.isActive ? 'bg-success' : 'bg-danger'}`}>
                          {account.isActive ? 'نشط' : 'غير نشط'}
                        </span>
                      </td>
                      <td>
                        <div className="d-flex flex-column align-items-center gap-1">
                          <div className="d-flex gap-1 mb-1">
                            <button
                              className="btn btn-info btn-sm"
                              onClick={() => openTransactionsModal(account)}
                              title="عرض المعاملات"
                            >
                              <i className="fas fa-history"></i>
                            </button>
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => generateAccountStatement(account)}
                              title="كشف حساب"
                            >
                              <i className="fas fa-file-invoice"></i>
                            </button>
                          </div>
                          <div className="d-flex gap-1">
                            <button
                              className="btn btn-warning btn-sm"
                              onClick={() => openEditModal(account)}
                              title="تعديل"
                            >
                              <i className="fas fa-edit"></i>
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteAccount(account.id)}
                              title="حذف"
                            >
                              <i className="fas fa-trash"></i>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredAccounts.length === 0 && (
                  <tr>
                    <td colSpan="8" className="text-center py-5">
                      <div className="empty-state">
                        <i className="fas fa-university fa-3x text-muted mb-3"></i>
                        <h5 className="text-muted">لا توجد حسابات بنكية</h5>
                        <p className="text-muted">
                          {searchTerm
                            ? 'لم يتم العثور على حسابات تطابق بحثك'
                            : 'ابدأ بإضافة أول حساب بنكي إلى النظام'
                          }
                        </p>
                        <button
                          className="btn btn-primary mt-3"
                          onClick={() => setShowAddModal(true)}
                        >
                          <i className="fas fa-plus me-2"></i>
                          إضافة أول حساب
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      </div>
    </>
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>
            <i className="fas fa-university me-2"></i>
            إدارة الحسابات البنكية
          </h1>
          <p>
            إدارة الحسابات البنكية وتتبع جميع المعاملات وطرق الدفع بالتفصيل
          </p>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
            <i className="fas fa-plus me-2"></i>
            إضافة حساب بنكي
          </button>
        </div>
      </div>

      {renderBankAccountsView()}

      {/* ========== جميع المودالات ========== */}

      {/* Modal إضافة حساب بنكي */}
      {showAddModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-plus me-2"></i>
                إضافة حساب بنكي جديد
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowAddModal(false)}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label">اسم المصرف <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="مثال: مصرف الجمهورية، البنك الأهلي، إلخ"
                    value={formData.bankName}
                    onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label">رقم الحساب <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="رقم الحساب البنكي"
                    value={formData.accountNumber}
                    onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label">الوصف</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    placeholder="وصف الحساب (اختياري)..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowAddModal(false)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddAccount}
              >
                <i className="fas fa-save me-2"></i>
                حفظ الحساب
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal تعديل حساب بنكي */}
      {showEditModal && selectedAccount && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-edit me-2"></i>
                تعديل حساب بنكي
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowEditModal(false)}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label">اسم المصرف <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.bankName}
                    onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label">رقم الحساب <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.accountNumber}
                    onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label">الوصف</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowEditModal(false)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleEditAccount}
              >
                <i className="fas fa-save me-2"></i>
                حفظ التعديلات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal عرض المعاملات */}
      {showTransactionsModal && selectedAccount && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '1400px', maxHeight: '90vh' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-history me-2"></i>
                سجل معاملات {selectedAccount.bankName}
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowTransactionsModal(false)}
              ></button>
            </div>
            <div className="modal-body" style={{ overflowY: 'auto', maxHeight: 'calc(90vh - 120px)' }}>
              {/* إحصائيات الحساب - تعتمد على المعاملات المفلترة */}
              {(() => {
                // حساب الإحصائيات من filteredTransactions
                const count = filteredTransactions.length;
                const totalIncoming = filteredTransactions.filter(t => t.amount > 0).reduce((sum, t) => sum + t.amount, 0);
                const totalOutgoing = filteredTransactions.filter(t => t.amount < 0).reduce((sum, t) => sum + Math.abs(t.amount), 0);
                // حساب الرصيد الحالي بعد الفلترة (البدء من رصيد الافتتاح ثم إضافة المعاملات المفلترة مرتبة)
                const sorted = [...filteredTransactions].sort((a, b) => new Date(a.date) - new Date(b.date));
                let balanceAfterFilter = selectedAccount.openingBalance || 0;
                sorted.forEach(t => { balanceAfterFilter += t.amount; });

                // ملخص طرق الدفع من المعاملات المفلترة
                const paymentSummary = {};
                filteredTransactions.forEach(t => {
                  const method = t.paymentMethod || 'cash';
                  if (!paymentSummary[method]) {
                    paymentSummary[method] = { count: 0, total: 0 };
                  }
                  paymentSummary[method].count++;
                  paymentSummary[method].total += Math.abs(t.amount);
                });

                return (
                  <>
                    <div className="row mb-4">
                      <div className="col">
                        <div className="card text-center h-100">
                          <div className="card-body">
                            <h6 className="text-muted" style={{ fontSize: '0.85rem' }}>عدد المعاملات</h6>
                            <h4 className="text-primary">{count}</h4>
                          </div>
                        </div>
                      </div>
                      <div className="col">
                        <div className="card text-center h-100">
                          <div className="card-body">
                            <h6 className="text-muted" style={{ fontSize: '0.85rem' }}>إجمالي الوارد</h6>
                            <h4 className="text-success">{totalIncoming.toFixed(2)} {selectedAccount.currency || currencySymbol}</h4>
                          </div>
                        </div>
                      </div>
                      <div className="col">
                        <div className="card text-center h-100">
                          <div className="card-body">
                            <h6 className="text-muted" style={{ fontSize: '0.85rem' }}>إجمالي الصادر</h6>
                            <h4 className="text-danger">{totalOutgoing.toFixed(2)} {selectedAccount.currency || currencySymbol}</h4>
                          </div>
                        </div>
                      </div>
                      <div className="col">
                        <div className="card text-center h-100">
                          <div className="card-body">
                            <h6 className="text-muted" style={{ fontSize: '0.85rem' }}>الرصيد المفلتر</h6>
                            <h4 className={`${balanceAfterFilter >= 0 ? 'text-success' : 'text-danger'}`}>
                              {balanceAfterFilter.toFixed(2)} {selectedAccount.currency || currencySymbol}
                            </h4>
                          </div>
                        </div>
                      </div>
                      <div className="col">
                        <div className="card text-center h-100">
                          <div className="card-body">
                            <h6 className="text-muted" style={{ fontSize: '0.85rem' }}>الرصيد الفعلي</h6>
                            <h4 className={`${getAccountBalance(selectedAccount.id) >= 0 ? 'text-success' : 'text-danger'}`}>
                              {getAccountBalance(selectedAccount.id).toFixed(2)} {selectedAccount.currency || currencySymbol}
                            </h4>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* ملخص طرق الدفع حسب الفلترة */}
                    <div className="row mb-4">
                      <div className="col-md-12">
                        <div className="card">
                          <div className="card-header">
                            <h6 className="mb-0">
                              <i className="fas fa-credit-card me-2"></i>
                              ملخص طرق الدفع (حسب الفلترة)
                            </h6>
                          </div>
                          <div className="card-body">
                            <div className="row">
                              {Object.entries(paymentSummary).map(([method, data]) => (
                                <div className="col-md-3 col-sm-6 mb-3" key={method}>
                                  <div className="payment-method-card p-3 border rounded">
                                    <div className="d-flex justify-content-between align-items-center">
                                      <div>
                                        <h6 className="mb-1">{getPaymentMethodLabel(method)}</h6>
                                        <small className="text-muted">{data.count} معاملة</small>
                                      </div>
                                      <div className="text-end">
                                        <div className="text-success fw-bold">
                                          {data.total.toFixed(2)} {selectedAccount.currency || currencySymbol}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ))}
                              {Object.keys(paymentSummary).length === 0 && (
                                <div className="col-12 text-center text-muted">لا توجد معاملات</div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* ✅ فلاتر البحث – تم تعديل زر مسح الفلاتر ليصبح أصغر */}
              <div className="row mb-3 align-items-end">
                <div className="col-md-2">
                  <label className="form-label">من تاريخ</label>
                  <input
                    type="date"
                    className="form-control"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label">إلى تاريخ</label>
                  <input
                    type="date"
                    className="form-control"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label">نوع المعاملة</label>
                  <select
                    className="form-select"
                    value={transactionTypeFilter}
                    onChange={(e) => setTransactionTypeFilter(e.target.value)}
                  >
                    <option value="all">الكل</option>
                    <option value="incoming">الوارد فقط</option>
                    <option value="outgoing">الصادر فقط</option>
                  </select>
                </div>
                <div className="col-md-2">
                  <label className="form-label">طريقة الدفع</label>
                  <select
                    className="form-select"
                    value={paymentMethodFilter}
                    onChange={(e) => {
                      setPaymentMethodFilter(e.target.value);
                      setInsuranceSubMethodFilter('all');
                    }}
                  >
                    {paymentMethods.map(method => (
                      <option key={method.value} value={method.value}>{method.label}</option>
                    ))}
                  </select>
                </div>
                {paymentMethodFilter === 'insurance' && (
                  <div className="col-md-2">
                    <label className="form-label">طريقة دفع التأمين</label>
                    <select
                      className="form-select"
                      value={insuranceSubMethodFilter}
                      onChange={(e) => setInsuranceSubMethodFilter(e.target.value)}
                    >
                      {insuranceSubMethods.map(sub => (
                        <option key={sub.value} value={sub.value}>{sub.label}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="col-md-2 d-flex align-items-end">
                  <button
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                      setPaymentMethodFilter('all');
                      setInsuranceSubMethodFilter('all');
                      setTransactionTypeFilter('all');
                    }}
                  >
                    <i className="fas fa-times me-1"></i>
                    مسح الفلاتر
                  </button>
                </div>
              </div>

              {/* جدول المعاملات مع زر طباعة لكل دفعة مريض */}
              <div 
                className={`table-responsive ${transactionsScroll.className}`}
                ref={transactionsScroll.ref}
                onMouseDown={transactionsScroll.onMouseDown}
                onMouseLeave={transactionsScroll.onMouseLeave}
                onMouseUp={transactionsScroll.onMouseUp}
                onMouseMove={transactionsScroll.onMouseMove}
                style={transactionsScroll.style}
              >
                <table className="table table-hover" style={{ minWidth: '900px' }}>
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>نوع المعاملة</th>
                      <th>الوصف</th>
                      <th>المرجع</th>
                      <th>طريقة الدفع</th>
                      <th>تفاصيل الدفع</th>
                      <th>المبلغ</th>
                      <th>الرصيد</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      let runningBalance = selectedAccount.openingBalance || 0;
                      // ترتيب المعاملات تصاعدياً لحساب الرصيد التراكمي الصحيح
                      const sorted = [...filteredTransactions].sort((a, b) => new Date(a.date) - new Date(b.date));
                      return sorted.map((transaction, index) => {
                        runningBalance += transaction.amount;
                        const isIncome = transaction.amount > 0;

                        let paymentDetails = '';
                        if (transaction.cardNumber) {
                          paymentDetails = `البطاقة: ${transaction.cardNumber} ${transaction.cardType ? `(${transaction.cardType})` : ''}`;
                        } else if (transaction.checkNumber) {
                          paymentDetails = `رقم الشيك: ${transaction.checkNumber}`;
                        } else if (transaction.transferNumber) {
                          paymentDetails = `رقم الحوالة: ${transaction.transferNumber}`;
                        } else if (transaction.depositSlipNumber) {
                          paymentDetails = `رقم الإيداع: ${transaction.depositSlipNumber}`;
                        } else if (transaction.onlinePaymentReference) {
                          paymentDetails = `المرجع: ${transaction.onlinePaymentReference}`;
                        } else if (transaction.insuranceCompany) {
                          let sub = transaction.insuranceSubMethod ? ` - ${getInsuranceSubMethodLabel(transaction.insuranceSubMethod)}` : '';
                          paymentDetails = `تأمين: ${transaction.insuranceCompany}${sub}`;
                        }

                        return (
                          <tr key={transaction.id}>
                            <td>
                              {formatDate(transaction.date)}
                              <br />
                              <small className="text-muted">{formatTime(transaction.date)}</small>
                            </td>
                            <td>
                              <span className={`badge ${transaction.type === 'patient_payment' ? 'bg-success' :
                                  transaction.type === 'supplier_payment' ? 'bg-warning' :
                                    transaction.type === 'salary_payment' ? 'bg-danger' : 'bg-secondary'
                                }`}>
                                {getTransactionTypeLabel(transaction.type)}
                              </span>
                            </td>
                            <td>
                              {transaction.description}
                              {transaction.patientName && transaction.type === 'patient_payment' && (
                                <div>
                                  <small className="text-muted">
                                    المريض: {transaction.patientName}
                                  </small>
                                </div>
                              )}
                              {transaction.isDebtPayment && (
                                <div>
                                  <small className="text-muted text-info">
                                    (تسديد دين)
                                  </small>
                                </div>
                              )}
                            </td>
                            <td>
                              <small className="text-muted">{transaction.reference || '-'}</small>
                            </td>
                            <td>
                              <span className={`badge ${transaction.paymentMethod === 'cash' ? 'bg-success' :
                                  transaction.paymentMethod === 'card' ? 'bg-primary' :
                                    transaction.paymentMethod === 'bank_transfer' ? 'bg-info' :
                                      transaction.paymentMethod === 'transfer' ? 'bg-info' :
                                        transaction.paymentMethod === 'check' ? 'bg-warning' :
                                          transaction.paymentMethod === 'insurance' ? 'bg-secondary' : 'bg-light'
                                }`}>
                                {getPaymentMethodLabel(transaction.paymentMethod)}
                              </span>
                            </td>
                            <td>
                              <small className="text-muted">{paymentDetails}</small>
                              {transaction.notes && (
                                <div>
                                  <small className="text-muted">ملاحظات: {transaction.notes}</small>
                                </div>
                              )}
                            </td>
                            <td className={isIncome ? 'text-success' : 'text-danger'}>
                              {isIncome ? '+' : '-'}{Math.abs(transaction.amount).toFixed(2)} {selectedAccount.currency || currencySymbol}
                            </td>
                            <td>
                              <span className={`fw-bold ${runningBalance >= 0 ? 'text-success' : 'text-danger'}`}>
                                {runningBalance.toFixed(2)} {selectedAccount.currency || currencySymbol}
                              </span>
                            </td>
                            <td>
                              <div className="d-flex gap-1">
                                {transaction.patientId && (
                                  <>
                                    <button
                                      className="btn btn-sm btn-info"
                                      onClick={() => {
                                        const patientInfo = patients.find(p => p.id === transaction.patientId) || {};
                                        openPatientDetailsModal({
                                          ...patientInfo,
                                          patientId: transaction.patientId,
                                          patientName: transaction.patientName,
                                          totalPaid: transaction.amount
                                        }, selectedAccount);
                                      }}
                                      title="تفاصيل المريض"
                                    >
                                      <i className="fas fa-user"></i>
                                    </button>
                                    <button
                                      className="btn btn-sm btn-primary"
                                      onClick={() => {
                                        const patient = {
                                          patientId: transaction.patientId,
                                          patientName: transaction.patientName,
                                          totalPaid: Math.abs(transaction.amount),
                                          lastPaymentDate: transaction.date
                                        };
                                        generateFilteredPatientStatement(patient);
                                      }}
                                      title="طباعة كشف المريض (مع الفلاتر)"
                                    >
                                      <i className="fas fa-print"></i>
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                    {filteredTransactions.length === 0 && (
                      <tr>
                        <td colSpan="9" className="text-center py-4">
                          <i className="fas fa-inbox fa-3x text-muted mb-3"></i>
                          <p className="text-muted">
                            {startDate || endDate || paymentMethodFilter !== 'all'
                              ? 'لا توجد معاملات تطابق الفلترة المحددة'
                              : 'لا توجد معاملات مسجلة لهذا الحساب'
                            }
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowTransactionsModal(false)}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal تفاصيل المريض */}
      {showPatientDetailsModal && selectedPatient && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '800px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-user me-2"></i>
                تفاصيل المريض - {selectedPatient.patientName}
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowPatientDetailsModal(false)}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row mb-4">
                <div className="col-md-6">
                  <div className="card">
                    <div className="card-header">
                      <h6 className="mb-0">معلومات المريض</h6>
                    </div>
                    <div className="card-body">
                      <div className="mb-2">
                        <strong>الاسم:</strong> {selectedPatient.patientName}
                      </div>
                      {selectedPatient.phone && (
                        <div className="mb-2">
                          <strong>الهاتف:</strong> {selectedPatient.phone}
                        </div>
                      )}
                      {selectedPatient.mobile && (
                        <div className="mb-2">
                          <strong>الجوال:</strong> {selectedPatient.mobile}
                        </div>
                      )}
                      {selectedPatient.nationalId && (
                        <div className="mb-2">
                          <strong>رقم الهوية:</strong> {selectedPatient.nationalId}
                        </div>
                      )}
                      {selectedPatient.fileNumber && (
                        <div className="mb-2">
                          <strong>رقم الملف:</strong> {selectedPatient.fileNumber}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="card">
                    <div className="card-header">
                      <h6 className="mb-0">معلومات الحساب</h6>
                    </div>
                    <div className="card-body">
                      <div className="mb-2">
                        <strong>البنك:</strong> {selectedPatient.accountName || selectedAccount?.bankName}
                      </div>
                      <div className="mb-2">
                        <strong>رقم الحساب:</strong> {selectedPatient.accountNumber || selectedAccount?.accountNumber}
                      </div>
                      <div className="mb-2">
                        <strong>إجمالي المدفوعات:</strong>
                        <span className="text-success fw-bold ms-2">
                          {selectedPatient.totalPaid?.toFixed(2) || '0.00'} {selectedAccount?.currency || currencySymbol}
                        </span>
                      </div>
                      {selectedPatient.lastPaymentDate && (
                        <div className="mb-2">
                          <strong>آخر دفعة:</strong> {formatDate(selectedPatient.lastPaymentDate)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="row">
                <div className="col-md-12">
                  <div className="card">
                    <div className="card-header d-flex justify-content-between align-items-center">
                      <h6 className="mb-0">سجل مدفوعات المريض</h6>
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => generateFilteredPatientStatement(selectedPatient)}
                      >
                        <i className="fas fa-print me-1"></i>
                        طباعة الكشف (مع الفلاتر)
                      </button>
                    </div>
                    <div className="card-body">
                      <div 
                        className={`table-responsive ${patientTransactionsScroll.className}`}
                        ref={patientTransactionsScroll.ref}
                        onMouseDown={patientTransactionsScroll.onMouseDown}
                        onMouseLeave={patientTransactionsScroll.onMouseLeave}
                        onMouseUp={patientTransactionsScroll.onMouseUp}
                        onMouseMove={patientTransactionsScroll.onMouseMove}
                        style={patientTransactionsScroll.style}
                      >
                        <table className="table table-sm" style={{ minWidth: '700px' }}>
                          <thead>
                            <tr>
                              <th>التاريخ</th>
                              <th>الوصف</th>
                              <th>المرجع</th>
                              <th>طريقة الدفع</th>
                              <th>المبلغ</th>
                            </tr>
                          </thead>
                          <tbody>
                            {getPatientTransactions(selectedPatient.patientId).map((transaction, index) => (
                              <tr key={transaction.id}>
                                <td>
                                  {formatDate(transaction.date)}
                                  <br />
                                  <small className="text-muted">{formatTime(transaction.date)}</small>
                                </td>
                                <td>
                                  {transaction.description}
                                  {transaction.isDebtPayment && (
                                    <small className="text-info d-block">(تسديد دين)</small>
                                  )}
                                </td>
                                <td>{transaction.reference}</td>
                                <td>
                                  <span className={`badge ${transaction.paymentMethod === 'cash' ? 'bg-success' :
                                      transaction.paymentMethod === 'card' ? 'bg-primary' :
                                        transaction.paymentMethod === 'bank_transfer' ? 'bg-info' :
                                          transaction.paymentMethod === 'transfer' ? 'bg-info' :
                                            transaction.paymentMethod === 'check' ? 'bg-warning' :
                                              transaction.paymentMethod === 'insurance' ? 'bg-secondary' : 'bg-light'
                                    }`}>
                                    {getPaymentMethodLabel(transaction.paymentMethod)}
                                  </span>
                                  {transaction.cardNumber && (
                                    <div>
                                      <small className="text-muted">رقم البطاقة: {transaction.cardNumber}</small>
                                    </div>
                                  )}
                                  {transaction.checkNumber && (
                                    <div>
                                      <small className="text-muted">رقم الشيك: {transaction.checkNumber}</small>
                                    </div>
                                  )}
                                  {transaction.transferNumber && (
                                    <div>
                                      <small className="text-muted">رقم الحوالة: {transaction.transferNumber}</small>
                                    </div>
                                  )}
                                  {transaction.insuranceCompany && (
                                    <div>
                                      <small className="text-muted">
                                        تأمين: {transaction.insuranceCompany}
                                        {transaction.insuranceSubMethod && ` (${getInsuranceSubMethodLabel(transaction.insuranceSubMethod)})`}
                                      </small>
                                    </div>
                                  )}
                                </td>
                                <td className="text-success fw-bold">
                                  {transaction.amount.toFixed(2)} {selectedAccount?.currency || currencySymbol}
                                </td>
                              </tr>
                            ))}
                            {getPatientTransactions(selectedPatient.patientId).length === 0 && (
                              <tr>
                                <td colSpan="5" className="text-center py-3">
                                  <i className="fas fa-receipt text-muted me-2"></i>
                                  لا توجد مدفوعات مسجلة
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowPatientDetailsModal(false)}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BankAccounts;