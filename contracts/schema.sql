-- =============================================================================
-- AYAAN CLOTHING (AYC) — AUTHORITATIVE POSTGRESQL 16 PRODUCTION SCHEMA DDL
-- Reconstructed from 110 Migrations (0001_01_01_000000 to 2026_11_15_000001)
-- Production Release Baseline: 38afbff0ca45f468b0f4fff685dc8175936d09cc
-- Active Production Release: release_20261126_093438_de87539 on Hostinger VPS (200.97.169.230)
-- Target Engine: PostgreSQL 16.x / Hostinger VPS
-- Note: 'promotions' table permanently dropped via 2026_09_26_000003; 'product_shipping_country_rates' added via 2026_11_26_000005. Total SQL DDL tables: 61.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- -----------------------------------------------------------------------------
-- Table: activities
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS activities (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT,
    type VARCHAR(100) NOT NULL,
    action VARCHAR(100) NOT NULL,
    description TEXT NOT NULL,
    subject_type VARCHAR(255),
    subject_id BIGINT,
    properties JSONB,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_activities_user_id ON activities (user_id);
CREATE INDEX IF NOT EXISTS idx_activities_type ON activities (type);
CREATE INDEX IF NOT EXISTS idx_activities_subject ON activities (subject_type, subject_id);
CREATE INDEX IF NOT EXISTS idx_activities_created_at ON activities (created_at);

-- -----------------------------------------------------------------------------
-- Table: users
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE,
    email_verified_at TIMESTAMPTZ,
    password VARCHAR(255) NOT NULL,
    password_change_required BOOLEAN NOT NULL DEFAULT FALSE,
    role VARCHAR(50) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    status VARCHAR(50) NOT NULL DEFAULT 'active',
    access_level VARCHAR(50) DEFAULT 'admin',
    permissions JSONB,
    is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    invitation_status VARCHAR(30),
    invitation_sent_at TIMESTAMPTZ,
    invitation_error TEXT,
    phone VARCHAR(50),
    company_name VARCHAR(255),
    tax_id VARCHAR(100),
    b2b_approval_status VARCHAR(30) NOT NULL DEFAULT 'approved',
    b2b_payment_terms VARCHAR(50) DEFAULT 'net_30',
    google_id VARCHAR(255) UNIQUE,
    google_avatar VARCHAR(500),
    remember_token VARCHAR(100),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);
CREATE INDEX IF NOT EXISTS idx_users_status ON users (status);
CREATE INDEX IF NOT EXISTS idx_users_b2b_approval ON users (b2b_approval_status);
CREATE INDEX IF NOT EXISTS idx_users_is_demo ON users (is_demo);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at);

-- -----------------------------------------------------------------------------
-- Table: addresses
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS addresses (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    type VARCHAR(50) NOT NULL DEFAULT 'shipping',
    name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    address_line1 VARCHAR(255) NOT NULL,
    address_line2 VARCHAR(255),
    city VARCHAR(100) NOT NULL,
    state VARCHAR(100),
    postal_code VARCHAR(20) NOT NULL,
    country VARCHAR(100) NOT NULL DEFAULT 'Bangladesh',
    country_code VARCHAR(2) NOT NULL DEFAULT 'BD',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_addresses_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses (user_id);
CREATE INDEX IF NOT EXISTS idx_addresses_is_default ON addresses (is_default);

-- -----------------------------------------------------------------------------
-- Table: suppliers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS suppliers (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    contact_name VARCHAR(255),
    email VARCHAR(255),
    phone VARCHAR(50),
    address TEXT,
    country VARCHAR(100) DEFAULT 'Bangladesh',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_suppliers_is_active ON suppliers (is_active);

-- -----------------------------------------------------------------------------
-- Table: brands
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS brands (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    logo_url TEXT,
    website VARCHAR(255),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_featured_on_landing BOOLEAN NOT NULL DEFAULT FALSE,
    landing_sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_brands_slug ON brands (slug);
CREATE INDEX IF NOT EXISTS idx_brands_sort_order ON brands (sort_order);
CREATE INDEX IF NOT EXISTS idx_brands_is_active ON brands (is_active);

-- -----------------------------------------------------------------------------
-- Table: categories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    image_url TEXT,
    accent_color VARCHAR(50),
    seo_title VARCHAR(255),
    seo_description TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_featured_on_landing BOOLEAN NOT NULL DEFAULT FALSE,
    landing_sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories (slug);
CREATE INDEX IF NOT EXISTS idx_categories_sort_order ON categories (sort_order);
CREATE INDEX IF NOT EXISTS idx_categories_is_active ON categories (is_active);

-- -----------------------------------------------------------------------------
-- Table: categories_image_url_backup
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories_image_url_backup (
    id BIGSERIAL PRIMARY KEY,
    category_id BIGINT NOT NULL,
    image_url TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Table: products
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
    id BIGSERIAL PRIMARY KEY,
    product_id VARCHAR(50) UNIQUE,
    supplier_id BIGINT,
    supplier_name VARCHAR(255),
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    short_description TEXT,
    product_type VARCHAR(50) DEFAULT 'STANDARD',
    design_type VARCHAR(50) DEFAULT 'ORIGINAL',
    audience VARCHAR(50) DEFAULT 'ADULT',
    category_id BIGINT,
    brand_id BIGINT,
    wholesale_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (wholesale_price >= 0),
    bulk_price NUMERIC(12, 2) CHECK (bulk_price >= 0),
    bulk_threshold INTEGER CHECK (bulk_threshold >= 0),
    bulk_pricing_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    full_stock_price NUMERIC(12, 2) CHECK (full_stock_price >= 0),
    retail_price NUMERIC(12, 2) CHECK (retail_price >= 0),
    moq INTEGER NOT NULL DEFAULT 1 CHECK (moq >= 1),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    weight_grams INTEGER,
    unit_weight_kg NUMERIC(12, 6),
    shipping_door_to_door_default_usd NUMERIC(10, 2),
    shipping_fob_default_usd NUMERIC(10, 2),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    featured_sort_order INTEGER NOT NULL DEFAULT 0,
    is_hot BOOLEAN NOT NULL DEFAULT FALSE,
    is_new BOOLEAN NOT NULL DEFAULT FALSE,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    pinned_order INTEGER NOT NULL DEFAULT 0,
    is_preorder BOOLEAN NOT NULL DEFAULT FALSE,
    estimated_delivery_date DATE,
    is_sold_out BOOLEAN NOT NULL DEFAULT FALSE,
    is_hidden_from_storefront BOOLEAN NOT NULL DEFAULT FALSE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    new_until TIMESTAMPTZ,
    hot_until TIMESTAMPTZ,
    featured_until TIMESTAMPTZ,
    purchase_price_updated_at TIMESTAMPTZ,
    size_description VARCHAR(255),
    colour_description VARCHAR(255),
    package_assortment_visible BOOLEAN NOT NULL DEFAULT FALSE,
    package_assortment_message TEXT,
    seo_title VARCHAR(255),
    seo_description TEXT,
    keywords JSONB,
    previous_slugs JSONB,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_products_category_id FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE SET NULL,
    CONSTRAINT fk_products_brand_id FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE SET NULL,
    CONSTRAINT fk_products_supplier_id FOREIGN KEY (supplier_id) REFERENCES suppliers (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_products_slug ON products (slug);
CREATE INDEX IF NOT EXISTS idx_products_category_id ON products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_brand_id ON products (brand_id);
CREATE INDEX IF NOT EXISTS idx_products_supplier_id ON products (supplier_id);
CREATE INDEX IF NOT EXISTS idx_products_supplier_name ON products (supplier_name);
CREATE INDEX IF NOT EXISTS idx_products_sort_order ON products (sort_order);
CREATE INDEX IF NOT EXISTS idx_products_is_active ON products (is_active);
CREATE INDEX IF NOT EXISTS idx_products_is_featured ON products (is_featured);
CREATE INDEX IF NOT EXISTS idx_products_is_pinned ON products (is_pinned);
CREATE INDEX IF NOT EXISTS idx_products_is_demo ON products (is_demo);
CREATE INDEX IF NOT EXISTS idx_products_hot_until ON products (hot_until);
CREATE INDEX IF NOT EXISTS idx_products_design_type ON products (design_type);

-- -----------------------------------------------------------------------------
-- Table: category_product
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS category_product (
    id BIGSERIAL PRIMARY KEY,
    category_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_category_product_cat FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE,
    CONSTRAINT fk_category_product_prod FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT uniq_category_product UNIQUE (category_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_category_product_cat ON category_product (category_id);
CREATE INDEX IF NOT EXISTS idx_category_product_prod ON category_product (product_id);

-- -----------------------------------------------------------------------------
-- Table: product_variants
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_variants (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    sku VARCHAR(100),
    color VARCHAR(100),
    size VARCHAR(50),
    additional_price NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_product_variants_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_sku ON product_variants (sku);

-- -----------------------------------------------------------------------------
-- Table: inventories (Single-Pool Physical Stock)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inventories (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT,
    product_variant_id BIGINT,
    quantity INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_inventories_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT fk_inventories_product_variant_id FOREIGN KEY (product_variant_id) REFERENCES product_variants (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_inventories_product_id ON inventories (product_id);
CREATE INDEX IF NOT EXISTS idx_inventories_product_variant_id ON inventories (product_variant_id);
CREATE UNIQUE INDEX IF NOT EXISTS inventories_product_direct_unique ON inventories (product_id) WHERE product_variant_id IS NULL AND product_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS inventories_variant_unique ON inventories (product_variant_id) WHERE product_variant_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- Table: admin_inventory_adjustments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_inventory_adjustments (
    id BIGSERIAL PRIMARY KEY,
    inventory_id BIGINT NOT NULL,
    admin_user_id BIGINT NOT NULL,
    previous_quantity INTEGER NOT NULL,
    adjustment_amount INTEGER NOT NULL,
    resulting_quantity INTEGER NOT NULL,
    reason VARCHAR(255),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT admin_inventory_adjustments_inventory_id_foreign FOREIGN KEY (inventory_id) REFERENCES inventories (id) ON DELETE CASCADE,
    CONSTRAINT admin_inventory_adjustments_admin_user_id_foreign FOREIGN KEY (admin_user_id) REFERENCES users (id) ON DELETE CASCADE
);

-- -----------------------------------------------------------------------------
-- Table: product_images
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_images (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    url TEXT NOT NULL,
    alt_text VARCHAR(255),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_product_images_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_id ON product_images (product_id);

-- -----------------------------------------------------------------------------
-- Table: product_pricing_tiers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_pricing_tiers (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    min_quantity INTEGER NOT NULL CHECK (min_quantity >= 1),
    max_quantity INTEGER CHECK (max_quantity >= min_quantity),
    unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_product_pricing_tiers_prod FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pricing_tiers_product_id ON product_pricing_tiers (product_id);

-- -----------------------------------------------------------------------------
-- Table: product_package_allocations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_package_allocations (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    product_variant_id BIGINT,
    package_name VARCHAR(100) NOT NULL DEFAULT 'Pack A',
    color VARCHAR(100),
    size VARCHAR(50),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_pkg_alloc_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT fk_pkg_alloc_variant FOREIGN KEY (product_variant_id) REFERENCES product_variants (id) ON DELETE CASCADE,
    CONSTRAINT pkg_alloc_prod_pkg_color_size_unique UNIQUE (product_id, package_name, color, size)
);

-- -----------------------------------------------------------------------------
-- Table: product_shipping_package_profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_shipping_package_profiles (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    package_length_cm NUMERIC(8, 2) CHECK (package_length_cm >= 0),
    package_width_cm NUMERIC(8, 2) CHECK (package_width_cm >= 0),
    package_height_cm NUMERIC(8, 2) CHECK (package_height_cm >= 0),
    package_weight_kg NUMERIC(8, 2) CHECK (package_weight_kg >= 0),
    units_per_package INTEGER NOT NULL DEFAULT 1 CHECK (units_per_package >= 1),
    cbm NUMERIC(10, 4) CHECK (cbm >= 0),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_shipping_pkg_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

-- -----------------------------------------------------------------------------
-- Table: product_shipping_country_rates
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_shipping_country_rates (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    country_code VARCHAR(2) NOT NULL,
    door_to_door_price_usd NUMERIC(10, 2),
    fob_price_usd NUMERIC(10, 2),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT chk_pscr_non_negative_rates CHECK (((door_to_door_price_usd IS NULL OR door_to_door_price_usd >= 0) AND (fob_price_usd IS NULL OR fob_price_usd >= 0))),
    CONSTRAINT uniq_product_shipping_country UNIQUE (product_id, country_code),
    CONSTRAINT fk_pscr_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_product_shipping_country_code ON product_shipping_country_rates (country_code);

-- -----------------------------------------------------------------------------
-- Table: product_offer_sheets
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_offer_sheets (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size >= 0),
    sha256_hash VARCHAR(64) NOT NULL,
    generation_parameters JSONB,
    generated_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_offer_sheets_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_offer_sheets_product_id ON product_offer_sheets (product_id);

-- -----------------------------------------------------------------------------
-- Table: coupons
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS coupons (
    id BIGSERIAL PRIMARY KEY,
    code VARCHAR(50) UNIQUE NOT NULL,
    description TEXT,
    type VARCHAR(20) NOT NULL DEFAULT 'percentage',
    value NUMERIC(12, 2) NOT NULL CHECK (value >= 0),
    max_discount NUMERIC(12, 2) CHECK (max_discount >= 0),
    min_order_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (min_order_amount >= 0),
    manager_commission_type VARCHAR(20),
    manager_commission_value NUMERIC(14, 4) CHECK (manager_commission_value >= 0),
    commission_owner_user_id BIGINT,
    usage_limit INTEGER CHECK (usage_limit >= 0),
    usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_coupons_commission_owner FOREIGN KEY (commission_owner_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons (code);
CREATE INDEX IF NOT EXISTS idx_coupons_is_active ON coupons (is_active);
CREATE INDEX IF NOT EXISTS idx_coupons_owner ON coupons (commission_owner_user_id);

-- -----------------------------------------------------------------------------
-- Table: coupon_admin_bindings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS coupon_admin_bindings (
    id BIGSERIAL PRIMARY KEY,
    coupon_id BIGINT NOT NULL,
    admin_id BIGINT NOT NULL,
    bound_by BIGINT,
    bound_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_coupon_bindings_coupon FOREIGN KEY (coupon_id) REFERENCES coupons (id) ON DELETE CASCADE,
    CONSTRAINT fk_coupon_bindings_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_coupon_bindings_bound_by FOREIGN KEY (bound_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT coupon_admin_bindings_coupon_id_unique UNIQUE (coupon_id)
);

-- -----------------------------------------------------------------------------
-- Table: coupon_ownership_histories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS coupon_ownership_histories (
    id BIGSERIAL PRIMARY KEY,
    coupon_id BIGINT NOT NULL,
    admin_id BIGINT NOT NULL,
    assigned_by BIGINT,
    action VARCHAR(50) NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_ownership_hist_coupon FOREIGN KEY (coupon_id) REFERENCES coupons (id) ON DELETE CASCADE,
    CONSTRAINT fk_ownership_hist_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_ownership_hist_assigner FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- Table: carts
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS carts (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT,
    session_id VARCHAR(255),
    status VARCHAR(50) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_carts_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_carts_user_id ON carts (user_id);
CREATE INDEX IF NOT EXISTS idx_carts_session_id ON carts (session_id);

-- -----------------------------------------------------------------------------
-- Table: cart_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cart_items (
    id BIGSERIAL PRIMARY KEY,
    cart_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    product_variant_id BIGINT,
    size VARCHAR(50),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    pricing_mode VARCHAR(30),
    package_breakdown JSONB,
    shipping_method VARCHAR(32),
    shipping_country_code VARCHAR(2),
    applied_shipping_rate_usd NUMERIC(10, 2),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_cart_items_cart_id FOREIGN KEY (cart_id) REFERENCES carts (id) ON DELETE CASCADE,
    CONSTRAINT fk_cart_items_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT fk_cart_items_variant_id FOREIGN KEY (product_variant_id) REFERENCES product_variants (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items (cart_id);

-- -----------------------------------------------------------------------------
-- Table: orders
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
    id BIGSERIAL PRIMARY KEY,
    order_number VARCHAR(100) UNIQUE NOT NULL,
    user_id BIGINT,
    email VARCHAR(255),
    status VARCHAR(50) NOT NULL DEFAULT 'pending_payment',
    payment_status VARCHAR(50) NOT NULL DEFAULT 'unpaid',
    payment_method VARCHAR(50),
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
    tax_rate NUMERIC(5, 2) DEFAULT 0.00 CHECK (tax_rate >= 0),
    tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
    shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (shipping_fee >= 0),
    shipping_cost NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (shipping_cost >= 0),
    discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (discount_amount >= 0),
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
    paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (paid_amount >= 0),
    balance_due NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (balance_due >= 0),
    manual_discount_amount NUMERIC(12, 2) DEFAULT 0.00 CHECK (manual_discount_amount >= 0),
    manual_discount_type VARCHAR(20),
    manual_discount_value NUMERIC(12, 2) DEFAULT 0.00,
    manual_discount_reason VARCHAR(255),
    shipping_name VARCHAR(255),
    shipping_phone VARCHAR(50),
    shipping_address_line1 VARCHAR(255),
    shipping_address_line2 VARCHAR(255),
    shipping_city VARCHAR(100),
    shipping_state VARCHAR(100),
    shipping_postal_code VARCHAR(20),
    shipping_country VARCHAR(100),
    shipping_country_code VARCHAR(2),
    shipping_method VARCHAR(100),
    shipping_delivery_mode VARCHAR(32),
    shipping_rate_per_kg_usd NUMERIC(10, 2),
    shipping_weight_kg NUMERIC(14, 6),
    shipping_included_in_payable BOOLEAN NOT NULL DEFAULT FALSE,
    shipping_pricing_model VARCHAR(32),
    carrier VARCHAR(100),
    tracking_number VARCHAR(100),
    shipment_id VARCHAR(100),
    shipment_reference VARCHAR(100),
    shipment_label_url VARCHAR(500),
    carrier_status VARCHAR(100),
    last_carrier_update TIMESTAMPTZ,
    last_shipment_error TEXT,
    shipping_quote_id VARCHAR(100),
    shipping_snapshot JSONB,
    other_charges NUMERIC(12, 2) DEFAULT 0.00,
    document_snapshot JSONB,
    coupon_id BIGINT,
    coupon_code VARCHAR(50),
    coupon_discount_amount NUMERIC(12, 2) DEFAULT 0.00,
    coupon_manager_user_id BIGINT,
    coupon_manager_commission_type VARCHAR(20),
    coupon_manager_commission_value NUMERIC(14, 4),
    coupon_commissionable_amount NUMERIC(12, 2) DEFAULT 0.00,
    coupon_manager_commission_amount NUMERIC(12, 2) DEFAULT 0.00,
    coupon_manager_commission_piece_quantity INTEGER DEFAULT 0,
    coupon_manager_name VARCHAR(255),
    coupon_manager_email VARCHAR(255),
    order_source VARCHAR(50) DEFAULT 'web',
    created_by_admin_id BIGINT,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    payment_details JSONB,
    payment_confirmed_at TIMESTAMPTZ,
    payment_confirmed_by BIGINT,
    customer_notes TEXT,
    admin_notes TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_orders_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_orders_coupon_id FOREIGN KEY (coupon_id) REFERENCES coupons (id) ON DELETE SET NULL,
    CONSTRAINT fk_orders_confirmed_by FOREIGN KEY (payment_confirmed_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_orders_created_by_admin FOREIGN KEY (created_by_admin_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_order_number ON orders (order_number);
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON orders (payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_is_demo ON orders (is_demo);
CREATE INDEX IF NOT EXISTS idx_orders_coupon_id ON orders (coupon_id);
CREATE INDEX IF NOT EXISTS idx_orders_coupon_manager ON orders (coupon_manager_user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at_status ON orders (created_at, status);

-- -----------------------------------------------------------------------------
-- Table: order_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_items (
    id BIGSERIAL PRIMARY KEY,
    order_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    product_variant_id BIGINT,
    product_name VARCHAR(255) NOT NULL,
    variant_name VARCHAR(255),
    sku VARCHAR(100),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    unit_weight_kg NUMERIC(12, 6),
    line_weight_kg NUMERIC(14, 6),
    shipping_method VARCHAR(32),
    shipping_country_code VARCHAR(2),
    shipping_rate_per_piece_usd NUMERIC(10, 2),
    shipping_line_total_usd NUMERIC(12, 2),
    unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
    buying_price_at_sale NUMERIC(12, 2) CHECK (buying_price_at_sale >= 0),
    total_price NUMERIC(12, 2) NOT NULL CHECK (total_price >= 0),
    package_breakdown JSONB,
    fulfillment_status VARCHAR(30) NOT NULL DEFAULT 'unfulfilled',
    delivered_at TIMESTAMPTZ,
    delivered_by_admin_id BIGINT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_order_items_order_id FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
    CONSTRAINT fk_order_items_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE RESTRICT,
    CONSTRAINT fk_order_items_variant_id FOREIGN KEY (product_variant_id) REFERENCES product_variants (id) ON DELETE SET NULL,
    CONSTRAINT fk_order_items_delivered_by FOREIGN KEY (delivered_by_admin_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_fulfillment ON order_items (order_id, fulfillment_status);

-- -----------------------------------------------------------------------------
-- Table: payments
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
    id BIGSERIAL PRIMARY KEY,
    order_id BIGINT NOT NULL,
    customer_id BIGINT,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    status VARCHAR(50) NOT NULL DEFAULT 'submitted',
    payment_method VARCHAR(50) DEFAULT 'Bank Transfer',
    transaction_id VARCHAR(100),
    payer_name VARCHAR(255),
    bank_name VARCHAR(255),
    account_number VARCHAR(100),
    payment_date DATE,
    receipt_path VARCHAR(500),
    receipt_url VARCHAR(500),
    receipt_original_name VARCHAR(255),
    receipt_mime_type VARCHAR(100),
    notes TEXT,
    admin_notes TEXT,
    submitted_at TIMESTAMPTZ,
    confirmed_at TIMESTAMPTZ,
    confirmed_by BIGINT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_payments_order_id FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
    CONSTRAINT fk_payments_customer_id FOREIGN KEY (customer_id) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_payments_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments (order_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);

-- -----------------------------------------------------------------------------
-- Table: order_status_events
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_status_events (
    id BIGSERIAL PRIMARY KEY,
    order_id BIGINT NOT NULL,
    admin_id BIGINT,
    from_status VARCHAR(50),
    to_status VARCHAR(50) NOT NULL,
    note TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_order_status_events_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
    CONSTRAINT fk_order_status_events_admin FOREIGN KEY (admin_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_order_status_events_order_id ON order_status_events (order_id);

-- -----------------------------------------------------------------------------
-- Table: order_email_dispatches
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_email_dispatches (
    id BIGSERIAL PRIMARY KEY,
    order_id BIGINT NOT NULL,
    email_type VARCHAR(100) NOT NULL,
    recipient_email VARCHAR(255) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    error_message TEXT,
    dispatched_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_order_email_dispatches_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_order_email_dispatches_order ON order_email_dispatches (order_id);

-- -----------------------------------------------------------------------------
-- Table: order_idempotency_keys
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS order_idempotency_keys (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT,
    idempotency_key VARCHAR(128) UNIQUE NOT NULL,
    order_id BIGINT,
    response_payload JSONB,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_order_idempotency_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_order_idempotency_order FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_order_idempotency_key ON order_idempotency_keys (idempotency_key);

-- -----------------------------------------------------------------------------
-- Table: quotes (RFQs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quotes (
    id BIGSERIAL PRIMARY KEY,
    rfq_number VARCHAR(100) UNIQUE NOT NULL,
    user_id BIGINT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'submitted',
    target_delivery_date DATE,
    shipping_address TEXT,
    additional_notes TEXT,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_quotes_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quotes_rfq_number ON quotes (rfq_number);
CREATE INDEX IF NOT EXISTS idx_quotes_user_id ON quotes (user_id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes (status);
CREATE INDEX IF NOT EXISTS idx_quotes_is_demo ON quotes (is_demo);
CREATE INDEX IF NOT EXISTS idx_quotes_created_at ON quotes (created_at);

-- -----------------------------------------------------------------------------
-- Table: quote_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quote_items (
    id BIGSERIAL PRIMARY KEY,
    quote_id BIGINT NOT NULL,
    product_id BIGINT,
    product_variant_id BIGINT,
    product_name VARCHAR(255) NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    target_price NUMERIC(12, 2) CHECK (target_price >= 0),
    notes TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_quote_items_quote_id FOREIGN KEY (quote_id) REFERENCES quotes (id) ON DELETE CASCADE,
    CONSTRAINT fk_quote_items_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE SET NULL,
    CONSTRAINT fk_quote_items_variant_id FOREIGN KEY (product_variant_id) REFERENCES product_variants (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_quote_items_quote_id ON quote_items (quote_id);

-- -----------------------------------------------------------------------------
-- Table: quotations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quotations (
    id BIGSERIAL PRIMARY KEY,
    quote_number VARCHAR(100) UNIQUE NOT NULL,
    quote_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'draft',
    subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (subtotal >= 0),
    tax_rate NUMERIC(5, 2) DEFAULT 0.00 CHECK (tax_rate >= 0),
    tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (tax_amount >= 0),
    shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (shipping_fee >= 0),
    total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
    valid_until DATE,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD',
    customer_notes TEXT,
    document_snapshot JSONB,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_quotations_quote_id FOREIGN KEY (quote_id) REFERENCES quotes (id) ON DELETE CASCADE,
    CONSTRAINT fk_quotations_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quotations_quote_number ON quotations (quote_number);
CREATE INDEX IF NOT EXISTS idx_quotations_quote_id ON quotations (quote_id);
CREATE INDEX IF NOT EXISTS idx_quotations_user_id ON quotations (user_id);
CREATE INDEX IF NOT EXISTS idx_quotations_status ON quotations (status);
CREATE INDEX IF NOT EXISTS idx_quotations_is_demo ON quotations (is_demo);

-- -----------------------------------------------------------------------------
-- Table: quotation_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quotation_items (
    id BIGSERIAL PRIMARY KEY,
    quotation_id BIGINT NOT NULL,
    product_id BIGINT,
    product_variant_id BIGINT,
    product_name VARCHAR(255) NOT NULL,
    variant_name VARCHAR(255),
    sku VARCHAR(100),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
    unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(12, 2) NOT NULL CHECK (total_price >= 0),
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_quotation_items_quotation FOREIGN KEY (quotation_id) REFERENCES quotations (id) ON DELETE CASCADE,
    CONSTRAINT fk_quotation_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE SET NULL,
    CONSTRAINT fk_quotation_items_variant FOREIGN KEY (product_variant_id) REFERENCES product_variants (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_quotation_items_quotation_id ON quotation_items (quotation_id);

-- -----------------------------------------------------------------------------
-- Table: rfq_messages
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rfq_messages (
    id BIGSERIAL PRIMARY KEY,
    quote_id BIGINT NOT NULL,
    sender_id BIGINT NOT NULL,
    sender_type VARCHAR(50) NOT NULL DEFAULT 'customer',
    message TEXT NOT NULL,
    attachments JSONB,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_rfq_messages_quote_id FOREIGN KEY (quote_id) REFERENCES quotes (id) ON DELETE CASCADE,
    CONSTRAINT fk_rfq_messages_sender_id FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rfq_messages_quote_id ON rfq_messages (quote_id);

-- -----------------------------------------------------------------------------
-- Table: roles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_roles_slug ON roles (slug);

-- -----------------------------------------------------------------------------
-- Table: permissions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permissions (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    module VARCHAR(100) NOT NULL,
    action VARCHAR(100) NOT NULL,
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_permissions_slug ON permissions (slug);
CREATE INDEX IF NOT EXISTS idx_permissions_module ON permissions (module);

-- -----------------------------------------------------------------------------
-- Table: permission_dependencies
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permission_dependencies (
    id BIGSERIAL PRIMARY KEY,
    permission_id BIGINT NOT NULL,
    requires_permission_id BIGINT NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_perm_dep_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE,
    CONSTRAINT fk_perm_dep_requires FOREIGN KEY (requires_permission_id) REFERENCES permissions (id) ON DELETE CASCADE,
    CONSTRAINT uniq_perm_dependencies UNIQUE (permission_id, requires_permission_id)
);

-- -----------------------------------------------------------------------------
-- Table: role_permissions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS role_permissions (
    id BIGSERIAL PRIMARY KEY,
    role_id BIGINT NOT NULL,
    permission_id BIGINT NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_role_permissions_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE,
    CONSTRAINT fk_role_permissions_permission FOREIGN KEY (permission_id) REFERENCES permissions (id) ON DELETE CASCADE,
    CONSTRAINT uniq_role_permissions UNIQUE (role_id, permission_id)
);

-- -----------------------------------------------------------------------------
-- Table: admin_roles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admin_roles (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    role_id BIGINT NOT NULL,
    assigned_by BIGINT,
    assigned_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_admin_roles_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_admin_roles_role FOREIGN KEY (role_id) REFERENCES roles (id) ON DELETE CASCADE,
    CONSTRAINT fk_admin_roles_assigned_by FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT uniq_admin_roles UNIQUE (user_id, role_id)
);

-- -----------------------------------------------------------------------------
-- Table: wishlists
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wishlists (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_wishlists_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_wishlists_user_id ON wishlists (user_id);

-- -----------------------------------------------------------------------------
-- Table: wishlist_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS wishlist_items (
    id BIGSERIAL PRIMARY KEY,
    wishlist_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_wishlist_items_wishlist FOREIGN KEY (wishlist_id) REFERENCES wishlists (id) ON DELETE CASCADE,
    CONSTRAINT fk_wishlist_items_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
    CONSTRAINT uniq_wishlist_items UNIQUE (wishlist_id, product_id)
);

-- -----------------------------------------------------------------------------
-- Table: cms_pages
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cms_pages (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    content TEXT,
    meta_title VARCHAR(255),
    meta_description TEXT,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    show_in_footer BOOLEAN NOT NULL DEFAULT FALSE,
    footer_sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_cms_pages_slug ON cms_pages (slug);
CREATE INDEX IF NOT EXISTS idx_cms_pages_footer ON cms_pages (show_in_footer, footer_sort_order);

-- -----------------------------------------------------------------------------
-- Table: cms_form_submissions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cms_form_submissions (
    id BIGSERIAL PRIMARY KEY,
    uuid UUID UNIQUE NOT NULL,
    idempotency_key VARCHAR(128) UNIQUE,
    form_type VARCHAR(100) NOT NULL,
    data JSONB NOT NULL,
    ip_address VARCHAR(45),
    user_agent TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'new',
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_cms_form_submissions_type ON cms_form_submissions (form_type);

-- -----------------------------------------------------------------------------
-- Table: legal_pages
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS legal_pages (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    content TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Table: homepage_banners
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS homepage_banners (
    id BIGSERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    subtitle VARCHAR(255),
    image_url TEXT NOT NULL,
    button_text VARCHAR(100),
    button_action VARCHAR(100),
    button_target VARCHAR(255),
    badge_text VARCHAR(100),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Table: homepage_featured_brands
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS homepage_featured_brands (
    id BIGSERIAL PRIMARY KEY,
    brand_id BIGINT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_hfb_brand_id FOREIGN KEY (brand_id) REFERENCES brands (id) ON DELETE CASCADE
);

-- -----------------------------------------------------------------------------
-- Table: homepage_featured_products
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS homepage_featured_products (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_hfp_product_id FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS hfp_active_sort_idx ON homepage_featured_products (is_active, sort_order);

-- -----------------------------------------------------------------------------
-- Table: homepage_hot_sale_categories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS homepage_hot_sale_categories (
    id BIGSERIAL PRIMARY KEY,
    category_id BIGINT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_hhsc_category_id FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE CASCADE
);

-- -----------------------------------------------------------------------------
-- Table: homepage_hot_sale_categories_backup
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS homepage_hot_sale_categories_backup (
    id BIGSERIAL PRIMARY KEY,
    category_id BIGINT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Table: homepage_ticker_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS homepage_ticker_items (
    id BIGSERIAL PRIMARY KEY,
    content VARCHAR(255) NOT NULL,
    icon VARCHAR(100),
    url VARCHAR(500),
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Table: system_settings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_settings (
    id BIGSERIAL PRIMARY KEY,
    key VARCHAR(255) UNIQUE NOT NULL,
    value TEXT,
    type VARCHAR(50) NOT NULL DEFAULT 'string',
    "group" VARCHAR(50) NOT NULL DEFAULT 'general',
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_system_settings_key ON system_settings (key);
CREATE INDEX IF NOT EXISTS idx_system_settings_group ON system_settings ("group");

-- -----------------------------------------------------------------------------
-- Table: email_verification_tokens
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS email_verification_tokens (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    token VARCHAR(100) UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    CONSTRAINT fk_email_verif_tokens_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_email_verif_tokens_token ON email_verification_tokens (token);

-- -----------------------------------------------------------------------------
-- Table: personal_access_tokens (Sanctum)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS personal_access_tokens (
    id BIGSERIAL PRIMARY KEY,
    tokenable_type VARCHAR(255) NOT NULL,
    tokenable_id BIGINT NOT NULL,
    name VARCHAR(255) NOT NULL,
    token VARCHAR(64) UNIQUE NOT NULL,
    abilities TEXT,
    last_used_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_personal_access_tokens_tokenable ON personal_access_tokens (tokenable_type, tokenable_id);

-- -----------------------------------------------------------------------------
-- Table: password_reset_tokens
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    email VARCHAR(255) PRIMARY KEY,
    token VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ
);

-- -----------------------------------------------------------------------------
-- Table: notifications
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY,
    type VARCHAR(255) NOT NULL,
    notifiable_type VARCHAR(255) NOT NULL,
    notifiable_id BIGINT NOT NULL,
    data JSONB NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notifications_notifiable ON notifications (notifiable_type, notifiable_id);

-- -----------------------------------------------------------------------------
-- Table: sessions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
    id VARCHAR(255) PRIMARY KEY,
    user_id BIGINT,
    ip_address VARCHAR(45),
    user_agent TEXT,
    payload TEXT NOT NULL,
    last_activity INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_last_activity ON sessions (last_activity);

-- -----------------------------------------------------------------------------
-- Table: cache
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cache (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT NOT NULL,
    expiration INTEGER NOT NULL
);

-- -----------------------------------------------------------------------------
-- Table: cache_locks
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cache_locks (
    key VARCHAR(255) PRIMARY KEY,
    owner VARCHAR(255) NOT NULL,
    expiration INTEGER NOT NULL
);

-- -----------------------------------------------------------------------------
-- Table: jobs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS jobs (
    id BIGSERIAL PRIMARY KEY,
    queue VARCHAR(255) NOT NULL,
    payload TEXT NOT NULL,
    attempts SMALLINT NOT NULL CHECK (attempts >= 0),
    reserved_at INTEGER CHECK (reserved_at >= 0),
    available_at INTEGER NOT NULL CHECK (available_at >= 0),
    created_at INTEGER NOT NULL CHECK (created_at >= 0)
);

CREATE INDEX IF NOT EXISTS idx_jobs_queue ON jobs (queue);

-- -----------------------------------------------------------------------------
-- Table: job_batches
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS job_batches (
    id VARCHAR(255) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    total_jobs INTEGER NOT NULL CHECK (total_jobs >= 0),
    pending_jobs INTEGER NOT NULL CHECK (pending_jobs >= 0),
    failed_jobs INTEGER NOT NULL CHECK (failed_jobs >= 0),
    failed_job_ids TEXT NOT NULL,
    options TEXT,
    cancelled_at INTEGER,
    created_at INTEGER NOT NULL,
    finished_at INTEGER
);

-- -----------------------------------------------------------------------------
-- Table: failed_jobs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS failed_jobs (
    id BIGSERIAL PRIMARY KEY,
    uuid VARCHAR(255) UNIQUE NOT NULL,
    connection TEXT NOT NULL,
    queue TEXT NOT NULL,
    payload TEXT NOT NULL,
    exception TEXT NOT NULL,
    failed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
