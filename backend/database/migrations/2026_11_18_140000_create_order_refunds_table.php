<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (!Schema::hasTable('order_refunds')) {
            Schema::create('order_refunds', function (Blueprint $table) {
                $table->id();
                $table->foreignId('order_id')->constrained('orders')->cascadeOnDelete();
                $table->foreignId('payment_id')->nullable()->constrained('payments')->nullOnDelete();
                $table->foreignId('admin_user_id')->nullable()->constrained('users')->nullOnDelete();
                $table->decimal('amount', 12, 2);
                $table->string('currency', 10)->default('USD');
                $table->string('refund_method', 50)->default('manual_recorded');
                $table->string('transaction_id', 100)->nullable()->index();
                $table->date('refund_date')->nullable();
                $table->text('reason');
                $table->string('status', 30)->default('completed')->index(); // completed, manual_recorded, pending, failed
                $table->string('proof_path', 500)->nullable();
                $table->string('proof_filename', 255)->nullable();
                $table->string('proof_mime_type', 100)->nullable();
                $table->unsignedBigInteger('proof_size')->nullable();
                $table->text('admin_notes')->nullable();
                $table->text('customer_notes')->nullable();
                $table->timestamps();

                $table->index(['order_id', 'status']);
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('order_refunds');
    }
};
