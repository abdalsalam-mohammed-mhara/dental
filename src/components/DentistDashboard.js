// components/DentistDashboard.js
// تم تحويله إلى صفحة طبيب الأسنان - تعرض مرضى الطبيب وعلاجاته ومواعيده
import React, { useState, useEffect, useCallback } from 'react';
import {
  getInvoices,
  updateInvoice,
  deleteInvoice,
  getProducts,
  updateProduct,
  getSettings,
  getCustomers,
  updateCustomer,
  addCustomer,
  deleteCustomer,
  addInvoice
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import CustomModal from './modals/CustomModal';
import ChangePasswordModal from './modals/ChangePasswordModal';
import PaginationControls from './PaginationControls';
import usePagination from '../hooks/usePagination';
import firebaseAuthService from '../services/firebaseAuthService';

// قائمة أرقام الأسنان (1-32)
const toothNumbers = Array.from({ length: 32 }, (_, i) => i + 1);

// مساعدة لمعالجة التواريخ من Firestore
const parseDate = (dateVal) => {
  if (!dateVal) return null;
  if (dateVal.toDate) return dateVal.toDate();
  if (dateVal.seconds) return new Date(dateVal.seconds * 1000);
  const parsed = new Date(dateVal);
  return isNaN(parsed.getTime()) ? null : parsed;
};

const DentistDashboard = ({ user: propUser }) => {
  const { activeBranch } = useBranch();
  const { showConfirm, showSuccess, showError, showDeleteConfirm } = useModal();

  // المستخدم الحالي (يفترض أنه طبيب أسنان)
  const [currentUser, setCurrentUser] = useState(null);

  // حالات الصفحة
  const [activeTab, setActiveTab] = useState('patients'); // 'patients' or 'appointments'
  const [patients, setPatients] = useState([]);
  const [filteredPatients, setFilteredPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  // فلاتر إضافية
  const [showOnlyWithRemaining, setShowOnlyWithRemaining] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [selectedYear, setSelectedYear] = useState('');

  // حالة عرض تفاصيل المريض
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [showPatientDetails, setShowPatientDetails] = useState(false);
  const [patientVisits, setPatientVisits] = useState([]); // الزيارات المجمعة
  const [selectedVisit, setSelectedVisit] = useState(null);
  const [showVisitDetailsModal, setShowVisitDetailsModal] = useState(false);

  // حالة إضافة تقرير طبي
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportData, setReportData] = useState({
    patientId: '',
    reportDate: new Date().toISOString().split('T')[0],
    reportText: ''
  });

  // حالة تحديث موعد الجلسة القادمة
  const [showSetAppointmentModal, setShowSetAppointmentModal] = useState(false);
  const [appointmentData, setAppointmentData] = useState({
    patientId: '',
    appointmentDate: '',
    appointmentTime: '',
    notes: ''
  });

  // -------------------- المواعيد والحجوزات --------------------
  const [appointmentsList, setAppointmentsList] = useState([]);
  const [filteredAppointments, setFilteredAppointments] = useState([]);
  const [appointmentSearchTerm, setAppointmentSearchTerm] = useState('');
  const [appointmentStatusFilter, setAppointmentStatusFilter] = useState('');
  const [appointmentDateFilter, setAppointmentDateFilter] = useState('');
  const [appointmentMonthFilter, setAppointmentMonthFilter] = useState('');

  // حالة المؤقت لكل موعد (اختياري)
  const [timers, setTimers] = useState({}); // { appointmentId: { active: bool, startTime: Date, elapsed: seconds } }

  // حالة نافذة إكمال العلاج (عند تغيير الحالة إلى مكتملة)
  const [showCompleteTreatmentModal, setShowCompleteTreatmentModal] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null); // الموعد الذي نعمل عليه
  const [selectedTreatments, setSelectedTreatments] = useState([]); // العلاجات المختارة للإكمال
  const [searchTreatmentTerm, setSearchTreatmentTerm] = useState('');
  const [availableProducts, setAvailableProducts] = useState([]); // المنتجات (العلاجات والمواد)
  const [filteredProductsForModal, setFilteredProductsForModal] = useState([]);

  // حالة اختيار الأسنان
  const [ageType, setAgeType] = useState('adult'); // 'child' or 'adult'
  const [toothSearchTerm, setToothSearchTerm] = useState(''); // بحث داخل الأسنان
  const [selectedTeeth, setSelectedTeeth] = useState([]); // مصفوفة أرقام الأسنان المختارة

  // حالة عرض تفاصيل الموعد
  const [selectedAppointmentDetails, setSelectedAppointmentDetails] = useState(null);
  const [showAppointmentDetailsModal, setShowAppointmentDetailsModal] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);

  // ---- Pagination ----
  const patientPagination = usePagination(filteredPatients, 12);
  const paginatedPatients = patientPagination.page;

  const appointmentPagination = usePagination(filteredAppointments, 15);
  const paginatedAppointments = appointmentPagination.page;

  // -------------------- نهاية المتغيرات --------------------

  // تحميل بيانات المستخدم الحالي عند بدء التشغيل
  useEffect(() => {
    if (propUser) {
      setCurrentUser(propUser);
    } else {
      const user = firebaseAuthService.getCurrentUser();
      setCurrentUser(user);
    }
  }, [propUser]);

  // تحميل كل البيانات - سيتم تعريف التحميل الفعلي لاحقاً بعد تعريف الدوال الفرعية

  // حساب عوامل الخطر
  const calculateRiskFactors = useCallback((patient) => {
    const factors = [];
    if (patient.smokingStatus === 'regular' || patient.smokingStatus === 'former') factors.push('تدخين');
    if (patient.chronicDiseases?.toLowerCase().includes('سكري')) factors.push('سكري');
    if (patient.chronicDiseases?.toLowerCase().includes('ضغط')) factors.push('ضغط دم');
    if (patient.bruxism) factors.push('صرير الأسنان');
    if (patient.tmjProblems) factors.push('مشاكل مفصل الفك');
    return factors;
  }, []);

  // تحميل جميع المرضى الذين لهم علاقة بالطبيب الحالي
  const loadPatients = useCallback(async () => {
    try {
      if (!currentUser) return;

      const allInvoices = await getInvoices(activeBranch?.id);
      const dentistName = currentUser.username || currentUser.displayName || currentUser.email;
      const dentistInvoices = allInvoices.filter(inv =>
        inv.doctorName === dentistName ||
        inv.doctorId === currentUser.uid
      );

      let allPatients = await getCustomers(activeBranch?.id);
      allPatients = allPatients.filter(p => p.type === 'patient' || !p.type);

      const patientNames = [...new Set(dentistInvoices.map(inv => inv.customerName || inv.patientName))];
      let dentistPatients = allPatients.filter(patient =>
        patientNames.includes(patient.name)
      );

      // إنشاء خريطة لدفعات التسديد (isDebtPayment) لكل فاتورة أصلية
      const debtPaymentsMap = new Map();
      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const list = debtPaymentsMap.get(inv.originalInvoiceId) || [];
          list.push(inv);
          debtPaymentsMap.set(inv.originalInvoiceId, list);
        }
      });

      const enhancedPatients = dentistPatients.map(patient => {
        const patientInvoices = dentistInvoices.filter(inv =>
          inv.customerName === patient.name || inv.patientName === patient.name
        );

        const totalTreatments = patientInvoices.length;
        // حساب إجمالي المدفوع للطبيب الحالي (originalPaid + دفعات تسديد لهذا الطبيب)
        let totalPaid = 0;
        let totalRemaining = 0;
        let totalSpent = 0; // سنبقيه لحساب الإجمالي الكامل للمصاريف (قد نستخدمه لشيء آخر)

        patientInvoices.forEach(inv => {
          totalSpent += inv.total || 0;
          if (inv.isDebtPayment) {
            // إذا كانت فاتورة تسديد دين، نضيف المبلغ إلى totalPaid فقط إذا كان الطبيب المسدد هو الطبيب الحالي
            if (inv.doctorName === dentistName || inv.doctorId === currentUser.uid) {
              totalPaid += inv.paidAmount || 0;
            }
          } else {
            // الفاتورة الأصلية
            const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
            const linkedPayments = debtPaymentsMap.get(inv.id) || [];
            // الدفعات التي قام بها الطبيب الحالي فقط
            const debtToCurrent = linkedPayments
              .filter(p => p.doctorName === dentistName)
              .reduce((sum, p) => sum + (p.paidAmount || 0), 0);
            const effectivePaidToCurrent = originalPaid + debtToCurrent;
            totalPaid += effectivePaidToCurrent;

            // الباقي الفعلي للطبيب الحالي = الإجمالي - إجمالي المدفوع (لكل الأطباء)
            const totalPaidAll = originalPaid + linkedPayments.reduce((sum, p) => sum + (p.paidAmount || 0), 0);
            const effectiveRemaining = (inv.total || 0) - totalPaidAll;
            totalRemaining += effectiveRemaining;
          }
        });

        const treatmentDates = patientInvoices.map(inv => new Date(inv.date));
        const lastTreatment = treatmentDates.length > 0 ? new Date(Math.max(...treatmentDates)) : null;

        let age = patient.age || '';
        if (patient.dateOfBirth) {
          const birthDate = new Date(patient.dateOfBirth);
          const today = new Date();
          age = today.getFullYear() - birthDate.getFullYear();
          const monthDiff = today.getMonth() - birthDate.getMonth();
          if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
            age--;
          }
        }

        const nextAppointment = patient.nextAppointment || null;
        const riskFactors = calculateRiskFactors(patient);

        return {
          ...patient,
          age,
          totalTreatments,
          totalSpent,
          totalPaid,
          totalRemaining,
          lastTreatment,
          nextAppointment,
          riskFactors,
          hasUnpaidBalance: totalRemaining > 0
        };
      });

      enhancedPatients.sort((a, b) => {
        if (!a.lastTreatment && !b.lastTreatment) return 0;
        if (!a.lastTreatment) return 1;
        if (!b.lastTreatment) return -1;
        return b.lastTreatment - a.lastTreatment;
      });

      setPatients(enhancedPatients);
    } catch (error) {
      console.error('Error loading patients:', error);
      await showError('حدث خطأ أثناء تحميل قائمة المرضى');
    }
  }, [activeBranch, currentUser, showError, calculateRiskFactors]);

  // تحميل الإعدادات
  const loadSettings = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      setSettings(settingsData || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  // تحميل قائمة المنتجات (العلاجات)
  const loadProducts = useCallback(async () => {
    try {
      const products = await getProducts(activeBranch?.id);
      setAvailableProducts(products || []);
    } catch (error) {
      console.error('Error loading products:', error);
      setAvailableProducts([]);
    }
  }, [activeBranch]);

  // تصفية المرضى حسب البحث والفلاتر
  const filterPatients = useCallback(() => {
    let filtered = [...patients];

    // فلترة البحث النصي
    if (searchTerm) {
      filtered = filtered.filter(patient =>
        patient.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        patient.phone.includes(searchTerm) ||
        (patient.insuranceNumber && patient.insuranceNumber.includes(searchTerm))
      );
    }

    // فلترة المرضى الذين لديهم باقي
    if (showOnlyWithRemaining) {
      filtered = filtered.filter(patient => patient.totalRemaining > 0);
    }

    // فلترة حسب التاريخ (آخر زيارة)
    if (startDate) {
      filtered = filtered.filter(patient => {
        if (!patient.lastTreatment) return false;
        return new Date(patient.lastTreatment) >= new Date(startDate);
      });
    }
    if (endDate) {
      filtered = filtered.filter(patient => {
        if (!patient.lastTreatment) return false;
        return new Date(patient.lastTreatment) <= new Date(endDate + 'T23:59:59');
      });
    }

    // فلترة حسب الشهر والسنة
    if (selectedMonth && selectedYear) {
      filtered = filtered.filter(patient => {
        if (!patient.lastTreatment) return false;
        const date = new Date(patient.lastTreatment);
        return date.getMonth() + 1 === parseInt(selectedMonth) && date.getFullYear() === parseInt(selectedYear);
      });
    } else if (selectedYear) {
      filtered = filtered.filter(patient => {
        if (!patient.lastTreatment) return false;
        return new Date(patient.lastTreatment).getFullYear() === parseInt(selectedYear);
      });
    }

    setFilteredPatients(filtered);
  }, [patients, searchTerm, showOnlyWithRemaining, startDate, endDate, selectedMonth, selectedYear]);

  // تحميل جميع المواعيد الخاصة بالطبيب (من الفواتير)
  const loadAppointments = useCallback(async () => {
    try {
      if (!currentUser) return;
      const dentistName = currentUser.username || currentUser.displayName || currentUser.email;
      const allInvoices = await getInvoices(activeBranch?.id);

      // تصفية الفواتير التي تخص هذا الطبيب ولها تاريخ موعد (appointmentDate) أو حالة محجوزة
      const dentistInvoices = allInvoices.filter(inv =>
        (inv.doctorName === dentistName || inv.doctorId === currentUser.uid) &&
        (inv.appointmentDate || inv.status === 'scheduled' || inv.status === 'in-progress' || inv.status === 'completed')
      );

      const appointments = dentistInvoices.map(inv => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        patientName: inv.customerName || inv.patientName || 'غير معروف',
        patientPhone: inv.patientInfo?.phone || '',
        doctorName: inv.doctorName,
        date: inv.appointmentDate || inv.date,
        time: inv.appointmentTime || '09:00',
        status: inv.status || 'scheduled', // scheduled, in-progress, completed
        notes: inv.medicalInstructions || '',
        createdAt: inv.createdAt || inv.date,
        patientInfo: inv.patientInfo || {},
        items: inv.items || []
      }));

      // ترتيب المواعيد من الأحدث إلى الأقدم
      appointments.sort((a, b) => {
        const dateA = parseDate(a.date) || new Date(0);
        const dateB = parseDate(b.date) || new Date(0);
        return dateB - dateA;
      });

      setAppointmentsList(appointments);
      setFilteredAppointments(appointments);
    } catch (error) {
      console.error('Error loading appointments:', error);
    }
  }, [activeBranch, currentUser]);

  // تصفية المواعيد
  const filterAppointments = useCallback(() => {
    let filtered = [...appointmentsList];

    if (appointmentSearchTerm) {
      filtered = filtered.filter(apt =>
        (apt.patientName || '').toLowerCase().includes(appointmentSearchTerm.toLowerCase()) ||
        (apt.patientPhone || '').includes(appointmentSearchTerm)
      );
    }

    if (appointmentStatusFilter) {
      filtered = filtered.filter(apt => apt.status === appointmentStatusFilter);
    }

    if (appointmentDateFilter) {
      filtered = filtered.filter(apt => {
        const aptDate = new Date(apt.date).toDateString();
        const filterDate = new Date(appointmentDateFilter).toDateString();
        return aptDate === filterDate;
      });
    }

    if (appointmentMonthFilter) {
      filtered = filtered.filter(apt => {
        const aptDate = new Date(apt.date);
        const aptMonth = `${aptDate.getFullYear()}-${String(aptDate.getMonth() + 1).padStart(2, '0')}`;
        return aptMonth === appointmentMonthFilter;
      });
    }

    // الحفاظ على الترتيب من الأحدث إلى الأقدم بعد التصفية
    filtered.sort((a, b) => new Date(b.date) - new Date(a.date));
    setFilteredAppointments(filtered);
  }, [appointmentsList, appointmentSearchTerm, appointmentStatusFilter, appointmentDateFilter, appointmentMonthFilter]);

  // =================== useEffect hooks and loadData defines ===================

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      await Promise.all([
        loadPatients(),
        loadSettings(),
        loadProducts(),
        loadAppointments()
      ]);
    } catch (error) {
      console.error('Error loading data:', error);
      await showError('حدث خطأ أثناء تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, [loadPatients, loadSettings, loadProducts, loadAppointments, showError]);

  useEffect(() => {
    if (currentUser) {
      loadData();
    }
  }, [currentUser, loadData]);

  useEffect(() => {
    filterPatients();
  }, [filterPatients, searchTerm, patients, showOnlyWithRemaining, startDate, endDate, selectedMonth, selectedYear]);

  useEffect(() => {
    filterAppointments();
  }, [filterAppointments, appointmentSearchTerm, appointmentsList, appointmentStatusFilter, appointmentDateFilter, appointmentMonthFilter]);

  // -------------------- Functions for patient details --------------------

  // تحميل علاجات مريض معين (خاصة بهذا الطبيب) مع احتساب الدفعات اللاحقة والتحويلات
  const loadPatientTreatments = async (patient) => {
    try {
      if (!currentUser) return;
      const dentistName = currentUser.username || currentUser.displayName || currentUser.email;

      const allInvoices = await getInvoices(activeBranch?.id);
      const invoices = allInvoices.filter(inv =>
        (inv.customerName === patient.name || inv.patientName === patient.name) &&
        (inv.doctorName === dentistName || inv.doctorId === currentUser.uid)
      );

      invoices.sort((a, b) => new Date(b.date) - new Date(a.date));

      // إنشاء خريطة لدفعات التسديد لكل فاتورة أصلية
      const debtPaymentsMap = new Map();
      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const list = debtPaymentsMap.get(inv.originalInvoiceId) || [];
          list.push(inv);
          debtPaymentsMap.set(inv.originalInvoiceId, list);
        }
      });

      // تجميع العلاجات حسب الفاتورة (الزيارة)
      const visits = [];
      invoices.forEach(inv => {
        if (inv.isDebtPayment) {
          // فاتورة تسديد دين - نضيفها كزيارة منفصلة
          visits.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            date: inv.date,
            type: 'debt',
            total: inv.paidAmount || 0,
            paidAmount: inv.paidAmount || 0,
            remaining: 0,
            items: [{
              id: `${inv.id}-debt`,
              name: `تسديد دين (الفاتورة الأصلية ${inv.originalInvoiceNumber})`,
              quantity: 1,
              price: inv.paidAmount || 0,
              total: inv.paidAmount || 0,
              toothNumber: '',
              notes: `تم التسديد بواسطة الطبيب: ${inv.doctorName}`,
              paidToCurrent: inv.paidAmount || 0,
              transferred: false,
              transferredAmount: 0,
              remainingForCurrent: 0
            }]
          });
        } else {
          // الفاتورة الأصلية
          const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
          const linkedPayments = debtPaymentsMap.get(inv.id) || [];

          // فصل دفعات التسديد إلى ما دفعه الطبيب الحالي وما دفعه أطباء آخرون
          const debtToCurrent = linkedPayments
            .filter(p => p.doctorName === dentistName)
            .reduce((sum, p) => sum + (p.paidAmount || 0), 0);
          const debtToOthers = linkedPayments
            .filter(p => p.doctorName !== dentistName)
            .reduce((sum, p) => sum + (p.paidAmount || 0), 0);

          const totalPaidToCurrent = originalPaid + debtToCurrent;
          const totalTransferred = debtToOthers;
          const invoiceTotal = inv.total || 0;

          // بناء عناصر الفاتورة
          const items = [];
          inv.items?.forEach((item, index) => {
            const itemTotal = (item.price || 0) * (item.quantity || 1);
            const ratio = invoiceTotal > 0 ? itemTotal / invoiceTotal : 0;

            const paidToCurrent = totalPaidToCurrent * ratio;
            const transferredAmount = totalTransferred * ratio;
            const effectiveRemaining = transferredAmount > 0 ? 0 : (itemTotal - paidToCurrent - transferredAmount);

            items.push({
              id: `${inv.id}-${item.id || index}`,
              name: item.name,
              quantity: item.quantity,
              price: item.price || item.salePrice || 0,
              total: itemTotal,
              toothNumber: item.toothNumber || '',
              notes: item.notes || '',
              paidToCurrent: paidToCurrent,
              transferred: transferredAmount > 0,
              transferredAmount: transferredAmount,
              remainingForCurrent: effectiveRemaining,
              transferredDetails: linkedPayments
                .filter(p => p.doctorName !== dentistName)
                .map(p => ({ doctor: p.doctorName, amount: p.paidAmount, date: p.date })),
              paidBy: originalPaid > 0 ? (inv.paidBy || 'غير معروف') : (linkedPayments.length > 0 ? linkedPayments[0].doctorName : 'غير معروف')
            });
          });

          visits.push({
            id: inv.id,
            invoiceNumber: inv.invoiceNumber,
            date: inv.date,
            type: 'treatment',
            total: invoiceTotal,
            paidAmount: totalPaidToCurrent,
            remaining: invoiceTotal - (totalPaidToCurrent + totalTransferred),
            transferred: totalTransferred,
            items: items
          });
        }
      });

      setPatientVisits(visits);
      setSelectedPatient(patient);
      setShowPatientDetails(true);
    } catch (error) {
      console.error('Error loading patient treatments:', error);
      await showError('حدث خطأ أثناء تحميل العلاجات');
    }
  };

  // تحديث موعد الجلسة القادمة للمريض - الآن يقوم بإنشاء فاتورة موعد
  const handleSetAppointment = async () => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      if (!appointmentData.patientId) {
        await showError('الرجاء اختيار المريض');
        return;
      }
      if (!appointmentData.appointmentDate) {
        await showError('الرجاء إدخال تاريخ الموعد');
        return;
      }

      const patient = patients.find(p => p.id === appointmentData.patientId);
      if (!patient) {
        await showError('لم يتم العثور على المريض');
        return;
      }

      // إنشاء فاتورة للموعد الجديد
      const appointmentNumber = Math.floor(1000 + Math.random() * 9000);
      const invoiceNumber = `APP-${appointmentNumber}`;
      const appointmentDateTime = `${appointmentData.appointmentDate} ${appointmentData.appointmentTime || '00:00'}`;

      const appointmentInvoice = {
        invoiceNumber: invoiceNumber,
        date: new Date().toISOString(),
        appointmentDate: appointmentData.appointmentDate,
        appointmentTime: appointmentData.appointmentTime || '09:00',
        customerName: patient.name,
        patientName: patient.name,
        patientInfo: {
          phone: patient.phone,
          age: patient.age,
          gender: patient.gender,
          medicalHistory: patient.medicalHistory,
          allergies: patient.allergies
        },
        doctorName: currentUser?.username || currentUser?.displayName || 'طبيب',
        doctorId: currentUser?.uid,
        sellerName: currentUser?.username || currentUser?.displayName || 'طبيب',
        items: [{
          name: 'موعد',
          quantity: 1,
          price: 0,
          total: 0,
          type: 'service'
        }],
        subtotal: 0,
        discount: 0,
        paidAmount: 0,
        remainingAmount: 0,
        total: 0,
        status: 'scheduled',
        invoiceType: 'dental',
        branchId: activeBranch.id,
        medicalInstructions: appointmentData.notes,
        nextAppointment: appointmentDateTime,
        isPendingExport: false // ليس معلقاً
      };

      await addInvoice(appointmentInvoice);

      // تحديث حقل nextAppointment للمريض (اختياري)
      await updateCustomer(patient.id, {
        ...patient,
        nextAppointment: appointmentDateTime,
        nextAppointmentNotes: appointmentData.notes
      });

      await showSuccess('تم حجز الموعد بنجاح');
      await loadPatients();
      await loadAppointments(); // إعادة تحميل المواعيد

      setShowSetAppointmentModal(false);
      setAppointmentData({ patientId: '', appointmentDate: '', appointmentTime: '', notes: '' });
    } catch (error) {
      console.error('Error setting appointment:', error);
      await showError('حدث خطأ أثناء تحديث الموعد');
    } finally {
      setIsSubmitting(false);
    }
  };

  // إضافة تقرير طبي للمريض
  const handleAddReport = async () => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      if (!reportData.patientId) {
        await showError('الرجاء اختيار المريض');
        return;
      }
      if (!reportData.reportText.trim()) {
        await showError('الرجاء إدخال نص التقرير');
        return;
      }

      const patient = patients.find(p => p.id === reportData.patientId);
      if (!patient) {
        await showError('لم يتم العثور على المريض');
        return;
      }

      // إنشاء كائن التقرير
      const newReport = {
        id: Date.now().toString(),
        date: reportData.reportDate,
        text: reportData.reportText,
        doctorName: currentUser?.username || currentUser?.displayName || 'طبيب'
      };

      // إضافة التقرير إلى قائمة تقارير المريض (تخزين في حقل reports)
      const existingReports = patient.reports || [];
      const updatedReports = [...existingReports, newReport];

      await updateCustomer(patient.id, {
        ...patient,
        reports: updatedReports
      });

      await showSuccess('تم إضافة التقرير بنجاح');
      setShowReportModal(false);
      setReportData({ patientId: '', reportDate: new Date().toISOString().split('T')[0], reportText: '' });
      await loadPatients(); // إعادة تحميل المرضى لتحديث البيانات
    } catch (error) {
      console.error('Error adding report:', error);
      await showError('حدث خطأ أثناء إضافة التقرير');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------- وظائف المؤقت --------------------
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

    // حفظ المدة في الموعد (يمكن إضافتها إلى قاعدة البيانات)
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

  // تحديث حالة الموعد
  const updateAppointmentStatus = async (appointmentId, newStatus) => {
    if (isSubmitting) return;
    try {
      setIsSubmitting(true);
      // إذا كانت الحالة الجديدة هي "مكتملة" وكانت الحالة الحالية ليست مكتملة، نفتح النافذة
      if (newStatus === 'completed') {
        const appointment = appointmentsList.find(a => a.id === appointmentId);
        setSelectedAppointment(appointment);
        setShowCompleteTreatmentModal(true);
        // لا نقوم بتحديث الحالة الآن، بل ننتظر حتى يتم إكمال العلاج في النافذة
        return;
      }

      await updateInvoice(appointmentId, { status: newStatus });
      // تحديث القائمة المحلية
      setAppointmentsList(prev =>
        prev.map(apt => apt.id === appointmentId ? { ...apt, status: newStatus } : apt)
      );
    } catch (error) {
      console.error('Error updating appointment status:', error);
      await showError('فشل تحديث حالة الموعد');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------- دوال مساعدة لتحويل أرقام الأسنان إلى الصيغة المطلوبة --------------------
  const numberToQuadrant = (num, ageType) => {
    if (ageType === 'child') {
      if (num >= 1 && num <= 5) return `UR${num}`;
      if (num >= 6 && num <= 10) return `UL${num - 5}`;
      if (num >= 11 && num <= 15) return `LR${num - 10}`;
      if (num >= 16 && num <= 20) return `LL${num - 15}`;
    } else {
      if (num >= 1 && num <= 8) return `UR${num}`;
      if (num >= 9 && num <= 16) return `UL${num - 8}`;
      if (num >= 17 && num <= 24) return `LR${num - 16}`;
      if (num >= 25 && num <= 32) return `LL${num - 24}`;
    }
    return num.toString();
  };

  // دالة لتنسيق عرض الأسنان في الجدول
  const formatToothDisplay = (toothNumberStr, ageTypeForDisplay = 'adult') => {
    if (!toothNumberStr) return '—';
    if (toothNumberStr === 'all') return 'كل الأسنان';
    return toothNumberStr; // نعرضها مباشرة لأنها مخزنة بالصيغة المطلوبة
  };

  // -------------------- نافذة إكمال العلاج (معدلة لتخزين الأسنان بالصيغة المطلوبة) --------------------
  // فلترة المنتجات للبحث في النافذة
  useEffect(() => {
    if (!searchTreatmentTerm) {
      setFilteredProductsForModal(availableProducts);
    } else {
      const filtered = availableProducts.filter(p =>
        (p.name || '').toLowerCase().includes(searchTreatmentTerm.toLowerCase()) ||
        (p.category || '').toLowerCase().includes(searchTreatmentTerm.toLowerCase())
      );
      setFilteredProductsForModal(filtered);
    }
  }, [searchTreatmentTerm, availableProducts]);

  // إضافة علاج إلى القائمة المختارة
  const toggleTreatmentSelection = (product) => {
    setSelectedTreatments(prev => {
      const exists = prev.find(t => t.id === product.id);
      if (exists) {
        return prev.filter(t => t.id !== product.id);
      } else {
        // إذا كانت المادة غير متوفرة (الكمية <= 0) لا نسمح باختيارها
        if (product.type === 'material' && (product.quantity || 0) <= 0) {
          showError('هذه المادة غير متوفرة في المخزون');
          return prev;
        }
        return [...prev, {
          ...product,
          selectedTeeth: [],
          allTeeth: false, // إضافة خاصية لتمثيل اختيار كل الأسنان
          quantity: product.type === 'material' ? 1 : undefined,
          price: product.salePrice || product.price || 0,
          originalQuantity: product.quantity || 0 // حفظ الكمية المتوفرة للتحقق لاحقاً
        }];
      }
    });
  };

  // تحديث الكمية أو السعر للمادة
  const updateTreatmentQuantityPrice = (productId, field, value) => {
    setSelectedTreatments(prev =>
      prev.map(t => {
        if (t.id === productId) {
          if (field === 'quantity') {
            const newQuantity = parseInt(value) || 1;
            // التحقق من عدم تجاوز الكمية المتوفرة
            if (t.type === 'material' && newQuantity > (t.originalQuantity || 0)) {
              showError(`الكمية المطلوبة (${newQuantity}) تتجاوز المتوفر (${t.originalQuantity || 0})`);
              return t; // لا نقوم بالتحديث
            }
            return { ...t, [field]: newQuantity };
          }
          return { ...t, [field]: value };
        }
        return t;
      })
    );
  };

  // التحقق من صحة الكميات قبل الإرسال
  const validateQuantities = () => {
    for (const treatment of selectedTreatments) {
      if (treatment.type === 'material') {
        const requestedQty = treatment.quantity || 1;
        const availableQty = treatment.originalQuantity || 0;
        if (requestedQty > availableQty) {
          showError(`المادة "${treatment.name}" تحتاج ${requestedQty} ولكن المتوفر ${availableQty} فقط`);
          return false;
        }
      }
    }
    return true;
  };

  // إضافة سن محدد للعلاج
  const toggleToothForTreatment = (treatmentId, tooth) => {
    setSelectedTreatments(prev =>
      prev.map(t => {
        if (t.id === treatmentId) {
          // إذا كان لدينا allTeoth نشط، نلغيه
          const newAllTeeth = false;
          const currentTeeth = t.selectedTeeth || [];
          if (currentTeeth.includes(tooth)) {
            return { ...t, selectedTeeth: currentTeeth.filter(n => n !== tooth), allTeeth: newAllTeeth };
          } else {
            return { ...t, selectedTeeth: [...currentTeeth, tooth], allTeeth: newAllTeeth };
          }
        }
        return t;
      })
    );
  };

  // الحصول على مصفوفة الأسنان حسب العمر مع التقسيم إلى أرباع
  const getTeethByQuadrant = (age) => {
    if (age === 'child') {
      return {
        UR: [1, 2, 3, 4, 5],
        UL: [6, 7, 8, 9, 10],
        LR: [11, 12, 13, 14, 15],
        LL: [16, 17, 18, 19, 20]
      };
    } else {
      return {
        UR: [1, 2, 3, 4, 5, 6, 7, 8],
        UL: [9, 10, 11, 12, 13, 14, 15, 16],
        LR: [17, 18, 19, 20, 21, 22, 23, 24],
        LL: [25, 26, 27, 28, 29, 30, 31, 32]
      };
    }
  };

  // إضافة كل الأسنان للعلاج
  const toggleAllTeethForTreatment = (treatmentId, allTeeth) => {
    setSelectedTreatments(prev =>
      prev.map(t => {
        if (t.id === treatmentId) {
          if (allTeeth) {
            // جمع كل الأسنان من كل الأرباع
            const quadrants = getTeethByQuadrant(ageType);
            const allTeethArray = [...quadrants.UR, ...quadrants.UL, ...quadrants.LR, ...quadrants.LL];
            return { ...t, selectedTeeth: allTeethArray, allTeeth: true };
          } else {
            return { ...t, selectedTeeth: [], allTeeth: false };
          }
        }
        return t;
      })
    );
  };

  // فلترة الأسنان حسب البحث (رقم السن) - نطبق على الأرقام الفعلية
  const filterTeeth = (teethArray) => {
    if (!toothSearchTerm) return teethArray;
    return teethArray.filter(num => num.toString().includes(toothSearchTerm));
  };

  // إنشاء الفاتورة بعد إكمال العلاج (معدلة: لا تغير الحالة إلى completed، ولا تخفض المواد)
  const completeAppointmentWithTreatments = async () => {
    if (isSubmitting) return;
    if (!selectedAppointment) return;

    try {
      setIsSubmitting(true);
      if (selectedTreatments.length === 0) {
        await showError('الرجاء اختيار علاج واحد على الأقل');
        return;
      }

      // التحقق من صحة الكميات قبل الإرسال
      if (!validateQuantities()) {
        return; // التوقف إذا كان هناك خطأ
      }

      // بناء عناصر الفاتورة مع تحويل أرقام الأسنان إلى الصيغة المطلوبة
      const items = selectedTreatments.map(t => {
        const quantity = t.type === 'material' ? (t.quantity || 1) : 1;
        const price = t.type === 'material' ? (t.price || 0) : (t.salePrice || t.price || 0);
        let toothNumbers = '';
        if (t.type !== 'material') {
          // إذا كانت الخدمة وتم اختيار كل الأسنان، نخزن 'all'
          if (t.allTeeth) {
            toothNumbers = 'all';
          } else {
            toothNumbers = t.selectedTeeth && t.selectedTeeth.length > 0
              ? t.selectedTeeth.map(num => numberToQuadrant(num, ageType)).join(',')
              : '';
          }
        }
        return {
          id: t.id,
          name: t.name,
          quantity: quantity,
          price: price,
          salePrice: price,
          total: quantity * price,
          toothNumber: toothNumbers,
          notes: '',
          type: t.type || 'service'
        };
      });

      const total = items.reduce((sum, i) => sum + i.total, 0);

      // تحديث الفاتورة الأصلية (الموعد) مع تعيين isPendingExport = true
      const updatedInvoice = {
        ...selectedAppointment,
        items: items,
        total: total,
        paidAmount: 0, // لم يتم الدفع بعد
        remainingAmount: total,
        status: 'in-progress', // لا نغير إلى completed
        isPendingExport: true, // نضع علامة على أنها معلقة للتصدير
        completionDate: new Date().toISOString(),
        doctorName: currentUser?.username || currentUser?.displayName || 'طبيب',
        doctorId: currentUser?.uid
      };

      await updateInvoice(selectedAppointment.id, updatedInvoice);

      // لا نخصم المواد هنا، سيتم خصمها عند التصدير والدفع

      await showSuccess('تم إرسال الفاتورة إلى موظف الاستقبال للتصدير');
      setShowCompleteTreatmentModal(false);
      setSelectedTreatments([]);
      setSelectedAppointment(null);
      setSearchTreatmentTerm('');
      setAgeType('adult');
      setSelectedTeeth([]);
      setToothSearchTerm('');
      await loadAppointments(); // إعادة تحميل المواعيد
      await loadPatients(); // تحديث قائمة المرضى
    } catch (error) {
      console.error('Error completing appointment:', error);
      await showError('حدث خطأ أثناء إكمال الموعد');
    } finally {
      setIsSubmitting(false);
    }
  };

  // -------------------- طباعة التقرير --------------------
  const exportPatientReport = (patient) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const currency = settings.currency || 'د.ل';

    const patientTotalSpent = patient.totalSpent || 0;
    const patientTotalPaid = patient.totalPaid || 0;
    const patientTotalRemaining = patient.totalRemaining || 0;

    // تجهيز بيانات الزيارات للطباعة
    const visitsForPrint = patientVisits.map(visit => ({
      date: visit.date,
      invoiceNumber: visit.invoiceNumber,
      total: visit.total,
      paid: visit.paidAmount,
      remaining: visit.remaining,
      items: visit.items
    }));

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>الملف الطبي - ${patient.name}</title>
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
          .clinic-info {
            background: #f8f9fa;
            padding: 15px;
            margin-bottom: 20px;
            border-radius: 10px;
            border-right: 4px solid #4a90e2;
          }
          .section {
            margin: 25px 0;
            page-break-inside: avoid;
          }
          .section-title {
            color: #4a90e2;
            margin-bottom: 15px;
            font-size: 18px;
            border-bottom: 2px solid #4a90e2;
            padding-bottom: 8px;
          }
          .patient-info-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-bottom: 20px;
          }
          .info-item {
            background: white;
            padding: 12px;
            border-radius: 8px;
            box-shadow: 0 2px 5px rgba(0,0,0,0.05);
          }
          .info-item strong {
            color: #4a90e2;
            display: block;
            margin-bottom: 5px;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 20px 0;
            font-size: 14px;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 10px 8px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
          }
          .warning { color: #dc3545; }
          .success { color: #28a745; }
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dee2e6;
            text-align: center;
            color: #6c757d;
          }
          .details-btn {
            background: #17a2b8;
            color: white;
            border: none;
            padding: 5px 10px;
            border-radius: 5px;
            cursor: pointer;
          }
          @media print {
            body { padding: 10px; }
            .header, th { -webkit-print-color-adjust: exact; }
            @page { margin: 0.5cm; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>عيادة ${clinicName}</h1>
          <h2>الملف الطبي للمريض</h2>
          <p>${patient.name}</p>
          <p>رقم الملف: PAT-${patient.id}</p>
        </div>
        
        <div class="clinic-info">
          <p><strong>اسم العيادة:</strong> ${clinicName}</p>
          ${clinicPhone ? `<p><strong>هاتف العيادة:</strong> ${clinicPhone}</p>` : ''}
          <p><strong>تاريخ التقرير:</strong> ${new Date().toLocaleDateString('ar-EG')}</p>
          <p><strong>الطبيب المعالج:</strong> ${currentUser?.username || currentUser?.displayName || 'غير محدد'}</p>
        </div>
        
        <div class="section">
          <h3 class="section-title">المعلومات الشخصية</h3>
          <div class="patient-info-grid">
            <div class="info-item"><strong>اسم المريض:</strong> ${patient.name}</div>
            <div class="info-item"><strong>رقم الهاتف:</strong> ${patient.phone || 'غير محدد'}</div>
            <div class="info-item"><strong>العمر:</strong> ${patient.age || 'غير محدد'}</div>
            <div class="info-item"><strong>الجنس:</strong> ${patient.gender === 'male' ? 'ذكر' : 'أنثى'}</div>
            ${patient.dateOfBirth ? `<div class="info-item"><strong>تاريخ الميلاد:</strong> ${new Date(patient.dateOfBirth).toLocaleDateString('ar-EG')}</div>` : ''}
            ${patient.bloodType ? `<div class="info-item"><strong>فصيلة الدم:</strong> ${patient.bloodType}</div>` : ''}
          </div>
        </div>
        
        ${patient.allergies || patient.chronicDiseases || patient.medicalHistory ? `
        <div class="section">
          <h3 class="section-title">التاريخ الطبي</h3>
          <div class="patient-info-grid">
            ${patient.allergies ? `<div class="info-item"><strong>الحساسيات:</strong> ${patient.allergies}</div>` : ''}
            ${patient.chronicDiseases ? `<div class="info-item"><strong>الأمراض المزمنة:</strong> ${patient.chronicDiseases}</div>` : ''}
            ${patient.medicalHistory ? `<div class="info-item"><strong>التاريخ المرضي:</strong> ${patient.medicalHistory}</div>` : ''}
          </div>
        </div>
        ` : ''}
        
        <div class="section">
          <h3 class="section-title">سجل الزيارات</h3>
          <table>
            <thead>
              <tr>
                <th>التاريخ</th>
                <th>رقم الفاتورة</th>
                <th>إجمالي الزيارة</th>
                <th>المدفوع</th>
                <th>المتبقي</th>
              </tr>
            </thead>
            <tbody>
              ${visitsForPrint.map(visit => `
                <tr>
                  <td>${new Date(visit.date).toLocaleDateString('ar-EG')}</td>
                  <td>${visit.invoiceNumber}</td>
                  <td>${visit.total.toFixed(2)} ${currency}</td>
                  <td>${visit.paid.toFixed(2)} ${currency}</td>
                  <td class="${visit.remaining > 0 ? 'warning' : 'success'}">${visit.remaining.toFixed(2)} ${currency}</td>
                </tr>
              `).join('')}
              ${visitsForPrint.length === 0 ? `
                <tr><td colspan="5" style="text-align:center;">لا توجد زيارات مسجلة</td></tr>
              ` : ''}
            </tbody>
          </table>
        </div>
        
        <div class="section">
          <h3 class="section-title">الملخص المالي</h3>
          <div class="patient-info-grid">
            <div class="info-item"><strong>إجمالي المصروفات:</strong> ${patientTotalSpent.toFixed(2)} ${currency}</div>
            <div class="info-item"><strong>المدفوع لك:</strong> ${patientTotalPaid.toFixed(2)} ${currency}</div>
            <div class="info-item ${patientTotalRemaining > 0 ? 'warning' : 'success'}"><strong>المتبقي لديك:</strong> ${patientTotalRemaining.toFixed(2)} ${currency}</div>
          </div>
        </div>
        
        ${patient.nextAppointment ? `
        <div class="section">
          <h3 class="section-title">الموعد القادم</h3>
          <div class="info-item">
            <strong>التاريخ:</strong> ${new Date(patient.nextAppointment).toLocaleDateString('ar-EG')}
            ${patient.nextAppointmentNotes ? `<br><strong>ملاحظات:</strong> ${patient.nextAppointmentNotes}` : ''}
          </div>
        </div>
        ` : ''}
        
        <div class="footer">
          <p>تم إنشاء هذا التقرير بواسطة نظام إدارة عيادة الأسنان</p>
          <p style="margin-top: 20px; font-size: 12px;">🦷 العناية بأسنانكم هي أولويتنا 🦷</p>
        </div>
        
        <script>
          window.onload = function() { 
            setTimeout(function() { window.print(); setTimeout(window.close, 500); }, 500);
          }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const formatDate = (date) => {
    if (!date) return 'غير محدد';
    try {
      const d = new Date(date);
      if (isNaN(d.getTime())) return 'تاريخ غير صالح';
      return d.toLocaleDateString('ar-EG');
    } catch {
      return 'تاريخ غير صالح';
    }
  };

  const formatTime = (seconds) => {
    if (!seconds) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const currency = settings.currency || 'د.ل';

  // التحقق من أن المستخدم طبيب أسنان
  if (currentUser && currentUser.role !== 'dentist') {
    return (
      <div className="page-container">
        <div className="alert alert-danger text-center p-5">
          <i className="fas fa-exclamation-triangle fa-3x mb-3"></i>
          <h3>غير مصرح</h3>
          <p>هذه الصفحة مخصصة لأطباء الأسنان فقط</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="page-container">
        <div className="d-flex justify-content-center align-items-center" style={{ height: '50vh' }}>
          <div className="text-center">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">جاري التحميل...</span>
            </div>
            <p className="mt-2">جاري تحميل بيانات مرضاك...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* رأس الصفحة */}
      <div className="page-header">
        <div>
          <h1><i className="fas fa-user-md me-2"></i> لوحة طبيب الأسنان</h1>
          <p>مرحباً، {currentUser?.username || currentUser?.displayName || 'دكتور'}</p>
        </div>
        <div className="d-flex gap-2 flex-wrap mobile-header-actions">
          <button
            className="btn btn-outline-primary btn-sm flex-fill"
            onClick={() => setShowChangePasswordModal(true)}
          >
            <i className="fas fa-key me-1"></i>
            تغيير كلمة المرور
          </button>
          <button
            className="btn btn-info text-white btn-sm flex-fill"
            onClick={() => setShowSetAppointmentModal(true)}
          >
            <i className="fas fa-calendar-plus me-1"></i>
            حجز موعد
          </button>
        </div>
      </div>

      {/* تبويبات */}
      <div className="nav-tabs custom-tabs mb-4 px-2">
        <button
          onClick={() => setActiveTab('patients')}
          style={{
            padding: '1rem 2rem',
            background: activeTab === 'patients' ? 'linear-gradient(135deg, #ff6b35 0%, #f7931e 100%)' : 'transparent',
            color: activeTab === 'patients' ? 'white' : '#666',
            border: 'none',
            borderBottom: activeTab === 'patients' ? '3px solid #ff6b35' : '3px solid transparent',
            fontSize: '1.1rem',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'all 0.3s ease',
            borderRadius: '8px 8px 0 0'
          }}
        >
          <i className="fas fa-users me-2"></i>
          مرضاك ({patients.length})
        </button>
        <button
          onClick={() => setActiveTab('appointments')}
          style={{
            padding: '1rem 2rem',
            background: activeTab === 'appointments' ? 'linear-gradient(135deg, #ff6b35 0%, #f7931e 100%)' : 'transparent',
            color: activeTab === 'appointments' ? 'white' : '#666',
            border: 'none',
            borderBottom: activeTab === 'appointments' ? '3px solid #ff6b35' : '3px solid transparent',
            fontSize: '1.1rem',
            fontWeight: '600',
            cursor: 'pointer',
            transition: 'all 0.3s ease',
            borderRadius: '8px 8px 0 0'
          }}
        >
          <i className="fas fa-calendar-alt me-2"></i>
          جميع الحجوزات ({filteredAppointments.length})
        </button>
      </div>

      {/* محتوى التبويب: المرضى */}
      {activeTab === 'patients' && (
        <div>
          {/* بطاقات الإحصائيات (محدثة) */}
          <div className="row mb-3 g-2">
            <div className="col-lg-3 col-md-6 col-sm-6 mb-2">
              <div style={{
                background: 'linear-gradient(135deg, #ff6b35 0%, #f7931e 100%)',
                padding: '1rem',
                borderRadius: '12px',
                color: 'white',
                boxShadow: '0 4px 12px rgba(255, 107, 53, 0.25)'
              }}>
                <h6 className="small">إجمالي مرضاك</h6>
                <h3 className="mb-0">{patients.length}</h3>
              </div>
            </div>
            <div className="col-lg-3 col-md-6 col-sm-6 mb-2">
              <div style={{
                background: 'linear-gradient(135deg, #28a745 0%, #20c997 100%)',
                padding: '1rem',
                borderRadius: '12px',
                color: 'white',
                boxShadow: '0 4px 12px rgba(40, 167, 69, 0.25)'
              }}>
                <h6 className="small">زيارات اليوم</h6>
                <h3 className="mb-0">{patients.filter(p => {
                  if (!p.lastTreatment) return false;
                  const today = new Date().toDateString();
                  return new Date(p.lastTreatment).toDateString() === today;
                }).length}</h3>
              </div>
            </div>
            <div className="col-lg-3 col-md-6 col-sm-6 mb-2">
              <div style={{
                background: 'linear-gradient(135deg, #ffc107 0%, #ff9800 100%)',
                padding: '1rem',
                borderRadius: '12px',
                color: 'white',
                boxShadow: '0 4px 12px rgba(255, 193, 7, 0.25)'
              }}>
                <h6 className="small">مواعيد قادمة</h6>
                <h3 className="mb-0">{patients.filter(p => p.nextAppointment && new Date(p.nextAppointment) > new Date()).length}</h3>
              </div>
            </div>
            <div className="col-lg-3 col-md-6 col-sm-6 mb-2">
              <div style={{
                background: 'linear-gradient(135deg, #6f42c1 0%, #9b59b6 100%)',
                padding: '1rem',
                borderRadius: '12px',
                color: 'white',
                boxShadow: '0 4px 12px rgba(111, 66, 193, 0.25)'
              }}>
                <h6 className="small">إجمالي المدفوع</h6>
                <h4 className="mb-0">{patients.reduce((sum, p) => sum + (p.totalPaid || 0), 0).toFixed(0)} {currency}</h4>
              </div>
            </div>
            <div className="col-lg-3 col-md-6 col-sm-6 mb-2">
              <div style={{
                background: 'linear-gradient(135deg, #dc3545 0%, #c82333 100%)',
                padding: '1rem',
                borderRadius: '12px',
                color: 'white',
                boxShadow: '0 4px 12px rgba(220, 53, 69, 0.25)'
              }}>
                <h6 className="small">إجمالي الباقي</h6>
                <h4 className="mb-0">{patients.reduce((sum, p) => sum + (p.totalRemaining || 0), 0).toFixed(0)} {currency}</h4>
              </div>
            </div>
          </div>

          {/* شريط البحث والفلاتر */}
          <div className="card mb-4">
            <div className="card-body">
              <div className="row g-2 align-items-end">
                <div className="col-12 col-md-4">
                  <label className="form-label x-small fw-bold mb-1">بحث</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="ابحث عن مريض بالاسم أو الهاتف..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="col-6 col-md-2">
                  <div className="form-check mb-1">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      id="remainingOnly"
                      checked={showOnlyWithRemaining}
                      onChange={(e) => setShowOnlyWithRemaining(e.target.checked)}
                    />
                    <label className="form-check-label small" htmlFor="remainingOnly">
                      باقي فقط
                    </label>
                  </div>
                </div>
                <div className="col-6 col-md-4">
                  <div className="row g-1">
                    <div className="col-6">
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        title="من تاريخ"
                      />
                    </div>
                    <div className="col-6">
                      <input
                        type="date"
                        className="form-control form-control-sm"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        title="إلى تاريخ"
                      />
                    </div>
                  </div>
                </div>
                <div className="col-12 col-md-2">
                  <button
                    className="btn btn-outline-secondary btn-sm w-100"
                    onClick={() => {
                      setSearchTerm('');
                      setShowOnlyWithRemaining(false);
                      setStartDate('');
                      setEndDate('');
                      setSelectedMonth('');
                      setSelectedYear('');
                    }}
                  >
                    <i className="fas fa-times me-1"></i>
                    مسح الكل
                  </button>
                </div>
              </div>
              <div className="row mt-3">
                <div className="col-md-2">
                  <label className="form-label small">الشهر</label>
                  <select
                    className="form-select"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                  >
                    <option value="">كل الشهور</option>
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div className="col-md-2">
                  <label className="form-label small">السنة</label>
                  <select
                    className="form-select"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                  >
                    <option value="">كل السنوات</option>
                    {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(y => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* شبكة المرضى */}
          <div className="row">
            {filteredPatients.length === 0 ? (
              <div className="col-12">
                <div className="card">
                  <div className="card-body text-center py-5">
                    <i className="fas fa-user-injured fa-3x text-muted mb-3"></i>
                    <h5 className="text-muted">لا يوجد مرضى</h5>
                    <p className="text-muted">
                      {searchTerm || showOnlyWithRemaining || startDate || endDate || selectedMonth || selectedYear
                        ? 'لا توجد نتائج تطابق معايير البحث'
                        : 'لم تقم بتسجيل أي مرضى بعد'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              paginatedPatients.map(patient => (
                <div key={patient.id} className="col-xl-4 col-lg-6 col-md-6 mb-4">
                  <div className="card patient-card h-100" style={{
                    border: patient.hasUnpaidBalance ? '2px solid #ff6b35' : '1px solid #dee2e6',
                    borderRadius: '15px',
                    overflow: 'hidden'
                  }}>
                    <div className="card-body" style={{ padding: '20px' }}>
                      {/* رأس البطاقة */}
                      <div className="d-flex justify-content-between align-items-start mb-3">
                        <div>
                          <h5 className="card-title mb-1" style={{ color: '#2c3e50' }}>
                            {patient.name}
                          </h5>
                          <p className="text-muted small mb-0">
                            <i className="fas fa-phone me-1"></i>
                            {patient.phone || 'لا يوجد هاتف'}
                          </p>
                        </div>
                        <div>
                          {patient.hasUnpaidBalance && (
                            <span className="badge bg-warning" style={{ fontSize: '11px' }}>
                              <i className="fas fa-exclamation-circle me-1"></i>
                              متبقي
                            </span>
                          )}
                        </div>
                      </div>

                      {/* معلومات سريعة */}
                      <div className="patient-info mb-3">
                        <div className="row small">
                          <div className="col-6">
                            <p className="mb-2">
                              <i className="fas fa-birthday-cake text-muted me-2"></i>
                              العمر: {patient.age || 'غير محدد'}
                            </p>
                          </div>
                          <div className="col-6">
                            <p className="mb-2">
                              <i className="fas fa-venus-mars text-muted me-2"></i>
                              {patient.gender === 'male' ? 'ذكر' : 'أنثى'}
                            </p>
                          </div>
                          {patient.bloodType && patient.bloodType !== 'غير محدد' && (
                            <div className="col-12">
                              <p className="mb-0">
                                <i className="fas fa-tint text-danger me-2"></i>
                                فصيلة الدم: {patient.bloodType}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* عوامل الخطر */}
                      {patient.riskFactors?.length > 0 && (
                        <div className="mb-3">
                          <div className="d-flex flex-wrap gap-1">
                            {patient.riskFactors.map((factor, idx) => (
                              <span key={idx} className="badge bg-danger" style={{ fontSize: '10px' }}>
                                {factor}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* إحصائيات سريعة (محدثة) */}
                      <div className="row text-center mb-3" style={{
                        background: 'linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%)',
                        borderRadius: '10px',
                        padding: '10px',
                        margin: '0 -5px'
                      }}>
                        <div className="col-4">
                          <span className="fw-bold d-block" style={{ fontSize: '18px', color: '#007bff' }}>
                            {patient.totalTreatments || 0}
                          </span>
                          <span className="d-block text-muted small">زيارات</span>
                        </div>
                        <div className="col-4">
                          <span className="fw-bold d-block" style={{ fontSize: '18px', color: '#28a745' }}>
                            {patient.totalPaid?.toFixed(0) || 0}
                          </span>
                          <span className="d-block text-muted small">مدفوع</span>
                        </div>
                        <div className="col-4">
                          <span className={`fw-bold d-block ${patient.totalRemaining > 0 ? 'text-warning' : 'text-success'}`} style={{ fontSize: '18px' }}>
                            {patient.totalRemaining?.toFixed(0) || 0}
                          </span>
                          <span className="d-block text-muted small">باقي</span>
                        </div>
                      </div>

                      {/* الموعد القادم */}
                      {patient.nextAppointment && new Date(patient.nextAppointment) > new Date() && (
                        <div className="alert alert-info py-2 px-3 mb-3 small">
                          <i className="fas fa-calendar-check me-1"></i>
                          الموعد القادم: {formatDate(patient.nextAppointment)}
                        </div>
                      )}

                      {/* أزرار الإجراءات */}
                      <div className="d-flex gap-2">
                        <button
                          className="btn btn-primary btn-sm flex-fill"
                          onClick={() => loadPatientTreatments(patient)}
                        >
                          <i className="fas fa-file-medical me-1"></i>
                          عرض الزيارات
                        </button>
                        <button
                          className="btn btn-outline-warning btn-sm"
                          onClick={() => {
                            setAppointmentData(prev => ({ ...prev, patientId: patient.id }));
                            setShowSetAppointmentModal(true);
                          }}
                          title="تحديد موعد"
                        >
                          <i className="fas fa-calendar-alt"></i>
                        </button>
                        <button
                          className="btn btn-outline-success btn-sm"
                          onClick={() => {
                            setReportData(prev => ({ ...prev, patientId: patient.id }));
                            setShowReportModal(true);
                          }}
                          title="إضافة تقرير"
                        >
                          <i className="fas fa-file-alt"></i>
                        </button>
                      </div>
                    </div>
                    <div className="card-footer" style={{
                      background: '#f8f9fa',
                      padding: '10px 20px',
                      borderTop: '1px solid #dee2e6'
                    }}>
                      <div className="d-flex justify-content-between align-items-center">
                        <small className="text-muted">
                          {patient.lastTreatment ?
                            `آخر زيارة: ${formatDate(patient.lastTreatment)}` :
                            'لم يزر العيادة بعد'
                          }
                        </small>
                        <button
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => {
                            loadPatientTreatments(patient).then(() => {
                              exportPatientReport(patient);
                            });
                          }}
                          title="طباعة التقرير"
                        >
                          <i className="fas fa-print"></i>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* شريط الترقيم */}
          <PaginationControls {...patientPagination} />
        </div>
      )}

      {/* محتوى التبويب: المواعيد (جميع الحجوزات) */}
      {activeTab === 'appointments' && (
        <div className="card">
          <div className="card-header">
            <div className="row align-items-center g-2">
              <div className="col-6 col-md-3">
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="ابحث باسم المريض أو الهاتف..."
                  value={appointmentSearchTerm}
                  onChange={(e) => setAppointmentSearchTerm(e.target.value)}
                />
              </div>
              <div className="col-6 col-md-2">
                <select
                  className="form-select form-select-sm"
                  value={appointmentStatusFilter}
                  onChange={(e) => setAppointmentStatusFilter(e.target.value)}
                >
                  <option value="">كل الحالات</option>
                  <option value="scheduled">⏳ قيد الانتظار</option>
                  <option value="in-progress">🔧 قيد التنفيذ</option>
                  <option value="completed">✅ مكتملة</option>
                </select>
              </div>
              <div className="col-6 col-md-2">
                <input
                  type="date"
                  className="form-control form-control-sm"
                  value={appointmentDateFilter}
                  onChange={(e) => setAppointmentDateFilter(e.target.value)}
                  placeholder="التاريخ"
                />
              </div>
              <div className="col-6 col-md-2">
                <input
                  type="month"
                  className="form-control form-control-sm"
                  value={appointmentMonthFilter}
                  onChange={(e) => setAppointmentMonthFilter(e.target.value)}
                  placeholder="الشهر"
                />
              </div>
              <div className="col-12 col-md-3 d-flex gap-2">
                <button
                  className="btn btn-secondary btn-sm flex-fill"
                  onClick={() => {
                    setAppointmentSearchTerm('');
                    setAppointmentStatusFilter('');
                    setAppointmentDateFilter('');
                    setAppointmentMonthFilter('');
                  }}
                >
                  <i className="fas fa-times me-1"></i>
                  مسح الفلاتر
                </button>
              </div>
            </div>
          </div>
          <div className="card-body p-0">
            <div style={{ maxHeight: '500px', overflowY: 'auto' }}>
              <table className="table table-hover mb-0 mobile-card-table">
                <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa' }}>
                  <tr>
                    <th>#</th>
                    <th>المريض</th>
                    <th>الهاتف</th>
                    <th>التاريخ</th>
                    <th>الوقت</th>
                    <th>الحالة</th>
                    <th>المؤقت</th>
                    <th>الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedAppointments.map((apt, index) => {
                    const timer = timers[apt.id];
                    const isTimerActive = timer?.active;
                    const elapsed = timer?.elapsed || 0;
                    const timerDisplay = isTimerActive ? 'جاري...' : (elapsed ? formatTime(elapsed) : '');
                    const isCompleted = apt.status === 'completed';
                    return (
                      <tr key={apt.id}>
                        <td data-label="#">{index + 1}</td>
                        <td data-label="المريض">{apt.patientName}</td>
                        <td data-label="الهاتف">{apt.patientPhone || '—'}</td>
                        <td data-label="التاريخ">{new Date(apt.date).toLocaleDateString('ar-EG')}</td>
                        <td data-label="الوقت">{apt.time}</td>
                        <td data-label="الحالة">
                          {isCompleted ? (
                            <span className="badge bg-success">مكتملة</span>
                          ) : (
                            <select
                              className={`form-select form-select-sm status-${apt.status}`}
                              value={apt.status}
                              onChange={(e) => updateAppointmentStatus(apt.id, e.target.value)}
                              style={{ width: '130px' }}
                            >
                              <option value="scheduled">⏳ قيد الانتظار</option>
                              <option value="in-progress">🔧 قيد التنفيذ</option>
                              <option value="completed">✅ مكتملة</option>
                            </select>
                          )}
                        </td>
                        <td data-label="المؤقت">
                          {apt.status === 'in-progress' && !isCompleted && (
                            <>
                              {!isTimerActive ? (
                                <button
                                  className="btn btn-sm btn-success"
                                  onClick={() => startTimer(apt.id)}
                                >
                                  <i className="fas fa-play me-1"></i>
                                  بدء
                                </button>
                              ) : (
                                <button
                                  className="btn btn-sm btn-danger"
                                  onClick={() => stopTimer(apt.id)}
                                >
                                  <i className="fas fa-stop me-1"></i>
                                  إنهاء ({formatTime(elapsed)})
                                </button>
                              )}
                            </>
                          )}
                          {apt.status !== 'in-progress' && timerDisplay && !isCompleted && (
                            <span className="badge bg-info">{timerDisplay}</span>
                          )}
                        </td>
                        <td data-label="الإجراءات">
                          <button
                            className="btn btn-sm btn-outline-primary"
                            onClick={() => {
                              setSelectedAppointmentDetails(apt);
                              setShowAppointmentDetailsModal(true);
                            }}
                            title="عرض التفاصيل"
                          >
                            <i className="fas fa-eye"></i>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredAppointments.length === 0 && (
                    <tr>
                      <td colSpan="8" className="text-center py-4">
                        <i className="fas fa-calendar-times fa-2x text-muted mb-2"></i>
                        <p className="text-muted">لا توجد مواعيد</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* شريط ترقيم المواعيد */}
          <PaginationControls {...appointmentPagination} />
        </div>
      )}

      {/* ========== نوافذ منبثقة ========== */}

      {/* نافذة تفاصيل المريض (عرض الزيارات) - معدلة */}
      <CustomModal
        isOpen={showPatientDetails}
        onClose={() => {
          setShowPatientDetails(false);
          setSelectedPatient(null);
          setPatientVisits([]);
        }}
        title={`الزيارات - ${selectedPatient?.name || ''}`}
        size="lg"
        icon="fas fa-history"
      >
        {selectedPatient && (
          <div>
            <div className="row mb-3">
              <div className="col-md-6">
                <div className="alert alert-info">
                  <i className="fas fa-user me-2"></i>
                  <strong>المريض:</strong> {selectedPatient.name}
                  <br />
                  <i className="fas fa-phone me-2"></i>
                  {selectedPatient.phone || 'لا يوجد'}
                </div>
              </div>
              <div className="col-md-6">
                <div className="alert alert-warning">
                  <i className="fas fa-money-bill me-2"></i>
                  <strong>المتبقي لديك:</strong> {selectedPatient.totalRemaining?.toFixed(2) || 0} {currency}
                </div>
              </div>
            </div>

            <div className="table-responsive" style={{ maxHeight: '400px' }}>
              <table className="table table-hover mobile-card-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>رقم الفاتورة</th>
                    <th>إجمالي الزيارة</th>
                    <th>المدفوع</th>
                    <th>المتبقي</th>
                    <th>التفاصيل</th>
                  </tr>
                </thead>
                <tbody>
                  {patientVisits.map(visit => (
                    <tr key={visit.id}>
                      <td data-label="التاريخ">{formatDate(visit.date)}</td>
                      <td data-label="رقم الفاتورة">{visit.invoiceNumber}</td>
                      <td data-label="إجمالي الزيارة">{visit.total.toFixed(2)} {currency}</td>
                      <td data-label="المدفوع" className="text-success">{visit.paidAmount.toFixed(2)} {currency}</td>
                      <td data-label="المتبقي" className={visit.remaining > 0 ? 'text-warning' : 'text-success'}>
                        {visit.remaining.toFixed(2)} {currency}
                      </td>
                      <td data-label="التفاصيل">
                        <button
                          className="btn btn-sm btn-info"
                          onClick={() => {
                            setSelectedVisit(visit);
                            setShowVisitDetailsModal(true);
                          }}
                        >
                          <i className="fas fa-list me-1"></i>
                          تفاصيل
                        </button>
                      </td>
                    </tr>
                  ))}
                  {patientVisits.length === 0 && (
                    <tr>
                      <td colSpan="6" className="text-center py-4">
                        لا توجد زيارات مسجلة لهذا المريض
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="d-flex gap-2 mt-3">
              <button
                className="btn btn-info"
                onClick={() => {
                  exportPatientReport(selectedPatient);
                }}
              >
                <i className="fas fa-print me-2"></i>
                طباعة التقرير
              </button>
              <div className="d-flex gap-2">
                <button
                  className="btn btn-secondary btn-sm flex-fill"
                  onClick={() => {
                    setAppointmentData({
                      patientId: selectedPatient.id,
                      appointmentDate: new Date().toISOString().split('T')[0],
                      appointmentTime: '09:00',
                      notes: ''
                    });
                    setShowPatientDetails(false);
                    setShowSetAppointmentModal(true);
                  }}
                >
                  <i className="fas fa-calendar-plus me-2"></i>
                  تحديد موعد
                </button>
              </div>
            </div>
          </div>
        )}
      </CustomModal>

      {/* نافذة تفاصيل الزيارة (العلاجات المفصلة) */}
      <CustomModal
        isOpen={showVisitDetailsModal}
        onClose={() => {
          setShowVisitDetailsModal(false);
          setSelectedVisit(null);
        }}
        title={`تفاصيل الزيارة - ${selectedVisit?.invoiceNumber || ''}`}
        size="md"
        icon="fas fa-file-invoice"
      >
        {selectedVisit && (
          <div>
            <div className="alert alert-secondary">
              <p><strong>التاريخ:</strong> {formatDate(selectedVisit.date)}</p>
              <p><strong>إجمالي الزيارة:</strong> {selectedVisit.total.toFixed(2)} {currency}</p>
              <p><strong>المدفوع:</strong> {selectedVisit.paidAmount.toFixed(2)} {currency}</p>
              <p><strong>المتبقي:</strong> {selectedVisit.remaining.toFixed(2)} {currency}</p>
            </div>

            <h6>العلاجات المقدمة:</h6>
            <table className="table table-sm table-bordered">
              <thead>
                <tr>
                  <th>العلاج</th>
                  <th>السن</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>الإجمالي</th>
                  <th>ملاحظات</th>
                </tr>
              </thead>
              <tbody>
                {selectedVisit.items.map((item, idx) => (
                  <tr key={idx}>
                    <td>{item.name}</td>
                    <td>{formatToothDisplay(item.toothNumber, ageType)}</td>
                    <td>{item.quantity}</td>
                    <td>{item.price.toFixed(2)} {currency}</td>
                    <td>{item.total.toFixed(2)} {currency}</td>
                    <td>{item.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CustomModal>

      {/* نافذة إضافة تقرير طبي */}
      <CustomModal
        isOpen={showReportModal}
        onClose={() => {
          setShowReportModal(false);
          setReportData({ patientId: '', reportDate: new Date().toISOString().split('T')[0], reportText: '' });
        }}
        title="إضافة تقرير طبي"
        size="md"
        icon="fas fa-file-medical"
      >
        <form onSubmit={(e) => { e.preventDefault(); handleAddReport(); }}>
          <div className="mb-3">
            <label className="form-label fw-bold">المريض</label>
            <select
              className="form-select"
              value={reportData.patientId}
              onChange={(e) => setReportData({ ...reportData, patientId: e.target.value })}
              required
            >
              <option value="">اختر المريض...</option>
              {patients.map(p => (
                <option key={p.id} value={p.id}>{p.name} - {p.phone}</option>
              ))}
            </select>
          </div>
          <div className="mb-3">
            <label className="form-label fw-bold">تاريخ التقرير</label>
            <input
              type="date"
              className="form-control"
              value={reportData.reportDate}
              onChange={(e) => setReportData({ ...reportData, reportDate: e.target.value })}
              required
            />
          </div>
          <div className="mb-3">
            <label className="form-label fw-bold">تفاصيل التقرير</label>
            <textarea
              className="form-control"
              rows="5"
              value={reportData.reportText}
              onChange={(e) => setReportData({ ...reportData, reportText: e.target.value })}
              placeholder="اكتب التقرير الطبي هنا..."
              required
            ></textarea>
          </div>
          <div className="modal-footer px-0 pb-0">
            <button type="button" className="btn btn-secondary" onClick={() => setShowReportModal(false)}>
              إلغاء
            </button>
            <button type="submit" className="btn btn-primary">
              <i className="fas fa-save me-2"></i>
              حفظ التقرير
            </button>
          </div>
        </form>
      </CustomModal>

      {/* نافذة تحديد موعد الجلسة القادمة */}
      <CustomModal
        isOpen={showSetAppointmentModal}
        onClose={() => {
          setShowSetAppointmentModal(false);
          setAppointmentData({ patientId: '', appointmentDate: '', appointmentTime: '', notes: '' });
        }}
        title="حجز موعد جديد"
        size="md"
        icon="fas fa-calendar-plus"
      >
        <form onSubmit={(e) => { e.preventDefault(); handleSetAppointment(); }}>
          <div className="mb-3">
            <label className="form-label fw-bold">المريض</label>
            <select
              className="form-select"
              value={appointmentData.patientId}
              onChange={(e) => setAppointmentData({ ...appointmentData, patientId: e.target.value })}
              required
            >
              <option value="">اختر المريض...</option>
              {patients.map(p => (
                <option key={p.id} value={p.id}>{p.name} - {p.phone}</option>
              ))}
            </select>
          </div>

          <div className="row">
            <div className="col-md-6 mb-3">
              <label className="form-label fw-bold">التاريخ</label>
              <input
                type="date"
                className="form-control"
                value={appointmentData.appointmentDate}
                onChange={(e) => setAppointmentData({ ...appointmentData, appointmentDate: e.target.value })}
                required
                min={new Date().toISOString().split('T')[0]}
              />
            </div>
            <div className="col-md-6 mb-3">
              <label className="form-label fw-bold">الوقت</label>
              <input
                type="time"
                className="form-control"
                value={appointmentData.appointmentTime}
                onChange={(e) => setAppointmentData({ ...appointmentData, appointmentTime: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="mb-3">
            <label className="form-label fw-bold">ملاحظات الموعد</label>
            <textarea
              className="form-control"
              rows="2"
              value={appointmentData.notes}
              onChange={(e) => setAppointmentData({ ...appointmentData, notes: e.target.value })}
              placeholder="سبب الزيارة، تعليمات خاصة..."
            ></textarea>
          </div>

          <div className="modal-footer px-0 pb-0">
            <button type="button" className="btn btn-secondary" onClick={() => setShowSetAppointmentModal(false)}>
              إلغاء
            </button>
            <button type="submit" className="btn btn-primary">
              <i className="fas fa-calendar-check me-2"></i>
              حجز الموعد
            </button>
          </div>
        </form>
      </CustomModal>

      {/* نافذة إكمال العلاج (عند تغيير الحالة إلى مكتملة) - معدلة لعرض الكمية والتحقق منها */}
      <CustomModal
        isOpen={showCompleteTreatmentModal}
        onClose={() => {
          setShowCompleteTreatmentModal(false);
          setSelectedTreatments([]);
          setSelectedAppointment(null);
          setSearchTreatmentTerm('');
        }}
        title="إكمال العلاج - اختيار العلاجات والمواد"
        size="lg"
        icon="fas fa-check-circle"
      >
        {selectedAppointment && (
          <div>
            <div className="alert alert-info">
              <strong>المريض:</strong> {selectedAppointment.patientName} - <strong>التاريخ:</strong> {new Date(selectedAppointment.date).toLocaleDateString('ar-EG')}
            </div>

            {/* اختيار العمر لتحديد الأسنان */}
            <div className="mb-3">
              <label className="form-label fw-bold">اختر العمر لتحديد الأسنان</label>
              <div className="d-flex gap-2">
                <button
                  type="button"
                  className={`btn ${ageType === 'child' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setAgeType('child')}
                >
                  طفل
                </button>
                <button
                  type="button"
                  className={`btn ${ageType === 'adult' ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => setAgeType('adult')}
                >
                  بالغ
                </button>
              </div>
            </div>

            {/* البحث عن العلاجات */}
            <div className="mb-3">
              <input
                type="text"
                className="form-control"
                placeholder="ابحث عن علاج أو مادة..."
                value={searchTreatmentTerm}
                onChange={(e) => setSearchTreatmentTerm(e.target.value)}
              />
            </div>

            {/* قائمة العلاجات (سكرول 4 عناصر) مع عرض الكمية المتوفرة للمواد */}
            <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #ddd', borderRadius: '5px', padding: '5px' }}>
              {filteredProductsForModal.map(product => {
                const isMaterialUnavailable = product.type === 'material' && (product.quantity || 0) <= 0;
                return (
                  <div key={product.id} className="form-check mb-2">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      checked={selectedTreatments.some(t => t.id === product.id)}
                      onChange={() => toggleTreatmentSelection(product)}
                      id={`product-${product.id}`}
                      disabled={isMaterialUnavailable}
                    />
                    <label className="form-check-label" htmlFor={`product-${product.id}`}>
                      {product.name} - {product.salePrice || product.price || 0} {currency}
                      <span className={`badge ms-2 ${product.type === 'material' ? 'bg-warning' : 'bg-info'}`}>
                        {product.type === 'material' ? 'مادة' : 'خدمة'}
                      </span>
                      {product.type === 'material' && (
                        <span className="badge bg-secondary ms-2">
                          المتوفر: {product.quantity || 0}
                        </span>
                      )}
                      {isMaterialUnavailable && (
                        <span className="badge bg-danger ms-2">غير متوفرة</span>
                      )}
                    </label>
                  </div>
                );
              })}
            </div>

            {/* عرض العلاجات المختارة مع خيارات الكمية والسعر والأسنان */}
            {selectedTreatments.length > 0 && (
              <div className="mt-3">
                <h6>العلاجات المختارة:</h6>
                {selectedTreatments.map(treatment => (
                  <div key={treatment.id} className="card mb-2 p-2">
                    <div className="d-flex justify-content-between align-items-center">
                      <strong>{treatment.name}</strong>
                      <span className={`badge ${treatment.type === 'material' ? 'bg-warning' : 'bg-info'}`}>
                        {treatment.type === 'material' ? 'مادة' : 'خدمة'}
                      </span>
                    </div>
                    {treatment.type === 'material' && (
                      <div className="row mt-2">
                        <div className="col-6">
                          <label>الكمية (المتوفر: {treatment.originalQuantity || 0})</label>
                          <input
                            type="number"
                            min="1"
                            max={treatment.originalQuantity || 1}
                            className="form-control form-control-sm"
                            value={treatment.quantity || 1}
                            onChange={(e) => updateTreatmentQuantityPrice(treatment.id, 'quantity', parseInt(e.target.value) || 1)}
                          />
                          {treatment.quantity > (treatment.originalQuantity || 0) && (
                            <small className="text-danger">
                              الكمية المطلوبة تتجاوز المتوفر
                            </small>
                          )}
                        </div>
                        <div className="col-6">
                          <label>السعر للقطعة</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className="form-control form-control-sm"
                            value={treatment.price || 0}
                            onChange={(e) => updateTreatmentQuantityPrice(treatment.id, 'price', parseFloat(e.target.value) || 0)}
                          />
                        </div>
                      </div>
                    )}
                    {/* اختيار الأسنان للخدمات فقط */}
                    {treatment.type !== 'material' && (
                      <div className="mt-2">
                        <label>اختر الأسنان المعالجة:</label>
                        <div className="d-flex gap-2 mb-2">
                          <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="ابحث برقم السن..."
                            value={toothSearchTerm}
                            onChange={(e) => setToothSearchTerm(e.target.value)}
                          />
                          <button
                            className="btn btn-sm btn-outline-primary"
                            onClick={() => toggleAllTeethForTreatment(treatment.id, true)}
                          >
                            كل الأسنان
                          </button>
                          <button
                            className="btn btn-sm btn-outline-secondary"
                            onClick={() => toggleAllTeethForTreatment(treatment.id, false)}
                          >
                            إلغاء الكل
                          </button>
                        </div>
                        <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #ccc', borderRadius: '5px', padding: '5px' }}>
                          {Object.entries(getTeethByQuadrant(ageType)).map(([quadrant, teeth]) => (
                            <div key={quadrant}>
                              <strong>{quadrant} (من 1 إلى {teeth.length})</strong>
                              <div className="d-flex flex-wrap">
                                {filterTeeth(teeth).map((actualNum, index) => {
                                  const displayNum = index + 1;
                                  return (
                                    <div className="form-check form-check-inline" key={actualNum}>
                                      <input
                                        className="form-check-input"
                                        type="checkbox"
                                        checked={(treatment.selectedTeeth || []).includes(actualNum)}
                                        onChange={() => toggleToothForTreatment(treatment.id, actualNum)}
                                        id={`tooth-${treatment.id}-${actualNum}`}
                                      />
                                      <label className="form-check-label" htmlFor={`tooth-${treatment.id}-${actualNum}`}>
                                        {displayNum}
                                      </label>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                        {treatment.allTeeth && (
                          <div className="mt-2 text-info">
                            <i className="fas fa-check-circle me-1"></i>
                            تم اختيار كل الأسنان
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="modal-footer px-0 pb-0 mt-3">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCompleteTreatmentModal(false)}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={completeAppointmentWithTreatments}
                disabled={selectedTreatments.length === 0 || !validateQuantities()}
              >
                <i className="fas fa-check me-2"></i>
                تأكيد وإرسال الفاتورة إلى موظف الاستقبال
              </button>
            </div>
          </div>
        )}
      </CustomModal>

      {/* نافذة عرض تفاصيل الموعد */}
      <CustomModal
        isOpen={showAppointmentDetailsModal}
        onClose={() => {
          setShowAppointmentDetailsModal(false);
          setSelectedAppointmentDetails(null);
        }}
        title="تفاصيل الموعد"
        size="md"
        icon="fas fa-calendar-alt"
      >
        {selectedAppointmentDetails && (
          <div>
            <div className="row">
              <div className="col-12 mb-3">
                <div className="alert alert-primary">
                  <p><strong>رقم الفاتورة:</strong> {selectedAppointmentDetails.invoiceNumber}</p>
                  <p><strong>المريض:</strong> {selectedAppointmentDetails.patientName}</p>
                  <p><strong>رقم الهاتف:</strong> {selectedAppointmentDetails.patientPhone || 'غير مسجل'}</p>
                  <p><strong>الطبيب:</strong> {selectedAppointmentDetails.doctorName}</p>
                  <p><strong>التاريخ:</strong> {new Date(selectedAppointmentDetails.date).toLocaleDateString('ar-EG')}</p>
                  <p><strong>الوقت:</strong> {selectedAppointmentDetails.time}</p>
                  <p><strong>الحالة:</strong> {
                    selectedAppointmentDetails.status === 'scheduled' ? '⏳ قيد الانتظار' :
                      selectedAppointmentDetails.status === 'in-progress' ? '🔧 قيد التنفيذ' :
                        selectedAppointmentDetails.status === 'completed' ? '✅ مكتملة' : selectedAppointmentDetails.status
                  }</p>
                  {selectedAppointmentDetails.notes && (
                    <p><strong>ملاحظات:</strong> {selectedAppointmentDetails.notes}</p>
                  )}
                </div>
              </div>
              {selectedAppointmentDetails.items && selectedAppointmentDetails.items.length > 0 && (
                <div className="col-12">
                  <h6>العلاجات المقدمة:</h6>
                  <table className="table table-sm table-bordered">
                    <thead>
                      <tr>
                        <th>العلاج</th>
                        <th>الكمية</th>
                        <th>السعر</th>
                        <th>الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedAppointmentDetails.items.map((item, idx) => (
                        <tr key={idx}>
                          <td>{item.name}</td>
                          <td>{item.quantity}</td>
                          <td>{item.price?.toFixed(2)} {currency}</td>
                          <td>{(item.price * item.quantity).toFixed(2)} {currency}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </CustomModal>

      {/* Change Password Modal */}
      <ChangePasswordModal
        show={showChangePasswordModal}
        onHide={() => setShowChangePasswordModal(false)}
        showSuccess={showSuccess}
        showError={showError}
      />
    </div>
  );
};

export default DentistDashboard;