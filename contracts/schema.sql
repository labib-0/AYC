-- =============================================================================
-- AYAAN CLOTHING (AYC) — AUTHORITATIVE POSTGRESQL 16 PRODUCTION SCHEMA DDL
-- Reconstructed deterministically from all 131 Laravel migrations (through 2026_12_04_000001)
-- Target Engine: PostgreSQL 16.x (Hostinger VPS & GitHub Actions postgres:16-alpine)
-- Active Tables (excl. migrations): 64
-- =============================================================================

--
-- PostgreSQL database dump
--



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activities (
    id bigint NOT NULL,
    user_id bigint,
    action character varying(100) NOT NULL,
    subject_type character varying(150),
    subject_id character varying(100),
    metadata json,
    ip_address character varying(45),
    user_agent text,
    created_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: activities_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.activities_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: activities_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.activities_id_seq OWNED BY public.activities.id;


--
-- Name: addresses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.addresses (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    type character varying(30) DEFAULT 'shipping'::character varying NOT NULL,
    name character varying(255) NOT NULL,
    phone character varying(50),
    address_line_1 character varying(255) NOT NULL,
    address_line_2 character varying(255),
    city character varying(100) NOT NULL,
    state character varying(100),
    postal_code character varying(30) NOT NULL,
    country_code character varying(10) DEFAULT 'US'::character varying NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    label character varying(100),
    company_name character varying(255),
    email character varying(255)
);


--
-- Name: addresses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.addresses_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: addresses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.addresses_id_seq OWNED BY public.addresses.id;


--
-- Name: admin_inventory_adjustments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_inventory_adjustments (
    id bigint NOT NULL,
    inventory_id bigint,
    admin_user_id bigint NOT NULL,
    previous_quantity integer NOT NULL,
    adjustment_amount integer NOT NULL,
    resulting_quantity integer NOT NULL,
    reason character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    product_snapshot json
);


--
-- Name: admin_inventory_adjustments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.admin_inventory_adjustments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: admin_inventory_adjustments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.admin_inventory_adjustments_id_seq OWNED BY public.admin_inventory_adjustments.id;


--
-- Name: admin_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_permissions (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    permission_id bigint NOT NULL,
    assigned_by bigint,
    assigned_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: COLUMN admin_permissions.user_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.admin_permissions.user_id IS 'Administrator receiving the direct permission (role = admin)';


--
-- Name: COLUMN admin_permissions.permission_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.admin_permissions.permission_id IS 'Target atomic permission';


--
-- Name: COLUMN admin_permissions.assigned_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.admin_permissions.assigned_by IS 'Administrator/Super Admin who granted this permission';


--
-- Name: admin_permissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.admin_permissions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: admin_permissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.admin_permissions_id_seq OWNED BY public.admin_permissions.id;


--
-- Name: admin_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.admin_roles (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    role_id bigint NOT NULL,
    assigned_by bigint,
    assigned_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: COLUMN admin_roles.user_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.admin_roles.user_id IS 'Must be a user with role = admin';


--
-- Name: COLUMN admin_roles.assigned_by; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.admin_roles.assigned_by IS 'Super Admin who performed the assignment';


--
-- Name: admin_roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.admin_roles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: admin_roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.admin_roles_id_seq OWNED BY public.admin_roles.id;


--
-- Name: brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.brands (
    id bigint NOT NULL,
    name character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    logo_url text,
    website character varying(255),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    sort_order integer DEFAULT 0 NOT NULL,
    is_featured_on_landing boolean DEFAULT false NOT NULL,
    landing_sort_order integer DEFAULT 0 NOT NULL
);


--
-- Name: brands_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.brands_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: brands_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.brands_id_seq OWNED BY public.brands.id;


--
-- Name: cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cache (
    key character varying(255) NOT NULL,
    value text NOT NULL,
    expiration bigint NOT NULL
);


--
-- Name: cache_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cache_locks (
    key character varying(255) NOT NULL,
    owner character varying(255) NOT NULL,
    expiration bigint NOT NULL
);


--
-- Name: cart_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cart_items (
    id bigint NOT NULL,
    cart_id bigint NOT NULL,
    product_id bigint NOT NULL,
    product_variant_id bigint,
    size character varying(50),
    quantity integer DEFAULT 1 NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    package_breakdown json,
    pricing_mode character varying(30),
    shipping_method character varying(32),
    shipping_country_code character varying(2),
    applied_shipping_rate_usd numeric(18,8)
);


--
-- Name: cart_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cart_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cart_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cart_items_id_seq OWNED BY public.cart_items.id;


--
-- Name: carts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carts (
    id bigint NOT NULL,
    user_id bigint,
    session_id character varying(100),
    status character varying(30) DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: carts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.carts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: carts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.carts_id_seq OWNED BY public.carts.id;


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id bigint NOT NULL,
    parent_id bigint,
    name character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    description text,
    image_url text,
    accent_color character varying(50),
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    is_featured_on_landing boolean DEFAULT false NOT NULL,
    landing_sort_order integer DEFAULT 0 NOT NULL,
    seo_title character varying(255),
    seo_description text
);


--
-- Name: categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.categories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.categories_id_seq OWNED BY public.categories.id;


--
-- Name: categories_image_url_backup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories_image_url_backup (
    id bigint NOT NULL,
    image_url text,
    backed_up_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: category_product; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.category_product (
    product_id bigint NOT NULL,
    category_id bigint NOT NULL
);


--
-- Name: cms_form_submissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_form_submissions (
    id bigint NOT NULL,
    uuid uuid NOT NULL,
    form_key character varying(100) NOT NULL,
    page_id bigint,
    section_id character varying(100),
    form_title character varying(255),
    responses json NOT NULL,
    field_labels json,
    submitter_name character varying(255),
    submitter_email character varying(255),
    status character varying(255) DEFAULT 'new'::character varying NOT NULL,
    ip_address character varying(45),
    user_agent text,
    submitted_at timestamp(0) without time zone NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    idempotency_key character varying(128),
    CONSTRAINT cms_form_submissions_status_check CHECK (((status)::text = ANY ((ARRAY['new'::character varying, 'read'::character varying])::text[])))
);


--
-- Name: cms_form_submissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cms_form_submissions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cms_form_submissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cms_form_submissions_id_seq OWNED BY public.cms_form_submissions.id;


--
-- Name: cms_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cms_pages (
    id bigint NOT NULL,
    title character varying(255) NOT NULL,
    slug character varying(255) NOT NULL,
    status character varying(255) DEFAULT 'draft'::character varying NOT NULL,
    sections json,
    draft_sections json,
    parent_id bigint,
    breadcrumb_label character varying(100),
    show_in_footer boolean DEFAULT false NOT NULL,
    footer_label character varying(100),
    footer_sort_order integer DEFAULT 0 NOT NULL,
    meta_title character varying(255),
    meta_description text,
    canonical_url character varying(500),
    og_image_url character varying(500),
    is_indexable boolean DEFAULT true NOT NULL,
    scheduled_publish_at timestamp(0) without time zone,
    scheduled_unpublish_at timestamp(0) without time zone,
    published_at timestamp(0) without time zone,
    created_by bigint,
    updated_by bigint,
    previous_slugs json,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    CONSTRAINT cms_pages_status_check CHECK (((status)::text = ANY ((ARRAY['draft'::character varying, 'published'::character varying, 'archived'::character varying])::text[])))
);


--
-- Name: cms_pages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cms_pages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cms_pages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cms_pages_id_seq OWNED BY public.cms_pages.id;


--
-- Name: coupon_admin_bindings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coupon_admin_bindings (
    id bigint NOT NULL,
    coupon_id bigint NOT NULL,
    admin_user_id bigint NOT NULL,
    created_by bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: coupon_admin_bindings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.coupon_admin_bindings_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: coupon_admin_bindings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.coupon_admin_bindings_id_seq OWNED BY public.coupon_admin_bindings.id;


--
-- Name: coupon_ownership_histories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coupon_ownership_histories (
    id bigint NOT NULL,
    coupon_id bigint NOT NULL,
    previous_owner_user_id bigint,
    new_owner_user_id bigint,
    changed_by_user_id bigint,
    reason character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: coupon_ownership_histories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.coupon_ownership_histories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: coupon_ownership_histories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.coupon_ownership_histories_id_seq OWNED BY public.coupon_ownership_histories.id;


--
-- Name: coupons; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coupons (
    id bigint NOT NULL,
    code character varying(50) NOT NULL,
    discount_type character varying(30) DEFAULT 'percentage'::character varying NOT NULL,
    discount_value numeric(12,2) NOT NULL,
    min_spend numeric(12,2),
    max_discount numeric(12,2),
    usage_limit integer,
    usage_count integer DEFAULT 0 NOT NULL,
    starts_at timestamp(0) without time zone,
    expires_at timestamp(0) without time zone,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    manager_commission_type character varying(20),
    manager_commission_value numeric(14,4),
    commission_owner_user_id bigint
);


--
-- Name: coupons_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.coupons_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: coupons_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.coupons_id_seq OWNED BY public.coupons.id;


--
-- Name: email_verification_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.email_verification_tokens (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    email character varying(255) NOT NULL,
    token_hash character varying(64) NOT NULL,
    browser_binding_hash character varying(64),
    expires_at timestamp(0) without time zone NOT NULL,
    used_at timestamp(0) without time zone,
    verified_ip character varying(45),
    user_agent character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: email_verification_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.email_verification_tokens_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: email_verification_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.email_verification_tokens_id_seq OWNED BY public.email_verification_tokens.id;


--
-- Name: failed_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.failed_jobs (
    id bigint NOT NULL,
    uuid character varying(255) NOT NULL,
    connection character varying(255) NOT NULL,
    queue character varying(255) NOT NULL,
    payload text NOT NULL,
    exception text NOT NULL,
    failed_at timestamp(0) without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: failed_jobs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.failed_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: failed_jobs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.failed_jobs_id_seq OWNED BY public.failed_jobs.id;


--
-- Name: homepage_banners; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.homepage_banners (
    id bigint NOT NULL,
    image_path character varying(500),
    image_url character varying(500),
    headline character varying(255) NOT NULL,
    subtitle character varying(500),
    cta_text character varying(100) DEFAULT 'EXPLORE CATALOG →'::character varying,
    destination_type character varying(50) DEFAULT 'anchor'::character varying,
    destination_value character varying(255) DEFAULT '#featured'::character varying,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_by bigint,
    updated_by bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: homepage_banners_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.homepage_banners_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: homepage_banners_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.homepage_banners_id_seq OWNED BY public.homepage_banners.id;


--
-- Name: homepage_featured_brands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.homepage_featured_brands (
    id bigint NOT NULL,
    brand_id bigint NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: homepage_featured_brands_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.homepage_featured_brands_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: homepage_featured_brands_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.homepage_featured_brands_id_seq OWNED BY public.homepage_featured_brands.id;


--
-- Name: homepage_featured_products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.homepage_featured_products (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: homepage_featured_products_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.homepage_featured_products_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: homepage_featured_products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.homepage_featured_products_id_seq OWNED BY public.homepage_featured_products.id;


--
-- Name: homepage_hot_sale_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.homepage_hot_sale_categories (
    id bigint NOT NULL,
    category_id bigint NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: homepage_hot_sale_categories_backup; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.homepage_hot_sale_categories_backup (
    id bigint NOT NULL,
    category_id bigint NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: homepage_hot_sale_categories_backup_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.homepage_hot_sale_categories_backup_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: homepage_hot_sale_categories_backup_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.homepage_hot_sale_categories_backup_id_seq OWNED BY public.homepage_hot_sale_categories_backup.id;


--
-- Name: homepage_hot_sale_categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.homepage_hot_sale_categories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: homepage_hot_sale_categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.homepage_hot_sale_categories_id_seq OWNED BY public.homepage_hot_sale_categories.id;


--
-- Name: homepage_ticker_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.homepage_ticker_items (
    id bigint NOT NULL,
    text character varying(255) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: homepage_ticker_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.homepage_ticker_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: homepage_ticker_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.homepage_ticker_items_id_seq OWNED BY public.homepage_ticker_items.id;


--
-- Name: inventories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventories (
    id bigint NOT NULL,
    product_variant_id bigint,
    quantity integer DEFAULT 0 NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    product_id bigint
);


--
-- Name: inventories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.inventories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: inventories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.inventories_id_seq OWNED BY public.inventories.id;


--
-- Name: job_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.job_batches (
    id character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    total_jobs integer NOT NULL,
    pending_jobs integer NOT NULL,
    failed_jobs integer NOT NULL,
    failed_job_ids text NOT NULL,
    options text,
    cancelled_at integer,
    created_at integer NOT NULL,
    finished_at integer
);


--
-- Name: jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.jobs (
    id bigint NOT NULL,
    queue character varying(255) NOT NULL,
    payload text NOT NULL,
    attempts smallint NOT NULL,
    reserved_at integer,
    available_at integer NOT NULL,
    created_at integer NOT NULL
);


--
-- Name: jobs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: jobs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.jobs_id_seq OWNED BY public.jobs.id;


--
-- Name: legal_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.legal_pages (
    id bigint NOT NULL,
    type character varying(50) NOT NULL,
    title character varying(255) NOT NULL,
    content text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: legal_pages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.legal_pages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: legal_pages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.legal_pages_id_seq OWNED BY public.legal_pages.id;


--
-- Name: migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid NOT NULL,
    type character varying(255) NOT NULL,
    notifiable_type character varying(255) NOT NULL,
    notifiable_id bigint NOT NULL,
    data text NOT NULL,
    read_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: order_email_dispatches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_email_dispatches (
    id bigint NOT NULL,
    order_id bigint NOT NULL,
    notification_type character varying(64) DEFAULT 'order_confirmation'::character varying NOT NULL,
    idempotency_key character varying(128) NOT NULL,
    recipient_email character varying(255),
    recipient_name character varying(255),
    status character varying(32) DEFAULT 'pending'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    attachments_count integer DEFAULT 0 NOT NULL,
    attachments_summary json,
    error_category character varying(64),
    error_message text,
    last_attempted_at timestamp(0) without time zone,
    sent_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: order_email_dispatches_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_email_dispatches_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: order_email_dispatches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.order_email_dispatches_id_seq OWNED BY public.order_email_dispatches.id;


--
-- Name: order_idempotency_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_idempotency_keys (
    id bigint NOT NULL,
    key character varying(64) NOT NULL,
    user_id bigint NOT NULL,
    request_hash character varying(64) NOT NULL,
    order_id bigint,
    status character varying(20) DEFAULT 'processing'::character varying NOT NULL,
    response_code smallint DEFAULT '201'::smallint NOT NULL,
    response_payload json,
    error_message text,
    locked_at timestamp(0) without time zone,
    completed_at timestamp(0) without time zone,
    expires_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: order_idempotency_keys_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_idempotency_keys_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: order_idempotency_keys_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.order_idempotency_keys_id_seq OWNED BY public.order_idempotency_keys.id;


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_items (
    id bigint NOT NULL,
    order_id bigint NOT NULL,
    product_id bigint,
    product_variant_id bigint,
    product_name character varying(255) NOT NULL,
    product_slug character varying(255),
    sku character varying(255),
    variant_title character varying(255),
    size character varying(50),
    color character varying(50),
    product_image_url character varying(500),
    unit_price numeric(12,2) NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    line_total numeric(12,2) NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    package_breakdown json,
    buying_price_at_sale numeric(12,2),
    fulfillment_status character varying(30) DEFAULT 'unfulfilled'::character varying NOT NULL,
    delivered_at timestamp(0) without time zone,
    delivered_by_admin_id bigint,
    unit_weight_kg numeric(12,6),
    line_weight_kg numeric(14,6),
    shipping_method character varying(32),
    shipping_country_code character varying(2),
    shipping_rate_per_piece_usd numeric(18,8),
    shipping_line_total_usd numeric(18,8)
);


--
-- Name: order_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: order_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.order_items_id_seq OWNED BY public.order_items.id;


--
-- Name: order_refunds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_refunds (
    id bigint NOT NULL,
    order_id bigint NOT NULL,
    payment_id bigint,
    admin_user_id bigint,
    amount numeric(12,2) NOT NULL,
    currency character varying(10) DEFAULT 'USD'::character varying NOT NULL,
    refund_method character varying(50) DEFAULT 'manual_recorded'::character varying NOT NULL,
    transaction_id character varying(100),
    refund_date date,
    reason text NOT NULL,
    status character varying(30) DEFAULT 'completed'::character varying NOT NULL,
    proof_path character varying(500),
    proof_filename character varying(255),
    proof_mime_type character varying(100),
    proof_size bigint,
    admin_notes text,
    customer_notes text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: order_refunds_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_refunds_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: order_refunds_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.order_refunds_id_seq OWNED BY public.order_refunds.id;


--
-- Name: order_status_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_status_events (
    id bigint NOT NULL,
    order_id bigint NOT NULL,
    user_id bigint,
    event_type character varying(50) NOT NULL,
    message text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: order_status_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.order_status_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: order_status_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.order_status_events_id_seq OWNED BY public.order_status_events.id;


--
-- Name: orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.orders (
    id bigint NOT NULL,
    order_number character varying(50) NOT NULL,
    user_id bigint,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    payment_status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    fulfillment_status character varying(30) DEFAULT 'unfulfilled'::character varying NOT NULL,
    currency character varying(10) DEFAULT 'USD'::character varying NOT NULL,
    subtotal numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    shipping_cost numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    tax_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    discount_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    total_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    email character varying(255),
    shipping_name character varying(255) NOT NULL,
    shipping_phone character varying(50),
    shipping_address1 character varying(255) NOT NULL,
    shipping_address2 character varying(255),
    shipping_city character varying(100) NOT NULL,
    shipping_region character varying(100),
    shipping_postal_code character varying(30) NOT NULL,
    shipping_country_code character varying(10) DEFAULT 'US'::character varying NOT NULL,
    billing_address json,
    payment_method character varying(50) DEFAULT 'card'::character varying NOT NULL,
    payment_proof_url character varying(500),
    notes text,
    placed_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    shipping_method character varying(100),
    carrier character varying(100),
    tracking_number character varying(100),
    shipment_id character varying(100),
    shipment_reference character varying(100),
    shipment_label_url character varying(500),
    carrier_status character varying(100),
    last_carrier_update timestamp(0) without time zone,
    last_shipment_error text,
    shipping_quote_id character varying(100),
    shipping_snapshot json,
    other_charges numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    is_demo boolean DEFAULT false NOT NULL,
    payment_details json,
    payment_confirmed_at timestamp(0) without time zone,
    payment_confirmed_by bigint,
    coupon_id bigint,
    coupon_code character varying(50),
    order_source character varying(30) DEFAULT 'storefront'::character varying NOT NULL,
    created_by_admin_id bigint,
    manual_discount_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    manual_discount_type character varying(20),
    manual_discount_value numeric(12,2),
    manual_discount_reason character varying(255),
    paid_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    balance_due numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    coupon_discount_amount numeric(12,2),
    coupon_manager_user_id bigint,
    coupon_manager_commission_type character varying(20),
    coupon_manager_commission_value numeric(14,4),
    coupon_commissionable_amount numeric(12,2),
    coupon_manager_commission_amount numeric(12,2),
    coupon_manager_name character varying(255),
    coupon_manager_email character varying(255),
    coupon_manager_commission_piece_quantity integer,
    tax_rate numeric(5,2) DEFAULT '0'::numeric,
    document_snapshot jsonb,
    shipping_delivery_mode character varying(32),
    shipping_rate_per_kg_usd numeric(10,2),
    shipping_weight_kg numeric(14,6),
    shipping_included_in_payable boolean DEFAULT false NOT NULL,
    shipping_pricing_model character varying(32)
);


--
-- Name: orders_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.orders_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: orders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.orders_id_seq OWNED BY public.orders.id;


--
-- Name: password_reset_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.password_reset_tokens (
    email character varying(255) NOT NULL,
    token character varying(255) NOT NULL,
    created_at timestamp(0) without time zone
);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id bigint NOT NULL,
    order_id bigint NOT NULL,
    transaction_id character varying(100),
    provider character varying(50) DEFAULT 'card'::character varying NOT NULL,
    amount numeric(12,2) NOT NULL,
    currency character varying(10) DEFAULT 'USD'::character varying NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    payload json,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    customer_id bigint,
    receipt_path character varying(500),
    receipt_url character varying(500),
    receipt_original_name character varying(255),
    receipt_mime_type character varying(100),
    payment_method character varying(50),
    payer_name character varying(255),
    bank_name character varying(255),
    account_number character varying(100),
    payment_date date,
    notes text,
    admin_notes text,
    submitted_at timestamp(0) without time zone,
    confirmed_at timestamp(0) without time zone,
    confirmed_by bigint
);


--
-- Name: payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payments_id_seq OWNED BY public.payments.id;


--
-- Name: permission_dependencies; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permission_dependencies (
    id bigint NOT NULL,
    permission_id bigint NOT NULL,
    requires_permission_id bigint NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: COLUMN permission_dependencies.permission_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permission_dependencies.permission_id IS 'The permission that has a prerequisite';


--
-- Name: COLUMN permission_dependencies.requires_permission_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permission_dependencies.requires_permission_id IS 'The permission that must be present for the above to be effective';


--
-- Name: permission_dependencies_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.permission_dependencies_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: permission_dependencies_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.permission_dependencies_id_seq OWNED BY public.permission_dependencies.id;


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id bigint NOT NULL,
    name character varying(150) NOT NULL,
    slug character varying(150) NOT NULL,
    description character varying(500),
    module character varying(80) NOT NULL,
    action character varying(80) NOT NULL,
    is_system boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: COLUMN permissions.name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permissions.name IS 'Human-readable, e.g. Publish Product';


--
-- Name: COLUMN permissions.slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permissions.slug IS 'Stable machine-readable key, e.g. product.publish. Never rename after deploy.';


--
-- Name: COLUMN permissions.module; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permissions.module IS 'Domain group, e.g. Catalog, Orders, Payment';


--
-- Name: COLUMN permissions.action; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permissions.action IS 'Action verb, e.g. publish, view, delete';


--
-- Name: COLUMN permissions.is_system; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.permissions.is_system IS 'System permissions cannot be deleted or renamed after deploy';


--
-- Name: permissions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.permissions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: permissions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.permissions_id_seq OWNED BY public.permissions.id;


--
-- Name: personal_access_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personal_access_tokens (
    id bigint NOT NULL,
    tokenable_type character varying(255) NOT NULL,
    tokenable_id bigint NOT NULL,
    name text NOT NULL,
    token character varying(64) NOT NULL,
    abilities text,
    last_used_at timestamp(0) without time zone,
    expires_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: personal_access_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.personal_access_tokens_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: personal_access_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.personal_access_tokens_id_seq OWNED BY public.personal_access_tokens.id;


--
-- Name: product_images; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_images (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    image_url character varying(500) NOT NULL,
    alt_text character varying(255),
    sort_order integer DEFAULT 0 NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: product_images_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_images_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_images_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_images_id_seq OWNED BY public.product_images.id;


--
-- Name: product_offer_sheets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_offer_sheets (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    sku character varying(100) NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    fingerprint character varying(64) NOT NULL,
    file_path character varying(255),
    filename character varying(255),
    filesize_bytes bigint DEFAULT '0'::bigint NOT NULL,
    checksum_sha256 character varying(64),
    page_count integer DEFAULT 0 NOT NULL,
    metadata json,
    error_message text,
    generated_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: product_offer_sheets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_offer_sheets_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_offer_sheets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_offer_sheets_id_seq OWNED BY public.product_offer_sheets.id;


--
-- Name: product_package_allocations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_package_allocations (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    product_variant_id bigint,
    quantity integer DEFAULT 1 NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    package_name character varying(100) DEFAULT 'Pack A'::character varying NOT NULL,
    color character varying(100),
    size character varying(50)
);


--
-- Name: product_package_allocations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_package_allocations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_package_allocations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_package_allocations_id_seq OWNED BY public.product_package_allocations.id;


--
-- Name: product_pricing_tiers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_pricing_tiers (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    min_quantity integer NOT NULL,
    max_quantity integer,
    unit_price numeric(12,2) NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: product_pricing_tiers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_pricing_tiers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_pricing_tiers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_pricing_tiers_id_seq OWNED BY public.product_pricing_tiers.id;


--
-- Name: product_shipping_country_rates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_shipping_country_rates (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    country_code character varying(2) NOT NULL,
    door_to_door_price_usd numeric(18,8),
    fob_price_usd numeric(18,8),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    sea_cargo_price_usd numeric(18,8),
    CONSTRAINT chk_pscr_non_negative_rates CHECK ((((door_to_door_price_usd IS NULL) OR (door_to_door_price_usd >= (0)::numeric)) AND ((fob_price_usd IS NULL) OR (fob_price_usd >= (0)::numeric)))),
    CONSTRAINT chk_pscr_positive_sea_cargo CHECK (((sea_cargo_price_usd IS NULL) OR (sea_cargo_price_usd > (0)::numeric)))
);


--
-- Name: product_shipping_country_rates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_shipping_country_rates_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_shipping_country_rates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_shipping_country_rates_id_seq OWNED BY public.product_shipping_country_rates.id;


--
-- Name: product_shipping_package_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_shipping_package_profiles (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    package_quantity integer NOT NULL,
    quantity_max integer,
    carton_count integer DEFAULT 1 NOT NULL,
    carton_length numeric(10,2) NOT NULL,
    carton_width numeric(10,2) NOT NULL,
    carton_height numeric(10,2) NOT NULL,
    dimension_unit character varying(10) DEFAULT 'cm'::character varying NOT NULL,
    gross_weight numeric(10,2),
    net_weight numeric(10,2),
    weight_unit character varying(10) DEFAULT 'kg'::character varying NOT NULL,
    notes character varying(255),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: product_shipping_package_profiles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_shipping_package_profiles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_shipping_package_profiles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_shipping_package_profiles_id_seq OWNED BY public.product_shipping_package_profiles.id;


--
-- Name: product_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_variants (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    sku character varying(255),
    title character varying(255) NOT NULL,
    size character varying(50),
    color character varying(50),
    option_summary character varying(255),
    image_url character varying(500),
    price numeric(12,2),
    compare_at_price numeric(12,2),
    stock integer DEFAULT 0 NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: product_variants_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_variants_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_variants_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_variants_id_seq OWNED BY public.product_variants.id;


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id bigint NOT NULL,
    brand_id bigint,
    name character varying(255),
    slug character varying(255) NOT NULL,
    sku character varying(255) NOT NULL,
    short_description character varying(500),
    description text,
    material character varying(100),
    color_name character varying(100),
    color_hex character varying(50),
    audience character varying(30),
    product_type character varying(100),
    wholesale_price numeric(12,2),
    msrp_price numeric(12,2),
    cost_price numeric(12,2),
    moq integer,
    status character varying(30) DEFAULT 'published'::character varying NOT NULL,
    is_featured boolean DEFAULT false NOT NULL,
    is_hot boolean DEFAULT false NOT NULL,
    is_new boolean DEFAULT false NOT NULL,
    is_limited_deal boolean DEFAULT false NOT NULL,
    is_best_deal boolean DEFAULT false NOT NULL,
    video_url character varying(500),
    weight_grams integer,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    bulk_threshold integer,
    bulk_price numeric(12,2),
    full_stock_price numeric(12,2),
    design_type character varying(50),
    is_demo boolean DEFAULT false NOT NULL,
    new_until timestamp(0) without time zone,
    hot_until timestamp(0) without time zone,
    featured_until timestamp(0) without time zone,
    featured_sort_order integer DEFAULT 0 NOT NULL,
    purchase_price_updated_at timestamp(0) without time zone,
    is_preorder boolean DEFAULT false NOT NULL,
    estimated_delivery_date date,
    product_id character varying(255),
    stock integer DEFAULT 0 NOT NULL,
    is_hidden_from_storefront boolean DEFAULT false NOT NULL,
    size_description character varying(255),
    colour_description character varying(255),
    package_assortment_visible boolean DEFAULT true NOT NULL,
    package_assortment_message text,
    bulk_pricing_enabled boolean DEFAULT false NOT NULL,
    seo_title character varying(255),
    seo_description text,
    keywords json,
    supplier_id bigint,
    is_sold_out boolean DEFAULT false NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    supplier_name character varying(255),
    is_pinned boolean DEFAULT false NOT NULL,
    pinned_order integer DEFAULT 0 NOT NULL,
    previous_slugs json,
    unit_weight_kg numeric(12,6),
    shipping_door_to_door_default_usd numeric(18,8),
    shipping_fob_default_usd numeric(18,8),
    shipping_sea_cargo_default_usd numeric(18,8),
    scheduled_deletion_date date,
    trash_expires_at timestamp(0) with time zone,
    CONSTRAINT chk_products_positive_sea_cargo_default CHECK (((shipping_sea_cargo_default_usd IS NULL) OR (shipping_sea_cargo_default_usd > (0)::numeric)))
);


--
-- Name: COLUMN products.purchase_price_updated_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.products.purchase_price_updated_at IS 'Set when Admin saves a valid cost_price > 0. NULL = Pending.';


--
-- Name: products_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.products_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.products_id_seq OWNED BY public.products.id;


--
-- Name: quotation_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quotation_items (
    id bigint NOT NULL,
    quotation_id bigint NOT NULL,
    product_id bigint,
    product_variant_id bigint,
    product_name character varying(255) NOT NULL,
    product_slug character varying(255),
    sku character varying(100),
    variant_title character varying(255),
    selected_size character varying(50),
    selected_color character varying(50),
    product_image_url character varying(500),
    quantity integer DEFAULT 1 NOT NULL,
    unit_price numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    discount_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    line_total numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    package_breakdown json,
    notes text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: quotation_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.quotation_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: quotation_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.quotation_items_id_seq OWNED BY public.quotation_items.id;


--
-- Name: quotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quotations (
    id bigint NOT NULL,
    quotation_number character varying(50) NOT NULL,
    revision_number integer DEFAULT 1 NOT NULL,
    quote_id bigint,
    user_id bigint,
    created_by bigint,
    buyer_name character varying(255) NOT NULL,
    buyer_email character varying(255) NOT NULL,
    buyer_phone character varying(50),
    company_name character varying(255) NOT NULL,
    destination_country character varying(100) DEFAULT 'United States'::character varying NOT NULL,
    destination_city character varying(100),
    destination_port character varying(100),
    currency character varying(10) DEFAULT 'USD'::character varying NOT NULL,
    currency_symbol character varying(10) DEFAULT '$'::character varying NOT NULL,
    subtotal numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    discount_total numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    shipping_fee numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    tax_amount numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    grand_total numeric(12,2) DEFAULT '0'::numeric NOT NULL,
    payment_terms character varying(255) DEFAULT '30% T/T Advance, 70% against B/L'::character varying NOT NULL,
    shipping_terms character varying(255) DEFAULT 'FOB Chittagong'::character varying NOT NULL,
    incoterm character varying(20) DEFAULT 'FOB'::character varying NOT NULL,
    delivery_estimate character varying(100),
    valid_until timestamp(0) without time zone,
    admin_notes text,
    customer_notes text,
    status character varying(50) DEFAULT 'READY'::character varying NOT NULL,
    rejection_reason text,
    proforma_invoice_id character varying(50),
    converted_order_id bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    is_demo boolean DEFAULT false NOT NULL,
    tax_rate numeric(5,2) DEFAULT '0'::numeric,
    document_snapshot jsonb
);


--
-- Name: quotations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.quotations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: quotations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.quotations_id_seq OWNED BY public.quotations.id;


--
-- Name: quote_item_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quote_item_attachments (
    id bigint NOT NULL,
    quote_id bigint,
    quote_item_id bigint,
    user_id bigint,
    storage_path character varying(500) NOT NULL,
    url character varying(500) NOT NULL,
    filename character varying(255),
    original_filename character varying(255),
    mime_type character varying(100),
    file_size bigint,
    display_order integer DEFAULT 0 NOT NULL,
    alt_text character varying(255),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: quote_item_attachments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.quote_item_attachments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: quote_item_attachments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.quote_item_attachments_id_seq OWNED BY public.quote_item_attachments.id;


--
-- Name: quote_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quote_items (
    id bigint NOT NULL,
    quote_id bigint NOT NULL,
    product_id bigint,
    product_name character varying(255) NOT NULL,
    product_slug character varying(255),
    brand character varying(100),
    sku character varying(100),
    image_url character varying(500),
    selected_color character varying(50),
    selected_size character varying(50),
    quantity integer DEFAULT 1 NOT NULL,
    moq integer DEFAULT 1 NOT NULL,
    unit_price numeric(12,2),
    target_price numeric(12,2),
    buyer_notes text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    reference_images jsonb
);


--
-- Name: quote_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.quote_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: quote_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.quote_items_id_seq OWNED BY public.quote_items.id;


--
-- Name: quotes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.quotes (
    id bigint NOT NULL,
    rfq_number character varying(50) NOT NULL,
    user_id bigint,
    buyer_name character varying(255) NOT NULL,
    buyer_email character varying(255) NOT NULL,
    buyer_phone character varying(50),
    company_name character varying(255) NOT NULL,
    business_type character varying(100),
    website character varying(255),
    tax_number character varying(100),
    destination_country character varying(100) DEFAULT 'United States'::character varying NOT NULL,
    destination_city character varying(100),
    shipping_port character varying(100),
    target_delivery_date character varying(50),
    request_title character varying(255),
    general_notes text,
    status character varying(50) DEFAULT 'SUBMITTED'::character varying NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    is_demo boolean DEFAULT false NOT NULL,
    deleted_at timestamp(0) without time zone
);


--
-- Name: quotes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.quotes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: quotes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.quotes_id_seq OWNED BY public.quotes.id;


--
-- Name: rfq_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rfq_messages (
    id bigint NOT NULL,
    quote_id bigint NOT NULL,
    user_id bigint,
    sender_role character varying(30) DEFAULT 'customer'::character varying NOT NULL,
    sender_name character varying(255) NOT NULL,
    message text NOT NULL,
    read_at timestamp(0) without time zone,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: rfq_messages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.rfq_messages_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: rfq_messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.rfq_messages_id_seq OWNED BY public.rfq_messages.id;


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id bigint NOT NULL,
    permission_id bigint NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id bigint NOT NULL,
    name character varying(100) NOT NULL,
    slug character varying(100) NOT NULL,
    description character varying(500),
    is_system boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_by bigint,
    updated_by bigint,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: COLUMN roles.name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.roles.name IS 'Human-readable label, e.g. Product Publisher';


--
-- Name: COLUMN roles.slug; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.roles.slug IS 'Machine-readable, e.g. product_publisher';


--
-- Name: COLUMN roles.is_system; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.roles.is_system IS 'System roles cannot be deleted; only Super Admin can modify them';


--
-- Name: roles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.roles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.roles_id_seq OWNED BY public.roles.id;


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id character varying(255) NOT NULL,
    user_id bigint,
    ip_address character varying(45),
    user_agent text,
    payload text NOT NULL,
    last_activity integer NOT NULL
);


--
-- Name: suppliers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suppliers (
    id bigint NOT NULL,
    code character varying(255) NOT NULL,
    name character varying(255) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    contact_person character varying(255),
    email character varying(255),
    phone character varying(255),
    notes text,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: suppliers_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.suppliers_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: suppliers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.suppliers_id_seq OWNED BY public.suppliers.id;


--
-- Name: system_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_settings (
    id bigint NOT NULL,
    key character varying(255) NOT NULL,
    value text,
    type character varying(255) DEFAULT 'string'::character varying NOT NULL,
    "group" character varying(255) DEFAULT 'general'::character varying NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: system_settings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.system_settings_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: system_settings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.system_settings_id_seq OWNED BY public.system_settings.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    name character varying(255) NOT NULL,
    email character varying(255),
    role character varying(30) DEFAULT 'customer'::character varying NOT NULL,
    phone character varying(50),
    company_name character varying(255),
    avatar_url character varying(500),
    email_verified_at timestamp(0) without time zone,
    password character varying(255) NOT NULL,
    remember_token character varying(100),
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone,
    deleted_at timestamp(0) without time zone,
    tax_id character varying(100),
    b2b_approval_status character varying(30) DEFAULT 'approved'::character varying NOT NULL,
    b2b_payment_terms character varying(50) DEFAULT 'net_30'::character varying,
    is_demo boolean DEFAULT false NOT NULL,
    status character varying(30) DEFAULT 'active'::character varying NOT NULL,
    access_level character varying(50) DEFAULT 'super_admin'::character varying NOT NULL,
    permissions json,
    is_super_admin boolean DEFAULT false NOT NULL,
    google_id character varying(255),
    password_change_required boolean DEFAULT false NOT NULL,
    invitation_status character varying(30),
    invitation_sent_at timestamp(0) without time zone,
    invitation_error text,
    CONSTRAINT users_role_check CHECK (((role)::text = ANY ((ARRAY['customer'::character varying, 'admin'::character varying])::text[])))
);


--
-- Name: COLUMN users.is_super_admin; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.is_super_admin IS 'True = unrestricted administrative authority. Exactly one authoritative super admin.';


--
-- Name: COLUMN users.password_change_required; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.password_change_required IS 'Forces the user to choose a private password upon next login';


--
-- Name: COLUMN users.invitation_status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.users.invitation_status IS 'Lifecycle of administrative invitation: pending, sent, completed, failed';


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: wishlist_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wishlist_items (
    id bigint NOT NULL,
    wishlist_id bigint NOT NULL,
    product_id bigint NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: wishlist_items_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.wishlist_items_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: wishlist_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.wishlist_items_id_seq OWNED BY public.wishlist_items.id;


--
-- Name: wishlists; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wishlists (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    created_at timestamp(0) without time zone,
    updated_at timestamp(0) without time zone
);


--
-- Name: wishlists_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.wishlists_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: wishlists_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.wishlists_id_seq OWNED BY public.wishlists.id;


--
-- Name: activities id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities ALTER COLUMN id SET DEFAULT nextval('public.activities_id_seq'::regclass);


--
-- Name: addresses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.addresses ALTER COLUMN id SET DEFAULT nextval('public.addresses_id_seq'::regclass);


--
-- Name: admin_inventory_adjustments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_inventory_adjustments ALTER COLUMN id SET DEFAULT nextval('public.admin_inventory_adjustments_id_seq'::regclass);


--
-- Name: admin_permissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions ALTER COLUMN id SET DEFAULT nextval('public.admin_permissions_id_seq'::regclass);


--
-- Name: admin_roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles ALTER COLUMN id SET DEFAULT nextval('public.admin_roles_id_seq'::regclass);


--
-- Name: brands id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands ALTER COLUMN id SET DEFAULT nextval('public.brands_id_seq'::regclass);


--
-- Name: cart_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items ALTER COLUMN id SET DEFAULT nextval('public.cart_items_id_seq'::regclass);


--
-- Name: carts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts ALTER COLUMN id SET DEFAULT nextval('public.carts_id_seq'::regclass);


--
-- Name: categories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories ALTER COLUMN id SET DEFAULT nextval('public.categories_id_seq'::regclass);


--
-- Name: cms_form_submissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_form_submissions ALTER COLUMN id SET DEFAULT nextval('public.cms_form_submissions_id_seq'::regclass);


--
-- Name: cms_pages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_pages ALTER COLUMN id SET DEFAULT nextval('public.cms_pages_id_seq'::regclass);


--
-- Name: coupon_admin_bindings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings ALTER COLUMN id SET DEFAULT nextval('public.coupon_admin_bindings_id_seq'::regclass);


--
-- Name: coupon_ownership_histories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_ownership_histories ALTER COLUMN id SET DEFAULT nextval('public.coupon_ownership_histories_id_seq'::regclass);


--
-- Name: coupons id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons ALTER COLUMN id SET DEFAULT nextval('public.coupons_id_seq'::regclass);


--
-- Name: email_verification_tokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens ALTER COLUMN id SET DEFAULT nextval('public.email_verification_tokens_id_seq'::regclass);


--
-- Name: failed_jobs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.failed_jobs ALTER COLUMN id SET DEFAULT nextval('public.failed_jobs_id_seq'::regclass);


--
-- Name: homepage_banners id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_banners ALTER COLUMN id SET DEFAULT nextval('public.homepage_banners_id_seq'::regclass);


--
-- Name: homepage_featured_brands id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_brands ALTER COLUMN id SET DEFAULT nextval('public.homepage_featured_brands_id_seq'::regclass);


--
-- Name: homepage_featured_products id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_products ALTER COLUMN id SET DEFAULT nextval('public.homepage_featured_products_id_seq'::regclass);


--
-- Name: homepage_hot_sale_categories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_hot_sale_categories ALTER COLUMN id SET DEFAULT nextval('public.homepage_hot_sale_categories_id_seq'::regclass);


--
-- Name: homepage_hot_sale_categories_backup id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_hot_sale_categories_backup ALTER COLUMN id SET DEFAULT nextval('public.homepage_hot_sale_categories_backup_id_seq'::regclass);


--
-- Name: homepage_ticker_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_ticker_items ALTER COLUMN id SET DEFAULT nextval('public.homepage_ticker_items_id_seq'::regclass);


--
-- Name: inventories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventories ALTER COLUMN id SET DEFAULT nextval('public.inventories_id_seq'::regclass);


--
-- Name: jobs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jobs ALTER COLUMN id SET DEFAULT nextval('public.jobs_id_seq'::regclass);


--
-- Name: legal_pages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_pages ALTER COLUMN id SET DEFAULT nextval('public.legal_pages_id_seq'::regclass);


--
-- Name: order_email_dispatches id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_email_dispatches ALTER COLUMN id SET DEFAULT nextval('public.order_email_dispatches_id_seq'::regclass);


--
-- Name: order_idempotency_keys id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_idempotency_keys ALTER COLUMN id SET DEFAULT nextval('public.order_idempotency_keys_id_seq'::regclass);


--
-- Name: order_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items ALTER COLUMN id SET DEFAULT nextval('public.order_items_id_seq'::regclass);


--
-- Name: order_refunds id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds ALTER COLUMN id SET DEFAULT nextval('public.order_refunds_id_seq'::regclass);


--
-- Name: order_status_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_events ALTER COLUMN id SET DEFAULT nextval('public.order_status_events_id_seq'::regclass);


--
-- Name: orders id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders ALTER COLUMN id SET DEFAULT nextval('public.orders_id_seq'::regclass);


--
-- Name: payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments ALTER COLUMN id SET DEFAULT nextval('public.payments_id_seq'::regclass);


--
-- Name: permission_dependencies id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_dependencies ALTER COLUMN id SET DEFAULT nextval('public.permission_dependencies_id_seq'::regclass);


--
-- Name: permissions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions ALTER COLUMN id SET DEFAULT nextval('public.permissions_id_seq'::regclass);


--
-- Name: personal_access_tokens id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_access_tokens ALTER COLUMN id SET DEFAULT nextval('public.personal_access_tokens_id_seq'::regclass);


--
-- Name: product_images id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images ALTER COLUMN id SET DEFAULT nextval('public.product_images_id_seq'::regclass);


--
-- Name: product_offer_sheets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_offer_sheets ALTER COLUMN id SET DEFAULT nextval('public.product_offer_sheets_id_seq'::regclass);


--
-- Name: product_package_allocations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_package_allocations ALTER COLUMN id SET DEFAULT nextval('public.product_package_allocations_id_seq'::regclass);


--
-- Name: product_pricing_tiers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_pricing_tiers ALTER COLUMN id SET DEFAULT nextval('public.product_pricing_tiers_id_seq'::regclass);


--
-- Name: product_shipping_country_rates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_country_rates ALTER COLUMN id SET DEFAULT nextval('public.product_shipping_country_rates_id_seq'::regclass);


--
-- Name: product_shipping_package_profiles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_package_profiles ALTER COLUMN id SET DEFAULT nextval('public.product_shipping_package_profiles_id_seq'::regclass);


--
-- Name: product_variants id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants ALTER COLUMN id SET DEFAULT nextval('public.product_variants_id_seq'::regclass);


--
-- Name: products id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq'::regclass);


--
-- Name: quotation_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_items ALTER COLUMN id SET DEFAULT nextval('public.quotation_items_id_seq'::regclass);


--
-- Name: quotations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations ALTER COLUMN id SET DEFAULT nextval('public.quotations_id_seq'::regclass);


--
-- Name: quote_item_attachments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_item_attachments ALTER COLUMN id SET DEFAULT nextval('public.quote_item_attachments_id_seq'::regclass);


--
-- Name: quote_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_items ALTER COLUMN id SET DEFAULT nextval('public.quote_items_id_seq'::regclass);


--
-- Name: quotes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes ALTER COLUMN id SET DEFAULT nextval('public.quotes_id_seq'::regclass);


--
-- Name: rfq_messages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfq_messages ALTER COLUMN id SET DEFAULT nextval('public.rfq_messages_id_seq'::regclass);


--
-- Name: roles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles ALTER COLUMN id SET DEFAULT nextval('public.roles_id_seq'::regclass);


--
-- Name: suppliers id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers ALTER COLUMN id SET DEFAULT nextval('public.suppliers_id_seq'::regclass);


--
-- Name: system_settings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_settings ALTER COLUMN id SET DEFAULT nextval('public.system_settings_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: wishlist_items id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlist_items ALTER COLUMN id SET DEFAULT nextval('public.wishlist_items_id_seq'::regclass);


--
-- Name: wishlists id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlists ALTER COLUMN id SET DEFAULT nextval('public.wishlists_id_seq'::regclass);


--
-- Name: activities activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_pkey PRIMARY KEY (id);


--
-- Name: addresses addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_pkey PRIMARY KEY (id);


--
-- Name: admin_inventory_adjustments admin_inventory_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_inventory_adjustments
    ADD CONSTRAINT admin_inventory_adjustments_pkey PRIMARY KEY (id);


--
-- Name: admin_permissions admin_permission_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permission_unique UNIQUE (user_id, permission_id);


--
-- Name: admin_permissions admin_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_pkey PRIMARY KEY (id);


--
-- Name: admin_roles admin_role_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_role_unique UNIQUE (user_id, role_id);


--
-- Name: admin_roles admin_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_roles_pkey PRIMARY KEY (id);


--
-- Name: brands brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_pkey PRIMARY KEY (id);


--
-- Name: brands brands_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_slug_unique UNIQUE (slug);


--
-- Name: cache_locks cache_locks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cache_locks
    ADD CONSTRAINT cache_locks_pkey PRIMARY KEY (key);


--
-- Name: cache cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cache
    ADD CONSTRAINT cache_pkey PRIMARY KEY (key);


--
-- Name: cart_items cart_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);


--
-- Name: carts carts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_pkey PRIMARY KEY (id);


--
-- Name: categories_image_url_backup categories_image_url_backup_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories_image_url_backup
    ADD CONSTRAINT categories_image_url_backup_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: categories categories_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_slug_unique UNIQUE (slug);


--
-- Name: category_product category_product_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_product
    ADD CONSTRAINT category_product_pkey PRIMARY KEY (product_id, category_id);


--
-- Name: cms_form_submissions cms_form_submissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_form_submissions
    ADD CONSTRAINT cms_form_submissions_pkey PRIMARY KEY (id);


--
-- Name: cms_form_submissions cms_form_submissions_uuid_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_form_submissions
    ADD CONSTRAINT cms_form_submissions_uuid_unique UNIQUE (uuid);


--
-- Name: cms_pages cms_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_pages
    ADD CONSTRAINT cms_pages_pkey PRIMARY KEY (id);


--
-- Name: cms_pages cms_pages_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_pages
    ADD CONSTRAINT cms_pages_slug_unique UNIQUE (slug);


--
-- Name: coupon_admin_bindings coupon_admin_bindings_coupon_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings
    ADD CONSTRAINT coupon_admin_bindings_coupon_id_unique UNIQUE (coupon_id);


--
-- Name: coupon_admin_bindings coupon_admin_bindings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings
    ADD CONSTRAINT coupon_admin_bindings_pkey PRIMARY KEY (id);


--
-- Name: coupon_admin_bindings coupon_admin_bindings_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings
    ADD CONSTRAINT coupon_admin_bindings_unique UNIQUE (coupon_id, admin_user_id);


--
-- Name: coupon_ownership_histories coupon_ownership_histories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_ownership_histories
    ADD CONSTRAINT coupon_ownership_histories_pkey PRIMARY KEY (id);


--
-- Name: coupons coupons_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_code_unique UNIQUE (code);


--
-- Name: coupons coupons_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_pkey PRIMARY KEY (id);


--
-- Name: email_verification_tokens email_verification_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_pkey PRIMARY KEY (id);


--
-- Name: email_verification_tokens email_verification_tokens_token_hash_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_token_hash_unique UNIQUE (token_hash);


--
-- Name: failed_jobs failed_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.failed_jobs
    ADD CONSTRAINT failed_jobs_pkey PRIMARY KEY (id);


--
-- Name: failed_jobs failed_jobs_uuid_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.failed_jobs
    ADD CONSTRAINT failed_jobs_uuid_unique UNIQUE (uuid);


--
-- Name: homepage_banners homepage_banners_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_banners
    ADD CONSTRAINT homepage_banners_pkey PRIMARY KEY (id);


--
-- Name: homepage_featured_brands homepage_featured_brands_brand_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_brands
    ADD CONSTRAINT homepage_featured_brands_brand_id_unique UNIQUE (brand_id);


--
-- Name: homepage_featured_brands homepage_featured_brands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_brands
    ADD CONSTRAINT homepage_featured_brands_pkey PRIMARY KEY (id);


--
-- Name: homepage_featured_products homepage_featured_products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_products
    ADD CONSTRAINT homepage_featured_products_pkey PRIMARY KEY (id);


--
-- Name: homepage_featured_products homepage_featured_products_product_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_products
    ADD CONSTRAINT homepage_featured_products_product_id_unique UNIQUE (product_id);


--
-- Name: homepage_hot_sale_categories_backup homepage_hot_sale_categories_backup_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_hot_sale_categories_backup
    ADD CONSTRAINT homepage_hot_sale_categories_backup_pkey PRIMARY KEY (id);


--
-- Name: homepage_hot_sale_categories homepage_hot_sale_categories_category_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_hot_sale_categories
    ADD CONSTRAINT homepage_hot_sale_categories_category_id_unique UNIQUE (category_id);


--
-- Name: homepage_hot_sale_categories homepage_hot_sale_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_hot_sale_categories
    ADD CONSTRAINT homepage_hot_sale_categories_pkey PRIMARY KEY (id);


--
-- Name: homepage_ticker_items homepage_ticker_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_ticker_items
    ADD CONSTRAINT homepage_ticker_items_pkey PRIMARY KEY (id);


--
-- Name: inventories inventories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventories
    ADD CONSTRAINT inventories_pkey PRIMARY KEY (id);


--
-- Name: job_batches job_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.job_batches
    ADD CONSTRAINT job_batches_pkey PRIMARY KEY (id);


--
-- Name: jobs jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.jobs
    ADD CONSTRAINT jobs_pkey PRIMARY KEY (id);


--
-- Name: legal_pages legal_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_pages
    ADD CONSTRAINT legal_pages_pkey PRIMARY KEY (id);


--
-- Name: legal_pages legal_pages_type_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_pages
    ADD CONSTRAINT legal_pages_type_unique UNIQUE (type);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: order_email_dispatches order_email_dispatches_idempotency_key_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_email_dispatches
    ADD CONSTRAINT order_email_dispatches_idempotency_key_unique UNIQUE (idempotency_key);


--
-- Name: order_email_dispatches order_email_dispatches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_email_dispatches
    ADD CONSTRAINT order_email_dispatches_pkey PRIMARY KEY (id);


--
-- Name: order_idempotency_keys order_idempotency_keys_key_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_idempotency_keys
    ADD CONSTRAINT order_idempotency_keys_key_unique UNIQUE (key);


--
-- Name: order_idempotency_keys order_idempotency_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_idempotency_keys
    ADD CONSTRAINT order_idempotency_keys_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: order_refunds order_refunds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_pkey PRIMARY KEY (id);


--
-- Name: order_status_events order_status_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_events
    ADD CONSTRAINT order_status_events_pkey PRIMARY KEY (id);


--
-- Name: orders orders_order_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_number_unique UNIQUE (order_number);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: password_reset_tokens password_reset_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.password_reset_tokens
    ADD CONSTRAINT password_reset_tokens_pkey PRIMARY KEY (email);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: permission_dependencies perm_dep_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_dependencies
    ADD CONSTRAINT perm_dep_unique UNIQUE (permission_id, requires_permission_id);


--
-- Name: permission_dependencies permission_dependencies_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_dependencies
    ADD CONSTRAINT permission_dependencies_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_slug_unique UNIQUE (slug);


--
-- Name: personal_access_tokens personal_access_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_access_tokens
    ADD CONSTRAINT personal_access_tokens_pkey PRIMARY KEY (id);


--
-- Name: personal_access_tokens personal_access_tokens_token_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_access_tokens
    ADD CONSTRAINT personal_access_tokens_token_unique UNIQUE (token);


--
-- Name: product_package_allocations pkg_alloc_prod_pkg_color_size_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_package_allocations
    ADD CONSTRAINT pkg_alloc_prod_pkg_color_size_unique UNIQUE (product_id, package_name, color, size);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: product_offer_sheets product_offer_sheets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_offer_sheets
    ADD CONSTRAINT product_offer_sheets_pkey PRIMARY KEY (id);


--
-- Name: product_offer_sheets product_offer_sheets_product_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_offer_sheets
    ADD CONSTRAINT product_offer_sheets_product_id_unique UNIQUE (product_id);


--
-- Name: product_package_allocations product_package_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_package_allocations
    ADD CONSTRAINT product_package_allocations_pkey PRIMARY KEY (id);


--
-- Name: product_pricing_tiers product_pricing_tiers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_pricing_tiers
    ADD CONSTRAINT product_pricing_tiers_pkey PRIMARY KEY (id);


--
-- Name: product_pricing_tiers product_pricing_tiers_product_id_min_quantity_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_pricing_tiers
    ADD CONSTRAINT product_pricing_tiers_product_id_min_quantity_unique UNIQUE (product_id, min_quantity);


--
-- Name: product_shipping_country_rates product_shipping_country_rates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_country_rates
    ADD CONSTRAINT product_shipping_country_rates_pkey PRIMARY KEY (id);


--
-- Name: product_shipping_package_profiles product_shipping_package_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_package_profiles
    ADD CONSTRAINT product_shipping_package_profiles_pkey PRIMARY KEY (id);


--
-- Name: product_variants product_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: products products_sku_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_sku_unique UNIQUE (sku);


--
-- Name: products products_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_slug_unique UNIQUE (slug);


--
-- Name: quotation_items quotation_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_items
    ADD CONSTRAINT quotation_items_pkey PRIMARY KEY (id);


--
-- Name: quotations quotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_pkey PRIMARY KEY (id);


--
-- Name: quotations quotations_quotation_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_quotation_number_unique UNIQUE (quotation_number);


--
-- Name: quote_item_attachments quote_item_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_item_attachments
    ADD CONSTRAINT quote_item_attachments_pkey PRIMARY KEY (id);


--
-- Name: quote_items quote_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_items
    ADD CONSTRAINT quote_items_pkey PRIMARY KEY (id);


--
-- Name: quotes quotes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_pkey PRIMARY KEY (id);


--
-- Name: quotes quotes_rfq_number_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_rfq_number_unique UNIQUE (rfq_number);


--
-- Name: rfq_messages rfq_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfq_messages
    ADD CONSTRAINT rfq_messages_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: roles roles_slug_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_slug_unique UNIQUE (slug);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: suppliers suppliers_code_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_code_unique UNIQUE (code);


--
-- Name: suppliers suppliers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suppliers
    ADD CONSTRAINT suppliers_pkey PRIMARY KEY (id);


--
-- Name: system_settings system_settings_key_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_settings
    ADD CONSTRAINT system_settings_key_unique UNIQUE (key);


--
-- Name: system_settings system_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_settings
    ADD CONSTRAINT system_settings_pkey PRIMARY KEY (id);


--
-- Name: cms_form_submissions uniq_cfs_idempotency_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_form_submissions
    ADD CONSTRAINT uniq_cfs_idempotency_key UNIQUE (idempotency_key);


--
-- Name: product_shipping_country_rates uniq_product_shipping_country; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_country_rates
    ADD CONSTRAINT uniq_product_shipping_country UNIQUE (product_id, country_code);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: wishlist_items wishlist_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_pkey PRIMARY KEY (id);


--
-- Name: wishlist_items wishlist_items_wishlist_id_product_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_wishlist_id_product_id_unique UNIQUE (wishlist_id, product_id);


--
-- Name: wishlists wishlists_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlists
    ADD CONSTRAINT wishlists_pkey PRIMARY KEY (id);


--
-- Name: wishlists wishlists_user_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlists
    ADD CONSTRAINT wishlists_user_id_unique UNIQUE (user_id);


--
-- Name: activities_action_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activities_action_index ON public.activities USING btree (action);


--
-- Name: activities_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activities_created_at_index ON public.activities USING btree (created_at);


--
-- Name: activities_subject_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activities_subject_id_index ON public.activities USING btree (subject_id);


--
-- Name: activities_subject_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activities_subject_type_index ON public.activities USING btree (subject_type);


--
-- Name: activities_subject_type_subject_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activities_subject_type_subject_id_index ON public.activities USING btree (subject_type, subject_id);


--
-- Name: activities_user_id_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX activities_user_id_created_at_index ON public.activities USING btree (user_id, created_at);


--
-- Name: addresses_user_id_is_default_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX addresses_user_id_is_default_index ON public.addresses USING btree (user_id, is_default);


--
-- Name: addresses_user_id_lower_label_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX addresses_user_id_lower_label_unique ON public.addresses USING btree (user_id, lower(TRIM(BOTH FROM label))) WHERE (label IS NOT NULL);


--
-- Name: admin_permissions_permission_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX admin_permissions_permission_id_index ON public.admin_permissions USING btree (permission_id);


--
-- Name: admin_permissions_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX admin_permissions_user_id_index ON public.admin_permissions USING btree (user_id);


--
-- Name: admin_roles_role_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX admin_roles_role_id_index ON public.admin_roles USING btree (role_id);


--
-- Name: admin_roles_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX admin_roles_user_id_index ON public.admin_roles USING btree (user_id);


--
-- Name: brands_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brands_is_active_index ON public.brands USING btree (is_active);


--
-- Name: brands_is_featured_on_landing_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX brands_is_featured_on_landing_index ON public.brands USING btree (is_featured_on_landing);


--
-- Name: brands_lower_trim_name_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX brands_lower_trim_name_unique ON public.brands USING btree (lower(TRIM(BOTH FROM name)));


--
-- Name: cache_expiration_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cache_expiration_index ON public.cache USING btree (expiration);


--
-- Name: cache_locks_expiration_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cache_locks_expiration_index ON public.cache_locks USING btree (expiration);


--
-- Name: carts_session_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX carts_session_id_index ON public.carts USING btree (session_id);


--
-- Name: carts_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX carts_status_index ON public.carts USING btree (status);


--
-- Name: categories_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX categories_is_active_index ON public.categories USING btree (is_active);


--
-- Name: categories_is_featured_on_landing_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX categories_is_featured_on_landing_index ON public.categories USING btree (is_featured_on_landing);


--
-- Name: categories_parent_lower_trim_name_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX categories_parent_lower_trim_name_unique ON public.categories USING btree (COALESCE(parent_id, (0)::bigint), lower(TRIM(BOTH FROM name)));


--
-- Name: category_product_category_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX category_product_category_id_idx ON public.category_product USING btree (category_id);


--
-- Name: coupon_admin_bindings_admin_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupon_admin_bindings_admin_user_id_index ON public.coupon_admin_bindings USING btree (admin_user_id);


--
-- Name: coupon_admin_bindings_coupon_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupon_admin_bindings_coupon_id_index ON public.coupon_admin_bindings USING btree (coupon_id);


--
-- Name: coupon_ownership_histories_coupon_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupon_ownership_histories_coupon_id_index ON public.coupon_ownership_histories USING btree (coupon_id);


--
-- Name: coupon_ownership_histories_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupon_ownership_histories_created_at_index ON public.coupon_ownership_histories USING btree (created_at);


--
-- Name: coupon_ownership_histories_new_owner_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupon_ownership_histories_new_owner_user_id_index ON public.coupon_ownership_histories USING btree (new_owner_user_id);


--
-- Name: coupons_commission_owner_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupons_commission_owner_user_id_index ON public.coupons USING btree (commission_owner_user_id);


--
-- Name: coupons_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX coupons_is_active_index ON public.coupons USING btree (is_active);


--
-- Name: email_verification_tokens_browser_binding_hash_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_tokens_browser_binding_hash_index ON public.email_verification_tokens USING btree (browser_binding_hash);


--
-- Name: email_verification_tokens_email_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_tokens_email_index ON public.email_verification_tokens USING btree (email);


--
-- Name: email_verification_tokens_expires_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_tokens_expires_at_index ON public.email_verification_tokens USING btree (expires_at);


--
-- Name: email_verification_tokens_used_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_tokens_used_at_index ON public.email_verification_tokens USING btree (used_at);


--
-- Name: email_verification_tokens_user_id_used_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX email_verification_tokens_user_id_used_at_index ON public.email_verification_tokens USING btree (user_id, used_at);


--
-- Name: failed_jobs_connection_queue_failed_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX failed_jobs_connection_queue_failed_at_index ON public.failed_jobs USING btree (connection, queue, failed_at);


--
-- Name: hfp_active_sort_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX hfp_active_sort_idx ON public.homepage_featured_products USING btree (is_active, sort_order);


--
-- Name: homepage_banners_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX homepage_banners_is_active_index ON public.homepage_banners USING btree (is_active);


--
-- Name: homepage_featured_brands_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX homepage_featured_brands_is_active_index ON public.homepage_featured_brands USING btree (is_active);


--
-- Name: homepage_featured_products_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX homepage_featured_products_is_active_index ON public.homepage_featured_products USING btree (is_active);


--
-- Name: homepage_hot_sale_categories_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX homepage_hot_sale_categories_is_active_index ON public.homepage_hot_sale_categories USING btree (is_active);


--
-- Name: homepage_ticker_items_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX homepage_ticker_items_is_active_index ON public.homepage_ticker_items USING btree (is_active);


--
-- Name: idx_admin_inv_adj_admin_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_inv_adj_admin_user_id ON public.admin_inventory_adjustments USING btree (admin_user_id);


--
-- Name: idx_admin_inv_adj_inventory_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_inv_adj_inventory_id ON public.admin_inventory_adjustments USING btree (inventory_id);


--
-- Name: idx_admin_permissions_assigned_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_permissions_assigned_by ON public.admin_permissions USING btree (assigned_by);


--
-- Name: idx_admin_roles_assigned_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_admin_roles_assigned_by ON public.admin_roles USING btree (assigned_by);


--
-- Name: idx_cart_items_cart_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cart_items_cart_id ON public.cart_items USING btree (cart_id);


--
-- Name: idx_cart_items_product_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cart_items_product_id ON public.cart_items USING btree (product_id);


--
-- Name: idx_cart_items_product_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cart_items_product_variant_id ON public.cart_items USING btree (product_variant_id);


--
-- Name: idx_carts_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_carts_user_id ON public.carts USING btree (user_id);


--
-- Name: idx_categories_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_categories_parent_id ON public.categories USING btree (parent_id);


--
-- Name: idx_cfs_form_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cfs_form_key ON public.cms_form_submissions USING btree (form_key);


--
-- Name: idx_cfs_page_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cfs_page_id ON public.cms_form_submissions USING btree (page_id);


--
-- Name: idx_cfs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cfs_status ON public.cms_form_submissions USING btree (status);


--
-- Name: idx_cfs_submitted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cfs_submitted_at ON public.cms_form_submissions USING btree (submitted_at);


--
-- Name: idx_cfs_submitter_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cfs_submitter_email ON public.cms_form_submissions USING btree (submitter_email);


--
-- Name: idx_cfs_submitter_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cfs_submitter_name ON public.cms_form_submissions USING btree (submitter_name);


--
-- Name: idx_cms_pages_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_created_by ON public.cms_pages USING btree (created_by);


--
-- Name: idx_cms_pages_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_deleted_at ON public.cms_pages USING btree (deleted_at);


--
-- Name: idx_cms_pages_footer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_footer ON public.cms_pages USING btree (show_in_footer, footer_sort_order);


--
-- Name: idx_cms_pages_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_parent_id ON public.cms_pages USING btree (parent_id);


--
-- Name: idx_cms_pages_published_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_published_at ON public.cms_pages USING btree (published_at);


--
-- Name: idx_cms_pages_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_status ON public.cms_pages USING btree (status);


--
-- Name: idx_cms_pages_updated_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cms_pages_updated_by ON public.cms_pages USING btree (updated_by);


--
-- Name: idx_coupon_admin_bindings_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coupon_admin_bindings_created_by ON public.coupon_admin_bindings USING btree (created_by);


--
-- Name: idx_coupon_own_hist_changed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coupon_own_hist_changed_by ON public.coupon_ownership_histories USING btree (changed_by_user_id);


--
-- Name: idx_coupon_own_hist_prev_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coupon_own_hist_prev_owner ON public.coupon_ownership_histories USING btree (previous_owner_user_id);


--
-- Name: idx_homepage_banners_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_homepage_banners_created_by ON public.homepage_banners USING btree (created_by);


--
-- Name: idx_homepage_banners_updated_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_homepage_banners_updated_by ON public.homepage_banners USING btree (updated_by);


--
-- Name: idx_order_idempotency_keys_order_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_idempotency_keys_order_id ON public.order_idempotency_keys USING btree (order_id);


--
-- Name: idx_order_items_delivered_by_admin_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_delivered_by_admin_id ON public.order_items USING btree (delivered_by_admin_id);


--
-- Name: idx_order_items_product_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_items_product_variant_id ON public.order_items USING btree (product_variant_id);


--
-- Name: idx_order_refunds_admin_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_refunds_admin_user_id ON public.order_refunds USING btree (admin_user_id);


--
-- Name: idx_order_refunds_payment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_refunds_payment_id ON public.order_refunds USING btree (payment_id);


--
-- Name: idx_order_status_events_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_status_events_user_id ON public.order_status_events USING btree (user_id);


--
-- Name: idx_orders_created_by_admin_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_created_by_admin_id ON public.orders USING btree (created_by_admin_id);


--
-- Name: idx_orders_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_deleted_at ON public.orders USING btree (deleted_at);


--
-- Name: idx_orders_payment_confirmed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_orders_payment_confirmed_by ON public.orders USING btree (payment_confirmed_by);


--
-- Name: idx_payments_confirmed_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_confirmed_by ON public.payments USING btree (confirmed_by);


--
-- Name: idx_payments_customer_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_customer_id ON public.payments USING btree (customer_id);


--
-- Name: idx_payments_order_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_order_id ON public.payments USING btree (order_id);


--
-- Name: idx_perm_deps_requires_perm_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_perm_deps_requires_perm_id ON public.permission_dependencies USING btree (requires_permission_id);


--
-- Name: idx_pkg_alloc_product_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pkg_alloc_product_variant_id ON public.product_package_allocations USING btree (product_variant_id);


--
-- Name: idx_product_shipping_country_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_shipping_country_code ON public.product_shipping_country_rates USING btree (country_code);


--
-- Name: idx_products_brand_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_brand_id ON public.products USING btree (brand_id);


--
-- Name: idx_products_supplier_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_supplier_id ON public.products USING btree (supplier_id);


--
-- Name: idx_quotation_items_product_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotation_items_product_id ON public.quotation_items USING btree (product_id);


--
-- Name: idx_quotation_items_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotation_items_variant_id ON public.quotation_items USING btree (product_variant_id);


--
-- Name: idx_quotations_converted_order_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotations_converted_order_id ON public.quotations USING btree (converted_order_id);


--
-- Name: idx_quotations_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotations_created_by ON public.quotations USING btree (created_by);


--
-- Name: idx_quote_items_product_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quote_items_product_id ON public.quote_items USING btree (product_id);


--
-- Name: idx_quotes_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_quotes_deleted_at ON public.quotes USING btree (deleted_at);


--
-- Name: idx_rfq_messages_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rfq_messages_user_id ON public.rfq_messages USING btree (user_id);


--
-- Name: idx_role_permissions_permission_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_role_permissions_permission_id ON public.role_permissions USING btree (permission_id);


--
-- Name: idx_roles_created_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_roles_created_by ON public.roles USING btree (created_by);


--
-- Name: idx_roles_updated_by; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_roles_updated_by ON public.roles USING btree (updated_by);


--
-- Name: idx_users_deleted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_deleted_at ON public.users USING btree (deleted_at);


--
-- Name: idx_wishlist_items_product_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_wishlist_items_product_id ON public.wishlist_items USING btree (product_id);


--
-- Name: inventories_product_direct_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX inventories_product_direct_unique ON public.inventories USING btree (product_id) WHERE ((product_variant_id IS NULL) AND (product_id IS NOT NULL));


--
-- Name: inventories_variant_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX inventories_variant_unique ON public.inventories USING btree (product_variant_id) WHERE (product_variant_id IS NOT NULL);


--
-- Name: jobs_queue_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX jobs_queue_index ON public.jobs USING btree (queue);


--
-- Name: notifications_notifiable_type_notifiable_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_notifiable_type_notifiable_id_index ON public.notifications USING btree (notifiable_type, notifiable_id);


--
-- Name: order_email_dispatches_error_category_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_email_dispatches_error_category_index ON public.order_email_dispatches USING btree (error_category);


--
-- Name: order_email_dispatches_status_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_email_dispatches_status_created_at_index ON public.order_email_dispatches USING btree (status, created_at);


--
-- Name: order_email_dispatches_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_email_dispatches_status_index ON public.order_email_dispatches USING btree (status);


--
-- Name: order_idempotency_keys_expires_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_idempotency_keys_expires_at_index ON public.order_idempotency_keys USING btree (expires_at);


--
-- Name: order_idempotency_keys_user_id_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_idempotency_keys_user_id_status_index ON public.order_idempotency_keys USING btree (user_id, status);


--
-- Name: order_items_order_fulfillment_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_items_order_fulfillment_idx ON public.order_items USING btree (order_id, fulfillment_status);


--
-- Name: order_items_order_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_items_order_id_index ON public.order_items USING btree (order_id);


--
-- Name: order_items_product_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_items_product_id_idx ON public.order_items USING btree (product_id);


--
-- Name: order_notification_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_notification_type_index ON public.order_email_dispatches USING btree (order_id, notification_type);


--
-- Name: order_refunds_order_id_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_refunds_order_id_status_index ON public.order_refunds USING btree (order_id, status);


--
-- Name: order_refunds_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_refunds_status_index ON public.order_refunds USING btree (status);


--
-- Name: order_refunds_transaction_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_refunds_transaction_id_index ON public.order_refunds USING btree (transaction_id);


--
-- Name: order_status_events_order_id_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX order_status_events_order_id_created_at_index ON public.order_status_events USING btree (order_id, created_at);


--
-- Name: orders_coupon_code_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_coupon_code_index ON public.orders USING btree (coupon_code);


--
-- Name: orders_coupon_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_coupon_id_index ON public.orders USING btree (coupon_id);


--
-- Name: orders_coupon_id_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_coupon_id_status_index ON public.orders USING btree (coupon_id, status);


--
-- Name: orders_coupon_manager_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_coupon_manager_user_id_index ON public.orders USING btree (coupon_manager_user_id);


--
-- Name: orders_created_at_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_created_at_status_idx ON public.orders USING btree (created_at, status);


--
-- Name: orders_fulfillment_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_fulfillment_status_index ON public.orders USING btree (fulfillment_status);


--
-- Name: orders_is_demo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_is_demo_index ON public.orders USING btree (is_demo);


--
-- Name: orders_order_source_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_order_source_index ON public.orders USING btree (order_source);


--
-- Name: orders_payment_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_payment_status_index ON public.orders USING btree (payment_status);


--
-- Name: orders_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_status_index ON public.orders USING btree (status);


--
-- Name: orders_user_id_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX orders_user_id_status_index ON public.orders USING btree (user_id, status);


--
-- Name: payments_transaction_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX payments_transaction_id_index ON public.payments USING btree (transaction_id);


--
-- Name: permissions_module_action_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX permissions_module_action_index ON public.permissions USING btree (module, action);


--
-- Name: permissions_slug_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX permissions_slug_index ON public.permissions USING btree (slug);


--
-- Name: personal_access_tokens_expires_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX personal_access_tokens_expires_at_index ON public.personal_access_tokens USING btree (expires_at);


--
-- Name: personal_access_tokens_tokenable_type_tokenable_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX personal_access_tokens_tokenable_type_tokenable_id_index ON public.personal_access_tokens USING btree (tokenable_type, tokenable_id);


--
-- Name: product_images_product_id_is_primary_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_images_product_id_is_primary_index ON public.product_images USING btree (product_id, is_primary);


--
-- Name: product_offer_sheets_fingerprint_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_offer_sheets_fingerprint_index ON public.product_offer_sheets USING btree (fingerprint);


--
-- Name: product_offer_sheets_product_id_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_offer_sheets_product_id_status_index ON public.product_offer_sheets USING btree (product_id, status);


--
-- Name: product_offer_sheets_sku_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_offer_sheets_sku_index ON public.product_offer_sheets USING btree (sku);


--
-- Name: product_offer_sheets_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_offer_sheets_status_index ON public.product_offer_sheets USING btree (status);


--
-- Name: product_shipping_package_profiles_product_id_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_shipping_package_profiles_product_id_is_active_index ON public.product_shipping_package_profiles USING btree (product_id, is_active);


--
-- Name: product_shipping_package_profiles_product_id_package_quantity_i; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_shipping_package_profiles_product_id_package_quantity_i ON public.product_shipping_package_profiles USING btree (product_id, package_quantity);


--
-- Name: product_variants_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_variants_is_active_index ON public.product_variants USING btree (is_active);


--
-- Name: product_variants_product_id_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX product_variants_product_id_is_active_index ON public.product_variants USING btree (product_id, is_active);


--
-- Name: products_published_product_id_ci_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX products_published_product_id_ci_unique ON public.products USING btree (lower(TRIM(BOTH FROM product_id))) WHERE ((deleted_at IS NULL) AND ((status)::text = 'published'::text) AND (product_id IS NOT NULL) AND (TRIM(BOTH FROM product_id) <> ''::text));


--
-- Name: products_scheduled_deletion_date_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_scheduled_deletion_date_idx ON public.products USING btree (scheduled_deletion_date, id) WHERE ((deleted_at IS NULL) AND (scheduled_deletion_date IS NOT NULL));


--
-- Name: products_trash_expires_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_trash_expires_at_idx ON public.products USING btree (trash_expires_at, id) WHERE (deleted_at IS NOT NULL);


--
-- Name: products_active_sort_order_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_active_sort_order_id_idx ON public.products USING btree (deleted_at, sort_order, id);


--
-- Name: products_audience_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_audience_index ON public.products USING btree (audience);


--
-- Name: products_design_type_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_design_type_index ON public.products USING btree (design_type);


--
-- Name: products_featured_until_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_featured_until_index ON public.products USING btree (featured_until);


--
-- Name: products_hot_until_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_hot_until_index ON public.products USING btree (hot_until);


--
-- Name: products_is_demo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_demo_index ON public.products USING btree (is_demo);


--
-- Name: products_is_featured_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_featured_index ON public.products USING btree (is_featured);


--
-- Name: products_is_hidden_from_storefront_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_hidden_from_storefront_index ON public.products USING btree (is_hidden_from_storefront);


--
-- Name: products_is_hot_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_hot_index ON public.products USING btree (is_hot);


--
-- Name: products_is_new_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_new_index ON public.products USING btree (is_new);


--
-- Name: products_is_pinned_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_pinned_index ON public.products USING btree (is_pinned);


--
-- Name: products_is_preorder_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_preorder_index ON public.products USING btree (is_preorder);


--
-- Name: products_is_sold_out_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_is_sold_out_index ON public.products USING btree (is_sold_out);


--
-- Name: products_new_until_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_new_until_index ON public.products USING btree (new_until);


--
-- Name: products_package_assortment_visible_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_package_assortment_visible_index ON public.products USING btree (package_assortment_visible);


--
-- Name: products_pinned_order_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_pinned_order_index ON public.products USING btree (pinned_order);


--
-- Name: products_sort_order_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_sort_order_index ON public.products USING btree (sort_order);


--
-- Name: products_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_status_index ON public.products USING btree (status);


--
-- Name: products_status_is_featured_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_status_is_featured_index ON public.products USING btree (status, is_featured);


--
-- Name: products_status_is_hot_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_status_is_hot_index ON public.products USING btree (status, is_hot);


--
-- Name: products_storefront_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_storefront_created_at_idx ON public.products USING btree (status, is_hidden_from_storefront, created_at);


--
-- Name: products_supplier_name_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX products_supplier_name_index ON public.products USING btree (supplier_name);


--
-- Name: quotation_items_quotation_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotation_items_quotation_id_index ON public.quotation_items USING btree (quotation_id);


--
-- Name: quotations_is_demo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotations_is_demo_index ON public.quotations USING btree (is_demo);


--
-- Name: quotations_quote_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotations_quote_id_idx ON public.quotations USING btree (quote_id);


--
-- Name: quotations_status_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotations_status_created_at_index ON public.quotations USING btree (status, created_at);


--
-- Name: quotations_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotations_status_index ON public.quotations USING btree (status);


--
-- Name: quotations_status_valid_until_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotations_status_valid_until_idx ON public.quotations USING btree (status, valid_until);


--
-- Name: quotations_user_id_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotations_user_id_created_at_index ON public.quotations USING btree (user_id, created_at);


--
-- Name: quote_item_attachments_quote_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quote_item_attachments_quote_id_index ON public.quote_item_attachments USING btree (quote_id);


--
-- Name: quote_item_attachments_quote_item_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quote_item_attachments_quote_item_id_index ON public.quote_item_attachments USING btree (quote_item_id);


--
-- Name: quote_item_attachments_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quote_item_attachments_user_id_index ON public.quote_item_attachments USING btree (user_id);


--
-- Name: quote_items_quote_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quote_items_quote_id_index ON public.quote_items USING btree (quote_id);


--
-- Name: quotes_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotes_created_at_index ON public.quotes USING btree (created_at);


--
-- Name: quotes_is_demo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotes_is_demo_index ON public.quotes USING btree (is_demo);


--
-- Name: quotes_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotes_status_index ON public.quotes USING btree (status);


--
-- Name: quotes_user_id_created_at_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotes_user_id_created_at_idx ON public.quotes USING btree (user_id, created_at);


--
-- Name: quotes_user_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX quotes_user_id_idx ON public.quotes USING btree (user_id);


--
-- Name: rfq_messages_quote_id_created_at_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX rfq_messages_quote_id_created_at_index ON public.rfq_messages USING btree (quote_id, created_at);


--
-- Name: roles_is_active_is_system_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX roles_is_active_is_system_index ON public.roles USING btree (is_active, is_system);


--
-- Name: sessions_last_activity_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_last_activity_index ON public.sessions USING btree (last_activity);


--
-- Name: sessions_user_id_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_user_id_index ON public.sessions USING btree (user_id);


--
-- Name: suppliers_is_active_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX suppliers_is_active_index ON public.suppliers USING btree (is_active);


--
-- Name: suppliers_name_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX suppliers_name_index ON public.suppliers USING btree (name);


--
-- Name: system_settings_group_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX system_settings_group_index ON public.system_settings USING btree ("group");


--
-- Name: users_active_google_id_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_active_google_id_unique ON public.users USING btree (google_id) WHERE ((deleted_at IS NULL) AND (google_id IS NOT NULL));


--
-- Name: users_active_lower_email_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_active_lower_email_unique ON public.users USING btree (lower((email)::text)) WHERE ((deleted_at IS NULL) AND (email IS NOT NULL));


--
-- Name: users_b2b_approval_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_b2b_approval_status_index ON public.users USING btree (b2b_approval_status);


--
-- Name: users_invitation_status_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_invitation_status_index ON public.users USING btree (invitation_status);


--
-- Name: users_is_demo_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_is_demo_index ON public.users USING btree (is_demo);


--
-- Name: users_is_super_admin_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_is_super_admin_index ON public.users USING btree (is_super_admin);


--
-- Name: users_role_index; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_role_index ON public.users USING btree (role);


--
-- Name: activities activities_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: addresses addresses_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: admin_inventory_adjustments admin_inventory_adjustments_admin_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_inventory_adjustments
    ADD CONSTRAINT admin_inventory_adjustments_admin_user_id_foreign FOREIGN KEY (admin_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: admin_inventory_adjustments admin_inventory_adjustments_inventory_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_inventory_adjustments
    ADD CONSTRAINT admin_inventory_adjustments_inventory_id_foreign FOREIGN KEY (inventory_id) REFERENCES public.inventories(id) ON DELETE SET NULL;


--
-- Name: admin_permissions admin_permissions_assigned_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_assigned_by_foreign FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: admin_permissions admin_permissions_permission_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_permission_id_foreign FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: admin_permissions admin_permissions_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_permissions
    ADD CONSTRAINT admin_permissions_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: admin_roles admin_roles_assigned_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_roles_assigned_by_foreign FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: admin_roles admin_roles_role_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_roles_role_id_foreign FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: admin_roles admin_roles_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.admin_roles
    ADD CONSTRAINT admin_roles_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: cart_items cart_items_cart_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_cart_id_foreign FOREIGN KEY (cart_id) REFERENCES public.carts(id) ON DELETE CASCADE;


--
-- Name: cart_items cart_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: cart_items cart_items_product_variant_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_product_variant_id_foreign FOREIGN KEY (product_variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;


--
-- Name: carts carts_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: categories categories_parent_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_parent_id_foreign FOREIGN KEY (parent_id) REFERENCES public.categories(id) ON DELETE SET NULL;


--
-- Name: category_product category_product_category_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_product
    ADD CONSTRAINT category_product_category_id_foreign FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;


--
-- Name: category_product category_product_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.category_product
    ADD CONSTRAINT category_product_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: cms_form_submissions cms_form_submissions_page_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_form_submissions
    ADD CONSTRAINT cms_form_submissions_page_id_foreign FOREIGN KEY (page_id) REFERENCES public.cms_pages(id) ON DELETE SET NULL;


--
-- Name: cms_pages cms_pages_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_pages
    ADD CONSTRAINT cms_pages_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: cms_pages cms_pages_parent_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_pages
    ADD CONSTRAINT cms_pages_parent_id_foreign FOREIGN KEY (parent_id) REFERENCES public.cms_pages(id) ON DELETE SET NULL;


--
-- Name: cms_pages cms_pages_updated_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cms_pages
    ADD CONSTRAINT cms_pages_updated_by_foreign FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: coupon_admin_bindings coupon_admin_bindings_admin_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings
    ADD CONSTRAINT coupon_admin_bindings_admin_user_id_foreign FOREIGN KEY (admin_user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: coupon_admin_bindings coupon_admin_bindings_coupon_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings
    ADD CONSTRAINT coupon_admin_bindings_coupon_id_foreign FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE CASCADE;


--
-- Name: coupon_admin_bindings coupon_admin_bindings_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_admin_bindings
    ADD CONSTRAINT coupon_admin_bindings_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: coupon_ownership_histories coupon_ownership_histories_changed_by_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_ownership_histories
    ADD CONSTRAINT coupon_ownership_histories_changed_by_user_id_foreign FOREIGN KEY (changed_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: coupon_ownership_histories coupon_ownership_histories_coupon_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_ownership_histories
    ADD CONSTRAINT coupon_ownership_histories_coupon_id_foreign FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE CASCADE;


--
-- Name: coupon_ownership_histories coupon_ownership_histories_new_owner_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_ownership_histories
    ADD CONSTRAINT coupon_ownership_histories_new_owner_user_id_foreign FOREIGN KEY (new_owner_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: coupon_ownership_histories coupon_ownership_histories_previous_owner_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon_ownership_histories
    ADD CONSTRAINT coupon_ownership_histories_previous_owner_user_id_foreign FOREIGN KEY (previous_owner_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: coupons coupons_commission_owner_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupons
    ADD CONSTRAINT coupons_commission_owner_user_id_foreign FOREIGN KEY (commission_owner_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: email_verification_tokens email_verification_tokens_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.email_verification_tokens
    ADD CONSTRAINT email_verification_tokens_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: homepage_banners homepage_banners_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_banners
    ADD CONSTRAINT homepage_banners_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: homepage_banners homepage_banners_updated_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_banners
    ADD CONSTRAINT homepage_banners_updated_by_foreign FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: homepage_featured_brands homepage_featured_brands_brand_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_brands
    ADD CONSTRAINT homepage_featured_brands_brand_id_foreign FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE CASCADE;


--
-- Name: homepage_featured_products homepage_featured_products_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_featured_products
    ADD CONSTRAINT homepage_featured_products_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: homepage_hot_sale_categories homepage_hot_sale_categories_category_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.homepage_hot_sale_categories
    ADD CONSTRAINT homepage_hot_sale_categories_category_id_foreign FOREIGN KEY (category_id) REFERENCES public.categories(id) ON DELETE CASCADE;


--
-- Name: inventories inventories_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventories
    ADD CONSTRAINT inventories_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: inventories inventories_product_variant_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventories
    ADD CONSTRAINT inventories_product_variant_id_foreign FOREIGN KEY (product_variant_id) REFERENCES public.product_variants(id) ON DELETE CASCADE;


--
-- Name: order_email_dispatches order_email_dispatches_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_email_dispatches
    ADD CONSTRAINT order_email_dispatches_order_id_foreign FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_idempotency_keys order_idempotency_keys_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_idempotency_keys
    ADD CONSTRAINT order_idempotency_keys_order_id_foreign FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: order_idempotency_keys order_idempotency_keys_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_idempotency_keys
    ADD CONSTRAINT order_idempotency_keys_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_delivered_by_admin_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_delivered_by_admin_id_foreign FOREIGN KEY (delivered_by_admin_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: order_items order_items_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_foreign FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_items order_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: order_items order_items_product_variant_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_variant_id_foreign FOREIGN KEY (product_variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;


--
-- Name: order_refunds order_refunds_admin_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_admin_user_id_foreign FOREIGN KEY (admin_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: order_refunds order_refunds_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_order_id_foreign FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_refunds order_refunds_payment_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_refunds
    ADD CONSTRAINT order_refunds_payment_id_foreign FOREIGN KEY (payment_id) REFERENCES public.payments(id) ON DELETE SET NULL;


--
-- Name: order_status_events order_status_events_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_events
    ADD CONSTRAINT order_status_events_order_id_foreign FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: order_status_events order_status_events_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_status_events
    ADD CONSTRAINT order_status_events_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: orders orders_coupon_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_coupon_id_foreign FOREIGN KEY (coupon_id) REFERENCES public.coupons(id) ON DELETE SET NULL;


--
-- Name: orders orders_created_by_admin_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_created_by_admin_id_foreign FOREIGN KEY (created_by_admin_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: orders orders_payment_confirmed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_payment_confirmed_by_foreign FOREIGN KEY (payment_confirmed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: orders orders_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: payments payments_confirmed_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_confirmed_by_foreign FOREIGN KEY (confirmed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: payments payments_customer_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_customer_id_foreign FOREIGN KEY (customer_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: payments payments_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_order_id_foreign FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;


--
-- Name: permission_dependencies permission_dependencies_permission_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_dependencies
    ADD CONSTRAINT permission_dependencies_permission_id_foreign FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: permission_dependencies permission_dependencies_requires_permission_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permission_dependencies
    ADD CONSTRAINT permission_dependencies_requires_permission_id_foreign FOREIGN KEY (requires_permission_id) REFERENCES public.permissions(id) ON DELETE CASCADE;


--
-- Name: product_images product_images_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_offer_sheets product_offer_sheets_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_offer_sheets
    ADD CONSTRAINT product_offer_sheets_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_package_allocations product_package_allocations_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_package_allocations
    ADD CONSTRAINT product_package_allocations_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_package_allocations product_package_allocations_product_variant_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_package_allocations
    ADD CONSTRAINT product_package_allocations_product_variant_id_foreign FOREIGN KEY (product_variant_id) REFERENCES public.product_variants(id) ON DELETE CASCADE;


--
-- Name: product_pricing_tiers product_pricing_tiers_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_pricing_tiers
    ADD CONSTRAINT product_pricing_tiers_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_shipping_country_rates product_shipping_country_rates_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_country_rates
    ADD CONSTRAINT product_shipping_country_rates_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_shipping_package_profiles product_shipping_package_profiles_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_shipping_package_profiles
    ADD CONSTRAINT product_shipping_package_profiles_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: product_variants product_variants_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: products products_brand_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_brand_id_foreign FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE SET NULL;


--
-- Name: products products_supplier_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_supplier_id_foreign FOREIGN KEY (supplier_id) REFERENCES public.suppliers(id) ON DELETE SET NULL;


--
-- Name: quotation_items quotation_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_items
    ADD CONSTRAINT quotation_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: quotation_items quotation_items_product_variant_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_items
    ADD CONSTRAINT quotation_items_product_variant_id_foreign FOREIGN KEY (product_variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;


--
-- Name: quotation_items quotation_items_quotation_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotation_items
    ADD CONSTRAINT quotation_items_quotation_id_foreign FOREIGN KEY (quotation_id) REFERENCES public.quotations(id) ON DELETE CASCADE;


--
-- Name: quotations quotations_converted_order_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_converted_order_id_foreign FOREIGN KEY (converted_order_id) REFERENCES public.orders(id) ON DELETE SET NULL;


--
-- Name: quotations quotations_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: quotations quotations_quote_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_quote_id_foreign FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE SET NULL;


--
-- Name: quotations quotations_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotations
    ADD CONSTRAINT quotations_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: quote_item_attachments quote_item_attachments_quote_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_item_attachments
    ADD CONSTRAINT quote_item_attachments_quote_id_foreign FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE;


--
-- Name: quote_item_attachments quote_item_attachments_quote_item_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_item_attachments
    ADD CONSTRAINT quote_item_attachments_quote_item_id_foreign FOREIGN KEY (quote_item_id) REFERENCES public.quote_items(id) ON DELETE CASCADE;


--
-- Name: quote_item_attachments quote_item_attachments_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_item_attachments
    ADD CONSTRAINT quote_item_attachments_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: quote_items quote_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_items
    ADD CONSTRAINT quote_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;


--
-- Name: quote_items quote_items_quote_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quote_items
    ADD CONSTRAINT quote_items_quote_id_foreign FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE;


--
-- Name: quotes quotes_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.quotes
    ADD CONSTRAINT quotes_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: rfq_messages rfq_messages_quote_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfq_messages
    ADD CONSTRAINT rfq_messages_quote_id_foreign FOREIGN KEY (quote_id) REFERENCES public.quotes(id) ON DELETE CASCADE;


--
-- Name: rfq_messages rfq_messages_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rfq_messages
    ADD CONSTRAINT rfq_messages_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: role_permissions role_permissions_permission_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_permission_id_foreign FOREIGN KEY (permission_id) REFERENCES public.permissions(id) ON DELETE RESTRICT;


--
-- Name: role_permissions role_permissions_role_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_role_id_foreign FOREIGN KEY (role_id) REFERENCES public.roles(id) ON DELETE CASCADE;


--
-- Name: roles roles_created_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_created_by_foreign FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: roles roles_updated_by_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_updated_by_foreign FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: wishlist_items wishlist_items_product_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_product_id_foreign FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: wishlist_items wishlist_items_wishlist_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_wishlist_id_foreign FOREIGN KEY (wishlist_id) REFERENCES public.wishlists(id) ON DELETE CASCADE;


--
-- Name: wishlists wishlists_user_id_foreign; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wishlists
    ADD CONSTRAINT wishlists_user_id_foreign FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


