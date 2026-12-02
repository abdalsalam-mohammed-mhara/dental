// components/Reports.js
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  getInvoices,
  getProducts,
  getSettings,
  getExpenses,
  getCustomers,
  getInsuranceCompanies,
  getBankAccounts,
  getSuppliers,
  getAssets,
  getUsers,
  getAssetCategories,
  getMaintenanceLogs,
  addExpense,
  updateInvoice
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import { getInvoiceRevenue, getInvoiceProfit } from '../utils/invoiceTotals';
import { useDraggableScroll } from '../hooks/useDraggableScroll';
import '../styles/invoice-modal.css';

const Reports = () => {
  const { activeBranch } = useBranch();
  const { showError, showSuccess } = useModal();

  // ========== تحديد التاريخ الافتراضي (آخر 30 يوم) ==========
  const getDefaultDates = () => {
    const today = new Date();
    const monthAgo = new Date(today);
    monthAgo.setDate(monthAgo.getDate() - 30);
    return {
      from: monthAgo.toISOString().split('T')[0],
      to: today.toISOString().split('T')[0]
    };
  };

  // ========== حالات التقرير الرئيسية ==========
  const [reports, setReports] = useState({
    // الإيرادات والأرباح
    totalRevenue: 0,
    treatmentsRevenue: 0,
    productsRevenue: 0,
    totalProfit: 0,
    treatmentsProfit: 0,
    productsProfit: 0,
    totalInvoices: 0,
    treatmentInvoices: 0,
    productInvoices: 0,
    totalExpenses: 0,
    netProfit: 0,

    // الإيرادات اليومية
    highestDailyRevenue: 0,
    lowestDailyRevenue: 0,
    averageDailyRevenue: 0,

    // طرق الدفع الأساسية (محسوبة من جميع الفواتير بما فيها الدين)
    cashRevenue: 0,
    cardRevenue: 0,
    transferRevenue: 0,
    checkRevenue: 0,
    insuranceRevenue: 0,

    // تفاصيل التأمين (حسب الشركة وطريقة الدفع الفرعية)
    insuranceByCompany: {},
    insuranceBySubMethod: {
      transfer: { count: 0, total: 0 },
      check: { count: 0, total: 0 },
      card: { count: 0, total: 0 },
      cash: { count: 0, total: 0 }
    },

    // المرضى
    totalPatients: 0,
    newPatients: 0,
    returnPatients: 0,

    // المواعيد
    totalAppointments: 0,
    completedAppointments: 0,
    cancelledAppointments: 0,

    // الموردين
    totalSuppliers: 0,
    suppliersBalance: 0,

    // الحسابات البنكية
    totalBankBalance: 0,

    // الأصول
    totalAssetsValue: 0,

    // أكثر العلاجات والمواد طلباً
    topTreatments: [],
    topProducts: [],

    // الديون المتبقية
    totalDebt: 0,

    // إجمالي المدفوع (شامل الدين)
    totalPaid: 0
  });

  // بيانات إضافية للتقارير التفصيلية
  const [currency, setCurrency] = useState('د.ل');
  const [dateFrom, setDateFrom] = useState(getDefaultDates().from);
  const [dateTo, setDateTo] = useState(getDefaultDates().to);
  const [filteredInvoices, setFilteredInvoices] = useState([]);      // الفواتير غير الدين (للإيرادات الأصلية)
  const [allInvoices, setAllInvoices] = useState([]);               // جميع الفواتير (بما فيها الدين)
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [insuranceCompanies, setInsuranceCompanies] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [assets, setAssets] = useState([]);
  const [settings, setSettings] = useState({});
  const [expenses, setExpenses] = useState([]);

  // حالة عرض الفواتير في نافذة منبثقة
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [modalInvoices, setModalInvoices] = useState([]);
  const [modalTitle, setModalTitle] = useState('');
  const [modalType, setModalType] = useState(''); // 'revenue', 'materials', 'treatments', 'invoices'

  // نوع التقرير المعروض
  const [reportType, setReportType] = useState('financial');

  // حالة التحميل
  const [loading, setLoading] = useState(true);

  // حالة تقرير الأطباء – تعديل القيمة الافتراضية إلى 'services'
  const [doctorPercentage, setDoctorPercentage] = useState(50);
  const [doctorReports, setDoctorReports] = useState([]);
  const [doctorSearchTerm, setDoctorSearchTerm] = useState('');
  const [expandedPatient, setExpandedPatient] = useState(null);
  const [doctorPercentageOn, setDoctorPercentageOn] = useState('services'); // افتراضي: الخدمات فقط

  const [showDoctorPaymentsModal, setShowDoctorPaymentsModal] = useState(false);
  const [selectedDoctorForPayments, setSelectedDoctorForPayments] = useState(null);
  const doctorPaymentsTableScroll = useDraggableScroll();
  
  const [showPayDoctorForm, setShowPayDoctorForm] = useState(false);
  const [payDoctorData, setPayDoctorData] = useState({
    amount: '',
    paymentMethod: 'cash',
    bankAccountId: '',
    notes: '',
    date: new Date().toISOString().split('T')[0]
  });
  const [printOptionsDoctor, setPrintOptionsDoctor] = useState(null);

  // ========== حالات العرض الجديدة لتقارير الأطباء ==========
  const [doctorReportView, setDoctorReportView] = useState('main'); // 'main', 'profile', 'month'
  const [selectedDoctorProfile, setSelectedDoctorProfile] = useState(null);
  const [selectedMonthDetails, setSelectedMonthDetails] = useState(null);
  const [doctorProfileSearchMonth, setDoctorProfileSearchMonth] = useState('');
  const [monthDetailsSearchTerm, setMonthDetailsSearchTerm] = useState('');
  const [payMonthModalData, setPayMonthModalData] = useState(null); // { monthData, doctor }
  const doctorReportRef = useRef(null);

  // ========== حالات النسبة المخصصة ==========
  const [showCustomPercentageModal, setShowCustomPercentageModal] = useState(false);
  const [customPercentageValue, setCustomPercentageValue] = useState('');

  const scrollToDoctorReport = () => {
    setTimeout(() => {
      if (doctorReportRef.current) {
        const y = doctorReportRef.current.getBoundingClientRect().top + window.pageYOffset - 80;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }
    }, 50);
  };

  const handlePayDoctorSubmit = async (e) => {
    e.preventDefault();
    if (!payDoctorData.amount || payDoctorData.amount <= 0) {
      showError('الرجاء إدخال مبلغ صحيح');
      return;
    }
    try {
      const expense = {
        amount: parseFloat(payDoctorData.amount),
        date: payDoctorData.date,
        category: 'salary',
        supplierId: selectedDoctorForPayments.id,
        supplierName: selectedDoctorForPayments.name,
        paymentMethod: payDoctorData.paymentMethod,
        bankAccountId: payDoctorData.bankAccountId,
        notes: `تسديد مستحقات طبيب: ${payDoctorData.notes}`,
        branchId: activeBranch?.id,
        createdAt: new Date().toISOString()
      };
      const updatedDoctor = { ...selectedDoctorForPayments };
      updatedDoctor.totalPaidToDoctor = (updatedDoctor.totalPaidToDoctor || 0) + parseFloat(payDoctorData.amount);

      await addExpense(expense);
      showSuccess('تم تسجيل تسديد المستحقات بنجاح في المصروفات');
      
      setShowPayDoctorForm(false);
      setPrintOptionsDoctor(updatedDoctor);
      setPayDoctorData({ amount: '', paymentMethod: 'cash', bankAccountId: '', notes: '', date: new Date().toISOString().split('T')[0] });
      // Reload expenses and reports
      loadExpenses();
      generateReports();
    } catch (error) {
      console.error(error);
      showError('حدث خطأ أثناء تسجيل التسديد');
    }
  };

  // ========== تطبيق النسبة المخصصة على الحالات التي لم تُحدد نسبتها من المبيعات ==========
  const handleApplyCustomPercentage = async () => {
    const percentage = parseFloat(customPercentageValue);
    if (isNaN(percentage) || percentage < 0 || percentage > 100) {
      showError('الرجاء إدخال نسبة صحيحة بين 0 و 100');
      return;
    }

    try {
      const doctor = selectedDoctorProfile;
      if (!doctor) return;

      const invoicesToUpdate = (doctor.invoices || []).filter(
        inv => (!inv.doctorCasePercentage || inv.doctorCasePercentage === 0) && inv.id
      );

      if (invoicesToUpdate.length === 0) {
        showError('لا توجد حالات بدون نسبة محددة لتحديثها');
        return;
      }

      for (const inv of invoicesToUpdate) {
        await updateInvoice(inv.id, { doctorCasePercentage: percentage });
      }

      showSuccess(`تم تحديث النسبة إلى ${percentage}% لـ ${invoicesToUpdate.length} حالة بنجاح`);
      setShowCustomPercentageModal(false);
      setCustomPercentageValue('');
      // إعادة تحميل التقارير
      generateReports();
    } catch (error) {
      console.error('Error applying custom percentage:', error);
      showError('حدث خطأ أثناء تحديث النسبة');
    }
  };

  // ========== تحميل العملة والإعدادات ==========
  const loadCurrency = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      if (settingsData && (settingsData.currency || (settingsData.length > 0 && settingsData[0].currency))) {
        setCurrency(settingsData.currency || settingsData[0].currency);
      }
      setSettings(settingsData || {});
    } catch (error) {
      console.error('Error loading currency:', error);
    }
  }, []);

  // ========== تحميل الأطباء (ليست هناك حاجة لحالة doctors حالياً) ==========

  // ========== تحميل بيانات إضافية ==========
  const loadExpenses = useCallback(async () => {
    try {
      const data = await getExpenses(activeBranch?.id) || [];
      setExpenses(data);
    } catch (error) {
      console.error('Error loading expenses:', error);
    }
  }, [activeBranch]);

  // Asset categories and maintenance logs loading functions removed as they are unused

  // ========== فتح نافذة عرض الفواتير ==========
  const openInvoiceModal = (title, invoices, type = 'revenue') => {
    setModalTitle(title);
    setModalInvoices(invoices);
    setModalType(type);
    setShowInvoiceModal(true);
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) {
      setShowInvoiceModal(false);
    }
  };

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape' && showInvoiceModal) {
        setShowInvoiceModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showInvoiceModal]);

  // ========== دالة حساب الإيرادات حسب طريقة الدفع (مأخوذة من Invoices.js) ==========
  const calculateRevenueByPaymentMethod = (invoicesList) => {
    const revenueByMethod = {
      cash: { total: 0, count: 0 },
      card: { total: 0, count: 0 },
      transfer: { total: 0, count: 0 },
      check: { total: 0, count: 0 },
      insurance: {
        total: 0,
        count: 0,
        subMethods: {
          transfer: { count: 0, total: 0 },
          check: { count: 0, total: 0 },
          card: { count: 0, total: 0 },
          cash: { count: 0, total: 0 }
        }
      },
      other: { total: 0, count: 0 }
    };

    invoicesList.forEach(invoice => {
      // نستخدم نفس منطق Invoices.js: إذا كانت فاتورة دين نأخذ paidAmount، وإلا originalPaidAmount
      const amountToAdd = invoice.isDebtPayment
        ? (invoice.paidAmount || 0)
        : (invoice.originalPaidAmount || invoice.paidAmount || 0);

      if (amountToAdd <= 0) return;

      const paymentMethod = invoice.paymentMethod || 'cash';

      if (revenueByMethod[paymentMethod] !== undefined) {
        revenueByMethod[paymentMethod].total += amountToAdd;
        revenueByMethod[paymentMethod].count += 1;

        if (paymentMethod === 'insurance') {
          const subMethod = invoice.paymentDetails?.insuranceSubMethod;
          if (subMethod && revenueByMethod.insurance.subMethods[subMethod]) {
            revenueByMethod.insurance.subMethods[subMethod].total += amountToAdd;
            revenueByMethod.insurance.subMethods[subMethod].count += 1;
          } else {
            // إذا لم تحدد طريقة فرعية، نعتبرها نقدي (افتراضي)
            revenueByMethod.insurance.subMethods.cash.total += amountToAdd;
            revenueByMethod.insurance.subMethods.cash.count += 1;
          }
        }
      } else {
        revenueByMethod.other.total += amountToAdd;
        revenueByMethod.other.count += 1;
      }
    });

    return revenueByMethod;
  };

  // ========== توليد التقارير ==========
  const generateReports = useCallback(async () => {
    try {
      setLoading(true);

      // جلب جميع البيانات اللازمة
      const invoices = await getInvoices(activeBranch?.id);
      const productsData = await getProducts(activeBranch?.id);
      const expensesData = await getExpenses(activeBranch?.id);
      const customersData = await getCustomers(activeBranch?.id);
      const insuranceCompaniesData = await getInsuranceCompanies(activeBranch?.id);
      const bankAccountsData = await getBankAccounts(activeBranch?.id);
      const suppliersData = await getSuppliers(activeBranch?.id);
      const assetsData = await getAssets(activeBranch?.id);
      const doctorsData = await getUsers();

      setProducts(productsData);
      setCustomers(customersData);
      setInsuranceCompanies(insuranceCompaniesData);
      setSuppliers(suppliersData);
      setAssets(assetsData);
      setExpenses(expensesData);

      // تصفية الفواتير حسب التاريخ
      let fromDate, toDate;
      if (dateFrom) {
        fromDate = new Date(dateFrom);
        fromDate.setHours(0, 0, 0, 0);
      } else {
        fromDate = new Date('1900-01-01');
      }
      if (dateTo) {
        toDate = new Date(dateTo);
        toDate.setHours(23, 59, 59, 999);
      } else {
        toDate = new Date('2100-01-01');
      }

      const allInvoicesInRange = invoices.filter(invoice => {
        if (invoice.status === 'pending' || invoice.deliveryStatus === 'pending') return false;
        if (invoice.total === 0) return false;

        let invoiceDate;
        if (invoice.deliveryStatus === 'completed' && invoice.deliveryCompletedAt) {
          invoiceDate = new Date(invoice.deliveryCompletedAt);
        } else {
          invoiceDate = new Date(invoice.date);
        }
        return invoiceDate >= fromDate && invoiceDate <= toDate;
      });

      const debtInvoices = allInvoicesInRange.filter(inv => inv.isDebtPayment === true);
      const nonDebtInvoices = allInvoicesInRange.filter(inv => !inv.isDebtPayment);

      setAllInvoices(allInvoicesInRange);
      setFilteredInvoices(nonDebtInvoices);

      // المصروفات
      const filteredExpenses = expensesData.filter(expense => {
        const expenseDate = new Date(expense.date);
        return expenseDate >= fromDate && expenseDate <= toDate;
      });

      // خريطة لدفعات التسديد
      const debtPaymentsMap = new Map();
      invoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const list = debtPaymentsMap.get(inv.originalInvoiceId) || [];
          list.push(inv);
          debtPaymentsMap.set(inv.originalInvoiceId, list);
        }
      });

      // حساب الإيرادات والأرباح من الفواتير الأصلية (non-debt)
      let treatmentsRevenue = 0;
      let productsRevenue = 0;
      let productsProfit = 0;
      let treatmentInvoicesCount = 0;
      let productInvoicesCount = 0;

      let totalDebt = 0;
      let totalPaidFromNonDebt = 0;
      let totalPaidFromDebt = 0;

      const treatmentSales = {};
      const productSales = {};

      nonDebtInvoices.forEach(invoice => {
        const invoiceRevenue = getInvoiceRevenue(invoice);
        const invoicePaid = invoice.originalPaidAmount || invoice.paidAmount || 0;
        const linkedPayments = debtPaymentsMap.get(invoice.id) || [];
        const totalPaidToDate = invoicePaid + linkedPayments.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
        const invoiceRemaining = Math.max(0, (invoice.total || 0) - totalPaidToDate);

        totalDebt += invoiceRemaining;
        totalPaidFromNonDebt += invoicePaid;

        let hasService = false;
        let hasMaterial = false;
        invoice.items?.forEach(item => {
          const itemTotal = (item.price || 0) * (item.quantity || 1);
          if (item.type === 'service' || item.category?.includes('علاج')) {
            treatmentsRevenue += itemTotal;
            hasService = true;
            const netQuantity = (item.quantity || 0) - (item.returnedQuantity || 0);
            treatmentSales[item.name] = (treatmentSales[item.name] || 0) + netQuantity;
          } else if (item.type === 'material' || item.category?.includes('مادة')) {
            productsRevenue += itemTotal;
            hasMaterial = true;
            const netQuantity = (item.quantity || 0) - (item.returnedQuantity || 0);
            productSales[item.name] = (productSales[item.name] || 0) + netQuantity;
            const itemProfit = getInvoiceProfit({ items: [item] }, productsData);
            productsProfit += itemProfit;
          }
        });
        if (hasService) treatmentInvoicesCount++;
        if (hasMaterial) productInvoicesCount++;
      });

      debtInvoices.forEach(inv => {
        totalPaidFromDebt += inv.paidAmount || 0;
      });

      const totalPaid = totalPaidFromNonDebt + totalPaidFromDebt;
      const totalRevenue = treatmentsRevenue + productsRevenue;
      const totalProfit = productsProfit;

      // ===== حساب الإيرادات حسب طريقة الدفع باستخدام جميع الفواتير (بما فيها الدين) =====
      // لكي تتطابق مع صفحة Invoices.js
      const revenueByMethodAll = calculateRevenueByPaymentMethod(allInvoicesInRange);

      // استخراج القيم من النتيجة
      const cashRevenue = revenueByMethodAll.cash.total;
      const cardRevenue = revenueByMethodAll.card.total;
      const transferRevenue = revenueByMethodAll.transfer.total;
      const checkRevenue = revenueByMethodAll.check.total;
      const insuranceRevenue = revenueByMethodAll.insurance.total;
      const insuranceBySubMethod = revenueByMethodAll.insurance.subMethods; // هذا يحتوي على التفاصيل

      // insuranceByCompany - نحسبها بنفس منطق calculateRevenueByPaymentMethod
      const insuranceByCompany = {};
      allInvoicesInRange.forEach(inv => {
        if (inv.paymentMethod === 'insurance') {
          const company = inv.paymentDetails?.insuranceCompany || 'غير محدد';
          const amountToAdd = inv.isDebtPayment
            ? (inv.paidAmount || 0)
            : (inv.originalPaidAmount || inv.paidAmount || 0);
          if (!insuranceByCompany[company]) {
            insuranceByCompany[company] = { count: 0, total: 0 };
          }
          insuranceByCompany[company].count += 1;
          insuranceByCompany[company].total += amountToAdd;
        }
      });

      // إحصائيات المرضى
      const filteredCustomers = customersData.filter(customer => {
        const firstVisitDate = customer.firstVisitDate || customer.createdAt;
        if (!firstVisitDate) return false;
        const visitDate = new Date(firstVisitDate);
        return visitDate >= fromDate && visitDate <= toDate;
      });
      const newPatients = filteredCustomers.length;
      const totalPatients = customersData.length;
      const returnPatients = customersData.filter(c => c.visitCount > 1).length;

      // المواعيد
      const totalAppointments = nonDebtInvoices.length;
      const completedAppointments = nonDebtInvoices.filter(inv =>
        inv.status === 'completed' || inv.deliveryStatus === 'completed'
      ).length;
      const cancelledAppointments = nonDebtInvoices.filter(inv =>
        inv.status === 'cancelled' || inv.deliveryStatus === 'cancelled'
      ).length;

      const totalExpenses = filteredExpenses.reduce((sum, expense) => sum + expense.amount, 0);
      const netProfit = totalProfit - totalExpenses;

      // الإيرادات اليومية
      const dailyRevenue = {};
      nonDebtInvoices.forEach(invoice => {
        let invoiceDate;
        if (invoice.deliveryStatus === 'completed' && invoice.deliveryCompletedAt) {
          invoiceDate = new Date(invoice.deliveryCompletedAt);
        } else {
          invoiceDate = new Date(invoice.date);
        }
        const dateKey = invoiceDate.toISOString().split('T')[0];
        const invoiceRevenue = getInvoiceRevenue(invoice);
        dailyRevenue[dateKey] = (dailyRevenue[dateKey] || 0) + invoiceRevenue;
      });

      const dailyRevenueValues = Object.values(dailyRevenue);
      const highestDailyRevenue = dailyRevenueValues.length > 0 ? Math.max(...dailyRevenueValues) : 0;
      const lowestDailyRevenue = dailyRevenueValues.length > 0 ? Math.min(...dailyRevenueValues) : 0;
      const averageDailyRevenue = dailyRevenueValues.length > 0
        ? dailyRevenueValues.reduce((sum, val) => sum + val, 0) / dailyRevenueValues.length
        : 0;

      const topTreatments = Object.entries(treatmentSales)
        .map(([name, quantity]) => ({ name, quantity }))
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5);

      const topProducts = Object.entries(productSales)
        .map(([name, quantity]) => ({ name, quantity }))
        .sort((a, b) => b.quantity - a.quantity)
        .slice(0, 5);

      // ========== حساب الأرصدة البنكية بشكل صحيح ==========
      const bankBalances = new Map();
      bankAccountsData.forEach(acc => {
        bankBalances.set(acc.id, {
          openingBalance: parseFloat(acc.openingBalance) || 0,
          total: 0
        });
      });

      // نضيف جميع الفواتير (بما فيها فواتير تسديد الدين) التي لها حساب بنكي
      allInvoicesInRange.forEach(inv => {
        if (inv.bankAccountId && bankBalances.has(inv.bankAccountId)) {
          // نأخذ المبلغ المدفوع حسب نوع الفاتورة (نفس منطق calculateRevenueByPaymentMethod)
          const paid = inv.isDebtPayment ? (inv.paidAmount || 0) : (inv.originalPaidAmount || inv.paidAmount || 0);
          if (paid > 0) {
            const current = bankBalances.get(inv.bankAccountId);
            current.total += paid;
          }
        }
      });

      // المصروفات (نطرحها)
      expensesData.forEach(exp => {
        if (exp.bankAccountId && bankBalances.has(exp.bankAccountId)) {
          const amount = parseFloat(exp.amount) || 0;
          if (amount > 0) {
            const current = bankBalances.get(exp.bankAccountId);
            current.total -= amount;
          }
        }
      });

      const updatedBankAccounts = bankAccountsData.map(acc => {
        const balanceData = bankBalances.get(acc.id);
        const calculatedBalance = balanceData ? balanceData.openingBalance + balanceData.total : (parseFloat(acc.balance) || 0);
        return { ...acc, calculatedBalance };
      });

      const totalBankBalance = updatedBankAccounts.reduce((sum, acc) => sum + (acc.calculatedBalance || 0), 0);
      const suppliersBalance = suppliersData.reduce((sum, sup) => sum + (sup.balance || 0), 0);
      const totalAssetsValue = assetsData
        .filter(asset => asset.status === 'active' || asset.status === 'maintenance')
        .reduce((sum, asset) => sum + (asset.purchasePrice || 0), 0);

      setBankAccounts(updatedBankAccounts);

      setReports({
        totalRevenue,
        treatmentsRevenue,
        productsRevenue,
        totalProfit,
        treatmentsProfit: 0,
        productsProfit,
        totalInvoices: nonDebtInvoices.length,
        treatmentInvoices: treatmentInvoicesCount,
        productInvoices: productInvoicesCount,
        totalExpenses,
        netProfit,
        topTreatments,
        topProducts,
        highestDailyRevenue,
        lowestDailyRevenue,
        averageDailyRevenue,
        cashRevenue,
        cardRevenue,
        transferRevenue,
        checkRevenue,
        insuranceRevenue,
        insuranceByCompany,
        insuranceBySubMethod,
        totalPatients,
        newPatients,
        returnPatients,
        totalAppointments,
        completedAppointments,
        cancelledAppointments,
        totalSuppliers: suppliersData.length,
        suppliersBalance,
        totalBankBalance,
        totalAssetsValue,
        totalDebt,
        totalPaid
      });

      // توليد تقارير الأطباء مع تفاصيل التحويلات بين الأطباء
      generateDoctorReports(nonDebtInvoices, debtInvoices, doctorsData, productsData, customersData, filteredExpenses);

    } catch (error) {
      console.error('Error generating reports:', error);
      await showError('حدث خطأ أثناء توليد التقارير');
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, activeBranch, showError]);

  // ========== توليد تقارير الأطباء مع تفاصيل التحويلات ==========
  const generateDoctorReports = (nonDebtInvoices, debtInvoices, doctorsData, productsData, customersData, expensesData) => {
    const doctorMap = new Map();
    const doctorNameMap = new Map(); // للوصول السريع لاسم الطبيب

    // تهيئة بيانات الأطباء
    doctorsData.forEach(doc => {
      if (doc.role === 'dentist') {
        doctorNameMap.set(doc.id, doc.username || doc.displayName || 'طبيب');
        doctorMap.set(doc.id, {
          id: doc.id,
          name: doc.username || doc.displayName || 'طبيب',
          servicesRevenue: 0,
          materialsRevenue: 0,
          paidServices: 0,
          paidMaterials: 0,
          totalPaid: 0,
          // تحويلات صادرة (من هذا الطبيب إلى آخرين)
          transferredOut: [],
          transferredIn: [],
          invoices: [],
          perCaseShares: [], // لتسجيل كل حالة ونسبتها
          totalPaidToDoctor: 0 // إجمالي ما تم تسديده للطبيب
        });
      }
    });

    // معالجة الفواتير غير الدين (الأصلية) لتسجيل الإيرادات والمدفوعات الأصلية
    nonDebtInvoices.forEach(invoice => {
      const doctorId = invoice.doctorId;
      if (!doctorId || !doctorMap.has(doctorId)) return;

      const docData = doctorMap.get(doctorId);

      // حساب إيرادات الخدمات والمواد من العناصر
      let rawServicesRevenue = 0;
      let rawMaterialsRevenue = 0;
      invoice.items?.forEach(item => {
        const itemTotal = (item.price || 0) * (item.quantity || 1);
        if (item.type === 'service' || item.category?.includes('علاج')) {
          rawServicesRevenue += itemTotal;
        } else if (item.type === 'material' || item.category?.includes('مادة')) {
          rawMaterialsRevenue += itemTotal;
        }
      });

      const rawTotal = rawServicesRevenue + rawMaterialsRevenue;
      let servicesRevenue = rawServicesRevenue;
      let materialsRevenue = rawMaterialsRevenue;

      if (invoice.servicesDiscount !== undefined || invoice.materialsDiscount !== undefined) {
        servicesRevenue = Math.max(0, rawServicesRevenue - (invoice.servicesDiscount || 0));
        materialsRevenue = Math.max(0, rawMaterialsRevenue - (invoice.materialsDiscount || 0));
      } else if (invoice.discount > 0 && rawTotal > 0) {
        const servicesRatio = rawServicesRevenue / rawTotal;
        servicesRevenue = Math.max(0, rawServicesRevenue - (invoice.discount * servicesRatio));
        materialsRevenue = Math.max(0, rawMaterialsRevenue - (invoice.discount * (1 - servicesRatio)));
      } else if (invoice.discount > 0 && rawTotal === 0) {
        servicesRevenue = 0;
        materialsRevenue = 0;
      }

      const originalPaidServices = invoice.paidServices || 0;
      const originalPaidMaterials = invoice.paidMaterials || 0;
      const invoicePaid = invoice.originalPaidAmount || invoice.paidAmount || 0;

      docData.servicesRevenue += servicesRevenue;
      docData.materialsRevenue += materialsRevenue;
      docData.paidServices += originalPaidServices;
      docData.paidMaterials += originalPaidMaterials;
      docData.totalPaid += invoicePaid;

      // نضيف الفاتورة الأصلية
      docData.invoices.push({
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        date: invoice.date,
        patientName: invoice.customerName,
        patientId: invoice.customerId,
        items: invoice.items,
        total: invoice.total,
        paid: invoicePaid,
        paidServices: originalPaidServices,
        paidMaterials: originalPaidMaterials,
        servicesRevenue,
        materialsRevenue,
        paymentMethod: invoice.paymentMethod,
        paymentDetails: invoice.paymentDetails || {},
        doctorCasePercentage: invoice.doctorCasePercentage || invoice.paymentDetails?.coveragePercentage || 0,
        isOriginal: true
      });
    });

    // معالجة فواتير الدين (تسديد دين) لتسجيل التحويلات
    debtInvoices.forEach(invoice => {
      const receivingDoctorId = invoice.doctorId; // الطبيب الذي استلم التسديد (الجديد)
      if (!receivingDoctorId || !doctorMap.has(receivingDoctorId)) return;

      const originalInvoiceId = invoice.originalInvoiceId;
      // البحث عن الفاتورة الأصلية للحصول على تفاصيلها
      const originalInvoice = nonDebtInvoices.find(inv => inv.id === originalInvoiceId);
      if (!originalInvoice) return; // الفاتورة الأصلية غير موجودة في النطاق الزمني؟ قد نتعامل معها

      const originalDoctorId = originalInvoice.doctorId; // الطبيب القديم
      const patientName = originalInvoice.customerName;
      const patientId = originalInvoice.customerId;
      const paidAmount = invoice.paidAmount || 0;
      const paidServices = invoice.paidServices || 0;
      const paidMaterials = invoice.paidMaterials || 0;
      const date = invoice.date;
      const paymentMethod = invoice.paymentMethod || 'cash';
      const paymentDetails = invoice.paymentDetails || {};

      // إضافة إلى الطبيب المستلم (الجديد) كتحويل وارد
      const receivingDoc = doctorMap.get(receivingDoctorId);
      receivingDoc.transferredIn.push({
        fromDoctorId: originalDoctorId,
        fromDoctorName: doctorNameMap.get(originalDoctorId) || 'غير معروف',
        amount: paidAmount,
        paidServices,
        paidMaterials,
        patientName,
        patientId,
        date,
        invoiceNumber: invoice.invoiceNumber,
        originalInvoiceNumber: originalInvoice.invoiceNumber,
        paymentMethod,
        paymentDetails,
        doctorCasePercentage: invoice.doctorCasePercentage || originalInvoice.doctorCasePercentage || invoice.paymentDetails?.coveragePercentage || 0
      });

      // إضافة إلى الطبيب المحول منه (القديم) كتحويل صادر
      if (originalDoctorId && doctorMap.has(originalDoctorId)) {
        const sendingDoc = doctorMap.get(originalDoctorId);
        sendingDoc.transferredOut.push({
          toDoctorId: receivingDoctorId,
          toDoctorName: doctorNameMap.get(receivingDoctorId) || 'غير معروف',
          amount: paidAmount,
          paidServices,
          paidMaterials,
          patientName,
          patientId,
          date,
          invoiceNumber: invoice.invoiceNumber,
          originalInvoiceNumber: originalInvoice.invoiceNumber,
          paymentMethod,
          paymentDetails,
          doctorCasePercentage: invoice.doctorCasePercentage || originalInvoice.doctorCasePercentage || invoice.paymentDetails?.coveragePercentage || 0
        });
      }
    });

    // إضافة مدفوعات الطبيب (المصروفات من نوع salary)
    if (expensesData) {
      expensesData.forEach(exp => {
        if (exp.category === 'salary' && exp.supplierId && doctorMap.has(exp.supplierId)) {
          doctorMap.get(exp.supplierId).totalPaidToDoctor += (exp.amount || 0);
        }
      });
    }

    // حساب الباقي للخدمات والمواد لكل طبيب مع مراعاة التحويلات
    for (let doc of doctorMap.values()) {
      const transferredOutAmount = doc.transferredOut.reduce((sum, t) => sum + t.amount, 0);
      const totalTransferredIn = doc.transferredIn.reduce((sum, t) => sum + t.amount, 0);

      doc.transferredOutAmount = transferredOutAmount;
      doc.transferredInAmount = totalTransferredIn;

      // إعادة حساب الباقي (الذي لم يدفع ولم يحول)
      doc.remainingServices = Math.max(0, doc.servicesRevenue - doc.paidServices - transferredOutAmount);
      doc.remainingMaterials = Math.max(0, doc.materialsRevenue - doc.paidMaterials - transferredOutAmount);
    }

    const reportsArray = Array.from(doctorMap.values()).filter(d =>
      d.servicesRevenue > 0 || d.materialsRevenue > 0 || d.paidServices > 0 || d.paidMaterials > 0 || d.invoices.length > 0 || d.transferredOut.length > 0 || d.transferredIn.length > 0
    );
    setDoctorReports(reportsArray);
  };

  useEffect(() => {
    loadCurrency();
    loadExpenses();
    generateReports();
  }, [loadCurrency, loadExpenses, generateReports, activeBranch]);

  // ========== طباعة التقرير المالي الشامل ==========
  const handlePrintFinancial = async () => {
    try {
      const settingsData = await getSettings();
      const clinicName = settingsData?.clinicName || settingsData?.storeName || 'عيادة الأسنان';
      const clinicLogo = settingsData?.clinicLogo || '';

      const fromDateFormatted = dateFrom ? new Date(dateFrom).toLocaleDateString('ar-LY') : 'البداية';
      const toDateFormatted = dateTo ? new Date(dateTo).toLocaleDateString('ar-LY') : 'النهاية';

      const insuranceCompanyRows = Object.entries(reports.insuranceByCompany).map(([company, data]) => `
        <tr>
          <td>${company}</td>
          <td>${data.count}</td>
          <td>${data.total.toFixed(2)} ${currency}</td>
        </tr>
      `).join('');

      const insuranceSubMethodRows = Object.entries(reports.insuranceBySubMethod).map(([method, data]) => {
        if (data.total === 0) return '';
        let methodName = '';
        if (method === 'transfer') methodName = 'حوالة';
        else if (method === 'check') methodName = 'شيك';
        else if (method === 'card') methodName = 'بطاقة';
        else if (method === 'cash') methodName = 'نقدي';
        return `
          <tr>
            <td>${methodName}</td>
            <td>${data.count}</td>
            <td>${data.total.toFixed(2)} ${currency}</td>
          </tr>
        `;
      }).join('');

      // ========== بناء جدول المرضى للطباعة ==========
      const debtPaymentsMap = new Map();
      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const list = debtPaymentsMap.get(inv.originalInvoiceId) || [];
          list.push(inv);
          debtPaymentsMap.set(inv.originalInvoiceId, list);
        }
      });

      const patientSummaryMap = new Map();
      filteredInvoices.forEach(inv => {
        const name = inv.customerName || inv.patientName || 'غير معروف';
        if (!patientSummaryMap.has(name)) {
          patientSummaryMap.set(name, { name, invoiceCount: 0, total: 0, paid: 0, remaining: 0 });
        }
        const p = patientSummaryMap.get(name);
        p.invoiceCount += 1;
        p.total += inv.total || 0;
        const invoicePaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedPayments = debtPaymentsMap.get(inv.id) || [];
        const totalPaidForInv = invoicePaid + linkedPayments.reduce((sum, dp) => sum + (dp.paidAmount || 0), 0);
        p.paid += totalPaidForInv;
        p.remaining += Math.max(0, (inv.total || 0) - totalPaidForInv);
      });
      const patientSummaryArray = Array.from(patientSummaryMap.values()).sort((a, b) => b.total - a.total);

      const patientRows = patientSummaryArray.map((p, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${p.name}</td>
          <td>${p.invoiceCount}</td>
          <td>${p.total.toFixed(2)} ${currency}</td>
          <td>${p.paid.toFixed(2)} ${currency}</td>
          <td style="color: ${p.remaining > 0 ? '#dc3545' : '#28a745'}; font-weight: bold;">${p.remaining.toFixed(2)} ${currency}</td>
        </tr>
      `).join('');

      // ========== بناء جدول الفواتير التفصيلي للطباعة ==========
      const getPaymentMethodName = (method) => {
        switch (method) {
          case 'cash': return 'نقدي';
          case 'card': return 'بطاقة';
          case 'transfer': return 'حوالة';
          case 'check': return 'شيك';
          case 'insurance': return 'تأمين';
          default: return 'نقدي';
        }
      };

      const invoiceRows = filteredInvoices
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .map((inv, i) => {
          const invoicePaid = inv.originalPaidAmount || inv.paidAmount || 0;
          const linkedPayments = debtPaymentsMap.get(inv.id) || [];
          const totalPaidForInv = invoicePaid + linkedPayments.reduce((sum, dp) => sum + (dp.paidAmount || 0), 0);
          const remaining = Math.max(0, (inv.total || 0) - totalPaidForInv);
          const itemsList = (inv.items || []).map(item => `${item.name} (${item.quantity || 1}×${(item.price || 0).toFixed(2)})`).join('، ');
          return `
            <tr>
              <td>${i + 1}</td>
              <td>${new Date(inv.date).toLocaleDateString('ar-LY')}</td>
              <td>${inv.invoiceNumber || '-'}</td>
              <td>${inv.customerName || inv.patientName || 'غير معروف'}</td>
              <td>${inv.doctorName || '-'}</td>
              <td style="font-size: 11px; text-align: right;">${itemsList || '-'}</td>
              <td>${(inv.total || 0).toFixed(2)} ${currency}</td>
              <td>${totalPaidForInv.toFixed(2)} ${currency}</td>
              <td style="color: ${remaining > 0 ? '#dc3545' : '#28a745'}; font-weight: bold;">${remaining.toFixed(2)} ${currency}</td>
              <td>${getPaymentMethodName(inv.paymentMethod)}</td>
            </tr>
          `;
        }).join('');

      const printWindow = window.open('', '_blank');
      printWindow.document.write(`
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
          <meta charset="UTF-8">
          <title>التقرير المالي الشامل - ${clinicName}</title>
          <style>
            body { font-family: Arial; padding: 20px; }
            table { width: 100%; border-collapse: collapse; margin: 20px 0; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
            th { background: #4a90e2; color: white; }
            .header { text-align: center; margin-bottom: 30px; }
            .section { margin-bottom: 30px; }
            .section-title { font-size: 18px; font-weight: bold; margin-bottom: 10px; }
            .detail-table th { font-size: 12px; padding: 6px; }
            .detail-table td { font-size: 11px; padding: 5px; }
            @media print { .section { page-break-inside: avoid; } }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${clinicName}</h1>
            <h2>التقرير المالي الشامل</h2>
            <p>الفترة: من ${fromDateFormatted} إلى ${toDateFormatted}</p>
          </div>

          <div class="section">
            <h3 class="section-title">🦷 العلاجات</h3>
            <table>
              <tr><th>إيرادات العلاجات</th><td>${reports.treatmentsRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>عدد فواتير العلاجات</th><td>${reports.treatmentInvoices}</td></tr>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">💊 المواد الطبية</h3>
            <table>
              <tr><th>إيرادات المواد</th><td>${reports.productsRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>أرباح المواد</th><td>${reports.productsProfit.toFixed(2)} ${currency}</td></tr>
              <tr><th>عدد فواتير المواد</th><td>${reports.productInvoices}</td></tr>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">📊 الإجماليات</h3>
            <table>
              <tr><th>إجمالي الإيرادات</th><td>${reports.totalRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>إجمالي الأرباح</th><td>${reports.totalProfit.toFixed(2)} ${currency}</td></tr>
              <tr><th>إجمالي الفواتير (غير الدين)</th><td>${reports.totalInvoices}</td></tr>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">💰 الصافي الكلي والديون</h3>
            <table>
              <tr><th>إجمالي المدفوع (بما فيه الدين)</th><td>${reports.totalPaid.toFixed(2)} ${currency}</td></tr>
              <tr><th>الديون المتبقية</th><td>${reports.totalDebt.toFixed(2)} ${currency}</td></tr>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">💳 الإيرادات حسب طريقة الدفع</h3>
            <table>
              <tr><th>نقدي</th><td>${reports.cashRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>بطاقة</th><td>${reports.cardRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>حوالة</th><td>${reports.transferRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>شيك</th><td>${reports.checkRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>تأمين</th><td>${reports.insuranceRevenue.toFixed(2)} ${currency}</td></tr>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">🏥 تفاصيل التأمين الصحي</h3>
            <h4>حسب شركة التأمين</h4>
            <table>
              <thead><tr><th>الشركة</th><th>عدد الفواتير</th><th>الإجمالي</th></tr></thead>
              <tbody>${insuranceCompanyRows || '<tr><td colspan="3">لا توجد بيانات</td></tr>'}</tbody>
            </table>
            <h4>حسب طريقة دفع التأمين</h4>
            <table>
              <thead><tr><th>الطريقة</th><th>عدد الفواتير</th><th>الإجمالي</th></tr></thead>
              <tbody>${insuranceSubMethodRows || '<tr><td colspan="3">لا توجد بيانات</td></tr>'}</tbody>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">🏆 العلاجات الأكثر طلباً</h3>
            <table>
              ${reports.topTreatments.map((t, i) => `<tr><th>${i + 1}. ${t.name}</th><td>${t.quantity} مرة</td></tr>`).join('')}
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">💊 المواد الأكثر مبيعاً</h3>
            <table>
              ${reports.topProducts.map((p, i) => `<tr><th>${i + 1}. ${p.name}</th><td>${p.quantity} مبيعاً</td></tr>`).join('')}
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">📈 تقرير مفصل</h3>
            <table>
              <tr><th>متوسط قيمة الفاتورة</th><td>${reports.totalInvoices > 0 ? (reports.totalRevenue / reports.totalInvoices).toFixed(2) : '0'} ${currency}</td></tr>
              <tr><th>إجمالي المصروفات</th><td>${reports.totalExpenses.toFixed(2)} ${currency}</td></tr>
              <tr><th>أعلى إيراد يومي</th><td>${reports.highestDailyRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>أقل إيراد يومي</th><td>${reports.lowestDailyRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>متوسط الإيراد اليومي</th><td>${reports.averageDailyRevenue.toFixed(2)} ${currency}</td></tr>
              <tr><th>صافي الربح</th><td><strong>${reports.netProfit.toFixed(2)} ${currency}</strong></td></tr>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">👥 ملخص المرضى المالي (${patientSummaryArray.length} مريض)</h3>
            <table class="detail-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>اسم المريض</th>
                  <th>عدد الفواتير</th>
                  <th>الإجمالي</th>
                  <th>المدفوع</th>
                  <th>المتبقي</th>
                </tr>
              </thead>
              <tbody>
                ${patientRows || '<tr><td colspan="6">لا توجد بيانات</td></tr>'}
              </tbody>
            </table>
          </div>

          <div class="section">
            <h3 class="section-title">📋 تفاصيل الفواتير (${filteredInvoices.length} فاتورة)</h3>
            <table class="detail-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>التاريخ</th>
                  <th>رقم الفاتورة</th>
                  <th>المريض</th>
                  <th>الطبيب</th>
                  <th>العلاجات / المواد</th>
                  <th>الإجمالي</th>
                  <th>المدفوع</th>
                  <th>المتبقي</th>
                  <th>طريقة الدفع</th>
                </tr>
              </thead>
              <tbody>
                ${invoiceRows || '<tr><td colspan="10">لا توجد بيانات</td></tr>'}
              </tbody>
            </table>
          </div>

          <div class="footer">
            <p>تم الطباعة بتاريخ: ${new Date().toLocaleDateString('ar-LY')}</p>
          </div>
        </body>
        </html>
      `);
      printWindow.document.close();
      printWindow.print();
    } catch (error) {
      console.error('Error printing financial report:', error);
      await showError('حدث خطأ أثناء الطباعة');
    }
  };

  // ========== طباعة تقرير التأمين (خاص) ==========
  const handlePrintInsurance = async () => {
    try {
      const settingsData = await getSettings();
      const clinicName = settingsData?.clinicName || 'عيادة الأسنان';
      const fromDateFormatted = dateFrom ? new Date(dateFrom).toLocaleDateString('ar-LY') : 'البداية';
      const toDateFormatted = dateTo ? new Date(dateTo).toLocaleDateString('ar-LY') : 'النهاية';

      const insuranceCompanyRows = Object.entries(reports.insuranceByCompany).map(([company, data]) => `
        <tr>
          <td>${company}</td>
          <td>${data.count}</td>
          <td>${data.total.toFixed(2)} ${currency}</td>
        </tr>
      `).join('');

      const insuranceSubMethodRows = Object.entries(reports.insuranceBySubMethod).map(([method, data]) => {
        if (data.total === 0) return '';
        let methodName = '';
        if (method === 'transfer') methodName = 'حوالة';
        else if (method === 'check') methodName = 'شيك';
        else if (method === 'card') methodName = 'بطاقة';
        else if (method === 'cash') methodName = 'نقدي';
        return `
          <tr>
            <td>${methodName}</td>
            <td>${data.count}</td>
            <td>${data.total.toFixed(2)} ${currency}</td>
          </tr>
        `;
      }).join('');

      const printWindow = window.open('', '_blank');
      printWindow.document.write(`
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
          <meta charset="UTF-8">
          <title>تقرير التأمين - ${clinicName}</title>
          <style>
            body { font-family: Arial; padding: 20px; }
            table { width: 100%; border-collapse: collapse; margin: 20px 0; }
            th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
            th { background: #ff6b35; color: white; }
            .header { text-align: center; margin-bottom: 30px; }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${clinicName}</h1>
            <h2>تقرير التأمين الصحي</h2>
            <p>الفترة: من ${fromDateFormatted} إلى ${toDateFormatted}</p>
          </div>

          <h3>حسب شركة التأمين</h3>
          <table>
            <thead><tr><th>الشركة</th><th>عدد الفواتير</th><th>الإجمالي</th></tr></thead>
            <tbody>${insuranceCompanyRows || '<tr><td colspan="3">لا توجد بيانات</td></tr>'}</tbody>
          </table>

          <h3>حسب طريقة دفع التأمين</h3>
          <table>
            <thead><tr><th>الطريقة</th><th>عدد الفواتير</th><th>الإجمالي</th></tr></thead>
            <tbody>${insuranceSubMethodRows || '<tr><td colspan="3">لا توجد بيانات</td></tr>'}</tbody>
          </table>

          <div class="footer">
            <p>تم الطباعة بتاريخ: ${new Date().toLocaleDateString('ar-LY')}</p>
          </div>
        </body>
        </html>
      `);
      printWindow.document.close();
      printWindow.print();
    } catch (error) {
      console.error('Error printing insurance report:', error);
      await showError('حدث خطأ أثناء الطباعة');
    }
  };

  // ========== طباعة واصل مختصر للطبيب ==========
  const printShortDoctorReport = (doctor, percentage, settingsData) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settingsData?.clinicName || 'عيادة الأسنان';
    const currencySymbol = currency;
    const fromDateFormatted = dateFrom ? new Date(dateFrom).toLocaleDateString('ar-LY') : 'البداية';
    const toDateFormatted = dateTo ? new Date(dateTo).toLocaleDateString('ar-LY') : 'النهاية';

    const allItems = [
      ...(doctor.invoices || []),
      ...(doctor.transferredIn || [])
    ];
    
    let totalComputedShare = 0;
    
    allItems.forEach(item => {
      const casePercent = item.doctorCasePercentage || 0;
      const paidServices = item.paidServices || 0;
      const paidMaterials = item.paidMaterials || 0;
      let itemShare = 0;
      const serviceShare = paidServices * (casePercent / 100);
      const materialShare = paidMaterials * (casePercent / 100);
      if (doctorPercentageOn === 'both') {
        itemShare = serviceShare + materialShare;
      } else if (doctorPercentageOn === 'services') {
        itemShare = serviceShare;
      } else if (doctorPercentageOn === 'materials') {
        itemShare = materialShare;
      }
      totalComputedShare += itemShare;
    });

    const totalPaidToClinic = doctor.totalPaid + (doctor.transferredInAmount || 0);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>واصل مختصر - ${doctor.name}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 20px 0; }
          th, td { border: 1px solid #ddd; padding: 12px; text-align: right; }
          th { background: #f4f4f4; width: 50%; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 10px; }
          .signature-box { margin-top: 50px; text-align: left; padding-left: 50px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>${clinicName}</h2>
          <h3>إيصال استلام مستحقات طبيب</h3>
          <p>الطبيب: <strong>${doctor.name}</strong></p>
          <p>الفترة: من ${fromDateFormatted} إلى ${toDateFormatted}</p>
        </div>

        <table>
          <tr>
            <th>إجمالي المدفوع للعيادة (الحالات)</th>
            <td>${totalPaidToClinic.toFixed(2)} ${currencySymbol}</td>
          </tr>
          <tr>
            <th>إجمالي المستحق للطبيب</th>
            <td>${totalComputedShare.toFixed(2)} ${currencySymbol}</td>
          </tr>
          <tr>
            <th>إجمالي المسدد للطبيب مسبقاً / الآن</th>
            <td>${(doctor.totalPaidToDoctor || 0).toFixed(2)} ${currencySymbol}</td>
          </tr>
          <tr>
            <th>الباقي للطبيب</th>
            <td>${Math.max(0, totalComputedShare - (doctor.totalPaidToDoctor || 0)).toFixed(2)} ${currencySymbol}</td>
          </tr>
        </table>

        <div class="signature-box">
          <p>توقيع الطبيب: _______________________</p>
          <p>التاريخ: ${new Date().toLocaleDateString('ar-LY')}</p>
        </div>
        ${doctorPercentageOn !== 'both' ? `
        <div style="margin-top: 30px; padding: 15px; border: 2px solid #e67e22; border-radius: 8px; background: #fff8f0;">
          <p style="margin: 0; font-weight: bold; color: #e67e22;">⚠️ تنبيه: يتم احتساب النسبة بشكل مخصص</p>
          <p style="margin: 5px 0 0 0; color: #555;">يتم حالياً احتساب النسبة على ${doctorPercentageOn === 'materials' ? 'المواد فقط وتم استبعاد قيمة العلاج' : 'العلاج فقط وتم استبعاد قيمة المواد'} من المستحقات المالية للطبيب في هذا التقرير.</p>
        </div>
        ` : ''}
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ========== طباعة تقرير طبيب (معدلة لعرض الخدمات والمواد والتحويلات) ==========
  const printDoctorReport = (doctor, percentage, settingsData) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settingsData?.clinicName || 'عيادة الأسنان';
    const currencySymbol = currency;
    const fromDateFormatted = dateFrom ? new Date(dateFrom).toLocaleDateString('ar-LY') : 'البداية';
    const toDateFormatted = dateTo ? new Date(dateTo).toLocaleDateString('ar-LY') : 'النهاية';

    // حساب النسب حسب نسبة كل حالة (من المدفوع للخدمات والمواد)
    let doctorShare = 0;
    let shareBreakdown = '';
    const totalPaidServices = doctor.paidServices + ((doctor.transferredIn || []).filter(t => t.paidServices).reduce((s, t) => s + t.paidServices, 0));
    const totalPaidMaterials = doctor.paidMaterials + ((doctor.transferredIn || []).filter(t => t.paidMaterials).reduce((s, t) => s + t.paidMaterials, 0));

    // حساب حصة الطبيب من كل حالة حسب نسبتها الخاصة
    const allDoctorItems = [
      ...(doctor.invoices || []),
      ...(doctor.transferredIn || [])
    ];
    allDoctorItems.forEach(inv => {
      const casePercent = inv.doctorCasePercentage || 0;
      doctorShare += ((inv.paidServices || 0) + (inv.paidMaterials || 0)) * (casePercent / 100);
    });
    const servicesShare = totalPaidServices * (percentage / 100);
    const materialsShare = totalPaidMaterials * (percentage / 100);
    shareBreakdown += `الخدمات: ${servicesShare.toFixed(2)} ${currencySymbol}<br>`;
    shareBreakdown += `المواد: ${materialsShare.toFixed(2)} ${currencySymbol}<br>`;

    const getPaymentMethodText = (method, details) => {
      switch (method) {
        case 'cash': return 'نقدي';
        case 'card': return 'بطاقة' + (details?.cardNumber ? ` (${details.cardNumber})` : '');
        case 'transfer': return 'حوالة بنكية' + (details?.transferNumber ? ` (رقم: ${details.transferNumber})` : '');
        case 'check': return 'شيك' + (details?.checkNumber ? ` (رقم: ${details.checkNumber})` : '');
        case 'insurance':
          let text = 'تأمين';
          if (details?.insuranceCompany) text += ` - ${details.insuranceCompany}`;
          if (details?.insuranceSubMethod) {
            const subMethodMap = {
              'transfer': 'حوالة',
              'check': 'شيك',
              'card': 'بطاقة',
              'cash': 'نقدي'
            };
            text += ` (${subMethodMap[details.insuranceSubMethod] || details.insuranceSubMethod})`;
          }
          return text;
        default: return method;
      }
    };

    // تجميع كل الفواتير والتحويلات في قائمة واحدة لعرضها
    // تجميع كل الفواتير والتحويلات في قائمة واحدة لعرضها
    const allItems = [
      ...(doctor.invoices || []).map(inv => ({ ...inv, type: 'invoice' })),
      ...(doctor.transferredOut || []).map(t => ({
        type: 'transferOut',
        date: t.date,
        invoiceNumber: t.invoiceNumber,
        patientName: t.patientName,
        description: `تحويل إلى ${t.toDoctorName} - فاتورة ${t.originalInvoiceNumber}`,
        total: t.amount,
        paid: t.amount,
        paidServices: t.paidServices,
        paidMaterials: t.paidMaterials,
        paymentMethod: t.paymentMethod,
        paymentDetails: t.paymentDetails,
        doctorCasePercentage: t.doctorCasePercentage || 0
      })),
      ...(doctor.transferredIn || []).map(t => ({
        type: 'transferIn',
        date: t.date,
        invoiceNumber: t.invoiceNumber,
        patientName: t.patientName,
        description: `تحويل من ${t.fromDoctorName} - فاتورة ${t.originalInvoiceNumber}`,
        total: t.amount,
        paid: t.amount,
        paidServices: t.paidServices,
        paidMaterials: t.paidMaterials,
        paymentMethod: t.paymentMethod,
        paymentDetails: t.paymentDetails,
        doctorCasePercentage: t.doctorCasePercentage || 0
      }))
    ].sort((a, b) => new Date(b.date) - new Date(a.date));

    let totalComputedShare = 0;

    const invoiceRows = allItems.map(item => {
      let paymentDetailsHtml = '';
      if (item.paymentMethod === 'card' && item.paymentDetails) {
        paymentDetailsHtml = `<br><small>${item.paymentDetails.cardNumber ? `رقم البطاقة: ${item.paymentDetails.cardNumber}` : ''} ${item.paymentDetails.cardType ? `(${item.paymentDetails.cardType})` : ''}</small>`;
      } else if (item.paymentMethod === 'transfer' && item.paymentDetails) {
        paymentDetailsHtml = `<br><small>رقم الحوالة: ${item.paymentDetails.transferNumber || ''}</small>`;
      } else if (item.paymentMethod === 'check' && item.paymentDetails) {
        paymentDetailsHtml = `<br><small>رقم الشيك: ${item.paymentDetails.checkNumber || ''}</small>`;
      } else if (item.paymentMethod === 'insurance' && item.paymentDetails) {
        const subMethod = item.paymentDetails.insuranceSubMethod;
        const subMethodText = subMethod === 'transfer' ? 'حوالة' : subMethod === 'check' ? 'شيك' : subMethod === 'card' ? 'بطاقة' : subMethod === 'cash' ? 'نقدي' : '';
        paymentDetailsHtml = `<br><small>تأمين: ${item.paymentDetails.insuranceCompany || ''} ${subMethodText ? `(${subMethodText})` : ''}</small>`;
      }

      const descriptionCell = item.type === 'invoice' ? (item.items?.map(i => i.name).join(', ') || '') : item.description;

      const casePercent = item.doctorCasePercentage || 0;
      const paidServices = item.paidServices || 0;
      const paidMaterials = item.paidMaterials || 0;
      
      let itemShare = 0;
      if (item.type !== 'transferOut') {
        const serviceShare = paidServices * (casePercent / 100);
        const materialShare = paidMaterials * (casePercent / 100);
        if (doctorPercentageOn === 'both') {
          itemShare = serviceShare + materialShare;
        } else if (doctorPercentageOn === 'services') {
          itemShare = serviceShare;
        } else if (doctorPercentageOn === 'materials') {
          itemShare = materialShare;
        }
        totalComputedShare += itemShare;
      }

      return `
        <tr>
          <td>${new Date(item.date).toLocaleDateString('ar-LY')}</td>
          <td>${item.invoiceNumber || '-'}</td>
          <td>${item.patientName}</td>
          <td>${descriptionCell}</td>
          <td>${item.total?.toFixed(2) || '0.00'} ${currencySymbol}</td>
          <td>${item.paid?.toFixed(2) || '0.00'} ${currencySymbol}</td>
          <td>${getPaymentMethodText(item.paymentMethod, item.paymentDetails)}${paymentDetailsHtml}</td>
          <td>${casePercent}%</td>
          <td style="color: ${item.type === 'transferOut' ? '#d9534f' : '#28a745'}; font-weight: bold;">
            ${item.type === 'transferOut' ? '-' : itemShare.toFixed(2)} ${currencySymbol}
          </td>
        </tr>
      `;
    }).join('');

    // بناء ملخص الخدمات والمواد بناءً على الاختيار
    let summarySections = '';

    if (doctorPercentageOn === 'services' || doctorPercentageOn === 'both') {
      summarySections += `
        <tr><th colspan="2">ملخص الخدمات</th></tr>
        <tr><td>إيرادات الخدمات</td><td>${doctor.servicesRevenue.toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>مدفوع مباشر للخدمات</td><td>${doctor.paidServices.toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>تحويلات واردة (خدمات)</td><td>${((doctor.transferredIn || []).filter(t => t.paidServices).reduce((s, t) => s + t.paidServices, 0)).toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>تحويلات صادرة (خدمات)</td><td>${((doctor.transferredOut || []).filter(t => t.paidServices).reduce((s, t) => s + t.paidServices, 0)).toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>باقي الخدمات بعد التحويلات</td><td>${doctor.remainingServices.toFixed(2)} ${currencySymbol}</td></tr>
      `;
    }

    if (doctorPercentageOn === 'materials' || doctorPercentageOn === 'both') {
      summarySections += `
        <tr><th colspan="2">ملخص المواد</th></tr>
        <tr><td>إيرادات المواد</td><td>${doctor.materialsRevenue.toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>مدفوع مباشر للمواد</td><td>${doctor.paidMaterials.toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>تحويلات واردة (مواد)</td><td>${((doctor.transferredIn || []).filter(t => t.paidMaterials).reduce((s, t) => s + t.paidMaterials, 0)).toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>تحويلات صادرة (مواد)</td><td>${((doctor.transferredOut || []).filter(t => t.paidMaterials).reduce((s, t) => s + t.paidMaterials, 0)).toFixed(2)} ${currencySymbol}</td></tr>
        <tr><td>باقي المواد بعد التحويلات</td><td>${doctor.remainingMaterials.toFixed(2)} ${currencySymbol}</td></tr>
      `;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير الطبيب - ${doctor.name}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 15px 0; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
          th { background: #4a90e2; color: white; }
          .header { text-align: center; margin-bottom: 30px; }
          .summary { margin: 20px 0; }
          .summary table { width: 80%; margin: 0 auto; }
          .transfer-out { color: #d9534f; }
          .transfer-in { color: #5cb85c; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير الطبيب: ${doctor.name}</h2>
          <p>الفترة: من ${fromDateFormatted} إلى ${toDateFormatted}</p>
        </div>

        <div class="summary">
          <table>
            ${summarySections}
            <tr><th colspan="2">الإجمالي</th></tr>
            <tr><td>إجمالي المدفوع (شامل التحويلات)</td><td>${(doctor.totalPaid + (doctor.transferredInAmount || 0)).toFixed(2)} ${currencySymbol}</td></tr>
            <tr><td>إجمالي المستحق للطبيب</td><td>${totalComputedShare.toFixed(2)} ${currencySymbol}</td></tr>
            <tr><td>إجمالي المسدد للطبيب مسبقاً</td><td>${(doctor.totalPaidToDoctor || 0).toFixed(2)} ${currencySymbol}</td></tr>
            <tr><td style="font-weight:bold; color: #d9534f;">المتبقي للطبيب</td><td style="font-weight:bold; color: #d9534f;">${Math.max(0, totalComputedShare - (doctor.totalPaidToDoctor || 0)).toFixed(2)} ${currencySymbol}</td></tr>
          </table>
        </div>

        <h3>تفاصيل الفواتير والتحويلات</h3>
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>رقم الفاتورة</th>
              <th>المريض</th>
              <th>الوصف</th>
              <th>الإجمالي</th>
              <th>المدفوع الكلي</th>
              <th>طريقة الدفع/ملاحظات</th>
              <th>النسبة</th>
              <th>المستحق</th>
            </tr>
          </thead>
          <tbody>${invoiceRows}</tbody>
        </table>
        ${doctorPercentageOn !== 'both' ? `
        <div style="margin-top: 20px; padding: 15px; border: 2px solid #e67e22; border-radius: 8px; background: #fff8f0;">
          <p style="margin: 0; font-weight: bold; color: #e67e22;">⚠️ تنبيه: يتم احتساب النسبة بشكل مخصص</p>
          <p style="margin: 5px 0 0 0; color: #555;">يتم حالياً احتساب النسبة على ${doctorPercentageOn === 'materials' ? 'المواد فقط وتم استبعاد قيمة العلاج' : 'العلاج فقط وتم استبعاد قيمة المواد'} من المستحقات المالية للطبيب في هذا التقرير.</p>
        </div>
        ` : ''}
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ========== طباعة تقرير المصروفات ==========
  const handlePrintExpenses = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const fromDateFormatted = dateFrom ? new Date(dateFrom).toLocaleDateString('ar-LY') : 'البداية';
    const toDateFormatted = dateTo ? new Date(dateTo).toLocaleDateString('ar-LY') : 'النهاية';

    const filteredExpenses = expenses.filter(exp => {
      const expDate = new Date(exp.date);
      return expDate >= (dateFrom ? new Date(dateFrom) : new Date('1900-01-01')) && expDate <= (dateTo ? new Date(dateTo) : new Date('2100-01-01'));
    });

    const totalExpenses = filteredExpenses.reduce((sum, exp) => sum + exp.amount, 0);
    const categoryTotals = {};
    filteredExpenses.forEach(exp => {
      const cat = exp.category || 'أخرى';
      categoryTotals[cat] = (categoryTotals[cat] || 0) + exp.amount;
    });

    const categoryRows = Object.entries(categoryTotals).map(([cat, total]) => `
      <tr>
        <td>${cat}</td>
        <td>${total.toFixed(2)} ${currency}</td>
      </tr>
    `).join('');

    const expenseRows = filteredExpenses.map(exp => `
      <tr>
        <td>${new Date(exp.date).toLocaleDateString('ar-LY')}</td>
        <td>${exp.description || '-'}</td>
        <td>${exp.category || 'أخرى'}</td>
        <td>${exp.amount.toFixed(2)} ${currency}</td>
        <td>${exp.paymentMethod === 'cash' ? 'نقدي' : exp.paymentMethod === 'card' ? 'بطاقة' : exp.paymentMethod === 'transfer' ? 'حوالة' : exp.paymentMethod === 'check' ? 'شيك' : '-'}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير المصروفات - ${clinicName}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 20px 0; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
          th { background: #4a90e2; color: white; }
          .header { text-align: center; margin-bottom: 30px; }
          .summary { margin: 20px 0; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير المصروفات</h2>
          <p>الفترة: من ${fromDateFormatted} إلى ${toDateFormatted}</p>
        </div>

        <div class="summary">
          <h3>ملخص المصروفات</h3>
          <table>
            <tr><th>إجمالي المصروفات</th><td>${totalExpenses.toFixed(2)} ${currency}</td></tr>
            <tr><th>عدد المصروفات</th><td>${filteredExpenses.length}</td></tr>
          </table>

          <h3>حسب الفئة</h3>
          <table>
            <thead><tr><th>الفئة</th><th>الإجمالي</th></tr></thead>
            <tbody>${categoryRows || '<tr><td colspan="2">لا توجد بيانات</td></tr>'}</tbody>
          </table>
        </div>

        <h3>تفاصيل المصروفات</h3>
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>الوصف</th>
              <th>الفئة</th>
              <th>المبلغ</th>
              <th>طريقة الدفع</th>
            </tr>
          </thead>
          <tbody>${expenseRows || '<tr><td colspan="5">لا توجد مصروفات</td></tr>'}</tbody>
        </table>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ========== طباعة تقرير الحسابات البنكية ==========
  const handlePrintBankAccounts = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const totalBalance = bankAccounts.reduce((sum, acc) => sum + (acc.calculatedBalance || 0), 0);

    const accountRows = bankAccounts.map(acc => `
      <tr>
        <td>${acc.bankName}</td>
        <td>${acc.accountNumber}</td>
        <td>${(acc.calculatedBalance || 0).toFixed(2)} ${currency}</td>
        <td>${acc.accountType === 'current' ? 'جاري' : acc.accountType === 'savings' ? 'توفير' : acc.accountType}</td>
        <td><span style="color: ${acc.isActive ? 'green' : 'red'}">${acc.isActive ? 'نشط' : 'غير نشط'}</span></td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير الحسابات البنكية - ${clinicName}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 20px 0; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
          th { background: #4a90e2; color: white; }
          .header { text-align: center; margin-bottom: 30px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير الحسابات البنكية</h2>
          <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
        </div>

        <table>
          <thead>
            <tr>
              <th>اسم البنك</th>
              <th>رقم الحساب</th>
              <th>الرصيد</th>
              <th>النوع</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${accountRows || '<tr><td colspan="5">لا توجد حسابات بنكية</td></tr>'}</tbody>
          <tfoot>
            <tr>
              <th colspan="2">الإجمالي</th>
              <th>${totalBalance.toFixed(2)} ${currency}</th>
              <th colspan="2"></th>
            </tr>
          </tfoot>
        </table>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ========== طباعة تقرير الموردين ==========
  const handlePrintSuppliers = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const totalDebt = suppliers.reduce((sum, sup) => sum + (sup.balance > 0 ? sup.balance : 0), 0);
    const totalCredit = suppliers.reduce((sum, sup) => sum + (sup.balance < 0 ? -sup.balance : 0), 0);

    const supplierRows = suppliers.map(sup => `
      <tr>
        <td>${sup.name}</td>
        <td>${sup.companyName || '-'}</td>
        <td>${sup.phone1 || '-'}</td>
        <td style="color: ${sup.balance > 0 ? 'red' : sup.balance < 0 ? 'green' : 'black'}">${sup.balance?.toFixed(2) || '0.00'} ${currency}</td>
        <td>${sup.totalPurchases?.toFixed(2) || '0.00'} ${currency}</td>
        <td><span class="badge" style="background: ${sup.isActive ? 'green' : 'gray'}">${sup.isActive ? 'نشط' : 'غير نشط'}</span></td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير الموردين - ${clinicName}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 20px 0; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
          th { background: #4a90e2; color: white; }
          .header { text-align: center; margin-bottom: 30px; }
          .summary { margin: 20px 0; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير الموردين</h2>
          <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
        </div>

        <div class="summary">
          <table style="width: 50%; margin: 0 auto;">
            <tr><th>إجمالي الديون على الموردين</th><td>${totalDebt.toFixed(2)} ${currency}</td></tr>
            <tr><th>إجمالي الديون للموردين</th><td>${totalCredit.toFixed(2)} ${currency}</td></tr>
            <tr><th>عدد الموردين</th><td>${suppliers.length}</td></tr>
          </table>
        </div>

        <table>
          <thead>
            <tr>
              <th>اسم المورد</th>
              <th>الشركة</th>
              <th>الهاتف</th>
              <th>الرصيد</th>
              <th>إجمالي المشتريات</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${supplierRows || '<tr><td colspan="6">لا توجد موردين</td></tr>'}</tbody>
        </table>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ========== طباعة تقرير الأصول ==========
  const handlePrintAssets = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const totalValue = assets.reduce((sum, asset) => sum + (asset.purchasePrice || 0), 0);
    const activeCount = assets.filter(a => a.status === 'active').length;
    const maintenanceCount = assets.filter(a => a.status === 'maintenance').length;
    const soldCount = assets.filter(a => a.status === 'sold').length;

    const getStatusBadge = (status) => {
      const statusMap = {
        'active': { color: 'green', text: 'نشط' },
        'inactive': { color: 'gray', text: 'غير نشط' },
        'maintenance': { color: 'orange', text: 'تحت الصيانة' },
        'sold': { color: 'blue', text: 'مباع' },
        'damaged': { color: 'red', text: 'تالف' }
      };
      const s = statusMap[status] || { color: 'gray', text: status };
      return `<span style="color: ${s.color}">${s.text}</span>`;
    };

    const assetRows = assets.map(asset => `
      <tr>
        <td>${asset.name}</td>
        <td>${asset.code || '-'}</td>
        <td>${asset.type || '-'}</td>
        <td>${asset.purchasePrice?.toFixed(2) || '0.00'} ${currency}</td>
        <td>${asset.purchaseDate ? new Date(asset.purchaseDate).toLocaleDateString('ar-LY') : '-'}</td>
        <td>${getStatusBadge(asset.status)}</td>
      </tr>
    `).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير الأصول - ${clinicName}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 20px 0; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
          th { background: #4a90e2; color: white; }
          .header { text-align: center; margin-bottom: 30px; }
          .summary { margin: 20px 0; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير الأصول</h2>
          <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
        </div>

        <div class="summary">
          <table style="width: 50%; margin: 0 auto;">
            <tr><th>إجمالي قيمة الأصول</th><td>${totalValue.toFixed(2)} ${currency}</td></tr>
            <tr><th>عدد الأصول النشطة</th><td>${activeCount}</td></tr>
            <tr><th>عدد الأصول تحت الصيانة</th><td>${maintenanceCount}</td></tr>
            <tr><th>عدد الأصول المباعة</th><td>${soldCount}</td></tr>
          </table>
        </div>

        <table>
          <thead>
            <tr>
              <th>اسم الأصل</th>
              <th>الكود</th>
              <th>النوع</th>
              <th>سعر الشراء</th>
              <th>تاريخ الشراء</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${assetRows || '<tr><td colspan="6">لا توجد أصول</td></tr>'}</tbody>
        </table>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ========== طباعة تقرير العلاجات والمواد ==========
  const handlePrintTreatments = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const treatments = products.filter(p => p.type === 'service');
    const materials = products.filter(p => p.type === 'material');

    const treatmentRows = treatments.map((t, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${t.name}</td>
        <td>${t.price?.toFixed(2) || '0.00'} ${currency}</td>
        <td>${t.duration || '-'}</td>
        <td><span class="badge" style="background: ${t.difficultyLevel === 'easy' ? 'green' : t.difficultyLevel === 'medium' ? 'orange' : 'red'}">${t.difficultyLevel || 'غير محدد'}</span></td>
      </tr>
    `).join('');

    const materialRows = materials.map((m, i) => {
      const stockStatus = (m.quantity || 0) <= (m.reorderLevel || 5) ? 'منخفض' : 'جيد';
      return `
        <tr>
          <td>${i + 1}</td>
          <td>${m.name}</td>
          <td>${m.price?.toFixed(2) || '0.00'} ${currency}</td>
          <td>${m.quantity || 0}</td>
          <td style="color: ${stockStatus === 'منخفض' ? 'red' : 'green'}">${stockStatus}</td>
          <td>${m.expiryDateTo ? new Date(m.expiryDateTo).toLocaleDateString('ar-LY') : '-'}</td>
        </tr>
      `;
    }).join('');

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير العلاجات والمواد - ${clinicName}</title>
        <style>
          body { font-family: Arial; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin: 20px 0; }
          th, td { border: 1px solid #ddd; padding: 8px; text-align: center; }
          th { background: #4a90e2; color: white; }
          .header { text-align: center; margin-bottom: 30px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير العلاجات والمواد</h2>
          <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
        </div>

        <h3>العلاجات</h3>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>اسم العلاج</th>
              <th>السعر</th>
              <th>المدة (دقيقة)</th>
              <th>الصعوبة</th>
            </tr>
          </thead>
          <tbody>${treatmentRows || '<tr><td colspan="5">لا توجد علاجات</td></tr>'}</tbody>
        </table>

        <h3>المواد</h3>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>اسم المادة</th>
              <th>سعر البيع</th>
              <th>الكمية</th>
              <th>حالة المخزون</th>
              <th>تاريخ الانتهاء</th>
            </tr>
          </thead>
          <tbody>${materialRows || '<tr><td colspan="6">لا توجد مواد</td></tr>'}</tbody>
        </table>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  const exportToExcel = () => {
    alert('سيتم تصدير التقرير إلى Excel في النسخة القادمة');
  };

  // دالة مساعدة للحصول على بنود المواد من فاتورة
  const getMaterialItemsFromInvoice = (invoice) => {
    return (invoice.items || []).filter(item => item.type === 'material' || item.category?.includes('مادة'));
  };

  // دالة مساعدة للحصول على بنود العلاجات من فاتورة
  const getTreatmentItemsFromInvoice = (invoice) => {
    return (invoice.items || []).filter(item => item.type === 'service' || item.category?.includes('علاج'));
  };

  if (loading) {
    return (
      <div className="page-container">
        <div className="loading-container">
          <div className="spinner-pro-blue"></div>
          <p className="loading-text">جاري تحميل التقارير...</p>
        </div>
      </div>
    );
  }

  // تصفية تقارير الأطباء حسب البحث
  const filteredDoctorReports = doctorReports.filter(doc =>
    doc.name.toLowerCase().includes(doctorSearchTerm.toLowerCase())
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-chart-bar me-2"></i>تقارير العيادة الشاملة</h1>
          <p>تحليل وإحصائيات دقيقة تشمل جميع جوانب العيادة</p>
        </div>
        <div>
          <button className="btn btn-primary me-2" onClick={handlePrintFinancial}>
            <i className="fas fa-print me-2"></i>طباعة التقرير المالي
          </button>
          <button className="btn btn-success" onClick={exportToExcel}>
            <i className="fas fa-file-export me-2"></i>تصدير Excel
          </button>
        </div>
      </div>

      {/* فلترة الفترة ونوع التقرير */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="row mb-3">
            <div className="col-md-3 mb-3">
              <label className="form-label">نوع التقرير</label>
              <select
                className="form-select"
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
              >
                <option value="financial">التقرير المالي الشامل</option>
                <option value="patients">تقرير المرضى</option>
                <option value="treatments">تقرير العلاجات</option>
                <option value="insurance">تقرير التأمين</option>
                <option value="doctors">تقرير الأطباء</option>
                <option value="expenses">تقرير المصروفات</option>
                <option value="bankAccounts">تقرير الحسابات البنكية</option>
                <option value="suppliers">تقرير الموردين</option>
                <option value="assets">تقرير الأصول</option>
              </select>
            </div>
            <div className="col-md-3 mb-3">
              <label className="form-label">من تاريخ</label>
              <input
                type="date"
                className="form-control"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                max={dateTo}
              />
            </div>
            <div className="col-md-3 mb-3">
              <label className="form-label">إلى تاريخ</label>
              <input
                type="date"
                className="form-control"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                min={dateFrom}
                max={new Date().toISOString().split('T')[0]}
              />
            </div>
            <div className="col-md-3 d-flex align-items-end">
              <button
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                }}
              >
                <i className="fas fa-eraser me-2"></i>مسح التاريخ
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* عرض التقارير حسب النوع */}
      {reportType === 'financial' && (
        <>
          {/* إحصائيات العلاجات */}
          <div className="row mb-4">
            <div className="col-12 mb-3">
              <h5><i className="fas fa-teeth me-2"></i>العلاجات</h5>
            </div>
            <div className="col-md-6 mb-4">
              <div
                className="card text-center"
                style={{ cursor: 'pointer', borderTop: '4px solid #4a90e2' }}
                onClick={() => {
                  const treatmentInvoices = filteredInvoices.filter(inv =>
                    inv.items?.some(item => item.type === 'service' || item.category?.includes('علاج'))
                  );
                  const treatmentItems = treatmentInvoices.flatMap(inv =>
                    getTreatmentItemsFromInvoice(inv).map(item => ({
                      ...item,
                      invoiceNumber: inv.invoiceNumber,
                      date: inv.date,
                      patientName: inv.customerName
                    }))
                  );
                  openInvoiceModal('إيرادات العلاجات - تفاصيل', treatmentItems, 'treatments');
                }}
              >
                <div className="card-body">
                  <i className="fas fa-teeth fa-3x text-primary mb-3"></i>
                  <h3>{reports.treatmentsRevenue.toFixed(2)} {currency}</h3>
                  <p className="card-text">إيرادات العلاجات</p>
                </div>
              </div>
            </div>
            <div className="col-md-6 mb-4">
              <div
                className="card text-center"
                style={{ cursor: 'pointer', borderTop: '4px solid #ffc107' }}
                onClick={() => {
                  const treatmentInvoices = filteredInvoices.filter(inv =>
                    inv.items?.some(item => item.type === 'service' || item.category?.includes('علاج'))
                  );
                  openInvoiceModal('فواتير العلاجات', treatmentInvoices, 'invoices');
                }}
              >
                <div className="card-body">
                  <i className="fas fa-receipt fa-3x text-warning mb-3"></i>
                  <h3>{reports.treatmentInvoices}</h3>
                  <p className="card-text">عدد الفواتير</p>
                </div>
              </div>
            </div>
          </div>

          {/* إحصائيات المواد الطبية */}
          <div className="row mb-4">
            <div className="col-12 mb-3">
              <h5><i className="fas fa-pills me-2"></i>المواد الطبية</h5>
            </div>
            <div className="col-md-4 mb-4">
              <div
                className="card text-center"
                style={{ cursor: 'pointer', borderTop: '4px solid #6c757d' }}
                onClick={() => {
                  const materialInvoices = filteredInvoices.filter(inv =>
                    inv.items?.some(item => item.type === 'material' || item.category?.includes('مادة'))
                  );
                  const materialItems = materialInvoices.flatMap(inv =>
                    getMaterialItemsFromInvoice(inv).map(item => ({
                      ...item,
                      invoiceNumber: inv.invoiceNumber,
                      date: inv.date,
                      patientName: inv.customerName
                    }))
                  );
                  openInvoiceModal('إيرادات المواد - تفاصيل', materialItems, 'materials');
                }}
              >
                <div className="card-body">
                  <i className="fas fa-pills fa-3x text-secondary mb-3"></i>
                  <h3>{reports.productsRevenue.toFixed(2)} {currency}</h3>
                  <p className="card-text">إيرادات المواد</p>
                </div>
              </div>
            </div>
            <div className="col-md-4 mb-4">
              <div
                className="card text-center"
                style={{ cursor: 'pointer', borderTop: '4px solid #17a2b8' }}
                onClick={() => {
                  const materialInvoices = filteredInvoices.filter(inv =>
                    inv.items?.some(item => item.type === 'material' || item.category?.includes('مادة'))
                  );
                  const materialItems = materialInvoices.flatMap(inv =>
                    getMaterialItemsFromInvoice(inv).map(item => ({
                      ...item,
                      invoiceNumber: inv.invoiceNumber,
                      date: inv.date,
                      patientName: inv.customerName
                    }))
                  );
                  openInvoiceModal('أرباح المواد - تفاصيل', materialItems, 'materials');
                }}
              >
                <div className="card-body">
                  <i className="fas fa-coins fa-3x text-info mb-3"></i>
                  <h3>{reports.productsProfit.toFixed(2)} {currency}</h3>
                  <p className="card-text">أرباح المواد</p>
                </div>
              </div>
            </div>
            <div className="col-md-4 mb-4">
              <div
                className="card text-center"
                style={{ borderTop: '4px solid #dc3545' }}
              >
                <div className="card-body">
                  <i className="fas fa-box fa-3x text-danger mb-3"></i>
                  <h3>{reports.productInvoices}</h3>
                  <p className="card-text">عدد الفواتير</p>
                </div>
              </div>
            </div>
          </div>

          {/* الإجماليات */}
          <div className="row mb-4">
            <div className="col-md-4 mb-4">
              <div
                className="card text-center"
                style={{ cursor: 'pointer', borderTop: '4px solid #4a90e2' }}
                onClick={() => openInvoiceModal('إجمالي الإيرادات', filteredInvoices, 'revenue')}
              >
                <div className="card-body">
                  <i className="fas fa-cash-register fa-3x text-primary mb-3"></i>
                  <h3>{reports.totalRevenue.toFixed(2)} {currency}</h3>
                  <p className="card-text">إجمالي الإيرادات</p>
                </div>
              </div>
            </div>
            <div className="col-md-4 mb-4">
              <div
                className="card text-center"
                style={{ borderTop: '4px solid #6c757d' }}
              >
                <div className="card-body">
                  <i className="fas fa-layer-group fa-3x text-secondary mb-3"></i>
                  <h3>{allInvoices.length}</h3>
                  <p className="card-text">إجمالي الفواتير</p>
                </div>
              </div>
            </div>
          </div>

          {/* الصافي والديون */}
          <div className="row mb-4">
            <div className="col-md-6 mb-4">
              <div className="card text-center" style={{ borderTop: '4px solid #6f42c1' }}>
                <div className="card-body">
                  <i className="fas fa-calculator fa-3x" style={{ color: '#6f42c1' }}></i>
                  <h3>{reports.totalPaid.toFixed(2)} {currency}</h3>
                  <p className="card-text">الصافي الكلي (إجمالي المدفوع)</p>
                </div>
              </div>
            </div>
            <div className="col-md-6 mb-4">
              <div className="card text-center" style={{ borderTop: '4px solid #ffc107' }}>
                <div className="card-body">
                  <i className="fas fa-file-invoice-dollar fa-3x text-warning mb-3"></i>
                  <h3>{reports.totalDebt.toFixed(2)} {currency}</h3>
                  <p className="card-text">الديون المتبقية</p>
                </div>
              </div>
            </div>
          </div>

          {/* الإيرادات حسب طريقة الدفع - بدون onClick */}
          <div className="row mb-4">
            <div className="col-12 mb-3">
              <h5>الإيرادات حسب طريقة الدفع</h5>
            </div>
            {/* نقدي */}
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="card text-center" style={{ borderLeft: '4px solid #28a745' }}>
                <div className="card-body">
                  <i className="fas fa-money-bill-wave fa-2x mb-2" style={{ color: '#28a745' }}></i>
                  <h4>{reports.cashRevenue.toFixed(2)} {currency}</h4>
                  <p className="card-text text-muted">نقدي ({allInvoices.filter(inv => inv.paymentMethod === 'cash').length})</p>
                </div>
              </div>
            </div>
            {/* بطاقة */}
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="card text-center" style={{ borderLeft: '4px solid #4a90e2' }}>
                <div className="card-body">
                  <i className="fas fa-credit-card fa-2x mb-2" style={{ color: '#4a90e2' }}></i>
                  <h4>{reports.cardRevenue.toFixed(2)} {currency}</h4>
                  <p className="card-text text-muted">بطاقة ({allInvoices.filter(inv => inv.paymentMethod === 'card').length})</p>
                </div>
              </div>
            </div>
            {/* حوالة */}
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="card text-center" style={{ borderLeft: '4px solid #ff6b35' }}>
                <div className="card-body">
                  <i className="fas fa-exchange-alt fa-2x mb-2" style={{ color: '#ff6b35' }}></i>
                  <h4>{reports.transferRevenue.toFixed(2)} {currency}</h4>
                  <p className="card-text text-muted">حوالة ({allInvoices.filter(inv => inv.paymentMethod === 'transfer').length})</p>
                </div>
              </div>
            </div>
            {/* شيك */}
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="card text-center" style={{ borderLeft: '4px solid #ffc107' }}>
                <div className="card-body">
                  <i className="fas fa-money-check fa-2x mb-2" style={{ color: '#ffc107' }}></i>
                  <h4>{reports.checkRevenue.toFixed(2)} {currency}</h4>
                  <p className="card-text text-muted">شيك ({allInvoices.filter(inv => inv.paymentMethod === 'check').length})</p>
                </div>
              </div>
            </div>
            {/* تأمين مع التفاصيل */}
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="card text-center" style={{ borderLeft: '4px solid #28a745' }}>
                <div className="card-body">
                  <i className="fas fa-shield-alt fa-2x mb-2" style={{ color: '#28a745' }}></i>
                  <h4>{reports.insuranceRevenue.toFixed(2)} {currency}</h4>
                  <p className="card-text text-muted">تأمين ({allInvoices.filter(inv => inv.paymentMethod === 'insurance').length})</p>
                  <div className="mt-2 small">
                    {reports.insuranceBySubMethod.cash?.total > 0 && (
                      <div>💵 نقدي: {reports.insuranceBySubMethod.cash.total.toFixed(2)} {currency} <span className="badge bg-success">({reports.insuranceBySubMethod.cash.count})</span></div>
                    )}
                    {reports.insuranceBySubMethod.transfer?.total > 0 && (
                      <div>📤 حوالة: {reports.insuranceBySubMethod.transfer.total.toFixed(2)} {currency} <span className="badge bg-info">({reports.insuranceBySubMethod.transfer.count})</span></div>
                    )}
                    {reports.insuranceBySubMethod.check?.total > 0 && (
                      <div>📜 شيك: {reports.insuranceBySubMethod.check.total.toFixed(2)} {currency} <span className="badge bg-warning">({reports.insuranceBySubMethod.check.count})</span></div>
                    )}
                    {reports.insuranceBySubMethod.card?.total > 0 && (
                      <div>💳 بطاقة: {reports.insuranceBySubMethod.card.total.toFixed(2)} {currency} <span className="badge bg-purple">({reports.insuranceBySubMethod.card.count})</span></div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            {/* إجمالي المدفوع */}
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="card text-center" style={{ borderLeft: '4px solid #6f42c1' }}>
                <div className="card-body">
                  <i className="fas fa-hand-holding-usd fa-2x mb-2" style={{ color: '#6f42c1' }}></i>
                  <h4>{reports.totalPaid.toFixed(2)} {currency}</h4>
                  <p className="card-text text-muted">إجمالي المدفوع</p>
                </div>
              </div>
            </div>
          </div>

          {/* ========== ملخص المرضى المالي ========== */}
          <div className="row mb-4">
            <div className="col-12 mb-3">
              <h5><i className="fas fa-users me-2"></i>ملخص المرضى المالي <small className="text-muted">(اضغط على المريض لعرض فواتيره)</small></h5>
            </div>
            <div className="col-12">
              <div className="card">
                <div className="card-header" style={{ background: 'linear-gradient(135deg, #28a745 0%, #20c997 100%)', color: 'white' }}>
                  <h6 className="mb-0">
                    <i className="fas fa-user-injured me-2"></i>
                    المرضى في الفواتير ({(() => {
                      const names = new Set();
                      filteredInvoices.forEach(inv => names.add(inv.customerName || inv.patientName || 'غير معروف'));
                      return names.size;
                    })()})
                  </h6>
                </div>
                <div className="card-body p-2">
                  {(() => {
                    const debtPaymentsMap = new Map();
                    allInvoices.forEach(inv => {
                      if (inv.isDebtPayment && inv.originalInvoiceId) {
                        const list = debtPaymentsMap.get(inv.originalInvoiceId) || [];
                        list.push(inv);
                        debtPaymentsMap.set(inv.originalInvoiceId, list);
                      }
                    });
                    const patientMap = new Map();
                    const patientInvoicesMap = new Map();
                    filteredInvoices.forEach(inv => {
                      const name = inv.customerName || inv.patientName || 'غير معروف';
                      if (!patientMap.has(name)) {
                        patientMap.set(name, { name, invoiceCount: 0, total: 0, paid: 0, remaining: 0 });
                        patientInvoicesMap.set(name, []);
                      }
                      const p = patientMap.get(name);
                      p.invoiceCount += 1;
                      p.total += inv.total || 0;
                      const invoicePaid = inv.originalPaidAmount || inv.paidAmount || 0;
                      const linkedPayments = debtPaymentsMap.get(inv.id) || [];
                      const totalPaidForInv = invoicePaid + linkedPayments.reduce((sum, dp) => sum + (dp.paidAmount || 0), 0);
                      p.paid += totalPaidForInv;
                      p.remaining += Math.max(0, (inv.total || 0) - totalPaidForInv);
                      patientInvoicesMap.get(name).push({ ...inv, _calcPaid: totalPaidForInv, _calcRemaining: Math.max(0, (inv.total || 0) - totalPaidForInv) });
                    });
                    const arr = Array.from(patientMap.values()).sort((a, b) => b.total - a.total);
                    if (arr.length === 0) return <div className="text-center py-3 text-muted">لا توجد بيانات</div>;

                    const getPaymentMethodName = (method) => {
                      switch (method) {
                        case 'cash': return 'نقدي';
                        case 'card': return 'بطاقة';
                        case 'transfer': return 'حوالة';
                        case 'check': return 'شيك';
                        case 'insurance': return 'تأمين';
                        default: return 'نقدي';
                      }
                    };

                    return arr.map((p, i) => {
                      const isExpanded = expandedPatient === p.name;
                      const invoices = patientInvoicesMap.get(p.name) || [];
                      return (
                        <div key={p.name} className="mb-2">
                          {/* صف المريض - قابل للضغط */}
                          <div
                            onClick={() => setExpandedPatient(isExpanded ? null : p.name)}
                            style={{
                              background: isExpanded ? 'linear-gradient(135deg, #e8f5e9, #c8e6c9)' : '#f8f9fa',
                              border: `1px solid ${isExpanded ? '#28a745' : '#dee2e6'}`,
                              borderRadius: '10px',
                              padding: '0.75rem',
                              cursor: 'pointer',
                              transition: 'all 0.2s ease'
                            }}
                          >
                            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                              <div className="d-flex align-items-center gap-2">
                                <div style={{
                                  background: 'linear-gradient(135deg, #28a745, #20c997)',
                                  color: 'white',
                                  width: '28px',
                                  height: '28px',
                                  borderRadius: '50%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.75rem',
                                  fontWeight: 'bold',
                                  flexShrink: 0
                                }}>
                                  {i + 1}
                                </div>
                                <strong style={{ fontSize: '0.95rem' }}>{p.name}</strong>
                                <span className="badge bg-primary" style={{ fontSize: '0.7rem' }}>{p.invoiceCount} فاتورة</span>
                              </div>
                              <div className="d-flex align-items-center gap-3 flex-wrap" style={{ fontSize: '0.85rem' }}>
                                <span>الإجمالي: <strong>{p.total.toFixed(2)}</strong></span>
                                <span style={{ color: '#28a745' }}>المدفوع: <strong>{p.paid.toFixed(2)}</strong></span>
                                <span style={{ color: p.remaining > 0 ? '#dc3545' : '#28a745', fontWeight: 'bold' }}>
                                  المتبقي: {p.remaining.toFixed(2)} {currency}
                                </span>
                                <i className={`fas fa-chevron-${isExpanded ? 'up' : 'down'}`} style={{ color: '#28a745' }}></i>
                              </div>
                            </div>
                          </div>

                          {/* فواتير المريض - قابلة للتوسيع */}
                          {isExpanded && (
                            <div style={{
                              background: 'white',
                              border: '1px solid #dee2e6',
                              borderTop: 'none',
                              borderRadius: '0 0 10px 10px',
                              padding: '0.5rem',
                              animation: 'fadeIn 0.3s ease'
                            }}>
                              <div style={{ overflowX: 'auto' }}>
                                <table className="table table-sm table-hover mb-0" style={{ fontSize: '0.8rem' }}>
                                  <thead>
                                    <tr style={{ background: '#f0f0f0' }}>
                                      <th>#</th>
                                      <th>التاريخ</th>
                                      <th>رقم الفاتورة</th>
                                      <th>الطبيب</th>
                                      <th>العلاجات</th>
                                      <th>الإجمالي</th>
                                      <th>المدفوع</th>
                                      <th>المتبقي</th>
                                      <th>طريقة الدفع</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {invoices.sort((a, b) => new Date(b.date) - new Date(a.date)).map((inv, idx) => (
                                      <tr key={inv.id}>
                                        <td>{idx + 1}</td>
                                        <td style={{ whiteSpace: 'nowrap' }}>{new Date(inv.date).toLocaleDateString('ar-LY')}</td>
                                        <td>{inv.invoiceNumber || '-'}</td>
                                        <td>{inv.doctorName || '-'}</td>
                                        <td style={{ maxWidth: '180px' }}>
                                          {(inv.items || []).map((item, ix) => (
                                            <div key={ix} style={{ fontSize: '0.75rem' }}>
                                              {item.name} ({item.quantity || 1}×{(item.price || 0).toFixed(2)})
                                            </div>
                                          ))}
                                        </td>
                                        <td>{(inv.total || 0).toFixed(2)}</td>
                                        <td style={{ color: '#28a745' }}>{inv._calcPaid.toFixed(2)}</td>
                                        <td style={{ color: inv._calcRemaining > 0 ? '#dc3545' : '#28a745', fontWeight: 'bold' }}>
                                          {inv._calcRemaining.toFixed(2)}
                                        </td>
                                        <td>{getPaymentMethodName(inv.paymentMethod)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* ========== تفاصيل الفواتير ========== */}
          <div className="row mb-4">
            <div className="col-12 mb-3">
              <h5><i className="fas fa-file-invoice me-2"></i>تفاصيل جميع الفواتير</h5>
            </div>
            <div className="col-12">
              <div className="card">
                <div className="card-header" style={{ background: 'linear-gradient(135deg, #17a2b8 0%, #138496 100%)', color: 'white' }}>
                  <h6 className="mb-0">
                    <i className="fas fa-list-alt me-2"></i>
                    الفواتير ({filteredInvoices.length})
                  </h6>
                </div>
                <div className="card-body p-0">
                  <div style={{ maxHeight: '500px', overflowY: 'auto', overflowX: 'auto' }}>
                    <table className="table table-hover table-striped mb-0" style={{ minWidth: '1000px' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                        <tr>
                          <th>#</th>
                          <th>التاريخ</th>
                          <th>رقم الفاتورة</th>
                          <th>المريض</th>
                          <th>الطبيب</th>
                          <th>العلاجات / المواد</th>
                          <th>الإجمالي</th>
                          <th>المدفوع</th>
                          <th>المتبقي</th>
                          <th>طريقة الدفع</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const debtPaymentsMap2 = new Map();
                          allInvoices.forEach(inv => {
                            if (inv.isDebtPayment && inv.originalInvoiceId) {
                              const list = debtPaymentsMap2.get(inv.originalInvoiceId) || [];
                              list.push(inv);
                              debtPaymentsMap2.set(inv.originalInvoiceId, list);
                            }
                          });
                          const sorted = [...filteredInvoices].sort((a, b) => new Date(b.date) - new Date(a.date));
                          if (sorted.length === 0) return <tr><td colSpan="10" className="text-center py-3">لا توجد بيانات</td></tr>;
                          const getPaymentMethodName = (method) => {
                            switch (method) {
                              case 'cash': return 'نقدي';
                              case 'card': return 'بطاقة';
                              case 'transfer': return 'حوالة';
                              case 'check': return 'شيك';
                              case 'insurance': return 'تأمين';
                              default: return 'نقدي';
                            }
                          };
                          return sorted.map((inv, i) => {
                            const invoicePaid = inv.originalPaidAmount || inv.paidAmount || 0;
                            const linkedPayments = debtPaymentsMap2.get(inv.id) || [];
                            const totalPaidForInv = invoicePaid + linkedPayments.reduce((sum, dp) => sum + (dp.paidAmount || 0), 0);
                            const remaining = Math.max(0, (inv.total || 0) - totalPaidForInv);
                            return (
                              <tr key={inv.id}>
                                <td>{i + 1}</td>
                                <td style={{ whiteSpace: 'nowrap' }}>{new Date(inv.date).toLocaleDateString('ar-LY')}</td>
                                <td>{inv.invoiceNumber || '-'}</td>
                                <td><strong>{inv.customerName || inv.patientName || 'غير معروف'}</strong></td>
                                <td>{inv.doctorName || '-'}</td>
                                <td style={{ fontSize: '0.8rem', textAlign: 'right', maxWidth: '200px' }}>
                                  {(inv.items || []).map((item, idx) => (
                                    <div key={idx}>
                                      {item.name} ({item.quantity || 1}×{(item.price || 0).toFixed(2)})
                                    </div>
                                  ))}
                                </td>
                                <td>{(inv.total || 0).toFixed(2)} {currency}</td>
                                <td style={{ color: '#28a745' }}>{totalPaidForInv.toFixed(2)} {currency}</td>
                                <td style={{ color: remaining > 0 ? '#dc3545' : '#28a745', fontWeight: 'bold' }}>
                                  {remaining.toFixed(2)} {currency}
                                </td>
                                <td>{getPaymentMethodName(inv.paymentMethod)}</td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {reportType === 'patients' && (
        <div className="row">
          <div className="col-md-4 mb-4">
            <div className="card text-center" style={{ borderTop: '4px solid #28a745' }}>
              <div className="card-body">
                <i className="fas fa-users fa-3x text-success mb-3"></i>
                <h3>{reports.totalPatients}</h3>
                <p className="card-text">إجمالي المرضى</p>
              </div>
            </div>
          </div>
          <div className="col-md-4 mb-4">
            <div className="card text-center" style={{ borderTop: '4px solid #4a90e2' }}>
              <div className="card-body">
                <i className="fas fa-user-plus fa-3x text-primary mb-3"></i>
                <h3>{reports.newPatients}</h3>
                <p className="card-text">مرضى جدد</p>
              </div>
            </div>
          </div>
          <div className="col-md-4 mb-4">
            <div className="card text-center" style={{ borderTop: '4px solid #ffc107' }}>
              <div className="card-body">
                <i className="fas fa-user-check fa-3x text-warning mb-3"></i>
                <h3>{reports.returnPatients}</h3>
                <p className="card-text">مرضى عائدون</p>
              </div>
            </div>
          </div>
          <div className="col-md-4 mb-4">
            <div className="card text-center" style={{ borderTop: '4px solid #6c757d' }}>
              <div className="card-body">
                <i className="fas fa-calendar-check fa-3x text-secondary mb-3"></i>
                <h3>{reports.totalAppointments}</h3>
                <p className="card-text">إجمالي المواعيد</p>
              </div>
            </div>
          </div>
          <div className="col-md-4 mb-4">
            <div className="card text-center" style={{ borderTop: '4px solid #28a745' }}>
              <div className="card-body">
                <i className="fas fa-check-circle fa-3x text-success mb-3"></i>
                <h3>{reports.completedAppointments}</h3>
                <p className="card-text">مواعيد مكتملة</p>
              </div>
            </div>
          </div>
          <div className="col-md-4 mb-4">
            <div className="card text-center" style={{ borderTop: '4px solid #dc3545' }}>
              <div className="card-body">
                <i className="fas fa-times-circle fa-3x text-danger mb-3"></i>
                <h3>{reports.cancelledAppointments}</h3>
                <p className="card-text">مواعيد ملغاة</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportType === 'treatments' && (
        <div className="row">
          <div className="col-12 mb-4">
            <div className="card">
              <div className="card-header" style={{ background: 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)', color: 'white' }}>
                <h5><i className="fas fa-teeth me-2"></i>إحصائيات العلاجات</h5>
              </div>
              <div className="card-body">
                <div className="table-responsive">
                  <table className="table table-hover">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>اسم العلاج</th>
                        <th>عدد المرات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.topTreatments.map((treatment, index) => (
                        <tr key={index}>
                          <td>{index + 1}</td>
                          <td><strong>{treatment.name}</strong></td>
                          <td><span className="badge bg-primary">{treatment.quantity}</span></td>
                        </tr>
                      ))}
                      {reports.topTreatments.length === 0 && (
                        <tr><td colSpan="3" className="text-center">لا توجد بيانات</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportType === 'insurance' && (
        <div className="row">
          <div className="col-12 mb-4">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center" style={{ background: 'linear-gradient(135deg, #ff6b35 0%, #f7931e 100%)', color: 'white' }}>
                <h5 className="mb-0"><i className="fas fa-shield-alt me-2"></i>تقرير التأمين الصحي</h5>
                <button className="btn btn-light btn-sm" onClick={handlePrintInsurance}>
                  <i className="fas fa-print me-1"></i>طباعة
                </button>
              </div>
              <div className="card-body">
                <div className="row">
                  <div className="col-md-6">
                    <h6>حسب شركة التأمين</h6>
                    <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                      <table className="table table-bordered table-striped">
                        <thead>
                          <tr>
                            <th>الشركة</th>
                            <th>عدد الفواتير</th>
                            <th>الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(reports.insuranceByCompany).map(([company, data]) => (
                            <tr key={company}>
                              <td>{company}</td>
                              <td>{data.count}</td>
                              <td>{data.total.toFixed(2)} {currency}</td>
                            </tr>
                          ))}
                          {Object.keys(reports.insuranceByCompany).length === 0 && (
                            <tr><td colSpan="3" className="text-center">لا توجد بيانات</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="col-md-6">
                    <h6>حسب طريقة دفع التأمين</h6>
                    <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                      <table className="table table-bordered table-striped">
                        <thead>
                          <tr>
                            <th>الطريقة</th>
                            <th>عدد الفواتير</th>
                            <th>الإجمالي</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(reports.insuranceBySubMethod).map(([method, data]) => {
                            if (data.total === 0) return null;
                            let methodName = '';
                            if (method === 'transfer') methodName = 'حوالة';
                            else if (method === 'check') methodName = 'شيك';
                            else if (method === 'card') methodName = 'بطاقة';
                            else if (method === 'cash') methodName = 'نقدي';
                            return (
                              <tr key={method}>
                                <td>{methodName}</td>
                                <td>{data.count}</td>
                                <td>{data.total.toFixed(2)} {currency}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportType === 'doctors' && (() => {
        // حساب مستحقات كل طبيب باستخدام نسبة كل حالة من الفاتورة
        const computeDoctorMonthlyData = (doctor) => {
          // تجميع جميع الفواتير والتحويلات
          const allItems = [
            ...(doctor.invoices || []).map(inv => ({ ...inv, itemType: 'invoice' })),
            ...(doctor.transferredIn || []).map(t => ({
              itemType: 'transferIn',
              date: t.date,
              invoiceNumber: t.invoiceNumber,
              patientName: t.patientName,
              description: `تحويل من ${t.fromDoctorName}`,
              total: t.amount,
              paid: t.amount,
              paidServices: t.paidServices,
              paidMaterials: t.paidMaterials,
              doctorCasePercentage: t.doctorCasePercentage,
              paymentMethod: t.paymentMethod,
              paymentDetails: t.paymentDetails
            }))
          ];

          // تجميع حسب الشهر
          const monthlyMap = {};
          let totalDoctorShare = 0;
          let totalPaidAll = 0;
          let totalRevenueAll = 0;

          allItems.forEach(item => {
            const itemDate = new Date(item.date);
            const monthKey = `${itemDate.getFullYear()}-${String(itemDate.getMonth() + 1).padStart(2, '0')}`;
            const monthLabel = itemDate.toLocaleDateString('ar-LY', { year: 'numeric', month: 'long' });

            if (!monthlyMap[monthKey]) {
              monthlyMap[monthKey] = { label: monthLabel, key: monthKey, cases: [], totalShare: 0, totalPaid: 0, totalRevenue: 0 };
            }

            const casePercent = item.doctorCasePercentage || 0;
            const paidServices = item.paidServices || 0;
            const paidMaterials = item.paidMaterials || 0;
            const totalPaid = paidServices + paidMaterials;
            const servicesRevenue = item.servicesRevenue || 0;
            const materialsRevenue = item.materialsRevenue || 0;
            const totalRevenue = item.total || (servicesRevenue + materialsRevenue);

            // النسبة تُحسب على المدفوع (مباشر + تسديدات لاحقة)
            const serviceShare = paidServices * (casePercent / 100);
            const materialShare = paidMaterials * (casePercent / 100);
            let caseShare = 0;
            if (doctorPercentageOn === 'both') {
              caseShare = serviceShare + materialShare;
            } else if (doctorPercentageOn === 'services') {
              caseShare = serviceShare;
            } else if (doctorPercentageOn === 'materials') {
              caseShare = materialShare;
            }

            monthlyMap[monthKey].cases.push({
              patientName: item.patientName || 'غير محدد',
              invoiceNumber: item.invoiceNumber,
              date: item.date,
              totalRevenue,
              paidServices,
              paidMaterials,
              totalPaid,
              percentage: casePercent,
              serviceShare,
              materialShare,
              caseShare,
              itemType: item.itemType,
              items: item.items,
              paymentMethod: item.paymentMethod
            });

            monthlyMap[monthKey].totalShare += caseShare;
            monthlyMap[monthKey].totalPaid += totalPaid;
            monthlyMap[monthKey].totalRevenue += totalRevenue;
            totalDoctorShare += caseShare;
            totalPaidAll += totalPaid;
            totalRevenueAll += totalRevenue;
          });

          // ترتيب الأشهر من الأقدم للأحدث لخصم المدفوعات السابقة بالتسلسل
          const monthsAsc = Object.values(monthlyMap).sort((a, b) => a.key.localeCompare(b.key));
          let remainingPaid = doctor.totalPaidToDoctor || 0;

          monthsAsc.forEach(m => {
            const originalShare = m.totalShare;
            // نحتفظ بالقيمة الأصلية للمستحق لعرضها إذا لزم الأمر
            m.originalTotalShare = originalShare;
            
            if (remainingPaid >= originalShare) {
              m.totalShare = 0;
              remainingPaid -= originalShare;
            } else if (remainingPaid > 0) {
              m.totalShare -= remainingPaid;
              remainingPaid = 0;
            }
          });

          // ترتيب الأشهر من الأحدث للأقدم للعرض
          const months = monthsAsc.sort((a, b) => b.key.localeCompare(a.key));
          // ترتيب الحالات داخل كل شهر من الأحدث
          months.forEach(m => m.cases.sort((a, b) => new Date(b.date) - new Date(a.date)));

          const totalDoctorShareAfterPayments = Math.max(0, totalDoctorShare - (doctor.totalPaidToDoctor || 0));

          return { months, totalDoctorShare: totalDoctorShareAfterPayments, totalPaidAll, totalRevenueAll };
        };

        // إضافة الخصائص المحسوبة لكل الأطباء لعرضها في البطاقات
        const processedDoctors = filteredDoctorReports.map(doctor => {
          const computed = computeDoctorMonthlyData(doctor);
          return { ...doctor, computed };
        });

        // حساب الأطباء الدائنون (لديهم مستحقات غير مسددة)
        const creditorDoctors = processedDoctors.filter(d => d.computed.totalDoctorShare > 0);

        return (
        <div className="row" ref={doctorReportRef}>
          <div className="col-12 mb-4">
            <div className="card shadow-sm border-0">
              <div className="card-header d-flex flex-wrap justify-content-between align-items-center gap-2" style={{ background: 'linear-gradient(135deg, #6f42c1 0%, #9b59b6 100%)', color: 'white', borderTopLeftRadius: '10px', borderTopRightRadius: '10px' }}>
                <h5 className="mb-0">
                  {doctorReportView === 'main' && <><i className="fas fa-user-md me-2"></i>تقارير الأطباء</>}
                  {doctorReportView === 'profile' && selectedDoctorProfile && <><i className="fas fa-arrow-right me-2" style={{cursor: 'pointer'}} onClick={() => { setDoctorReportView('main'); scrollToDoctorReport(); }}></i>ملف الطبيب: {selectedDoctorProfile.name}</>}
                  {doctorReportView === 'month' && selectedMonthDetails && <><i className="fas fa-arrow-right me-2" style={{cursor: 'pointer'}} onClick={() => { setDoctorReportView('profile'); scrollToDoctorReport(); }}></i>تفاصيل شهر {selectedMonthDetails.label}</>}
                </h5>
                <div className="d-flex gap-2 align-items-center">
                  <select
                    className="form-select form-select-sm"
                    style={{ width: 'auto', minWidth: '220px' }}
                    value={doctorPercentageOn}
                    onChange={(e) => setDoctorPercentageOn(e.target.value)}
                  >
                    <option value="both">النسبة على: العلاج والمواد معاً</option>
                    <option value="services">النسبة على: العلاج فقط</option>
                    <option value="materials">النسبة على: المواد فقط</option>
                  </select>
                  {doctorReportView === 'profile' && selectedDoctorProfile && (
                     <div className="d-flex gap-2 flex-wrap">
                       <button className="btn btn-warning btn-sm" onClick={() => {
                         setCustomPercentageValue('');
                         setShowCustomPercentageModal(true);
                       }}>
                          <i className="fas fa-percentage me-1"></i>تحديد النسبة
                       </button>
                       <button className="btn btn-light btn-sm" onClick={() => printShortDoctorReport(selectedDoctorProfile, 0, settings)}>
                          <i className="fas fa-receipt me-1"></i>طباعة واصل مختصر
                       </button>
                       <button className="btn btn-light btn-sm" onClick={() => printDoctorReport(selectedDoctorProfile, 0, settings)}>
                          <i className="fas fa-file-invoice-dollar me-1"></i>طباعة تقرير مالي مفصل
                       </button>
                     </div>
                  )}
                </div>
              </div>
              <div className="card-body">
                {/* Main View */}
                {doctorReportView === 'main' && (
                  <>
                    <div className="row mb-3 g-2">
                      <div className="col-12 col-sm-6 col-md-4">
                        <label className="form-label fw-bold small">بحث باسم الطبيب</label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="ابحث عن طبيب..."
                          value={doctorSearchTerm}
                          onChange={(e) => setDoctorSearchTerm(e.target.value)}
                        />
                      </div>
                    </div>
                    
                    {processedDoctors.length === 0 ? (
                      <div className="text-center py-4 text-muted">
                        <i className="fas fa-user-md fa-3x mb-3" style={{ opacity: 0.3 }}></i>
                        <p>لا توجد بيانات للأطباء في هذه الفترة</p>
                      </div>
                    ) : (
                      <div className="row g-3">
                        {processedDoctors.map((doctor, index) => {
                          const data = doctor.computed;
                          const totalRevenue = doctor.servicesRevenue + doctor.materialsRevenue;
                          const totalPaid = doctor.paidServices + doctor.paidMaterials + 
                            ((doctor.transferredIn || []).reduce((s, t) => s + (t.paidServices || 0) + (t.paidMaterials || 0), 0));
                          const totalRemaining = Math.max(0, totalRevenue - totalPaid);

                          return (
                            <div key={doctor.id} className="col-12 col-md-6 col-lg-4">
                              <div className="card h-100 shadow-sm" style={{ borderTop: '4px solid #6f42c1', borderRadius: '10px' }}>
                                <div className="card-body">
                                  <div className="d-flex align-items-center mb-3">
                                    <div style={{
                                      background: 'linear-gradient(135deg, #6f42c1, #9b59b6)',
                                      color: 'white',
                                      width: '45px',
                                      height: '45px',
                                      borderRadius: '50%',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      fontSize: '1.2rem',
                                      fontWeight: 'bold',
                                      marginRight: '15px'
                                    }}>
                                      {index + 1}
                                    </div>
                                    <div>
                                      <h6 className="mb-0 fw-bold text-dark">{doctor.name}</h6>
                                      <small className="text-muted">{doctor.specialty || 'طبيب أسنان'}</small>
                                    </div>
                                  </div>
                                  
                                  <div className="row g-2 mb-3">
                                    <div className="col-6">
                                      <div className="p-2 rounded text-center" style={{ background: '#f8f9fa' }}>
                                        <small className="text-muted d-block" style={{fontSize: '0.7rem'}}>إجمالي الإيرادات</small>
                                        <strong className="text-primary" style={{fontSize: '0.9rem'}}>{totalRevenue.toFixed(2)}</strong>
                                      </div>
                                    </div>
                                    <div className="col-6">
                                      <div className="p-2 rounded text-center" style={{ background: '#f8f9fa' }}>
                                        <small className="text-muted d-block" style={{fontSize: '0.7rem'}}>المدفوع من الحالات</small>
                                        <strong className="text-success" style={{fontSize: '0.9rem'}}>{totalPaid.toFixed(2)}</strong>
                                      </div>
                                    </div>
                                    <div className="col-6">
                                      <div className="p-2 rounded text-center" style={{ background: '#f8f9fa' }}>
                                        <small className="text-muted d-block" style={{fontSize: '0.7rem'}}>المتبقي من الحالات</small>
                                        <strong className="text-danger" style={{fontSize: '0.9rem'}}>{totalRemaining.toFixed(2)}</strong>
                                      </div>
                                    </div>
                                    <div className="col-6">
                                      <div className="p-2 rounded text-center" style={{ background: '#f8f9fa' }}>
                                        <small className="text-muted d-block" style={{fontSize: '0.7rem'}}>المستحق للطبيب</small>
                                        <strong style={{ color: '#fd7e14', fontSize: '0.9rem' }}>{data.totalDoctorShare.toFixed(2)}</strong>
                                      </div>
                                    </div>
                                  </div>

                                  <button 
                                    className="btn w-100 btn-outline-primary"
                                    style={{ borderColor: '#6f42c1', color: '#6f42c1' }}
                                    onClick={() => {
                                      setSelectedDoctorProfile(doctor);
                                      setDoctorReportView('profile');
                                      scrollToDoctorReport();
                                    }}
                                  >
                                    <i className="fas fa-folder-open me-2"></i>ملف الطبيب
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* Profile View */}
                {doctorReportView === 'profile' && selectedDoctorProfile && (
                  <>
                    <div className="row mb-3 g-2">
                      <div className="col-12 col-sm-6 col-md-4">
                        <label className="form-label fw-bold small">بحث عن شهر</label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="مثلاً: شهر 2 - 2026..."
                          value={doctorProfileSearchMonth}
                          onChange={(e) => setDoctorProfileSearchMonth(e.target.value)}
                        />
                      </div>
                    </div>
                    
                    {selectedDoctorProfile.computed.months.length === 0 ? (
                      <div className="text-center py-4 text-muted">
                         <i className="fas fa-calendar-times fa-3x mb-3" style={{ opacity: 0.3 }}></i>
                         <p>لا توجد أشهر مسجلة لهذا الطبيب</p>
                      </div>
                    ) : (
                      <div className="list-group">
                        {selectedDoctorProfile.computed.months
                          .filter(m => m.label.toLowerCase().includes(doctorProfileSearchMonth.toLowerCase()))
                          .map(month => (
                          <div key={month.key} className="list-group-item list-group-item-action d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3 p-3 mb-2 shadow-sm" style={{borderRadius: '8px', border: '1px solid #e9ecef'}}>
                            <div className="d-flex align-items-center cursor-pointer flex-grow-1" onClick={() => {
                                setSelectedMonthDetails(month);
                                setDoctorReportView('month');
                                scrollToDoctorReport();
                              }}>
                              <div className="bg-light p-3 rounded-circle me-3 text-center" style={{ width: '60px', height: '60px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                                <i className="fas fa-calendar-alt text-primary mb-1"></i>
                              </div>
                              <div>
                                <h6 className="mb-1 fw-bold">{month.label}</h6>
                                <span className="text-muted small">المستحق للطبيب: <strong style={{ color: '#fd7e14' }}>{month.totalShare.toFixed(2)} {currency}</strong></span>
                              </div>
                            </div>
                            
                            <div className="d-flex align-items-center gap-3">
                              <span className={`badge bg-${month.totalShare > 0 ? 'warning' : 'success'} p-2`}>
                                {month.totalShare > 0 ? 'مستحق غير مسدد' : 'مسدد'}
                              </span>
                              <button 
                                className="btn btn-sm btn-success"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPayDoctorData(prev => ({ ...prev, amount: month.totalShare.toFixed(2), notes: `تسديد مستحقات ${month.label}` }));
                                  setSelectedDoctorForPayments(selectedDoctorProfile);
                                  setShowDoctorPaymentsModal(true);
                                }}
                                disabled={month.totalShare <= 0}
                              >
                                <i className="fas fa-money-check-alt me-1"></i>تسديد هذا الشهر
                              </button>
                              <button 
                                className="btn btn-sm btn-outline-secondary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedMonthDetails(month);
                                  setDoctorReportView('month');
                                  scrollToDoctorReport();
                                }}
                              >
                                <i className="fas fa-eye"></i> التفاصيل
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {/* Month Details View */}
                {doctorReportView === 'month' && selectedMonthDetails && (
                  <>
                    <div className="row mb-3 g-2">
                      <div className="col-12 col-sm-6 col-md-4">
                        <label className="form-label fw-bold small">بحث باسم المريض</label>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="ابحث عن حالة..."
                          value={monthDetailsSearchTerm}
                          onChange={(e) => setMonthDetailsSearchTerm(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="row g-2 mb-4">
                      <div className="col-12 col-md-4">
                        <div className="p-3 rounded text-center shadow-sm" style={{ background: '#e8f4fd', border: '1px solid #b8daff' }}>
                          <div className="text-muted mb-1">إيراد الشهر</div>
                          <h5 className="mb-0 text-primary">{selectedMonthDetails.totalRevenue.toFixed(2)} {currency}</h5>
                        </div>
                      </div>
                      <div className="col-12 col-md-4">
                        <div className="p-3 rounded text-center shadow-sm" style={{ background: '#d4edda', border: '1px solid #c3e6cb' }}>
                          <div className="text-muted mb-1">المدفوع من الحالات</div>
                          <h5 className="mb-0 text-success">{selectedMonthDetails.totalPaid.toFixed(2)} {currency}</h5>
                        </div>
                      </div>
                      <div className="col-12 col-md-4">
                        <div className="p-3 rounded text-center shadow-sm" style={{ background: '#fff3cd', border: '1px solid #ffeeba' }}>
                          <div className="text-muted mb-1">إجمالي المستحق للطبيب</div>
                          <h5 className="mb-0" style={{color: '#fd7e14'}}>{selectedMonthDetails.totalShare.toFixed(2)} {currency}</h5>
                        </div>
                      </div>
                    </div>

                    <div className="table-scroll-container">
                      <div className="table-responsive">
                        <table className="table table-hover table-sm mb-0">
                          <thead className="bg-light">
                            <tr>
                              <th>#</th>
                              <th>المريض</th>
                              <th>التاريخ</th>
                              <th>رقم الفاتورة</th>
                              <th>المدفوع من المريض</th>
                              <th>النسبة</th>
                              <th>المستحق للطبيب</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedMonthDetails.cases
                              .filter(c => c.patientName.toLowerCase().includes(monthDetailsSearchTerm.toLowerCase()) || (c.invoiceNumber && c.invoiceNumber.toLowerCase().includes(monthDetailsSearchTerm.toLowerCase())))
                              .map((cs, csIdx) => (
                              <tr key={csIdx}>
                                <td>{csIdx + 1}</td>
                                <td>
                                  <strong>{cs.patientName}</strong>
                                  {cs.itemType === 'transferIn' && (
                                    <span className="badge bg-info ms-1" style={{ fontSize: '0.65rem' }}>وارد</span>
                                  )}
                                </td>
                                <td>{new Date(cs.date).toLocaleDateString('ar-LY')}</td>
                                <td>{cs.invoiceNumber ? `#${cs.invoiceNumber}` : '-'}</td>
                                <td className="text-success fw-bold">{cs.totalPaid.toFixed(2)} {currency}</td>
                                <td><span className="badge bg-purple">{cs.percentage}%</span></td>
                                <td style={{ color: '#fd7e14' }} className="fw-bold">{cs.caseShare.toFixed(2)} {currency}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {reportType === 'expenses' && (
        <div className="row">
          <div className="col-12 mb-4">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center" style={{ background: 'linear-gradient(135deg, #dc3545 0%, #c82333 100%)', color: 'white' }}>
                <h5 className="mb-0"><i className="fas fa-money-bill-wave me-2"></i>تقرير المصروفات</h5>
                <button className="btn btn-light btn-sm" onClick={handlePrintExpenses}>
                  <i className="fas fa-print me-1"></i>طباعة
                </button>
              </div>
              <div className="card-body">
                <div className="table-responsive">
                  <table className="table table-hover">
                    <thead>
                      <tr>
                        <th>التاريخ</th>
                        <th>الوصف</th>
                        <th>الفئة</th>
                        <th>المبلغ</th>
                        <th>طريقة الدفع</th>
                        <th>الموظف</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses
                        .filter(exp => {
                          const expDate = new Date(exp.date);
                          return expDate >= (dateFrom ? new Date(dateFrom) : new Date('1900-01-01')) && expDate <= (dateTo ? new Date(dateTo) : new Date('2100-01-01'));
                        })
                        .map(exp => (
                          <tr key={exp.id}>
                            <td>{new Date(exp.date).toLocaleDateString('ar-LY')}</td>
                            <td>{exp.description || '-'}</td>
                            <td><span className="badge bg-secondary">{exp.category || 'أخرى'}</span></td>
                            <td className="fw-bold text-danger">{exp.amount.toFixed(2)} {currency}</td>
                            <td>{exp.paymentMethod === 'cash' ? 'نقدي' : exp.paymentMethod === 'card' ? 'بطاقة' : exp.paymentMethod === 'transfer' ? 'حوالة' : exp.paymentMethod === 'check' ? 'شيك' : '-'}</td>
                            <td>{exp.workerName || '-'}</td>
                          </tr>
                        ))}
                      {expenses.length === 0 && (
                        <tr><td colSpan="6" className="text-center py-4">لا توجد مصروفات</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportType === 'bankAccounts' && (
        <div className="row">
          <div className="col-12 mb-4">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center" style={{ background: 'linear-gradient(135deg, #28a745 0%, #218838 100%)', color: 'white' }}>
                <h5 className="mb-0"><i className="fas fa-university me-2"></i>تقرير الحسابات البنكية</h5>
                <button className="btn btn-light btn-sm" onClick={handlePrintBankAccounts}>
                  <i className="fas fa-print me-1"></i>طباعة
                </button>
              </div>
              <div className="card-body">
                {bankAccounts.length === 0 ? (
                  <div className="text-center py-4 text-muted">
                    <i className="fas fa-university fa-3x mb-3" style={{ opacity: 0.3 }}></i>
                    <p>لا توجد حسابات بنكية</p>
                  </div>
                ) : (
                  <div className="row g-3">
                    {bankAccounts.map(acc => (
                      <div key={acc.id} className="col-12 col-md-6 col-lg-4">
                        <div className="card h-100" style={{ borderTop: `4px solid ${(acc.calculatedBalance || 0) >= 0 ? '#28a745' : '#dc3545'}` }}>
                          <div className="card-header py-2" style={{ background: 'linear-gradient(135deg, #f0fff4 0%, #e6f7ec 100%)' }}>
                            <div className="d-flex justify-content-between align-items-center">
                              <strong style={{ color: '#28a745' }}>
                                <i className="fas fa-university me-1"></i>
                                {acc.bankName}
                              </strong>
                              <span className={`badge bg-${acc.isActive ? 'success' : 'danger'}`}>
                                {acc.isActive ? 'نشط' : 'غير نشط'}
                              </span>
                            </div>
                          </div>
                          <div className="card-body p-2">
                            {/* الرصيد */}
                            <div style={{
                              background: (acc.calculatedBalance || 0) >= 0
                                ? 'linear-gradient(135deg, #28a745, #20c997)'
                                : 'linear-gradient(135deg, #dc3545, #e74c3c)',
                              color: 'white',
                              borderRadius: '8px',
                              padding: '0.75rem',
                              textAlign: 'center',
                              marginBottom: '0.5rem'
                            }}>
                              <div className="small" style={{ opacity: 0.9 }}>الرصيد</div>
                              <div style={{ fontSize: '1.3rem', fontWeight: 'bold' }}>
                                {(acc.calculatedBalance || 0).toFixed(2)} {currency}
                              </div>
                            </div>
                            {/* التفاصيل */}
                            <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '0.5rem', fontSize: '0.85rem' }}>
                              <div className="d-flex justify-content-between mb-1">
                                <span className="text-muted">رقم الحساب:</span>
                                <strong>{acc.accountNumber}</strong>
                              </div>
                              <div className="d-flex justify-content-between mb-1">
                                <span className="text-muted">النوع:</span>
                                <span>{acc.accountType === 'current' ? 'جاري' : acc.accountType === 'savings' ? 'توفير' : acc.accountType}</span>
                              </div>
                              {acc.description && (
                                <div className="d-flex justify-content-between">
                                  <span className="text-muted">الوصف:</span>
                                  <span>{acc.description}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {reportType === 'suppliers' && (
        <div className="row">
          <div className="col-12 mb-4">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center" style={{ background: 'linear-gradient(135deg, #ffc107 0%, #e0a800 100%)', color: 'white' }}>
                <h5 className="mb-0"><i className="fas fa-truck me-2"></i>تقرير الموردين</h5>
                <button className="btn btn-light btn-sm" onClick={handlePrintSuppliers}>
                  <i className="fas fa-print me-1"></i>طباعة
                </button>
              </div>
              <div className="card-body">
                <div className="table-responsive">
                  <table className="table table-hover">
                    <thead>
                      <tr>
                        <th>اسم المورد</th>
                        <th>الشركة</th>
                        <th>الهاتف</th>
                        <th>الرصيد</th>
                        <th>إجمالي المشتريات</th>
                        <th>الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {suppliers.map(sup => (
                        <tr key={sup.id}>
                          <td><strong>{sup.name}</strong></td>
                          <td>{sup.companyName || '-'}</td>
                          <td>{sup.phone1 || sup.phone2 || '-'}</td>
                          <td className={`fw-bold ${sup.balance > 0 ? 'text-danger' : sup.balance < 0 ? 'text-success' : ''}`}>{sup.balance?.toFixed(2) || '0.00'} {currency}</td>
                          <td>{sup.totalPurchases?.toFixed(2) || '0.00'} {currency}</td>
                          <td><span className={`badge bg-${sup.isActive ? 'success' : 'secondary'}`}>{sup.isActive ? 'نشط' : 'غير نشط'}</span></td>
                        </tr>
                      ))}
                      {suppliers.length === 0 && (
                        <tr><td colSpan="6" className="text-center py-4">لا توجد موردين</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportType === 'assets' && (
        <div className="row">
          <div className="col-12 mb-4">
            <div className="card">
              <div className="card-header d-flex justify-content-between align-items-center" style={{ background: 'linear-gradient(135deg, #17a2b8 0%, #138496 100%)', color: 'white' }}>
                <h5 className="mb-0"><i className="fas fa-building me-2"></i>تقرير الأصول</h5>
                <button className="btn btn-light btn-sm" onClick={handlePrintAssets}>
                  <i className="fas fa-print me-1"></i>طباعة
                </button>
              </div>
              <div className="card-body">
                <div className="table-responsive">
                  <table className="table table-hover">
                    <thead>
                      <tr>
                        <th>اسم الأصل</th>
                        <th>الكود</th>
                        <th>النوع</th>
                        <th>سعر الشراء</th>
                        <th>تاريخ الشراء</th>
                        <th>الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets.map(asset => (
                        <tr key={asset.id}>
                          <td><strong>{asset.name}</strong></td>
                          <td>{asset.code || '-'}</td>
                          <td>{asset.type || '-'}</td>
                          <td>{asset.purchasePrice?.toFixed(2) || '0.00'} {currency}</td>
                          <td>{asset.purchaseDate ? new Date(asset.purchaseDate).toLocaleDateString('ar-LY') : '-'}</td>
                          <td>
                            <span className={`badge bg-${asset.status === 'active' ? 'success' : asset.status === 'maintenance' ? 'warning' : asset.status === 'sold' ? 'info' : 'secondary'}`}>
                              {asset.status === 'active' ? 'نشط' : asset.status === 'inactive' ? 'غير نشط' : asset.status === 'maintenance' ? 'تحت الصيانة' : asset.status === 'sold' ? 'مباع' : asset.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {assets.length === 0 && (
                        <tr><td colSpan="6" className="text-center py-4">لا توجد أصول</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة عرض الفواتير المنبثقة */}
      {showInvoiceModal && (
        <div className="invoice-modal-overlay" onClick={handleOverlayClick}>
          <div
            className="invoice-modal-container"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <div className="invoice-modal-header">
              <h2 id="modal-title" className="invoice-modal-title">
                <i className="fas fa-file-invoice"></i>
                {modalTitle}
              </h2>
              <button
                className="invoice-modal-close-btn"
                onClick={() => setShowInvoiceModal(false)}
                aria-label="إغلاق"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="invoice-modal-body">
              {modalInvoices.length === 0 ? (
                <div className="invoice-modal-empty">
                  <i className="fas fa-inbox"></i>
                  <p>لا توجد بيانات</p>
                </div>
              ) : (
                <>
                  {modalType === 'materials' && (
                    <table className="invoice-modal-table">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>رقم الفاتورة</th>
                          <th>المريض</th>
                          <th>المادة</th>
                          <th>الكمية</th>
                          <th>السعر</th>
                          <th>الإجمالي</th>
                          <th>الربح</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modalInvoices.map((item, idx) => {
                          const profit = getInvoiceProfit({ items: [item] }, products);
                          return (
                            <tr key={idx}>
                              <td>{new Date(item.date).toLocaleDateString('ar-LY')}</td>
                              <td>{item.invoiceNumber}</td>
                              <td>{item.patientName}</td>
                              <td>{item.name}</td>
                              <td>{item.quantity}</td>
                              <td>{item.price.toFixed(2)} {currency}</td>
                              <td>{(item.price * item.quantity).toFixed(2)} {currency}</td>
                              <td className="text-success">{profit.toFixed(2)} {currency}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan="6"></td>
                          <td><strong>الإجمالي: {modalInvoices.reduce((sum, it) => sum + (it.price * it.quantity), 0).toFixed(2)} {currency}</strong></td>
                          <td><strong>الربح: {modalInvoices.reduce((sum, it) => sum + getInvoiceProfit({ items: [it] }, products), 0).toFixed(2)} {currency}</strong></td>
                        </tr>
                      </tfoot>
                    </table>
                  )}

                  {modalType === 'treatments' && (
                    <table className="invoice-modal-table">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>رقم الفاتورة</th>
                          <th>المريض</th>
                          <th>العلاج</th>
                          <th>الكمية</th>
                          <th>السعر</th>
                          <th>الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modalInvoices.map((item, idx) => (
                          <tr key={idx}>
                            <td>{new Date(item.date).toLocaleDateString('ar-LY')}</td>
                            <td>{item.invoiceNumber}</td>
                            <td>{item.patientName}</td>
                            <td>{item.name}</td>
                            <td>{item.quantity}</td>
                            <td>{item.price.toFixed(2)} {currency}</td>
                            <td>{(item.price * item.quantity).toFixed(2)} {currency}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan="6"></td>
                          <td><strong>الإجمالي: {modalInvoices.reduce((sum, it) => sum + (it.price * it.quantity), 0).toFixed(2)} {currency}</strong></td>
                        </tr>
                      </tfoot>
                    </table>
                  )}

                  {modalType === 'invoices' && (
                    <table className="invoice-modal-table">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>رقم الفاتورة</th>
                          <th>المريض</th>
                          <th>الإجمالي</th>
                          <th>الربح</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modalInvoices.map((inv, idx) => (
                          <tr key={idx}>
                            <td>{new Date(inv.date).toLocaleDateString('ar-LY')}</td>
                            <td>{inv.invoiceNumber}</td>
                            <td>{inv.customerName}</td>
                            <td>{getInvoiceRevenue(inv).toFixed(2)} {currency}</td>
                            <td className="text-success">{getInvoiceProfit(inv, products).toFixed(2)} {currency}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan="3"></td>
                          <td><strong>الإجمالي: {modalInvoices.reduce((sum, inv) => sum + getInvoiceRevenue(inv), 0).toFixed(2)} {currency}</strong></td>
                          <td><strong>الربح: {modalInvoices.reduce((sum, inv) => sum + getInvoiceProfit(inv, products), 0).toFixed(2)} {currency}</strong></td>
                        </tr>
                      </tfoot>
                    </table>
                  )}

                  {modalType === 'revenue' && (
                    <table className="invoice-modal-table">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>رقم الفاتورة</th>
                          <th>المريض</th>
                          <th>الإجمالي</th>
                          <th>الربح</th>
                        </tr>
                      </thead>
                      <tbody>
                        {modalInvoices.map((inv, idx) => (
                          <tr key={idx}>
                            <td>{new Date(inv.date).toLocaleDateString('ar-LY')}</td>
                            <td>{inv.invoiceNumber}</td>
                            <td>{inv.customerName}</td>
                            <td>{getInvoiceRevenue(inv).toFixed(2)} {currency}</td>
                            <td className="text-success">{getInvoiceProfit(inv, products).toFixed(2)} {currency}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan="3"></td>
                          <td><strong>الإجمالي: {modalInvoices.reduce((sum, inv) => sum + getInvoiceRevenue(inv), 0).toFixed(2)} {currency}</strong></td>
                          <td><strong>الربح: {modalInvoices.reduce((sum, inv) => sum + getInvoiceProfit(inv, products), 0).toFixed(2)} {currency}</strong></td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </>
              )}
            </div>

            <div className="invoice-modal-footer">
              <div className="invoice-modal-stats">
                <div className="invoice-stat-item">
                  <span className="invoice-stat-label">عدد السجلات</span>
                  <span className="invoice-stat-value">{modalInvoices.length}</span>
                </div>
                <div className="invoice-stat-item">
                  <span className="invoice-stat-label">الإجمالي</span>
                  <span className="invoice-stat-value">
                    {modalType === 'materials' || modalType === 'treatments'
                      ? modalInvoices.reduce((sum, it) => sum + (it.price * it.quantity), 0).toFixed(2)
                      : modalInvoices.reduce((sum, inv) => sum + getInvoiceRevenue(inv), 0).toFixed(2)
                    } {currency}
                  </span>
                </div>
              </div>
              <button
                className="invoice-modal-print-btn"
                onClick={() => {
                  const printWindow = window.open('', '_blank');
                  printWindow.document.write(`
                    <html><body>${document.querySelector('.invoice-modal-table').outerHTML}</body></html>
                  `);
                  printWindow.print();
                }}
              >
                <i className="fas fa-print" style={{ marginLeft: '8px' }}></i>
                طباعة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة دفعات الطبيب ومستحقاته */}
      {showDoctorPaymentsModal && selectedDoctorForPayments && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} onClick={(e) => {
          if (e.target === e.currentTarget) setShowDoctorPaymentsModal(false);
        }}>
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header" style={{ background: 'linear-gradient(135deg, #6f42c1 0%, #9b59b6 100%)', color: 'white' }}>
                <h5 className="modal-title">
                  <i className="fas fa-money-check-alt me-2"></i>
                  دفعات ومستحقات الطبيب: {selectedDoctorForPayments.name}
                </h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowDoctorPaymentsModal(false)}></button>
              </div>
              <div className="modal-body">
                {(() => {
                  const monthlyData = {};
                  const addShare = (dateStr, amount) => {
                    if (!amount) return;
                    const date = new Date(dateStr);
                    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                    if (!monthlyData[key]) monthlyData[key] = { month: key, dueAmount: 0, paidAmount: 0 };
                    monthlyData[key].dueAmount += amount;
                  };

                  selectedDoctorForPayments.invoices?.forEach(inv => {
                    const casePercent = inv.doctorCasePercentage || 0;
                    let docShare = 0;
                    docShare += (inv.paidServices || 0) * (casePercent / 100);
                    docShare += (inv.paidMaterials || 0) * (casePercent / 100);
                    addShare(inv.date, docShare);
                  });

                  selectedDoctorForPayments.transferredIn?.forEach(inv => {
                    const casePercent = inv.doctorCasePercentage || 0;
                    let docShare = 0;
                    docShare += (inv.paidServices || 0) * (casePercent / 100);
                    docShare += (inv.paidMaterials || 0) * (casePercent / 100);
                    addShare(inv.date, docShare);
                  });

                  expenses.forEach(exp => {
                    if (exp.category === 'salary' && (exp.supplierId === selectedDoctorForPayments.id || exp.supplierName === selectedDoctorForPayments.name || exp.description?.includes(selectedDoctorForPayments.name))) {
                      const key = (exp.year && exp.month) 
                        ? `${exp.year}-${String(exp.month).padStart(2, '0')}` 
                        : `${new Date(exp.date).getFullYear()}-${String(new Date(exp.date).getMonth() + 1).padStart(2, '0')}`;
                      
                      if (!monthlyData[key]) monthlyData[key] = { month: key, dueAmount: 0, paidAmount: 0 };
                      monthlyData[key].paidAmount += Math.abs(exp.amount || 0);
                    }
                  });

                  const stats = Object.values(monthlyData).sort((a, b) => b.month.localeCompare(a.month));
                  const totalDue = stats.reduce((sum, s) => sum + s.dueAmount, 0);
                  const totalPaidDoc = stats.reduce((sum, s) => sum + s.paidAmount, 0);
                  const totalRemaining = totalDue - totalPaidDoc;

                  return (
                    <>
                      {/* ملخص سريع */}
                      <div className="row g-3 mb-3">
                        <div className="col-4">
                          <div className="card text-center" style={{ borderTop: '3px solid #4a90e2' }}>
                            <div className="card-body p-2">
                              <div className="small text-muted">إجمالي المستحق</div>
                              <div className="fw-bold text-primary">{totalDue.toFixed(2)} {currency}</div>
                            </div>
                          </div>
                        </div>
                        <div className="col-4">
                          <div className="card text-center" style={{ borderTop: '3px solid #28a745' }}>
                            <div className="card-body p-2">
                              <div className="small text-muted">إجمالي المدفوع</div>
                              <div className="fw-bold text-success">{totalPaidDoc.toFixed(2)} {currency}</div>
                            </div>
                          </div>
                        </div>
                        <div className="col-4">
                          <div className="card text-center" style={{ borderTop: '3px solid #dc3545' }}>
                            <div className="card-body p-2">
                              <div className="small text-muted">المتبقي</div>
                              <div className={`fw-bold ${totalRemaining > 0 ? 'text-danger' : 'text-muted'}`}>{totalRemaining.toFixed(2)} {currency}</div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* جدول الدفعات */}
                      <div 
                        className={`table-responsive ${doctorPaymentsTableScroll.className}`}
                        ref={doctorPaymentsTableScroll.ref}
                        onMouseDown={doctorPaymentsTableScroll.onMouseDown}
                        onMouseLeave={doctorPaymentsTableScroll.onMouseLeave}
                        onMouseUp={doctorPaymentsTableScroll.onMouseUp}
                        onMouseMove={doctorPaymentsTableScroll.onMouseMove}
                        style={{ ...doctorPaymentsTableScroll.style, maxHeight: '350px', overflowY: 'auto' }}
                      >
                        <table className="table table-hover table-bordered mb-0">
                          <thead style={{ position: 'sticky', top: 0, zIndex: 1, backgroundColor: '#f8f9fa' }}>
                            <tr>
                              <th>الشهر (فترة الخدمة)</th>
                              <th>المستحق (حصة الطبيب)</th>
                              <th>المدفوع (من المصروفات)</th>
                              <th>الرصيد المتبقي</th>
                            </tr>
                          </thead>
                          <tbody>
                            {stats.length > 0 ? stats.map((stat, idx) => {
                              const remaining = stat.dueAmount - stat.paidAmount;
                              return (
                                <tr key={idx}>
                                  <td className="fw-bold" style={{ direction: 'ltr', textAlign: 'right' }}>{stat.month}</td>
                                  <td className="text-primary">{stat.dueAmount.toFixed(2)} {currency}</td>
                                  <td className="text-success">{stat.paidAmount.toFixed(2)} {currency}</td>
                                  <td className={remaining > 0 ? "text-danger fw-bold" : remaining < 0 ? "text-warning fw-bold" : "text-muted"}>
                                    {remaining.toFixed(2)} {currency}
                                  </td>
                                </tr>
                              );
                            }) : (
                              <tr><td colSpan="4" className="text-center text-muted py-3">لا توجد سجلات مالية لهذا الطبيب.</td></tr>
                            )}
                          </tbody>
                          {stats.length > 0 && (
                            <tfoot style={{ backgroundColor: '#e9ecef', fontWeight: 'bold' }}>
                              <tr>
                                <td>الإجمالي الكلي</td>
                                <td className="text-primary">{totalDue.toFixed(2)} {currency}</td>
                                <td className="text-success">{totalPaidDoc.toFixed(2)} {currency}</td>
                                <td className={totalRemaining > 0 ? "text-danger" : ""}>
                                  {totalRemaining.toFixed(2)} {currency}
                                </td>
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
              <div className="modal-footer">
                <button className="btn btn-sm btn-outline-secondary" onClick={() => {
                  const printContent = document.querySelector('.modal-body');
                  const printWindow = window.open('', '_blank');
                  printWindow.document.write(`
                    <html dir="rtl"><head><title>دفعات ${selectedDoctorForPayments.name}</title>
                    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.rtl.min.css" rel="stylesheet">
                    <style>body{padding:20px;font-family:sans-serif} @media print{.no-print{display:none}}</style>
                    </head><body>
                    <h4 class="text-center mb-3">دفعات ومستحقات الطبيب: ${selectedDoctorForPayments.name}</h4>
                    ${printContent?.innerHTML || ''}
                    </body></html>
                  `);
                  printWindow.document.close();
                  setTimeout(() => printWindow.print(), 500);
                }}>
                  <i className="fas fa-print me-1"></i>طباعة الكشف
                </button>
                <button className="btn btn-sm btn-success" onClick={() => setShowPayDoctorForm(true)}>
                  <i className="fas fa-hand-holding-usd me-1"></i>تسديد مستحقات
                </button>
                <button className="btn btn-sm btn-secondary" onClick={() => setShowDoctorPaymentsModal(false)}>
                  <i className="fas fa-times me-1"></i>إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة نموذج الدفع للطبيب */}
      {showPayDoctorForm && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header bg-success text-white">
                <h5 className="modal-title">تسديد مستحقات - {selectedDoctorForPayments?.name}</h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowPayDoctorForm(false)}></button>
              </div>
              <form onSubmit={handlePayDoctorSubmit}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label fw-bold">المبلغ المدفوع</label>
                    <div className="input-group">
                      <input 
                        type="number" 
                        className="form-control" 
                        required 
                        min="0.1" 
                        step="0.01"
                        value={payDoctorData.amount} 
                        onChange={(e) => setPayDoctorData({...payDoctorData, amount: e.target.value})}
                      />
                      <span className="input-group-text">{currency}</span>
                    </div>
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-bold">تاريخ الدفع</label>
                    <input 
                      type="date" 
                      className="form-control" 
                      required 
                      value={payDoctorData.date} 
                      onChange={(e) => setPayDoctorData({...payDoctorData, date: e.target.value})}
                    />
                  </div>
                  <div className="mb-3">
                    <label className="form-label fw-bold">طريقة الدفع</label>
                    <select 
                      className="form-select" 
                      value={payDoctorData.paymentMethod}
                      onChange={(e) => setPayDoctorData({...payDoctorData, paymentMethod: e.target.value})}
                    >
                      <option value="cash">نقدي (خزينة)</option>
                      <option value="transfer">تحويل بنكي</option>
                      <option value="check">شيك</option>
                    </select>
                  </div>
                  {payDoctorData.paymentMethod !== 'cash' && (
                    <div className="mb-3">
                      <label className="form-label fw-bold">الحساب البنكي المسحوب منه (الصادر)</label>
                      <select 
                        className="form-select" 
                        required 
                        value={payDoctorData.bankAccountId}
                        onChange={(e) => setPayDoctorData({...payDoctorData, bankAccountId: e.target.value})}
                      >
                        <option value="">-- اختر الحساب البنكي --</option>
                        {bankAccounts?.filter(b => b.isActive !== false).map(acc => (
                          <option key={acc.id} value={acc.id}>{acc.bankName} - {acc.accountNumber}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="mb-3">
                    <label className="form-label fw-bold">ملاحظات (اختياري)</label>
                    <textarea 
                      className="form-control" 
                      rows="2"
                      value={payDoctorData.notes}
                      onChange={(e) => setPayDoctorData({...payDoctorData, notes: e.target.value})}
                    ></textarea>
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="submit" className="btn btn-success">
                    <i className="fas fa-check me-1"></i>تأكيد الدفع
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowPayDoctorForm(false)}>
                    إلغاء
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* خيارات الطباعة بعد الدفع */}
      {printOptionsDoctor && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content text-center p-4">
              <h4 className="mb-4 text-success"><i className="fas fa-check-circle me-2"></i>تم تأكيد الدفع بنجاح</h4>
              <p className="mb-4">يرجى اختيار نوع الفاتورة المراد طباعتها:</p>
              <div className="d-flex flex-column gap-3">
                <button className="btn btn-primary btn-lg" onClick={() => printShortDoctorReport(printOptionsDoctor, 0, settings)}>
                  <i className="fas fa-receipt me-2"></i>طباعة واصل مختصر
                </button>
                <button className="btn btn-outline-primary btn-lg" onClick={() => printDoctorReport(printOptionsDoctor, 0, settings)}>
                  <i className="fas fa-file-invoice-dollar me-2"></i>طباعة تقرير مالي مفصل
                </button>
                <button className="btn btn-light" onClick={() => setPrintOptionsDoctor(null)}>
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* مودال تحديد النسبة المخصصة */}
      {showCustomPercentageModal && selectedDoctorProfile && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} onClick={(e) => {
          if (e.target === e.currentTarget) setShowCustomPercentageModal(false);
        }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header" style={{ background: 'linear-gradient(135deg, #e67e22 0%, #f39c12 100%)', color: 'white' }}>
                <h5 className="modal-title">
                  <i className="fas fa-percentage me-2"></i>
                  تحديد نسبة مخصصة - {selectedDoctorProfile.name}
                </h5>
                <button type="button" className="btn-close btn-close-white" onClick={() => setShowCustomPercentageModal(false)}></button>
              </div>
              <div className="modal-body">
                {(() => {
                  const casesWithoutPercentage = (selectedDoctorProfile.invoices || []).filter(
                    inv => (!inv.doctorCasePercentage || inv.doctorCasePercentage === 0) && inv.id
                  ).length;
                  const casesWithPercentage = (selectedDoctorProfile.invoices || []).filter(
                    inv => inv.doctorCasePercentage && inv.doctorCasePercentage > 0
                  ).length;

                  return (
                    <>
                      <div className="alert alert-info mb-3">
                        <i className="fas fa-info-circle me-2"></i>
                        سيتم تطبيق النسبة على الحالات التي <strong>لم تُحدد نسبتها</strong> من صفحة المبيعات فقط.
                        الحالات التي تم تحديد نسبتها مسبقاً لن تتغير.
                      </div>

                      <div className="row g-2 mb-3">
                        <div className="col-6">
                          <div className="p-3 rounded text-center" style={{ background: '#fff3cd', border: '1px solid #ffeeba' }}>
                            <div className="text-muted small mb-1">حالات بدون نسبة</div>
                            <h5 className="mb-0 text-warning fw-bold">{casesWithoutPercentage}</h5>
                            <small className="text-muted">سيتم تحديثها</small>
                          </div>
                        </div>
                        <div className="col-6">
                          <div className="p-3 rounded text-center" style={{ background: '#d4edda', border: '1px solid #c3e6cb' }}>
                            <div className="text-muted small mb-1">حالات بنسبة محددة</div>
                            <h5 className="mb-0 text-success fw-bold">{casesWithPercentage}</h5>
                            <small className="text-muted">لن تتغير</small>
                          </div>
                        </div>
                      </div>

                      <div className="mb-3">
                        <label className="form-label fw-bold">النسبة المطلوبة (%)</label>
                        <div className="input-group">
                          <input
                            type="number"
                            className="form-control form-control-lg text-center"
                            placeholder="مثال: 30"
                            min="0"
                            max="100"
                            value={customPercentageValue}
                            onChange={(e) => setCustomPercentageValue(e.target.value)}
                            autoFocus
                          />
                          <span className="input-group-text fw-bold">%</span>
                        </div>
                      </div>

                      {casesWithoutPercentage === 0 && (
                        <div className="alert alert-warning mb-0">
                          <i className="fas fa-exclamation-triangle me-2"></i>
                          جميع الحالات لديها نسبة محددة مسبقاً من المبيعات. لا يمكن تعديلها من هنا.
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
              <div className="modal-footer">
                <button className="btn btn-secondary" onClick={() => setShowCustomPercentageModal(false)}>
                  <i className="fas fa-times me-1"></i>إلغاء
                </button>
                <button 
                  className="btn btn-warning"
                  onClick={handleApplyCustomPercentage}
                  disabled={(selectedDoctorProfile.invoices || []).filter(
                    inv => (!inv.doctorCasePercentage || inv.doctorCasePercentage === 0) && inv.id
                  ).length === 0}
                >
                  <i className="fas fa-check me-1"></i>تطبيق النسبة
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;