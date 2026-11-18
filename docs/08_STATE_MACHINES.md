# 08 — State Machines & Transition Specifications

- **Document Purpose**: Complete finite state machine specifications, Mermaid state diagrams, transition matrices, validation guards, authorization gates, and side effects across all stateful entities in the AYC platform.
- **Audience**: Backend Engineers, Systems Architects, QA Engineers, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: State machine modeling, distributed transactional consistency, and idempotent API design.

---

## 1. Master Order Lifecycle & Customer Milestone Facade

The platform operates two synchronized order state representations:
1. **Internal Technical State (`orders.status`)**: Granular operational status used by the sales desk and fulfillment warehouse.
2. **Customer Lifecycle Facade (`Order::getCustomerStatusAttribute()`)**: High-level milestone presented to the buyer in their portal (`ORDER_PLACED`, `PAYMENT_PENDING`, `WAITING_FOR_APPROVAL`, `ORDER_CONFIRMED`, `ON_SHIPMENT`, `DELIVERED`, `CANCELLED`, `RETURNED`).

### 1.1 State Diagram
```mermaid
stateDiagram-v2
    [*] --> ORDER_PLACED : Checkout Submitted
    ORDER_PLACED --> PAYMENT_PENDING : Default Awaiting Payment
    PAYMENT_PENDING --> WAITING_FOR_APPROVAL : Bank Receipt Uploaded
    WAITING_FOR_APPROVAL --> PAYMENT_PENDING : Payment Rejected by Admin
    WAITING_FOR_APPROVAL --> ORDER_CONFIRMED : Payment Approved by Admin
    ORDER_CONFIRMED --> ON_SHIPMENT : Consignment Dispatched
    ON_SHIPMENT --> DELIVERED : 100% Items Delivered
    
    ORDER_PLACED --> CANCELLED : Cancelled by Buyer / Admin
    PAYMENT_PENDING --> CANCELLED : Expired / Cancelled
    WAITING_FOR_APPROVAL --> CANCELLED : Cancelled
    ORDER_CONFIRMED --> CANCELLED : Admin Cancelled (Stock Restored)
    ON_SHIPMENT --> CANCELLED : Admin Cancelled (Stock Restored)
    
    DELIVERED --> RETURNED : Admin Return (Physical Receipt Certified & Stock Restored)
    CANCELLED --> ORDER_PLACED : Admin Reopen (Inventory Checked & Re-reserved)
    
    CANCELLED --> [*]
    DELIVERED --> [*]
    RETURNED --> [*]
```

### 1.2 Transition Matrix & Execution Rules

| From State | To State | Trigger Event / Endpoint | Required Permission | Validations & Invariants | Automated Side Effects |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `[*]` | `ORDER_PLACED` | `POST /api/v1/orders` | Customer | Verified email; MOQ met; stock available. | Idempotency token locked; order created. **Inventory NOT decremented**. |
| `ORDER_PLACED` | `PAYMENT_PENDING` | Automated init | System | None. | Buyer displayed wire/T-T bank coordinates and reference. |
| `PAYMENT_PENDING` | `WAITING_FOR_APPROVAL`| `POST .../upload-receipt` | Customer | Valid PDF/PNG/JPG slip file $\le 10$ MB. | `payments` status set to `submitted`; notification sent to admin. |
| `WAITING_FOR_APPROVAL`| `PAYMENT_PENDING` | Admin rejects payment | `orders.approve_payment` | Mandatory rejection reason. | Email notification sent to buyer; order status reset. |
| `WAITING_FOR_APPROVAL`| `ORDER_CONFIRMED` | Admin approves payment | `orders.approve_payment` | Payment must be in `submitted`/`pending` status. | **Inventory atomically decremented**; commercial documents pre-generated; confirmation email dispatched. |
| `ORDER_CONFIRMED` | `ON_SHIPMENT` | `POST .../deliver-stage` | `orders.deliver` | Consignment quantity $\le$ remaining unfulfilled items. | `order_items.delivered_quantity` incremented; tracking number logged. |
| `ON_SHIPMENT` | `DELIVERED` | Final consignment confirmed | `orders.deliver` | `SUM(delivered_quantity) === SUM(quantity)`. | Order marked `delivered`; terminal delivery email dispatched. |
| Any (pre-delivered)| `CANCELLED` | `POST .../cancel` | `orders.cancel` | Mandatory cancellation reason. | **Inventory restored** if previously decremented; audit log recorded. |
| `DELIVERED` | `RETURNED` | `POST /api/v1/admin/orders/{id}/return` | `orders.update_status` or Super Admin | Explicit `confirm_physical_receipt: true` + mandatory audit reason. | Order transitioned to `returned` (never `cancelled`), **inventory restored to warehouse**, return event logged. |
| `CANCELLED` | `ORDER_PLACED` | `POST /api/v1/admin/orders/{id}/reopen` | `orders.update_status` or Super Admin | Order must not be refunded or returned; variant stock must be available. | Order transitioned back to `pending`, **inventory atomically re-reserved**, reopen event logged. |

---

## 2. Order Fulfillment Status State Machine (`orders.fulfillment_status`)

```mermaid
stateDiagram-v2
    [*] --> unfulfilled
    unfulfilled --> partially_fulfilled : Partial Items Shipped
    unfulfilled --> fulfilled : All Items Shipped
    partially_fulfilled --> fulfilled : Remaining Items Shipped
    unfulfilled --> cancelled : Order Cancelled
    partially_fulfilled --> cancelled : Super Admin Cancellation
    fulfilled --> cancelled : Super Admin Return Certification
```

- **`unfulfilled`**: Initial state upon order placement.
- **`partially_fulfilled`**: One or more consignment stages confirmed, but at least one unit remains unshipped.
- **`fulfilled`**: Every ordered piece across all line items has been physically delivered.
- **`cancelled`**: Fulfillment terminated.

---

## 3. Payment Transaction State Machine (`payments.status`)

```mermaid
stateDiagram-v2
    [*] --> pending : Wire Slip Uploaded / POS Started
    pending --> verified : Admin / System Approves
    pending --> rejected : Admin Rejects Slip
    rejected --> pending : Buyer Uploads Replacement Slip
    verified --> [*]
```

- **Idempotency Guard**: Once `verified`, a payment cannot be approved again. Repeated approval calls return `409 Conflict` to guarantee inventory is decremented exactly once.

---

## 4. Inbound RFQ State Machine (`quotes.status`)

```mermaid
stateDiagram-v2
    [*] --> submitted : Buyer Submits RFQ
    submitted --> under_review : Merchandiser Claims RFQ
    under_review --> quoted : Official Quotation Sent
    quoted --> closed : Order Placed or Expired
    submitted --> closed : Rejected / Out of Scope
```

---

## 5. Official Quotation State Machine (`quotations.status`)

```mermaid
stateDiagram-v2
    [*] --> draft : Sales Desk Prepares Quote
    draft --> sent : Emailed to Buyer
    sent --> accepted : Buyer Confirms / Converts to Order
    sent --> declined : Buyer Declines Terms
    sent --> expired : `valid_until` Date Passed
```

---

## 6. User Account State Machine (`users.is_active` & `status`)

```mermaid
stateDiagram-v2
    [*] --> pending_verification : Self-Registered Buyer
    pending_verification --> active : Email Verification Signed URL Clicked
    active --> inactive : Admin Deactivates Account
    inactive --> active : Admin Reactivates Account
    active --> suspended : Security Lockout / Failed Logins
```

---

## 7. Promotional Coupon State Machine (`coupons.is_active`)

```mermaid
stateDiagram-v2
    [*] --> active : Created with Start Date
    active --> expired : `expires_at` Date Exceeded
    active --> depleted : `used_count >= usage_limit`
    active --> disabled : Admin Disables Toggle
    disabled --> active : Admin Enables Toggle
```

---

## 8. Wholesale Product Style State Machine (`products.is_active`)

```mermaid
stateDiagram-v2
    [*] --> draft : Initial Catalog Entry
    draft --> active : Published to Storefront
    active --> active : Reordered / Pinned / Stock Updated
    active --> draft : Hidden by Merchandiser
    active --> archived : Soft Deleted (`deleted_at`)
```

---

## Source files
- `/tmp/ayc-deployed/backend/app/Models/Order.php`
- `/tmp/ayc-deployed/backend/app/Models/Payment.php`
- `/tmp/ayc-deployed/backend/app/Models/Quote.php`
- `/tmp/ayc-deployed/backend/app/Models/Quotation.php`
- `/tmp/ayc-deployed/backend/app/Http/Controllers/Api/V1/Admin/OrderController.php`

## Evidence
- Verified `getCustomerStatusAttribute` implementation mapping internal statuses to the 7 canonical customer milestones.
- Verified delivered order cancellation guard enforcing Super Admin authorization in `Order.php:1185-1190`.
