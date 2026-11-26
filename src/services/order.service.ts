import { mockStore } from "@/lib/mock-data/mock-store";
import { generateMockDocument } from "@/lib/mock-data/mock-documents";
import { getWhatsAppUrl } from "@/config/business-profile";
import { apiClient, ApiError } from "./api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { securityService } from "./security.service";
import { OrderDocumentItem, OrderDocumentGroup } from "@/types/b2b";

export interface OrderItemRecord {
  id?: string;
  order_id?: string;
  user_id?: string | number;
  product_id?: string;
  product_variant_id?: string;
  product_name: string;
  product_slug?: string;
  product_image_url?: string;
  product_images?: string[];
  sku?: string;
  variant_title?: string;
  variant_summary?: string;
  size?: string;
  color?: string;
  package_breakdown?: any;
  unit_price: number;
  unit_price_cents: number;
  quantity: number;
  unit_weight_kg?: number | null;
  line_weight_kg?: number | null;
  shipping_method?: string | null;
  shipping_country_code?: string | null;
  shipping_rate_per_piece_usd?: number | null;
  shipping_line_total_usd?: number | null;
  line_total: number;
  line_total_cents: number;
  fulfillment_status?: "unfulfilled" | "shipped" | "delivered" | string;
  delivery_status?: "pending" | "shipped" | "delivered" | string;
  delivered_at?: string | null;
  delivered_by_admin_id?: string | null;
  delivered_by_admin_name?: string | null;
  current_stock?: number | null;
  stock_available?: boolean | null;
  stock_shortfall?: number | null;
  commission_type?: string | null;
  commission_rate?: string | null;
  commission_per_unit?: number | null;
  commission_amount?: number | null;
  commission_allocation_type?: "calculated" | "allocated_flat" | string | null;
}

export interface OrderStatusEvent {
  id: string;
  order_id: string;
  user_id?: string | number | null;
  event_type: 
    | "order_placed"
    | "payment_succeeded"
    | "payment_failed"
    | "payment_proof_uploaded"
    | "fulfillment_processing"
    | "fulfillment_shipped"
    | "fulfillment_delivered"
    | "delivered_order_returned"
    | "order_reopened"
    | "order_refund_recorded"
    | "order_cancelled"
    | "order_refunded"
    | string;
  message?: string;
  created_at: string;
}

export interface PaymentRecord {
  id: string | number;
  order_id: string | number;
  customer_id?: string | number | null;
  transaction_id?: string | null;
  provider?: string | null;
  payment_method?: string | null;
  amount: number;
  currency?: string;
  status: string;
  payer_name?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  payment_date?: string | null;
  notes?: string | null;
  receipt_url?: string | null;
  receipt_original_name?: string | null;
  receipt_mime_type?: string | null;
  submitted_at?: string | null;
  confirmed_at?: string | null;
  created_at?: string | null;
  admin_notes?: string | null;
}

export interface OrderRefundRecord {
  id: number | string;
  order_id: number | string;
  payment_id?: number | string | null;
  admin_user_id?: number | string | null;
  admin_user_name?: string | null;
  amount: number;
  currency: string;
  refund_method: string;
  transaction_id?: string | null;
  refund_date?: string | null;
  reason: string;
  status: "completed" | "manual_recorded" | "pending" | "failed" | string;
  proof_path?: string | null;
  proof_filename?: string | null;
  proof_mime_type?: string | null;
  proof_size?: number | null;
  proof_url?: string | null;
  customer_notes?: string | null;
  admin_notes?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface OrderRecord {
  id: string;
  order_number: string;
  user_id?: string | number | null;
  order_source?: "storefront" | "pos" | string;
  created_by_admin_id?: string | number | null;
  created_by_admin?: {
    id?: string | number;
    name?: string;
    email?: string;
  } | null;
  status: "pending" | "processing" | "confirmed" | "fulfilled" | "cancelled" | "shipped" | "delivered" | "returned" | string;
  customer_status?: "ORDER_PLACED" | "PAYMENT_PENDING" | "WAITING_FOR_APPROVAL" | "ORDER_CONFIRMED" | "ON_SHIPMENT" | "DELIVERED" | "CANCELLED" | "RETURNED" | string;
  delivery_summary?: {
    total_items: number;
    delivered_items: number;
    remaining_items: number;
    total_lines?: number;
    delivered_lines?: number;
    shipped_lines?: number;
    unshipped_lines?: number;
    remaining_lines?: number;
    total_units?: number;
    delivered_units?: number;
    remaining_units?: number;
    is_partially_delivered: boolean;
    all_delivered: boolean;
    has_unshipped_items?: boolean;
    can_mark_all_delivered?: boolean;
  };
  payment_status: "pending" | "paid" | "failed" | "refunded" | string;
  fulfillment_status: "unfulfilled" | "processing" | "shipped" | "delivered" | "returned" | string;
  currency: string;
  email: string;
  shipping_name: string;
  shipping_phone?: string;
  shipping_company?: string;
  shipping_address1: string;
  shipping_address2?: string;
  shipping_city: string;
  shipping_region?: string;
  shipping_postal_code: string;
  shipping_country_code: string;
  shipping_method?: string;
  carrier?: string;
  tracking_number?: string;
  shipment_id?: string;
  shipment_reference?: string;
  shipment_label_url?: string;
  carrier_status?: string;
  last_carrier_update?: string;
  last_shipment_error?: string;
  shipping_quote_id?: string;
  idempotency_key?: string;
  shipping_snapshot?: import("@/types/b2b").OrderShippingSnapshot;
  direct_tracking_url?: string;
  can_create_aramex_shipment?: boolean;
  payment_method: string;
  notes?: string;
  transport_method?: string;
  shipping_service_type?: string;
  shipping_delivery_mode?: string | null;
  shipping_pricing_model?: string | null;
  is_per_piece_shipping?: boolean;
  shipping_rate_per_kg_usd?: number | null;
  shipping_weight_kg?: number | null;
  shipping_included_in_payable?: boolean;
  destination_port?: string;
  special_instructions?: string;
  third_party_notify?: {
    name?: string;
    address?: string;
  };
  subtotal: number;
  subtotal_cents: number;
  shipping_cost: number;
  shipping_cents: number;
  tax_amount: number;
  tax_cents: number;
  tax_rate?: number;
  document_snapshot?: any;
  other_charges?: number;
  other_charges_cents?: number;
  discount_amount: number;
  discount_cents: number;
  manual_discount_amount?: number;
  manual_discount_type?: "percentage" | "fixed" | string;
  manual_discount_value?: number;
  manual_discount_reason?: string;
  paid_amount?: number;
  balance_due?: number;
  coupon_code?: string;
  promo_code?: string;
  total_amount: number;
  total_cents: number;
  payment_proof_url?: string;
  placed_at: string;
  created_at: string;
  updated_at: string;
  items?: OrderItemRecord[];
  status_events?: OrderStatusEvent[];
  user?: {
    id?: number | string;
    name?: string;
    email?: string;
    company_name?: string;
  };
  payment_details?: {
    proof_status?: string;
    rejection_reason?: string;
    payment_status?: string;
    payment_method?: string;
    transaction_id?: string;
    payer_name?: string;
    bank_name?: string;
    account_number?: string;
    payment_amount?: number;
    shipping_fee?: number;
    shipping_cost?: number;
    customer_collectible_total?: number;
    commercial_invoice_total?: number;
    paid_amount?: number;
    balance_due?: number;
    currency?: string;
    payment_date?: string;
    notes?: string;
    payment_details?: string;
    receipt_url?: string;
    receipt_original_name?: string;
    confirmed_at?: string;
    confirmed_by_id?: number | string;
    confirmed_by_name?: string;
    inventory_decremented?: boolean;
    inventory_decremented_at?: string;
    inventory_restored?: boolean;
    inventory_restored_at?: string;
    inventory_restored_by?: number | string;
    delivered_return_confirmed?: boolean;
    delivered_return_restored_at?: string;
    inventory_disposition?: string;
    tendered_amount?: number;
    change_return?: number;
    handed_over_at?: string;
    handed_over_by?: number | string;
    handed_over_by_name?: string;
    handed_over_note?: string;
  } | null;
  payment_confirmed_at?: string;
  payments?: PaymentRecord[];
  refunds?: OrderRefundRecord[];
  total_refunded?: number;
  remaining_refundable?: number;
}

export interface CreateOrderInput {
  idempotencyKey?: string;
  formToken?: string;
  website_url_hp?: string;
  userId?: string | number;
  email: string;
  shippingName: string;
  shippingCompany?: string;
  shippingPhone?: string;
  shippingAddress: string;
  shippingAddress2?: string;
  shippingCity: string;
  shippingRegion?: string;
  shippingPostalCode: string;
  shippingCountryCode: string;
  shippingMethod?: string;
  carrier?: string;
  shippingCost: number;
  shippingQuoteId?: string;
  shippingSnapshot?: any;
  otherCharges?: number;
  couponCode?: string;
  promoCode?: string;
  discountAmount?: number;
  paymentMethod?: string;
  notes?: string;
  transportMethod?: string;
  shippingServiceType?: string;
  shippingDeliveryMode?: string;
  destinationPort?: string;
  specialInstructions?: string;
  thirdPartyNotify?: {
    name?: string;
    address?: string;
  };
  items: Array<{
    productId?: string;
    variantId?: string;
    productName?: string;
    name?: string;
    sku?: string;
    productSlug?: string;
    productImage?: string;
    image?: string;
    size?: string;
    color?: string;
    variantTitle?: string;
    quantity: number;
    unitPrice?: number;
    packageBreakdown?: any;
  }>;
}

export class OrderService {
  /**
   * Fetch all orders for a user
   */
  async getUserOrders(userId?: string | number): Promise<OrderRecord[]> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/orders");
      const list = Array.isArray(res) ? res : res?.data;
      if (Array.isArray(list)) {
        return list.map((o: any) => this.normalizeOrderRecord(o));
      }
      return [];
    }

    if (userId) {
      return mockStore.getUserOrders(userId);
    }
    return mockStore.getOrders();
  }

  /**
   * Fetch a single order by ID
   */
  async getOrderById(orderId: string): Promise<OrderRecord | null> {
    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>(`/orders/${orderId}`);
        const data = res?.data || res;
        if (data && (data.id || data.order_number)) {
          return this.normalizeOrderRecord(data);
        }
        return null;
      } catch (err: any) {
        if (err?.status === 404 || err?.statusCode === 404) return null;
        throw err;
      }
    }

    return mockStore.getOrderById(orderId);
  }

  /**
   * Create an order
   */
  async createOrder(input: CreateOrderInput): Promise<OrderRecord> {
    // Anti-bot Honeypot validation (both mock and real modes safeguard against automated abuse)
    const honeypotVal = input.website_url_hp ?? (input as any)?.website_hp;
    if (honeypotVal && typeof honeypotVal === "string" && honeypotVal.trim().length > 0) {
      throw new ApiError(422, "Automated form submission detected.");
    }

    if (!isFrontendOnly()) {
      const headers: Record<string, string> = {};
      if (input.idempotencyKey) {
        headers["X-Idempotency-Key"] = input.idempotencyKey;
      }
      let tokenToUse = input.formToken;
      if (!tokenToUse) {
        tokenToUse = (await securityService.getFormToken("order-checkout")) || undefined;
      }
      if (tokenToUse) {
        headers["X-Form-Token"] = tokenToUse;
      }
      const payload = {
        ...input,
        shipping_delivery_mode: input.shippingDeliveryMode ?? input.shippingServiceType,
        website_url_hp: input.website_url_hp ?? "",
      };

      const res = await apiClient.post<any>("/orders", payload, { headers });
      const data = res?.data || res;
      if (data && (data.id || data.order_number)) {
        return this.normalizeOrderRecord(data);
      }
      throw new Error("Invalid response received from order creation endpoint.");
    }

    // Cart validation
    if (!input.items || input.items.length === 0) {
      throw new ApiError(422, "Your cart is empty. Please add items before placing an order.");
    }

    // Required destination validation
    if (!input.shippingName?.trim() || !input.shippingAddress?.trim() || !input.shippingCity?.trim() || !input.email?.trim()) {
      throw new ApiError(422, "Please complete all required shipping destination fields.");
    }

    // Email format validation
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
      throw new ApiError(422, "Please provide a valid consignee email address.");
    }

    // Idempotency check: reuse existing order if same idempotency key is submitted
    if (input.idempotencyKey) {
      const existingOrders = mockStore.getOrders();
      const matched = existingOrders.find((o) => (o as any).idempotency_key === input.idempotencyKey);
      if (matched) {
        return matched;
      }
    }

    const totalUnits = input.items.reduce((sum, i) => sum + (i.quantity || 1), 0);
    const subtotal = input.items.reduce((sum, i) => sum + (i.unitPrice || 15) * (i.quantity || 1), 0);
    const requestedDiscount = input.discountAmount || 0;
    const discount = Math.min(subtotal, Math.max(0, Math.round(requestedDiscount * 100) / 100));
    const shipping = input.shippingCost || 0;
    const otherCharges = input.otherCharges || 0;
    const grandTotal = Math.max(0, subtotal - discount) + shipping + otherCharges;
    const appliedCode = (input.couponCode || input.promoCode || "").trim().toUpperCase() || undefined;

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const randNum = Math.floor(100000 + Math.random() * 900000);
    const orderNumber = `AYN-${dateStr}-${randNum}`;
    const orderId = `ord_${Date.now()}`;

    const newOrder: OrderRecord = {
      id: orderId,
      order_number: orderNumber,
      idempotency_key: input.idempotencyKey,
      user_id: input.userId || null,
      status: "processing",
      payment_status: "pending",
      fulfillment_status: "processing",
      currency: "USD",
      email: input.email,
      shipping_name: input.shippingName,
      shipping_company: input.shippingCompany,
      shipping_phone: input.shippingPhone,
      shipping_address1: input.shippingAddress,
      shipping_address2: input.shippingAddress2,
      shipping_city: input.shippingCity,
      shipping_region: input.shippingRegion || "Default Region",
      shipping_postal_code: input.shippingPostalCode,
      shipping_country_code: input.shippingCountryCode || "",
      shipping_method: input.shippingMethod || "Aramex Priority Air Express",
      carrier: input.carrier || "Aramex Express Air",
      tracking_number: `AWB-${Math.floor(1000000000 + Math.random() * 9000000000)}`,
      shipment_id: `SHP-${Math.floor(10000 + Math.random() * 90000)}`,
      direct_tracking_url: getWhatsAppUrl(`Track Order ${orderNumber}`),
      carrier_status: "Processing at Export Facility",
      payment_method: input.paymentMethod || "proforma_invoice",
      notes: input.notes || input.specialInstructions,
      transport_method: input.transportMethod || (input.shippingSnapshot?.mode === "sea" ? "sea" : "air"),
      shipping_service_type: input.shippingServiceType || "door_to_door",
      destination_port: input.destinationPort,
      special_instructions: input.specialInstructions || input.notes,
      third_party_notify: input.thirdPartyNotify,
      shipping_snapshot: input.shippingSnapshot
        ? {
            ...input.shippingSnapshot,
            destination: {
              ...input.shippingSnapshot.destination,
              name: input.shippingName,
              company_name: input.shippingCompany,
              phone: input.shippingPhone,
              email: input.email,
              address1: input.shippingAddress,
              address2: input.shippingAddress2,
              city: input.shippingCity,
              region: input.shippingRegion,
              postal_code: input.shippingPostalCode,
              country_code: input.shippingCountryCode,
            },
            service_type: input.shippingServiceType || input.shippingSnapshot.service_type || "door_to_door",
            destination_port: input.destinationPort || input.shippingSnapshot.destination_port,
            special_instructions: input.specialInstructions || input.notes || input.shippingSnapshot.special_instructions,
            third_party_notify: input.thirdPartyNotify || input.shippingSnapshot.third_party_notify,
          }
        : undefined,
      subtotal,
      subtotal_cents: Math.round(subtotal * 100),
      shipping_cost: shipping,
      shipping_cents: Math.round(shipping * 100),
      tax_amount: 0,
      tax_cents: 0,
      other_charges: otherCharges,
      other_charges_cents: Math.round(otherCharges * 100),
      discount_amount: discount,
      discount_cents: Math.round(discount * 100),
      coupon_code: appliedCode,
      promo_code: appliedCode,
      total_amount: grandTotal,
      total_cents: Math.round(grandTotal * 100),
      placed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      items: input.items.map((item, idx) => ({
        id: `item_${orderId}_${idx + 1}`,
        order_id: orderId,
        product_id: item.productId,
        product_variant_id: item.variantId,
        product_name: item.productName || item.name || "Export Garment Item",
        product_slug: item.productSlug || (item.productName || item.name || "garment").toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        product_image_url: item.productImage || item.image || "/placeholder.jpg",
        sku: item.sku || `AYN-EXP-${idx + 101}`,
        size: item.size || item.variantTitle || "Standard Assorted",
        color: item.color || "Assorted",
        quantity: item.quantity,
        unit_price: item.unitPrice || 15,
        unit_price_cents: Math.round((item.unitPrice || 15) * 100),
        line_total: (item.unitPrice || 15) * item.quantity,
        line_total_cents: Math.round((item.unitPrice || 15) * item.quantity * 100),
        package_breakdown: item.packageBreakdown,
      })),
      status_events: [
        {
          id: `ev_${Date.now()}_1`,
          order_id: orderId,
          event_type: "order_placed",
          message: `Commercial order confirmed (${totalUnits} pcs). Proforma Invoice issued.`,
          created_at: new Date().toISOString(),
        },
      ],
    };

    mockStore.saveOrder(newOrder);

    if (appliedCode) {
      mockStore.incrementCouponUsage(appliedCode);
    }

    return newOrder;
  }

  /**
   * Fetch official commercial document for an order
   */
  async getOrderCommercialDocument(orderId: string, docType: string): Promise<any> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>(`/orders/${orderId}/documents/${docType}`);
      return res?.data || res;
    }

    const order = mockStore.getOrderById(orderId);
    if (!order) {
      throw new Error("Order not found");
    }

    const activeUser = mockStore.getActiveUser();
    const isAdmin = activeUser?.role === "admin";
    return generateMockDocument(order, docType, isAdmin);
  }

  /**
   * Download official canonical commercial document PDF for an order.
   * Downloads the exact same compressed artifact generated on backend and attached to emails.
   */
  async downloadOrderCommercialDocumentPdf(orderId: string | number, docType: string): Promise<{ blob: Blob; filename: string }> {
    return apiClient.downloadBlob(`/orders/${orderId}/documents/${docType}/pdf`);
  }

  /**
   * Fetch customer document groups (Order-wise Document Center)
   */
  async getCustomerDocumentGroups(params?: {
    search?: string;
    filter?: string;
    page?: number;
    per_page?: number;
    userId?: string | number;
  }): Promise<{ data: OrderDocumentGroup[]; meta?: any }> {
    if (!isFrontendOnly()) {
      try {
        const queryParams = new URLSearchParams();
        if (params?.search) queryParams.set("search", params.search);
        if (params?.filter) queryParams.set("filter", params.filter);
        if (params?.page) queryParams.set("page", String(params.page));
        if (params?.per_page) queryParams.set("per_page", String(params.per_page));

        const queryString = queryParams.toString();
        const url = `/orders/documents${queryString ? `?${queryString}` : ""}`;
        const res = await apiClient.get<any>(url);

        if (res && res.data && Array.isArray(res.data)) {
          return { data: res.data, meta: res.meta };
        }
      } catch (err) {
        console.warn("Failed to fetch order documents from API, falling back to local assembly:", err);
      }
    }

    // Offline / Mock Store Assembly
    const orders = await this.getUserOrders(params?.userId);
    let groups: OrderDocumentGroup[] = [];

    for (const order of orders) {
      let year = "2026";
      let orderNumClean = "";
      const dateMatch = String(order.order_number).match(/(\d{4})(\d{4})/);
      if (dateMatch) {
        year = dateMatch[1];
        orderNumClean = dateMatch[2];
      } else {
        orderNumClean = String(order.order_number).replace(/\D/g, "").slice(-4) || String(order.id);
        year = order.placed_at ? order.placed_at.slice(0, 4) : "2026";
      }
      const isPaid = order.payment_status === "paid" || order.payment_status === "completed" || order.status === "processing" || order.status === "confirmed";

      const allDocs: OrderDocumentItem[] = [];

      // 1. Offer Sheet (Always available)
      allDocs.push({
        id: `doc_OFFER_SHEET_${order.id}`,
        doc_type: "OFFER_SHEET",
        type_name: "Offer Sheet",
        badge_code: "OFFER",
        reference: `ORD-${year}-${orderNumClean}`,
        date: order.placed_at ? order.placed_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
        amount: order.subtotal || order.total_amount,
        currency: order.currency || "USD",
        source_id: order.id,
        is_gated: false,
      });

      // 2. Proforma Invoice (PI) (Always available)
      allDocs.push({
        id: `doc_PI_${order.id}`,
        doc_type: "PROFORMA_INVOICE",
        type_name: "Proforma Invoice (PI)",
        badge_code: "PI",
        reference: `PI-${year}-${orderNumClean}`,
        date: order.placed_at ? order.placed_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
        amount: order.total_amount,
        currency: order.currency || "USD",
        source_id: order.id,
        is_gated: false,
      });

      // 3. Commercial Invoice (CI) - paid only
      if (isPaid) {
        allDocs.push({
          id: `doc_CI_${order.id}`,
          doc_type: "COMMERCIAL_INVOICE",
          type_name: "Commercial Invoice (CI)",
          badge_code: "CI",
          reference: `CI-${year}-${orderNumClean}`,
          date: order.placed_at ? order.placed_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
          amount: order.total_amount,
          currency: order.currency || "USD",
          source_id: order.id,
          is_gated: false,
        });
      }

      // Filter inside group
      let visibleDocs = allDocs;
      const docFilter = (params?.filter || "ALL").toUpperCase();
      if (docFilter !== "ALL") {
        visibleDocs = allDocs.filter((d) => {
          if (docFilter === "OFFER_SHEET" || docFilter === "OFFERS" || docFilter === "QUOTATIONS") {
            return d.doc_type === "OFFER_SHEET" || (d.doc_type as string) === "ORDER_SHEET";
          }
          if (docFilter === "PROFORMA_INVOICE" || docFilter === "PI") {
            return d.doc_type === "PROFORMA_INVOICE";
          }
          if (docFilter === "COMMERCIAL_INVOICE" || docFilter === "CI") {
            return d.doc_type === "COMMERCIAL_INVOICE";
          }
          if (docFilter === "INVOICES") {
            return ["PROFORMA_INVOICE", "COMMERCIAL_INVOICE"].includes(d.doc_type);
          }
          return d.doc_type === docFilter;
        });
      }

      if (visibleDocs.length > 0) {
        groups.push({
          order: {
            id: order.id,
            order_number: order.order_number,
            customer_name: order.shipping_name || (order as any).customer_name || "Valued Buyer",
            company_name: (order as any).company_name || order.shipping_name || "Valued Buyer",
            order_date: order.placed_at ? order.placed_at.slice(0, 10) : new Date().toISOString().slice(0, 10),
            total: order.total_amount,
            currency: order.currency || "USD",
            status: order.status || "processing",
            payment_status: order.payment_status || "pending",
            total_documents: allDocs.length,
            visible_documents: visibleDocs.length,
            is_quote: false,
          },
          documents: visibleDocs,
        });
      }
    }

    // Search filter
    if (params?.search && params.search.trim()) {
      const q = params.search.toLowerCase().trim();
      const strippedQ = q.replace(/^(pi|ci|inv|ord|pl|qt)[-_ ]+/i, "").replace(/^(202[4-9])[-_ ]+/i, "");

      groups = groups.filter((g) => {
        const matchesOrder = g.order.order_number.toLowerCase().includes(q) || (Boolean(strippedQ) && g.order.order_number.toLowerCase().includes(strippedQ));
        const matchesCustomer = g.order.customer_name.toLowerCase().includes(q);
        const matchesCompany = (g.order.company_name || "").toLowerCase().includes(q);
        const matchesDoc = g.documents.some((d) => d.reference.toLowerCase().includes(q) || (Boolean(strippedQ) && d.reference.toLowerCase().includes(strippedQ)));
        return matchesOrder || matchesCustomer || matchesCompany || matchesDoc;
      });
    }

    const perPage = params?.per_page || 10;
    const page = params?.page || 1;
    const total = groups.length;
    const start = (page - 1) * perPage;
    const paginated = groups.slice(start, start + perPage);

    return {
      data: paginated,
      meta: {
        current_page: page,
        last_page: Math.ceil(total / perPage) || 1,
        per_page: perPage,
        total_orders: total,
      },
    };
  }

  /**
   * Fetch live carrier tracking status for an order
   */
  async getOrderTracking(orderId: string): Promise<any> {
    if (!isFrontendOnly()) {
      const order = await this.getOrderById(orderId);
      return {
        order_number: order?.order_number || orderId,
        carrier: order?.carrier || "Aramex Express Air",
        tracking_number: order?.tracking_number || "AWB-8801928374",
        status: order?.carrier_status || "In Transit to Destination Airport",
        last_updated: order?.last_carrier_update || "Cleared Export Customs at Dhaka (DAC)",
        direct_url: (order as any)?.direct_tracking_url || getWhatsAppUrl(`Track Order ${order?.order_number || orderId}`),
      };
    }

    const order = mockStore.getOrderById(orderId);
    return {
      order_number: order?.order_number || orderId,
      carrier: order?.carrier || "Aramex Express Air",
      tracking_number: order?.tracking_number || "AWB-8801928374",
      status: order?.carrier_status || "In Transit to Destination Airport",
      last_updated: order?.last_carrier_update || "Cleared Export Customs at Dhaka (DAC)",
      direct_url: order?.direct_tracking_url || getWhatsAppUrl(`Track Order ${order?.order_number}`),
    };
  }

  /**
   * Cancel order
   */
  async cancelOrder(orderId: string, _userId: string | number, reason?: string): Promise<boolean> {
    if (!isFrontendOnly()) {
      await apiClient.post(`/orders/${orderId}/cancel`, { reason });
      return true;
    }

    const order = mockStore.getOrderById(orderId);
    if (order) {
      order.status = "cancelled";
      order.status_events?.push({
        id: `ev_${Date.now()}`,
        order_id: order.id,
        event_type: "order_cancelled",
        message: `Order cancelled by user. Reason: ${reason || "Customer request"}`,
        created_at: new Date().toISOString(),
      });
      mockStore.saveOrder(order);
    }
    return true;
  }

  private normalizeOrderRecord(raw: any): OrderRecord {
    const subtotal = raw.subtotal !== undefined
      ? Number(raw.subtotal)
      : raw.subtotal_cents !== undefined
      ? Number(raw.subtotal_cents) / 100
      : 0;

    const shipping = raw.shipping_cost !== undefined
      ? Number(raw.shipping_cost)
      : raw.shipping_cents !== undefined
      ? Number(raw.shipping_cents) / 100
      : 0;

    const tax = raw.tax_amount !== undefined
      ? Number(raw.tax_amount)
      : raw.tax_cents !== undefined
      ? Number(raw.tax_cents) / 100
      : 0;

    const total = raw.total_amount !== undefined
      ? Number(raw.total_amount)
      : raw.total_cents !== undefined
      ? Number(raw.total_cents) / 100
      : subtotal + shipping + tax;

    const items: OrderItemRecord[] = Array.isArray(raw.items)
      ? raw.items.map((i: any) => {
          const unitPrice = i.unit_price !== undefined
            ? Number(i.unit_price)
            : i.unit_price_cents !== undefined
            ? Number(i.unit_price_cents) / 100
            : 0;
          const lineTotal = i.line_total !== undefined
            ? Number(i.line_total)
            : i.line_total_cents !== undefined
            ? Number(i.line_total_cents) / 100
            : unitPrice * (i.quantity || 1);

          return {
            id: String(i.id || ""),
            order_id: String(i.order_id || raw.id || ""),
            product_id: i.product_id ? String(i.product_id) : undefined,
            product_variant_id: i.product_variant_id ? String(i.product_variant_id) : undefined,
            product_name: i.product_name || "Product",
            product_slug: i.product_slug,
            product_image_url: i.product_image_url || "/placeholder.jpg",
            sku: i.sku,
            variant_title: i.variant_title || (i.size ? `Size: ${i.size}` : undefined),
            size: i.size,
            color: i.color,
            package_breakdown: i.package_breakdown,
            unit_price: unitPrice,
            unit_price_cents: Math.round(unitPrice * 100),
            quantity: Number(i.quantity) || 1,
            unit_weight_kg: i.unit_weight_kg !== undefined && i.unit_weight_kg !== null ? Number(i.unit_weight_kg) : null,
            line_weight_kg: i.line_weight_kg !== undefined && i.line_weight_kg !== null ? Number(i.line_weight_kg) : null,
            shipping_method: i.shipping_method ?? null,
            shipping_country_code: i.shipping_country_code ?? null,
            shipping_rate_per_piece_usd:
              i.shipping_rate_per_piece_usd !== undefined && i.shipping_rate_per_piece_usd !== null
                ? Number(i.shipping_rate_per_piece_usd)
                : null,
            shipping_line_total_usd:
              i.shipping_line_total_usd !== undefined && i.shipping_line_total_usd !== null
                ? Number(i.shipping_line_total_usd)
                : null,
            line_total: lineTotal,
            line_total_cents: Math.round(lineTotal * 100),
            fulfillment_status: i.fulfillment_status,
            delivery_status: i.delivery_status,
            delivered_at: i.delivered_at,
            delivered_by_admin_id: i.delivered_by_admin_id,
            delivered_by_admin_name: i.delivered_by_admin_name,
          };
        })
      : [];

    return {
      id: String(raw.id || ""),
      order_number: raw.order_number || `AYN-${raw.id || "000"}`,
      user_id: raw.user_id,
      status: raw.status || "pending",
      customer_status: raw.customer_status,
      delivery_summary: raw.delivery_summary,
      payment_status: raw.payment_status || "pending",
      fulfillment_status: raw.fulfillment_status || "unfulfilled",
      currency: raw.currency || "USD",
      email: raw.email || "",
      shipping_name: raw.shipping_name || "",
      shipping_phone: raw.shipping_phone || "",
      shipping_company: raw.shipping_company,
      shipping_address1: raw.shipping_address1 || "",
      shipping_address2: raw.shipping_address2,
      shipping_city: raw.shipping_city || "",
      shipping_region: raw.shipping_region || "",
      shipping_postal_code: raw.shipping_postal_code || "",
      shipping_country_code: raw.shipping_country_code || "",
      shipping_method: raw.shipping_method,
      carrier: raw.carrier,
      tracking_number: raw.tracking_number,
      shipment_id: raw.shipment_id,
      shipment_reference: raw.shipment_reference,
      shipment_label_url: raw.shipment_label_url,
      carrier_status: raw.carrier_status,
      last_carrier_update: raw.last_carrier_update,
      last_shipment_error: raw.last_shipment_error,
      shipping_quote_id: raw.shipping_quote_id,
      shipping_snapshot: raw.shipping_snapshot,
      direct_tracking_url: raw.direct_tracking_url,
      can_create_aramex_shipment: raw.can_create_aramex_shipment,
      payment_method: raw.payment_method || "card",
      payment_proof_url: raw.payment_proof_url,
      notes: raw.notes,
      transport_method: raw.transport_method || raw.shipping_snapshot?.mode,
      shipping_service_type: raw.shipping_service_type || raw.shipping_snapshot?.service_type,
      shipping_delivery_mode: raw.shipping_delivery_mode || raw.shipping_snapshot?.delivery_mode || null,
      shipping_pricing_model: raw.shipping_pricing_model || raw.shipping_snapshot?.pricing_model || null,
      is_per_piece_shipping: Boolean(
        raw.is_per_piece_shipping ??
          ((raw.shipping_pricing_model || raw.shipping_snapshot?.pricing_model) === "per_piece_product")
      ),
      shipping_rate_per_kg_usd:
        raw.shipping_rate_per_kg_usd !== undefined && raw.shipping_rate_per_kg_usd !== null
          ? Number(raw.shipping_rate_per_kg_usd)
          : null,
      shipping_weight_kg:
        raw.shipping_weight_kg !== undefined && raw.shipping_weight_kg !== null
          ? Number(raw.shipping_weight_kg)
          : null,
      shipping_included_in_payable: Boolean(raw.shipping_included_in_payable ?? false),
      destination_port: raw.destination_port || raw.shipping_snapshot?.destination_port,
      special_instructions: raw.special_instructions || raw.notes || raw.shipping_snapshot?.special_instructions,
      third_party_notify: raw.third_party_notify || raw.shipping_snapshot?.third_party_notify,
      subtotal,
      subtotal_cents: Math.round(subtotal * 100),
      shipping_cost: shipping,
      shipping_cents: Math.round(shipping * 100),
      tax_amount: tax,
      tax_cents: Math.round(tax * 100),
      other_charges: Number(raw.other_charges || 0),
      other_charges_cents: Math.round(Number(raw.other_charges || 0) * 100),
      discount_amount: Number(raw.discount_amount || 0),
      discount_cents: Math.round(Number(raw.discount_amount || 0) * 100),
      paid_amount: raw.paid_amount !== undefined ? Number(raw.paid_amount) : undefined,
      balance_due: raw.balance_due !== undefined ? Number(raw.balance_due) : undefined,
      total_amount: total,
      total_cents: Math.round(total * 100),
      placed_at: raw.placed_at || raw.created_at || new Date().toISOString(),
      created_at: raw.created_at || new Date().toISOString(),
      updated_at: raw.updated_at || new Date().toISOString(),
      items,
      status_events: raw.status_events || [],
    };
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const orderService = new OrderService();
export const orderServiceClient = orderService;
