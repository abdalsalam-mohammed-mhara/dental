// components/Expenses.js
import React, { useState, useEffect, useCallback } from 'react';
import {
  getExpenses,
  addExpense,
  updateExpense,
  deleteExpense as deleteExpenseAPI,
  getSettings
} from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import { useDraggableScroll } from '../hooks/useDraggableScroll';

const Expenses = ({ user }) => {
  const { activeBranch } = useBranch();
  const { showSuccess, showError, showDeleteConfirm } = useModal();
  const tableScroll = useDraggableScroll();
  const [expenses, setExpenses] = useState([]);
  const [filteredExpenses, setFilteredExpenses] = useState([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState({});

  const [newExpense, setNewExpense] = useState({
    id: '',
    description: '',
    amount: '',
    category: '',
    date: new Date().toISOString().split('T')[0],
    paymentMethod: 'cash',
    accountNumber: '',
    notes: ''
  });

  const [editingExpense, setEditingExpense] = useState(null);

  const categories = [
    'رواتب',
    'إيجار',
    'كهرباء',
    'ماء',
    'إنترنت',
    'صيانة',
    'نقل',
    'مواد مكتبية',
    'تسويق',
    'ضرائب',
    'تأمين',
    'أخرى'
  ];


  const loadSettings = useCallback(async () => {
    try {
      const settingsData = await getSettings();
      setSettings(settingsData || {});
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    try {
      setLoading(true);
      const expensesData = await getExpenses(activeBranch?.id) || [];
      const safeExpenses = expensesData.map(expense => ({
        ...expense,
        amount: typeof expense.amount === 'number' ? expense.amount : parseFloat(expense.amount) || 0
      }));

      // Sort by date (newest first) - items without dates appear at the bottom
      const sortedExpenses = [...safeExpenses].sort((a, b) => {
        const dateA = a.createdAt || a.date;
        const dateB = b.createdAt || b.date;

        if (dateA && dateB) return new Date(dateB) - new Date(dateA);
        if (dateA && !dateB) return -1;
        if (!dateA && dateB) return 1;
        return 0;
      });

      setExpenses(sortedExpenses);
      setFilteredExpenses(sortedExpenses);
    } catch (error) {
      console.error('Error loading expenses:', error);
      await showError('خطأ في تحميل المصروفات');
    } finally {
      setLoading(false);
    }
  }, [activeBranch, showError]);

  const filterExpenses = useCallback(() => {
    let filtered = expenses;

    if (searchTerm) {
      filtered = filtered.filter(expense =>
        expense.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        expense.notes?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (filterCategory !== 'all') {
      filtered = filtered.filter(expense => expense.category === filterCategory);
    }

    if (dateFilter) {
      filtered = filtered.filter(expense => expense.date === dateFilter);
    }

    // Sort by date (newest first) - clone array before sorting to avoid mutation
    setFilteredExpenses([...filtered].sort((a, b) => new Date(b.createdAt || b.date || 0) - new Date(a.createdAt || a.date || 0)));
  }, [expenses, searchTerm, filterCategory, dateFilter]);

  useEffect(() => {
    loadExpenses();
    loadSettings();
  }, [loadExpenses, loadSettings]);

  useEffect(() => {
    filterExpenses();
  }, [filterExpenses, expenses, searchTerm, filterCategory, dateFilter]);

  const handleAddExpense = async (e) => {
    e.preventDefault();

    if (!activeBranch?.id) {
      await showError('يرجى اختيار فرع أولاً');
      return;
    }

    const expenseData = {
      ...newExpense,
      amount: parseFloat(newExpense.amount) || 0,
      date: newExpense.date || new Date().toISOString().split('T')[0],
      branchId: activeBranch.id,
      workerName: user?.username || user?.email || 'غير معروف'
    };

    try {
      const result = await addExpense(expenseData);
      if (result.success) {
        await loadExpenses();
      }

      setNewExpense({
        id: '',
        description: '',
        amount: '',
        category: '',
        date: new Date().toISOString().split('T')[0],
        paymentMethod: 'cash',
        accountNumber: '',
        notes: ''
      });

      setShowAddForm(false);
      await showSuccess('تم إضافة المصروف بنجاح!');
    } catch (error) {
      console.error('Error adding expense:', error);
      await showError('خطأ في إضافة المصروف');
    }
  };

  const handleEditExpense = (expense) => {
    setEditingExpense(expense);
    setNewExpense({
      ...expense,
      amount: expense.amount.toString()
    });
    setShowAddForm(true);
  };

  const handleUpdateExpense = async (e) => {
    e.preventDefault();

    const updatedExpenseData = {
      ...newExpense,
      amount: parseFloat(newExpense.amount) || 0,
      workerName: editingExpense.workerName || user?.username || user?.email || 'غير معروف'
    };

    try {
      await updateExpense(editingExpense.id, updatedExpenseData);

      const updatedExpenses = expenses.map(expense =>
        expense.id === editingExpense.id ? { ...updatedExpenseData, id: editingExpense.id } : expense
      );
      setExpenses(updatedExpenses);

      setEditingExpense(null);
      setShowAddForm(false);
      setNewExpense({
        id: '',
        description: '',
        amount: '',
        category: '',
        date: new Date().toISOString().split('T')[0],
        paymentMethod: 'cash',
        accountNumber: '',
        notes: ''
      });

      await showSuccess('تم تحديث المصروف بنجاح!');
    } catch (error) {
      console.error('Error updating expense:', error);
      await showError('خطأ في تحديث المصروف');
    }
  };

  const handleDeleteExpense = async (id) => {
    const confirmed = await showDeleteConfirm('هل أنت متأكد من حذف هذا المصروف؟');
    if (confirmed) {
      try {
        await deleteExpenseAPI(id);
        const updatedExpenses = expenses.filter(expense => expense.id !== id);
        setExpenses(updatedExpenses);
        await showSuccess('تم حذف المصروف بنجاح!');
      } catch (error) {
        console.error('Error deleting expense:', error);
        await showError('خطأ في حذف المصروف');
      }
    }
  };

  const getCategoryIcon = (category) => {
    switch (category) {
      case 'رواتب':
        return 'fas fa-money-bill-wave';
      case 'إيجار':
        return 'fas fa-home';
      case 'كهرباء':
        return 'fas fa-bolt';
      case 'ماء':
        return 'fas fa-tint';
      case 'إنترنت':
        return 'fas fa-wifi';
      case 'صيانة':
        return 'fas fa-tools';
      case 'نقل':
        return 'fas fa-car';
      case 'مواد مكتبية':
        return 'fas fa-pencil-alt';
      case 'تسويق':
        return 'fas fa-bullhorn';
      case 'ضرائب':
        return 'fas fa-file-invoice-dollar';
      case 'تأمين':
        return 'fas fa-shield-alt';
      default:
        return 'fas fa-receipt';
    }
  };

  const getPaymentMethodText = (method) => {
    switch (method) {
      case 'cash': return 'نقدي';
      case 'card': return 'بطاقة';
      case 'transfer': return 'حوالة';
      case 'check': return 'شيك';
      default: return 'نقدي';
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return '--';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '--';
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}-${month}-${year}`;
  };

  const calculateTotalExpenses = () => {
    const total = filteredExpenses.reduce((total, expense) => {
      const amount = typeof expense.amount === 'number' ? expense.amount : parseFloat(expense.amount) || 0;
      return total + amount;
    }, 0);
    return isNaN(total) ? 0 : total;
  };

  const calculateCategoryTotals = () => {
    const totals = {};
    categories.forEach(category => {
      const total = expenses
        .filter(expense => expense.category === category)
        .reduce((total, expense) => {
          const amount = typeof expense.amount === 'number' ? expense.amount : parseFloat(expense.amount) || 0;
          return total + amount;
        }, 0);
      totals[category] = isNaN(total) ? 0 : total;
    });
    return totals;
  };

  const calculateMonthlyExpenses = () => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const monthlyTotal = expenses
      .filter(expense => {
        if (!expense.date) return false;
        const expenseDate = new Date(expense.date);
        if (isNaN(expenseDate.getTime())) return false;
        return expenseDate.getMonth() === currentMonth &&
          expenseDate.getFullYear() === currentYear;
      })
      .reduce((total, expense) => {
        const amount = typeof expense.amount === 'number' ? expense.amount : parseFloat(expense.amount) || 0;
        return total + amount;
      }, 0);

    return isNaN(monthlyTotal) ? 0 : monthlyTotal;
  };

  const categoryTotals = calculateCategoryTotals();
  const currency = settings.currency || 'د.ل';

  if (loading) {
    return (
      <div className="page-container" style={{ padding: '10px' }}>
        <div className="d-flex justify-content-center align-items-center" style={{ height: '50vh' }}>
          <div className="text-center">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">جاري التحميل...</span>
            </div>
            <p className="mt-2">جاري تحميل المصروفات...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container" style={{ padding: '10px' }}>
      {/* تحسين الهيدر للشاشات الصغيرة */}
      <div className="page-header mb-3">
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center">
          <div className="mb-2 mb-md-0">
            <h1 className="h4 mb-1">إدارة المصروفات</h1>
            <p className="text-muted small mb-0">تتبع وإدارة مصروفات المحل</p>
          </div>
          <button
            className="btn btn-primary"
            onClick={() => {
              setShowAddForm(true);
              setEditingExpense(null);
              setNewExpense({
                id: '',
                description: '',
                amount: '',
                category: '',
                date: new Date().toISOString().split('T')[0],
                paymentMethod: 'cash',
                accountNumber: '',
                notes: ''
              });
            }}
          >
            <i className="fas fa-plus me-1"></i>
            إضافة مصروف
          </button>
        </div>
      </div>

      {/* بطاقات الإحصائيات الرئيسية - محسنة للجوال */}
      <div className="row g-2 mb-3">
        <div className="col-6 col-sm-6 col-md-3 col-lg-3 col-xl-3">
          <div className="stat-card h-100">
            <div className="stat-icon">
              <i className="fas fa-money-bill-wave text-danger"></i>
            </div>
            <h6 className="card-title fw-bold">إجمالي المصروفات</h6>
            <h5 className="mb-1">{calculateTotalExpenses().toFixed(2)} {currency}</h5>
            <p className="card-text small text-muted">إجمالي المصروفات الكلية</p>
          </div>
        </div>

        <div className="col-6 col-sm-6 col-md-3 col-lg-3 col-xl-3">
          <div className="stat-card h-100">
            <div className="stat-icon">
              <i className="fas fa-receipt text-warning"></i>
            </div>
            <h6 className="card-title fw-bold">عدد المصروفات</h6>
            <h5 className="mb-1">{filteredExpenses.length}</h5>
            <p className="card-text small text-muted">إجمالي عدد المصروفات</p>
          </div>
        </div>

        <div className="col-6 col-sm-6 col-md-3 col-lg-3 col-xl-3">
          <div className="stat-card h-100">
            <div className="stat-icon">
              <i className="fas fa-chart-pie text-info"></i>
            </div>
            <h6 className="card-title fw-bold">متوسط المصروف</h6>
            <h5 className="mb-1">
              {filteredExpenses.length > 0
                ? (calculateTotalExpenses() / filteredExpenses.length).toFixed(2)
                : '0.00'
              } {currency}
            </h5>
            <p className="card-text small text-muted">متوسط قيمة المصروفات</p>
          </div>
        </div>

        <div className="col-6 col-sm-6 col-md-3 col-lg-3 col-xl-3">
          <div className="stat-card h-100">
            <div className="stat-icon">
              <i className="fas fa-calendar text-success"></i>
            </div>
            <h6 className="card-title fw-bold">مصروفات الشهر</h6>
            <h5 className="mb-1">
              {calculateMonthlyExpenses().toFixed(2)} {currency}
            </h5>
            <p className="card-text small text-muted">مصروفات هذا الشهر</p>
          </div>
        </div>
      </div>

      {/* التصفية والبحث - محسن للجوال */}
      <div className="row g-2 mb-3">
        <div className="col-12 col-md-4">
          <div className="search-box">
            <input
              type="text"
              placeholder="ابحث في المصروفات..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-control form-control-sm"
            />
          </div>
        </div>
        <div className="col-6 col-md-4">
          <select
            className="form-select form-select-sm"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="all">جميع الفئات</option>
            {categories.map(category => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </div>
        <div className="col-6 col-md-4">
          <input
            type="date"
            className="form-control form-control-sm"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="row g-3">
        {/* قائمة المصروفات - محسنة للجوال مع سكرول */}
        <div className="col-12 col-lg-8">
          <div className="card">
            <div className="card-header py-2">
              <h6 className="mb-0">
                <i className="fas fa-list me-1"></i>
                قائمة المصروفات ({filteredExpenses.length})
              </h6>
            </div>
            <div className="card-body p-0">
              {/* تحسين السكرول للشاشات الصغيرة */}
              <div 
                className={`table-scroll-container ${tableScroll.className}`} 
                ref={tableScroll.ref}
                onMouseDown={tableScroll.onMouseDown}
                onMouseLeave={tableScroll.onMouseLeave}
                onMouseUp={tableScroll.onMouseUp}
                onMouseMove={tableScroll.onMouseMove}
                style={{
                  ...tableScroll.style,
                  maxHeight: '400px',
                  overflow: 'auto',
                  position: 'relative'
                }}>
                <div style={{ minWidth: '600px' }}>
                  <table className="table table-sm table-hover mb-0">
                    <thead style={{ position: 'sticky', top: 0, background: 'white', zIndex: 10 }}>
                      <tr>
                        <th width="20%" className="small border-bottom">الوصف</th>
                        <th width="12%" className="small border-bottom">المبلغ</th>
                        <th width="12%" className="small border-bottom">الفئة</th>
                        <th width="12%" className="small border-bottom">التاريخ</th>
                        <th width="12%" className="small border-bottom">طريقة الدفع</th>
                        <th width="15%" className="small border-bottom">الموظف</th>
                        <th width="12%" className="small border-bottom">الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredExpenses.map(expense => (
                        <tr key={expense.id}>
                          <td>
                            <div className="d-flex align-items-center">
                              <i className={`${getCategoryIcon(expense.category)} text-muted me-2`}></i>
                              <div>
                                <div className="fw-bold small">{expense.description || '--'}</div>
                                {expense.notes && (
                                  <small className="text-muted" title={expense.notes}>
                                    {expense.notes.length > 20
                                      ? expense.notes.substring(0, 20) + '...'
                                      : expense.notes
                                    }
                                  </small>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="fw-bold text-danger small">
                            {typeof expense.amount === 'number' ? expense.amount.toFixed(2) : '0.00'} {currency}
                          </td>
                          <td>
                            <span className="badge bg-light text-dark small">
                              <i className={`${getCategoryIcon(expense.category)} me-1`}></i>
                              {expense.category || 'أخرى'}
                            </span>
                          </td>
                          <td className="small">{formatDate(expense.date)}</td>
                          <td className="small">{getPaymentMethodText(expense.paymentMethod)}</td>
                          <td className="small">
                            <span className="badge bg-secondary" style={{ fontSize: '0.7rem' }}>
                              <i className="fas fa-user me-1"></i>
                              {expense.workerName || 'غير معروف'}
                            </span>
                          </td>
                          <td>
                            <div className="d-flex gap-1">
                              <button
                                className="btn btn-outline-primary btn-sm"
                                onClick={() => handleEditExpense(expense)}
                                title="تعديل"
                                style={{ padding: '0.2rem 0.4rem', fontSize: '0.7rem' }}
                              >
                                <i className="fas fa-edit"></i>
                              </button>
                              <button
                                className="btn btn-outline-danger btn-sm"
                                onClick={() => handleDeleteExpense(expense.id)}
                                title="حذف"
                                style={{ padding: '0.2rem 0.4rem', fontSize: '0.7rem' }}
                              >
                                <i className="fas fa-trash"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredExpenses.length === 0 && (
                        <tr>
                          <td colSpan="7" className="text-center py-4 text-muted">
                            <i className="fas fa-receipt fa-2x mb-2"></i>
                            <p className="small mb-0">لا توجد مصروفات</p>
                            {searchTerm || filterCategory !== 'all' || dateFilter ? (
                              <button
                                className="btn btn-secondary btn-sm mt-1"
                                onClick={() => {
                                  setSearchTerm('');
                                  setFilterCategory('all');
                                  setDateFilter('');
                                }}
                              >
                                مسح التصفية
                              </button>
                            ) : null}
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

        {/* إحصائيات الفئات - محسنة للجوال */}
        <div className="col-12 col-lg-4">
          <div className="card h-100">
            <div className="card-header py-2">
              <h6 className="mb-0">
                <i className="fas fa-chart-pie me-1"></i>
                المصروفات حسب الفئة
              </h6>
            </div>
            <div className="card-body p-0">
              <div className="category-stats" style={{ maxHeight: '400px', overflowY: 'auto' }}>
                {categories.map(category => {
                  const total = categoryTotals[category] || 0;
                  const percentage = calculateTotalExpenses() > 0
                    ? (total / calculateTotalExpenses() * 100).toFixed(1)
                    : 0;

                  return total > 0 ? (
                    <div key={category} className="d-flex justify-content-between align-items-center p-2 border-bottom">
                      <div className="d-flex align-items-center flex-grow-1">
                        <i className={`${getCategoryIcon(category)} text-muted me-2`}></i>
                        <span className="fw-semibold small">{category}</span>
                      </div>
                      <div className="text-end">
                        <div className="fw-bold text-danger small">{total.toFixed(2)} {currency}</div>
                        <small className="text-muted">{percentage}%</small>
                      </div>
                    </div>
                  ) : null;
                }).filter(Boolean)}

                {Object.values(categoryTotals).every(total => total === 0) && (
                  <div className="text-center text-muted py-4">
                    <i className="fas fa-chart-pie fa-2x mb-2"></i>
                    <h6 className="text-muted">لا توجد مصروفات</h6>
                    <p className="text-muted small">سيظهر هنا توزيع المصروفات حسب الفئة</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal إضافة/تعديل مصروف - محسن للجوال */}
      {showAddForm && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '95%', margin: '20px auto', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="modal-header py-2 sticky-top bg-white">
              <h6 className="modal-title mb-0">
                <i className={`fas ${editingExpense ? 'fa-edit' : 'fa-plus'} me-2`}></i>
                {editingExpense ? 'تعديل المصروف' : 'إضافة مصروف جديد'}
              </h6>
              <button
                type="button"
                className="btn-close"
                onClick={() => {
                  setShowAddForm(false);
                  setEditingExpense(null);
                }}
              ></button>
            </div>
            <form onSubmit={editingExpense ? handleUpdateExpense : handleAddExpense}>
              <div className="modal-body p-2">
                <div className="row g-2">
                  <div className="col-12 col-md-6">
                    <label className="form-label small">وصف المصروف *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={newExpense.description}
                      onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                      required
                      placeholder="أدخل وصف المصروف"
                    />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label small">المبلغ *</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={newExpense.amount}
                      onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })}
                      min="0"
                      step="0.01"
                      required
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div className="row g-2 mt-1">
                  <div className="col-12 col-md-6">
                    <label className="form-label small">الفئة *</label>
                    <select
                      className="form-select form-select-sm"
                      value={newExpense.category}
                      onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
                      required
                    >
                      <option value="">اختر الفئة</option>
                      {categories.map(category => (
                        <option key={category} value={category}>
                          <i className={`${getCategoryIcon(category)} me-2`}></i>
                          {category}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label small">التاريخ *</label>
                    <input
                      type="date"
                      className="form-control form-control-sm"
                      value={newExpense.date}
                      onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="row g-2 mt-1">
                  <div className="col-12 col-md-6">
                    <label className="form-label small">طريقة الدفع</label>
                    <div className="payment-methods d-flex flex-wrap gap-1">
                      <button
                        type="button"
                        className={`payment-method-btn ${newExpense.paymentMethod === 'cash' ? 'active' : ''}`}
                        onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'cash' })}
                        style={{ fontSize: '0.7rem', padding: '0.3rem 0.5rem' }}
                      >
                        <i className="fas fa-money-bill payment-icon"></i>
                        نقدي
                      </button>
                      <button
                        type="button"
                        className={`payment-method-btn ${newExpense.paymentMethod === 'card' ? 'active' : ''}`}
                        onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'card' })}
                        style={{ fontSize: '0.7rem', padding: '0.3rem 0.5rem' }}
                      >
                        <i className="fas fa-credit-card payment-icon"></i>
                        بطاقة
                      </button>
                      <button
                        type="button"
                        className={`payment-method-btn ${newExpense.paymentMethod === 'transfer' ? 'active' : ''}`}
                        onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'transfer' })}
                        style={{ fontSize: '0.7rem', padding: '0.3rem 0.5rem' }}
                      >
                        <i className="fas fa-exchange-alt payment-icon"></i>
                        حوالة
                      </button>
                      <button
                        type="button"
                        className={`payment-method-btn ${newExpense.paymentMethod === 'check' ? 'active' : ''}`}
                        onClick={() => setNewExpense({ ...newExpense, paymentMethod: 'check' })}
                        style={{ fontSize: '0.7rem', padding: '0.3rem 0.5rem' }}
                      >
                        <i className="fas fa-file-invoice-dollar payment-icon"></i>
                        شيك
                      </button>
                    </div>
                  </div>
                  {newExpense.paymentMethod !== 'cash' && (
                    <div className="col-12 col-md-6">
                      <label className="form-label small">رقم الحساب *</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={newExpense.accountNumber}
                        onChange={(e) => setNewExpense({ ...newExpense, accountNumber: e.target.value })}
                        required
                        placeholder="أدخل رقم الحساب"
                      />
                    </div>
                  )}
                </div>

                <div className="mt-2">
                  <label className="form-label small">ملاحظات</label>
                  <textarea
                    className="form-control form-control-sm"
                    value={newExpense.notes}
                    onChange={(e) => setNewExpense({ ...newExpense, notes: e.target.value })}
                    rows="2"
                    placeholder="أدخل أي ملاحظات إضافية"
                  ></textarea>
                </div>
              </div>
              <div className="modal-footer py-2 sticky-bottom bg-white border-top">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setShowAddForm(false);
                    setEditingExpense(null);
                  }}
                >
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  {editingExpense ? 'تحديث المصروف' : 'إضافة المصروف'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Expenses;