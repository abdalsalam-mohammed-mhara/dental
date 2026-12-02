import React, { useState, useEffect } from 'react';
import Dashboard from './components/Dashboard';
import DentistDashboard from './components/DentistDashboard'; // ✅ صفحة الطبيب
import Products from './components/Products';
import Sales from './components/Sales';
import Invoices from './components/Invoices';
import Customers from './components/Customers';
import Suppliers from './components/Suppliers';
import Inventory from './components/Inventory';
import Reports from './components/Reports';
import Users from './components/Users';
import Settings from './components/Settings';
import Expenses from './components/Expenses';
import BankAccounts from './components/BankAccounts';
import DeliveryCompanies from './components/DentistDashboard';
import Branches from './components/Branches';
import Rentals from './components/Rentals';
import Login from './components/Login';
import WorkerLogin from './components/WorkerLogin';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import SuperAdmin from './components/SuperAdmin';
import SubscriptionBlocked from './components/SubscriptionBlocked';
import firebaseAuthService from './services/firebaseAuthService';
import firebaseService from './services/firebaseService';
import { localStorageService } from './services/localStorageService';
import { clearClinicData, loadClinicDataFromFirebase, clearAllDataOnLogout } from './utils/storage';
import { BranchProvider } from './context/BranchContext';
import './App.css';
import './styles/theme.css';
import './styles/theme.css';
import './styles/mobile-fixes.css';

// Helper to handle dates from Firestore (live or cached)
const parseDate = (dateVal) => {
  if (!dateVal) return null;
  if (dateVal.toDate) return dateVal.toDate();
  if (dateVal.seconds) return new Date(dateVal.seconds * 1000); // Handle cached Firestore timestamps
  const parsed = new Date(dateVal);
  return isNaN(parsed.getTime()) ? null : parsed;
};

function App() {
  console.log('[RTC-App] Rendering - Timestamp:', new Date().toISOString());
  const [user, setUser] = useState(() => {
    try {
      const cached = localStorage.getItem('cachedUserData');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      console.error('[RTC-App] Error parsing cached user:', e);
      return null;
    }
  });
  const [currentPage, setCurrentPageState] = useState(() => {
    try {
      return localStorage.getItem('currentPage') || 'dashboard';
    } catch (e) {
      return 'dashboard';
    }
  });

  // Wrapper to persist page in localStorage
  const setCurrentPage = (page) => {
    setCurrentPageState(page);
    try {
      localStorage.setItem('currentPage', page);
    } catch (e) {
      console.error('[App] Error saving current page:', e);
    }
  };
  const [isLoading, setIsLoading] = useState(() => {
    // Optimistic Boot: If we have a cached user, don't show the global loading spinner.
    // Show the app immediately and validate in the background.
    return !localStorage.getItem('cachedUserData');
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loginType, setLoginType] = useState('admin');
  const [isSubscriptionActive, setIsSubscriptionActive] = useState(true);
  const [subscriptionMessage, setSubscriptionMessage] = useState('');
  const [currentOrgData, setCurrentOrgData] = useState(() => {
    try {
      const cached = localStorage.getItem('orgData');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });
  const [loadingTimeout, setLoadingTimeout] = useState(false);

  // REFS for onAuthChange closure safety and session restoration
  const isLoadingRef = React.useRef(isLoading);
  const userRef = React.useRef(user);
  const authSettledRef = React.useRef(false); // Track if we've received a definitive auth state

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    userRef.current = user;
    if (user) {
      localStorage.setItem('cachedUserData', JSON.stringify(user));
    }
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isLoadingRef.current) {
        console.warn('[App] Loading is taking too long (5s+). Showing emergency reset.');
        setLoadingTimeout(true);
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [isLoading]);

  useEffect(() => {
    console.log('[App] Setting up Auth Listener...');

    const unsubscribe = firebaseAuthService.onAuthChange(async (currentUser) => {
      try {
        console.log('[App] Auth Tick - User:', currentUser ? currentUser.username : 'NULL', 'Settled:', authSettledRef.current);

        if (currentUser) {
          authSettledRef.current = true;
          setUser(currentUser);
          setIsLoading(false);
        } else {
          // If we haven't officially settled yet and we have a cached user, hold the line.
          // This prevents a momentary logout flicke.
          if (!authSettledRef.current && userRef.current) {
            console.log('[App] Background validation ongoing... keeping cache.');
            return;
          }

          // Definitive No User confirmed by Firebase
          console.log('[App] No User confirmed.');
          authSettledRef.current = true;
          setUser(null);
          setIsLoading(false);
        }
      } catch (error) {
        console.error('[App] Error in auth listener tick:', error);
        setIsLoading(false);
      }
    });

    return () => {
      console.log('[App] Cleaning up auth listener');
      unsubscribe();
    };
  }, []);

  // Dedicated effect for subscription and clinic data sync
  useEffect(() => {
    const syncClinicData = async () => {
      if (!user?.orgId) return;

      try {
        const activeBranchId = user.branchId || localStorage.getItem('activeBranchId') || 'branch_main';
        console.log('[App-Sync] Verifying subscription for:', user.orgId, activeBranchId);

        const [orgRes, branchRes] = await Promise.all([
          firebaseService.getOne(user.orgId, 'organizations', user.orgId),
          firebaseService.getOne(user.orgId, 'branches', activeBranchId, null)
        ]);

        let blocked = false;
        let msg = '';

        if (orgRes.success && orgRes.data) {
          const orgData = orgRes.data;
          setCurrentOrgData(orgData);
          localStorage.setItem('orgData', JSON.stringify(orgData));

          const orgExpiry = parseDate(orgData.nextPaymentDate);
          if (orgData.isActive === false) {
            blocked = true;
            msg = 'هذه العيادة موقوفة من قبل الإدارة العامة.';
          } else if (orgExpiry && orgExpiry < new Date()) {
            blocked = true;
            msg = 'انتهى الاشتراك العام لهذه العيادة.';
          }
        }

        if (!blocked && branchRes.success && branchRes.data) {
          const branchData = branchRes.data;
          const branchExpiry = parseDate(branchData.nextPaymentDate);
          if (branchData.isActive === false) {
            blocked = true;
            msg = 'هذا الفرع موقوف حالياً.';
          } else if (branchExpiry && branchExpiry < new Date()) {
            blocked = true;
            msg = 'انتهى اشتراك هذا الفرع.';
          }
        }

        if (blocked) {
          setIsSubscriptionActive(false);
          setSubscriptionMessage(msg);
        } else {
          setIsSubscriptionActive(true);
          setSubscriptionMessage('');
          await loadClinicDataFromFirebase(user.orgId, activeBranchId);
        }
      } catch (err) {
        console.error("[App-Sync] Verification failed:", err);
        setIsSubscriptionActive(true);
      }
    };

    syncClinicData();

    // Periodic sync every 10 minutes
    const syncInterval = setInterval(() => {
      console.log('[App-Sync] Triggering periodic sync...');
      syncClinicData();
    }, 10 * 60 * 1000);

    // Sync when window regains focus
    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        console.log('[App-Sync] Window focused, triggering sync...');
        syncClinicData();
      }
    };

    document.addEventListener('visibilitychange', handleFocus);

    return () => {
      clearInterval(syncInterval);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [user?.uid, user?.orgId, user?.branchId]);

  const handleLogin = async (userData) => {
    const newOrgId = userData.orgId;
    const newBranchId = userData.branchId || 'branch_main';

    // Always clear and reload data to ensure correct clinic data
    clearClinicData();

    // Save org/branch identifiers
    if (newOrgId) {
      localStorage.setItem('currentOrgId', newOrgId);
    }
    if (newBranchId) {
      localStorage.setItem('activeBranchId', newBranchId);
    }

    // Fetch fresh data from Firebase for this org/branch
    if (newOrgId) {
      // Load org name and store as appSettings for Navbar
      try {
        const orgRes = await firebaseService.getOne(newOrgId, 'organizations', newOrgId);
        if (orgRes.success && orgRes.data) {
          const currentOrg = orgRes.data;
          setCurrentOrgData(currentOrg);
          localStorage.setItem('orgData', JSON.stringify(currentOrg));
          const orgSettings = {
            clinicName: currentOrg.name || currentOrg.clinicName || newOrgId,
            clinicLogo: currentOrg.logo || currentOrg.clinicLogo || ''
          };
          localStorage.setItem('appSettings', JSON.stringify(orgSettings));
        }
      } catch (e) {
        console.warn('Could not load org info:', e);
      }

      await loadClinicDataFromFirebase(newOrgId, newBranchId);
    }

    setUser(userData);
    const initialPage = getFirstAllowedPage(userData.role, userData.permissions || {});
    setCurrentPage(initialPage);

    // Instead of window.location.reload(), we rely on the BranchProvider key to refresh context
    console.log('[RTC-App] Login complete. Key rotation will handle context refresh.');
    // window.location.reload();
  };

  const handleLogout = async () => {
    await firebaseAuthService.logout();
    clearAllDataOnLogout(); // Full cleanup of EVERYTHING on explicit logout
    setUser(null);
    window.location.reload(); // Force full refresh to clear any in-memory state
  };

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const hasPageAccess = (page, userRole, userPermissions = {}) => {
    // Every user has access to the no-access fallback page
    if (page === 'no-access') return true;

    // المدير (admin/owner) لديه صلاحية الوصول لكل الصفحات
    if (userRole === 'admin' || userRole === 'owner') {
      return true;
    }

    // طبيب الأسنان: يرى فقط واجهة الطبيب
    if (userRole === 'dentist') {
      return page === 'dentist-dashboard';
    }

    // باقي الصفحات للموظفين (بما فيهم موظف الاستقبال)
    if (userRole === 'employee' || userRole === 'dentist' || userRole === 'receptionist') {
      const permissionMap = {
        'dashboard': userPermissions.canAccessDashboard,
        'sales': userPermissions.canAccessPOS,
        'products': userPermissions.canManageProducts,
        'customers': userPermissions.canManageCustomers,
        'reports': userPermissions.canViewReports,
        'expenses': userPermissions.canManageExpenses,
        'invoices': userPermissions.canManageInvoices,
        'bankaccounts': userPermissions.canManageBankAccounts,
        'deliverycompanies': userPermissions.canManageDelivery,
        'suppliers': userPermissions.canManageSuppliers,
        'branches': userPermissions.canManageBranches,
        'settings': userPermissions.canManageSettings,
        'inventory': userPermissions.canManageProducts,
        'rentals': userPermissions.canManageProducts,
        'users': false,
        'dentist-dashboard': userPermissions.canAccessDentistDashboard
      };

      return permissionMap[page] || false;
    }

    return false;
  };

  const getFirstAllowedPage = (userRole, userPermissions = {}) => {
    console.log('[App] Determining first page for:', { userRole, permissions: Object.keys(userPermissions).length });
    // المدير (admin/owner) → يبدأ بلوحة التحكم العادية
    if (userRole === 'admin' || userRole === 'owner') {
      return 'dashboard';
    }

    // طبيب الأسنان → دائماً واجهة الطبيب
    if (userRole === 'dentist') {
      return 'dentist-dashboard';
    }

    // موظف الاستقبال: يبدأ بالمرضى ثم الحجوزات
    if (userRole === 'receptionist') {
      const receptionistPageOrder = [
        { page: 'customers', permission: 'canManageCustomers' },
        { page: 'sales', permission: 'canAccessPOS' },
        { page: 'dashboard', permission: 'canAccessDashboard' },
        { page: 'invoices', permission: 'canManageInvoices' },
        { page: 'reports', permission: 'canViewReports' },
      ];

      for (const { page, permission } of receptionistPageOrder) {
        if (userPermissions[permission]) {
          return page;
        }
      }

      return 'no-access';
    }

    // باقي الموظفين: ابحث عن أول صفحة مسموح بها
    if (userRole === 'employee' || userRole === 'dentist') {
      const pageOrder = [
        { page: 'dentist-dashboard', permission: 'canAccessDentistDashboard' },
        { page: 'dashboard', permission: 'canAccessDashboard' },
        { page: 'sales', permission: 'canAccessPOS' },
        { page: 'products', permission: 'canManageProducts' },
        { page: 'customers', permission: 'canManageCustomers' },
        { page: 'invoices', permission: 'canManageInvoices' },
        { page: 'expenses', permission: 'canManageExpenses' },
        { page: 'reports', permission: 'canViewReports' },
        { page: 'bankaccounts', permission: 'canManageBankAccounts' },
        { page: 'deliverycompanies', permission: 'canManageDelivery' },
        { page: 'suppliers', permission: 'canManageSuppliers' },
        { page: 'branches', permission: 'canManageBranches' },
        { page: 'settings', permission: 'canManageSettings' },
        { page: 'rentals', permission: 'canManageProducts' }
      ];

      for (const { page, permission } of pageOrder) {
        if (userPermissions[permission]) {
          return page;
        }
      }

      return 'no-access';
    }

    return 'dashboard';
  };

  useEffect(() => {
    if (user && !hasPageAccess(currentPage, user.role, user.permissions)) {
      const allowedPage = getFirstAllowedPage(user.role, user.permissions);
      setCurrentPage(allowedPage);
    }
  }, [currentPage, user]);

  // Check for Super Admin hidden route
  if (window.location.pathname === '/super-admin') {
    return <SuperAdmin />;
  }

  const renderPage = () => {
    console.log('[App] Rendering page:', currentPage, 'User:', !!user);
    switch (currentPage) {
      case 'dashboard':
        return <Dashboard user={user} />;
      case 'dentist-dashboard': // ✅ صفحة طبيب الأسنان
        return <DentistDashboard user={user} />;
      case 'products':
        return <Products />;
      case 'sales':
        return <Sales user={user} />;
      case 'invoices':
        return <Invoices user={user} />;
      case 'customers':
        return <Customers />;
      case 'suppliers':
        return <Suppliers />;
      case 'inventory':
        return <Inventory />;
      case 'expenses':
        return <Expenses user={user} />;
      case 'bankaccounts':
        return <BankAccounts />;
      case 'deliverycompanies':
        return <DeliveryCompanies />;
      case 'reports':
        return <Reports />;
      case 'users':
        return <Users user={user} />;
      case 'branches':
        return <Branches />;
      case 'settings':
        return <Settings user={user} />;
      case 'rentals':
        return <Rentals user={user} />;
      case 'no-access':
        return (
          <div className="no-access-page" style={{ textAlign: 'center', padding: '100px 20px' }}>
            <div style={{ fontSize: '80px', marginBottom: '20px' }}>🔒</div>
            <h2 style={{ color: '#ff6b35', marginBottom: '10px' }}>ليس لديك صلاحيات</h2>
            <p style={{ color: '#666', fontSize: '18px' }}>
              لا تملك أي صلاحيات للوصول إلى صفحات النظام.
              <br />
              يرجى الاتصال بالمدير لمنحك الصلاحيات المطلوبة.
            </p>
          </div>
        );
      default:
        return user?.role === 'admin' ? <Dashboard /> : <Sales user={user} />;
    }
  };

  if (isLoading) {
    return (
      <div className="loading">
        <div className="loading-app-name">نظام هيرتز لعيادات الأسنان</div>
        <div className="loading-spinner"></div>
        <div className="loading-text">جاري التحميل...</div>
        {loadingTimeout && (
          <div style={{ marginTop: '20px' }}>
            <p style={{ color: '#666', fontSize: '14px', marginBottom: '10px' }}>يبدو أن التحميل يستغرق وقتاً طويلاً...</p>
            <button
              onClick={() => {
                localStorage.clear();
                window.location.reload();
              }}
              style={{
                padding: '8px 16px',
                background: '#ff6b35',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer'
              }}
            >
              إعادة ضبط الجلسة (Reset Session)
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!user) {
    console.log('[App] Mode: Login Screen (no user)');
    if (loginType === 'employee') {
      return <WorkerLogin onLogin={handleLogin} onSwitchToAdmin={() => setLoginType('admin')} />;
    }
    return <Login onLogin={handleLogin} onSwitchToEmployee={() => setLoginType('employee')} />;
  }

  // SAE Check: If subscription is not active, show blocked page
  if (!isSubscriptionActive && user?.role !== 'admin_super') {
    console.warn('[App] Mode: Subscription Blocked screen');
    return <SubscriptionBlocked orgData={currentOrgData} onLogout={handleLogout} message={subscriptionMessage} />;
  }

  return (
    <BranchProvider
      key={user ? `${user.uid}-${user.orgId}-${user.branchId}` : 'guest'}
      onBranchSwitch={(newBranchId) => {
        console.log('[App] Branch switch detected:', newBranchId);
        setUser(prev => ({ ...prev, branchId: newBranchId }));
      }}
    >
      <div className="App">
        <div className="app-container">
          <Navbar
            user={user}
            orgData={currentOrgData}
            onLogout={handleLogout}
            onToggleSidebar={toggleSidebar}
            sidebarOpen={sidebarOpen}
          />
          <div className="main-content">
            <Sidebar
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              isOpen={sidebarOpen}
              onClose={() => setSidebarOpen(false)}
              user={user}
            />
            <div className={`content ${sidebarOpen ? 'sidebar-open' : ''}`}>
              {renderPage()}
            </div>
            {sidebarOpen && (
              <div
                className="sidebar-overlay"
                onClick={() => setSidebarOpen(false)}
              ></div>
            )}
          </div>
        </div>
      </div>
    </BranchProvider>
  );
}

export default App;