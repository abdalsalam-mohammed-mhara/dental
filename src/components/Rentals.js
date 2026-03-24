import React, { useState, useEffect, useCallback } from 'react';
import { 
  getAssets, 
  addAsset, 
  updateAsset, 
  deleteAsset, 
  getAssetCategories, 
  getSuppliers, 
  getEmployees,
  getBranches,
  getMaintenanceLogs,
  addMaintenanceLog,
  updateMaintenanceLog,
  getSettings,
  getExpenses
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';

const Assets = ({ user }) => {
  const { activeBranch } = useBranch();
  const { showSuccess, showError, showConfirm, showDeleteConfirm } = useModal();
  const [assets, setAssets] = useState([]);
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [branches, setBranches] = useState([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState([]);
  const [settings, setSettings] = useState({});
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('active');
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showSaleModal, setShowSaleModal] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(20);
  const [maintenanceHistory, setMaintenanceHistory] = useState([]);
  const [showMaintenanceHistory, setShowMaintenanceHistory] = useState(false);
  const [maintenanceSearchDate, setMaintenanceSearchDate] = useState('');
  const [showCompleteMaintenance, setShowCompleteMaintenance] = useState(false);
  const [selectedMaintenanceLog, setSelectedMaintenanceLog] = useState(null);
  const [completionData, setCompletionData] = useState({
    completionDate: new Date().toISOString().split('T')[0],
    actualCost: 0,
    workDone: '',
    notes: ''
  });

  // أنواع الأصول
  const assetTypes = [
    { value: 'equipment', label: 'معدات' },
    { value: 'furniture', label: 'أثاث' },
    { value: 'vehicle', label: 'مركبة' },
    { value: 'property', label: 'عقار' },
    { value: 'technology', label: 'تكنولوجيا' },
    { value: 'machinery', label: 'آلات' },
    { value: 'tools', label: 'أدوات' },
    { value: 'intellectual', label: 'ملكية فكرية' },
    { value: 'financial', label: 'مالي' },
    { value: 'other', label: 'أخرى' }
  ];

  // حالات الأصول
  const assetStatuses = [
    { value: 'active', label: 'نشط', color: 'success' },
    { value: 'inactive', label: 'غير نشط', color: 'secondary' },
    { value: 'maintenance', label: 'تحت الصيانة', color: 'warning' },
    { value: 'damaged', label: 'تالف', color: 'danger' },
    { value: 'disposed', label: 'مستبعد', color: 'dark' },
    { value: 'sold', label: 'مباع', color: 'info' },
    { value: 'leased', label: 'مؤجر', color: 'primary' },
    { value: 'lost', label: 'مفقود', color: 'danger' },
    { value: 'transferred', label: 'منقول', color: 'secondary' }
  ];

  // بيانات النموذج
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    categoryId: '',
    type: 'equipment',
    description: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    purchasePrice: 0,
    status: 'active',
    branchId: '',
    notes: ''
  });

  const [maintenanceData, setMaintenanceData] = useState({
    assetId: '',
    maintenanceDate: new Date().toISOString().split('T')[0],
    maintenanceType: 'preventive',
    description: '',
    cost: 0,
    performedBy: '',
    nextMaintenanceDate: '',
    notes: ''
  });

  const [transferData, setTransferData] = useState({
    assetId: '',
    fromBranchId: '',
    toBranchId: '',
    transferDate: new Date().toISOString().split('T')[0],
    reason: '',
    transferredBy: '',
    notes: ''
  });

  const [saleData, setSaleData] = useState({
    assetId: '',
    saleDate: new Date().toISOString().split('T')[0],
    salePrice: 0,
    buyerName: '',
    buyerContact: '',
    saleNotes: '',
    soldBy: ''
  });

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [
        assetsData,
        categoriesData,
        suppliersData,
        employeesData,
        branchesData,
        logsData,
        settingsData,
        expensesData
      ] = await Promise.all([
        getAssets(activeBranch?.id),
        getAssetCategories(),
        getSuppliers(),
        getEmployees(),
        getBranches(),
        getMaintenanceLogs(),
        getSettings(),
        getExpenses()
      ]);
      
      setAssets(assetsData || []);
      setCategories(categoriesData || []);
      setSuppliers(suppliersData || []);
      setEmployees(employeesData || []);
      setBranches(branchesData || []);
      setMaintenanceLogs(logsData || []);
      setSettings(settingsData || {});
      setExpenses(expensesData || []);
    } catch (error) {
      console.error('Error loading assets:', error);
      await showError('حدث خطأ أثناء تحميل بيانات الأصول');
    } finally {
      setLoading(false);
    }
  }, [activeBranch?.id, showError]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const generateAssetCode = () => {
    const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 5; i++) {
      result += characters.charAt(Math.floor(Math.random() * characters.length));
    }
    return result;
  };

  const handleAddAsset = async () => {
    try {
      if (!formData.name) {
        await showError('يرجى إدخال اسم الأصل');
        return;
      }

      if (!formData.purchasePrice || formData.purchasePrice <= 0) {
        await showError('يرجى إدخال سعر شراء صحيح');
        return;
      }

      const assetCode = formData.code || generateAssetCode();
      const newAsset = {
        ...formData,
        code: assetCode,
        branchId: activeBranch?.id || 'main',
        createdAt: new Date().toISOString(),
        createdBy: user?.id || 'system',
        currentValue: formData.purchasePrice,
        transferred: false,
        originalAssetId: null
      };

      await addAsset(newAsset);
      await loadData();
      setShowAddModal(false);
      resetForm();
      await showSuccess('تم إضافة الأصل بنجاح!');
    } catch (error) {
      console.error('Error adding asset:', error);
      await showError('حدث خطأ أثناء إضافة الأصل');
    }
  };

  const handleEditAsset = async () => {
    try {
      if (!formData.name) {
        await showError('يرجى إدخال اسم الأصل');
        return;
      }

      if (!formData.purchasePrice || formData.purchasePrice <= 0) {
        await showError('يرجى إدخال سعر شراء صحيح');
        return;
      }

      const updatedAsset = {
        ...selectedAsset,
        ...formData,
        updatedAt: new Date().toISOString(),
        updatedBy: user?.id || 'system'
      };

      await updateAsset(selectedAsset.id, updatedAsset);
      await loadData();
      setShowEditModal(false);
      resetForm();
      await showSuccess('تم تحديث الأصل بنجاح!');
    } catch (error) {
      console.error('Error updating asset:', error);
      await showError('حدث خطأ أثناء تحديث الأصل');
    }
  };

  const handleDeleteAsset = async (assetId) => {
    const confirmed = await showDeleteConfirm('هل أنت متأكد من حذف هذا الأصل؟');
    if (confirmed) {
      try {
        await deleteAsset(assetId);
        await loadData();
        await showSuccess('تم حذف الأصل بنجاح!');
      } catch (error) {
        console.error('Error deleting asset:', error);
        await showError('حدث خطأ أثناء حذف الأصل');
      }
    }
  };

  const handleAddMaintenance = async () => {
    try {
      if (!maintenanceData.description || !maintenanceData.maintenanceDate) {
        await showError('يرجى إدخال وصف الصيانة والتاريخ');
        return;
      }

      const newMaintenance = {
        ...maintenanceData,
        assetId: selectedAsset.id,
        performedBy: maintenanceData.performedBy || user?.id || 'system',
        createdAt: new Date().toISOString(),
        createdBy: user?.id || 'system',
        status: 'in_progress',
        completed: false
      };

      await addMaintenanceLog(newMaintenance);
      
      // تحديث حالة الأصل إلى تحت الصيانة
      await updateAsset(selectedAsset.id, {
        ...selectedAsset,
        status: 'maintenance'
      });

      await loadData();
      setShowMaintenanceModal(false);
      setMaintenanceData({
        assetId: '',
        maintenanceDate: new Date().toISOString().split('T')[0],
        maintenanceType: 'preventive',
        description: '',
        cost: 0,
        performedBy: '',
        nextMaintenanceDate: '',
        notes: ''
      });
      await showSuccess('تم إضافة سجل الصيانة بنجاح!');
    } catch (error) {
      console.error('Error adding maintenance:', error);
      await showError('حدث خطأ أثناء إضافة سجل الصيانة');
    }
  };

  const handleCompleteMaintenance = async () => {
    try {
      if (!completionData.workDone) {
        await showError('يرجى إدخال وصف العمل المنجز');
        return;
      }

      // تحديث سجل الصيانة
      const updatedLog = {
        ...selectedMaintenanceLog,
        completed: true,
        status: 'completed',
        completionDate: completionData.completionDate,
        actualCost: completionData.actualCost,
        workDone: completionData.workDone,
        completionNotes: completionData.notes,
        completedBy: user?.id || 'system'
      };

      await updateMaintenanceLog(selectedMaintenanceLog.id, updatedLog);

      // تحديث حالة الأصل إلى نشط
      await updateAsset(selectedAsset.id, {
        ...selectedAsset,
        status: 'active'
      });

      await loadData();
      setShowCompleteMaintenance(false);
      setCompletionData({
        completionDate: new Date().toISOString().split('T')[0],
        actualCost: 0,
        workDone: '',
        notes: ''
      });
      
      // تحديث سجل الصيانة المعروض
      const history = getAssetMaintenanceHistory(selectedAsset.id);
      setMaintenanceHistory(history);
      
      await showSuccess('تم إنهاء الصيانة بنجاح!');
    } catch (error) {
      console.error('Error completing maintenance:', error);
      await showError('حدث خطأ أثناء إنهاء الصيانة');
    }
  };

  const handleTransferAsset = async () => {
    try {
      if (!transferData.toBranchId || !transferData.reason) {
        await showError('يرجى إدخال الفرع الهدف وسبب النقل');
        return;
      }

      // إنشاء أصل جديد في الفرع الجديد
      const newAssetCode = generateAssetCode();
      const targetBranchName = getBranchName(transferData.toBranchId);
      const newAsset = {
        ...selectedAsset,
        id: Date.now().toString(),
        code: newAssetCode,
        branchId: transferData.toBranchId,
        status: 'active',
        transferred: false,
        originalAssetId: selectedAsset.id,
        createdAt: new Date().toISOString(),
        createdBy: user?.id || 'system',
        transferNotes: transferData.notes,
        transferDate: transferData.transferDate,
        transferredBy: transferData.transferredBy
      };

      await addAsset(newAsset);

      // تحديث الأصل القديم ليصبح "منقول"
      await updateAsset(selectedAsset.id, {
        ...selectedAsset,
        status: 'transferred',
        transferred: true,
        transferredTo: transferData.toBranchId,
        transferDate: transferData.transferDate,
        transferNotes: `منقول إلى ${targetBranchName} - ${transferData.reason}`
      });

      await loadData();
      setShowTransferModal(false);
      setTransferData({
        assetId: '',
        fromBranchId: '',
        toBranchId: '',
        transferDate: new Date().toISOString().split('T')[0],
        reason: '',
        transferredBy: '',
        notes: ''
      });
      await showSuccess('تم نقل الأصل بنجاح!');
    } catch (error) {
      console.error('Error transferring asset:', error);
      await showError('حدث خطأ أثناء نقل الأصل');
    }
  };

  const handleSellAsset = async () => {
    try {
      if (!saleData.salePrice || saleData.salePrice <= 0) {
        await showError('يرجى إدخال سعر البيع');
        return;
      }

      if (!saleData.buyerName) {
        await showError('يرجى إدخال اسم المشتري');
        return;
      }

      await updateAsset(selectedAsset.id, {
        ...selectedAsset,
        status: 'sold',
        saleDate: saleData.saleDate,
        salePrice: saleData.salePrice,
        buyerName: saleData.buyerName,
        buyerContact: saleData.buyerContact,
        saleNotes: saleData.saleNotes,
        soldBy: saleData.soldBy || user?.id || 'system',
        soldAt: new Date().toISOString()
      });

      await loadData();
      setShowSaleModal(false);
      setSaleData({
        assetId: '',
        saleDate: new Date().toISOString().split('T')[0],
        salePrice: 0,
        buyerName: '',
        buyerContact: '',
        saleNotes: '',
        soldBy: ''
      });
      await showSuccess('تم بيع الأصل بنجاح!');
    } catch (error) {
      console.error('Error selling asset:', error);
      await showError('حدث خطأ أثناء بيع الأصل');
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      code: '',
      categoryId: '',
      type: 'equipment',
      description: '',
      purchaseDate: new Date().toISOString().split('T')[0],
      purchasePrice: 0,
      status: 'active',
      branchId: '',
      notes: ''
    });
  };

  const getAssetMaintenanceHistory = (assetId) => {
    return maintenanceLogs
      .filter(log => log.assetId === assetId)
      .sort((a, b) => new Date(b.maintenanceDate) - new Date(a.maintenanceDate));
  };

  const getCategoryName = (categoryId) => {
    const category = categories.find(c => c.id === categoryId);
    return category ? category.name : 'غير مصنف';
  };

  const getBranchName = (branchId) => {
    const branch = branches.find(b => b.id === branchId);
    return branch ? branch.name : 'الفرع الرئيسي';
  };

  const getEmployeeName = (employeeId) => {
    const employee = employees.find(e => e.id === employeeId);
    return employee ? employee.name : 'غير معين';
  };

  const getSupplierName = (supplierId) => {
    const supplier = suppliers.find(s => s.id === supplierId);
    return supplier ? supplier.name : 'غير معروف';
  };

  const getStatusBadge = (status, asset = null) => {
    const statusObj = assetStatuses.find(s => s.value === status);
    if (!statusObj) return <span className="badge bg-secondary">{status}</span>;
    
    // إذا كانت الحالة "منقول" وهناك معلومات عن الفرع المنقول إليه
    if (status === 'transferred' && asset && asset.transferredTo) {
      return <span className={`badge bg-${statusObj.color}`}>
        {statusObj.label} - {getBranchName(asset.transferredTo)}
      </span>;
    }
    
    return <span className={`badge bg-${statusObj.color}`}>{statusObj.label}</span>;
  };

  const getTypeBadge = (type) => {
    const typeObj = assetTypes.find(t => t.value === type);
    return typeObj ? <span className="badge bg-info">{typeObj.label}</span> : <span className="badge bg-secondary">{type}</span>;
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('ar-SA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('ar-SA', {
      minimumFractionDigits: 2
    }).format(amount || 0) + ' د.ل';
  };

  const filteredAssets = assets.filter(asset => {
    const matchesSearch = asset.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         asset.code?.includes(searchTerm) ||
                         asset.description?.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesCategory = categoryFilter === 'all' || asset.categoryId === categoryFilter;
    const matchesStatus = statusFilter === 'all' || asset.status === statusFilter;
    
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const sortedAssets = [...filteredAssets].sort((a, b) => {
    let aValue, bValue;
    
    switch (sortBy) {
      case 'name':
        aValue = a.name || '';
        bValue = b.name || '';
        break;
      case 'purchasePrice':
        aValue = a.purchasePrice || 0;
        bValue = b.purchasePrice || 0;
        break;
      case 'purchaseDate':
        aValue = new Date(a.purchaseDate || 0);
        bValue = new Date(b.purchaseDate || 0);
        break;
      default:
        aValue = new Date(a.createdAt || 0);
        bValue = new Date(b.createdAt || 0);
    }
    
    if (sortOrder === 'asc') {
      return aValue > bValue ? 1 : -1;
    } else {
      return aValue < bValue ? 1 : -1;
    }
  });

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentAssets = sortedAssets.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(sortedAssets.length / itemsPerPage);

  const generateAssetReport = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'النظام';
    const currentDate = new Date().toLocaleDateString('ar-SA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long'
    });

    const reportAssets = sortedAssets;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>تقرير الأصول - ${currentDate}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; direction: rtl; background: #fff; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 3px solid #2c3e50; padding-bottom: 20px; }
          .header h1 { color: #2c3e50; margin-bottom: 10px; }
          .header h2 { color: #7f8c8d; margin-bottom: 20px; }
          .header p { margin: 5px 0; }
          .summary { background: #f8f9fa; padding: 20px; border-radius: 10px; margin-bottom: 30px; }
          .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 15px; }
          .summary-item { background: white; padding: 15px; border-radius: 8px; text-align: center; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
          .summary-item .label { color: #7f8c8d; font-size: 14px; margin-bottom: 5px; }
          .summary-item .value { font-size: 18px; font-weight: bold; color: #2c3e50; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
          th, td { border: 1px solid #ddd; padding: 10px; text-align: right; }
          th { background: #34495e; color: white; font-weight: bold; }
          tr:nth-child(even) { background: #f8f9fa; }
          .status-active { color: #27ae60; font-weight: bold; }
          .status-maintenance { color: #f39c12; font-weight: bold; }
          .status-inactive { color: #7f8c8d; font-weight: bold; }
          .status-sold { color: #3498db; font-weight: bold; }
          .status-transferred { color: #9b59b6; font-weight: bold; }
          .footer { margin-top: 40px; text-align: center; color: #7f8c8d; font-size: 14px; border-top: 1px solid #ddd; padding-top: 20px; }
          @media print {
            body { margin: 0; padding: 10px; }
            @page { margin: 0.5cm; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>تقرير الأصول</h2>
          <p>تاريخ التقرير: ${currentDate}</p>
          <p>نتيجة البحث: ${searchTerm || 'جميع الأصول'}</p>
          <p>عدد الأصول: ${reportAssets.length} أصل</p>
        </div>
        
        <div class="summary">
          <div class="summary-grid">
            <div class="summary-item">
              <div class="label">إجمالي الأصول</div>
              <div class="value">${reportAssets.filter(a => a.status === 'active' || a.status === 'maintenance').length}</div>
            </div>
            <div class="summary-item">
              <div class="label">الأصول النشطة</div>
              <div class="value">${reportAssets.filter(a => a.status === 'active').length}</div>
            </div>
            <div class="summary-item">
              <div class="label">الأصول المباعة</div>
              <div class="value">${reportAssets.filter(a => a.status === 'sold').length}</div>
            </div>
            <div class="summary-item">
              <div class="label">قيمة الأصول الشرائية</div>
              <div class="value">${new Intl.NumberFormat('ar-SA', { minimumFractionDigits: 2 }).format(reportAssets.filter(a => a.status === 'active' || a.status === 'maintenance').reduce((sum, asset) => sum + (asset.purchasePrice || 0), 0))} د.ل</div>
            </div>
          </div>
        </div>
        
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>اسم الأصل</th>
              <th>الكود</th>
              <th>النوع</th>
              <th>تاريخ الشراء</th>
              <th>سعر الشراء</th>
              <th>الحالة</th>
              <th>الموقع</th>
            </tr>
          </thead>
          <tbody>
            ${reportAssets.map((asset, index) => {
              return `
                <tr>
                  <td>${index + 1}</td>
                  <td><strong>${asset.name || 'بدون اسم'}</strong></td>
                  <td>${asset.code || '-'}</td>
                  <td>${assetTypes.find(t => t.value === asset.type)?.label || asset.type}</td>
                  <td>${formatDate(asset.purchaseDate)}</td>
                  <td>${formatCurrency(asset.purchasePrice)}</td>
                  <td class="status-${asset.status}">${assetStatuses.find(s => s.value === asset.status)?.label || asset.status}${asset.status === 'transferred' && asset.transferredTo ? ' - ' + getBranchName(asset.transferredTo) : ''}</td>
                  <td>${getBranchName(asset.branchId)}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
        
        <div class="footer">
          <p>تم إنشاء هذا التقرير بواسطة نظام إدارة الأصول</p>
          <p>تاريخ الطباعة: ${new Date().toLocaleDateString('ar-SA', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          })}</p>
        </div>
        
        <div class="no-print" style="margin-top: 30px; text-align: center;">
          <button onclick="window.print()" style="padding: 10px 20px; background: #34495e; color: white; border: none; border-radius: 5px; cursor: pointer; margin: 5px;">
            طباعة التقرير
          </button>
          <button onclick="window.close()" style="padding: 10px 20px; background: #7f8c8d; color: white; border: none; border-radius: 5px; cursor: pointer; margin: 5px;">
            إغلاق النافذة
          </button>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const printAsset = (asset) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة.');
      return;
    }

    const clinicName = settings.clinicName || settings.storeName || 'النظام';
    const currentDate = new Date().toLocaleDateString('ar-SA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long'
    });

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>بطاقة الأصل - ${asset.code}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 20px; direction: rtl; background: #fff; }
          .header { text-align: center; margin-bottom: 30px; border-bottom: 3px solid #2c3e50; padding-bottom: 20px; }
          .header h1 { color: #2c3e50; margin-bottom: 5px; }
          .header h2 { color: #7f8c8d; margin-bottom: 10px; }
          .asset-info { width: 100%; border-collapse: collapse; margin-top: 20px; }
          .asset-info td { border: 1px solid #ddd; padding: 10px; }
          .asset-info td:first-child { background: #f8f9fa; font-weight: bold; width: 30%; }
          .footer { margin-top: 40px; text-align: center; color: #7f8c8d; font-size: 14px; border-top: 1px solid #ddd; padding-top: 20px; }
          @media print {
            body { margin: 0; padding: 10px; }
            @page { margin: 0.5cm; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>بطاقة الأصل</h2>
          <p>تاريخ الطباعة: ${currentDate}</p>
        </div>
        
        <table class="asset-info">
          <tr>
            <td>اسم الأصل:</td>
            <td>${asset.name || 'بدون اسم'}</td>
          </tr>
          <tr>
            <td>كود الأصل:</td>
            <td><strong>${asset.code || '-'}</strong></td>
          </tr>
          <tr>
            <td>نوع الأصل:</td>
            <td>${assetTypes.find(t => t.value === asset.type)?.label || asset.type}</td>
          </tr>
          <tr>
            <td>تاريخ الشراء:</td>
            <td>${formatDate(asset.purchaseDate)}</td>
          </tr>
          <tr>
            <td>سعر الشراء:</td>
            <td><strong>${formatCurrency(asset.purchasePrice)}</strong></td>
          </tr>
          <tr>
            <td>الحالة:</td>
            <td>${assetStatuses.find(s => s.value === asset.status)?.label || asset.status}${asset.status === 'transferred' && asset.transferredTo ? ' - ' + getBranchName(asset.transferredTo) : ''}</td>
          </tr>
          <tr>
            <td>الموقع:</td>
            <td>${getBranchName(asset.branchId)}</td>
          </tr>
          ${asset.description ? `
          <tr>
            <td>الوصف:</td>
            <td>${asset.description}</td>
          </tr>
          ` : ''}
          ${asset.notes ? `
          <tr>
            <td>ملاحظات:</td>
            <td>${asset.notes}</td>
          </tr>
          ` : ''}
        </table>
        
        <div class="footer">
          <p>تم إنشاء هذه البطاقة بواسطة نظام إدارة الأصول</p>
        </div>
        
        <div class="no-print" style="margin-top: 30px; text-align: center;">
          <button onclick="window.print()" style="padding: 10px 20px; background: #34495e; color: white; border: none; border-radius: 5px; cursor: pointer; margin: 5px;">
            طباعة البطاقة
          </button>
          <button onclick="window.close()" style="padding: 10px 20px; background: #7f8c8d; color: white; border: none; border-radius: 5px; cursor: pointer; margin: 5px;">
            إغلاق النافذة
          </button>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const getTotalSales = () => {
    return assets
      .filter(asset => asset.status === 'sold' && asset.salePrice)
      .reduce((sum, asset) => sum + (asset.salePrice || 0), 0);
  };

  const getSoldAssetsCount = () => {
    return assets.filter(asset => asset.status === 'sold').length;
  };

  const getTotalAssetsCount = () => {
    return assets.filter(asset => asset.status === 'active' || asset.status === 'maintenance').length;
  };

  const getTotalPurchaseValue = () => {
    return assets
      .filter(asset => asset.status === 'active' || asset.status === 'maintenance')
      .reduce((sum, asset) => sum + (asset.purchasePrice || 0), 0);
  };

  // فلترة سجلات الصيانة حسب التاريخ
  const filteredMaintenanceHistory = maintenanceSearchDate
    ? maintenanceHistory.filter(log => 
        log.maintenanceDate?.includes(maintenanceSearchDate) || 
        log.completionDate?.includes(maintenanceSearchDate)
      )
    : maintenanceHistory;

  if (loading) {
    return (
      <div className="page-container">
        <div className="text-center py-5">
          <div className="spinner-border text-primary" style={{ width: '3rem', height: '3rem' }} role="status">
            <span className="visually-hidden">جاري التحميل...</span>
          </div>
          <p className="mt-3 fs-5">جاري تحميل بيانات الأصول...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-building me-2"></i>إدارة الأصول</h1>
          <p>إدارة وتتبع جميع أصول المؤسسة بشكل احترافي</p>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-primary" onClick={() => {
            resetForm();
            setShowAddModal(true);
          }}>
            <i className="fas fa-plus me-2"></i>إضافة أصل جديد
          </button>
          <button className="btn btn-success" onClick={generateAssetReport}>
            <i className="fas fa-file-excel me-2"></i>تقرير الأصول
          </button>
        </div>
      </div>

      {/* إحصائيات الأصول */}
      <div className="row mb-4">
        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{ background: 'linear-gradient(135deg, #2c3e50, #34495e)', minHeight: '120px' }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginLeft: '15px', color: '#fff' }}>
                <i className="fas fa-building"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '28px', fontWeight: 'bold', color: '#fff' }}>
                  {getTotalAssetsCount()}
                </div>
                <div className="stat-label" style={{ color: '#bdc3c7' }}>إجمالي الأصول</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{ background: 'linear-gradient(135deg, #27ae60, #2ecc71)', minHeight: '120px' }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginLeft: '15px', color: '#fff' }}>
                <i className="fas fa-check-circle"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '28px', fontWeight: 'bold', color: '#fff' }}>
                  {assets.filter(a => a.status === 'active').length}
                </div>
                <div className="stat-label" style={{ color: '#d5f4e6' }}>أصول نشطة</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{ background: 'linear-gradient(135deg, #e74c3c, #c0392b)', minHeight: '120px' }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginLeft: '15px', color: '#fff' }}>
                <i className="fas fa-coins"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '22px', fontWeight: 'bold', color: '#fff' }}>
                  {formatCurrency(getTotalPurchaseValue())}
                </div>
                <div className="stat-label" style={{ color: '#fadbd8' }}>قيمة الأصول الشرائية</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="col-lg-3 col-md-6 mb-3">
          <div className="stat-card" style={{ background: 'linear-gradient(135deg, #9b59b6, #8e44ad)', minHeight: '120px' }}>
            <div className="d-flex align-items-center">
              <div className="stat-icon" style={{ fontSize: '30px', marginLeft: '15px', color: '#fff' }}>
                <i className="fas fa-dollar-sign"></i>
              </div>
              <div>
                <div className="stat-value" style={{ fontSize: '22px', fontWeight: 'bold', color: '#fff' }}>
                  {formatCurrency(getTotalSales())}
                </div>
                <div className="stat-label" style={{ color: '#e8daef' }}>إجمالي المبيعات</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* فلاتر البحث والتصفية */}
      <div className="card mb-4">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-filter me-2"></i>
            البحث والتصفية
          </h5>
        </div>
        <div className="card-body">
          <div className="row g-3">
            <div className="col-md-4">
              <input
                type="text"
                className="form-control"
                placeholder="بحث باسم الأصل، الكود..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="col-md-4">
              <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">جميع الحالات</option>
                {assetStatuses.map(status => (
                  <option key={status.value} value={status.value}>{status.label}</option>
                ))}
              </select>
            </div>
            <div className="col-md-4">
              <select className="form-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="createdAt">ترتيب حسب الإضافة</option>
                <option value="name">ترتيب حسب الاسم</option>
                <option value="purchasePrice">ترتيب حسب سعر الشراء</option>
                <option value="purchaseDate">ترتيب حسب تاريخ الشراء</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* جدول الأصول */}
      <div className="card">
        <div className="card-header d-flex justify-content-between align-items-center">
          <h5 className="mb-0">
            <i className="fas fa-list me-2"></i>
            قائمة الأصول ({filteredAssets.length})
          </h5>
          <div className="d-flex gap-2">
            <button className="btn btn-sm btn-outline-secondary" onClick={() => setCurrentPage(Math.max(1, currentPage - 1))} disabled={currentPage === 1}>
              <i className="fas fa-chevron-right"></i>
            </button>
            <span className="align-self-center">صفحة {currentPage} من {totalPages}</span>
            <button className="btn btn-sm btn-outline-secondary" onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage === totalPages}>
              <i className="fas fa-chevron-left"></i>
            </button>
          </div>
        </div>
        <div className="card-body p-0">
          <div className="table-responsive" style={{ maxHeight: '600px' }}>
            <table className="table table-hover mb-0">
              <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: '#f8f9fa' }}>
                <tr>
                  <th>#</th>
                  <th>اسم الأصل</th>
                  <th>الكود</th>
                  <th>النوع</th>
                  <th>تاريخ الشراء</th>
                  <th>سعر الشراء</th>
                  <th>الحالة</th>
                  <th>الموقع</th>
                  <th className="text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody>
                {currentAssets.map((asset, index) => {
                  return (
                    <tr key={asset.id} className={asset.status === 'maintenance' ? 'table-warning' : asset.status === 'damaged' ? 'table-danger' : asset.status === 'sold' ? 'table-info' : asset.status === 'transferred' ? 'table-secondary' : ''}>
                      <td className="fw-bold">{(currentPage - 1) * itemsPerPage + index + 1}</td>
                      <td>
                        <div className="d-flex align-items-center">
                          <div className="me-3" style={{ width: '40px', height: '40px', borderRadius: '8px', background: '#3498db', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white' }}>
                            <i className="fas fa-box"></i>
                          </div>
                          <div>
                            <strong>{asset.name}</strong>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="badge bg-dark">{asset.code}</span>
                      </td>
                      <td>{getTypeBadge(asset.type)}</td>
                      <td>{formatDate(asset.purchaseDate)}</td>
                      <td className="fw-bold">{formatCurrency(asset.purchasePrice)}</td>
                      <td>{getStatusBadge(asset.status, asset)}</td>
                      <td>{getBranchName(asset.branchId)}</td>
                      <td>
                        <div className="d-flex flex-column align-items-center gap-1">
                          <div className="d-flex gap-1 mb-1">
                            <button
                              className="btn btn-info btn-sm"
                              onClick={() => {
                                setSelectedAsset(asset);
                                setShowDetailsModal(true);
                              }}
                              title="عرض التفاصيل"
                            >
                              <i className="fas fa-eye"></i>
                            </button>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => printAsset(asset)}
                              title="طباعة"
                            >
                              <i className="fas fa-print"></i>
                            </button>
                            <button
                              className="btn btn-primary btn-sm position-relative"
                              onClick={() => {
                                setSelectedAsset(asset);
                                const history = getAssetMaintenanceHistory(asset.id);
                                setMaintenanceHistory(history);
                                setMaintenanceSearchDate('');
                                setShowMaintenanceHistory(true);
                              }}
                              title="سجل الصيانة"
                            >
                              <i className="fas fa-tools"></i>
                              {asset.status === 'maintenance' && (
                                <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger" style={{ fontSize: '8px' }}>
                                  !
                                </span>
                              )}
                            </button>
                          </div>
                          <div className="d-flex gap-1">
                            <button
                              className="btn btn-warning btn-sm"
                              onClick={() => {
                                setSelectedAsset(asset);
                                setFormData({
                                  ...asset,
                                  purchaseDate: asset.purchaseDate ? asset.purchaseDate.split('T')[0] : new Date().toISOString().split('T')[0]
                                });
                                setShowEditModal(true);
                              }}
                              title="تعديل"
                            >
                              <i className="fas fa-edit"></i>
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteAsset(asset.id)}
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
                {currentAssets.length === 0 && (
                  <tr>
                    <td colSpan="9" className="text-center py-5">
                      <div className="empty-state">
                        <i className="fas fa-building fa-4x text-muted mb-4"></i>
                        <h4 className="text-muted mb-3">لا توجد أصول</h4>
                        <p className="text-muted mb-4">
                          {searchTerm || statusFilter !== 'all'
                            ? 'لم يتم العثور على أصول تطابق معايير البحث'
                            : 'ابدأ بإضافة أول أصل إلى النظام'
                          }
                        </p>
                        <button className="btn btn-primary btn-lg" onClick={() => {
                          resetForm();
                          setShowAddModal(true);
                        }}>
                          <i className="fas fa-plus me-2"></i>
                          إضافة أول أصل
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

      {/* Modal إضافة أصل جديد */}
      {showAddModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-plus me-2"></i>
                إضافة أصل جديد
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowAddModal(false)}></button>
            </div>
            <div className="modal-body">
              <div className="row g-3">
                <div className="col-md-12">
                  <label className="form-label">
                    اسم الأصل <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="أدخل اسم الأصل"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>

                <div className="col-md-12">
                  <label className="form-label">كود الأصل</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="سيتم إنشاؤه تلقائياً (5 أحرف)"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    maxLength="5"
                  />
                  <small className="text-muted">اتركه فارغاً لإنشاء كود تلقائي مكون من 5 أحرف</small>
                </div>

                <div className="col-md-12">
                  <label className="form-label">نوع الأصل</label>
                  <select
                    className="form-select"
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  >
                    {assetTypes.map(type => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-6">
                  <label className="form-label">تاريخ الشراء</label>
                  <input
                    type="date"
                    className="form-control"
                    value={formData.purchaseDate}
                    onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  />
                </div>

                <div className="col-md-6">
                  <label className="form-label">
                    سعر الشراء (د.ل) <span className="text-danger">*</span>
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="0.00"
                    value={formData.purchasePrice}
                    onChange={(e) => setFormData({ ...formData, purchasePrice: parseFloat(e.target.value) || 0 })}
                    step="0.01"
                    required
                  />
                </div>

                <div className="col-md-12">
                  <label className="form-label">حالة الأصل</label>
                  <select
                    className="form-select"
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  >
                    <option value="active">نشط</option>
                    <option value="inactive">غير نشط</option>
                    <option value="maintenance">تحت الصيانة</option>
                  </select>
                </div>

                <div className="col-md-12">
                  <label className="form-label">الوصف</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    placeholder="وصف الأصل..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  ></textarea>
                </div>

                <div className="col-md-12">
                  <label className="form-label">ملاحظات</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    placeholder="ملاحظات إضافية..."
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>
                إلغاء
              </button>
              <button type="button" className="btn btn-primary" onClick={handleAddAsset}>
                <i className="fas fa-save me-2"></i>
                حفظ الأصل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal تعديل أصل */}
      {showEditModal && selectedAsset && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-edit me-2"></i>
                تعديل الأصل: {selectedAsset.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowEditModal(false)}></button>
            </div>
            <div className="modal-body">
              <div className="row g-3">
                <div className="col-md-12">
                  <label className="form-label">
                    اسم الأصل <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>

                <div className="col-md-12">
                  <label className="form-label">كود الأصل</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    maxLength="5"
                  />
                </div>

                <div className="col-md-12">
                  <label className="form-label">نوع الأصل</label>
                  <select
                    className="form-select"
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  >
                    {assetTypes.map(type => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                  </select>
                </div>

                <div className="col-md-6">
                  <label className="form-label">تاريخ الشراء</label>
                  <input
                    type="date"
                    className="form-control"
                    value={formData.purchaseDate}
                    onChange={(e) => setFormData({ ...formData, purchaseDate: e.target.value })}
                  />
                </div>

                <div className="col-md-6">
                  <label className="form-label">
                    سعر الشراء (د.ل) <span className="text-danger">*</span>
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    value={formData.purchasePrice}
                    onChange={(e) => setFormData({ ...formData, purchasePrice: parseFloat(e.target.value) || 0 })}
                    step="0.01"
                    required
                  />
                </div>

                <div className="col-md-12">
                  <label className="form-label">حالة الأصل</label>
                  <select
                    className="form-select"
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  >
                    <option value="active">نشط</option>
                    <option value="inactive">غير نشط</option>
                    <option value="maintenance">تحت الصيانة</option>
                  </select>
                </div>

                <div className="col-md-12">
                  <label className="form-label">الوصف</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  ></textarea>
                </div>

                <div className="col-md-12">
                  <label className="form-label">ملاحظات</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowEditModal(false)}>
                إلغاء
              </button>
              <button type="button" className="btn btn-primary" onClick={handleEditAsset}>
                <i className="fas fa-save me-2"></i>
                حفظ التعديلات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal تفاصيل الأصل */}
      {showDetailsModal && selectedAsset && (
        <div className="modal-overlay" onClick={() => setShowDetailsModal(false)}>
          <div className="modal-content" style={{ maxWidth: '800px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-info-circle me-2"></i>
                تفاصيل الأصل: {selectedAsset.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowDetailsModal(false)}></button>
            </div>
            <div className="modal-body">
              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label text-muted">الكود</label>
                  <p className="fw-bold">{selectedAsset.code}</p>
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label text-muted">النوع</label>
                  <p>{getTypeBadge(selectedAsset.type)}</p>
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label text-muted">تاريخ الشراء</label>
                  <p>{formatDate(selectedAsset.purchaseDate)}</p>
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label text-muted">سعر الشراء</label>
                  <p className="fw-bold">{formatCurrency(selectedAsset.purchasePrice)}</p>
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label text-muted">الحالة</label>
                  <p>{getStatusBadge(selectedAsset.status, selectedAsset)}</p>
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label text-muted">الموقع</label>
                  <p>{getBranchName(selectedAsset.branchId)}</p>
                </div>
                {selectedAsset.description && (
                  <div className="col-md-12 mb-3">
                    <label className="form-label text-muted">الوصف</label>
                    <p>{selectedAsset.description}</p>
                  </div>
                )}
                {selectedAsset.notes && (
                  <div className="col-md-12 mb-3">
                    <label className="form-label text-muted">ملاحظات</label>
                    <p>{selectedAsset.notes}</p>
                  </div>
                )}
                {selectedAsset.status === 'sold' && (
                  <>
                    <div className="col-md-6 mb-3">
                      <label className="form-label text-muted">تاريخ البيع</label>
                      <p>{formatDate(selectedAsset.saleDate)}</p>
                    </div>
                    <div className="col-md-6 mb-3">
                      <label className="form-label text-muted">سعر البيع</label>
                      <p className="fw-bold text-success">{formatCurrency(selectedAsset.salePrice)}</p>
                    </div>
                    <div className="col-md-6 mb-3">
                      <label className="form-label text-muted">اسم المشتري</label>
                      <p>{selectedAsset.buyerName}</p>
                    </div>
                    {selectedAsset.buyerContact && (
                      <div className="col-md-6 mb-3">
                        <label className="form-label text-muted">اتصال المشتري</label>
                        <p>{selectedAsset.buyerContact}</p>
                      </div>
                    )}
                  </>
                )}
                {selectedAsset.status === 'transferred' && (
                  <>
                    <div className="col-md-6 mb-3">
                      <label className="form-label text-muted">تاريخ النقل</label>
                      <p>{formatDate(selectedAsset.transferDate)}</p>
                    </div>
                    <div className="col-md-6 mb-3">
                      <label className="form-label text-muted">تم النقل إلى</label>
                      <p>{getBranchName(selectedAsset.transferredTo)}</p>
                    </div>
                    {selectedAsset.transferNotes && (
                      <div className="col-md-12 mb-3">
                        <label className="form-label text-muted">ملاحظات النقل</label>
                        <p>{selectedAsset.transferNotes}</p>
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="mt-4">
                <h6>
                  <i className="fas fa-tools me-2"></i>
                  الإجراءات
                </h6>
                <div className="d-flex gap-2 mt-3 flex-wrap">
                  {selectedAsset.status === 'active' && (
                    <>
                      <button
                        className="btn btn-info"
                        onClick={() => {
                          setShowDetailsModal(false);
                          setTransferData({
                            ...transferData,
                            assetId: selectedAsset.id,
                            fromBranchId: selectedAsset.branchId
                          });
                          setShowTransferModal(true);
                        }}
                      >
                        <i className="fas fa-exchange-alt me-2"></i>
                        نقل الأصل
                      </button>
                      <button
                        className="btn btn-success"
                        onClick={() => {
                          setShowDetailsModal(false);
                          setSaleData({
                            ...saleData,
                            assetId: selectedAsset.id
                          });
                          setShowSaleModal(true);
                        }}
                      >
                        <i className="fas fa-dollar-sign me-2"></i>
                        بيع الأصل
                      </button>
                    </>
                  )}
                  <button
                    className="btn btn-warning"
                    onClick={() => {
                      setShowDetailsModal(false);
                      setFormData({
                        ...selectedAsset,
                        purchaseDate: selectedAsset.purchaseDate ? selectedAsset.purchaseDate.split('T')[0] : new Date().toISOString().split('T')[0]
                      });
                      setShowEditModal(true);
                    }}
                  >
                    <i className="fas fa-edit me-2"></i>
                    تعديل الأصل
                  </button>
                  <button
                    className="btn btn-secondary"
                    onClick={() => printAsset(selectedAsset)}
                  >
                    <i className="fas fa-print me-2"></i>
                    طباعة البطاقة
                  </button>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowDetailsModal(false)}>
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal نقل الأصل */}
      {showTransferModal && selectedAsset && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-exchange-alt me-2"></i>
                نقل الأصل: {selectedAsset.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowTransferModal(false)}></button>
            </div>
            <div className="modal-body">
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">من فرع</label>
                  <input
                    type="text"
                    className="form-control"
                    value={getBranchName(selectedAsset.branchId)}
                    disabled
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">إلى فرع <span className="text-danger">*</span></label>
                  <select
                    className="form-select"
                    value={transferData.toBranchId}
                    onChange={(e) => setTransferData({ ...transferData, toBranchId: e.target.value })}
                  >
                    <option value="">اختر الفرع الهدف</option>
                    {branches.map(branch => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                  </select>
                </div>
                <div className="col-md-6">
                  <label className="form-label">تاريخ النقل</label>
                  <input
                    type="date"
                    className="form-control"
                    value={transferData.transferDate}
                    onChange={(e) => setTransferData({ ...transferData, transferDate: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">المسؤول عن النقل</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="اسم المسؤول"
                    value={transferData.transferredBy}
                    onChange={(e) => setTransferData({ ...transferData, transferredBy: e.target.value })}
                  />
                </div>
                <div className="col-md-12">
                  <label className="form-label">سبب النقل <span className="text-danger">*</span></label>
                  <textarea
                    className="form-control"
                    rows="3"
                    placeholder="سبب نقل الأصل..."
                    value={transferData.reason}
                    onChange={(e) => setTransferData({ ...transferData, reason: e.target.value })}
                  ></textarea>
                </div>
                <div className="col-md-12">
                  <label className="form-label">ملاحظات</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    placeholder="ملاحظات إضافية..."
                    value={transferData.notes}
                    onChange={(e) => setTransferData({ ...transferData, notes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowTransferModal(false)}>
                إلغاء
              </button>
              <button type="button" className="btn btn-primary" onClick={handleTransferAsset}>
                <i className="fas fa-exchange-alt me-2"></i>
                تأكيد النقل
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal بيع الأصل */}
      {showSaleModal && selectedAsset && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-dollar-sign me-2"></i>
                بيع الأصل: {selectedAsset.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowSaleModal(false)}></button>
            </div>
            <div className="modal-body">
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">سعر الشراء الأصلي</label>
                  <input
                    type="text"
                    className="form-control"
                    value={formatCurrency(selectedAsset.purchasePrice)}
                    disabled
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">تاريخ البيع <span className="text-danger">*</span></label>
                  <input
                    type="date"
                    className="form-control"
                    value={saleData.saleDate}
                    onChange={(e) => setSaleData({ ...saleData, saleDate: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">سعر البيع (د.ل) <span className="text-danger">*</span></label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="0.00"
                    value={saleData.salePrice}
                    onChange={(e) => setSaleData({ ...saleData, salePrice: parseFloat(e.target.value) || 0 })}
                    step="0.01"
                    required
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">اسم المشتري <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="اسم المشتري"
                    value={saleData.buyerName}
                    onChange={(e) => setSaleData({ ...saleData, buyerName: e.target.value })}
                    required
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">اتصال المشتري</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="هاتف أو بريد المشتري"
                    value={saleData.buyerContact}
                    onChange={(e) => setSaleData({ ...saleData, buyerContact: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">المسؤول عن البيع</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="اسم المسؤول"
                    value={saleData.soldBy}
                    onChange={(e) => setSaleData({ ...saleData, soldBy: e.target.value })}
                  />
                </div>
                <div className="col-md-12">
                  <label className="form-label">ملاحظات البيع</label>
                  <textarea
                    className="form-control"
                    rows="3"
                    placeholder="ملاحظات إضافية عن عملية البيع..."
                    value={saleData.saleNotes}
                    onChange={(e) => setSaleData({ ...saleData, saleNotes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowSaleModal(false)}>
                إلغاء
              </button>
              <button type="button" className="btn btn-success" onClick={handleSellAsset}>
                <i className="fas fa-dollar-sign me-2"></i>
                تأكيد البيع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal سجل الصيانة */}
      {showMaintenanceHistory && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '1000px', maxHeight: '85vh' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-history me-2"></i>
                سجل صيانة الأصل: {selectedAsset?.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowMaintenanceHistory(false)}></button>
            </div>
            <div className="modal-body">
              {/* بحث بالتاريخ */}
              <div className="mb-3">
                <div className="row">
                  <div className="col-md-6">
                    <label className="form-label">البحث بالتاريخ</label>
                    <input
                      type="date"
                      className="form-control"
                      value={maintenanceSearchDate}
                      onChange={(e) => setMaintenanceSearchDate(e.target.value)}
                      placeholder="اختر تاريخ للبحث"
                    />
                  </div>
                  {maintenanceSearchDate && (
                    <div className="col-md-6 d-flex align-items-end">
                      <button
                        className="btn btn-secondary"
                        onClick={() => setMaintenanceSearchDate('')}
                      >
                        <i className="fas fa-times me-2"></i>
                        إلغاء البحث
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="table-responsive" style={{ maxHeight: '500px', overflowY: 'auto' }}>
                <table className="table table-hover">
                  <thead style={{ position: 'sticky', top: 0, background: '#f8f9fa', zIndex: 1 }}>
                    <tr>
                      <th>#</th>
                      <th>تاريخ الصيانة</th>
                      <th>نوع الصيانة</th>
                      <th>الوصف</th>
                      <th>التكلفة</th>
                      <th>الحالة</th>
                      <th>المنفذ</th>
                      <th>التاريخ القادم</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMaintenanceHistory.map((log, index) => (
                      <tr key={log.id} className={log.completed ? '' : 'table-warning'}>
                        <td>{index + 1}</td>
                        <td>{formatDate(log.maintenanceDate)}</td>
                        <td>
                          <span className={`badge ${
                            log.maintenanceType === 'preventive' ? 'bg-success' :
                            log.maintenanceType === 'corrective' ? 'bg-warning' :
                            log.maintenanceType === 'emergency' ? 'bg-danger' : 'bg-info'
                          }`}>
                            {log.maintenanceType === 'preventive' ? 'وقائية' :
                             log.maintenanceType === 'corrective' ? 'تصحيحية' :
                             log.maintenanceType === 'emergency' ? 'طارئة' : 'روتينية'}
                          </span>
                        </td>
                        <td>{log.description}</td>
                        <td className="fw-bold">{formatCurrency(log.actualCost || log.cost)}</td>
                        <td>
                          <span className={`badge ${log.completed ? 'bg-success' : 'bg-warning'}`}>
                            {log.completed ? 'مكتملة' : 'قيد التنفيذ'}
                          </span>
                        </td>
                        <td>{log.performedBy || '-'}</td>
                        <td>{formatDate(log.nextMaintenanceDate)}</td>
                        <td>
                          {!log.completed && (
                            <button
                              className="btn btn-success btn-sm"
                              onClick={() => {
                                setSelectedMaintenanceLog(log);
                                setCompletionData({
                                  completionDate: new Date().toISOString().split('T')[0],
                                  actualCost: log.cost || 0,
                                  workDone: '',
                                  notes: ''
                                });
                                setShowCompleteMaintenance(true);
                              }}
                              title="إنهاء الصيانة"
                            >
                              <i className="fas fa-check me-1"></i>
                              إنهاء
                            </button>
                          )}
                          {log.completed && log.workDone && (
                            <button
                              className="btn btn-info btn-sm"
                              onClick={() => {
                                alert(`تفاصيل الصيانة المكتملة:\n\nالعمل المنجز: ${log.workDone}\nتاريخ الإنهاء: ${formatDate(log.completionDate)}\nالتكلفة الفعلية: ${formatCurrency(log.actualCost)}\nملاحظات: ${log.completionNotes || '-'}`);
                              }}
                              title="عرض التفاصيل"
                            >
                              <i className="fas fa-eye"></i>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredMaintenanceHistory.length === 0 && (
                      <tr>
                        <td colSpan="9" className="text-center py-4">
                          <i className="fas fa-tools fa-3x text-muted mb-3"></i>
                          <p className="text-muted">
                            {maintenanceSearchDate 
                              ? 'لا توجد سجلات صيانة في هذا التاريخ' 
                              : 'لا توجد سجلات صيانة لهذا الأصل'}
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {filteredMaintenanceHistory.length > 0 && (
                    <tfoot>
                      <tr className="table-secondary">
                        <td colSpan="4" className="text-start fw-bold">الإجمالي</td>
                        <td className="fw-bold">{formatCurrency(filteredMaintenanceHistory.reduce((sum, log) => sum + (log.actualCost || log.cost || 0), 0))}</td>
                        <td colSpan="4"></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowMaintenanceHistory(false)}>
                إغلاق
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setMaintenanceData({
                    assetId: selectedAsset.id,
                    maintenanceDate: new Date().toISOString().split('T')[0],
                    maintenanceType: 'preventive',
                    description: '',
                    cost: 0,
                    performedBy: '',
                    nextMaintenanceDate: '',
                    notes: ''
                  });
                  setShowMaintenanceHistory(false);
                  setShowMaintenanceModal(true);
                }}
              >
                <i className="fas fa-plus me-2"></i>
                إضافة صيانة جديدة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal إضافة صيانة جديدة */}
      {showMaintenanceModal && selectedAsset && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-tools me-2"></i>
                إضافة صيانة للأصل: {selectedAsset.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowMaintenanceModal(false)}></button>
            </div>
            <div className="modal-body">
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">نوع الصيانة</label>
                  <select
                    className="form-select"
                    value={maintenanceData.maintenanceType}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, maintenanceType: e.target.value })}
                  >
                    <option value="preventive">صيانة وقائية</option>
                    <option value="corrective">صيانة تصحيحية</option>
                    <option value="emergency">صيانة طارئة</option>
                    <option value="routine">صيانة روتينية</option>
                  </select>
                </div>
                <div className="col-md-6">
                  <label className="form-label">تاريخ الصيانة</label>
                  <input
                    type="date"
                    className="form-control"
                    value={maintenanceData.maintenanceDate}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, maintenanceDate: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">التكلفة المتوقعة (د.ل)</label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="0.00"
                    value={maintenanceData.cost}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, cost: parseFloat(e.target.value) || 0 })}
                    step="0.01"
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">تاريخ الصيانة القادمة</label>
                  <input
                    type="date"
                    className="form-control"
                    value={maintenanceData.nextMaintenanceDate}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, nextMaintenanceDate: e.target.value })}
                  />
                </div>
                <div className="col-md-12">
                  <label className="form-label">المُنفذ</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="اسم المنفذ"
                    value={maintenanceData.performedBy}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, performedBy: e.target.value })}
                  />
                </div>
                <div className="col-md-12">
                  <label className="form-label">وصف الصيانة <span className="text-danger">*</span></label>
                  <textarea
                    className="form-control"
                    rows="3"
                    placeholder="وصف أعمال الصيانة التي ستتم..."
                    value={maintenanceData.description}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, description: e.target.value })}
                  ></textarea>
                </div>
                <div className="col-md-12">
                  <label className="form-label">ملاحظات</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    placeholder="ملاحظات إضافية..."
                    value={maintenanceData.notes}
                    onChange={(e) => setMaintenanceData({ ...maintenanceData, notes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowMaintenanceModal(false)}>
                إلغاء
              </button>
              <button type="button" className="btn btn-primary" onClick={handleAddMaintenance}>
                <i className="fas fa-save me-2"></i>
                حفظ سجل الصيانة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal إنهاء الصيانة */}
      {showCompleteMaintenance && selectedMaintenanceLog && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '600px' }}>
            <div className="modal-header">
              <h5 className="modal-title">
                <i className="fas fa-check-circle me-2"></i>
                إنهاء صيانة الأصل: {selectedAsset.name}
              </h5>
              <button type="button" className="btn-close" onClick={() => setShowCompleteMaintenance(false)}></button>
            </div>
            <div className="modal-body">
              <div className="alert alert-info">
                <i className="fas fa-info-circle me-2"></i>
                سيتم تغيير حالة الأصل من "تحت الصيانة" إلى "نشط" بعد إنهاء الصيانة
              </div>
              
              <div className="row g-3">
                <div className="col-md-6">
                  <label className="form-label">تاريخ إنهاء الصيانة <span className="text-danger">*</span></label>
                  <input
                    type="date"
                    className="form-control"
                    value={completionData.completionDate}
                    onChange={(e) => setCompletionData({ ...completionData, completionDate: e.target.value })}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">التكلفة الفعلية (د.ل) <span className="text-danger">*</span></label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="0.00"
                    value={completionData.actualCost}
                    onChange={(e) => setCompletionData({ ...completionData, actualCost: parseFloat(e.target.value) || 0 })}
                    step="0.01"
                  />
                </div>
                <div className="col-md-12">
                  <label className="form-label">وصف العمل المنجز <span className="text-danger">*</span></label>
                  <textarea
                    className="form-control"
                    rows="3"
                    placeholder="وصف تفصيلي للعمل الذي تم إنجازه..."
                    value={completionData.workDone}
                    onChange={(e) => setCompletionData({ ...completionData, workDone: e.target.value })}
                  ></textarea>
                </div>
                <div className="col-md-12">
                  <label className="form-label">ملاحظات إضافية</label>
                  <textarea
                    className="form-control"
                    rows="2"
                    placeholder="أي ملاحظات إضافية..."
                    value={completionData.notes}
                    onChange={(e) => setCompletionData({ ...completionData, notes: e.target.value })}
                  ></textarea>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowCompleteMaintenance(false)}>
                إلغاء
              </button>
              <button type="button" className="btn btn-success" onClick={handleCompleteMaintenance}>
                <i className="fas fa-check me-2"></i>
                إنهاء الصيانة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Assets;