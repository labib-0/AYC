<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class CmsFormSubmission extends Model
{
    use HasFactory;

    protected $table = 'cms_form_submissions';

    public const STATUS_NEW = 'new';
    public const STATUS_READ = 'read';

    protected static function booted(): void
    {
        static::creating(function (self $model) {
            if (empty($model->uuid)) {
                $model->uuid = (string) Str::uuid();
            }
        });
    }

    protected $fillable = [
        'uuid',
        'idempotency_key',
        'form_key',
        'page_id',
        'section_id',
        'form_title',
        'responses',
        'field_labels',
        'submitter_name',
        'submitter_email',
        'status',
        'ip_address',
        'user_agent',
        'submitted_at',
    ];

    protected function casts(): array
    {
        return [
            'responses'    => 'array',
            'field_labels' => 'array',
            'submitted_at' => 'datetime',
        ];
    }

    /* ─── SCOPES ─── */

    public function scopeForForm(Builder $query, string $formKey): Builder
    {
        return $query->where('form_key', $formKey);
    }

    public function scopeNew(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_NEW);
    }

    public function scopeRead(Builder $query): Builder
    {
        return $query->where('status', self::STATUS_READ);
    }

    public function scopeForIdempotency(Builder $query, string $key): Builder
    {
        return $query->where('idempotency_key', $key);
    }

    /* ─── RELATIONSHIPS ─── */

    public function page(): BelongsTo
    {
        return $this->belongsTo(CmsPage::class, 'page_id');
    }
}

