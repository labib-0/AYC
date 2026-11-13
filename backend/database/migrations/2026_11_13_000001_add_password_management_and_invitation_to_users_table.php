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
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'password_change_required')) {
                $table->boolean('password_change_required')
                    ->default(false)
                    ->after('password')
                    ->comment('Forces the user to choose a private password upon next login');
            }

            if (! Schema::hasColumn('users', 'invitation_status')) {
                $table->string('invitation_status', 30)
                    ->nullable()
                    ->after('status')
                    ->index()
                    ->comment('Lifecycle of administrative invitation: pending, sent, completed, failed');
            }

            if (! Schema::hasColumn('users', 'invitation_sent_at')) {
                $table->timestamp('invitation_sent_at')
                    ->nullable()
                    ->after('invitation_status');
            }

            if (! Schema::hasColumn('users', 'invitation_error')) {
                $table->text('invitation_error')
                    ->nullable()
                    ->after('invitation_sent_at');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $columnsToDrop = [];
            foreach (['password_change_required', 'invitation_status', 'invitation_sent_at', 'invitation_error'] as $col) {
                if (Schema::hasColumn('users', $col)) {
                    $columnsToDrop[] = $col;
                }
            }
            if (! empty($columnsToDrop)) {
                $table->dropColumn($columnsToDrop);
            }
        });
    }
};

