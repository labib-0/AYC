# AYAAN CLOTHING (AYC) — Admin POS Terminal & RBAC Permissions Reference

**Document Purpose**: Definitive technical specification and operational manual for the Factory Showroom Point-of-Sale (POS) terminal, barcode scanning workflows, walk-in buyer creation, immediate inventory deductions, and granular Role-Based Access Control (RBAC).
**Audience**: Showroom Operators, Cashiers, Merchandisers, Store Managers, System Auditors, and Backend Developers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Showroom Point-of-Sale (POS) Terminal (`/ayc/pos`)

The POS interface ([`src/app/ayc/pos/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/pos/page.tsx)) allows factory showroom sales representatives and warehouse cashiers to process in-person wholesale and sample sales while sharing the exact same PostgreSQL database, product catalog, and inventory engine:

```mermaid
flowchart LR
    Scan["Scan Hardware Barcode / Search SKU"] --> Select["Select Product & Assortment"]
    Select --> Customer["Select or Quick-Create Walk-In Buyer"]
    Customer --> Discount["Apply Coupon / Admin Discount (pos.discount)"]
    Discount --> Payment["Select Payment (Cash / Card / Bank Wire)"]
    Payment --> Finalize["Finalize Transaction (/api/v1/admin/pos/sale)"]
    Finalize --> Stock["Atomic Database Stock Deduction"]
    Finalize --> Receipt["Generate & Print POS Commercial Receipt"]
```

---

## 2. Walk-In Customer Creation & Invariants

Factory showroom walk-in buyers frequently purchase samples or ready-stock surplus lots in person and require immediate settlement without lengthy online registration forms:

### A. Minimal Friction Quick-Create
* In [`AdminPos.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/AdminPos.tsx), the quick-create buyer dialog requires only:
  - **Full Name** (e.g. `"John Smith"`)
  - **Phone Number** (e.g. `"+880 1700-000000"`)
* **Optional Email Address**: Database migration `2026_10_09_170000_make_user_email_nullable.php` made the `email` column nullable on `users` and `orders`. Walk-in showroom buyers are not forced to provide an email address.
* **Default Walk-In Profile**: If the cashier does not enter a customer profile, the POS automatically assigns the transaction to the global system profile (`Walk-in Customer`).

---

## 3. Inventory Deduction & Transaction Mechanics

Unlike storefront online orders (where inventory is decremented only after administrative bank payment confirmation), **POS orders decrement physical warehouse stock immediately and atomically**:

1. **Service Execution**: Handled by [`App\Services\Order\AdminPosSaleService`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Order/AdminPosSaleService.php).
2. **Transaction Boundary**:
   ```php
   DB::transaction(function () use ($payload) {
       // 1. Lock product inventory rows
       $product = Product::where('id', $item['product_id'])->lockForUpdate()->firstOrFail();

       // 2. Validate available stock
       if ($product->stock < $item['quantity']) {
           throw new InsufficientStockException("Insufficient stock for {$product->name}");
       }

       // 3. Atomically decrement stock
       $product->decrement('stock', $item['quantity']);

       // 4. Create confirmed order record
       $order = Order::create([
           'order_source' => 'pos',
           'status' => 'confirmed',
           'payment_status' => 'paid',
           'fulfillment_status' => 'fulfilled',
           // ...
       ]);
   });
   ```
3. **Receipt Generation**: Directly outputs a thermal-printable commercial POS receipt containing organization metadata, itemized price curves, coupon discounts, and cash change calculations.

---

## 4. Role-Based Access Control (RBAC) Permission Matrix

AYC implements table-driven RBAC across database tables `roles`, `permissions`, `admin_roles`, and `role_permissions`:

```mermaid
classDiagram
    class User {
        +bigint id
        +string name
        +string email
        +string role (admin / customer)
        +boolean is_super_admin
    }
    class Role {
        +bigint id
        +string name
        +string slug
    }
    class Permission {
        +bigint id
        +string name
        +string slug
    }
    User "many" <--> "many" Role : admin_roles
    Role "many" <--> "many" Permission : role_permissions
```

### Complete Permission Code Matrix
| Permission Slug | Functional Category | Description & Operational Boundary |
| :--- | :--- | :--- |
| `pos.view` | POS Terminal | Authorizes access to the `/ayc/pos` route and product lookup APIs. |
| `pos.create` | POS Terminal | Authorizes finalizing sales transactions (`POST /api/v1/admin/pos/sale`). |
| `pos.discount` | POS Terminal | Authorizes cashiers to apply custom item-level or order-level discounts. |
| `product.view` | Catalog | Authorizes viewing product listings, inventory levels, and costs. |
| `product.create` | Catalog | Authorizes creating new catalog items and uploading media. |
| `product.edit` | Catalog | Authorizes updating product prices, descriptions, and sort order. |
| `product.delete` | Catalog | Authorizes soft-deleting catalog products. |
| `order.view` | Orders | Authorizes viewing customer order records and tracking details. |
| `order.edit` | Orders | Authorizes updating order shipping status and tracking numbers. |
| `payment.receipt.view` | Finance | Authorizes inspecting uploaded wire transfer receipt proofs. |
| `payment.receipt.verify`| Finance | Authorizes approving payments and transitioning orders to `confirmed`. |
| `rfq.manage` | Sourcing | Authorizes reviewing buyer tech-packs and issuing formal quotes. |
| `admin.manage` | Administration | Authorizes creating administrative staff accounts and assigning roles. |

### Super Administrator Bypass
Users possessing `is_super_admin: true` or assigned the `super_admin` role automatically bypass all granular permission checks.

---

## 5. Related Architecture Documents

* **[`CUSTOMERS_AND_ADMINISTRATION.md`](CUSTOMERS_AND_ADMINISTRATION.md)**: Master administration guide and `/ayc` gateway architecture.
* **[`PAYMENTS_AND_INVENTORY.md`](PAYMENTS_AND_INVENTORY.md)**: Inventory mutation models and payment confirmation rules.
* **[`ORDERS_AND_CHECKOUT.md`](ORDERS_AND_CHECKOUT.md)**: Online checkout pipeline and order states.
