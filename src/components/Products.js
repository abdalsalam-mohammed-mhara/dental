// components/Treatments.js
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getProducts, getCategories, addProduct, updateProduct, deleteProduct as deleteProductAPI, addCategory, updateCategory, deleteCategory as deleteCategoryAPI, getSettings, getStockMovements, addStockMovement, deleteExpiredProducts } from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import { useDraggableScroll } from '../hooks/useDraggableScroll';

const Treatments = () => {
  const { activeBranch } = useBranch();
  const { showError, showDeleteConfirm, showSuccess, showConfirm } = useModal();
  const [treatments, setTreatments] = useState([]);
  const [filteredTreatments, setFilteredTreatments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [showTreatmentModal, setShowTreatmentModal] = useState(false);
  const [editingTreatment, setEditingTreatment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedTreatments, setSelectedTreatments] = useState([]);
  const [settings, setSettings] = useState({});
  const [treatmentCategorySearch, setTreatmentCategorySearch] = useState('');
  const [filteredCategoriesForModal, setFilteredCategoriesForModal] = useState([]);
  const [stockFilter, setStockFilter] = useState('all'); // 'all', 'low', 'expired', 'expiring_soon'

  const tableScroll = useDraggableScroll();
  const stockModalScroll = useDraggableScroll();

  // الحقول الجديدة
  const [showStockMovementModal, setShowStockMovementModal] = useState(false);
  const [stockMovements, setStockMovements] = useState([]);
  const [filteredStockMovements, setFilteredStockMovements] = useState([]);
  const [stockMovementSearch, setStockMovementSearch] = useState({
    date: '',
    month: '',
    year: '',
    category: '',
    productName: ''
  });
  const [showAdjustQuantityModal, setShowAdjustQuantityModal] = useState(false);
  const [selectedMaterial, setSelectedMaterial] = useState(null);
  const [adjustmentData, setAdjustmentData] = useState({
    quantity: 0,
    adjustmentType: 'add', // 'add' or 'subtract'
    expiryDateFrom: '',
    expiryDateTo: '',
    reason: '',
    notes: ''
  });

  const [formData, setFormData] = useState({
    name: '',
    category: '',
    type: 'service',
    cost: '',
    price: '',
    duration: 30,
    quantity: '',
    description: '',
    image: '',
    medicalCode: '',
    difficultyLevel: 'medium',
    aftercareInstructions: '',
    reorderLevel: '',
    expiryDateFrom: '',
    expiryDateTo: ''
  });

  const fileInputRef = useRef(null);
  const tableRef = useRef(null);

  // قائمة بالفئات الدائمة المضافة من عندي
  const defaultCategories = [
    { id: 'cat-1', name: 'حشو وتجميل', type: 'service', description: 'علاجات الحشو والتجميل' },
    { id: 'cat-2', name: 'تنظيف ووقاية', type: 'service', description: 'جلسات التنظيف والوقاية' },
    { id: 'cat-3', name: 'جراحة الفم', type: 'service', description: 'عمليات جراحة الفم والأسنان' },
    { id: 'cat-4', name: 'تقويم الأسنان', type: 'service', description: 'علاجات تقويم الأسنان' },
    { id: 'cat-5', name: 'تبييض الأسنان', type: 'service', description: 'جلسات تبييض الأسنان' },
    { id: 'cat-6', name: 'زراعة الأسنان', type: 'service', description: 'عمليات زراعة الأسنان' },
    { id: 'cat-7', name: 'علاج العصب', type: 'service', description: 'علاجات قناة الجذر' },
    { id: 'cat-8', name: 'مواد حشو', type: 'material', description: 'مواد الحشو المختلفة' },
    { id: 'cat-9', name: 'مواد تعقيم', type: 'material', description: 'مواد التعقيم والنظافة' },
    { id: 'cat-10', name: 'أدوية', type: 'material', description: 'الأدوية والمضادات الحيوية' },
    { id: 'cat-11', name: 'أدوات جراحية', type: 'material', description: 'الأدوات الجراحية المستهلكة' },
    { id: 'cat-12', name: 'مستهلكات', type: 'material', description: 'المستهلكات الطبية' }
  ];

  const loadTreatments = useCallback(async () => {
    try {
      const treatmentsData = await getProducts(activeBranch?.id);
      const dentalTreatments = treatmentsData.filter(item =>
        item.type === 'service' || item.type === 'material'
      ).map(treatment => ({
        id: treatment.id || 0,
        name: treatment.name || 'بدون اسم',
        category: treatment.category || 'غير مصنف',
        type: treatment.type || (treatment.isRentable ? 'service' : 'material'),
        cost: treatment.cost || treatment.purchasePrice || 0,
        price: treatment.price || treatment.salePrice || 0,
        duration: treatment.duration || treatment.minRentalHours * 60 || 30,
        quantity: treatment.quantity || 0,
        description: treatment.description || '',
        image: treatment.image || '',
        branchId: treatment.branchId,
        medicalCode: treatment.medicalCode || '',
        difficultyLevel: treatment.difficultyLevel || 'medium',
        aftercareInstructions: treatment.aftercareInstructions || '',
        reorderLevel: treatment.reorderLevel || 5,
        expiryDateFrom: treatment.expiryDateFrom || '',
        expiryDateTo: treatment.expiryDateTo || '',
        createdAt: treatment.createdAt || treatment.date || new Date().toISOString()
      }));
      setTreatments(dentalTreatments);
    } catch (error) {
      console.error('Error loading treatments:', error);
      throw error;
    }
  }, [activeBranch]);

  const loadCategories = useCallback(async () => {
    try {
      let categoriesData = await getCategories(activeBranch?.id);

      // إذا لم توجد فئات، نضيف الفئات الافتراضية
      if (!categoriesData || categoriesData.length === 0) {
        for (const category of defaultCategories) {
          const categoryData = {
            id: category.id,
            name: category.name,
            description: category.description,
            type: category.type,
            branchId: activeBranch?.id,
            isDefault: true // للإشارة إلى أنها فئة افتراضية
          };

          try {
            await addCategory(categoryData);
          } catch (error) {
            console.error('Error adding default category:', error);
          }
        }

        // إعادة تحميل الفئات بعد الإضافة
        categoriesData = await getCategories(activeBranch?.id);
      }

      // إضافة الفئات الافتراضية إذا لم تكن موجودة
      const existingCategoryNames = categoriesData.map(c => c.name);
      for (const defaultCat of defaultCategories) {
        if (!existingCategoryNames.includes(defaultCat.name)) {
          const categoryData = {
            id: defaultCat.id,
            name: defaultCat.name,
            description: defaultCat.description,
            type: defaultCat.type,
            branchId: activeBranch?.id,
            isDefault: true
          };

          try {
            await addCategory(categoryData);
          } catch (error) {
            console.error('Error adding missing default category:', error);
          }
        }
      }

      // إعادة تحميل الفئات بعد أي إضافة
      categoriesData = await getCategories(activeBranch?.id);

      // إزالة التكرارات من الفئات المحملة
      categoriesData = categoriesData.filter((cat, index, self) =>
        index === self.findIndex((c) => c.name === cat.name)
      );

      setCategories(categoriesData);
    } catch (error) {
      console.error('Error loading categories:', error);
      // في حالة الخطأ، نستخدم الفئات الافتراضية
      setCategories(defaultCategories.map(cat => ({
        ...cat,
        branchId: activeBranch?.id
      })));
    }
  }, [activeBranch]);

  const loadSettings = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      if (settingsData && Object.keys(settingsData).length > 0) {
        setSettings(settingsData);
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  const loadStockMovements = useCallback(async () => {
    try {
      const movements = await getStockMovements(activeBranch?.id);
      setStockMovements(movements || []);
    } catch (error) {
      console.error('Error loading stock movements:', error);
      setStockMovements([]);
    }
  }, [activeBranch]);

  const [filteredCategories, setFilteredCategories] = useState([]);
  const [totals, setTotals] = useState({
    totalMaterials: 0,
    totalCostValue: 0,
    totalPurchaseValue: 0,
    availableForSaleValue: 0,
    lowStockValue: 0,
    expiredValue: 0
  });

  const filterTreatments = useCallback(() => {
    let filtered = treatments;

    if (searchTerm) {
      filtered = filtered.filter(treatment =>
        (treatment.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (treatment.category || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (treatment.medicalCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (treatment.description || '').toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (selectedCategory && selectedCategory !== 'all') {
      filtered = filtered.filter(treatment =>
        (treatment.category || '') === selectedCategory
      );
    }

    if (stockFilter !== 'all') {
      filtered = filtered.filter(treatment => {
        if (treatment.type !== 'material') return false;

        switch (stockFilter) {
          case 'low':
            return (treatment.quantity || 0) <= (treatment.reorderLevel || 5) && (treatment.quantity || 0) > 0;
          case 'expired':
            if (!treatment.expiryDateTo) return false;
            return new Date(treatment.expiryDateTo) < new Date();
          case 'expiring_soon':
            if (!treatment.expiryDateTo) return false;
            const expiryDate = new Date(treatment.expiryDateTo);
            const today = new Date();
            const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
            return expiryDate > today && expiryDate <= thirtyDaysFromNow;
          default:
            return true;
        }
      });
    }

    setFilteredTreatments([...filtered].sort((a, b) => {
      if (a.type === 'service' && b.type !== 'service') return -1;
      if (a.type !== 'service' && b.type === 'service') return 1;
      const dateA = a.createdAt;
      const dateB = b.createdAt;
      if (dateA && dateB) {
        return new Date(dateB) - new Date(dateA);
      }
      return 0;
    }));
  }, [treatments, searchTerm, selectedCategory, stockFilter]);

  const calculateTotals = useCallback(() => {
    const materials = treatments.filter(t => t.type === 'material');

    let totalMaterials = 0;
    let totalCostValue = 0;
    let totalPurchaseValue = 0;
    let availableForSaleValue = 0;
    let lowStockValue = 0;
    let expiredValue = 0;

    materials.forEach(material => {
      const quantity = material.quantity || 0;
      const cost = material.cost || 0;
      const price = material.price || 0;
      const isExpired = material.expiryDateTo && new Date(material.expiryDateTo) < new Date();
      const isLowStock = quantity <= (material.reorderLevel || 5) && quantity > 0;

      totalMaterials += quantity;
      totalCostValue += cost * quantity;
      totalPurchaseValue += price * quantity;

      if (quantity > 0 && !isExpired) {
        availableForSaleValue += price * quantity;
      }

      if (isLowStock) {
        lowStockValue += cost * quantity;
      }

      if (isExpired) {
        expiredValue += cost * quantity;
      }
    });

    setTotals({
      totalMaterials,
      totalCostValue,
      totalPurchaseValue,
      availableForSaleValue,
      lowStockValue,
      expiredValue
    });
  }, [treatments]);

  const filterCategories = useCallback(() => {
    if (!categorySearch) {
      setFilteredCategories(categories);
    } else {
      const filtered = categories.filter(category =>
        (category.name || '').toLowerCase().includes(categorySearch.toLowerCase()) ||
        (category.description || '').toLowerCase().includes(categorySearch.toLowerCase()) ||
        (category.type || '').toLowerCase().includes(categorySearch.toLowerCase())
      );
      setFilteredCategories(filtered);
    }
  }, [categories, categorySearch]);

  const filterCategoriesForModal = useCallback(() => {
    if (!treatmentCategorySearch) {
      setFilteredCategoriesForModal(categories);
    } else {
      const filtered = categories.filter(category =>
        (category.name || '').toLowerCase().includes(treatmentCategorySearch.toLowerCase()) ||
        (category.description || '').toLowerCase().includes(treatmentCategorySearch.toLowerCase())
      );
      setFilteredCategoriesForModal(filtered);
    }
  }, [categories, treatmentCategorySearch]);

  const filterStockMovements = useCallback(() => {
    let filtered = stockMovements;

    const { date, month, year, category, productName } = stockMovementSearch;

    if (date) {
      const searchDate = new Date(date);
      filtered = filtered.filter(movement => {
        const movementDate = new Date(movement.date || movement.createdAt);
        return movementDate.toDateString() === searchDate.toDateString();
      });
    }

    if (month) {
      filtered = filtered.filter(movement => {
        const movementDate = new Date(movement.date || movement.createdAt);
        return (movementDate.getMonth() + 1).toString() === month;
      });
    }

    if (year) {
      filtered = filtered.filter(movement => {
        const movementDate = new Date(movement.date || movement.createdAt);
        return movementDate.getFullYear().toString() === year;
      });
    }

    if (category) {
      filtered = filtered.filter(movement =>
        movement.category?.toLowerCase().includes(category.toLowerCase())
      );
    }

    if (productName) {
      filtered = filtered.filter(movement =>
        movement.productName?.toLowerCase().includes(productName.toLowerCase()) ||
        movement.productId?.toString().includes(productName)
      );
    }

    setFilteredStockMovements(filtered);
  }, [stockMovements, stockMovementSearch]);

  // =================== useEffect hooks بعد تعريف الدوال ===================
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        await Promise.all([loadTreatments(), loadCategories(), loadSettings(), loadStockMovements()]);
      } catch (error) {
        console.error('Error loading data:', error);
        await showError('حدث خطأ أثناء تحميل البيانات');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [loadTreatments, loadCategories, loadSettings, loadStockMovements, activeBranch, showError]);

  useEffect(() => {
    filterTreatments();
    calculateTotals();
  }, [filterTreatments, calculateTotals, searchTerm, selectedCategory, treatments, stockFilter]);

  useEffect(() => {
    filterCategories();
  }, [filterCategories, categorySearch, categories]);

  useEffect(() => {
    filterCategoriesForModal();
  }, [filterCategoriesForModal, treatmentCategorySearch, categories]);

  useEffect(() => {
    filterStockMovements();
  }, [filterStockMovements, stockMovementSearch, stockMovements]);

  const handleInputChange = useCallback((e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  }, []);

  const handleStockMovementSearchChange = useCallback((e) => {
    const { name, value } = e.target;
    setStockMovementSearch(prev => ({
      ...prev,
      [name]: value
    }));
  }, []);

  const handleAdjustmentChange = useCallback((e) => {
    const { name, value } = e.target;
    setAdjustmentData(prev => ({
      ...prev,
      [name]: value
    }));
  }, []);

  const handleImageUpload = useCallback((e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        showError('حجم الصورة يجب أن يكون أقل من 5 ميجابايت');
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        setFormData(prev => ({
          ...prev,
          image: event.target.result
        }));
      };
      reader.readAsDataURL(file);
    }
  }, [showError]);

  const resetForm = useCallback(() => {
    setFormData({
      name: '',
      category: '',
      type: 'service',
      cost: '',
      price: '',
      duration: 30,
      quantity: '',
      description: '',
      image: '',
      medicalCode: '',
      difficultyLevel: 'medium',
      aftercareInstructions: '',
      reorderLevel: '',
      expiryDateFrom: '',
      expiryDateTo: ''
    });
    setEditingTreatment(null);
    setTreatmentCategorySearch('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleSubmit = useCallback(async (e) => {
    e.preventDefault();

    if (!activeBranch?.id) {
      await showError('يرجى اختيار فرع العيادة أولاً');
      return;
    }

    if (!formData.name.trim()) {
      await showError('يرجى إدخال اسم العلاج/المادة');
      return;
    }

    if (!formData.category) {
      await showError('يرجى اختيار الفئة');
      return;
    }

    if (formData.type === 'material') {
      if (!formData.cost || parseFloat(formData.cost) < 0) {
        await showError('يرجى إدخال تكلفة صحيحة للمادة');
        return;
      }
      if (formData.expiryDateFrom && formData.expiryDateTo) {
        const fromDate = new Date(formData.expiryDateFrom);
        const toDate = new Date(formData.expiryDateTo);
        if (toDate < fromDate) {
          await showError('تاريخ نهاية الصلاحية يجب أن يكون بعد تاريخ البداية');
          return;
        }
      }
    }

    if (!formData.price || parseFloat(formData.price) < 0) {
      await showError('يرجى إدخال سعر صحيح');
      return;
    }

    try {
      let cost = 0;
      const price = parseFloat(formData.price) || 0;

      if (formData.type === 'service') {
        cost = price;
      } else {
        cost = parseFloat(formData.cost) || 0;
      }

      const treatmentData = {
        name: formData.name.trim(),
        category: formData.category,
        type: formData.type,
        cost: cost,
        price: price,
        duration: formData.type === 'service' ? parseInt(formData.duration) || 30 : 0,
        quantity: formData.type === 'material' ? parseInt(formData.quantity) || 0 : 0,
        description: formData.description.trim(),
        image: formData.image,
        branchId: activeBranch.id,
        medicalCode: formData.medicalCode.trim(),
        difficultyLevel: formData.difficultyLevel,
        aftercareInstructions: formData.aftercareInstructions.trim(),
        reorderLevel: formData.type === 'material' ? parseInt(formData.reorderLevel) || 5 : 0,
        expiryDateFrom: formData.type === 'material' ? formData.expiryDateFrom : '',
        expiryDateTo: formData.type === 'material' ? formData.expiryDateTo : '',
        purchasePrice: cost,
        salePrice: price,
        isRentable: formData.type === 'service'
      };

      if (editingTreatment) {
        await updateProduct(editingTreatment.id, treatmentData);
        setTreatments(treatments.map(treatment =>
          treatment.id === editingTreatment.id ? { ...treatment, ...treatmentData } : treatment
        ));
        await showSuccess('تم تحديث العلاج/المادة بنجاح');
      } else {
        await addProduct(treatmentData);
        await loadTreatments();
        await showSuccess('تم إضافة العلاج/المادة بنجاح');
      }

      resetForm();
      setShowTreatmentModal(false);
    } catch (error) {
      console.error('Error saving treatment:', error);
      await showError('حدث خطأ أثناء حفظ العلاج/المادة');
    }
  }, [activeBranch, formData, editingTreatment, treatments, loadTreatments, resetForm, showError, showSuccess]);

  const editTreatment = useCallback((treatment) => {
    setFormData({
      name: treatment.name || '',
      category: treatment.category || '',
      type: treatment.type || 'service',
      cost: treatment.type === 'material' ? (treatment.cost || '') : '',
      price: treatment.price || '',
      duration: treatment.type === 'service' ? (treatment.duration || 30) : '',
      quantity: treatment.type === 'material' ? (treatment.quantity || '') : '',
      description: treatment.description || '',
      image: treatment.image || '',
      medicalCode: treatment.medicalCode || '',
      difficultyLevel: treatment.difficultyLevel || 'medium',
      aftercareInstructions: treatment.aftercareInstructions || '',
      reorderLevel: treatment.reorderLevel || '',
      expiryDateFrom: treatment.expiryDateFrom || '',
      expiryDateTo: treatment.expiryDateTo || ''
    });
    setEditingTreatment(treatment);
    setShowTreatmentModal(true);
  }, []);

  const deleteTreatment = useCallback(async (id) => {
    const treatmentToDelete = treatments.find(t => t.id === id);
    if (!treatmentToDelete) return;

    const confirmed = await showDeleteConfirm(
      `هل أنت متأكد من حذف ${treatmentToDelete.name}؟`,
      'هذا الإجراء لا يمكن التراجع عنه'
    );

    if (confirmed) {
      try {
        await deleteProductAPI(id);
        setTreatments(treatments.filter(treatment => treatment.id !== id));
        await showSuccess('تم حذف العلاج/المادة بنجاح');
      } catch (error) {
        console.error('Error deleting treatment:', error);
        await showError('حدث خطأ أثناء حذف العلاج/المادة');
      }
    }
  }, [treatments, showDeleteConfirm, showSuccess, showError]);

  const openAdjustQuantityModal = useCallback((treatment) => {
    setSelectedMaterial(treatment);
    setAdjustmentData({
      quantity: 0,
      adjustmentType: 'add',
      expiryDateFrom: treatment.expiryDateFrom || '',
      expiryDateTo: treatment.expiryDateTo || '',
      reason: '',
      notes: ''
    });
    setShowAdjustQuantityModal(true);
  }, []);

  const handleAdjustQuantity = useCallback(async () => {
    if (!selectedMaterial) return;

    const quantity = parseInt(adjustmentData.quantity) || 0;
    if (quantity <= 0) {
      await showError('يرجى إدخال كمية صحيحة');
      return;
    }

    if (adjustmentData.adjustmentType === 'subtract' && quantity > (selectedMaterial.quantity || 0)) {
      await showError('الكمية المراد إنقاصها أكبر من الكمية المتوفرة');
      return;
    }

    if (adjustmentData.expiryDateFrom && adjustmentData.expiryDateTo) {
      const fromDate = new Date(adjustmentData.expiryDateFrom);
      const toDate = new Date(adjustmentData.expiryDateTo);
      if (toDate < fromDate) {
        await showError('تاريخ نهاية الصلاحية يجب أن يكون بعد تاريخ البداية');
        return;
      }
    }

    try {
      const newQuantity = adjustmentData.adjustmentType === 'add'
        ? (selectedMaterial.quantity || 0) + quantity
        : (selectedMaterial.quantity || 0) - quantity;

      const updatedTreatment = {
        ...selectedMaterial,
        quantity: newQuantity,
        expiryDateFrom: adjustmentData.expiryDateFrom || selectedMaterial.expiryDateFrom,
        expiryDateTo: adjustmentData.expiryDateTo || selectedMaterial.expiryDateTo
      };

      await updateProduct(selectedMaterial.id, updatedTreatment);

      // تسجيل حركة المخزون
      const movement = {
        productId: selectedMaterial.id,
        productName: selectedMaterial.name,
        category: selectedMaterial.category,
        type: adjustmentData.adjustmentType === 'add' ? 'إضافة' : 'إنقاص',
        quantity: quantity,
        previousQuantity: selectedMaterial.quantity || 0,
        newQuantity: newQuantity,
        reason: adjustmentData.reason || (adjustmentData.adjustmentType === 'add' ? 'إضافة مخزون' : 'إنقاص مخزون'),
        notes: adjustmentData.notes || '',
        date: new Date().toISOString(),
        branchId: activeBranch?.id,
        userId: 'user-1', // يمكنك استبدالها بمعرف المستخدم الفعلي
        expiryDateFrom: adjustmentData.expiryDateFrom || null,
        expiryDateTo: adjustmentData.expiryDateTo || null
      };

      await addStockMovement(movement);

      // تحديث القائمة
      setTreatments(treatments.map(t =>
        t.id === selectedMaterial.id ? updatedTreatment : t
      ));

      // إعادة تحميل حركات المخزون
      await loadStockMovements();

      await showSuccess(`تم ${adjustmentData.adjustmentType === 'add' ? 'إضافة' : 'إنقاص'} الكمية بنجاح`);
      setShowAdjustQuantityModal(false);
      setSelectedMaterial(null);
    } catch (error) {
      console.error('Error adjusting quantity:', error);
      await showError('حدث خطأ أثناء تعديل الكمية');
    }
  }, [selectedMaterial, adjustmentData, activeBranch, treatments, loadStockMovements, showError, showSuccess]);

  const deleteExpiredMaterials = useCallback(async () => {
    const confirmed = await showDeleteConfirm(
      'هل أنت متأكد من حذف جميع المواد المنتهية الصلاحية؟',
      'سيتم حذف جميع المواد التي انتهت صلاحيتها من المخزون'
    );

    if (!confirmed) return;

    try {
      const result = await deleteExpiredProducts(activeBranch?.id);

      if (result.deletedCount > 0) {
        // تسجيل حركة المخزون للمواد المحذوفة
        const expiredMaterials = treatments.filter(t =>
          t.type === 'material' &&
          t.expiryDateTo &&
          new Date(t.expiryDateTo) < new Date()
        );

        for (const material of expiredMaterials) {
          const movement = {
            productId: material.id,
            productName: material.name,
            category: material.category,
            type: 'حذف',
            quantity: material.quantity || 0,
            previousQuantity: material.quantity || 0,
            newQuantity: 0,
            reason: 'انتهاء الصلاحية',
            notes: 'حذف تلقائي للمواد المنتهية الصلاحية',
            date: new Date().toISOString(),
            branchId: activeBranch?.id,
            userId: 'system'
          };

          await addStockMovement(movement);
        }

        // إعادة تحميل البيانات
        await loadTreatments();
        await loadStockMovements();

        await showSuccess(`تم حذف ${result.deletedCount} مادة منتهية الصلاحية`);
      } else {
        await showSuccess('لا توجد مواد منتهية الصلاحية');
      }
    } catch (error) {
      console.error('Error deleting expired materials:', error);
      await showError('حدث خطأ أثناء حذف المواد المنتهية الصلاحية');
    }
  }, [activeBranch, treatments, loadTreatments, loadStockMovements, showDeleteConfirm, showSuccess, showError]);

  const getStockStatus = useCallback((treatment) => {
    if (!treatment) return { text: 'غير محدد', class: 'secondary' };

    if (treatment.type === 'service') return { text: 'خدمة', class: 'info' };

    const qty = treatment.quantity || 0;
    const reorderLevel = treatment.reorderLevel || 5;

    if (treatment.expiryDateTo) {
      const expiryDate = new Date(treatment.expiryDateTo);
      const today = new Date();
      const thirtyDaysFromNow = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);

      if (expiryDate < today) {
        return { text: 'منتهي الصلاحية', class: 'danger', icon: 'fa-calendar-times' };
      }

      if (expiryDate <= thirtyDaysFromNow) {
        return { text: 'قارب على الانتهاء', class: 'warning', icon: 'fa-exclamation-triangle' };
      }
    }

    if (qty === 0) return { text: 'منتهي', class: 'danger', icon: 'fa-times-circle' };
    if (qty <= reorderLevel) return { text: 'منخفض', class: 'warning', icon: 'fa-exclamation-triangle' };
    if (qty <= 15) return { text: 'متوسط', class: 'primary', icon: 'fa-box' };
    return { text: 'متوفر', class: 'success', icon: 'fa-check-circle' };
  }, []);

  const getProfitMargin = useCallback((cost, price) => {
    if (!cost || !price || cost === 0) return 0;
    return ((price - cost) / cost * 100).toFixed(1);
  }, []);

  const formatDuration = useCallback((minutes) => {
    if (!minutes || minutes < 1) return 'غير محدد';
    if (minutes < 60) return `${minutes} دقيقة`;
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hours} ساعة ${mins} دقيقة` : `${hours} ساعة`;
  }, []);

  const getDifficultyColor = useCallback((level) => {
    switch (level) {
      case 'easy': return 'success';
      case 'medium': return 'warning';
      case 'hard': return 'danger';
      case 'expert': return 'dark';
      default: return 'secondary';
    }
  }, []);

  const getDifficultyText = useCallback((level) => {
    switch (level) {
      case 'easy': return 'سهل';
      case 'medium': return 'متوسط';
      case 'hard': return 'صعب';
      case 'expert': return 'متقدم';
      default: return 'غير محدد';
    }
  }, []);

  const formatDate = useCallback((dateString) => {
    if (!dateString) return 'غير محدد';
    const date = new Date(dateString);
    return date.toLocaleDateString('ar-LY');
  }, []);

  const formatDateTime = useCallback((dateString) => {
    if (!dateString) return 'غير محدد';
    const date = new Date(dateString);
    return date.toLocaleString('ar-LY', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }, []);

  const toggleTreatmentSelection = useCallback((treatmentId) => {
    setSelectedTreatments(prev => {
      if (prev.includes(treatmentId)) {
        return prev.filter(id => id !== treatmentId);
      } else {
        return [...prev, treatmentId];
      }
    });
  }, []);

  const selectAllTreatments = useCallback(() => {
    setSelectedTreatments(filteredTreatments.map(t => t.id));
  }, [filteredTreatments]);

  const clearSelection = useCallback(() => {
    setSelectedTreatments([]);
  }, []);

  const exportToExcel = useCallback(async () => {
    if (filteredTreatments.length === 0) {
      await showError('لا توجد بيانات للتصدير');
      return;
    }

    const data = filteredTreatments.map((t, index) => ({
      '№': index + 1,
      'اسم العلاج/المادة': t.name,
      'النوع': t.type === 'service' ? 'خدمة' : 'مادة',
      'الفئة': t.category,
      'الكود الطبي': t.medicalCode || 'غير محدد',
      'التكلفة': t.cost,
      'السعر': t.price,
      'هامش الربح %': getProfitMargin(t.cost, t.price),
      'الكمية/المدة': t.type === 'service' ? formatDuration(t.duration) : t.quantity,
      'حد إعادة الطلب': t.reorderLevel || 0,
      'تاريخ الصلاحية من': t.expiryDateFrom ? formatDate(t.expiryDateFrom) : 'غير محدد',
      'تاريخ الصلاحية إلى': t.expiryDateTo ? formatDate(t.expiryDateTo) : 'غير محدد',
      'الحالة': getStockStatus(t).text,
      'الوصف': t.description || ''
    }));

    const csvContent = "data:text/csv;charset=utf-8," + data.map(e => Object.values(e).join(",")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "treatments.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [filteredTreatments, getProfitMargin, formatDuration, formatDate, getStockStatus, showError]);

  const printInventory = useCallback(async (treatmentsList, title) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      await showError('تم منع نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.');
      return;
    }
    const currency = settings.currency || 'د.ل';
    const clinicName = settings.clinicName || settings.storeName || settings.shopName || 'عيادة الأسنان';
    const totalTreatments = treatmentsList.length;
    const totalServices = treatmentsList.filter(t => t.type === 'service').length;
    const totalMaterials = treatmentsList.filter(t => t.type === 'material').length;
    const totalQuantity = treatmentsList.filter(t => t.type === 'material')
      .reduce((sum, t) => sum + (t.quantity || 0), 0);
    const totalCost = treatmentsList.reduce((sum, t) => sum + (t.cost || 0), 0);
    const totalValue = treatmentsList.reduce((sum, t) => sum + (t.price || 0), 0);
    const totalProfit = totalValue - totalCost;

    const now = new Date();
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const lowStockMaterials = treatmentsList.filter(t =>
      t.type === 'material' && (t.quantity || 0) <= (t.reorderLevel || 5)
    ).length;

    const expiringSoonMaterials = treatmentsList.filter(t =>
      t.type === 'material' &&
      t.expiryDateTo &&
      new Date(t.expiryDateTo) > now &&
      new Date(t.expiryDateTo) <= thirtyDaysFromNow
    ).length;

    const expiredMaterials = treatmentsList.filter(t =>
      t.type === 'material' &&
      t.expiryDateTo &&
      new Date(t.expiryDateTo) < now
    ).length;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8">
        <title>${title} - ${clinicName}</title>
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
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
            padding: 20px;
            background: linear-gradient(135deg, #4a90e2 0%, #357abd 100%);
            color: white;
            border-radius: 10px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.1);
          }
          .header h1 {
            font-size: 24px;
            margin-bottom: 10px;
            font-weight: bold;
          }
          .header h2 {
            font-size: 18px;
            margin-bottom: 10px;
            opacity: 0.95;
          }
          .header p {
            font-size: 14px;
            opacity: 0.9;
          }
          .clinic-info {
            background: #f8f9fa;
            padding: 15px;
            margin-bottom: 20px;
            border-radius: 8px;
            border-right: 4px solid #4a90e2;
          }
          .clinic-info p {
            margin: 5px 0;
            font-size: 14px;
          }
          .summary {
            background: #f0f9ff;
            padding: 20px;
            margin: 20px 0;
            border-radius: 10px;
            border: 2px solid #4a90e2;
          }
          .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-top: 15px;
          }
          .summary-item {
            background: white;
            padding: 15px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.05);
            border: 1px solid #dee2e6;
          }
          .summary-item h4 {
            color: #666;
            font-size: 13px;
            margin-bottom: 8px;
            font-weight: 600;
          }
          .summary-item h3 {
            color: #4a90e2;
            font-size: 18px;
            font-weight: bold;
          }
          .alerts-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            gap: 10px;
            margin-top: 15px;
          }
          .alert-item {
            padding: 10px;
            border-radius: 6px;
            text-align: center;
            font-size: 12px;
          }
          .alert-low {
            background: #fff3cd;
            color: #856404;
            border: 1px solid #ffeaa7;
          }
          .alert-expiring {
            background: #fff3cd;
            color: #856404;
            border: 1px solid #ffeaa7;
          }
          .alert-expired {
            background: #f8d7da;
            color: #721c24;
            border: 1px solid #f5c6cb;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin: 25px 0;
            font-size: 13px;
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
            text-align: center;
            font-size: 14px;
          }
          tbody tr:nth-child(even) {
            background-color: #f8f9fa;
          }
          tbody tr:hover {
            background-color: #e8f4fd;
          }
          .service-row {
            background-color: #f0f9ff !important;
          }
          .material-row {
            background-color: #fffaf0 !important;
          }
          .expired-row {
            background-color: #f8d7da !important;
          }
          .expiring-row {
            background-color: #fff3cd !important;
          }
          .total-row {
            background: linear-gradient(135deg, #28a745 0%, #20c997 100%) !important;
            color: white !important;
            font-weight: bold;
            font-size: 14px;
          }
          .total-row td {
            border-color: #28a745 !important;
            text-align: center;
          }
          .footer {
            margin-top: 40px;
            padding-top: 20px;
            border-top: 2px solid #dee2e6;
            text-align: center;
            color: #6c757d;
            font-size: 12px;
          }
          .badge {
            display: inline-block;
            padding: 3px 8px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: bold;
          }
          .badge-service {
            background: #d1ecf1;
            color: #0c5460;
          }
          .badge-material {
            background: #fff3cd;
            color: #856404;
          }
          @media print {
            body {
              padding: 10px;
              font-size: 12px;
            }
            .header, th, .total-row {
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            @page {
              margin: 0.5cm;
              size: A4 landscape;
            }
            table {
              font-size: 11px;
            }
            th, td {
              padding: 6px 4px;
            }
          }
          @media (max-width: 768px) {
            .summary-grid {
              grid-template-columns: repeat(2, 1fr);
            }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${clinicName}</h1>
          <h2>${title}</h2>
          <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')} ${new Date().toLocaleTimeString('ar-LY', { hour: '2-digit', minute: '2-digit' })}</p>
        </div>
       
        <div class="clinic-info">
          <p><strong>عدد العلاجات:</strong> ${totalServices} | <strong>عدد المواد الطبية:</strong> ${totalMaterials}</p>
          <p><strong>إجمالي العناصر:</strong> ${totalTreatments}</p>
        </div>
       
        <div class="summary">
          <h4 style="margin-bottom: 15px; color: #4a90e2; font-size: 16px; text-align: center;">📊 ملخص الإحصاءات والإنذارات</h4>
          <div class="summary-grid">
            <div class="summary-item">
              <h4>🏥 العلاجات</h4>
              <h3>${totalServices}</h3>
            </div>
            <div class="summary-item">
              <h4>🩺 المواد الطبية</h4>
              <h3>${totalMaterials}</h3>
            </div>
            <div class="summary-item">
              <h4>📊 إجمالي الكمية</h4>
              <h3>${totalQuantity}</h3>
            </div>
            <div class="summary-item">
              <h4>💰 إجمالي التكلفة</h4>
              <h3>${totalCost.toFixed(2)} ${currency}</h3>
            </div>
            <div class="summary-item">
              <h4>💵 إجمالي القيمة</h4>
              <h3>${totalValue.toFixed(2)} ${currency}</h3>
            </div>
            <div class="summary-item">
              <h4>📈 إجمالي الربح</h4>
              <h3 style="color: ${totalProfit >= 0 ? '#28a745' : '#dc3545'}">
                ${totalProfit.toFixed(2)} ${currency}
              </h3>
            </div>
          </div>
         
          ${lowStockMaterials > 0 || expiringSoonMaterials > 0 || expiredMaterials > 0 ? `
          <div style="margin-top: 20px;">
            <h5 style="color: #dc3545; margin-bottom: 10px;">⚠️ الإنذارات والتحذيرات</h5>
            <div class="alerts-grid">
              ${lowStockMaterials > 0 ? `
              <div class="alert-item alert-low">
                ⚠️ منخفضة المخزون: ${lowStockMaterials}
              </div>
              ` : ''}
              ${expiringSoonMaterials > 0 ? `
              <div class="alert-item alert-expiring">
                ⏳ قاربت على الانتهاء: ${expiringSoonMaterials}
              </div>
              ` : ''}
              ${expiredMaterials > 0 ? `
              <div class="alert-item alert-expired">
                ❌ منتهية الصلاحية: ${expiredMaterials}
              </div>
              ` : ''}
            </div>
          </div>
          ` : ''}
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 4%;">#</th>
              <th style="width: 18%;">الاسم</th>
              <th style="width: 8%;">النوع</th>
              <th style="width: 10%;">الفئة</th>
              <th style="width: 8%;">الكود الطبي</th>
              <th style="width: 8%;">${totalMaterials > 0 ? 'التكلفة' : '---'}</th>
              <th style="width: 8%;">السعر</th>
              <th style="width: 8%;">${totalMaterials > 0 ? 'الربح %' : '---'}</th>
              <th style="width: 8%;">${totalMaterials > 0 ? 'الكمية/المدة' : 'المدة'}</th>
              ${totalMaterials > 0 ? `
              <th style="width: 6%;">حد إعادة الطلب</th>
              <th style="width: 8%;">تاريخ الصلاحية</th>
              ` : ''}
              <th style="width: 8%;">الحالة</th>
            </tr>
          </thead>
          <tbody>
            ${treatmentsList.map((treatment, index) => {
      if (!treatment) return '';
      const isService = treatment.type === 'service';
      const profitMargin = getProfitMargin(treatment.cost, treatment.price);
      const status = getStockStatus(treatment);
      const isExpired = status.text === 'منتهي الصلاحية';
      const isExpiringSoon = status.text === 'قارب على الانتهاء';

      return `
                <tr class="${isService ? 'service-row' : 'material-row'} ${isExpired ? 'expired-row' : ''} ${isExpiringSoon ? 'expiring-row' : ''}">
                  <td style="text-align: center;">${index + 1}</td>
                  <td><strong>${treatment.name || 'بدون اسم'}</strong></td>
                  <td style="text-align: center;">
                    <span class="badge ${isService ? 'badge-service' : 'badge-material'}">
                      ${isService ? 'خدمة' : 'مادة'}
                    </span>
                  </td>
                  <td style="text-align: center;">${treatment.category || 'غير مصنف'}</td>
                  <td style="text-align: center;">${treatment.medicalCode || '---'}</td>
                  <td style="text-align: center;">
                    ${!isService ? `${(treatment.cost || 0).toFixed(2)} ${currency}` : '---'}
                  </td>
                  <td style="text-align: center;">${(treatment.price || 0).toFixed(2)} ${currency}</td>
                  <td style="text-align: center; ${!isService ? `color: ${profitMargin > 0 ? '#28a745' : profitMargin < 0 ? '#dc3545' : '#6c757d'}; font-weight: bold;` : ''}">
                    ${!isService ? `${profitMargin}%` : '---'}
                  </td>
                  <td style="text-align: center;">
                    ${isService ? formatDuration(treatment.duration) : `<strong>${treatment.quantity || 0}</strong>`}
                    ${!isService ? `<br><small style="color: #6c757d;">(${status.text})</small>` : ''}
                  </td>
                  ${totalMaterials > 0 ? `
                  <td style="text-align: center;">
                    ${!isService ? `<strong>${treatment.reorderLevel || 0}</strong>` : '---'}
                  </td>
                  <td style="text-align: center;">
                    ${!isService ? (treatment.expiryDateFrom || treatment.expiryDateTo ?
            `${treatment.expiryDateFrom ? formatDate(treatment.expiryDateFrom) : 'غير محدد'} - ${treatment.expiryDateTo ? formatDate(treatment.expiryDateTo) : 'غير محدد'}`
            : 'غير محدد') : '---'}
                  </td>
                  ` : ''}
                  <td style="text-align: center;">
                    <span style="color: ${status.class === 'danger' ? '#dc3545' :
          status.class === 'warning' ? '#ffc107' :
            status.class === 'info' ? '#0dcaf0' : '#28a745'};">
                      ${status.text}
                    </span>
                  </td>
                </tr>
              `;
    }).join('')}
            ${totalTreatments > 0 ? `
            <tr class="total-row">
              <td colspan="${totalMaterials > 0 ? '11' : '9'}" style="text-align: center;"><strong>الإجماليات</strong></td>
              <td style="text-align: center;"><strong>${totalCost.toFixed(2)} ${currency}</strong></td>
              <td style="text-align: center;"><strong>${totalValue.toFixed(2)} ${currency}</strong></td>
              <td style="text-align: center;"><strong>${((totalValue - totalCost) / totalCost * 100 || 0).toFixed(1)}%</strong></td>
              <td style="text-align: center;"><strong>${totalQuantity}</strong></td>
              ${totalMaterials > 0 ? `<td colspan="2"></td>` : ''}
              <td></td>
            </tr>
            ` : ''}
          </tbody>
        </table>
        <div class="footer">
          <p style="font-weight: bold; color: #4a90e2; margin-bottom: 10px;">
            📅 تم إنشاء التقرير في: ${new Date().toLocaleDateString('ar-LY')} - ${new Date().toLocaleTimeString('ar-LY', { hour: '2-digit', minute: '2-digit' })}
          </p>
          ${settings.clinicPhone ? `<p>📞 هاتف العيادة: ${settings.clinicPhone}</p>` : ''}
          ${settings.clinicAddress ? `<p>📍 عنوان العيادة: ${settings.clinicAddress}</p>` : ''}
          <p style="margin-top: 10px; color: #999; font-style: italic;">
            تم إنشاء هذا التقرير بواسطة نظام إدارة عيادة الأسنان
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
  }, [settings, getProfitMargin, getStockStatus, formatDuration, formatDate, showError]);

  const printFullInventory = useCallback(async () => {
    if (filteredTreatments.length === 0) {
      await showError('لا توجد علاجات/مواد لطباعتها');
      return;
    }
    printInventory(filteredTreatments, 'تقرير العلاجات والمواد الطبية');
  }, [filteredTreatments, printInventory, showError]);

  const printSelected = useCallback(async () => {
    if (selectedTreatments.length === 0) {
      await showError('لم يتم تحديد أي علاجات/مواد للطباعة');
      return;
    }
    const treatmentsToPrint = treatments.filter(t => selectedTreatments.includes(t.id));
    printInventory(treatmentsToPrint, 'تقرير العلاجات والمواد المحددة');
  }, [selectedTreatments, treatments, printInventory, showError]);

  const handlePrintLowStock = useCallback(async () => {
    const lowStockMaterials = treatments.filter(t =>
      t.type === 'material' && (t.quantity || 0) <= (t.reorderLevel || 5) && (t.quantity || 0) > 0
    );

    if (lowStockMaterials.length === 0) {
      await showSuccess('لا توجد مواد طبية منخفضة المخزون');
      return;
    }

    printInventory(lowStockMaterials, 'تقرير المواد الطبية المنخفضة المخزون');
  }, [treatments, printInventory, showSuccess]);

  const handlePrintOutOfStock = useCallback(async () => {
    const outOfStockMaterials = treatments.filter(t =>
      t.type === 'material' && (t.quantity || 0) === 0
    );

    if (outOfStockMaterials.length === 0) {
      await showSuccess('لا توجد مواد طبية منتهية المخزون');
      return;
    }

    printInventory(outOfStockMaterials, 'تقرير المواد الطبية المنتهية المخزون');
  }, [treatments, printInventory, showSuccess]);

  const handlePrintExpiringSoon = useCallback(async () => {
    const now = new Date();
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const expiringSoonMaterials = treatments.filter(t =>
      t.type === 'material' &&
      t.expiryDateTo &&
      new Date(t.expiryDateTo) > now &&
      new Date(t.expiryDateTo) <= thirtyDaysFromNow
    );

    if (expiringSoonMaterials.length === 0) {
      await showSuccess('لا توجد مواد طبية قاربت على الانتهاء');
      return;
    }

    printInventory(expiringSoonMaterials, 'تقرير المواد الطبية قاربت على الانتهاء');
  }, [treatments, printInventory, showSuccess]);

  const handlePrintExpired = useCallback(async () => {
    const expiredMaterials = treatments.filter(t =>
      t.type === 'material' &&
      t.expiryDateTo &&
      new Date(t.expiryDateTo) < new Date()
    );

    if (expiredMaterials.length === 0) {
      await showSuccess('لا توجد مواد طبية منتهية الصلاحية');
      return;
    }

    printInventory(expiredMaterials, 'تقرير المواد الطبية المنتهية الصلاحية');
  }, [treatments, printInventory, showSuccess]);

  if (loading) {
    return (
      <div className="page-container">
        <div className="loading-container">
          <div className="spinner-pro-blue"></div>
          <p className="loading-text">جاري تحميل العلاجات والمواد الطبية...</p>
        </div>
      </div>
    );
  }

  const servicesCount = treatments.filter(t => t.type === 'service').length;
  const materialsCount = treatments.filter(t => t.type === 'material').length;

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  const lowStockCount = treatments.filter(t =>
    t.type === 'material' && (t.quantity || 0) <= (t.reorderLevel || 5) && (t.quantity || 0) > 0
  ).length;

  const outOfStockCount = treatments.filter(t =>
    t.type === 'material' && (t.quantity || 0) === 0
  ).length;

  const expiringSoonCount = treatments.filter(t =>
    t.type === 'material' &&
    t.expiryDateTo &&
    new Date(t.expiryDateTo) > now &&
    new Date(t.expiryDateTo) <= thirtyDaysFromNow
  ).length;

  const expiredCount = treatments.filter(t =>
    t.type === 'material' &&
    t.expiryDateTo &&
    new Date(t.expiryDateTo) < now
  ).length;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-teeth me-2"></i>إدارة العلاجات والمواد الطبية</h1>
          <p>إدارة وعرض جميع العلاجات والمواد الطبية في العيادة</p>
        </div>
        <div className="d-flex gap-2 flex-wrap mobile-header-actions">
          <button
            className="btn btn-info btn-sm flex-fill"
            onClick={() => setShowStockMovementModal(true)}
          >
            <i className="fas fa-exchange-alt me-1"></i>
            الحركة
          </button>
          <button
            className="btn btn-outline-primary btn-sm"
            onClick={exportToExcel}
          >
            <i className="fas fa-file-export me-1"></i>
            تصدير
          </button>
          <button
            className="btn btn-success btn-sm flex-fill"
            onClick={printFullInventory}
          >
            <i className="fas fa-print me-1"></i>
            الكل ({filteredTreatments.length})
          </button>
          {selectedTreatments.length > 0 && (
            <button
              className="btn btn-warning btn-sm flex-fill"
              onClick={printSelected}
            >
              <i className="fas fa-print me-1"></i>
              المحدد ({selectedTreatments.length})
            </button>
          )}
          <button
            className="btn btn-primary btn-sm flex-fill"
            onClick={() => setShowTreatmentModal(true)}
          >
            <i className="fas fa-plus me-1"></i>
            إضافة
          </button>
        </div>
      </div>

      {/* بطاقات الإجماليات */}
      <div className="row mb-4">
        <div className="col-md-2 col-sm-6 mb-3">
          <div className="card h-100 border-start border-info border-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">إجمالي المواد</h6>
                  <h4 className="mb-0">{totals.totalMaterials}</h4>
                  <small className="text-info">وحدة</small>
                </div>
                <div className="avatar-sm">
                  <div className="avatar-title bg-light-info rounded-circle">
                    <i className="fas fa-boxes text-info fs-4"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-2 col-sm-6 mb-3">
          <div className="card h-100 border-start border-primary border-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">د.لقيمة التكلفة</h6>
                  <h4 className="mb-0">{totals.totalCostValue.toFixed(2)}</h4>
                  <small className="text-primary">دينار ليبي</small>
                </div>
                <div className="avatar-sm">
                  <div className="avatar-title bg-light-primary rounded-circle">
                    <i className="fas fa-money-bill-wave text-primary fs-4"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-2 col-sm-6 mb-3">
          <div className="card h-100 border-start border-success border-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">القيمة الشرائية</h6>
                  <h4 className="mb-0">{totals.totalPurchaseValue.toFixed(2)}</h4>
                  <small className="text-success">دينار ليبي</small>
                </div>
                <div className="avatar-sm">
                  <div className="avatar-title bg-light-success rounded-circle">
                    <i className="fas fa-shopping-cart text-success fs-4"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-2 col-sm-6 mb-3">
          <div className="card h-100 border-start border-warning border-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">في المخزون للبيع</h6>
                  <h4 className="mb-0">{totals.availableForSaleValue.toFixed(2)}</h4>
                  <small className="text-warning">دينار ليبي</small>
                </div>
                <div className="avatar-sm">
                  <div className="avatar-title bg-light-warning rounded-circle">
                    <i className="fas fa-store text-warning fs-4"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-2 col-sm-6 mb-3">
          <div className="card h-100 border-start border-danger border-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">تحتاج إعادة طلب</h6>
                  <h4 className="mb-0">{totals.lowStockValue.toFixed(2)}</h4>
                  <small className="text-danger">دينار ليبي</small>
                </div>
                <div className="avatar-sm">
                  <div className="avatar-title bg-light-danger rounded-circle">
                    <i className="fas fa-exclamation-triangle text-danger fs-4"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="col-md-2 col-sm-6 mb-3">
          <div className="card h-100 border-start border-dark border-4">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center">
                <div>
                  <h6 className="text-muted mb-1">منتهية الصلاحية</h6>
                  <h4 className="mb-0">{totals.expiredValue.toFixed(2)}</h4>
                  <small className="text-dark">دينار ليبي</small>
                </div>
                <div className="avatar-sm">
                  <div className="avatar-title bg-light-dark rounded-circle">
                    <i className="fas fa-calendar-times text-dark fs-4"></i>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* البحث المنظم في سطر واحد */}
      <div className="card mb-4">
        <div className="card-body p-3">
          <div className="row g-2 align-items-center">
            <div className="col-12 col-md-4">
              <div className="position-relative">
                <input
                  type="text"
                  placeholder="ابحث..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="form-control form-control-sm"
                  style={{ paddingRight: '2rem' }}
                />
                <i className="fas fa-search" style={{ position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', color: '#adb5bd', pointerEvents: 'none' }}></i>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                <option value="all">جميع الفئات</option>
                {categories.map(category => (
                  <option key={category.id || category.name} value={category.name}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
              >
                <option value="all">جميع الحالات</option>
                <option value="low">منخفضة</option>
                <option value="expired">منتهية</option>
                <option value="expiring_soon">خلال شهر</option>
              </select>
            </div>
            <div className="col-12 col-md-2">
              <button
                className="btn btn-outline-secondary btn-sm w-100"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('all');
                  setStockFilter('all');
                }}
              >
                <i className="fas fa-times me-1"></i>
                مسح
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* إحصائيات سريعة */}
      <div className="row mb-4">
        <div className="col-md-8">
          <div className="card">
            <div className="card-body">
              <div className="row">
                <div className="col-md-3 mb-3 mb-md-0">
                  <div className="text-center">
                    <div className="text-info">
                      <i className="fas fa-stethoscope fa-2x mb-2"></i>
                      <h5 className="mb-0">{servicesCount}</h5>
                      <small>العلاجات</small>
                    </div>
                  </div>
                </div>
                <div className="col-md-3 mb-3 mb-md-0">
                  <div className="text-center">
                    <div className="text-warning">
                      <i className="fas fa-pills fa-2x mb-2"></i>
                      <h5 className="mb-0">{materialsCount}</h5>
                      <small>المواد</small>
                    </div>
                  </div>
                </div>
                <div className="col-md-3 mb-3 mb-md-0">
                  <div className="text-center">
                    <div className="text-danger">
                      <i className="fas fa-exclamation-triangle fa-2x mb-2"></i>
                      <h5 className="mb-0">{lowStockCount + outOfStockCount}</h5>
                      <small>تحتاج مراجعة</small>
                    </div>
                  </div>
                </div>
                <div className="col-md-3">
                  <div className="text-center">
                    <div className="text-dark">
                      <i className="fas fa-calendar-times fa-2x mb-2"></i>
                      <h5 className="mb-0">{expiringSoonCount + expiredCount}</h5>
                      <small>صلاحية منتهية</small>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-4">
          <div className="card h-100">
            <div className="card-body d-flex flex-column justify-content-center">
              <div className="text-center">
                <h4 className="text-success mb-1">{filteredTreatments.length}</h4>
                <small className="text-muted">إجمالي النتائج المطابقة</small>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* أزرار التحكم */}
      {filteredTreatments.length > 0 && (
        <div className="card mb-3">
          <div className="card-body py-2">
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
              <div className="d-flex gap-2">
                <button
                  className="btn btn-sm btn-outline-primary"
                  onClick={selectAllTreatments}
                  title="تحديد الكل"
                >
                  <i className="fas fa-check-square me-1"></i>
                  تحديد الكل
                </button>
                <button
                  className="btn btn-sm btn-outline-secondary"
                  onClick={clearSelection}
                  disabled={selectedTreatments.length === 0}
                  title="إلغاء التحديد"
                >
                  <i className="fas fa-times me-1"></i>
                  إلغاء التحديد
                </button>
                {selectedTreatments.length > 0 && (
                  <button
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      const confirmed = await showDeleteConfirm(
                        `هل أنت متأكد من حذف ${selectedTreatments.length} عنصر؟`,
                        'هذا الإجراء لا يمكن التراجع عنه'
                      );
                      if (confirmed) {
                        for (const id of selectedTreatments) {
                          await deleteTreatment(id);
                        }
                        clearSelection();
                      }
                    }}
                    title="حذف المحدد"
                  >
                    <i className="fas fa-trash me-1"></i>
                    حذف المحدد
                  </button>
                )}
              </div>
              {selectedTreatments.length > 0 && (
                <span className="badge bg-primary">
                  <i className="fas fa-check-circle me-1"></i>
                  تم تحديد {selectedTreatments.length} من {filteredTreatments.length}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* جدول العلاجات والمواد */}
      <div className="card">
        <div className="card-header">
          <h5 className="mb-0">
            <i className="fas fa-list me-2"></i>
            قائمة العلاجات والمواد الطبية
            <span className="badge bg-secondary ms-2">{filteredTreatments.length}</span>
          </h5>
        </div>
        <div className="card-body p-0">
          <div className="table-scroll-container">
            <div 
              className={`table-responsive ${tableScroll.className}`} 
              ref={tableScroll.ref}
              onMouseDown={tableScroll.onMouseDown}
              onMouseLeave={tableScroll.onMouseLeave}
              onMouseUp={tableScroll.onMouseUp}
              onMouseMove={tableScroll.onMouseMove}
              style={{ ...tableScroll.style, maxHeight: '450px', overflowY: 'auto' }}
            >
              <table className="table table-hover mb-0">
                <thead style={{ position: 'sticky', top: 0, zIndex: 1, backgroundColor: '#f8f9fa' }}>
                  <tr>
                    <th width="50" className="text-center">
                      <input
                        type="checkbox"
                        className="form-check-input"
                        checked={filteredTreatments.length > 0 && selectedTreatments.length === filteredTreatments.length}
                        onChange={(e) => {
                          if (e.target.checked) {
                            selectAllTreatments();
                          } else {
                            clearSelection();
                          }
                        }}
                        title="تحديد/إلغاء تحديد الكل"
                      />
                    </th>
                    <th width="80">النوع</th>
                    <th width="200">الاسم والوصف</th>
                    <th width="100">الفئة</th>
                    <th width="100">الكود الطبي</th>
                    <th width="90">التكلفة</th>
                    <th width="90">السعر</th>
                    <th width="80">الربح %</th>
                    <th width="100">{materialsCount > 0 ? 'الكمية/المدة' : 'المدة'}</th>
                    {materialsCount > 0 && (
                      <>
                        <th width="100">حد إعادة الطلب</th>
                        <th width="120">تاريخ الصلاحية</th>
                      </>
                    )}
                    <th width="120">الحالة</th>
                    <th width="100" className="text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTreatments.map(treatment => {
                    if (!treatment) return null;
                    const status = getStockStatus(treatment);
                    const profitMargin = getProfitMargin(treatment.cost, treatment.price);
                    const isSelected = selectedTreatments.includes(treatment.id);
                    const isService = treatment.type === 'service';
                    const isExpired = status.text === 'منتهي الصلاحية';
                    const isExpiringSoon = status.text === 'قارب على الانتهاء';

                    return (
                      <tr
                        key={treatment.id}
                        className={`${isSelected ? 'table-active' : ''} ${isExpired ? 'table-danger' : ''} ${isExpiringSoon ? 'table-warning' : ''}`}
                        style={{
                          backgroundColor: isSelected ? '#e8f4fd' : '',
                          borderLeft: `4px solid ${isService ? '#4a90e2' : status.class === 'danger' ? '#dc3545' : status.class === 'warning' ? '#ffc107' : '#28a745'}`
                        }}
                      >
                        <td className="text-center">
                          <input
                            type="checkbox"
                            className="form-check-input"
                            checked={isSelected}
                            onChange={() => toggleTreatmentSelection(treatment.id)}
                            title="تحديد العلاج/المادة"
                          />
                        </td>
                        <td>
                          <span className={`badge ${isService ? 'bg-info' : 'bg-warning'}`}>
                            <i className={`fas ${isService ? 'fa-stethoscope' : 'fa-pills'} me-1`}></i>
                            {isService ? 'خدمة' : 'مادة'}
                          </span>
                        </td>
                        <td>
                          <div>
                            <strong className="d-block mb-1">{treatment.name}</strong>
                            {treatment.medicalCode && (
                              <small className="text-muted d-block">
                                <i className="fas fa-barcode me-1"></i>
                                كود: {treatment.medicalCode}
                              </small>
                            )}
                            {treatment.description && (
                              <small className="text-muted d-block text-truncate" style={{ maxWidth: '200px' }}>
                                <i className="fas fa-align-left me-1"></i>
                                {treatment.description}
                              </small>
                            )}
                            {treatment.difficultyLevel && treatment.difficultyLevel !== 'medium' && (
                              <small className={`badge bg-${getDifficultyColor(treatment.difficultyLevel)} mt-1`}>
                                {getDifficultyText(treatment.difficultyLevel)}
                              </small>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="badge bg-secondary">{treatment.category}</span>
                        </td>
                        <td>
                          {treatment.medicalCode ? (
                            <code className="text-primary">{treatment.medicalCode}</code>
                          ) : (
                            <span className="text-muted">---</span>
                          )}
                        </td>
                        <td>
                          {!isService ? (
                            <span className="fw-bold text-primary">
                              {(treatment.cost || 0).toFixed(2)} د.ل
                            </span>
                          ) : (
                            <span className="text-muted">---</span>
                          )}
                        </td>
                        <td>
                          <span className="fw-bold text-success">
                            {(treatment.price || 0).toFixed(2)} د.ل
                          </span>
                        </td>
                        <td>
                          {!isService ? (
                            <span className={`fw-bold ${profitMargin > 0 ? 'text-success' : profitMargin < 0 ? 'text-danger' : 'text-muted'}`}>
                              {profitMargin}%
                            </span>
                          ) : (
                            <span className="text-muted">---</span>
                          )}
                        </td>
                        <td>
                          {isService ? (
                            <div>
                              <i className="fas fa-clock text-info me-1"></i>
                              {formatDuration(treatment.duration)}
                            </div>
                          ) : (
                            <div>
                              <span className={`fw-bold ${status.class === 'danger' ? 'text-danger' : status.class === 'warning' ? 'text-warning' : 'text-success'}`}>
                                {treatment.quantity || 0}
                              </span>
                            </div>
                          )}
                        </td>
                        {materialsCount > 0 && (
                          <>
                            <td>
                              <div className="text-center">
                                {!isService ? (
                                  <span className="fw-bold text-info">
                                    {treatment.reorderLevel || 5}
                                  </span>
                                ) : (
                                  <span className="text-muted">---</span>
                                )}
                              </div>
                            </td>
                            <td>
                              <div className="text-center">
                                {!isService ? (
                                  treatment.expiryDateFrom || treatment.expiryDateTo ? (
                                    <div>
                                      <small className="d-block text-muted">
                                        من: {formatDate(treatment.expiryDateFrom)}
                                      </small>
                                      <small className="d-block text-muted">
                                        إلى: {formatDate(treatment.expiryDateTo)}
                                      </small>
                                    </div>
                                  ) : (
                                    <span className="text-muted">غير محدد</span>
                                  )
                                ) : (
                                  <span className="text-muted">---</span>
                                )}
                              </div>
                            </td>
                          </>
                        )}
                        <td>
                          <span className={`badge bg-${status.class}`}>
                            <i className={`fas ${status.icon || 'fa-info-circle'} me-1`}></i>
                            {status.text}
                          </span>
                          {isExpired && (
                            <div className="mt-1">
                              <small className="text-danger">
                                <i className="fas fa-exclamation-circle me-1"></i>
                                منتهية الصلاحية
                              </small>
                            </div>
                          )}
                          {isExpiringSoon && (
                            <div className="mt-1">
                              <small className="text-warning">
                                <i className="fas fa-clock me-1"></i>
                                تنتهي قريباً
                              </small>
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="btn-group btn-group-sm">
                            <button
                              className="btn btn-outline-primary"
                              onClick={() => editTreatment(treatment)}
                              title="تعديل"
                            >
                              <i className="fas fa-edit"></i>
                            </button>
                            {treatment.type === 'material' && (
                              <button
                                className="btn btn-outline-info"
                                onClick={() => openAdjustQuantityModal(treatment)}
                                title="ضبط الكمية"
                              >
                                <i className="fas fa-plus-minus"></i>
                              </button>
                            )}
                            <button
                              className="btn btn-outline-danger"
                              onClick={() => deleteTreatment(treatment.id)}
                              title="حذف"
                            >
                              <i className="fas fa-trash"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTreatments.length === 0 && (
                    <tr>
                      <td colSpan={materialsCount > 0 ? 13 : 11} className="text-center py-5">
                        <div className="empty-state">
                          <i className="fas fa-stethoscope fa-4x text-muted mb-4"></i>
                          <h4 className="text-muted">لا توجد علاجات أو مواد طبية</h4>
                          <p className="text-muted mb-4">
                            {searchTerm || selectedCategory !== 'all' || stockFilter !== 'all'
                              ? 'لم يتم العثور على علاجات أو مواد تطابق بحثك'
                              : 'لم تقم بإضافة أي علاجات أو مواد طبية بعد'
                            }
                          </p>
                          <div className="d-flex gap-3 justify-content-center">
                            {!searchTerm && selectedCategory === 'all' && stockFilter === 'all' && (
                              <button
                                className="btn btn-primary btn-lg"
                                onClick={() => setShowTreatmentModal(true)}
                              >
                                <i className="fas fa-plus me-2"></i>
                                إضافة أول علاج/مادة
                              </button>
                            )}
                            {(searchTerm || selectedCategory !== 'all' || stockFilter !== 'all') && (
                              <button
                                className="btn btn-secondary"
                                onClick={() => {
                                  setSearchTerm('');
                                  setSelectedCategory('all');
                                  setStockFilter('all');
                                }}
                              >
                                <i className="fas fa-times me-2"></i>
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

      {/* Modal إضافة/تعديل علاج/مادة */}
      {showTreatmentModal && (
        <div className="modal-overlay show">
          <div className="modal-content modal-lg">
            <div className="modal-header bg-primary text-white">
              <h5 className="modal-title">
                <i className={`fas ${editingTreatment ? 'fa-edit' : 'fa-plus'} me-2`}></i>
                {editingTreatment ? 'تعديل علاج/مادة طبية' : 'إضافة خدمة او منتجات جديدة'}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowTreatmentModal(false);
                  resetForm();
                }}
              ></button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-body">
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      اسم العلاج/المادة <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      name="name"
                      className="form-control"
                      value={formData.name}
                      onChange={handleInputChange}
                      required
                      placeholder="أدخل اسم العلاج أو المادة الطبية"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      الفئة <span className="text-danger">*</span>
                    </label>
                    <div className="input-group mb-2">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="ابحث عن فئة..."
                        value={treatmentCategorySearch}
                        onChange={(e) => setTreatmentCategorySearch(e.target.value)}
                      />
                      <span className="input-group-text">
                        <i className="fas fa-search"></i>
                      </span>
                    </div>
                    <div className="border rounded" style={{ maxHeight: '150px', overflowY: 'auto' }}>
                      {filteredCategoriesForModal.length === 0 ? (
                        <div className="text-center text-muted p-3">
                          لا توجد فئات مطابقة للبحث
                        </div>
                      ) : (
                        filteredCategoriesForModal.map(category => (
                          <div
                            key={category.id || category.name}
                            className={`p-2 border-bottom cursor-pointer ${formData.category === category.name ? 'bg-primary text-white' : 'bg-light'}`}
                            onClick={() => setFormData(prev => ({ ...prev, category: category.name }))}
                            style={{ cursor: 'pointer' }}
                          >
                            <div className="d-flex justify-content-between align-items-center">
                              <span>{category.name}</span>
                              <span className={`badge ${category.type === 'service' ? 'bg-info' : 'bg-warning'}`}>
                                {category.type === 'service' ? 'خدمة' : 'مادة'}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    {formData.category && (
                      <div className="mt-2">
                        <span className="badge bg-success">
                          <i className="fas fa-check me-1"></i>
                          الفئة المحددة: {formData.category}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="row mb-4">
                  <div className="col-md-4">
                    <div className="card">
                      <div className="card-body">
                        <label className="form-label fw-bold">
                          نوع العلاج/المادة <span className="text-danger">*</span>
                        </label>
                        <div className="form-check mb-2">
                          <input
                            type="radio"
                            id="type-service"
                            name="type"
                            className="form-check-input"
                            value="service"
                            checked={formData.type === 'service'}
                            onChange={handleInputChange}
                          />
                          <label className="form-check-label" htmlFor="type-service">
                            <i className="fas fa-stethoscope me-2 text-info"></i>
                            خدمة (علاج)
                          </label>
                        </div>
                        <div className="form-check">
                          <input
                            type="radio"
                            id="type-material"
                            name="type"
                            className="form-check-input"
                            value="material"
                            checked={formData.type === 'material'}
                            onChange={handleInputChange}
                          />
                          <label className="form-check-label" htmlFor="type-material">
                            <i className="fas fa-pills me-2 text-warning"></i>
                            مادة طبية
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="col-md-4">
                    <div className="card">
                      <div className="card-body">
                        <label className="form-label fw-bold">
                          {formData.type === 'service' ? 'مدة العلاج (دقيقة)' : 'الكمية المتوفرة'}
                          <span className="text-danger">*</span>
                        </label>
                        <input
                          type="number"
                          name={formData.type === 'service' ? 'duration' : 'quantity'}
                          className="form-control"
                          value={formData.type === 'service' ? formData.duration : formData.quantity}
                          onChange={handleInputChange}
                          min={formData.type === 'service' ? "1" : "0"}
                          required
                          placeholder={formData.type === 'service' ? "30" : "0"}
                        />
                        <small className="text-muted">
                          {formData.type === 'service'
                            ? 'المدة التقريبية للعلاج بالدقائق'
                            : 'الكمية المتوفرة في المخزون'
                          }
                        </small>
                      </div>
                    </div>
                  </div>

                  <div className="col-md-4">
                    <div className="card">
                      <div className="card-body">
                        <label className="form-label fw-bold">الكود الطبي</label>
                        <input
                          type="text"
                          name="medicalCode"
                          className="form-control"
                          value={formData.medicalCode}
                          onChange={handleInputChange}
                          placeholder="كود العلاج الطبي"
                        />
                        <small className="text-muted">الكود المستخدم في السجلات الطبية</small>
                      </div>
                    </div>
                  </div>
                </div>

                {formData.type === 'material' && (
                  <div className="row mb-4">
                    <div className="col-md-4">
                      <div className="card">
                        <div className="card-body">
                          <label className="form-label fw-bold">
                            حد إعادة الطلب <span className="text-danger">*</span>
                          </label>
                          <input
                            type="number"
                            name="reorderLevel"
                            className="form-control"
                            value={formData.reorderLevel}
                            onChange={handleInputChange}
                            min="0"
                            required={formData.type === 'material'}
                            placeholder="5"
                          />
                          <small className="text-muted">عند وصول الكمية إلى هذا الحد، يتم إرسال إنذار</small>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-4">
                      <div className="card">
                        <div className="card-body">
                          <label className="form-label fw-bold">تاريخ بداية الصلاحية</label>
                          <input
                            type="date"
                            name="expiryDateFrom"
                            className="form-control"
                            value={formData.expiryDateFrom}
                            onChange={handleInputChange}
                          />
                          <small className="text-muted">تاريخ بداية صلاحية المادة</small>
                        </div>
                      </div>
                    </div>

                    <div className="col-md-4">
                      <div className="card">
                        <div className="card-body">
                          <label className="form-label fw-bold">تاريخ نهاية الصلاحية</label>
                          <input
                            type="date"
                            name="expiryDateTo"
                            className="form-control"
                            value={formData.expiryDateTo}
                            onChange={handleInputChange}
                          />
                          <small className="text-muted">تاريخ انتهاء صلاحية المادة</small>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="row mb-4">
                  {formData.type === 'material' && (
                    <div className="col-md-6">
                      <div className="card">
                        <div className="card-body">
                          <label className="form-label fw-bold">
                            تكلفة الشراء (د.ل) <span className="text-danger">*</span>
                          </label>
                          <input
                            type="number"
                            name="cost"
                            className="form-control"
                            value={formData.cost}
                            onChange={handleInputChange}
                            step="0.01"
                            min="0"
                            required={formData.type === 'material'}
                            placeholder="0.00"
                          />
                          <small className="text-muted">تكلفة شراء المادة للعيادة</small>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className={formData.type === 'material' ? 'col-md-6' : 'col-md-12'}>
                    <div className="card">
                      <div className="card-body">
                        <label className="form-label fw-bold">
                          {formData.type === 'service' ? 'سعر العلاج (د.ل)' : 'سعر البيع (د.ل)'}
                          <span className="text-danger">*</span>
                        </label>
                        <input
                          type="number"
                          name="price"
                          className="form-control"
                          value={formData.price}
                          onChange={handleInputChange}
                          step="0.01"
                          min="0"
                          required
                          placeholder="0.00"
                        />
                        <small className="text-muted">
                          {formData.type === 'service'
                            ? 'سعر الخدمة للمريض'
                            : 'سعر البيع للمريض'
                          }
                        </small>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card mb-4">
                  <div className="card-body">
                    <label className="form-label fw-bold">الوصف</label>
                    <textarea
                      name="description"
                      className="form-control"
                      value={formData.description}
                      onChange={handleInputChange}
                      rows="2"
                      placeholder="وصف مختصر للعلاج أو المادة الطبية..."
                    ></textarea>
                    <small className="text-muted">وصف مفيد للطاقم الطبي</small>
                  </div>
                </div>

                {formData.type === 'service' && (
                  <div className="row mb-4">
                    <div className="col-md-6">
                      <div className="card">
                        <div className="card-body">
                          <label className="form-label fw-bold">تعليمات الرعاية اللاحقة</label>
                          <textarea
                            name="aftercareInstructions"
                            className="form-control"
                            value={formData.aftercareInstructions}
                            onChange={handleInputChange}
                            rows="2"
                            placeholder="تعليمات للمريض بعد العلاج..."
                          ></textarea>
                        </div>
                      </div>
                    </div>
                    <div className="col-md-6">
                      <div className="card">
                        <div className="card-body">
                          <label className="form-label fw-bold">مستوى الصعوبة</label>
                          <select
                            name="difficultyLevel"
                            className="form-select"
                            value={formData.difficultyLevel}
                            onChange={handleInputChange}
                          >
                            <option value="easy">سهل</option>
                            <option value="medium">متوسط</option>
                            <option value="hard">صعب</option>
                            <option value="expert">متقدم</option>
                          </select>
                          <small className="text-muted">مستوى تعقيد العلاج</small>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="card mb-4">
                  <div className="card-body">
                    <label className="form-label fw-bold">صورة العلاج/المادة</label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="form-control"
                      onChange={handleImageUpload}
                    />
                    <small className="text-muted d-block mt-2">يمكنك رفع صورة للعلاج أو المادة الطبية (حد أقصى 5MB)</small>
                  </div>
                </div>

                {formData.image && (
                  <div className="card mb-4">
                    <div className="card-body">
                      <label className="form-label fw-bold">معاينة الصورة:</label>
                      <div className="text-center">
                        <img
                          src={formData.image}
                          alt="معاينة الصورة"
                          className="img-thumbnail"
                          style={{ maxHeight: '200px', maxWidth: '100%' }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger mt-2"
                          onClick={() => setFormData(prev => ({ ...prev, image: '' }))}
                        >
                          <i className="fas fa-trash me-1"></i>
                          إزالة الصورة
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {formData.type === 'material' && formData.cost && formData.price && (
                  <div className="alert alert-info">
                    <div className="row">
                      <div className="col-md-4">
                        <i className="fas fa-chart-line me-2"></i>
                        <strong>هامش الربح:</strong> {getProfitMargin(formData.cost, formData.price)}%
                      </div>
                      <div className="col-md-4">
                        <i className="fas fa-calculator me-2"></i>
                        <strong>الربح:</strong> {parseFloat(formData.price) - parseFloat(formData.cost)} د.ل
                      </div>
                    </div>
                  </div>
                )}

                {formData.type === 'service' && formData.price && (
                  <div className="alert alert-info">
                    <div className="row">
                      <div className="col-md-4">
                        <i className="fas fa-money-bill-wave me-2"></i>
                        <strong>سعر العلاج:</strong> {formData.price} د.ل
                      </div>
                      {formData.duration && (
                        <div className="col-md-4">
                          <i className="fas fa-clock me-2"></i>
                          <strong>مدة العلاج:</strong> {formatDuration(formData.duration)}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowTreatmentModal(false);
                    resetForm();
                  }}
                >
                  <i className="fas fa-times me-2"></i>
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary">
                  <i className={`fas ${editingTreatment ? 'fa-save' : 'fa-plus'} me - 2`}></i>
                  {editingTreatment ? 'تحديث العلاج/المادة' : 'إضافة العلاج/المادة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal حركة المخزون */}
      {showStockMovementModal && (
        <div className="modal-overlay show">
          <div className="modal-content modal-xl">
            <div className="modal-header bg-info text-white">
              <h5 className="modal-title">
                <i className="fas fa-exchange-alt me-2"></i>
                حركة المخزون
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowStockMovementModal(false);
                  setStockMovementSearch({
                    date: '',
                    month: '',
                    year: '',
                    category: '',
                    productName: ''
                  });
                }}
              ></button>
            </div>
            <div className="modal-body">
              {/* فلتر حركة المخزون */}
              <div className="card mb-4">
                <div className="card-body">
                  <h6 className="mb-3">بحث في حركة المخزون</h6>
                  <div className="row g-3">
                    <div className="col-md-3">
                      <label className="form-label">التاريخ</label>
                      <input
                        type="date"
                        name="date"
                        className="form-control"
                        value={stockMovementSearch.date}
                        onChange={handleStockMovementSearchChange}
                      />
                    </div>
                    <div className="col-md-2">
                      <label className="form-label">الشهر</label>
                      <select
                        name="month"
                        className="form-select"
                        value={stockMovementSearch.month}
                        onChange={handleStockMovementSearchChange}
                      >
                        <option value="">كل الشهور</option>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(month => (
                          <option key={month} value={month}>{month}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-2">
                      <label className="form-label">السنة</label>
                      <select
                        name="year"
                        className="form-select"
                        value={stockMovementSearch.year}
                        onChange={handleStockMovementSearchChange}
                      >
                        <option value="">كل السنوات</option>
                        {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map(year => (
                          <option key={year} value={year}>{year}</option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-2">
                      <label className="form-label">الفئة</label>
                      <input
                        type="text"
                        name="category"
                        className="form-control"
                        value={stockMovementSearch.category}
                        onChange={handleStockMovementSearchChange}
                        placeholder="ابحث بالفئة"
                      />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label">اسم العلاج/المادة</label>
                      <input
                        type="text"
                        name="productName"
                        className="form-control"
                        value={stockMovementSearch.productName}
                        onChange={handleStockMovementSearchChange}
                        placeholder="ابحث بالاسم"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* جدول حركة المخزون */}
              <div 
                className={`table-responsive ${stockModalScroll.className}`}
                ref={stockModalScroll.ref}
                onMouseDown={stockModalScroll.onMouseDown}
                onMouseLeave={stockModalScroll.onMouseLeave}
                onMouseUp={stockModalScroll.onMouseUp}
                onMouseMove={stockModalScroll.onMouseMove}
                style={{ ...stockModalScroll.style, maxHeight: '450px', overflowY: 'auto' }}
              >
                <table className="table table-hover">
                  <thead style={{ position: 'sticky', top: 0, zIndex: 1, backgroundColor: '#f8f9fa' }}>
                    <tr>
                      <th>#</th>
                      <th>التاريخ</th>
                      <th>المنتج</th>
                      <th>الفئة</th>
                      <th>نوع الحركة</th>
                      <th>الكمية</th>
                      <th>الكمية السابقة</th>
                      <th>الكمية الجديدة</th>
                      <th>السبب</th>
                      <th>ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStockMovements.map((movement, index) => (
                      <tr key={index}>
                        <td>{index + 1}</td>
                        <td>{formatDateTime(movement.date || movement.createdAt)}</td>
                        <td>
                          <strong>{movement.productName}</strong>
                          <br />
                          <small className="text-muted">ID: {movement.productId}</small>
                        </td>
                        <td>{movement.category}</td>
                        <td>
                          <span className={`badge ${movement.type === 'إضافة' ? 'bg-success' :
                            movement.type === 'إنقاص' ? 'bg-danger' :
                              movement.type === 'حذف' ? 'bg-dark' : 'bg-info'
                            }`}>
                            {movement.type}
                          </span>
                        </td>
                        <td>{movement.quantity}</td>
                        <td>{movement.previousQuantity}</td>
                        <td>{movement.newQuantity}</td>
                        <td>{movement.reason}</td>
                        <td>{movement.notes || '-'}</td>
                      </tr>
                    ))}
                    {filteredStockMovements.length === 0 && (
                      <tr>
                        <td colSpan="10" className="text-center py-4">
                          <i className="fas fa-exchange-alt fa-2x text-muted mb-3"></i>
                          <p className="text-muted">لا توجد حركات مخزون</p>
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
                  setShowStockMovementModal(false);
                  setStockMovementSearch({
                    date: '',
                    month: '',
                    year: '',
                    category: '',
                    productName: ''
                  });
                }}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal ضبط الكمية */}
      {showAdjustQuantityModal && selectedMaterial && (
        <div className="modal-overlay show">
          <div className="modal-content modal-lg">
            <div className="modal-header bg-warning text-white">
              <h5 className="modal-title">
                <i className="fas fa-plus-minus me-2"></i>
                ضبط كمية المادة: {selectedMaterial.name}
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowAdjustQuantityModal(false);
                  setSelectedMaterial(null);
                }}
              ></button>
            </div>
            <div className="modal-body">
              <div className="row mb-4">
                <div className="col-md-6">
                  <div className="card">
                    <div className="card-body">
                      <h6>المعلومات الحالية</h6>
                      <p><strong>الكمية الحالية:</strong> {selectedMaterial.quantity || 0}</p>
                      <p><strong>حد إعادة الطلب:</strong> {selectedMaterial.reorderLevel || 5}</p>
                      {selectedMaterial.expiryDateFrom && (
                        <p><strong>تاريخ الصلاحية من:</strong> {formatDate(selectedMaterial.expiryDateFrom)}</p>
                      )}
                      {selectedMaterial.expiryDateTo && (
                        <p><strong>تاريخ الصلاحية إلى:</strong> {formatDate(selectedMaterial.expiryDateTo)}</p>
                      )}
                    </div>
                  </div>
                </div>
                <div className="col-md-6">
                  <div className="card">
                    <div className="card-body">
                      <h6>التكلفة والقيمة</h6>
                      <p><strong>تكلفة الوحدة:</strong> {selectedMaterial.cost || 0} د.ل</p>
                      <p><strong>قيمة المخزون الحالية:</strong> {(selectedMaterial.cost || 0) * (selectedMaterial.quantity || 0)} د.ل</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="row">
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">نوع التعديل</label>
                  <select
                    name="adjustmentType"
                    className="form-select"
                    value={adjustmentData.adjustmentType}
                    onChange={handleAdjustmentChange}
                  >
                    <option value="add">إضافة كمية</option>
                    <option value="subtract">إنقاص كمية</option>
                  </select>
                </div>
                <div className="col-md-6 mb-3">
                  <label className="form-label fw-bold">الكمية</label>
                  <input
                    type="number"
                    name="quantity"
                    className="form-control"
                    value={adjustmentData.quantity}
                    onChange={handleAdjustmentChange}
                    min="1"
                    required
                  />
                </div>
              </div>

              <div className="row mb-3">
                <div className="col-md-6">
                  <label className="form-label">تاريخ بداية الصلاحية الجديد (اختياري)</label>
                  <input
                    type="date"
                    name="expiryDateFrom"
                    className="form-control"
                    value={adjustmentData.expiryDateFrom}
                    onChange={handleAdjustmentChange}
                  />
                </div>
                <div className="col-md-6">
                  <label className="form-label">تاريخ نهاية الصلاحية الجديد (اختياري)</label>
                  <input
                    type="date"
                    name="expiryDateTo"
                    className="form-control"
                    value={adjustmentData.expiryDateTo}
                    onChange={handleAdjustmentChange}
                  />
                </div>
              </div>

              <div className="row mb-3">
                <div className="col-md-6">
                  <label className="form-label">السبب (اختياري)</label>
                  <select
                    name="reason"
                    className="form-select"
                    value={adjustmentData.reason}
                    onChange={handleAdjustmentChange}
                  >
                    <option value="">اختر السبب</option>
                    <option value="شراء جديد">شراء جديد</option>
                    <option value="إرجاع مريض">إرجاع مريض</option>
                    <option value="تعديل مخزون">تعديل مخزون</option>
                    <option value="استخدام علاجي">استخدام علاجي</option>
                    <option value="هالك">هالك</option>
                    <option value="ضياع">ضياع</option>
                    <option value="تحويل بين الفروع">تحويل بين الفروع</option>
                  </select>
                </div>
                <div className="col-md-6">
                  <label className="form-label">ملاحظات إضافية</label>
                  <input
                    type="text"
                    name="notes"
                    className="form-control"
                    value={adjustmentData.notes}
                    onChange={handleAdjustmentChange}
                    placeholder="ملاحظات إضافية..."
                  />
                </div>
              </div>

              <div className="alert alert-info">
                <div className="row">
                  <div className="col-md-4">
                    <strong>الكمية الحالية:</strong> {selectedMaterial.quantity || 0}
                  </div>
                  <div className="col-md-4">
                    <strong>الكمية بعد التعديل:</strong> {
                      adjustmentData.adjustmentType === 'add'
                        ? (selectedMaterial.quantity || 0) + parseInt(adjustmentData.quantity || 0)
                        : (selectedMaterial.quantity || 0) - parseInt(adjustmentData.quantity || 0)
                    }
                  </div>
                  <div className="col-md-4">
                    <strong>التغيير:</strong> {
                      adjustmentData.adjustmentType === 'add' ? '+' : '-'
                    }{adjustmentData.quantity || 0}
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowAdjustQuantityModal(false);
                  setSelectedMaterial(null);
                }}
              >
                إلغاء
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={deleteExpiredMaterials}
              >
                <i className="fas fa-trash me-2"></i>
                حذف المواد المنتهية
              </button>
              <button
                type="button"
                className="btn btn-warning"
                onClick={handleAdjustQuantity}
              >
                <i className="fas fa-save me-2"></i>
                حفظ التعديل
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Treatments;