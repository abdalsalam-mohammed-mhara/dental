import React, { createContext, useContext, useState } from 'react';
import AlertModal from '../components/modals/AlertModal';
import ConfirmModal from '../components/modals/ConfirmModal';

const ModalContext = createContext();

export const useModal = () => {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error('useModal must be used within ModalProvider');
  }
  return context;
};

export const ModalProvider = ({ children }) => {
  const [alertConfig, setAlertConfig] = useState(null);
  
  const [confirmConfig, setConfirmConfig] = useState(null);

  const showAlert = (message, title = 'تنبيه', type = 'info') => {
    return new Promise((resolve) => {
      setAlertConfig({
        message,
        title,
        type,
        onClose: () => {
          setAlertConfig(null);
          resolve();
        }
      });
    });
  };

  const showConfirm = (message, title = 'تأكيد', confirmButtonClass = 'btn-primary') => {
    return new Promise((resolve) => {
      setConfirmConfig({
        message,
        title,
        confirmButtonClass,
        onConfirm: () => {
          setConfirmConfig(null);
          resolve(true);
        },
        onClose: () => {
          setConfirmConfig(null);
          resolve(false);
        }
      });
    });
  };

  const showSuccess = (message, title = 'نجاح') => {
    return showAlert(message, title, 'success');
  };

  const showError = (message, title = 'خطأ') => {
    return showAlert(message, title, 'error');
  };

  const showWarning = (message, title = 'تحذير') => {
    return showAlert(message, title, 'warning');
  };

  const showInfo = (message, title = 'معلومة') => {
    return showAlert(message, title, 'info');
  };

  const showDeleteConfirm = (message = 'هل أنت متأكد من حذف هذا العنصر؟') => {
    return showConfirm(message, 'تأكيد الحذف', 'btn-danger');
  };

  const value = {
    showAlert,
    showConfirm,
    showSuccess,
    showError,
    showWarning,
    showInfo,
    showDeleteConfirm
  };

  return (
    <ModalContext.Provider value={value}>
      {children}
      
      {alertConfig && (
        <AlertModal
          isOpen={true}
          onClose={alertConfig.onClose}
          title={alertConfig.title}
          message={alertConfig.message}
          type={alertConfig.type}
        />
      )}
      
      {confirmConfig && (
        <ConfirmModal
          isOpen={true}
          onClose={confirmConfig.onClose}
          onConfirm={confirmConfig.onConfirm}
          title={confirmConfig.title}
          message={confirmConfig.message}
          confirmButtonClass={confirmConfig.confirmButtonClass}
        />
      )}
    </ModalContext.Provider>
  );
};
