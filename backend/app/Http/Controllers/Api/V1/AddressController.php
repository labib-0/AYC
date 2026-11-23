<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Models\Address;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AddressController extends ApiController
{
    /**
     * GET /api/v1/addresses
     */
    public function index(Request $request): JsonResponse
    {
        $addresses = $request->user()->addresses()->orderBy('is_default', 'desc')->get();
        return $this->success($addresses, 'Addresses retrieved');
    }

    /**
     * Normalize an address label/entity: lowercase, trim, collapse multiple spaces.
     */
    protected function normalizeLabel(?string $value): string
    {
        if ($value === null) {
            return '';
        }
        $str = mb_strtolower(trim($value), 'UTF-8');
        return preg_replace('/\s+/', ' ', $str) ?? '';
    }

    /**
     * Detect duplicate address entity/label for the authenticated customer.
     * Uniqueness is strictly scoped per-customer (user_id).
     */
    protected function findDuplicateLabel($user, string $label, ?int $excludeId = null): ?Address
    {
        $normLabel = $this->normalizeLabel($label);
        if ($normLabel === '') {
            return null;
        }

        $query = $user->addresses();
        if ($excludeId !== null) {
            $query->where('id', '!=', $excludeId);
        }
        $existing = $query->get();

        foreach ($existing as $addr) {
            if ($this->normalizeLabel($addr->label) === $normLabel) {
                return $addr;
            }
        }

        return null;
    }

    /**
     * Normalize an address string field: lowercase, trim, collapse multiple spaces, remove trailing punctuation.
     */
    protected function normalizeAddressField(?string $value): string
    {
        if ($value === null) {
            return '';
        }
        $str = mb_strtolower(trim($value), 'UTF-8');
        $str = preg_replace('/\s+/', ' ', $str);
        return rtrim($str, " .,");
    }

    /**
     * Normalize a postal code: lowercase, strip all spaces, hyphens, and punctuation.
     */
    protected function normalizePostalCode(?string $value): string
    {
        if ($value === null) {
            return '';
        }
        return mb_strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $value), 'UTF-8');
    }

    /**
     * Detect duplicate shipping destination for the authenticated customer.
     */
    protected function findDuplicateAddress($user, array $data, ?int $excludeId = null): ?Address
    {
        $normLine1 = $this->normalizeAddressField($data['address_line_1'] ?? '');
        $normLine2 = $this->normalizeAddressField($data['address_line_2'] ?? '');
        $normCity = $this->normalizeAddressField($data['city'] ?? '');
        $normPostal = $this->normalizePostalCode($data['postal_code'] ?? '');
        $normCountry = strtoupper(trim($data['country_code'] ?? 'US'));

        $query = $user->addresses();
        if ($excludeId !== null) {
            $query->where('id', '!=', $excludeId);
        }
        $existing = $query->get();

        foreach ($existing as $addr) {
            $existingLine1 = $this->normalizeAddressField($addr->address_line_1);
            $existingLine2 = $this->normalizeAddressField($addr->address_line_2);
            $existingCity = $this->normalizeAddressField($addr->city);
            $existingPostal = $this->normalizePostalCode($addr->postal_code);
            $existingCountry = strtoupper(trim($addr->country_code ?? 'US'));

            if (
                $normLine1 === $existingLine1 &&
                $normCity === $existingCity &&
                $normPostal === $existingPostal &&
                $normCountry === $existingCountry &&
                $normLine2 === $existingLine2
            ) {
                return $addr;
            }
        }

        return null;
    }

    /**
     * POST /api/v1/addresses
     */
    public function store(Request $request): JsonResponse
    {
        if ($request->has('address_line1') && !$request->has('address_line_1')) {
            $request->merge(['address_line_1' => $request->input('address_line1')]);
        }
        if ($request->has('address_line2') && !$request->has('address_line_2')) {
            $request->merge(['address_line_2' => $request->input('address_line2')]);
        }

        $validated = $request->validate([
            'type' => ['nullable', 'string', 'in:shipping,billing'],
            'label' => ['nullable', 'string', 'max:100'],
            'name' => ['required', 'string', 'max:255'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address_line_1' => ['required', 'string', 'max:255'],
            'address_line_2' => ['nullable', 'string', 'max:255'],
            'city' => ['required', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['required', 'string', 'max:30'],
            'country_code' => ['nullable', 'string', 'max:10'],
            'is_default' => ['nullable', 'boolean'],
        ]);

        return DB::transaction(function () use ($request, $validated) {
            // Concurrency protection: lock the customer's user row to serialize address creation
            User::where('id', $request->user()->id)->lockForUpdate()->first();

            // 1. Customer-scoped address entity uniqueness check
            $labelToCheck = $validated['label'] ?? 'Main Address';
            $duplicateLabel = $this->findDuplicateLabel($request->user(), $labelToCheck);
            if ($duplicateLabel) {
                return response()->json([
                    'success' => false,
                    'message' => 'You already have an address with the entity name "' . $labelToCheck . '". Please edit your existing address or choose a different name.',
                    'error_code' => 'DUPLICATE_ADDRESS_ENTITY',
                    'data' => [
                        'field' => 'label',
                        'existing_address' => $duplicateLabel,
                    ],
                ], 422);
            }

            // 2. Duplicate physical address detection for the customer
            $duplicate = $this->findDuplicateAddress($request->user(), $validated);
            if ($duplicate) {
                return response()->json([
                    'success' => false,
                    'message' => 'This shipping address already exists in your address book.',
                    'error_code' => 'DUPLICATE_ADDRESS',
                    'data' => [
                        'existing_address' => $duplicate,
                    ],
                ], 422);
            }

            $isFirst = $request->user()->addresses()->count() === 0;
            $validated['is_default'] = !empty($validated['is_default']) || $isFirst;

            if ($validated['is_default']) {
                $request->user()->addresses()->update(['is_default' => false]);
            }

            $address = $request->user()->addresses()->create($validated);

            return $this->success($address, 'Address created successfully', 201);
        });
    }

    /**
     * PUT /api/v1/addresses/{id}
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['sometimes', 'string', 'in:shipping,billing'],
            'label' => ['nullable', 'string', 'max:100'],
            'name' => ['sometimes', 'string', 'max:255'],
            'company_name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'address_line_1' => ['sometimes', 'string', 'max:255'],
            'address_line_2' => ['nullable', 'string', 'max:255'],
            'city' => ['sometimes', 'string', 'max:100'],
            'state' => ['nullable', 'string', 'max:100'],
            'postal_code' => ['sometimes', 'string', 'max:30'],
            'country_code' => ['sometimes', 'string', 'max:10'],
            'is_default' => ['sometimes', 'boolean'],
        ]);

        return DB::transaction(function () use ($request, $id, $validated) {
            User::where('id', $request->user()->id)->lockForUpdate()->first();

            $address = $request->user()->addresses()->findOrFail($id);

            // 1. Customer-scoped address entity uniqueness check on update (excluding current address)
            if (array_key_exists('label', $validated) && $validated['label'] !== null) {
                $duplicateLabel = $this->findDuplicateLabel($request->user(), $validated['label'], $id);
                if ($duplicateLabel) {
                    return response()->json([
                        'success' => false,
                        'message' => 'You already have an address with the entity name "' . $validated['label'] . '". Please edit your existing address or choose a different name.',
                        'error_code' => 'DUPLICATE_ADDRESS_ENTITY',
                        'data' => [
                            'field' => 'label',
                            'existing_address' => $duplicateLabel,
                        ],
                    ], 422);
                }
            }

            // Merge existing attributes with validated updates for full destination comparison
            $mergedData = array_merge($address->toArray(), $validated);

            // 2. Duplicate physical address detection (excluding current record being edited)
            $duplicate = $this->findDuplicateAddress($request->user(), $mergedData, $id);
            if ($duplicate) {
                return response()->json([
                    'success' => false,
                    'message' => 'This shipping address already exists in your address book.',
                    'error_code' => 'DUPLICATE_ADDRESS',
                    'data' => [
                        'existing_address' => $duplicate,
                    ],
                ], 422);
            }

            if (!empty($validated['is_default'])) {
                $request->user()->addresses()->where('id', '!=', $id)->update(['is_default' => false]);
            }

            $address->update($validated);

            return $this->success($address->fresh(), 'Address updated successfully');
        });
    }

    /**
     * DELETE /api/v1/addresses/{id}
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $address = $request->user()->addresses()->findOrFail($id);
        $wasDefault = (bool) $address->is_default;
        $address->delete();

        // If the default address was deleted and other addresses exist, promote the newest one to default
        if ($wasDefault) {
            $next = $request->user()->addresses()->orderBy('id', 'desc')->first();
            if ($next) {
                $next->update(['is_default' => true]);
            }
        }

        return $this->success(null, 'Address deleted successfully');
    }
}
