<?php

/*
|--------------------------------------------------------------------------
| Permission catalog
|--------------------------------------------------------------------------
| Source of truth for permission codes. `php artisan db:seed --class=PermissionSeeder`
| syncs this file into the `permissions` table. Codes are "<area>.<action>".
|
| platform: used only by SaaS operator accounts (user_type = platform)
| tenant:   used only by organization staff (user_type = staff), grouped by module
*/

return [
    'platform' => [
        'platform.dashboard.view' => ['لوحة المنصة', 'Platform dashboard'],
        'platform.organizations.view' => ['عرض المؤسسات', 'View organizations'],
        'platform.organizations.manage' => ['إدارة المؤسسات', 'Manage organizations'],
        'platform.plans.manage' => ['إدارة الباقات', 'Manage plans'],
        'platform.subscriptions.manage' => ['إدارة الاشتراكات والمدفوعات', 'Manage subscriptions & payments'],
        'platform.users.manage' => ['إدارة المستخدمين', 'Manage users'],
        'platform.support.manage' => ['إدارة الدعم الفني', 'Manage support'],
        'platform.audit.view' => ['سجل العمليات', 'View audit logs'],
    ],

    // module_code => [permission_code => [ar, en]]
    'tenant' => [
        'core' => [
            'dashboard.view' => ['لوحة التحكم', 'Dashboard'],
            'branches.manage' => ['إدارة الفروع', 'Manage branches'],
            'branches.all' => ['الوصول إلى كل الفروع', 'Access all branches'],
            'staff.view' => ['عرض الموظفين', 'View staff'],
            'staff.manage' => ['إدارة الموظفين', 'Manage staff'],
            'roles.manage' => ['إدارة الأدوار والصلاحيات', 'Manage roles'],
            'settings.manage' => ['إعدادات المؤسسة', 'Organization settings'],
            'audit.view' => ['سجل العمليات', 'Audit log'],
            'support.create' => ['طلبات الدعم الفني', 'Support tickets'],
        ],
        'patients' => [
            'patients.view' => ['عرض المرضى', 'View patients'],
            'patients.create' => ['إضافة مريض', 'Create patients'],
            'patients.update' => ['تعديل بيانات المريض', 'Update patients'],
            'patients.delete' => ['حذف مريض', 'Delete patients'],
            'medical_records.view_own' => ['الملفات الطبية لمرضاه', 'Own patients medical records'],
            'medical_records.view_all' => ['كل الملفات الطبية', 'All medical records'],
            'medical_records.write' => ['كتابة الملاحظات الطبية', 'Write medical records'],
            'attachments.view' => ['عرض مرفقات المريض', 'View patient files'],
            'attachments.manage' => ['رفع مرفقات المريض', 'Upload patient files'],
            'consents.manage' => ['إقرارات الموافقة', 'Consent forms'],
        ],
        'appointments' => [
            'appointments.view' => ['عرض المواعيد', 'View appointments'],
            'appointments.manage' => ['إدارة المواعيد', 'Manage appointments'],
        ],
        'billing' => [
            'invoices.view' => ['عرض الفواتير', 'View invoices'],
            'invoices.create' => ['إنشاء الفواتير', 'Create invoices'],
            'invoices.void' => ['إلغاء الفواتير', 'Void invoices'],
            'payments.create' => ['تسجيل المدفوعات', 'Record payments'],
            'payments.void' => ['إلغاء الإيصالات', 'Void payments'],
            'services.manage' => ['إدارة الخدمات والأسعار', 'Manage services & prices'],
        ],
        'finance' => [
            'expenses.manage' => ['المصروفات', 'Expenses'],
            'bank_accounts.manage' => ['الحسابات المصرفية', 'Bank accounts'],
            'reports.financial' => ['التقارير المالية', 'Financial reports'],
            'commissions.view_own' => ['عرض عمولته', 'View own commission'],
        ],
        'insurance' => [
            'insurance.manage' => ['شركات التأمين والمطالبات', 'Insurance'],
        ],
        'inventory' => [
            'inventory.view' => ['عرض المخزون', 'View inventory'],
            'inventory.manage' => ['إدارة المخزون', 'Manage inventory'],
            'suppliers.manage' => ['الموردون', 'Suppliers'],
        ],
        'assets' => [
            'assets.manage' => ['الأصول والصيانة', 'Assets & maintenance'],
        ],
        'dental_chart' => [
            'dental_chart.view' => ['عرض مخطط الأسنان وخطط العلاج', 'View dental chart & plans'],
            'dental_chart.manage' => ['تسجيل مخطط الأسنان وخطط العلاج', 'Record dental chart & plans'],
        ],
        'aesthetics' => [
            'aesthetics.manage' => ['جلسات التجميل والباقات', 'Aesthetic sessions'],
        ],
        'inpatient' => [
            'inpatient.view' => ['عرض المرضى المقيمين', 'View admissions'],
            'inpatient.manage' => ['الدخول والخروج والأسرّة', 'Manage admissions & beds'],
            'nursing.write' => ['ملاحظات التمريض', 'Nursing notes'],
        ],
        'laboratory' => [
            'lab.view' => ['عرض طلبات المختبر', 'View lab orders'],
            'lab.manage' => ['إدارة المختبر والنتائج', 'Manage lab & results'],
        ],
        'pharmacy' => [
            'pharmacy.manage' => ['الصيدلية الداخلية', 'Pharmacy'],
            'prescriptions.write' => ['كتابة الوصفات الطبية', 'Write prescriptions'],
        ],
        'physiotherapy' => [
            'physio.manage' => ['خطط وجلسات العلاج الطبيعي', 'Physiotherapy'],
        ],
    ],

    /*
    | Default roles created for every new organization. '*' = every tenant permission
    | of the organization's enabled modules. Organizations can edit these or add custom roles.
    */
    'default_roles' => [
        'org_owner' => ['name' => 'مدير المؤسسة', 'permissions' => ['*']],
        'branch_manager' => ['name' => 'مدير الفرع', 'permissions' => [
            'dashboard.view', 'staff.view', 'patients.view', 'patients.create', 'patients.update',
            'appointments.view', 'appointments.manage', 'invoices.view', 'invoices.create', 'payments.create',
            'expenses.manage', 'reports.financial', 'inventory.view', 'inpatient.view', 'lab.view', 'support.create',
            'attachments.view', 'attachments.manage', 'consents.manage',
        ]],
        'doctor' => ['name' => 'طبيب', 'permissions' => [
            'patients.view', 'medical_records.view_own', 'medical_records.write', 'appointments.view',
            'dental_chart.view', 'dental_chart.manage', 'aesthetics.manage', 'inpatient.view', 'lab.view', 'physio.manage',
            'commissions.view_own', 'prescriptions.write', 'attachments.view', 'attachments.manage', 'consents.manage',
        ]],
        'nurse' => ['name' => 'ممرض', 'permissions' => [
            'patients.view', 'appointments.view', 'inpatient.view', 'nursing.write', 'lab.view', 'attachments.view',
        ]],
        'receptionist' => ['name' => 'موظف استقبال', 'permissions' => [
            'patients.view', 'patients.create', 'patients.update', 'appointments.view', 'appointments.manage',
            'invoices.view', 'invoices.create', 'payments.create', 'attachments.view', 'attachments.manage', 'consents.manage',
        ]],
        'accountant' => ['name' => 'محاسب', 'permissions' => [
            'dashboard.view', 'patients.view', 'invoices.view', 'invoices.create', 'invoices.void', 'payments.create', 'payments.void', 'expenses.manage',
            'bank_accounts.manage', 'reports.financial', 'insurance.manage', 'services.manage',
        ]],
        'inventory_manager' => ['name' => 'مسؤول المخزون', 'permissions' => [
            'inventory.view', 'inventory.manage', 'suppliers.manage', 'assets.manage', 'pharmacy.manage',
        ]],
        'lab_technician' => ['name' => 'فني مختبر', 'permissions' => [
            'patients.view', 'lab.view', 'lab.manage',
        ]],
        'employee' => ['name' => 'موظف', 'permissions' => ['dashboard.view']],
    ],

    'platform_roles' => [
        'super_admin' => ['name' => 'سوبر أدمن', 'permissions' => ['*']],
        'platform_support' => ['name' => 'دعم فني', 'permissions' => [
            'platform.dashboard.view', 'platform.organizations.view', 'platform.support.manage',
        ]],
        'platform_finance' => ['name' => 'مالية المنصة', 'permissions' => [
            'platform.dashboard.view', 'platform.organizations.view', 'platform.subscriptions.manage',
        ]],
    ],
];
