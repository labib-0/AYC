<?php

namespace Database\Factories;

use App\Models\Brand;
use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Product>
 */
class ProductFactory extends Factory
{
    protected $model = Product::class;

    public function definition(): array
    {
        $name = fake()->unique()->words(3, true);
        $wholesalePrice = fake()->randomFloat(2, 20, 200);

        return [
            'brand_id' => Brand::factory(),
            'product_id' => 'AYC-' . date('Y') . '-' . fake()->unique()->numerify('####'),
            'name' => ucwords($name),
            'slug' => Str::slug($name) . '-' . fake()->unique()->numberBetween(100, 999),
            'sku' => 'AYN-' . strtoupper(fake()->unique()->lexify('???-???')),
            'short_description' => fake()->sentence(),
            'description' => fake()->paragraph(),
            'material' => '100% Cotton',
            'color_name' => fake()->safeColorName(),
            'color_hex' => fake()->hexColor(),
            'audience' => fake()->randomElement(['MEN', 'WOMEN', 'BOYS', 'GIRLS', 'UNISEX']),
            'product_type' => 'Apparel',
            'wholesale_price' => $wholesalePrice,
            'msrp_price' => $wholesalePrice * 1.6,
            'cost_price' => $wholesalePrice * 0.6,
            'moq' => 1,
            'status' => 'published',
            'is_pinned' => false,
            'is_featured' => false,
            'is_hot' => false,
            'is_new' => false,
            'is_limited_deal' => false,
            'is_best_deal' => false,
            'weight_grams' => fake()->numberBetween(150, 600),
            'shipping_door_to_door_default_usd' => 2.50,
            'shipping_fob_default_usd' => 1.00,
        ];
    }

    public function withoutShippingPricing(): static
    {
        return $this->state(fn () => [
            'shipping_door_to_door_default_usd' => null,
            'shipping_fob_default_usd' => null,
        ]);
    }

    public function featured(): static
    {
        return $this->state(fn () => ['is_featured' => true]);
    }

    public function pinned(): static
    {
        return $this->state(fn () => ['is_pinned' => true]);
    }

    public function hot(): static
    {
        return $this->state(fn () => ['is_hot' => true]);
    }

    public function isNew(): static
    {
        return $this->state(fn () => ['is_new' => true]);
    }

    public function draft(): static
    {
        return $this->state(fn () => ['status' => 'draft']);
    }
}
