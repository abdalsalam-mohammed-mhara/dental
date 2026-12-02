// components/InsuranceCompanies.js - Dental Clinic Insurance Management
import React, { useState, useEffect, useCallback } from 'react';
import {
  getInsuranceCompanies,
  addInsuranceCompany,
  updateInsuranceCompany,
  deleteInsuranceCompany,
  getInvoices,
  getSettings,
  getCustomers,
  getUsers,
  getProducts
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';

const InsuranceCompanies = () => {
  const { activeBranch } = useBranch();
  const { showSuccess, showError, showDeleteConfirm } = useModal();

  // بيانات شركات التأمين
  const [insuranceCompanies, setInsuranceCompanies] = useState([]);
  const [filteredCompanies, setFilteredCompanies] = useState([]);

  // بيانات الفواتير والمرضى والأطباء والمنتجات (للعلاجات)
  const [invoices, setInvoices] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [products, setProducts] = useState([]);
  const [settings, setSettings] = useState({});

  // حالة النوافذ المنبثقة
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTransactionsModal, setShowTransactionsModal] = useState(false);
  const [showPatientDetailsModal, setShowPatientDetailsModal] = useState(false);

  // العنصر المحدد حالياً
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [selectedTransaction, setSelectedTransaction] = useState(null); // المعاملة الحالية
  const [selectedCompanyTransactions, setSelectedCompanyTransactions] = useState([]);

  // حقول البحث والتصفية للشركات
  const [searchTerm, setSearchTerm] = useState('');

  // حقول التصفية داخل نافذة المعاملات
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [insuranceSubMethodFilter, setInsuranceSubMethodFilter] = useState('all');
  const [patientSearchTerm, setPatientSearchTerm] = useState(''); // بحث المريض داخل المعاملات

  // بيانات النموذج لإضافة/تعديل شركة تأمين
  const [formData, setFormData] = useState({
    companyName: '',
    insuranceCode: '',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    notes: ''
  });

  // طرق الدفع الفرعية للتأمين
  const insuranceSubMethods = [
    { value: 'all', label: 'جميع طرق الدفع' },
    { value: 'cash', label: 'نقدي', icon: <i className="fas fa-money-bill-wave me-1"></i> },
    { value: 'transfer', label: 'حوالة', icon: <i className="fas fa-exchange-alt me-1"></i> },
    { value: 'check', label: 'شيك', icon: <i className="fas fa-money-check-alt me-1"></i> },
    { value: 'card', label: 'بطاقة', icon: <i className="fas fa-credit-card me-1"></i> }
  ];

  // أيقونات البطاقات الإحصائية
  const statIcons = {
    totalCompanies: <i className="fas fa-building ms-1"></i>,
    totalClaims: <i className="fas fa-clipboard-list ms-1"></i>,
    totalAmount: <i className="fas fa-hand-holding-usd ms-1"></i>,
    averageClaim: <i className="fas fa-chart-line ms-1"></i>
  };

  // ========== دوال تحميل البيانات ==========
  const loadInsuranceCompanies = useCallback(async () => {
    try {
      const data = await getInsuranceCompanies(activeBranch?.id) || [];
      const sorted = [...data].sort((a, b) =>
        (a.companyName || '').localeCompare(b.companyName || '')
      );
      setInsuranceCompanies(sorted);
    } catch (error) {
      console.error('Error loading insurance companies:', error);
      await showError('خطأ في تحميل شركات التأمين');
    }
  }, [activeBranch, showError]);

  // تعديل دالة تحميل الفواتير لتشمل فواتير تسديد الدين التي طريقة دفعها تأمين
  const loadInvoices = useCallback(async () => {
    try {
      const allInvoices = await getInvoices(activeBranch?.id) || [];
      // نأخذ جميع الفواتير المكتملة التي طريقة دفعها تأمين (سواء كانت فاتورة أصلية أو فاتورة تسديد دين)
      const insuranceInvoices = allInvoices.filter(inv =>
        inv.paymentMethod === 'insurance' &&
        inv.status === 'completed' &&
        !inv.isPendingExport &&    // استبعاد الفواتير المعلقة
        inv.total > 0
      );
      setInvoices(insuranceInvoices);
    } catch (error) {
      console.error('Error loading invoices:', error);
    }
  }, [activeBranch]);

  const loadPatients = useCallback(async () => {
    try {
      const data = await getCustomers(activeBranch?.id) || [];
      setPatients(data);
    } catch (error) {
      console.error('Error loading patients:', error);
    }
  }, [activeBranch]);

  const loadDoctors = useCallback(async () => {
    try {
      const users = await getUsers() || [];
      const dentists = users.filter(u => u.role === 'dentist');
      setDoctors(dentists);
    } catch (error) {
      console.error('Error loading doctors:', error);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    try {
      const data = await getProducts(activeBranch?.id) || [];
      setProducts(data);
    } catch (error) {
      console.error('Error loading products:', error);
    }
  }, [activeBranch]);

  const loadSettings = useCallback(async () => {
    try {
      const data = await getSettings();
      setSettings(data?.[0] || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  // تحميل كل البيانات
  const loadData = useCallback(async () => {
    await Promise.all([
      loadInsuranceCompanies(),
      loadInvoices(),
      loadPatients(),
      loadDoctors(),
      loadProducts(),
      loadSettings()
    ]);
  }, [loadInsuranceCompanies, loadInvoices, loadPatients, loadDoctors, loadProducts, loadSettings]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ========== فلترة شركات التأمين حسب البحث ==========
  useEffect(() => {
    if (!searchTerm) {
      setFilteredCompanies(insuranceCompanies);
    } else {
      const filtered = insuranceCompanies.filter(c =>
        (c.companyName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.insuranceCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.contactPerson || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (c.phone || '').includes(searchTerm)
      );
      setFilteredCompanies(filtered);
    }
  }, [searchTerm, insuranceCompanies]);

  // ========== الحصول على معاملات شركة تأمين محددة (تشمل فواتير تسديد الدين) ==========
  const getTransactionsForCompany = useCallback((companyName) => {
    if (!companyName) return [];
    return invoices.filter(inv =>
      inv.paymentDetails?.insuranceCompany === companyName
    ).map(inv => {
      const patient = patients.find(p => p.id === inv.patientId || p.name === inv.customerName) || {};
      const doctor = doctors.find(d => d.id === inv.doctorId || d.name === inv.doctorName) || {};
      const items = inv.items || [];

      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        date: inv.date,
        patientId: inv.patientId,
        patientName: inv.customerName || patient.name || 'مريض',
        patientPhone: patient.phone || patient.mobile || inv.patientPhone || '',
        doctorName: inv.doctorName || doctor.name || 'طبيب',
        doctorId: inv.doctorId,
        items: items,
        treatmentSummary: items.map(i => i.name).join('، '),
        amount: inv.paidAmount || 0,
        total: inv.total || 0,
        paymentMethod: inv.paymentMethod,
        paymentDetails: inv.paymentDetails || {},
        insuranceCompany: inv.paymentDetails?.insuranceCompany,
        insuranceSubMethod: inv.paymentDetails?.insuranceSubMethod,
        policyNumber: inv.paymentDetails?.policyNumber,
        coveragePercentage: inv.paymentDetails?.coveragePercentage,
        cardNumber: inv.paymentDetails?.cardNumber,
        cardType: inv.paymentDetails?.cardType,
        checkNumber: inv.paymentDetails?.checkNumber,
        transferNumber: inv.paymentDetails?.transferNumber,
        notes: inv.notes || inv.medicalInstructions || '',
        isDebtPayment: inv.isDebtPayment || false,
        originalInvoiceNumber: inv.originalInvoiceNumber
      };
    }).sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [invoices, patients, doctors]);

  // ========== فلترة المعاملات حسب التاريخ وطريقة الدفع الفرعية والبحث عن المريض ==========
  const filteredTransactions = selectedCompanyTransactions.filter(t => {
    let matches = true;

    // فلترة التاريخ
    if (startDate) {
      matches = matches && new Date(t.date) >= new Date(startDate);
    }
    if (endDate) {
      matches = matches && new Date(t.date) <= new Date(endDate + 'T23:59:59');
    }

    // فلترة طريقة الدفع الفرعية
    if (insuranceSubMethodFilter !== 'all') {
      matches = matches && t.insuranceSubMethod === insuranceSubMethodFilter;
    }

    // فلترة البحث عن المريض (الاسم أو رقم الهاتف)
    if (patientSearchTerm.trim() !== '') {
      const term = patientSearchTerm.toLowerCase().trim();
      matches = matches && (
        (t.patientName && t.patientName.toLowerCase().includes(term)) ||
        (t.patientPhone && t.patientPhone.includes(term))
      );
    }

    return matches;
  });

  // ========== الحصول على معاملات مريض معين (جميع الفواتير التأمينية له) ==========
  const getPatientTransactions = useCallback((patientId, companyName = null) => {
    let patientInvoices = invoices.filter(inv =>
      inv.patientId === patientId || inv.customerName === selectedPatient?.patientName
    );
    if (companyName) {
      patientInvoices = patientInvoices.filter(inv =>
        inv.paymentDetails?.insuranceCompany === companyName
      );
    }
    return patientInvoices.map(inv => ({
      id: inv.id,
      date: inv.date,
      invoiceNumber: inv.invoiceNumber,
      description: `فاتورة علاج: ${(inv.items || []).map(i => i.name).join('، ') || 'علاج'}`,
      amount: inv.paidAmount || 0,
      insuranceCompany: inv.paymentDetails?.insuranceCompany,
      insuranceSubMethod: inv.paymentDetails?.insuranceSubMethod,
      policyNumber: inv.paymentDetails?.policyNumber,
      doctorName: inv.doctorName || 'طبيب'
    })).sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [invoices, selectedPatient]);

  // ========== إحصائيات شركة تأمين (لكل الشركة) ==========
  const getCompanyStats = useCallback((companyName) => {
    const transactions = getTransactionsForCompany(companyName);
    const totalClaims = transactions.length;
    const totalAmount = transactions.reduce((sum, t) => sum + (t.amount || 0), 0);
    const averageClaim = totalClaims > 0 ? totalAmount / totalClaims : 0;
    const lastClaimDate = transactions.length > 0 ? transactions[0].date : null;
    return { totalClaims, totalAmount, averageClaim, lastClaimDate };
  }, [getTransactionsForCompany]);

  const resetForm = useCallback(() => {
    setFormData({
      companyName: '',
      insuranceCode: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      notes: ''
    });
  }, []);

  // ========== دوال إضافة/تعديل/حذف شركة تأمين ==========
  const handleAddCompany = useCallback(async () => {
    if (!formData.companyName.trim()) {
      await showError('يرجى إدخال اسم الشركة');
      return;
    }

    try {
      const newCompany = {
        ...formData,
        companyName: formData.companyName.trim(),
        insuranceCode: formData.insuranceCode.trim(),
        contactPerson: formData.contactPerson.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        address: formData.address.trim(),
        notes: formData.notes.trim(),
        createdAt: new Date().toISOString(),
        branchId: activeBranch?.id || 'main'
      };
      await addInsuranceCompany(newCompany);
      await loadInsuranceCompanies();
      setShowAddModal(false);
      resetForm();
      await showSuccess('تم إضافة شركة التأمين بنجاح');
    } catch (error) {
      console.error('Error adding insurance company:', error);
      await showError(error.message || 'خطأ في إضافة الشركة');
    }
  }, [formData, activeBranch, addInsuranceCompany, loadInsuranceCompanies, resetForm, showSuccess, showError]);
  const handleEditCompany = useCallback(async () => {
    if (!formData.companyName.trim()) {
      await showError('يرجى إدخال اسم الشركة');
      return;
    }

    try {
      const updatedCompany = {
        ...selectedCompany,
        ...formData,
        companyName: formData.companyName.trim(),
        insuranceCode: formData.insuranceCode.trim(),
        contactPerson: formData.contactPerson.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        address: formData.address.trim(),
        notes: formData.notes.trim(),
        updatedAt: new Date().toISOString()
      };
      await updateInsuranceCompany(selectedCompany.id, updatedCompany);
      await loadInsuranceCompanies();
      setShowEditModal(false);
      setSelectedCompany(null);
      resetForm();
      await showSuccess('تم تحديث بيانات الشركة بنجاح');
    } catch (error) {
      console.error('Error updating insurance company:', error);
      await showError(error.message || 'خطأ في تحديث الشركة');
    }
  }, [formData, selectedCompany, updateInsuranceCompany, loadInsuranceCompanies, resetForm, showSuccess, showError]);

  const handleDeleteCompany = useCallback(async (id) => {
    const company = insuranceCompanies.find(c => c.id === id);
    if (!company) return;
    const confirmed = await showDeleteConfirm(`هل أنت متأكد من حذف شركة التأمين "${company.companyName}"؟`);
    if (!confirmed) return;
    try {
      await deleteInsuranceCompany(id);
      await loadInsuranceCompanies();
      await showSuccess('تم حذف الشركة بنجاح');
    } catch (error) {
      console.error('Error deleting insurance company:', error);
      await showError(error.message || 'خطأ في حذف الشركة');
    }
  }, [insuranceCompanies, deleteInsuranceCompany, loadInsuranceCompanies, showDeleteConfirm, showSuccess, showError]);

  const openEditModal = useCallback((company) => {
    setSelectedCompany(company);
    setFormData({
      companyName: company.companyName || '',
      insuranceCode: company.insuranceCode || '',
      contactPerson: company.contactPerson || '',
      phone: company.phone || '',
      email: company.email || '',
      address: company.address || '',
      notes: company.notes || ''
    });
    setShowEditModal(true);
  }, []);

  const openTransactionsModal = useCallback((company) => {
    setSelectedCompany(company);
    const transactions = getTransactionsForCompany(company.companyName);
    setSelectedCompanyTransactions(transactions);
    // إعادة تعيين الفلاتر عند فتح النافذة
    setStartDate('');
    setEndDate('');
    setInsuranceSubMethodFilter('all');
    setPatientSearchTerm('');
    setShowTransactionsModal(true);
  }, [getTransactionsForCompany]);

  // تعديل دالة فتح تفاصيل المريض لتستقبل المعاملة الحالية
  const openPatientDetailsModal = useCallback((patientData, company, transaction = null) => {
    const fullPatient = patients.find(p => p.id === patientData.patientId || p.name === patientData.patientName) || {};
    setSelectedPatient({
      ...fullPatient,
      patientId: patientData.patientId,
      patientName: patientData.patientName,
      patientPhone: patientData.patientPhone,
      accountName: company.companyName
    });
    setSelectedTransaction(transaction); // تخزين المعاملة الحالية
    setShowPatientDetailsModal(true);
  }, [patients]);

  // ========== دوال الطباعة ==========
  const formatDate = useCallback((dateString) => {
    if (!dateString) return 'غير محدد';
    const date = new Date(dateString);
    return date.toLocaleDateString('ar-LY');
  }, []);

  const formatDateTime = useCallback((dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    return `${date.toLocaleDateString('ar-LY')} ${date.toLocaleTimeString('ar-LY')}`;
  }, []);

  const getInsuranceSubMethodLabel = useCallback((subMethod) => {
    const found = insuranceSubMethods.find(m => m.value === subMethod);
    return found ? found.label : subMethod;
  }, []);

  const getInsuranceSubMethodIcon = useCallback((subMethod) => {
    const found = insuranceSubMethods.find(m => m.value === subMethod);
    return found ? found.icon : <i className="fas fa-credit-card me-1"></i>;
  }, []);

  // دالة لطباعة فاتورة واحدة (الصف المحدد)
  const printSingleTransaction = useCallback((transaction) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const curr = settings.currency || 'د.ل';

    // تحديد إذا كانت الفاتورة تسديد دين
    const isDebtPayment = transaction.isDebtPayment;
    const title = isDebtPayment ? 'إيصال تسديد دين - تأمين' : 'فاتورة علاج - تأمين';
    const headerColor = isDebtPayment ? '#28a745' : '#4a90e2';

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>${title} - ${transaction.invoiceNumber}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 15px;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.5;
            font-size: 12px;
          }
          .invoice-container {
            max-width: 800px;
            margin: 0 auto;
            border: 1px solid #ddd;
            padding: 15px;
            border-radius: 8px;
            box-shadow: 0 2px 10px rgba(0,0,0,0.1);
          }
          .header { 
            text-align: center; 
            margin-bottom: 20px;
            padding: 15px;
            background: linear-gradient(135deg, ${headerColor} 0%, ${isDebtPayment ? '#1e7e34' : '#357abd'} 100%);
            color: white;
            border-radius: 8px;
          }
          .header h2 { font-size: 22px; margin-bottom: 5px; }
          .header h3 { font-size: 18px; margin-bottom: 5px; }
          .header p { font-size: 14px; margin: 3px 0; }
          .info-section {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 15px;
            margin-bottom: 20px;
          }
          .info-card {
            background: #f8f9fa;
            padding: 12px;
            border-radius: 6px;
            border-right: 4px solid ${headerColor};
          }
          .info-card h4 {
            color: ${headerColor};
            margin-bottom: 8px;
            font-size: 14px;
            border-bottom: 1px solid #dee2e6;
            padding-bottom: 4px;
          }
          .info-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 5px;
            font-size: 12px;
          }
          .info-label { color: #666; font-weight: bold; }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 15px 0;
            font-size: 12px;
          }
          th, td { 
            border: 1px solid #dee2e6; 
            padding: 8px 5px; 
            text-align: right;
          }
          th { 
            background: ${headerColor};
            color: white;
            font-weight: bold;
          }
          .summary-box {
            background: #f8f9fa;
            padding: 12px;
            border-radius: 6px;
            border: 1px solid #dee2e6;
            margin: 15px 0;
          }
          .summary-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 8px;
            font-size: 14px;
          }
          .summary-row.total {
            font-weight: bold;
            font-size: 16px;
            color: ${headerColor};
            border-top: 2px solid #dee2e6;
            padding-top: 8px;
          }
          .footer {
            margin-top: 20px;
            padding-top: 10px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 11px;
          }
          .badge {
            display: inline-block;
            padding: 3px 8px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: bold;
            background: ${headerColor}20;
            color: ${headerColor};
          }
          @media print {
            body { padding: 10px; }
            .header, th { 
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <div class="header">
            <h2>${clinicName}</h2>
            <h3>${title}</h3>
            <p>رقم الفاتورة: ${transaction.invoiceNumber}</p>
            ${isDebtPayment ? `<p>الفاتورة الأصلية: ${transaction.originalInvoiceNumber || '—'}</p>` : ''}
            <p>التاريخ: ${formatDate(transaction.date)}</p>
          </div>
          
          <div class="info-section">
            <div class="info-card">
              <h4>معلومات المريض</h4>
              <div class="info-row">
                <span class="info-label">الاسم:</span>
                <span>${transaction.patientName}</span>
              </div>
              ${transaction.patientPhone ? `
              <div class="info-row">
                <span class="info-label">الهاتف:</span>
                <span>${transaction.patientPhone}</span>
              </div>
              ` : ''}
            </div>
            
            <div class="info-card">
              <h4>معلومات الطبيب</h4>
              <div class="info-row">
                <span class="info-label">الطبيب:</span>
                <span>${transaction.doctorName}</span>
              </div>
            </div>
          </div>
 
          <div class="info-card" style="margin-bottom: 15px;">
            <h4>تفاصيل التأمين</h4>
            <div class="info-row">
              <span class="info-label">شركة التأمين:</span>
              <span>${transaction.insuranceCompany} ✔️</span>
            </div>
            ${transaction.policyNumber ? `
            <div class="info-row">
              <span class="info-label">رقم البوليصة:</span>
              <span>${transaction.policyNumber}</span>
            </div>
            ` : ''}
            ${transaction.coveragePercentage ? `
            <div class="info-row">
              <span class="info-label">نسبة التغطية:</span>
              <span>${transaction.coveragePercentage}%</span>
            </div>
            ` : ''}
            <div class="info-row">
              <span class="info-label">طريقة الدفع:</span>
              <span class="badge">${getInsuranceSubMethodIcon(transaction.insuranceSubMethod)} ${getInsuranceSubMethodLabel(transaction.insuranceSubMethod)}</span>
            </div>
            ${transaction.cardNumber ? `<div class="info-row"><span class="info-label">رقم البطاقة:</span> <span>${transaction.cardNumber}</span></div>` : ''}
            ${transaction.checkNumber ? `<div class="info-row"><span class="info-label">رقم الشيك:</span> <span>${transaction.checkNumber}</span></div>` : ''}
            ${transaction.transferNumber ? `<div class="info-row"><span class="info-label">رقم الحوالة:</span> <span>${transaction.transferNumber}</span></div>` : ''}
          </div>
 
          <h4 style="margin-bottom: 8px;">العلاجات والمواد</h4>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>الاسم</th>
                <th>النوع</th>
                <th>الكمية</th>
                <th>السعر</th>
                <th>الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              ${(transaction.items && transaction.items.length > 0) ? transaction.items.map((item, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td>${item.name}</td>
                  <td>${item.type === 'material' ? 'مادة' : 'خدمة'}</td>
                  <td>${item.quantity}</td>
                  <td>${item.price?.toFixed(2)} ${curr}</td>
                  <td>${(item.price * item.quantity).toFixed(2)} ${curr}</td>
                </tr>
              `).join('') : `
                <tr>
                  <td colspan="6" class="text-center">لا توجد عناصر مفصلة</td>
                </tr>
              `}
            </tbody>
          </table>
 
          <div class="summary-box">
            <div class="summary-row">
              <span>المجموع الفرعي:</span>
              <span>${transaction.total?.toFixed(2)} ${curr}</span>
            </div>
            <div class="summary-row total">
              <span>المبلغ المدفوع:</span>
              <span>${transaction.amount?.toFixed(2)} ${curr}</span>
            </div>
          </div>
 
          ${transaction.notes ? `
          <div style="background: #fff3cd; padding: 10px; border-radius: 4px; margin: 10px 0;">
            <strong>📋 ملاحظات:</strong> ${transaction.notes}
          </div>
          ` : ''}
 
          <div class="footer">
            <p>شكراً لتعاونكم مع ${clinicName}</p>
            <p>للحالات الطارئة: ${clinicPhone || '0916799885'}</p>
            <p style="color: ${headerColor}; font-weight: bold; margin-top: 8px;">
              🦷 العناية بصحتكم هي أولويتنا 🦷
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
  }, [settings, showError, formatDate, getInsuranceSubMethodIcon, getInsuranceSubMethodLabel]);

  // طباعة تقرير لشركة تأمين (حسب الفلترة)
  const printCompanyReport = useCallback((company, transactionsToPrint) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const curr = settings.currency || 'د.ل';
    const transactions = transactionsToPrint.length > 0 ? transactionsToPrint : selectedCompanyTransactions;

    // حساب الإحصائيات بناءً على المعاملات المطبوعة
    const totalClaims = transactions.length;
    const totalAmount = transactions.reduce((sum, t) => sum + (t.amount || 0), 0);
    const averageClaim = totalClaims > 0 ? totalAmount / totalClaims : 0;
    const lastClaimDate = transactions.length > 0 ? transactions[0].date : null;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير شركة تأمين - ${company.companyName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 20px;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.6;
            font-size: 12px;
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
          .header h1 { font-size: 28px; margin-bottom: 10px; }
          .header h2 { font-size: 22px; margin-bottom: 15px; }
          .company-info {
            background: #f8f9fa;
            padding: 20px;
            margin-bottom: 20px;
            border-radius: 10px;
            border-right: 4px solid #4a90e2;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin: 25px 0;
          }
          .summary-item {
            background: white;
            padding: 15px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
            border: 1px solid #ddd;
          }
          .summary-item .label {
            color: #666;
            font-size: 14px;
            margin-bottom: 8px;
            display: block;
          }
          .summary-item .value {
            font-size: 24px;
            font-weight: bold;
            color: #4a90e2;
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
            padding: 10px 8px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-weight: bold;
          }
          tbody tr:nth-child(even) {
            background-color: #f8f9fa;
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
            body { padding: 10px; }
            .header, th { 
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير شركة تأمين</h2>
          <p>${company.companyName} - ${company.insuranceCode || ''}</p>
          <p>الفترة: ${startDate ? formatDate(startDate) : 'البداية'} إلى ${endDate ? formatDate(endDate) : formatDate(new Date())}</p>
          ${patientSearchTerm ? `<p>بحث عن مريض: ${patientSearchTerm}</p>` : ''}
        </div>
        
        <div class="company-info">
          <p><strong>اسم الشركة:</strong> ${company.companyName}</p>
          ${company.insuranceCode ? `<p><strong>رمز التأمين:</strong> ${company.insuranceCode}</p>` : ''}
          ${company.contactPerson ? `<p><strong>الشخص المسؤول:</strong> ${company.contactPerson}</p>` : ''}
          ${company.phone ? `<p><strong>الهاتف:</strong> ${company.phone}</p>` : ''}
          ${company.email ? `<p><strong>البريد الإلكتروني:</strong> ${company.email}</p>` : ''}
          ${company.address ? `<p><strong>العنوان:</strong> ${company.address}</p>` : ''}
          <p><strong>تاريخ التقرير:</strong> ${formatDateTime(new Date())}</p>
        </div>
        
        <div class="summary-grid">
          <div class="summary-item">
            <span class="label">عدد المطالبات</span>
            <span class="value">${totalClaims}</span>
          </div>
          <div class="summary-item">
            <span class="label">إجمالي المبالغ</span>
            <span class="value">${totalAmount.toFixed(2)} ${curr}</span>
          </div>
          <div class="summary-item">
            <span class="label">متوسط المطالبة</span>
            <span class="value">${averageClaim.toFixed(2)} ${curr}</span>
          </div>
          <div class="summary-item">
            <span class="label">آخر مطالبة</span>
            <span class="value">${lastClaimDate ? formatDate(lastClaimDate) : 'لا توجد'}</span>
          </div>
        </div>
        
        <h3 style="margin: 20px 0;">تفاصيل المعاملات (${transactions.length})</h3>
        
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>رقم الفاتورة</th>
              <th>اسم المريض</th>
              <th>الطبيب</th>
              <th>العلاجات</th>
              <th>طريقة الدفع</th>
              <th>رقم البوليصة</th>
              <th>المبلغ</th>
            </tr>
          </thead>
          <tbody>
            ${transactions.map(t => `
              <tr>
                <td>${formatDate(t.date)}</td>
                <td>${t.invoiceNumber}</td>
                <td>${t.patientName}</td>
                <td>${t.doctorName}</td>
                <td>${t.treatmentSummary || '—'}</td>
                <td>${getInsuranceSubMethodIcon(t.insuranceSubMethod)} ${getInsuranceSubMethodLabel(t.insuranceSubMethod)}</td>
                <td>${t.policyNumber || '—'}</td>
                <td>${t.amount.toFixed(2)} ${curr}</td>
              </tr>
            `).join('')}
            ${transactions.length === 0 ? `
              <tr>
                <td colspan="8" class="text-center">لا توجد معاملات</td>
              </tr>
            ` : ''}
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
  }, [settings, showError, selectedCompanyTransactions, startDate, endDate, patientSearchTerm, formatDate, formatDateTime, getInsuranceSubMethodIcon, getInsuranceSubMethodLabel]);

  // طباعة كشف مريض (للتأمين)
  const printPatientStatement = useCallback((patient, companyName) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = settings.clinicPhone || settings.phone || '';
    const curr = settings.currency || 'د.ل';
    const patientTransactions = getPatientTransactions(patient.patientId, companyName);
    const totalPaid = patientTransactions.reduce((sum, t) => sum + t.amount, 0);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>كشف مريض - ${patient.patientName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 20px;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.6;
            font-size: 12px;
          }
          .header { 
            text-align: center; 
            margin-bottom: 30px;
            padding: 25px 20px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 15px;
          }
          .patient-info {
            background: #f8f9fa;
            padding: 20px;
            margin-bottom: 20px;
            border-radius: 10px;
            border-right: 4px solid #4a90e2;
          }
          .summary-box {
            background: linear-gradient(135deg, #e3f2fd 0%, #bbdefb 100%);
            padding: 20px;
            margin: 25px 0;
            border-radius: 12px;
            border: 2px solid #2196f3;
            text-align: center;
          }
          .summary-box .value {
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
            padding: 10px 8px; 
            text-align: right;
          }
          th { 
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            font-weight: bold;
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
            body { padding: 10px; }
            .header, th { 
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>كشف حساب مريض - التأمين</h2>
          <p>شركة التأمين: ${companyName}</p>
        </div>
        
        <div class="patient-info">
          <p><strong>اسم المريض:</strong> ${patient.patientName}</p>
          <p><strong>رقم الهاتف:</strong> ${patient.patientPhone || 'غير مسجل'}</p>
          ${patient.age ? `<p><strong>العمر:</strong> ${patient.age}</p>` : ''}
          ${patient.gender ? `<p><strong>الجنس:</strong> ${patient.gender}</p>` : ''}
        </div>
        
        <div class="summary-box">
          <h3 style="color: #2196f3;">إجمالي المبالغ المدفوعة عبر التأمين</h3>
          <div class="value">${totalPaid.toFixed(2)} ${curr}</div>
        </div>
        
        <h3 style="margin: 20px 0;">سجل المطالبات (${patientTransactions.length})</h3>
        
        <table>
          <thead>
            <tr>
              <th>التاريخ</th>
              <th>رقم الفاتورة</th>
              <th>العلاج</th>
              <th>الطبيب</th>
              <th>طريقة الدفع</th>
              <th>رقم البوليصة</th>
              <th>المبلغ</th>
            </tr>
          </thead>
          <tbody>
            ${patientTransactions.map(t => `
              <tr>
                <td>${formatDate(t.date)}</td>
                <td>${t.invoiceNumber}</td>
                <td>${t.description}</td>
                <td>${t.doctorName}</td>
                <td>${getInsuranceSubMethodIcon(t.insuranceSubMethod)} ${getInsuranceSubMethodLabel(t.insuranceSubMethod)}</td>
                <td>${t.policyNumber || '—'}</td>
                <td>${t.amount.toFixed(2)} ${curr}</td>
              </tr>
            `).join('')}
            ${patientTransactions.length === 0 ? `
              <tr>
                <td colspan="7" class="text-center">لا توجد معاملات تأمينية لهذا المريض</td>
              </tr>
            ` : ''}
          </tbody>
        </table>
        
        <div class="footer">
          <p>تم إنشاء هذا الكشف بواسطة نظام إدارة عيادة الأسنان</p>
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
  }, [settings, showError, getPatientTransactions, formatDate, getInsuranceSubMethodIcon, getInsuranceSubMethodLabel]);

  const currency = settings.currency || 'د.ل';

  // حساب الإحصائيات للمعاملات المفلترة (داخل نافذة المعاملات)
  const filteredStats = {
    totalClaims: filteredTransactions.length,
    totalAmount: filteredTransactions.reduce((sum, t) => sum + (t.amount || 0), 0),
    averageClaim: filteredTransactions.length > 0
      ? filteredTransactions.reduce((sum, t) => sum + (t.amount || 0), 0) / filteredTransactions.length
      : 0,
    lastClaimDate: filteredTransactions.length > 0 ? filteredTransactions[0].date : null
  };

  // ========== العرض الرئيسي ==========
  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>
            <i className="fas fa-building me-2"></i>
            إدارة شركات التأمين
          </h1>
          <p>إدارة شركات التأمين ومتابعة مطالبات المرضى وتفاصيل الدفع</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
          <i className="fas fa-plus me-2"></i>
          إضافة شركة تأمين
        </button>
      </div>

      {/* بطاقات الإحصائيات الإجمالية */}
      <div className="row mb-4">
        <div className="col-md-3 mb-3">
          <div className="card border-start border-3 border-primary h-100">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">إجمالي الشركات</h6>
                  <h3 className="mb-0">{insuranceCompanies.length}</h3>
                </div>
                <div className="bg-primary bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                  {statIcons.totalCompanies}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-3 mb-3">
          <div className="card border-start border-3 border-info h-100">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">إجمالي المطالبات</h6>
                  <h3 className="mb-0">{invoices.length}</h3>
                </div>
                <div className="bg-info bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                  {statIcons.totalClaims}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-3 mb-3">
          <div className="card border-start border-3 border-success h-100">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">إجمالي المبالغ المدفوعة</h6>
                  <h3 className="mb-0">{invoices.reduce((sum, inv) => sum + (inv.paidAmount || 0), 0).toFixed(2)}</h3>
                  <small className="text-success">{currency}</small>
                </div>
                <div className="bg-success bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                  {statIcons.totalAmount}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-3 mb-3">
          <div className="card border-start border-3 border-warning h-100">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">متوسط المطالبة</h6>
                  <h3 className="mb-0">
                    {invoices.length > 0
                      ? (invoices.reduce((sum, inv) => sum + (inv.paidAmount || 0), 0) / invoices.length).toFixed(2)
                      : '0.00'}
                  </h3>
                  <small className="text-warning">{currency}</small>
                </div>
                <div className="bg-warning bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                  {statIcons.averageClaim}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* شريط البحث والتصفية لشركات التأمين */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="row">
            <div className="col-md-8 mb-3 mb-md-0">
              <input
                type="text"
                className="form-control"
                placeholder="🔍 ابحث باسم الشركة، رمز التأمين، الشخص المسؤول، أو رقم الهاتف..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="col-md-4 d-flex">
              <button
                className="btn btn-outline-secondary w-100"
                onClick={() => setSearchTerm('')}
              >
                <i className="fas fa-times me-2"></i>
                مسح البحث
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* جدول شركات التأمين */}
      <div className="card">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-building me-2"></i>
            قائمة شركات التأمين ({filteredCompanies.length})
          </h5>
        </div>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover mb-0 mobile-card-table">
              <thead>
                <tr>
                  <th width="60">#</th>
                  <th>اسم الشركة</th>
                  <th>رمز التأمين</th>
                  <th>الشخص المسؤول</th>
                  <th>الهاتف</th>
                  <th>عدد المطالبات</th>
                  <th>إجمالي المبالغ</th>
                  <th>آخر مطالبة</th>
                  <th className="text-center" width="180">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredCompanies.map((company, index) => {
                  const stats = getCompanyStats(company.companyName);
                  return (
                    <tr key={company.id}>
                      <td data-label="#">{index + 1}</td>
                      <td data-label="الشركة">
                        <strong>{company.companyName}</strong>
                      </td>
                      <td data-label="رمز التأمين">{company.insuranceCode || '—'}</td>
                      <td data-label="المسؤول">{company.contactPerson || '—'}</td>
                      <td data-label="الهاتف">{company.phone || '—'}</td>
                      <td data-label="عدد المطالبات">
                        <span className="badge bg-info">{stats.totalClaims}</span>
                      </td>
                      <td data-label="إجمالي المبالغ">
                        <span className="fw-bold text-success">
                          {stats.totalAmount.toFixed(2)} {currency}
                        </span>
                      </td>
                      <td data-label="آخر مطالبة">
                        {stats.lastClaimDate ? formatDate(stats.lastClaimDate) : '—'}
                      </td>
                      <td data-label="الإجراءات">
                        <div className="btn-group btn-group-sm">
                          <button
                            className="btn btn-outline-primary"
                            onClick={() => openTransactionsModal(company)}
                            title="عرض المعاملات"
                          >
                            <i className="fas fa-clipboard-list me-1"></i>
                          </button>
                          <button
                            className="btn btn-outline-warning"
                            onClick={() => openEditModal(company)}
                            title="تعديل"
                          >
                            <i className="fas fa-edit me-1"></i>
                          </button>
                          <button
                            className="btn btn-outline-danger"
                            onClick={() => handleDeleteCompany(company.id)}
                            title="حذف"
                          >
                            <i className="fas fa-trash me-1"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredCompanies.length === 0 && (
                  <tr>
                    <td colSpan="9" className="text-center py-5">
                      <div className="empty-state">
                        <div style={{ fontSize: '3rem', marginBottom: '1rem' }}><i className="fas fa-building text-muted"></i></div>
                        <h5 className="text-muted">لا توجد شركات تأمين</h5>
                        <p className="text-muted mb-3">
                          {searchTerm
                            ? 'لم يتم العثور على شركات تطابق بحثك'
                            : 'لم تقم بإضافة أي شركات تأمين بعد'
                          }
                        </p>
                        {!searchTerm && (
                          <button
                            className="btn btn-primary"
                            onClick={() => setShowAddModal(true)}
                          >
                            <i className="fas fa-plus me-2"></i>
                            إضافة أول شركة
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ========== جميع النوافذ المنبثقة ========== */}

      {/* Modal إضافة شركة تأمين */}
      {showAddModal && (
        <div className="modal-overlay show">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header bg-primary text-white">
              <h5 className="modal-title">
                <i className="fas fa-building me-2"></i>
                إضافة شركة تأمين جديدة
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowAddModal(false);
                  resetForm();
                }}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label fw-bold">
                    اسم الشركة <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.companyName}
                    onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                    placeholder="أدخل اسم شركة التأمين"
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">رمز التأمين</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.insuranceCode}
                    onChange={(e) => setFormData({ ...formData, insuranceCode: e.target.value })}
                    placeholder="كود الشركة (اختياري)"
                  />
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">الشخص المسؤول</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.contactPerson}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                    placeholder="اسم مدير الحسابات"
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">رقم الهاتف</label>
                  <input
                    type="tel"
                    className="form-control"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="رقم هاتف الشركة"
                  />
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">البريد الإلكتروني</label>
                  <input
                    type="email"
                    className="form-control"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="البريد الإلكتروني"
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label fw-bold">العنوان</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="عنوان الشركة"
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label fw-bold">ملاحظات</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="ملاحظات إضافية (اختياري)"
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowAddModal(false);
                  resetForm();
                }}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddCompany}
              >
                <span className="me-2">💾</span>
                حفظ الشركة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal تعديل شركة تأمين */}
      {showEditModal && selectedCompany && (
        <div className="modal-overlay show">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header bg-warning text-white">
              <h5 className="modal-title">
                <span className="me-2">✏️</span>
                تعديل شركة تأمين
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowEditModal(false);
                  setSelectedCompany(null);
                  resetForm();
                }}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label fw-bold">
                    اسم الشركة <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.companyName}
                    onChange={(e) => setFormData({ ...formData, companyName: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">رمز التأمين</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.insuranceCode}
                    onChange={(e) => setFormData({ ...formData, insuranceCode: e.target.value })}
                  />
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">الشخص المسؤول</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.contactPerson}
                    onChange={(e) => setFormData({ ...formData, contactPerson: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">رقم الهاتف</label>
                  <input
                    type="tel"
                    className="form-control"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  />
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">البريد الإلكتروني</label>
                  <input
                    type="email"
                    className="form-control"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label fw-bold">العنوان</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <div className="col-md-12 mb-3">
                  <label className="form-label fw-bold">ملاحظات</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowEditModal(false);
                  setSelectedCompany(null);
                  resetForm();
                }}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleEditCompany}
              >
                <i className="fas fa-save me-2"></i>
                حفظ التعديلات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal عرض معاملات شركة تأمين */}
      {showTransactionsModal && selectedCompany && (
        <div className="modal-overlay show">
          <div className="modal-content" style={{ maxWidth: '1400px', maxHeight: '90vh' }}>
            <div className="modal-header bg-info text-white">
              <h5 className="modal-title">
                <i className="fas fa-clipboard-list me-2"></i>
                معاملات شركة {selectedCompany.companyName}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowTransactionsModal(false);
                  setSelectedCompany(null);
                  setSelectedCompanyTransactions([]);
                  setStartDate('');
                  setEndDate('');
                  setInsuranceSubMethodFilter('all');
                  setPatientSearchTerm('');
                }}
              ></button>
            </div>
            <div className="modal-body" style={{ overflowY: 'auto', maxHeight: 'calc(90vh - 120px)' }}>
              {/* إحصائيات سريعة بناءً على الفلترة */}
              <div className="row mb-4">
                <div className="col-md-3">
                  <div className="card text-center">
                    <div className="card-body">
                      <h6 className="text-muted">عدد المطالبات</h6>
                      <h3 className="text-primary">{filteredStats.totalClaims}</h3>
                    </div>
                  </div>
                </div>
                <div className="col-md-3">
                  <div className="card text-center">
                    <div className="card-body">
                      <h6 className="text-muted">إجمالي المبالغ</h6>
                      <h3 className="text-success">{filteredStats.totalAmount.toFixed(2)} {currency}</h3>
                    </div>
                  </div>
                </div>
                <div className="col-md-3">
                  <div className="card text-center">
                    <div className="card-body">
                      <h6 className="text-muted">متوسط المطالبة</h6>
                      <h3 className="text-warning">{filteredStats.averageClaim.toFixed(2)} {currency}</h3>
                    </div>
                  </div>
                </div>
                <div className="col-md-3">
                  <div className="card text-center">
                    <div className="card-body">
                      <h6 className="text-muted">آخر مطالبة</h6>
                      <h6>{filteredStats.lastClaimDate ? formatDate(filteredStats.lastClaimDate) : '—'}</h6>
                    </div>
                  </div>
                </div>
              </div>

              {/* فلاتر البحث للمعاملات */}
              <div className="row mb-3 align-items-end">
                <div className="col-md-2">
                  <label className="form-label">من تاريخ</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label">إلى تاريخ</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
                <div className="col-md-2">
                  <label className="form-label">طريقة الدفع</label>
                  <select
                    className="form-select form-select-sm"
                    value={insuranceSubMethodFilter}
                    onChange={(e) => setInsuranceSubMethodFilter(e.target.value)}
                  >
                    {insuranceSubMethods.map(m => (
                      <option key={m.value} value={m.value}>{m.icon} {m.label}</option>
                    ))}
                  </select>
                </div>
                <div className="col-md-3">
                  <label className="form-label">بحث عن مريض</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="اسم المريض أو رقم الهاتف..."
                    value={patientSearchTerm}
                    onChange={(e) => setPatientSearchTerm(e.target.value)}
                  />
                </div>
                <div className="col-md-3 d-flex align-items-end">
                  <button
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                      setInsuranceSubMethodFilter('all');
                      setPatientSearchTerm('');
                    }}
                    title="مسح جميع الفلاتر"
                  >
                    <i className="fas fa-times me-1"></i>
                    مسح الفلاتر
                  </button>
                </div>
              </div>

              {/* زر طباعة التقرير (يطبع حسب الفلترة) */}
              <div className="mb-3">
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => printCompanyReport(selectedCompany, filteredTransactions)}
                >
                  <i className="fas fa-print me-1"></i>
                  طباعة تقرير الشركة (مع الفلاتر)
                </button>
              </div>

              {/* جدول المعاملات */}
              <div className="table-responsive">
                <table className="table table-hover table-sm">
                  <thead>
                    <tr>
                      <th>التاريخ</th>
                      <th>رقم الفاتورة</th>
                      <th>اسم المريض</th>
                      <th>الطبيب</th>
                      <th>العلاجات</th>
                      <th>طريقة الدفع</th>
                      <th>رقم البوليصة</th>
                      <th>نسبة التغطية</th>
                      <th>المبلغ</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.map(t => (
                      <tr key={t.id}>
                        <td>{formatDate(t.date)}</td>
                        <td>{t.invoiceNumber}</td>
                        <td>
                          <strong>{t.patientName}</strong>
                          {t.patientPhone && (
                            <small className="d-block text-muted">{t.patientPhone}</small>
                          )}
                        </td>
                        <td>{t.doctorName}</td>
                        <td>
                          <small>{t.treatmentSummary}</small>
                        </td>
                        <td>
                          <span className={`badge ${t.insuranceSubMethod === 'cash' ? 'bg-success' :
                            t.insuranceSubMethod === 'transfer' ? 'bg-info' :
                              t.insuranceSubMethod === 'check' ? 'bg-warning' :
                                t.insuranceSubMethod === 'card' ? 'bg-purple' : 'bg-secondary'
                            }`}>
                            {getInsuranceSubMethodIcon(t.insuranceSubMethod)} {getInsuranceSubMethodLabel(t.insuranceSubMethod)}
                          </span>
                          {t.cardNumber && <div className="small">بطاقة: {t.cardNumber}</div>}
                          {t.checkNumber && <div className="small">شيك: {t.checkNumber}</div>}
                          {t.transferNumber && <div className="small">حوالة: {t.transferNumber}</div>}
                        </td>
                        <td>{t.policyNumber || '—'}</td>
                        <td>{t.coveragePercentage ? `${t.coveragePercentage}%` : '—'}</td>
                        <td className="fw-bold text-success">{t.amount.toFixed(2)} {currency}</td>
                        <td>
                          <div className="btn-group btn-group-sm">
                            <button
                              className="btn btn-outline-info"
                              onClick={() => openPatientDetailsModal({
                                patientId: t.patientId,
                                patientName: t.patientName,
                                patientPhone: t.patientPhone
                              }, selectedCompany, t)} // تمرير المعاملة الحالية
                              title="تفاصيل المريض"
                            >
                              <span className="me-1">👤</span>
                            </button>
                            {/* زر الطباعة لكل صف - يطبع الصف فقط */}
                            <button
                              className="btn btn-outline-primary"
                              onClick={() => printSingleTransaction(t)}
                              title="طباعة الفاتورة"
                            >
                              <span className="me-1">🖨️</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredTransactions.length === 0 && (
                      <tr>
                        <td colSpan="10" className="text-center py-4">
                          <div className="empty-state">
                            <span style={{ fontSize: '2rem' }}>📭</span>
                            <p className="text-muted mt-2">لا توجد معاملات تطابق الفلترة</p>
                          </div>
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
                onClick={() => {
                  setShowTransactionsModal(false);
                  setSelectedCompany(null);
                  setSelectedCompanyTransactions([]);
                }}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal تفاصيل المريض */}
      {showPatientDetailsModal && selectedPatient && (
        <div className="modal-overlay show">
          <div className="modal-content" style={{ maxWidth: '800px' }}>
            <div className="modal-header bg-purple text-white">
              <h5 className="modal-title">
                <i className="fas fa-user me-2"></i>
                تفاصيل المريض - {selectedPatient.patientName}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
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
                      <p><strong>الاسم:</strong> {selectedPatient.patientName}</p>
                      {selectedPatient.phone && <p><strong>الهاتف:</strong> {selectedPatient.phone}</p>}
                      {selectedPatient.mobile && <p><strong>الجوال:</strong> {selectedPatient.mobile}</p>}
                      {selectedPatient.age && <p><strong>العمر:</strong> {selectedPatient.age}</p>}
                      {selectedPatient.gender && <p><strong>الجنس:</strong> {selectedPatient.gender}</p>}
                      {selectedPatient.nationalId && <p><strong>رقم الهوية:</strong> {selectedPatient.nationalId}</p>}
                    </div>
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="card">
                    <div className="card-header">
                      <h6 className="mb-0">معلومات التأمين</h6>
                    </div>
                    <div className="card-body">
                      <p><strong>شركة التأمين:</strong> {selectedPatient.accountName}</p>
                      <p><strong>إجمالي المدفوعات عبر التأمين:</strong>
                        <span className="fw-bold text-success ms-2">
                          {getPatientTransactions(selectedPatient.patientId, selectedPatient.accountName)
                            .reduce((sum, t) => sum + t.amount, 0).toFixed(2)} {currency}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header d-flex justify-content-between align-items-center">
                  <h6 className="mb-0">سجل المطالبات التأمينية</h6>
                  <div className="d-flex gap-2">
                    {/* زر طباعة كشف المريض (جميع المعاملات) */}
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => printPatientStatement(selectedPatient, selectedPatient.accountName)}
                      title="طباعة كشف المريض الكامل"
                    >
                      <i className="fas fa-print me-1"></i>
                      كشف
                    </button>
                    {/* زر طباعة الفاتورة الحالية فقط (إذا وجدت) */}
                    {selectedTransaction && (
                      <button
                        className="btn btn-success btn-sm"
                        onClick={() => printSingleTransaction(selectedTransaction)}
                        title="طباعة هذه الفاتورة فقط"
                      >
                        <i className="fas fa-print me-1"></i>
                        فاتورة
                      </button>
                    )}
                  </div>
                </div>
                <div className="card-body">
                  <div className="table-responsive">
                    <table className="table table-sm">
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>رقم الفاتورة</th>
                          <th>العلاج</th>
                          <th>الطبيب</th>
                          <th>طريقة الدفع</th>
                          <th>رقم البوليصة</th>
                          <th>المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {getPatientTransactions(selectedPatient.patientId, selectedPatient.accountName).map(t => (
                          <tr key={t.id}>
                            <td>{formatDate(t.date)}</td>
                            <td>{t.invoiceNumber}</td>
                            <td>{t.description}</td>
                            <td>{t.doctorName}</td>
                            <td>
                              <span className={`badge ${t.insuranceSubMethod === 'cash' ? 'bg-success' :
                                t.insuranceSubMethod === 'transfer' ? 'bg-info' :
                                  t.insuranceSubMethod === 'check' ? 'bg-warning' :
                                    t.insuranceSubMethod === 'card' ? 'bg-purple' : 'bg-secondary'
                                }`}>
                                {getInsuranceSubMethodIcon(t.insuranceSubMethod)} {getInsuranceSubMethodLabel(t.insuranceSubMethod)}
                              </span>
                            </td>
                            <td>{t.policyNumber || '—'}</td>
                            <td className="fw-bold text-success">{t.amount.toFixed(2)} {currency}</td>
                          </tr>
                        ))}
                        {getPatientTransactions(selectedPatient.patientId, selectedPatient.accountName).length === 0 && (
                          <tr>
                            <td colSpan="7" className="text-center py-3">
                              لا توجد معاملات تأمينية لهذا المريض
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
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

export default InsuranceCompanies;