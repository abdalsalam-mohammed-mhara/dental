import React, { useState, useEffect, useRef } from 'react';
import { getSettings, saveSettings } from '../utils/storage';
import firebaseService from '../services/firebaseService';
import { useBranch } from '../context/BranchContext';
import { useModal } from '../contexts/ModalContext';

const Settings = ({ user }) => {
  const { activeBranch } = useBranch();
  const { showSuccess, showConfirm } = useModal();

  // الحالات الأساسية
  const [settings, setSettings] = useState({
    clinicName: 'عيادة الأسنان المتكاملة',
    clinicLogo: '',
    currency: 'د.ل',
    customCurrency: '',
    address: '',
    phone: '0929886060',
    email: '',
    clinicHours: '9:00 ص - 5:00 م',
    appointmentDuration: 30, // دقيقة
    cancelationPolicyHours: 24, // ساعة
    doctorName: '',
    specialty: 'طب الأسنان العام'
  });
  const [message, setMessage] = useState('');
  const [logoPreview, setLogoPreview] = useState('');
  const fileInputRef = useRef(null);

  // ============ تعريف جميع الحالات المفقودة ============
  const [showBackupConfirm, setShowBackupConfirm] = useState(false);

  // حالات الأقسام المطورة
  const [diagnosticsState, setDiagnosticsState] = useState({ status: 'idle', results: null, error: null });

  // ============ تعريف الدوال المفقودة ============
  const handleDiagnoseAppointments = () => {
    console.log('تشخيص المواعيد...');
    setDiagnosticsState({ status: 'loading', results: null, error: null });

    setTimeout(() => {
      try {
        const appointments = JSON.parse(localStorage.getItem('appointments') || '[]');
        const patients = JSON.parse(localStorage.getItem('patients') || '[]');
        const results = {
          totalAppointments: appointments.length,
          totalPatients: patients.length,
          todayAppointments: appointments.filter(apt => {
            const today = new Date().toISOString().split('T')[0];
            return apt.date === today;
          }).length,
          upcomingAppointments: appointments.filter(apt => {
            const aptDate = new Date(apt.date);
            const today = new Date();
            return aptDate > today;
          }).length,
          completedAppointments: appointments.filter(apt => apt.status === 'completed').length,
          cancelledAppointments: appointments.filter(apt => apt.status === 'cancelled').length,
          stats: {
            byStatus: {
              scheduled: appointments.filter(apt => apt.status === 'scheduled').length,
              confirmed: appointments.filter(apt => apt.status === 'confirmed').length,
              completed: appointments.filter(apt => apt.status === 'completed').length,
              cancelled: appointments.filter(apt => apt.status === 'cancelled').length,
              noShow: appointments.filter(apt => apt.status === 'no-show').length
            },
            byService: appointments.reduce((acc, apt) => {
              acc[apt.serviceType] = (acc[apt.serviceType] || 0) + 1;
              return acc;
            }, {})
          }
        };

        setDiagnosticsState({ status: 'success', results, error: null });
      } catch (error) {
        setDiagnosticsState({ status: 'error', results: null, error: error.message });
      }
    }, 1000);
  };

  const handleCreateBackup = () => {
    console.log('إنشاء نسخة احتياطية...');
    setShowBackupConfirm(true);
  };

  const handleConfirmBackup = () => {
    console.log('تأكيد إنشاء النسخة الاحتياطية...');
    exportData();
    setShowBackupConfirm(false);
  };

  // =====================================================

  useEffect(() => {
    const loadData = async () => {
      await loadSettings();
    };
    loadData();
  }, []);

  const loadSettings = async () => {
    try {
      const savedSettings = await getSettings();
      if (savedSettings && Object.keys(savedSettings).length > 0) {
        setSettings(savedSettings);
        if (savedSettings.clinicLogo) {
          setLogoPreview(savedSettings.clinicLogo);
        }
      }
    } catch (error) {
      console.error('Error loading settings:', error);
      setMessage('خطأ في تحميل الإعدادات');
      setTimeout(() => setMessage(''), 3000);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSettings(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const logoData = event.target.result;
        setLogoPreview(logoData);
        setSettings(prev => ({
          ...prev,
          clinicLogo: logoData
        }));
      };
      reader.readAsDataURL(file);
    }
  };

  const removeLogo = () => {
    setLogoPreview('');
    setSettings(prev => ({
      ...prev,
      clinicLogo: ''
    }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      const finalCurrency = settings.customCurrency || settings.currency || 'د.ل';
      const { customCurrency, ...restSettings } = settings;

      const settingsToSave = {
        ...restSettings,
        currency: finalCurrency
      };

      await saveSettings(settingsToSave);

      // Sync to Firebase
      const orgId = localStorage.getItem('currentOrgId');
      if (orgId) {
        await firebaseService.settings.save(orgId, settingsToSave);
      }

      // Update appSettings so Navbar picks up the name immediately
      localStorage.setItem('appSettings', JSON.stringify(settingsToSave));

      setMessage('تم حفظ الإعدادات بنجاح');

      localStorage.setItem('clinicSettings', JSON.stringify({
        clinicName: settingsToSave.clinicName,
        clinicLogo: settingsToSave.clinicLogo,
        doctorName: settingsToSave.doctorName,
        specialty: settingsToSave.specialty
      }));

      setTimeout(() => {
        setMessage('');
        window.location.reload();
      }, 2000);
    } catch (error) {
      console.error('Error saving settings:', error);
      setMessage('خطأ في حفظ الإعدادات: ' + (error.message || 'خطأ غير معروف'));
      setTimeout(() => setMessage(''), 3000);
    }
  };

  const exportData = () => {
    // Collect all data using proper keys from the system
    const data = {
      patients: JSON.parse(localStorage.getItem('customers') || '[]'),
      appointments: JSON.parse(localStorage.getItem('appointments') || '[]'),
      treatments: JSON.parse(localStorage.getItem('treatments') || '[]'),
      services: JSON.parse(localStorage.getItem('services') || '[]'),
      users: JSON.parse(localStorage.getItem('users') || '[]'),
      settings: JSON.parse(localStorage.getItem('settings') || '[]'),
      medicalRecords: JSON.parse(localStorage.getItem('medicalRecords') || '[]'),
      invoices: JSON.parse(localStorage.getItem('invoices') || '[]'),
      products: JSON.parse(localStorage.getItem('products') || '[]'),
      expenses: JSON.parse(localStorage.getItem('expenses') || '[]'),
      categories: JSON.parse(localStorage.getItem('categories') || '[]'),
      suppliers: JSON.parse(localStorage.getItem('suppliers') || '[]'),
      bankAccounts: JSON.parse(localStorage.getItem('dental_clinic_bank_accounts') || '[]'),
      insuranceCompanies: JSON.parse(localStorage.getItem('dental_clinic_insurance_companies') || '[]'),
      inventoryLogs: JSON.parse(localStorage.getItem('inventory_logs') || '[]'),
      stockMovements: JSON.parse(localStorage.getItem('stock_movements') || '[]'),
      assetCategories: JSON.parse(localStorage.getItem('assetCategories') || '[]'),
      assets: JSON.parse(localStorage.getItem('assets') || '[]'),
      maintenanceLogs: JSON.parse(localStorage.getItem('maintenanceLogs') || '[]'),
      exportDate: new Date().toISOString()
    };

    const dataStr = JSON.stringify(data, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `clinic-backup-${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);

    setMessage('تم تصدير البيانات بنجاح');
    setTimeout(() => setMessage(''), 3000);
  };

  const importData = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);

        // Restore to localStorage using the proper local storage keys
        if (data.patients) localStorage.setItem('customers', JSON.stringify(data.patients));
        if (data.appointments) localStorage.setItem('appointments', JSON.stringify(data.appointments));
        if (data.treatments) localStorage.setItem('treatments', JSON.stringify(data.treatments));
        if (data.services) localStorage.setItem('services', JSON.stringify(data.services));
        if (data.users) localStorage.setItem('users', JSON.stringify(data.users));
        if (data.settings) localStorage.setItem('settings', JSON.stringify(data.settings));
        if (data.medicalRecords) localStorage.setItem('medicalRecords', JSON.stringify(data.medicalRecords));
        if (data.invoices) localStorage.setItem('invoices', JSON.stringify(data.invoices));
        if (data.products) localStorage.setItem('products', JSON.stringify(data.products));
        if (data.expenses) localStorage.setItem('expenses', JSON.stringify(data.expenses));
        if (data.categories) localStorage.setItem('categories', JSON.stringify(data.categories));
        if (data.suppliers) localStorage.setItem('suppliers', JSON.stringify(data.suppliers));
        if (data.bankAccounts) localStorage.setItem('dental_clinic_bank_accounts', JSON.stringify(data.bankAccounts));
        if (data.insuranceCompanies) localStorage.setItem('dental_clinic_insurance_companies', JSON.stringify(data.insuranceCompanies));
        if (data.inventoryLogs) localStorage.setItem('inventory_logs', JSON.stringify(data.inventoryLogs));
        if (data.stockMovements) localStorage.setItem('stock_movements', JSON.stringify(data.stockMovements));
        if (data.assetCategories) localStorage.setItem('assetCategories', JSON.stringify(data.assetCategories));
        if (data.assets) localStorage.setItem('assets', JSON.stringify(data.assets));
        if (data.maintenanceLogs) localStorage.setItem('maintenanceLogs', JSON.stringify(data.maintenanceLogs));

        // Let the system sync it naturally next load
        localStorage.setItem('needsFullSync', 'true');

        setMessage('تم استيراد البيانات بنجاح');
        setTimeout(() => {
          setMessage('');
          window.location.reload();
        }, 3000);
      } catch (error) {
        console.error(error);
        setMessage('خطأ في استيراد البيانات: ملف غير صالح');
        setTimeout(() => setMessage(''), 3000);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1>إعدادات العيادة</h1>
        <p>إعدادات نظام إدارة عيادة الأسنان</p>
      </div>

      {message && (
        <div className={`alert ${message.includes('خطأ') ? 'alert-danger' : 'alert-success'}`}>
          {message}
        </div>
      )}

      <div className="row">
        <div className="col-lg-8">
          {/* إعدادات العيادة */}
          <div className="card mb-4">
            <div className="card-header">
              <h5 className="mb-0">
                <i className="fas fa-clinic-medical me-2"></i>
                إعدادات العيادة
              </h5>
            </div>
            <div className="card-body">
              <form onSubmit={handleSubmit}>
                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label">اسم العيادة *</label>
                    <input
                      type="text"
                      name="clinicName"
                      className="form-control"
                      value={settings.clinicName}
                      onChange={handleInputChange}
                      required
                      placeholder="أدخل اسم العيادة"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label">العملة الأساسية</label>
                    <select
                      name="currency"
                      className="form-select"
                      value={settings.currency}
                      onChange={handleInputChange}
                    >
                      <option value="د.ل">دينار ليبي (د.ل)</option>
                      <option value="ر.س">ريال سعودي (ر.س)</option>
                      <option value="$">دولار ($)</option>
                      <option value="€">يورو (€)</option>
                      <option value="د.إ">درهم إماراتي (د.إ)</option>
                      <option value="other">عملة مخصصة</option>
                    </select>
                  </div>
                </div>

                {settings.currency === 'other' && (
                  <div className="row">
                    <div className="col-12 mb-3">
                      <label className="form-label">العملة المخصصة *</label>
                      <input
                        type="text"
                        name="customCurrency"
                        className="form-control"
                        value={settings.customCurrency}
                        onChange={handleInputChange}
                        required={settings.currency === 'other'}
                        placeholder="مثال: جنيه، درهم، etc."
                        maxLength={10}
                      />
                      <div className="form-text">
                        اكتب رمز العملة الذي تريد استخدامه في النظام
                      </div>
                    </div>
                  </div>
                )}

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label">اسم الطبيب</label>
                    <input
                      type="text"
                      name="doctorName"
                      className="form-control"
                      value={settings.doctorName}
                      onChange={handleInputChange}
                      placeholder="أدخل اسم الطبيب"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label">التخصص</label>
                    <input
                      type="text"
                      name="specialty"
                      className="form-control"
                      value={settings.specialty}
                      onChange={handleInputChange}
                      placeholder="تخصص العيادة"
                    />
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-12 mb-3">
                    <label className="form-label">شعار العيادة</label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="form-control"
                      onChange={handleLogoUpload}
                    />
                    <div className="form-text">
                      يمكنك رفع صورة شعار العيادة من جهازك
                    </div>
                  </div>
                </div>

                {logoPreview && (
                  <div className="row">
                    <div className="col-12 mb-3">
                      <label className="form-label">معاينة الشعار:</label>
                      <div className="d-flex align-items-center gap-3">
                        <img
                          src={logoPreview}
                          alt="شعار العيادة"
                          className="img-thumbnail"
                          style={{ maxHeight: '100px', maxWidth: '200px' }}
                        />
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={removeLogo}
                        >
                          <i className="fas fa-trash me-1"></i>
                          إزالة الشعار
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="mb-3">
                  <label className="form-label">عنوان العيادة</label>
                  <textarea
                    name="address"
                    className="form-control"
                    value={settings.address}
                    onChange={handleInputChange}
                    rows="2"
                    placeholder="أدخل عنوان العيادة"
                  ></textarea>
                </div>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label">رقم الهاتف</label>
                    <input
                      type="tel"
                      name="phone"
                      className="form-control"
                      value={settings.phone}
                      onChange={handleInputChange}
                      placeholder="أدخل رقم هاتف العيادة"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label">البريد الإلكتروني</label>
                    <input
                      type="email"
                      name="email"
                      className="form-control"
                      value={settings.email}
                      onChange={handleInputChange}
                      placeholder="أدخل البريد الإلكتروني"
                    />
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label">ساعات العمل</label>
                    <input
                      type="text"
                      name="clinicHours"
                      className="form-control"
                      value={settings.clinicHours}
                      onChange={handleInputChange}
                      placeholder="مثال: 9:00 ص - 5:00 م"
                    />
                  </div>
                  <div className="col-md-6 mb-3">
                    <label className="form-label">مدة الموعد (دقيقة)</label>
                    <input
                      type="number"
                      name="appointmentDuration"
                      className="form-control"
                      value={settings.appointmentDuration}
                      onChange={handleInputChange}
                      min="15"
                      max="120"
                      step="15"
                      placeholder="مدة الموعد بالدقائق"
                    />
                    <div className="form-text">
                      المدة الافتراضية لكل موعد (القيمة الافتراضية: 30 دقيقة)
                    </div>
                  </div>
                </div>

                <div className="row">
                  <div className="col-md-6 mb-3">
                    <label className="form-label">سياسة الإلغاء (ساعة)</label>
                    <input
                      type="number"
                      name="cancelationPolicyHours"
                      className="form-control"
                      value={settings.cancelationPolicyHours}
                      onChange={handleInputChange}
                      min="1"
                      max="168"
                      placeholder="عدد ساعات الإلغاء المسموحة"
                    />
                    <div className="form-text">
                      عدد الساعات المسموحة لإلغاء الموعد بدون رسوم (القيمة الافتراضية: 24)
                    </div>
                  </div>
                </div>

                <button type="submit" className="btn btn-primary">
                  <i className="fas fa-save me-2"></i>
                  حفظ الإعدادات
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          {/* النسخ الاحتياطي */}
          <div className="card mb-4">
            <div className="card-header">
              <h5 className="mb-0">
                <i className="fas fa-database me-2"></i>
                النسخ الاحتياطي
              </h5>
            </div>
            <div className="card-body">
              <div className="d-grid gap-2">
                <button className="btn btn-success" onClick={handleCreateBackup}>
                  <i className="fas fa-download me-2"></i>
                  تصدير البيانات
                </button>

                <label className="btn btn-primary w-100">
                  <i className="fas fa-upload me-2"></i>
                  استيراد البيانات
                  <input
                    type="file"
                    accept=".json"
                    onChange={importData}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              <div className="alert alert-warning mt-3">
                <i className="fas fa-exclamation-triangle me-2"></i>
                <strong>تنبيه:</strong> احتفظ بنسخة احتياطية من بيانات عيادتك بانتظام
              </div>
            </div>
          </div>

          {/* تشخيص المواعيد - للمديرين فقط */}
          {user?.role === 'admin' && (
            <div className="card mt-4" style={{ border: '2px solid #17a2b8' }}>
              <div className="card-header" style={{ background: 'linear-gradient(135deg, #17a2b8 0%, #20c997 100%)', color: 'white' }}>
                <h5 className="mb-0">
                  <i className="fas fa-calendar-check me-2"></i>
                  إحصائيات العيادة
                </h5>
              </div>
              <div className="card-body">
                <div className="alert" style={{ background: '#d1ecf1', border: '2px solid #17a2b8' }}>
                  <h6 style={{ color: '#0c5460', marginBottom: '10px' }}>
                    <i className="fas fa-info-circle me-2"></i>
                    <strong>أداة تشخيصية:</strong>
                  </h6>
                  <p style={{ color: '#0c5460', marginBottom: '0', fontSize: '14px' }}>
                    هذه الأداة تعرض لك إحصائيات العيادة الحالية (المرضى، المواعيد، الخدمات).
                  </p>
                </div>

                <button
                  className="btn btn-info w-100 mb-3"
                  onClick={handleDiagnoseAppointments}
                  disabled={diagnosticsState.status === 'loading'}
                >
                  {diagnosticsState.status === 'loading' ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-2"></span>
                      جاري التحميل...
                    </>
                  ) : (
                    <>
                      <i className="fas fa-chart-bar me-2"></i>
                      عرض الإحصائيات
                    </>
                  )}
                </button>

                {diagnosticsState.error && (
                  <div className="alert alert-danger">
                    <i className="fas fa-exclamation-circle me-2"></i>
                    <strong>خطأ:</strong> {diagnosticsState.error}
                  </div>
                )}

                {diagnosticsState.results && (
                  <div>
                    <div className="alert alert-success">
                      <h6 className="mb-2">
                        <i className="fas fa-chart-pie me-2"></i>
                        📊 إحصائيات العيادة
                      </h6>
                      <div className="row g-2">
                        <div className="col-6">
                          <strong>إجمالي المرضى:</strong> {diagnosticsState.results.totalPatients}
                        </div>
                        <div className="col-6">
                          <strong>إجمالي المواعيد:</strong> {diagnosticsState.results.totalAppointments}
                        </div>
                        <div className="col-6">
                          <strong>مواعيد اليوم:</strong> {diagnosticsState.results.todayAppointments}
                        </div>
                        <div className="col-6">
                          <strong>مواعيد قادمة:</strong> {diagnosticsState.results.upcomingAppointments}
                        </div>
                        <div className="col-6">
                          <strong>مكتملة:</strong> {diagnosticsState.results.completedAppointments}
                        </div>
                        <div className="col-6">
                          <strong>ملغاة:</strong> {diagnosticsState.results.cancelledAppointments}
                        </div>
                      </div>
                    </div>

                    <div style={{ background: '#f8f9fa', padding: '15px', borderRadius: '8px', marginBottom: '15px' }}>
                      <h6 style={{ color: '#17a2b8', marginBottom: '15px' }}>
                        <i className="fas fa-list-check me-2"></i>
                        📈 توزيع المواعيد:
                      </h6>

                      <div style={{ marginBottom: '10px', padding: '10px', background: 'white', borderRadius: '5px', border: '1px solid #28a745' }}>
                        <div style={{ color: '#28a745', fontWeight: 'bold' }}>
                          📅 مواعيد مجدولة
                        </div>
                        <div style={{ fontSize: '13px', color: '#6c757d', marginTop: '5px' }}>
                          العدد: {diagnosticsState.results.stats.byStatus.scheduled || 0}
                        </div>
                      </div>

                      <div style={{ marginBottom: '10px', padding: '10px', background: 'white', borderRadius: '5px', border: '1px solid #17a2b8' }}>
                        <div style={{ color: '#17a2b8', fontWeight: 'bold' }}>
                          ✅ مواعيد مؤكدة
                        </div>
                        <div style={{ fontSize: '13px', color: '#6c757d', marginTop: '5px' }}>
                          العدد: {diagnosticsState.results.stats.byStatus.confirmed || 0}
                        </div>
                      </div>

                      <div style={{ marginBottom: '10px', padding: '10px', background: 'white', borderRadius: '5px', border: '1px solid #28a745' }}>
                        <div style={{ color: '#28a745', fontWeight: 'bold' }}>
                          ✓ مكتملة
                        </div>
                        <div style={{ fontSize: '13px', color: '#6c757d', marginTop: '5px' }}>
                          العدد: {diagnosticsState.results.stats.byStatus.completed || 0}
                        </div>
                      </div>

                      <div style={{ marginBottom: '10px', padding: '10px', background: 'white', borderRadius: '5px', border: '1px solid #dc3545' }}>
                        <div style={{ color: '#dc3545', fontWeight: 'bold' }}>
                          ✗ ملغاة
                        </div>
                        <div style={{ fontSize: '13px', color: '#6c757d', marginTop: '5px' }}>
                          العدد: {diagnosticsState.results.stats.byStatus.cancelled || 0}
                        </div>
                      </div>

                      <div style={{ padding: '10px', background: 'white', borderRadius: '5px', border: '1px solid #ffc107' }}>
                        <div style={{ color: '#856404', fontWeight: 'bold' }}>
                          ⚠️ عدم الحضور
                        </div>
                        <div style={{ fontSize: '13px', color: '#6c757d', marginTop: '5px' }}>
                          العدد: {diagnosticsState.results.stats.byStatus.noShow || 0}
                        </div>
                      </div>
                    </div>

                    {/* توزيع الخدمات */}
                    {Object.keys(diagnosticsState.results.stats.byService).length > 0 && (
                      <div style={{ marginBottom: '15px' }}>
                        <h6 style={{ color: '#28a745', marginBottom: '10px' }}>
                          <i className="fas fa-procedures me-2"></i>
                          توزيع المواعيد حسب الخدمة:
                        </h6>
                        <div style={{ maxHeight: '200px', overflowY: 'auto', fontSize: '12px' }}>
                          <table className="table table-sm table-bordered">
                            <thead style={{ background: '#e7f5ec' }}>
                              <tr>
                                <th>الخدمة</th>
                                <th>العدد</th>
                              </tr>
                            </thead>
                            <tbody>
                              {Object.entries(diagnosticsState.results.stats.byService)
                                .sort((a, b) => b[1] - a[1])
                                .slice(0, 10)
                                .map(([service, count], idx) => (
                                  <tr key={idx}>
                                    <td>{service || 'غير محدد'}</td>
                                    <td>{count}</td>
                                  </tr>
                                ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal تأكيد النسخ الاحتياطي */}
      {showBackupConfirm && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.7)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content" style={{ border: '3px solid #28a745' }}>
              <div className="modal-header" style={{ background: '#28a745', color: 'white' }}>
                <h5 className="modal-title" style={{ fontSize: '20px', fontWeight: 'bold' }}>
                  <i className="fas fa-database me-2"></i>
                  إنشاء نسخة احتياطية
                </h5>
              </div>
              <div className="modal-body" style={{ fontSize: '16px', padding: '25px' }}>
                <div style={{ background: '#d1ecf1', padding: '15px', borderRadius: '8px', marginBottom: '20px', border: '2px solid #17a2b8' }}>
                  <h6 style={{ color: '#0c5460', marginBottom: '10px', fontSize: '16px' }}>
                    <i className="fas fa-info-circle me-2"></i>
                    <strong>ماذا سيحدث؟</strong>
                  </h6>
                  <p style={{ color: '#0c5460', marginBottom: '0', fontSize: '14px', lineHeight: '1.6' }}>
                    سيتم تصدير جميع بيانات العيادة في ملف JSON واحد، يشمل:
                    <br />
                    • سجلات المرضى
                    <br />
                    • المواعيد
                    <br />
                    • العلاجات والخدمات
                    <br />
                    • المستخدمين والإعدادات
                    <br />
                    • السجلات الطبية والفواتير
                  </p>
                </div>

                <div style={{ background: '#d4edda', padding: '15px', borderRadius: '8px', border: '2px solid #28a745' }}>
                  <h6 style={{ color: '#155724', marginBottom: '10px', fontSize: '16px' }}>
                    <i className="fas fa-check-circle me-2"></i>
                    <strong>نصائح مهمة:</strong>
                  </h6>
                  <ul style={{ color: '#155724', marginBottom: '0', fontSize: '14px', lineHeight: '1.8', paddingRight: '20px' }}>
                    <li>احفظ الملف في مكان آمن</li>
                    <li>أنشئ نسخ احتياطية بانتظام</li>
                    <li>يمكن استخدام الملف لاستعادة البيانات عند الحاجة</li>
                  </ul>
                </div>
              </div>
              <div className="modal-footer" style={{ padding: '15px' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-lg"
                  onClick={() => setShowBackupConfirm(false)}
                  style={{ minWidth: '120px' }}
                >
                  <i className="fas fa-times me-2"></i>
                  إلغاء
                </button>
                <button
                  type="button"
                  className="btn btn-success btn-lg"
                  onClick={handleConfirmBackup}
                  style={{ minWidth: '120px' }}
                >
                  <i className="fas fa-download me-2"></i>
                  إنشاء النسخة
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Settings;