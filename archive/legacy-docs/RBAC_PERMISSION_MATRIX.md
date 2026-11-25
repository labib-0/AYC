# AYAAN CLOTHING (AYC) — Authoritative RBAC Role-Permission Matrix

**Authoritative Repository Document**  
**Topology Standard**: Flat `/docs/` standard strictly enforced.  
**Canonical Permission Catalog**: 159 permissions across 19 modules.  
**Mapped Active Roles**: 14 predefined system/business roles + Super Administrator + Unassigned Baseline.  

---

## Role Definitions & Authority Archetypes

1. **Super Administrator (`super_admin`)**: Master architectural owner. Holds unrestricted bypass for every permission. Undeletable, unalterable by non-super admins.
2. **Unassigned Baseline (`unassigned`)**: Newly created or unassigned administrator account. Denied all privileged actions until roles or direct permissions are granted.
3. **Product Draft Editor (`product_draft_editor`)**: Authors and updates product catalogs, variants, and pricing drafts. Cannot publish to storefront.
4. **Product Publisher (`product_publisher`)**: Full catalog authority including publishing, archiving, and media gallery reordering.
5. **Order Manager (`order_manager`)**: Manages wholesale and POS orders, status state transitions, and fulfillment operations.
6. **Payment Reviewer (`payment_reviewer`)**: Reviews, verifies, and rejects offline bank transfer proofs and payment receipts.
7. **Inventory Manager (`inventory_manager`)**: Performs stock counts, manual inventory adjustments, and multi-warehouse transfers.
8. **Merchandising Manager (`merchandising_manager`)**: Controls homepage promotions, banners, hot categories, and promotional coupons.
9. **RFQ & Quotation Manager (`rfq_quotation_manager`)**: Handles wholesale buyer inquiries, messaging threads, and commercial quotation lifecycle.
10. **Analytics Viewer (`analytics_viewer`)**: Complete executive analytical visibility including sales, gross margins, and COGS.
11. **Shipping Operator (`shipping_operator`)**: Generates courier consignments, Aramex shipments, and prints shipping labels.
12. **Inventory Viewer (`inventory_viewer`)**: Read-only warehouse stock visibility. Cannot adjust or transfer physical inventory.
13. **Order Viewer (`order_viewer`)**: Read-only order and customer visibility. Cannot change order statuses or confirm payments.
14. **Sales Revenue Viewer (`sales_viewer`)**: Revenue metrics viewer without access to sensitive COGS or gross margin details.
15. **Coupon Sales Manager (`coupon_sales`)**: General sales manager viewing coupon performance metrics and associated customer orders.
16. **Sales Manager (Coupon) (`sales_manager_coupon`)**: Dedicated system role strictly scoped to viewing sales, orders, and commissions for bound coupons.

---

## Architectural Matrix Conventions
- **`ALLOW`**: The role grants this atomic permission directly or via transitive dependency expansion.
- **`SCOPED`**: The role grants this permission with row-level data scoping (e.g. coupon manager row binding).
- **`-` (DENY)**: The role strictly denies this atomic permission by default (Zero Trust Least Privilege).

---

### Catalog Module (41 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `product.view` | View product list and details in admin | **ALLOW** | - | ALLOW | ALLOW | - | - | ALLOW | ALLOW | - | - | - | ALLOW | - | - | - | - |
| `product.create` | Create new product records | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.save_draft` | Save product in draft state | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.edit` | Edit existing product details | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.publish` | Publish a product to the storefront | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.archive` | Archive (hide) a published product | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.delete` | Permanently delete a product | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.restore` | Restore a soft-deleted product | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.view` | View product image gallery | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.upload` | Upload new product images | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.replace` | Replace existing product image | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.delete` | Remove a product image | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.image.reorder` | Reorder product image gallery | **ALLOW** | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.variant.view` | View product size/color variants | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.variant.manage` | Add, edit, delete product variants | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.pricing.view` | View wholesale/tier/buying prices | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.pricing.manage` | Edit wholesale, tier and buying prices | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.package.view` | View package/assortment configuration | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.package.manage` | Edit package assortment allocations | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.shipping_profile.view` | View product shipping package profiles | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `product.shipping_profile.manage` | Edit product shipping package profiles | **ALLOW** | - | ALLOW | ALLOW | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.view` | View category list and details | **ALLOW** | - | ALLOW | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `category.create` | Create new categories | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.edit` | Edit category name, image, metadata | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.delete` | Delete categories | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.activate` | Activate a category on storefront | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.deactivate` | Deactivate a category from storefront | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.feature` | Mark a category as featured/hot sale | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `category.reorder` | Change display order of categories | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.view` | View brand list and details | **ALLOW** | - | ALLOW | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `brand.create` | Create new brands | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.edit` | Edit brand name, logo, metadata | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.delete` | Delete brands | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.activate` | Activate brand on storefront | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.deactivate` | Deactivate brand from storefront | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.feature` | Mark a brand as featured on homepage | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `brand.reorder` | Change display order of brands | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `supplier.view` | View supplier directory, contact details, and procurement profiles | **ALLOW** | - | - | ALLOW | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `supplier.create` | Register new manufacturing suppliers and factory sources | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `supplier.edit` | Edit supplier profiles, contact details, and notes | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `supplier.delete` | Deactivate or delete suppliers | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Merchandising Module (7 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `homepage.view` | View homepage configuration | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `homepage.banner.view` | View homepage promotional banner | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `homepage.banner.edit` | Edit homepage banner content and styling | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `homepage.banner.publish` | Publish/activate homepage banner changes | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `homepage.brand.manage` | Set and reorder featured brands on homepage | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `homepage.category.manage` | Set and reorder hot sale categories | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `homepage.product.manage` | Set and reorder featured products on homepage | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |

### Storefront Module (6 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `page.view` | View list and details of CMS storefront pages | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `page.create` | Create new storefront CMS pages and drafts | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `page.edit` | Edit page sections, styling, and metadata | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `page.publish` | Publish, unpublish, or schedule CMS pages | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `page.delete` | Archive or soft-delete CMS pages | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `page.footer.manage` | Control page visibility and order in the footer | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |

### Orders Module (10 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `order.view` | View order list and order details | **ALLOW** | - | - | - | ALLOW | ALLOW | - | - | - | - | ALLOW | - | ALLOW | - | ALLOW | - |
| `order.view_customer` | View customer PII on orders | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | ALLOW | - | ALLOW | - |
| `order.view_items` | View individual line items of orders | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | ALLOW | - | ALLOW | - |
| `order.update_status` | Change general order status | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `order.confirm` | Confirm a pending order | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `order.cancel` | Cancel an order | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `order.update_fulfillment` | Update fulfillment/shipping status | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `order.mark_processing` | Set order to processing state | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `order.mark_shipped` | Mark order as shipped | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `order.mark_delivered` | Mark order as delivered | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |

### POS Module (3 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `pos.view` | Access Point of Sale interface and view POS data | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `pos.create` | Create and confirm Point of Sale orders | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `pos.discount` | Apply manual discounts and price overrides on POS sales | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |

### Payment Module (6 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `payment.view` | View payment records | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.view` | View uploaded payment proof/receipt | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.download` | Download payment receipt file | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.verify` | Mark payment receipt as verified | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `payment.receipt.reject` | Reject a payment receipt | **ALLOW** | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - |
| `payment.mark_confirmed` | Manually confirm a payment | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Inventory Module (5 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `inventory.view` | View inventory levels and summary | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | ALLOW | - | - | - | - |
| `inventory.view_warehouse` | View warehouse-level inventory details | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | ALLOW | - | - | - | - |
| `inventory.adjust` | Add or remove stock with audit trail | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `inventory.audit` | View inventory adjustment history | **ALLOW** | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - |
| `inventory.transfer` | Transfer stock between warehouses | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Shipping Module (7 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `order.shipping.view` | View shipping details for orders | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `order.shipping.update` | Update shipping quote on orders | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `shipment.view` | View shipment records | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `shipment.create` | Create a new shipment | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `shipment.label.view` | View/download shipping labels | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `tracking.view` | View shipment tracking status | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `tracking.refresh` | Trigger a live tracking refresh | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |

### Integrations Module (5 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `aramex.settings.view` | View Aramex API credentials and config | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `aramex.settings.edit` | Edit Aramex API credentials and config | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `aramex.connection.test` | Send test ping to Aramex API | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `aramex.shipment.create` | Create shipment via Aramex API | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |
| `aramex.tracking.view` | Retrieve tracking from Aramex API | **ALLOW** | - | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - |

### RFQ Module (7 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `rfq.view` | View RFQ list and details | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `rfq.assign` | Assign RFQ to admin staff | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `rfq.update_status` | Change RFQ workflow state | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `rfq.message.view` | Read internal RFQ messages | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `rfq.message.send` | Send message in RFQ thread | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `rfq.accept` | Accept an RFQ and proceed to quotation | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `rfq.reject` | Reject an RFQ | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |

### Quotations Module (9 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `quotation.view` | View commercial quotation list and details | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.create` | Create formal commercial quotation | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.edit` | Edit quotation line items and pricing | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.revise` | Issue revised version of a quotation | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.send` | Send quotation to customer | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.accept` | Mark quotation as accepted | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.reject` | Mark quotation as rejected | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.update_status` | Change quotation workflow status | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `quotation.convert_to_order` | Convert accepted quotation to order | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Documents Module (9 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `document.view` | View generated commercial documents | **ALLOW** | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `document.generate` | Generate commercial documents | **ALLOW** | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `document.download` | Download generated documents | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `document.invoice.generate` | Generate and download sales invoice document | **ALLOW** | - | - | - | ALLOW | - | - | - | - | - | - | - | - | - | - | - |
| `document.proforma.generate` | Generate proforma invoice document | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.commercial_invoice.generate` | Generate commercial invoice document | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.delivery_challan.generate` | Generate delivery challan document | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `document.offer_sheet.generate` | Generate offer sheet document | **ALLOW** | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - |
| `documents.manage` | Configure Exporter info, Beneficiary Banking, and Tax settings for commercial documents | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Customers Module (5 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `customer.view` | View customer account list and profiles | **ALLOW** | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - | ALLOW | - | - | - |
| `customer.view_orders` | View a customer | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `customer.view_spending` | View customer spending analytics | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `customer.edit` | Edit customer profile details | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `customer.delete` | Delete customer accounts | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Marketing Module (9 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `coupon.view` | View coupon list and details | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | ALLOW | - |
| `coupon.sales.view` | View exclusive coupon sales, orders, and commissions for assigned coupons | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | **SCOPED** | **SCOPED** |
| `coupon.create` | Create new discount coupons | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `coupon.edit` | Edit existing coupon configuration | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `coupon.delete` | Delete coupons | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `coupon.activate` | Activate a coupon code | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `coupon.deactivate` | Deactivate a coupon code | **ALLOW** | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - | - | - |
| `marketing.view` | View marketing overview and SEO configurations | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `marketing.manage` | Manage global SEO settings and marketing controls | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Analytics Module (5 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `analytics.dashboard.view` | View dashboard summary metrics | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | ALLOW | - | - |
| `analytics.sales.view` | View sales revenue data | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | ALLOW | ALLOW | - |
| `analytics.orders.view` | View order volume analytics | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | ALLOW | ALLOW | - |
| `analytics.profit.view` | View profit and margin analytics | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |
| `analytics.cogs.view` | View cost-of-goods analytics | **ALLOW** | - | - | - | - | - | - | - | - | ALLOW | - | - | - | - | - | - |

### Audit Module (2 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `audit.view` | View system activity audit trail | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `audit.view_sensitive` | View sensitive audit entries (IP, PII) | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### Settings Module (5 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `settings.view` | View application settings | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `settings.edit` | Edit application settings | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `integration.view` | View configured external integrations | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `integration.manage` | Edit external integration configuration | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `integration.test` | Test external integration connectivity | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### AdminManagement Module (10 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `admin.view` | View list of admin accounts | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.create` | Create new admin accounts | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.edit` | Edit admin account details | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.activate` | Activate suspended admin account | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.deactivate` | Deactivate admin account | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.delete` | Permanently delete admin account | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.reset_password` | Reset administrator password | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.assign_role` | Assign RBAC roles to administrators | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.remove_role` | Remove RBAC roles from administrators | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `admin.impersonate` | Super Admin session impersonation of administrator | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |

### RBAC Module (8 permissions)

| Permission Slug | Description | Super | Unassign | PDE | PP | OM | PR | IM | MM | RQM | AV | SO | IV | OV | SV | CS | SMC |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `role.view` | View RBAC role list and assignments | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.create` | Create new RBAC roles | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.edit` | Edit RBAC role name and description | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.delete` | Delete non-system RBAC roles | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.assign` | Assign roles to administrators | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `role.unassign` | Remove roles from administrators | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `permission.view` | View permission catalog | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| `permission.manage` | Assign/remove permissions from roles. Super Admin only by default. | **ALLOW** | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
