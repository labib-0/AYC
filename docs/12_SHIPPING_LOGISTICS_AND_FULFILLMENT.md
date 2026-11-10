# 12 — Shipping, Logistics & Fulfillment

## 1. Export Shipping & Logistics Architecture

As an international apparel exporter from Bangladesh, AYAAN CLOTHING operates a specialized logistics engine designed to handle both small-batch air cargo sample consignments and multi-container ocean freight shipments.

```mermaid
flowchart TD
    subgraph OrderItems["Commercial Order Line Items"]
        Style1["Style A: 200 pcs (10 Cartons, 0.45 CBM, 45 kg)"]
        Style2["Style B: 400 pcs (20 Cartons, 0.90 CBM, 90 kg)"]
    end

    subgraph PackageEngine["PackageCalculatorService"]
        SumUnits["Total Pieces: 600 pcs"]
        SumCartons["Total Master Cartons: 30 Cartons"]
        SumCBM["Total Volume: 1.35 CBM"]
        SumWeight["Total Gross Weight: 135 kg"]
    end

    subgraph ShippingManager["ShippingManagerService"]
        SelectMethod{"Order Volume & Destination"}
        AramexAir["Aramex Express Air Cargo<br/>(Samples / Small Orders < 2 CBM)"]
        AkijOcean["Akij Shipping Ocean Freight<br/>(LCL / FCL Container Cargo >= 2 CBM)"]
    end

    subgraph Fulfillment["Export Fulfillment & Documentation"]
        PackingList["Generate Commercial Packing List<br/>(Carton Marks, Net/Gross KG, HS Codes)"]
        Tracking["Assign Carrier Tracking Number"]
        Dispatch["Dispatch Consignment & Notify Buyer"]
    end

    OrderItems --> PackageEngine
    PackageEngine --> SumUnits & SumCartons & SumCBM & SumWeight
    SumCBM & SumWeight --> SelectMethod
    SelectMethod -- "< 2 CBM / Express" --> AramexAir
    SelectMethod -- ">= 2 CBM / Ocean" --> AkijOcean
    AramexAir & AkijOcean --> Fulfillment
```

---

## 2. Packaging Geometry & Volume (CBM) Mathematics

All shipping charges and export container allocations are determined by mathematical package modeling in `App\Services\Shipping\PackageCalculatorService`.

### 2.1 Carton Dimensional Modeling
Every style links to a `product_shipping_package_profiles` record defining master carton geometry:
- **Carton Dimensions**: Length ($L$), Width ($W$), Height ($H$) in centimeters.
- **Pieces per Carton**: Total units packed per corrugated master carton.
- **Gross Weight ($W_g$)**: Weight of goods plus packing materials in kilograms.
- **Net Weight ($W_n$)**: Weight of apparel goods excluding carton packaging.

### 2.2 Cubic Meter (CBM) Formula
$$\text{Carton CBM} = \frac{L \times W \times H}{1,000,000}$$
$$\text{Total Order CBM} = \sum_{j=1}^{m} (\text{Cartons}_j \times \text{Carton CBM}_j)$$

### 2.3 Loose Piece Rounding Policy
If an order quantity does not divide evenly into full cartons:
- The system rounds up to the nearest whole master carton or allocates an additional small consolidation carton.
- Buyers cannot request fractional cartons.

---

## 3. Freight Providers & Calculation Services

Fulfillment is routed through two integrated carrier providers via `ShippingManagerService`:

### 3.1 Aramex Express Air Cargo (`AramexShippingService`)
- **Use Case**: Urgent wholesale samples, fast-fashion replenishment, and orders under 2.0 CBM or 200 kg.
- **Pricing Model**: Base airway bill rate plus tiered dimensional weight charge:
  $$\text{Dimensional Weight (kg)} = \frac{L \times W \times H \text{ (cm)}}{5,000}$$
- Billable weight is the greater of actual gross weight or dimensional weight.

### 3.2 Akij Shipping Line Ocean Freight (`AkijSeaShippingService`)
- **Use Case**: Containerized volume cargo (LCL - Less than Container Load, and FCL - Full Container Load).
- **Departure Port**: Port of Chittagong (CTG) or Dhaka Inland Container Depot (ICD).
- **Pricing Model**: Billed per Revenue Ton (RT), where $1\text{ RT} = \max(\text{CBM}, \frac{\text{Metric Tons}}{1})$.

---

## 4. Commercial Packing Lists & Customs Compliance

When an order enters the `processing` state, `CommercialInvoiceService` compiles a formal export **Packing List** required for customs clearance at destination ports:
- **Shipping Marks**: Unique alphanumeric stencil markings applied to each carton (e.g., `AYC / [Buyer Code] / C/NO. 1-30 / DEST: HAMBURG`).
- **HS Code Classification**: Standard international Harmonized System tariff codes:
  - `6109.10`: Men's or boys' T-shirts, singlets, and other vests of cotton (knitted).
  - `6110.20`: Sweaters, pullovers, and sweatshirts of cotton (knitted).
  - `6203.42`: Men's or boys' trousers, bib, and overalls of cotton (woven denim).
- **Carton-by-Carton Tally**: Itemizes the exact style, color, size breakdown, gross weight, and net weight of every individual carton in the consignment.

---

## 5. Fulfillment & Dispatch Operations

Managed via `/ayc/orders`:
1. **Fulfillment Assignment**: Logistics manager assigns carrier name (`Aramex`, `Akij`, `DHL`, `Maersk`) and airway bill / bill of lading tracking number.
2. **Status Transition**: Order advances to `shipped`.
3. **Automated Notification**: Transactional email is dispatched to the buyer containing the tracking URL and attached Commercial Invoice / Packing List PDFs.
