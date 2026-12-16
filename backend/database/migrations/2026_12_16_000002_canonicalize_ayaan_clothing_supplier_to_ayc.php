<?php

use App\Models\Product;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasTable('products') || !Schema::hasColumn('products', 'supplier_name')) {
            return;
        }

        $candidates = DB::table('products')
            ->select(['id', 'supplier_id', 'supplier_name'])
            ->where(function ($query) {
                $query->whereNull('supplier_name')
                    ->orWhereRaw("TRIM(COALESCE(supplier_name, '')) = ''")
                    ->orWhereRaw("LOWER(COALESCE(supplier_name, '')) LIKE ?", ['%ayc%'])
                    ->orWhereRaw("LOWER(COALESCE(supplier_name, '')) LIKE ?", ['%ayaan%']);
            })
            ->get();

        $idsToNormalize = [];
        foreach ($candidates as $row) {
            $rawName = (string) ($row->supplier_name ?? '');
            if (trim($rawName) === '' && !empty($row->supplier_id)) {
                continue;
            }
            if (Product::isDefaultSupplierAlias($rawName) && $rawName !== Product::DEFAULT_SUPPLIER_NAME) {
                $idsToNormalize[] = (int) $row->id;
            }
        }

        foreach (array_chunk($idsToNormalize, 200) as $chunk) {
            DB::table('products')
                ->whereIn('id', $chunk)
                ->update(['supplier_name' => Product::DEFAULT_SUPPLIER_NAME]);
        }
    }

    public function down(): void
    {
        // Data canonicalization only ('Ayaan Clothing' / 'ayc' -> 'AYC').
    }
};
