import React, { useState, useEffect } from 'react';
import firebaseService from '../services/firebaseService';

const SuperAdmin = () => {
    const [organizations, setOrganizations] = useState([]);
    const [orgBranches, setOrgBranches] = useState({});
    
    // Forms
    const [newOrg, setNewOrg] = useState({ id: '', name: '', manager: '', phone: '' });
    const [newBranch, setNewBranch] = useState({ orgId: '', id: '', name: '' });
    const [newUser, setNewUser] = useState({ orgId: '', email: '', password: '', name: '' });
    
    // Modals & States
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState({ text: '', type: '' });
    const [activeTab, setActiveTab] = useState('dashboard');
    const [showModal, setShowModal] = useState(null); // 'org', 'branch', 'user', 'renew'
    
    // Renewal Modal State
    const [renewData, setRenewData] = useState({ 
        type: 'org', // 'org' or 'branch'
        orgId: '', 
        branchId: '', 
        targetName: '',
        fromDate: new Date().toISOString().split('T')[0],
        toDate: new Date(new Date().setDate(new Date().getDate() + 30)).toISOString().split('T')[0]
    });

    // Security state
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [passwordInput, setPasswordInput] = useState('');
    const [showError, setShowError] = useState(false);

    useEffect(() => {
        if (isAuthorized) {
            loadData();
        }
    }, [isAuthorized]);

    const loadData = async () => {
        setLoading(true);
        try {
            const orgs = await firebaseService.getAllOrganizations();
            setOrganizations(orgs);
            
            // Load branches for all orgs in background
            const branchesObj = {};
            for (const org of orgs) {
                const branches = await firebaseService.getOrgBranches(org.id);
                branchesObj[org.id] = branches;
            }
            setOrgBranches(branchesObj);
        } catch (error) {
            showMessage('حدث خطأ أثناء تحميل البيانات', 'error');
        }
        setLoading(false);
    };

    const showMessage = (text, type = 'success') => {
        setMessage({ text, type });
        setTimeout(() => setMessage({ text: '', type: '' }), 5000);
    };

    const handleCreateOrg = async (e) => {
        e.preventDefault();
        setLoading(true);
        const res = await firebaseService.createOrganization(newOrg.id, {
            name: newOrg.name,
            manager: newOrg.manager,
            phone: newOrg.phone
        });

        if (res.success) {
            showMessage('تم إنشاء العيادة بنجاح!');
            setNewOrg({ id: '', name: '', manager: '', phone: '' });
            setShowModal(null);
            loadData();
        } else {
            showMessage('خطأ: ' + res.error, 'error');
        }
        setLoading(false);
    };

    const handleCreateBranch = async (e) => {
        e.preventDefault();
        setLoading(true);
        const res = await firebaseService.createBranch(newBranch.orgId, newBranch.id, {
            name: newBranch.name
        });

        if (res.success) {
            showMessage('تم إنشاء الفرع بنجاح!');
            setNewBranch({ orgId: '', id: '', name: '' });
            setShowModal(null);
            loadData();
        } else {
            showMessage('خطأ: ' + res.error, 'error');
        }
        setLoading(false);
    };

    const handleCreateUser = async (e) => {
        e.preventDefault();
        setLoading(true);
        const res = await firebaseService.registerAdmin(newUser.orgId, newUser.email, newUser.password, {
            displayName: newUser.name,
            role: 'admin',
            isActive: true,
            orgId: newUser.orgId
        });

        if (res.success) {
            showMessage('تم إنشاء حساب المدير بنجاح!');
            setNewUser({ orgId: '', email: '', password: '', name: '' });
            setShowModal(null);
        } else {
            showMessage('خطأ: ' + res.error, 'error');
        }
        setLoading(false);
    };

    const handleToggleStatus = async (orgId, currentStatus) => {
        if(window.confirm(`هل أنت متأكد من رغبتك في ${currentStatus ? 'إيقاف' : 'تفعيل'} هذه العيادة؟`)) {
            setLoading(true);
            const res = await firebaseService.toggleOrganizationStatus(orgId, !currentStatus);
            if (res.success) {
                showMessage('تم تحديث حالة العيادة');
                loadData();
            } else {
                showMessage('خطأ في التحديث', 'error');
            }
            setLoading(false);
        }
    };

    const toggleBranchStatus = async (orgId, branchId, currentStatus) => {
        if(window.confirm(`هل أنت متأكد من رغبتك في ${currentStatus ? 'إيقاف' : 'تفعيل'} هذا الفرع؟`)) {
            setLoading(true);
            const res = await firebaseService.toggleBranchStatus(orgId, branchId, !currentStatus);
            if (res.success) {
                showMessage('تم تحديث حالة الفرع');
                loadData();
            } else {
                showMessage('خطأ في التحديث', 'error');
            }
            setLoading(false);
        }
    };

    const openRenewModal = (type, org, branch = null) => {
        // Calculate default dates
        let currentExpiry;
        if (type === 'org') {
            currentExpiry = org.nextPaymentDate?.toDate ? org.nextPaymentDate.toDate() : new Date(org.nextPaymentDate);
        } else {
            currentExpiry = branch.nextPaymentDate?.toDate ? branch.nextPaymentDate.toDate() : new Date(branch.nextPaymentDate);
        }

        let startDate = new Date();
        if (currentExpiry && currentExpiry > new Date()) {
            startDate = currentExpiry;
        }

        let endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 30);

        setRenewData({
            type,
            orgId: org.id,
            branchId: branch ? branch.id : '',
            targetName: type === 'org' ? org.name : branch.name,
            fromDate: startDate.toISOString().split('T')[0],
            toDate: endDate.toISOString().split('T')[0]
        });
        
        setShowModal('renew');
    };

    const handleRenew = async (e) => {
        e.preventDefault();
        setLoading(true);
        
        // Pass the explicit toDate to firebaseService
        const toDateObj = new Date(renewData.toDate);
        
        let res;
        if (renewData.type === 'org') {
            res = await firebaseService.extendSubscription(renewData.orgId, toDateObj);
        } else {
            res = await firebaseService.extendBranchSubscription(renewData.orgId, renewData.branchId, toDateObj);
        }

        if (res.success) {
            showMessage(`تم التجديد بنجاح حتى تاريخ ${renewData.toDate}`);
            setShowModal(null);
            loadData();
        } else {
            showMessage('خطأ في التجديد', 'error');
        }
        setLoading(false);
    };

    const isExpired = (expiryDate) => {
        if (!expiryDate) return false;
        const date = expiryDate.toDate ? expiryDate.toDate() : new Date(expiryDate);
        return date < new Date();
    };

    const formatFirebaseDate = (timestamp) => {
        if (!timestamp) return 'غير متوفر';
        if (timestamp.toDate) return timestamp.toDate().toLocaleDateString('ar-EG');
        if (typeof timestamp === 'string') return new Date(timestamp).toLocaleDateString('ar-EG');
        return 'تاريخ غير صالح';
    };

    const getDaysRemaining = (expiryDate) => {
        if (!expiryDate) return 0;
        const date = expiryDate.toDate ? expiryDate.toDate() : new Date(expiryDate);
        const today = new Date();
        const diffTime = date - today;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        return diffDays;
    };

    // Calculate Stats
    const totalOrgs = organizations.length;
    const activeOrgs = organizations.filter(o => o.isActive !== false && !isExpired(o.nextPaymentDate)).length;
    const expiredOrgs = organizations.filter(o => isExpired(o.nextPaymentDate)).length;
    
    let totalBranches = 0;
    Object.values(orgBranches).forEach(branches => totalBranches += branches.length);

    // --- Login Screen ---
    if (!isAuthorized) {
        return (
            <div style={styles.loginContainer}>
                <div style={styles.loginBox}>
                    <div style={{ fontSize: '50px', marginBottom: '15px' }}>🔐</div>
                    <h2 style={{ color: 'white', marginBottom: '10px' }}>لوحة تحكم النظام المركزية</h2>
                    <p style={{ color: '#bdc3c7', marginBottom: '30px', fontSize: '14px' }}>خاص بالإدارة العليا (SaaS SuperAdmin)</p>

                    <form onSubmit={(e) => {
                        e.preventDefault();
                        if (passwordInput === 'Hertz@Super#2026') {
                            setIsAuthorized(true);
                            setShowError(false);
                        } else {
                            setShowError(true);
                            setPasswordInput('');
                        }
                    }}>
                        <input
                            type="password"
                            autoFocus
                            placeholder="أدخل رمز الوصول السري"
                            value={passwordInput}
                            onChange={(e) => setPasswordInput(e.target.value)}
                            style={{...styles.loginInput, border: showError ? '2px solid #e74c3c' : '1px solid rgba(255,255,255,0.2)'}}
                        />
                        {showError && <p style={{ color: '#e74c3c', fontSize: '13px', marginBottom: '15px' }}>⚠️ رمز الوصول غير صحيح!</p>}
                        <button type="submit" style={styles.loginButton}>دخول آمن</button>
                    </form>
                </div>
            </div>
        );
    }

    return (
        <div style={styles.dashboardContainer}>
            {/* Header */}
            <header style={styles.header}>
                <div>
                    <h1 style={{ margin: 0, color: '#2c3e50', fontSize: '24px' }}>إدارة النظام المركزي (Hertz SaaS)</h1>
                    <p style={{ margin: '5px 0 0 0', color: '#7f8c8d', fontSize: '14px' }}>إدارة العيادات، الفروع، والتراخيص</p>
                </div>
                <button onClick={() => setIsAuthorized(false)} style={styles.logoutBtn} title="خروج آمن">
                    <i className="fas fa-sign-out-alt"></i> إغلاق الجلسة
                </button>
            </header>

            {/* Notifications */}
            {message.text && (
                <div style={{...styles.alert, background: message.type === 'error' ? '#fdecea' : '#e8f5e9', color: message.type === 'error' ? '#c0392b' : '#27ae60'}}>
                    {message.text}
                </div>
            )}

            {/* Stats Overview */}
            <div style={styles.statsGrid}>
                <div style={{...styles.statCard, borderTop: '4px solid #3498db'}}>
                    <div style={styles.statIcon}><i className="fas fa-hospital"></i></div>
                    <div style={styles.statInfo}>
                        <h3 style={styles.statInfo.h3}>{totalOrgs}</h3>
                        <p style={styles.statInfo.p}>إجمالي العيادات</p>
                    </div>
                </div>
                <div style={{...styles.statCard, borderTop: '4px solid #2ecc71'}}>
                    <div style={styles.statIcon}><i className="fas fa-check-circle"></i></div>
                    <div style={styles.statInfo}>
                        <h3 style={styles.statInfo.h3}>{activeOrgs}</h3>
                        <p style={styles.statInfo.p}>عيادات نشطة</p>
                    </div>
                </div>
                <div style={{...styles.statCard, borderTop: '4px solid #e74c3c'}}>
                    <div style={styles.statIcon}><i className="fas fa-exclamation-triangle"></i></div>
                    <div style={styles.statInfo}>
                        <h3 style={styles.statInfo.h3}>{expiredOrgs}</h3>
                        <p style={styles.statInfo.p}>اشتراكات منتهية</p>
                    </div>
                </div>
                <div style={{...styles.statCard, borderTop: '4px solid #f39c12'}}>
                    <div style={styles.statIcon}><i className="fas fa-code-branch"></i></div>
                    <div style={styles.statInfo}>
                        <h3 style={styles.statInfo.h3}>{totalBranches}</h3>
                        <p style={styles.statInfo.p}>إجمالي الفروع</p>
                    </div>
                </div>
            </div>

            {/* Actions Bar */}
            <div style={styles.actionBar}>
                <div style={styles.tabs}>
                    <button 
                        style={{...styles.tabBtn, ...(activeTab === 'dashboard' ? styles.activeTab : {})}} 
                        onClick={() => setActiveTab('dashboard')}
                    >
                        <i className="fas fa-table"></i> لوحة العيادات
                    </button>
                </div>
                <div style={styles.actionButtons}>
                    <button style={{...styles.btn, background: '#3498db'}} onClick={() => setShowModal('org')}>
                        <i className="fas fa-plus"></i> عيادة جديدة
                    </button>
                    <button style={{...styles.btn, background: '#f39c12'}} onClick={() => setShowModal('branch')}>
                        <i className="fas fa-code-branch"></i> فرع جديد
                    </button>
                    <button style={{...styles.btn, background: '#2ecc71'}} onClick={() => setShowModal('user')}>
                        <i className="fas fa-user-shield"></i> مدير جديد
                    </button>
                </div>
            </div>

            {/* Main Content */}
            {loading && !showModal && <div style={{textAlign: 'center', padding: '40px', color: '#7f8c8d'}}>جاري تحميل البيانات... ⏳</div>}
            
            {!loading && activeTab === 'dashboard' && (
                <div style={styles.tableContainer}>
                    <table style={styles.table}>
                        <thead>
                            <tr style={{background: '#f8fafc', borderBottom: '2px solid #e2e8f0', color: '#64748b', fontSize: '14px', textAlign: 'right'}}>
                                <th style={{padding: '15px 20px'}}>اسم العيادة / الفرع</th>
                                <th style={{padding: '15px 20px'}}>المدير والهاتف</th>
                                <th style={{padding: '15px 20px'}}>تاريخ الانتهاء</th>
                                <th style={{padding: '15px 20px'}}>حالة الاشتراك</th>
                                <th style={{padding: '15px 20px'}}>الإجراءات</th>
                            </tr>
                        </thead>
                        <tbody>
                            {organizations.map(org => {
                                const expired = isExpired(org.nextPaymentDate);
                                const daysRem = getDaysRemaining(org.nextPaymentDate);
                                
                                return (
                                    <React.Fragment key={org.id}>
                                        <tr style={styles.trOrg}>
                                            <td style={{padding: '15px 20px'}}>
                                                <div style={styles.orgName}>
                                                    <i className="fas fa-hospital" style={{color: '#3498db', marginLeft: '8px'}}></i>
                                                    {org.name}
                                                </div>
                                                <div style={styles.subText}>ID: {org.id}</div>
                                            </td>
                                            <td style={{padding: '15px 20px'}}>
                                                <div style={{fontWeight: 'bold', color: '#334155'}}>{org.manager || '-'}</div>
                                                <div style={{...styles.subText, direction: 'ltr', textAlign: 'right'}}>{org.phone || '-'}</div>
                                            </td>
                                            <td style={{padding: '15px 20px'}}>
                                                <div style={{color: expired ? '#dc2626' : '#16a34a', fontWeight: 'bold'}}>
                                                    {formatFirebaseDate(org.nextPaymentDate)}
                                                </div>
                                                <div style={{...styles.subText, color: expired ? '#ef4444' : (daysRem < 10 ? '#f59e0b' : '#64748b')}}>
                                                    {expired ? `منتهي منذ ${Math.abs(daysRem)} يوم` : `متبقي ${daysRem} يوم`}
                                                </div>
                                            </td>
                                            <td style={{padding: '15px 20px'}}>
                                                <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', flexDirection: 'column' }}>
                                                    <div style={{ display: 'flex', gap: '5px' }}>
                                                        {expired ? 
                                                            <span style={styles.badgeError}>اشتراك منتهي</span> : 
                                                            <span style={styles.badgeSuccess}>اشتراك فعال</span>
                                                        }
                                                        {org.isActive === false ? 
                                                            <span style={styles.badgeWarning}>موقوف إدارياً</span> : 
                                                            <span style={styles.badgeSuccess}>حساب نشط</span>
                                                        }
                                                    </div>
                                                    {(expired || org.isActive === false) && (
                                                        <div style={{fontSize: '12px', color: '#dc2626', fontWeight: 'bold', marginTop: '4px'}}>
                                                            للتجديد: 0920216716
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                            <td style={{padding: '15px 20px'}}>
                                                <div style={{ display: 'flex', gap: '8px' }}>
                                                    <button style={styles.actionBtnPrimary} onClick={() => openRenewModal('org', org)}>
                                                        <i className="fas fa-calendar-plus"></i> تجديد
                                                    </button>
                                                    <button 
                                                        style={org.isActive === false ? styles.actionBtnSuccess : styles.actionBtnWarning} 
                                                        onClick={() => handleToggleStatus(org.id, org.isActive !== false)}
                                                    >
                                                        {org.isActive === false ? <i className="fas fa-play"></i> : <i className="fas fa-pause"></i>}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                        
                                        {/* Branches Row */}
                                        {orgBranches[org.id] && orgBranches[org.id].map(branch => {
                                            const bExpired = isExpired(branch.nextPaymentDate);
                                            const bDaysRem = getDaysRemaining(branch.nextPaymentDate);
                                            
                                            return (
                                                <tr key={branch.id} style={styles.trBranch}>
                                                    <td style={{padding: '12px 20px', paddingRight: '50px'}}>
                                                        <div style={{display: 'flex', alignItems: 'center'}}>
                                                            <i className="fas fa-level-down-alt" style={{color: '#94a3b8', marginLeft: '10px', transform: 'scaleX(-1)'}}></i>
                                                            <i className="fas fa-code-branch" style={{color: '#f59e0b', marginLeft: '8px'}}></i>
                                                            <strong style={{color: '#475569'}}>{branch.name}</strong>
                                                        </div>
                                                        <div style={{...styles.subText, marginRight: '35px'}}>ID: {branch.id}</div>
                                                    </td>
                                                    <td style={{padding: '12px 20px'}}>-</td>
                                                    <td style={{padding: '12px 20px'}}>
                                                        <div style={{color: bExpired ? '#dc2626' : '#16a34a', fontWeight: 'bold'}}>
                                                            {formatFirebaseDate(branch.nextPaymentDate)}
                                                        </div>
                                                        <div style={{...styles.subText, color: bExpired ? '#ef4444' : (bDaysRem < 10 ? '#f59e0b' : '#64748b')}}>
                                                            {bExpired ? `منتهي منذ ${Math.abs(bDaysRem)} يوم` : `متبقي ${bDaysRem} يوم`}
                                                        </div>
                                                    </td>
                                                    <td style={{padding: '12px 20px'}}>
                                                        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', flexDirection: 'column' }}>
                                                            <div style={{ display: 'flex', gap: '5px' }}>
                                                                {bExpired ? 
                                                                    <span style={styles.badgeError}>اشتراك منتهي</span> : 
                                                                    <span style={styles.badgeSuccess}>اشتراك فعال</span>
                                                                }
                                                                {branch.isActive === false ? 
                                                                    <span style={styles.badgeWarning}>موقوف إدارياً</span> : 
                                                                    <span style={styles.badgeSuccess}>فرع نشط</span>
                                                                }
                                                            </div>
                                                            {(bExpired || branch.isActive === false) && (
                                                                <div style={{fontSize: '12px', color: '#dc2626', fontWeight: 'bold', marginTop: '4px'}}>
                                                                    للتجديد: 0920216716
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td style={{padding: '12px 20px'}}>
                                                        <div style={{ display: 'flex', gap: '8px' }}>
                                                            <button style={{...styles.actionBtnPrimary, background: '#fffbeb', color: '#d97706', borderColor: '#fde68a'}} onClick={() => openRenewModal('branch', org, branch)}>
                                                                <i className="fas fa-calendar-plus"></i> تجديد
                                                            </button>
                                                            <button 
                                                                style={branch.isActive === false ? styles.actionBtnSuccess : styles.actionBtnWarning} 
                                                                onClick={() => toggleBranchStatus(org.id, branch.id, branch.isActive !== false)}
                                                            >
                                                                {branch.isActive === false ? <i className="fas fa-play"></i> : <i className="fas fa-pause"></i>}
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {/* === MODALS === */}
            {showModal && (
                <div style={styles.modalOverlay}>
                    <div style={styles.modalContent}>
                        <div style={styles.modalHeader}>
                            <h3 style={{margin: 0, color: '#1e293b'}}>
                                {showModal === 'org' && 'إضافة عيادة جديدة'}
                                {showModal === 'branch' && 'إضافة فرع جديد'}
                                {showModal === 'user' && 'إنشاء حساب مدير'}
                                {showModal === 'renew' && 'تجديد الاشتراك'}
                            </h3>
                            <button style={styles.closeBtn} onClick={() => setShowModal(null)}>&times;</button>
                        </div>
                        <div style={styles.modalBody}>
                            
                            {/* Create Org Form */}
                            {showModal === 'org' && (
                                <form onSubmit={handleCreateOrg}>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>معرف العيادة (بالإنجليزية مثل org_hertz)</label>
                                        <input style={styles.input} required value={newOrg.id} onChange={e => setNewOrg({...newOrg, id: e.target.value})} />
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>اسم العيادة</label>
                                        <input style={styles.input} required value={newOrg.name} onChange={e => setNewOrg({...newOrg, name: e.target.value})} />
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>المدير / المالك</label>
                                        <input style={styles.input} value={newOrg.manager} onChange={e => setNewOrg({...newOrg, manager: e.target.value})} />
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>رقم الهاتف</label>
                                        <input style={styles.input} value={newOrg.phone} onChange={e => setNewOrg({...newOrg, phone: e.target.value})} />
                                    </div>
                                    <button type="submit" disabled={loading} style={{...styles.submitBtn, background: '#3b82f6'}}>إنشاء العيادة</button>
                                </form>
                            )}

                            {/* Create Branch Form */}
                            {showModal === 'branch' && (
                                <form onSubmit={handleCreateBranch}>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>العيادة المستهدفة</label>
                                        <select style={styles.input} required value={newBranch.orgId} onChange={e => setNewBranch({...newBranch, orgId: e.target.value})}>
                                            <option value="">اختر العيادة...</option>
                                            {organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                                        </select>
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>معرف الفرع (مثل branch_2)</label>
                                        <input style={styles.input} required value={newBranch.id} onChange={e => setNewBranch({...newBranch, id: e.target.value})} />
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>اسم الفرع</label>
                                        <input style={styles.input} required value={newBranch.name} onChange={e => setNewBranch({...newBranch, name: e.target.value})} />
                                    </div>
                                    <button type="submit" disabled={loading} style={{...styles.submitBtn, background: '#f59e0b'}}>إنشاء الفرع</button>
                                </form>
                            )}

                            {/* Create User Form */}
                            {showModal === 'user' && (
                                <form onSubmit={handleCreateUser}>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>العيادة</label>
                                        <select style={styles.input} required value={newUser.orgId} onChange={e => setNewUser({...newUser, orgId: e.target.value})}>
                                            <option value="">اختر العيادة...</option>
                                            {organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                                        </select>
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>اسم المدير</label>
                                        <input style={styles.input} required value={newUser.name} onChange={e => setNewUser({...newUser, name: e.target.value})} />
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>البريد الإلكتروني</label>
                                        <input style={styles.input} type="email" required value={newUser.email} onChange={e => setNewUser({...newUser, email: e.target.value})} />
                                    </div>
                                    <div style={styles.formGroup}>
                                        <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>كلمة المرور</label>
                                        <input style={styles.input} type="password" required value={newUser.password} onChange={e => setNewUser({...newUser, password: e.target.value})} />
                                    </div>
                                    <button type="submit" disabled={loading} style={{...styles.submitBtn, background: '#10b981'}}>إنشاء حساب مدير</button>
                                </form>
                            )}

                            {/* Renew Subscription Form */}
                            {showModal === 'renew' && (
                                <form onSubmit={handleRenew}>
                                    <div style={{background: '#f8fafc', padding: '15px', borderRadius: '8px', marginBottom: '20px', borderRight: '4px solid #3b82f6', color: '#334155'}}>
                                        <strong>تجديد ترخيص لـ:</strong> {renewData.targetName} ({renewData.type === 'org' ? 'عيادة رئيسية' : 'فرع'})
                                    </div>
                                    <div style={{display: 'flex', gap: '15px'}}>
                                        <div style={{...styles.formGroup, flex: 1}}>
                                            <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>يبدأ من تاريخ</label>
                                            <input 
                                                style={styles.input} 
                                                type="date" 
                                                required 
                                                value={renewData.fromDate} 
                                                onChange={e => {
                                                    const newFrom = e.target.value;
                                                    setRenewData({...renewData, fromDate: newFrom});
                                                    // Auto update to date (+30 days)
                                                    const end = new Date(newFrom);
                                                    end.setDate(end.getDate() + 30);
                                                    setRenewData(prev => ({...prev, toDate: end.toISOString().split('T')[0]}));
                                                }} 
                                            />
                                        </div>
                                        <div style={{...styles.formGroup, flex: 1}}>
                                            <label style={{color: '#475569', fontSize: '14px', fontWeight: 'bold'}}>ينتهي في تاريخ</label>
                                            <input 
                                                style={styles.input} 
                                                type="date" 
                                                required 
                                                value={renewData.toDate} 
                                                onChange={e => setRenewData({...renewData, toDate: e.target.value})} 
                                            />
                                        </div>
                                    </div>
                                    
                                    <div style={{textAlign: 'right', marginTop: '10px', display: 'flex', gap: '10px', justifyContent: 'flex-start'}}>
                                        <button 
                                            type="button" 
                                            style={{background: 'white', color: '#3b82f6', border: '1px solid #bfdbfe', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'}}
                                            onClick={() => {
                                                const end = new Date(renewData.fromDate);
                                                end.setDate(end.getDate() + 30);
                                                setRenewData({...renewData, toDate: end.toISOString().split('T')[0]});
                                            }}
                                        >
                                            + شهر واحد
                                        </button>
                                        <button 
                                            type="button" 
                                            style={{background: 'white', color: '#8b5cf6', border: '1px solid #ddd6fe', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'}}
                                            onClick={() => {
                                                const end = new Date(renewData.fromDate);
                                                end.setDate(end.getDate() + 365);
                                                setRenewData({...renewData, toDate: end.toISOString().split('T')[0]});
                                            }}
                                        >
                                            + سنة كاملة
                                        </button>
                                    </div>

                                    <button type="submit" disabled={loading} style={{...styles.submitBtn, background: '#3b82f6', marginTop: '25px'}}>
                                        تأكيد التجديد <i className="fas fa-check-circle" style={{marginRight: '8px'}}></i>
                                    </button>
                                </form>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

// --- Styles ---
const styles = {
    loginContainer: {
        height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', direction: 'rtl', fontFamily: 'Cairo, Arial, sans-serif'
    },
    loginBox: {
        width: '100%', maxWidth: '400px', padding: '40px',
        background: 'rgba(255, 255, 255, 0.05)', backdropFilter: 'blur(10px)',
        borderRadius: '20px', boxShadow: '0 15px 35px rgba(0,0,0,0.5)',
        border: '1px solid rgba(255,255,255,0.1)', textAlign: 'center'
    },
    loginInput: {
        width: '100%', padding: '15px', borderRadius: '12px', background: 'rgba(255,255,255,0.1)',
        color: 'white', marginBottom: '20px', textAlign: 'center', fontSize: '16px', outline: 'none'
    },
    loginButton: {
        width: '100%', padding: '15px', borderRadius: '12px', background: '#3b82f6', color: 'white',
        border: 'none', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold', transition: '0.3s'
    },
    dashboardContainer: {
        minHeight: '100vh', background: '#f8fafc', padding: '20px 40px', direction: 'rtl', fontFamily: 'Cairo, Arial, sans-serif'
    },
    header: {
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px',
        background: 'white', padding: '20px', borderRadius: '15px', boxShadow: '0 2px 10px rgba(0,0,0,0.02)'
    },
    logoutBtn: {
        background: '#fee2e2', color: '#ef4444', border: 'none', padding: '10px 20px', borderRadius: '10px',
        cursor: 'pointer', fontWeight: 'bold', display: 'flex', gap: '8px', alignItems: 'center', transition: '0.2s'
    },
    statsGrid: {
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '20px', marginBottom: '30px'
    },
    statCard: {
        background: 'white', borderRadius: '15px', padding: '20px', display: 'flex', alignItems: 'center', gap: '20px',
        boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)'
    },
    statIcon: {
        width: '60px', height: '60px', borderRadius: '15px', background: '#f1f5f9', display: 'flex',
        alignItems: 'center', justifyContent: 'center', fontSize: '24px', color: '#64748b'
    },
    statInfo: {
        h3: { margin: 0, fontSize: '28px', color: '#1e293b' },
        p: { margin: '5px 0 0 0', color: '#64748b', fontSize: '14px', fontWeight: 'bold' }
    },
    actionBar: {
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '20px'
    },
    tabs: {
        display: 'flex', gap: '10px'
    },
    tabBtn: {
        background: 'transparent', border: 'none', padding: '10px 20px', fontSize: '16px', fontWeight: 'bold',
        color: '#64748b', cursor: 'pointer', borderBottom: '3px solid transparent', transition: '0.2s'
    },
    activeTab: {
        color: '#3b82f6', borderBottom: '3px solid #3b82f6'
    },
    actionButtons: {
        display: 'flex', gap: '10px'
    },
    btn: {
        color: 'white', border: 'none', padding: '10px 20px', borderRadius: '8px', cursor: 'pointer',
        fontSize: '14px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 2px 5px rgba(0,0,0,0.1)'
    },
    tableContainer: {
        background: 'white', borderRadius: '15px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)', overflow: 'hidden'
    },
    table: {
        width: '100%', borderCollapse: 'collapse', textAlign: 'right'
    },
    trOrg: {
        borderBottom: '1px solid #f1f5f9', background: 'white'
    },
    trBranch: {
        borderBottom: '1px solid #f1f5f9', background: '#f8fafc'
    },
    orgName: {
        fontWeight: 'bold', color: '#1e293b', fontSize: '16px'
    },
    subText: {
        fontSize: '13px', color: '#64748b', marginTop: '4px'
    },
    badgeSuccess: {
        background: '#dcfce7', color: '#166534', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold'
    },
    badgeWarning: {
        background: '#fef3c7', color: '#92400e', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold'
    },
    badgeError: {
        background: '#fee2e2', color: '#991b1b', padding: '4px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: 'bold'
    },
    actionBtnPrimary: {
        background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'
    },
    actionBtnSuccess: {
        background: '#dcfce7', color: '#166534', border: '1px solid #bbf7d0', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'
    },
    actionBtnWarning: {
        background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold'
    },
    alert: {
        padding: '15px 20px', borderRadius: '10px', marginBottom: '20px', fontWeight: 'bold'
    },
    // Modals
    modalOverlay: {
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15, 23, 42, 0.7)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, backdropFilter: 'blur(4px)'
    },
    modalContent: {
        background: 'white', borderRadius: '15px', width: '100%', maxWidth: '500px',
        boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', overflow: 'hidden'
    },
    modalHeader: {
        padding: '20px', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: '#f8fafc'
    },
    closeBtn: {
        background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#94a3b8'
    },
    modalBody: {
        padding: '20px'
    },
    formGroup: {
        marginBottom: '15px'
    },
    input: {
        width: '100%', padding: '12px', border: '1px solid #cbd5e1', borderRadius: '8px', marginTop: '5px',
        fontSize: '14px', boxSizing: 'border-box', fontFamily: 'inherit'
    },
    submitBtn: {
        width: '100%', color: 'white', border: 'none', padding: '15px', borderRadius: '8px', cursor: 'pointer',
        fontSize: '16px', fontWeight: 'bold', marginTop: '10px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)'
    }
};

export default SuperAdmin;
