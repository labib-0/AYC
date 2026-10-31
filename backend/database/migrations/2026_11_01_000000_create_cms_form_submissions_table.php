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
        if (!Schema::hasTable('cms_form_submissions')) {
            Schema::create('cms_form_submissions', function (Blueprint $table) {
                $table->id();
                $table->uuid('uuid')->unique();
                $table->string('form_key', 100);
                $table->unsignedBigInteger('page_id')->nullable();
                $table->string('section_id', 100)->nullable();
                $table->string('form_title', 255)->nullable();
                $table->json('responses'); // JSON map of field_id => submitted answer
                $table->json('field_labels')->nullable(); // Historical snapshot of field_id => question label
                $table->string('submitter_name', 255)->nullable();
                $table->string('submitter_email', 255)->nullable();
                $table->enum('status', ['new', 'read'])->default('new');
                $table->string('ip_address', 45)->nullable();
                $table->text('user_agent')->nullable();
                $table->timestamp('submitted_at');
                $table->timestamps();

                $table->index('form_key', 'idx_cfs_form_key');
                $table->index('page_id', 'idx_cfs_page_id');
                $table->index('status', 'idx_cfs_status');
                $table->index('submitted_at', 'idx_cfs_submitted_at');
                $table->index('submitter_email', 'idx_cfs_submitter_email');
                $table->index('submitter_name', 'idx_cfs_submitter_name');

                $table->foreign('page_id')
                    ->references('id')
                    ->on('cms_pages')
                    ->onDelete('set null');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('cms_form_submissions');
    }
};

