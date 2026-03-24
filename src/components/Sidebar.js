// components/Sidebar.js
import React from 'react';
import '../styles/sidebar.css';

const Sidebar = ({ currentPage, onPageChange, isOpen, onClose, user }) => {
  const allMenuItems = [
    { id: 'dashboard', icon: 'fas fa-home', label: 'لوحة التحكم', permission: 'canAccessDashboard' },
    // ✅ عنصر جديد: واجهة الطبيب
    { id: 'dentist-dashboard', icon: 'fas fa-user-md', label: 'واجهة الطبيب', permission: 'canAccessDentistDashboard' },
    { id: 'products', icon: 'fas fa-box', label: 'إدارة العلاجات والمواد الطبية', permission: 'canManageProducts' },
    { id: 'sales', icon: 'fas fa-cash-register', label: 'الحجوزات والعلاجات', permission: 'canAccessPOS' },
    { id: 'rentals', icon: 'fas fa-handshake', label: 'الاصول', permission: 'canManageProducts' },
    { id: 'invoices', icon: 'fas fa-receipt', label: 'الفواتير', permission: 'canManageInvoices' },
    { id: 'customers', icon: 'fas fa-users', label: 'المرضى', permission: 'canManageCustomers' },
    { id: 'suppliers', icon: 'fas fa-truck', label: 'موردي العيادة', permission: 'canManageSuppliers' },
    { id: 'inventory', icon: 'fas fa-warehouse', label: 'شركات التأمين', permission: 'canManageProducts' },
    { id: 'expenses', icon: 'fas fa-money-bill-wave', label: 'المصروفات', permission: 'canManageExpenses' },
    { id: 'bankaccounts', icon: 'fas fa-university', label: 'الحسابات المصرفية', permission: 'canManageBankAccounts' },
    { id: 'reports', icon: 'fas fa-chart-bar', label: 'التقارير', permission: 'canViewReports' },
    { id: 'branches', icon: 'fas fa-store-alt', label: 'الفروع', permission: 'canManageBranches' },
    { id: 'users', icon: 'fas fa-user-cog', label: 'المستخدمين', permission: null, adminOnly: true },
    { id: 'settings', icon: 'fas fa-cog', label: 'الإعدادات', permission: null, adminOnly: true }
  ];

  const menuItems = allMenuItems.filter(item => {
    // 1. المدير (admin/owner) يرى كل العناصر
    if (user?.role === 'admin' || user?.role === 'owner') {
      return true;
    }

    // 2. طبيب الأسنان (dentist) - يرى فقط واجهة الطبيب
    if (user?.role === 'dentist') {
      return item.id === 'dentist-dashboard';
    }

    // 3. الموظف العادي أو موظف الاستقبال (employee/receptionist) - يرى العناصر المسموح بها
    if (user?.role === 'employee' || user?.role === 'receptionist') {
      // العناصر المخصصة للمدير لا تظهر للموظف
      if (item.adminOnly) {
        return false;
      }
      // الموظف لا يرى واجهة الطبيب
      if (item.id === 'dentist-dashboard') {
        return false;
      }
      // باقي العناصر: تظهر حسب الصلاحية
      if (item.permission) {
        return user.permissions?.[item.permission] === true;
      }
      return true;
    }

    // 4. أي دور آخر (غير معروف) - لا يرى شيئاً
    return false;
  });

  const handleItemClick = (pageId) => {
    onPageChange(pageId);
    onClose();
  };

  return (
    <>
      {isOpen && <div className="sidebar-overlay-pro" onClick={onClose}></div>}

      <div className={`sidebar-pro ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-header-pro">
          <div className="sidebar-brand">
            <span className="sidebar-brand-text">نظام هيرتز لعيادات الأسنان </span>
          </div>
          <button className="sidebar-close-btn" onClick={onClose} aria-label="إغلاق">
            <i className="fas fa-times"></i>
          </button>
        </div>

        <nav className="sidebar-nav">
          {menuItems.map((item, index) => (
            <button
              key={item.id}
              className={`sidebar-item ${currentPage === item.id ? 'active' : ''}`}
              onClick={() => handleItemClick(item.id)}
              aria-current={currentPage === item.id ? 'page' : undefined}
              style={{ animationDelay: `${index * 0.05}s` }}
            >
              <div className="sidebar-item-icon">
                <i className={item.icon}></i>
              </div>
              <span className="sidebar-item-label">{item.label}</span>
              {currentPage === item.id && (
                <div className="sidebar-item-indicator"></div>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer-pro">
          <div className="sidebar-version">
            <i className="fas fa-code-branch"></i>
            <span>الإصدار 2.0</span>
          </div>
        </div>
      </div>
    </>
  );
};

export default Sidebar;