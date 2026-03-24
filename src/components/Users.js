// components/Users.js
import React, { useState, useEffect } from 'react';
import { localStorageService } from '../services/localStorageService';
import firebaseAuthService from '../services/firebaseAuthService';
import { useModal } from '../contexts/ModalContext';
import { getBranches } from '../utils/storage';

const Users = ({ user }) => {
  const isAdmin = user?.role === 'admin';
  const { showSuccess, showError, showDeleteConfirm } = useModal();
  const [users, setUsers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [filterBranch, setFilterBranch] = useState('all');
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    role: 'dentist',
    branchId: '',
    specializations: [],
    schedule: {
      sunday: { from: '09:00', to: '17:00', active: true },
      monday: { from: '09:00', to: '17:00', active: true },
      tuesday: { from: '09:00', to: '17:00', active: true },
      wednesday: { from: '09:00', to: '17:00', active: true },
      thursday: { from: '09:00', to: '17:00', active: true },
      friday: { from: '09:00', to: '13:00', active: true },
      saturday: { from: '09:00', to: '17:00', active: false }
    },
    permissions: {
      // الصلاحيات الأساسية (من Sidebar)
      canAccessDashboard: false,
      canAccessDentistDashboard: false,
      canManageProducts: false,
      canAccessPOS: false,
      canManageInvoices: false,
      canManageCustomers: false,
      canManageSuppliers: false,
      canManageExpenses: false,
      canManageBankAccounts: false,
      canViewReports: false,
      canManageBranches: false,
      // الصلاحيات الإدارية (تظهر فقط للمدير)
      canManageUsers: false,
      canManageSettings: false
    }
  });
  const [newUserData, setNewUserData] = useState({
    username: '',
    password: '',
    confirmPassword: '',
    role: 'dentist',
    branchId: ''
  });

  // قائمة التخصصات الطبية
  const specializationsList = [
    { id: 'general', name: 'طب الأسنان العام' },
    { id: 'orthodontics', name: 'تقويم الأسنان' },
    { id: 'periodontics', name: 'طب دواعم الأسنان' },
    { id: 'endodontics', name: 'معالجة لب الأسنان' },
    { id: 'prosthodontics', name: 'تركيبات الأسنان' },
    { id: 'oral_surgery', name: 'جراحة الفم والأسنان' },
    { id: 'pediatric', name: 'طب أسنان الأطفال' },
    { id: 'cosmetic', name: 'طب الأسنان التجميلي' },
    { id: 'implantology', name: 'زراعة الأسنان' },
    { id: 'oral_medicine', name: 'طب الفم' }
  ];

  // تعريف الأدوار (فقط الثلاثة المطلوبة)
  const dentalRoles = [
    { value: 'admin', label: 'مدير النظام', icon: 'fa-user-shield', color: 'danger' },
    { value: 'dentist', label: 'طبيب أسنان', icon: 'fa-user-md', color: 'primary' },
    { value: 'receptionist', label: 'موظف استقبال', icon: 'fa-headset', color: 'warning' }
  ];

  // الصلاحيات الافتراضية لكل دور (مطابقة لصلاحيات Sidebar)
  const defaultRolePermissions = {
    admin: {
      canAccessDashboard: true,
      canAccessDentistDashboard: true,
      canManageProducts: true,
      canAccessPOS: true,
      canManageInvoices: true,
      canManageCustomers: true,
      canManageSuppliers: true,
      canManageExpenses: true,
      canManageBankAccounts: true,
      canViewReports: true,
      canManageBranches: true,
      canManageUsers: true,
      canManageSettings: true
    },
    dentist: {
      canAccessDashboard: true,
      canAccessDentistDashboard: true,
      canManageProducts: false,
      canAccessPOS: true, // الحجوزات والعلاجات
      canManageInvoices: true,
      canManageCustomers: true,
      canManageSuppliers: false,
      canManageExpenses: false,
      canManageBankAccounts: false,
      canViewReports: true,
      canManageBranches: false,
      canManageUsers: false,
      canManageSettings: false
    },
    receptionist: {
      canAccessDashboard: true,
      canAccessDentistDashboard: false,
      canManageProducts: false,
      canAccessPOS: true,
      canManageInvoices: true,
      canManageCustomers: true,
      canManageSuppliers: false,
      canManageExpenses: false,
      canManageBankAccounts: false,
      canViewReports: true,
      canManageBranches: false,
      canManageUsers: false,
      canManageSettings: false
    }
  };

  useEffect(() => {
    loadUsers();
    loadBranches();
  }, []);

  useEffect(() => {
    // عند تغيير الدور في نموذج الإضافة، ضبط الصلاحيات الافتراضية
    if (newUserData.role && newUserData.role !== 'admin') {
      const defaultPermissions = defaultRolePermissions[newUserData.role] || defaultRolePermissions['dentist'];
      setFormData(prev => ({
        ...prev,
        role: newUserData.role,
        permissions: defaultPermissions
      }));
    }
  }, [newUserData.role]);

  const loadUsers = async () => {
    try {
      setLoading(true);
      const result = await localStorageService.getAll('users');
      if (result.success) {
        const sorted = [...(result.data || [])].sort((a, b) => {
          const dateA = a.createdAt || a.date;
          const dateB = b.createdAt || b.date;

          if (dateA && dateB) return new Date(dateB) - new Date(dateA);
          if (dateA && !dateB) return -1;
          if (!dateA && dateB) return 1;
          return 0;
        });
        setUsers(sorted);
      } else {
        console.error('Error loading users:', result.error);
        await showError('خطأ في تحميل المستخدمين: ' + result.error);
      }
    } catch (error) {
      console.error('Error loading users:', error);
      await showError('خطأ في تحميل المستخدمين: ' + (error.message || 'خطأ غير معروف'));
    } finally {
      setLoading(false);
    }
  };

  const loadBranches = async () => {
    try {
      const branchesData = await getBranches();
      if (branchesData && Array.isArray(branchesData)) {
        const validBranches = branchesData.filter(b => b.id);
        setBranches(validBranches);
      } else {
        setBranches([]);
      }
    } catch (error) {
      console.error('Error loading branches:', error);
      setBranches([]);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleNewUserInputChange = (e) => {
    const { name, value } = e.target;
    setNewUserData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSpecializationChange = (specializationId) => {
    setFormData(prev => {
      const currentSpecializations = [...prev.specializations];
      if (currentSpecializations.includes(specializationId)) {
        return {
          ...prev,
          specializations: currentSpecializations.filter(id => id !== specializationId)
        };
      } else {
        return {
          ...prev,
          specializations: [...currentSpecializations, specializationId]
        };
      }
    });
  };

  const handleScheduleChange = (day, field, value) => {
    setFormData(prev => ({
      ...prev,
      schedule: {
        ...prev.schedule,
        [day]: {
          ...prev.schedule[day],
          [field]: value
        }
      }
    }));
  };

  const handlePermissionChange = (permission) => {
    setFormData(prev => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [permission]: !prev.permissions[permission]
      }
    }));
  };

  const applyDefaultPermissions = (role) => {
    const defaultPermissions = defaultRolePermissions[role] || defaultRolePermissions['dentist'];
    setFormData(prev => ({
      ...prev,
      permissions: defaultPermissions
    }));
  };

  const handleUpdateUser = async (e) => {
    e.preventDefault();

    if (!formData.username.trim()) {
      await showError('الرجاء إدخال اسم المستخدم');
      return;
    }

    if (formData.role !== 'admin') {
      if (!formData.branchId) {
        await showError('الرجاء اختيار الفرع للمستخدم');
        return;
      }
    }

    const userData = {
      username: formData.username.trim(),
      email: formData.email.trim(),
      role: formData.role,
      updatedAt: new Date().toISOString()
    };

    if (formData.role !== 'admin') {
      userData.permissions = formData.permissions;
      userData.branchId = formData.branchId;
      userData.specializations = formData.specializations;
      userData.schedule = formData.schedule;
    } else {
      userData.permissions = defaultRolePermissions.admin;
      userData.branchId = null;
      userData.specializations = [];
      userData.schedule = null;
    }

    try {
      const result = await localStorageService.update('users', editingUser.id, userData);
      if (result.success) {
        await loadUsers();
        await showSuccess('تم تحديث المستخدم بنجاح');
        setShowEditModal(false);
        resetEditForm();
      } else {
        await showError('خطأ في تحديث المستخدم: ' + result.error);
      }
    } catch (error) {
      console.error('Error updating user:', error);
      await showError('خطأ في تحديث بيانات المستخدم');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();

    const username = newUserData.username.trim();
    const sanitizedUsername = username.replace(/\s+/g, '_').toLowerCase();

    if (username.length < 3) {
      await showError('اسم المستخدم يجب أن يكون 3 أحرف على الأقل');
      return;
    }

    if (newUserData.password.length < 6) {
      await showError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
      return;
    }

    if (newUserData.password !== newUserData.confirmPassword) {
      await showError('كلمات المرور غير متطابقة');
      return;
    }

    if (newUserData.role !== 'admin' && !formData.branchId) {
      await showError('الرجاء اختيار الفرع للمستخدم');
      return;
    }

    // Ensure the email prefix contains only valid ASCII characters for Firebase Auth
    // Firebase doesn't allow Arabic characters in the email local-part
    const safeEmailPrefix = /^[a-zA-Z0-9._-]+$/.test(sanitizedUsername)
      ? sanitizedUsername
      : `u_${Math.random().toString(36).substr(2, 7)}`;

    const autoEmail = `${safeEmailPrefix}@hertz-dental.local`;

    try {
      setLoading(true);

      const orgId = firebaseAuthService.getOrgId() || localStorage.getItem('currentOrgId');
      const authResult = await firebaseAuthService.registerWithoutLogin(
        orgId,
        autoEmail,
        newUserData.password,
        {
          username: newUserData.username.trim(),
          displayName: newUserData.username.trim(),
          role: newUserData.role,
          permissions: formData.permissions,
          branchId: newUserData.role === 'admin' ? null : formData.branchId
        }
      );

      if (authResult.success) {
        const userDataResult = await localStorageService.set('users', authResult.user.uid, {
          username: newUserData.username.trim(),
          email: autoEmail,
          role: newUserData.role,
          branchId: newUserData.role === 'admin' ? null : formData.branchId,
          specializations: newUserData.role === 'dentist' ? formData.specializations : [],
          schedule: newUserData.role === 'dentist' ? formData.schedule : null,
          permissions: formData.permissions,
          createdAt: new Date().toISOString(),
          isActive: true,
          lastLogin: null
        });

        if (userDataResult.success) {
          await loadUsers();
          await showSuccess(`تم إنشاء المستخدم بنجاح!\n\nاسم المستخدم للدخول: ${newUserData.username.trim()}\nالدور: ${getRoleLabel(newUserData.role)}\nكلمة المرور: ${newUserData.password}\n\nيمكن للمستخدم تسجيل الدخول باستخدامه اسمه المذكور أعلاه.`);
          setShowAddModal(false);
          resetNewUserForm();
        } else {
          console.error('Save failed:', userDataResult.error);
          await showError('فشل حفظ بيانات المستخدم في قاعدة البيانات.\n\nالخطأ: ' + userDataResult.error);
        }
      } else {
        let errorMessage = authResult.error || 'خطأ غير معروف';
        if (errorMessage.includes('مسجل مسبقاً')) {
          errorMessage = 'اسم المستخدم مستخدم بالفعل. يرجى اختيار اسم آخر.';
        }
        await showError('خطأ في إنشاء المستخدم: ' + errorMessage);
      }
    } catch (error) {
      console.error('Error creating user:', error);
      await showError('خطأ غير متوقع في إنشاء المستخدم: ' + (error.message || 'خطأ غير معروف'));
    } finally {
      setLoading(false);
    }
  };

  const resetEditForm = () => {
    setFormData({
      username: '',
      email: '',
      role: 'dentist',
      branchId: '',
      specializations: [],
      schedule: {
        sunday: { from: '09:00', to: '17:00', active: true },
        monday: { from: '09:00', to: '17:00', active: true },
        tuesday: { from: '09:00', to: '17:00', active: true },
        wednesday: { from: '09:00', to: '17:00', active: true },
        thursday: { from: '09:00', to: '17:00', active: true },
        friday: { from: '09:00', to: '13:00', active: true },
        saturday: { from: '09:00', to: '17:00', active: false }
      },
      permissions: defaultRolePermissions.dentist
    });
    setEditingUser(null);
  };

  const resetNewUserForm = () => {
    setNewUserData({
      username: '',
      password: '',
      confirmPassword: '',
      role: 'dentist',
      branchId: ''
    });
    setFormData(prev => ({
      ...prev,
      permissions: defaultRolePermissions.dentist,
      specializations: [],
      branchId: ''
    }));
  };

  const editUser = (user) => {
    const defaultPermissions = defaultRolePermissions[user.role] || defaultRolePermissions.dentist;

    setFormData({
      username: user.username || '',
      email: user.email || '',
      role: user.role || 'dentist',
      branchId: user.branchId || '',
      specializations: user.specializations || [],
      schedule: user.schedule || {
        sunday: { from: '09:00', to: '17:00', active: true },
        monday: { from: '09:00', to: '17:00', active: true },
        tuesday: { from: '09:00', to: '17:00', active: true },
        wednesday: { from: '09:00', to: '17:00', active: true },
        thursday: { from: '09:00', to: '17:00', active: true },
        friday: { from: '09:00', to: '13:00', active: true },
        saturday: { from: '09:00', to: '17:00', active: false }
      },
      permissions: {
        ...defaultPermissions,
        ...(user.permissions || {})
      }
    });
    setEditingUser(user);
    setShowEditModal(true);
  };

  const getBranchName = (branchId) => {
    if (!branchId) return 'جميع الفروع';
    const branch = branches.find(b => b.id === branchId);
    return branch ? branch.name : 'غير معروف';
  };

  const deleteUser = async (userId) => {
    const confirmed = await showDeleteConfirm('هل أنت متأكد من حذف هذا المستخدم؟');
    if (confirmed) {
      try {
        const result = await localStorageService.delete('users', userId);

        const orgId = firebaseAuthService.getOrgId() || localStorage.getItem('currentOrgId');
        await firebaseAuthService.deleteUser(orgId, userId);

        if (result.success) {
          await loadUsers();
          await showSuccess('تم حذف المستخدم بنجاح');
        } else {
          await showError('خطأ في حذف المستخدم: ' + result.error);
        }
      } catch (error) {
        console.error('Error deleting user:', error);
        await showError('خطأ في حذف المستخدم');
      }
    }
  };

  const getRoleBadge = (role) => {
    const roleInfo = dentalRoles.find(r => r.value === role);
    if (!roleInfo) return <span className="badge bg-secondary">{role}</span>;
    return (
      <span className={`badge bg-${roleInfo.color}`}>
        <i className={`fas ${roleInfo.icon} me-1`}></i>
        {roleInfo.label}
      </span>
    );
  };

  const getRoleLabel = (role) => {
    const roleInfo = dentalRoles.find(r => r.value === role);
    return roleInfo ? roleInfo.label : role;
  };

  const getSpecializationNames = (specializationIds) => {
    if (!specializationIds || specializationIds.length === 0) return 'لا يوجد تخصصات';
    return specializationIds.map(id => {
      const spec = specializationsList.find(s => s.id === id);
      return spec ? spec.name : id;
    }).join('، ');
  };

  // تصفية المستخدمين
  const filteredUsers = users.filter(user => {
    const matchesSearch = !searchTerm ||
      (user.username && user.username.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (user.email && user.email.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesRole = filterRole === 'all' || user.role === filterRole;
    const matchesBranch = filterBranch === 'all' || user.branchId === filterBranch;

    return matchesSearch && matchesRole && matchesBranch;
  });

  // إحصائيات (تم تعديلها لتشمل فقط الأدوار الثلاثة)
  const stats = {
    total: users.length,
    dentists: users.filter(u => u.role === 'dentist').length,
    receptionists: users.filter(u => u.role === 'receptionist').length,
    admins: users.filter(u => u.role === 'admin').length,
    active: users.filter(u => u.isActive !== false).length
  };

  if (loading && users.length === 0) {
    return (
      <div className="page-container">
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">جاري التحميل...</span>
          </div>
          <p className="mt-3">جاري تحميل المستخدمين...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1><i className="fas fa-user-md me-2"></i>إدارة طاقم العيادة</h1>
          <p>إدارة أطباء وموظفي عيادة الأسنان</p>
        </div>
        <div>
          {isAdmin && (
            <button
              className="btn btn-primary"
              onClick={() => setShowAddModal(true)}
              disabled={loading}
            >
              <i className="fas fa-user-plus me-2"></i>
              إضافة عضو جديد
            </button>
          )}
        </div>
      </div>

      {/* بطاقات الإحصائيات (معدلة) */}
      <div className="row mb-4">
        <div className="col-md-3 col-sm-6 mb-3">
          <div className="card border-start border-3 border-primary h-100">
            <div className="card-body text-center py-3">
              <h3 className="text-primary mb-1">{stats.total}</h3>
              <p className="mb-0 text-muted small">إجمالي الأعضاء</p>
            </div>
          </div>
        </div>
        <div className="col-md-3 col-sm-6 mb-3">
          <div className="card border-start border-3 border-danger h-100">
            <div className="card-body text-center py-3">
              <h3 className="text-danger mb-1">{stats.admins}</h3>
              <p className="mb-0 text-muted small">مديرين النظام</p>
            </div>
          </div>
        </div>
        <div className="col-md-3 col-sm-6 mb-3">
          <div className="card border-start border-3 border-success h-100">
            <div className="card-body text-center py-3">
              <h3 className="text-success mb-1">{stats.dentists}</h3>
              <p className="mb-0 text-muted small">أطباء أسنان</p>
            </div>
          </div>
        </div>
        <div className="col-md-3 col-sm-6 mb-3">
          <div className="card border-start border-3 border-warning h-100">
            <div className="card-body text-center py-3">
              <h3 className="text-warning mb-1">{stats.receptionists}</h3>
              <p className="mb-0 text-muted small">موظفي استقبال</p>
            </div>
          </div>
        </div>
      </div>

      {/* أدوات البحث والتصفية */}
      <div className="card mb-4">
        <div className="card-body">
          <div className="row align-items-center">
            <div className="col-md-4 mb-3 mb-md-0">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="ابحث عن عضو بالاسم أو البريد..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="form-control"
                />
              </div>
            </div>
            <div className="col-md-3 mb-3 mb-md-0">
              <select
                className="form-select"
                value={filterRole}
                onChange={(e) => setFilterRole(e.target.value)}
              >
                <option value="all">جميع الأدوار</option>
                {dentalRoles.map(role => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-3 mb-3 mb-md-0">
              <select
                className="form-select"
                value={filterBranch}
                onChange={(e) => setFilterBranch(e.target.value)}
              >
                <option value="all">جميع الفروع</option>
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-md-2">
              <button
                className="btn btn-outline-secondary w-100"
                onClick={() => {
                  setSearchTerm('');
                  setFilterRole('all');
                  setFilterBranch('all');
                }}
              >
                <i className="fas fa-times me-2"></i>
                مسح الفلاتر
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* جدول المستخدمين */}
      <div className="card">
        <div className="card-header">
          <div className="d-flex justify-content-between align-items-center">
            <h5 className="mb-0">
              <i className="fas fa-list me-2"></i>
              قائمة طاقم العيادة
              <span className="badge bg-secondary ms-2">{filteredUsers.length}</span>
            </h5>
            <div className="d-flex gap-2">
              <button
                className="btn btn-sm btn-outline-info"
                onClick={async () => {
                  // طباعة تقرير الأطباء
                  const dentists = filteredUsers.filter(u => u.role === 'dentist');
                  if (dentists.length === 0) {
                    await showSuccess('لا توجد أطباء لطباعة التقرير');
                    return;
                  }

                  const printWindow = window.open('', '_blank');
                  printWindow.document.write(`
                    <!DOCTYPE html>
                    <html dir="rtl" lang="ar">
                    <head>
                      <meta charset="UTF-8">
                      <title>تقرير أطباء الأسنان</title>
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
                        <h2>عيادة الأسنان</h2>
                        <h3>تقرير أطباء الأسنان</h3>
                        <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
                      </div>
                      <table>
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>اسم الطبيب</th>
                            <th>التخصصات</th>
                            <th>الفرع</th>
                            <th>البريد</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${dentists.map((dentist, index) => `
                            <tr>
                              <td>${index + 1}</td>
                              <td>${dentist.username}</td>
                              <td>${getSpecializationNames(dentist.specializations)}</td>
                              <td>${getBranchName(dentist.branchId)}</td>
                              <td>${dentist.email}</td>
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
                title="طباعة تقرير الأطباء"
              >
                <i className="fas fa-print me-1"></i>
                طباعة أطباء
              </button>
              <button
                className="btn btn-sm btn-outline-primary"
                onClick={async () => {
                  // طباعة تقرير جميع الأعضاء
                  if (filteredUsers.length === 0) {
                    await showSuccess('لا توجد أعضاء لطباعة التقرير');
                    return;
                  }

                  const printWindow = window.open('', '_blank');
                  printWindow.document.write(`
                    <!DOCTYPE html>
                    <html dir="rtl" lang="ar">
                    <head>
                      <meta charset="UTF-8">
                      <title>تقرير طاقم العيادة</title>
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
                        <h2>عيادة الأسنان</h2>
                        <h3>تقرير طاقم العيادة</h3>
                        <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-LY')}</p>
                      </div>
                      <table>
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>الاسم</th>
                            <th>الدور</th>
                            <th>الفرع</th>
                            <th>البريد</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${filteredUsers.map((user, index) => `
                            <tr>
                              <td>${index + 1}</td>
                              <td>${user.username}</td>
                              <td>${getRoleLabel(user.role)}</td>
                              <td>${getBranchName(user.branchId)}</td>
                              <td>${user.email}</td>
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
                title="طباعة تقرير كامل"
              >
                <i className="fas fa-print me-1"></i>
                طباعة الكل
              </button>
            </div>
          </div>
        </div>
        <div className="card-body p-0">
          {filteredUsers.length === 0 ? (
            <div className="text-center py-5">
              <i className="fas fa-user-md fa-3x text-muted mb-3"></i>
              <p className="text-muted">لا يوجد أعضاء مسجلين</p>
              <p className="text-muted">
                <small>قم بإضافة أعضاء جدد</small>
              </p>
            </div>
          ) : (
            <div className="table-scroll-container">
              <div className="table-responsive">
                <table className="table table-hover mb-0">
                  <thead>
                    <tr>
                      <th width="50">#</th>
                      <th>العضو</th>
                      <th width="120">الدور</th>
                      <th width="150">التخصصات</th>
                      <th width="120">الفرع</th>
                      <th width="80">الحالة</th>
                      <th width="150" className="text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((userData, index) => (
                      <tr key={userData.id}>
                        <td className="fw-bold text-primary">{index + 1}</td>
                        <td>
                          <div>
                            <strong className="d-block">{userData.username}</strong>
                            <small className="text-muted">{userData.email}</small>
                            {userData.lastLogin && (
                              <small className="text-muted d-block">
                                <i className="fas fa-clock me-1"></i>
                                آخر دخول: {new Date(userData.lastLogin).toLocaleDateString('ar-LY')}
                              </small>
                            )}
                          </div>
                        </td>
                        <td>{getRoleBadge(userData.role)}</td>
                        <td>
                          {userData.role === 'dentist' && userData.specializations && userData.specializations.length > 0 ? (
                            <div>
                              {userData.specializations.slice(0, 2).map(specId => {
                                const spec = specializationsList.find(s => s.id === specId);
                                return spec ? (
                                  <span key={specId} className="badge bg-info me-1 mb-1">
                                    {spec.name}
                                  </span>
                                ) : null;
                              })}
                              {userData.specializations.length > 2 && (
                                <span className="badge bg-secondary">
                                  +{userData.specializations.length - 2}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted">-</span>
                          )}
                        </td>
                        <td>
                          <span className={userData.role !== 'admin' ? 'badge bg-info' : 'text-muted'}>
                            {userData.role !== 'admin' ? getBranchName(userData.branchId) : 'جميع الفروع'}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${userData.isActive !== false ? 'bg-success' : 'bg-danger'}`}>
                            <i className={`fas ${userData.isActive !== false ? 'fa-check-circle' : 'fa-times-circle'} me-1`}></i>
                            {userData.isActive !== false ? 'نشط' : 'غير نشط'}
                          </span>
                        </td>
                        <td>
                          {isAdmin ? (
                            <div className="btn-group btn-group-sm d-flex justify-content-center">
                              <button
                                className="btn btn-warning"
                                onClick={() => editUser(userData)}
                                title="تعديل العضو"
                              >
                                <i className="fas fa-edit"></i>
                              </button>
                              <button
                                className="btn btn-danger"
                                onClick={() => deleteUser(userData.id)}
                                title="حذف العضو"
                              >
                                <i className="fas fa-trash"></i>
                              </button>
                            </div>
                          ) : (
                            <span className="text-muted">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal إضافة عضو جديد */}
      {showAddModal && (
        <div className="modal-overlay show">
          <div className="modal-content modal-xl">
            <div className="modal-header bg-primary text-white">
              <h5 className="modal-title">
                <i className="fas fa-user-plus me-2"></i>
                إضافة عضو جديد للعيادة
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowAddModal(false);
                  resetNewUserForm();
                }}
              ></button>
            </div>
            <form onSubmit={handleCreateUser}>
              <div className="modal-body">
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      اسم العضو <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      name="username"
                      className="form-control"
                      value={newUserData.username}
                      onChange={handleNewUserInputChange}
                      required
                      placeholder="أدخل اسم العضو بالكامل"
                      disabled={loading}
                    />
                    <small className="text-muted">سيستخدم هذا الاسم لتسجيل الدخول</small>
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      الدور <span className="text-danger">*</span>
                    </label>
                    <select
                      name="role"
                      className="form-select"
                      value={newUserData.role}
                      onChange={handleNewUserInputChange}
                      required
                      disabled={loading}
                    >
                      {dentalRoles.map(role => (
                        <option key={role.value} value={role.value}>
                          <i className={`fas ${role.icon} me-2`}></i>
                          {role.label}
                        </option>
                      ))}
                    </select>
                    <small className="text-muted">سيتم تعيين الصلاحيات الافتراضية للدور</small>
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      كلمة المرور <span className="text-danger">*</span>
                    </label>
                    <input
                      type="password"
                      name="password"
                      className="form-control"
                      value={newUserData.password}
                      onChange={handleNewUserInputChange}
                      required
                      placeholder="أدخل كلمة المرور (6 أحرف على الأقل)"
                      disabled={loading}
                      minLength={6}
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      تأكيد كلمة المرور <span className="text-danger">*</span>
                    </label>
                    <input
                      type="password"
                      name="confirmPassword"
                      className="form-control"
                      value={newUserData.confirmPassword}
                      onChange={handleNewUserInputChange}
                      required
                      placeholder="أعد إدخال كلمة المرور"
                      disabled={loading}
                      minLength={6}
                    />
                  </div>
                </div>

                {newUserData.role !== 'admin' && (
                  <>
                    <div className="row">
                      <div className="col-md-6 mb-3">
                        <label className="form-label fw-bold">
                          الفرع <span className="text-danger">*</span>
                        </label>
                        <select
                          name="branchId"
                          className="form-select"
                          value={formData.branchId}
                          onChange={handleInputChange}
                          required
                          disabled={loading}
                        >
                          <option value="">اختر الفرع...</option>
                          {branches.map(branch => (
                            <option key={branch.id} value={branch.id}>
                              {branch.name}
                            </option>
                          ))}
                        </select>
                        <small className="text-muted">
                          <i className="fas fa-info-circle me-1"></i>
                          سيتم تحديد بيانات العضو حسب الفرع المختار
                        </small>
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label fw-bold">البريد الإلكتروني</label>
                        <input
                          type="text"
                          className="form-control"
                          value={`${newUserData.username.trim().replace(/\s+/g, '_').toLowerCase()}@dentalclinic.local`}
                          disabled
                          readOnly
                        />
                        <small className="text-muted">سيتم إنشاء البريد الإلكتروني تلقائياً</small>
                      </div>
                    </div>

                    {newUserData.role === 'dentist' && (
                      <>
                        <div className="card mb-3">
                          <div className="card-header bg-light">
                            <h6 className="mb-0">
                              <i className="fas fa-calendar-alt me-2"></i>
                              جدول العمل
                            </h6>
                          </div>
                          <div className="card-body">
                            <div className="row">
                              {['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((day, index) => {
                                const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
                                const schedule = formData.schedule[day];
                                return (
                                  <div className="col-md-4 mb-2" key={day}>
                                    <div className="form-check">
                                      <input
                                        type="checkbox"
                                        className="form-check-input"
                                        id={`day-${day}`}
                                        checked={schedule.active}
                                        onChange={() => handleScheduleChange(day, 'active', !schedule.active)}
                                      />
                                      <label className="form-check-label fw-bold" htmlFor={`day-${day}`}>
                                        {dayNames[index]}
                                      </label>
                                      {schedule.active && (
                                        <div className="row mt-1">
                                          <div className="col-6">
                                            <input
                                              type="time"
                                              className="form-control form-control-sm"
                                              value={schedule.from}
                                              onChange={(e) => handleScheduleChange(day, 'from', e.target.value)}
                                            />
                                          </div>
                                          <div className="col-6">
                                            <input
                                              type="time"
                                              className="form-control form-control-sm"
                                              value={schedule.to}
                                              onChange={(e) => handleScheduleChange(day, 'to', e.target.value)}
                                            />
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="card mb-3">
                          <div className="card-header bg-light">
                            <h6 className="mb-0">
                              <i className="fas fa-stethoscope me-2"></i>
                              التخصصات (لأطباء الأسنان فقط)
                            </h6>
                          </div>
                          <div className="card-body">
                            <div className="row">
                              {specializationsList.map(spec => (
                                <div className="col-md-6 mb-2" key={spec.id}>
                                  <div className="form-check">
                                    <input
                                      type="checkbox"
                                      className="form-check-input"
                                      id={`spec-${spec.id}`}
                                      checked={formData.specializations.includes(spec.id)}
                                      onChange={() => handleSpecializationChange(spec.id)}
                                    />
                                    <label className="form-check-label" htmlFor={`spec-${spec.id}`}>
                                      {spec.name}
                                    </label>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    <div className="card">
                      <div className="card-header bg-light">
                        <div className="d-flex justify-content-between align-items-center">
                          <h6 className="mb-0">
                            <i className="fas fa-user-shield me-2"></i>
                            الصلاحيات - {getRoleLabel(newUserData.role)}
                          </h6>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary"
                            onClick={() => applyDefaultPermissions(newUserData.role)}
                          >
                            <i className="fas fa-redo me-1"></i>
                            استعادة الافتراضي
                          </button>
                        </div>
                      </div>
                      <div className="card-body">
                        <div className="row">
                          {Object.entries({
                            canAccessDashboard: 'لوحة التحكم',
                            canAccessDentistDashboard: 'واجهة الطبيب',
                            canManageProducts: 'إدارة العلاجات والمواد الطبية',
                            canAccessPOS: 'الحجوزات والعلاجات',
                            canManageInvoices: 'الفواتير',
                            canManageCustomers: 'المرضى',
                            canManageSuppliers: 'موردي العيادة',
                            canManageExpenses: 'المصروفات',
                            canManageBankAccounts: 'الحسابات المصرفية',
                            canViewReports: 'التقارير',
                            canManageBranches: 'الفروع',
                            canManageUsers: 'إدارة المستخدمين',
                            canManageSettings: 'الإعدادات'
                          }).map(([key, label]) => (
                            <div className="col-md-6 mb-2" key={key}>
                              <div className="form-check">
                                <input
                                  type="checkbox"
                                  className="form-check-input"
                                  id={`perm-${key}`}
                                  checked={formData.permissions[key] || false}
                                  onChange={() => handlePermissionChange(key)}
                                  disabled={newUserData.role === 'admin' || (key === 'canManageUsers' || key === 'canManageSettings')}
                                />
                                <label className="form-check-label" htmlFor={`perm-${key}`}>
                                  {label}
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {newUserData.role === 'admin' && (
                  <div className="alert alert-warning">
                    <i className="fas fa-exclamation-triangle me-2"></i>
                    <strong>ملاحظة:</strong> مدير النظام لديه جميع الصلاحيات بشكل افتراضي ولا يمكن تعديلها.
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowAddModal(false);
                    resetNewUserForm();
                  }}
                  disabled={loading}
                >
                  <i className="fas fa-times me-2"></i>
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  <i className="fas fa-save me-2"></i>
                  {loading ? 'جاري الإنشاء...' : 'إنشاء العضو'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal تعديل العضو */}
      {showEditModal && editingUser && (
        <div className="modal-overlay show">
          <div className="modal-content modal-xl">
            <div className="modal-header bg-primary text-white">
              <h5 className="modal-title">
                <i className="fas fa-edit me-2"></i>
                تعديل بيانات العضو
              </h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                onClick={() => {
                  setShowEditModal(false);
                  resetEditForm();
                }}
              ></button>
            </div>
            <form onSubmit={handleUpdateUser}>
              <div className="modal-body">
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      اسم العضو <span className="text-danger">*</span>
                    </label>
                    <input
                      type="text"
                      name="username"
                      className="form-control"
                      value={formData.username}
                      onChange={handleInputChange}
                      required
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">البريد الإلكتروني</label>
                    <input
                      type="email"
                      name="email"
                      className="form-control"
                      value={formData.email}
                      disabled
                    />
                    <small className="text-muted">لا يمكن تعديل البريد الإلكتروني</small>
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">الدور</label>
                    <select
                      name="role"
                      className="form-select"
                      value={formData.role}
                      onChange={(e) => {
                        setFormData(prev => ({ ...prev, role: e.target.value }));
                        applyDefaultPermissions(e.target.value);
                      }}
                    >
                      {dentalRoles.map(role => (
                        <option key={role.value} value={role.value}>
                          <i className={`fas ${role.icon} me-2`}></i>
                          {role.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label fw-bold">
                      الفرع <span className={formData.role !== 'admin' ? 'text-danger' : ''}>
                        {formData.role !== 'admin' ? ' *' : ''}
                      </span>
                    </label>
                    <select
                      name="branchId"
                      className="form-select"
                      value={formData.branchId}
                      onChange={handleInputChange}
                      required={formData.role !== 'admin'}
                      disabled={formData.role === 'admin'}
                    >
                      <option value="">اختر الفرع...</option>
                      {branches.map(branch => (
                        <option key={branch.id} value={branch.id}>
                          {branch.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {formData.role === 'dentist' && (
                  <>
                    <div className="card mb-3">
                      <div className="card-header bg-light">
                        <h6 className="mb-0">
                          <i className="fas fa-stethoscope me-2"></i>
                          التخصصات
                        </h6>
                      </div>
                      <div className="card-body">
                        <div className="row">
                          {specializationsList.map(spec => (
                            <div className="col-md-6 mb-2" key={spec.id}>
                              <div className="form-check">
                                <input
                                  type="checkbox"
                                  className="form-check-input"
                                  id={`edit-spec-${spec.id}`}
                                  checked={formData.specializations.includes(spec.id)}
                                  onChange={() => handleSpecializationChange(spec.id)}
                                />
                                <label className="form-check-label" htmlFor={`edit-spec-${spec.id}`}>
                                  {spec.name}
                                </label>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="card mb-3">
                      <div className="card-header bg-light">
                        <h6 className="mb-0">
                          <i className="fas fa-calendar-alt me-2"></i>
                          جدول العمل
                        </h6>
                      </div>
                      <div className="card-body">
                        <div className="row">
                          {['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((day, index) => {
                            const dayNames = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
                            const schedule = formData.schedule[day];
                            return (
                              <div className="col-md-4 mb-2" key={day}>
                                <div className="form-check">
                                  <input
                                    type="checkbox"
                                    className="form-check-input"
                                    id={`edit-day-${day}`}
                                    checked={schedule.active}
                                    onChange={() => handleScheduleChange(day, 'active', !schedule.active)}
                                  />
                                  <label className="form-check-label fw-bold" htmlFor={`edit-day-${day}`}>
                                    {dayNames[index]}
                                  </label>
                                  {schedule.active && (
                                    <div className="row mt-1">
                                      <div className="col-6">
                                        <input
                                          type="time"
                                          className="form-control form-control-sm"
                                          value={schedule.from}
                                          onChange={(e) => handleScheduleChange(day, 'from', e.target.value)}
                                        />
                                      </div>
                                      <div className="col-6">
                                        <input
                                          type="time"
                                          className="form-control form-control-sm"
                                          value={schedule.to}
                                          onChange={(e) => handleScheduleChange(day, 'to', e.target.value)}
                                        />
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {formData.role !== 'admin' && (
                  <div className="card">
                    <div className="card-header bg-light">
                      <div className="d-flex justify-content-between align-items-center">
                        <h6 className="mb-0">
                          <i className="fas fa-user-shield me-2"></i>
                          الصلاحيات - {getRoleLabel(formData.role)}
                        </h6>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => applyDefaultPermissions(formData.role)}
                        >
                          <i className="fas fa-redo me-1"></i>
                          استعادة الافتراضي
                        </button>
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row">
                        {Object.entries({
                          canAccessDashboard: 'لوحة التحكم',
                          canAccessDentistDashboard: 'واجهة الطبيب',
                          canManageProducts: 'إدارة العلاجات والمواد الطبية',
                          canAccessPOS: 'الحجوزات والعلاجات',
                          canManageInvoices: 'الفواتير',
                          canManageCustomers: 'المرضى',
                          canManageSuppliers: 'موردي العيادة',
                          canManageExpenses: 'المصروفات',
                          canManageBankAccounts: 'الحسابات المصرفية',
                          canViewReports: 'التقارير',
                          canManageBranches: 'الفروع',
                          canManageUsers: 'إدارة المستخدمين',
                          canManageSettings: 'الإعدادات'
                        }).map(([key, label]) => (
                          <div className="col-md-6 mb-2" key={key}>
                            <div className="form-check">
                              <input
                                type="checkbox"
                                className="form-check-input"
                                id={`edit-perm-${key}`}
                                checked={formData.permissions[key] || false}
                                onChange={() => handlePermissionChange(key)}
                                disabled={key === 'canManageUsers' || key === 'canManageSettings'} // هذه الصلاحيات للمدير فقط
                              />
                              <label className="form-check-label" htmlFor={`edit-perm-${key}`}>
                                {label}
                              </label>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowEditModal(false);
                    resetEditForm();
                  }}
                >
                  <i className="fas fa-times me-2"></i>
                  إلغاء
                </button>
                <button type="submit" className="btn btn-primary">
                  <i className="fas fa-save me-2"></i>
                  حفظ التغييرات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Users;