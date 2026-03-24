// components/Dashboard.js
import React, { useState, useEffect, useCallback, useRef } from "react";
import { getCustomers, getInvoices, getSettings, getProducts, loadClinicDataFromFirebase } from "../utils/storage";
import { useBranch } from "../context/BranchContext";
import { getInvoiceRevenue, getInvoiceRemainingAmount } from "../utils/invoiceTotals";
import "../styles/dashboard.css";
import "../styles/invoice-modal.css";

// دوال مساعدة للتواريخ بليبيا
const formatLibyaDate = (date) => {
  const d = new Date(date);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Tripoli',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(d);
  const day = parts.find(p => p.type === 'day').value;
  const month = parts.find(p => p.type === 'month').value;
  const year = parts.find(p => p.type === 'year').value;
  return `${day}-${month}-${year}`;
};

const getLibyaDateForDisplay = () => {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Tripoli',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const day = parts.find(p => p.type === 'day').value;
  const month = parts.find(p => p.type === 'month').value;
  const year = parts.find(p => p.type === 'year').value;
  return `${day}-${month}-${year}`;
};

const getMillisecondsUntilLibyaMidnight = () => {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Tripoli',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const year = parseInt(parts.find(p => p.type === 'year').value);
  const month = parseInt(parts.find(p => p.type === 'month').value) - 1;
  const day = parseInt(parts.find(p => p.type === 'day').value);
  const libyaMidnight = new Date(Date.UTC(year, month, day + 1, -2, 0, 0, 0));
  const timeUntilMidnight = libyaMidnight.getTime() - now.getTime();
  return timeUntilMidnight > 0 ? timeUntilMidnight : 86400000;
};

// دوال مساعدة لطرق الدفع
const getPaymentMethodText = (method) => {
  switch (method) {
    case 'cash': return 'نقدي';
    case 'card': return 'بطاقة';
    case 'transfer': return 'حوالة';
    case 'check': return 'شيك';
    case 'insurance': return 'تأمين';
    default: return 'نقدي';
  }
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

const Dashboard = ({ user }) => {
  const { activeBranch } = useBranch();
  const isEmployee = user?.role === 'employee';

  // حالات البيانات
  const [stats, setStats] = useState({
    todayRevenue: 0,               // إجمالي قيمة الفواتير العلاجية (total)
    totalAppointments: 0,
    totalPatients: 0,
    newPatientsToday: 0,
    pendingAppointments: 0,
    completedTreatments: 0,
    cashRevenue: 0,
    cardRevenue: 0,
    insuranceRevenue: 0,
    transferRevenue: 0,
    checkRevenue: 0,
    totalDebts: 0,                  // الديون المتبقية (لكل الفواتير)
    upcomingAppointments: 0,
    lowStockItems: 0,
    paidServicesToday: 0,
    paidMaterialsToday: 0,
    totalProfitToday: 0,
  });

  const [topTreatments, setTopTreatments] = useState([]);
  const [topDoctors, setTopDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [chartData, setChartData] = useState([]);

  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [treatments, setTreatments] = useState([]);
  const [todayInvoices, setTodayInvoices] = useState([]);
  const [todayNonDebtInvoices, setTodayNonDebtInvoices] = useState([]); // فواتير اليوم بدون تسديد الدين
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [modalData, setModalData] = useState([]);
  const [modalTitle, setModalTitle] = useState('');

  // حالات البحث والفلترة للمرضى والمواعيد داخل المودال
  const [patientSearch, setPatientSearch] = useState('');
  const [appointmentStatusFilter, setAppointmentStatusFilter] = useState('all'); // all, scheduled, completed
  const [syncing, setSyncing] = useState(false);

  // =================== تعريف الدوال أولاً ===================
  const getChartData = useCallback(async () => {
    const invoices = await getInvoices(activeBranch?.id);
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() - i);
      const dateStr = formatLibyaDate(targetDate);
      const dayRevenue = invoices
        .filter((invoice) => !invoice.isDebtPayment && formatLibyaDate(invoice.date) === dateStr) // استبعاد تسديد الدين
        .reduce((sum, invoice) => sum + (invoice.total || 0), 0); // القيمة الإجمالية للفاتورة
      last7Days.push({ date: dateStr, revenue: dayRevenue });
    }
    return last7Days;
  }, [activeBranch]);

  const loadChartData = useCallback(async () => {
    try {
      const data = await getChartData();
      setChartData(data);
    } catch (error) {
      console.error("Error loading chart data:", error);
      setChartData([]);
    }
  }, [getChartData]);

  const loadDashboardData = useCallback(async () => {
    try {
      const customersData = await getCustomers(activeBranch?.id);
      const invoicesData = await getInvoices(activeBranch?.id);
      const productsData = await getProducts(activeBranch?.id);

      // معالجة المرضى
      const patientsData = customersData.map(customer => ({
        ...customer,
        registrationDate: customer.createdAt || customer.date || new Date().toISOString(),
        name: customer.name || customer.patientName || 'مريض',
        phone: customer.phone || customer.mobile || '',
        medicalHistory: customer.notes || '',
        allergies: customer.allergies || '',
        lastVisit: customer.lastPurchaseDate || ''
      }));
      setPatients(patientsData);

      // معالجة المواعيد: نأخذ الفواتير التي تحتوي على appointmentDate أو status = scheduled/in-progress/pending
      const appointmentsData = invoicesData
        .filter(inv => inv.appointmentDate || inv.status === 'scheduled' || inv.status === 'in-progress' || inv.status === 'pending')
        .map(inv => ({
          id: inv.id,
          date: inv.appointmentDate || inv.date,
          time: inv.appointmentTime || '09:00',
          patientName: inv.customerName || inv.patientName || 'مريض',
          doctorName: inv.doctorName || 'طبيب',
          status: inv.status || 'scheduled',
          notes: inv.medicalInstructions || '',
          invoiceNumber: inv.invoiceNumber
        }))
        .sort((a, b) => new Date(b.date) - new Date(a.date)); // من الأحدث للأقدم
      setAppointments(appointmentsData);

      setInvoices(invoicesData);
      setTreatments(productsData);

      // فواتير اليوم
      const today = formatLibyaDate(new Date());
      const todayInvoicesData = invoicesData.filter(inv => formatLibyaDate(inv.date) === today);
      setTodayInvoices(todayInvoicesData);

      // استبعاد فواتير تسديد الدين من حسابات الإيرادات اليومية
      const todayNonDebtInvoicesData = todayInvoicesData.filter(inv => !inv.isDebtPayment);
      setTodayNonDebtInvoices(todayNonDebtInvoicesData);

      // إيرادات اليوم (القيمة الإجمالية للفواتير العلاجية)
      const todayRevenue = todayNonDebtInvoicesData.reduce((sum, inv) => sum + (inv.total || 0), 0);

      // إجمالي المدفوعات اليوم (خدمات + مواد) للفواتير العلاجية
      const totalPaidToday = todayNonDebtInvoicesData.reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);

      // مرضى جدد اليوم
      const newPatientsToday = patientsData.filter(p => formatLibyaDate(p.registrationDate) === today).length;

      // إجمالي المرضى
      const totalPatients = patientsData.length;

      // إجمالي المواعيد (كل المواعيد)
      const totalAppointments = appointmentsData.length;

      // المواعيد المعلقة (pending/scheduled/in-progress)
      const pendingAppointments = appointmentsData.filter(apt => apt.status !== 'completed').length;

      // علاجات مكتملة اليوم (عدد الفواتير المكتملة اليوم - نشمل فقط الفواتير غير تسديد الدين)
      const completedTreatments = todayNonDebtInvoicesData.filter(inv => inv.status === 'completed').length;

      // إيرادات اليوم حسب طريقة الدفع (بدون فواتير تسديد الدين) - نحتفظ بها للإحصائيات الأخرى
      const cashRevenue = todayNonDebtInvoicesData
        .filter(inv => inv.paymentMethod === 'cash')
        .reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);
      const cardRevenue = todayNonDebtInvoicesData
        .filter(inv => inv.paymentMethod === 'card')
        .reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);
      const transferRevenue = todayNonDebtInvoicesData
        .filter(inv => inv.paymentMethod === 'transfer')
        .reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);
      const checkRevenue = todayNonDebtInvoicesData
        .filter(inv => inv.paymentMethod === 'check')
        .reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);
      const insuranceRevenue = todayNonDebtInvoicesData
        .filter(inv => inv.paymentMethod === 'insurance')
        .reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);

      // مدفوعات الخدمات والمواد اليوم (بدون فواتير تسديد الدين)
      const paidServicesToday = todayNonDebtInvoicesData.reduce((sum, inv) => sum + (inv.paidServices || 0), 0);
      const paidMaterialsToday = todayNonDebtInvoicesData.reduce((sum, inv) => sum + (inv.paidMaterials || 0), 0);

      // ربح المواد اليوم (بحساب بسيط: إيرادات المواد - تكلفة المواد)
      let totalProfitToday = 0;
      todayNonDebtInvoicesData.forEach(inv => {
        if (inv.items) {
          inv.items.forEach(item => {
            if (item.type === 'material') {
              const product = productsData.find(p => p.id === item.id);
              const cost = product ? (product.cost || product.purchasePrice || 0) : 0;
              const revenue = (item.price || 0) * (item.quantity || 1);
              totalProfitToday += revenue - cost;
            }
          });
        }
      });

      // إجمالي الديون المتبقية (لجميع الفواتير) - يتم حسابها ديناميكياً مع الأخذ في الاعتبار دفعات التسديد اللاحقة
      const debtPaymentsMap = new Map();
      invoicesData.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const sum = debtPaymentsMap.get(inv.originalInvoiceId) || 0;
          debtPaymentsMap.set(inv.originalInvoiceId, sum + (inv.paidAmount || 0));
        }
      });

      const totalDebts = invoicesData.reduce((sum, inv) => {
        if (inv.isDebtPayment) return sum; // تخطي فواتير التسديد
        const invoiceTotal = inv.total || 0;
        const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedPayments = debtPaymentsMap.get(inv.id) || 0;
        const effectivePaid = originalPaid + linkedPayments;
        const effectiveRemaining = Math.max(0, invoiceTotal - effectivePaid);
        return sum + effectiveRemaining;
      }, 0);

      // المواعيد القادمة خلال 7 أيام
      const upcomingAppointments = appointmentsData.filter(apt => {
        if (apt.status === 'completed') return false;
        const aptDate = new Date(apt.date);
        const todayDate = new Date();
        const diffTime = aptDate - todayDate;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        return diffDays >= 0 && diffDays <= 7;
      }).length;

      // المواد منخفضة المخزون
      const lowStockItems = productsData.filter(p => p.quantity > 0 && p.quantity <= 5).length;

      // أكثر العلاجات طلباً اليوم (نستخدم todayNonDebtInvoicesData لأنها تمثل العلاجات الفعلية)
      const treatmentSales = {};
      todayNonDebtInvoicesData.forEach(inv => {
        if (inv.items) {
          inv.items.forEach(item => {
            if (treatmentSales[item.name]) {
              treatmentSales[item.name] += 1;
            } else {
              treatmentSales[item.name] = 1;
            }
          });
        }
      });
      const calculatedTopTreatments = Object.entries(treatmentSales)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      // أكثر الأطباء نشاطاً (حسب عدد الفواتير غير تسديد الدين)
      const doctorStats = {};
      invoicesData.forEach(inv => {
        // نستثني فواتير تسديد الدين من إحصائيات الأطباء لأنها لا تعكس علاجاً جديداً
        if (!inv.isDebtPayment) {
          const doctorName = inv.doctorName || 'طبيب عام';
          doctorStats[doctorName] = (doctorStats[doctorName] || 0) + 1;
        }
      });
      const calculatedTopDoctors = Object.entries(doctorStats)
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      setStats({
        todayRevenue,
        totalAppointments,
        totalPatients,
        newPatientsToday,
        pendingAppointments,
        completedTreatments,
        cashRevenue,
        cardRevenue,
        transferRevenue,
        checkRevenue,
        insuranceRevenue,
        totalDebts,
        upcomingAppointments,
        lowStockItems,
        paidServicesToday,
        paidMaterialsToday,
        totalProfitToday,
      });

      setTopTreatments(calculatedTopTreatments);
      setTopDoctors(calculatedTopDoctors);

    } catch (error) {
      console.error("Error loading dashboard data:", error);
      alert("حدث خطأ أثناء تحميل بيانات لوحة التحكم");
    } finally {
      setLoading(false);
    }
  }, [activeBranch]);

  const [syncClickCount, setSyncClickCount] = useState(0);
  const syncTimerRef = useRef(null);

  const handleManualSync = async () => {
    if (!user?.orgId || syncing) return;

    // Track clicks for "Full Sync" (2 clicks in quick succession)
    const newCount = syncClickCount + 1;
    setSyncClickCount(newCount);

    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => setSyncClickCount(0), 2000);

    const isFullSync = newCount >= 2;
    setSyncing(true);

    try {
      if (isFullSync) {
        console.log('[Dashboard] Initiating FORCE FULL SYNC...');
        localStorage.removeItem('lastSyncDate');
      }

      await loadClinicDataFromFirebase(user.orgId, activeBranch?.id);
      await Promise.all([loadDashboardData(), loadChartData()]);

      setSyncClickCount(0);
      console.log(`[Dashboard] ${isFullSync ? 'Full' : 'Incremental'} sync complete.`);
    } catch (error) {
      console.error('[Dashboard] Manual sync failed:', error);
      alert('فشل جلب التحديثات، يرجى المحاولة مرة أخرى.');
    } finally {
      setSyncing(false);
    }
  };

  // =================== useEffect hooks بعد تعريف الدوال ===================
  // تحميل البيانات
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([loadDashboardData(), loadChartData()]);
    };
    loadData();
  }, [loadDashboardData, loadChartData]);

  // إعادة تعيين يومياً
  useEffect(() => {
    const setupMidnightReset = () => {
      const timeUntilMidnight = getMillisecondsUntilLibyaMidnight();
      console.log(`⏰ Libya time: ${getLibyaDateForDisplay()} - Dashboard will reset in ${Math.floor(timeUntilMidnight / 1000 / 60)} minutes`);
      const timer = setTimeout(() => {
        console.log('🔄 Midnight reached - Resetting dashboard...');
        loadDashboardData();
        loadChartData();
        setupMidnightReset();
      }, timeUntilMidnight);
      return timer;
    };
    const timer = setupMidnightReset();
    return () => clearTimeout(timer);
  }, [loadDashboardData, loadChartData]);

  // الاستماع لتحديث البيانات (من المبيعات والفواتير)
  useEffect(() => {
    const handleDataUpdated = async () => {
      console.log('📊 Dashboard: Data updated event received, refreshing...');
      await loadDashboardData();
      await loadChartData();
    };
    window.addEventListener('dataUpdated', handleDataUpdated);
    window.addEventListener('invoicesUpdated', handleDataUpdated); // إضافة مستمع للتحديث من المبيعات
    return () => {
      window.removeEventListener('dataUpdated', handleDataUpdated);
      window.removeEventListener('invoicesUpdated', handleDataUpdated);
    };
  }, [loadDashboardData, loadChartData]);

  const openModal = (title, data) => {
    setModalTitle(title);
    setModalData(data);
    setShowInvoiceModal(true);
    // إعادة تعيين الفلاتر
    setPatientSearch('');
    setAppointmentStatusFilter('all');
  };

  const handleOverlayClick = (e) => {
    if (e.target === e.currentTarget) setShowInvoiceModal(false);
  };

  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === 'Escape' && showInvoiceModal) setShowInvoiceModal(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showInvoiceModal]);

  // فلترة المرضى داخل المودال
  const filteredPatients = modalData.filter(p => {
    if (modalTitle.includes('مرضى')) {
      const term = patientSearch.toLowerCase();
      return (p.name?.toLowerCase().includes(term) || p.phone?.includes(term));
    }
    return true;
  });

  // فلترة المواعيد داخل المودال
  const filteredAppointments = modalData.filter(apt => {
    if (modalTitle === 'المواعيد' && appointmentStatusFilter !== 'all') {
      return apt.status === appointmentStatusFilter;
    }
    return true;
  });

  // طباعة تقرير اليوم (معدل ليشمل ملخصاً كاملاً)
  const handlePrintDailyReport = () => {
    const printWindow = window.open('', '_blank');
    const today = getLibyaDateForDisplay();
    const currency = 'د.ل';

    // الإحصائيات اليومية للفواتير العلاجية فقط
    const totalInvoices = todayNonDebtInvoices.length; // عدد الفواتير العلاجية
    const totalInvoiceValue = todayNonDebtInvoices.reduce((sum, inv) => sum + (inv.total || 0), 0); // إجمالي قيمة الفواتير
    const totalPaid = todayNonDebtInvoices.reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0); // إجمالي المدفوع
    const totalRemaining = totalInvoiceValue - totalPaid; // إجمالي الباقي (ديون اليوم)
    const paidServices = stats.paidServicesToday;
    const paidMaterials = stats.paidMaterialsToday;
    const profit = stats.totalProfitToday;

    // ملخص طرق الدفع (لجميع فواتير اليوم بما فيها تسديد الدين)
    const paymentSummary = {};
    todayInvoices.forEach(inv => {
      const amount = (inv.paidServices || 0) + (inv.paidMaterials || 0);
      if (amount <= 0) return;
      const method = inv.paymentMethod || 'cash';
      if (!paymentSummary[method]) {
        paymentSummary[method] = { count: 0, total: 0, subMethods: {} };
      }
      paymentSummary[method].count++;
      paymentSummary[method].total += amount;
      if (method === 'insurance') {
        const sub = inv.paymentDetails?.insuranceSubMethod || 'cash';
        if (!paymentSummary[method].subMethods[sub]) {
          paymentSummary[method].subMethods[sub] = { count: 0, total: 0 };
        }
        paymentSummary[method].subMethods[sub].count++;
        paymentSummary[method].subMethods[sub].total += amount;
      }
    });

    // إضافة فواتير تسديد الدين بشكل منفصل في التقرير إذا وجدت
    const debtPaymentInvoices = todayInvoices.filter(inv => inv.isDebtPayment);
    const totalDebtPayments = debtPaymentInvoices.reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير اليوم - ${today}</title>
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
          }
          .header h1 { font-size: 28px; margin-bottom: 10px; }
          .header h2 { font-size: 22px; margin-bottom: 15px; }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 15px;
            margin: 25px 0;
          }
          .summary-item {
            background: white;
            padding: 15px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            border: 1px solid #ddd;
          }
          .summary-item .label {
            color: #666;
            font-size: 14px;
            margin-bottom: 8px;
            display: block;
          }
          .summary-item .value {
            font-size: 20px;
            font-weight: bold;
            color: #4a90e2;
          }
          .payment-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 10px;
            margin: 20px 0;
          }
          .payment-card {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 8px;
            border-right: 4px solid #4a90e2;
          }
          .payment-card .title {
            font-weight: bold;
            margin-bottom: 5px;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 20px 0;
            font-size: 12px;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 8px 6px; 
            text-align: right;
          }
          th { 
            background: #4a90e2;
            color: white;
            font-weight: bold;
          }
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dee2e6;
            text-align: center;
            color: #6c757d;
          }
          .treatment-item {
            background: #e8f4fd;
            padding: 2px 6px;
            border-radius: 4px;
            margin: 2px;
            display: inline-block;
          }
          .remaining-badge {
            background-color: #ffc107;
            color: #856404;
            padding: 2px 6px;
            border-radius: 4px;
            font-weight: bold;
          }
          @media print {
            .header, th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>تقرير اليوم</h1>
          <h2>${today}</h2>
        </div>

        <div class="summary-grid">
          <div class="summary-item">
            <span class="label">عدد الفواتير (علاجية)</span>
            <span class="value">${totalInvoices}</span>
          </div>
          <div class="summary-item">
            <span class="label">إجمالي قيمة الفواتير</span>
            <span class="value">${totalInvoiceValue.toFixed(2)} ${currency}</span>
          </div>
          <div class="summary-item">
            <span class="label">إجمالي المدفوع</span>
            <span class="value">${totalPaid.toFixed(2)} ${currency}</span>
          </div>
          <div class="summary-item">
            <span class="label">إجمالي الباقي (ديون اليوم)</span>
            <span class="value">${totalRemaining.toFixed(2)} ${currency}</span>
          </div>
          <div class="summary-item">
            <span class="label">مدفوع الخدمات</span>
            <span class="value">${paidServices.toFixed(2)} ${currency}</span>
          </div>
          <div class="summary-item">
            <span class="label">مدفوع المواد</span>
            <span class="value">${paidMaterials.toFixed(2)} ${currency}</span>
          </div>
          <div class="summary-item">
            <span class="label">ربح المواد</span>
            <span class="value">${profit.toFixed(2)} ${currency}</span>
          </div>
          ${debtPaymentInvoices.length > 0 ? `
          <div class="summary-item">
            <span class="label">تسديد دين</span>
            <span class="value">${totalDebtPayments.toFixed(2)} ${currency}</span>
          </div>
          ` : ''}
        </div>

        <h3 style="margin: 20px 0;">ملخص طرق الدفع (المدفوعات)</h3>
        <div class="payment-grid">
          ${Object.entries(paymentSummary).map(([method, data]) => `
            <div class="payment-card">
              <div class="title">${getPaymentMethodText(method)}</div>
              <div>عدد: ${data.count}</div>
              <div>إجمالي: ${data.total.toFixed(2)} ${currency}</div>
              ${method === 'insurance' ? `
                <div style="margin-top:5px; font-size:11px;">
                  ${Object.entries(data.subMethods).map(([sub, subData]) => `
                    <div>${getInsuranceSubMethodLabel(sub)}: ${subData.count} معاملات - ${subData.total.toFixed(2)} ${currency}</div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>

        ${debtPaymentInvoices.length > 0 ? `
        <h3 style="margin: 20px 0;">فواتير تسديد الدين</h3>
        <table>
          <thead>
            <tr>
              <th>رقم الفاتورة</th>
              <th>المريض</th>
              <th>الطبيب</th>
              <th>طريقة الدفع</th>
              <th>المبلغ المسدد</th>
            </tr>
          </thead>
          <tbody>
            ${debtPaymentInvoices.map(inv => `
              <tr>
                <td>${inv.invoiceNumber}</td>
                <td>${inv.customerName || inv.patientName || 'مريض'}</td>
                <td>${inv.doctorName || 'طبيب'}</td>
                <td>${getPaymentMethodText(inv.paymentMethod)}</td>
                <td>${((inv.paidServices || 0) + (inv.paidMaterials || 0)).toFixed(2)} ${currency}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        ` : ''}

        <h3 style="margin: 20px 0;">تفاصيل الفواتير العلاجية</h3>
        <table>
          <thead>
            <tr>
              <th>رقم الفاتورة</th>
              <th>المريض</th>
              <th>الطبيب</th>
              <th>طريقة الدفع</th>
              <th>العلاجات</th>
              <th>قيمة الفاتورة</th>
              <th>المدفوع</th>
              <th>الباقي</th>
            </tr>
          </thead>
          <tbody>
            ${todayNonDebtInvoices.map(inv => {
      const treatments = inv.items ? inv.items.map(i => i.name).join('، ') : '';
      const paid = (inv.paidServices || 0) + (inv.paidMaterials || 0);
      const remaining = (inv.total || 0) - paid;
      return `
                <tr>
                  <td>${inv.invoiceNumber}</td>
                  <td>${inv.customerName || inv.patientName || 'مريض'}</td>
                  <td>${inv.doctorName || 'طبيب'}</td>
                  <td>${getPaymentMethodText(inv.paymentMethod)}</td>
                  <td>${treatments}</td>
                  <td>${(inv.total || 0).toFixed(2)} ${currency}</td>
                  <td>${paid.toFixed(2)} ${currency}</td>
                  <td><span class="remaining-badge">${remaining.toFixed(2)} ${currency}</span></td>
                </tr>
              `;
    }).join('')}
          </tbody>
          <tfoot>
            <tr style="background: #f2f2f2; font-weight: bold;">
              <td colspan="5" style="text-align: left;">الإجمالي:</td>
              <td>${totalInvoiceValue.toFixed(2)} ${currency}</td>
              <td>${totalPaid.toFixed(2)} ${currency}</td>
              <td>${totalRemaining.toFixed(2)} ${currency}</td>
            </tr>
          </tfoot>
        </table>

        <div class="footer">
          <p>تم إنشاء هذا التقرير بواسطة نظام عيادة الأسنان</p>
        </div>
        <script>window.onload = () => { setTimeout(() => { window.print(); setTimeout(() => window.close(), 500); }, 500); }</script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (loading) {
    return (
      <div className="dashboard-pro">
        <div className="loading-container">
          <div className="spinner-pro-blue"></div>
          <p className="loading-text">جاري تحميل لوحة التحكم...</p>
        </div>
      </div>
    );
  }

  const currency = 'د.ل';
  const maxRevenue = chartData.length > 0 ? Math.max(...chartData.map(d => d.revenue), 1) : 1;

  // حساب إجمالي المدفوعات اليوم (بما في ذلك تسديد الدين)
  const totalPaymentsToday = todayInvoices.reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0);

  // حساب إحصائيات طرق الدفع لليوم (تشمل جميع فواتير اليوم بما فيها تسديد الدين)
  const paymentStats = {
    cash: { total: 0, count: 0 },
    card: { total: 0, count: 0 },
    transfer: { total: 0, count: 0 },
    check: { total: 0, count: 0 },
    insurance: { total: 0, count: 0, subMethods: { cash: { total: 0, count: 0 }, transfer: { total: 0, count: 0 }, check: { total: 0, count: 0 }, card: { total: 0, count: 0 } } }
  };

  todayInvoices.forEach(inv => {
    const method = inv.paymentMethod || 'cash';
    const amount = (inv.paidServices || 0) + (inv.paidMaterials || 0);
    if (amount <= 0) return;
    if (paymentStats[method]) {
      paymentStats[method].total += amount;
      paymentStats[method].count += 1;
      if (method === 'insurance') {
        const subMethod = inv.paymentDetails?.insuranceSubMethod || 'cash';
        if (paymentStats.insurance.subMethods[subMethod]) {
          paymentStats.insurance.subMethods[subMethod].total += amount;
          paymentStats.insurance.subMethods[subMethod].count += 1;
        } else {
          // fallback to cash
          paymentStats.insurance.subMethods.cash.total += amount;
          paymentStats.insurance.subMethods.cash.count += 1;
        }
      }
    }
  });

  return (
    <div className="dashboard-pro">
      <div className="dashboard-header">
        <div>
          <h1 className="dashboard-title">
            <i className="fas fa-chart-line"></i>
            لوحة تحكم العيادة
          </h1>
          <p className="dashboard-subtitle">نظرة عامة على أداء عيادتك</p>
        </div>
        <div className="dashboard-date">
          <i className="fas fa-calendar-alt"></i>
          <span>{getLibyaDateForDisplay()}</span>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            className="sync-data-btn"
            onClick={handleManualSync}
            disabled={syncing}
            style={{
              background: syncing ? '#bdc3c7' : 'linear-gradient(135deg, #3498db 0%, #2980b9 100%)',
              color: 'white',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '12px',
              cursor: syncing ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '15px',
              fontWeight: 'bold',
              boxShadow: '0 4px 15px rgba(52, 152, 219, 0.2)',
              transition: 'all 0.3s ease'
            }}
          >
            <i className={`fas fa-sync-alt ${syncing ? 'fa-spin' : ''}`}></i>
            <span>
              {syncing
                ? (syncClickCount >= 2 ? 'تحديث شامل...' : 'جاري الجلب...')
                : (syncClickCount === 1 ? 'اضغط مرة أخرى للتحديث الشامل' : 'جلب التحديثات')}
            </span>
          </button>
          <button
            className="print-report-btn-top"
            onClick={handlePrintDailyReport}
            style={{
              background: 'linear-gradient(135deg, #27ae60 0%, #2ecc71 100%)',
              color: 'white',
              border: 'none',
              padding: '10px 20px',
              borderRadius: '12px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              fontSize: '15px',
              fontWeight: 'bold',
              boxShadow: '0 4px 15px rgba(39, 174, 96, 0.2)',
              transition: 'all 0.3s ease'
            }}
            onMouseOver={(e) => {
              e.currentTarget.style.transform = 'translateY(-2px)';
              e.currentTarget.style.boxShadow = '0 6px 20px rgba(39, 174, 96, 0.3)';
            }}
            onMouseOut={(e) => {
              e.currentTarget.style.transform = 'translateY(0)';
              e.currentTarget.style.boxShadow = '0 4px 15px rgba(39, 174, 96, 0.2)';
            }}
          >
            <i className="fas fa-print"></i>
            طباعة التقرير اليومي
          </button>
        </div>
      </div>

      {stats.lowStockItems > 0 && (
        <div className="inventory-alerts">
          <div className="alert-pro alert-pro-warning">
            <i className="fas fa-exclamation-triangle"></i>
            <div>
              <strong>{stats.lowStockItems} مادة </strong>
              <span>كادت تنتهي من المخزون</span>
            </div>
          </div>
        </div>
      )}

      {/* الصف الأول من البطاقات */}
      <div className="grid-pro grid-pro-4 mb-4">
        <div
          className="stats-card"
          style={{ cursor: 'pointer' }}
          onClick={() => openModal('إيرادات اليوم', todayNonDebtInvoices)} // نعرض فقط الفواتير غير تسديد الدين
        >
          <div className="stats-card-icon">
            <i className="fas fa-money-bill-wave"></i>
          </div>
          <div className="stats-card-value">{stats.todayRevenue.toFixed(2)}</div>
          <div className="stats-card-label">إيرادات اليوم (قيمة الفواتير) ({currency})</div>
        </div>

        <div
          className="stats-card"
          style={{ cursor: 'pointer' }}
          onClick={() => openModal('المواعيد', appointments)}
        >
          <div className="stats-card-icon">
            <i className="fas fa-calendar-check"></i>
          </div>
          <div className="stats-card-value">{stats.totalAppointments}</div>
          <div className="stats-card-label">إجمالي المواعيد</div>
        </div>

        <div
          className="stats-card"
          style={{ cursor: 'pointer' }}
          onClick={() => openModal('المرضى', patients)}
        >
          <div className="stats-card-icon">
            <i className="fas fa-user-injured"></i>
          </div>
          <div className="stats-card-value">{stats.totalPatients}</div>
          <div className="stats-card-label">إجمالي المرضى</div>
        </div>

        <div
          className="stats-card"
          style={{ cursor: 'pointer' }}
          onClick={() => openModal('مرضى جدد اليوم', patients.filter(p => formatLibyaDate(p.registrationDate) === getLibyaDateForDisplay()))}
        >
          <div className="stats-card-icon">
            <i className="fas fa-user-plus"></i>
          </div>
          <div className="stats-card-value">{stats.newPatientsToday}</div>
          <div className="stats-card-label">مرضى جدد اليوم</div>
        </div>
      </div>

      {/* الصف الثاني */}
      <div className="grid-pro grid-pro-3 mb-4">
        <div className="stats-card">
          <div className="stats-card-icon">
            <i className="fas fa-clock"></i>
          </div>
          <div className="stats-card-value">{stats.pendingAppointments}</div>
          <div className="stats-card-label">مواعيد معلقة</div>
        </div>

        <div className="stats-card">
          <div className="stats-card-icon">
            <i className="fas fa-teeth"></i>
          </div>
          <div className="stats-card-value">{stats.completedTreatments}</div>
          <div className="stats-card-label">علاجات مكتملة اليوم</div>
        </div>

        <div className="stats-card">
          <div className="stats-card-icon">
            <i className="fas fa-calendar-day"></i>
          </div>
          <div className="stats-card-value">{stats.upcomingAppointments}</div>
          <div className="stats-card-label">مواعيد قادمة (7 أيام)</div>
        </div>
      </div>

      {/* ========== قسم طرق الدفع حسب تصميم صفحة الفواتير ========== */}
      <div className="row mb-4">
        {/* نقدي */}
        <div className="col-md-2 col-sm-4 mb-3">
          <div
            className="payment-card cash"
            style={{ cursor: 'pointer' }}
            onClick={() => openModal('نقدي', todayInvoices.filter(inv => inv.paymentMethod === 'cash'))}
          >
            <i className="fas fa-money-bill-wave"></i>
            <div className="payment-value">
              {paymentStats.cash.total.toFixed(2)} {currency}
            </div>
            <div className="payment-label">نقدي ({paymentStats.cash.count})</div>
          </div>
        </div>

        {/* بطاقة */}
        <div className="col-md-2 col-sm-4 mb-3">
          <div
            className="payment-card card"
            style={{ cursor: 'pointer' }}
            onClick={() => openModal('بطاقات', todayInvoices.filter(inv => inv.paymentMethod === 'card'))}
          >
            <i className="fas fa-credit-card"></i>
            <div className="payment-value">
              {paymentStats.card.total.toFixed(2)} {currency}
            </div>
            <div className="payment-label">بطاقات ({paymentStats.card.count})</div>
          </div>
        </div>

        {/* حوالة */}
        <div className="col-md-2 col-sm-4 mb-3">
          <div
            className="payment-card transfer"
            style={{ cursor: 'pointer' }}
            onClick={() => openModal('حوالات', todayInvoices.filter(inv => inv.paymentMethod === 'transfer'))}
          >
            <i className="fas fa-exchange-alt"></i>
            <div className="payment-value">
              {paymentStats.transfer.total.toFixed(2)} {currency}
            </div>
            <div className="payment-label">حوالات ({paymentStats.transfer.count})</div>
          </div>
        </div>

        {/* شيك */}
        <div className="col-md-2 col-sm-4 mb-3">
          <div
            className="payment-card check"
            style={{ cursor: 'pointer' }}
            onClick={() => openModal('شيكات', todayInvoices.filter(inv => inv.paymentMethod === 'check'))}
          >
            <i className="fas fa-money-check"></i>
            <div className="payment-value">
              {paymentStats.check.total.toFixed(2)} {currency}
            </div>
            <div className="payment-label">شيكات ({paymentStats.check.count})</div>
          </div>
        </div>

        {/* تأمين مع تفاصيل الوسائل الفرعية */}
        <div className="col-md-2 col-sm-4 mb-3">
          <div
            className="payment-card insurance"
            style={{ cursor: 'pointer' }}
            onClick={() => openModal('تأمين', todayInvoices.filter(inv => inv.paymentMethod === 'insurance'))}
          >
            <i className="fas fa-shield-alt"></i>
            <div className="payment-value">
              {paymentStats.insurance.total.toFixed(2)} {currency}
            </div>
            <div className="payment-label">تأمين ({paymentStats.insurance.count})</div>
            <div className="insurance-submethods small mt-2">
              {paymentStats.insurance.subMethods.cash.total > 0 && (
                <div>💵 نقدي: {paymentStats.insurance.subMethods.cash.total.toFixed(2)} {currency} <span className="badge bg-success">({paymentStats.insurance.subMethods.cash.count})</span></div>
              )}
              {paymentStats.insurance.subMethods.transfer.total > 0 && (
                <div>📤 حوالة: {paymentStats.insurance.subMethods.transfer.total.toFixed(2)} {currency} <span className="badge bg-info">({paymentStats.insurance.subMethods.transfer.count})</span></div>
              )}
              {paymentStats.insurance.subMethods.check.total > 0 && (
                <div>📜 شيك: {paymentStats.insurance.subMethods.check.total.toFixed(2)} {currency} <span className="badge bg-warning">({paymentStats.insurance.subMethods.check.count})</span></div>
              )}
              {paymentStats.insurance.subMethods.card.total > 0 && (
                <div>💳 بطاقة: {paymentStats.insurance.subMethods.card.total.toFixed(2)} {currency} <span className="badge bg-purple">({paymentStats.insurance.subMethods.card.count})</span></div>
              )}
            </div>
          </div>
        </div>

        {/* إجمالي المدفوع (مطابق لصفحة الفواتير) */}
        <div className="col-md-2 col-sm-4 mb-3">
          <div className="payment-card total" style={{ background: 'linear-gradient(135deg, #6f42c1 0%, #9b59b6 100%)', color: 'white' }}>
            <i className="fas fa-hand-holding-usd"></i>
            <div className="payment-value">{totalPaymentsToday.toFixed(2)} {currency}</div>
            <div className="payment-label">إجمالي المدفوع</div>
          </div>
        </div>
      </div>

      {/* الصف الرابع: بطاقات إضافية (ديون، مدفوع خدمات، مواد) */}
      <div className="grid-pro grid-pro-4 mb-4">
        <div
          className="payment-card debt"
          style={{ cursor: 'pointer' }}
          onClick={() => openModal('ديون', invoices.filter(inv => getInvoiceRemainingAmount(inv) > 0))}
        >
          <i className="fas fa-file-invoice-dollar"></i>
          <div className="payment-value">
            {stats.totalDebts.toFixed(2)} {currency}
          </div>
          <div className="payment-label">ديون</div>
        </div>

        <div className="payment-card services">
          <i className="fas fa-stethoscope"></i>
          <div className="payment-value">
            {stats.paidServicesToday.toFixed(2)} {currency}
          </div>
          <div className="payment-label">مدفوع الخدمات</div>
        </div>

        <div className="payment-card materials">
          <i className="fas fa-pills"></i>
          <div className="payment-value">
            {stats.paidMaterialsToday.toFixed(2)} {currency}
          </div>
          <div className="payment-label">مدفوع المواد</div>
        </div>
      </div>

      {/* الرسم البياني وقوائم الأكثر طلباً */}
      <div className="dashboard-grid">
        {!isEmployee && (
          <div className="pro-card chart-card">
            <div className="pro-card-header">
              <h3 className="pro-card-title">
                <i className="fas fa-chart-bar"></i>
                تطور الإيرادات (قيمة الفواتير) - آخر 7 أيام
              </h3>
            </div>
            <div className="chart-wrapper">
              <div className="chart-bars-container">
                {chartData && chartData.length > 0 ? (
                  chartData.map((day, index) => {
                    const height = maxRevenue > 0 ? (day.revenue / maxRevenue) * 100 : 0;
                    return (
                      <div key={index} className="chart-bar-item">
                        <div className="chart-bar-wrapper">
                          <div className="chart-bar-fill" style={{ height: `${height}%` }}>
                            <span className="bar-value">{day.revenue.toFixed(0)}</span>
                          </div>
                        </div>
                        <div className="chart-bar-label">
                          {day.date.split("-")[0]}/{day.date.split("-")[1]}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="empty-state">
                    <i className="fas fa-chart-line"></i>
                    <p>جاري تحميل البيانات...</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="pro-card top-products-card">
          <div className="pro-card-header" style={{ background: 'linear-gradient(135deg, #007bff 0%, #0056b3 100%)', color: 'white', borderRadius: '10px 10px 0 0', padding: '12px 15px' }}>
            <h3 className="pro-card-title" style={{ color: 'white', margin: 0 }}>
              <i className="fas fa-teeth me-2"></i>
              العلاجات الأكثر طلباً
            </h3>
          </div>
          <div className="top-products-list">
            {topTreatments.length > 0 ? (
              topTreatments.map((treatment, index) => (
                <div key={index} className="top-product-item">
                  <div className="product-rank">
                    <span className={`rank-badge rank-${index + 1}`}>
                      {index + 1}
                    </span>
                  </div>
                  <div className="product-name">{treatment.name}</div>
                  <div className="product-quantity">
                    <span className="badge-pro badge-pro-success">
                      {treatment.count} <i className="fas fa-procedures"></i>
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-state">
                <i className="fas fa-teeth"></i>
                <p>لا توجد علاجات اليوم</p>
              </div>
            )}
          </div>
        </div>

        <div className="pro-card top-products-card">
          <div className="pro-card-header" style={{ background: 'linear-gradient(135deg, #28a745 0%, #1e7e34 100%)', color: 'white', borderRadius: '10px 10px 0 0', padding: '12px 15px' }}>
            <h3 className="pro-card-title" style={{ color: 'white', margin: 0 }}>
              <i className="fas fa-user-md me-2"></i>
              الأكثر إنجازاً (أطباء)
            </h3>
          </div>
          <div className="top-products-list">
            {topDoctors.length > 0 ? (
              topDoctors.map((doctor, index) => (
                <div key={index} className="top-product-item">
                  <div className="product-rank">
                    <span className={`rank-badge rank-${index + 1}`} style={{ background: 'linear-gradient(135deg, #28a745 0%, #1e7e34 100%)' }}>
                      {index + 1}
                    </span>
                  </div>
                  <div className="product-name">{doctor.name}</div>
                  <div className="product-quantity">
                    <span className="badge-pro" style={{ background: 'linear-gradient(135deg, #28a745 0%, #1e7e34 100%)', color: 'white' }}>
                      {doctor.count} <i className="fas fa-user-md"></i>
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty-state">
                <i className="fas fa-user-md"></i>
                <p>لا توجد بيانات اليوم</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* زر طباعة الحساب اليومي (تم النقل للأعلى) */}

      {/* مودال العرض التفصيلي */}
      {showInvoiceModal && (
        <div className="invoice-modal-overlay" onClick={handleOverlayClick}>
          <div className="invoice-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="invoice-modal-header">
              <h2 className="invoice-modal-title">
                <i className="fas fa-file-invoice"></i>
                {modalTitle}
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                {(modalTitle === 'إيرادات اليوم' || modalTitle === 'نقدي' || modalTitle === 'بطاقات' || modalTitle === 'حوالات' || modalTitle === 'شيكات' || modalTitle === 'تأمين' || modalTitle === 'ديون') && modalData.length > 0 && (
                  <button className="btn" onClick={handlePrintDailyReport} style={{ background: '#28a745', color: 'white', border: 'none', borderRadius: '8px', padding: '8px 16px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px' }}>
                    <i className="fas fa-print"></i> طباعة
                  </button>
                )}
                <button className="invoice-modal-close-btn" onClick={() => setShowInvoiceModal(false)} aria-label="إغلاق">
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>

            <div className="invoice-modal-body">
              {/* حقول البحث والفلترة حسب نوع المودال */}
              {modalTitle === 'المرضى' && (
                <div className="mb-3">
                  <input
                    type="text"
                    className="form-control"
                    placeholder="🔍 ابحث باسم المريض أو رقم الهاتف..."
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                  />
                </div>
              )}
              {modalTitle === 'المواعيد' && (
                <div className="mb-3 d-flex gap-2">
                  <select className="form-select" value={appointmentStatusFilter} onChange={(e) => setAppointmentStatusFilter(e.target.value)}>
                    <option value="all">جميع الحالات</option>
                    <option value="scheduled">مجدول</option>
                    <option value="completed">مكتمل</option>
                    <option value="in-progress">قيد التنفيذ</option>
                  </select>
                </div>
              )}

              {modalData.length === 0 ? (
                <div className="invoice-modal-empty">
                  <i className="fas fa-inbox"></i>
                  <p>لا توجد بيانات</p>
                </div>
              ) : (
                <table className="invoice-modal-table">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      {modalTitle.includes('مرضى') ? (
                        <>
                          <th>اسم المريض</th>
                          <th>الهاتف</th>
                        </>
                      ) : modalTitle === 'المواعيد' ? (
                        <>
                          <th>الوقت</th>
                          <th>المريض</th>
                          <th>الطبيب</th>
                          <th>الحالة</th>
                        </>
                      ) : (
                        <>
                          <th>رقم الفاتورة</th>
                          <th>المريض</th>
                          <th>طريقة الدفع</th>
                          <th>المبلغ (مدفوع)</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {modalTitle === 'المرضى' && filteredPatients.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td>{formatLibyaDate(item.registrationDate)}</td>
                        <td>{item.name}</td>
                        <td>{item.phone || 'لا يوجد'}</td>
                      </tr>
                    ))}
                    {modalTitle === 'المواعيد' && filteredAppointments.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td>{formatLibyaDate(item.date)}</td>
                        <td>{item.time}</td>
                        <td>{item.patientName}</td>
                        <td>{item.doctorName}</td>
                        <td>
                          <span className={`badge ${item.status === 'completed' ? 'bg-success' : item.status === 'scheduled' ? 'bg-warning' : 'bg-info'}`}>
                            {item.status === 'completed' ? 'مكتمل' : item.status === 'scheduled' ? 'مجدول' : 'قيد التنفيذ'}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {(modalTitle === 'إيرادات اليوم' || modalTitle === 'نقدي' || modalTitle === 'بطاقات' || modalTitle === 'حوالات' || modalTitle === 'شيكات' || modalTitle === 'تأمين' || modalTitle === 'ديون') && modalData.map((item, idx) => (
                      <tr key={item.id || idx}>
                        <td>{formatLibyaDate(item.date)}</td>
                        <td>
                          <strong>{item.invoiceNumber}</strong>
                          {item.isDebtPayment && <span className="badge bg-info ms-1">تسديد دين</span>}
                        </td>
                        <td>{item.customerName || item.patientName || 'مريض'}</td>
                        <td>
                          {getPaymentMethodText(item.paymentMethod)}
                          {item.paymentMethod === 'insurance' && item.paymentDetails?.insuranceSubMethod && (
                            <small className="d-block text-muted">{getInsuranceSubMethodLabel(item.paymentDetails.insuranceSubMethod)}</small>
                          )}
                        </td>
                        <td className="fw-bold text-success">{((item.paidServices || 0) + (item.paidMaterials || 0)).toFixed(2)} {currency}</td>
                      </tr>
                    ))}
                  </tbody>
                  {(modalTitle === 'إيرادات اليوم' || modalTitle === 'نقدي' || modalTitle === 'بطاقات' || modalTitle === 'حوالات' || modalTitle === 'شيكات' || modalTitle === 'تأمين' || modalTitle === 'ديون') && (
                    <tfoot>
                      <tr>
                        <td colSpan="4" style={{ textAlign: 'left' }}>الإجمالي:</td>
                        <td className="fw-bold text-primary">{modalData.reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0).toFixed(2)} {currency}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              )}
            </div>

            <div className="invoice-modal-footer">
              <div className="invoice-modal-stats">
                <div className="invoice-stat-item">
                  <span className="invoice-stat-label">عدد السجلات</span>
                  <span className="invoice-stat-value">{modalTitle === 'المرضى' ? filteredPatients.length : modalTitle === 'المواعيد' ? filteredAppointments.length : modalData.length}</span>
                </div>
                {(modalTitle === 'إيرادات اليوم' || modalTitle === 'نقدي' || modalTitle === 'بطاقات' || modalTitle === 'حوالات' || modalTitle === 'شيكات' || modalTitle === 'تأمين' || modalTitle === 'ديون') && (
                  <div className="invoice-stat-item">
                    <span className="invoice-stat-label">الإجمالي</span>
                    <span className="invoice-stat-value">{modalData.reduce((sum, inv) => sum + (inv.paidServices || 0) + (inv.paidMaterials || 0), 0).toFixed(2)} {currency}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;