<?php

use App\Http\Controllers\Auth\AuthController;
use App\Http\Controllers\Platform;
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

    Route::middleware('auth:sanctum')->group(function () {
        Route::post('auth/logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);

        // ---------------- Platform (Super Admin) ----------------
        Route::prefix('platform')->middleware('user.type:platform')->group(function () {
            Route::get('dashboard', Platform\DashboardController::class);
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
            Route::post('users/{user}/revoke-sessions', [Platform\UserController::class, 'revokeSessions']);
            Route::get('login-activity', [Platform\UserController::class, 'loginActivity']);

            Route::get('support-tickets', [Platform\SupportController::class, 'index']);
            Route::get('support-tickets/{ticket}', [Platform\SupportController::class, 'show']);
            Route::patch('support-tickets/{ticket}', [Platform\SupportController::class, 'update']);
            Route::post('support-tickets/{ticket}/replies', [Platform\SupportController::class, 'reply']);

            Route::get('audit-logs', [Platform\SupportController::class, 'auditLogs']);
        });

        // ---------------- Organization (tenant) ----------------
        Route::middleware(['user.type:staff', 'tenant'])->group(function () {
            Route::get('dashboard', Tenant\DashboardController::class);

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

            Route::get('support-tickets', [Tenant\SupportTicketController::class, 'index']);
            Route::post('support-tickets', [Tenant\SupportTicketController::class, 'store']);
            Route::get('support-tickets/{ticket}', [Tenant\SupportTicketController::class, 'show']);
            Route::post('support-tickets/{ticket}/replies', [Tenant\SupportTicketController::class, 'reply']);

            Route::middleware('module:patients')->group(function () {
                Route::apiResource('patients', Tenant\PatientController::class);
            });

            Route::middleware('module:appointments')->group(function () {
                Route::get('doctors', [Tenant\AppointmentController::class, 'doctors']);
                Route::get('appointments/availability', [Tenant\AppointmentController::class, 'availability']);
                Route::get('appointments', [Tenant\AppointmentController::class, 'index']);
                Route::post('appointments', [Tenant\AppointmentController::class, 'store']);
                Route::get('appointments/{appointment}', [Tenant\AppointmentController::class, 'show']);
                Route::patch('appointments/{appointment}', [Tenant\AppointmentController::class, 'update']);
                Route::post('appointments/{appointment}/status', [Tenant\AppointmentController::class, 'changeStatus']);
            });

            Route::middleware('module:billing')->group(function () {
                Route::get('services', [Tenant\ServiceController::class, 'index']);
                Route::post('services', [Tenant\ServiceController::class, 'store']);
                Route::patch('services/{service}', [Tenant\ServiceController::class, 'update']);
                Route::delete('services/{service}', [Tenant\ServiceController::class, 'destroy']);

                Route::get('invoices', [Tenant\BillingController::class, 'invoices']);
                Route::post('invoices', [Tenant\BillingController::class, 'storeInvoice']);
                Route::get('invoices/{invoice}', [Tenant\BillingController::class, 'showInvoice']);
                Route::post('invoices/{invoice}/void', [Tenant\BillingController::class, 'voidInvoice']);

                Route::get('payments', [Tenant\BillingController::class, 'payments']);
                Route::post('payments', [Tenant\BillingController::class, 'storePayment']);
                Route::get('payments/{payment}', [Tenant\BillingController::class, 'showPayment']);
                Route::post('payments/{payment}/void', [Tenant\BillingController::class, 'voidPayment']);

                Route::get('patients/{patient}/account', [Tenant\BillingController::class, 'patientAccount']);
                Route::get('patients/{patient}/statement', [Tenant\BillingController::class, 'patientStatement']);
                Route::get('patients/{patient}/unbilled-procedures', [Tenant\DentalController::class, 'unbilled']);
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
