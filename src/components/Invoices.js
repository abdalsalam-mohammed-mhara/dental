// components/Invoices.js - النسخة المعدلة مع فصل المدفوع للخدمات والمواد
import React, { useState, useEffect, useCallback } from 'react';
import { getInvoices, deleteInvoice, getSettings, getProducts, addInvoice, updateInvoice } from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { getInvoiceRevenue, getInvoiceRemainingAmount, getInvoiceProfit } from '../utils/invoiceTotals';
import { useModal } from '../contexts/ModalContext';
import CustomModal from './modals/CustomModal';

// مساعدة لمعالجة التواريخ من Firestore
const parseDate = (dateVal) => {
  if (!dateVal) return null;
  if (dateVal.toDate) return dateVal.toDate();
  if (dateVal.seconds) return new Date(dateVal.seconds * 1000);
  const parsed = new Date(dateVal);
  return isNaN(parsed.getTime()) ? null : parsed;
};

const Invoices = ({ user }) => {
  const { activeBranch } = useBranch();
  const { showAlert, showConfirm, showSuccess, showError, showDeleteConfirm } = useModal();
  const [invoices, setInvoices] = useState([]);
  const [filteredInvoices, setFilteredInvoices] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [settings, setSettings] = useState({});
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [products, setProducts] = useState([]);

  const [treatmentFilter, setTreatmentFilter] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('all');
  const [treatmentsList, setTreatmentsList] = useState([]);

  // ================= دوال مساعدة للمدفوعات اللاحقة =================
  const getLinkedPayments = useCallback((invoiceId) => {
    if (!invoiceId) return [];
    return invoices.filter(inv => inv.isDebtPayment && inv.originalInvoiceId === invoiceId);
  }, [invoices]);

  const getLinkedPaymentsSum = useCallback((invoiceId) => {
    return getLinkedPayments(invoiceId).reduce((sum, inv) => sum + (inv.paidAmount || 0), 0);
  }, [getLinkedPayments]);

  const getLatestLinkedPayment = useCallback((invoiceId) => {
    const payments = getLinkedPayments(invoiceId);
    if (payments.length === 0) return null;
    return payments.sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  }, [getLinkedPayments]);

  const getLatestPaymentAmount = useCallback((invoiceId) => {
    const latest = getLatestLinkedPayment(invoiceId);
    return latest ? latest.paidAmount || 0 : 0;
  }, [getLatestLinkedPayment]);

  const getEffectiveRemaining = useCallback((invoice) => {
    if (invoice.isDebtPayment) return 0;
    const originalPaid = invoice.originalPaidAmount || 0;
    const totalPaid = originalPaid + getLinkedPaymentsSum(invoice.id);
    return Math.max(0, (invoice.total || 0) - totalPaid);
  }, [getLinkedPaymentsSum]);

  const getTotalPaidToDate = useCallback((invoice) => {
    if (invoice.isDebtPayment) return invoice.paidAmount || 0;
    return (invoice.originalPaidAmount || 0) + getLinkedPaymentsSum(invoice.id);
  }, [getLinkedPaymentsSum]);
  // ===============================================================

  const getPaymentMethodText = useCallback((method) => {
    switch (method) {
      case 'cash': return 'نقدي';
      case 'card': return 'بطاقة';
      case 'transfer': return 'حوالة';
      case 'check': return 'شيك';
      case 'insurance': return 'تأمين صحي';
      default: return 'نقدي';
    }
  }, []);

  const getPaymentSubMethodText = useCallback((subMethod) => {
    if (subMethod === 'transfer') return 'حوالة';
    if (subMethod === 'check') return 'شيك';
    if (subMethod === 'card') return 'بطاقة';
    if (subMethod === 'cash') return 'نقدي';
    return subMethod;
  }, []);

  const formatDate = useCallback((dateString) => {
    if (!dateString) return 'غير محدد';
    const date = new Date(dateString);
    const day = date.getDate();
    const month = date.getMonth() + 1;
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }, []);

  const formatTime = useCallback((dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  }, []);

  const getTreatmentTypeText = useCallback((type) => {
    const treatmentTypes = {
      'diagnosis': 'فحص وتشخيص',
      'cleaning': 'تنظيف الأسنان',
      'filling': 'حشوات',
      'rootCanal': 'علاج عصب',
      'crowns': 'تركيبات',
      'orthodontics': 'تقويم',
      'extraction': 'خلع',
      'whitening': 'تبييض',
      'surgery': 'جراحة',
      'implant': 'زراعة',
      'xray': 'أشعة',
      'prevention': 'وقاية',
      'general': 'علاج عام',
      'dental': 'علاج أسنان',
      'debtPayment': 'تسديد دين'
    };
    return treatmentTypes[type] || type;
  }, []);

  const loadInvoices = useCallback(async () => {
    try {
      const invoicesData = await getInvoices(activeBranch?.id);
      // استبعاد الفواتير المعلقة (isPendingExport) والفواتير التي ليست مكتملة (scheduled)
      // وأيضاً الفواتير التي إجماليها صفر (مثل المواعيد)
      const nonRentalInvoices = invoicesData.filter(invoice =>
        invoice.invoiceType !== 'rental' &&
        !invoice.isPendingExport &&
        invoice.status === 'completed' && // نعرض فقط الفواتير المكتملة
        invoice.total > 0 // نعرض فقط الفواتير ذات القيمة (نستبعد المواعيد)
      );
      const safeInvoices = nonRentalInvoices.map(invoice => {
        const originalPaidAmount = invoice.paidAmount || 0;
        return {
          id: invoice.id || 0,
          invoiceNumber: invoice.invoiceNumber || invoice.id || '0',
          date: parseDate(invoice.date) || new Date(),
          customerName: invoice.customerName || invoice.patientName || 'مريض',
          patientName: invoice.patientName || invoice.customerName || 'مريض',
          patientPhone: invoice.patientPhone || '',
          doctorName: invoice.doctorName || invoice.workerName || user?.displayName || 'طبيب',
          sellerName: invoice.sellerName || invoice.workerName || 'طبيب',
          treatmentType: invoice.treatmentType || 'general',
          paymentMethod: invoice.paymentMethod || 'cash',
          accountNumber: invoice.accountNumber || '',
          items: invoice.items || [],
          subtotal: invoice.subtotal || 0,
          discount: invoice.discount || 0,
          tax: invoice.tax || 0,
          giftDiscount: invoice.giftDiscount || 0,
          paidAmount: invoice.paidAmount || 0,
          originalPaidAmount,
          paidServices: invoice.paidServices || 0,          // 👈 حقل جديد
          paidMaterials: invoice.paidMaterials || 0,        // 👈 حقل جديد
          remainingAmount: invoice.remainingAmount || 0,
          total: invoice.total || 0,
          insuranceCoverage: invoice.insuranceCoverage || 0,
          nextAppointment: invoice.nextAppointment || '',
          medicalInstructions: invoice.medicalInstructions || '',
          invoiceType: invoice.invoiceType || 'dental',
          status: invoice.status || 'completed',
          appointmentDate: invoice.appointmentDate || '',
          appointmentTime: invoice.appointmentTime || '',
          totalReturnedAmount: invoice.totalReturnedAmount || 0,
          netTotal: invoice.netTotal || null,
          netRemainingAmount: invoice.netRemainingAmount || null,
          returnHistory: invoice.returnHistory || [],
          isDebtPayment: invoice.isDebtPayment || false,
          patientAge: invoice.patientAge || '',
          patientMedicalHistory: invoice.patientMedicalHistory || '',
          patientAllergies: invoice.patientAllergies || '',
          originalInvoiceId: invoice.originalInvoiceId || null,
          debtPaymentHistory: invoice.debtPaymentHistory || [],
          paymentDetails: invoice.paymentDetails || {}
        };
      });
      const sortedInvoices = safeInvoices.sort((a, b) => new Date(b.date) - new Date(a.date));
      setInvoices(sortedInvoices);
    } catch (error) {
      console.error('Error loading invoices:', error);
      await showError('خطأ في تحميل الفواتير');
    }
  }, [activeBranch, user, showError]);

  const loadSettings = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      setSettings(settingsData || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    try {
      const productsData = await getProducts(activeBranch?.id);
      setProducts(productsData);
    } catch (error) {
      console.error('Error loading products:', error);
    }
  }, [activeBranch]);

  const loadTreatments = useCallback(async () => {
    try {
      const treatmentsData = await getProducts(activeBranch?.id);
      const dentalTreatments = treatmentsData.filter(item =>
        item.type === 'service' || item.type === 'material'
      );
      setTreatmentsList(dentalTreatments);
    } catch (error) {
      console.error('Error loading treatments:', error);
    }
  }, [activeBranch]);

  const filterInvoices = useCallback(() => {
    let filtered = invoices;
    if (searchTerm) {
      filtered = filtered.filter(invoice =>
        (invoice.patientName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (invoice.invoiceNumber?.toString() || invoice.id?.toString() || '').includes(searchTerm) ||
        (invoice.patientPhone || '').includes(searchTerm)
      );
    }
    if (startDate) {
      filtered = filtered.filter(invoice => new Date(invoice.date) >= new Date(startDate));
    }
    if (endDate) {
      filtered = filtered.filter(invoice => new Date(invoice.date) <= new Date(endDate + 'T23:59:59'));
    }
    if (treatmentFilter) {
      filtered = filtered.filter(invoice =>
        invoice.items.some(item =>
          (item.name && item.name.toLowerCase().includes(treatmentFilter.toLowerCase())) ||
          (item.category && item.category.toLowerCase().includes(treatmentFilter.toLowerCase()))
        ) ||
        invoice.treatmentType?.toLowerCase().includes(treatmentFilter.toLowerCase())
      );
    }
    if (doctorFilter !== 'all') {
      filtered = filtered.filter(invoice => invoice.doctorName === doctorFilter);
    }
    setFilteredInvoices(filtered);
  }, [invoices, searchTerm, startDate, endDate, treatmentFilter, doctorFilter]);

  // =================== useEffect hooks بعد تعريف الدوال ===================
  useEffect(() => {
    const loadData = async () => {
      await Promise.all([loadInvoices(), loadSettings(), loadProducts(), loadTreatments()]);
    };
    loadData();
  }, [loadInvoices, loadSettings, loadProducts, loadTreatments]);

  useEffect(() => {
    const handleInvoicesUpdate = () => {
      console.log('📢 Received invoicesUpdated event, reloading invoices...');
      loadInvoices();
    };
    window.addEventListener('invoicesUpdated', handleInvoicesUpdate);
    return () => {
      window.removeEventListener('invoicesUpdated', handleInvoicesUpdate);
    };
  }, [loadInvoices]);

  useEffect(() => {
    filterInvoices();
  }, [filterInvoices]);

  const handleRefreshInvoices = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await loadInvoices();
      await showSuccess('✅ تم تحديث الفواتير بنجاح!');
    } catch (error) {
      console.error('Error refreshing invoices:', error);
      await showError('خطأ في تحديث الفواتير. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsRefreshing(false);
    }
  }, [loadInvoices, showSuccess, showError]);

  const handleDeleteInvoice = useCallback(async (id) => {
    const confirmed = await showDeleteConfirm('هل أنت متأكد من حذف هذه الفاتورة؟');
    if (confirmed) {
      try {
        await deleteInvoice(id);
        const updatedInvoices = invoices.filter(invoice => invoice.id !== id);
        setInvoices(updatedInvoices);
        await showSuccess('تم حذف الفاتورة بنجاح!');
      } catch (error) {
        console.error('Error deleting invoice:', error);
        await showError('خطأ في حذف الفاتورة');
      }
    }
  }, [invoices, showDeleteConfirm, showSuccess, showError]);

  const getMaterialCost = useCallback((materialId) => {
    if (!materialId) return 0;
    const product = products.find(p => p.id === materialId);
    return product ? (product.cost || product.purchasePrice || 0) : 0;
  }, [products]);

  // ========== دالة طباعة الفاتورة (معدلة لإظهار تفاصيل الدفع كاملة) ==========
  const printDentalInvoice = useCallback(async (invoice) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      await showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.');
      return;
    }

    const currency = settings.currency || 'د.ل';
    const clinicName = invoice.storeName || settings.clinicName || settings.storeName || 'عيادة الأسنان';
    const clinicPhone = invoice.phone || settings.clinicPhone || settings.phone || '';
    const doctorName = invoice.doctorName || 'طبيب';

    const safeInvoice = {
      id: invoice.id || 0,
      invoiceNumber: invoice.invoiceNumber || invoice.id || '0',
      sellerPhone: settings.clinicPhone || settings.phone || '',
      date: parseDate(invoice.date) || new Date(),
      customerName: invoice.customerName || invoice.patientName || 'مريض',
      patientName: invoice.patientName || invoice.customerName || 'مريض',
      patientPhone: invoice.patientPhone || '',
      doctorName: invoice.doctorName || user?.displayName || 'طبيب',
      sellerName: invoice.sellerName || invoice.workerName || 'طبيب',
      treatmentType: invoice.treatmentType || 'general',
      paymentMethod: invoice.paymentMethod || 'cash',
      items: invoice.items || [],
      subtotal: invoice.subtotal || 0,
      discount: invoice.discount || 0,
      giftDiscount: invoice.giftDiscount || 0,
      paidAmount: invoice.paidAmount || 0,
      remainingAmount: invoice.remainingAmount || 0,
      total: invoice.total || 0,
      insuranceCoverage: invoice.insuranceCoverage || 0,
      nextAppointment: invoice.nextAppointment || '',
      medicalInstructions: invoice.medicalInstructions || '',
      paymentDetails: invoice.paymentDetails || {},
      paidServices: invoice.paidServices || 0,
      paidMaterials: invoice.paidMaterials || 0
    };

    const paymentDetailsText = () => {
      if (!safeInvoice.paymentDetails || Object.keys(safeInvoice.paymentDetails).length === 0) return '';
      const pd = safeInvoice.paymentDetails;
      let text = '';
      if (pd.bankName) text += `المصرف: ${pd.bankName}<br>`;
      if (pd.cardNumber) text += `رقم البطاقة: ${pd.cardNumber}<br>`;
      if (pd.cardType) text += `نوع البطاقة: ${pd.cardType}<br>`;
      if (pd.checkNumber) text += `رقم الشيك: ${pd.checkNumber}<br>`;
      if (pd.transferNumber) text += `رقم الحوالة: ${pd.transferNumber}<br>`;
      if (pd.insuranceCompany) text += `شركة التأمين: ${pd.insuranceCompany}<br>`;
      if (pd.policyNumber) text += `رقم البوليصة: ${pd.policyNumber}<br>`;
      if (pd.coveragePercentage) text += `نسبة التغطية: ${pd.coveragePercentage}%<br>`;
      if (pd.insuranceSubMethod) {
        let subMethod = '';
        if (pd.insuranceSubMethod === 'transfer') subMethod = 'حوالة';
        else if (pd.insuranceSubMethod === 'check') subMethod = 'شيك';
        else if (pd.insuranceSubMethod === 'card') subMethod = 'بطاقة';
        text += `طريقة دفع التأمين: ${subMethod}<br>`;
      }
      return text;
    };

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>فاتورة علاج الأسنان - ${safeInvoice.invoiceNumber}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { 
            font-family: 'Arial', 'Tahoma', sans-serif; 
            padding: 5mm;
            direction: rtl;
            background: #fff;
            color: #333;
            line-height: 1.4;
            font-size: 13px;
          }
          .invoice-container { 
            max-width: 100%; 
            margin: 0 auto; 
            padding: 20px;
            border: 2px solid #4a90e2;
            border-radius: 8px;
            min-height: 14cm;
          }
          .header { 
            text-align: center; 
            margin-bottom: 15px;
            padding: 15px;
            background: #4a90e2;
            color: white;
            border-radius: 6px;
          }
          .header h2 { font-size: 24px; margin-bottom: 5px; }
          .header h3 { font-size: 18px; margin-bottom: 5px; }
          .header p { font-size: 13px; margin: 2px 0; }
          .info-sections {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 15px;
            margin-bottom: 15px;
          }
          .info-card {
            background: #f8f9fa;
            padding: 12px;
            border-radius: 6px;
            border: 1.5px solid #dee2e6;
            font-size: 12px;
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
          }
          table { 
            width: 100%; 
            border-collapse: collapse; 
            margin: 10px 0;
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
            font-size: 13px;
          }
          .financial-summary {
            background: #e8f4fd;
            padding: 15px;
            margin: 10px 0;
            border-radius: 8px;
            border: 2px solid #4a90e2;
          }
          .payment-details {
            background: #fff3cd;
            padding: 12px;
            margin: 10px 0;
            border-radius: 6px;
            border: 1.5px solid #ffc107;
            font-size: 13px;
          }
          .summary-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 6px;
            font-size: 14px;
          }
          .summary-row.total {
            font-size: 18px;
            font-weight: bold;
            color: #4a90e2;
            border-top: 2px solid #4a90e2;
            padding-top: 8px;
            margin-top: 8px;
          }
          @media print {
            body { padding: 0; }
            .invoice-container { border: 2px solid #ddd; }
            @page {
              margin: 1cm;
              size: A4 portrait;
            }
          }
          .footer {
            margin-top: 8px;
            padding-top: 5px;
            border-top: 1px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 7px;
          }
          @media print {
            body { padding: 2mm; font-size: 8px; }
            .header, th {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            @page {
              margin: 3mm;
              size: A5 portrait;
            }
            table { font-size: 7px; }
            th, td { padding: 2px 1px; }
          }
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <div class="header">
            <h2>${clinicName}</h2>
            <h3>فاتورة العلاج</h3>
            <p>رقم: ${safeInvoice.invoiceNumber}</p>
            <p>التاريخ: ${new Date(safeInvoice.date).toLocaleDateString('ar-LY')}</p>
          </div>
          
          <div class="info-sections">
            <div class="info-card">
              <h4>العيادة</h4>
              <div class="info-row"><span>الهاتف:</span> <span>${clinicPhone}</span></div>
              <div class="info-row"><span>الطبيب:</span> <span>${doctorName}</span></div>
            </div>
            <div class="info-card">
              <h4>المريض</h4>
              <div class="info-row"><span>الاسم:</span> <span>${safeInvoice.patientName}</span></div>
              ${invoice.patientPhone ? `<div class="info-row"><span>الهاتف:</span> <span>${invoice.patientPhone}</span></div>` : ''}
            </div>
          </div>
          
          <div class="info-card">
            <h4>الخدمات والمواد</h4>
            <table>
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>النوع</th>
                  <th>الكمية</th>
                  <th>السعر</th>
                  <th>الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                ${(safeInvoice.items || []).map(item => {
      const itemTotal = (item.price || 0) * (item.quantity || 1);
      return `
                    <tr>
                      <td>${item.name}</td>
                      <td>${item.type === 'service' ? 'خدمة' : 'مادة'}</td>
                      <td>${item.quantity || 1}</td>
                      <td>${(item.price || 0).toFixed(2)} ${currency}</td>
                      <td>${itemTotal.toFixed(2)} ${currency}</td>
                    </tr>
                  `;
    }).join('')}
              </tbody>
            </table>
          </div>
          
          ${paymentDetailsText() ? `
          <div class="payment-details">
            <strong>تفاصيل الدفع:</strong><br>
            ${paymentDetailsText()}
          </div>
          ` : ''}
          
          <div class="financial-summary">
            <div class="info-row">
              <span>المجموع الفرعي:</span>
              <span>${(safeInvoice.subtotal || 0).toFixed(2)} ${currency}</span>
            </div>
            ${safeInvoice.discount > 0 ? `
            <div class="info-row">
              <span>الخصم:</span>
              <span>-${(safeInvoice.discount || 0).toFixed(2)} ${currency}</span>
            </div>
            ` : ''}
            ${safeInvoice.giftDiscount > 0 ? `
            <div class="info-row">
              <span>خصم هدايا:</span>
              <span>-${(safeInvoice.giftDiscount || 0).toFixed(2)} ${currency}</span>
            </div>
            ` : ''}
            <div class="info-row" style="border-top:1px solid #4a90e2; padding-top:3px; margin-top:3px;">
              <span><strong>الإجمالي:</strong></span>
              <span><strong>${(safeInvoice.total || 0).toFixed(2)} ${currency}</strong></span>
            </div>
            <div class="info-row">
              <span>مدفوع الخدمات:</span>
              <span>${(safeInvoice.paidServices || 0).toFixed(2)} ${currency}</span>
            </div>
            <div class="info-row">
              <span>مدفوع المواد:</span>
              <span>${(safeInvoice.paidMaterials || 0).toFixed(2)} ${currency}</span>
            </div>
            <div class="info-row">
              <span>إجمالي المدفوع:</span>
              <span>${(safeInvoice.paidServices + safeInvoice.paidMaterials).toFixed(2)} ${currency}</span>
            </div>
            <div class="info-row">
              <span>الباقي:</span>
              <span>${(safeInvoice.total - (safeInvoice.paidServices + safeInvoice.paidMaterials)).toFixed(2)} ${currency}</span>
            </div>
            <div class="info-row">
              <span>طريقة الدفع:</span>
              <span>${getPaymentMethodText(safeInvoice.paymentMethod)}</span>
            </div>
          </div>
          
          ${safeInvoice.nextAppointment ? `
          <div class="info-card" style="border-right:2px solid #28a745;">
            <h4 style="color:#28a745;">موعد المتابعة</h4>
            <div class="info-row">
              <span>${new Date(safeInvoice.nextAppointment).toLocaleDateString('ar-LY')} - ${invoice.appointmentTime || '09:00'}</span>
            </div>
          </div>
          ` : ''}
          
          ${safeInvoice.medicalInstructions ? `
          <div class="info-card" style="border-right:2px solid #17a2b8;">
            <h4 style="color:#17a2b8;">التعليمات</h4>
            <div class="info-row">${safeInvoice.medicalInstructions}</div>
          </div>
          ` : ''}
          
          <div class="footer">
            <p><strong>شكراً لزيارتكم</strong></p>
            <p>طوارئ: ${clinicPhone || '0916799885'}</p>
          </div>
        </div>
        
        <script>
          window.onload = function() { 
            setTimeout(function() {
              window.print(); 
              setTimeout(function() {
                window.close();
              }, 300);
            }, 300);
          }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  }, [settings, showError, getPaymentMethodText]);
  // =========================================================================

  const getTreatmentNameFromCategory = useCallback((category) => {
    const treatment = treatmentsList.find(t =>
      t.category === category || t.name === category
    );
    return treatment ? treatment.name : category;
  }, [treatmentsList]);

  const calculateInvoiceRevenues = useCallback((invoice) => {
    let servicesRevenue = 0;
    let materialsRevenue = 0;
    let materialsProfit = 0;
    let totalCost = 0;

    if (invoice.items && invoice.items.length > 0) {
      const subtotal = invoice.subtotal || invoice.items.reduce((sum, item) => {
        return sum + (item.price || 0) * (item.quantity || 1);
      }, 0);
      const totalDiscount = (invoice.discount || 0) + (invoice.giftDiscount || 0);
      const discountRatio = subtotal > 0 ? totalDiscount / subtotal : 0;

      invoice.items.forEach(item => {
        const itemTotal = (item.price || 0) * (item.quantity || 1);
        const itemDiscount = itemTotal * discountRatio;
        const netItemTotal = itemTotal - itemDiscount;

        if (item.type === 'service') {
          servicesRevenue += netItemTotal;
        } else if (item.type === 'material') {
          materialsRevenue += netItemTotal;
          const itemCost = getMaterialCost(item.id);
          const totalItemCost = itemCost * (item.quantity || 1);
          totalCost += totalItemCost;
          const itemProfit = netItemTotal - totalItemCost;
          materialsProfit += Math.max(0, itemProfit);
        } else {
          servicesRevenue += netItemTotal;
        }
      });
    }

    return {
      servicesRevenue,
      materialsRevenue,
      materialsProfit,
      totalCost,
      totalRevenue: servicesRevenue + materialsRevenue
    };
  }, [getMaterialCost]);

  // ========== الإيرادات حسب طريقة الدفع (كما هي) ==========
  const calculateRevenueByPaymentMethod = useCallback(() => {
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

    filteredInvoices.forEach(invoice => {
      const amountToAdd = invoice.isDebtPayment
        ? (invoice.paidAmount || 0)
        : (invoice.originalPaidAmount || 0);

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
  }, [filteredInvoices]);
  // ===============================================================

  // ========== الدوال الجديدة لحساب صافي الخدمات والمواد ==========
  const getTotalServicesPaid = useCallback(() => {
    return filteredInvoices.reduce((total, inv) => total + (inv.paidServices || 0), 0);
  }, [filteredInvoices]);

  const getTotalMaterialsPaid = useCallback(() => {
    return filteredInvoices.reduce((total, inv) => total + (inv.paidMaterials || 0), 0);
  }, [filteredInvoices]);
  // ==============================================================

  const getTotalRevenue = useCallback(() => {
    return filteredInvoices
      .filter(invoice => !invoice.isDebtPayment)
      .reduce((total, invoice) => {
        const revenues = calculateInvoiceRevenues(invoice);
        return total + revenues.totalRevenue;
      }, 0);
  }, [filteredInvoices, calculateInvoiceRevenues]);

  const getTotalServicesRevenue = useCallback(() => {
    return filteredInvoices
      .filter(invoice => !invoice.isDebtPayment)
      .reduce((total, invoice) => {
        const revenues = calculateInvoiceRevenues(invoice);
        return total + revenues.servicesRevenue;
      }, 0);
  }, [filteredInvoices, calculateInvoiceRevenues]);

  const getTotalMaterialsRevenue = useCallback(() => {
    return filteredInvoices
      .filter(invoice => !invoice.isDebtPayment)
      .reduce((total, invoice) => {
        const revenues = calculateInvoiceRevenues(invoice);
        return total + revenues.materialsRevenue;
      }, 0);
  }, [filteredInvoices, calculateInvoiceRevenues]);

  const getTotalMaterialsProfit = useCallback(() => {
    return filteredInvoices
      .filter(invoice => !invoice.isDebtPayment)
      .reduce((total, invoice) => {
        const revenues = calculateInvoiceRevenues(invoice);
        return total + revenues.materialsProfit;
      }, 0);
  }, [filteredInvoices, calculateInvoiceRevenues]);

  const getTotalPaid = useCallback(() => {
    return filteredInvoices.reduce((total, inv) => {
      if (inv.isDebtPayment) {
        return total + (inv.paidAmount || 0);
      } else {
        return total + (inv.originalPaidAmount || 0);
      }
    }, 0);
  }, [filteredInvoices]);

  const getTotalDebt = useCallback(() => {
    return filteredInvoices
      .filter(invoice => !invoice.isDebtPayment)
      .reduce((total, invoice) => total + getEffectiveRemaining(invoice), 0);
  }, [filteredInvoices, getEffectiveRemaining]);

  const getTotalInvoices = useCallback(() => {
    return filteredInvoices.length;
  }, [filteredInvoices]);


  const getDoctorsList = useCallback(() => {
    const doctors = new Set();
    invoices.forEach(invoice => {
      if (invoice.doctorName) {
        doctors.add(invoice.doctorName);
      }
    });
    return Array.from(doctors);
  }, [invoices]);

  const getTreatmentsFromInvoices = useCallback(() => {
    const treatmentsSet = new Set();
    invoices.forEach(invoice => {
      invoice.items.forEach(item => {
        if (item.name) treatmentsSet.add(item.name);
        if (item.category) treatmentsSet.add(item.category);
      });
    });
    treatmentsList.forEach(treatment => {
      if (treatment.name) treatmentsSet.add(treatment.name);
      if (treatment.category) treatmentsSet.add(treatment.category);
    });
    return Array.from(treatmentsSet).filter(name => name && name.trim() !== '');
  }, [invoices, treatmentsList]);

  const revenueByPaymentMethod = calculateRevenueByPaymentMethod();
  const currency = settings.currency || 'د.ل';

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-file-medical me-2"></i>سجل فواتير العيادة</h1>
          <p>عرض وإدارة جميع فواتير علاجات الأسنان</p>
        </div>
      </div>

      {/* إحصائيات سريعة مع تفاصيل الإيرادات والصفيات */}
      <div className="row mb-4">
        {/* بطاقة إجمالي الفواتير (تتضمن فواتير التسديد) */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #4a90e2 0%, #357abd 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(74, 144, 226, 0.2)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-file-medical me-2"></i>
                إجمالي الفواتير
              </div>
              <div style={{ fontSize: '24px', fontWeight: '700' }}>
                {getTotalInvoices()}
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة إجمالي الإيرادات */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #17a2b8 0%, #20c997 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(23, 162, 184, 0.2)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-chart-line me-2"></i>
                إجمالي الإيرادات
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalRevenue().toFixed(2)} {currency}
              </div>
              <div style={{ fontSize: '11px', opacity: '0.8', marginTop: '5px' }}>
                (علاجات + مواد)
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة إيرادات العلاجات */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #28a745 0%, #20c997 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(40, 167, 69, 0.2)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-stethoscope me-2"></i>
                إيرادات العلاجات
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalServicesRevenue().toFixed(2)} {currency}
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة صافي العلاجات (المدفوع من العلاجات) */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #28a745 0%, #1e7e34 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(40, 167, 69, 0.4)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-hand-holding-usd me-2"></i>
                صافي العلاجات
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalServicesPaid().toFixed(2)} {currency}
              </div>
              <div style={{ fontSize: '11px', opacity: '0.8', marginTop: '5px' }}>
                (المدفوع من الخدمات)
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة إيرادات المواد */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #ff6b35 0%, #ff8c61 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(255, 107, 53, 0.2)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-pills me-2"></i>
                إيرادات المواد
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalMaterialsRevenue().toFixed(2)} {currency}
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة صافي المواد (المدفوع من المواد) */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #ff6b35 0%, #e04e2a 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(255, 107, 53, 0.4)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-hand-holding-usd me-2"></i>
                صافي المواد
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalMaterialsPaid().toFixed(2)} {currency}
              </div>
              <div style={{ fontSize: '11px', opacity: '0.8', marginTop: '5px' }}>
                (المدفوع من المواد)
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة الصافي الكلي (إجمالي المدفوع) */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #6f42c1 0%, #9b59b6 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(111, 66, 193, 0.3)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-calculator me-2"></i>
                الصافي الكلي
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalPaid().toFixed(2)} {currency}
              </div>
              <div style={{ fontSize: '11px', opacity: '0.8', marginTop: '5px' }}>
                (إجمالي المدفوع)
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة أرباح المواد */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #6f42c1 0%, #9b59b6 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(111, 66, 193, 0.2)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-money-bill-wave me-2"></i>
                أرباح المواد
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalMaterialsProfit().toFixed(2)} {currency}
              </div>
            </div>
          </div>
        </div>

        {/* بطاقة الديون المتبقية */}
        <div className="col-lg-2 col-md-4 col-sm-6 mb-3">
          <div className="invoice-stat-card" style={{
            background: 'linear-gradient(135deg, #ffc107 0%, #ff9800 100%)',
            borderRadius: '12px',
            padding: '20px 15px',
            color: 'white',
            boxShadow: '0 4px 15px rgba(255, 193, 7, 0.2)',
            textAlign: 'center'
          }}>
            <div>
              <div style={{ fontSize: '14px', fontWeight: '500', marginBottom: '8px', opacity: '0.95' }}>
                <i className="fas fa-file-invoice-dollar me-2"></i>
                الديون المتبقية
              </div>
              <div style={{ fontSize: '22px', fontWeight: '700' }}>
                {getTotalDebt().toFixed(2)} {currency}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* الإيرادات حسب طريقة الدفع - مع تفصيل التأمين الكامل */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-money-check me-2"></i>
            الإيرادات حسب طريقة الدفع
          </h5>
        </div>
        <div className="card-body">
          <div className="row">
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="text-center">
                <div className="text-primary">
                  <i className="fas fa-money-bill-wave fa-2x mb-2"></i>
                  <h6 className="mb-1">{revenueByPaymentMethod.cash.total.toFixed(2)} {currency}</h6>
                  <small className="text-muted">نقدي ({revenueByPaymentMethod.cash.count})</small>
                </div>
              </div>
            </div>
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="text-center">
                <div style={{ color: '#6f42c1' }}>
                  <i className="fas fa-credit-card fa-2x mb-2"></i>
                  <h6 className="mb-1">{revenueByPaymentMethod.card.total.toFixed(2)} {currency}</h6>
                  <small className="text-muted">بطاقة ({revenueByPaymentMethod.card.count})</small>
                </div>
              </div>
            </div>
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="text-center">
                <div className="text-info">
                  <i className="fas fa-exchange-alt fa-2x mb-2"></i>
                  <h6 className="mb-1">{revenueByPaymentMethod.transfer.total.toFixed(2)} {currency}</h6>
                  <small className="text-muted">حوالة ({revenueByPaymentMethod.transfer.count})</small>
                </div>
              </div>
            </div>
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="text-center">
                <div className="text-warning">
                  <i className="fas fa-money-check fa-2x mb-2"></i>
                  <h6 className="mb-1">{revenueByPaymentMethod.check.total.toFixed(2)} {currency}</h6>
                  <small className="text-muted">شيك ({revenueByPaymentMethod.check.count})</small>
                </div>
              </div>
            </div>
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="text-center">
                <div className="text-success">
                  <i className="fas fa-shield-alt fa-2x mb-2"></i>
                  <h6 className="mb-1">{revenueByPaymentMethod.insurance.total.toFixed(2)} {currency}</h6>
                  <small className="text-muted">تأمين ({revenueByPaymentMethod.insurance.count})</small>
                  <div className="mt-2 small">
                    {revenueByPaymentMethod.insurance.subMethods.cash.total > 0 && (
                      <div>💵 نقدي: {revenueByPaymentMethod.insurance.subMethods.cash.total.toFixed(2)} {currency} <span className="badge bg-success">({revenueByPaymentMethod.insurance.subMethods.cash.count})</span></div>
                    )}
                    {revenueByPaymentMethod.insurance.subMethods.transfer.total > 0 && (
                      <div>📤 حوالة: {revenueByPaymentMethod.insurance.subMethods.transfer.total.toFixed(2)} {currency} <span className="badge bg-info">({revenueByPaymentMethod.insurance.subMethods.transfer.count})</span></div>
                    )}
                    {revenueByPaymentMethod.insurance.subMethods.check.total > 0 && (
                      <div>📜 شيك: {revenueByPaymentMethod.insurance.subMethods.check.total.toFixed(2)} {currency} <span className="badge bg-warning">({revenueByPaymentMethod.insurance.subMethods.check.count})</span></div>
                    )}
                    {revenueByPaymentMethod.insurance.subMethods.card.total > 0 && (
                      <div>💳 بطاقة: {revenueByPaymentMethod.insurance.subMethods.card.total.toFixed(2)} {currency} <span className="badge bg-purple">({revenueByPaymentMethod.insurance.subMethods.card.count})</span></div>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="col-md-2 col-sm-4 mb-3">
              <div className="text-center">
                <div className="text-success">
                  <i className="fas fa-hand-holding-usd fa-2x mb-2"></i>
                  <h6 className="mb-1">{getTotalPaid().toFixed(2)} {currency}</h6>
                  <small className="text-muted">إجمالي المدفوع</small>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* أدوات البحث والتصفية */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="row">
            <div className="col-12 col-md-3 mb-2">
              <label className="form-label x-small fw-bold mb-1">بحث عام</label>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="ابحث برقم الفاتورة، اسم المريض، أو رقم الهاتف..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="col-6 col-md-2 mb-2">
              <label className="form-label x-small fw-bold mb-1">من تاريخ</label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="col-6 col-md-2 mb-2">
              <label className="form-label x-small fw-bold mb-1">إلى تاريخ</label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div className="col-6 col-md-2 mb-2">
              <label className="form-label x-small fw-bold mb-1">بحث بالعلاج أو الفئة</label>
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="اكتب اسم العلاج أو الفئة..."
                value={treatmentFilter}
                onChange={(e) => setTreatmentFilter(e.target.value)}
                list="treatmentSuggestions"
              />
              <datalist id="treatmentSuggestions">
                {getTreatmentsFromInvoices().map((treatment, index) => (
                  <option key={index} value={treatment} />
                ))}
              </datalist>
            </div>
            <div className="col-6 col-md-2 mb-2">
              <label className="form-label x-small fw-bold mb-1">الطبيب</label>
              <select
                className="form-select form-select-sm"
                value={doctorFilter}
                onChange={(e) => setDoctorFilter(e.target.value)}
              >
                <option value="all">جميع الأطباء</option>
                {getDoctorsList().map((doctor, index) => (
                  <option key={index} value={doctor}>{doctor}</option>
                ))}
              </select>
            </div>
            <div className="col-md-1 mb-3 d-flex align-items-end">
              <button
                className="btn btn-primary w-100"
                onClick={handleRefreshInvoices}
                title="تحديث"
              >
                <i className={`fas fa-sync-alt ${isRefreshing ? 'fa-spin' : ''}`}></i>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* جدول الفواتير مع شريط تمرير */}
      <div className="card">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-list me-2"></i>
            قائمة فواتير العيادة ({filteredInvoices.length})
          </h5>
        </div>
        <div className="card-body p-0">
          <div className="table-scroll-container">
            <div className="table-scroll-header" style={{
              background: '#f8f9fa',
              borderBottom: '1px solid #dee2e6',
              padding: '5px 15px'
            }}>
              <div className="table-scroll-indicator" style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: '#6c757d',
                fontSize: '12px'
              }}>
                <small className="text-muted">← اسحب لتمرير الجدول يميناً ويساراً →</small>
                <div>
                  <i className="fas fa-arrow-left mx-1"></i>
                  <i className="fas fa-arrow-right mx-1"></i>
                </div>
              </div>
            </div>
            <div className="table-responsive" style={{
              overflowX: 'auto',
              maxHeight: '70vh'
            }}>
              <table className="table table-hover mb-0 mobile-card-table" style={{ minWidth: '1800px' }}>
                <thead>
                  <tr>
                    <th width="80">رقم الفاتورة</th>
                    <th width="100">التاريخ</th>
                    <th width="150">المريض</th>
                    <th width="120">الطبيب</th>
                    <th width="120">نوع العلاج</th>
                    <th width="150">طريقة الدفع</th>
                    <th width="80">البنود</th>
                    <th width="100">إيرادات العلاجات</th>
                    <th width="100">إيرادات المواد</th>
                    <th width="100">تكلفة المواد</th>
                    <th width="100">أرباح المواد</th>
                    <th width="120">مدفوع الخدمات</th>
                    <th width="120">مدفوع المواد</th>
                    <th width="200">الباقي / حالة التسديد</th>
                    <th width="160" className="text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map(invoice => {
                    const revenues = calculateInvoiceRevenues(invoice);
                    const dynamicRemaining = getEffectiveRemaining(invoice);
                    const hasLaterPayments = getLinkedPayments(invoice.id).length > 0;
                    const latestPayment = getLatestLinkedPayment(invoice.id);
                    const linkedSum = getLinkedPaymentsSum(invoice.id);
                    const latestPaymentAmount = getLatestPaymentAmount(invoice.id);

                    const treatmentType = invoice.items && invoice.items.length > 0
                      ? getTreatmentNameFromCategory(invoice.items[0].category || invoice.items[0].name)
                      : invoice.treatmentType || 'علاج عام';

                    let paymentDetailsText = '';
                    if (invoice.paymentDetails && Object.keys(invoice.paymentDetails).length > 0) {
                      const pd = invoice.paymentDetails;
                      if (pd.insuranceSubMethod) {
                        paymentDetailsText = ` (${getPaymentSubMethodText(pd.insuranceSubMethod)})`;
                        if (pd.transferNumber) paymentDetailsText += ` - حوالة: ${pd.transferNumber}`;
                        if (pd.checkNumber) paymentDetailsText += ` - شيك: ${pd.checkNumber}`;
                        if (pd.cardNumber) paymentDetailsText += ` - بطاقة: ${pd.cardNumber}`;
                      } else if (pd.bankName) {
                        paymentDetailsText = ` - ${pd.bankName}`;
                        if (pd.transferNumber) paymentDetailsText += ` (حوالة: ${pd.transferNumber})`;
                        if (pd.checkNumber) paymentDetailsText += ` (شيك: ${pd.checkNumber})`;
                        if (pd.cardNumber) paymentDetailsText += ` (بطاقة: ${pd.cardNumber})`;
                      }
                    }

                    let paidServicesDisplay = (
                      <span className="fw-bold text-success">
                        {invoice.isDebtPayment ? (invoice.paidServices || 0).toFixed(2) : (invoice.paidServices || 0).toFixed(2)} {currency}
                      </span>
                    );
                    let paidMaterialsDisplay = (
                      <span className="fw-bold text-warning">
                        {invoice.isDebtPayment ? (invoice.paidMaterials || 0).toFixed(2) : (invoice.paidMaterials || 0).toFixed(2)} {currency}
                      </span>
                    );

                    let remainingDisplay = '';
                    if (invoice.isDebtPayment) {
                      remainingDisplay = <span className="text-info">فاتورة تسديد</span>;
                    } else {
                      if (dynamicRemaining === 0) {
                        if (hasLaterPayments) {
                          remainingDisplay = (
                            <>
                              <div><span className="text-success fw-bold">✅ مدفوع بالكامل</span></div>
                              <small className="text-muted d-block">
                                في {formatDate(latestPayment?.date)}
                              </small>
                            </>
                          );
                        } else {
                          remainingDisplay = (
                            <span className="text-success fw-bold">مدفوع بالكامل</span>
                          );
                        }
                      } else {
                        remainingDisplay = (
                          <>
                            <div><span className="fw-bold text-danger">{dynamicRemaining.toFixed(2)} {currency}</span></div>
                            {hasLaterPayments && (
                              <small className="text-muted d-block">
                                💰 آخر دفعة: {latestPaymentAmount.toFixed(2)} {currency} <br />
                                📅 {formatDate(latestPayment?.date)}
                              </small>
                            )}
                          </>
                        );
                      }
                    }

                    return (
                      <tr key={invoice.id} className={
                        invoice.isDebtPayment ? 'table-info' :
                          dynamicRemaining === 0 ? 'table-success' :
                            dynamicRemaining > 0 ? 'table-warning' : ''
                      }>
                        <td data-label="رقم الفاتورة">
                          <strong>
                            {invoice.isDebtPayment ? `📝 ${invoice.invoiceNumber}` : `#${invoice.invoiceNumber}`}
                          </strong>
                        </td>
                        <td data-label="التاريخ">
                          <div>
                            <small className="d-block">{formatDate(invoice.date)}</small>
                            <small className="text-muted">{formatTime(invoice.date)}</small>
                          </div>
                        </td>
                        <td data-label="المريض">
                          <div>
                            <strong>{invoice.patientName}</strong>
                            {invoice.patientPhone && (
                              <small className="d-block text-muted">{invoice.patientPhone}</small>
                            )}
                          </div>
                        </td>
                        <td data-label="الطبيب">
                          <span className={`badge ${invoice.isDebtPayment ? 'bg-info' : 'bg-primary'}`}>
                            {invoice.doctorName}
                          </span>
                        </td>
                        <td data-label="نوع العلاج">
                          <span className={`badge ${invoice.isDebtPayment ? 'bg-info' : 'bg-success'}`}>
                            {treatmentType}
                            {invoice.isDebtPayment && ' (تسديد دين)'}
                          </span>
                        </td>
                        <td data-label="طريقة الدفع">
                          <div>
                            <span className={`badge ${invoice.paymentMethod === 'insurance' ? 'bg-success' :
                              invoice.paymentMethod === 'cash' ? 'bg-primary' :
                                invoice.paymentMethod === 'card' ? 'bg-purple' :
                                  invoice.paymentMethod === 'transfer' ? 'bg-info' :
                                    'bg-secondary'
                              }`}>
                              {getPaymentMethodText(invoice.paymentMethod)}
                            </span>
                            {paymentDetailsText && (
                              <small className="d-block text-muted mt-1" style={{ fontSize: '10px' }}>
                                {paymentDetailsText}
                              </small>
                            )}
                          </div>
                        </td>
                        <td data-label="البنود">
                          <span className="badge bg-secondary">{invoice.items.length}</span>
                        </td>
                        <td data-label="إيرادات العلاجات">
                          <span className="fw-bold text-success">
                            {revenues.servicesRevenue.toFixed(2)} {currency}
                          </span>
                        </td>
                        <td data-label="إيرادات المواد">
                          <span className="fw-bold text-warning">
                            {revenues.materialsRevenue.toFixed(2)} {currency}
                          </span>
                        </td>
                        <td data-label="تكلفة المواد">
                          <span className="fw-bold text-info">
                            {revenues.totalCost.toFixed(2)} {currency}
                          </span>
                        </td>
                        <td data-label="أرباح المواد">
                          <span className="fw-bold" style={{ color: '#6f42c1' }}>
                            {revenues.materialsProfit.toFixed(2)} {currency}
                          </span>
                        </td>
                        <td data-label="مدفوع الخدمات">
                          {paidServicesDisplay}
                        </td>
                        <td data-label="مدفوع المواد">
                          {paidMaterialsDisplay}
                        </td>
                        <td data-label="الباقي">
                          {remainingDisplay}
                        </td>
                        <td data-label="الإجراءات">
                          <div className="btn-group btn-group-sm">
                            <button
                              className="btn btn-info"
                              onClick={() => setSelectedInvoice(invoice)}
                              title="عرض التفاصيل"
                            >
                              <i className="fas fa-eye"></i>
                            </button>
                            <button
                              className="btn btn-primary"
                              onClick={() => printDentalInvoice(invoice)}
                              title="طباعة الفاتورة"
                            >
                              <i className="fas fa-print"></i>
                            </button>
                            <button
                              className="btn btn-danger"
                              onClick={() => handleDeleteInvoice(invoice.id)}
                              title="حذف الفاتورة"
                            >
                              <i className="fas fa-trash"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredInvoices.length === 0 && (
                    <tr>
                      <td colSpan="15" className="text-center py-5">
                        <div className="empty-state">
                          <i className="fas fa-file-medical fa-3x text-muted mb-3"></i>
                          <h5 className="text-muted">لا توجد فواتير</h5>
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

      {/* مودال تفاصيل الفاتورة */}
      <CustomModal
        isOpen={selectedInvoice !== null}
        onClose={() => setSelectedInvoice(null)}
        title={`تفاصيل فاتورة العلاج #${selectedInvoice?.invoiceNumber || ''}`}
        size="lg"
        icon="fas fa-file-medical"
      >
        {selectedInvoice && (
          <div className="invoice-details">
            <div className="row mb-3">
              <div className="col-md-6">
                <p><strong>المريض:</strong> {selectedInvoice.patientName}</p>
                <p><strong>الطبيب المعالج:</strong> {selectedInvoice.doctorName}</p>
                {selectedInvoice.patientPhone && (
                  <p><strong>رقم الهاتف:</strong> {selectedInvoice.patientPhone}</p>
                )}
                {selectedInvoice.patientAge && (
                  <p><strong>العمر:</strong> {selectedInvoice.patientAge}</p>
                )}
              </div>
              <div className="col-md-6">
                <p><strong>التاريخ:</strong> {formatDate(selectedInvoice.date)}</p>
                <p><strong>طريقة الدفع:</strong> {getPaymentMethodText(selectedInvoice.paymentMethod)}</p>
                {selectedInvoice.paymentMethod === 'insurance' && selectedInvoice.paymentDetails?.insuranceSubMethod && (
                  <p><strong>طريقة دفع التأمين:</strong> {getPaymentSubMethodText(selectedInvoice.paymentDetails.insuranceSubMethod)}</p>
                )}
                {selectedInvoice.insuranceCoverage > 0 && (
                  <p><strong>نسبة التأمين:</strong> {selectedInvoice.insuranceCoverage}%</p>
                )}
                {selectedInvoice.isDebtPayment && selectedInvoice.originalInvoiceId && (
                  <p className="text-info">
                    <i className="fas fa-exchange-alt me-1"></i>
                    <strong>فاتورة تسديد دين للفاتورة الأصلية #{selectedInvoice.originalInvoiceId}</strong>
                  </p>
                )}
              </div>
            </div>

            {/* عرض تفاصيل الدفع إن وجدت */}
            {selectedInvoice.paymentDetails && Object.keys(selectedInvoice.paymentDetails).length > 0 && (
              <div className="card mb-3 border-warning">
                <div className="card-header bg-warning text-dark">
                  <h6 className="mb-0">
                    <i className="fas fa-credit-card me-2"></i>
                    تفاصيل الدفع
                  </h6>
                </div>
                <div className="card-body">
                  <div className="row">
                    {selectedInvoice.paymentDetails.bankName && (
                      <div className="col-md-6">
                        <p><strong>المصرف:</strong> {selectedInvoice.paymentDetails.bankName}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.cardNumber && (
                      <div className="col-md-6">
                        <p><strong>رقم البطاقة:</strong> {selectedInvoice.paymentDetails.cardNumber}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.cardType && (
                      <div className="col-md-6">
                        <p><strong>نوع البطاقة:</strong> {selectedInvoice.paymentDetails.cardType}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.checkNumber && (
                      <div className="col-md-6">
                        <p><strong>رقم الشيك:</strong> {selectedInvoice.paymentDetails.checkNumber}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.transferNumber && (
                      <div className="col-md-6">
                        <p><strong>رقم الحوالة:</strong> {selectedInvoice.paymentDetails.transferNumber}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.insuranceCompany && (
                      <div className="col-md-6">
                        <p><strong>شركة التأمين:</strong> {selectedInvoice.paymentDetails.insuranceCompany}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.policyNumber && (
                      <div className="col-md-6">
                        <p><strong>رقم البوليصة:</strong> {selectedInvoice.paymentDetails.policyNumber}</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.coveragePercentage && (
                      <div className="col-md-6">
                        <p><strong>نسبة التغطية:</strong> {selectedInvoice.paymentDetails.coveragePercentage}%</p>
                      </div>
                    )}
                    {selectedInvoice.paymentDetails.insuranceSubMethod && (
                      <div className="col-md-6">
                        <p><strong>طريقة دفع التأمين:</strong> {getPaymentSubMethodText(selectedInvoice.paymentDetails.insuranceSubMethod)}</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="table-responsive mb-3">
              <table className="table table-bordered">
                <thead className="table-primary">
                  <tr>
                    <th>الاسم</th>
                    <th>النوع</th>
                    <th>الكمية</th>
                    <th>سعر الشراء</th>
                    <th>سعر البيع</th>
                    <th>الربح</th>
                    <th>الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedInvoice.items.map((item, index) => {
                    const itemTotal = (item.price || 0) * (item.quantity || 1);
                    const itemCost = getMaterialCost(item.id);
                    const itemProfit = item.type === 'material' ?
                      (item.price - itemCost) * (item.quantity || 1) : 0;

                    return (
                      <tr key={index}>
                        <td>{item.name}</td>
                        <td>
                          <span className={`badge ${item.type === 'service' ? 'bg-info' : 'bg-warning'}`}>
                            {item.type === 'service' ? 'خدمة' : 'مادة'}
                          </span>
                        </td>
                        <td>{item.quantity || 1}</td>
                        <td>{itemCost.toFixed(2)} {currency}</td>
                        <td>{item.price?.toFixed(2)} {currency}</td>
                        <td>{item.type === 'material' ? itemProfit.toFixed(2) : '0.00'} {currency}</td>
                        <td>{itemTotal.toFixed(2)} {currency}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="row">
              <div className="col-md-6">
                <div className="card">
                  <div className="card-header bg-primary text-white">
                    <h6 className="mb-0">تفاصيل الإيرادات والأرباح</h6>
                  </div>
                  <div className="card-body">
                    {(() => {
                      const revenues = calculateInvoiceRevenues(selectedInvoice);
                      return (
                        <>
                          <div className="d-flex justify-content-between mb-2">
                            <span>إيرادات العلاجات:</span>
                            <span className="fw-bold text-success">
                              {revenues.servicesRevenue.toFixed(2)} {currency}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between mb-2">
                            <span>إيرادات المواد:</span>
                            <span className="fw-bold text-warning">
                              {revenues.materialsRevenue.toFixed(2)} {currency}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between mb-2">
                            <span>تكلفة المواد:</span>
                            <span className="fw-bold text-info">
                              {revenues.totalCost.toFixed(2)} {currency}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between mb-2 border-top pt-2">
                            <span><strong>إجمالي الإيرادات:</strong></span>
                            <span className="fw-bold text-primary">
                              {revenues.totalRevenue.toFixed(2)} {currency}
                            </span>
                          </div>
                          <div className="d-flex justify-content-between">
                            <span><strong>أرباح المواد:</strong></span>
                            <span className="fw-bold" style={{ color: '#6f42c1' }}>
                              {revenues.materialsProfit.toFixed(2)} {currency}
                            </span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card">
                  <div className="card-header bg-success text-white">
                    <h6 className="mb-0">الملخص المالي</h6>
                  </div>
                  <div className="card-body">
                    <div className="d-flex justify-content-between mb-2">
                      <span>المجموع الفرعي:</span>
                      <span>{selectedInvoice.subtotal?.toFixed(2)} {currency}</span>
                    </div>
                    {selectedInvoice.discount > 0 && (
                      <div className="d-flex justify-content-between mb-2">
                        <span>الخصم:</span>
                        <span className="text-danger">-{selectedInvoice.discount?.toFixed(2)} {currency}</span>
                      </div>
                    )}
                    {selectedInvoice.giftDiscount > 0 && (
                      <div className="d-flex justify-content-between mb-2">
                        <span>خصم الهدايا:</span>
                        <span className="text-danger">-{selectedInvoice.giftDiscount?.toFixed(2)} {currency}</span>
                      </div>
                    )}
                    <div className="d-flex justify-content-between mb-2 border-top pt-2">
                      <span><strong>الإجمالي:</strong></span>
                      <span><strong>{selectedInvoice.total?.toFixed(2)} {currency}</strong></span>
                    </div>
                    <div className="d-flex justify-content-between mb-2">
                      <span>مدفوع الخدمات:</span>
                      <span className="text-success">{selectedInvoice.paidServices?.toFixed(2)} {currency}</span>
                    </div>
                    <div className="d-flex justify-content-between mb-2">
                      <span>مدفوع المواد:</span>
                      <span className="text-warning">{selectedInvoice.paidMaterials?.toFixed(2)} {currency}</span>
                    </div>
                    <div className="d-flex justify-content-between mb-2">
                      <span>إجمالي المدفوع:</span>
                      <span className="fw-bold text-primary">
                        {((selectedInvoice.paidServices || 0) + (selectedInvoice.paidMaterials || 0)).toFixed(2)} {currency}
                      </span>
                    </div>
                    {!selectedInvoice.isDebtPayment && (
                      <div className="d-flex justify-content-between">
                        <span>الباقي:</span>
                        <span className={`fw-bold ${getEffectiveRemaining(selectedInvoice) === 0 ? 'text-success' : 'text-danger'
                          }`}>
                          {getEffectiveRemaining(selectedInvoice).toFixed(2)} {currency}
                        </span>
                      </div>
                    )}
                    {!selectedInvoice.isDebtPayment && getEffectiveRemaining(selectedInvoice) === 0 && getLinkedPayments(selectedInvoice.id).length > 0 && (
                      <div className="text-success mt-2">
                        <i className="fas fa-check-circle me-1"></i>
                        مدفوع بالكامل في {formatDate(getLatestLinkedPayment(selectedInvoice.id)?.date)}
                      </div>
                    )}
                    {selectedInvoice.isDebtPayment && selectedInvoice.originalInvoiceId && (
                      <div className="d-flex justify-content-between mt-2 pt-2 border-top">
                        <span><strong>نوع الفاتورة:</strong></span>
                        <span className="text-info"><strong>تسديد دين</strong></span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {selectedInvoice.medicalInstructions && (
              <div className="alert alert-info mt-3">
                <h6><i className="fas fa-stethoscope me-2"></i> التعليمات الطبية:</h6>
                <p>{selectedInvoice.medicalInstructions}</p>
              </div>
            )}

            {selectedInvoice.nextAppointment && (
              <div className="alert alert-success mt-3">
                <h6><i className="fas fa-calendar-alt me-2"></i> موعد المتابعة:</h6>
                <p>{formatDate(selectedInvoice.nextAppointment)} - {selectedInvoice.appointmentTime || '09:00'}</p>
              </div>
            )}
          </div>
        )}
      </CustomModal>
    </div>
  );
};

export default Invoices;