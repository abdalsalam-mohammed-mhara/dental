<?php

use App\Http\Controllers\Auth\AccountController;
use App\Http\Controllers\Auth\AuthController;
use App\Http\Controllers\Auth\PasswordResetController;
use App\Http\Controllers\Platform;
use App\Http\Controllers\Portal;
use App\Http\Controllers\Tenant;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API v1
|--------------------------------------------------------------------------
| /api/v1/auth/*      shared login for web + future Flutter apps
| /api/v1/platform/*  SaaS operator (super admin) — user_type=platform only
| /api/v1/*           organization (tenant) API — user_type=staff, tenant resolved from the user
*/

Route::prefix('v1')->group(function () {
    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:login');
    Route::post('auth/two-factor', [AuthController::class, 'twoFactorLogin'])->middleware('throttle:login');
    Route::post('auth/forgot-password', [PasswordResetController::class, 'send'])->middleware('throttle:login');
    Route::post('auth/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:login');
    Route::get('auth/portal/invite', [AuthController::class, 'portalInvite'])->middleware('throttle:login');
    Route::post('auth/portal/activate', [AuthController::class, 'portalActivate'])->middleware('throttle:login');
    Route::get('public/logos/{uuid}', [Tenant\SettingsController::class, 'logo'])->whereUuid('uuid')->middleware('throttle:60,1');

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
        Route::post('client-errors', [Platform\SystemController::class, 'report'])->middleware('throttle:10,1');

        // The signed-in person's own security, whatever the account type.
        Route::prefix('account')->group(function () {
            Route::get('two-factor', [AccountController::class, 'twoFactor']);
            Route::get('sessions', [AccountController::class, 'sessions']);
            Route::delete('sessions/{id}', [AccountController::class, 'revokeSession'])->whereNumber('id');
            Route::middleware('throttle:login')->group(function () {
                Route::post('password', [AccountController::class, 'changePassword']);
                Route::post('two-factor/setup', [AccountController::class, 'setupTwoFactor']);
                Route::post('two-factor/confirm', [AccountController::class, 'confirmTwoFactor']);
                Route::post('two-factor/disable', [AccountController::class, 'disableTwoFactor']);
                Route::post('two-factor/recovery-codes', [AccountController::class, 'recoveryCodes']);
            });
        });

        // ---------------- Platform (Super Admin) ----------------
        Route::prefix('platform')->middleware('user.type:platform')->group(function () {
            Route::get('dashboard', Platform\DashboardController::class);
            Route::get('system', [Platform\SystemController::class, 'index']);
            Route::post('system/errors/{error}/resolve', [Platform\SystemController::class, 'resolve']);
            Route::get('catalog', [Platform\CatalogController::class, 'index']);
            Route::patch('organization-types/{type}', [Platform\CatalogController::class, 'updateType']);

            Route::get('organizations', [Platform\OrganizationController::class, 'index']);
            Route::post('organizations', [Platform\OrganizationController::class, 'store']);
            Route::get('organizations/{organization}', [Platform\OrganizationController::class, 'show']);
            Route::patch('organizations/{organization}', [Platform\OrganizationController::class, 'update']);
            Route::post('organizations/{organization}/suspend', [Platform\OrganizationController::class, 'suspend']);
            Route::post('organizations/{organization}/activate', [Platform\OrganizationController::class, 'activate']);
            Route::post('organizations/{organization}/subscriptions', [Platform\OrganizationController::class, 'subscribe']);
            Route::patch('organizations/{organization}/subscription', [Platform\OrganizationController::class, 'changeEndDate']);
            Route::put('organizations/{organization}/modules', [Platform\OrganizationController::class, 'updateModules']);
            Route::post('organizations/{organization}/payments', [Platform\BillingController::class, 'storePayment']);

            Route::get('plans', [Platform\PlanController::class, 'index']);
            Route::post('plans', [Platform\PlanController::class, 'store']);
            Route::patch('plans/{plan}', [Platform\PlanController::class, 'update']);
            Route::delete('plans/{plan}', [Platform\PlanController::class, 'destroy']);

            Route::get('subscriptions', [Platform\BillingController::class, 'subscriptions']);
            Route::post('subscriptions/{subscription}/cancel', [Platform\BillingController::class, 'cancelSubscription']);
            Route::get('payments', [Platform\BillingController::class, 'payments']);
            Route::post('payments/{payment}/refund', [Platform\BillingController::class, 'refundPayment']);
            Route::get('coupons', [Platform\BillingController::class, 'coupons']);
            Route::post('coupons', [Platform\BillingController::class, 'storeCoupon']);
            Route::patch('coupons/{coupon}', [Platform\BillingController::class, 'updateCoupon']);

            Route::get('users', [Platform\UserController::class, 'index']);
            Route::post('users', [Platform\UserController::class, 'storePlatformUser']);
            Route::patch('users/{user}/active', [Platform\UserController::class, 'setActive']);
            Route::post('users/{user}/password-reset', [Platform\UserController::class, 'sendPasswordReset']);
            Route::post('users/{user}/reset-two-factor', [Platform\UserController::class, 'resetTwoFactor']);
            Route::post('users/{user}/revoke-sessions', [Platform\UserController::class, 'revokeSessions']);
            Route::get('login-activity', [Platform\UserController::class, 'loginActivity']);

            Route::get('support-tickets', [Platform\SupportController::class, 'index']);
            Route::get('support-tickets/{ticket}', [Platform\SupportController::class, 'show']);
            Route::patch('support-tickets/{ticket}', [Platform\SupportController::class, 'update']);
            Route::post('support-tickets/{ticket}/replies', [Platform\SupportController::class, 'reply']);

            Route::get('audit-logs', [Platform\SupportController::class, 'auditLogs']);
        });

        // ---------------- Organization (tenant) ----------------
        // ---------------- Patient app (own file only) ----------------
        Route::prefix('portal')->middleware(['user.type:patient', 'tenant'])->group(function () {
            Route::get('overview', [Portal\PortalController::class, 'overview']);
            Route::get('appointments', [Portal\PortalController::class, 'appointments']);
            Route::post('appointments/{id}/cancel', [Portal\PortalController::class, 'cancelAppointment'])->whereNumber('id');
            Route::get('booking', [Portal\BookingController::class, 'options']);
            Route::get('booking/slots', [Portal\BookingController::class, 'slots']);
            Route::post('appointments', [Portal\BookingController::class, 'store'])->middleware('throttle:10,1');
            Route::get('invoices', [Portal\PortalController::class, 'invoices']);
            Route::get('invoices/{id}', [Portal\PortalController::class, 'invoice'])->whereNumber('id');
            Route::get('invoices/{id}/pdf', [Portal\PortalController::class, 'invoicePdf'])->whereNumber('id');
            Route::get('payments', [Portal\PortalController::class, 'payments']);
            Route::get('lab-results', [Portal\PortalController::class, 'labResults']);
            Route::get('prescriptions', [Portal\PortalController::class, 'prescriptions']);
            Route::post('password', [Portal\PortalController::class, 'changePassword'])->middleware('throttle:login');
            Route::get('record-sharing', [Portal\PortalController::class, 'recordSharing']);
            Route::put('record-sharing', [Portal\PortalController::class, 'updateRecordSharing']);
        });

        Route::middleware(['user.type:staff', 'tenant'])->group(function () {
            Route::get('dashboard', Tenant\DashboardController::class);

            Route::get('settings', [Tenant\SettingsController::class, 'show']);
            Route::patch('settings', [Tenant\SettingsController::class, 'update']);
            Route::post('settings/logo', [Tenant\SettingsController::class, 'uploadLogo']);
            Route::delete('settings/logo', [Tenant\SettingsController::class, 'deleteLogo']);

            Route::get('branches', [Tenant\BranchController::class, 'index']);
            Route::post('branches', [Tenant\BranchController::class, 'store']);
            Route::patch('branches/{branch}', [Tenant\BranchController::class, 'update']);

            Route::get('roles', [Tenant\RoleController::class, 'index']);
            Route::post('roles', [Tenant\RoleController::class, 'store']);
            Route::patch('roles/{role}', [Tenant\RoleController::class, 'update']);
            Route::delete('roles/{role}', [Tenant\RoleController::class, 'destroy']);

            Route::get('staff', [Tenant\StaffController::class, 'index']);
            Route::post('staff', [Tenant\StaffController::class, 'store']);
            Route::patch('staff/{staff}', [Tenant\StaffController::class, 'update']);

            Route::get('audit-logs', [Tenant\AuditLogController::class, 'index']);

            Route::get('support-tickets', [Tenant\SupportTicketController::class, 'index']);
            Route::post('support-tickets', [Tenant\SupportTicketController::class, 'store']);
            Route::get('support-tickets/{ticket}', [Tenant\SupportTicketController::class, 'show']);
            Route::post('support-tickets/{ticket}/replies', [Tenant\SupportTicketController::class, 'reply']);

            Route::middleware('module:patients')->group(function () {
                Route::apiResource('patients', Tenant\PatientController::class);
                Route::get('patients/{patient}/attachments', [Tenant\AttachmentController::class, 'index']);
                Route::post('patients/{patient}/attachments', [Tenant\AttachmentController::class, 'store']);
                Route::get('attachments/{attachment}/file', [Tenant\AttachmentController::class, 'file']);
                Route::delete('attachments/{attachment}', [Tenant\AttachmentController::class, 'destroy']);

                Route::get('consent-templates', [Tenant\ConsentController::class, 'templates']);
                Route::post('consent-templates', [Tenant\ConsentController::class, 'storeTemplate']);
                Route::post('consent-templates/starters', [Tenant\ConsentController::class, 'starters']);
                Route::patch('consent-templates/{template}', [Tenant\ConsentController::class, 'updateTemplate']);
                Route::get('patients/{patient}/consents', [Tenant\ConsentController::class, 'index']);
                Route::post('patients/{patient}/consents', [Tenant\ConsentController::class, 'store']);
                Route::post('patients/{patient}/consents/preview', [Tenant\ConsentController::class, 'preview']);
                Route::get('consents/{consent}', [Tenant\ConsentController::class, 'show']);
                Route::get('consents/{consent}/pdf', [Tenant\PdfController::class, 'consent']);
                Route::post('consents/{consent}/revoke', [Tenant\ConsentController::class, 'revoke']);

                Route::get('patients/{patient}/access-log', [Tenant\AuditLogController::class, 'patient']);
                Route::get('patients/{patient}/portal', [Tenant\PatientPortalController::class, 'show']);
                Route::post('patients/{patient}/portal/invite', [Tenant\PatientPortalController::class, 'invite']);
                Route::post('patients/{patient}/portal/revoke', [Tenant\PatientPortalController::class, 'revoke']);
            });

            Route::middleware('module:appointments')->group(function () {
                Route::get('doctors', [Tenant\AppointmentController::class, 'doctors']);
                Route::get('appointments/availability', [Tenant\AppointmentController::class, 'availability']);
                Route::get('appointments', [Tenant\AppointmentController::class, 'index']);
                Route::post('appointments', [Tenant\AppointmentController::class, 'store']);
                Route::get('appointments/{appointment}', [Tenant\AppointmentController::class, 'show']);
                Route::patch('appointments/{appointment}', [Tenant\AppointmentController::class, 'update']);
                Route::post('appointments/{appointment}/status', [Tenant\AppointmentController::class, 'changeStatus']);
                Route::get('appointments/{appointment}/reminder-text', [Tenant\WaitlistController::class, 'reminderText']);
                Route::get('reminders', [Tenant\WaitlistController::class, 'reminders']);
                Route::get('waitlist', [Tenant\WaitlistController::class, 'index']);
                Route::post('waitlist', [Tenant\WaitlistController::class, 'store']);
                Route::post('waitlist/{entry}/book', [Tenant\WaitlistController::class, 'book']);
                Route::post('waitlist/{entry}/cancel', [Tenant\WaitlistController::class, 'cancel']);
                // Session timer: the doctor starts and finishes the visit from his app.
                Route::post('appointments/{appointment}/start', [Tenant\AppointmentController::class, 'start']);
                Route::post('appointments/{appointment}/finish', [Tenant\AppointmentController::class, 'finish']);
            });

            // In-app notifications (the bell) and the doctor's own patients.
            Route::get('notifications', [Tenant\NotificationController::class, 'index']);
            Route::post('notifications/read-all', [Tenant\NotificationController::class, 'readAll']);
            Route::post('notifications/{id}/read', [Tenant\NotificationController::class, 'read'])->whereNumber('id');
            Route::get('my-patients', [Tenant\DoctorPatientsController::class, 'index'])->middleware('module:patients');
            Route::get('patients/{patient}/record-sharing', [Tenant\DoctorPatientsController::class, 'sharing'])->middleware('module:patients');
            Route::put('patients/{patient}/record-sharing', [Tenant\DoctorPatientsController::class, 'updateSharing'])->middleware('module:patients');

            Route::middleware('module:billing')->group(function () {
                Route::get('services', [Tenant\ServiceController::class, 'index']);
                Route::post('services', [Tenant\ServiceController::class, 'store']);
                Route::patch('services/{service}', [Tenant\ServiceController::class, 'update']);
                Route::delete('services/{service}', [Tenant\ServiceController::class, 'destroy']);

                Route::get('invoices', [Tenant\BillingController::class, 'invoices']);
                Route::post('invoices', [Tenant\BillingController::class, 'storeInvoice']);
                Route::get('invoices/{invoice}', [Tenant\BillingController::class, 'showInvoice']);
                Route::get('invoices/{invoice}/pdf', [Tenant\PdfController::class, 'invoice']);
                Route::post('invoices/{invoice}/void', [Tenant\BillingController::class, 'voidInvoice']);
                Route::post('invoices/{invoice}/transfer', [Tenant\BillingController::class, 'transferInvoice']);

                Route::get('payments', [Tenant\BillingController::class, 'payments']);
                Route::post('payments', [Tenant\BillingController::class, 'storePayment']);
                Route::get('payments/{payment}', [Tenant\BillingController::class, 'showPayment']);
                Route::get('payments/{payment}/pdf', [Tenant\PdfController::class, 'receipt']);
                Route::post('payments/{payment}/void', [Tenant\BillingController::class, 'voidPayment']);

                Route::get('patients/{patient}/account', [Tenant\BillingController::class, 'patientAccount']);
                Route::get('patients/{patient}/statement', [Tenant\BillingController::class, 'patientStatement']);
                Route::get('patients/{patient}/statement/pdf', [Tenant\PdfController::class, 'statement']);
                Route::get('patients/{patient}/unbilled-procedures', [Tenant\DentalController::class, 'unbilled']);

                // Reception desk: services/products grid, doctor notices and one-step checkout.
                Route::get('reception/catalog', [Tenant\ReceptionController::class, 'catalog']);
                Route::get('reception/notices', [Tenant\ReceptionController::class, 'notices']);
                Route::post('reception/checkout', [Tenant\ReceptionController::class, 'checkout']);
                Route::get('reception/board', [Tenant\ReceptionController::class, 'board']);

                // Doctor work orders (services on teeth + materials) sent to the desk.
                Route::get('visit-orders/catalog', [Tenant\VisitOrderController::class, 'catalog']);
                Route::get('visit-orders', [Tenant\VisitOrderController::class, 'index']);
                Route::post('visit-orders', [Tenant\VisitOrderController::class, 'store']);
                Route::get('visit-orders/{order}', [Tenant\VisitOrderController::class, 'show']);
                Route::post('visit-orders/{order}/cancel', [Tenant\VisitOrderController::class, 'cancel']);
            });

            Route::middleware('module:finance')->group(function () {
                Route::get('cash-accounts', [Tenant\FinanceController::class, 'accounts']);
                Route::post('cash-accounts', [Tenant\FinanceController::class, 'storeAccount']);
                Route::patch('cash-accounts/{account}', [Tenant\FinanceController::class, 'updateAccount']);
                Route::get('cash-accounts/{account}/statement', [Tenant\FinanceController::class, 'accountStatement']);
                Route::post('cash-accounts/{account}/movements', [Tenant\FinanceController::class, 'storeMovement']);
                Route::post('cash-transfers', [Tenant\FinanceController::class, 'transfer']);
                Route::post('cash-movements/{movement}/void', [Tenant\FinanceController::class, 'voidMovement']);

                Route::get('expenses', [Tenant\FinanceController::class, 'expenses']);
                Route::get('expense-categories', [Tenant\FinanceController::class, 'expenseCategories']);
                Route::post('expenses', [Tenant\FinanceController::class, 'storeExpense']);
                Route::post('expenses/{expense}/void', [Tenant\FinanceController::class, 'voidExpense']);

                Route::get('reports/financial', [Tenant\FinanceController::class, 'report']);
                Route::get('reports/commissions', [Tenant\FinanceController::class, 'commissions']);
                Route::get('reports/details', [Tenant\FinanceController::class, 'details']);
                Route::get('commissions/doctors/{doctor}', [Tenant\FinanceController::class, 'doctorFile'])->whereNumber('doctor');
                Route::post('commissions/doctors/{doctor}/payouts', [Tenant\FinanceController::class, 'payCommission'])->whereNumber('doctor');
            });

            // Readable from the expense form too (finance); permissions decide who sees it.
            Route::get('suppliers', [Tenant\InventoryController::class, 'suppliers']);

            Route::middleware('module:inventory')->group(function () {
                Route::post('suppliers', [Tenant\InventoryController::class, 'storeSupplier']);
                Route::patch('suppliers/{supplier}', [Tenant\InventoryController::class, 'updateSupplier']);

                Route::get('inventory-items', [Tenant\InventoryController::class, 'items']);
                // Products the cashier can put on an invoice (needs invoices.create, not inventory.view).
                Route::get('sellable-products', [Tenant\InventoryController::class, 'sellable']);
                Route::get('inventory-categories', [Tenant\InventoryController::class, 'categories']);
                Route::post('inventory-items', [Tenant\InventoryController::class, 'storeItem']);
                Route::patch('inventory-items/{item}', [Tenant\InventoryController::class, 'updateItem']);
                Route::get('stock-movements', [Tenant\InventoryController::class, 'movements']);
                Route::post('inventory-items/{item}/movements', [Tenant\InventoryController::class, 'storeMovement']);
            });

            Route::middleware('module:insurance')->group(function () {
                Route::get('insurance-companies', [Tenant\InsuranceController::class, 'companies']);
                Route::post('insurance-companies', [Tenant\InsuranceController::class, 'storeCompany']);
                Route::patch('insurance-companies/{company}', [Tenant\InsuranceController::class, 'updateCompany']);

                Route::get('patients/{patient}/insurances', [Tenant\InsuranceController::class, 'policies']);
                Route::post('patients/{patient}/insurances', [Tenant\InsuranceController::class, 'storePolicy']);
                Route::patch('patient-insurances/{policy}', [Tenant\InsuranceController::class, 'updatePolicy']);

                Route::get('insurance-claims', [Tenant\InsuranceController::class, 'claims']);
                Route::post('insurance-claims', [Tenant\InsuranceController::class, 'store']);
                Route::get('insurance-claims/{claim}', [Tenant\InsuranceController::class, 'showClaim']);
                Route::post('insurance-claims/{claim}/submit', [Tenant\InsuranceController::class, 'submit']);
                Route::post('insurance-claims/{claim}/respond', [Tenant\InsuranceController::class, 'respond']);
                Route::post('insurance-claims/{claim}/payments', [Tenant\InsuranceController::class, 'pay']);
                Route::post('insurance-claims/{claim}/settle', [Tenant\InsuranceController::class, 'settle']);
                Route::post('insurance-claims/{claim}/unsettle', [Tenant\InsuranceController::class, 'unsettle']);
                Route::post('insurance-claims/{claim}/cancel', [Tenant\InsuranceController::class, 'cancel']);
            });

            Route::middleware('module:pharmacy')->group(function () {
                Route::get('medicines', [Tenant\PharmacyController::class, 'medicines']);
                Route::get('prescriptions', [Tenant\PharmacyController::class, 'index']);
                Route::get('prescriptions/{prescription}', [Tenant\PharmacyController::class, 'show']);
                Route::get('prescriptions/{prescription}/pdf', [Tenant\PdfController::class, 'prescription']);
                Route::get('patients/{patient}/prescriptions', [Tenant\PharmacyController::class, 'patientPrescriptions']);
                Route::post('patients/{patient}/prescriptions', [Tenant\PharmacyController::class, 'store']);
                Route::post('prescriptions/{prescription}/dispense', [Tenant\PharmacyController::class, 'dispense']);
                Route::post('prescriptions/{prescription}/cancel', [Tenant\PharmacyController::class, 'cancel']);
            });

            Route::middleware('module:physiotherapy')->group(function () {
                Route::get('physio-courses', [Tenant\TherapyController::class, 'index'])->defaults('kind', 'physio');
                Route::get('physio-courses/{course}', [Tenant\TherapyController::class, 'show'])->defaults('kind', 'physio');
                Route::get('patients/{patient}/physio-courses', [Tenant\TherapyController::class, 'patientCourses'])->defaults('kind', 'physio');
                Route::post('patients/{patient}/physio-courses', [Tenant\TherapyController::class, 'store'])->defaults('kind', 'physio');
                Route::post('physio-courses/{course}/sessions', [Tenant\TherapyController::class, 'recordSession'])->defaults('kind', 'physio');
                Route::post('physio-courses/{course}/sessions/{session}/void', [Tenant\TherapyController::class, 'voidSession'])->defaults('kind', 'physio')->whereNumber('session');
                Route::post('physio-courses/{course}/cancel', [Tenant\TherapyController::class, 'cancel'])->defaults('kind', 'physio');
                Route::post('physio-courses/{course}/bill', [Tenant\TherapyController::class, 'bill'])->defaults('kind', 'physio');
            });

            Route::middleware('module:aesthetics')->group(function () {
                Route::get('aesthetic-courses', [Tenant\TherapyController::class, 'index'])->defaults('kind', 'aesthetic');
                Route::get('aesthetic-courses/{course}', [Tenant\TherapyController::class, 'show'])->defaults('kind', 'aesthetic');
                Route::get('patients/{patient}/aesthetic-courses', [Tenant\TherapyController::class, 'patientCourses'])->defaults('kind', 'aesthetic');
                Route::post('patients/{patient}/aesthetic-courses', [Tenant\TherapyController::class, 'store'])->defaults('kind', 'aesthetic');
                Route::post('aesthetic-courses/{course}/sessions', [Tenant\TherapyController::class, 'recordSession'])->defaults('kind', 'aesthetic');
                Route::post('aesthetic-courses/{course}/sessions/{session}/void', [Tenant\TherapyController::class, 'voidSession'])->defaults('kind', 'aesthetic')->whereNumber('session');
                Route::post('aesthetic-courses/{course}/cancel', [Tenant\TherapyController::class, 'cancel'])->defaults('kind', 'aesthetic');
                Route::post('aesthetic-courses/{course}/bill', [Tenant\TherapyController::class, 'bill'])->defaults('kind', 'aesthetic');
            });

            Route::middleware('module:inpatient')->group(function () {
                Route::get('wards', [Tenant\InpatientController::class, 'board']);
                Route::post('wards', [Tenant\InpatientController::class, 'storeWard']);
                Route::patch('wards/{ward}', [Tenant\InpatientController::class, 'updateWard']);
                Route::post('wards/{ward}/beds', [Tenant\InpatientController::class, 'storeBed']);
                Route::patch('beds/{bed}', [Tenant\InpatientController::class, 'updateBed']);
                Route::get('admissions', [Tenant\InpatientController::class, 'index']);
                Route::get('admissions/{admission}', [Tenant\InpatientController::class, 'show']);
                Route::get('patients/{patient}/admissions', [Tenant\InpatientController::class, 'patientAdmissions']);
                Route::post('patients/{patient}/admissions', [Tenant\InpatientController::class, 'store']);
                Route::post('admissions/{admission}/transfer', [Tenant\InpatientController::class, 'transfer']);
                Route::post('admissions/{admission}/discharge', [Tenant\InpatientController::class, 'discharge']);
                Route::post('admissions/{admission}/cancel', [Tenant\InpatientController::class, 'cancel']);
                Route::post('admissions/{admission}/notes', [Tenant\InpatientController::class, 'addNote']);
                Route::post('admissions/{admission}/bill', [Tenant\InpatientController::class, 'bill']);
            });

            Route::middleware('module:laboratory')->group(function () {
                Route::get('lab-tests', [Tenant\LabController::class, 'tests']);
                Route::post('lab-tests', [Tenant\LabController::class, 'storeTest']);
                Route::patch('lab-tests/{test}', [Tenant\LabController::class, 'updateTest']);

                Route::get('lab-orders', [Tenant\LabController::class, 'orders']);
                Route::get('lab-orders/{order}', [Tenant\LabController::class, 'show']);
                Route::get('patients/{patient}/lab-orders', [Tenant\LabController::class, 'patientOrders']);
                Route::post('patients/{patient}/lab-orders', [Tenant\LabController::class, 'store']);
                Route::post('lab-orders/{order}/collect', [Tenant\LabController::class, 'collect']);
                Route::put('lab-orders/{order}/results', [Tenant\LabController::class, 'saveResults']);
                Route::post('lab-orders/{order}/complete', [Tenant\LabController::class, 'complete']);
                Route::post('lab-orders/{order}/items/{item}/amend', [Tenant\LabController::class, 'amend'])->whereNumber('item');
                Route::post('lab-orders/{order}/cancel', [Tenant\LabController::class, 'cancel']);
                Route::post('lab-orders/{order}/bill', [Tenant\LabController::class, 'bill']);
            });

            Route::middleware('module:dental_chart')->group(function () {
                Route::get('patients/{patient}/dental-chart', [Tenant\DentalController::class, 'chart']);
                Route::post('patients/{patient}/dental-chart', [Tenant\DentalController::class, 'storeFinding']);
                Route::post('dental-chart/{entry}/resolve', [Tenant\DentalController::class, 'resolveFinding']);
                Route::post('dental-chart/{entry}/void', [Tenant\DentalController::class, 'voidFinding']);

                Route::get('patients/{patient}/treatment-plans', [Tenant\DentalController::class, 'plans']);
                Route::post('patients/{patient}/treatment-plans', [Tenant\DentalController::class, 'storePlan']);
                Route::get('treatment-plans/{plan}', [Tenant\DentalController::class, 'showPlan']);
                Route::patch('treatment-plans/{plan}', [Tenant\DentalController::class, 'updatePlan']);
                Route::post('treatment-plans/{plan}/accept', [Tenant\DentalController::class, 'acceptPlan']);
                Route::post('treatment-plans/{plan}/cancel', [Tenant\DentalController::class, 'cancelPlan']);
                Route::post('treatment-plans/{plan}/items', [Tenant\DentalController::class, 'storeItem']);
                Route::patch('treatment-plan-items/{item}', [Tenant\DentalController::class, 'updateItem']);
                Route::delete('treatment-plan-items/{item}', [Tenant\DentalController::class, 'destroyItem']);
                Route::post('treatment-plan-items/{item}/complete', [Tenant\DentalController::class, 'completeItem']);
                Route::post('treatment-plan-items/{item}/cancel', [Tenant\DentalController::class, 'cancelItem']);
            });
        });
    });
});
