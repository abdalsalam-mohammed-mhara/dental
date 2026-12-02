<?php

namespace Database\Seeders;

use App\Models\Module;
use App\Models\OrganizationType;
use Illuminate\Database\Seeder;

/**
 * Organization types and feature modules. Idempotent: safe to re-run after adding entries.
 */
class CatalogSeeder extends Seeder
{
    /** code => [ar, en, category, is_core] */
    public const MODULES = [
        'core' => ['الأساسيات', 'Core', 'core', true],
        'patients' => ['المرضى والملفات الطبية', 'Patients & records', 'core', true],
        'appointments' => ['المواعيد', 'Appointments', 'core', true],
        'billing' => ['الفواتير والمدفوعات', 'Billing & payments', 'core', true],
        'finance' => ['المصروفات والحسابات', 'Expenses & accounts', 'financial', false],
        'insurance' => ['التأمين الصحي', 'Insurance', 'financial', false],
        'inventory' => ['المخزون والموردون', 'Inventory & suppliers', 'operations', false],
        'assets' => ['الأصول والصيانة', 'Assets & maintenance', 'operations', false],
        'dental_chart' => ['مخطط الأسنان وخطط العلاج', 'Dental chart', 'specialty', false],
        'aesthetics' => ['جلسات وباقات التجميل', 'Aesthetic sessions', 'specialty', false],
        'inpatient' => ['الإقامة والأقسام والأسرّة', 'Inpatient, wards & beds', 'specialty', false],
        'laboratory' => ['المختبر والتحاليل', 'Laboratory', 'specialty', false],
        'pharmacy' => ['الصيدلية الداخلية', 'Pharmacy', 'specialty', false],
        'physiotherapy' => ['العلاج الطبيعي', 'Physiotherapy', 'specialty', false],
    ];

    /** code => [ar, en, icon, non-core modules] */
    public const TYPES = [
        'dental_clinic' => ['عيادة أسنان', 'Dental clinic', 'tooth', ['finance', 'insurance', 'inventory', 'assets', 'dental_chart']],
        'beauty_center' => ['مركز تجميل وجلدية', 'Aesthetics & dermatology center', 'sparkles', ['finance', 'inventory', 'assets', 'aesthetics']],
        'general_clinic' => ['عيادة عامة / تخصصية', 'General / specialty clinic', 'stethoscope', ['finance', 'insurance', 'inventory', 'assets', 'laboratory']],
        'physiotherapy_center' => ['مركز علاج طبيعي', 'Physiotherapy center', 'activity', ['finance', 'insurance', 'inventory', 'assets', 'physiotherapy']],
        'laboratory' => ['مختبر تحاليل', 'Medical laboratory', 'flask', ['finance', 'insurance', 'inventory', 'laboratory']],
        'polyclinic' => ['مصحة / مركز طبي', 'Polyclinic / medical center', 'building', ['finance', 'insurance', 'inventory', 'assets', 'inpatient', 'laboratory', 'pharmacy', 'physiotherapy', 'dental_chart']],
        'hospital' => ['مستشفى', 'Hospital', 'hospital', ['finance', 'insurance', 'inventory', 'assets', 'inpatient', 'laboratory', 'pharmacy', 'physiotherapy', 'dental_chart', 'aesthetics']],
    ];

    public function run(): void
    {
        $sort = 0;
        foreach (self::MODULES as $code => [$ar, $en, $category, $core]) {
            Module::updateOrCreate(['code' => $code], [
                'name_ar' => $ar, 'name_en' => $en, 'category' => $category, 'is_core' => $core, 'sort_order' => $sort++,
            ]);
        }

        $sort = 0;
        foreach (self::TYPES as $code => [$ar, $en, $icon, $modules]) {
            $type = OrganizationType::updateOrCreate(['code' => $code], [
                'name_ar' => $ar, 'name_en' => $en, 'icon' => $icon, 'sort_order' => $sort++,
            ]);
            $type->modules()->sync(Module::whereIn('code', $modules)->pluck('id'));
        }
    }
}
