<?php

namespace App\Http\Controllers\Platform;

use App\Http\Controllers\Controller;
use App\Models\Module;
use App\Models\OrganizationType;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Organization types and their default modules (what each type of institution gets). */
class CatalogController extends Controller
{
    public function index(): JsonResponse
    {
        $this->authorize('platform.organizations.view');

        return response()->json([
            'types' => OrganizationType::with('modules:id,code')->orderBy('sort_order')->get()
                ->map(fn ($t) => [...$t->only(['id', 'code', 'name_ar', 'name_en', 'icon', 'is_active']), 'modules' => $t->modules->pluck('code')]),
            'modules' => Module::orderBy('sort_order')->get(['id', 'code', 'name_ar', 'name_en', 'category', 'is_core']),
        ]);
    }

    public function updateType(Request $request, OrganizationType $type, AuditLogger $audit): JsonResponse
    {
        $this->authorize('platform.plans.manage');
        $data = $request->validate([
            'name_ar' => ['sometimes', 'string', 'max:100'],
            'name_en' => ['sometimes', 'string', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
            'modules' => ['sometimes', 'array'],
            'modules.*' => ['string', 'exists:modules,code'],
        ]);

        $before = $type->modules()->pluck('code')->all();
        $type->update(collect($data)->except('modules')->all());
        if (isset($data['modules'])) {
            $type->modules()->sync(Module::whereIn('code', $data['modules'])->where('is_core', false)->pluck('id'));
        }
        $audit->log('organization_type.updated', $type, $type->code, ['modules' => $before], ['modules' => $type->modules()->pluck('code')->all()]);

        return response()->json(['data' => $type->load('modules:id,code')]);
    }
}
