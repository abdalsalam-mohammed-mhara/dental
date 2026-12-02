// components/Sales.js - النسخة الكاملة مع جميع التعديلات المطلوبة
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  getProducts,
  getInvoices,
  getCustomers,
  getSettings,
  addInvoice,
  addCustomer,
  updateInvoice,
  deleteInvoice,
  getUsers,
  updateProduct,
  getReturnedInvoices,
  addReturnedInvoice,
  updateDailyRevenue,
  getBankAccounts,
  getInsuranceCompanies
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import { useDraggableScroll } from '../hooks/useDraggableScroll';

const Sales = ({ user }) => {
  const { activeBranch } = useBranch();
  const { showError, showSuccess, showConfirm } = useModal();
  const appointmentsScroll = useDraggableScroll();
  const debtTableScroll = useDraggableScroll();

  // States for treatments
  const [products, setProducts] = useState([]);
  const [filteredProducts, setFilteredProducts] = useState([]);
  const [cart, setCart] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTabState] = useState(() => {
    return localStorage.getItem('salesActiveTab') || 'services';
  });

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    localStorage.setItem('salesActiveTab', tab);
  };

  // States for patients
  const [customers, setCustomers] = useState([]);
  const [filteredCustomers, setFilteredCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [patientInfo, setPatientInfo] = useState({
    id: '',
    name: '',
    phone: '',
    age: '',
    gender: '',
    medicalHistory: '',
    allergies: '',
    lastVisit: ''
  });

  // States for appointments
  const [appointments, setAppointments] = useState([]);
  const [filteredAppointments, setFilteredAppointments] = useState([]);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [appointmentSearch, setAppointmentSearch] = useState('');
  const [appointmentStatusFilter, setAppointmentStatusFilter] = useState('');
  const [appointmentDateFilter, setAppointmentDateFilter] = useState('');
  const [appointmentMonthFilter, setAppointmentMonthFilter] = useState('');
  const [showAppointmentsTab, setShowAppointmentsTab] = useState(false);

  // States for doctors
  const [doctors, setDoctors] = useState([]);
  const [filteredDoctors, setFilteredDoctors] = useState([]);
  const [doctorSearch, setDoctorSearch] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [doctorSchedules, setDoctorSchedules] = useState({});
  const [showDoctorSchedules, setShowDoctorSchedules] = useState(false);
  const [doctorCasePercentage, setDoctorCasePercentage] = useState('');

  // States for treatment completion
  const [servicesDiscount, setServicesDiscount] = useState('');
  const [materialsDiscount, setMaterialsDiscount] = useState('');
  const [discount, setDiscount] = useState(''); // Legacy/Overall discount if needed or just kept for compatibility
  const [paidServices, setPaidServices] = useState('');     // المدفوع للخدمات
  const [paidMaterials, setPaidMaterials] = useState('');   // المدفوع للمواد
  const [remainingAmount, setRemainingAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [insuranceCoverage, setInsuranceCoverage] = useState('');
  const [nextAppointmentDate, setNextAppointmentDate] = useState('');
  const [nextAppointmentTime, setNextAppointmentTime] = useState('09:00');
  const [medicalInstructions, setMedicalInstructions] = useState('');
  const [treatmentDate, setTreatmentDate] = useState(''); // تاريخ العلاج (إجباري)

  // المصارف وتفاصيل الدفع للفاتورة الجديدة
  const [bankAccounts, setBankAccounts] = useState([]);
  const [selectedBankAccount, setSelectedBankAccount] = useState('');
  const [paymentDetails, setPaymentDetails] = useState({
    cardNumber: '',
    cardType: '',
    bankName: '',
    checkNumber: '',
    transferNumber: '',
    insuranceCompany: '',
    policyNumber: '',
    coveragePercentage: '',
    insuranceSubMethod: '' // حوالة, شيك, بطاقة, نقدي
  });

  // شركات التأمين
  const [insuranceCompanies, setInsuranceCompanies] = useState([]);
  const [filteredInsuranceCompanies, setFilteredInsuranceCompanies] = useState([]);
  const [insuranceCompanySearch, setInsuranceCompanySearch] = useState('');
  const [showInsuranceDropdown, setShowInsuranceDropdown] = useState(false);

  // States for debt management
  const [showDebtModal, setShowDebtModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [debtInvoices, setDebtInvoices] = useState([]);
  const [filteredDebtInvoices, setFilteredDebtInvoices] = useState([]);
  const [paidDebtInvoices, setPaidDebtInvoices] = useState([]);
  const [debtSearch, setDebtSearch] = useState('');
  const [debtMonth, setDebtMonth] = useState('');
  const [debtDoctorFilter, setDebtDoctorFilter] = useState('');
  const [selectedDebtInvoice, setSelectedDebtInvoice] = useState(null);
  const [debtPaymentMethod, setDebtPaymentMethod] = useState('cash');
  const [debtPaymentServices, setDebtPaymentServices] = useState('');   // المدفوع للخدمات في تسديد الدين
  const [debtPaymentMaterials, setDebtPaymentMaterials] = useState(''); // المدفوع للمواد في تسديد الدين
  const [debtPaymentDoctor, setDebtPaymentDoctor] = useState('');
  const [debtPaymentDate, setDebtPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [showDebtDoctorDropdown, setShowDebtDoctorDropdown] = useState(false);
  const [debtDoctorSearch, setDebtDoctorSearch] = useState('');
  const [filteredDebtDoctors, setFilteredDebtDoctors] = useState([]);

  // تفاصيل الدفع لتسديد الدين
  const [debtPaymentDetails, setDebtPaymentDetails] = useState({
    cardNumber: '',
    cardType: '',
    bankName: '',
    checkNumber: '',
    transferNumber: '',
    insuranceCompany: '',
    policyNumber: '',
    coveragePercentage: '',
    insuranceSubMethod: ''
  });
  const [debtSelectedBankAccount, setDebtSelectedBankAccount] = useState('');

  // شركات التأمين لتسديد الدين
  const [debtInsuranceCompanies, setDebtInsuranceCompanies] = useState([]);
  const [filteredDebtInsuranceCompanies, setFilteredDebtInsuranceCompanies] = useState([]);
  const [debtInsuranceCompanySearch, setDebtInsuranceCompanySearch] = useState('');
  const [showDebtInsuranceDropdown, setShowDebtInsuranceDropdown] = useState(false);

  // States for invoice returns
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [filteredInvoices, setFilteredInvoices] = useState([]);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceDateFilter, setInvoiceDateFilter] = useState('');
  const [invoiceDoctorFilter, setInvoiceDoctorFilter] = useState('');
  const [invoiceNumberFilter, setInvoiceNumberFilter] = useState('');
  const [selectedInvoiceForReturn, setSelectedInvoiceForReturn] = useState(null);
  const [returnItems, setReturnItems] = useState([]);
  const [returnTotal, setReturnTotal] = useState(0);
  const [returnReason, setReturnReason] = useState('');
  const [returnedInvoices, setReturnedInvoices] = useState([]);

  // Modal states
  const [showPatientModal, setShowPatientModal] = useState(false);
  const [showAppointmentModal, setShowAppointmentModal] = useState(false);
  const [appointmentStep, setAppointmentStep] = useState(0);
  const [loading, setLoading] = useState(true);

  // Settings
  const [settings, setSettings] = useState({});

  // Refs for printing
  const debtTableRef = useRef(null);
  const paidDebtTableRef = useRef(null);
  const appointmentsTableContainerRef = useRef(null);

  // States for dropdowns
  const [showDoctorDropdown, setShowDoctorDropdown] = useState(false);
  const [showPatientDropdown, setShowPatientDropdown] = useState(false);
  const [showAppointmentDoctorDropdown, setShowAppointmentDoctorDropdown] = useState(false);
  const [showAppointmentPatientDropdown, setShowAppointmentPatientDropdown] = useState(false);
  const [showBankDropdown, setShowBankDropdown] = useState(false);
  const [showDebtBankDropdown, setShowDebtBankDropdown] = useState(false);
  const [bankSearch, setBankSearch] = useState('');
  const [filteredBanks, setFilteredBanks] = useState([]);
  const [debtBankSearch, setDebtBankSearch] = useState('');
  const [filteredDebtBanks, setFilteredDebtBanks] = useState([]);

  // ========== المتغيرات الجديدة للمواعيد مع الحالات والمؤقت ==========
  const [appointmentsWithStatus, setAppointmentsWithStatus] = useState([]);
  const [filteredAppointmentsWithStatus, setFilteredAppointmentsWithStatus] = useState([]);
  const [timers, setTimers] = useState({}); // { appointmentId: { active: bool, startTime: Date, elapsed: seconds } }

  // ========== المتغيرات الجديدة لإشعارات الأطباء ==========
  const [showDoctorNotifications, setShowDoctorNotifications] = useState(false);
  const [doctorNotifications, setDoctorNotifications] = useState([]); // قائمة الأطباء الذين لديهم فواتير معلقة للتصدير
  const [selectedDoctorForNotification, setSelectedDoctorForNotification] = useState(null);
  const [doctorInvoices, setDoctorInvoices] = useState([]); // فواتير الطبيب المختار (isPendingExport = true)
  const [filteredDoctorInvoices, setFilteredDoctorInvoices] = useState([]);
  const [doctorInvoiceSearch, setDoctorInvoiceSearch] = useState('');
  // معرف الفاتورة التي يتم تصديرها حالياً (لحذفها بعد إتمام العلاج)
  const [exportingInvoiceId, setExportingInvoiceId] = useState(null);

  // ========== حالات ديناميكية لتحديث الباقي عند تسديد الدين ==========
  const [tempRemainingServices, setTempRemainingServices] = useState(0);
  const [tempRemainingMaterials, setTempRemainingMaterials] = useState(0);

  // ========== إضافة CSS للأنيميشن ==========
  const animationStyle = `
    @keyframes pulse {
      0% { transform: scale(1); background-color: #dc3545; }
      50% { transform: scale(1.1); background-color: #ff0000; }
      100% { transform: scale(1); background-color: #dc3545; }
    }
    .pulse-button {
      animation: pulse 1s infinite;
      color: white !important;
      border: none;
    }
    .notification-badge {
      background-color: red;
      color: white;
      border-radius: 50%;
      padding: 0.2rem 0.6rem;
      margin-left: 0.5rem;
      font-size: 0.8rem;
      font-weight: bold;
    }
  `;

  const appointmentTimes = [
    '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
    '12:00', '12:30', '13:00', '13:30', '14:00', '14:30', '15:00', '15:30',
    '16:00', '16:30', '17:00', '17:30', '18:00', '18:30'
  ];

  const arabicDays = {
    sunday: 'الأحد',
    monday: 'الإثنين',
    tuesday: 'الثلاثاء',
    wednesday: 'الأربعاء',
    thursday: 'الخميس',
    friday: 'الجمعة',
    saturday: 'السبت'
  };

  // === تحميل المصارف ===
  const loadBankAccounts = async () => {
    try {
      const banks = await getBankAccounts(null);
      const activeBanks = (banks || []).filter(b => b.isActive !== false);
      setBankAccounts(activeBanks);
      setFilteredBanks(activeBanks);
      setFilteredDebtBanks(activeBanks);
    } catch (error) {
      console.error('Error loading bank accounts:', error);
    }
  };

  // === تحميل شركات التأمين ===
  const loadInsuranceCompanies = async () => {
    try {
      const companies = await getInsuranceCompanies(activeBranch?.id) || [];
      setInsuranceCompanies(companies);
      setFilteredInsuranceCompanies(companies);
      setDebtInsuranceCompanies(companies);
      setFilteredDebtInsuranceCompanies(companies);
    } catch (error) {
      console.error('Error loading insurance companies:', error);
    }
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        await Promise.all([
          loadProducts(),
          loadCustomers(),
          loadSettings(),
          loadAppointments(),
          loadDoctors(),
          loadDebtInvoices(),
          loadInvoices(),
          loadReturnedInvoices(),
          loadBankAccounts(),
          loadInsuranceCompanies(),
          loadDoctorNotifications()
        ]);
      } catch (error) {
        console.error('Error loading data:', error);
        showError('حدث خطأ في تحميل البيانات');
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [activeBranch]);

  // فلترة المصارف حسب البحث
  useEffect(() => {
    if (!bankSearch) {
      setFilteredBanks(bankAccounts);
    } else {
      const filtered = bankAccounts.filter(bank =>
        (bank.bankName || '').toLowerCase().includes(bankSearch.toLowerCase()) ||
        (bank.accountNumber || '').includes(bankSearch)
      );
      setFilteredBanks(filtered);
    }
  }, [bankSearch, bankAccounts]);

  useEffect(() => {
    if (!debtBankSearch) {
      setFilteredDebtBanks(bankAccounts);
    } else {
      const filtered = bankAccounts.filter(bank =>
        (bank.bankName || '').toLowerCase().includes(debtBankSearch.toLowerCase()) ||
        (bank.accountNumber || '').includes(debtBankSearch)
      );
      setFilteredDebtBanks(filtered);
    }
  }, [debtBankSearch, bankAccounts]);

  // فلترة شركات التأمين حسب البحث (للفاتورة الجديدة)
  useEffect(() => {
    if (!insuranceCompanySearch) {
      setFilteredInsuranceCompanies(insuranceCompanies);
    } else {
      const filtered = insuranceCompanies.filter(company =>
        (company.companyName || '').toLowerCase().includes(insuranceCompanySearch.toLowerCase()) ||
        (company.insuranceCode || '').toLowerCase().includes(insuranceCompanySearch.toLowerCase())
      );
      setFilteredInsuranceCompanies(filtered);
    }
  }, [insuranceCompanySearch, insuranceCompanies]);

  // فلترة شركات التأمين لتسديد الدين
  useEffect(() => {
    if (!debtInsuranceCompanySearch) {
      setFilteredDebtInsuranceCompanies(debtInsuranceCompanies);
    } else {
      const filtered = debtInsuranceCompanies.filter(company =>
        (company.companyName || '').toLowerCase().includes(debtInsuranceCompanySearch.toLowerCase()) ||
        (company.insuranceCode || '').toLowerCase().includes(debtInsuranceCompanySearch.toLowerCase())
      );
      setFilteredDebtInsuranceCompanies(filtered);
    }
  }, [debtInsuranceCompanySearch, debtInsuranceCompanies]);

  useEffect(() => {
    if (!searchTerm) {
      setFilteredProducts(products);
    } else {
      const filtered = products.filter(product =>
        (product.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (product.category || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (product.description || '').toLowerCase().includes(searchTerm.toLowerCase())
      );
      setFilteredProducts(filtered);
    }
  }, [searchTerm, products]);

  useEffect(() => {
    if (!customerSearch) {
      setFilteredCustomers(customers);
    } else {
      const filtered = customers.filter(customer =>
        (customer.name || '').toLowerCase().includes(customerSearch.toLowerCase()) ||
        (customer.phone || '').includes(customerSearch)
      );
      setFilteredCustomers(filtered);
    }
  }, [customerSearch, customers]);

  useEffect(() => {
    let filtered = [...appointments];

    if (appointmentSearch) {
      filtered = filtered.filter(appointment =>
        (appointment.patientName || '').toLowerCase().includes(appointmentSearch.toLowerCase()) ||
        (appointment.doctor || '').toLowerCase().includes(appointmentSearch.toLowerCase()) ||
        (appointment.phone || '').includes(appointmentSearch)
      );
    }

    if (appointmentStatusFilter) {
      filtered = filtered.filter(appointment => appointment.status === appointmentStatusFilter);
    }

    if (appointmentDateFilter) {
      filtered = filtered.filter(appointment => {
        const appointmentDate = new Date(appointment.date);
        const filterDate = new Date(appointmentDateFilter);
        return appointmentDate.toDateString() === filterDate.toDateString();
      });
    }

    if (appointmentMonthFilter) {
      filtered = filtered.filter(appointment => {
        const appointmentDate = new Date(appointment.date);
        const appointmentMonth = appointmentDate.getMonth() + 1;
        const appointmentYear = appointmentDate.getFullYear();
        const [year, month] = appointmentMonthFilter.split('-');
        return appointmentMonth === parseInt(month) && appointmentYear === parseInt(year);
      });
    }

    setFilteredAppointments(filtered);
  }, [appointmentSearch, appointments, appointmentStatusFilter, appointmentDateFilter, appointmentMonthFilter]);

  useEffect(() => {
    if (!doctorSearch) {
      setFilteredDoctors(doctors);
    } else {
      const filtered = doctors.filter(doctor =>
        (doctor.name || '').toLowerCase().includes(doctorSearch.toLowerCase()) ||
        (doctor.email || '').toLowerCase().includes(doctorSearch.toLowerCase())
      );
      setFilteredDoctors(filtered);
    }
  }, [doctorSearch, doctors]);

  // ========== دالة محسّنة لتحميل الديون مع حساب الباقي ديناميكياً وتقسيمه إلى خدمات ومواد ==========
  const loadDebtInvoices = async () => {
    try {
      const allInvoices = await getInvoices(activeBranch?.id) || [];

      // جمع جميع فواتير التسديد المرتبطة بكل فاتورة أصلية (للخدمات والمواد بشكل منفصل)
      const linkedPaymentsMap = new Map(); // للمبلغ الإجمالي
      const linkedServicesMap = new Map(); // للمبلغ المدفوع للخدمات
      const linkedMaterialsMap = new Map(); // للمبلغ المدفوع للمواد

      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          // المجموع الكلي
          const sum = linkedPaymentsMap.get(inv.originalInvoiceId) || 0;
          linkedPaymentsMap.set(inv.originalInvoiceId, sum + (inv.paidAmount || 0));

          // المدفوع للخدمات
          const servSum = linkedServicesMap.get(inv.originalInvoiceId) || 0;
          linkedServicesMap.set(inv.originalInvoiceId, servSum + (inv.paidServices || 0));

          // المدفوع للمواد
          const matSum = linkedMaterialsMap.get(inv.originalInvoiceId) || 0;
          linkedMaterialsMap.set(inv.originalInvoiceId, matSum + (inv.paidMaterials || 0));
        }
      });

      // الفواتير الأصلية فقط (ليست تسديد دين) - مع استبعاد الفواتير المعلقة (isPendingExport)
      const originalInvoices = allInvoices.filter(inv => !inv.isDebtPayment && !inv.isPendingExport);

      // حساب الباقي الفعلي لكل فاتورة أصلية مع تقسيم الخدمات والمواد
      const debtInvoicesData = originalInvoices.filter(inv => {
        if (inv.status === 'cancelled') return false;
        const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedSum = linkedPaymentsMap.get(inv.id) || 0;
        const effectiveRemaining = (inv.total || 0) - originalPaid - linkedSum;
        return effectiveRemaining > 0;
      }).map(inv => {
        const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedSum = linkedPaymentsMap.get(inv.id) || 0;
        const effectiveRemaining = (inv.total || 0) - originalPaid - linkedSum;

        // حساب المتبقي من الخدمات والمواد بشكل منفصل
        const rawServicesTotal = inv.items?.filter(i => i.type === 'service').reduce((sum, i) => sum + (i.total || 0), 0) || 0;
        const rawMaterialsTotal = inv.items?.filter(i => i.type === 'material').reduce((sum, i) => sum + (i.total || 0), 0) || 0;
        const rawSubtotal = rawServicesTotal + rawMaterialsTotal;

        // توزيع الخصم نسبياً على الخدمات والمواد
        const invoiceDiscount = parseFloat(inv.discount) || 0;
        const servicesDiscount = rawSubtotal > 0 ? (rawServicesTotal / rawSubtotal) * invoiceDiscount : 0;
        const materialsDiscount = rawSubtotal > 0 ? (rawMaterialsTotal / rawSubtotal) * invoiceDiscount : 0;
        const servicesTotal = Math.max(0, rawServicesTotal - servicesDiscount);
        const materialsTotal = Math.max(0, rawMaterialsTotal - materialsDiscount);

        // المدفوعات السابقة (الأصلية + اللاحقة)
        const paidServicesOriginal = inv.paidServices || 0;
        const paidMaterialsOriginal = inv.paidMaterials || 0;
        const linkedPaidServices = linkedServicesMap.get(inv.id) || 0;
        const linkedPaidMaterials = linkedMaterialsMap.get(inv.id) || 0;

        const remainingServices = servicesTotal - paidServicesOriginal - linkedPaidServices;
        const remainingMaterials = materialsTotal - paidMaterialsOriginal - linkedPaidMaterials;

        return {
          ...inv,
          dynamicRemaining: effectiveRemaining,
          remainingServices: Math.max(0, remainingServices),
          remainingMaterials: Math.max(0, remainingMaterials)
        };
      });

      setDebtInvoices(debtInvoicesData);
      setFilteredDebtInvoices(debtInvoicesData);

      // الفواتير المسددة بالكامل (مع استبعاد المعلقة)
      const paidDebtInvoicesData = originalInvoices.filter(inv => {
        if (inv.status === 'cancelled') return false;
        if (inv.total <= 0) return false;
        const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedSum = linkedPaymentsMap.get(inv.id) || 0;
        const effectiveRemaining = (inv.total || 0) - originalPaid - linkedSum;
        return effectiveRemaining <= 0;
      }).map(inv => {
        const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedSum = linkedPaymentsMap.get(inv.id) || 0;
        return { ...inv, dynamicRemaining: 0, totalPaid: originalPaid + linkedSum };
      });

      setPaidDebtInvoices(paidDebtInvoicesData);
    } catch (error) {
      console.error('Error loading debt invoices:', error);
    }
  };
  // ========================================================================

  useEffect(() => {
    let filtered = [...debtInvoices];

    if (debtSearch) {
      filtered = filtered.filter(invoice =>
        (invoice.customerName || '').toLowerCase().includes(debtSearch.toLowerCase()) ||
        (invoice.doctorName || '').toLowerCase().includes(debtSearch.toLowerCase()) ||
        (invoice.patientInfo?.phone || '').includes(debtSearch)
      );
    }

    if (debtMonth) {
      filtered = filtered.filter(invoice => {
        const invoiceDate = new Date(invoice.date);
        const invoiceMonth = invoiceDate.getMonth() + 1;
        const invoiceYear = invoiceDate.getFullYear();
        const [year, month] = debtMonth.split('-');
        return invoiceMonth === parseInt(month) && invoiceYear === parseInt(year);
      });
    }

    if (debtDoctorFilter) {
      filtered = filtered.filter(invoice => invoice.doctorName === debtDoctorFilter);
    }

    setFilteredDebtInvoices(filtered);
  }, [debtSearch, debtMonth, debtDoctorFilter, debtInvoices]);

  useEffect(() => {
    let filtered = [...invoices];

    if (invoiceSearch) {
      filtered = filtered.filter(invoice =>
        (invoice.customerName || '').toLowerCase().includes(invoiceSearch.toLowerCase()) ||
        (invoice.doctorName || '').toLowerCase().includes(invoiceSearch.toLowerCase()) ||
        (invoice.patientInfo?.phone || '').includes(invoiceSearch)
      );
    }

    if (invoiceDateFilter) {
      filtered = filtered.filter(invoice => {
        const invoiceDate = new Date(invoice.date);
        const filterDate = new Date(invoiceDateFilter);
        return invoiceDate.toDateString() === filterDate.toDateString();
      });
    }

    if (invoiceDoctorFilter) {
      filtered = filtered.filter(invoice => invoice.doctorName === invoiceDoctorFilter);
    }

    if (invoiceNumberFilter) {
      filtered = filtered.filter(invoice => invoice.invoiceNumber.includes(invoiceNumberFilter));
    }

    setFilteredInvoices(filtered);
  }, [invoiceSearch, invoices, invoiceDateFilter, invoiceDoctorFilter, invoiceNumberFilter]);

  useEffect(() => {
    if (!debtDoctorSearch) {
      setFilteredDebtDoctors(doctors);
    } else {
      const filtered = doctors.filter(doctor =>
        (doctor.username || '').toLowerCase().includes(debtDoctorSearch.toLowerCase()) ||
        (doctor.email || '').toLowerCase().includes(debtDoctorSearch.toLowerCase())
      );
      setFilteredDebtDoctors(filtered);
    }
  }, [debtDoctorSearch, doctors]);

  // ========== تأثير تحديث الباقي المؤقت عند تسديد الدين ==========
  useEffect(() => {
    if (selectedDebtInvoice) {
      const paidServ = parseFloat(debtPaymentServices) || 0;
      const paidMat = parseFloat(debtPaymentMaterials) || 0;
      setTempRemainingServices(Math.max(0, (selectedDebtInvoice.remainingServices || 0) - paidServ));
      setTempRemainingMaterials(Math.max(0, (selectedDebtInvoice.remainingMaterials || 0) - paidMat));
    }
  }, [debtPaymentServices, debtPaymentMaterials, selectedDebtInvoice]);

  // ========== دوال المؤقت للمواعيد ==========
  const startTimer = (appointmentId) => {
    setTimers(prev => ({
      ...prev,
      [appointmentId]: { active: true, startTime: new Date(), elapsed: 0 }
    }));
    // تحديث حالة الموعد إلى قيد التنفيذ
    updateAppointmentStatus(appointmentId, 'in-progress');
  };

  const stopTimer = async (appointmentId) => {
    const timer = timers[appointmentId];
    if (!timer || !timer.active) return;

    const endTime = new Date();
    const elapsedSeconds = Math.floor((endTime - new Date(timer.startTime)) / 1000);
    const elapsedMinutes = Math.floor(elapsedSeconds / 60);
    const remainingSeconds = elapsedSeconds % 60;

    // حفظ المدة في الموعد
    await updateInvoice(appointmentId, {
      treatmentDuration: elapsedSeconds,
      treatmentEndTime: endTime.toISOString()
    });

    setTimers(prev => ({
      ...prev,
      [appointmentId]: { active: false, startTime: timer.startTime, elapsed: elapsedSeconds }
    }));

    await showSuccess(`تم إنهاء العلاج، استغرق ${elapsedMinutes} دقيقة و ${remainingSeconds} ثانية`);
  };

  const updateAppointmentStatus = async (appointmentId, newStatus) => {
    try {
      await updateInvoice(appointmentId, { status: newStatus });
      // تحديث القائمة المحلية
      setAppointmentsWithStatus(prev =>
        prev.map(apt => apt.id === appointmentId ? { ...apt, status: newStatus } : apt)
      );
    } catch (error) {
      console.error('Error updating appointment status:', error);
      await showError('فشل تحديث حالة الموعد');
    }
  };

  // تحميل المواعيد مع الحالات (من الفواتير)
  const loadAppointmentsWithStatus = async () => {
    try {
      const allInvoices = await getInvoices(activeBranch?.id) || [];
      const appointmentsData = allInvoices
        .filter(inv => inv.appointmentDate || inv.status === 'scheduled' || inv.status === 'in-progress' || inv.status === 'completed')
        .map(inv => ({
          id: inv.id,
          date: inv.appointmentDate || inv.date,
          time: inv.appointmentTime || '09:00',
          patientName: inv.customerName || inv.patientName || 'مريض',
          phone: inv.patientInfo?.phone || '',
          treatment: (inv.items || [])[0]?.name || 'فحص',
          status: inv.status || 'scheduled',
          doctor: inv.doctorName || user?.displayName || 'طبيب',
          doctorId: inv.doctorId || '',
          notes: inv.medicalInstructions || '',
          createdAt: inv.date,
          invoiceNumber: inv.invoiceNumber,
          items: inv.items || []
        }));
      setAppointmentsWithStatus(appointmentsData);
      setFilteredAppointmentsWithStatus(appointmentsData);
    } catch (error) {
      console.error('Error loading appointments with status:', error);
    }
  };

  // ========== دوال إشعارات الأطباء (معدلة: تعرض الفواتير المعلقة isPendingExport) ==========
  const loadDoctorNotifications = async () => {
    try {
      const allInvoices = await getInvoices(activeBranch?.id) || [];
      // الفواتير المعلقة التي أرسلها الطبيب (تحتوي على items و total > 0 و isPendingExport = true)
      const pendingInvoices = allInvoices.filter(inv =>
        inv.isPendingExport === true &&
        inv.total > 0 &&
        inv.doctorId &&
        !inv.isDebtPayment
      );

      // تجميع الأطباء الذين لديهم فواتير معلقة
      const doctorsWithInvoices = {};
      pendingInvoices.forEach(inv => {
        if (!doctorsWithInvoices[inv.doctorId]) {
          doctorsWithInvoices[inv.doctorId] = {
            doctorId: inv.doctorId,
            doctorName: inv.doctorName || 'طبيب',
            count: 0,
            invoices: []
          };
        }
        doctorsWithInvoices[inv.doctorId].count += 1;
        doctorsWithInvoices[inv.doctorId].invoices.push(inv);
      });

      setDoctorNotifications(Object.values(doctorsWithInvoices));
    } catch (error) {
      console.error('Error loading doctor notifications:', error);
    }
  };

  const selectDoctorForNotification = (doctor) => {
    setSelectedDoctorForNotification(doctor);
    setDoctorInvoices(doctor.invoices);
    setFilteredDoctorInvoices(doctor.invoices);
  };

  // تصدير الفاتورة إلى صفحة المبيعات (مع حفظ معرف الفاتورة الأصلية)
  const exportInvoiceToSales = (invoice) => {
    // تعبئة معلومات المريض
    setPatientInfo({
      id: invoice.patientInfo?.id || '',
      name: invoice.customerName || invoice.patientName || '',
      phone: invoice.patientInfo?.phone || '',
      age: invoice.patientInfo?.age || '',
      gender: invoice.patientInfo?.gender || '',
      medicalHistory: invoice.patientInfo?.medicalHistory || '',
      allergies: invoice.patientInfo?.allergies || '',
      lastVisit: invoice.patientInfo?.lastVisit || ''
    });

    // تعبئة الطبيب
    setSelectedDoctor(invoice.doctorId || '');

    // تعبئة السلة بالعناصر مع إضافة حقل السن إذا كان موجوداً
    const cartItems = (invoice.items || []).map(item => ({
      ...item,
      id: item.id,
      name: item.name,
      quantity: item.quantity || 1,
      price: item.price || 0,
      type: item.type || 'service',
      toothNumber: item.toothNumber || '', // إضافة رقم السن (مخزن بالصيغة المطلوبة)
      originalQuantity: item.originalQuantity || 0
    }));
    setCart(cartItems);

    // تعبئة التعليمات الطبية والموعد القادم
    setMedicalInstructions(invoice.medicalInstructions || '');
    if (invoice.nextAppointment) {
      setNextAppointmentDate(invoice.nextAppointment.split('T')[0] || '');
      setNextAppointmentTime(invoice.nextAppointmentTime || '09:00');
    }

    // حفظ معرف الفاتورة الأصلية لحذفها بعد إتمام العلاج
    setExportingInvoiceId(invoice.id);

    // إغلاق نافذة الإشعارات
    setShowDoctorNotifications(false);
    setSelectedDoctorForNotification(null);
    setDoctorInvoices([]);
  };

  // دالة لحساب إجمالي الخدمات
  const getServicesTotal = useCallback(() => {
    return cart
      .filter(item => item.type === 'service')
      .reduce((sum, item) => sum + ((item.price || 0) * (item.quantity || 1)), 0);
  }, [cart]);

  // دالة لحساب إجمالي المواد
  const getMaterialsTotal = useCallback(() => {
    return cart
      .filter(item => item.type === 'material')
      .reduce((sum, item) => sum + ((item.price || 0) * (item.quantity || 1)), 0);
  }, [cart]);

  const calculateTotal = useCallback(() => {
    const sTotal = getServicesTotal();
    const mTotal = getMaterialsTotal();
    
    const sDiscount = parseFloat(servicesDiscount) || 0;
    const mDiscount = parseFloat(materialsDiscount) || 0;
    const overallDiscount = parseFloat(discount) || 0;

    return Math.max(0, sTotal + mTotal - sDiscount - mDiscount - overallDiscount);
  }, [getServicesTotal, getMaterialsTotal, servicesDiscount, materialsDiscount, discount]);

  const calculateRemainingAmount = useCallback(() => {
    const total = calculateTotal();
    const paidServicesVal = parseFloat(paidServices) || 0;
    const paidMaterialsVal = parseFloat(paidMaterials) || 0;
    const paid = paidServicesVal + paidMaterialsVal;
    const remaining = Math.max(0, total - paid);
    setRemainingAmount(remaining);
    return remaining;
  }, [calculateTotal, paidServices, paidMaterials]);

  useEffect(() => {
    calculateRemainingAmount();
  }, [calculateRemainingAmount]);

  const loadProducts = async () => {
    try {
      const productsData = await getProducts(activeBranch?.id);
      const dentalTreatments = (productsData || []).map(product => ({
        ...product,
        id: product.id || 0,
        name: product.name || 'بدون اسم',
        category: product.category || 'غير مصنف',
        price: product.price || product.salePrice || 0,
        description: product.description || '',
        duration: product.duration || 30,
        requiresAssistant: product.requiresAssistant || false,
        isXrayRequired: product.isXrayRequired || false,
        medicalCode: product.medicalCode || '',
        insuranceCoverage: product.insuranceCoverage || 0,
        type: product.type || 'service',
        quantity: product.quantity || 0,
        originalQuantity: product.quantity || 0
      }));
      setProducts(dentalTreatments);
      setFilteredProducts(dentalTreatments);
    } catch (error) {
      console.error('Error loading products:', error);
      throw error;
    }
  };

  const loadCustomers = async () => {
    try {
      const customersData = await getCustomers(activeBranch?.id) || [];
      setCustomers(customersData);
      setFilteredCustomers(customersData);
    } catch (error) {
      console.error('Error loading customers:', error);
      throw error;
    }
  };

  const loadSettings = async () => {
    try {
      const settingsData = await getSettings();
      if (settingsData && Object.keys(settingsData).length > 0) {
        setSettings(settingsData);
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const loadAppointments = async () => {
    try {
      const invoices = await getInvoices(activeBranch?.id) || [];
      const appointmentsData = invoices
        .filter(inv => inv.appointmentDate || inv.status === 'scheduled')
        .map(inv => ({
          id: inv.id,
          date: inv.appointmentDate || inv.date,
          time: inv.appointmentTime || '09:00',
          patientName: inv.customerName || inv.patientName || 'مريض',
          phone: inv.patientInfo?.phone || '',
          treatment: (inv.items || [])[0]?.name || 'فحص',
          status: inv.status || 'scheduled',
          doctor: inv.doctorName || user?.displayName || 'طبيب',
          doctorId: inv.doctorId || '',
          notes: inv.medicalInstructions || '',
          createdAt: inv.date,
          invoiceNumber: inv.invoiceNumber
        }));
      setAppointments(appointmentsData);
      setFilteredAppointments(appointmentsData);
    } catch (error) {
      console.error('Error loading appointments:', error);
    }
  };

  const loadDoctors = async () => {
    try {
      const usersData = await getUsers();
      const activeBranchId = activeBranch?.id;

      // Debug: log branch IDs to understand the data
      const allDentists = (usersData || []).filter(u => u.role === 'dentist');
      console.log('[loadDoctors] activeBranchId:', activeBranchId);
      console.log('[loadDoctors] All dentists branchIds:', allDentists.map(d => ({ name: d.username, branchId: d.branchId })));

      const doctorsData = allDentists
        .filter(u => {
          // If no active branch, show all doctors
          if (!activeBranchId) return true;
          // Show doctors that belong to this branch
          return u.branchId === activeBranchId;
        })
        .map(doctor => ({
          id: doctor.id,
          name: doctor.username || doctor.displayName || 'طبيب',
          email: doctor.email || '',
          role: doctor.role,
          branchId: doctor.branchId,
          schedule: doctor.schedule || {},
          specializations: doctor.specializations || []
        }));

      console.log('[loadDoctors] Filtered doctors:', doctorsData.map(d => d.name));

      setDoctors(doctorsData);
      setFilteredDoctors(doctorsData);

      const schedules = {};
      doctorsData.forEach(doctor => {
        schedules[doctor.id] = doctor.schedule;
      });
      setDoctorSchedules(schedules);
    } catch (error) {
      console.error('Error loading doctors:', error);
    }
  };

  // ========== دالة محسّنة لتحميل الفواتير (مع حساب آخر قيمة مدفوعة) ==========
  const loadInvoices = async () => {
    try {
      const allInvoices = await getInvoices(activeBranch?.id) || [];

      // إنشاء خريطة للمدفوعات اللاحقة (للخدمات والمواد بشكل منفصل)
      const linkedPaymentsMap = new Map(); // للإجمالي
      const linkedServicesMap = new Map(); // للخدمات
      const linkedMaterialsMap = new Map(); // للمواد

      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const sum = linkedPaymentsMap.get(inv.originalInvoiceId) || 0;
          linkedPaymentsMap.set(inv.originalInvoiceId, sum + (inv.paidAmount || 0));

          const servSum = linkedServicesMap.get(inv.originalInvoiceId) || 0;
          linkedServicesMap.set(inv.originalInvoiceId, servSum + (inv.paidServices || 0));

          const matSum = linkedMaterialsMap.get(inv.originalInvoiceId) || 0;
          linkedMaterialsMap.set(inv.originalInvoiceId, matSum + (inv.paidMaterials || 0));
        }
      });

      // استبعاد الفواتير المعلقة (isPendingExport) والفواتير غير المكتملة أو ذات القيمة صفر
      const completedInvoices = allInvoices.filter(inv =>
        inv.status === 'completed' && inv.total > 0 && !inv.isDebtPayment && !inv.isPendingExport
      ).map(inv => {
        const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
        const linkedSum = linkedPaymentsMap.get(inv.id) || 0;
        const effectiveRemaining = Math.max(0, (inv.total || 0) - originalPaid - linkedSum);

        // حساب المدفوع الفعلي للخدمات والمواد (الأصلي + اللاحق)
        const actualPaidServices = (inv.paidServices || 0) + (linkedServicesMap.get(inv.id) || 0);
        const actualPaidMaterials = (inv.paidMaterials || 0) + (linkedMaterialsMap.get(inv.id) || 0);

        return {
          ...inv,
          dynamicRemaining: effectiveRemaining,
          actualPaidServices,
          actualPaidMaterials
        };
      }).sort((a, b) => new Date(b.date) - new Date(a.date)); // ترتيب من الأحدث إلى الأقدم

      setInvoices(completedInvoices);
      setFilteredInvoices(completedInvoices);
    } catch (error) {
      console.error('Error loading invoices:', error);
    }
  };
  // ========================================================================

  const loadReturnedInvoices = async () => {
    try {
      const returnedData = await getReturnedInvoices(activeBranch?.id) || [];
      setReturnedInvoices(returnedData);
    } catch (error) {
      console.error('Error loading returned invoices:', error);
    }
  };

  const addToCart = (treatment) => {
    const existingItem = cart.find(item => item.id === treatment.id);

    if (existingItem) {
      setCart(cart.map(item =>
        item.id === treatment.id
          ? { ...item, quantity: (item.quantity || 1) + 1 }
          : item
      ));
    } else {
      setCart([...cart, {
        ...treatment,
        quantity: 1,
        notes: '',
        type: treatment.type || 'service',
        originalQuantity: treatment.quantity || 0,
        toothNumber: '' // إضافة حقل السن فارغاً
      }]);
    }
  };

  const updateQuantity = (id, quantity) => {
    if (quantity <= 0) {
      removeFromCart(id);
      return;
    }

    setCart(cart.map(item =>
      item.id === id ? { ...item, quantity } : item
    ));
  };

  const removeFromCart = (id) => {
    setCart(cart.filter(item => item.id !== id));
  };

  // تحديث رقم السن لعنصر في السلة
  const updateToothNumber = (id, toothNumber) => {
    setCart(cart.map(item =>
      item.id === id ? { ...item, toothNumber } : item
    ));
  };

  const handlePatientInfoChange = (field, value) => {
    setPatientInfo(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const selectPatient = (customer) => {
    setPatientInfo({
      id: customer.id || '',
      name: customer.name || '',
      phone: customer.phone || '',
      age: customer.age || '',
      gender: customer.gender || '',
      medicalHistory: customer.medicalHistory || '',
      allergies: customer.allergies || '',
      lastVisit: customer.lastPurchaseDate || ''
    });
    setShowPatientDropdown(false);
    setShowAppointmentPatientDropdown(false);
  };

  const selectDoctor = (doctor) => {
    setSelectedDoctor(doctor.id);
    setShowDoctorDropdown(false);
    setShowAppointmentDoctorDropdown(false);
  };

  const selectDebtDoctor = (doctor) => {
    setDebtPaymentDoctor(doctor.id);
    setShowDebtDoctorDropdown(false);
  };

  const selectBank = (bank) => {
    setSelectedBankAccount(bank.id);
    setPaymentDetails(prev => ({ ...prev, bankName: bank.bankName }));
    setShowBankDropdown(false);
    setBankSearch('');
  };

  const selectDebtBank = (bank) => {
    setDebtSelectedBankAccount(bank.id);
    setDebtPaymentDetails(prev => ({ ...prev, bankName: bank.bankName }));
    setShowDebtBankDropdown(false);
    setDebtBankSearch('');
  };

  // اختيار شركة تأمين (للفاتورة الجديدة)
  const selectInsuranceCompany = (company) => {
    setPaymentDetails(prev => ({
      ...prev,
      insuranceCompany: company.companyName,
      insuranceCode: company.insuranceCode
    }));
    setShowInsuranceDropdown(false);
    setInsuranceCompanySearch('');
  };

  // اختيار شركة تأمين لتسديد الدين
  const selectDebtInsuranceCompany = (company) => {
    setDebtPaymentDetails(prev => ({
      ...prev,
      insuranceCompany: company.companyName,
      insuranceCode: company.insuranceCode
    }));
    setShowDebtInsuranceDropdown(false);
    setDebtInsuranceCompanySearch('');
  };

  const handleAddPatient = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!activeBranch?.id) {
      await showError('يرجى اختيار فرع العيادة أولاً');
      return;
    }

    if (!patientInfo.name.trim()) {
      await showError('يرجى إدخال اسم المريض');
      return;
    }

    if (!patientInfo.gender) {
      await showError('يرجى اختيار الجنس');
      return;
    }

    try {
      setIsSubmitting(true);
      const patientData = {
        name: patientInfo.name.trim(),
        phone: patientInfo.phone || '',
        email: '',
        address: '',
        age: patientInfo.age || '',
        gender: patientInfo.gender,
        medicalHistory: patientInfo.medicalHistory || '',
        allergies: patientInfo.allergies || '',
        totalPurchases: 0,
        totalSpent: 0,
        firstPurchaseDate: new Date().toISOString(),
        lastPurchaseDate: new Date().toISOString(),
        branchId: activeBranch.id,
        type: 'patient'
      };

      await addCustomer(patientData);
      await loadCustomers();

      await showSuccess('تم إضافة المريض بنجاح!');
      setShowPatientModal(false);

      setPatientInfo({
        name: '',
        phone: '',
        age: '',
        gender: '',
        medicalHistory: '',
        allergies: '',
        lastVisit: ''
      });
    } catch (error) {
      console.error('Error adding patient:', error);
      await showError('خطأ في إضافة المريض');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ========== دالة إتمام العلاج (تم إضافة التحقق من طريقة دفع التأمين) ==========
  const completeTreatment = async () => {
    if (isSubmitting) return;
    if (!patientInfo.name.trim()) {
      await showError('يرجى تحديد المريض');
      return;
    }

    if (!treatmentDate) {
      await showError('يرجى اختيار تاريخ العلاج');
      return;
    }

    if (cart.length === 0) {
      await showError('السلة فارغة');
      return;
    }

    const hasServices = cart.some(item => item.type === 'service');
    const hasMaterials = cart.some(item => item.type === 'material');

    if (hasServices && !selectedDoctor) {
      await showError('يرجى اختيار الطبيب للعلاجات');
      return;
    }

    if (selectedDoctor && !doctorCasePercentage) {
      await showError('يرجى تحديد نسبة الطبيب من هذه الحالة');
      return;
    }

    const finalDoctor = hasServices ? selectedDoctor : selectedDoctor || '';

    // التحقق من صحة المبالغ المدفوعة
    const paidServicesVal = parseFloat(paidServices) || 0;
    const paidMaterialsVal = parseFloat(paidMaterials) || 0;
    if (paidServicesVal < 0 || paidMaterialsVal < 0) {
      await showError('لا يمكن إدخال مبلغ سالب');
      return;
    }

    const total = calculateTotal();
    const paidTotal = paidServicesVal + paidMaterialsVal;
    if (paidTotal > total) {
      await showError('مجموع المدفوع لا يمكن أن يكون أكبر من الإجمالي');
      return;
    }

    // التحقق من أن المدفوع للخدمات لا يتجاوز إجمالي الخدمات
    const servicesTotal = getServicesTotal();
    const materialsTotal = getMaterialsTotal();
    if (paidServicesVal > servicesTotal) {
      await showError(`المدفوع للخدمات (${paidServicesVal}) لا يمكن أن يتجاوز إجمالي الخدمات (${servicesTotal})`);
      return;
    }
    if (paidMaterialsVal > materialsTotal) {
      await showError(`المدفوع للمواد (${paidMaterialsVal}) لا يمكن أن يتجاوز إجمالي المواد (${materialsTotal})`);
      return;
    }

    // التحقق من طريقة الدفع
    if (paymentMethod !== 'cash' && !(paymentMethod === 'insurance' && paymentDetails.insuranceSubMethod === 'cash') && !selectedBankAccount) {
      await showError('يرجى اختيار المصرف (لغير النقدي)');
      return;
    }
    if (paymentMethod === 'insurance') {
      if (!paymentDetails.insuranceCompany) {
        await showError('يرجى اختيار شركة التأمين');
        return;
      }
      if (!paymentDetails.insuranceSubMethod) {
        await showError('يرجى اختيار طريقة دفع التأمين (حوالة/شيك/بطاقة/نقدي)');
        return;
      }
    }

    try {
      setIsSubmitting(true);
      const invoiceNumber = Math.floor(100000 + Math.random() * 900000);

      let finalPatientName = patientInfo.name;
      const existingPatient = customers.find(c => c.name === patientInfo.name);

      if (!existingPatient) {
        await addCustomer({
          name: patientInfo.name,
          phone: patientInfo.phone || '',
          age: patientInfo.age || '',
          gender: patientInfo.gender || '',
          medicalHistory: patientInfo.medicalHistory || '',
          allergies: patientInfo.allergies || '',
          totalPurchases: 1,
          totalSpent: total,
          firstPurchaseDate: new Date().toISOString(),
          lastPurchaseDate: new Date().toISOString(),
          branchId: activeBranch.id,
          type: 'patient'
        });
      }

      const selectedDoctorInfo = finalDoctor ?
        (doctors.find(d => d.id === finalDoctor) || { name: user?.displayName || user?.username || 'طبيب' }) :
        { name: user?.displayName || user?.username || 'طبيب' };

      // تحديث المواعيد المرتبطة بنفس المريض (إذا كانت موجودة)
      const existingAppointments = appointments.filter(apt =>
        apt.patientName === patientInfo.name && apt.status === 'scheduled'
      );

      for (const apt of existingAppointments) {
        try {
          await updateInvoice(apt.id, { status: 'completed' });
        } catch (error) {
          console.error('Error updating appointment status:', error);
        }
      }

      // خصم المواد من المخزون
      for (const item of cart) {
        if (item.type === 'material') {
          const product = products.find(p => p.id === item.id);
          if (product) {
            const updatedQuantity = (product.quantity || 0) - (item.quantity || 1);
            await updateProduct(item.id, { ...product, quantity: Math.max(0, updatedQuantity) });
          }
        }
      }

      const paymentDetailsToSave = { ...paymentDetails };
      if (paymentMethod !== 'insurance') {
        delete paymentDetailsToSave.insuranceCompany;
        delete paymentDetailsToSave.policyNumber;
        delete paymentDetailsToSave.coveragePercentage;
        delete paymentDetailsToSave.insuranceSubMethod;
      }

      const treatmentInvoice = {
        invoiceNumber: invoiceNumber.toString(),
        date: new Date(treatmentDate).toISOString(),
        customerName: finalPatientName,
        patientName: finalPatientName,
        patientInfo: { ...patientInfo },
        doctorName: selectedDoctorInfo.name,
        doctorId: selectedDoctorInfo.id || '',
        sellerName: user?.displayName || user?.username || 'موظف',
        storeName: settings.clinicName || settings.storeName || 'عيادة الأسنان',
        phone: settings.clinicPhone || settings.phone || '',
        items: cart.map(item => ({
          id: item.id,
          name: item.name || 'علاج',
          quantity: item.quantity || 1,
          price: item.price || item.salePrice || 0,
          total: (item.price || item.salePrice || 0) * (item.quantity || 1),
          notes: item.notes || '',
          category: item.category || 'غير مصنف',
          duration: item.duration || 30,
          type: item.type || 'service',
          toothNumber: item.toothNumber || ''
        })),
        subtotal: cart.reduce((sum, item) => sum + ((item.price || item.salePrice || 0) * (item.quantity || 1)), 0),
        discount: (parseFloat(servicesDiscount) || 0) + (parseFloat(materialsDiscount) || 0) + (parseFloat(discount) || 0),
        servicesDiscount: parseFloat(servicesDiscount) || 0,
        materialsDiscount: parseFloat(materialsDiscount) || 0,
        giftDiscount: 0,
        paidServices: paidServicesVal,
        paidMaterials: paidMaterialsVal,
        paidAmount: paidTotal,
        remainingAmount: remainingAmount,
        total: total,
        paymentMethod: paymentMethod,
        bankAccountId: selectedBankAccount || null,
        paymentDetails: paymentDetailsToSave,
        insuranceCoverage: parseFloat(insuranceCoverage) || 0,
        nextAppointment: nextAppointmentDate,
        nextAppointmentTime: nextAppointmentTime,
        medicalInstructions: medicalInstructions,
        appointmentDate: nextAppointmentDate,
        appointmentTime: nextAppointmentTime,
        status: 'completed',
        invoiceType: 'dental',
        branchId: activeBranch.id,
        hasServices,
        hasMaterials,
        isDebtPayment: false,
        isPendingExport: false, // الفاتورة الجديدة ليست معلقة
        doctorCasePercentage: parseFloat(doctorCasePercentage) || 0
      };

      await addInvoice(treatmentInvoice);

      // إذا كان هناك فاتورة معلقة تم تصديرها، نقوم بحذفها الآن
      if (exportingInvoiceId) {
        await deleteInvoice(exportingInvoiceId);
        setExportingInvoiceId(null);
      }

      printDentalInvoice(treatmentInvoice);

      setCart([]);
      setPatientInfo({
        name: '',
        phone: '',
        age: '',
        gender: '',
        medicalHistory: '',
        allergies: '',
        lastVisit: ''
      });
      setDiscount('');
      setServicesDiscount('');
      setMaterialsDiscount('');
      setPaidServices('');
      setPaidMaterials('');
      setInsuranceCoverage('');
      setTreatmentDate('');
      setNextAppointmentDate('');
      setNextAppointmentTime('09:00');
      setMedicalInstructions('');
      setSelectedDoctor('');
      setDoctorCasePercentage('');
      setSelectedBankAccount('');
      setPaymentDetails({
        cardNumber: '',
        cardType: '',
        bankName: '',
        checkNumber: '',
        transferNumber: '',
        insuranceCompany: '',
        policyNumber: '',
        coveragePercentage: '',
        insuranceSubMethod: ''
      });

      await showSuccess('تم تسجيل العلاج بنجاح وطباعة الفاتورة!');

      await loadProducts();
      await loadCustomers();
      await loadAppointments();
      await loadDebtInvoices();
      await loadInvoices();
      await loadDoctorNotifications(); // تحديث الإشعارات (سيتم إزالة الفاتورة المحذوفة)

    } catch (error) {
      console.error('Error completing treatment:', error);
      await showError('خطأ في تسجيل العلاج');
    } finally {
      setIsSubmitting(false);
    }
  };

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

  const getPaymentMethodDetailsText = (details) => {
    if (!details) return '';
    let text = '';
    if (details.bankName) text += `المصرف: ${details.bankName} | `;
    if (details.cardNumber) text += `رقم البطاقة: ${details.cardNumber} | `;
    if (details.cardType) text += `نوع البطاقة: ${details.cardType} | `;
    if (details.checkNumber) text += `رقم الشيك: ${details.checkNumber} | `;
    if (details.transferNumber) text += `رقم الحوالة: ${details.transferNumber} | `;
    if (details.insuranceCompany) text += `شركة التأمين: ${details.insuranceCompany} | `;
    if (details.policyNumber) text += `رقم البوليصة: ${details.policyNumber} | `;
    if (details.coveragePercentage) text += `نسبة التغطية: ${details.coveragePercentage}% | `;
    if (details.insuranceSubMethod) {
      let subMethodText = '';
      if (details.insuranceSubMethod === 'transfer') subMethodText = 'حوالة';
      else if (details.insuranceSubMethod === 'check') subMethodText = 'شيك';
      else if (details.insuranceSubMethod === 'card') subMethodText = 'بطاقة';
      else if (details.insuranceSubMethod === 'cash') subMethodText = 'نقدي';
      text += `طريقة دفع التأمين: ${subMethodText} | `;
    }
    return text.slice(0, -3);
  };

  // دالة مساعدة لتنسيق أرقام الأسنان للطباعة (تبقى كما هي لأنها مخزنة بالصيغة المطلوبة)
  const formatToothNumberForPrint = (toothNumberStr) => {
    if (!toothNumberStr) return '—';
    if (toothNumberStr === 'all') return 'كل الأسنان';
    return toothNumberStr; // نعرضها مباشرة لأنها مخزنة بالصيغة المطلوبة
  };

  // ========== دالة طباعة فاتورة العلاج (معدلة لعرض الباقي في بطاقة بجانب بطاقة طريقة الدفع) ==========
  const printDentalInvoice = (invoice) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const currency = settings.currency || 'د.ل';
    const clinicName = invoice.storeName || settings.clinicName || 'عيادة الأسنان';
    const clinicPhone = invoice.phone || settings.clinicPhone || '';
    const doctorName = invoice.doctorName || 'طبيب';
    const sellerName = invoice.sellerName || 'موظف';

    // حساب إجمالي الخدمات والمواد (مع الخصم)
    const rawServicesTotal = invoice.items?.filter(i => i.type === 'service').reduce((sum, i) => sum + (i.total || 0), 0) || 0;
    const rawMaterialsTotal = invoice.items?.filter(i => i.type === 'material').reduce((sum, i) => sum + (i.total || 0), 0) || 0;
    const rawSubtotal = rawServicesTotal + rawMaterialsTotal;
    const invoiceDiscount = parseFloat(invoice.discount) || 0;
    const sDiscount = rawSubtotal > 0 ? (rawServicesTotal / rawSubtotal) * invoiceDiscount : 0;
    const mDiscount = rawSubtotal > 0 ? (rawMaterialsTotal / rawSubtotal) * invoiceDiscount : 0;
    const servicesTotal = Math.max(0, rawServicesTotal - sDiscount);
    const materialsTotal = Math.max(0, rawMaterialsTotal - mDiscount);

    // حساب الباقي
    const paidServices = invoice.paidServices || 0;
    const paidMaterials = invoice.paidMaterials || 0;
    const remainingServices = Math.max(0, servicesTotal - paidServices);
    const remainingMaterials = Math.max(0, materialsTotal - paidMaterials);
    const remainingTotal = remainingServices + remainingMaterials;

    // تحديد ما إذا كان هناك خدمات ومواد معاً
    const hasBoth = servicesTotal > 0 && materialsTotal > 0;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>فاتورة علاج الأسنان - ${invoice.invoiceNumber}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.5cm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.4;
            font-size: 13px;
          }
          .invoice-container {
            max-width: 100%;
            margin: 0 auto;
            border: 2px solid #4a90e2;
            padding: 20px;
            border-radius: 8px;
            min-height: 14cm; /* Roughly half A4 */
          }
          .header { 
            text-align: center; 
            margin-bottom: 15px;
            padding: 15px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 6px;
          }
          .header h2 { font-size: 22px; margin-bottom: 5px; }
          .header h3 { font-size: 18px; margin-bottom: 5px; }
          .header p { font-size: 13px; margin: 2px 0; }
          .info-section {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 10px;
            margin-bottom: 15px;
          }
          .info-card {
            background: #f8f9fa;
            padding: 10px;
            border-radius: 6px;
            border-right: 4px solid #4a90e2;
            border-top: 1px solid #dee2e6;
            border-bottom: 1px solid #dee2e6;
            border-left: 1px solid #dee2e6;
          }
          .info-card h4 {
            color: #4a90e2;
            margin-bottom: 8px;
            font-size: 14px;
            border-bottom: 2px solid #4a90e2;
            padding-bottom: 4px;
          }
          .info-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 4px;
            font-size: 12px;
          }
          .info-label { color: #666; font-weight: bold; }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 10px 0;
            font-size: 12px;
            border: 1px solid #dee2e6;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 8px 6px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-size: 13px;
            font-weight: bold;
          }
          .summary-section {
            background: #f8f9fa;
            padding: 12px;
            margin: 10px 0;
            border-radius: 6px;
            border: 2px solid #ff6b35;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
            gap: 10px;
          }
          .summary-item {
            background: white;
            padding: 8px;
            border-radius: 4px;
            text-align: center;
            border: 1px solid #ddd;
          }
          .summary-item .label {
            color: #666;
            font-size: 11px;
            margin-bottom: 4px;
            display: block;
          }
          .summary-item .value {
            font-size: 14px;
            font-weight: bold;
            color: #4a90e2;
          }
          .summary-item.total .value { color: #ff6b35; font-size: 16px; }
          .instructions {
            background: #e8f4fd;
            padding: 10px;
            border-radius: 6px;
            margin: 10px 0;
            font-size: 12px;
            border: 1px solid #4a90e2;
          }
          .footer {
            margin-top: 20px;
            padding-top: 10px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 11px;
          }
          .payment-details {
            background: #fff3cd;
            padding: 10px;
            border-radius: 6px;
            margin: 10px 0;
            font-size: 12px;
            border-right: 4px solid #ffc107;
          }
          .remaining-box {
            background: #fff3cd;
            padding: 8px;
            border-radius: 6px;
            margin-top: 8px;
            font-size: 13px;
            border-right: 4px solid #ffc107;
          }
          .remaining-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 4px;
          }
          .remaining-label {
            font-weight: bold;
            color: #856404;
          }
          .remaining-value {
            font-weight: bold;
            color: #856404;
          }
          .payment-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 15px;
            margin: 10px 0;
          }
          .payment-grid > div {
            background: #f8f9fa;
            padding: 12px;
            border-radius: 8px;
            border: 1.5px solid #4a90e2;
          }
          .payment-grid h5 {
            font-size: 14px;
            margin-bottom: 8px;
            color: #4a90e2;
            border-bottom: 2px solid #4a90e2;
            padding-bottom: 4px;
          }
          @media print {
            body { padding: 0.5cm; font-size: 13px; }
            .invoice-container { border: 2px solid #ddd; padding: 15px; box-shadow: none; }
            @page {
              margin: 1cm;
              size: A4 portrait;
            }
          }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <div class="header">
            <h2>${clinicName}</h2>
            <h3>فاتورة العلاج الطبي</h3>
            <p>فاتورة رقم: ${invoice.invoiceNumber}</p>
            <p>التاريخ: ${new Date(invoice.date).toLocaleDateString('ar-LY')}</p>
          </div>
          
          <div class="info-section">
            <div class="info-card">
              <h4>معلومات العيادة</h4>
              <div class="info-row"><span class="info-label">الهاتف:</span> ${clinicPhone}</div>
              ${settings.clinicAddress ? `<div class="info-row"><span class="info-label">العنوان:</span> ${settings.clinicAddress}</div>` : ''}
            </div>
            
            <div class="info-card">
              <h4>الطاقم الطبي</h4>
              <div class="info-row"><span class="info-label">الطبيب:</span> ${doctorName}</div>
              <div class="info-row"><span class="info-label">الموظف:</span> ${sellerName}</div>
            </div>
            
            <div class="info-card">
              <h4>معلومات المريض</h4>
              <div class="info-row"><span class="info-label">الاسم:</span> ${invoice.patientName}</div>
              ${invoice.patientInfo?.phone ? `<div class="info-row"><span class="info-label">الهاتف:</span> ${invoice.patientInfo.phone}</div>` : ''}
              ${invoice.patientInfo?.age ? `<div class="info-row"><span class="info-label">العمر:</span> ${invoice.patientInfo.age}</div>` : ''}
              ${invoice.patientInfo?.gender ? `<div class="info-row"><span class="info-label">الجنس:</span> ${invoice.patientInfo.gender === 'male' ? 'ذكر' : (invoice.patientInfo.gender === 'female' ? 'أنثى' : invoice.patientInfo.gender)}</div>` : ''}
            </div>
          </div>
          
          <div class="info-card">
            <h4>العلاجات والمواد المقدمة</h4>
            <table>
              <thead>
                <tr>
                  <th>النوع</th>
                  <th>الاسم</th>
                  <th>السن</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                ${(invoice.items || []).map(item => `
                  <tr>
                    <td>${item.type === 'material' ? 'مادة' : 'خدمة'}</td>
                    <td>${item.name}</td>
                    <td>${formatToothNumberForPrint(item.toothNumber) || '—'}</td>
                    <td>${item.quantity}</td>
                    <td>${(item.price || 0).toFixed(2)} ${currency}</td>
                    <td>${((item.price || 0) * (item.quantity || 1)).toFixed(2)} ${currency}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          
          <div class="payment-grid">
            <!-- بطاقة طريقة الدفع -->
            <div>
              <h5>💳 طريقة الدفع</h5>
              <div class="info-row"><span class="info-label">الطريقة:</span> ${getPaymentMethodText(invoice.paymentMethod)}</div>
              ${invoice.paymentMethod !== 'cash' && invoice.paymentDetails ? `
                ${invoice.paymentDetails.bankName ? `<div class="info-row"><span class="info-label">المصرف:</span> ${invoice.paymentDetails.bankName}</div>` : ''}
                ${invoice.paymentDetails.cardNumber ? `<div class="info-row"><span class="info-label">رقم البطاقة:</span> ${invoice.paymentDetails.cardNumber}</div>` : ''}
                ${invoice.paymentDetails.cardType ? `<div class="info-row"><span class="info-label">نوع البطاقة:</span> ${invoice.paymentDetails.cardType}</div>` : ''}
                ${invoice.paymentDetails.checkNumber ? `<div class="info-row"><span class="info-label">رقم الشيك:</span> ${invoice.paymentDetails.checkNumber}</div>` : ''}
                ${invoice.paymentDetails.transferNumber ? `<div class="info-row"><span class="info-label">رقم الحوالة:</span> ${invoice.paymentDetails.transferNumber}</div>` : ''}
                ${invoice.paymentDetails.insuranceCompany ? `<div class="info-row"><span class="info-label">شركة التأمين:</span> ${invoice.paymentDetails.insuranceCompany} ✔️</div>` : ''}
                ${invoice.paymentDetails.policyNumber ? `<div class="info-row"><span class="info-label">رقم البوليصة:</span> ${invoice.paymentDetails.policyNumber}</div>` : ''}
                ${invoice.paymentDetails.coveragePercentage ? `<div class="info-row"><span class="info-label">نسبة التغطية:</span> ${invoice.paymentDetails.coveragePercentage}%</div>` : ''}
                ${invoice.paymentDetails.insuranceSubMethod ? `
                  <div class="info-row"><span class="info-label">طريقة دفع التأمين:</span> ${invoice.paymentDetails.insuranceSubMethod === 'transfer' ? 'حوالة' :
            invoice.paymentDetails.insuranceSubMethod === 'check' ? 'شيك' :
              invoice.paymentDetails.insuranceSubMethod === 'card' ? 'بطاقة' :
                invoice.paymentDetails.insuranceSubMethod === 'cash' ? 'نقدي' : ''
          }</div>
                ` : ''}
              ` : ''}
            </div>
            
            <!-- بطاقة الباقي -->
            <div>
              <h5>📊 تفاصيل الباقي</h5>
              ${hasBoth ? `
                <div class="remaining-row">
                  <span class="remaining-label">باقي الخدمات:</span>
                  <span class="remaining-value">${remainingServices.toFixed(2)} ${currency}</span>
                </div>
                <div class="remaining-row">
                  <span class="remaining-label">باقي المواد:</span>
                  <span class="remaining-value">${remainingMaterials.toFixed(2)} ${currency}</span>
                </div>
                <div class="remaining-row">
                  <span class="remaining-label">إجمالي الباقي:</span>
                  <span class="remaining-value">${remainingTotal.toFixed(2)} ${currency}</span>
                </div>
              ` : `
                <div class="remaining-row">
                  <span class="remaining-label">الباقي:</span>
                  <span class="remaining-value">${remainingTotal.toFixed(2)} ${currency}</span>
                </div>
              `}
              <hr style="margin: 2px 0; border: 0.5px dashed #ffc107;">
              <div class="remaining-row">
                <span class="remaining-label">المبلغ الأصلي:</span>
                <span class="remaining-value">${(invoice.total || 0).toFixed(2)} ${currency}</span>
              </div>
              <div class="remaining-row">
                <span class="remaining-label">آخر قيمة مدفوعة:</span>
                <span class="remaining-value">${(invoice.paidAmount || 0).toFixed(2)} ${currency}</span>
              </div>
            </div>
          </div>
          
          <div class="summary-section">
            <div class="summary-grid">
              <div class="summary-item">
                <span class="label">المجموع الفرعي</span>
                <span class="value">${(invoice.subtotal || 0).toFixed(2)} ${currency}</span>
              </div>
              ${invoice.discount > 0 ? `
              <div class="summary-item">
                <span class="label">الخصم</span>
                <span class="value">-${(invoice.discount || 0).toFixed(2)} ${currency}</span>
              </div>
              ` : ''}
              <div class="summary-item total">
                <span class="label">الإجمالي النهائي</span>
                <span class="value">${(invoice.total || 0).toFixed(2)} ${currency}</span>
              </div>
              <div class="summary-item">
                <span class="label">مدفوع الخدمات</span>
                <span class="value">${(invoice.paidServices || 0).toFixed(2)} ${currency}</span>
              </div>
              <div class="summary-item">
                <span class="label">مدفوع المواد</span>
                <span class="value">${(invoice.paidMaterials || 0).toFixed(2)} ${currency}</span>
              </div>
            </div>
          </div>
          
          ${invoice.nextAppointment ? `
          <div class="instructions">
            <strong>⏰ موعد المتابعة:</strong> ${new Date(invoice.nextAppointment).toLocaleDateString('ar-LY')} - ${invoice.nextAppointmentTime}
          </div>
          ` : ''}
          
          ${invoice.medicalInstructions ? `
          <div class="instructions">
            <strong>📋 التعليمات الطبية:</strong> ${invoice.medicalInstructions}
          </div>
          ` : ''}
          
          <div class="footer">
            <p><strong>شكراً لزيارتكم عيادتنا</strong></p>
            <p>للحالات الطارئة: ${clinicPhone || '0916799885'}</p>
            <p style="color: #4a90e2; font-weight: bold; margin-top: 6px;">
              🦷 العناية بأسنانكم هي أولويتنا 🦷
            </p>
          </div>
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
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };
  // =========================================================================

  // ========== دالة طباعة إيصال تسديد الدين (معدلة لاستقبال التفاصيل المفصلة وإضافة بطاقة للباقي) ==========
  const printDebtPaymentReceipt = (debtPaymentInvoice) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const currency = settings.currency || 'د.ل';
    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const paymentDoctorName = debtPaymentInvoice.doctorName;
    const sellerName = debtPaymentInvoice.sellerName;
    const selectedBank = bankAccounts.find(b => b.id === debtPaymentInvoice.bankAccountId);

    // الحقول الجديدة
    const newRemainingServices = debtPaymentInvoice.newRemainingServices || 0;
    const newRemainingMaterials = debtPaymentInvoice.newRemainingMaterials || 0;
    const hasServices = debtPaymentInvoice.hasServices;
    const hasMaterials = debtPaymentInvoice.hasMaterials;
    const hasBoth = hasServices && hasMaterials;
    const originalTotal = debtPaymentInvoice.originalTotal || 0;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>إيصال تسديد دين - ${debtPaymentInvoice.originalInvoiceNumber}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.3cm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.2;
            font-size: 9px;
          }
          .receipt-container {
            max-width: 100%;
            margin: 0 auto;
            border: 1px solid #ddd;
            padding: 6px;
            border-radius: 4px;
          }
          .header { 
            text-align: center; 
            margin-bottom: 6px;
            padding: 6px;
            background: linear-gradient(135deg, #28a745 0%, #20c997 100%);
            color: white;
            border-radius: 4px;
          }
          .header h2 { font-size: 13px; margin-bottom: 2px; }
          .header h3 { font-size: 11px; margin-bottom: 3px; }
          .header p { font-size: 8px; margin: 1px 0; }
          .info-section { margin-bottom: 6px; }
          .info-card {
            background: #f8f9fa;
            padding: 4px;
            border-radius: 3px;
            border-right: 2px solid #28a745;
            margin-bottom: 4px;
          }
          .info-card h4 {
            color: #28a745;
            margin-bottom: 3px;
            font-size: 9px;
            border-bottom: 1px solid #28a745;
            padding-bottom: 2px;
          }
          .info-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 1px;
            font-size: 7px;
          }
          .info-label { color: #666; font-weight: bold; }
          .payment-details {
            background: #d4edda;
            padding: 6px;
            margin: 4px 0;
            border-radius: 4px;
            border: 1px solid #28a745;
          }
          .payment-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 2px;
            font-size: 8px;
          }
          .payment-label { color: #155724; font-weight: bold; }
          .payment-value { color: #155724; font-weight: bold; font-size: 9px; }
          .amount-box {
            background: white;
            padding: 4px;
            border-radius: 3px;
            text-align: center;
            border: 1px solid #28a745;
            margin: 4px 0;
          }
          .amount-box .label {
            color: #666;
            font-size: 7px;
            margin-bottom: 2px;
            display: block;
          }
          .amount-box .value {
            font-size: 12px;
            font-weight: bold;
            color: #28a745;
          }
          .footer {
            margin-top: 6px;
            padding-top: 4px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 6px;
          }
          .signature {
            margin-top: 8px;
            padding-top: 4px;
            border-top: 1px dashed #dee2e6;
            text-align: center;
          }
          .treatment-details {
            background: #fff3cd;
            padding: 4px;
            border-radius: 3px;
            margin: 4px 0;
            border: 1px solid #ffc107;
          }
          .treatment-details h5 {
            color: #856404;
            font-size: 8px;
            margin-bottom: 3px;
            border-bottom: 1px solid #ffc107;
            padding-bottom: 2px;
          }
          .bank-details {
            background: #e2f3e4;
            padding: 4px;
            border-radius: 3px;
            margin: 4px 0;
            border-right: 2px solid #1e7e34;
            font-size: 7px;
          }
          .remaining-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 2px;
          }
          .payment-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
            margin: 4px 0;
          }
          .payment-grid > div {
            background: #f8f9fa;
            padding: 6px;
            border-radius: 4px;
            border: 1px solid #28a745;
          }
          .payment-grid h5 {
            font-size: 8px;
            margin-bottom: 4px;
            color: #28a745;
            border-bottom: 1px solid #28a745;
            padding-bottom: 2px;
          }
          @media print {
            body { padding: 0.2cm; font-size: 8px; }
            .receipt-container { border: none; padding: 3px; }
            @page {
              margin: 0.2cm;
              size: A5 portrait;
            }
          }
        </style>
      </head>
      <body>
        <div class="receipt-container">
          <div class="header">
            <h2>${clinicName}</h2>
            <h3>إيصال تسديد دين</h3>
            <p>رقم فاتورة التسديد: ${debtPaymentInvoice.invoiceNumber}</p>
            <p>رقم الفاتورة الأصلية: ${debtPaymentInvoice.originalInvoiceNumber}</p>
            <p>تاريخ التسديد: ${new Date(debtPaymentInvoice.date).toLocaleDateString('ar-LY')}</p>
          </div>
          
          <div class="info-section">
            <div class="info-card">
              <h4>معلومات العيادة</h4>
              <div class="info-row"><span class="info-label">الهاتف:</span> ${clinicPhone}</div>
              ${settings.clinicAddress ? `<div class="info-row"><span class="info-label">العنوان:</span> ${settings.clinicAddress}</div>` : ''}
            </div>
            
            <div class="info-card">
              <h4>معلومات المريض</h4>
              <div class="info-row"><span class="info-label">الاسم:</span> ${debtPaymentInvoice.customerName}</div>
              ${debtPaymentInvoice.patientInfo?.phone ? `<div class="info-row"><span class="info-label">الهاتف:</span> ${debtPaymentInvoice.patientInfo.phone}</div>` : ''}
              <div class="info-row"><span class="info-label">رقم الفاتورة الأصلية:</span> ${debtPaymentInvoice.originalInvoiceNumber}</div>
            </div>

            <div class="info-card">
              <h4>طاقم العمل</h4>
              <div class="info-row"><span class="info-label">الطبيب المسدد:</span> ${paymentDoctorName}</div>
              <div class="info-row"><span class="info-label">الموظف:</span> ${sellerName}</div>
            </div>
          </div>
          
          ${selectedBank || debtPaymentInvoice.paymentDetails ? `
          <div class="bank-details">
            <strong>تفاصيل الدفع والمصرف:</strong><br>
            ${selectedBank ? `المصرف: ${selectedBank.bankName} - ${selectedBank.accountNumber}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.bankName ? `اسم المصرف: ${debtPaymentInvoice.paymentDetails.bankName}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.cardNumber ? `رقم البطاقة: ${debtPaymentInvoice.paymentDetails.cardNumber}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.cardType ? `نوع البطاقة: ${debtPaymentInvoice.paymentDetails.cardType}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.checkNumber ? `رقم الشيك: ${debtPaymentInvoice.paymentDetails.checkNumber}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.transferNumber ? `رقم الحوالة: ${debtPaymentInvoice.paymentDetails.transferNumber}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.insuranceCompany ? `شركة التأمين: ${debtPaymentInvoice.paymentDetails.insuranceCompany} ✔️<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.policyNumber ? `رقم البوليصة: ${debtPaymentInvoice.paymentDetails.policyNumber}<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.coveragePercentage ? `نسبة التغطية: ${debtPaymentInvoice.paymentDetails.coveragePercentage}%<br>` : ''}
            ${debtPaymentInvoice.paymentDetails?.insuranceSubMethod ? `
              طريقة دفع التأمين: ${debtPaymentInvoice.paymentDetails.insuranceSubMethod === 'transfer' ? 'حوالة' :
            debtPaymentInvoice.paymentDetails.insuranceSubMethod === 'check' ? 'شيك' :
              debtPaymentInvoice.paymentDetails.insuranceSubMethod === 'card' ? 'بطاقة' :
                debtPaymentInvoice.paymentDetails.insuranceSubMethod === 'cash' ? 'نقدي' : ''
          }<br>
            ` : ''}
          </div>
          ` : ''}
          
          <div class="payment-grid">
            <!-- بطاقة تفاصيل التسديد -->
            <div>
              <h5>💰 تفاصيل التسديد</h5>
              <div class="amount-box">
                <span class="label">إجمالي مبلغ التسديد</span>
                <span class="value">${debtPaymentInvoice.paidAmount.toFixed(2)} ${currency}</span>
              </div>
              
              <div class="payment-row">
                <span class="payment-label">المدفوع للخدمات:</span>
                <span class="payment-value">${(debtPaymentInvoice.paidServices || 0).toFixed(2)} ${currency}</span>
              </div>
              <div class="payment-row">
                <span class="payment-label">المدفوع للمواد:</span>
                <span class="payment-value">${(debtPaymentInvoice.paidMaterials || 0).toFixed(2)} ${currency}</span>
              </div>
              
              <div class="payment-row">
                <span class="payment-label">طريقة الدفع:</span>
                <span class="payment-value">${getPaymentMethodText(debtPaymentInvoice.paymentMethod)}</span>
              </div>
            </div>
            
            <!-- بطاقة الباقي بعد التسديد -->
            <div>
              <h5>📊 الباقي بعد التسديد</h5>
              ${hasBoth ? `
                <div class="remaining-row">
                  <span class="payment-label">باقي الخدمات:</span>
                  <span class="payment-value">${newRemainingServices.toFixed(2)} ${currency}</span>
                </div>
                <div class="remaining-row">
                  <span class="payment-label">باقي المواد:</span>
                  <span class="payment-value">${newRemainingMaterials.toFixed(2)} ${currency}</span>
                </div>
                <div class="remaining-row">
                  <span class="payment-label">إجمالي الباقي:</span>
                  <span class="payment-value">${(newRemainingServices + newRemainingMaterials).toFixed(2)} ${currency}</span>
                </div>
              ` : `
                <div class="remaining-row">
                  <span class="payment-label">الباقي:</span>
                  <span class="payment-value">${(debtPaymentInvoice.remainingAmountBeforePayment - debtPaymentInvoice.paidAmount).toFixed(2)} ${currency}</span>
                </div>
              `}
              <hr style="margin: 2px 0; border: 0.5px dashed #28a745;">
              <div class="remaining-row">
                <span class="payment-label">المبلغ الأصلي:</span>
                <span class="payment-value">${originalTotal.toFixed(2)} ${currency}</span>
              </div>
              <div class="remaining-row">
                <span class="payment-label">المدفوع سابقاً:</span>
                <span class="payment-value">${(originalTotal - debtPaymentInvoice.remainingAmountBeforePayment).toFixed(2)} ${currency}</span>
              </div>
            </div>
          </div>
          
          <div class="signature">
            <p style="margin-bottom: 8px;">__________________________</p>
            <p>توقيع الموظف: ${sellerName}</p>
            <p>الطبيب المسدد: ${paymentDoctorName}</p>
          </div>
          
          <div class="footer">
            <p><strong>شكراً لتعاونكم</strong></p>
            <p>للحالات الطارئة: ${clinicPhone || '0916799885'}</p>
            <p style="color: #28a745; font-weight: bold; margin-top: 4px;">
              🦷 العناية بأسنانكم هي أولويتنا 🦷
            </p>
          </div>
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
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };
  // =========================================================================

  const printDoctorSchedules = (doctorId = null) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    let doctorsToPrint = doctors;
    if (doctorId) {
      doctorsToPrint = doctors.filter(d => d.id === doctorId);
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>جداول مواعيد الأطباء</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.3cm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.2;
            font-size: 9px;
          }
          .header { 
            text-align: center; 
            margin-bottom: 6px;
            padding: 6px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 4px;
          }
          .header h2 { font-size: 13px; margin-bottom: 2px; }
          .header h3 { font-size: 11px; margin-bottom: 3px; }
          .header p { font-size: 8px; margin: 1px 0; }
          .doctor-card {
            background: #f8f9fa;
            padding: 4px;
            margin-bottom: 6px;
            border-radius: 3px;
            border-right: 2px solid #4a90e2;
            page-break-inside: avoid;
          }
          .doctor-card h3 {
            color: #4a90e2;
            margin-bottom: 3px;
            font-size: 10px;
            border-bottom: 1px solid #4a90e2;
            padding-bottom: 2px;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 4px 0;
            font-size: 8px;
            border: 1px solid #dee2e6;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 3px 2px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-size: 8px;
          }
          .active-day { background-color: #d4edda !important; }
          .inactive-day { background-color: #f8d7da !important; }
          .footer {
            margin-top: 6px;
            padding-top: 4px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 6px;
          }
          @media print {
            body { padding: 0.2cm; font-size: 8px; }
            @page {
              margin: 0.2cm;
              size: A5 portrait;
            }
            table { font-size: 7px; }
            th, td { padding: 2px 1px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>عيادة الأسنان</h2>
          <h3>جداول مواعيد الأطباء</h3>
          <p>تاريخ الطباعة: ${new Date().toLocaleDateString('ar-LY')}</p>
          <p>عدد الأطباء: ${doctorsToPrint.length}</p>
        </div>
        
        ${doctorsToPrint.map(doctor => {
      const schedule = doctorSchedules[doctor.id] || {};
      return `
            <div class="doctor-card">
              <h3>الدكتور: ${doctor.name}</h3>
              <table>
                <thead>
                  <tr>
                    <th>اليوم</th>
                    <th>الحالة</th>
                    <th>من</th>
                    <th>إلى</th>
                  </tr>
                </thead>
                <tbody>
                  ${Object.entries(schedule).map(([day, daySchedule]) => `
                    <tr class="${daySchedule.active ? 'active-day' : 'inactive-day'}">
                      <td>${arabicDays[day] || day}</td>
                      <td>${daySchedule.active ? 'نشط' : 'غير نشط'}</td>
                      <td>${daySchedule.active ? daySchedule.from : '-'}</td>
                      <td>${daySchedule.active ? daySchedule.to : '-'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
    }).join('')}
        
        <div class="footer">
          <p>تم إنشاء هذا التقرير بواسطة نظام إدارة عيادة الأسنان</p>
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
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const printDebtReport = (type = 'unpaid') => {
    const invoices = type === 'unpaid' ? filteredDebtInvoices : paidDebtInvoices;
    const title = type === 'unpaid' ? 'تقرير الديون غير المسددة' : 'تقرير الديون المسددة';

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const currency = settings.currency || 'د.ل';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>${title}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.3cm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.2;
            font-size: 9px;
          }
          .header { 
            text-align: center; 
            margin-bottom: 6px;
            padding: 6px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 4px;
          }
          .header h2 { font-size: 13px; margin-bottom: 2px; }
          .header h3 { font-size: 11px; margin-bottom: 3px; }
          .header p { font-size: 8px; margin: 1px 0; }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 4px 0;
            font-size: 8px;
            border: 1px solid #dee2e6;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 3px 2px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-size: 8px;
          }
          .total-row {
            background-color: #ff6b35 !important;
            color: white;
            font-weight: bold;
          }
          .footer {
            margin-top: 6px;
            padding-top: 4px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 6px;
          }
          @media print {
            body { padding: 0.2cm; font-size: 8px; }
            @page {
              margin: 0.2cm;
              size: A5 landscape;
            }
            table { font-size: 7px; }
            th, td { padding: 2px 1px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>عيادة الأسنان</h2>
          <h3>${title}</h3>
          <p>تاريخ الطباعة: ${new Date().toLocaleDateString('ar-LY')}</p>
          <p>عدد السجلات: ${invoices.length}</p>
        </div>
        
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>اسم المريض</th>
              <th>رقم الهاتف</th>
              <th>الطبيب</th>
              <th>التاريخ</th>
              <th>الإجمالي</th>
              <th>مدفوع الخدمات</th>
              <th>مدفوع المواد</th>
              <th>المتبقي</th>
              ${type === 'unpaid' ? '<th>باقي خدمات</th><th>باقي مواد</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${invoices.map((invoice, index) => `
              <tr>
                <td>${index + 1}</td>
                <td>${invoice.customerName}</td>
                <td>${invoice.patientInfo?.phone || 'غير مسجل'}</td>
                <td>${invoice.doctorName}</td>
                <td>${new Date(invoice.date).toLocaleDateString('ar-LY')}</td>
                <td>${(invoice.total || 0).toFixed(2)} ${currency}</td>
                <td>${(invoice.paidServices || 0).toFixed(2)} ${currency}</td>
                <td>${(invoice.paidMaterials || 0).toFixed(2)} ${currency}</td>
                <td>${(invoice.remainingAmount || 0).toFixed(2)} ${currency}</td>
                ${type === 'unpaid' ? `
                  <td>${(invoice.remainingServices || 0).toFixed(2)} ${currency}</td>
                  <td>${(invoice.remainingMaterials || 0).toFixed(2)} ${currency}</td>
                ` : ''}
              </tr>
            `).join('')}
            <tr class="total-row">
              <td colspan="5">المجموع</td>
              <td>${invoices.reduce((sum, inv) => sum + (inv.total || 0), 0).toFixed(2)} ${currency}</td>
              <td>${invoices.reduce((sum, inv) => sum + (inv.paidServices || 0), 0).toFixed(2)} ${currency}</td>
              <td>${invoices.reduce((sum, inv) => sum + (inv.paidMaterials || 0), 0).toFixed(2)} ${currency}</td>
              <td>${invoices.reduce((sum, inv) => sum + (inv.remainingAmount || 0), 0).toFixed(2)} ${currency}</td>
              ${type === 'unpaid' ? `
                <td>${invoices.reduce((sum, inv) => sum + (inv.remainingServices || 0), 0).toFixed(2)} ${currency}</td>
                <td>${invoices.reduce((sum, inv) => sum + (inv.remainingMaterials || 0), 0).toFixed(2)} ${currency}</td>
              ` : ''}
            </tr>
          </tbody>
        </table>
        
        <div class="footer">
          <p>تم إنشاء هذا التقرير بواسطة نظام إدارة عيادة الأسنان</p>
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
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const printReturnReceipt = (returnInvoice) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const currency = settings.currency || 'د.ل';
    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';

    const hasDebt = returnInvoice.originalPaidAmount < returnInvoice.originalTotalAmount;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>إيصال إرجاع - ${returnInvoice.returnNumber}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.3cm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.2;
            font-size: 9px;
          }
          .receipt-container {
            max-width: 100%;
            margin: 0 auto;
            border: 1px solid #ddd;
            padding: 6px;
            border-radius: 4px;
          }
          .header { 
            text-align: center; 
            margin-bottom: 6px;
            padding: 6px;
            background: linear-gradient(135deg, #6f42c1 0%, #5a3796 100%);
            color: white;
            border-radius: 4px;
          }
          .header h2 { font-size: 13px; margin-bottom: 2px; }
          .header h3 { font-size: 11px; margin-bottom: 3px; }
          .header p { font-size: 8px; margin: 1px 0; }
          .info-section { margin-bottom: 6px; }
          .info-card {
            background: #f8f9fa;
            padding: 4px;
            border-radius: 3px;
            border-right: 2px solid #6f42c1;
            margin-bottom: 4px;
          }
          .info-card h4 {
            color: #6f42c1;
            margin-bottom: 3px;
            font-size: 9px;
            border-bottom: 1px solid #6f42c1;
            padding-bottom: 2px;
          }
          .info-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 1px;
            font-size: 7px;
          }
          .info-label { color: #666; font-weight: bold; }
          .return-details {
            background: #e8d6ff;
            padding: 6px;
            margin: 4px 0;
            border-radius: 4px;
            border: 1px solid #6f42c1;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 4px 0;
            font-size: 7px;
            border: 1px solid #dee2e6;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 3px 2px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #6f42c1 0%, #5a3796 100%);
            color: white;
            font-size: 8px;
          }
          .total-box {
            background: white;
            padding: 4px;
            border-radius: 3px;
            text-align: center;
            border: 1px solid #6f42c1;
            margin: 4px 0;
          }
          .total-box .label {
            color: #666;
            font-size: 7px;
            margin-bottom: 2px;
            display: block;
          }
          .total-box .value {
            font-size: 12px;
            font-weight: bold;
            color: #6f42c1;
          }
          .footer {
            margin-top: 6px;
            padding-top: 4px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 6px;
          }
          .signature {
            margin-top: 8px;
            padding-top: 4px;
            border-top: 1px dashed #dee2e6;
            text-align: center;
          }
          .note {
            background: #fff3cd;
            padding: 4px;
            border-radius: 3px;
            margin: 4px 0;
            border: 1px solid #ffc107;
            font-size: 7px;
          }
          @media print {
            body { padding: 0.2cm; font-size: 8px; }
            .receipt-container { border: none; padding: 3px; }
            @page {
              margin: 0.2cm;
              size: A5 portrait;
            }
            table { font-size: 7px; }
            th, td { padding: 2px 1px; }
          }
        </style>
      </head>
      <body>
        <div class="receipt-container">
          <div class="header">
            <h2>${clinicName}</h2>
            <h3>إيصال إرجاع</h3>
            <p>رقم الإرجاع: ${returnInvoice.returnNumber}</p>
            <p>رقم الفاتورة الأصلية: ${returnInvoice.originalInvoiceNumber}</p>
            <p>تاريخ الإرجاع: ${new Date(returnInvoice.date).toLocaleDateString('ar-LY')}</p>
          </div>
          
          <div class="info-section">
            <div class="info-card">
              <h4>معلومات العيادة</h4>
              <div class="info-row"><span class="info-label">الهاتف:</span> ${clinicPhone}</div>
              ${settings.clinicAddress ? `<div class="info-row"><span class="info-label">العنوان:</span> ${settings.clinicAddress}</div>` : ''}
            </div>
            
            <div class="info-card">
              <h4>معلومات المريض</h4>
              <div class="info-row"><span class="info-label">اسم المريض:</span> ${returnInvoice.customerName}</div>
              <div class="info-row"><span class="info-label">الطبيب:</span> ${returnInvoice.doctorName}</div>
              ${returnInvoice.reason ? `<div class="info-row"><span class="info-label">سبب الإرجاع:</span> ${returnInvoice.reason}</div>` : ''}
              <div class="info-row"><span class="info-label">الموظف:</span> ${returnInvoice.processedBy}</div>
            </div>
          </div>
          
          ${hasDebt ? `
          <div class="note">
            <strong>ملاحظة:</strong> تم إرجاع المبلغ من المبلغ المدفوع فقط وليس من الإجمالي الكامل للفاتورة.
          </div>
          ` : ''}
          
          <div class="return-details">
            <h4 style="color: #6f42c1; text-align: center; margin-bottom: 6px;">العناصر المرتجعة</h4>
            
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>اسم العنصر</th>
                  <th>النوع</th>
                  <th>الكمية المرجعة</th>
                  <th>السعر</th>
                  <th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                ${returnInvoice.items.map((item, index) => `
                  <tr>
                    <td>${index + 1}</td>
                    <td>${item.name}</td>
                    <td>${item.type === 'material' ? 'مادة' : 'خدمة'}</td>
                    <td>${item.returnQuantity}</td>
                    <td>${item.price?.toFixed(2)} ${currency}</td>
                    <td>${item.total?.toFixed(2)} ${currency}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            
            <div class="total-box">
              <span class="label">المبلغ الإجمالي المرتجع</span>
              <span class="value">${returnInvoice.total?.toFixed(2)} ${currency}</span>
            </div>
          </div>
          
          <div class="signature">
            <p style="margin-bottom: 8px;">__________________________</p>
            <p>توقيع الموظف: ${returnInvoice.processedBy}</p>
            <p>الطبيب المسدد: ${returnInvoice.doctorName}</p>
          </div>
          
          <div class="footer">
            <p><strong>شكراً لتعاونكم</strong></p>
            <p>للحالات الطارئة: ${clinicPhone || '0916799885'}</p>
            <p style="color: #6f42c1; font-weight: bold; margin-top: 4px;">
              🦷 العناية بأسنانكم هي أولويتنا 🦷
            </p>
          </div>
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
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const checkDoctorAvailability = (doctorId, date, time) => {
    const doctorSchedule = doctorSchedules[doctorId];
    if (!doctorSchedule) return true;

    const appointmentDate = new Date(date);
    const dayOfWeek = appointmentDate.getDay();
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const dayName = days[dayOfWeek];

    const daySchedule = doctorSchedule[dayName];
    if (!daySchedule || !daySchedule.active) {
      return false;
    }

    const appointmentTime = parseInt(time.replace(':', ''));
    const fromTime = parseInt(daySchedule.from.replace(':', ''));
    const toTime = parseInt(daySchedule.to.replace(':', ''));

    return appointmentTime >= fromTime && appointmentTime <= toTime;
  };

  const scheduleAppointment = async () => {
    if (isSubmitting) return;

    if (!patientInfo.name.trim()) {
      await showError('يرجى اختيار المريض أولاً');
      return;
    }

    if (!nextAppointmentDate) {
      await showError('يرجى تحديد تاريخ الموعد');
      return;
    }

    if (!selectedDoctor) {
      await showError('يرجى اختيار الطبيب');
      return;
    }

    if (!nextAppointmentTime) {
      await showError('يرجى تحديد وقت الموعد');
      return;
    }

    const isAvailable = checkDoctorAvailability(selectedDoctor, nextAppointmentDate, nextAppointmentTime);
    if (!isAvailable) {
      const confirm = await showConfirm(
        'الطبيب غير متاح في هذا الوقت. هل تريد المتابعة على أي حال؟',
        'تحذير',
        'نعم', 'لا'
      );
      if (!confirm) return;
    }

    try {
      setIsSubmitting(true);
      // If it's a new patient (no ID), add them to the database first
      if (!patientInfo.id) {
        const patientData = {
          name: patientInfo.name.trim(),
          phone: patientInfo.phone || '',
          email: '',
          address: '',
          age: patientInfo.age || '',
          gender: patientInfo.gender,
          medicalHistory: patientInfo.medicalHistory || '',
          allergies: patientInfo.allergies || '',
          totalPurchases: 0,
          totalSpent: 0,
          firstPurchaseDate: new Date().toISOString(),
          lastPurchaseDate: new Date().toISOString(),
          branchId: activeBranch.id,
          type: 'patient'
        };
        const addResult = await addCustomer(patientData);
        if (addResult.success) {
          patientInfo.id = addResult.id;
          await loadCustomers();
        }
      }

      const appointmentNumber = Math.floor(1000 + Math.random() * 9000);
      const selectedDoctorInfo = doctors.find(d => d.id === selectedDoctor);

      const appointmentInvoice = {
        invoiceNumber: `APP-${appointmentNumber}`,
        date: new Date().toISOString(),
        appointmentDate: nextAppointmentDate,
        appointmentTime: nextAppointmentTime,
        customerName: patientInfo.name,
        patientName: patientInfo.name,
        patientInfo: { ...patientInfo },
        doctorName: selectedDoctorInfo?.name || 'طبيب',
        doctorId: selectedDoctor,
        sellerName: user?.displayName || user?.username || 'طبيب',
        items: cart.map(item => ({
          name: item.name,
          price: item.price,
          quantity: item.quantity
        })),
        subtotal: 0,
        discount: 0,
        paidAmount: 0,
        remainingAmount: 0,
        total: 0,
        status: 'scheduled',
        invoiceType: 'appointment',
        branchId: activeBranch.id
      };

      await addInvoice(appointmentInvoice);
      await loadAppointments();
      await loadAppointmentsWithStatus();

      setShowAppointmentModal(false);
      setAppointmentStep(0);
      setNextAppointmentDate('');
      setNextAppointmentTime('09:00');
      setSelectedDoctor('');
      setPatientInfo({
        id: '',
        name: '',
        phone: '',
        age: '',
        gender: '',
        medicalHistory: '',
        allergies: '',
        lastVisit: ''
      });

      await showSuccess(`تم جدولة الموعد بنجاح! رقم الموعد: APP-${appointmentNumber}`);
    } catch (error) {
      console.error('Error scheduling appointment:', error);
      await showError('خطأ في جدولة الموعد');
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteAppointment = async (appointmentId) => {
    const confirmed = await showConfirm('هل أنت متأكد من حذف هذا الموعد؟');
    if (confirmed) {
      try {
        await deleteInvoice(appointmentId);
        await loadAppointments();
        await loadAppointmentsWithStatus();
        await showSuccess('تم حذف الموعد بنجاح');
      } catch (error) {
        console.error('Error deleting appointment:', error);
        await showError('خطأ في حذف الموعد');
      }
    }
  };

  const editAppointment = (appointment) => {
    const patient = customers.find(c => c.name === appointment.patientName);
    if (patient) {
      selectPatient(patient);
      setNextAppointmentDate(appointment.date.split('T')[0]);
      setNextAppointmentTime(appointment.time);
      setSelectedDoctor(appointment.doctorId || '');
      setShowAppointmentModal(true);
      setAppointmentStep(2);
    }
  };

  // ============ دوال طباعة المواعيد ============
  const printSingleAppointment = (appointment) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || '';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>موعد - ${appointment.patientName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.3cm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.2;
            font-size: 9px;
          }
          .container {
            max-width: 100%;
            margin: 0 auto;
            border: 1px solid #4a90e2;
            padding: 6px;
            border-radius: 4px;
          }
          .header {
            background: linear-gradient(135deg, #4a90e2, #357abd);
            color: white;
            padding: 8px;
            text-align: center;
            border-radius: 4px;
            margin-bottom: 8px;
          }
          .info-card {
            border: 1px solid #ddd;
            padding: 6px;
            margin-bottom: 6px;
            border-radius: 4px;
            border-right: 4px solid #4a90e2;
          }
          .row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 4px;
          }
          .label {
            font-weight: bold;
            color: #555;
          }
          .value {
            color: #333;
          }
          .footer {
            margin-top: 8px;
            text-align: center;
            color: #666;
            border-top: 1px solid #ddd;
            padding-top: 6px;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h2>${clinicName}</h2>
            <h3>تذكير بموعد</h3>
          </div>
          <div class="info-card">
            <div class="row"><span class="label">اسم المريض:</span> <span class="value">${appointment.patientName}</span></div>
            <div class="row"><span class="label">رقم الهاتف:</span> <span class="value">${appointment.phone || 'غير مسجل'}</span></div>
            <div class="row"><span class="label">الطبيب:</span> <span class="value">${appointment.doctor}</span></div>
            <div class="row"><span class="label">التاريخ:</span> <span class="value">${new Date(appointment.date).toLocaleDateString('ar-LY')}</span></div>
            <div class="row"><span class="label">الوقت:</span> <span class="value">${appointment.time}</span></div>
            <div class="row"><span class="label">العلاج:</span> <span class="value">${appointment.treatment}</span></div>
          </div>
          <div class="footer">
            <p>يرجى الحضور قبل الموعد بـ 10 دقائق</p>
            <p>للاستفسار: ${clinicPhone}</p>
          </div>
        </div>
        <script>
          window.onload = function() { setTimeout(() => { window.print(); setTimeout(() => window.close(), 500); }, 300); }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const printAllAppointments = () => {
    if (filteredAppointments.length === 0) {
      showError('لا توجد مواعيد للطباعة');
      return;
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || 'عيادة الأسنان';
    const currency = settings.currency || 'د.ل';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>قائمة المواعيد</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 0.3cm;
            direction: rtl;
            background: #fff;
            color: #333;
            font-size: 9px;
          }
          .header {
            background: linear-gradient(135deg, #4a90e2, #357abd);
            color: white;
            padding: 8px;
            text-align: center;
            border-radius: 4px;
            margin-bottom: 10px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            border: 1px solid #ddd;
          }
          th {
            background: #4a90e2;
            color: white;
            padding: 6px;
            font-size: 8px;
          }
          td {
            border: 1px solid #ddd;
            padding: 5px;
          }
          .status-scheduled { background: #fff3cd; color: #856404; }
          .status-completed { background: #d4edda; color: #155724; }
          .footer {
            margin-top: 10px;
            text-align: center;
            color: #666;
          }
          @media print {
            body { padding: 0.2cm; }
            @page { margin: 0.5cm; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>${clinicName}</h2>
          <h3>قائمة المواعيد</h3>
          <p>تاريخ الطباعة: ${new Date().toLocaleDateString('ar-LY')}</p>
          <p>عدد المواعيد: ${filteredAppointments.length}</p>
          <p>${appointmentStatusFilter ? `الحالة: ${appointmentStatusFilter === 'scheduled' ? 'مجدول' : 'مكتمل'}` : 'جميع الحالات'}</p>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>اسم المريض</th>
              <th>رقم الهاتف</th>
              <th>الطبيب</th>
              <th>التاريخ</th>
              <th>الوقت</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            ${filteredAppointments.map((apt, i) => `
              <tr>
                <td>${i + 1}</td>
                <td>${apt.patientName}</td>
                <td>${apt.phone || 'غير مسجل'}</td>
                <td>${apt.doctor}</td>
                <td>${new Date(apt.date).toLocaleDateString('ar-LY')}</td>
                <td>${apt.time}</td>
                <td><span class="status-${apt.status}">${apt.status === 'scheduled' ? 'مجدول' : 'مكتمل'}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <div class="footer">
          <p>تم إنشاء هذا التقرير بواسطة نظام إدارة عيادة الأسنان</p>
        </div>
        <script>
          window.onload = function() { setTimeout(() => { window.print(); setTimeout(() => window.close(), 500); }, 300); }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };
  // ============================================

  // ========== دالة تسديد الدين (معدلة لتشمل حقلين منفصلين للخدمات والمواد والتحقق من شركة التأمين) ==========
  const payDebt = async (invoice) => {
    const paidServicesVal = parseFloat(debtPaymentServices) || 0;
    const paidMaterialsVal = parseFloat(debtPaymentMaterials) || 0;
    const totalPayment = paidServicesVal + paidMaterialsVal;

    if (totalPayment <= 0) {
      await showError('يرجى إدخال مبلغ صحيح');
      return;
    }

    // حساب الباقي الفعلي ديناميكياً
    const allInvoices = await getInvoices(activeBranch?.id) || [];
    const linkedSum = allInvoices
      .filter(inv => inv.isDebtPayment && inv.originalInvoiceId === invoice.id)
      .reduce((sum, inv) => sum + (inv.paidAmount || 0), 0);
    const originalPaid = invoice.originalPaidAmount || invoice.paidAmount || 0;
    const effectiveRemaining = (invoice.total || 0) - originalPaid - linkedSum;

    if (totalPayment > effectiveRemaining) {
      await showError('المبلغ المدفوع لا يمكن أن يكون أكبر من المبلغ المتبقي');
      return;
    }

    // التحقق من أن المدفوع للخدمات لا يتجاوز الباقي للخدمات
    if (paidServicesVal > (invoice.remainingServices || 0)) {
      await showError(`المدفوع للخدمات (${paidServicesVal}) لا يمكن أن يتجاوز باقي الخدمات (${(invoice.remainingServices || 0).toFixed(2)})`);
      return;
    }
    if (paidMaterialsVal > (invoice.remainingMaterials || 0)) {
      await showError(`المدفوع للمواد (${paidMaterialsVal}) لا يمكن أن يتجاوز باقي المواد (${(invoice.remainingMaterials || 0).toFixed(2)})`);
      return;
    }

    if (!debtPaymentDoctor) {
      await showError('يرجى اختيار الطبيب المسدد');
      return;
    }

    if (debtPaymentMethod !== 'cash' && !(debtPaymentMethod === 'insurance' && debtPaymentDetails.insuranceSubMethod === 'cash') && !debtSelectedBankAccount) {
      await showError('يرجى اختيار المصرف (لغير النقدي)');
      return;
    }

    // التحقق من الطريقة الفرعية للتأمين إذا كانت طريقة الدفع تأمين
    if (debtPaymentMethod === 'insurance') {
      if (!debtPaymentDetails.insuranceCompany) {
        await showError('يرجى اختيار شركة التأمين');
        return;
      }
      if (!debtPaymentDetails.insuranceSubMethod) {
        await showError('يرجى اختيار طريقة دفع التأمين (حوالة/شيك/بطاقة/نقدي)');
        return;
      }
    }

    try {
      const paymentDetailsToSave = { ...debtPaymentDetails };
      if (debtPaymentMethod !== 'insurance') {
        delete paymentDetailsToSave.insuranceCompany;
        delete paymentDetailsToSave.policyNumber;
        delete paymentDetailsToSave.coveragePercentage;
        delete paymentDetailsToSave.insuranceSubMethod;
      }

      // تنظيف الحقول غير المستخدمة حسب الطريقة الفرعية
      if (debtPaymentMethod === 'insurance') {
        if (debtPaymentDetails.insuranceSubMethod !== 'transfer') delete paymentDetailsToSave.transferNumber;
        if (debtPaymentDetails.insuranceSubMethod !== 'check') delete paymentDetailsToSave.checkNumber;
        if (debtPaymentDetails.insuranceSubMethod !== 'card') {
          delete paymentDetailsToSave.cardNumber;
          delete paymentDetailsToSave.cardType;
        }
      }

      // إنشاء فاتورة تسديد دين جديدة
      const debtInvoiceNumber = `DP-${Math.floor(100000 + Math.random() * 900000)}`;

      const selectedDoctorInfo = doctors.find(d => d.id === debtPaymentDoctor);
      const doctorName = selectedDoctorInfo?.name || user?.displayName || 'طبيب';

      // حساب الباقي الجديد بعد الدفع
      const newRemainingServices = Math.max(0, (invoice.remainingServices || 0) - paidServicesVal);
      const newRemainingMaterials = Math.max(0, (invoice.remainingMaterials || 0) - paidMaterialsVal);

      const debtPaymentInvoice = {
        invoiceNumber: debtInvoiceNumber,
        date: new Date(debtPaymentDate).toISOString(),
        customerName: invoice.customerName,
        patientName: invoice.patientName,
        patientInfo: invoice.patientInfo || {},
        doctorName: doctorName,
        doctorId: debtPaymentDoctor,
        sellerName: user?.displayName || user?.username || 'موظف',
        storeName: settings.clinicName || settings.storeName || 'عيادة الأسنان',
        phone: settings.clinicPhone || settings.phone || '',
        items: [{
          name: `تسديد دين - فاتورة رقم ${invoice.invoiceNumber}`,
          quantity: 1,
          price: totalPayment,
          total: totalPayment,
          type: 'service',
          notes: `تسديد دين بتاريخ ${new Date(debtPaymentDate).toLocaleDateString('ar-LY')}`
        }],
        subtotal: totalPayment,
        discount: 0,
        giftDiscount: 0,
        paidAmount: totalPayment,
        paidServices: paidServicesVal,
        paidMaterials: paidMaterialsVal,
        remainingAmount: 0,
        total: totalPayment,
        paymentMethod: debtPaymentMethod,
        bankAccountId: debtSelectedBankAccount || null,
        paymentDetails: paymentDetailsToSave,
        insuranceCoverage: 0,
        status: 'completed',
        invoiceType: 'dental',
        branchId: activeBranch.id,
        isDebtPayment: true,
        originalInvoiceId: invoice.id,
        originalInvoiceNumber: invoice.invoiceNumber,
        originalTotal: invoice.total,
        hasServices: invoice.hasServices,
        hasMaterials: invoice.hasMaterials,
        newRemainingServices,
        newRemainingMaterials,
        remainingAmountBeforePayment: effectiveRemaining // الباقي قبل هذا الدفع
      };

      await addInvoice(debtPaymentInvoice);

      // طباعة إيصال التسديد مع البيانات الجديدة
      printDebtPaymentReceipt(debtPaymentInvoice);

      // إعادة تحميل قائمة الديون (التي تحسب الباقي ديناميكياً)
      await loadDebtInvoices();
      await loadInvoices();

      await showSuccess('تم إنشاء فاتورة تسديد الدين بنجاح وطباعة الإيصال');

      // إعادة تعيين الحقول
      setDebtPaymentServices('');
      setDebtPaymentMaterials('');
      setDebtPaymentDoctor('');
      setDebtDoctorSearch('');
      setDebtSelectedBankAccount('');
      setDebtPaymentDetails({
        cardNumber: '',
        cardType: '',
        bankName: '',
        checkNumber: '',
        transferNumber: '',
        insuranceCompany: '',
        policyNumber: '',
        coveragePercentage: '',
        insuranceSubMethod: ''
      });
      setSelectedDebtInvoice(null);

    } catch (error) {
      console.error('Error creating debt payment invoice:', error);
      await showError('خطأ في إنشاء فاتورة تسديد الدين');
    }
  };
  // =====================================================================

  const clearCart = async () => {
    if (cart.length === 0) return;
    const confirmed = await showConfirm('هل تريد تفريغ قائمة العلاجات؟');
    if (confirmed) {
      setCart([]);
    }
  };

  // ========== دالة اختيار فاتورة للإرجاع (معدلة لعرض آخر قيمة مدفوعة) ==========
  const selectInvoiceForReturn = (invoice) => {
    setSelectedInvoiceForReturn(invoice);
    setReturnItems(invoice.items.map(item => ({
      ...item,
      returnQuantity: 0,
      returnReason: ''
    })));

    // استخدام آخر قيمة مدفوعة (actualPaidServices + actualPaidMaterials) كحد أقصى
    const maxReturnAmount = (invoice.actualPaidServices || 0) + (invoice.actualPaidMaterials || 0);
    setReturnTotal(0);
    setReturnReason('');
  };
  // ==========================================================================

  const updateReturnQuantity = (index, quantity) => {
    const maxQuantity = returnItems[index].quantity;
    const newQuantity = Math.min(Math.max(0, quantity), maxQuantity);

    const updatedItems = [...returnItems];
    updatedItems[index].returnQuantity = newQuantity;

    setReturnItems(updatedItems);

    const maxReturnAmount = (selectedInvoiceForReturn?.actualPaidServices || 0) + (selectedInvoiceForReturn?.actualPaidMaterials || 0);
    const total = updatedItems.reduce((sum, item) => {
      return sum + (item.price * item.returnQuantity);
    }, 0);

    const finalTotal = Math.min(total, maxReturnAmount);
    setReturnTotal(finalTotal);
  };

  // ========== دالة معالجة الإرجاع مع تحديث paidServices و paidMaterials (مع الأخذ في الاعتبار دفعات تسديد الدين) ==========
  const processReturn = async () => {
    if (returnTotal <= 0) {
      await showError('يرجى تحديد عناصر للإرجاع');
      return;
    }

    const maxReturnAmount = (selectedInvoiceForReturn?.actualPaidServices || 0) + (selectedInvoiceForReturn?.actualPaidMaterials || 0);
    if (returnTotal > maxReturnAmount) {
      await showError('لا يمكن إرجاع مبلغ أكبر من المبلغ المدفوع الفعلي (بما في ذلك الدفعات اللاحقة)');
      return;
    }

    try {
      // إعادة المواد إلى المخزون
      for (const item of returnItems) {
        if (item.returnQuantity > 0 && item.type === 'material') {
          const product = products.find(p => p.id === item.id);
          if (product) {
            const updatedQuantity = (product.quantity || 0) + item.returnQuantity;
            await updateProduct(item.id, { ...product, quantity: updatedQuantity });
          }
        }
      }

      // حساب المبالغ المرتجعة حسب النوع
      let returnedServicesAmount = 0;
      let returnedMaterialsAmount = 0;
      returnItems.forEach(item => {
        if (item.returnQuantity > 0) {
          const itemTotal = item.price * item.returnQuantity;
          if (item.type === 'service') {
            returnedServicesAmount += itemTotal;
          } else {
            returnedMaterialsAmount += itemTotal;
          }
        }
      });

      // تحديث الفاتورة الأصلية (نطرح فقط من المدفوع الأصلي، وليس من الدفعات اللاحقة)
      const updatedPaidServices = Math.max(0, (selectedInvoiceForReturn.paidServices || 0) - returnedServicesAmount);
      const updatedPaidMaterials = Math.max(0, (selectedInvoiceForReturn.paidMaterials || 0) - returnedMaterialsAmount);
      const updatedPaidAmount = updatedPaidServices + updatedPaidMaterials;

      // بناء قائمة العناصر المتبقية (غير المرتجعة)
      const remainingItems = [];
      for (const originalItem of selectedInvoiceForReturn.items) {
        const returnItem = returnItems.find(ri => ri.id === originalItem.id);
        if (returnItem && returnItem.returnQuantity > 0) {
          const remainingQuantity = originalItem.quantity - returnItem.returnQuantity;
          if (remainingQuantity > 0) {
            remainingItems.push({
              ...originalItem,
              quantity: remainingQuantity,
              total: originalItem.price * remainingQuantity
            });
          }
        } else {
          remainingItems.push(originalItem);
        }
      }

      // حساب الإجماليات الجديدة
      const remainingSubtotal = remainingItems.reduce((sum, item) => sum + item.total, 0);
      const remainingDiscount = selectedInvoiceForReturn.discount || 0;
      const remainingTotal = Math.max(0, remainingSubtotal - remainingDiscount);

      // ملاحظة: نترك paidAmount كما هو (مدفوعات لاحقة) ولا نطرح منها المبلغ المرتجع، لأننا نطرح فقط من المدفوع الأصلي.
      // الباقي سيتم حسابه ديناميكياً لاحقاً.

      if (remainingItems.length > 0) {
        const updatedInvoice = {
          ...selectedInvoiceForReturn,
          items: remainingItems,
          subtotal: remainingSubtotal,
          total: remainingTotal,
          paidServices: updatedPaidServices,   // نحدث المدفوع الأصلي فقط
          paidMaterials: updatedPaidMaterials,
          paidAmount: updatedPaidAmount,        // هذا هو المدفوع الأصلي بعد الإرجاع
          // نترك remainingAmount دون تحديث لأنه سيتم حسابه ديناميكياً
          status: remainingTotal > 0 ? 'completed' : 'cancelled',
          lastUpdated: new Date().toISOString()
        };

        await updateInvoice(selectedInvoiceForReturn.id, updatedInvoice);
      } else {
        // إذا لم يتبق أي عناصر، نحذف الفاتورة
        await deleteInvoice(selectedInvoiceForReturn.id);
      }

      // إنشاء فاتورة إرجاع
      const returnInvoice = {
        originalInvoiceId: selectedInvoiceForReturn.id,
        originalInvoiceNumber: selectedInvoiceForReturn.invoiceNumber,
        returnNumber: `RET-${Math.floor(1000 + Math.random() * 9000)}`,
        date: new Date().toISOString(),
        customerName: selectedInvoiceForReturn.customerName,
        doctorName: selectedInvoiceForReturn.doctorName,
        sellerName: user?.displayName || user?.username || 'موظف',
        items: returnItems.filter(item => item.returnQuantity > 0).map(item => ({
          id: item.id,
          name: item.name,
          originalQuantity: item.quantity,
          returnQuantity: item.returnQuantity,
          price: item.price,
          total: item.price * item.returnQuantity,
          type: item.type,
          returnReason: item.returnReason || returnReason
        })),
        total: returnTotal,
        reason: returnReason,
        branchId: activeBranch.id,
        processedBy: user?.displayName || user?.username || 'موظف',
        originalPaidAmount: selectedInvoiceForReturn.paidAmount, // المدفوع الأصلي قبل الإرجاع
        originalTotalAmount: selectedInvoiceForReturn.total,
        originalDate: selectedInvoiceForReturn.date
      };

      await addReturnedInvoice(returnInvoice);

      await updateDailyRevenue(activeBranch.id, {
        date: new Date().toISOString().split('T')[0],
        returnedAmount: returnTotal,
        originalInvoiceDate: selectedInvoiceForReturn.date,
        invoiceNumber: selectedInvoiceForReturn.invoiceNumber,
        customerName: selectedInvoiceForReturn.customerName,
        doctorName: selectedInvoiceForReturn.doctorName
      });

      printReturnReceipt(returnInvoice);

      await showSuccess('تم إرجاع العناصر بنجاح وطباعة الإيصال');

      await loadProducts();
      await loadInvoices();
      await loadReturnedInvoices();
      await loadDebtInvoices();

      setSelectedInvoiceForReturn(null);
      setReturnItems([]);
      setReturnTotal(0);
      setReturnReason('');
    } catch (error) {
      console.error('Error processing return:', error);
      await showError('خطأ في معالجة الإرجاع');
    }
  };
  // =======================================================================

  if (loading) {
    return (
      <div className="page-container" style={{ padding: '10px' }}>
        <div className="d-flex justify-content-center align-items-center" style={{ height: '50vh' }}>
          <div className="text-center">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">جاري التحميل...</span>
            </div>
            <p className="mt-2">جاري تحميل بيانات العيادة...</p>
          </div>
        </div>
      </div>
    );
  }

  const currency = settings.currency || 'د.ل';
  const selectedDoctorName = selectedDoctor ? doctors.find(d => d.id === selectedDoctor)?.name : '';
  const selectedPatient = customers.find(c => c.name === patientInfo.name);
  const debtPaymentDoctorName = debtPaymentDoctor ? doctors.find(d => d.id === debtPaymentDoctor)?.name : '';
  const selectedBankName = selectedBankAccount ? bankAccounts.find(b => b.id === selectedBankAccount)?.bankName : '';
  const debtSelectedBankName = debtSelectedBankAccount ? bankAccounts.find(b => b.id === debtSelectedBankAccount)?.bankName : '';

  // تنسيق الوقت للمؤقت
  const formatTime = (seconds) => {
    if (!seconds) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // حساب إجماليات الخدمات والمواد للعرض
  const servicesTotal = getServicesTotal();
  const materialsTotal = getMaterialsTotal();

  return (
    <div className="page-container" style={{ padding: '10px' }}>
      {/* تضمين CSS للأنيميشن */}
      <style>{animationStyle}</style>

      <div className="page-header mb-3">
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center">
          <div className="mb-2 mb-md-0">
            <h1 className="h4 mb-1">
              <i className="fas fa-tooth me-2"></i>
              نظام الحجوزات والعلاجات
            </h1>
            <p className="text-muted small mb-0">إدارة علاجات ومواعيد مرضى الأسنان</p>
          </div>
          <div className="d-flex gap-2 flex-wrap mobile-header-actions">
            <button
              className="btn btn-primary btn-sm flex-fill"
              onClick={() => setShowPatientModal(true)}
            >
              <i className="fas fa-user-plus me-1"></i>
              إضافة مريض
            </button>
            <button
              className="btn btn-success btn-sm flex-fill"
              onClick={() => {
                setShowAppointmentModal(true);
                setAppointmentStep(0);
              }}
            >
              <i className="fas fa-calendar-plus me-1"></i>
              حجز موعد
            </button>
            <button
              className="btn btn-info btn-sm flex-fill"
              onClick={() => setShowAppointmentsTab(true)}
            >
              <i className="fas fa-calendar-alt me-1"></i>
              عرض الحجوزات
            </button>
            <button
              className="btn btn-warning btn-sm flex-fill"
              onClick={() => {
                setShowDebtModal(true);
                setDebtPaymentDate(new Date().toISOString().split('T')[0]);
              }}
            >
              <i className="fas fa-money-bill-wave me-1"></i>
              تسديد ديون
            </button>
            <button
              className="btn btn-secondary btn-sm flex-fill"
              onClick={() => setShowDoctorSchedules(true)}
            >
              <i className="fas fa-clock me-1"></i>
              مواعيد الأطباء
            </button>
            <button
              className="btn btn-danger btn-sm flex-fill"
              onClick={clearCart}
              disabled={cart.length === 0}
            >
              <i className="fas fa-trash me-1"></i>
              تفريغ العلاجات
            </button>
            <button
              className="btn btn-purple btn-sm flex-fill"
              onClick={() => setShowReturnModal(true)}
            >
              <i className="fas fa-exchange-alt me-1"></i>
              استرجاع فاتورة
            </button>
            <button
              className={`btn btn-dark btn-sm ${doctorNotifications.length > 0 ? 'pulse-button' : ''}`}
              onClick={() => setShowDoctorNotifications(true)}
            >
              <i className="fas fa-bell me-1"></i>
              إشعارات الأطباء
              {doctorNotifications.length > 0 && (
                <span className="notification-badge">{doctorNotifications.length}</span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ========== نافذة إشعارات الأطباء ========== */}
      {showDoctorNotifications && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '800px', margin: '20px auto' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-bell me-2"></i>
                إشعارات الأطباء
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => {
                  setShowDoctorNotifications(false);
                  setSelectedDoctorForNotification(null);
                  setDoctorInvoices([]);
                }}
              ></button>
            </div>
            <div className="modal-body">
              {!selectedDoctorForNotification ? (
                // قائمة الأطباء
                <div>
                  <div className="mb-3">
                    <input
                      type="text"
                      className="form-control"
                      placeholder="ابحث عن طبيب..."
                      value={doctorSearch}
                      onChange={(e) => setDoctorSearch(e.target.value)}
                    />
                  </div>
                  <div className="list-group">
                    {filteredDoctors.map(doctor => {
                      const notification = doctorNotifications.find(n => n.doctorId === doctor.id);
                      if (!notification) return null;
                      return (
                        <button
                          key={doctor.id}
                          className="list-group-item list-group-item-action d-flex justify-content-between align-items-center"
                          onClick={() => selectDoctorForNotification(notification)}
                          style={{
                            border: '1px solid #007bff',
                            borderRadius: '8px',
                            marginBottom: '5px',
                            background: 'linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%)',
                            boxShadow: '0 2px 4px rgba(0,123,255,0.1)',
                            transition: 'all 0.3s ease'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.transform = 'translateY(-2px)';
                            e.currentTarget.style.boxShadow = '0 4px 8px rgba(0,123,255,0.2)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = '0 2px 4px rgba(0,123,255,0.1)';
                          }}
                        >
                          <div>
                            <i className="fas fa-user-md me-2" style={{ color: '#007bff' }}></i>
                            <span style={{ fontWeight: 'bold' }}>{doctor.name}</span>
                          </div>
                          <span className="badge bg-primary rounded-pill" style={{ fontSize: '0.9rem' }}>{notification.count}</span>
                        </button>
                      );
                    })}
                    {filteredDoctors.filter(d => doctorNotifications.some(n => n.doctorId === d.id)).length === 0 && (
                      <div className="text-center py-4">
                        <i className="fas fa-check-circle fa-2x text-muted mb-2"></i>
                        <p className="text-muted">لا توجد إشعارات جديدة</p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                // قائمة فواتير الطبيب المختار
                <div>
                  <div className="d-flex justify-content-between align-items-center mb-3">
                    <h6>
                      <i className="fas fa-user-md me-2"></i>
                      فواتير الدكتور: {selectedDoctorForNotification.doctorName}
                    </h6>
                    <button
                      className="btn btn-sm btn-secondary"
                      onClick={() => setSelectedDoctorForNotification(null)}
                    >
                      <i className="fas fa-arrow-right me-1"></i>
                      رجوع
                    </button>
                  </div>
                  <div className="mb-3">
                    <input
                      type="text"
                      className="form-control"
                      placeholder="ابحث باسم المريض..."
                      value={doctorInvoiceSearch}
                      onChange={(e) => {
                        const search = e.target.value.toLowerCase();
                        const filtered = selectedDoctorForNotification.invoices.filter(inv =>
                          (inv.customerName || '').toLowerCase().includes(search) ||
                          (inv.patientName || '').toLowerCase().includes(search)
                        );
                        setFilteredDoctorInvoices(filtered);
                      }}
                    />
                  </div>
                  <div className="table-responsive">
                    <table className="table table-hover">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>رقم الفاتورة</th>
                          <th>اسم المريض</th>
                          <th>التاريخ</th>
                          <th>الإجمالي</th>
                          <th>الإجراءات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredDoctorInvoices.map((invoice, index) => (
                          <tr key={invoice.id}>
                            <td>{index + 1}</td>
                            <td>{invoice.invoiceNumber}</td>
                            <td>{invoice.customerName}</td>
                            <td>{new Date(invoice.date).toLocaleDateString('ar-EG')}</td>
                            <td>{invoice.total?.toFixed(2)} {currency}</td>
                            <td>
                              <button
                                className="btn btn-sm btn-success"
                                onClick={() => exportInvoiceToSales(invoice)}
                              >
                                <i className="fas fa-file-export me-1"></i>
                                تصدير للمبيعات
                              </button>
                            </td>
                          </tr>
                        ))}
                        {filteredDoctorInvoices.length === 0 && (
                          <tr>
                            <td colSpan="6" className="text-center py-4">
                              <p className="text-muted">لا توجد فواتير</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowDoctorNotifications(false);
                  setSelectedDoctorForNotification(null);
                  setDoctorInvoices([]);
                }}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* نافذة منبثقة لعرض الحجوزات */}
      {showAppointmentsTab && (
        <div className="modal-overlay" onClick={() => setShowAppointmentsTab(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '95%', width: '1100px', margin: '20px auto', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header py-2 sticky-top bg-white" style={{ borderBottom: '2px solid #4a90e2' }}>
              <h6 className="modal-title mb-0">
                <i className="fas fa-calendar-alt me-2" style={{ color: '#4a90e2' }}></i>
                الحجوزات المجدولة ({filteredAppointments.length})
              </h6>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowAppointmentsTab(false)}
              ></button>
            </div>
            <div className="modal-body p-2">
              <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
                <div className="position-relative flex-grow-1" style={{ minWidth: '200px' }}>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="🔍 ابحث باسم المريض، رقم الهاتف، أو اسم الطبيب..."
                    value={appointmentSearch}
                    onChange={(e) => setAppointmentSearch(e.target.value)}
                    style={{ paddingRight: '30px' }}
                  />
                  {appointmentSearch && (
                    <button
                      className="btn btn-sm position-absolute top-50 end-0 translate-middle-y"
                      onClick={() => setAppointmentSearch('')}
                      style={{ border: 'none', background: 'transparent', color: '#999' }}
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  )}
                </div>
                <select
                  className="form-select form-select-sm"
                  style={{ width: '120px' }}
                  value={appointmentStatusFilter}
                  onChange={(e) => setAppointmentStatusFilter(e.target.value)}
                >
                  <option value="">جميع الحالات</option>
                  <option value="scheduled">قيد الانتظار</option>
                  <option value="in-progress">قيد التنفيذ</option>
                  <option value="completed">مكتمل</option>
                </select>
                <input
                  type="date"
                  className="form-control form-control-sm"
                  style={{ width: '140px' }}
                  value={appointmentDateFilter}
                  onChange={(e) => setAppointmentDateFilter(e.target.value)}
                  placeholder="التاريخ"
                />
                <input
                  type="month"
                  className="form-control form-control-sm"
                  style={{ width: '140px' }}
                  value={appointmentMonthFilter}
                  onChange={(e) => setAppointmentMonthFilter(e.target.value)}
                  placeholder="الشهر"
                />
                <button
                  className="btn btn-outline-secondary btn-sm"
                  onClick={() => {
                    setAppointmentSearch('');
                    setAppointmentStatusFilter('');
                    setAppointmentDateFilter('');
                    setAppointmentMonthFilter('');
                  }}
                  title="مسح الفلاتر"
                >
                  <i className="fas fa-eraser"></i>
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={printAllAppointments}
                  title="طباعة قائمة المواعيد الحالية"
                >
                  <i className="fas fa-print me-1"></i>
                  طباعة الكل
                </button>
              </div>
              <div className="table-scroll-container">
                <div
                  className={`table-responsive ${appointmentsScroll.className}`}
                  ref={(el) => { appointmentsTableContainerRef.current = el; appointmentsScroll.ref.current = el; }}
                  onMouseDown={appointmentsScroll.onMouseDown}
                  onMouseLeave={appointmentsScroll.onMouseLeave}
                  onMouseUp={appointmentsScroll.onMouseUp}
                  onMouseMove={appointmentsScroll.onMouseMove}
                  style={{ ...appointmentsScroll.style, maxHeight: '450px', overflowY: 'auto' }}
                >
                  <table className="table table-hover mb-0" style={{ minWidth: '900px' }}>
                    <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                      <tr>
                        <th width="50">#</th>
                        <th>اسم المريض</th>
                        <th>رقم الهاتف</th>
                        <th>الطبيب</th>
                        <th>التاريخ</th>
                        <th>الوقت</th>
                        <th>الحالة</th>
                        <th>المؤقت</th>
                        <th width="160" className="text-center">الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...filteredAppointments].sort((a, b) => new Date(b.date) - new Date(a.date)).map((appointment, index) => {
                        const timer = timers[appointment.id];
                        const isTimerActive = timer?.active;
                        const elapsed = timer?.elapsed || 0;
                        const timerDisplay = isTimerActive ? 'جاري...' : (elapsed ? formatTime(elapsed) : '');
                        const isCompleted = appointment.status === 'completed';
                        return (
                          <tr key={appointment.id}>
                            <td className="fw-bold">{index + 1}</td>
                            <td>
                              <strong>{appointment.patientName}</strong>
                            </td>
                            <td>{appointment.phone || 'غير مسجل'}</td>
                            <td>{appointment.doctor}</td>
                            <td>
                              {new Date(appointment.date).toLocaleDateString('ar-LY')}
                            </td>
                            <td>{appointment.time}</td>
                            <td>
                              {isCompleted ? (
                                <span className="badge bg-success">مكتمل</span>
                              ) : (
                                <select
                                  className={`form-select form-select-sm ${appointment.status === 'in-progress' ? 'bg-warning' : ''}`}
                                  value={appointment.status}
                                  onChange={(e) => {
                                    const newStatus = e.target.value;
                                    updateAppointmentStatus(appointment.id, newStatus);
                                    if (newStatus === 'in-progress') {
                                      startTimer(appointment.id);
                                    } else if (newStatus === 'completed') {
                                      stopTimer(appointment.id);
                                    }
                                  }}
                                  style={{ width: '130px' }}
                                >
                                  <option value="scheduled">⏳ قيد الانتظار</option>
                                  <option value="in-progress">🔧 قيد التنفيذ</option>
                                  <option value="completed">✅ مكتمل</option>
                                </select>
                              )}
                            </td>
                            <td>
                              {appointment.status === 'in-progress' && !isCompleted && (
                                <>
                                  {!isTimerActive ? (
                                    <button
                                      className="btn btn-sm btn-success"
                                      onClick={() => startTimer(appointment.id)}
                                    >
                                      <i className="fas fa-play me-1"></i>
                                      بدء
                                    </button>
                                  ) : (
                                    <button
                                      className="btn btn-sm btn-danger"
                                      onClick={() => stopTimer(appointment.id)}
                                    >
                                      <i className="fas fa-stop me-1"></i>
                                      إنهاء ({formatTime(elapsed)})
                                    </button>
                                  )}
                                </>
                              )}
                              {appointment.status !== 'in-progress' && timerDisplay && !isCompleted && (
                                <span className="badge bg-info">{timerDisplay}</span>
                              )}
                            </td>
                            <td>
                              <div className="btn-group btn-group-sm d-flex justify-content-center">
                                <button
                                  className="btn btn-warning"
                                  onClick={() => editAppointment(appointment)}
                                  title="تعديل الموعد"
                                >
                                  <i className="fas fa-edit"></i>
                                </button>
                                <button
                                  className="btn btn-info"
                                  onClick={() => printSingleAppointment(appointment)}
                                  title="طباعة الموعد"
                                >
                                  <i className="fas fa-print"></i>
                                </button>
                                <button
                                  className="btn btn-danger"
                                  onClick={() => deleteAppointment(appointment.id)}
                                  title="حذف الموعد"
                                >
                                  <i className="fas fa-trash"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredAppointments.length === 0 && (
                        <tr>
                          <td colSpan="9" className="text-center py-4">
                            <i className="fas fa-calendar-times fa-2x text-muted mb-2"></i>
                            <p className="text-muted">لا توجد حجوزات مجدولة</p>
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
      )}

      {showDoctorSchedules && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '900px', margin: '20px auto' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-clock me-2"></i>
                جداول مواعيد الأطباء
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowDoctorSchedules(false)}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row mb-3">
                <div className="col-md-6">
                  <input
                    type="text"
                    placeholder="ابحث باسم الطبيب..."
                    value={doctorSearch}
                    onChange={(e) => setDoctorSearch(e.target.value)}
                    className="form-control form-control-sm"
                  />
                </div>
                <div className="col-md-6 d-flex justify-content-end gap-2">
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => printDoctorSchedules()}
                  >
                    <i className="fas fa-print me-1"></i>
                    طباعة الكل
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      if (filteredDoctors.length > 0) {
                        printDoctorSchedules(filteredDoctors[0].id);
                      }
                    }}
                    disabled={filteredDoctors.length === 0}
                  >
                    <i className="fas fa-print me-1"></i>
                    طباعة الطبيب المحدد
                  </button>
                </div>
              </div>

              <div className="row">
                {filteredDoctors.map(doctor => {
                  const schedule = doctorSchedules[doctor.id] || {};
                  return (
                    <div key={doctor.id} className="col-md-6 mb-3">
                      <div className="card h-100">
                        <div className="card-header bg-primary text-white py-2">
                          <h6 className="mb-0">
                            <i className="fas fa-user-md me-2"></i>
                            الدكتور: {doctor.name}
                          </h6>
                        </div>
                        <div className="card-body p-0">
                          <table className="table table-bordered mb-0">
                            <thead>
                              <tr>
                                <th>اليوم</th>
                                <th width="80">الحالة</th>
                                <th width="80">من</th>
                                <th width="80">إلى</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(schedule).map(([day, daySchedule]) => (
                                <tr key={day} className={daySchedule.active ? 'table-success' : 'table-danger'}>
                                  <td>{arabicDays[day] || day}</td>
                                  <td>
                                    <span className={`badge ${daySchedule.active ? 'bg-success' : 'bg-danger'}`}>
                                      {daySchedule.active ? 'نشط' : 'غير نشط'}
                                    </span>
                                  </td>
                                  <td>{daySchedule.active ? daySchedule.from : '-'}</td>
                                  <td>{daySchedule.active ? daySchedule.to : '-'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <div className="card-footer p-2">
                          <button
                            className="btn btn-sm btn-outline-primary w-100"
                            onClick={() => printDoctorSchedules(doctor.id)}
                          >
                            <i className="fas fa-print me-1"></i>
                            طباعة جدول الدكتور
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {filteredDoctors.length === 0 && (
                  <div className="col-12 text-center py-4">
                    <i className="fas fa-user-md fa-2x text-muted mb-2"></i>
                    <p className="text-muted">لا توجد أطباء</p>
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowDoctorSchedules(false)}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {showDebtModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '1200px', margin: '20px auto' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-money-bill-wave me-2"></i>
                إدارة الديون
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowDebtModal(false)}
              ></button>
            </div>
            <div className="modal-body">
              <ul className="nav nav-tabs mb-3" id="debtTabs" role="tablist">
                <li className="nav-item" role="presentation">
                  <button
                    className={`nav-link ${!selectedDebtInvoice ? 'active' : ''}`}
                    id="unpaid-tab"
                    data-bs-toggle="tab"
                    data-bs-target="#unpaid"
                    type="button"
                    role="tab"
                    onClick={() => setSelectedDebtInvoice(null)}
                  >
                    الديون غير المسددة ({filteredDebtInvoices.length})
                  </button>
                </li>
              </ul>

              <div className="tab-content" id="debtTabContent">
                <div className={`tab-pane fade ${!selectedDebtInvoice ? 'show active' : ''}`} id="unpaid" role="tabpanel">
                  <div className="row mb-3">
                    <div className="col-md-4">
                      <input
                        type="text"
                        placeholder="ابحث باسم المريض، رقم الهاتف، أو الطبيب..."
                        value={debtSearch}
                        onChange={(e) => setDebtSearch(e.target.value)}
                        className="form-control form-control-sm"
                      />
                    </div>
                    <div className="col-md-3">
                      <input
                        type="month"
                        value={debtMonth}
                        onChange={(e) => setDebtMonth(e.target.value)}
                        className="form-control form-control-sm"
                      />
                    </div>
                    <div className="col-md-3">
                      <select
                        className="form-select form-select-sm"
                        value={debtDoctorFilter}
                        onChange={(e) => setDebtDoctorFilter(e.target.value)}
                      >
                        <option value="">جميع الأطباء</option>
                        {doctors.map(doctor => (
                          <option key={doctor.id} value={doctor.name}>
                            {doctor.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-2 d-flex gap-2">
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={() => printDebtReport('unpaid')}
                      >
                        <i className="fas fa-print me-1"></i>
                        طباعة
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setDebtSearch('');
                          setDebtMonth('');
                          setDebtDoctorFilter('');
                        }}
                      >
                        <i className="fas fa-times me-1"></i>
                      </button>
                    </div>
                  </div>

                  {selectedDebtInvoice && (
                    <div className="card mb-3 border-primary">
                      <div className="card-header bg-primary text-white">
                        <h6 className="mb-0">
                          <i className="fas fa-money-check me-2"></i>
                          تسديد دين للمريض: {selectedDebtInvoice.customerName}
                        </h6>
                      </div>
                      <div className="card-body">
                        <div className="row">
                          <div className="col-md-3">
                            <p><strong>المبلغ الإجمالي:</strong> {selectedDebtInvoice.total?.toFixed(2)} {currency}</p>
                          </div>
                          <div className="col-md-3">
                            <p><strong>الباقي:</strong>
                              <span className="badge bg-danger ms-2">
                                {selectedDebtInvoice.dynamicRemaining?.toFixed(2)} {currency}
                              </span>
                            </p>
                          </div>
                        </div>

                        {/* عرض الطبيب الأصلي وتوضيح إذا كان نفس الطبيب */}
                        <div className="alert alert-secondary">
                          <i className="fas fa-user-md me-1"></i>
                          الطبيب الأصلي: {selectedDebtInvoice.doctorName}
                          {debtPaymentDoctorName && selectedDebtInvoice.doctorName === debtPaymentDoctorName && (
                            <span className="badge bg-success ms-2">✔️ نفس الطبيب</span>
                          )}
                        </div>

                        {/* حقول إدخال المبلغ للخدمات والمواد بشكل منفصل - تظهر فقط إذا كان الباقي > 0 */}
                        <div className="row mt-3">
                          {selectedDebtInvoice.remainingServices > 0 && (
                            <div className="col-md-3">
                              <label className="form-label">المدفوع للخدمات</label>
                              <div className="input-group">
                                <input
                                  type="number"
                                  className="form-control"
                                  value={debtPaymentServices}
                                  onChange={(e) => {
                                    const value = e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0);
                                    const maxServices = selectedDebtInvoice.remainingServices || 0;
                                    setDebtPaymentServices(value === '' ? '' : Math.min(value, maxServices).toString());
                                  }}
                                  max={selectedDebtInvoice.remainingServices}
                                  min="0"
                                  step="0.01"
                                  placeholder="0"
                                />
                                <span className="input-group-text">{currency}</span>
                              </div>
                              <small className="text-muted">باقي الخدمات بعد الدفع: {tempRemainingServices.toFixed(2)} {currency}</small>
                            </div>
                          )}
                          {selectedDebtInvoice.remainingMaterials > 0 && (
                            <div className="col-md-3">
                              <label className="form-label">المدفوع للمواد</label>
                              <div className="input-group">
                                <input
                                  type="number"
                                  className="form-control"
                                  value={debtPaymentMaterials}
                                  onChange={(e) => {
                                    const value = e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0);
                                    const maxMaterials = selectedDebtInvoice.remainingMaterials || 0;
                                    setDebtPaymentMaterials(value === '' ? '' : Math.min(value, maxMaterials).toString());
                                  }}
                                  max={selectedDebtInvoice.remainingMaterials}
                                  min="0"
                                  step="0.01"
                                  placeholder="0"
                                />
                                <span className="input-group-text">{currency}</span>
                              </div>
                              <small className="text-muted">باقي المواد بعد الدفع: {tempRemainingMaterials.toFixed(2)} {currency}</small>
                            </div>
                          )}
                          <div className="col-md-3 d-flex align-items-end">
                            <div className="w-100">
                              <label className="form-label">إجمالي التسديد</label>
                              <div className="alert alert-info p-2 mb-0 text-center">
                                <strong>{(parseFloat(debtPaymentServices) || 0) + (parseFloat(debtPaymentMaterials) || 0)} {currency}</strong>
                              </div>
                            </div>
                          </div>
                          <div className="col-md-3">
                            <label className="form-label">اختر الطبيب المسدد *</label>
                            <div className="position-relative">
                              <div className="input-group">
                                <input
                                  type="text"
                                  className="form-control"
                                  placeholder="ابحث باسم الطبيب..."
                                  value={debtDoctorSearch}
                                  onChange={(e) => setDebtDoctorSearch(e.target.value)}
                                  onFocus={() => setShowDebtDoctorDropdown(true)}
                                />
                                <button
                                  className="btn btn-outline-secondary"
                                  type="button"
                                  onClick={() => setShowDebtDoctorDropdown(!showDebtDoctorDropdown)}
                                >
                                  <i className={`fas fa-chevron-${showDebtDoctorDropdown ? 'up' : 'down'}`}></i>
                                </button>
                              </div>
                              {showDebtDoctorDropdown && (
                                <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                                  style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                                  {filteredDebtDoctors.slice(0, 50).map(doctor => (
                                    <div key={doctor.id}
                                      className="dropdown-item cursor-pointer p-2 hover-bg-light"
                                      onClick={() => selectDebtDoctor(doctor)}
                                      style={{ cursor: 'pointer' }}>
                                      {doctor.name}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                            {debtPaymentDoctorName && (
                              <div className="alert alert-info p-2 mt-2 small">
                                <i className="fas fa-user-md me-1"></i>
                                الطبيب المحدد: {debtPaymentDoctorName}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="row mt-3">
                          <div className="col-md-6">
                            <label className="form-label">طريقة الدفع *</label>
                            <div className="d-flex gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setDebtPaymentMethod('cash')}
                                className={`btn ${debtPaymentMethod === 'cash' ? 'btn-primary' : 'btn-outline-primary'}`}
                                style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                              >
                                <i className="fas fa-money-bill-wave me-1"></i>
                                نقدي
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDebtPaymentMethod('card');
                                  setDebtPaymentDetails(prev => ({ ...prev, bankName: '', cardNumber: '', cardType: '' }));
                                }}
                                className={`btn ${debtPaymentMethod === 'card' ? 'btn-purple' : 'btn-outline-purple'}`}
                                style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                              >
                                <i className="fas fa-credit-card me-1"></i>
                                بطاقة
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDebtPaymentMethod('transfer');
                                  setDebtPaymentDetails(prev => ({ ...prev, bankName: '', transferNumber: '' }));
                                }}
                                className={`btn ${debtPaymentMethod === 'transfer' ? 'btn-info' : 'btn-outline-info'}`}
                                style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                              >
                                <i className="fas fa-exchange-alt me-1"></i>
                                حوالة
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDebtPaymentMethod('check');
                                  setDebtPaymentDetails(prev => ({ ...prev, bankName: '', checkNumber: '' }));
                                }}
                                className={`btn ${debtPaymentMethod === 'check' ? 'btn-warning' : 'btn-outline-warning'}`}
                                style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                              >
                                <i className="fas fa-money-check me-1"></i>
                                شيك
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDebtPaymentMethod('insurance');
                                  setDebtPaymentDetails(prev => ({
                                    ...prev,
                                    insuranceCompany: '',
                                    policyNumber: '',
                                    coveragePercentage: '',
                                    insuranceSubMethod: ''
                                  }));
                                }}
                                className={`btn ${debtPaymentMethod === 'insurance' ? 'btn-success' : 'btn-outline-success'}`}
                                style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                              >
                                <i className="fas fa-shield-alt me-1"></i>
                                تأمين
                              </button>
                            </div>
                          </div>
                          <div className="col-md-6">
                            <label className="form-label">تاريخ التسديد *</label>
                            <input
                              type="date"
                              className="form-control"
                              value={debtPaymentDate}
                              onChange={(e) => setDebtPaymentDate(e.target.value)}
                              max={new Date().toISOString().split('T')[0]}
                            />
                          </div>
                        </div>

                        {debtPaymentMethod !== 'cash' && (
                          <div className="row mt-3">
                            <div className="col-md-12">
                              <div className="card border-info">
                                <div className="card-header bg-info text-white py-2">
                                  <h6 className="mb-0">
                                    <i className="fas fa-university me-2"></i>
                                    تفاصيل الدفع - {getPaymentMethodText(debtPaymentMethod)}
                                  </h6>
                                </div>
                                <div className="card-body">
                                  <div className="row">
                                    {!(debtPaymentMethod === 'insurance' && debtPaymentDetails.insuranceSubMethod === 'cash') && (
                                      <div className="col-md-6 mb-3">
                                        <label className="form-label">اختر المصرف *</label>
                                        <div className="position-relative">
                                          <div className="input-group">
                                            <input
                                              type="text"
                                              className="form-control"
                                              placeholder="ابحث باسم المصرف..."
                                              value={debtBankSearch}
                                              onChange={(e) => setDebtBankSearch(e.target.value)}
                                              onFocus={() => setShowDebtBankDropdown(true)}
                                            />
                                            <button
                                              className="btn btn-outline-secondary"
                                              type="button"
                                              onClick={() => setShowDebtBankDropdown(!showDebtBankDropdown)}
                                            >
                                              <i className={`fas fa-chevron-${showDebtBankDropdown ? 'up' : 'down'}`}></i>
                                            </button>
                                          </div>
                                          {showDebtBankDropdown && (
                                            <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                                              style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                                              {filteredDebtBanks.map(bank => (
                                                <div key={bank.id}
                                                  className="dropdown-item cursor-pointer p-2 hover-bg-light"
                                                  onClick={() => selectDebtBank(bank)}
                                                  style={{ cursor: 'pointer' }}>
                                                  {bank.bankName} - {bank.accountNumber}
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </div>
                                        {debtSelectedBankName && (
                                          <div className="alert alert-success p-2 mt-2 small">
                                            <i className="fas fa-check-circle me-1"></i>
                                            المصرف المحدد: {debtSelectedBankName}
                                          </div>
                                        )}
                                      </div>
                                    )}

                                    {/* بطاقة */}
                                    {debtPaymentMethod === 'card' && (
                                      <>
                                        <div className="col-md-3 mb-3">
                                          <label className="form-label">رقم البطاقة</label>
                                          <input
                                            type="text"
                                            className="form-control"
                                            placeholder="xxxx-xxxx-xxxx-xxxx"
                                            value={debtPaymentDetails.cardNumber}
                                            onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, cardNumber: e.target.value })}
                                          />
                                        </div>
                                        <div className="col-md-3 mb-3">
                                          <label className="form-label">نوع البطاقة</label>
                                          <select
                                            className="form-select"
                                            value={debtPaymentDetails.cardType}
                                            onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, cardType: e.target.value })}
                                          >
                                            <option value="">اختر النوع</option>
                                            <option value="فيزا">فيزا</option>
                                            <option value="ماستركارد">ماستركارد</option>
                                            <option value="مدى">مدى</option>
                                            <option value="أخرى">أخرى</option>
                                          </select>
                                        </div>
                                      </>
                                    )}

                                    {/* حوالة */}
                                    {debtPaymentMethod === 'transfer' && (
                                      <div className="col-md-6 mb-3">
                                        <label className="form-label">رقم الحوالة</label>
                                        <input
                                          type="text"
                                          className="form-control"
                                          placeholder="أدخل رقم الحوالة"
                                          value={debtPaymentDetails.transferNumber}
                                          onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, transferNumber: e.target.value })}
                                        />
                                      </div>
                                    )}

                                    {/* شيك */}
                                    {debtPaymentMethod === 'check' && (
                                      <div className="col-md-6 mb-3">
                                        <label className="form-label">رقم الشيك</label>
                                        <input
                                          type="text"
                                          className="form-control"
                                          placeholder="أدخل رقم الشيك"
                                          value={debtPaymentDetails.checkNumber}
                                          onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, checkNumber: e.target.value })}
                                        />
                                      </div>
                                    )}

                                    {/* تأمين مع طريقة فرعية */}
                                    {debtPaymentMethod === 'insurance' && (
                                      <>
                                        {/* إضافة حقل شركة التأمين */}
                                        <div className="col-md-4 mb-3">
                                          <label className="form-label">شركة التأمين *</label>
                                          <div className="position-relative">
                                            <div className="input-group">
                                              <input
                                                type="text"
                                                className="form-control"
                                                placeholder="ابحث عن شركة تأمين..."
                                                value={debtInsuranceCompanySearch}
                                                onChange={(e) => setDebtInsuranceCompanySearch(e.target.value)}
                                                onFocus={() => setShowDebtInsuranceDropdown(true)}
                                              />
                                              <button
                                                className="btn btn-outline-secondary"
                                                type="button"
                                                onClick={() => setShowDebtInsuranceDropdown(!showDebtInsuranceDropdown)}
                                              >
                                                <i className={`fas fa-chevron-${showDebtInsuranceDropdown ? 'up' : 'down'}`}></i>
                                              </button>
                                            </div>
                                            {showDebtInsuranceDropdown && (
                                              <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                                                style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                                                {filteredDebtInsuranceCompanies.map(company => (
                                                  <div key={company.id}
                                                    className="dropdown-item cursor-pointer p-2 hover-bg-light"
                                                    onClick={() => selectDebtInsuranceCompany(company)}
                                                    style={{ cursor: 'pointer' }}>
                                                    {company.companyName} {company.insuranceCode ? `(${company.insuranceCode})` : ''}
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                          {debtPaymentDetails.insuranceCompany && (
                                            <div className="alert alert-success p-1 mt-1 small">
                                              <i className="fas fa-check-circle me-1"></i>
                                              {debtPaymentDetails.insuranceCompany} ✔️
                                            </div>
                                          )}
                                        </div>
                                        <div className="col-md-4 mb-3">
                                          <label className="form-label">رقم البوليصة</label>
                                          <input
                                            type="text"
                                            className="form-control"
                                            placeholder="رقم وثيقة التأمين"
                                            value={debtPaymentDetails.policyNumber}
                                            onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, policyNumber: e.target.value })}
                                          />
                                        </div>
                                        <div className="col-md-4 mb-3">
                                          <label className="form-label">نسبة التغطية %</label>
                                          <input
                                            type="number"
                                            className="form-control"
                                            placeholder="0-100"
                                            min="0"
                                            max="100"
                                            value={debtPaymentDetails.coveragePercentage}
                                            onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, coveragePercentage: e.target.value })}
                                          />
                                        </div>

                                        {/* حقل اختيار الطريقة الفرعية للتأمين */}
                                        <div className="col-md-12 mb-3">
                                          <label className="form-label">طريقة دفع التأمين *</label>
                                          <div className="d-flex gap-2 flex-wrap">
                                            <button
                                              type="button"
                                              onClick={() => setDebtPaymentDetails({
                                                ...debtPaymentDetails,
                                                insuranceSubMethod: 'transfer',
                                                checkNumber: '',
                                                cardNumber: '',
                                                cardType: ''
                                              })}
                                              className={`btn ${debtPaymentDetails.insuranceSubMethod === 'transfer' ? 'btn-info' : 'btn-outline-info'}`}
                                              style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                            >
                                              <i className="fas fa-exchange-alt me-1"></i>
                                              حوالة
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setDebtPaymentDetails({
                                                ...debtPaymentDetails,
                                                insuranceSubMethod: 'check',
                                                transferNumber: '',
                                                cardNumber: '',
                                                cardType: ''
                                              })}
                                              className={`btn ${debtPaymentDetails.insuranceSubMethod === 'check' ? 'btn-warning' : 'btn-outline-warning'}`}
                                              style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                            >
                                              <i className="fas fa-money-check me-1"></i>
                                              شيك
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setDebtPaymentDetails({
                                                ...debtPaymentDetails,
                                                insuranceSubMethod: 'card',
                                                transferNumber: '',
                                                checkNumber: ''
                                              })}
                                              className={`btn ${debtPaymentDetails.insuranceSubMethod === 'card' ? 'btn-purple' : 'btn-outline-purple'}`}
                                              style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                            >
                                              <i className="fas fa-credit-card me-1"></i>
                                              بطاقة
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setDebtPaymentDetails({
                                                ...debtPaymentDetails,
                                                insuranceSubMethod: 'cash',
                                                transferNumber: '',
                                                checkNumber: '',
                                                cardNumber: '',
                                                cardType: ''
                                              })}
                                              className={`btn ${debtPaymentDetails.insuranceSubMethod === 'cash' ? 'btn-success' : 'btn-outline-success'}`}
                                              style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                            >
                                              <i className="fas fa-money-bill-wave me-1"></i>
                                              نقدي
                                            </button>
                                          </div>
                                        </div>

                                        {/* حقول إضافية حسب الطريقة الفرعية */}
                                        {debtPaymentDetails.insuranceSubMethod === 'transfer' && (
                                          <div className="col-md-6 mb-3">
                                            <label className="form-label">رقم الحوالة</label>
                                            <input
                                              type="text"
                                              className="form-control"
                                              placeholder="أدخل رقم الحوالة"
                                              value={debtPaymentDetails.transferNumber}
                                              onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, transferNumber: e.target.value })}
                                            />
                                          </div>
                                        )}
                                        {debtPaymentDetails.insuranceSubMethod === 'check' && (
                                          <div className="col-md-6 mb-3">
                                            <label className="form-label">رقم الشيك</label>
                                            <input
                                              type="text"
                                              className="form-control"
                                              placeholder="أدخل رقم الشيك"
                                              value={debtPaymentDetails.checkNumber}
                                              onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, checkNumber: e.target.value })}
                                            />
                                          </div>
                                        )}
                                        {debtPaymentDetails.insuranceSubMethod === 'card' && (
                                          <>
                                            <div className="col-md-6 mb-3">
                                              <label className="form-label">رقم البطاقة</label>
                                              <input
                                                type="text"
                                                className="form-control"
                                                placeholder="xxxx-xxxx-xxxx-xxxx"
                                                value={debtPaymentDetails.cardNumber}
                                                onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, cardNumber: e.target.value })}
                                              />
                                            </div>
                                            <div className="col-md-6 mb-3">
                                              <label className="form-label">نوع البطاقة</label>
                                              <select
                                                className="form-select"
                                                value={debtPaymentDetails.cardType}
                                                onChange={(e) => setDebtPaymentDetails({ ...debtPaymentDetails, cardType: e.target.value })}
                                              >
                                                <option value="">اختر النوع</option>
                                                <option value="فيزا">فيزا</option>
                                                <option value="ماستركارد">ماستركارد</option>
                                                <option value="مدى">مدى</option>
                                                <option value="أخرى">أخرى</option>
                                              </select>
                                            </div>
                                          </>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="mt-3 d-flex justify-content-end gap-2">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => {
                              setSelectedDebtInvoice(null);
                              setDebtPaymentServices('');
                              setDebtPaymentMaterials('');
                              setDebtPaymentDoctor('');
                              setDebtDoctorSearch('');
                              setDebtSelectedBankAccount('');
                              setDebtPaymentDetails({
                                cardNumber: '',
                                cardType: '',
                                bankName: '',
                                checkNumber: '',
                                transferNumber: '',
                                insuranceCompany: '',
                                policyNumber: '',
                                coveragePercentage: '',
                                insuranceSubMethod: ''
                              });
                            }}
                          >
                            إلغاء
                          </button>
                          <button
                            type="button"
                            className="btn btn-success"
                            onClick={() => payDebt(selectedDebtInvoice)}
                            disabled={
                              (parseFloat(debtPaymentServices) || 0) <= 0 && (parseFloat(debtPaymentMaterials) || 0) <= 0 ||
                              !debtPaymentDoctor ||
                              (debtPaymentMethod !== 'cash' && !(debtPaymentMethod === 'insurance' && debtPaymentDetails.insuranceSubMethod === 'cash') && !debtSelectedBankAccount) ||
                              (debtPaymentMethod === 'insurance' && !debtPaymentDetails.insuranceCompany) ||
                              (debtPaymentMethod === 'insurance' && !debtPaymentDetails.insuranceSubMethod)
                            }
                          >
                            <i className="fas fa-check me-1"></i>
                            إنشاء فاتورة تسديد وطباعة الإيصال
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {!selectedDebtInvoice && (
                    <div className="table-scroll-container">
                      <div 
                        className={`table-responsive ${debtTableScroll.className}`} 
                        ref={(el) => { debtTableRef.current = el; debtTableScroll.ref.current = el; }}
                        onMouseDown={debtTableScroll.onMouseDown}
                        onMouseLeave={debtTableScroll.onMouseLeave}
                        onMouseUp={debtTableScroll.onMouseUp}
                        onMouseMove={debtTableScroll.onMouseMove}
                        style={{ ...debtTableScroll.style, maxHeight: '350px' }}
                      >
                        <table className="table table-hover">
                          <thead>
                          <tr>
                            <th>#</th>
                            <th>اسم المريض</th>
                            <th>رقم الهاتف</th>
                            <th>الطبيب</th>
                            <th>التاريخ</th>
                            <th>الإجمالي</th>
                            <th>مدفوع الخدمات</th>
                            <th>مدفوع المواد</th>
                            <th>المتبقي</th>
                            <th>باقي خدمات</th>
                            <th>باقي مواد</th>
                            <th width="100">الإجراء</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDebtInvoices.map((invoice, index) => {
                            const linkedSum = filteredDebtInvoices
                              .filter(inv => inv.originalInvoiceId === invoice.id)
                              .reduce((sum, inv) => sum + (inv.paidAmount || 0), 0);
                            return (
                              <tr key={invoice.id}>
                                <td>{index + 1}</td>
                                <td>{invoice.customerName}</td>
                                <td>{invoice.patientInfo?.phone || 'غير مسجل'}</td>
                                <td>{invoice.doctorName}</td>
                                <td>{new Date(invoice.date).toLocaleDateString('ar-LY')}</td>
                                <td>{invoice.total?.toFixed(2)} {currency}</td>
                                <td>{invoice.paidServices?.toFixed(2)} {currency}</td>
                                <td>{invoice.paidMaterials?.toFixed(2)} {currency}</td>
                                <td>
                                  <span className="badge bg-danger">
                                    {invoice.dynamicRemaining?.toFixed(2)} {currency}
                                  </span>
                                </td>
                                <td>
                                  <span className="badge bg-warning">
                                    {invoice.remainingServices?.toFixed(2)} {currency}
                                  </span>
                                </td>
                                <td>
                                  <span className="badge bg-info">
                                    {invoice.remainingMaterials?.toFixed(2)} {currency}
                                  </span>
                                </td>
                                <td>
                                  <button
                                    className="btn btn-warning btn-sm"
                                    onClick={() => setSelectedDebtInvoice(invoice)}
                                  >
                                    <i className="fas fa-money-check me-1"></i>
                                    سدد
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                          {filteredDebtInvoices.length === 0 && (
                            <tr>
                              <td colSpan="12" className="text-center py-4">
                                <i className="fas fa-check-circle fa-2x text-success mb-2"></i>
                                <p className="text-muted">لا توجد ديون غير مسددة</p>
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  )}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowDebtModal(false)}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {showReturnModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '1400px', margin: '20px auto' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-exchange-alt me-2"></i>
                استرجاع فاتورة
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => {
                  setShowReturnModal(false);
                  setSelectedInvoiceForReturn(null);
                }}
              ></button>
            </div>
            <div className="modal-body">
              {!selectedInvoiceForReturn ? (
                <>
                  <div className="row mb-3">
                    <div className="col-md-3">
                      <input
                        type="text"
                        placeholder="ابحث باسم المريض..."
                        value={invoiceSearch}
                        onChange={(e) => setInvoiceSearch(e.target.value)}
                        className="form-control form-control-sm"
                      />
                    </div>
                    <div className="col-md-2">
                      <input
                        type="date"
                        value={invoiceDateFilter}
                        onChange={(e) => setInvoiceDateFilter(e.target.value)}
                        className="form-control form-control-sm"
                        placeholder="التاريخ"
                      />
                    </div>
                    <div className="col-md-2">
                      <select
                        className="form-select form-select-sm"
                        value={invoiceDoctorFilter}
                        onChange={(e) => setInvoiceDoctorFilter(e.target.value)}
                      >
                        <option value="">جميع الأطباء</option>
                        {doctors.map(doctor => (
                          <option key={doctor.id} value={doctor.name}>
                            {doctor.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-2">
                      <input
                        type="text"
                        placeholder="رقم الفاتورة..."
                        value={invoiceNumberFilter}
                        onChange={(e) => setInvoiceNumberFilter(e.target.value)}
                        className="form-control form-control-sm"
                      />
                    </div>
                    <div className="col-md-3 d-flex gap-2">
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setInvoiceSearch('');
                          setInvoiceDateFilter('');
                          setInvoiceDoctorFilter('');
                          setInvoiceNumberFilter('');
                        }}
                      >
                        <i className="fas fa-times me-1"></i>
                        مسح
                      </button>
                    </div>
                  </div>

                  <div className="table-responsive">
                    <table className="table table-hover">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>رقم الفاتورة</th>
                          <th>اسم المريض</th>
                          <th>الطبيب</th>
                          <th>التاريخ</th>
                          <th>الإجمالي</th>
                          <th>مدفوع الخدمات</th>
                          <th>مدفوع المواد</th>
                          <th>آخر قيمة مدفوعة</th>
                          <th>المتبقي</th>
                          <th width="100">الإجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredInvoices.map((invoice, index) => {
                          const actualPaid = (invoice.actualPaidServices || 0) + (invoice.actualPaidMaterials || 0);
                          return (
                            <tr key={invoice.id}>
                              <td>{index + 1}</td>
                              <td>
                                <strong>{invoice.invoiceNumber}</strong>
                              </td>
                              <td>{invoice.customerName}</td>
                              <td>{invoice.doctorName}</td>
                              <td>{new Date(invoice.date).toLocaleDateString('ar-LY')}</td>
                              <td>{invoice.total?.toFixed(2)} {currency}</td>
                              <td>{invoice.paidServices?.toFixed(2)} {currency}</td>
                              <td>{invoice.paidMaterials?.toFixed(2)} {currency}</td>
                              <td>
                                <span className="badge bg-purple">
                                  {actualPaid.toFixed(2)} {currency}
                                </span>
                              </td>
                              <td>
                                <span className={`badge ${invoice.dynamicRemaining > 0 ? 'bg-warning' : 'bg-success'}`}>
                                  {invoice.dynamicRemaining?.toFixed(2)} {currency}
                                </span>
                              </td>
                              <td>
                                <button
                                  className="btn btn-purple btn-sm"
                                  onClick={() => selectInvoiceForReturn(invoice)}
                                >
                                  <i className="fas fa-undo me-1"></i>
                                  استرجاع
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredInvoices.length === 0 && (
                          <tr>
                            <td colSpan="11" className="text-center py-4">
                              <i className="fas fa-file-invoice fa-2x text-muted mb-2"></i>
                              <p className="text-muted">لا توجد فواتير</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {returnedInvoices.length > 0 && (
                    <div className="card mt-4">
                      <div className="card-header">
                        <h6 className="mb-0">
                          <i className="fas fa-history me-2"></i>
                          سجل الفواتير المرتجعة ({returnedInvoices.length})
                        </h6>
                      </div>
                      <div className="card-body p-0">
                        <div className="table-responsive">
                          <table className="table table-hover mb-0">
                            <thead>
                              <tr>
                                <th>#</th>
                                <th>رقم الإرجاع</th>
                                <th>رقم الفاتورة الأصلية</th>
                                <th>المريض</th>
                                <th>الطبيب</th>
                                <th>تاريخ الإرجاع</th>
                                <th>المبلغ المرتجع</th>
                                <th>السبب</th>
                                <th>الموظف</th>
                              </tr>
                            </thead>
                            <tbody>
                              {returnedInvoices.map((invoice, index) => (
                                <tr key={invoice.id}>
                                  <td>{index + 1}</td>
                                  <td>
                                    <strong>{invoice.returnNumber}</strong>
                                  </td>
                                  <td>{invoice.originalInvoiceNumber}</td>
                                  <td>{invoice.customerName}</td>
                                  <td>{invoice.doctorName}</td>
                                  <td>{new Date(invoice.date).toLocaleDateString('ar-LY')}</td>
                                  <td>
                                    <span className="badge bg-purple">
                                      {invoice.total?.toFixed(2)} {currency}
                                    </span>
                                  </td>
                                  <td>{invoice.reason || 'غير محدد'}</td>
                                  <td>{invoice.processedBy}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="card mb-3">
                    <div className="card-header bg-purple text-white">
                      <h6 className="mb-0">
                        <i className="fas fa-undo me-2"></i>
                        استرجاع فاتورة رقم: {selectedInvoiceForReturn.invoiceNumber}
                      </h6>
                    </div>
                    <div className="card-body">
                      <div className="row mb-3">
                        <div className="col-md-4">
                          <p><strong>المريض:</strong> {selectedInvoiceForReturn.customerName}</p>
                        </div>
                        <div className="col-md-4">
                          <p><strong>الطبيب:</strong> {selectedInvoiceForReturn.doctorName}</p>
                        </div>
                        <div className="col-md-4">
                          <p><strong>التاريخ:</strong> {new Date(selectedInvoiceForReturn.date).toLocaleDateString('ar-LY')}</p>
                        </div>
                        <div className="col-md-6">
                          <p><strong>الإجمالي الكامل:</strong> {selectedInvoiceForReturn.total?.toFixed(2)} {currency}</p>
                        </div>
                        <div className="col-md-6">
                          <p><strong>آخر قيمة مدفوعة (بما في ذلك الدفعات اللاحقة):</strong>
                            <span className="badge bg-purple ms-2">
                              {((selectedInvoiceForReturn.actualPaidServices || 0) + (selectedInvoiceForReturn.actualPaidMaterials || 0)).toFixed(2)} {currency}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="alert alert-info">
                        <i className="fas fa-info-circle me-2"></i>
                        <strong>ملاحظة:</strong> يتم الإرجاع من المبلغ المدفوع الفعلي فقط (الدفعة الأصلية + الدفعات اللاحقة). الحد الأقصى للإرجاع هو آخر قيمة مدفوعة: {((selectedInvoiceForReturn.actualPaidServices || 0) + (selectedInvoiceForReturn.actualPaidMaterials || 0)).toFixed(2)} {currency}
                      </div>

                      <div className="table-responsive mb-3">
                        <table className="table table-bordered">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>اسم العنصر</th>
                              <th>النوع</th>
                              <th>الكمية المشتراة</th>
                              <th>الكمية المراد إرجاعها</th>
                              <th>السعر</th>
                              <th>الإجمالي</th>
                            </tr>
                          </thead>
                          <tbody>
                            {returnItems.map((item, index) => (
                              <tr key={index}>
                                <td>{index + 1}</td>
                                <td>{item.name}</td>
                                <td>
                                  <span className={`badge ${item.type === 'material' ? 'bg-warning' : 'bg-info'}`}>
                                    {item.type === 'material' ? 'مادة' : 'خدمة'}
                                  </span>
                                </td>
                                <td>{item.quantity}</td>
                                <td>
                                  <div className="input-group input-group-sm" style={{ width: '120px' }}>
                                    <input
                                      type="number"
                                      className="form-control"
                                      value={item.returnQuantity}
                                      onChange={(e) => updateReturnQuantity(index, parseInt(e.target.value) || 0)}
                                      min="0"
                                      max={item.quantity}
                                    />
                                    <span className="input-group-text">/{item.quantity}</span>
                                  </div>
                                </td>
                                <td>{item.price?.toFixed(2)} {currency}</td>
                                <td>
                                  <strong>{(item.price * item.returnQuantity).toFixed(2)} {currency}</strong>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="row">
                        <div className="col-md-6">
                          <label className="form-label">سبب الإرجاع (اختياري)</label>
                          <textarea
                            className="form-control"
                            value={returnReason}
                            onChange={(e) => setReturnReason(e.target.value)}
                            rows="3"
                            placeholder="أدخل سبب الإرجاع (اختياري)..."
                          ></textarea>
                        </div>
                        <div className="col-md-6">
                          <div className="card">
                            <div className="card-body">
                              <h6 className="card-title">ملخص الإرجاع</h6>
                              <div className="d-flex justify-content-between mb-2">
                                <span>الإجمالي الكامل:</span>
                                <strong>{selectedInvoiceForReturn.total?.toFixed(2)} {currency}</strong>
                              </div>
                              <div className="d-flex justify-content-between mb-2">
                                <span>آخر قيمة مدفوعة:</span>
                                <strong className="text-purple">{((selectedInvoiceForReturn.actualPaidServices || 0) + (selectedInvoiceForReturn.actualPaidMaterials || 0)).toFixed(2)} {currency}</strong>
                              </div>
                              <div className="d-flex justify-content-between mb-2">
                                <span>المبلغ المرتجع:</span>
                                <strong className="text-danger">-{returnTotal.toFixed(2)} {currency}</strong>
                              </div>
                              <hr />
                              <div className="d-flex justify-content-between">
                                <span>المدفوع بعد الإرجاع:</span>
                                <strong className="text-success">{(((selectedInvoiceForReturn.actualPaidServices || 0) + (selectedInvoiceForReturn.actualPaidMaterials || 0)) - returnTotal).toFixed(2)} {currency}</strong>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="card-footer">
                      <div className="d-flex justify-content-between">
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setSelectedInvoiceForReturn(null);
                            setReturnItems([]);
                            setReturnTotal(0);
                            setReturnReason('');
                          }}
                        >
                          <i className="fas fa-arrow-right me-1"></i>
                          العودة للقائمة
                        </button>
                        <button
                          type="button"
                          className="btn btn-success"
                          onClick={processReturn}
                          disabled={returnTotal <= 0 || returnTotal > ((selectedInvoiceForReturn?.actualPaidServices || 0) + (selectedInvoiceForReturn?.actualPaidMaterials || 0))}
                        >
                          <i className="fas fa-check me-1"></i>
                          تأكيد الإرجاع وطباعة الإيصال
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowReturnModal(false);
                  setSelectedInvoiceForReturn(null);
                }}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="row g-3">
        <div className="col-12 col-lg-7">
          <div className="card h-100">
            <div className="card-header py-2">
              <div className="row align-items-center g-2">
                <div className="col-12 col-md-6">
                  <div className="nav nav-pills">
                    <button
                      className={`nav-link btn-sm me-2 ${activeTab === 'services' ? 'active' : ''}`}
                      onClick={() => setActiveTab('services')}
                      style={{
                        background: activeTab === 'services' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : '#f8f9fa',
                        color: activeTab === 'services' ? 'white' : '#495057',
                        border: '1px solid #dee2e6',
                        borderRadius: '20px',
                        padding: '0.4rem 1rem',
                        fontWeight: '600',
                        transition: 'all 0.3s ease',
                        boxShadow: activeTab === 'services' ? '0 4px 6px rgba(74, 144, 226, 0.3)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                      onMouseEnter={(e) => {
                        if (activeTab !== 'services') {
                          e.currentTarget.style.background = '#e9ecef';
                          e.currentTarget.style.transform = 'translateY(-2px)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (activeTab !== 'services') {
                          e.currentTarget.style.background = '#f8f9fa';
                          e.currentTarget.style.transform = 'translateY(0)';
                        }
                      }}
                    >
                      <i className="fas fa-stethoscope me-1"></i>
                      العلاجات ({products.filter(p => p.type === 'service').length})
                    </button>
                    <button
                      className={`nav-link btn-sm ${activeTab === 'materials' ? 'active' : ''}`}
                      onClick={() => setActiveTab('materials')}
                      style={{
                        background: activeTab === 'materials' ? 'linear-gradient(135deg, #ffc107 0%, #e0a800 100%)' : '#f8f9fa',
                        color: activeTab === 'materials' ? 'white' : '#495057',
                        border: '1px solid #dee2e6',
                        borderRadius: '20px',
                        padding: '0.4rem 1rem',
                        fontWeight: '600',
                        transition: 'all 0.3s ease',
                        boxShadow: activeTab === 'materials' ? '0 4px 6px rgba(255, 193, 7, 0.3)' : 'none',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                      onMouseEnter={(e) => {
                        if (activeTab !== 'materials') {
                          e.currentTarget.style.background = '#e9ecef';
                          e.currentTarget.style.transform = 'translateY(-2px)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (activeTab !== 'materials') {
                          e.currentTarget.style.background = '#f8f9fa';
                          e.currentTarget.style.transform = 'translateY(0)';
                        }
                      }}
                    >
                      <i className="fas fa-pills me-1"></i>
                      المواد ({products.filter(p => p.type === 'material').length})
                    </button>
                  </div>
                </div>
                <div className="col-12 col-md-6">
                  <div className="search-box">
                    <input
                      type="text"
                      placeholder={`ابحث عن ${activeTab === 'services' ? 'علاج...' : 'مادة...'}`}
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="form-control form-control-sm"
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="card-body p-2">
              <div className="products-scroll-container" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                <div className="row g-2">
                  {filteredProducts
                    .filter(product => activeTab === 'services' ? product.type === 'service' : product.type === 'material')
                    .map(treatment => (
                      <div key={treatment.id} className="col-6 col-sm-4 col-md-4 col-lg-4">
                        <div className="card treatment-card h-100">
                          <div className="card-body text-center p-2">
                            <h6 className="card-title mb-1" style={{ fontSize: '0.8rem', lineHeight: '1.2' }}>
                              {treatment.name}
                            </h6>
                            <p className="card-text text-success fw-bold mb-1 small">
                              {(treatment.price || 0).toFixed(2)} {currency}
                            </p>
                            <p className="card-text text-muted small mb-1">
                              <span className={`badge ${treatment.type === 'service' ? 'bg-info' : 'bg-warning'}`}>
                                {treatment.type === 'service' ? 'خدمة' : 'مادة'}
                              </span>
                              {treatment.type === 'material' && (
                                <span className="badge bg-secondary ms-1">
                                  {treatment.quantity || 0} متوفر
                                </span>
                              )}
                            </p>
                            {treatment.duration && treatment.type === 'service' && (
                              <p className="card-text text-muted small mb-2">
                                <i className="fas fa-clock me-1"></i>
                                {treatment.duration} دقيقة
                              </p>
                            )}
                            <button
                              className="btn btn-primary btn-sm w-100"
                              onClick={() => addToCart(treatment)}
                              style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                              disabled={treatment.type === 'material' && (treatment.quantity || 0) <= 0}
                            >
                              <i className="fas fa-plus me-1"></i>
                              إضافة
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  {filteredProducts.filter(product => activeTab === 'services' ? product.type === 'service' : product.type === 'material').length === 0 && (
                    <div className="col-12 text-center py-4">
                      <i className="fas fa-search fa-2x text-muted mb-2"></i>
                      <h6 className="text-muted">لا توجد {activeTab === 'services' ? 'علاجات' : 'مواد'}</h6>
                      <p className="text-muted small">
                        {searchTerm ? 'لم يتم العثور على نتائج تطابق بحثك' : 'لم تقم بإضافة أي عناصر بعد'}
                      </p>
                      {searchTerm && (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => setSearchTerm('')}
                        >
                          مسح البحث
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-5">
          <div className="card h-100">
            <div className="card-header py-2">
              <h6 className="mb-0">
                <i className="fas fa-user-injured me-1"></i>
                معلومات المريض والعلاجات
              </h6>
            </div>
            <div className="card-body p-2">
              <div className="mb-3">
                <label className="form-label small fw-bold">اختر الطبيب {cart.some(item => item.type === 'service') ? '(إجباري للعلاجات)' : '(اختياري للمواد)'}</label>
                <div className="position-relative">
                  <div className="input-group">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="ابحث عن طبيب..."
                      value={doctorSearch}
                      onChange={(e) => setDoctorSearch(e.target.value)}
                      onFocus={() => setShowDoctorDropdown(true)}
                    />
                    <button
                      className="btn btn-outline-secondary btn-sm"
                      type="button"
                      onClick={() => setShowDoctorDropdown(!showDoctorDropdown)}
                    >
                      <i className={`fas fa-chevron-${showDoctorDropdown ? 'up' : 'down'}`}></i>
                    </button>
                  </div>
                  {showDoctorDropdown && (
                    <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                      style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                      {filteredDoctors.slice(0, 50).map(doctor => (
                        <div key={doctor.id}
                          className="dropdown-item cursor-pointer p-2 hover-bg-light"
                          onClick={() => selectDoctor(doctor)}
                          style={{ cursor: 'pointer' }}>
                          {doctor.name}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {selectedDoctorName && (
                  <div className="alert alert-info p-2 mt-2 small">
                    <i className="fas fa-user-md me-1"></i>
                    الطبيب المحدد: {selectedDoctorName}
                  </div>
                )}
                {selectedDoctor && (
                  <div className="mt-2">
                    <label className="form-label small fw-bold">
                      <i className="fas fa-percentage me-1"></i>
                      نسبة الطبيب من هذه الحالة (إجباري) *
                    </label>
                    <select
                      className={`form-select form-select-sm ${!doctorCasePercentage ? 'border-danger' : 'border-success'}`}
                      value={doctorCasePercentage}
                      onChange={(e) => setDoctorCasePercentage(e.target.value)}
                      required
                    >
                      <option value="">اختر النسبة</option>
                      <option value="30">30%</option>
                      <option value="35">35%</option>
                      <option value="40">40%</option>
                      <option value="45">45%</option>
                      <option value="50">50%</option>
                      <option value="60">60%</option>
                      <option value="65">65%</option>
                      <option value="70">70%</option>
                    </select>
                    {!doctorCasePercentage && (
                      <div className="text-danger small mt-1">
                        <i className="fas fa-exclamation-circle me-1"></i>
                        يجب تحديد نسبة الطبيب
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mb-3">
                <label className="form-label small fw-bold">اختر المريض (إجباري)</label>
                <div className="position-relative">
                  <div className="input-group">
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="ابحث عن مريض..."
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      onFocus={() => setShowPatientDropdown(true)}
                    />
                    <button
                      className="btn btn-outline-secondary btn-sm"
                      type="button"
                      onClick={() => setShowPatientDropdown(!showPatientDropdown)}
                    >
                      <i className={`fas fa-chevron-${showPatientDropdown ? 'up' : 'down'}`}></i>
                    </button>
                  </div>
                  {showPatientDropdown && (
                    <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                      style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                      {filteredCustomers.slice(0, 50).map(customer => (
                        <div key={customer.id}
                          className="dropdown-item cursor-pointer p-2 hover-bg-light"
                          onClick={() => selectPatient(customer)}
                          style={{ cursor: 'pointer' }}>
                          {customer.name} {customer.phone ? `(${customer.phone})` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {patientInfo.name && (
                <div className="alert alert-info p-2 mb-2">
                  <div className="d-flex align-items-start">
                    <i className="fas fa-user-circle me-2 mt-1"></i>
                    <div className="flex-grow-1">
                      <strong className="small">{patientInfo.name}</strong>
                      {patientInfo.phone && (
                        <div className="small">📞 {patientInfo.phone}</div>
                      )}
                      {patientInfo.age && (
                        <div className="small">🎂 العمر: {patientInfo.age}</div>
                      )}
                      {patientInfo.gender && (
                        <div className="small">👤 الجنس: {patientInfo.gender === 'male' ? 'ذكر' : (patientInfo.gender === 'female' ? 'أنثى' : patientInfo.gender)}</div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="mb-3">
                <label className="form-label small fw-bold">
                  <i className="fas fa-calendar-alt me-1"></i>
                  تاريخ العلاج (إجباري)
                </label>
                <input
                  type="date"
                  className={`form-control form-control-sm ${!treatmentDate ? 'border-danger' : 'border-success'}`}
                  value={treatmentDate}
                  onChange={(e) => setTreatmentDate(e.target.value)}
                  required
                />
                {!treatmentDate && (
                  <div className="text-danger small mt-1">
                    <i className="fas fa-exclamation-circle me-1"></i>
                    يجب اختيار التاريخ قبل تسجيل العلاج
                  </div>
                )}
              </div>

              <div className="cart-section mt-3">
                <div style={{
                  background: 'linear-gradient(135deg, rgba(74, 144, 226, 0.1) 0%, rgba(53, 122, 189, 0.05) 100%)',
                  border: '2px solid rgba(74, 144, 226, 0.2)',
                  borderRadius: '12px',
                  padding: '1rem'
                }}>
                  <div className="cart-header mb-2" style={{
                    background: 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '8px',
                    color: 'white'
                  }}>
                    <div className="d-flex justify-content-between align-items-center">
                      <div className="d-flex align-items-center gap-2">
                        <i className="fas fa-teeth"></i>
                        <h6 className="mb-0 fw-bold">قائمة العلاجات والمواد ({cart.length})</h6>
                      </div>
                    </div>
                  </div>

                  <div className="cart-items-container" style={{
                    maxHeight: '200px',
                    overflowY: 'auto',
                    paddingRight: '0.5rem'
                  }}>
                    {cart.length === 0 ? (
                      <div className="text-center py-4">
                        <i className="fas fa-teeth fa-2x mb-2" style={{ color: '#4a90e2', opacity: 0.4 }}></i>
                        <p className="text-muted mb-0" style={{ fontSize: '0.9rem' }}>
                          لم يتم إضافة أي علاجات أو مواد
                        </p>
                      </div>
                    ) : (
                      cart.map((item, index) => (
                        <div key={item.id} className="cart-item mb-2" style={{
                          background: 'white',
                          borderRadius: '8px',
                          padding: '0.5rem',
                          border: '1px solid rgba(74, 144, 226, 0.15)',
                          borderLeft: `4px solid ${item.type === 'service' ? '#4a90e2' : '#ffc107'}`
                        }}>
                          <div className="d-flex justify-content-between align-items-center">
                            <div className="flex-grow-1">
                              <div className="d-flex align-items-center gap-2 mb-1">
                                <span style={{
                                  background: item.type === 'service' ? '#4a90e2' : '#ffc107',
                                  color: 'white',
                                  width: '20px',
                                  height: '20px',
                                  borderRadius: '50%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.7rem',
                                  fontWeight: 'bold'
                                }}>
                                  {index + 1}
                                </span>
                                <div>
                                  <strong style={{ fontSize: '0.85rem', color: '#2c3e50' }}>
                                    {item.name}
                                  </strong>
                                  <span className={`badge ${item.type === 'service' ? 'bg-info' : 'bg-warning'}`} style={{ fontSize: '0.6rem', marginLeft: '5px' }}>
                                    {item.type === 'service' ? 'خدمة' : 'مادة'}
                                  </span>
                                  {item.type === 'material' && (
                                    <span className="badge bg-secondary ms-1" style={{ fontSize: '0.6rem' }}>
                                      متوفر: {item.originalQuantity || 0}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="d-flex justify-content-between align-items-center">
                                <div className="d-flex align-items-center gap-2">
                                  <div className="btn-group btn-group-sm" role="group">
                                    <button
                                      className="btn btn-outline-secondary"
                                      onClick={() => updateQuantity(item.id, (item.quantity || 1) - 1)}
                                      disabled={(item.quantity || 1) <= 1}
                                      style={{ padding: '0.1rem 0.3rem', fontSize: '0.7rem' }}
                                    >
                                      <i className="fas fa-minus"></i>
                                    </button>
                                    <span className="btn btn-outline-secondary" style={{
                                      padding: '0.1rem 0.5rem',
                                      fontSize: '0.75rem',
                                      fontWeight: 'bold',
                                      pointerEvents: 'none',
                                      minWidth: '30px'
                                    }}>
                                      {item.quantity || 1}
                                    </span>
                                    <button
                                      className="btn btn-outline-secondary"
                                      onClick={() => updateQuantity(item.id, (item.quantity || 1) + 1)}
                                      style={{ padding: '0.1rem 0.3rem', fontSize: '0.7rem' }}
                                    >
                                      <i className="fas fa-plus"></i>
                                    </button>
                                  </div>
                                  <span style={{ fontSize: '0.75rem', color: '#7f8c8d' }}>
                                    × {(item.price || 0).toFixed(2)} {currency}
                                  </span>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                  <strong style={{ color: '#4a90e2', fontSize: '0.85rem' }}>
                                    {((item.price || 0) * (item.quantity || 1)).toFixed(2)} {currency}
                                  </strong>
                                  <button
                                    className="btn btn-sm"
                                    onClick={() => removeFromCart(item.id)}
                                    title="حذف"
                                    style={{
                                      padding: '0.1rem 0.3rem',
                                      fontSize: '0.75rem',
                                      background: 'rgba(220, 53, 69, 0.1)',
                                      color: '#dc3545',
                                      border: '1px solid rgba(220, 53, 69, 0.2)'
                                    }}
                                  >
                                    <i className="fas fa-trash-alt"></i>
                                  </button>
                                </div>
                              </div>
                              {/* حقل إدخال رقم السن (يمكن إدخال UR1, UL2, ...) */}
                              <div className="mt-1">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="رقم السن (اختياري) مثال UR1"
                                  value={item.toothNumber || ''}
                                  onChange={(e) => updateToothNumber(item.id, e.target.value)}
                                  style={{ fontSize: '0.7rem' }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {cart.length > 0 && (
                <div className="cart-summary mt-3">
                  <div style={{
                    background: 'white',
                    borderRadius: '12px',
                    padding: '1rem',
                    border: '2px solid rgba(74, 144, 226, 0.15)'
                  }}>
                    <div className="summary-section mb-3">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>إجمالي الخدمات</span>
                        <span style={{ fontSize: '1rem', fontWeight: '600', color: '#2c3e50' }}>
                          {servicesTotal.toFixed(2)} {currency}
                        </span>
                      </div>
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>إجمالي المواد</span>
                        <span style={{ fontSize: '1rem', fontWeight: '600', color: '#2c3e50' }}>
                          {materialsTotal.toFixed(2)} {currency}
                        </span>
                      </div>
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>المجموع الفرعي</span>
                        <span style={{ fontSize: '1rem', fontWeight: '600', color: '#2c3e50' }}>
                          {(servicesTotal + materialsTotal).toFixed(2)} {currency}
                        </span>
                      </div>

                      {/* حقل خصم الخدمات - يظهر فقط عند وجود خدمات في السلة */}
                      {cart.some(item => item.type === 'service') && (
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>خصم الخدمات</span>
                        <div className="input-group input-group-sm" style={{ width: '100px' }}>
                          <input
                            type="number"
                            min="0"
                            max={servicesTotal}
                            value={servicesDiscount}
                            onChange={(e) => {
                              const val = e.target.value === '' ? '' : Math.min(Math.max(0, parseFloat(e.target.value) || 0), servicesTotal).toString();
                              setServicesDiscount(val);
                            }}
                            className="form-control form-control-sm text-center"
                            placeholder="0"
                          />
                          <span className="input-group-text" style={{ fontSize: '0.75rem' }}>{currency}</span>
                        </div>
                      </div>
                      )}

                      {/* حقل خصم المواد - يظهر فقط عند وجود مواد في السلة */}
                      {cart.some(item => item.type === 'material') && (
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>خصم المواد</span>
                        <div className="input-group input-group-sm" style={{ width: '100px' }}>
                          <input
                            type="number"
                            min="0"
                            max={materialsTotal}
                            value={materialsDiscount}
                            onChange={(e) => {
                              const val = e.target.value === '' ? '' : Math.min(Math.max(0, parseFloat(e.target.value) || 0), materialsTotal).toString();
                              setMaterialsDiscount(val);
                            }}
                            className="form-control form-control-sm text-center"
                            placeholder="0"
                          />
                          <span className="input-group-text" style={{ fontSize: '0.75rem' }}>{currency}</span>
                        </div>
                      </div>
                      )}

                      {/* إبقاء حقل الخصم العام مخفياً أو ثانوياً إذا لزم الأمر، هنا سأقوم بإخفائه طالما استبدلناه */}
                      {/* {discount > 0 && (
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>خصم إضافي</span>
                          <span style={{ fontSize: '0.9rem', fontWeight: '600' }}>{parseFloat(discount).toFixed(2)} {currency}</span>
                        </div>
                      )} */}

                      <div className="d-flex justify-content-between align-items-center mb-2 pt-2" style={{ borderTop: '1px dashed #ddd' }}>
                        <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>السعر بعد الخصم</span>
                        <span style={{ fontSize: '1rem', fontWeight: 'bold', color: '#28a745' }}>
                          {calculateTotal().toFixed(2)} {currency}
                        </span>
                      </div>

                      <div className="d-flex justify-content-between align-items-center mt-3 pt-3" style={{
                        borderTop: '2px solid rgba(74, 144, 226, 0.2)',
                        background: 'linear-gradient(135deg, rgba(74, 144, 226, 0.1) 0%, rgba(53, 122, 189, 0.05) 100%)',
                        padding: '0.75rem',
                        borderRadius: '8px'
                      }}>
                        <span style={{ fontSize: '1.05rem', fontWeight: 'bold', color: '#2c3e50' }}>
                          الإجمالي النهائي
                        </span>
                        <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: '#4a90e2' }}>
                          {calculateTotal().toFixed(2)} {currency}
                        </span>
                      </div>
                    </div>

                    {/* ========== تم إزالة بطاقة تفاصيل الباقي من هنا ========== */}

                    <div className="mb-3">
                      <label style={{ fontSize: '0.9rem', fontWeight: '600', color: '#2c3e50', marginBottom: '0.5rem' }}>
                        نسبة التغطية التأمينية
                      </label>
                      <div className="input-group input-group-sm">
                        <input
                          type="number"
                          className="form-control"
                          value={insuranceCoverage}
                          onChange={(e) => {
                            const value = e.target.value === '' ? '' : Math.min(100, Math.max(0, parseFloat(e.target.value) || 0));
                            setInsuranceCoverage(value === '' ? '' : value.toString());
                          }}
                          min="0"
                          max="100"
                          step="1"
                          placeholder="0"
                        />
                        <span className="input-group-text">%</span>
                      </div>
                    </div>

                    <div className="payment-section mb-3">
                      <label style={{ fontSize: '0.9rem', fontWeight: '600', color: '#2c3e50', marginBottom: '0.5rem' }}>
                        طريقة الدفع *
                      </label>
                      <div className="d-flex gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('cash');
                            setSelectedBankAccount('');
                            setPaymentDetails({
                              cardNumber: '',
                              cardType: '',
                              bankName: '',
                              checkNumber: '',
                              transferNumber: '',
                              insuranceCompany: '',
                              policyNumber: '',
                              coveragePercentage: '',
                              insuranceSubMethod: ''
                            });
                          }}
                          className={`btn ${paymentMethod === 'cash' ? 'btn-primary' : 'btn-outline-primary'}`}
                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                        >
                          <i className="fas fa-money-bill-wave me-1"></i>
                          نقدي
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('card');
                            setPaymentDetails(prev => ({ ...prev, bankName: '', cardNumber: '', cardType: '' }));
                          }}
                          className={`btn ${paymentMethod === 'card' ? 'btn-purple' : 'btn-outline-purple'}`}
                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                        >
                          <i className="fas fa-credit-card me-1"></i>
                          بطاقة
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('transfer');
                            setPaymentDetails(prev => ({ ...prev, bankName: '', transferNumber: '' }));
                          }}
                          className={`btn ${paymentMethod === 'transfer' ? 'btn-info' : 'btn-outline-info'}`}
                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                        >
                          <i className="fas fa-exchange-alt me-1"></i>
                          حوالة
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('check');
                            setPaymentDetails(prev => ({ ...prev, bankName: '', checkNumber: '' }));
                          }}
                          className={`btn ${paymentMethod === 'check' ? 'btn-warning' : 'btn-outline-warning'}`}
                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                        >
                          <i className="fas fa-money-check me-1"></i>
                          شيك
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('insurance');
                            setPaymentDetails(prev => ({ ...prev, insuranceCompany: '', policyNumber: '', coveragePercentage: '', insuranceSubMethod: '' }));
                          }}
                          className={`btn ${paymentMethod === 'insurance' ? 'btn-success' : 'btn-outline-success'}`}
                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                        >
                          <i className="fas fa-shield-alt me-1"></i>
                          تأمين
                        </button>
                      </div>
                    </div>

                    {paymentMethod !== 'cash' && (
                      <div className="row mt-3">
                        <div className="col-md-12">
                          <div className="card border-info">
                            <div className="card-header bg-info text-white py-2">
                              <h6 className="mb-0">
                                <i className="fas fa-university me-2"></i>
                                تفاصيل الدفع - {getPaymentMethodText(paymentMethod)}
                              </h6>
                            </div>
                            <div className="card-body">
                              <div className="row">
                                {!(paymentMethod === 'insurance' && paymentDetails.insuranceSubMethod === 'cash') && (
                                  <div className="col-md-6 mb-3">
                                    <label className="form-label">اختر المصرف *</label>
                                    <div className="position-relative">
                                      <div className="input-group">
                                        <input
                                          type="text"
                                          className="form-control"
                                          placeholder="ابحث باسم المصرف..."
                                          value={bankSearch}
                                          onChange={(e) => setBankSearch(e.target.value)}
                                          onFocus={() => setShowBankDropdown(true)}
                                        />
                                        <button
                                          className="btn btn-outline-secondary"
                                          type="button"
                                          onClick={() => setShowBankDropdown(!showBankDropdown)}
                                        >
                                          <i className={`fas fa-chevron-${showBankDropdown ? 'up' : 'down'}`}></i>
                                        </button>
                                      </div>
                                      {showBankDropdown && (
                                        <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                                          style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                                          {filteredBanks.map(bank => (
                                            <div key={bank.id}
                                              className="dropdown-item cursor-pointer p-2 hover-bg-light"
                                              onClick={() => selectBank(bank)}
                                              style={{ cursor: 'pointer' }}>
                                              {bank.bankName} - {bank.accountNumber}
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                    {selectedBankName && (
                                      <div className="alert alert-success p-2 mt-2 small">
                                        <i className="fas fa-check-circle me-1"></i>
                                        المصرف المحدد: {selectedBankName}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {paymentMethod === 'card' && (
                                  <>
                                    <div className="col-md-3 mb-3">
                                      <label className="form-label">رقم البطاقة</label>
                                      <input
                                        type="text"
                                        className="form-control"
                                        placeholder="xxxx-xxxx-xxxx-xxxx"
                                        value={paymentDetails.cardNumber}
                                        onChange={(e) => setPaymentDetails({ ...paymentDetails, cardNumber: e.target.value })}
                                      />
                                    </div>
                                    <div className="col-md-3 mb-3">
                                      <label className="form-label">نوع البطاقة</label>
                                      <select
                                        className="form-select"
                                        value={paymentDetails.cardType}
                                        onChange={(e) => setPaymentDetails({ ...paymentDetails, cardType: e.target.value })}
                                      >
                                        <option value="">اختر النوع</option>
                                        <option value="فيزا">فيزا</option>
                                        <option value="ماستركارد">ماستركارد</option>
                                        <option value="مدى">مدى</option>
                                        <option value="أخرى">أخرى</option>
                                      </select>
                                    </div>
                                  </>
                                )}

                                {paymentMethod === 'transfer' && (
                                  <div className="col-md-6 mb-3">
                                    <label className="form-label">رقم الحوالة</label>
                                    <input
                                      type="text"
                                      className="form-control"
                                      placeholder="أدخل رقم الحوالة"
                                      value={paymentDetails.transferNumber}
                                      onChange={(e) => setPaymentDetails({ ...paymentDetails, transferNumber: e.target.value })}
                                    />
                                  </div>
                                )}

                                {paymentMethod === 'check' && (
                                  <div className="col-md-6 mb-3">
                                    <label className="form-label">رقم الشيك</label>
                                    <input
                                      type="text"
                                      className="form-control"
                                      placeholder="أدخل رقم الشيك"
                                      value={paymentDetails.checkNumber}
                                      onChange={(e) => setPaymentDetails({ ...paymentDetails, checkNumber: e.target.value })}
                                    />
                                  </div>
                                )}

                                {paymentMethod === 'insurance' && (
                                  <>
                                    {/* إضافة حقل شركة التأمين */}
                                    <div className="col-md-4 mb-3">
                                      <label className="form-label">شركة التأمين *</label>
                                      <div className="position-relative">
                                        <div className="input-group">
                                          <input
                                            type="text"
                                            className="form-control"
                                            placeholder="ابحث عن شركة تأمين..."
                                            value={insuranceCompanySearch}
                                            onChange={(e) => setInsuranceCompanySearch(e.target.value)}
                                            onFocus={() => setShowInsuranceDropdown(true)}
                                          />
                                          <button
                                            className="btn btn-outline-secondary"
                                            type="button"
                                            onClick={() => setShowInsuranceDropdown(!showInsuranceDropdown)}
                                          >
                                            <i className={`fas fa-chevron-${showInsuranceDropdown ? 'up' : 'down'}`}></i>
                                          </button>
                                        </div>
                                        {showInsuranceDropdown && (
                                          <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                                            style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                                            {filteredInsuranceCompanies.map(company => (
                                              <div key={company.id}
                                                className="dropdown-item cursor-pointer p-2 hover-bg-light"
                                                onClick={() => selectInsuranceCompany(company)}
                                                style={{ cursor: 'pointer' }}>
                                                {company.companyName} {company.insuranceCode ? `(${company.insuranceCode})` : ''}
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                      {paymentDetails.insuranceCompany && (
                                        <div className="alert alert-success p-1 mt-1 small">
                                          <i className="fas fa-check-circle me-1"></i>
                                          {paymentDetails.insuranceCompany} ✔️
                                        </div>
                                      )}
                                    </div>
                                    <div className="col-md-4 mb-3">
                                      <label className="form-label">رقم البوليصة</label>
                                      <input
                                        type="text"
                                        className="form-control"
                                        placeholder="رقم وثيقة التأمين"
                                        value={paymentDetails.policyNumber}
                                        onChange={(e) => setPaymentDetails({ ...paymentDetails, policyNumber: e.target.value })}
                                      />
                                    </div>
                                    <div className="col-md-4 mb-3">
                                      <label className="form-label">نسبة التغطية %</label>
                                      <input
                                        type="number"
                                        className="form-control"
                                        placeholder="0-100"
                                        min="0"
                                        max="100"
                                        value={paymentDetails.coveragePercentage}
                                        onChange={(e) => setPaymentDetails({ ...paymentDetails, coveragePercentage: e.target.value })}
                                      />
                                    </div>
                                    <div className="col-md-12 mb-3">
                                      <label className="form-label">طريقة دفع التأمين *</label>
                                      <div className="d-flex gap-2 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => setPaymentDetails({ ...paymentDetails, insuranceSubMethod: 'transfer' })}
                                          className={`btn ${paymentDetails.insuranceSubMethod === 'transfer' ? 'btn-info' : 'btn-outline-info'}`}
                                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                        >
                                          <i className="fas fa-exchange-alt me-1"></i>
                                          حوالة
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPaymentDetails({ ...paymentDetails, insuranceSubMethod: 'check' })}
                                          className={`btn ${paymentDetails.insuranceSubMethod === 'check' ? 'btn-warning' : 'btn-outline-warning'}`}
                                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                        >
                                          <i className="fas fa-money-check me-1"></i>
                                          شيك
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPaymentDetails({ ...paymentDetails, insuranceSubMethod: 'card' })}
                                          className={`btn ${paymentDetails.insuranceSubMethod === 'card' ? 'btn-purple' : 'btn-outline-purple'}`}
                                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                        >
                                          <i className="fas fa-credit-card me-1"></i>
                                          بطاقة
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPaymentDetails({ ...paymentDetails, insuranceSubMethod: 'cash' })}
                                          className={`btn ${paymentDetails.insuranceSubMethod === 'cash' ? 'btn-success' : 'btn-outline-success'}`}
                                          style={{ fontSize: '0.9rem', padding: '0.4rem 0.8rem' }}
                                        >
                                          <i className="fas fa-money-bill-wave me-1"></i>
                                          نقدي
                                        </button>
                                      </div>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="payment-amounts mb-3">
                      {/* حقل المدفوع للخدمات (يظهر فقط إذا وجدت خدمات) */}
                      {servicesTotal > 0 && (
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>
                            المدفوع للخدمات (أقصى {Math.max(0, servicesTotal - (parseFloat(servicesDiscount) || 0)).toFixed(2)} {currency})
                          </span>
                          <div className="d-flex align-items-center gap-2">
                            <div className="input-group input-group-sm" style={{ width: '150px' }}>
                              <input
                                type="number"
                                min="0"
                                max={Math.max(0, servicesTotal - (parseFloat(servicesDiscount) || 0))}
                                value={paidServices}
                                onChange={(e) => {
                                  const value = e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0);
                                  const netServices = Math.max(0, servicesTotal - (parseFloat(servicesDiscount) || 0));
                                  setPaidServices(value === '' ? '' : Math.min(value, netServices).toString());
                                }}
                                className="form-control form-control-sm text-center"
                                placeholder="0"
                                style={{ fontWeight: '600', fontSize: '1rem', padding: '0.5rem' }}
                              />
                              <span className="input-group-text" style={{ fontSize: '0.9rem' }}>{currency}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* حقل المدفوع للمواد (يظهر فقط إذا وجدت مواد) */}
                      {materialsTotal > 0 && (
                        <div className="d-flex justify-content-between align-items-center mb-2">
                          <span style={{ fontSize: '0.9rem', color: '#6c757d' }}>
                            المدفوع للمواد (أقصى {Math.max(0, materialsTotal - (parseFloat(materialsDiscount) || 0)).toFixed(2)} {currency})
                          </span>
                          <div className="d-flex align-items-center gap-2">
                            <div className="input-group input-group-sm" style={{ width: '150px' }}>
                              <input
                                type="number"
                                min="0"
                                max={Math.max(0, materialsTotal - (parseFloat(materialsDiscount) || 0))}
                                value={paidMaterials}
                                onChange={(e) => {
                                  const value = e.target.value === '' ? '' : Math.max(0, parseFloat(e.target.value) || 0);
                                  const netMaterials = Math.max(0, materialsTotal - (parseFloat(materialsDiscount) || 0));
                                  setPaidMaterials(value === '' ? '' : Math.min(value, netMaterials).toString());
                                }}
                                className="form-control form-control-sm text-center"
                                placeholder="0"
                                style={{ fontWeight: '600', fontSize: '1rem', padding: '0.5rem' }}
                              />
                              <span className="input-group-text" style={{ fontSize: '0.9rem' }}>{currency}</span>
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="d-flex justify-content-between align-items-center" style={{
                        background: remainingAmount > 0 ? 'rgba(255, 193, 7, 0.1)' : 'rgba(40, 167, 69, 0.1)',
                        padding: '1rem',
                        borderRadius: '8px'
                      }}>
                        <span style={{ fontSize: '1.1rem', fontWeight: '600', color: remainingAmount > 0 ? '#ffc107' : '#28a745' }}>
                          الباقي
                        </span>
                        <span style={{ fontSize: '1.3rem', fontWeight: 'bold', color: remainingAmount > 0 ? '#ffc107' : '#28a745' }}>
                          {remainingAmount.toFixed(2)} {currency}
                        </span>
                      </div>
                    </div>

                    <div className="mb-3">
                      <label style={{ fontSize: '0.9rem', fontWeight: '600', color: '#2c3e50', marginBottom: '0.5rem' }}>
                        موعد المتابعة
                      </label>
                      <input
                        type="date"
                        className="form-control form-control-sm mb-2"
                        value={nextAppointmentDate}
                        onChange={(e) => setNextAppointmentDate(e.target.value)}
                        min={new Date().toISOString().split('T')[0]}
                        style={{ fontSize: '0.9rem', padding: '0.5rem' }}
                      />
                      <label style={{ fontSize: '0.9rem', color: '#6c757d', marginBottom: '0.5rem' }}>الوقت</label>
                      <input
                        type="time"
                        className="form-control form-control-sm"
                        value={nextAppointmentTime}
                        onChange={(e) => setNextAppointmentTime(e.target.value)}
                        step="300"
                        style={{ fontSize: '0.9rem', padding: '0.5rem' }}
                      />
                    </div>

                    <div className="mb-3">
                      <label style={{ fontSize: '0.9rem', fontWeight: '600', color: '#2c3e50', marginBottom: '0.5rem' }}>
                        التعليمات الطبية
                      </label>
                      <textarea
                        className="form-control form-control-sm"
                        value={medicalInstructions}
                        onChange={(e) => setMedicalInstructions(e.target.value)}
                        rows="2"
                        placeholder="تعليمات خاصة للمريض..."
                        style={{ fontSize: '0.9rem', padding: '0.5rem' }}
                      ></textarea>
                    </div>

                    <button
                      onClick={completeTreatment}
                      disabled={
                        isSubmitting ||
                        cart.length === 0 ||
                        !patientInfo.name ||
                        (cart.some(item => item.type === 'service') && !selectedDoctor) ||
                        (paymentMethod !== 'cash' && !(paymentMethod === 'insurance' && paymentDetails.insuranceSubMethod === 'cash') && !selectedBankAccount) ||
                        (paymentMethod === 'insurance' && !paymentDetails.insuranceCompany) ||
                        (paymentMethod === 'insurance' && !paymentDetails.insuranceSubMethod)
                      }
                      className="btn btn-success w-100"
                      style={{
                        padding: '1rem',
                        fontWeight: 'bold',
                        fontSize: '1.1rem',
                        boxShadow: '0 4px 12px rgba(40, 167, 69, 0.3)'
                      }}
                    >
                      <i className={`fas ${isSubmitting ? 'fa-spinner fa-spin' : 'fa-check-circle'} me-2 fa-lg`}></i>
                      {isSubmitting ? 'جاري الحفظ...' : 'إتمام العلاج وطباعة الفاتورة'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showPatientModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px', margin: '20px auto' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-user-plus me-2"></i>
                إضافة مريض جديد
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowPatientModal(false)}
              ></button>
            </div>
            <form onSubmit={handleAddPatient}>
              <div className="modal-body">
                <div className="mb-3">
                  <label className="form-label">اسم المريض *</label>
                  <input
                    type="text"
                    className="form-control"
                    value={patientInfo.name}
                    onChange={(e) => handlePatientInfoChange('name', e.target.value)}
                    required
                    placeholder="أدخل اسم المريض"
                  />
                </div>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label">رقم الهاتف</label>
                    <input
                      type="tel"
                      className="form-control"
                      value={patientInfo.phone}
                      onChange={(e) => handlePatientInfoChange('phone', e.target.value)}
                      placeholder="رقم الهاتف"
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label">العمر</label>
                    <input
                      type="number"
                      className="form-control"
                      value={patientInfo.age}
                      onChange={(e) => handlePatientInfoChange('age', e.target.value)}
                      placeholder="العمر"
                    />
                  </div>
                </div>
                <div className="mb-3">
                  <label className="form-label">الجنس *</label>
                  <select
                    className="form-select"
                    value={patientInfo.gender}
                    onChange={(e) => handlePatientInfoChange('gender', e.target.value)}
                    required
                  >
                    <option value="">اختر الجنس</option>
                    <option value="male">ذكر</option>
                    <option value="female">أنثى</option>
                  </select>
                </div>
                <div className="mb-3">
                  <label className="form-label">التاريخ الطبي</label>
                  <textarea
                    className="form-control"
                    value={patientInfo.medicalHistory}
                    onChange={(e) => handlePatientInfoChange('medicalHistory', e.target.value)}
                    rows="2"
                    placeholder="الأمراض السابقة، العمليات، إلخ..."
                  ></textarea>
                </div>
                <div className="mb-3">
                  <label className="form-label">الحساسيات</label>
                  <textarea
                    className="form-control"
                    value={patientInfo.allergies}
                    onChange={(e) => handlePatientInfoChange('allergies', e.target.value)}
                    rows="2"
                    placeholder="حساسية من أدوية، مواد، إلخ..."
                  ></textarea>
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowPatientModal(false)}
                >
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <i className="fas fa-spinner fa-spin me-2"></i>
                      جاري الإضافة...
                    </>
                  ) : 'إضافة المريض'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAppointmentModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px', margin: '20px auto' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-calendar-plus me-2"></i>
                {appointmentStep === 0 ? 'اختر نوع المريض' :
                  appointmentStep === 1 ? 'إضافة مريض جديد' : 'حجز موعد لمريض مسجل'}
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => {
                  setShowAppointmentModal(false);
                  setAppointmentStep(0);
                }}
              ></button>
            </div>

            {appointmentStep === 0 && (
              <div className="modal-body">
                <div className="text-center mb-4">
                  <p className="mb-4">اختر نوع المريض الذي تريد حجز موعد له:</p>
                  <div className="row g-3">
                    <div className="col-12">
                      <button
                        className="btn btn-primary w-100 py-3"
                        onClick={() => {
                          setAppointmentStep(1);
                          setPatientInfo({
                            name: '',
                            phone: '',
                            age: '',
                            gender: '',
                            medicalHistory: '',
                            allergies: '',
                            lastVisit: ''
                          });
                        }}
                      >
                        <i className="fas fa-user-plus fa-2x mb-2"></i>
                        <div className="fw-bold">مريض جديد</div>
                        <small className="text-white-50">إضافة مريض جديد وحجز موعد له</small>
                      </button>
                    </div>
                    <div className="col-12">
                      <button
                        className="btn btn-success w-100 py-3"
                        onClick={() => setAppointmentStep(2)}
                      >
                        <i className="fas fa-user-check fa-2x mb-2"></i>
                        <div className="fw-bold">مريض مسجل</div>
                        <small className="text-white-50">اختيار مريض مسجل مسبقاً</small>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {appointmentStep === 1 && (
              <form onSubmit={(e) => {
                e.preventDefault();
                if (patientInfo.name.trim() && patientInfo.gender) {
                  setAppointmentStep(2);
                }
              }}>
                <div className="modal-body">
                  <div className="mb-3">
                    <label className="form-label">اسم المريض *</label>
                    <input
                      type="text"
                      className="form-control"
                      value={patientInfo.name}
                      onChange={(e) => handlePatientInfoChange('name', e.target.value)}
                      required
                      placeholder="أدخل اسم المريض"
                    />
                  </div>
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label">رقم الهاتف</label>
                      <input
                        type="tel"
                        className="form-control"
                        value={patientInfo.phone}
                        onChange={(e) => handlePatientInfoChange('phone', e.target.value)}
                        placeholder="رقم الهاتف"
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">العمر</label>
                      <input
                        type="number"
                        className="form-control"
                        value={patientInfo.age}
                        onChange={(e) => handlePatientInfoChange('age', e.target.value)}
                        placeholder="العمر"
                      />
                    </div>
                  </div>
                  <div className="mb-3">
                    <label className="form-label">الجنس *</label>
                    <select
                      className="form-select"
                      value={patientInfo.gender}
                      onChange={(e) => handlePatientInfoChange('gender', e.target.value)}
                      required
                    >
                      <option value="">اختر الجنس</option>
                      <option value="male">ذكر</option>
                      <option value="female">أنثى</option>
                    </select>
                  </div>
                </div>
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setAppointmentStep(0)}
                  >
                    رجوع
                  </button>
                  <button type="submit" className="btn btn-primary"
                    disabled={!patientInfo.name.trim() || !patientInfo.gender}>
                    التالي إلى حجز الموعد
                  </button>
                </div>
              </form>
            )}

            {appointmentStep === 2 && (
              <div className="modal-body">
                <div className="mb-3">
                  <label className="form-label">المريض *</label>
                  <div className="position-relative">
                    <div className="input-group">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="ابحث عن مريض..."
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        onFocus={() => setShowAppointmentPatientDropdown(true)}
                      />
                      <button
                        className="btn btn-outline-secondary"
                        type="button"
                        onClick={() => setShowAppointmentPatientDropdown(!showAppointmentPatientDropdown)}
                      >
                        <i className={`fas fa-chevron-${showAppointmentPatientDropdown ? 'up' : 'down'}`}></i>
                      </button>
                    </div>
                    {showAppointmentPatientDropdown && (
                      <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                        style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                        {filteredCustomers.slice(0, 50).map(customer => (
                          <div key={customer.id}
                            className="dropdown-item cursor-pointer p-2 hover-bg-light"
                            onClick={() => selectPatient(customer)}
                            style={{ cursor: 'pointer' }}>
                            {customer.name} {customer.phone ? `(${customer.phone})` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {patientInfo.name && (
                    <div className="alert alert-info p-2 mt-2">
                      <strong>{patientInfo.name}</strong>
                      {patientInfo.phone && <div>📞 {patientInfo.phone}</div>}
                      {patientInfo.gender && <div>👤 الجنس: {patientInfo.gender === 'male' ? 'ذكر' : (patientInfo.gender === 'female' ? 'أنثى' : patientInfo.gender)}</div>}
                    </div>
                  )}
                </div>

                <div className="mb-3">
                  <label className="form-label">اختر الطبيب *</label>
                  <div className="position-relative">
                    <div className="input-group">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="ابحث عن طبيب..."
                        value={doctorSearch}
                        onChange={(e) => setDoctorSearch(e.target.value)}
                        onFocus={() => setShowAppointmentDoctorDropdown(true)}
                      />
                      <button
                        className="btn btn-outline-secondary"
                        type="button"
                        onClick={() => setShowAppointmentDoctorDropdown(!showAppointmentDoctorDropdown)}
                      >
                        <i className={`fas fa-chevron-${showAppointmentDoctorDropdown ? 'up' : 'down'}`}></i>
                      </button>
                    </div>
                    {showAppointmentDoctorDropdown && (
                      <div className="position-absolute w-100 bg-white border rounded shadow-lg z-3"
                        style={{ maxHeight: '200px', overflowY: 'auto', top: '100%' }}>
                        {filteredDoctors.slice(0, 50).map(doctor => (
                          <div key={doctor.id}
                            className="dropdown-item cursor-pointer p-2 hover-bg-light"
                            onClick={() => selectDoctor(doctor)}
                            style={{ cursor: 'pointer' }}>
                            {doctor.name} (طبيب أسنان)
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {selectedDoctorName && (
                    <div className="alert alert-success p-2 mt-2 small">
                      <i className="fas fa-user-md me-1"></i>
                      الطبيب المحدد: {selectedDoctorName}
                    </div>
                  )}
                </div>

                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label">تاريخ الموعد *</label>
                    <input
                      type="date"
                      className="form-control"
                      value={nextAppointmentDate}
                      onChange={(e) => setNextAppointmentDate(e.target.value)}
                      min={new Date().toISOString().split('T')[0]}
                      required
                    />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label">الوقت *</label>
                    <input
                      type="time"
                      className="form-control"
                      value={nextAppointmentTime}
                      onChange={(e) => setNextAppointmentTime(e.target.value)}
                      required
                      step="300"
                    />
                  </div>
                </div>

                <div className="alert alert-info mt-3">
                  <i className="fas fa-info-circle me-2"></i>
                  سيتم إرسال تذكير للمريض قبل الموعد بـ 24 ساعة
                </div>
              </div>
            )}

            {appointmentStep === 2 && (
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setAppointmentStep(1)}
                >
                  رجوع
                </button>
                <button
                  type="button"
                  className="btn btn-success"
                  onClick={scheduleAppointment}
                  disabled={!patientInfo.name || !nextAppointmentDate || !selectedDoctor || !nextAppointmentTime}
                >
                  <i className="fas fa-calendar-check me-2"></i>
                  تأكيد الحجز
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Sales;