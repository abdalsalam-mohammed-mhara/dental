import React from 'react';
import CustomModal from './CustomModal';
import './CustomModal.css';

const ConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'تأكيد الإجراء',
  message,
  confirmText = 'تأكيد',
  cancelText = 'إلغاء',
  confirmButtonClass = 'primary',
  icon = 'fas fa-question-circle'
}) => {
  const handleConfirm = () => {
    onConfirm();
    // Don't call onClose() - ModalContext will handle closing after resolving
  };

  const getButtonClass = () => {
    switch(confirmButtonClass) {
      case 'danger':
        return 'modal-btn-danger';
      case 'success':
        return 'modal-btn-success';
      case 'primary':
      default:
        return 'modal-btn-primary';
    }
  };

  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      closeOnBackdrop={false}
      icon={icon}
    >
      <div style={{ textAlign: 'center' }}>
        <div className="confirm-modal-icon">
          <i className={icon}></i>
        </div>
        <p className="confirm-modal-message">{message}</p>
      </div>
      
      <div className="custom-modal-footer">
        <button
          className="modal-btn modal-btn-secondary"
          onClick={onClose}
          type="button"
        >
          <i className="fas fa-times"></i>
          {cancelText}
        </button>
        <button
          className={`modal-btn ${getButtonClass()}`}
          onClick={handleConfirm}
          type="button"
        >
          <i className="fas fa-check"></i>
          {confirmText}
        </button>
      </div>
    </CustomModal>
  );
};

export default ConfirmModal;
