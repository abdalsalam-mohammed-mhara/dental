import React, { useEffect } from 'react';
import './CustomModal.css';

const CustomModal = ({
  isOpen,
  onClose,
  title,
  children,
  size = 'md',
  showCloseButton = true,
  closeOnBackdrop = true,
  icon = null
}) => {
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      document.body.classList.add('modal-open');
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.body.classList.remove('modal-open');
    };
  }, [isOpen, onClose]);

  const handleBackdropClick = (e) => {
    if (closeOnBackdrop && e.target === e.currentTarget) {
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div 
      className="custom-modal-backdrop" 
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className={`custom-modal-container custom-modal-${size}`}>
        <div className="custom-modal-header">
          <h2 id="modal-title" className="custom-modal-title">
            {icon && <i className={icon}></i>}
            {title}
          </h2>
          {showCloseButton && (
            <button
              className="custom-modal-close"
              onClick={onClose}
              aria-label="إغلاق النافذة"
              type="button"
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
        <div className="custom-modal-body">
          {children}
        </div>
      </div>
    </div>
  );
};

export default CustomModal;
