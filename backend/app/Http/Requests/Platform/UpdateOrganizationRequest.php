<?php

namespace App\Http\Requests\Platform;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateOrganizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('platform.organizations.manage');
    }

    public function rules(): array
    {
        $id = $this->route('organization')->id;

        return [
            'name' => ['sometimes', 'string', 'max:150'],
            'slug' => ['sometimes', 'alpha_dash', 'max:80', Rule::unique('organizations', 'slug')->ignore($id)],
            // Changing the type re-syncs enabled modules against the current plan.
            'organization_type_id' => ['sometimes', 'integer', 'exists:organization_types,id'],
            'email' => ['nullable', 'email', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'country' => ['nullable', 'string', 'size:2'],
            'city' => ['nullable', 'string', 'max:80'],
            'address' => ['nullable', 'string', 'max:255'],
            'locale' => ['nullable', 'in:ar,en'],
            'currency' => ['nullable', 'string', 'size:3'],
            'timezone' => ['nullable', 'timezone'],
        ];
    }
}
