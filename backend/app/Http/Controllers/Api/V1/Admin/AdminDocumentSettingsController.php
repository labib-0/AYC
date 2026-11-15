<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\SystemSetting;
use App\Services\Audit\ActivityLogger;
use App\Services\Documents\DocumentHelper;
use App\Services\Settings\WhatsAppNormalizationService;
use App\Services\Tax\TaxCalculationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

class AdminDocumentSettingsController extends Controller
{
    /**
     * Retrieve all document settings: Exporter, Bank, Tax, and Presentation.
     */
    public function getSettings(TaxCalculationService $taxService): JsonResponse
    {
        $exporter = DocumentHelper::getExporterProfile();
        $bank = DocumentHelper::getDefaultBankProfile(true);
        $taxRate = $taxService->getConfiguredTaxRate();
        $taxLabel = $taxService->getTaxLabel();
        $taxEnabled = $taxService->isTaxEnabled();

        $data = [
            'exporter' => [
                'company_name' => (string) SystemSetting::get('company_name', $exporter['company_name'] ?? 'AYAAN CLOTHING'),
                'company_tagline' => (string) SystemSetting::get('company_tagline', $exporter['tagline'] ?? 'Ready-made Garments Manufacturer & Exporter'),
                'office_address' => (string) SystemSetting::get('office_address_formatted', $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh'),
                'country_of_origin' => (string) SystemSetting::get('office_country', $exporter['country'] ?? 'Bangladesh'),
                'contact_email' => (string) SystemSetting::get('business_email', $exporter['email'] ?? 'sales@ayaanclothing.com'),
                'whatsapp_display' => (string) SystemSetting::get('whatsapp_display', $exporter['whatsapp'] ?? '+880 1620-853502'),
                'whatsapp_number' => (string) SystemSetting::get('whatsapp_number', $exporter['whatsapp_number'] ?? '8801620853502'),
                'reg_number' => (string) SystemSetting::get('reg_number', $exporter['reg_number'] ?? 'TRAD/DNCC/012458/2022'),
                'tin_number' => (string) SystemSetting::get('tin_number', $exporter['tin_number'] ?? '124589632514'),
                'bin_number' => (string) SystemSetting::get('bin_number', $exporter['bin_number'] ?? '002345891-0101'),
                'erc_number' => (string) SystemSetting::get('erc_number', $exporter['erc_number'] ?? '26-024589'),
            ],
            'bank' => [
                'bank_name' => (string) SystemSetting::get('bank_name', $bank['bank_name'] ?? 'Pubali Bank Limited'),
                'account_title' => (string) SystemSetting::get('bank_account_title', $bank['account_title'] ?? 'M/S AYAAN  CLOTHING'),
                'account_number' => (string) SystemSetting::get('bank_account_number', $bank['account_number'] ?? '1788-901-044316'),
                'swift_code' => (string) SystemSetting::get('bank_swift_code', $bank['swift_code'] ?? 'PUBABDDH210'),
                'branch_name' => (string) SystemSetting::get('bank_branch', $bank['branch'] ?? 'Nawabpur Road Branch'),
                'routing_number' => (string) SystemSetting::get('bank_routing_number', $bank['routing_number'] ?? '175271894'),
                'bank_address' => (string) SystemSetting::get('bank_address', $bank['bank_address'] ?? "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh"),
                'currency' => strtoupper((string) SystemSetting::get('bank_currency', $bank['currency'] ?? 'USD')),
            ],
            'tax' => [
                'tax_rate_percent' => $taxRate,
                'tax_display_name' => $taxLabel,
                'tax_is_enabled' => $taxEnabled,
                'default_rate' => TaxCalculationService::DEFAULT_TAX_RATE,
            ],
            'presentation' => [
                'pi_validity_days' => \App\Services\Documents\ProformaInvoiceService::getValidityDays(),
                'pi_shipping_terms' => (string) SystemSetting::get('pi_shipping_terms', 'FOB'),
                'pi_payment_terms' => (string) SystemSetting::get('pi_payment_terms', '100% Advance T/T / Wire Transfer'),
                'ci_customs_declaration' => (string) SystemSetting::get('ci_customs_declaration', 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.'),
            ],
        ];

        return response()->json([
            'status' => 'success',
            'data' => $data,
        ]);
    }

    /**
     * Atomically update document settings across Exporter, Bank, Tax, and Presentation.
     */
    public function updateSettings(Request $request, TaxCalculationService $taxService): JsonResponse
    {
        $messages = [
            'tax.tax_rate_percent.min' => 'Tax rate cannot be negative (-5.00% rejected). Must be between 0.00% and 100.00%.',
            'tax.tax_rate_percent.max' => 'Tax rate cannot exceed 100.00% (100.01%+ rejected). Must be between 0.00% and 100.00%.',
            'tax_rate_percent.min' => 'Tax rate cannot be negative (-5.00% rejected). Must be between 0.00% and 100.00%.',
            'tax_rate_percent.max' => 'Tax rate cannot exceed 100.00% (100.01%+ rejected). Must be between 0.00% and 100.00%.',
            'bank.account_number.string' => 'Bank account number must be a valid text string.',
        ];

        $validator = Validator::make($request->all(), [
            // Nested or flat exporter fields
            'exporter.company_name' => 'nullable|string|max:255',
            'exporter.company_tagline' => 'nullable|string|max:255',
            'exporter.office_address' => 'nullable|string|max:500',
            'exporter.country_of_origin' => 'nullable|string|max:100',
            'exporter.contact_email' => 'nullable|email|max:255',
            'exporter.whatsapp_display' => 'nullable|string|max:50',
            'exporter.reg_number' => 'nullable|string|max:100',
            'exporter.tin_number' => 'nullable|string|max:100',
            'exporter.bin_number' => 'nullable|string|max:100',
            'exporter.erc_number' => 'nullable|string|max:100',

            // Nested or flat bank fields (strict string preservation for account numbers)
            'bank.bank_name' => 'nullable|string|max:255',
            'bank.account_title' => 'nullable|string|max:255',
            'bank.account_number' => 'nullable|string|max:100',
            'bank.swift_code' => 'nullable|string|max:50',
            'bank.branch_name' => 'nullable|string|max:255',
            'bank.routing_number' => 'nullable|string|max:100',
            'bank.bank_address' => 'nullable|string|max:500',
            'bank.currency' => 'nullable|string|max:10',

            // Tax configuration
            'tax.tax_rate_percent' => 'nullable|numeric|min:0|max:100',
            'tax.tax_display_name' => 'nullable|string|max:50',
            'tax.tax_is_enabled' => 'nullable|boolean',

            // Presentation settings
            'presentation.pi_validity_days' => 'nullable|integer|min:1|max:365',
            'presentation.pi_shipping_terms' => 'nullable|string|max:100',
            'presentation.pi_payment_terms' => 'nullable|string|max:255',
            'presentation.ci_customs_declaration' => 'nullable|string|max:1000',

            // Flat equivalents for flexibility
            'company_name' => 'nullable|string|max:255',
            'company_tagline' => 'nullable|string|max:255',
            'office_address' => 'nullable|string|max:500',
            'country_of_origin' => 'nullable|string|max:100',
            'contact_email' => 'nullable|email|max:255',
            'whatsapp_display' => 'nullable|string|max:50',
            'reg_number' => 'nullable|string|max:100',
            'tin_number' => 'nullable|string|max:100',
            'bin_number' => 'nullable|string|max:100',
            'erc_number' => 'nullable|string|max:100',
            'bank_name' => 'nullable|string|max:255',
            'account_title' => 'nullable|string|max:255',
            'account_number' => 'nullable|string|max:100',
            'swift_code' => 'nullable|string|max:50',
            'branch_name' => 'nullable|string|max:255',
            'routing_number' => 'nullable|string|max:100',
            'bank_address' => 'nullable|string|max:500',
            'bank_currency' => 'nullable|string|max:10',
            'tax_rate_percent' => 'nullable|numeric|min:0|max:100',
            'tax_display_name' => 'nullable|string|max:50',
            'tax_is_enabled' => 'nullable|boolean',
            'pi_validity_days' => 'nullable|integer|min:1|max:365',
            'pi_shipping_terms' => 'nullable|string|max:100',
            'pi_payment_terms' => 'nullable|string|max:255',
            'ci_customs_declaration' => 'nullable|string|max:1000',
        ], $messages);

        if ($validator->fails()) {
            return response()->json([
                'status' => 'error',
                'message' => 'Validation failed for document settings.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $all = $request->all();
        $exporterData = $all['exporter'] ?? [];
        $bankData = $all['bank'] ?? [];
        $taxData = $all['tax'] ?? [];
        $presentationData = $all['presentation'] ?? [];

        $savedKeys = [];

        DB::transaction(function () use ($all, $exporterData, $bankData, $taxData, $presentationData, &$savedKeys) {
            // Helper closure to resolve nested or flat key
            $resolve = function ($nestedGroup, $key, $flatKey = null) use ($all) {
                $fk = $flatKey ?: $key;
                if (isset($nestedGroup[$key])) {
                    return $nestedGroup[$key];
                }
                if (isset($all[$fk])) {
                    return $all[$fk];
                }
                return null;
            };

            // 1. Exporter settings
            if (($val = $resolve($exporterData, 'company_name')) !== null) {
                SystemSetting::set('company_name', trim((string)$val), 'string', 'branding');
                $savedKeys[] = 'company_name';
            }
            if (($val = $resolve($exporterData, 'company_tagline')) !== null) {
                SystemSetting::set('company_tagline', trim((string)$val), 'string', 'branding');
                $savedKeys[] = 'company_tagline';
            }
            if (($val = $resolve($exporterData, 'office_address')) !== null) {
                SystemSetting::set('office_address_formatted', trim((string)$val), 'string', 'contact');
                $savedKeys[] = 'office_address_formatted';
            }
            if (($val = $resolve($exporterData, 'country_of_origin')) !== null) {
                SystemSetting::set('office_country', trim((string)$val), 'string', 'contact');
                $savedKeys[] = 'office_country';
            }
            if (($val = $resolve($exporterData, 'contact_email')) !== null) {
                SystemSetting::set('business_email', trim((string)$val), 'string', 'contact');
                $savedKeys[] = 'business_email';
            }
            if (($val = $resolve($exporterData, 'whatsapp_display')) !== null) {
                $cleanDisplay = trim((string)$val);
                $machineNumber = WhatsAppNormalizationService::deriveMachineNumber($cleanDisplay);
                SystemSetting::set('whatsapp_display', $cleanDisplay, 'string', 'contact');
                SystemSetting::set('whatsapp_number', $machineNumber, 'string', 'contact');
                SystemSetting::set('whatsapp_business_number', $machineNumber, 'string', 'contact');
                $savedKeys[] = 'whatsapp_display';
            }
            if (($val = $resolve($exporterData, 'reg_number')) !== null) {
                SystemSetting::set('reg_number', trim((string)$val), 'string', 'legal');
                $savedKeys[] = 'reg_number';
            }
            if (($val = $resolve($exporterData, 'tin_number')) !== null) {
                SystemSetting::set('tin_number', trim((string)$val), 'string', 'legal');
                $savedKeys[] = 'tin_number';
            }
            if (($val = $resolve($exporterData, 'bin_number')) !== null) {
                SystemSetting::set('bin_number', trim((string)$val), 'string', 'legal');
                $savedKeys[] = 'bin_number';
            }
            if (($val = $resolve($exporterData, 'erc_number')) !== null) {
                SystemSetting::set('erc_number', trim((string)$val), 'string', 'legal');
                $savedKeys[] = 'erc_number';
            }

            // 2. Bank settings (Account number is strictly treated as string)
            if (($val = $resolve($bankData, 'bank_name')) !== null) {
                SystemSetting::set('bank_name', trim((string)$val), 'string', 'banking');
                $savedKeys[] = 'bank_name';
            }
            if (($val = $resolve($bankData, 'account_title')) !== null) {
                SystemSetting::set('bank_account_title', trim((string)$val), 'string', 'banking');
                $savedKeys[] = 'bank_account_title';
            }
            if (($val = $resolve($bankData, 'account_number')) !== null) {
                SystemSetting::set('bank_account_number', trim((string)$val), 'string', 'banking');
                $savedKeys[] = 'bank_account_number';
            }
            if (($val = $resolve($bankData, 'swift_code')) !== null) {
                SystemSetting::set('bank_swift_code', strtoupper(trim((string)$val)), 'string', 'banking');
                $savedKeys[] = 'bank_swift_code';
            }
            if (($val = $resolve($bankData, 'branch_name')) !== null) {
                SystemSetting::set('bank_branch', trim((string)$val), 'string', 'banking');
                $savedKeys[] = 'bank_branch';
            }
            if (($val = $resolve($bankData, 'routing_number')) !== null) {
                SystemSetting::set('bank_routing_number', trim((string)$val), 'string', 'banking');
                $savedKeys[] = 'bank_routing_number';
            }
            if (($val = $resolve($bankData, 'bank_address')) !== null) {
                SystemSetting::set('bank_address', trim((string)$val), 'string', 'banking');
                $savedKeys[] = 'bank_address';
            }
            if (($val = $resolve($bankData, 'currency', 'bank_currency')) !== null) {
                SystemSetting::set('bank_currency', strtoupper(trim((string)$val)), 'string', 'banking');
                $savedKeys[] = 'bank_currency';
            }

            // 3. Tax settings
            if (($val = $resolve($taxData, 'tax_rate_percent')) !== null) {
                $cleanRate = max(0.0, min(100.0, round((float)$val, 2)));
                SystemSetting::set('tax_rate_percent', number_format($cleanRate, 2, '.', ''), 'float', 'financial');
                $savedKeys[] = 'tax_rate_percent';
            }
            if (($val = $resolve($taxData, 'tax_display_name')) !== null) {
                SystemSetting::set('tax_display_name', trim((string)$val) ?: TaxCalculationService::DEFAULT_TAX_LABEL, 'string', 'financial');
                $savedKeys[] = 'tax_display_name';
            }
            if (($val = $resolve($taxData, 'tax_is_enabled')) !== null) {
                SystemSetting::set('tax_is_enabled', filter_var($val, FILTER_VALIDATE_BOOLEAN), 'boolean', 'financial');
                $savedKeys[] = 'tax_is_enabled';
            }

            // 4. Presentation settings: PI validity duration is strictly locked to 7 days per approved commercial export policy
            if (($val = $resolve($presentationData, 'pi_validity_days')) !== null) {
                SystemSetting::set('pi_validity_days', \App\Services\Documents\ProformaInvoiceService::DEFAULT_VALIDITY_DAYS, 'integer', 'documents');
                $savedKeys[] = 'pi_validity_days';
            }
            if (($val = $resolve($presentationData, 'pi_shipping_terms')) !== null) {
                SystemSetting::set('pi_shipping_terms', trim((string)$val), 'string', 'documents');
                $savedKeys[] = 'pi_shipping_terms';
            }
            if (($val = $resolve($presentationData, 'pi_payment_terms')) !== null) {
                SystemSetting::set('pi_payment_terms', trim((string)$val), 'string', 'documents');
                $savedKeys[] = 'pi_payment_terms';
            }
            if (($val = $resolve($presentationData, 'ci_customs_declaration')) !== null) {
                SystemSetting::set('ci_customs_declaration', trim((string)$val), 'string', 'documents');
                $savedKeys[] = 'ci_customs_declaration';
            }
        });

        // Clear public and global settings caches
        Cache::forget('site_settings_public');
        Cache::forget('system_settings_all');

        // Audit Logging
        ActivityLogger::log(
            'document_settings.updated',
            null,
            [
                'updated_by' => auth()->id(),
                'keys_updated' => $savedKeys,
            ]
        );

        return $this->getSettings($taxService);
    }

    /**
     * Compute a live preview of document pricing ledger calculations given sample values.
     */
    public function previewCalculation(Request $request, TaxCalculationService $taxService): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'subtotal' => 'nullable|numeric|min:0',
            'discount' => 'nullable|numeric|min:0',
            'tax_rate' => 'nullable|numeric|min:0|max:100',
            'tax_is_enabled' => 'nullable|boolean',
            'shipping_cost' => 'nullable|numeric|min:0',
        ], [
            'tax_rate.min' => 'Tax rate cannot be negative (-5.00% rejected). Must be between 0.00% and 100.00%.',
            'tax_rate.max' => 'Tax rate cannot exceed 100.00% (100.01%+ rejected). Must be between 0.00% and 100.00%.',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'status' => 'error',
                'message' => 'Invalid calculation preview parameters.',
                'errors' => $validator->errors(),
            ], 422);
        }

        $subtotal = (float) $request->input('subtotal', 2964.00);
        $discount = (float) $request->input('discount', 222.30);
        $taxRate = $request->has('tax_rate') && $request->input('tax_rate') !== null
            ? (float) $request->input('tax_rate')
            : null;
        $taxIsEnabled = $request->has('tax_is_enabled')
            ? filter_var($request->input('tax_is_enabled'), FILTER_VALIDATE_BOOLEAN)
            : null;

        // If tax is explicitly disabled in preview request, effective rate is 0.00
        $effectiveRate = ($taxIsEnabled === false) ? 0.00 : $taxRate;
        $shippingCost = (float) $request->input('shipping_cost', 0.00);

        $calc = $taxService->calculate($subtotal, $discount, $effectiveRate);
        $totalPayable = round($calc['net_merchandise_value'] + $calc['tax_amount'] + $shippingCost, 2);

        return response()->json([
            'status' => 'success',
            'data' => [
                'subtotal' => $calc['subtotal'],
                'discount' => $calc['discount_amount'],
                'net_merchandise_value' => $calc['net_merchandise_value'],
                'tax_rate_percent' => $calc['rate_percent'],
                'tax_label' => $calc['tax_label'],
                'formatted_tax_label' => $calc['formatted_label'],
                'tax_amount' => $calc['tax_amount'],
                'shipping_cost' => round($shippingCost, 2),
                'total_payable' => $totalPayable,
            ],
        ]);
    }
}

