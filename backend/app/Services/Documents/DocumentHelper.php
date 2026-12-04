<?php

namespace App\Services\Documents;

use App\Models\Order;
use App\Models\Product;
use App\Models\Quotation;
use App\Models\SystemSetting;
use App\Services\Settings\WhatsAppNormalizationService;

class DocumentHelper
{
    /**
     * Get authoritative Exporter/Seller Profile from configuration or centralized system settings.
     */
    public static function getExporterProfile(): array
    {
        $waDisplay = SystemSetting::get('whatsapp_display', config('business.contact.whatsapp_display', '+880 1620-853502'));
        $waNumber = SystemSetting::get('whatsapp_number', config('business.contact.whatsapp_number', '8801620853502'));
        $waUrl = WhatsAppNormalizationService::buildWhatsAppUrl($waNumber);

        $line1 = SystemSetting::get('office_address_line1', config('business.address.line1', 'House #33 (2nd floor)'));
        $line2 = SystemSetting::get('office_address_line2', config('business.address.line2', 'Road #12, Sector #11'));
        $area = SystemSetting::get('office_area', config('business.address.area', 'Uttara'));
        $city = SystemSetting::get('office_city', config('business.address.city', 'Dhaka'));
        $postalCode = SystemSetting::get('office_postal_code', config('business.address.postal_code', '1230'));
        $country = SystemSetting::get('office_country', config('business.address.country', 'Bangladesh'));
        
        $formattedAddress = SystemSetting::get('office_address_formatted', SystemSetting::get('office_address', null));
        if (!$formattedAddress) {
            $parts = array_filter([$line1, $line2, $area, trim("{$city}-{$postalCode}", '-'), $country]);
            $formattedAddress = !empty($parts) ? implode(', ', $parts) : config('business.address.formatted', 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh');
        }

        $companyName = SystemSetting::get('company_name', SystemSetting::get('company.name', config('business.name', 'AYAAN CLOTHING')));
        $legalName = SystemSetting::get('company_legal_name', SystemSetting::get('company.legal_name', config('business.banking.account_title', 'AYAAN CLOTHING')));
        $tagline = SystemSetting::get('company_tagline', SystemSetting::get('company.tagline', config('business.business_type', 'Ready-made Garments Manufacturer & Exporter')));
        $website = SystemSetting::get('company_website', SystemSetting::get('company.website', SystemSetting::get('business_website', config('business.contact.website', 'https://ayaanclothing.com'))));
        $logoUrl = SystemSetting::get('company_logo_url', SystemSetting::get('company.logo_url', '/images/logo.png'));
        $email = SystemSetting::get('business_email', config('business.contact.email', 'sales@ayaanclothing.com'));

        return [
            'name' => $companyName,
            'company_name' => $companyName,
            'legal_name' => $legalName,
            'brand' => $companyName,
            'brand_mark' => SystemSetting::get('company_brand_mark', config('business.brand_mark', 'AYC')),
            'business_type' => $tagline,
            'tagline' => $tagline,
            'address' => $formattedAddress,
            'office_address' => $formattedAddress,
            'address_line1' => $line1,
            'address_line2' => $line2,
            'area' => $area,
            'city' => $city,
            'postal_code' => $postalCode,
            'country' => $country,
            'country_of_origin' => $country,
            'country_code' => SystemSetting::get('office_country_code', config('business.address.country_code', 'BD')),
            'phone' => SystemSetting::get('business_phone', config('business.contact.phone', '+880 1620-853502')),
            'email' => $email,
            'contact_email' => $email,
            'whatsapp' => $waDisplay,
            'whatsapp_display' => $waDisplay,
            'whatsapp_number' => $waNumber,
            'whatsapp_canonical' => $waNumber,
            'whatsapp_url' => $waUrl,
            'web' => $website,
            'website' => $website,
            'logo_url' => $logoUrl,
            'reg_number' => SystemSetting::get('reg_number', 'TRAD/DNCC/012458/2022'),
            'trade_license' => SystemSetting::get('reg_number', 'TRAD/DNCC/012458/2022'),
            'tin_number' => SystemSetting::get('tin_number', '124589632514'),
            'bin_number' => SystemSetting::get('bin_number', '002345891-0101'),
            'bin_vat' => SystemSetting::get('bin_number', '002345891-0101'),
            'vat_number' => SystemSetting::get('vat_number', '002345891-0101'),
            'erc_number' => SystemSetting::get('erc_number', '26-024589'),
            'irc_number' => SystemSetting::get('irc_number', '26-015894'),
            'bgmea_reg' => SystemSetting::get('bgmea_reg', 'BGMEA-REG-8954'),
            'incorporation_number' => SystemSetting::get('incorporation_number', 'C-158945/2021'),
            'est_year' => (int) SystemSetting::get('company_established_year', config('business.established_year', 2010)),
        ];
    }

    /**
     * Resolve authoritative international customs HS Code for apparel products.
     */
    public static function resolveHsCode(?string $productName, ?string $explicitHsCode = null): string
    {
        if (!empty($explicitHsCode) && trim($explicitHsCode) !== '') {
            return trim($explicitHsCode);
        }

        $name = strtolower(trim((string)$productName));
        if (str_contains($name, 'pant') || str_contains($name, 'trouser') || str_contains($name, 'denim') || str_contains($name, 'jeans')) {
            return '6203.42.00';
        }

        if (str_contains($name, 'jacket') || str_contains($name, 'coat') || str_contains($name, 'outerwear') || str_contains($name, 'blazer') || str_contains($name, 'sherpa')) {
            return '6201.40.00';
        }

        if (str_contains($name, 'hoodie') || str_contains($name, 'sweater') || str_contains($name, 'sweatshirt') || str_contains($name, 'pullover') || str_contains($name, 'fleece')) {
            return '6110.20.00';
        }

        if (str_contains($name, 't-shirt') || str_contains($name, 'tee') || str_contains($name, 'tank')) {
            return '6109.10.00';
        }

        if (str_contains($name, 'polo') || str_contains($name, 'knit shirt')) {
            return '6105.10.00';
        }

        if (str_contains($name, 'shirt') || str_contains($name, 'woven')) {
            return '6205.20.00';
        }

        if (str_contains($name, 'short')) {
            return '6203.42.00';
        }

        if (str_contains($name, 'dress') || str_contains($name, 'skirt')) {
            return '6204.42.00';
        }

        return '6109.10.00';
    }

    public const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'BDT'];
    public const DEFAULT_CURRENCY = 'USD';

    /**
     * Format per-piece shipping USD amounts with at least 2 decimals and up to 8 decimals,
     * preserving small values (e.g. $0.00032) without truncating them to $0.00.
     */
    public static function formatPrecisionUsd(float|int|string|null $amount): string
    {
        if ($amount === null || $amount === '' || ! is_numeric($amount)) {
            return '$0.00';
        }
        $num = round((float) $amount, 8);
        if (! is_finite($num)) {
            return '$0.00';
        }
        if (abs($num) < 0.000000005) {
            return '$0.00';
        }
        $sign = $num < 0 ? '-' : '';
        $absStr = number_format(abs($num), 8, '.', '');
        [$intPart, $decPart] = explode('.', $absStr);
        $trimmedDec = rtrim($decPart, '0');
        if (strlen($trimmedDec) < 2) {
            $trimmedDec = str_pad($trimmedDec, 2, '0', STR_PAD_RIGHT);
        }
        $formattedInt = number_format((int) $intPart, 0, '.', ',');
        return "{$sign}\${$formattedInt}.{$trimmedDec}";
    }

    /**
     * Get baseline default bank profile from system settings or configuration.
     */
    public static function getDefaultBankProfile(bool $includeRouting = true): array
    {
        $accNo = SystemSetting::get('bank_account_number', SystemSetting::get('banking.account_number', config('business.banking.account_number', '1788-901-044316')));
        $title = SystemSetting::get('bank_account_title', SystemSetting::get('banking.account_name', config('business.banking.account_title', 'M/S AYAAN  CLOTHING')));
        $beneficiary = SystemSetting::get('bank_beneficiary_name', SystemSetting::get('banking.beneficiary_name', config('business.banking.beneficiary_name', $title)));
        $bankName = SystemSetting::get('bank_name', SystemSetting::get('banking.bank_name', config('business.banking.bank_name', 'Pubali Bank Limited')));
        $branch = SystemSetting::get('bank_branch', SystemSetting::get('banking.branch_name', config('business.banking.branch', 'Nawabpur Road Branch')));
        $swift = SystemSetting::get('bank_swift_code', SystemSetting::get('banking.swift_code', config('business.banking.swift_code', 'PUBABDDH210')));
        $bankAddress = SystemSetting::get('bank_address', config('business.banking.bank_address', "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh"));
        $currency = strtoupper(SystemSetting::get('bank_currency', SystemSetting::get('banking.currency', 'USD')));

        $profile = [
            'id' => 'profile_default',
            'name' => 'Pubali Bank Limited (' . $currency . ' Account)',
            'bank_name' => $bankName,
            'account_title' => $title,
            'account_name' => $title,
            'beneficiary_name' => $beneficiary,
            'account_number' => $accNo,
            'account_no' => $accNo,
            'swift_code' => $swift,
            'branch' => $branch,
            'branch_name' => $branch,
            'bank_address' => $bankAddress,
            'currency' => $currency,
            'notes' => 'Primary beneficiary wire instructions for foreign trade settlement.',
            'is_active' => true,
            'is_default' => true,
        ];

        if ($includeRouting) {
            $profile['routing_number'] = SystemSetting::get('bank_routing_number', SystemSetting::get('banking.routing_number', config('business.banking.routing_number', '175271894')));
        }

        return $profile;
    }

    /**
     * Get all structured beneficiary bank profiles.
     * Falls back to synthesizing from single legacy bank settings if no profiles array is saved.
     */
    public static function getBankProfiles(bool $includeRouting = true): array
    {
        $stored = SystemSetting::get('bank_profiles', null);

        if (is_array($stored) && !empty($stored)) {
            $profiles = [];
            foreach ($stored as $idx => $p) {
                if (!is_array($p)) continue;
                $curr = strtoupper($p['currency'] ?? 'USD');
                $item = [
                    'id' => (string) ($p['id'] ?? ('bank_prof_' . ($idx + 1))),
                    'name' => (string) ($p['name'] ?? ($p['bank_name'] ?? "Bank Profile {$curr}")),
                    'bank_name' => (string) ($p['bank_name'] ?? 'Pubali Bank Limited'),
                    'account_title' => (string) ($p['account_title'] ?? ($p['account_name'] ?? 'M/S AYAAN  CLOTHING')),
                    'account_name' => (string) ($p['account_title'] ?? ($p['account_name'] ?? 'M/S AYAAN  CLOTHING')),
                    'beneficiary_name' => (string) ($p['beneficiary_name'] ?? ($p['account_title'] ?? ($p['account_name'] ?? 'M/S AYAAN  CLOTHING'))),
                    'account_number' => (string) ($p['account_number'] ?? ($p['account_no'] ?? '')),
                    'account_no' => (string) ($p['account_number'] ?? ($p['account_no'] ?? '')),
                    'swift_code' => (string) ($p['swift_code'] ?? ''),
                    'branch' => (string) ($p['branch'] ?? ($p['branch_name'] ?? '')),
                    'branch_name' => (string) ($p['branch'] ?? ($p['branch_name'] ?? '')),
                    'bank_address' => (string) ($p['bank_address'] ?? ''),
                    'currency' => $curr,
                    'notes' => isset($p['notes']) ? (string) $p['notes'] : null,
                    'is_active' => isset($p['is_active']) ? (bool) $p['is_active'] : true,
                    'is_default' => isset($p['is_default']) ? (bool) $p['is_default'] : ($idx === 0),
                ];
                if ($includeRouting) {
                    $item['routing_number'] = isset($p['routing_number']) ? (string) $p['routing_number'] : null;
                }
                $profiles[] = $item;
            }

            if (!empty($profiles)) {
                return $profiles;
            }
        }

        return [static::getDefaultBankProfile($includeRouting)];
    }

    /**
     * Resolve authoritative Beneficiary Bank Details matching the document/order currency.
     * Fallback hierarchy:
     * 1. Exact active profile matching the requested currency.
     * 2. Active profile designated as default (is_default = true).
     * 3. First active bank profile.
     * 4. System default bank profile.
     */
    public static function getBankDetailsForCurrency(?string $currency = null, bool $includeRouting = false): array
    {
        $target = $currency ? strtoupper(trim($currency)) : null;
        $profiles = static::getBankProfiles(true);

        $activeProfiles = array_values(array_filter($profiles, function ($p) {
            return !empty($p['is_active']);
        }));

        $selected = null;

        // 1. Exact active currency match
        if ($target) {
            foreach ($activeProfiles as $prof) {
                if (strtoupper($prof['currency'] ?? '') === $target) {
                    $selected = $prof;
                    break;
                }
            }
        }

        // 2. Fallback to active designated default
        if (!$selected) {
            foreach ($activeProfiles as $prof) {
                if (!empty($prof['is_default'])) {
                    $selected = $prof;
                    break;
                }
            }
        }

        // 3. Fallback to first active profile
        if (!$selected && !empty($activeProfiles)) {
            $selected = $activeProfiles[0];
        }

        // 4. Ultimate fallback to baseline default
        if (!$selected) {
            $selected = static::getDefaultBankProfile(true);
        }

        $details = [
            'is_configured' => (bool) SystemSetting::get('bank_is_configured', config('business.banking.is_configured', true)),
            'profile_id' => $selected['id'] ?? 'default',
            'profile_name' => $selected['name'] ?? 'Primary Beneficiary Bank',
            'bank_name' => $selected['bank_name'] ?? 'Pubali Bank Limited',
            'account_title' => $selected['account_title'] ?? 'M/S AYAAN  CLOTHING',
            'account_name' => $selected['account_title'] ?? 'M/S AYAAN  CLOTHING',
            'beneficiary_name' => $selected['beneficiary_name'] ?? ($selected['account_title'] ?? 'M/S AYAAN  CLOTHING'),
            'account_no' => $selected['account_number'] ?? '',
            'account_number' => $selected['account_number'] ?? '',
            'swift_code' => $selected['swift_code'] ?? '',
            'branch' => $selected['branch'] ?? '',
            'branch_name' => $selected['branch'] ?? '',
            'bank_address' => $selected['bank_address'] ?? '',
            'currency' => strtoupper($selected['currency'] ?? 'USD'),
            'notes' => $selected['notes'] ?? null,
            'is_default' => (bool) ($selected['is_default'] ?? false),
            'is_active' => (bool) ($selected['is_active'] ?? true),
        ];

        if ($includeRouting) {
            $details['routing_number'] = $selected['routing_number'] ?? SystemSetting::get('bank_routing_number', config('business.banking.routing_number', '175271894'));
        }

        return $details;
    }

    /**
     * Get authoritative Beneficiary Bank Details with backward-compatible signature.
     * Accepts optional currency string.
     */
    public static function getBankDetails(?string $currency = null): array
    {
        return static::getBankDetailsForCurrency($currency, false);
    }

    /**
     * Get Beneficiary Bank Details with optional routing number and currency support.
     */
    public static function getBankDetailsWithRouting(bool $includeRouting = true, ?string $currency = null): array
    {
        return static::getBankDetailsForCurrency($currency, $includeRouting);
    }

    /**
     * Get document & logistics defaults configured by Admin.
     */
    public static function getDocumentDefaults(): array
    {
        $incoterm = SystemSetting::get('default_incoterm', SystemSetting::get('document_defaults.incoterm_default', 'FOB Chattogram'));
        $paymentTerms = SystemSetting::get('default_payment_terms', SystemSetting::get('document_defaults.payment_terms_default', '100% Irrevocable Confirmed Letter of Credit (L/C) at sight or 30% TT advance, balance upon copy BL'));
        $pol = SystemSetting::get('default_port_of_loading', SystemSetting::get('document_defaults.port_of_loading', SystemSetting::get('default_sea_port_of_loading', 'Chattogram Sea Port / Hazrat Shahjalal Int. Airport, Dhaka')));
        $declaration = SystemSetting::get('default_declaration_text', SystemSetting::get('document_defaults.declaration_text', SystemSetting::get('default_ci_notes', 'We certify that the goods mentioned in this invoice are of Bangladesh origin and the particulars provided are true and correct.')));

        return [
            'country_of_origin' => SystemSetting::get('default_country_of_origin', config('business.logistics.country_of_origin', 'Bangladesh')),
            'default_country_of_origin' => SystemSetting::get('default_country_of_origin', config('business.logistics.country_of_origin', 'Bangladesh')),
            'air_port_of_loading' => SystemSetting::get('default_air_port_of_loading', config('business.logistics.air_port_of_loading', 'Hazrat Shahjalal International Airport (DAC), Dhaka')),
            'default_air_port_of_loading' => SystemSetting::get('default_air_port_of_loading', config('business.logistics.air_port_of_loading', 'Hazrat Shahjalal International Airport (DAC), Dhaka')),
            'sea_port_of_loading' => SystemSetting::get('default_sea_port_of_loading', config('business.logistics.sea_port_of_loading', 'Chattogram Sea Port (CGP), Bangladesh')),
            'default_sea_port_of_loading' => SystemSetting::get('default_sea_port_of_loading', config('business.logistics.sea_port_of_loading', 'Chattogram Sea Port (CGP), Bangladesh')),
            'port_of_loading' => $pol,
            'default_port_of_loading' => $pol,
            'place_of_receipt' => SystemSetting::get('default_place_of_receipt', config('business.logistics.place_of_receipt', 'Uttara Corporate Office / Dhaka Hub, Bangladesh')),
            'default_place_of_receipt' => SystemSetting::get('default_place_of_receipt', config('business.logistics.place_of_receipt', 'Uttara Corporate Office / Dhaka Hub, Bangladesh')),
            'currency' => SystemSetting::get('default_currency', 'USD'),
            'default_currency' => SystemSetting::get('default_currency', 'USD'),
            'payment_terms' => $paymentTerms,
            'default_payment_terms' => $paymentTerms,
            'payment_terms_default' => $paymentTerms,
            'shipping_terms' => SystemSetting::get('default_shipping_terms', 'Express Air Freight (DAP / DDP)'),
            'default_shipping_terms' => SystemSetting::get('default_shipping_terms', 'Express Air Freight (DAP / DDP)'),
            'incoterm' => $incoterm,
            'default_incoterm' => $incoterm,
            'incoterm_default' => $incoterm,
            'declaration_text' => $declaration,
            'default_declaration_text' => $declaration,
            'ci_notes' => SystemSetting::get('default_ci_notes', $declaration),
            'pi_notes' => SystemSetting::get('default_pi_notes', 'Commercial Proforma Invoice. Please remit payment against provided Beneficiary Bank Details.'),
            'offer_sheet_notes' => SystemSetting::get('default_offer_sheet_notes', 'Commercial Offer only — Not an invoice. Shipping arranged separately.'),
            'quotation_notes' => SystemSetting::get('default_quotation_notes', 'Official export quotation issued by Ayaan Clothing Export Division. Valid for 30 days.'),
            'signatory_name' => SystemSetting::get('signatory_name', 'Authorized Representative'),
            'authorized_signatory_name' => SystemSetting::get('signatory_name', 'Authorized Representative'),
            'signatory_title' => SystemSetting::get('signatory_title', 'Managing Director / Commercial Head'),
            'authorized_signatory_title' => SystemSetting::get('signatory_title', 'Managing Director / Commercial Head'),
            'signatory_division' => SystemSetting::get('signatory_division', 'Ayaan Clothing Export Division'),
        ];
    }

    /**
     * Resolves all available product images in original order without omission:
     * - primary image first
     * - all gallery images as thumbnails underneath
     * - preserves aspect ratio
     */
    public static function getProductGallery(?Product $product, ?string $fallbackPrimaryUrl = null): array
    {
        $gallery = [];
        $seenKeys = [];

        $getKey = function (?string $url): string {
            if (!$url) return '';
            $trimmed = trim($url);
            if ($trimmed === '' || $trimmed === '/placeholder.jpg' || stripos($trimmed, 'placeholder') !== false) {
                return '';
            }
            $clean = explode('?', explode('#', $trimmed)[0])[0];
            $clean = preg_replace('#^https?://[^/]+#i', '', $clean);
            $clean = preg_replace('#^/(?:efg27|ayc)(?=/|$)#i', '', $clean);
            $clean = preg_replace('#^/?storage/#i', '', $clean);
            return strtolower(ltrim($clean, '/'));
        };

        if ($product) {
            $images = $product->relationLoaded('images')
                ? $product->images->sortBy('sort_order')
                : $product->images()->orderBy('sort_order')->get();
            if ($images->isNotEmpty()) {
                // 1. Authoritative primary image first
                $primary = $images->firstWhere('is_primary', true);
                if ($primary && !empty($primary->image_url)) {
                    $key = $getKey($primary->image_url);
                    if ($key && !in_array($key, $seenKeys)) {
                        $gallery[] = $primary->image_url;
                        $seenKeys[] = $key;
                    }
                }
                // 2. Remaining gallery images in existing gallery order
                foreach ($images as $img) {
                    if (!empty($img->image_url)) {
                        $key = $getKey($img->image_url);
                        if ($key && !in_array($key, $seenKeys)) {
                            $gallery[] = $img->image_url;
                            $seenKeys[] = $key;
                        }
                    }
                }
            } elseif (!empty($product->images) && is_array($product->images)) {
                foreach ($product->images as $imgUrl) {
                    if (is_string($imgUrl) && !empty($imgUrl)) {
                        $key = $getKey($imgUrl);
                        if ($key && !in_array($key, $seenKeys)) {
                            $gallery[] = $imgUrl;
                            $seenKeys[] = $key;
                        }
                    }
                }
            }

            if (!empty($product->primary_image_url)) {
                $key = $getKey($product->primary_image_url);
                if ($key && !in_array($key, $seenKeys)) {
                    array_unshift($gallery, $product->primary_image_url);
                    $seenKeys[] = $key;
                }
            }
        }

        if ($fallbackPrimaryUrl) {
            $key = $getKey($fallbackPrimaryUrl);
            if ($key && !in_array($key, $seenKeys)) {
                if (empty($gallery)) {
                    $gallery[] = $fallbackPrimaryUrl;
                    $seenKeys[] = $key;
                }
            }
        }

        return $gallery;
    }

    /**
     * Official conversion of amount to written words with multi-currency support
     */
    public static function numberToWords(float $amount, ?string $currency = 'USD'): string
    {
        $dollars = (int) floor($amount);
        $cents = (int) round(($amount - $dollars) * 100);

        $curr = strtoupper($currency ?: 'USD');
        $currencyTitle = match ($curr) {
            'EUR' => 'Euros',
            'GBP' => 'Pounds Sterling',
            'BDT' => 'Bangladeshi Taka',
            default => 'US Dollars',
        };

        $words = self::convertIntegerToWords($dollars);
        $result = $currencyTitle . " " . trim($words);

        if ($cents > 0) {
            $result .= sprintf(" and %02d/100", $cents);
        } else {
            $result .= " and 00/100";
        }

        return $result . " Only";
    }

    private static function convertIntegerToWords(int $number): string
    {
        if ($number < 0) {
            return "Negative " . self::convertIntegerToWords(abs($number));
        }

        if ($number === 0) {
            return "Zero";
        }

        $units = [
            "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
            "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
            "Seventeen", "Eighteen", "Nineteen"
        ];

        $tens = [
            "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"
        ];

        if ($number < 20) {
            return $units[$number];
        }

        if ($number < 100) {
            return $tens[(int) ($number / 10)] . (($number % 10 !== 0) ? "-" . $units[$number % 10] : "");
        }

        if ($number < 1000) {
            return $units[(int) ($number / 100)] . " Hundred" . (($number % 100 !== 0) ? " " . self::convertIntegerToWords($number % 100) : "");
        }

        if ($number < 1000000) {
            return self::convertIntegerToWords((int) ($number / 1000)) . " Thousand" . (($number % 1000 !== 0) ? " " . self::convertIntegerToWords($number % 1000) : "");
        }

        if ($number < 1000000000) {
            return self::convertIntegerToWords((int) ($number / 1000000)) . " Million" . (($number % 1000000 !== 0) ? " " . self::convertIntegerToWords($number % 1000000) : "");
        }

        return self::convertIntegerToWords((int) ($number / 1000000000)) . " Billion" . (($number % 1000000000 !== 0) ? " " . self::convertIntegerToWords($number % 1000000000) : "");
    }

    /**
     * Resolve a product gallery image or brand logo to a lightweight, local cached derivative for Dompdf rendering.
     * Prevents multi-megabyte WebP memory exhaustion, preserves logo transparency, and optimizes PDF byte size.
     */
    public static function resolvePdfImageSource(?string $url, bool $isLogo = false): ?string
    {
        if (!$url || trim($url) === '') {
            return null;
        }

        $trimmed = trim($url);

        // Already data URI
        if (str_starts_with($trimmed, 'data:image')) {
            return $trimmed;
        }

        // Reject remote streams, file:// schemes, null bytes, or directory traversal
        if (
            str_contains($trimmed, "\0")
            || str_starts_with(strtolower($trimmed), 'file://')
            || str_contains($trimmed, '..')
        ) {
            return null;
        }

        $allowedRoots = array_values(array_filter([
            realpath(storage_path('app/public')),
            realpath(public_path()),
        ]));

        $isInsideAllowedRoot = static function (string $path) use ($allowedRoots): ?string {
            $real = realpath($path);
            if ($real === false || !is_file($real)) {
                return null;
            }
            foreach ($allowedRoots as $root) {
                if (str_starts_with($real, rtrim($root, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR)) {
                    return $real;
                }
            }
            return null;
        };

        // Clean URL to local relative path strictly confined to public storage / public assets
        $clean = explode('?', explode('#', $trimmed)[0])[0];
        $clean = urldecode($clean);
        $clean = preg_replace('#^https?://[^/]+#i', '', $clean);
        $clean = preg_replace('#^/(?:efg27|ayc)(?=/|$)#i', '', $clean);
        $clean = preg_replace('#^/?storage/#i', '', $clean);
        $cleanRel = ltrim((string) $clean, '/');

        if ($cleanRel === '' || str_contains($cleanRel, '..') || str_contains($cleanRel, '\\')) {
            return null;
        }

        $sourceFile = null;
        $candidates = [
            storage_path("app/public/{$cleanRel}"),
            public_path("storage/{$cleanRel}"),
            public_path($cleanRel),
        ];

        foreach ($candidates as $c) {
            $verified = $isInsideAllowedRoot($c);
            if ($verified !== null) {
                $sourceFile = $verified;
                break;
            }
        }

        if (!$sourceFile) {
            return null;
        }

        $detectLogo = $isLogo
            || str_contains($sourceFile, '/brands/')
            || str_contains($sourceFile, '/branding/')
            || str_contains(strtolower(basename($sourceFile)), 'logo');

        // Generate or fetch cached derivative
        try {
            $mtime = filemtime($sourceFile);
            $cacheDir = storage_path('app/pdf_cache');
            if (!is_dir($cacheDir)) {
                @mkdir($cacheDir, 0755, true);
            }

            $hash = md5($sourceFile . '_' . $mtime . ($detectLogo ? '_logo' : '_photo_v13'));
            $ext = $detectLogo ? 'png' : 'jpg';
            $targetPath = "{$cacheDir}/{$hash}.{$ext}";

            if (file_exists($targetPath) && filesize($targetPath) > 0) {
                return $targetPath;
            }

            // Image reading with GD or Intervention Image
            if (extension_loaded('gd')) {
                $info = @getimagesize($sourceFile);
                if ($info) {
                    $mime = $info['mime'] ?? '';
                    $srcImg = match ($mime) {
                        'image/jpeg' => @imagecreatefromjpeg($sourceFile),
                        'image/png' => @imagecreatefrompng($sourceFile),
                        'image/webp' => function_exists('imagecreatefromwebp') ? @imagecreatefromwebp($sourceFile) : null,
                        default => null,
                    };

                    if ($srcImg) {
                        $origW = imagesx($srcImg);
                        $origH = imagesy($srcImg);

                        if ($detectLogo) {
                            // Brand logo: resize to crisp bounds (max 240w x 100h) and preserve PNG transparency
                            $maxW = 240;
                            $maxH = 100;
                            $ratio = min($maxW / $origW, $maxH / $origH, 1.0);
                            $newW = (int) max(1, round($origW * $ratio));
                            $newH = (int) max(1, round($origH * $ratio));

                            $dstImg = imagecreatetruecolor($newW, $newH);
                            imagealphablending($dstImg, false);
                            imagesavealpha($dstImg, true);
                            $transparent = imagecolorallocatealpha($dstImg, 255, 255, 255, 127);
                            imagefilledrectangle($dstImg, 0, 0, $newW, $newH, $transparent);
                            imagecopyresampled($dstImg, $srcImg, 0, 0, 0, 0, $newW, $newH, $origW, $origH);
                            imagepng($dstImg, $targetPath, 8);
                        } else {
                            // Product photo: resize to max 600x600, JPEG quality 80 for sharp gallery cards and lightweight PDF file size
                            $maxDim = 600;
                            if ($origW > $maxDim || $origH > $maxDim) {
                                $ratio = min($maxDim / $origW, $maxDim / $origH);
                                $newW = (int) max(1, round($origW * $ratio));
                                $newH = (int) max(1, round($origH * $ratio));
                            } else {
                                $newW = $origW;
                                $newH = $origH;
                            }

                            $dstImg = imagecreatetruecolor($newW, $newH);
                            $white = imagecolorallocate($dstImg, 255, 255, 255);
                            imagefilledrectangle($dstImg, 0, 0, $newW, $newH, $white);
                            imagecopyresampled($dstImg, $srcImg, 0, 0, 0, 0, $newW, $newH, $origW, $origH);
                            imagejpeg($dstImg, $targetPath, 80);
                        }

                        imagedestroy($srcImg);
                        imagedestroy($dstImg);
                        return $targetPath;
                    }
                }
            }

            return $sourceFile;
        } catch (\Throwable) {
            return $sourceFile;
        }
    }

    public const ISO_COUNTRY_NAMES = [
        'AF' => 'Afghanistan',
        'AX' => 'Åland Islands',
        'AL' => 'Albania',
        'DZ' => 'Algeria',
        'AS' => 'American Samoa',
        'AD' => 'Andorra',
        'AO' => 'Angola',
        'AI' => 'Anguilla',
        'AQ' => 'Antarctica',
        'AG' => 'Antigua and Barbuda',
        'AR' => 'Argentina',
        'AM' => 'Armenia',
        'AW' => 'Aruba',
        'AU' => 'Australia',
        'AT' => 'Austria',
        'AZ' => 'Azerbaijan',
        'BS' => 'Bahamas',
        'BH' => 'Bahrain',
        'BD' => 'Bangladesh',
        'BB' => 'Barbados',
        'BY' => 'Belarus',
        'BE' => 'Belgium',
        'BZ' => 'Belize',
        'BJ' => 'Benin',
        'BM' => 'Bermuda',
        'BT' => 'Bhutan',
        'BO' => 'Bolivia',
        'BQ' => 'Bonaire, Sint Eustatius and Saba',
        'BA' => 'Bosnia and Herzegovina',
        'BW' => 'Botswana',
        'BV' => 'Bouvet Island',
        'BR' => 'Brazil',
        'IO' => 'British Indian Ocean Territory',
        'BN' => 'Brunei Darussalam',
        'BG' => 'Bulgaria',
        'BF' => 'Burkina Faso',
        'BI' => 'Burundi',
        'CV' => 'Cabo Verde',
        'KH' => 'Cambodia',
        'CM' => 'Cameroon',
        'CA' => 'Canada',
        'KY' => 'Cayman Islands',
        'CF' => 'Central African Republic',
        'TD' => 'Chad',
        'CL' => 'Chile',
        'CN' => 'China',
        'CX' => 'Christmas Island',
        'CC' => 'Cocos (Keeling) Islands',
        'CO' => 'Colombia',
        'KM' => 'Comoros',
        'CG' => 'Congo',
        'CD' => 'Congo (Democratic Republic)',
        'CK' => 'Cook Islands',
        'CR' => 'Costa Rica',
        'CI' => 'Côte d\'Ivoire',
        'HR' => 'Croatia',
        'CU' => 'Cuba',
        'CW' => 'Curaçao',
        'CY' => 'Cyprus',
        'CZ' => 'Czech Republic',
        'DK' => 'Denmark',
        'DJ' => 'Djibouti',
        'DM' => 'Dominica',
        'DO' => 'Dominican Republic',
        'EC' => 'Ecuador',
        'EG' => 'Egypt',
        'SV' => 'El Salvador',
        'GQ' => 'Equatorial Guinea',
        'ER' => 'Eritrea',
        'EE' => 'Estonia',
        'SZ' => 'Eswatini',
        'ET' => 'Ethiopia',
        'FK' => 'Falkland Islands',
        'FO' => 'Faroe Islands',
        'FJ' => 'Fiji',
        'FI' => 'Finland',
        'FR' => 'France',
        'GF' => 'French Guiana',
        'PF' => 'French Polynesia',
        'TF' => 'French Southern Territories',
        'GA' => 'Gabon',
        'GM' => 'Gambia',
        'GE' => 'Georgia',
        'DE' => 'Germany',
        'GH' => 'Ghana',
        'GI' => 'Gibraltar',
        'GR' => 'Greece',
        'GL' => 'Greenland',
        'GD' => 'Grenada',
        'GP' => 'Guadeloupe',
        'GU' => 'Guam',
        'GT' => 'Guatemala',
        'GG' => 'Guernsey',
        'GN' => 'Guinea',
        'GW' => 'Guinea-Bissau',
        'GY' => 'Guyana',
        'HT' => 'Haiti',
        'HM' => 'Heard Island and McDonald Islands',
        'VA' => 'Holy See (Vatican City State)',
        'HN' => 'Honduras',
        'HK' => 'Hong Kong',
        'HU' => 'Hungary',
        'IS' => 'Iceland',
        'IN' => 'India',
        'ID' => 'Indonesia',
        'IR' => 'Iran',
        'IQ' => 'Iraq',
        'IE' => 'Ireland',
        'IM' => 'Isle of Man',
        'IL' => 'Israel',
        'IT' => 'Italy',
        'JM' => 'Jamaica',
        'JP' => 'Japan',
        'JE' => 'Jersey',
        'JO' => 'Jordan',
        'KZ' => 'Kazakhstan',
        'KE' => 'Kenya',
        'KI' => 'Kiribati',
        'KP' => 'Korea (Democratic People\'s Republic)',
        'KR' => 'Korea (Republic of)',
        'KW' => 'Kuwait',
        'KG' => 'Kyrgyzstan',
        'LA' => 'Lao People\'s Democratic Republic',
        'LV' => 'Latvia',
        'LB' => 'Lebanon',
        'LS' => 'Lesotho',
        'LR' => 'Liberia',
        'LY' => 'Libya',
        'LI' => 'Liechtenstein',
        'LT' => 'Lithuania',
        'LU' => 'Luxembourg',
        'MO' => 'Macao',
        'MG' => 'Madagascar',
        'MW' => 'Malawi',
        'MY' => 'Malaysia',
        'MV' => 'Maldives',
        'ML' => 'Mali',
        'MT' => 'Malta',
        'MH' => 'Marshall Islands',
        'MQ' => 'Martinique',
        'MR' => 'Mauritania',
        'MU' => 'Mauritius',
        'YT' => 'Mayotte',
        'MX' => 'Mexico',
        'FM' => 'Micronesia',
        'MD' => 'Moldova',
        'MC' => 'Monaco',
        'MN' => 'Mongolia',
        'ME' => 'Montenegro',
        'MS' => 'Montserrat',
        'MA' => 'Morocco',
        'MZ' => 'Mozambique',
        'MM' => 'Myanmar',
        'NA' => 'Namibia',
        'NR' => 'Nauru',
        'NP' => 'Nepal',
        'NL' => 'Netherlands',
        'NC' => 'New Caledonia',
        'NZ' => 'New Zealand',
        'NI' => 'Nicaragua',
        'NE' => 'Niger',
        'NG' => 'Nigeria',
        'NU' => 'Niue',
        'NF' => 'Norfolk Island',
        'MK' => 'North Macedonia',
        'MP' => 'Northern Mariana Islands',
        'NO' => 'Norway',
        'OM' => 'Oman',
        'PK' => 'Pakistan',
        'PW' => 'Palau',
        'PS' => 'Palestine',
        'PA' => 'Panama',
        'PG' => 'Papua New Guinea',
        'PY' => 'Paraguay',
        'PE' => 'Peru',
        'PH' => 'Philippines',
        'PN' => 'Pitcairn',
        'PL' => 'Poland',
        'PT' => 'Portugal',
        'PR' => 'Puerto Rico',
        'QA' => 'Qatar',
        'RE' => 'Réunion',
        'RO' => 'Romania',
        'RU' => 'Russian Federation',
        'RW' => 'Rwanda',
        'BL' => 'Saint Barthélemy',
        'SH' => 'Saint Helena',
        'KN' => 'Saint Kitts and Nevis',
        'LC' => 'Saint Lucia',
        'MF' => 'Saint Martin',
        'PM' => 'Saint Pierre and Miquelon',
        'VC' => 'Saint Vincent and the Grenadines',
        'WS' => 'Samoa',
        'SM' => 'San Marino',
        'ST' => 'Sao Tome and Principe',
        'SA' => 'Saudi Arabia',
        'SN' => 'Senegal',
        'RS' => 'Serbia',
        'SC' => 'Seychelles',
        'SL' => 'Sierra Leone',
        'SG' => 'Singapore',
        'SX' => 'Sint Maarten',
        'SK' => 'Slovakia',
        'SI' => 'Slovenia',
        'SB' => 'Solomon Islands',
        'SO' => 'Somalia',
        'ZA' => 'South Africa',
        'GS' => 'South Georgia and the South Sandwich Islands',
        'SS' => 'South Sudan',
        'ES' => 'Spain',
        'LK' => 'Sri Lanka',
        'SD' => 'Sudan',
        'SR' => 'Suriname',
        'SJ' => 'Svalbard and Jan Mayen',
        'SE' => 'Sweden',
        'CH' => 'Switzerland',
        'SY' => 'Syrian Arab Republic',
        'TW' => 'Taiwan',
        'TJ' => 'Tajikistan',
        'TZ' => 'Tanzania',
        'TH' => 'Thailand',
        'TL' => 'Timor-Leste',
        'TG' => 'Togo',
        'TK' => 'Tokelau',
        'TO' => 'Tonga',
        'TT' => 'Trinidad and Tobago',
        'TN' => 'Tunisia',
        'TR' => 'Turkey',
        'TM' => 'Turkmenistan',
        'TC' => 'Turks and Caicos Islands',
        'TV' => 'Tuvalu',
        'UG' => 'Uganda',
        'UA' => 'Ukraine',
        'AE' => 'United Arab Emirates',
        'GB' => 'United Kingdom',
        'US' => 'United States',
        'UM' => 'United States Minor Outlying Islands',
        'UY' => 'Uruguay',
        'UZ' => 'Uzbekistan',
        'VU' => 'Vanuatu',
        'VE' => 'Venezuela',
        'VN' => 'Viet Nam',
        'VG' => 'Virgin Islands (British)',
        'VI' => 'Virgin Islands (U.S.)',
        'WF' => 'Wallis and Futuna',
        'EH' => 'Western Sahara',
        'YE' => 'Yemen',
        'ZM' => 'Zambia',
        'ZW' => 'Zimbabwe',
    ];

    /**
     * Authoritatively resolve the full canonical country name from an ISO-2 code or text.
     */
    public static function resolveCountryName(?string $codeOrName): string
    {
        if ($codeOrName === null || trim($codeOrName) === '') {
            return 'International';
        }

        $trimmed = trim($codeOrName);
        $upper = strtoupper($trimmed);

        if (isset(static::ISO_COUNTRY_NAMES[$upper])) {
            return static::ISO_COUNTRY_NAMES[$upper];
        }

        foreach (static::ISO_COUNTRY_NAMES as $code => $name) {
            if (strcasecmp($trimmed, $name) === 0) {
                return $name;
            }
        }

        return $trimmed;
    }

    /**
     * Authoritatively resolve the ISO 3166-1 alpha-2 country code from a country name or code.
     */
    public static function resolveCountryCode(?string $nameOrCode): ?string
    {
        if ($nameOrCode === null || trim($nameOrCode) === '') {
            return null;
        }

        $trimmed = trim($nameOrCode);
        $upper = strtoupper($trimmed);

        if (isset(static::ISO_COUNTRY_NAMES[$upper])) {
            return $upper;
        }

        foreach (static::ISO_COUNTRY_NAMES as $code => $name) {
            if (strcasecmp($trimmed, $name) === 0) {
                return $code;
            }
        }

        return strlen($trimmed) === 2 ? $upper : null;
    }

    /**
     * Normalize Unicode string using Compatibility Decomposition and Canonical Composition (NFKC).
     * Converts formatting glyphs (such as Mathematical Bold/Sans/Italic alphanumerics, fullwidth forms,
     * and decorative typography) to standard readable UTF-8 characters, preventing '????' font glyph
     * corruption in PDF rendering engines like Dompdf and jsPDF.
     * Preserves genuine international characters, accents, numbers, punctuation, and currency symbols.
     */
    public static function normalizeUnicode(?string $text): string
    {
        if ($text === null || $text === '') {
            return '';
        }

        if (class_exists(\Normalizer::class)) {
            $normalized = \Normalizer::normalize($text, \Normalizer::FORM_KC);
            if ($normalized !== false && $normalized !== null) {
                return trim($normalized);
            }
        }

        return trim($text);
    }

    /**
     * Build an immutable commercial document snapshot.
     * Freezes Exporter details, Beneficiary Bank coordinates, and Tax configuration.
     *
     * @param float|null $taxRate Applied tax percentage (e.g. 0.00 or 5.00)
     * @param float|null $taxAmount Calculated tax amount in USD
     * @param float|null $subtotal Goods subtotal
     * @param float|null $discount Applicable discounts
     * @param string $currency Currency code (default USD)
     * @return array
     */
    public static function captureSnapshotData(
        ?float $taxRate = null,
        ?float $taxAmount = null,
        ?float $subtotal = null,
        ?float $discount = null,
        string $currency = 'USD',
        bool $freezeIdentity = false
    ): array {
        $taxService = app(\App\Services\Tax\TaxCalculationService::class);
        $effectiveTaxRate = $taxRate !== null
            ? max(0.0, min(100.0, round($taxRate, 2)))
            : $taxService->getEffectiveTaxRate();

        $cleanSubtotal = $subtotal !== null ? max(0.0, round($subtotal, 2)) : 0.0;
        $cleanDiscount = $discount !== null ? max(0.0, round($discount, 2)) : 0.0;
        $netMerchandise = max(0.0, round($cleanSubtotal - $cleanDiscount, 2));

        $effectiveTaxAmount = $taxAmount !== null
            ? max(0.0, round($taxAmount, 2))
            : round($netMerchandise * ($effectiveTaxRate / 100.0), 2);

        $exporterData = null;
        $bankData = null;
        $identityFrozenAt = null;

        if ($freezeIdentity) {
            $exporter = static::getExporterProfile();
            $bank = static::getBankDetailsForCurrency($currency, true);

            $exporterData = [
                'company_name' => $exporter['company_name'] ?? 'AYAAN CLOTHING',
                'legal_name' => $exporter['legal_name'] ?? ($exporter['company_name'] ?? 'AYAAN CLOTHING'),
                'business_type' => $exporter['business_type'] ?? 'Ready-made Garments Manufacturer & Exporter',
                'tagline' => $exporter['tagline'] ?? 'Ready-made Garments Manufacturer & Exporter',
                'address' => $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
                'office_address' => $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
                'country_of_origin' => $exporter['country_of_origin'] ?? 'Bangladesh',
                'country' => $exporter['country'] ?? 'Bangladesh',
                'country_code' => $exporter['country_code'] ?? 'BD',
                'contact_email' => $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com'),
                'email' => $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com'),
                'whatsapp_display' => $exporter['whatsapp_display'] ?? '+880 1620-853502',
                'whatsapp_number' => $exporter['whatsapp_number'] ?? '8801620853502',
                'reg_number' => $exporter['reg_number'] ?? 'TRAD/DNCC/012458/2022',
                'tin_number' => $exporter['tin_number'] ?? null,
                'bin_number' => $exporter['bin_number'] ?? null,
                'erc_number' => $exporter['erc_number'] ?? null,
            ];

            $bankData = [
                'bank_name' => $bank['bank_name'] ?? 'Pubali Bank Limited',
                'account_title' => $bank['account_title'] ?? 'M/S AYAAN  CLOTHING',
                'account_name' => $bank['account_title'] ?? 'M/S AYAAN  CLOTHING',
                'beneficiary_name' => $bank['beneficiary_name'] ?? ($bank['account_title'] ?? 'M/S AYAAN  CLOTHING'),
                'account_number' => (string) ($bank['account_number'] ?? '1788-901-044316'),
                'account_no' => (string) ($bank['account_number'] ?? '1788-901-044316'),
                'swift_code' => $bank['swift_code'] ?? 'PUBABDDH210',
                'branch' => $bank['branch'] ?? 'Nawabpur Road Branch',
                'branch_name' => $bank['branch'] ?? 'Nawabpur Road Branch',
                'bank_address' => $bank['bank_address'] ?? "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh",
                'routing_number' => isset($bank['routing_number']) ? (string) $bank['routing_number'] : '175271894',
                'currency' => strtoupper($currency),
            ];

            $identityFrozenAt = now()->toIso8601String();
        }

        return [
            'schema_version' => '2.0',
            'financial_snapshot_at' => now()->toIso8601String(),
            'document_identity_frozen_at' => $identityFrozenAt,
            'exporter' => $exporterData,
            'bank' => $bankData,
            'tax' => [
                'rate_percent' => $effectiveTaxRate,
                'rate_multiplier' => round($effectiveTaxRate / 100.0, 4),
                'taxable_base' => 'net_merchandise_after_discount',
                'net_merchandise_value' => $netMerchandise,
                'tax_amount' => $effectiveTaxAmount,
                'tax_label' => $taxService->getTaxLabel(),
                'formatted_label' => ($effectiveTaxAmount > 0.0001 && $effectiveTaxRate <= 0.0001)
                    ? $taxService->getTaxLabel()
                    : sprintf('%s (%.2f%%)', $taxService->getTaxLabel(), $effectiveTaxRate),
                'is_enabled' => $taxService->isTaxEnabled(),
            ],
            'financials' => [
                'currency' => strtoupper($currency),
                'subtotal' => $cleanSubtotal,
                'discount' => $cleanDiscount,
                'net_merchandise' => $netMerchandise,
                'tax_rate' => $effectiveTaxRate,
                'tax_amount' => $effectiveTaxAmount,
                'shipping_treatment' => 'excluded_from_taxable_base',
                'total_payable' => round($netMerchandise + $effectiveTaxAmount, 2),
            ],
        ];
    }

    /**
     * Authoritatively freeze the Commercial Document Identity Snapshot (Exporter & Bank)
     * when the first commercial document (PI/CI) is generated or issued.
     * Idempotent: If already frozen, preserves existing snapshot byte-for-byte.
     */
    public static function ensureCommercialIdentitySnapshot(Order $order, ?string $currency = 'USD'): array
    {
        $snapshot = $order->document_snapshot;

        $hasExporter = is_array($snapshot) && !empty($snapshot['exporter']) && is_array($snapshot['exporter']);
        $hasBank = is_array($snapshot) && !empty($snapshot['bank']) && is_array($snapshot['bank']);

        if ($hasExporter && $hasBank) {
            return $snapshot;
        }

        if (!is_array($snapshot)) {
            $snapshot = [];
        }

        // Initialize financial snapshot if missing
        if (empty($snapshot['tax']) || empty($snapshot['financials'])) {
            $taxRate = $order->tax_rate !== null ? (float) $order->tax_rate : null;
            $subtotal = (float) ($order->subtotal ?? 0.0);
            $discount = (float) ($order->discount_amount ?? 0.0);
            $taxAmount = (float) ($order->tax_amount ?? ($taxRate !== null ? round(max(0, $subtotal - $discount) * ($taxRate / 100.0), 2) : 0.0));
            $netMerchandise = max(0.0, round($subtotal - $discount, 2));

            $snapshot['tax'] = [
                'rate_percent' => $taxRate,
                'rate_multiplier' => $taxRate !== null ? round($taxRate / 100.0, 4) : null,
                'taxable_base' => 'net_merchandise_after_discount',
                'net_merchandise_value' => $netMerchandise,
                'tax_amount' => $taxAmount,
                'tax_label' => 'Tax',
                'formatted_label' => ($taxAmount > 0.0001 && ($taxRate === null || $taxRate <= 0.0001))
                    ? 'Tax:'
                    : ($taxRate !== null ? sprintf('Tax (%.2f%%)', $taxRate) : 'Tax:'),
            ];
            $snapshot['financials'] = [
                'currency' => strtoupper($currency ?: ($order->currency ?: 'USD')),
                'subtotal' => $subtotal,
                'discount' => $discount,
                'net_merchandise' => $netMerchandise,
                'tax_rate' => $taxRate,
                'tax_amount' => $taxAmount,
                'shipping_treatment' => 'excluded_from_taxable_base',
                'total_payable' => round($netMerchandise + $taxAmount, 2),
            ];
        }

        // Freeze current active Exporter and Bank profile
        $exporter = static::getExporterProfile();
        $bank = static::getBankDetailsForCurrency($currency ?: ($order->currency ?: 'USD'), true);

        $snapshot['exporter'] = [
            'company_name' => $exporter['company_name'] ?? 'AYAAN CLOTHING',
            'legal_name' => $exporter['legal_name'] ?? ($exporter['company_name'] ?? 'AYAAN CLOTHING'),
            'business_type' => $exporter['business_type'] ?? 'Ready-made Garments Manufacturer & Exporter',
            'tagline' => $exporter['tagline'] ?? 'Ready-made Garments Manufacturer & Exporter',
            'address' => $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
            'office_address' => $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
            'country_of_origin' => $exporter['country_of_origin'] ?? 'Bangladesh',
            'country' => $exporter['country'] ?? 'Bangladesh',
            'country_code' => $exporter['country_code'] ?? 'BD',
            'contact_email' => $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com'),
            'email' => $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com'),
            'whatsapp_display' => $exporter['whatsapp_display'] ?? '+880 1620-853502',
            'whatsapp_number' => $exporter['whatsapp_number'] ?? '8801620853502',
            'reg_number' => $exporter['reg_number'] ?? 'TRAD/DNCC/012458/2022',
            'tin_number' => $exporter['tin_number'] ?? null,
            'bin_number' => $exporter['bin_number'] ?? null,
            'erc_number' => $exporter['erc_number'] ?? null,
        ];

        $snapshot['bank'] = [
            'bank_name' => $bank['bank_name'] ?? 'Pubali Bank Limited',
            'account_title' => $bank['account_title'] ?? 'M/S AYAAN  CLOTHING',
            'account_name' => $bank['account_title'] ?? 'M/S AYAAN  CLOTHING',
            'beneficiary_name' => $bank['beneficiary_name'] ?? ($bank['account_title'] ?? 'M/S AYAAN  CLOTHING'),
            'account_number' => (string) ($bank['account_number'] ?? '1788-901-044316'),
            'account_no' => (string) ($bank['account_number'] ?? '1788-901-044316'),
            'swift_code' => $bank['swift_code'] ?? 'PUBABDDH210',
            'branch' => $bank['branch'] ?? 'Nawabpur Road Branch',
            'branch_name' => $bank['branch'] ?? 'Nawabpur Road Branch',
            'bank_address' => $bank['bank_address'] ?? "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh",
            'routing_number' => isset($bank['routing_number']) ? (string) $bank['routing_number'] : '175271894',
            'currency' => strtoupper($currency ?: ($order->currency ?: 'USD')),
        ];

        $snapshot['document_identity_frozen_at'] = now()->toIso8601String();

        $order->document_snapshot = $snapshot;
        if ($order->exists) {
            $order->saveQuietly();
        }

        return $snapshot;
    }

    /**
     * Authoritatively freeze the Commercial Document Identity Snapshot for Quotations.
     */
    public static function ensureCommercialIdentitySnapshotForQuotation(Quotation $quotation, ?string $currency = 'USD'): array
    {
        $snapshot = $quotation->document_snapshot;

        $hasExporter = is_array($snapshot) && !empty($snapshot['exporter']) && is_array($snapshot['exporter']);
        $hasBank = is_array($snapshot) && !empty($snapshot['bank']) && is_array($snapshot['bank']);

        if ($hasExporter && $hasBank) {
            return $snapshot;
        }

        if (!is_array($snapshot)) {
            $snapshot = [];
        }

        if (empty($snapshot['tax']) || empty($snapshot['financials'])) {
            $taxRate = isset($quotation->tax_rate) ? (float) $quotation->tax_rate : 0.00;
            $subtotal = (float) ($quotation->subtotal ?? 0.0);
            $discount = (float) ($quotation->discount_total ?? 0.0);
            $taxAmount = (float) ($quotation->tax_amount ?? 0.0);

            $finSnapshot = static::captureSnapshotData(
                taxRate: $taxRate,
                taxAmount: $taxAmount,
                subtotal: $subtotal,
                discount: $discount,
                currency: $currency ?: 'USD',
                freezeIdentity: false
            );
            $snapshot = array_merge($finSnapshot, $snapshot);
        }

        $exporter = static::getExporterProfile();
        $bank = static::getBankDetailsForCurrency($currency ?: 'USD', true);

        $snapshot['exporter'] = [
            'company_name' => $exporter['company_name'] ?? 'AYAAN CLOTHING',
            'legal_name' => $exporter['legal_name'] ?? ($exporter['company_name'] ?? 'AYAAN CLOTHING'),
            'business_type' => $exporter['business_type'] ?? 'Ready-made Garments Manufacturer & Exporter',
            'tagline' => $exporter['tagline'] ?? 'Ready-made Garments Manufacturer & Exporter',
            'address' => $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
            'office_address' => $exporter['address'] ?? 'House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh',
            'country_of_origin' => $exporter['country_of_origin'] ?? 'Bangladesh',
            'country' => $exporter['country'] ?? 'Bangladesh',
            'country_code' => $exporter['country_code'] ?? 'BD',
            'contact_email' => $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com'),
            'email' => $exporter['contact_email'] ?? ($exporter['email'] ?? 'sales@ayaanclothing.com'),
            'whatsapp_display' => $exporter['whatsapp_display'] ?? '+880 1620-853502',
            'whatsapp_number' => $exporter['whatsapp_number'] ?? '8801620853502',
            'reg_number' => $exporter['reg_number'] ?? 'TRAD/DNCC/012458/2022',
            'tin_number' => $exporter['tin_number'] ?? null,
            'bin_number' => $exporter['bin_number'] ?? null,
            'erc_number' => $exporter['erc_number'] ?? null,
        ];

        $snapshot['bank'] = [
            'bank_name' => $bank['bank_name'] ?? 'Pubali Bank Limited',
            'account_title' => $bank['account_title'] ?? 'M/S AYAAN  CLOTHING',
            'account_name' => $bank['account_title'] ?? 'M/S AYAAN  CLOTHING',
            'beneficiary_name' => $bank['beneficiary_name'] ?? ($bank['account_title'] ?? 'M/S AYAAN  CLOTHING'),
            'account_number' => (string) ($bank['account_number'] ?? '1788-901-044316'),
            'account_no' => (string) ($bank['account_number'] ?? '1788-901-044316'),
            'swift_code' => $bank['swift_code'] ?? 'PUBABDDH210',
            'branch' => $bank['branch'] ?? 'Nawabpur Road Branch',
            'branch_name' => $bank['branch'] ?? 'Nawabpur Road Branch',
            'bank_address' => $bank['bank_address'] ?? "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh",
            'routing_number' => isset($bank['routing_number']) ? (string) $bank['routing_number'] : '175271894',
            'currency' => strtoupper($currency ?: 'USD'),
        ];

        $snapshot['document_identity_frozen_at'] = now()->toIso8601String();

        $quotation->document_snapshot = $snapshot;
        if ($quotation->exists) {
            $quotation->saveQuietly();
        }

        return $snapshot;
    }

    /**
     * Authoritatively resolve the Exporter profile for a document.
     * Favors frozen document snapshot if present, otherwise reads current system settings.
     */
    public static function resolveExporter(?array $snapshot = null): array
    {
        if (is_array($snapshot) && !empty($snapshot['exporter'])) {
            return array_merge(static::getExporterProfile(), $snapshot['exporter']);
        }
        return static::getExporterProfile();
    }

    /**
     * Authoritatively resolve Beneficiary Bank details for a document.
     * Favors frozen document snapshot if present, otherwise reads current default bank profile.
     */
    public static function resolveBankDetails(?array $snapshot = null, ?string $currency = 'USD'): array
    {
        if (is_array($snapshot) && !empty($snapshot['bank'])) {
            $bank = $snapshot['bank'];
            return [
                'bank_name' => $bank['bank_name'] ?? 'Pubali Bank Limited',
                'account_title' => $bank['account_title'] ?? 'M/S AYAAN CLOTHING',
                'account_name' => $bank['account_title'] ?? 'M/S AYAAN CLOTHING',
                'beneficiary_name' => $bank['beneficiary_name'] ?? ($bank['account_title'] ?? 'M/S AYAAN CLOTHING'),
                'account_number' => (string) ($bank['account_number'] ?? '1788-901-044316'),
                'account_no' => (string) ($bank['account_number'] ?? '1788-901-044316'),
                'swift_code' => $bank['swift_code'] ?? 'PUBABDDH210',
                'branch' => $bank['branch'] ?? 'Nawabpur Road Branch',
                'branch_name' => $bank['branch'] ?? 'Nawabpur Road Branch',
                'bank_address' => $bank['bank_address'] ?? 'Nawabpur Road Branch, Dhaka, Bangladesh',
                'routing_number' => isset($bank['routing_number']) ? (string) $bank['routing_number'] : null,
                'currency' => strtoupper($bank['currency'] ?? ($currency ?: 'USD')),
                'is_active' => true,
                'is_default' => true,
            ];
        }
        return static::getBankDetails($currency ?: 'USD');
    }
}

