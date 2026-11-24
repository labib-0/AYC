<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * @deprecated Deprecated under single-pool inventory architecture.
 * Physical stock is now managed globally per product/variant without warehouse allocation.
 */
class Warehouse extends Model
{
    protected $guarded = [];

    public $timestamps = false;

    public static function create(array $attributes = [])
    {
        $instance = new static($attributes);
        $instance->id = $attributes['id'] ?? 1;
        $instance->name = $attributes['name'] ?? 'Main Inventory Pool';
        $instance->code = $attributes['code'] ?? 'MAIN';
        $instance->is_active = $attributes['is_active'] ?? true;
        $instance->exists = true;
        return $instance;
    }

    public static function firstOrCreate(array $attributes = [], array $values = [])
    {
        return static::create(array_merge($attributes, $values));
    }

    public static function updateOrCreate(array $attributes = [], array $values = [])
    {
        return static::create(array_merge($attributes, $values));
    }

    public static function find($id, $columns = ['*'])
    {
        return static::create(['id' => $id]);
    }

    public static function findOrFail($id, $columns = ['*'])
    {
        return static::create(['id' => $id]);
    }

    public function save(array $options = [])
    {
        $this->id = $this->id ?? 1;
        $this->exists = true;
        return true;
    }

    public function delete()
    {
        return true;
    }

    public static function all($columns = ['*'])
    {
        return collect([static::create(['id' => 1, 'name' => 'Main Inventory Pool', 'code' => 'MAIN'])]);
    }

    public static function __callStatic($method, $parameters)
    {
        if (in_array($method, ['where', 'whereNull', 'whereNotNull', 'orderBy'])) {
            return new class {
                public function where(...$args) { return $this; }
                public function update(...$args) { return 0; }
                public function delete() { return 0; }
                public function first() { return Warehouse::create(); }
                public function get() { return collect([Warehouse::create()]); }
            };
        }
        return parent::__callStatic($method, $parameters);
    }
}
