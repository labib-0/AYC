<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Replace full-table email and google_id unique constraints with active-only partial
     * normalized unique indexes on PostgreSQL so deleted/archived users release their emails.
     */
    public function up(): void
    {
        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_unique');
            DB::statement('DROP INDEX IF EXISTS users_email_unique');

            DB::statement('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_google_id_unique');
            DB::statement('DROP INDEX IF EXISTS users_google_id_unique');

            // Normalize case/whitespace for active email identities prior to indexing
            DB::statement("
                UPDATE users
                SET email = LOWER(TRIM(email))
                WHERE email IS NOT NULL
                  AND email <> LOWER(TRIM(email))
                  AND NOT EXISTS (
                      SELECT 1
                      FROM users u2
                      WHERE u2.id <> users.id
                        AND u2.deleted_at IS NULL
                        AND u2.email IS NOT NULL
                        AND LOWER(TRIM(u2.email)) = LOWER(TRIM(users.email))
                  )
            ");

            DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS users_active_lower_email_unique ON users (LOWER(email)) WHERE deleted_at IS NULL AND email IS NOT NULL');
            DB::statement('CREATE UNIQUE INDEX IF NOT EXISTS users_active_google_id_unique ON users (google_id) WHERE deleted_at IS NULL AND google_id IS NOT NULL');
        }
    }

    /**
     * Reverse the partial indexes only when safe to do so cleanly.
     */
    public function down(): void
    {
        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS users_active_lower_email_unique');
            DB::statement('DROP INDEX IF EXISTS users_active_google_id_unique');
        }
    }
};
