<?php

namespace App\Http\Requests\Cart;

use Illuminate\Foundation\Http\FormRequest;

class UpdateCartItemRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'quantity' => ['sometimes', 'required', 'integer', 'min:0'],
            'product_id' => ['nullable', 'exists:products,id'],
            'size' => ['nullable', 'string', 'max:50'],
            'shipping_method' => ['nullable', 'string', 'max:32'],
            'shippingMethod' => ['nullable', 'string', 'max:32'],
            'shipping_country_code' => ['nullable', 'string', 'max:10'],
            'shippingCountryCode' => ['nullable', 'string', 'max:10'],
            'country_code' => ['nullable', 'string', 'max:10'],
            'countryCode' => ['nullable', 'string', 'max:10'],
        ];
    }
}
