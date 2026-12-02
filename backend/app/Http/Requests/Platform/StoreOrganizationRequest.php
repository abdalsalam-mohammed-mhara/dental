<?php

namespace App\Http\Requests\Platform;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rules\Password;

class StoreOrganizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('platform.organizations.manage');
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:150'],
            'organization_type_id' => ['required', 'integer', 'exists:organization_types,id'],
            'plan_id' => ['required', 'integer', 'exists:plans,id'],
            'trial' => ['sometimes', 'boolean'],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'coupon_code' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'email', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'country' => ['nullable', 'string', 'size:2'],
            'city' => ['nullable', 'string', 'max:80'],
            'address' => ['nullable', 'string', 'max:255'],
            'locale' => ['nullable', 'in:ar,en'],
            'currency' => ['nullable', 'string', 'size:3'],
            'timezone' => ['nullable', 'timezone'],
            'branch_name' => ['nullable', 'string', 'max:100'],
            'owner.name' => ['required', 'string', 'max:120'],
            'owner.email' => ['required', 'email', 'max:150', 'unique:users,email'],
            'owner.phone' => ['nullable', 'string', 'max:30'],
            'owner.password' => ['required', 'string', Password::min(8)->letters()->numbers()],
        ];
    }

    public function attributes(): array
    {
        return [
            'name' => 'اسم المؤسسة',
            'organization_type_id' => 'نوع المؤسسة',
            'plan_id' => 'الباقة',
            'owner.name' => 'اسم المدير',
            'owner.email' => 'بريد المدير',
            'owner.password' => 'كلمة مرور المدير',
        ];
    }
}
