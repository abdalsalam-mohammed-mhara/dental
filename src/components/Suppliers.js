// components/Suppliers.js
import React, { useState, useEffect, useCallback } from 'react';
import { 
  getSuppliers, 
  addSupplier, 
  updateSupplier, 
  deleteSupplier as deleteSupplierAPI, 
  getSettings 
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';

const Suppliers = () => {
  const { activeBranch } = useBranch();
  const { showError, showDeleteConfirm, showSuccess } = useModal();
  const [suppliers, setSuppliers] = useState([]);
  const [filteredSuppliers, setFilteredSuppliers] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [paymentModal, setPaymentModal] = useState({ show: false, supplier: null });
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    companyName: '',
    phone1: '',
    phone2: '',
    address: '',
    contactPerson: '',
    supplierType: 'dental_materials',
    materialsSupplied: '',
    equipmentSupplied: '',
    notes: '',
    balance: '0',
    totalPurchases: '0',
    rating: '5',
    isActive: true
  });
  const [settings, setSettings] = useState({});

  // أنواع الموردين الخاصة بعيادة الأسنان
  const supplierTypes = [
    { value: 'dental_materials', label: 'مواد طب الأسنان', icon: <i className="fas fa-pills mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'dental_equipment', label: 'أجهزة طب الأسنان', icon: <i className="fas fa-tooth mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'consumables', label: 'مستهلكات طبية', icon: <i className="fas fa-syringe mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'pharmaceutical', label: 'أدوية ومستحضرات', icon: <i className="fas fa-vial mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'laboratory', label: 'مختبر الأسنان', icon: <i className="fas fa-microscope mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'sterilization', label: 'مواد تعقيم', icon: <i className="fas fa-pump-soap mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'office_supplies', label: 'مستلزمات مكتبية', icon: <i className="fas fa-file-alt mb-1 d-block" style={{fontSize: '1.2rem'}}></i> },
    { value: 'other', label: 'أخرى', icon: <i className="fas fa-box mb-1 d-block" style={{fontSize: '1.2rem'}}></i> }
  ];

  // طرق الدفع المتاحة
  const paymentMethods = [
    { value: 'cash', label: 'نقداً', icon: <i className="fas fa-money-bill-wave me-2"></i> },
    { value: 'bank_transfer', label: 'تحويل بنكي', icon: <i className="fas fa-university me-2"></i> },
    { value: 'check', label: 'شيك', icon: <i className="fas fa-money-check-alt me-2"></i> },
    { value: 'credit_card', label: 'بطاقة ائتمان', icon: <i className="fas fa-credit-card me-2"></i> },
    { value: 'other', label: 'أخرى', icon: <i className="fas fa-ellipsis-h me-2"></i> }
  ];

  // إيموجيات للبطاقات الإحصائية
  const statIcons = {
    activeSuppliers: <i className="fas fa-check-circle"></i>,
    dentalMaterials: <i className="fas fa-pills"></i>,
    dentalEquipment: <i className="fas fa-tooth"></i>,
    debtors: <i className="fas fa-hand-holding-usd"></i>,
    totalPurchases: <i className="fas fa-shopping-cart"></i>,
    totalDebts: <i className="fas fa-file-invoice-dollar"></i>,
    creditors: <i className="fas fa-money-bill-alt"></i>,
    totalSuppliers: <i className="fas fa-truck"></i>
  };

  const loadSettings = async () => {
    try {
      const settingsData = await getSettings();
      setSettings(settingsData || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const loadSuppliers = useCallback(async () => {
    try {
      const suppliersData = await getSuppliers(activeBranch?.id);
      const safeSuppliers = suppliersData.map(supplier => ({
        id: supplier.id || 0,
        name: supplier.name || 'بدون اسم',
        companyName: supplier.companyName || '',
        phone1: supplier.phone1 || '',
        phone2: supplier.phone2 || '',
        address: supplier.address || '',
        contactPerson: supplier.contactPerson || '',
        supplierType: supplier.supplierType || 'dental_materials',
        materialsSupplied: supplier.materialsSupplied || supplier.products || '',
        equipmentSupplied: supplier.equipmentSupplied || '',
        notes: supplier.notes || '',
        balance: supplier.balance || 0,
        totalPurchases: supplier.totalPurchases || 0,
        rating: supplier.rating || 5,
        isActive: supplier.isActive !== undefined ? supplier.isActive : true,
        createdAt: supplier.createdAt,
        date: supplier.date
      }));
      
      // Sort by rating (highest first), then by name
      const sortedSuppliers = [...safeSuppliers].sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        return (a.name || '').localeCompare(b.name || '');
      });
      
      setSuppliers(sortedSuppliers);
    } catch (error) {
      console.error('Error loading suppliers:', error);
      await showError('خطأ في تحميل الموردين');
    }
  }, [activeBranch?.id, showError]);

  const filterSuppliers = useCallback(() => {
    let filtered = suppliers;
    
    if (searchTerm) {
      filtered = filtered.filter(supplier => 
        (supplier.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (supplier.companyName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (supplier.phone1 || '').includes(searchTerm) ||
        (supplier.phone2 || '').includes(searchTerm) ||
        (supplier.materialsSupplied || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (supplier.contactPerson || '').toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    
    if (selectedType) {
      filtered = filtered.filter(supplier => 
        (supplier.supplierType || '') === selectedType
      );
    }
    
    setFilteredSuppliers(filtered);
  }, [searchTerm, selectedType, suppliers]);

  useEffect(() => {
    const initializeData = async () => {
      await loadSuppliers();
      await loadSettings();
    };
    initializeData();
  }, [activeBranch, loadSuppliers]);

  useEffect(() => {
    filterSuppliers();
  }, [filterSuppliers]);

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
      await showError('يرجى اختيار فرع العيادة أولاً');
      return;
    }
    
    if (!formData.name.trim()) {
      await showError('يرجى إدخال اسم المورد');
      return;
    }
    
    const balance = parseFloat(formData.balance) || 0;
    const totalPurchases = parseFloat(formData.totalPurchases) || 0;
    const rating = parseInt(formData.rating) || 5;
    
    const supplierData = {
      name: formData.name.trim(),
      companyName: formData.companyName.trim(),
      phone1: formData.phone1.trim(),
      phone2: formData.phone2.trim(),
      address: formData.address.trim(),
      contactPerson: formData.contactPerson.trim(),
      supplierType: formData.supplierType,
      materialsSupplied: formData.materialsSupplied.trim(),
      equipmentSupplied: formData.equipmentSupplied.trim(),
      notes: formData.notes.trim(),
      balance: balance,
      totalPurchases: totalPurchases,
      rating: rating,
      isActive: formData.isActive,
      branchId: activeBranch.id,
      // للحفاظ على التوافق
      products: formData.materialsSupplied.trim()
    };
    
    try {
      if (editingSupplier) {
        await updateSupplier(editingSupplier.id, supplierData);
        const updatedSuppliers = suppliers.map(supplier => 
          supplier.id === editingSupplier.id 
            ? { ...supplierData, id: editingSupplier.id }
            : supplier
        );
        setSuppliers(updatedSuppliers);
        await showSuccess('تم تحديث بيانات المورد بنجاح');
      } else {
        const result = await addSupplier(supplierData);
        if (result.success) {
          await loadSuppliers();
          await showSuccess('تم إضافة المورد بنجاح');
        }
      }
      
      resetForm();
      setShowModal(false);
    } catch (error) {
      console.error('Error saving supplier:', error);
      await showError('خطأ في حفظ بيانات المورد');
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      companyName: '',
      phone1: '',
      phone2: '',
      address: '',
      contactPerson: '',
      supplierType: 'dental_materials',
      materialsSupplied: '',
      equipmentSupplied: '',
      notes: '',
      balance: '0',
      totalPurchases: '0',
      rating: '5',
      isActive: true
    });
    setEditingSupplier(null);
  };

  const editSupplier = (supplier) => {
    setFormData({
      name: supplier.name || '',
      companyName: supplier.companyName || '',
      phone1: supplier.phone1 || '',
      phone2: supplier.phone2 || '',
      address: supplier.address || '',
      contactPerson: supplier.contactPerson || '',
      supplierType: supplier.supplierType || 'dental_materials',
      materialsSupplied: supplier.materialsSupplied || supplier.products || '',
      equipmentSupplied: supplier.equipmentSupplied || '',
      notes: supplier.notes || '',
      balance: supplier.balance?.toString() || '0',
      totalPurchases: supplier.totalPurchases?.toString() || '0',
      rating: supplier.rating?.toString() || '5',
      isActive: supplier.isActive !== undefined ? supplier.isActive : true
    });
    setEditingSupplier(supplier);
    setShowModal(true);
  };

  const deleteSupplier = async (id) => {
    const supplierToDelete = suppliers.find(s => s.id === id);
    if (!supplierToDelete) return;
    
    const confirmed = await showDeleteConfirm(
      `هل أنت متأكد من حذف المورد "${supplierToDelete.name}"؟`,
      'هذا الإجراء لا يمكن التراجع عنه'
    );
    
    if (confirmed) {
      try {
        await deleteSupplierAPI(id);
        const updatedSuppliers = suppliers.filter(supplier => supplier.id !== id);
        setSuppliers(updatedSuppliers);
        await showSuccess('تم حذف المورد بنجاح');
      } catch (error) {
        console.error('Error deleting supplier:', error);
        await showError('خطأ في حذف المورد');
      }
    }
  };

  const getBalanceStatus = (balance) => {
    const bal = balance || 0;
    if (bal > 0) return { text: 'غير خالص', class: 'danger', icon: <i className="fas fa-exclamation-triangle"></i> };
    if (bal < 0) return { text: 'لدينا رصيد', class: 'success', icon: <i className="fas fa-check-circle"></i> };
    return { text: 'خالص', class: 'secondary', icon: <i className="fas fa-check"></i> };
  };

  const getSupplierTypeLabel = (type) => {
    const found = supplierTypes.find(t => t.value === type);
    return found ? found.label : 'أخرى';
  };

  const getSupplierTypeIcon = (type) => {
    const found = supplierTypes.find(t => t.value === type);
    return found ? found.icon : <i className="fas fa-box"></i>;
  };

  const getSupplierTypeColor = (type) => {
    switch(type) {
      case 'dental_materials': return 'primary';
      case 'dental_equipment': return 'info';
      case 'consumables': return 'warning';
      case 'pharmaceutical': return 'success';
      case 'laboratory': return 'danger';
      case 'sterilization': return 'purple';
      case 'office_supplies': return 'secondary';
      default: return 'dark';
    }
  };

  const getRatingStars = (rating) => {
    const stars = [];
    const fullStars = Math.floor(rating || 0);
    
    for (let i = 1; i <= 5; i++) {
      if (i <= fullStars) {
        stars.push(<span key={i} className="text-warning">★</span>);
      } else {
        stars.push(<span key={i} className="text-muted">☆</span>);
      }
    }
    return stars;
  };

  const handlePayment = (supplier) => {
    if (!supplier || (supplier.balance || 0) <= 0) {
      showError('لا يوجد مديونية لهذا المورد');
      return;
    }

    setPaymentModal({
      show: true,
      supplier: supplier
    });
    setPaymentAmount((supplier.balance || 0).toString());
    setPaymentMethod('cash');
    setPaymentNotes('');
  };

  const processPayment = async () => {
    const { supplier } = paymentModal;
    if (!supplier) return;

    const amount = parseFloat(paymentAmount) || 0;
    
    if (amount <= 0) {
      await showError('يرجى إدخال مبلغ صالح');
      return;
    }

    if (amount > (supplier.balance || 0)) {
      await showError('المبلغ المدخل أكبر من المديونية');
      return;
    }

    try {
      // تحديث رصيد المورد
      const updatedBalance = (supplier.balance || 0) - amount;
      const updatedSupplier = {
        ...supplier,
        balance: updatedBalance
      };
      
      await updateSupplier(supplier.id, updatedSupplier);
      
      // تحديث القائمة
      const updatedSuppliers = suppliers.map(s => 
        s.id === supplier.id ? updatedSupplier : s
      );
      setSuppliers(updatedSuppliers);
      
      await showSuccess(`تم تسديد ${amount.toFixed(2)} ${settings.currency || 'د.ل'} للمورد ${supplier.name}`);
      
      // طباعة إيصال التسديد
      printPaymentReceipt(supplier, amount, paymentMethod, paymentNotes);
      
      // إغلاق نافذة التسديد
      setPaymentModal({ show: false, supplier: null });
      setPaymentAmount('');
      setPaymentMethod('cash');
      setPaymentNotes('');
    } catch (error) {
      console.error('Error processing payment:', error);
      await showError('خطأ في تسديد المبلغ');
    }
  };

  const printPaymentReceipt = (supplier, amount, paymentMethod, notes) => {
    const printWindow = window.open('', '_blank');
    const clinicName = settings.clinicName || settings.storeName || settings.shopName || 'عيادة الأسنان';
    const date = new Date().toLocaleDateString('ar-LY');
    const time = new Date().toLocaleTimeString('ar-LY');
    const methodLabel = paymentMethods.find(m => m.value === paymentMethod)?.label || paymentMethod;
    
    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>إيصال تسديد للمورد</title>
        <style>
          body { font-family: Arial, Tahoma; padding: 20px; direction: rtl; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #000; padding-bottom: 20px; }
          .receipt-details { width: 100%; margin-bottom: 20px; }
          .receipt-details td { padding: 5px 10px; }
          .amount { font-size: 24px; font-weight: bold; text-align: center; margin: 20px 0; color: #28a745; }
          .signatures { margin-top: 50px; }
          .signature-box { display: inline-block; width: 45%; text-align: center; }
          .stamp { position: relative; border: 2px solid #000; padding: 20px; margin-top: 30px; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>${clinicName}</h2>
          <h3>إيصال تسديد للمورد</h3>
          <p>${date} - ${time}</p>
        </div>
        
        <table class="receipt-details">
          <tr>
            <td><strong>اسم المورد:</strong></td>
            <td>${supplier.name}</td>
          </tr>
          ${supplier.companyName ? `
            <tr>
              <td><strong>اسم الشركة:</strong></td>
              <td>${supplier.companyName}</td>
            </tr>
          ` : ''}
          <tr>
            <td><strong>طريقة الدفع:</strong></td>
            <td>${methodLabel}</td>
          </tr>
          ${notes ? `
            <tr>
              <td><strong>ملاحظات:</strong></td>
              <td>${notes}</td>
            </tr>
          ` : ''}
          <tr>
            <td><strong>الرصيد السابق:</strong></td>
            <td>${(supplier.balance || 0).toFixed(2)} ${settings.currency || 'د.ل'}</td>
          </tr>
          <tr>
            <td><strong>الرصيد الجديد:</strong></td>
            <td>${((supplier.balance || 0) - amount).toFixed(2)} ${settings.currency || 'د.ل'}</td>
          </tr>
        </table>
        
        <div class="amount">
          مبلغ التسديد: ${amount.toFixed(2)} ${settings.currency || 'د.ل'}
        </div>
        
        <div class="stamp">
          <p><strong>ختم وتوقيع العيادة</strong></p>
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

  const printSupplierInvoice = (supplier) => {
    const printWindow = window.open('', '_blank');
    const clinicName = settings.clinicName || settings.storeName || settings.shopName || 'عيادة الأسنان';
    const date = new Date().toLocaleDateString('ar-LY');
    
    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>فاتورة المورد</title>
        <style>
          body { font-family: Arial, Tahoma; padding: 20px; direction: rtl; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #000; padding-bottom: 20px; }
          .supplier-info { width: 100%; margin-bottom: 30px; }
          .supplier-info td { padding: 5px 10px; }
          .summary { margin: 30px 0; padding: 20px; background: #f8f9fa; border-radius: 5px; }
          .summary h4 { margin-bottom: 15px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h2>${clinicName}</h2>
          <h3>فاتورة المورد</h3>
          <p>تاريخ الفاتورة: ${date}</p>
        </div>
        
        <table class="supplier-info">
          <tr>
            <td><strong>اسم المورد:</strong></td>
            <td>${supplier.name}</td>
          </tr>
          ${supplier.companyName ? `
            <tr>
              <td><strong>اسم الشركة:</strong></td>
              <td>${supplier.companyName}</td>
            </tr>
          ` : ''}
          ${supplier.contactPerson ? `
            <tr>
              <td><strong>الشخص المسؤول:</strong></td>
              <td>${supplier.contactPerson}</td>
            </tr>
          ` : ''}
          ${supplier.phone1 ? `
            <tr>
              <td><strong>هاتف 1:</strong></td>
              <td>${supplier.phone1}</td>
            </tr>
          ` : ''}
          ${supplier.phone2 ? `
            <tr>
              <td><strong>هاتف 2:</strong></td>
              <td>${supplier.phone2}</td>
            </tr>
          ` : ''}
          ${supplier.address ? `
            <tr>
              <td><strong>العنوان:</strong></td>
              <td>${supplier.address}</td>
            </tr>
          ` : ''}
        </table>
        
        <div class="summary">
          <h4>ملخص الحساب</h4>
          <table style="width: 100%;">
            <tr>
              <td><strong>إجمالي المشتريات:</strong></td>
              <td>${(supplier.totalPurchases || 0).toFixed(2)} ${settings.currency || 'د.ل'}</td>
            </tr>
            <tr>
              <td><strong>الرصيد الحالي:</strong></td>
              <td>
                <span style="color: ${(supplier.balance || 0) > 0 ? '#dc3545' : '#28a745'}">
                  ${(supplier.balance || 0).toFixed(2)} ${settings.currency || 'د.ل'}
                </span>
              </td>
            </tr>
            <tr>
              <td><strong>الحالة:</strong></td>
              <td>
                <span style="color: ${getBalanceStatus(supplier.balance || 0).class === 'danger' ? '#dc3545' : 
                  getBalanceStatus(supplier.balance || 0).class === 'success' ? '#28a745' : '#6c757d'}">
                  ${getBalanceStatus(supplier.balance || 0).text}
                </span>
              </td>
            </tr>
          </table>
        </div>
        
        ${supplier.materialsSupplied ? `
          <div>
            <h4>المواد الموردة:</h4>
            <p>${supplier.materialsSupplied}</p>
          </div>
        ` : ''}
        
        ${supplier.equipmentSupplied ? `
          <div>
            <h4>الأجهزة الموردة:</h4>
            <p>${supplier.equipmentSupplied}</p>
          </div>
        ` : ''}
        
        ${supplier.notes ? `
          <div>
            <h4>ملاحظات:</h4>
            <p>${supplier.notes}</p>
          </div>
        ` : ''}
        
        <div style="margin-top: 50px; text-align: center;">
          <p>___________________________</p>
          <p><strong>توقيع المسؤول</strong></p>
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

  const currency = settings.currency || 'د.ل';

  // إحصائيات تعتمد على filteredSuppliers (الموردين المفلترين)
  const activeSuppliersCount = filteredSuppliers.filter(s => s.isActive).length;
  const materialsSuppliersCount = filteredSuppliers.filter(s => s.supplierType === 'dental_materials').length;
  const equipmentSuppliersCount = filteredSuppliers.filter(s => s.supplierType === 'dental_equipment').length;
  const debtorsCount = filteredSuppliers.filter(s => (s.balance || 0) > 0).length;
  const creditorsCount = filteredSuppliers.filter(s => (s.balance || 0) < 0).length;
  const totalDebt = filteredSuppliers.filter(s => (s.balance || 0) > 0)
    .reduce((sum, s) => sum + (s.balance || 0), 0);
  const totalPurchases = filteredSuppliers.reduce((sum, s) => sum + (s.totalPurchases || 0), 0);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-truck me-2"></i>إدارة موردي العيادة</h1>
          <p>إدارة موردي المواد والأجهزة الطبية للعيادة</p>
        </div>
        <button 
          className="btn btn-primary"
          onClick={() => setShowModal(true)}
        >
          <i className="fas fa-plus me-2"></i>
          إضافة مورد جديد
        </button>
      </div>

      {/* بطاقات الإحصائيات - تظهر فقط عند اختيار نوع */}
      {selectedType && (
        <div className="row mb-4">
          <div className="col-md-3 mb-3">
            <div className="card border-start border-3 border-primary h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">الموردين النشطين</h6>
                    <h3 className="mb-0">{activeSuppliersCount}</h3>
                  </div>
                  <div className="bg-primary bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.activeSuppliers}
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
                    <h6 className="text-muted mb-1">مواد طب الأسنان</h6>
                    <h3 className="mb-0">{materialsSuppliersCount}</h3>
                  </div>
                  <div className="bg-info bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.dentalMaterials}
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
                    <h6 className="text-muted mb-1">أجهزة طب الأسنان</h6>
                    <h3 className="mb-0">{equipmentSuppliersCount}</h3>
                  </div>
                  <div className="bg-warning bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.dentalEquipment}
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="col-md-3 mb-3">
            <div className="card border-start border-3 border-danger h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">المدينين</h6>
                    <h3 className="mb-0">{debtorsCount}</h3>
                    <small className="text-danger">{totalDebt.toFixed(2)} {currency}</small>
                  </div>
                  <div className="bg-danger bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.debtors}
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
                    <h6 className="text-muted mb-1">إجمالي الشراء من الموردين</h6>
                    <h3 className="mb-0">{totalPurchases.toFixed(2)}</h3>
                    <small className="text-success">{currency}</small>
                  </div>
                  <div className="bg-success bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.totalPurchases}
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="col-md-3 mb-3">
            <div className="card border-start border-3 border-dark h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">إجمالي الديون للموردين</h6>
                    <h3 className="mb-0">{totalDebt.toFixed(2)}</h3>
                    <small className="text-dark">{currency}</small>
                  </div>
                  <div className="bg-dark bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.totalDebts}
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="col-md-3 mb-3">
            <div className="card border-start border-3 border-secondary h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">الدائنون</h6>
                    <h3 className="mb-0">{creditorsCount}</h3>
                  </div>
                  <div className="bg-secondary bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.creditors}
                  </div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="col-md-3 mb-3">
            <div className="card border-start border-3 border-purple h-100">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center">
                  <div>
                    <h6 className="text-muted mb-1">إجمالي الموردين</h6>
                    <h3 className="mb-0">{filteredSuppliers.length}</h3>
                  </div>
                  <div className="bg-purple bg-opacity-10 p-3 rounded" style={{ fontSize: '2rem' }}>
                    {statIcons.totalSuppliers}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* بطاقات أنواع الموردين مع الأيقونات - تظهر فقط البطاقة المطابقة للنوع المحدد */}
      {selectedType && (
        <div className="row mb-4">
          {supplierTypes.map(type => {
            const count = filteredSuppliers.filter(s => s.supplierType === type.value).length;
            const color = getSupplierTypeColor(type.value);
            
            // تظهر فقط إذا كان هذا هو النوع المحدد
            if (type.value === selectedType) {
              return (
                <div className="col-md-3 mb-3" key={type.value}>
                  <div className={`card border-start border-3 border-${color} h-100`}>
                    <div className="card-body">
                      <div className="d-flex justify-content-between align-items-center">
                        <div>
                          <h6 className="text-muted mb-1">{type.label}</h6>
                          <h3 className="mb-0">{count}</h3>
                          <small className="text-muted">{type.label}</small>
                        </div>
                        <div className={`bg-${color} bg-opacity-10 p-3 rounded`} style={{ fontSize: '2rem' }}>
                          {type.icon}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            }
            return null; // لا تظهر باقي البطاقات
          })}
        </div>
      )}

      {/* فلترة البحث */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="row align-items-center">
            <div className="col-md-5 mb-3 mb-md-0">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="🔍 ابحث عن مورد بالاسم، الشركة، الهاتف، أو المواد الموردة..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="form-control"
                />
              </div>
            </div>
            <div className="col-md-4 mb-3 mb-md-0">
              <select
                className="form-select"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
              >
                <option value="">جميع أنواع الموردين</option>
                {supplierTypes.map(type => (
                  <option key={type.value} value={type.value}>
                    {type.icon} {type.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-3">
              <button 
                className="btn btn-outline-secondary w-100"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedType('');
                }}
              >
                <span className="me-2">❌</span>
                مسح الفلاتر
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* أزرار الطباعة */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="d-flex gap-2 flex-wrap">
            <button 
              className="btn btn-primary mb-2"
              onClick={async () => {
                if (suppliers.length === 0) {
                  await showSuccess('لا توجد موردين');
                  return;
                }
                
                const printWindow = window.open('', '_blank');
                const clinicName = settings.clinicName || settings.storeName || settings.shopName || 'عيادة الأسنان';
                
                printWindow.document.write(`
                  <!DOCTYPE html>
                  <html dir="rtl" lang="ar">
                  <head>
                    <meta charset="UTF-8">
                    <title>تقرير إجمالي المشتريات والديون</title>
                    <style>
                      body { font-family: Arial, Tahoma; padding: 20px; direction: rtl; }
                      .header { text-align: center; margin-bottom: 30px; }
                      .summary-cards { display: flex; justify-content: space-between; margin-bottom: 30px; flex-wrap: wrap; }
                      .summary-card { flex: 1; min-width: 200px; margin: 10px; padding: 20px; background: #f8f9fa; border-radius: 5px; text-align: center; }
                      table { width: 100%; border-collapse: collapse; }
                      th, td { border: 1px solid #ddd; padding: 8px; text-align: right; }
                      th { background-color: #f2f2f2; }
                    </style>
                  </head>
                  <body>
                    <div class="header">
                      <h2>${clinicName}</h2>
                      <h3>تقرير إجمالي المشتريات والديون</h3>
                      <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
                    </div>
                    
                    <div class="summary-cards">
                      <div class="summary-card">
                        <h4>إجمالي المشتريات</h4>
                        <h3>${totalPurchases.toFixed(2)} ${currency}</h3>
                      </div>
                      <div class="summary-card">
                        <h4>إجمالي الديون</h4>
                        <h3 style="color: #dc3545">${totalDebt.toFixed(2)} ${currency}</h3>
                      </div>
                      <div class="summary-card">
                        <h4>عدد الموردين</h4>
                        <h3>${suppliers.length}</h3>
                      </div>
                    </div>
                    
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>اسم المورد</th>
                          <th>النوع</th>
                          <th>إجمالي المشتريات</th>
                          <th>الرصيد الحالي</th>
                          <th>الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${suppliers.map((supplier, index) => {
                          const status = getBalanceStatus(supplier.balance || 0);
                          return `
                            <tr>
                              <td>${index + 1}</td>
                              <td>${supplier.name}</td>
                              <td>${getSupplierTypeLabel(supplier.supplierType)}</td>
                              <td>${(supplier.totalPurchases || 0).toFixed(2)} ${currency}</td>
                              <td>${(supplier.balance || 0).toFixed(2)} ${currency}</td>
                              <td style="color: ${status.class === 'danger' ? '#dc3545' : 
                                status.class === 'success' ? '#28a745' : '#6c757d'}">
                                ${status.text}
                              </td>
                            </tr>
                          `;
                        }).join('')}
                      </tbody>
                    </table>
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
              }}
            >
              <span className="me-2">🖨️</span>
              طباعة تقرير إجمالي المشتريات والديون
            </button>
            
            <button 
              className="btn btn-success mb-2"
              onClick={() => {
                // طباعة جميع الموردين النشطين
                const activeSuppliers = suppliers.filter(s => s.isActive);
                if (activeSuppliers.length === 0) {
                  showSuccess('لا توجد موردين نشطين');
                  return;
                }
                
                const printWindow = window.open('', '_blank');
                const clinicName = settings.clinicName || settings.storeName || settings.shopName || 'عيادة الأسنان';
                
                printWindow.document.write(`
                  <!DOCTYPE html>
                  <html dir="rtl" lang="ar">
                  <head>
                    <meta charset="UTF-8">
                    <title>قائمة الموردين النشطين</title>
                    <style>
                      body { font-family: Arial, Tahoma; padding: 20px; direction: rtl; }
                      .header { text-align: center; margin-bottom: 30px; }
                      table { width: 100%; border-collapse: collapse; }
                      th, td { border: 1px solid #ddd; padding: 8px; text-align: right; }
                      th { background-color: #f2f2f2; }
                    </style>
                  </head>
                  <body>
                    <div class="header">
                      <h2>${clinicName}</h2>
                      <h3>قائمة الموردين النشطين</h3>
                      <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
                    </div>
                    
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>اسم المورد</th>
                          <th>الهاتف</th>
                          <th>النوع</th>
                          <th>التقييم</th>
                          <th>الرصيد</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${activeSuppliers.map((supplier, index) => `
                          <tr>
                            <td>${index + 1}</td>
                            <td>${supplier.name}</td>
                            <td>${supplier.phone1 || supplier.phone2 || ''}</td>
                            <td>${getSupplierTypeLabel(supplier.supplierType)}</td>
                            <td>${supplier.rating}/5</td>
                            <td>${(supplier.balance || 0).toFixed(2)} ${currency}</td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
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
              }}
            >
              <span className="me-2">👥</span>
              طباعة الموردين النشطين
            </button>
          </div>
        </div>
      </div>

      {/* جدول الموردين */}
      <div className="card">
        <div className="card-header">
          <div className="d-flex justify-content-between align-items-center">
            <h5 className="mb-0">
              <span className="me-2">📋</span>
              قائمة موردي العيادة 
              <span className="badge bg-secondary ms-2">{filteredSuppliers.length}</span>
            </h5>
          </div>
        </div>
        <div className="card-body p-0">
          <div className="table-scroll-container">
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead>
                  <tr>
                    <th width="60">#</th>
                    <th>المورد / الشركة</th>
                    <th width="150">الاتصال</th>
                    <th width="100">النوع</th>
                    <th>المواد/الأجهزة</th>
                    <th width="100">إجمالي الشراء</th>
                    <th width="80">التقييم</th>
                    <th width="100">الرصيد</th>
                    <th width="100">الحالة</th>
                    <th width="200" className="text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSuppliers.map(supplier => {
                    const balanceStatus = getBalanceStatus(supplier.balance);
                    const typeColor = getSupplierTypeColor(supplier.supplierType);
                    const typeIcon = getSupplierTypeIcon(supplier.supplierType);
                    
                    return (
                      <tr 
                        key={supplier.id}
                        className={!supplier.isActive ? 'table-secondary' : ''}
                        style={{
                          opacity: supplier.isActive ? 1 : 0.7
                        }}
                      >
                        <td className="fw-bold text-primary">#{supplier.id}</td>
                        <td>
                          <div>
                            <strong className="d-block">
                              <span className="me-1">👤</span>
                              {supplier.name}
                              {!supplier.isActive && (
                                <span className="badge bg-dark ms-2">غير نشط</span>
                              )}
                            </strong>
                            {supplier.companyName && (
                              <small className="text-muted d-block">
                                <span className="me-1">🏢</span>
                                {supplier.companyName}
                              </small>
                            )}
                            {supplier.contactPerson && (
                              <small className="text-muted d-block">
                                <span className="me-1">👔</span>
                                {supplier.contactPerson}
                              </small>
                            )}
                          </div>
                        </td>
                        <td>
                          <div>
                            {supplier.phone1 && (
                              <div>
                                <span className="me-2">📞</span>
                                <small>{supplier.phone1}</small>
                              </div>
                            )}
                            {supplier.phone2 && (
                              <div>
                                <span className="me-2">📱</span>
                                <small>{supplier.phone2}</small>
                              </div>
                            )}
                            {!supplier.phone1 && !supplier.phone2 && (
                              <small className="text-muted">لا يوجد أرقام</small>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className={`badge bg-${typeColor}`}>
                            {typeIcon} {getSupplierTypeLabel(supplier.supplierType)}
                          </span>
                        </td>
                        <td>
                          <div style={{ maxWidth: '200px' }}>
                            {supplier.materialsSupplied && (
                              <small className="text-muted d-block">
                                <span className="me-1">💊</span>
                                {supplier.materialsSupplied}
                              </small>
                            )}
                            {supplier.equipmentSupplied && (
                              <small className="text-muted d-block">
                                <span className="me-1">🦷</span>
                                {supplier.equipmentSupplied}
                              </small>
                            )}
                            {!supplier.materialsSupplied && !supplier.equipmentSupplied && (
                              <small className="text-muted">لا يوجد تفاصيل</small>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="fw-bold text-success">
                            <span className="me-1">🛒</span>
                            {(supplier.totalPurchases || 0).toFixed(2)} {currency}
                          </span>
                        </td>
                        <td>
                          <div className="d-flex">
                            {getRatingStars(supplier.rating)}
                          </div>
                          <small className="text-muted d-block mt-1">
                            {supplier.rating}/5
                          </small>
                        </td>
                        <td>
                          <span className={`fw-bold ${
                            balanceStatus.class === 'danger' ? 'text-danger' : 
                            balanceStatus.class === 'success' ? 'text-success' : 'text-secondary'
                          }`}>
                            <span className="me-1">💰</span>
                            {(supplier.balance || 0).toFixed(2)} {currency}
                          </span>
                        </td>
                        <td>
                          <span className={`badge bg-${balanceStatus.class}`}>
                            {balanceStatus.icon} {balanceStatus.text}
                          </span>
                        </td>
                        <td>
                          <div className="btn-group btn-group-sm">
                            <button 
                              className="btn btn-outline-warning"
                              onClick={() => editSupplier(supplier)}
                              title="تعديل المورد"
                            >
                              ✏️
                            </button>
                            {(supplier.balance || 0) > 0 && (
                              <button 
                                className="btn btn-outline-success"
                                onClick={() => handlePayment(supplier)}
                                title="تسديد للمورد"
                              >
                                💰
                              </button>
                            )}
                            <button 
                              className="btn btn-outline-info"
                              onClick={() => printSupplierInvoice(supplier)}
                              title="طباعة فاتورة المورد"
                            >
                              🖨️
                            </button>
                            {supplier.phone1 && (
                              <button 
                                className="btn btn-outline-primary"
                                onClick={() => {
                                  window.open(`tel:${supplier.phone1}`, '_self');
                                }}
                                title="الاتصال"
                              >
                                📞
                              </button>
                            )}
                            <button 
                              className="btn btn-outline-danger"
                              onClick={() => deleteSupplier(supplier.id)}
                              title="حذف المورد"
                            >
                              🗑️
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredSuppliers.length === 0 && (
                    <tr>
                      <td colSpan="10" className="text-center py-5">
                        <div className="empty-state">
                          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🚚</div>
                          <h5 className="text-muted">لا توجد موردين</h5>
                          <p className="text-muted mb-3">
                            {searchTerm || selectedType 
                              ? 'لم يتم العثور على موردين تطابق بحثك' 
                              : 'لم تقم بإضافة أي موردين بعد'
                            }
                          </p>
                          <div className="d-flex gap-3 justify-content-center">
                            {!searchTerm && !selectedType && (
                              <button 
                                className="btn btn-primary"
                                onClick={() => setShowModal(true)}
                              >
                                <span className="me-2">➕</span>
                                إضافة أول مورد
                              </button>
                            )}
                            {(searchTerm || selectedType) && (
                              <button 
                                className="btn btn-secondary"
                                onClick={() => {
                                  setSearchTerm('');
                                  setSelectedType('');
                                }}
                              >
                                <span className="me-2">❌</span>
                                مسح البحث
                              </button>
                            )}
                          </div>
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

      {/* Modal إضافة/تعديل مورد */}
      {showModal && (
        <div className="modal-overlay show">
          <div className="modal-content modal-xl">
            <div className="modal-header bg-primary text-white">
              <h5 className="modal-title">
                <span className="me-2">{editingSupplier ? '✏️' : '➕'}</span>
                {editingSupplier ? 'تعديل مورد العيادة' : 'إضافة مورد جديد للعيادة'}
              </h5>
              <button 
                type="button" 
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
              ></button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">👤</span>
                      اسم المورد <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      name="name"
                      className="form-control"
                      value={formData.name}
                      onChange={handleInputChange}
                      required
                      placeholder="أدخل اسم المورد"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">🏢</span>
                      اسم الشركة
                    </label>
                    <input
                      type="text"
                      name="companyName"
                      className="form-control"
                      value={formData.companyName}
                      onChange={handleInputChange}
                      placeholder="اسم الشركة (إن وجد)"
                    />
                  </div>
                </div>
                
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">👔</span>
                      الشخص المسؤول
                    </label>
                    <input
                      type="text"
                      name="contactPerson"
                      className="form-control"
                      value={formData.contactPerson}
                      onChange={handleInputChange}
                      placeholder="اسم الشخص المسؤول عن المبيعات"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">🏷️</span>
                      نوع المورد
                    </label>
                    <select
                      name="supplierType"
                      className="form-select"
                      value={formData.supplierType}
                      onChange={handleInputChange}
                    >
                      {supplierTypes.map(type => (
                        <option key={type.value} value={type.value}>
                          {type.icon} {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                
                <div className="row mb-4">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">📞</span>
                      هاتف 1
                    </label>
                    <input
                      type="tel"
                      name="phone1"
                      className="form-control"
                      value={formData.phone1}
                      onChange={handleInputChange}
                      placeholder="رقم الهاتف الرئيسي"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">📱</span>
                      هاتف 2
                    </label>
                    <input
                      type="tel"
                      name="phone2"
                      className="form-control"
                      value={formData.phone2}
                      onChange={handleInputChange}
                      placeholder="رقم هاتف احتياطي"
                    />
                  </div>
                </div>
                
                <div className="row mb-4">
                  <div className="col-md-12 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">📍</span>
                      العنوان
                    </label>
                    <input
                      type="text"
                      name="address"
                      className="form-control"
                      value={formData.address}
                      onChange={handleInputChange}
                      placeholder="عنوان المورد"
                    />
                  </div>
                </div>
                
                <div className="row mb-4">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">💊</span>
                      المواد الموردة
                    </label>
                    <input
                      type="text"
                      name="materialsSupplied"
                      className="form-control"
                      value={formData.materialsSupplied}
                      onChange={handleInputChange}
                      placeholder="مثال: حشوات تجميلية، مواد تعقيم، أدوات جراحية..."
                    />
                    <small className="text-muted">اذكر المواد الطبية التي يوردها</small>
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">🦷</span>
                      الأجهزة الموردة
                    </label>
                    <input
                      type="text"
                      name="equipmentSupplied"
                      className="form-control"
                      value={formData.equipmentSupplied}
                      onChange={handleInputChange}
                      placeholder="مثال: أجهزة أشعة، كراسي أسنان، أجهزة تعقيم..."
                    />
                    <small className="text-muted">اذكر الأجهزة الطبية التي يوردها</small>
                  </div>
                </div>
                
                <div className="row mb-4">
                  <div className="col-md-4 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">🛒</span>
                      إجمالي المشتريات ({currency})
                    </label>
                    <input
                      type="number"
                      name="totalPurchases"
                      className="form-control"
                      value={formData.totalPurchases}
                      onChange={handleInputChange}
                      step="0.01"
                      placeholder="0.00"
                    />
                    <small className="text-muted">إجمالي المشتريات من هذا المورد</small>
                  </div>
                  <div className="col-md-4 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">💰</span>
                      الرصيد الحالي ({currency})
                    </label>
                    <input
                      type="number"
                      name="balance"
                      className="form-control"
                      value={formData.balance}
                      onChange={handleInputChange}
                      step="0.01"
                      placeholder="0.00"
                    />
                    <small className="text-muted">
                      قيمة موجبة = المورد مدين لنا (غير خالص)<br/>
                      قيمة سالبة = لدينا رصيد عند المورد<br/>
                      صفر = الحساب خالص
                    </small>
                  </div>
                  <div className="col-md-4 mb-3">
                    <label className="form-label fw-bold">
                      <span className="me-2">⭐</span>
                      التقييم (1-5)
                    </label>
                    <select
                      name="rating"
                      className="form-select"
                      value={formData.rating}
                      onChange={handleInputChange}
                    >
                      <option value="5">5 - ممتاز ⭐⭐⭐⭐⭐</option>
                      <option value="4">4 - جيد جداً ⭐⭐⭐⭐</option>
                      <option value="3">3 - جيد ⭐⭐⭐</option>
                      <option value="2">2 - مقبول ⭐⭐</option>
                      <option value="1">1 - ضعيف ⭐</option>
                    </select>
                  </div>
                </div>
                
                <div className="mb-4">
                  <label className="form-label fw-bold">
                    <span className="me-2">📝</span>
                    ملاحظات
                  </label>
                  <textarea
                    name="notes"
                    className="form-control"
                    value={formData.notes}
                    onChange={handleInputChange}
                    rows="3"
                    placeholder="ملاحظات إضافية عن المورد..."
                  ></textarea>
                </div>
                
                <div className="mb-4">
                  <div className="form-check form-switch">
                    <input
                      type="checkbox"
                      className="form-check-input"
                      id="isActive"
                      name="isActive"
                      checked={formData.isActive}
                      onChange={handleInputChange}
                    />
                    <label className="form-check-label fw-bold" htmlFor="isActive">
                      <span className="me-2">✅</span>
                      المورد نشط
                    </label>
                  </div>
                </div>
                
                {formData.balance && (
                  <div className={`alert alert-${getBalanceStatus(parseFloat(formData.balance) || 0).class} mt-2`}>
                    {getBalanceStatus(parseFloat(formData.balance) || 0).icon}{' '}
                    الحالة: {getBalanceStatus(parseFloat(formData.balance) || 0).text}
                  </div>
                )}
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
                  <span className="me-2">❌</span>
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary">
                  <span className="me-2">{editingSupplier ? '💾' : '➕'}</span>
                  {editingSupplier ? 'تحديث المورد' : 'إضافة المورد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal تسديد المبلغ */}
      {paymentModal.show && paymentModal.supplier && (
        <div className="modal-overlay show">
          <div className="modal-content modal-md">
            <div className="modal-header bg-success text-white">
              <h5 className="modal-title">
                <span className="me-2">💰</span>
                تسديد للمورد
              </h5>
              <button 
                type="button" 
                className="btn-close btn-close-white"
                onClick={() => setPaymentModal({ show: false, supplier: null })}
              ></button>
            </div>
            <div className="modal-body">
              <div className="mb-4">
                <h5>
                  <span className="me-2">👤</span>
                  المورد: {paymentModal.supplier.name}
                </h5>
                <p className="mb-1">
                  <span className="me-2">💰</span>
                  الرصيد الحالي: <span className="fw-bold text-danger">{(paymentModal.supplier.balance || 0).toFixed(2)} {currency}</span>
                </p>
                {paymentModal.supplier.companyName && (
                  <p className="mb-1">
                    <span className="me-2">🏢</span>
                    الشركة: {paymentModal.supplier.companyName}
                  </p>
                )}
              </div>
              
              <div className="mb-3">
                <label className="form-label fw-bold">
                  <span className="me-2">💵</span>
                  مبلغ التسديد ({currency})
                </label>
                <input
                  type="number"
                  className="form-control"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  placeholder="أدخل المبلغ"
                  step="0.01"
                  min="0.01"
                  max={paymentModal.supplier.balance || 0}
                />
                <small className="text-muted">الحد الأقصى: {(paymentModal.supplier.balance || 0).toFixed(2)} {currency}</small>
              </div>
              
              <div className="mb-3">
                <label className="form-label fw-bold">
                  <span className="me-2">💳</span>
                  طريقة الدفع
                </label>
                <select
                  className="form-select"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  {paymentMethods.map(method => (
                    <option key={method.value} value={method.value}>
                      {method.icon} {method.label}
                    </option>
                  ))}
                </select>
              </div>
              
              <div className="mb-3">
                <label className="form-label fw-bold">
                  <span className="me-2">📝</span>
                  ملاحظات
                </label>
                <textarea
                  className="form-control"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  rows="3"
                  placeholder="ملاحظات إضافية..."
                ></textarea>
              </div>
            </div>
            <div className="modal-footer">
              <button 
                type="button" 
                className="btn btn-secondary"
                onClick={() => setPaymentModal({ show: false, supplier: null })}
              >
                <span className="me-2">❌</span>
                إلغاء
              </button>
              <button 
                type="button" 
                className="btn btn-success"
                onClick={processPayment}
              >
                <span className="me-2">✅</span>
                تأكيد التسديد
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Suppliers;