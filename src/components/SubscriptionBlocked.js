import React from 'react';

const SubscriptionBlocked = ({ onLogout, orgData, message }) => {
    return (
        <div style={{
            height: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#f8f9fa',
            direction: 'rtl',
            fontFamily: 'Arial, sans-serif'
        }}>
            <div style={{
                maxWidth: '500px',
                padding: '40px',
                background: 'white',
                borderRadius: '15px',
                boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
                textAlign: 'center'
            }}>
                <div style={{ fontSize: '80px', marginBottom: '20px' }}>⚠️</div>
                <h2 style={{ color: '#e74c3c', marginBottom: '15px' }}>تعذر الدخول إلى النظام</h2>

                <p style={{ color: '#2c3e50', fontSize: '18px', lineHeight: '1.6', marginBottom: '25px' }}>
                    {message || `نعتذر، يبدو أن اشتراك عيادة "${orgData?.name || 'هذه العيادة'}" منتهي أو متوقف حالياً.`}
                    <br />
                    يرجى التواصل مع الإدارة للتفعيل أو التجديد عبر الهاتف:
                    <br />
                    <span style={{ fontWeight: 'bold', fontSize: '24px', color: '#3498db', display: 'block', marginTop: '10px' }}>0920216716</span>
                </p>

                <div style={{ borderTop: '1px solid #eee', paddingTop: '20px', marginBottom: '25px' }}>
                    <div style={{ color: '#7f8c8d', fontSize: '14px' }}>حالة الحساب: <span style={{ color: '#e74c3c', fontWeight: 'bold' }}>{orgData?.isActive === false ? 'معطل يدوياً' : 'اشتراك منتهي'}</span></div>
                </div>

                <button
                    onClick={onLogout}
                    style={{
                        background: '#3498db',
                        color: 'white',
                        border: 'none',
                        padding: '12px 30px',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontSize: '16px',
                        transition: 'background 0.3s'
                    }}
                >
                    العودة لصفحة الدخول
                </button>
            </div>
        </div>
    );
};

export default SubscriptionBlocked;
