<?php

namespace App\Http\Requests\Platform;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PlanRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('platform.plans.manage');
    }

    public function rules(): array
    {
        $creating = $this->isMethod('post');
        $req = $creating ? 'required' : 'sometimes';
        $id = $this->route('plan')?->id;

        return [
            'code' => [$req, 'alpha_dash', 'max:50', Rule::unique('plans', 'code')->ignore($id)],
            'name_ar' => [$req, 'string', 'max:100'],
            'name_en' => [$req, 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:2000'],
            'price' => [$req, 'numeric', 'min:0', 'max:9999999'],
            'currency' => ['sometimes', 'string', 'size:3'],
            'billing_cycle' => ['sometimes', 'in:monthly,quarterly,yearly,custom'],
            'duration_days' => [$req, 'integer', 'min:1', 'max:3650'],
            'trial_days' => ['sometimes', 'integer', 'min:0', 'max:365'],
            'max_users' => ['nullable', 'integer', 'min:1'],
            'max_doctors' => ['nullable', 'integer', 'min:0'],
            'max_branches' => ['nullable', 'integer', 'min:1'],
            'max_patients' => ['nullable', 'integer', 'min:1'],
            'is_active' => ['sometimes', 'boolean'],
            'is_public' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'modules' => ['sometimes', 'array'],
            'modules.*' => ['string', 'exists:modules,code'],
        ];
    }
}
