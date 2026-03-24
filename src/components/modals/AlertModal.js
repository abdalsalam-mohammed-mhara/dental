import React from 'react';
import CustomModal from './CustomModal';
import './CustomModal.css';

const AlertModal = ({
  isOpen,
  onClose,
  title,
  message,
  type = 'info',
  buttonText = 'حسنًا'
}) => {
  const getIconConfig = () => {
    switch(type) {
      case 'success':
        return {
          icon: 'fas fa-check-circle',
          class: 'success'
        };
      case 'error':
        return {
          icon: 'fas fa-times-circle',
          class: 'error'
        };
      case 'warning':
        return {
          icon: 'fas fa-exclamation-triangle',
          class: 'warning'
        };
      case 'info':
      default:
        return {
          icon: 'fas fa-info-circle',
          class: 'info'
        };
    }
  };

  const getButtonClass = () => {
    switch(type) {
      case 'success':
        return 'modal-btn-success';
      case 'error':
        return 'modal-btn-danger';
      case 'warning':
        return 'modal-btn-primary';
      case 'info':
      default:
        return 'modal-btn-primary';
    }
  };

  const iconConfig = getIconConfig();

  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="sm"
      closeOnBackdrop={false}
      icon={iconConfig.icon}
    >
      <div style={{ textAlign: 'center' }}>
        <div className={`alert-modal-icon ${iconConfig.class}`}>
          <i className={iconConfig.icon}></i>
        </div>
        <p className="alert-modal-message">{message}</p>
      </div>
      
      <div className="custom-modal-footer">
        <button
          className={`modal-btn ${getButtonClass()}`}
          onClick={onClose}
          type="button"
          style={{ margin: '0 auto' }}
        >
          <i className="fas fa-check"></i>
          {buttonText}
        </button>
      </div>
    </CustomModal>
  );
};

export default AlertModal;
