import React, { useState, useEffect } from 'react';
import firebaseService from '../services/firebaseService';

const SuperAdmin = () => {
    const [organizations, setOrganizations] = useState([]);
    const [newOrg, setNewOrg] = useState({ id: '', name: '', manager: '', phone: '' });
    const [newBranch, setNewBranch] = useState({ orgId: '', id: '', name: '' });
    const [newUser, setNewUser] = useState({ orgId: '', email: '', password: '', name: '' });
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');

    // Security state
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [passwordInput, setPasswordInput] = useState('');
    const [showError, setShowError] = useState(false);

    // Expandable branch state
    const [expandedOrgId, setExpandedOrgId] = useState(null);
    const [orgBranches, setOrgBranches] = useState([]);

    useEffect(() => {
        loadData();
    }, []);

    const loadData = async () => {
        setLoading(true);
        const orgs = await firebaseService.getAllOrganizations();
        setOrganizations(orgs);
        setLoading(false);
    };

    const handleCreateOrg = async (e) => {
        e.preventDefault();
        if (!newOrg.id || !newOrg.name) {
            setMessage('يرجى إدخال معرف واسم العيادة');
            return;
        }

        setLoading(true);
        const res = await firebaseService.createOrganization(newOrg.id, {
            name: newOrg.name,
            manager: newOrg.manager,
            phone: newOrg.phone
        });

        if (res.success) {
            setMessage('تم إنشاء العيادة بنجاح!');
            setNewOrg({ id: '', name: '', manager: '', phone: '' });
            loadData();
        } else {
            setMessage('خطأ: ' + res.error);
        }
        setLoading(false);
    };

    const handleCreateUser = async (e) => {
        e.preventDefault();
        if (!newUser.orgId || !newUser.email || !newUser.password) {
            setMessage('يرجى ملء جميع بيانات المستخدم');
            return;
        }

        setLoading(true);
        const res = await firebaseService.registerAdmin(newUser.orgId, newUser.email, newUser.password, {
            displayName: newUser.name,
            role: 'admin',
            isActive: true,
            orgId: newUser.orgId
        });

        if (res.success) {
            setMessage('تم إنشاء حساب المدير بنجاح!');
            setNewUser({ orgId: '', email: '', password: '', name: '' });
        } else {
            setMessage('خطأ في إنشاء الحساب: ' + res.error);
        }
        setLoading(false);
    };

    const handleCreateBranch = async (e) => {
        e.preventDefault();
        if (!newBranch.orgId || !newBranch.id || !newBranch.name) {
            setMessage('يرجى ملء جميع بيانات الفرع');
            return;
        }

        setLoading(true);
        const res = await firebaseService.createBranch(newBranch.orgId, newBranch.id, {
            name: newBranch.name
        });

        if (res.success) {
            setMessage('تم إنشاء الفرع بنجاح!');
            setNewBranch({ orgId: '', id: '', name: '' });
            if (expandedOrgId === newBranch.orgId) {
                const branches = await firebaseService.getOrgBranches(newBranch.orgId);
                setOrgBranches(branches);
            }
        } else {
            setMessage('خطأ: ' + res.error);
        }
        setLoading(false);
    };

    const handleToggleStatus = async (orgId, currentStatus) => {
        setLoading(true);
        const res = await firebaseService.toggleOrganizationStatus(orgId, !currentStatus);
        if (res.success) {
            setMessage('تم تحديث حالة العيادة');
            loadData();
        }
        setLoading(false);
    };

    const handleExtend = async (orgId) => {
        setLoading(true);
        const res = await firebaseService.extendSubscription(orgId, 30);
        if (res.success) {
            setMessage('تم تجديد الاشتراك لـ 30 يوم إضافية');
            loadData();
        }
        setLoading(false);
    };

    const toggleBranchStatus = async (orgId, branchId, currentStatus) => {
        setLoading(true);
        const res = await firebaseService.toggleBranchStatus(orgId, branchId, !currentStatus);
        if (res.success) {
            setMessage('تم تحديث حالة الفرع');
            const branches = await firebaseService.getOrgBranches(orgId);
            setOrgBranches(branches);
        }
        setLoading(false);
    };

    const handleExtendBranch = async (orgId, branchId) => {
        setLoading(true);
        const res = await firebaseService.extendBranchSubscription(orgId, branchId, 30);
        if (res.success) {
            setMessage('تم تجديد اشتراك الفرع لـ 30 يوم إضافية');
            const branches = await firebaseService.getOrgBranches(orgId);
            setOrgBranches(branches);
        }
        setLoading(false);
    };

    const toggleBranches = async (orgId) => {
        if (expandedOrgId === orgId) {
            setExpandedOrgId(null);
            setOrgBranches([]);
        } else {
            setLoading(true);
            setExpandedOrgId(orgId);
            const branches = await firebaseService.getOrgBranches(orgId);
            setOrgBranches(branches);
            setLoading(false);
        }
    };

    const formatFirebaseDate = (timestamp) => {
        if (!timestamp) return 'غير متوفر';
        if (timestamp.toDate) {
            return timestamp.toDate().toLocaleDateString('ar-EG');
        }
        if (typeof timestamp === 'string') {
            return new Date(timestamp).toLocaleDateString('ar-EG');
        }
        return 'تاريخ غير صالح';
    };

    const isExpired = (expiryDate) => {
        if (!expiryDate) return false;
        const date = expiryDate.toDate ? expiryDate.toDate() : new Date(expiryDate);
        return date < new Date();
    };

    const handleLogin = (e) => {
        e.preventDefault();
        if (passwordInput === 'Hertz@Super#2026') {
            setIsAuthorized(true);
            setShowError(false);
        } else {
            setShowError(true);
            setPasswordInput('');
        }
    };

    if (!isAuthorized) {
        return (
            <div style={{
                height: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #2c3e50 0%, #000000 100%)',
                direction: 'rtl',
                fontFamily: 'Arial, sans-serif'
            }}>
                <div style={{
                    width: '100%',
                    maxWidth: '400px',
                    padding: '40px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    backdropFilter: 'blur(10px)',
                    borderRadius: '20px',
                    boxShadow: '0 15px 35px rgba(0,0,0,0.5)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    textAlign: 'center'
                }}>
                    <div style={{ fontSize: '50px', marginBottom: '20px' }}>🔐</div>
                    <h2 style={{ color: 'white', marginBottom: '10px', fontSize: '24px' }}>منطقة محمية</h2>
                    <p style={{ color: '#bdc3c7', marginBottom: '30px', fontSize: '14px' }}>يرجى إدخال رمز الوصول للمتابعة إلى إدارة السيرفر</p>

                    <form onSubmit={handleLogin}>
                        <input
                            type="password"
                            autoFocus
                            placeholder="رمز الوصول السري"
                            value={passwordInput}
                            onChange={(e) => setPasswordInput(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '15px',
                                borderRadius: '12px',
                                background: 'rgba(255,255,255,0.1)',
                                border: showError ? '2px solid #e74c3c' : '1px solid rgba(255,255,255,0.2)',
                                color: 'white',
                                marginBottom: '20px',
                                textAlign: 'center',
                                fontSize: '18px',
                                outline: 'none'
                            }}
                        />
                        {showError && (
                            <p style={{ color: '#e74c3c', fontSize: '13px', marginBottom: '15px' }}>⚠️ رمز الوصول غير صحيح!</p>
                        )}
                        <button
                            type="submit"
                            style={{
                                width: '100%',
                                padding: '12px',
                                borderRadius: '12px',
                                background: '#3498db',
                                color: 'white',
                                border: 'none',
                                cursor: 'pointer',
                                fontSize: '16px',
                                fontWeight: 'bold',
                                transition: '0.3s'
                            }}
                            onMouseOver={(e) => e.currentTarget.style.background = '#2980b9'}
                            onMouseOut={(e) => e.currentTarget.style.background = '#3498db'}
                        >
                            دخول المدير العام
                        </button>
                    </form>
                    <div style={{ marginTop: '30px', color: '#7f8c8d', fontSize: '11px' }}>
                        نظام هيرتز لعيادات الأسنان - Hertz SA &copy; 2026
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="super-admin-container" style={{ padding: '20px', direction: 'rtl', backgroundColor: '#f4f7f6', minHeight: '100vh', fontFamily: 'Arial, sans-serif' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '30px' }}>
                <div>
                    <h2 style={{ color: '#2c3e50', margin: 0 }}>لوحة تحكم المدير العام (Super Admin)</h2>
                    <div style={{ fontSize: '12px', color: '#7f8c8d', marginTop: '5px' }}>إدارة السيرفر وتراخيص الفروع</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <div style={{ background: '#3498db', color: 'white', padding: '8px 15px', borderRadius: '20px', fontSize: '14px' }}>
                        عدد العيادات: {organizations.length}
                    </div>
                    <button
                        onClick={() => setIsAuthorized(false)}
                        style={{ background: '#e74c3c', color: 'white', border: 'none', width: '40px', height: '40px', borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        title="قفل الواجهة"
                    >
                        <i className="fas fa-lock"></i>
                    </button>
                </div>
            </div>

            {message && (
                <div style={{ padding: '15px', background: '#e8f5e9', color: '#2e7d32', borderRadius: '8px', marginBottom: '20px', borderLeft: '5px solid #2e7d32', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{message}</span>
                    <button onClick={() => setMessage('')} style={{ background: 'none', border: 'none', color: '#2e7d32', cursor: 'pointer', fontSize: '18px' }}>&times;</button>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px', marginBottom: '30px' }}>
                {/* Create Org */}
                <div style={{ borderRadius: '12px', background: 'white', padding: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                    <h3 style={{ color: '#2c3e50', borderBottom: '2px solid #3498db', paddingBottom: '10px', fontSize: '18px' }}>
                        <i className="fas fa-clinic-medical" style={{ marginLeft: '10px', color: '#3498db' }}></i>
                        إضافة عيادة جديدة
                    </h3>
                    <form onSubmit={handleCreateOrg}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '15px' }}>
                            <input
                                placeholder="معرف العيادة (بالانجليزي مثلا org_hertz)"
                                value={newOrg.id}
                                onChange={e => setNewOrg({ ...newOrg, id: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <input
                                placeholder="اسم العيادة"
                                value={newOrg.name}
                                onChange={e => setNewOrg({ ...newOrg, name: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <input
                                placeholder="اسم المالك / المدير"
                                value={newOrg.manager}
                                onChange={e => setNewOrg({ ...newOrg, manager: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                            />
                            <input
                                placeholder="رقم الهاتف للتواصل"
                                value={newOrg.phone}
                                onChange={e => setNewOrg({ ...newOrg, phone: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                            />
                            <button type="submit" disabled={loading} style={{ background: '#3498db', color: 'white', border: 'none', padding: '12px', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', transition: '0.3s', fontWeight: 'bold' }}>إنشاء العيادة</button>
                        </div>
                    </form>
                </div>

                {/* Create Branch */}
                <div style={{ borderRadius: '12px', background: 'white', padding: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                    <h3 style={{ color: '#2c3e50', borderBottom: '2px solid #e67e22', paddingBottom: '10px', fontSize: '18px' }}>
                        <i className="fas fa-code-branch" style={{ marginLeft: '10px', color: '#e67e22' }}></i>
                        إضافة فرع جديد للعيادة
                    </h3>
                    <form onSubmit={handleCreateBranch}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '15px' }}>
                            <select
                                value={newBranch.orgId}
                                onChange={e => setNewBranch({ ...newBranch, orgId: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            >
                                <option value="">اختر العيادة المستهدفة</option>
                                {organizations.map(org => (
                                    <option key={org.id} value={org.id}>{org.name || org.id}</option>
                                ))}
                            </select>
                            <input
                                placeholder="معرف الفرع (مثلا branch_2)"
                                value={newBranch.id}
                                onChange={e => setNewBranch({ ...newBranch, id: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <input
                                placeholder="اسم الفرع"
                                value={newBranch.name}
                                onChange={e => setNewBranch({ ...newBranch, name: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <button type="submit" disabled={loading} style={{ background: '#e67e22', color: 'white', border: 'none', padding: '12px', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold' }}>إضافة الفرع</button>
                        </div>
                    </form>
                </div>

                {/* Create Initial User */}
                <div style={{ borderRadius: '12px', background: 'white', padding: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                    <h3 style={{ color: '#2c3e50', borderBottom: '2px solid #27ae60', paddingBottom: '10px', fontSize: '18px' }}>
                        <i className="fas fa-user-shield" style={{ marginLeft: '10px', color: '#27ae60' }}></i>
                        حساب "مدير عيادة"
                    </h3>
                    <form onSubmit={handleCreateUser}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '15px' }}>
                            <select
                                value={newUser.orgId}
                                onChange={e => setNewUser({ ...newUser, orgId: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            >
                                <option value="">اختر العيادة</option>
                                {organizations.map(org => (
                                    <option key={org.id} value={org.id}>{org.name || org.id}</option>
                                ))}
                            </select>
                            <input
                                placeholder="الاسم الكامل للمدير"
                                value={newUser.name}
                                onChange={e => setNewUser({ ...newUser, name: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <input
                                placeholder="البريد الإلكتروني"
                                type="email"
                                value={newUser.email}
                                onChange={e => setNewUser({ ...newUser, email: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <input
                                placeholder="كلمة المرور"
                                type="password"
                                value={newUser.password}
                                onChange={e => setNewUser({ ...newUser, password: e.target.value })}
                                style={{ padding: '10px', borderRadius: '6px', border: '1px solid #ddd' }}
                                required
                            />
                            <button type="submit" disabled={loading} style={{ background: '#27ae60', color: 'white', border: 'none', padding: '12px', borderRadius: '6px', cursor: 'pointer', fontSize: '16px', fontWeight: 'bold' }}>إنشاء حساب مدير</button>
                        </div>
                    </form>
                </div>
            </div>

            <div style={{ background: 'white', borderRadius: '12px', padding: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                <h3 style={{ color: '#2c3e50', marginBottom: '20px', fontSize: '20px' }}>
                    <i className="fas fa-list-ul" style={{ marginLeft: '10px' }}></i>
                    قائمة العيادات والاشتراكات
                </h3>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                        <thead>
                            <tr style={{ background: '#f8f9fa' }}>
                                <th style={{ padding: '15px', borderBottom: '2px solid #dee2e6' }}>العيادة والمالك</th>
                                <th style={{ padding: '15px', borderBottom: '2px solid #dee2e6' }}>رقم الهاتف</th>
                                <th style={{ padding: '15px', borderBottom: '2px solid #dee2e6' }}>تاريخ الانتهاء</th>
                                <th style={{ padding: '15px', borderBottom: '2px solid #dee2e6' }}>الحالة</th>
                                <th style={{ padding: '15px', borderBottom: '2px solid #dee2e6' }}>الإجراءات</th>
                            </tr>
                        </thead>
                        <tbody>
                            {organizations.map(org => {
                                const expired = isExpired(org.nextPaymentDate);
                                const isExpanded = expandedOrgId === org.id;
                                return (
                                    <React.Fragment key={org.id}>
                                        <tr style={{ borderBottom: '1px solid #eee', cursor: 'pointer', background: isExpanded ? '#f0f7ff' : 'transparent' }} onClick={() => toggleBranches(org.id)}>
                                            <td style={{ padding: '15px' }}>
                                                <div style={{ fontWeight: 'bold', display: 'flex', alignItems: 'center' }}>
                                                    <i className={`fas fa-chevron-${isExpanded ? 'down' : 'left'}`} style={{ marginLeft: '10px', fontSize: '12px', color: '#95a5a6' }}></i>
                                                    {org.name || org.id}
                                                </div>
                                                <div style={{ fontSize: '12px', color: '#7f8c8d' }}>المالك: {org.manager || '-'}</div>
                                            </td>
                                            <td style={{ padding: '15px' }}>{org.phone || '-'}</td>
                                            <td style={{ padding: '15px' }}>
                                                <span style={{ color: expired ? '#e74c3c' : '#27ae60', fontWeight: 'bold' }}>
                                                    {formatFirebaseDate(org.nextPaymentDate)}
                                                </span>
                                            </td>
                                            <td style={{ padding: '15px' }}>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                                    {expired ?
                                                        <span style={{ color: '#e74c3c', fontSize: '11px', fontWeight: 'bold' }}>⚠️ منتهي</span> :
                                                        <span style={{ color: '#27ae60', fontSize: '11px', fontWeight: 'bold' }}>✅ نشط</span>
                                                    }
                                                    <span style={{
                                                        padding: '2px 8px', borderRadius: '12px', fontSize: '11px', textAlign: 'center',
                                                        background: org.isActive !== false ? '#e8f5e9' : '#f5f5f5',
                                                        color: org.isActive !== false ? '#2e7d32' : '#9e9e9e'
                                                    }}>
                                                        {org.isActive !== false ? 'مفعل يدوياً' : 'موقف يدوياً'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td style={{ padding: '15px' }}>
                                                <div style={{ display: 'flex', gap: '10px' }}>
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleExtend(org.id); }}
                                                        style={{ background: '#3498db', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                                                    >
                                                        تجديد شهر
                                                    </button>
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); handleToggleStatus(org.id, org.isActive !== false); }}
                                                        style={{
                                                            background: org.isActive !== false ? '#f39c12' : '#2ecc71',
                                                            color: 'white', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px'
                                                        }}
                                                    >
                                                        {org.isActive !== false ? 'إيقاف' : 'تفعيل'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                        {isExpanded && (
                                            <tr>
                                                <td colSpan="5" style={{ padding: '0', background: '#f8fbff' }}>
                                                    <div style={{ padding: '20px', borderRight: '4px solid #3498db' }}>
                                                        <h4 style={{ fontSize: '14px', color: '#2c3e50', marginBottom: '15px' }}>فروع عيادة {org.name}:</h4>
                                                        {orgBranches.length > 0 ? (
                                                            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
                                                                {orgBranches.map(branch => {
                                                                    const branchExp = isExpired(branch.nextPaymentDate);
                                                                    return (
                                                                        <div key={branch.id} style={{
                                                                            background: 'white', padding: '15px', borderRadius: '8px', border: '1px solid #ebf2f7',
                                                                            display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                                                                        }}>
                                                                            <div>
                                                                                <div style={{ fontWeight: 'bold', color: '#34495e' }}>{branch.name} <span style={{ fontSize: '11px', color: '#95a5a6', fontWeight: 'normal' }}>({branch.id})</span></div>
                                                                                <div style={{ fontSize: '11px', color: '#95a5a6', marginTop: '5px' }}>
                                                                                    <i className="far fa-calendar-alt" style={{ marginLeft: '5px' }}></i>
                                                                                    الاشتراك حتى: <span style={{ color: branchExp ? '#e74c3c' : '#27ae60', fontWeight: 'bold' }}>{formatFirebaseDate(branch.nextPaymentDate)}</span>
                                                                                </div>
                                                                            </div>
                                                                            <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                                                                                <div style={{ textAlign: 'center', minWidth: '80px' }}>
                                                                                    {branchExp ?
                                                                                        <span style={{ color: '#e74c3c', fontSize: '11px', fontWeight: 'bold', display: 'block' }}>⚠️ منتهي</span> :
                                                                                        <span style={{ color: '#27ae60', fontSize: '11px', fontWeight: 'bold', display: 'block' }}>✅ نشط</span>
                                                                                    }
                                                                                    <span style={{
                                                                                        padding: '2px 8px', borderRadius: '12px', fontSize: '10px',
                                                                                        background: branch.isActive !== false ? '#e8f5e9' : '#f5f5f5',
                                                                                        color: branch.isActive !== false ? '#2e7d32' : '#9e9e9e'
                                                                                    }}>
                                                                                        {branch.isActive !== false ? 'مفعل' : 'موقف'}
                                                                                    </span>
                                                                                </div>
                                                                                <div style={{ display: 'flex', gap: '8px' }}>
                                                                                    <button
                                                                                        onClick={() => handleExtendBranch(org.id, branch.id)}
                                                                                        style={{ background: '#3498db', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px' }}
                                                                                    >
                                                                                        تجديد الفرع
                                                                                    </button>
                                                                                    <button
                                                                                        onClick={() => toggleBranchStatus(org.id, branch.id, branch.isActive !== false)}
                                                                                        style={{
                                                                                            background: branch.isActive !== false ? '#f39c12' : '#2ecc71',
                                                                                            color: 'white', border: 'none', padding: '5px 10px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px'
                                                                                        }}
                                                                                    >
                                                                                        {branch.isActive !== false ? 'إيقاف الفرع' : 'تفعيل الفرع'}
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                        </div>
                                                                    );
                                                                })}
                                                            </div>
                                                        ) : (
                                                            <div style={{ fontSize: '13px', color: '#7f8c8d' }}>جاري تحميل الفروع...</div>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            <div style={{ marginTop: '30px', textAlign: 'center', color: '#95a5a6', fontSize: '12px' }}>
                نظام هيرتز لعيادات الأسنان - لوحة تحكم SaaS &copy; 2026
            </div>
        </div >
    );
};

export default SuperAdmin;
