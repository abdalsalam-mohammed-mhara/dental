import React, { useState, useEffect } from 'react';
import firebaseAuthService from '../services/firebaseAuthService';
import firebaseService from '../services/firebaseService';

const WorkerLogin = ({ onLogin, onSwitchToAdmin }) => {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    orgId: '',
    branchId: ''
  });
  const [organizations, setOrganizations] = useState([]);
  const [branches, setBranches] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [loadingEmployees, setLoadingEmployees] = useState(false);

  // Fetch all organizations (clinics) from Firebase on mount
  useEffect(() => {
    const loadOrganizations = async () => {
      try {
        setLoadingOrgs(true);
        const orgs = await firebaseService.getAllOrganizations();
        setOrganizations(orgs);

        // Auto-select if only one organization
        if (orgs.length === 1) {
          setFormData(prev => ({ ...prev, orgId: orgs[0].id }));
        }
      } catch (err) {
        console.error("Error loading organizations:", err);
      } finally {
        setLoadingOrgs(false);
      }
    };
    loadOrganizations();
  }, []);

  // Fetch branches when organization changes
  useEffect(() => {
    const loadBranches = async () => {
      if (!formData.orgId) {
        setBranches([]);
        setEmployees([]);
        return;
      }

      try {
        setLoadingBranches(true);
        const branchesData = await firebaseService.getOrgBranches(formData.orgId);
        setBranches(branchesData);

        // Auto-select first branch
        if (branchesData.length > 0) {
          setFormData(prev => ({ ...prev, branchId: branchesData[0].id }));
        } else {
          setFormData(prev => ({ ...prev, branchId: '' }));
        }
      } catch (err) {
        console.error("Error loading branches:", err);
      } finally {
        setLoadingBranches(false);
      }
    };
    loadBranches();
  }, [formData.orgId]);

  // Fetch employees when organization changes
  useEffect(() => {
    const loadEmployees = async () => {
      if (!formData.orgId) {
        setEmployees([]);
        return;
      }

      try {
        setLoadingEmployees(true);
        // Pass branchId to the service to filter at the source
        const usersData = await firebaseService.getOrgUsers(formData.orgId, formData.branchId);
        setEmployees(usersData);

        // Reset selected username
        setFormData(prev => ({ ...prev, username: '' }));
      } catch (err) {
        console.error("Error loading employees:", err);
      } finally {
        setLoadingEmployees(false);
      }
    };
    loadEmployees();
  }, [formData.orgId, formData.branchId]);

  // Filter employees by selected branch
  const filteredEmployees = formData.branchId
    ? employees.filter(emp => emp.branchId === formData.branchId || !emp.branchId)
    : employees;

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const getRoleLabel = (role) => {
    switch (role) {
      case 'dentist': return 'طبيب أسنان';
      case 'receptionist': return 'موظف استقبال';
      default: return role;
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.orgId) {
      setError('الرجاء اختيار العيادة للاستمرار');
      return;
    }

    if (branches.length > 0 && !formData.branchId) {
      setError('الرجاء اختيار الفرع للاستمرار');
      return;
    }

    if (!formData.username) {
      setError('الرجاء اختيار الموظف');
      return;
    }

    setLoading(true);

    const inputUsername = formData.username.trim();
    const result = await firebaseAuthService.loginByUsername(
      inputUsername,
      formData.password,
      formData.orgId,
      formData.branchId
    );

    if (result.success) {
      const userData = {
        username: result.user.username || result.user.displayName || result.user.email,
        email: result.user.email,
        role: result.user.role || 'employee',
        uid: result.user.uid,
        permissions: result.user.permissions || {},
        orgId: formData.orgId,
        branchId: formData.branchId || result.user.branchId || null
      };

      // Store selection AFTER successful validation
      localStorage.setItem('currentOrgId', formData.orgId);
      localStorage.setItem('activeBranchId', formData.branchId);

      onLogin(userData);
    } else {
      setError(result.error);
    }

    setLoading(false);
  };

  // Get clinic display name
  const getSelectedClinicName = () => {
    const org = organizations.find(o => o.id === formData.orgId);
    return org ? (org.name || org.clinicName || org.id) : '';
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="text-center mb-4">
          <h2>تسجيل دخول الموظفين</h2>
          <p className="text-muted">نظام إدارة العيادات</p>
        </div>

        {error && (
          <div className="alert alert-danger">{error}</div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Organization (Clinic) Selection */}
          <div className="mb-3">
            <label className="form-label">العيادة</label>
            <select
              name="orgId"
              className="form-select"
              value={formData.orgId}
              onChange={handleInputChange}
              required
              disabled={loading || loadingOrgs}
            >
              <option value="" disabled>
                {loadingOrgs ? 'جاري تحميل العيادات...' : 'اختر العيادة...'}
              </option>
              {organizations.map(org => (
                <option key={org.id} value={org.id}>
                  {org.name || org.clinicName || org.id}
                </option>
              ))}
            </select>
          </div>

          {/* Branch Selection */}
          {formData.orgId && branches.length > 0 && (
            <div className="mb-3">
              <label className="form-label">الفرع</label>
              <select
                name="branchId"
                className="form-select"
                value={formData.branchId}
                onChange={handleInputChange}
                required
                disabled={loading || loadingBranches}
              >
                <option value="" disabled>
                  {loadingBranches ? 'جاري تحميل الفروع...' : 'اختر الفرع...'}
                </option>
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>
                    {getSelectedClinicName()} - {branch.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Employee Dropdown */}
          <div className="mb-3">
            <label className="form-label">الموظف</label>
            <select
              name="username"
              className="form-select"
              value={formData.username}
              onChange={handleInputChange}
              required
              disabled={loading || loadingEmployees || !formData.orgId}
            >
              <option value="" disabled>
                {!formData.orgId
                  ? 'اختر العيادة أولاً...'
                  : loadingEmployees
                    ? 'جاري تحميل الموظفين...'
                    : filteredEmployees.length === 0
                      ? 'لا يوجد موظفين مسجلين'
                      : 'اختر الموظف...'}
              </option>
              {filteredEmployees.map(emp => (
                <option key={emp.id} value={emp.username}>
                  {emp.username} — {getRoleLabel(emp.role)}
                </option>
              ))}
            </select>
          </div>

          <div className="mb-3">
            <label className="form-label">كلمة المرور</label>
            <input
              type="password"
              name="password"
              className="form-control"
              value={formData.password}
              onChange={handleInputChange}
              required
              placeholder="أدخل كلمة المرور"
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary w-100 mb-3"
            disabled={loading || loadingOrgs || !formData.username}
          >
            {loading ? 'جاري تسجيل الدخول...' : 'تسجيل الدخول'}
          </button>
        </form>

        <div className="text-center">
          <div className="d-flex align-items-center justify-content-center mb-3">
            <div className="flex-fill border-top"></div>
            <span className="px-3 text-muted small">أو</span>
            <div className="flex-fill border-top"></div>
          </div>

          <button
            className="btn btn-link"
            onClick={onSwitchToAdmin}
            disabled={loading}
          >
            <i className="fas fa-user-shield me-2"></i>
            تسجيل دخول المدراء
          </button>
        </div>
      </div>
    </div>
  );
};

export default WorkerLogin;
