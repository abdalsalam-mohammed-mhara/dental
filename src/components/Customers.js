// components/Patients.js - Medical Records System
import React, { useState, useEffect, useCallback } from 'react';
import {
  getCustomers,
  getInvoices,
  addCustomer,
  updateCustomer,
  deleteCustomer as deleteCustomerAPI,
  getSettings
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import { useDraggableScroll } from '../hooks/useDraggableScroll';

const Patients = () => {
  const { activeBranch } = useBranch();
  const { showSuccess, showError, showDeleteConfirm, showConfirm } = useModal();
  const [patients, setPatients] = useState([]);
  const [filteredPatients, setFilteredPatients] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showMedicalRecord, setShowMedicalRecord] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [patientInvoices, setPatientInvoices] = useState([]);
  const [editingPatient, setEditingPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState({});
  const [selectedTab, setSelectedTab] = useState('personal');

  const patientInvoicesScroll = useDraggableScroll();
  const tabsScroll = useDraggableScroll();

  // Medical form data
  const [formData, setFormData] = useState({
    // Personal Information
    name: '',
    phone: '',
    email: '',
    address: '',
    dateOfBirth: '',
    age: '',
    gender: 'male',
    occupation: '',
    emergencyContact: '',
    emergencyPhone: '',

    // Medical Information
    bloodType: 'غير محدد',
    allergies: '',
    medicalHistory: '',
    currentMedications: '',
    smokingStatus: 'non-smoker',
    alcoholConsumption: 'none',
    chronicDiseases: '',
    previousSurgeries: '',

    // Dental Information
    dentistName: '',
    lastDentalVisit: '',
    brushingFrequency: 'مرتين يومياً',
    flossingFrequency: 'أحياناً',
    dentalAnxiety: 'none',
    tmjProblems: false,
    bruxism: false,

    // Insurance Information
    insuranceProvider: '',
    insuranceNumber: '',
    coveragePercentage: 0,
    insuranceExpiry: '',

    // Clinical Notes
    clinicalNotes: '',
    treatmentPlan: '',
    specialConsiderations: '',

    // Status
    patientStatus: 'active',
    preferredAppointmentTime: 'morning'
  });

  const bloodTypes = ['غير محدد', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const smokingOptions = [
    { value: 'non-smoker', label: 'غير مدخن' },
    { value: 'occasional', label: 'مدخن عرضي' },
    { value: 'regular', label: 'مدخن منتظم' },
    { value: 'former', label: 'مدخن سابق' }
  ];
  const alcoholOptions = [
    { value: 'none', label: 'لا أشرب' },
    { value: 'occasional', label: 'شرب عرضي' },
    { value: 'regular', label: 'شرب منتظم' }
  ];
  const anxietyLevels = [
    { value: 'none', label: 'لا يوجد قلق' },
    { value: 'mild', label: 'قلق بسيط' },
    { value: 'moderate', label: 'قلق متوسط' },
    { value: 'severe', label: 'قلق شديد' }
  ];
  const brushingOptions = ['لا أنظف', 'مرة يومياً', 'مرتين يومياً', 'ثلاث مرات يومياً', 'أكثر من ذلك'];
  const flossingOptions = ['لا أستخدم الخيط', 'أحياناً', 'يومياً', 'عدة مرات يومياً'];
  const appointmentTimes = ['صباحاً', 'ظهراً', 'مساءً', 'أي وقت'];

  const filterPatients = useCallback(() => {
    if (!searchTerm) {
      setFilteredPatients(patients);
    } else {
      const filtered = patients.filter(patient =>
        patient.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        patient.phone.includes(searchTerm) ||
        (patient.insuranceNumber && patient.insuranceNumber.includes(searchTerm))
      );
      setFilteredPatients(filtered);
    }
  }, [searchTerm, patients]);

  const calculateRiskFactors = useCallback((patient) => {
    const factors = [];
    if (patient.smokingStatus === 'regular' || patient.smokingStatus === 'former') {
      factors.push('تدخين');
    }
    if (patient.diabetes || patient.chronicDiseases?.toLowerCase().includes('سكري')) {
      factors.push('سكري');
    }
    if (patient.hypertension || patient.chronicDiseases?.toLowerCase().includes('ضغط')) {
      factors.push('ضغط دم');
    }
    if (patient.bruxism) factors.push('صرير الأسنان');
    if (patient.tmjProblems) factors.push('مشاكل مفصل الفك');
    return factors;
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      setSettings(settingsData || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  const loadPatients = useCallback(async () => {
    try {
      let patientsData = await getCustomers(activeBranch?.id);

      // Filter only patients (not general customers)
      patientsData = patientsData.filter(p => p.type === 'patient' || !p.type);

      const allInvoices = await getInvoices(activeBranch?.id) || [];

      // Create a map of debt payments (isDebtPayment) keyed by original invoice id
      const debtPaymentsMap = new Map();
      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const sum = debtPaymentsMap.get(inv.originalInvoiceId) || 0;
          debtPaymentsMap.set(inv.originalInvoiceId, sum + (inv.paidAmount || 0));
        }
      });

      const updatedPatients = patientsData.map(patient => {
        // Match invoices by patient name
        const patientInvoices = allInvoices.filter(inv =>
          inv.customerName === patient.name || inv.patientName === patient.name
        );

        // Calculate statistics dynamically considering debt payments
        let totalSpent = 0; // total invoice amounts (services+materials)
        let totalPaid = 0;   // total amount actually paid (including debt payments)
        let totalRemaining = 0;

        patientInvoices.forEach(inv => {
          if (!inv.isDebtPayment) {
            // Regular invoice (not a debt payment)
            const invoiceTotal = inv.total || 0;
            totalSpent += invoiceTotal;

            const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
            const linkedPayments = debtPaymentsMap.get(inv.id) || 0;
            const effectivePaid = originalPaid + linkedPayments;
            totalPaid += effectivePaid;

            const effectiveRemaining = Math.max(0, invoiceTotal - effectivePaid);
            totalRemaining += effectiveRemaining;
          }
        });

        // Get treatment dates
        const treatmentDates = patientInvoices.map(inv => new Date(inv.date));
        const firstTreatment = treatmentDates.length > 0 ? new Date(Math.min(...treatmentDates)) : null;
        const lastTreatment = treatmentDates.length > 0 ? new Date(Math.max(...treatmentDates)) : null;

        // Get upcoming appointments
        const upcomingAppointments = patientInvoices
          .filter(inv => inv.nextAppointment && new Date(inv.nextAppointment) > new Date())
          .map(inv => new Date(inv.nextAppointment));

        // Calculate age from date of birth if available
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

        return {
          ...patient,
          age,
          totalTreatments: patientInvoices.filter(inv => !inv.isDebtPayment).length,
          totalSpent,
          totalPaid,
          totalRemaining,
          firstTreatment,
          lastTreatment,
          upcomingAppointments: upcomingAppointments.length,
          lastAppointment: upcomingAppointments.length > 0 ?
            new Date(Math.min(...upcomingAppointments)) : null,
          hasUnpaidBalance: totalRemaining > 0,
          riskFactors: calculateRiskFactors(patient)
        };
      });

      // Sort patients by last treatment date (newest first)
      const sortedPatients = [...updatedPatients].sort((a, b) => {
        if (!a.lastTreatment && !b.lastTreatment) return 0;
        if (!a.lastTreatment) return 1;
        if (!b.lastTreatment) return -1;
        return new Date(b.lastTreatment) - new Date(a.lastTreatment);
      });

      setPatients(sortedPatients);
    } catch (error) {
      console.error('Error loading patients:', error);
      showError('حدث خطأ أثناء تحميل سجلات المرضى');
    }
  }, [activeBranch, calculateRiskFactors, showError]);

  const loadData = useCallback(async () => {
    try {
      await Promise.all([loadPatients(), loadSettings()]);
    } catch (error) {
      console.error('Error loading data:', error);
      showError('حدث خطأ أثناء تحميل البيانات');
    } finally {
      setLoading(false);
    }
  }, [loadPatients, loadSettings, showError]);

  const loadPatientMedicalHistory = useCallback(async (patientId) => {
    try {
      const patient = patients.find(p => p.id === patientId);
      if (!patient) return;

      const allInvoices = await getInvoices(activeBranch?.id) || [];

      // Create a map of debt payments (isDebtPayment) keyed by original invoice id
      const debtPaymentsMap = new Map();
      allInvoices.forEach(inv => {
        if (inv.isDebtPayment && inv.originalInvoiceId) {
          const sum = debtPaymentsMap.get(inv.originalInvoiceId) || 0;
          debtPaymentsMap.set(inv.originalInvoiceId, sum + (inv.paidAmount || 0));
        }
      });

      // Get all invoices related to this patient (including debt payments)
      let patientInvoices = allInvoices.filter(inv =>
        inv.customerName === patient.name || inv.patientName === patient.name
      );

      // Enhance each invoice with effective remaining amount
      patientInvoices = patientInvoices.map(inv => {
        if (inv.isDebtPayment) {
          // Debt payment invoice - no remaining amount
          return { ...inv, effectiveRemaining: 0 };
        } else {
          // Original invoice
          const originalPaid = inv.originalPaidAmount || inv.paidAmount || 0;
          const linkedPayments = debtPaymentsMap.get(inv.id) || 0;
          const effectivePaid = originalPaid + linkedPayments;
          const effectiveRemaining = Math.max(0, (inv.total || 0) - effectivePaid);
          return { ...inv, effectiveRemaining };
        }
      });

      // Sort invoices by date (newest first)
      const sortedInvoices = patientInvoices.sort((a, b) =>
        new Date(b.date) - new Date(a.date)
      );

      setPatientInvoices(sortedInvoices);
    } catch (error) {
      console.error('Error loading patient medical history:', error);
      setPatientInvoices([]);
    }
  }, [activeBranch, patients]);

  // =================== useEffect hooks بعد تعريف الدوال ===================
  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    filterPatients();
  }, [filterPatients]);

  useEffect(() => {
    if (selectedPatient) {
      loadPatientMedicalHistory(selectedPatient.id);
    }
  }, [selectedPatient, loadPatientMedicalHistory]);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!activeBranch?.id) {
      showError('يرجى اختيار فرع العيادة أولاً');
      return;
    }

    if (!formData.name.trim()) {
      showError('يرجى إدخال اسم المريض');
      return;
    }

    try {
      const patientData = {
        ...formData,
        type: 'patient',
        branchId: activeBranch.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      if (editingPatient) {
        await updateCustomer(editingPatient.id, patientData);
        await showSuccess('تم تحديث الملف الطبي بنجاح');
      } else {
        await addCustomer(patientData);
        await showSuccess('تم إضافة المريض بنجاح');
      }

      await loadPatients();
      resetForm();
      setShowModal(false);
    } catch (error) {
      console.error('Error saving patient:', error);
      showError('حدث خطأ أثناء حفظ الملف الطبي');
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      phone: '',
      email: '',
      address: '',
      dateOfBirth: '',
      age: '',
      gender: 'male',
      occupation: '',
      emergencyContact: '',
      emergencyPhone: '',
      bloodType: 'غير محدد',
      allergies: '',
      medicalHistory: '',
      currentMedications: '',
      smokingStatus: 'non-smoker',
      alcoholConsumption: 'none',
      chronicDiseases: '',
      previousSurgeries: '',
      dentistName: '',
      lastDentalVisit: '',
      brushingFrequency: 'مرتين يومياً',
      flossingFrequency: 'أحياناً',
      dentalAnxiety: 'none',
      tmjProblems: false,
      bruxism: false,
      insuranceProvider: '',
      insuranceNumber: '',
      coveragePercentage: 0,
      insuranceExpiry: '',
      clinicalNotes: '',
      treatmentPlan: '',
      specialConsiderations: '',
      patientStatus: 'active',
      preferredAppointmentTime: 'morning'
    });
    setEditingPatient(null);
  };

  const editPatient = (patient) => {
    setFormData({
      name: patient.name || '',
      phone: patient.phone || '',
      email: patient.email || '',
      address: patient.address || '',
      dateOfBirth: patient.dateOfBirth || '',
      age: patient.age || '',
      gender: patient.gender || 'male',
      occupation: patient.occupation || '',
      emergencyContact: patient.emergencyContact || '',
      emergencyPhone: patient.emergencyPhone || '',
      bloodType: patient.bloodType || 'غير محدد',
      allergies: patient.allergies || '',
      medicalHistory: patient.medicalHistory || '',
      currentMedications: patient.currentMedications || '',
      smokingStatus: patient.smokingStatus || 'non-smoker',
      alcoholConsumption: patient.alcoholConsumption || 'none',
      chronicDiseases: patient.chronicDiseases || '',
      previousSurgeries: patient.previousSurgeries || '',
      dentistName: patient.dentistName || '',
      lastDentalVisit: patient.lastDentalVisit || '',
      brushingFrequency: patient.brushingFrequency || 'مرتين يومياً',
      flossingFrequency: patient.flossingFrequency || 'أحياناً',
      dentalAnxiety: patient.dentalAnxiety || 'none',
      tmjProblems: patient.tmjProblems || false,
      bruxism: patient.bruxism || false,
      insuranceProvider: patient.insuranceProvider || '',
      insuranceNumber: patient.insuranceNumber || '',
      coveragePercentage: patient.coveragePercentage || 0,
      insuranceExpiry: patient.insuranceExpiry || '',
      clinicalNotes: patient.clinicalNotes || '',
      treatmentPlan: patient.treatmentPlan || '',
      specialConsiderations: patient.specialConsiderations || '',
      patientStatus: patient.patientStatus || 'active',
      preferredAppointmentTime: patient.preferredAppointmentTime || 'morning'
    });
    setEditingPatient(patient);
    setShowModal(true);
  };

  const viewMedicalRecord = (patient) => {
    setSelectedPatient(patient);
    setShowMedicalRecord(true);
    setSelectedTab('personal');
  };

  const deletePatient = async (id) => {
    const patient = patients.find(p => p.id === id);

    if (!patient) {
      showError('لم يتم العثور على المريض');
      return;
    }

    const confirmed = await showDeleteConfirm(
      `هل أنت متأكد من حذف الملف الطبي للمريض "${patient.name}"؟\n\nهذا الإجراء سيحذف جميع البيانات الطبية ولا يمكن التراجع عنه.`
    );

    if (!confirmed) return;

    try {
      await deleteCustomerAPI(id);
      setPatients(patients.filter(patient => patient.id !== id));
      showSuccess('تم حذف الملف الطبي بنجاح');
    } catch (error) {
      console.error('Error deleting patient:', error);
      showError('حدث خطأ أثناء حذف الملف الطبي');
    }
  };

  const formatDate = (date) => {
    if (!date) return 'غير محدد';
    try {
      const d = new Date(date);
      if (isNaN(d.getTime())) return 'تاريخ غير صالح';

      const day = d.getDate().toString().padStart(2, '0');
      const month = (d.getMonth() + 1).toString().padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    } catch (error) {
      return 'تاريخ غير صالح';
    }
  };

  const formatDateTime = (date) => {
    if (!date) return 'غير محدد';
    try {
      const d = new Date(date);
      if (isNaN(d.getTime())) return 'تاريخ غير صالح';

      const day = d.getDate().toString().padStart(2, '0');
      const month = (d.getMonth() + 1).toString().padStart(2, '0');
      const year = d.getFullYear();
      const hours = d.getHours().toString().padStart(2, '0');
      const minutes = d.getMinutes().toString().padStart(2, '0');
      return `${day}/${month}/${year} ${hours}:${minutes}`;
    } catch (error) {
      return 'تاريخ غير صالح';
    }
  };

  const calculateAge = (dateOfBirth) => {
    if (!dateOfBirth) return '';
    try {
      const birthDate = new Date(dateOfBirth);
      if (isNaN(birthDate.getTime())) return '';

      const today = new Date();
      let age = today.getFullYear() - birthDate.getFullYear();
      const monthDiff = today.getMonth() - birthDate.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
        age--;
      }
      return age;
    } catch (error) {
      return '';
    }
  };

  const exportMedicalRecord = (patient) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const currency = settings.currency || 'د.ل';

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
            font-size: 14px;
          }
          .report-item {
            background: #f0f8ff;
            padding: 15px;
            border-radius: 8px;
            margin-bottom: 10px;
            border-right: 4px solid #4a90e2;
          }
          .report-header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 10px;
            color: #4a90e2;
            font-weight: bold;
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 20px 0;
            font-size: 14px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 10px 8px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-weight: bold;
            font-size: 14px;
          }
          .warning { color: #dc3545; }
          .success { color: #28a745; }
          .info { color: #17a2b8; }
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 13px;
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
          <p><strong>تاريخ الإنشاء:</strong> ${formatDate(new Date())}</p>
        </div>
        
        <div class="section">
          <h3 class="section-title">المعلومات الشخصية</h3>
          <div class="patient-info-grid">
            <div class="info-item">
              <strong>اسم المريض:</strong> ${patient.name}
            </div>
            <div class="info-item">
              <strong>رقم الهاتف:</strong> ${patient.phone || 'غير محدد'}
            </div>
            <div class="info-item">
              <strong>العمر:</strong> ${patient.age || calculateAge(patient.dateOfBirth) || 'غير محدد'}
            </div>
            <div class="info-item">
              <strong>الجنس:</strong> ${patient.gender === 'male' ? 'ذكر' : 'أنثى'}
            </div>
            ${patient.dateOfBirth ? `
            <div class="info-item">
              <strong>تاريخ الميلاد:</strong> ${formatDate(patient.dateOfBirth)}
            </div>
            ` : ''}
            ${patient.bloodType ? `
            <div class="info-item">
              <strong>فصيلة الدم:</strong> ${patient.bloodType}
            </div>
            ` : ''}
            ${patient.occupation ? `
            <div class="info-item">
              <strong>المهنة:</strong> ${patient.occupation}
            </div>
            ` : ''}
          </div>
        </div>
        
        ${patient.medicalHistory || patient.allergies || patient.chronicDiseases ? `
        <div class="section">
          <h3 class="section-title">التاريخ الطبي</h3>
          <div class="patient-info-grid">
            ${patient.medicalHistory ? `
            <div class="info-item">
              <strong>التاريخ المرضي:</strong> ${patient.medicalHistory}
            </div>
            ` : ''}
            ${patient.allergies ? `
            <div class="info-item">
              <strong>الحساسيات:</strong> ${patient.allergies}
            </div>
            ` : ''}
            ${patient.chronicDiseases ? `
            <div class="info-item">
              <strong>الأمراض المزمنة:</strong> ${patient.chronicDiseases}
            </div>
            ` : ''}
            ${patient.currentMedications ? `
            <div class="info-item">
              <strong>الأدوية الحالية:</strong> ${patient.currentMedications}
            </div>
            ` : ''}
            ${patient.previousSurgeries ? `
            <div class="info-item">
              <strong>العمليات السابقة:</strong> ${patient.previousSurgeries}
            </div>
            ` : ''}
          </div>
        </div>
        ` : ''}
        
        <div class="section">
          <h3 class="section-title">العادات الصحية</h3>
          <div class="patient-info-grid">
            <div class="info-item">
              <strong>التدخين:</strong> ${smokingOptions.find(s => s.value === patient.smokingStatus)?.label || 'غير محدد'}
            </div>
            <div class="info-item">
              <strong>شرب الكحول:</strong> ${alcoholOptions.find(a => a.value === patient.alcoholConsumption)?.label || 'غير محدد'}
            </div>
            <div class="info-item">
              <strong>تنظيف الأسنان:</strong> ${patient.brushingFrequency}
            </div>
            <div class="info-item">
              <strong>استخدام الخيط:</strong> ${patient.flossingFrequency}
            </div>
            ${patient.dentalAnxiety ? `
            <div class="info-item">
              <strong>القلق من العلاج:</strong> ${anxietyLevels.find(a => a.value === patient.dentalAnxiety)?.label}
            </div>
            ` : ''}
          </div>
        </div>
        
        ${patient.insuranceProvider ? `
        <div class="section">
          <h3 class="section-title">معلومات التأمين</h3>
          <div class="patient-info-grid">
            <div class="info-item">
              <strong>شركة التأمين:</strong> ${patient.insuranceProvider}
            </div>
            ${patient.insuranceNumber ? `
            <div class="info-item">
              <strong>رقم التأمين:</strong> ${patient.insuranceNumber}
            </div>
            ` : ''}
            ${patient.coveragePercentage ? `
            <div class="info-item">
              <strong>نسبة التغطية:</strong> ${patient.coveragePercentage}%
            </div>
            ` : ''}
          </div>
        </div>
        ` : ''}
        
        <div class="section">
          <h3 class="section-title">الإحصائيات</h3>
          <div class="patient-info-grid">
            <div class="info-item">
              <strong>عدد الزيارات:</strong> ${patient.totalTreatments || 0}
            </div>
            <div class="info-item">
              <strong>إجمالي الإيرادات:</strong> ${(patient.totalSpent || 0).toFixed(2)} ${currency}
            </div>
            <div class="info-item">
              <strong>الصافي:</strong> ${(patient.totalPaid || 0).toFixed(2)} ${currency}
            </div>
            <div class="info-item ${patient.hasUnpaidBalance ? 'warning' : 'success'}">
              <strong>الباقي:</strong> ${(patient.totalRemaining || 0).toFixed(2)} ${currency}
            </div>
            ${patient.firstTreatment ? `
            <div class="info-item">
              <strong>أول زيارة:</strong> ${formatDate(patient.firstTreatment)}
            </div>
            ` : ''}
            ${patient.lastTreatment ? `
            <div class="info-item">
              <strong>آخر زيارة:</strong> ${formatDate(patient.lastTreatment)}
            </div>
            ` : ''}
            ${patient.upcomingAppointments ? `
            <div class="info-item info">
              <strong>المواعيد القادمة:</strong> ${patient.upcomingAppointments}
            </div>
            ` : ''}
          </div>
        </div>
        
        ${patient.clinicalNotes || patient.treatmentPlan || patient.specialConsiderations ? `
        <div class="section">
          <h3 class="section-title">ملاحظات سريرية</h3>
          <div class="patient-info-grid">
            ${patient.clinicalNotes ? `
            <div class="info-item">
              <strong>ملاحظات الطبيب:</strong><br>${patient.clinicalNotes}
            </div>
            ` : ''}
            ${patient.treatmentPlan ? `
            <div class="info-item">
              <strong>خطة العلاج:</strong><br>${patient.treatmentPlan}
            </div>
            ` : ''}
            ${patient.specialConsiderations ? `
            <div class="info-item">
              <strong>اعتبارات خاصة:</strong><br>${patient.specialConsiderations}
            </div>
            ` : ''}
          </div>
        </div>
        ` : ''}

        ${patient.reports && patient.reports.length > 0 ? `
        <div class="section">
          <h3 class="section-title">التقارير الطبية</h3>
          ${patient.reports.map(report => `
            <div class="report-item">
              <div class="report-header">
                <span>${formatDate(report.date)}</span>
                <span>${report.doctorName}</span>
              </div>
              <div>${report.text}</div>
            </div>
          `).join('')}
        </div>
        ` : ''}
        
        <div class="footer">
          <p><strong>الملف الطبي للمريض - ${patient.name}</strong></p>
          <p>تم إنشاء هذا التقرير بواسطة نظام إدارة عيادة الأسنان</p>
          <p style="margin-top: 20px; font-size: 12px; color: #999;">
            🦷 العناية بأسنانكم هي أولويتنا 🦷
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
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  if (loading) {
    return (
      <div className="page-container">
        <div className="d-flex justify-content-center align-items-center" style={{ height: '50vh' }}>
          <div className="text-center">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">جاري التحميل...</span>
            </div>
            <p className="mt-2">جاري تحميل السجلات الطبية...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-hospital-user me-2"></i>السجلات الطبية للمرضى</h1>
          <p>إدارة وعرض الملفات الطبية الكاملة للمرضى</p>
        </div>
        <div className="d-flex gap-2 flex-wrap mobile-header-actions">
          <button
            className="btn btn-primary btn-sm flex-fill"
            onClick={() => setShowModal(true)}
          >
            <i className="fas fa-user-plus me-1"></i>
            إضافة مريض
          </button>
        </div>
      </div>

      {/* Statistics Cards - محدثة */}
      <div className="row mb-4">
        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(74, 144, 226, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-users"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {patients.length}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  إجمالي المرضى
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #28a745 0%, #20c997 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(40, 167, 69, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-calendar-check"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {patients.reduce((sum, p) => sum + p.upcomingAppointments, 0)}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  مواعيد قادمة
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #dc3545 0%, #c82333 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(220, 53, 69, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-exclamation-triangle"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {patients.filter(p => p.hasUnpaidBalance).length}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  مرضى لديهم باقي
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #17a2b8 0%, #138496 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(23, 162, 184, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-chart-line"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {patients.reduce((sum, p) => sum + (p.totalSpent || 0), 0).toFixed(2)} {settings.currency || 'د.ل'}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  إجمالي الإيرادات
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #28a745 0%, #1e7e34 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(40, 167, 69, 0.3)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-hand-holding-usd"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {patients.reduce((sum, p) => sum + (p.totalPaid || 0), 0).toFixed(2)} {settings.currency || 'د.ل'}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  الصافي (المدفوع)
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{
            background: 'linear-gradient(135deg, #ffc107 0%, #e0a800 100%)',
            borderRadius: '15px',
            padding: '20px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(255, 193, 7, 0.2)'
          }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginRight: '15px' }}>
                <i className="fas fa-file-invoice-dollar"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                  {patients.reduce((sum, p) => sum + (p.totalRemaining || 0), 0).toFixed(2)} {settings.currency || 'د.ل'}
                </div>
                <div className="stat-label" style={{ opacity: '0.9' }}>
                  الباقي
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="row align-items-center">
            <div className="col-md-8">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="ابحث عن مريض بالاسم، الهاتف، أو رقم التأمين..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="form-control"
                  style={{ padding: '12px 20px', fontSize: '16px' }}
                />
              </div>
            </div>
            <div className="col-md-4">
              <div className="d-flex gap-2">
                <button
                  className="btn btn-outline-secondary"
                  onClick={() => setSearchTerm('')}
                  disabled={!searchTerm}
                >
                  <i className="fas fa-times me-2"></i>
                  مسح البحث
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Patients Grid */}
      <div className="row">
        {filteredPatients.map(patient => (
          <div key={patient.id} className="col-xl-4 col-lg-6 col-md-6 mb-4">
            <div className="card patient-card h-100" style={{
              border: patient.hasUnpaidBalance ? '2px solid #ff6b35' : '1px solid #dee2e6',
              borderRadius: '15px',
              overflow: 'hidden',
              transition: 'all 0.3s ease'
            }}>
              <div className="card-body" style={{ padding: '20px' }}>
                {/* Patient Header */}
                <div className="patient-header d-flex justify-content-between align-items-start mb-3">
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
                    {patient.patientStatus === 'inactive' && (
                      <span className="badge bg-secondary" style={{ fontSize: '11px' }}>
                        غير نشط
                      </span>
                    )}
                  </div>
                </div>

                {/* Patient Info */}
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

                {/* Risk Factors */}
                {patient.riskFactors && patient.riskFactors.length > 0 && (
                  <div className="risk-factors mb-3">
                    <div className="d-flex flex-wrap gap-1">
                      {patient.riskFactors.map((factor, index) => (
                        <span key={index} className="badge bg-danger" style={{ fontSize: '10px' }}>
                          {factor}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Patient Stats - محدثة */}
                <div className="patient-stats row text-center mb-3" style={{
                  background: 'linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%)',
                  borderRadius: '10px',
                  padding: '10px',
                  margin: '0 -5px'
                }}>
                  <div className="col-4">
                    <div className="stat">
                      <span className="stat-value text-primary fw-bold d-block" style={{ fontSize: '18px' }}>
                        {patient.totalTreatments || 0}
                      </span>
                      <span className="stat-label d-block text-muted small" style={{ fontSize: '11px' }}>
                        الزيارات
                      </span>
                    </div>
                  </div>
                  <div className="col-4">
                    <div className="stat">
                      <span className="stat-value text-success fw-bold d-block" style={{ fontSize: '18px' }}>
                        {patient.totalPaid?.toFixed(0) || 0}
                      </span>
                      <span className="stat-label d-block text-muted small" style={{ fontSize: '11px' }}>
                        مدفوع
                      </span>
                    </div>
                  </div>
                  <div className="col-4">
                    <div className="stat">
                      <span className={`stat-value fw-bold d-block ${patient.totalRemaining > 0 ? 'text-warning' : 'text-success'}`} style={{ fontSize: '18px' }}>
                        {patient.totalRemaining?.toFixed(0) || 0}
                      </span>
                      <span className="stat-label d-block text-muted small" style={{ fontSize: '11px' }}>
                        باقي
                      </span>
                    </div>
                  </div>
                </div>

                {/* Patient Actions */}
                <div className="patient-actions d-flex gap-2">
                  <button
                    className="btn btn-primary btn-sm flex-fill"
                    onClick={() => viewMedicalRecord(patient)}
                    style={{ fontSize: '12px', padding: '8px 12px' }}
                  >
                    <i className="fas fa-file-medical me-1"></i>
                    الملف الطبي
                  </button>
                  <button
                    className="btn btn-outline-warning btn-sm"
                    onClick={() => editPatient(patient)}
                    title="تعديل"
                    style={{ fontSize: '12px', padding: '8px' }}
                  >
                    <i className="fas fa-edit"></i>
                  </button>
                  <button
                    className="btn btn-outline-danger btn-sm"
                    onClick={() => deletePatient(patient.id)}
                    title="حذف"
                    style={{ fontSize: '12px', padding: '8px' }}
                  >
                    <i className="fas fa-trash"></i>
                  </button>
                </div>
              </div>

              {/* Card Footer */}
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
                    className="btn btn-outline-info btn-sm"
                    onClick={() => exportMedicalRecord(patient)}
                    title="تصدير الملف"
                    style={{ fontSize: '11px', padding: '4px 8px' }}
                  >
                    <i className="fas fa-print"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}

        {filteredPatients.length === 0 && (
          <div className="col-12">
            <div className="card">
              <div className="card-body text-center py-5">
                <i className="fas fa-user-injured fa-3x text-muted mb-3"></i>
                <h5 className="text-muted">لا توجد سجلات مرضى</h5>
                <p className="text-muted mb-4">
                  {searchTerm ? 'لم يتم العثور على مرضى مطابقين للبحث' : 'ابدأ بإضافة أول مريض إلى النظام'}
                </p>
                <button
                  className="btn btn-primary"
                  onClick={() => setShowModal(true)}
                >
                  <i className="fas fa-user-plus me-2"></i>
                  إضافة أول مريض
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Medical Record Modal */}
      {showMedicalRecord && selectedPatient && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '1000px', maxHeight: '90vh', overflow: 'hidden' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-file-medical-alt me-2"></i>
                الملف الطبي: {selectedPatient.name}
              </h5>
              <div className="d-flex gap-2">
                <button
                  className="btn btn-sm btn-outline-info"
                  onClick={() => exportMedicalRecord(selectedPatient)}
                >
                  <i className="fas fa-print me-1"></i>
                  طباعة
                </button>
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setShowMedicalRecord(false)}
                ></button>
              </div>
            </div>

            <div className="modal-body" style={{ overflowY: 'auto', height: 'calc(90vh - 120px)' }}>
              {/* Tabs Navigation - بتنسيق محسن */}
              <nav 
                className={`mb-4 ${tabsScroll.className}`}
                ref={tabsScroll.ref}
                onMouseDown={tabsScroll.onMouseDown}
                onMouseLeave={tabsScroll.onMouseLeave}
                onMouseUp={tabsScroll.onMouseUp}
                onMouseMove={tabsScroll.onMouseMove}
                style={{ ...tabsScroll.style, paddingBottom: '10px' }}
              >
                <div className="nav nav-tabs flex-nowrap" id="patientTabs" style={{ borderBottom: '2px solid #4a90e2', flexWrap: 'nowrap' }}>
                  <button
                    className={`nav-link ${selectedTab === 'personal' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('personal')}
                    style={{
                      background: selectedTab === 'personal' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'personal' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'personal' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-user me-1"></i>
                    المعلومات الشخصية
                  </button>
                  <button
                    className={`nav-link ${selectedTab === 'medical' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('medical')}
                    style={{
                      background: selectedTab === 'medical' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'medical' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'medical' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-stethoscope me-1"></i>
                    التاريخ الطبي
                  </button>
                  <button
                    className={`nav-link ${selectedTab === 'dental' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('dental')}
                    style={{
                      background: selectedTab === 'dental' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'dental' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'dental' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-tooth me-1"></i>
                    المعلومات السنية
                  </button>
                  <button
                    className={`nav-link ${selectedTab === 'treatments' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('treatments')}
                    style={{
                      background: selectedTab === 'treatments' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'treatments' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'treatments' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-history me-1"></i>
                    سجل العلاجات ({patientInvoices.length})
                  </button>
                  <button
                    className={`nav-link ${selectedTab === 'financial' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('financial')}
                    style={{
                      background: selectedTab === 'financial' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'financial' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'financial' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-money-bill me-1"></i>
                    الحالة المالية
                  </button>
                  <button
                    className={`nav-link ${selectedTab === 'notes' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('notes')}
                    style={{
                      background: selectedTab === 'notes' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'notes' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'notes' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-notes-medical me-1"></i>
                    ملاحظات الطبيب
                  </button>
                  <button
                    className={`nav-link ${selectedTab === 'reports' ? 'active' : ''}`}
                    onClick={() => setSelectedTab('reports')}
                    style={{
                      background: selectedTab === 'reports' ? 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)' : 'transparent',
                      color: selectedTab === 'reports' ? 'white' : '#666',
                      border: 'none',
                      borderBottom: selectedTab === 'reports' ? '3px solid #ff6b35' : '3px solid transparent',
                      fontSize: '0.95rem',
                      fontWeight: '600',
                      padding: '10px 20px',
                      marginLeft: '5px',
                      transition: 'all 0.3s ease',
                      borderRadius: '8px 8px 0 0'
                    }}
                  >
                    <i className="fas fa-file-alt me-1"></i>
                    التقارير الطبية
                  </button>
                </div>
              </nav>

              {/* Tab Content */}
              <div className="tab-content" style={{ maxHeight: 'calc(100% - 50px)', overflowY: 'auto' }}>
                {/* Personal Information Tab */}
                {selectedTab === 'personal' && (
                  <div className="row">
                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header bg-primary text-white">
                          <h6 className="mb-0"><i className="fas fa-id-card me-2"></i>المعلومات الأساسية</h6>
                        </div>
                        <div className="card-body">
                          <div className="row">
                            <div className="col-6">
                              <p><strong>الاسم:</strong><br />{selectedPatient.name}</p>
                              <p><strong>الجنس:</strong><br />{selectedPatient.gender === 'male' ? 'ذكر' : 'أنثى'}</p>
                              <p><strong>العمر:</strong><br />{selectedPatient.age || 'غير محدد'}</p>
                            </div>
                            <div className="col-6">
                              <p><strong>تاريخ الميلاد:</strong><br />{formatDate(selectedPatient.dateOfBirth)}</p>
                              <p><strong>فصيلة الدم:</strong><br />{selectedPatient.bloodType || 'غير محدد'}</p>
                              <p><strong>المهنة:</strong><br />{selectedPatient.occupation || 'غير محدد'}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header bg-info text-white">
                          <h6 className="mb-0"><i className="fas fa-address-book me-2"></i>معلومات الاتصال</h6>
                        </div>
                        <div className="card-body">
                          <p><strong>الهاتف:</strong><br />{selectedPatient.phone || 'غير محدد'}</p>
                          <p><strong>البريد الإلكتروني:</strong><br />{selectedPatient.email || 'غير محدد'}</p>
                          <p><strong>العنوان:</strong><br />{selectedPatient.address || 'غير محدد'}</p>
                          <p><strong>جهة الاتصال للطوارئ:</strong><br />{selectedPatient.emergencyContact || 'غير محدد'}</p>
                          <p><strong>هاتف الطوارئ:</strong><br />{selectedPatient.emergencyPhone || 'غير محدد'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Medical History Tab */}
                {selectedTab === 'medical' && (
                  <div className="row">
                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header bg-warning text-dark">
                          <h6 className="mb-0"><i className="fas fa-allergies me-2"></i>الحساسيات والأمراض</h6>
                        </div>
                        <div className="card-body">
                          <p><strong>الحساسيات:</strong><br />
                            {selectedPatient.allergies || 'لا توجد حساسيات معروفة'}
                          </p>
                          <p><strong>الأمراض المزمنة:</strong><br />
                            {selectedPatient.chronicDiseases || 'لا توجد أمراض مزمنة'}
                          </p>
                          <p><strong>التاريخ المرضي:</strong><br />
                            {selectedPatient.medicalHistory || 'لا يوجد تاريخ مرضي'}
                          </p>
                          <p><strong>العمليات السابقة:</strong><br />
                            {selectedPatient.previousSurgeries || 'لا توجد عمليات سابقة'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header bg-danger text-white">
                          <h6 className="mb-0"><i className="fas fa-pills me-2"></i>الأدوية والعادات</h6>
                        </div>
                        <div className="card-body">
                          <p><strong>الأدوية الحالية:</strong><br />
                            {selectedPatient.currentMedications || 'لا يوجد أدوية حالية'}
                          </p>
                          <p><strong>التدخين:</strong><br />
                            {smokingOptions.find(s => s.value === selectedPatient.smokingStatus)?.label || 'غير محدد'}
                          </p>
                          <p><strong>شرب الكحول:</strong><br />
                            {alcoholOptions.find(a => a.value === selectedPatient.alcoholConsumption)?.label || 'غير محدد'}
                          </p>
                          <p><strong>الحالة الصحية العامة:</strong><br />
                            {selectedPatient.patientStatus === 'active' ? 'نشط' : 'غير نشط'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Dental Information Tab */}
                {selectedTab === 'dental' && (
                  <div className="row">
                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header" style={{ background: '#4a90e2', color: 'white' }}>
                          <h6 className="mb-0"><i className="fas fa-tooth me-2"></i>العادات السنية</h6>
                        </div>
                        <div className="card-body">
                          <p><strong>تنظيف الأسنان:</strong><br />{selectedPatient.brushingFrequency}</p>
                          <p><strong>استخدام الخيط:</strong><br />{selectedPatient.flossingFrequency}</p>
                          <p><strong>القلق من العلاج:</strong><br />
                            {anxietyLevels.find(a => a.value === selectedPatient.dentalAnxiety)?.label || 'غير محدد'}
                          </p>
                          <p><strong>مشاكل مفصل الفك:</strong><br />
                            {selectedPatient.tmjProblems ? 'نعم' : 'لا'}
                          </p>
                          <p><strong>صرير الأسنان:</strong><br />
                            {selectedPatient.bruxism ? 'نعم' : 'لا'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header" style={{ background: '#20c997', color: 'white' }}>
                          <h6 className="mb-0"><i className="fas fa-calendar-alt me-2"></i>المعلومات السنية</h6>
                        </div>
                        <div className="card-body">
                          <p><strong>طبيب الأسنان السابق:</strong><br />{selectedPatient.dentistName || 'غير محدد'}</p>
                          <p><strong>آخر زيارة لطبيب الأسنان:</strong><br />{formatDate(selectedPatient.lastDentalVisit)}</p>
                          <p><strong>وقت الموعد المفضل:</strong><br />{selectedPatient.preferredAppointmentTime}</p>
                          <p><strong>أول زيارة للعيادة:</strong><br />{formatDate(selectedPatient.firstTreatment)}</p>
                          <p><strong>آخر زيارة للعيادة:</strong><br />{formatDate(selectedPatient.lastTreatment)}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Treatments History Tab - مرتب من الأحدث إلى الأقدم مع عرض الحالة الصحيحة */}
                {selectedTab === 'treatments' && (
                  <div className="card">
                    <div className="card-header bg-success text-white">
                      <h6 className="mb-0"><i className="fas fa-history me-2"></i>سجل العلاجات</h6>
                    </div>
                    <div className="card-body">
                      <div className="table-scroll-container">
                        <div 
                          className={`table-responsive ${patientInvoicesScroll.className}`}
                          ref={patientInvoicesScroll.ref}
                          onMouseDown={patientInvoicesScroll.onMouseDown}
                          onMouseLeave={patientInvoicesScroll.onMouseLeave}
                          onMouseUp={patientInvoicesScroll.onMouseUp}
                          onMouseMove={patientInvoicesScroll.onMouseMove}
                          style={{ ...patientInvoicesScroll.style, maxHeight: '400px' }}
                        >
                          <table className="table table-hover" style={{ minWidth: '600px' }}>
                          <thead>
                            <tr>
                              <th>التاريخ</th>
                              <th>رقم الفاتورة</th>
                              <th>العلاجات</th>
                              <th>الطبيب</th>
                              <th>الإجمالي</th>
                              <th>الحالة</th>
                            </tr>
                          </thead>
                          <tbody>
                            {patientInvoices.map(invoice => (
                              <tr key={invoice.id}>
                                <td>{formatDate(invoice.date)}</td>
                                <td>#{invoice.invoiceNumber}</td>
                                <td>
                                  {invoice.items?.slice(0, 2).map(item => (
                                    <div key={item.id} className="small">
                                      {item.name} {item.quantity > 1 ? `(×${item.quantity})` : ''}
                                    </div>
                                  ))}
                                  {invoice.items?.length > 2 && (
                                    <span className="text-muted small">+ {invoice.items.length - 2} علاجات أخرى</span>
                                  )}
                                  {invoice.isDebtPayment && (
                                    <span className="text-muted small d-block">تسديد دين</span>
                                  )}
                                </td>
                                <td>{invoice.doctorName}</td>
                                <td>{(invoice.total || 0).toFixed(2)} {settings.currency || 'د.ل'}</td>
                                <td>
                                  {invoice.isDebtPayment ? (
                                    <span className="badge bg-info">تسديد</span>
                                  ) : (
                                    <span className={`badge ${invoice.effectiveRemaining > 0 ? 'bg-warning' : 'bg-success'}`}>
                                      {invoice.effectiveRemaining > 0 ? 'غير مكتمل' : 'مكتمل'}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                            {patientInvoices.length === 0 && (
                              <tr>
                                <td colSpan="6" className="text-center text-muted py-4">
                                  لا توجد علاجات مسجلة لهذا المريض
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
                )}

                {/* Financial Status Tab - محدثة */}
                {selectedTab === 'financial' && (
                  <div className="row">
                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header" style={{ background: '#17a2b8', color: 'white' }}>
                          <h6 className="mb-0"><i className="fas fa-chart-line me-2"></i>الإحصائيات المالية</h6>
                        </div>
                        <div className="card-body">
                          <div className="row text-center">
                            <div className="col-6 mb-3">
                              <div className="stat">
                                <div className="stat-value text-primary" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                                  {selectedPatient.totalTreatments || 0}
                                </div>
                                <div className="stat-label text-muted">عدد الزيارات</div>
                              </div>
                            </div>
                            <div className="col-6 mb-3">
                              <div className="stat">
                                <div className="stat-value text-success" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                                  {selectedPatient.totalSpent?.toFixed(2) || '0.00'}
                                </div>
                                <div className="stat-label text-muted">إجمالي الإيرادات</div>
                              </div>
                            </div>
                            <div className="col-6">
                              <div className="stat">
                                <div className="stat-value text-info" style={{ fontSize: '24px', fontWeight: 'bold' }}>
                                  {selectedPatient.totalPaid?.toFixed(2) || '0.00'}
                                </div>
                                <div className="stat-label text-muted">الصافي (المدفوع)</div>
                              </div>
                            </div>
                            <div className="col-6">
                              <div className="stat">
                                <div className={`stat-value ${selectedPatient.totalRemaining > 0 ? 'text-warning' : 'text-success'}`}
                                  style={{ fontSize: '24px', fontWeight: 'bold' }}>
                                  {selectedPatient.totalRemaining?.toFixed(2) || '0.00'}
                                </div>
                                <div className="stat-label text-muted">المبلغ المتبقي</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-6">
                      <div className="card mb-3">
                        <div className="card-header" style={{ background: '#6f42c1', color: 'white' }}>
                          <h6 className="mb-0"><i className="fas fa-shield-alt me-2"></i>معلومات التأمين</h6>
                        </div>
                        <div className="card-body">
                          {selectedPatient.insuranceProvider ? (
                            <>
                              <p><strong>شركة التأمين:</strong><br />{selectedPatient.insuranceProvider}</p>
                              <p><strong>رقم التأمين:</strong><br />{selectedPatient.insuranceNumber || 'غير محدد'}</p>
                              <p><strong>نسبة التغطية:</strong><br />{selectedPatient.coveragePercentage || 0}%</p>
                              <p><strong>تاريخ انتهاء التأمين:</strong><br />{formatDate(selectedPatient.insuranceExpiry)}</p>
                              <p><strong>حالة التأمين:</strong><br />
                                {selectedPatient.insuranceExpiry && new Date(selectedPatient.insuranceExpiry) > new Date() ?
                                  <span className="badge bg-success">نشط</span> :
                                  <span className="badge bg-danger">منتهي</span>
                                }
                              </p>
                            </>
                          ) : (
                            <div className="text-center text-muted py-3">
                              <i className="fas fa-shield-alt fa-2x mb-3"></i>
                              <p>لا يوجد تأمين صحي مسجل</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Doctor's Notes Tab */}
                {selectedTab === 'notes' && (
                  <div className="row">
                    <div className="col-12">
                      <div className="card mb-3">
                        <div className="card-header bg-info text-white">
                          <h6 className="mb-0"><i className="fas fa-stethoscope me-2"></i>ملاحظات الطبيب</h6>
                        </div>
                        <div className="card-body">
                          <div className="mb-4">
                            <h6><i className="fas fa-file-medical me-2"></i>الملاحظات السريرية</h6>
                            <div className="alert alert-light border">
                              {selectedPatient.clinicalNotes || 'لا توجد ملاحظات سريرية مسجلة'}
                            </div>
                          </div>

                          <div className="mb-4">
                            <h6><i className="fas fa-clipboard-list me-2"></i>خطة العلاج المقترحة</h6>
                            <div className="alert alert-light border">
                              {selectedPatient.treatmentPlan || 'لا توجد خطة علاج مسجلة'}
                            </div>
                          </div>

                          <div className="mb-0">
                            <h6><i className="fas fa-exclamation-triangle me-2"></i>الاعتبارات الخاصة</h6>
                            <div className="alert alert-light border">
                              {selectedPatient.specialConsiderations || 'لا توجد اعتبارات خاصة'}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Medical Reports Tab */}
                {selectedTab === 'reports' && (
                  <div className="row">
                    <div className="col-12">
                      <div className="card">
                        <div className="card-header" style={{ background: '#4a90e2', color: 'white' }}>
                          <h6 className="mb-0"><i className="fas fa-file-alt me-2"></i>التقارير الطبية</h6>
                        </div>
                        <div className="card-body">
                          {selectedPatient.reports && selectedPatient.reports.length > 0 ? (
                            <div className="reports-list">
                              {selectedPatient.reports.sort((a, b) => new Date(b.date) - new Date(a.date)).map((report, index) => (
                                <div key={index} className="report-item mb-3 p-3" style={{
                                  background: '#f8f9fa',
                                  borderRadius: '8px',
                                  borderRight: '4px solid #4a90e2'
                                }}>
                                  <div className="d-flex justify-content-between mb-2">
                                    <span className="fw-bold text-primary">{formatDate(report.date)}</span>
                                    <span className="badge bg-info">{report.doctorName}</span>
                                  </div>
                                  <div className="report-text" style={{ whiteSpace: 'pre-wrap' }}>
                                    {report.text}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="text-center text-muted py-4">
                              <i className="fas fa-file-alt fa-2x mb-3"></i>
                              <p>لا توجد تقارير طبية مسجلة لهذا المريض</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowMedicalRecord(false)}
              >
                إغلاق
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setShowMedicalRecord(false);
                  editPatient(selectedPatient);
                }}
              >
                <i className="fas fa-edit me-2"></i>
                تعديل الملف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Patient Modal */}
      {showModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '800px', maxHeight: '90vh' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className={`fas ${editingPatient ? 'fa-edit' : 'fa-user-plus'} me-2`}></i>
                {editingPatient ? 'تعديل الملف الطبي' : 'إضافة مريض جديد'}
              </h5>
              <button
                type="button"
                className="btn-close"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
              ></button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body" style={{ overflowY: 'auto', maxHeight: 'calc(90vh - 150px)' }}>
                <div className="row">
                  {/* Personal Information */}
                  <div className="col-md-6">
                    <div className="card mb-3">
                      <div className="card-header bg-primary text-white py-2">
                        <h6 className="mb-0"><i className="fas fa-user me-2"></i>المعلومات الشخصية</h6>
                      </div>
                      <div className="card-body">
                        <div className="mb-3">
                          <label className="form-label">اسم المريض *</label>
                          <input
                            type="text"
                            name="name"
                            className="form-control"
                            value={formData.name}
                            onChange={handleInputChange}
                            required
                            placeholder="الاسم الكامل"
                          />
                        </div>

                        <div className="row">
                          <div className="col-md-6 mb-3">
                            <label className="form-label">تاريخ الميلاد</label>
                            <input
                              type="date"
                              name="dateOfBirth"
                              className="form-control"
                              value={formData.dateOfBirth}
                              onChange={handleInputChange}
                            />
                          </div>
                          <div className="col-md-6 mb-3">
                            <label className="form-label">العمر</label>
                            <input
                              type="number"
                              name="age"
                              className="form-control"
                              value={formData.age}
                              onChange={handleInputChange}
                              placeholder="العمر"
                              min="0"
                              max="120"
                            />
                          </div>
                        </div>

                        <div className="row">
                          <div className="col-md-6 mb-3">
                            <label className="form-label">الجنس</label>
                            <select
                              name="gender"
                              className="form-select"
                              value={formData.gender}
                              onChange={handleInputChange}
                            >
                              <option value="male">ذكر</option>
                              <option value="female">أنثى</option>
                            </select>
                          </div>
                          <div className="col-md-6 mb-3">
                            <label className="form-label">فصيلة الدم</label>
                            <select
                              name="bloodType"
                              className="form-select"
                              value={formData.bloodType}
                              onChange={handleInputChange}
                            >
                              {bloodTypes.map(type => (
                                <option key={type} value={type}>{type}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="mb-3">
                          <label className="form-label">المهنة</label>
                          <input
                            type="text"
                            name="occupation"
                            className="form-control"
                            value={formData.occupation}
                            onChange={handleInputChange}
                            placeholder="المهنة"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Contact Information */}
                  <div className="col-md-6">
                    <div className="card mb-3">
                      <div className="card-header bg-info text-white py-2">
                        <h6 className="mb-0"><i className="fas fa-address-book me-2"></i>معلومات الاتصال</h6>
                      </div>
                      <div className="card-body">
                        <div className="mb-3">
                          <label className="form-label">رقم الهاتف *</label>
                          <input
                            type="tel"
                            name="phone"
                            className="form-control"
                            value={formData.phone}
                            onChange={handleInputChange}
                            required
                            placeholder="رقم الهاتف"
                          />
                        </div>

                        <div className="mb-3">
                          <label className="form-label">البريد الإلكتروني</label>
                          <input
                            type="email"
                            name="email"
                            className="form-control"
                            value={formData.email}
                            onChange={handleInputChange}
                            placeholder="البريد الإلكتروني"
                          />
                        </div>

                        <div className="mb-3">
                          <label className="form-label">العنوان</label>
                          <textarea
                            name="address"
                            className="form-control"
                            value={formData.address}
                            onChange={handleInputChange}
                            rows="2"
                            placeholder="العنوان الكامل"
                          ></textarea>
                        </div>

                        <div className="row">
                          <div className="col-md-6 mb-3">
                            <label className="form-label">جهة اتصال الطوارئ</label>
                            <input
                              type="text"
                              name="emergencyContact"
                              className="form-control"
                              value={formData.emergencyContact}
                              onChange={handleInputChange}
                              placeholder="الاسم"
                            />
                          </div>
                          <div className="col-md-6 mb-3">
                            <label className="form-label">هاتف الطوارئ</label>
                            <input
                              type="tel"
                              name="emergencyPhone"
                              className="form-control"
                              value={formData.emergencyPhone}
                              onChange={handleInputChange}
                              placeholder="رقم الهاتف"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Medical Information */}
                <div className="card mb-3">
                  <div className="card-header bg-warning text-dark py-2">
                    <h6 className="mb-0"><i className="fas fa-stethoscope me-2"></i>التاريخ الطبي</h6>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <label className="form-label">الحساسيات</label>
                        <textarea
                          name="allergies"
                          className="form-control"
                          value={formData.allergies}
                          onChange={handleInputChange}
                          rows="2"
                          placeholder="الحساسيات للأدوية، الطعام، المواد، إلخ..."
                        ></textarea>
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label">الأمراض المزمنة</label>
                        <textarea
                          name="chronicDiseases"
                          className="form-control"
                          value={formData.chronicDiseases}
                          onChange={handleInputChange}
                          rows="2"
                          placeholder="السكري، الضغط، القلب، إلخ..."
                        ></textarea>
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <label className="form-label">التاريخ المرضي</label>
                        <textarea
                          name="medicalHistory"
                          className="form-control"
                          value={formData.medicalHistory}
                          onChange={handleInputChange}
                          rows="2"
                          placeholder="الأمراض السابقة، العمليات، الحوادث..."
                        ></textarea>
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label">الأدوية الحالية</label>
                        <textarea
                          name="currentMedications"
                          className="form-control"
                          value={formData.currentMedications}
                          onChange={handleInputChange}
                          rows="2"
                          placeholder="الأدوية التي يتناولها المريض حالياً"
                        ></textarea>
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-4 mb-3">
                        <label className="form-label">التدخين</label>
                        <select
                          name="smokingStatus"
                          className="form-select"
                          value={formData.smokingStatus}
                          onChange={handleInputChange}
                        >
                          {smokingOptions.map(option => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-4 mb-3">
                        <label className="form-label">شرب الكحول</label>
                        <select
                          name="alcoholConsumption"
                          className="form-select"
                          value={formData.alcoholConsumption}
                          onChange={handleInputChange}
                        >
                          {alcoholOptions.map(option => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-4 mb-3">
                        <label className="form-label">العمليات السابقة</label>
                        <textarea
                          name="previousSurgeries"
                          className="form-control"
                          value={formData.previousSurgeries}
                          onChange={handleInputChange}
                          rows="1"
                          placeholder="العمليات الجراحية السابقة"
                        ></textarea>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dental Information */}
                <div className="card mb-3">
                  <div className="card-header" style={{ background: '#4a90e2', color: 'white' }}>
                    <h6 className="mb-0"><i className="fas fa-tooth me-2"></i>المعلومات السنية</h6>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-4 mb-3">
                        <label className="form-label">تنظيف الأسنان</label>
                        <select
                          name="brushingFrequency"
                          className="form-select"
                          value={formData.brushingFrequency}
                          onChange={handleInputChange}
                        >
                          {brushingOptions.map(option => (
                            <option key={option} value={option}>{option}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-4 mb-3">
                        <label className="form-label">استخدام الخيط</label>
                        <select
                          name="flossingFrequency"
                          className="form-select"
                          value={formData.flossingFrequency}
                          onChange={handleInputChange}
                        >
                          {flossingOptions.map(option => (
                            <option key={option} value={option}>{option}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-md-4 mb-3">
                        <label className="form-label">القلق من العلاج</label>
                        <select
                          name="dentalAnxiety"
                          className="form-select"
                          value={formData.dentalAnxiety}
                          onChange={handleInputChange}
                        >
                          {anxietyLevels.map(option => (
                            <option key={option.value} value={option.value}>{option.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <div className="form-check">
                          <input
                            type="checkbox"
                            name="tmjProblems"
                            className="form-check-input"
                            checked={formData.tmjProblems}
                            onChange={handleInputChange}
                          />
                          <label className="form-check-label">مشاكل في مفصل الفك</label>
                        </div>
                        <div className="form-check">
                          <input
                            type="checkbox"
                            name="bruxism"
                            className="form-check-input"
                            checked={formData.bruxism}
                            onChange={handleInputChange}
                          />
                          <label className="form-check-label">صرير الأسنان (Bruxism)</label>
                        </div>
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label">طبيب الأسنان السابق</label>
                        <input
                          type="text"
                          name="dentistName"
                          className="form-control"
                          value={formData.dentistName}
                          onChange={handleInputChange}
                          placeholder="اسم طبيب الأسنان السابق"
                        />
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <label className="form-label">آخر زيارة لطبيب الأسنان</label>
                        <input
                          type="date"
                          name="lastDentalVisit"
                          className="form-control"
                          value={formData.lastDentalVisit}
                          onChange={handleInputChange}
                        />
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label">وقت الموعد المفضل</label>
                        <select
                          name="preferredAppointmentTime"
                          className="form-select"
                          value={formData.preferredAppointmentTime}
                          onChange={handleInputChange}
                        >
                          {appointmentTimes.map(time => (
                            <option key={time} value={time}>{time}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Insurance Information */}
                <div className="card mb-3">
                  <div className="card-header" style={{ background: '#6f42c1', color: 'white' }}>
                    <h6 className="mb-0"><i className="fas fa-shield-alt me-2"></i>معلومات التأمين</h6>
                  </div>
                  <div className="card-body">
                    <div className="row">
                      <div className="col-md-4 mb-3">
                        <label className="form-label">شركة التأمين</label>
                        <input
                          type="text"
                          name="insuranceProvider"
                          className="form-control"
                          value={formData.insuranceProvider}
                          onChange={handleInputChange}
                          placeholder="اسم شركة التأمين"
                        />
                      </div>
                      <div className="col-md-4 mb-3">
                        <label className="form-label">رقم التأمين</label>
                        <input
                          type="text"
                          name="insuranceNumber"
                          className="form-control"
                          value={formData.insuranceNumber}
                          onChange={handleInputChange}
                          placeholder="رقم بوليصة التأمين"
                        />
                      </div>
                      <div className="col-md-4 mb-3">
                        <label className="form-label">نسبة التغطية %</label>
                        <input
                          type="number"
                          name="coveragePercentage"
                          className="form-control"
                          value={formData.coveragePercentage}
                          onChange={handleInputChange}
                          min="0"
                          max="100"
                          placeholder="0"
                        />
                      </div>
                    </div>

                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <label className="form-label">تاريخ انتهاء التأمين</label>
                        <input
                          type="date"
                          name="insuranceExpiry"
                          className="form-control"
                          value={formData.insuranceExpiry}
                          onChange={handleInputChange}
                        />
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label">حالة المريض</label>
                        <select
                          name="patientStatus"
                          className="form-select"
                          value={formData.patientStatus}
                          onChange={handleInputChange}
                        >
                          <option value="active">نشط</option>
                          <option value="inactive">غير نشط</option>
                          <option value="transferred">منتقل</option>
                          <option value="deceased">متوفى</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Clinical Notes */}
                <div className="card">
                  <div className="card-header bg-info text-white">
                    <h6 className="mb-0"><i className="fas fa-notes-medical me-2"></i>ملاحظات الطبيب</h6>
                  </div>
                  <div className="card-body">
                    <div className="mb-3">
                      <label className="form-label">ملاحظات سريرية</label>
                      <textarea
                        name="clinicalNotes"
                        className="form-control"
                        value={formData.clinicalNotes}
                        onChange={handleInputChange}
                        rows="3"
                        placeholder="ملاحظات الطبيب السريرية"
                      ></textarea>
                    </div>

                    <div className="mb-3">
                      <label className="form-label">خطة العلاج</label>
                      <textarea
                        name="treatmentPlan"
                        className="form-control"
                        value={formData.treatmentPlan}
                        onChange={handleInputChange}
                        rows="3"
                        placeholder="خطة العلاج المقترحة للمريض"
                      ></textarea>
                    </div>

                    <div className="mb-0">
                      <label className="form-label">اعتبارات خاصة</label>
                      <textarea
                        name="specialConsiderations"
                        className="form-control"
                        value={formData.specialConsiderations}
                        onChange={handleInputChange}
                        rows="2"
                        placeholder="اعتبارات خاصة للعلاج (قلق المريض، احتياجات خاصة، إلخ)"
                      ></textarea>
                    </div>
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                >
                  <i className="fas fa-times me-2"></i>
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary">
                  <i className={`fas ${editingPatient ? 'fa-save' : 'fa-plus'} me-2`}></i>
                  {editingPatient ? 'تحديث الملف' : 'إضافة المريض'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Patients;