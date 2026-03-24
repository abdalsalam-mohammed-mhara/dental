// components/shared/ProPageHeader.js
import React from 'react';

const ProPageHeader = ({ icon, title, subtitle, children }) => {
  return (
    <div className="pro-page-header">
      <div className="header-content">
        <div className="header-main">
          <h1 className="header-title">
            {icon && <i className={icon}></i>}
            {title}
          </h1>
          {subtitle && <p className="header-subtitle">{subtitle}</p>}
        </div>
        {children && <div className="header-actions">{children}</div>}
      </div>

      <style jsx>{`
        .pro-page-header {
          margin-bottom: 2rem;
        }

        .header-content {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 1rem;
        }

        .header-main {
          flex: 1;
        }

        .header-title {
          font-size: 2rem;
          font-weight: 700;
          color: var(--gray-800);
          margin: 0;
          display: flex;
          align-items: center;
          gap: 0.75rem;
        }

        .header-title i {
          color: var(--primary-orange);
          font-size: 1.75rem;
        }

        .header-subtitle {
          color: var(--gray-500);
          margin: 0.5rem 0 0 0;
          font-size: 0.95rem;
        }

        .header-actions {
          display: flex;
          gap: 0.75rem;
          flex-wrap: wrap;
        }

        @media (max-width: 768px) {
          .header-title {
            font-size: 1.5rem;
          }

          .header-title i {
            font-size: 1.4rem;
          }

          .header-subtitle {
            font-size: 0.85rem;
          }

          .header-actions {
            width: 100%;
          }
        }

        @media (max-width: 480px) {
          .header-title {
            font-size: 1.3rem;
          }

          .header-content {
            flex-direction: column;
            align-items: flex-start;
          }
        }
      `}</style>
    </div>
  );
};

export default ProPageHeader;
