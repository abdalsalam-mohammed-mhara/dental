import React, { useState } from 'react';
import CustomModal from './CustomModal';
import firebaseAuthService from '../../services/firebaseAuthService';

const ChangePasswordModal = ({ show, onHide, showSuccess, showError }) => {
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (newPassword.length < 6) {
            showError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
            return;
        }

        if (newPassword !== confirmPassword) {
            showError('كلمات المرور غير متطابقة');
            return;
        }

        try {
            setIsSubmitting(true);
            const result = await firebaseAuthService.updateUserPassword(newPassword);
            if (result.success) {
                showSuccess('تم تغيير كلمة المرور بنجاح');
                setNewPassword('');
                setConfirmPassword('');
                onHide();
            } else {
                showError(result.error || 'فشل في تغيير كلمة المرور');
            }
        } catch (error) {
            console.error('Error in ChangePasswordModal:', error);
            showError('حدث خطأ غير متوقع');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <CustomModal
            isOpen={show}
            onClose={onHide}
            title="تغيير كلمة المرور"
            icon="fas fa-key"
            size="md"
        >
            <form onSubmit={handleSubmit}>
                <div className="mb-3">
                    <label className="form-label fw-bold">كلمة المرور الجديدة</label>
                    <input
                        type="password"
                        className="form-control"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="أدخل كلمة المرور الجديدة"
                        required
                    />
                </div>
                <div className="mb-3">
                    <label className="form-label fw-bold">تأكيد كلمة المرور</label>
                    <input
                        type="password"
                        className="form-control"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="أعد إدخال كلمة المرور"
                        required
                    />
                </div>
                <div className="alert alert-info">
                    <i className="fas fa-info-circle me-2"></i>
                    <small>سيؤدي تغيير كلمة المرور إلى تحديث بيانات دخولك فوراً.</small>
                </div>

                <div className="modal-footer px-0 pb-0 mt-3 d-flex gap-2">
                    <button
                        type="button"
                        className="btn btn-secondary flex-fill"
                        onClick={onHide}
                        disabled={isSubmitting}
                    >
                        إلغاء
                    </button>
                    <button
                        type="submit"
                        className="btn btn-primary flex-fill"
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? 'جاري الحفظ...' : 'حفظ التغييرات'}
                    </button>
                </div>
            </form>
        </CustomModal>
    );
};

export default ChangePasswordModal;
