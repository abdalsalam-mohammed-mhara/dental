// components/Navbar.js
import React, { useState, useEffect, useRef } from 'react';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';
import '../styles/navbar.css';

// Helper to handle dates from Firestore (live or cached)
const parseDate = (dateVal) => {
  if (!dateVal) return null;
  if (dateVal.toDate) return dateVal.toDate();
  if (dateVal.seconds) return new Date(dateVal.seconds * 1000); // Handle cached Firestore timestamps
  const parsed = new Date(dateVal);
  return isNaN(parsed.getTime()) ? null : parsed;
};

const Navbar = ({ user, orgData, onLogout, onToggleSidebar, sidebarOpen }) => {
  const { branches, activeBranch, switchBranch, loading: branchLoading } = useBranch();
  const { showConfirm } = useModal();
  const [storeSettings, setStoreSettings] = useState({
    storeName: 'نظام هيرتز لعيادات الأسنان',
    storeLogo: ''
  });
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showBranchMenu, setShowBranchMenu] = useState(false);
  const userMenuRef = useRef(null);
  const branchMenuRef = useRef(null);
  const subscriptionRef = useRef(null);
  const [showSubscriptionInfo, setShowSubscriptionInfo] = useState(false);
  const [subscriptionDaysRemaining, setSubscriptionDaysRemaining] = useState(null);
  const [isUrgent, setIsUrgent] = useState(false);
  const [isWarning, setIsWarning] = useState(false);
  const [localOrgData, setLocalOrgData] = useState(orgData);

  useEffect(() => {
    if (orgData) {
      setLocalOrgData(orgData);
    } else {
      const saved = localStorage.getItem('orgData');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          // Permissive guard: If App.js passed null orgData, try to use cache if orgId matches
          // but if we have ANY data that looks like valid orgData, use it to avoid stuck "Loading"
          if (parsed && (parsed.id === user?.orgId || !user?.orgId)) {
            setLocalOrgData(parsed);
          }
        } catch (e) {
          console.error('[Navbar] Error parsing orgData from cache:', e);
        }
      }
    }
  }, [orgData, user?.orgId]);

  useEffect(() => {
    loadStoreSettings();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setShowUserMenu(false);
      }
      if (branchMenuRef.current && !branchMenuRef.current.contains(event.target)) {
        setShowBranchMenu(false);
      }
      if (subscriptionRef.current && !subscriptionRef.current.contains(event.target)) {
        setShowSubscriptionInfo(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const expiry = parseDate(localOrgData?.nextPaymentDate);
    if (expiry) {
      const now = new Date();
      const diffTime = expiry - now;
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      setSubscriptionDaysRemaining(diffDays);
      setIsUrgent(diffDays <= 5);
      setIsWarning(diffDays > 5 && diffDays <= 10);
    } else {
      setSubscriptionDaysRemaining(null);
    }
  }, [localOrgData]);

  const loadStoreSettings = () => {
    try {
      // Priority 1: appSettings from Firebase (loaded on login)
      const appSettings = localStorage.getItem('appSettings');
      if (appSettings) {
        const parsed = JSON.parse(appSettings);
        if (parsed.clinicName) {
          setStoreSettings({
            storeName: parsed.clinicName,
            storeLogo: parsed.clinicLogo || ''
          });
          return;
        }
      }

      // Priority 2: clinicSettings (saved by Settings component)
      const clinicSettings = localStorage.getItem('clinicSettings');
      if (clinicSettings) {
        const parsed = JSON.parse(clinicSettings);
        if (parsed.clinicName) {
          setStoreSettings({
            storeName: parsed.clinicName,
            storeLogo: parsed.clinicLogo || ''
          });
          return;
        }
      }

      // Priority 3: storeSettings legacy key
      const savedSettings = localStorage.getItem('storeSettings');
      if (savedSettings) {
        setStoreSettings(JSON.parse(savedSettings));
      }
    } catch (error) {
      console.error('Error loading store settings:', error);
    }
  };

  const handleLogout = async () => {
    const confirmed = await showConfirm('هل تريد تسجيل الخروج؟');
    if (confirmed) {
      onLogout();
    }
  };

  return (
    <>
      <nav className="navbar-pro">
        <div className="navbar-container">
          {/* Left Section - Menu Toggle & Brand */}
          <div className="navbar-left">
            <button
              className="menu-toggle-btn"
              onClick={onToggleSidebar}
              aria-label="تبديل القائمة"
            >
              <i className={`fas ${sidebarOpen ? 'fa-times' : 'fa-bars'}`}></i>
            </button>

            <div className="brand-section">
              <div className="brand-text">
                <h1 className="brand-name">{storeSettings.storeName}</h1>
                <p className="brand-tagline">نظام إدارة متكامل</p>
              </div>
            </div>
          </div>

          {/* Right Section - Actions */}
          <div className="navbar-right">
            {/* Subscription Alert Bell */}
            {console.log('[Navbar] Render Debug:', { role: user?.role, orgData: !!localOrgData, days: subscriptionDaysRemaining })}
            {user && (
              <div className="subscription-alert-container" ref={subscriptionRef} style={{ display: 'block', visibility: 'visible', opacity: 1 }}>
                <button
                  className={`sub-bell-btn ${isUrgent ? 'pulse-red' : (isWarning ? 'warning-pulse' : '')}`}
                  onClick={() => setShowSubscriptionInfo(!showSubscriptionInfo)}
                  title="حالة الاشتراك"
                >
                  <i className="fas fa-bell"></i>
                  {isUrgent && <span className="urgent-dot"></span>}
                  {isWarning && <span className="warning-dot"></span>}
                </button>

                {showSubscriptionInfo && (
                  <div className="subscription-dropdown">
                    <div className="dropdown-header">
                      <i className="fas fa-calendar-check"></i>
                      <span>حالة الاشتراك</span>
                    </div>
                    <div className="subscription-info-body">
                      {subscriptionDaysRemaining !== null ? (
                        <>
                          <p className="days-left">
                            متبقي <strong>{subscriptionDaysRemaining}</strong> أيام
                          </p>
                          <p className="expiry-date">
                            ينتهي في: {parseDate(localOrgData?.nextPaymentDate) ? parseDate(localOrgData.nextPaymentDate).toLocaleDateString('ar-LY') : 'غير محدد'}
                          </p>
                        </>
                      ) : (
                        <p className="days-left">
                          {localOrgData ? 'بيانات الاشتراك غير مسجلة' : 'جاري تحميل بيانات الاشتراك...'}
                        </p>
                      )}

                      {isUrgent && (
                        <div className="urgent-warning">
                          <i className="fas fa-exclamation-triangle"></i>
                          <span>يشارف اشتراكك على الانتهاء!</span>
                        </div>
                      )}

                      <div className="support-contact">
                        <p>للتجديد أو الدعم الفني:</p>
                        <a href="tel:0920216716" className="support-phone">
                          <i className="fas fa-phone-alt"></i>
                          0920216716
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* Branch Selector - Admin/Owner only */}
            {!branchLoading && branches.length > 0 && (user.role === 'admin' || user.role === 'owner') && (
              <div className="branch-selector-pro" ref={branchMenuRef}>
                <button
                  className="branch-btn"
                  onClick={() => setShowBranchMenu(!showBranchMenu)}
                >
                  <i className="fas fa-store-alt"></i>
                  <span className="branch-name">{activeBranch?.name || 'اختر فرع'}</span>
                  <i className={`fas fa-chevron-down arrow ${showBranchMenu ? 'rotate' : ''}`}></i>
                </button>

                {showBranchMenu && (
                  <div className="branch-dropdown">
                    <div className="dropdown-header">
                      <i className="fas fa-building"></i>
                      <span>الفروع المتاحة</span>
                    </div>
                    {branches.map(branch => (
                      <button
                        key={branch.id}
                        className={`branch-item ${activeBranch?.id === branch.id ? 'active' : ''}`}
                        onClick={() => {
                          switchBranch(branch.id);
                          setShowBranchMenu(false);
                        }}
                      >
                        <div className="branch-info">
                          <i className="fas fa-map-marker-alt"></i>
                          <div>
                            <span className="item-name">{branch.name}</span>
                            {branch.location && (
                              <span className="item-location">{branch.location}</span>
                            )}
                          </div>
                        </div>
                        {activeBranch?.id === branch.id && (
                          <i className="fas fa-check-circle"></i>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* User Menu */}
            <div className="user-menu-pro" ref={userMenuRef}>
              <button
                className="user-btn"
                onClick={() => setShowUserMenu(!showUserMenu)}
              >
                <div className="user-avatar">
                  <i className="fas fa-user"></i>
                </div>
                <div className="user-details">
                  <span className="user-name-text">{user.username || user.email}</span>
                  <span className="user-role-text">
                    {user.role === 'owner' || user.role === 'admin' ? 'مالك النظام' : 'موظف'}
                  </span>
                </div>
                <i className={`fas fa-chevron-down arrow ${showUserMenu ? 'rotate' : ''}`}></i>
              </button>

              {showUserMenu && (
                <div className="user-dropdown">
                  <div className="dropdown-user-info">
                    <div className="dropdown-avatar">
                      <i className="fas fa-user-circle"></i>
                    </div>
                    <div>
                      <p className="dropdown-username">{user.username || user.email}</p>
                      <span className={`role-badge ${user.role === 'owner' || user.role === 'admin' ? 'owner' : 'employee'}`}>
                        <i className={`fas ${user.role === 'owner' || user.role === 'admin' ? 'fa-crown' : 'fa-user-tie'}`}></i>
                        {user.role === 'owner' || user.role === 'admin' ? 'مالك' : 'موظف'}
                      </span>
                    </div>
                  </div>

                  <div className="dropdown-divider"></div>

                  <button className="dropdown-item" onClick={handleLogout}>
                    <i className="fas fa-sign-out-alt"></i>
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>
    </>
  );
};

export default Navbar;
