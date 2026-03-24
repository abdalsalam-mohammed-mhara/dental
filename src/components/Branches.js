// components/Branches.js
import React, { useState, useEffect, useCallback } from 'react';
import { getBranches, addBranch, updateBranch, deleteBranch, getProducts, transferProduct } from '../utils/storage';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import '../styles/branches.css';
import '../styles/theme.css';

const Branches = () => {
  const [activeTab, setActiveTab] = useState('list');
  const { showSuccess, showError, showDeleteConfirm } = useModal();
  const [branches, setBranches] = useState([]);
  const [products, setProducts] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [transferring, setTransferring] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { refreshBranches } = useBranch();

  const [formData, setFormData] = useState({
    name: '',
    location: '',
    phone: '',
    manager: '',
    isActive: true
  });

  const [transferData, setTransferData] = useState({
    fromBranchId: '',
    toBranchId: ''
  });

  const [selectedProducts, setSelectedProducts] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');


  const loadBranches = useCallback(async () => {
    try {
      const branchesData = await getBranches();
      // Sort branches by date (newest first) - items without dates appear at the bottom
      const sorted = [...branchesData].sort((a, b) => {
        const dateA = a.createdAt || a.date;
        const dateB = b.createdAt || b.date;

        if (dateA && dateB) return new Date(dateB) - new Date(dateA);
        if (dateA && !dateB) return -1;
        if (!dateA && dateB) return 1;
        return 0;
      });
      setBranches(sorted);
    } catch (error) {
      console.error('Error loading branches:', error);
      await showError('حدث خطأ أثناء تحميل الفروع');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const loadProducts = useCallback(async () => {
    try {
      const productsData = await getProducts();
      setProducts(productsData);
    } catch (error) {
      console.error('Error loading products:', error);
    }
  }, []);

  useEffect(() => {
    loadBranches();
    loadProducts();
  }, [loadBranches, loadProducts]);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleTransferInputChange = (e) => {
    const { name, value } = e.target;
    setTransferData(prev => ({
      ...prev,
      [name]: value
    }));

    if (name === 'fromBranchId') {
      setSelectedProducts([]);
      setSearchTerm('');
    }
  };

  const handleProductSelection = (product) => {
    const isSelected = selectedProducts.some(p => p.id === product.id);

    if (isSelected) {
      setSelectedProducts(selectedProducts.filter(p => p.id !== product.id));
    } else {
      setSelectedProducts([...selectedProducts, { ...product, transferQuantity: 1 }]);
    }
  };

  const handleQuantityChange = (productId, quantity) => {
    setSelectedProducts(selectedProducts.map(p =>
      p.id === productId ? { ...p, transferQuantity: Number(quantity) } : p
    ));
  };

  const removeSelectedProduct = (productId) => {
    setSelectedProducts(selectedProducts.filter(p => p.id !== productId));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      await showError('يرجى إدخال اسم الفرع');
      return;
    }

    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      if (editingBranch) {
        await updateBranch(editingBranch.id, formData);
        setBranches(branches.map(branch =>
          branch.id === editingBranch.id
            ? { ...formData, id: editingBranch.id }
            : branch
        ));
        await showSuccess('تم تحديث الفرع بنجاح');
      } else {
        const result = await addBranch(formData);
        if (result.success) {
          await loadBranches();
          await showSuccess('تم إضافة الفرع بنجاح');
        }
      }

      await refreshBranches();
      closeModal();
    } catch (error) {
      console.error('Error saving branch:', error);
      await showError('حدث خطأ أثناء حفظ الفرع');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();

    if (!transferData.fromBranchId || !transferData.toBranchId) {
      await showError('يرجى اختيار الفرع المصدر والفرع الهدف');
      return;
    }

    if (transferData.fromBranchId === transferData.toBranchId) {
      await showError('لا يمكن نقل المنتجات إلى نفس الفرع');
      return;
    }

    if (selectedProducts.length === 0) {
      await showError('يرجى اختيار منتج واحد على الأقل للنقل');
      return;
    }

    // Validate quantities
    for (const product of selectedProducts) {
      if (product.transferQuantity <= 0) {
        await showError(`يرجى إدخال كمية صحيحة للمنتج: ${product.name}`);
        return;
      }
      if (product.transferQuantity > product.quantity) {
        await showError(`الكمية المتاحة للمنتج "${product.name}" هي ${product.quantity} فقط`);
        return;
      }
    }

    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      setTransferring(true);
      let successCount = 0;
      let failCount = 0;

      // Transfer each product
      for (const product of selectedProducts) {
        const result = await transferProduct(
          product.id,
          transferData.fromBranchId,
          transferData.toBranchId,
          Number(product.transferQuantity)
        );

        if (result.success) {
          successCount++;
        } else {
          failCount++;
          console.error(`Failed to transfer ${product.name}:`, result.error);
        }
      }

      // Show results
      if (successCount > 0 && failCount === 0) {
        await showSuccess(`تم نقل ${successCount} منتج بنجاح!`);
      } else if (successCount > 0 && failCount > 0) {
        await showError(`تم نقل ${successCount} منتج بنجاح، وفشل نقل ${failCount} منتج`);
      } else {
        await showError('فشل نقل جميع المنتجات');
      }

      // Reset form
      setTransferData({
        fromBranchId: '',
        toBranchId: ''
      });
      setSelectedProducts([]);
      setSearchTerm('');

      // Reload products
      await loadProducts();
    } catch (error) {
      console.error('Error transferring products:', error);
      await showError('حدث خطأ أثناء نقل المنتجات');
    } finally {
      setTransferring(false);
      setIsSubmitting(false);
    }
  };

  const handleEdit = (branch) => {
    setEditingBranch(branch);
    setFormData({
      name: branch.name,
      location: branch.location || '',
      phone: branch.phone || '',
      manager: branch.manager || '',
      isActive: branch.isActive !== false
    });
    setShowModal(true);
  };

  const handleDelete = async (id) => {
    const branchToDelete = branches.find(b => b.id === id);

    if (branches.length === 1) {
      await showError('لا يمكن حذف الفرع الوحيد. يجب أن يكون هناك فرع واحد على الأقل.');
      return;
    }

    const confirmed = await showDeleteConfirm(`هل أنت متأكد من حذف الفرع "${branchToDelete.name}"؟`);
    if (confirmed) {
      try {
        await deleteBranch(id);
        setBranches(branches.filter(branch => branch.id !== id));
        await refreshBranches();
        await showSuccess('تم حذف الفرع بنجاح');
      } catch (error) {
        console.error('Error deleting branch:', error);
        await showError('حدث خطأ أثناء حذف الفرع');
      }
    }
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingBranch(null);
    setFormData({
      name: '',
      location: '',
      phone: '',
      manager: '',
      isActive: true
    });
  };

  const getSourceBranchProducts = () => {
    if (!transferData.fromBranchId) return [];

    let filtered = products.filter(p => p.branchId === transferData.fromBranchId && (p.quantity || 0) > 0);

    // Apply search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(p =>
        p.name.toLowerCase().includes(term) ||
        (p.category && p.category.toLowerCase().includes(term))
      );
    }

    return filtered;
  };

  if (loading) {
    return (
      <div className="branches-container-pro">
        <div className="d-flex justify-content-center align-items-center" style={{ height: '50vh' }}>
          <div className="text-center">
            <div className="spinner-pro spinner-pro-orange" style={{ width: '50px', height: '50px' }}></div>
            <p className="mt-3" style={{ color: 'var(--gray-600)' }}>جاري التحميل...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="branches-container-pro">
      {/* Header */}
      <div className="branches-header-pro">
        <div className="branches-header-title-pro">
          <h1>
            <i className="fas fa-store-alt"></i>
            إدارة الفروع
          </h1>
          <p>إدارة الفروع ونقل المنتجات بينها</p>
        </div>
        {activeTab === 'list' && (
          <button
            className="btn-pro btn-pro-white"
            onClick={() => setShowModal(true)}
          >
            <i className="fas fa-plus"></i>
            إضافة فرع جديد
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="branches-tabs-pro">
        <button
          className={`branches-tab-pro ${activeTab === 'list' ? 'active' : ''}`}
          onClick={() => setActiveTab('list')}
        >
          <i className="fas fa-list"></i>
          قائمة الفروع
        </button>
        <button
          className={`branches-tab-pro ${activeTab === 'transfer' ? 'active' : ''}`}
          onClick={() => setActiveTab('transfer')}
        >
          <i className="fas fa-exchange-alt"></i>
          نقل المنتجات
        </button>
      </div>

      {/* Content */}
      <div className="branches-content-pro">
        {activeTab === 'list' ? (
          // Branches List Tab
          <>
            {branches.length === 0 ? (
              <div className="empty-state-pro">
                <i className="fas fa-store-alt"></i>
                <h3>لا توجد فروع مسجلة</h3>
                <p>ابدأ بإضافة فرع جديد لإدارة متجرك</p>
                <button
                  className="btn-pro btn-pro-white"
                  onClick={() => setShowModal(true)}
                >
                  <i className="fas fa-plus"></i>
                  إضافة فرع جديد
                </button>
              </div>
            ) : (
              <div className="branches-table-wrapper-pro">
                <table className="table-pro">
                  <thead>
                    <tr>
                      <th>اسم الفرع</th>
                      <th>الموقع</th>
                      <th>الهاتف</th>
                      <th>المدير</th>
                      <th>الحالة</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branches.map(branch => (
                      <tr key={branch.id}>
                        <td>
                          <strong style={{ color: 'var(--primary-orange)' }}>{branch.name}</strong>
                        </td>
                        <td>{branch.location || '-'}</td>
                        <td>{branch.phone || '-'}</td>
                        <td>{branch.manager || '-'}</td>
                        <td>
                          {branch.isActive !== false ? (
                            <span className="badge-pro badge-pro-success">
                              <i className="fas fa-check-circle"></i>
                              نشط
                            </span>
                          ) : (
                            <span className="badge-pro badge-pro-danger">
                              <i className="fas fa-times-circle"></i>
                              غير نشط
                            </span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                              className="btn-pro btn-pro-sm btn-pro-secondary"
                              onClick={() => handleEdit(branch)}
                            >
                              <i className="fas fa-edit"></i>
                              تعديل
                            </button>
                            <button
                              className="btn-pro btn-pro-sm btn-pro-danger"
                              onClick={() => handleDelete(branch.id)}
                            >
                              <i className="fas fa-trash"></i>
                              حذف
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : (
          // Product Transfer Tab
          <div className="transfer-form-pro">
            <h3 style={{ marginBottom: '2rem', color: 'var(--gray-800)', textAlign: 'center' }}>
              <i className="fas fa-exchange-alt" style={{ color: 'var(--primary-orange)', marginLeft: '0.5rem' }}></i>
              نقل المنتجات بين الفروع
            </h3>

            <form onSubmit={handleTransferSubmit}>
              {/* Branch Selection */}
              <div className="transfer-form-row-pro">
                <div className="transfer-form-group-pro">
                  <label className="transfer-form-label-pro">
                    <i className="fas fa-building"></i>
                    من فرع
                  </label>
                  <select
                    className="transfer-select-pro"
                    name="fromBranchId"
                    value={transferData.fromBranchId}
                    onChange={handleTransferInputChange}
                    required
                  >
                    <option value="">اختر الفرع المصدر</option>
                    {branches.filter(b => b.isActive !== false).map(branch => (
                      <option key={branch.id} value={branch.id}>{branch.name}</option>
                    ))}
                  </select>
                </div>

                <div className="transfer-form-group-pro">
                  <label className="transfer-form-label-pro">
                    <i className="fas fa-building"></i>
                    إلى فرع
                  </label>
                  <select
                    className="transfer-select-pro"
                    name="toBranchId"
                    value={transferData.toBranchId}
                    onChange={handleTransferInputChange}
                    required
                  >
                    <option value="">اختر الفرع الهدف</option>
                    {branches
                      .filter(b => b.isActive !== false && b.id !== transferData.fromBranchId)
                      .map(branch => (
                        <option key={branch.id} value={branch.id}>{branch.name}</option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Product Search and Selection */}
              {transferData.fromBranchId && (
                <>
                  <div className="transfer-form-group-pro" style={{ marginTop: '1.5rem' }}>
                    <label className="transfer-form-label-pro">
                      <i className="fas fa-search"></i>
                      البحث عن منتج
                    </label>
                    <input
                      type="text"
                      className="transfer-input-pro"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="ابحث بالاسم أو الفئة..."
                    />
                  </div>

                  {/* Product List */}
                  <div className="transfer-info-card-pro" style={{ marginTop: '1.5rem' }}>
                    <h4>
                      <i className="fas fa-box"></i>
                      المنتجات المتاحة ({getSourceBranchProducts().length})
                    </h4>
                    <div style={{ maxHeight: '300px', overflowY: 'auto', marginTop: '1rem' }}>
                      {getSourceBranchProducts().length > 0 ? (
                        getSourceBranchProducts().map(product => {
                          const isSelected = selectedProducts.some(p => p.id === product.id);
                          return (
                            <div
                              key={product.id}
                              onClick={() => handleProductSelection(product)}
                              style={{
                                padding: '1rem',
                                border: isSelected ? '2px solid var(--primary-orange)' : '1px solid var(--gray-300)',
                                borderRadius: '8px',
                                marginBottom: '0.75rem',
                                cursor: 'pointer',
                                backgroundColor: isSelected ? 'rgba(255, 107, 53, 0.1)' : 'white',
                                transition: 'all 0.3s ease'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => { }}
                                  style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                />
                                <div style={{ flex: 1 }}>
                                  <div style={{ fontWeight: '600', color: 'var(--gray-800)', marginBottom: '0.25rem' }}>
                                    {product.name}
                                  </div>
                                  <div style={{ fontSize: '0.9rem', color: 'var(--gray-600)' }}>
                                    <span>الكمية المتاحة: <strong>{product.quantity}</strong></span>
                                    {product.category && (
                                      <span style={{ marginRight: '1rem' }}>
                                        الفئة: <strong>{product.category}</strong>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--gray-500)' }}>
                          <i className="fas fa-inbox" style={{ fontSize: '2rem', marginBottom: '0.5rem' }}></i>
                          <p>لا توجد منتجات متاحة</p>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Selected Products Table */}
              {selectedProducts.length > 0 && (
                <div className="transfer-info-card-pro" style={{ marginTop: '1.5rem' }}>
                  <h4>
                    <i className="fas fa-check-circle"></i>
                    المنتجات المحددة للنقل ({selectedProducts.length})
                  </h4>
                  <div style={{ overflowX: 'auto', marginTop: '1rem' }}>
                    <table className="table-pro">
                      <thead>
                        <tr>
                          <th>اسم المنتج</th>
                          <th>الكمية المتاحة</th>
                          <th>الكمية المراد نقلها</th>
                          <th>إجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedProducts.map(product => (
                          <tr key={product.id}>
                            <td>{product.name}</td>
                            <td>{product.quantity}</td>
                            <td>
                              <input
                                type="number"
                                className="transfer-input-pro"
                                value={product.transferQuantity}
                                onChange={(e) => handleQuantityChange(product.id, e.target.value)}
                                min="1"
                                max={product.quantity}
                                style={{ maxWidth: '120px' }}
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn-pro btn-pro-sm btn-pro-danger"
                                onClick={() => removeSelectedProduct(product.id)}
                              >
                                <i className="fas fa-times"></i>
                                إزالة
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="transfer-actions-pro" style={{ marginTop: '2rem' }}>
                <button
                  type="button"
                  className="btn-pro btn-pro-secondary"
                  onClick={() => {
                    setTransferData({
                      fromBranchId: '',
                      toBranchId: ''
                    });
                    setSelectedProducts([]);
                    setSearchTerm('');
                  }}
                >
                  <i className="fas fa-redo"></i>
                  إعادة تعيين
                </button>
                <button
                  type="submit"
                  className="btn-pro btn-pro-primary"
                  disabled={transferring || selectedProducts.length === 0}
                >
                  {transferring || isSubmitting ? (
                    <>
                      <span className="spinner-pro"></span>
                      جاري النقل...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-exchange-alt"></i>
                      نقل المنتجات ({selectedProducts.length})
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Branch Form Modal */}
      {showModal && (
        <div className="modal-pro">
          <div className="modal-pro-content">
            <div className="modal-pro-header">
              <h3 className="modal-pro-title">
                <i className={`fas ${editingBranch ? 'fa-edit' : 'fa-plus'}`}></i>
                {editingBranch ? 'تعديل الفرع' : 'إضافة فرع جديد'}
              </h3>
              <button className="modal-pro-close" onClick={closeModal}>
                <i className="fas fa-times"></i>
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="modal-pro-body">
                <div className="transfer-form-group-pro" style={{ marginBottom: '1rem' }}>
                  <label className="transfer-form-label-pro">
                    <i className="fas fa-store"></i>
                    اسم الفرع *
                  </label>
                  <input
                    type="text"
                    className="transfer-input-pro"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    required
                    placeholder="مثال: الفرع الرئيسي"
                  />
                </div>

                <div className="transfer-form-group-pro" style={{ marginBottom: '1rem' }}>
                  <label className="transfer-form-label-pro">
                    <i className="fas fa-map-marker-alt"></i>
                    الموقع
                  </label>
                  <input
                    type="text"
                    className="transfer-input-pro"
                    name="location"
                    value={formData.location}
                    onChange={handleInputChange}
                    placeholder="مثال: شارع الجمهورية، طرابلس"
                  />
                </div>

                <div className="transfer-form-group-pro" style={{ marginBottom: '1rem' }}>
                  <label className="transfer-form-label-pro">
                    <i className="fas fa-phone"></i>
                    رقم الهاتف
                  </label>
                  <input
                    type="tel"
                    className="transfer-input-pro"
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    placeholder="مثال: 0912345678"
                  />
                </div>

                <div className="transfer-form-group-pro" style={{ marginBottom: '1rem' }}>
                  <label className="transfer-form-label-pro">
                    <i className="fas fa-user-tie"></i>
                    اسم المدير
                  </label>
                  <input
                    type="text"
                    className="transfer-input-pro"
                    name="manager"
                    value={formData.manager}
                    onChange={handleInputChange}
                    placeholder="مثال: أحمد محمد"
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '1rem', background: 'var(--gray-50)', borderRadius: 'var(--radius-md)' }}>
                  <input
                    type="checkbox"
                    id="isActive"
                    name="isActive"
                    checked={formData.isActive}
                    onChange={handleInputChange}
                    style={{ width: '20px', height: '20px', cursor: 'pointer' }}
                  />
                  <label htmlFor="isActive" style={{ cursor: 'pointer', margin: 0, fontWeight: 600, color: 'var(--gray-700)' }}>
                    <i className="fas fa-check-circle" style={{ color: 'var(--success)', marginLeft: '0.5rem' }}></i>
                    فرع نشط
                  </label>
                </div>
              </div>

              <div className="modal-pro-footer">
                <button type="button" className="btn-pro btn-pro-secondary" onClick={closeModal}>
                  <i className="fas fa-times"></i>
                  إلغاء
                </button>
                <button type="submit" className="btn-pro btn-pro-primary" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <i className="fas fa-spinner fa-spin me-1"></i>
                      جاري الحفظ...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save me-1"></i>
                      {editingBranch ? 'تحديث' : 'إضافة'}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Branches;
