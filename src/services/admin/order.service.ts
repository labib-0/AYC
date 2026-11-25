import { OrderRecord } from "@/services/order.service";
import { mockStore } from "@/lib/mock-data/mock-store";
import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { calculateOrderAuthoritativeTotal, resolvePaymentStatus } from "@/lib/financials/order-financials";

export interface AdminOrderQueryParams {
  page?: number;
  per_page?: number | string;
  search?: string;
  status?: string;
  customer_status?: string;
  order_source?: string;
  payment_status?: string;
  fulfillment_status?: string;
  payment_method?: string;
  start_date?: string;
  end_date?: string;
  date_preset?: string;
  date_from?: string;
  date_to?: string;
  sort?: string;
  direction?: "asc" | "desc";
  forceFresh?: boolean;
}

export interface OrderSummaryMetrics {
  totalOrders: number;
  pending: number;
  confirmed: number;
  processing: number;
  shipped: number;
  delivered: number;
  cancelled: number;
  returned: number;
  paid: number;
  pendingPayment: number;
}

export const ORDER_STATUS_TRANSITIONS: Record<string, string[]> = {
  pending: ["confirmed", "processing", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: ["returned", "refunded"],
  cancelled: ["pending"],
  returned: ["refunded"],
  refunded: [],
};

export interface PaymentVerificationDetails {
  payment_method?: string;
  transaction_id?: string;
  payer_name?: string;
  bank_name?: string;
  account_number?: string;
  payment_amount?: number;
  shipping_fee?: number;
  payment_date?: string;
  note?: string;
  receipt?: File;
}

export class AdminOrderService {
  getAllowedNextStatuses(currentStatus: string): string[] {
    const normalized = (currentStatus || "").toLowerCase();
    return ORDER_STATUS_TRANSITIONS[normalized] || ["processing", "shipped", "delivered", "cancelled", "returned"];
  }

  async getOrderSummary(options?: { forceFresh?: boolean }): Promise<OrderSummaryMetrics> {
    try {
      const res = await this.getOrders({ per_page: "all", forceFresh: options?.forceFresh });
      const list = res.data || [];
      return {
        totalOrders: res.total !== undefined ? res.total : list.length,
        pending: list.filter((o) => o.status === "pending").length,
        confirmed: list.filter((o) => o.status === "confirmed").length,
        processing: list.filter((o) => o.status === "processing").length,
        shipped: list.filter((o) => o.status === "shipped").length,
        delivered: list.filter((o) => o.status === "delivered").length,
        cancelled: list.filter((o) => o.status === "cancelled").length,
        returned: list.filter((o) => o.status === "returned").length,
        paid: list.filter((o) => o.payment_status === "paid").length,
        pendingPayment: list.filter((o) => o.payment_status === "pending").length,
      };
    } catch (err: unknown) {
      if (options?.forceFresh) {
        throw err;
      }
      return {
        totalOrders: 0,
        pending: 0,
        confirmed: 0,
        processing: 0,
        shipped: 0,
        delivered: 0,
        cancelled: 0,
        returned: 0,
        paid: 0,
        pendingPayment: 0,
      };
    }
  }

  async getOrders(params?: AdminOrderQueryParams): Promise<{
    data: OrderRecord[];
    current_page: number;
    last_page: number;
    total: number;
    per_page: number | string;
  }> {
    if (params?.forceFresh) {
      mockStore.invalidateCache("ayaan_mock_orders_v2");
    }

    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>("/admin/orders", { params: params as any });
        const data = res?.data || res;
        const items = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
        return {
          data: items,
          current_page: data?.current_page || 1,
          last_page: data?.last_page || 1,
          total: data?.total !== undefined ? Number(data.total) : items.length,
          per_page: data?.per_page || (params?.per_page ?? 20),
        };
      } catch (err: any) {
        if (params?.forceFresh) {
          throw err;
        }
        console.warn("Failed to fetch orders from API, checking fallback:", err);
      }
    }

    // Mock store fallback / frontend-only mode with full filter support
    let allOrders = mockStore.getOrders();
    // 1. Search filter
    if (params?.search) {
      const q = params.search.toLowerCase().trim();
      allOrders = allOrders.filter((o) => {
        const onum = (o.order_number || "").toLowerCase();
        const email = (o.email || "").toLowerCase();
        const sname = (o.shipping_name || "").toLowerCase();
        const uname = (o.user?.name || "").toLowerCase();
        const ucomp = (o.user?.company_name || "").toLowerCase();
        return onum.includes(q) || email.includes(q) || sname.includes(q) || uname.includes(q) || ucomp.includes(q);
      });
    }
    // 2. Status filter
    if (params?.status && params.status !== "all") {
      allOrders = allOrders.filter((o) => o.status === params.status);
    }
    // 3. Payment status filter
    if (params?.payment_status && params.payment_status !== "all") {
      allOrders = allOrders.filter((o) => o.payment_status === params.payment_status);
    }
    // 4. Customer status filter
    if (params?.customer_status && params.customer_status !== "all") {
      const cStatus = params.customer_status.toUpperCase();
      allOrders = allOrders.filter((o) => {
        if (cStatus === "DELIVERED") {
          return o.status === "delivered" || o.fulfillment_status === "delivered";
        }
        if (cStatus === "CANCELLED" || cStatus === "CANCELED") {
          return ["cancelled", "canceled", "void"].includes(o.status);
        }
        if (cStatus === "ON_SHIPMENT") {
          return ["shipped", "delivered", "fulfilled", "partially_shipped"].includes(o.fulfillment_status || "") ||
            ["shipped", "delivered", "completed", "partially_shipped", "on_shipment"].includes(o.status);
        }
        if (cStatus === "ORDER_CONFIRMED") {
          return (o.payment_status === "paid" || ["confirmed", "in_production", "ready_to_ship", "order_confirmed"].includes(o.status)) &&
            !["shipped", "delivered", "fulfilled", "partially_shipped"].includes(o.fulfillment_status || "") &&
            !["shipped", "delivered", "completed", "partially_shipped", "on_shipment"].includes(o.status);
        }
        if (cStatus === "WAITING_FOR_APPROVAL") {
          return (o.payment_status === "payment_submitted" || Boolean(o.payment_proof_url)) && o.payment_status !== "paid";
        }
        if (cStatus === "ORDER_PLACED") {
          return ["order_placed", "placed"].includes(o.status);
        }
        if (cStatus === "PAYMENT_PENDING") {
          return !["order_placed", "placed"].includes(o.status) && o.payment_status !== "paid" && o.payment_status !== "payment_submitted" && !o.payment_proof_url;
        }
        return true;
      });
    }
    // 5. Date filters
    if (params?.date_from || params?.start_date) {
      const from = new Date(params.date_from || params.start_date!).getTime();
      allOrders = allOrders.filter((o) => new Date(o.created_at).getTime() >= from);
    }
    if (params?.date_to || params?.end_date) {
      const to = new Date(params.date_to || params.end_date!).getTime() + 86400000;
      allOrders = allOrders.filter((o) => new Date(o.created_at).getTime() <= to);
    }
    // 6. Order Source / Channel filter
    if (params?.order_source && params.order_source !== "all") {
      const src = params.order_source.toLowerCase();
      allOrders = allOrders.filter((o) => {
        if (src === "pos") {
          return o.order_source === "pos";
        }
        if (src === "storefront") {
          return !o.order_source || o.order_source === "storefront";
        }
        return true;
      });
    }

    const total = allOrders.length;
    const isAll = params?.per_page === "all";
    const perPageNum = isAll ? Math.max(1, total) : Math.max(1, Number(params?.per_page || 20));
    const pageNum = Math.max(1, Number(params?.page || 1));
    const lastPage = isAll ? 1 : Math.max(1, Math.ceil(total / perPageNum));
    const start = isAll ? 0 : (pageNum - 1) * perPageNum;
    const pagedData = isAll ? allOrders : allOrders.slice(start, start + perPageNum);

    return {
      data: pagedData,
      current_page: pageNum,
      last_page: lastPage,
      total,
      per_page: params?.per_page ?? 20,
    };
  }

  async getOrderById(id: number | string): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>(`/admin/orders/${id}`);
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");
    return order;
  }

  async updateOrderStatus(
    id: number | string,
    status: string,
    note?: string | { confirm_physical_receipt?: boolean; reason?: string; shipping_fee?: number; shipping_cost?: number; receipt?: File },
    options?: { confirm_physical_receipt?: boolean; reason?: string; shipping_fee?: number; shipping_cost?: number; receipt?: File }
  ): Promise<OrderRecord> {
    let resolvedNote: string | undefined;
    let resolvedOptions = options;

    if (typeof note === "object" && note !== null) {
      resolvedOptions = note;
      resolvedNote = note.reason;
    } else {
      resolvedNote = note;
    }

    if (!isFrontendOnly()) {
      if (resolvedOptions?.receipt) {
        const formData = new FormData();
        formData.append("status", status);
        formData.append("_method", "PATCH");
        if (resolvedNote) formData.append("note", resolvedNote);
        if (resolvedOptions.confirm_physical_receipt !== undefined) {
          formData.append("confirm_physical_receipt", String(resolvedOptions.confirm_physical_receipt));
        }
        if (resolvedOptions.reason) {
          formData.append("reason", resolvedOptions.reason);
        }
        const shippingFee = resolvedOptions.shipping_fee ?? resolvedOptions.shipping_cost;
        if (shippingFee !== undefined) {
          formData.append("shipping_fee", String(shippingFee));
          formData.append("shipping_cost", String(shippingFee));
        }
        formData.append("receipt", resolvedOptions.receipt);
        const res = await apiClient.post<any>(`/admin/orders/${id}/status`, formData);
        return (res?.data || res) as OrderRecord;
      }

      const payload: Record<string, any> = { status, note: resolvedNote };
      if (resolvedOptions?.confirm_physical_receipt !== undefined) {
        payload.confirm_physical_receipt = resolvedOptions.confirm_physical_receipt;
      }
      if (resolvedOptions?.reason) {
        payload.reason = resolvedOptions.reason;
      }
      const shippingFee = resolvedOptions?.shipping_fee ?? resolvedOptions?.shipping_cost;
      if (shippingFee !== undefined) {
        payload.shipping_fee = shippingFee;
        payload.shipping_cost = shippingFee;
      }
      const res = await apiClient.patch<any>(`/admin/orders/${id}/status`, payload);
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    const previousStatus = order.status;
    order.status = status as any;
    order.updated_at = new Date().toISOString();

    if (resolvedOptions?.shipping_fee !== undefined || resolvedOptions?.shipping_cost !== undefined) {
      const fee = resolvedOptions.shipping_fee ?? resolvedOptions.shipping_cost;
      const totals = calculateOrderAuthoritativeTotal(order, fee);
      order.shipping_cost = totals.shipping_cost;
      order.total_amount = totals.customer_collectible_total;
      const currentPaid = Number(order.paid_amount || 0);
      const paymentRes = resolvePaymentStatus(totals.customer_collectible_total, currentPaid);
      order.balance_due = paymentRes.balance_due;
      order.payment_status = paymentRes.payment_status;
    }

    if (resolvedOptions?.receipt) {
      const receiptUrl = typeof window !== "undefined" && window.URL
        ? URL.createObjectURL(resolvedOptions.receipt)
        : `[mock-receipt: ${resolvedOptions.receipt.name}]`;
      order.payment_proof_url = receiptUrl;
      const paymentDetailsObj: Record<string, any> = (order.payment_details as any) || {};
      paymentDetailsObj.receipt_url = receiptUrl;
      paymentDetailsObj.receipt_original_name = resolvedOptions.receipt.name;
      order.payment_details = paymentDetailsObj as any;
    }

    if (status === "delivered") {
      const isOnShipment =
        previousStatus === "shipped" ||
        order.fulfillment_status === "shipped" ||
        order.fulfillment_status === "partial" ||
        order.fulfillment_status === "partially_shipped" ||
        order.customer_status === "ON_SHIPMENT";

      if (!isOnShipment && order.customer_status !== "DELIVERED") {
        throw new Error(
          `Cannot transition order directly from '${previousStatus}' to 'delivered'. Order must be dispatched on shipment (Stage 05) before delivery can be confirmed.`
        );
      }

      const items = order.items || [];
      if (items.length === 0) {
        throw new Error("Cannot mark order as delivered because the order has no items.");
      }

      const unshippedItems = items.filter(
        (it) => it.fulfillment_status !== "shipped" && it.fulfillment_status !== "delivered"
      );
      if (unshippedItems.length > 0) {
        throw new Error(
          "Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually."
        );
      }

      order.fulfillment_status = "delivered";
      order.customer_status = "DELIVERED";
      if (order.items) {
        order.items.forEach((item) => {
          if (item.fulfillment_status === "shipped") {
            item.fulfillment_status = "delivered";
            item.delivery_status = "delivered";
            item.delivered_at = new Date().toISOString();
          }
        });
      }
    } else if (status === "shipped") {
      order.fulfillment_status = "shipped";
      order.customer_status = "ON_SHIPMENT";
      if (order.items) {
        order.items.forEach((item) => {
          if (item.fulfillment_status === "unfulfilled" || !item.fulfillment_status) {
            item.fulfillment_status = "shipped";
          }
        });
      }
    } else if (status === "cancelled") {
      if (!order.payment_details) {
        order.payment_details = {};
      }
      order.payment_details.inventory_restored = true;
      order.payment_details.inventory_restored_at = new Date().toISOString();
      if (previousStatus === "delivered" || resolvedOptions?.confirm_physical_receipt) {
        order.payment_details.delivered_return_confirmed = true;
        order.payment_details.delivered_return_restored_at = new Date().toISOString();
      }
    }

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `ev_${Date.now()}`,
      order_id: order.id,
      event_type: `status_${status}`,
      message: resolvedNote || `Order status updated to ${status} by admin.`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  /**
   * Mark an individual line item as Delivered (Requirement B).
   */
  async deliverOrderItem(
    orderId: number | string,
    itemId: number | string,
    note?: string
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.patch<any>(
        `/admin/orders/${orderId}/items/${itemId}/delivery`,
        { note }
      );
      return (res?.data || res?.order || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(orderId));
    if (!order) throw new Error("Order not found");

    const item = (order.items || []).find((i) => String(i.id) === String(itemId));
    if (!item) throw new Error(`Item #${itemId} not found on order #${orderId}`);

    // If item was already delivered, idempotent return
    if (item.fulfillment_status === "delivered") {
      return order;
    }

    // Invariant: Only shipped items can be marked Delivered
    if (item.fulfillment_status !== "shipped") {
      throw new Error(`Cannot mark item as delivered because it has not been marked as shipped (current status: ${item.fulfillment_status || "unfulfilled"}).`);
    }

    item.fulfillment_status = "delivered";
    item.delivery_status = "delivered";
    item.delivered_at = new Date().toISOString();

    const items = order.items || [];
    const totalLines = items.length;
    const deliveredLines = items.filter((i) => i.fulfillment_status === "delivered").length;
    const remainingLines = totalLines - deliveredLines;
    const allDelivered = totalLines > 0 && deliveredLines === totalLines;
    const isPartiallyDelivered = deliveredLines > 0 && deliveredLines < totalLines;

    const totalUnits = items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);
    const deliveredUnits = items
      .filter((i) => i.fulfillment_status === "delivered")
      .reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);
    const remainingUnits = Math.max(0, totalUnits - deliveredUnits);

    const shippedLines = items.filter((i) => i.fulfillment_status === "shipped").length;
    const unshippedLines = items.filter((i) => i.fulfillment_status !== "shipped" && i.fulfillment_status !== "delivered").length;

    order.delivery_summary = {
      total_items: totalLines,
      delivered_items: deliveredLines,
      remaining_items: remainingLines,
      total_lines: totalLines,
      delivered_lines: deliveredLines,
      shipped_lines: shippedLines,
      unshipped_lines: unshippedLines,
      remaining_lines: remainingLines,
      total_units: totalUnits,
      delivered_units: deliveredUnits,
      remaining_units: remainingUnits,
      is_partially_delivered: isPartiallyDelivered,
      all_delivered: allDelivered,
      has_unshipped_items: unshippedLines > 0,
      can_mark_all_delivered: totalLines > 0 && unshippedLines === 0 && remainingLines > 0,
    };

    if (allDelivered) {
      order.status = "delivered";
      order.fulfillment_status = "delivered";
    } else {
      order.fulfillment_status = "partial";
    }

    order.updated_at = new Date().toISOString();
    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `ev_${Date.now()}`,
      order_id: order.id,
      event_type: "item_delivered",
      message: note || `Item '${item?.product_name || itemId}' marked Delivered.`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  async updateFulfillment(
    id: number | string,
    fulfillment_status: string,
    tracking_number?: string,
    carrier?: string,
    note?: string
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.patch<any>(`/admin/orders/${id}/fulfillment`, {
        fulfillment_status,
        tracking_number,
        carrier,
        note,
      });
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    if (fulfillment_status === "delivered") {
      const items = order.items || [];
      if (items.length === 0) {
        throw new Error("Cannot mark order fulfillment as delivered because the order has no items.");
      }

      const unshippedItems = items.filter(
        (it) => it.fulfillment_status !== "shipped" && it.fulfillment_status !== "delivered"
      );
      if (unshippedItems.length > 0) {
        throw new Error(
          "Cannot mark this order fully delivered. Some products have not yet been shipped. Please confirm delivery for shipped items individually."
        );
      }

      order.status = "delivered";
      order.fulfillment_status = "delivered";
      order.customer_status = "DELIVERED";
      if (order.items) {
        order.items.forEach((item) => {
          if (item.fulfillment_status === "shipped") {
            item.fulfillment_status = "delivered";
            item.delivery_status = "delivered";
            item.delivered_at = new Date().toISOString();
          }
        });
      }
    } else {
      order.fulfillment_status = fulfillment_status as any;
    }
    if (tracking_number) order.tracking_number = tracking_number;
    if (carrier) order.carrier = carrier;
    order.updated_at = new Date().toISOString();

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `ev_${Date.now()}`,
      order_id: order.id,
      event_type: `fulfillment_${fulfillment_status}`,
      message: note || `Fulfillment updated to ${fulfillment_status} (Carrier: ${carrier || order.carrier || "Aramex"}, Tracking: ${tracking_number || order.tracking_number || "N/A"}).`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  async reviewPaymentProof(
    id: number | string,
    action: "approve" | "reject",
    note?: string,
    paymentDetails?: PaymentVerificationDetails
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const receiptFile = paymentDetails?.receipt;
      if (receiptFile) {
        // Use multipart FormData when admin uploads a receipt file
        const formData = new FormData();
        formData.append("action", action);
        if (note) formData.append("note", note);
        if (paymentDetails?.payment_method) formData.append("payment_method", paymentDetails.payment_method);
        if (paymentDetails?.transaction_id) formData.append("transaction_id", paymentDetails.transaction_id);
        if (paymentDetails?.payer_name) formData.append("payer_name", paymentDetails.payer_name);
        if (paymentDetails?.bank_name) formData.append("bank_name", paymentDetails.bank_name);
        if (paymentDetails?.account_number) formData.append("account_number", paymentDetails.account_number);
        if (paymentDetails?.payment_amount !== undefined) formData.append("payment_amount", String(paymentDetails.payment_amount));
        if (paymentDetails?.shipping_fee !== undefined) {
          formData.append("shipping_fee", String(paymentDetails.shipping_fee));
          formData.append("shipping_cost", String(paymentDetails.shipping_fee));
        }
        if (paymentDetails?.payment_date) formData.append("payment_date", paymentDetails.payment_date);
        formData.append("receipt", receiptFile);
        const res = await apiClient.post<any>(`/admin/orders/${id}/payment-proof/review`, formData);
        return (res?.data || res) as OrderRecord;
      }
      const res = await apiClient.post<any>(`/admin/orders/${id}/payment-proof/review`, {
        action,
        note,
        ...paymentDetails,
        ...(paymentDetails?.shipping_fee !== undefined ? { shipping_cost: paymentDetails.shipping_fee } : {}),
      });
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    if (action === "approve") {
      order.status = "processing";
      order.payment_confirmed_at = new Date().toISOString();

      const overrideShipping = paymentDetails?.shipping_fee !== undefined ? paymentDetails.shipping_fee : order.shipping_cost;
      const totals = calculateOrderAuthoritativeTotal(order, overrideShipping);
      order.shipping_cost = totals.shipping_cost;
      order.total_amount = totals.customer_collectible_total;

      // Resolve pending payment in payments ledger if present
      const payments = Array.isArray(order.payments) ? [...order.payments] : [];
      const pendingPayment = payments.find((p) => p.status === "submitted") || payments[0] || null;

      // Determine verified paid amount for this approval transaction:
      let paymentAmount: number;
      if (paymentDetails?.payment_amount !== undefined && paymentDetails.payment_amount !== null && !Number.isNaN(Number(paymentDetails.payment_amount))) {
        paymentAmount = Math.max(0, Number(paymentDetails.payment_amount));
      } else if (pendingPayment?.amount !== undefined && pendingPayment.amount !== null) {
        paymentAmount = Math.max(0, Number(pendingPayment.amount));
      } else if (order.payment_details?.payment_amount !== undefined && order.payment_details.payment_amount !== null) {
        paymentAmount = Math.max(0, Number(order.payment_details.payment_amount));
      } else {
        paymentAmount = totals.customer_collectible_total;
      }

      const receiptUrl = paymentDetails?.receipt
        ? (typeof window !== "undefined" && window.URL ? URL.createObjectURL(paymentDetails.receipt) : `[mock-receipt: ${paymentDetails.receipt.name}]`)
        : (pendingPayment?.receipt_url || order.payment_proof_url || order.payment_details?.receipt_url);

      const receiptName = paymentDetails?.receipt?.name || pendingPayment?.receipt_original_name || order.payment_details?.receipt_original_name;

      // Update or create payment record in payments array
      if (pendingPayment) {
        pendingPayment.status = "succeeded";
        pendingPayment.amount = paymentAmount;
        pendingPayment.payment_method = paymentDetails?.payment_method || pendingPayment.payment_method || order.payment_method || "Bank Transfer";
        pendingPayment.transaction_id = paymentDetails?.transaction_id || pendingPayment.transaction_id || `TXN_${Date.now()}`;
        pendingPayment.payer_name = paymentDetails?.payer_name || pendingPayment.payer_name || order.shipping_name || "Customer";
        pendingPayment.bank_name = paymentDetails?.bank_name || pendingPayment.bank_name || "Pubali Bank Limited";
        pendingPayment.account_number = paymentDetails?.account_number || pendingPayment.account_number || "M/S AYAAN CLOTHING";
        pendingPayment.receipt_url = receiptUrl;
        pendingPayment.receipt_original_name = receiptName;
        pendingPayment.confirmed_at = new Date().toISOString();
        pendingPayment.admin_notes = note || "Payment verified by accounts team.";
      } else if (payments.length > 0 || order.payments) {
        payments.push({
          id: Date.now(),
          order_id: Number(order.id),
          customer_id: Number(order.user_id || 1),
          transaction_id: paymentDetails?.transaction_id || `TXN_${Date.now()}`,
          provider: paymentDetails?.payment_method || order.payment_method || "Bank Transfer",
          payment_method: paymentDetails?.payment_method || order.payment_method || "Bank Transfer",
          amount: paymentAmount,
          currency: order.currency || "USD",
          status: "succeeded",
          payer_name: paymentDetails?.payer_name || order.shipping_name || "Customer",
          bank_name: paymentDetails?.bank_name || "Pubali Bank Limited",
          account_number: paymentDetails?.account_number || "M/S AYAAN CLOTHING",
          receipt_url: receiptUrl,
          receipt_original_name: receiptName,
          confirmed_at: new Date().toISOString(),
          admin_notes: note || "Payment verified by accounts team.",
        });
        order.payments = payments;
      }

      // Aggregate all verified payments
      const verifiedStatuses = ["confirmed", "succeeded", "paid", "settled"];
      let aggregatedPaid = 0;
      if (order.payments && order.payments.length > 0) {
        aggregatedPaid = order.payments
          .filter((p) => verifiedStatuses.includes(String(p.status).toLowerCase()))
          .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      } else {
        aggregatedPaid = paymentAmount;
      }

      const balanceDue = Math.max(0, Math.round((totals.customer_collectible_total - aggregatedPaid) * 100) / 100);
      const isSettled = balanceDue <= 0.0001 && totals.customer_collectible_total > 0 && aggregatedPaid > 0;
      const resolvedPaymentStatus = isSettled ? "paid" : (aggregatedPaid > 0 ? "partial" : "pending");

      order.paid_amount = aggregatedPaid;
      order.balance_due = balanceDue;
      order.payment_status = resolvedPaymentStatus;

      order.payment_details = {
        ...(order.payment_details || {}),
        proof_status: "approved",
        inventory_decremented: true,
        inventory_decremented_at: order.payment_details?.inventory_decremented_at || new Date().toISOString(),
        payment_status: resolvedPaymentStatus.toUpperCase(),
        payment_method: paymentDetails?.payment_method || order.payment_method || "Bank Transfer",
        transaction_id: paymentDetails?.transaction_id || pendingPayment?.transaction_id || `TXN_${Date.now()}`,
        payer_name: paymentDetails?.payer_name || pendingPayment?.payer_name || order.shipping_name || "Customer",
        bank_name: paymentDetails?.bank_name || pendingPayment?.bank_name || "Pubali Bank Limited",
        account_number: paymentDetails?.account_number || pendingPayment?.account_number || "M/S AYAAN CLOTHING",
        payment_amount: paymentAmount,
        paid_amount: aggregatedPaid,
        balance_due: balanceDue,
        shipping_fee: totals.shipping_cost,
        shipping_cost: totals.shipping_cost,
        customer_collectible_total: totals.customer_collectible_total,
        commercial_invoice_total: totals.commercial_invoice_total,
        currency: order.currency || "USD",
        payment_date: paymentDetails?.payment_date || new Date().toISOString().split("T")[0],
        notes: note || "Payment verified by accounts team.",
        receipt_url: receiptUrl,
        receipt_original_name: receiptName,
        confirmed_at: new Date().toISOString(),
        confirmed_by_name: "Admin",
      };
    } else {
      // action === "reject"
      const payments = Array.isArray(order.payments) ? order.payments : [];
      const pendingPayment = payments.find((p) => p.status === "submitted") || payments[0] || null;

      if (pendingPayment) {
        pendingPayment.status = "failed";
        pendingPayment.admin_notes = note || "Payment proof rejected.";
      }

      const verifiedStatuses = ["confirmed", "succeeded", "paid", "settled"];
      const existingVerifiedCount = payments.filter((p) =>
        verifiedStatuses.includes(String(p.status).toLowerCase()) && p !== pendingPayment
      ).length;

      const resolvedPaymentStatus = existingVerifiedCount > 0 ? "partial" : "failed";
      order.payment_status = resolvedPaymentStatus;

      order.payment_details = {
        ...(order.payment_details || {}),
        proof_status: "rejected",
        rejection_reason: note || "Payment proof rejected.",
      };
    }
    order.updated_at = new Date().toISOString();

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `ev_${Date.now()}`,
      order_id: order.id,
      event_type: action === "approve" ? "payment_succeeded" : "payment_failed",
      message: note || (action === "approve" ? "Payment proof verified and approved by accounts team." : "Payment proof rejected."),
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  /**
   * Update or replace an order's payment receipt without approving payment or decrementing stock
   */
  async updatePaymentReceipt(
    id: string | number,
    file?: File | null,
    details?: Partial<PaymentVerificationDetails>
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const formData = new FormData();
      if (file) {
        formData.append("receipt", file);
      }
      if (details?.payment_method) formData.append("payment_method", details.payment_method);
      if (details?.transaction_id) formData.append("transaction_id", details.transaction_id);
      if (details?.payer_name) formData.append("payer_name", details.payer_name);
      if (details?.bank_name) formData.append("bank_name", details.bank_name);
      if (details?.account_number) formData.append("account_number", details.account_number);
      if (details?.payment_amount !== undefined) formData.append("payment_amount", String(details.payment_amount));
      if (details?.payment_date) formData.append("payment_date", details.payment_date);
      if (details?.note) formData.append("notes", details.note);

      const res = await apiClient.post<any>(`/orders/${id}/payment-proof`, formData);
      return (res?.data || res?.order || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    if (file) {
      order.payment_proof_url = typeof window !== "undefined" ? URL.createObjectURL(file) : "/placeholder.jpg";
    }
    const currentDetails = order.payment_details || {};
    order.payment_details = {
      ...currentDetails,
      payment_method: details?.payment_method || currentDetails.payment_method || order.payment_method || "Bank Transfer",
      transaction_id: details?.transaction_id || currentDetails.transaction_id || `TXN_${Date.now()}`,
      payer_name: details?.payer_name || currentDetails.payer_name || order.shipping_name || "Customer",
      bank_name: details?.bank_name || currentDetails.bank_name || "Pubali Bank Limited",
      account_number: details?.account_number || currentDetails.account_number || "M/S AYAAN CLOTHING",
      payment_amount: details?.payment_amount ?? currentDetails.payment_amount ?? order.total_amount,
      payment_date: details?.payment_date || currentDetails.payment_date || new Date().toISOString().split("T")[0],
      notes: details?.note || currentDetails.notes || "Receipt updated.",
      receipt_url: order.payment_proof_url,
    };
    if (order.payment_status !== "paid") {
      order.payment_status = "payment_submitted";
    }
    order.updated_at = new Date().toISOString();

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `ev_${Date.now()}`,
      order_id: order.id,
      event_type: "payment_proof_uploaded",
      message: file ? `Admin updated payment receipt file (${file.name}).` : "Admin updated payment details.",
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  async createAramexShipment(id: number | string): Promise<{
    order: OrderRecord;
    tracking_number: string;
    shipment_id: string;
    label_url?: string;
    is_duplicate_prevented?: boolean;
    message?: string;
  }> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/orders/${id}/shipment/aramex`);
      const payload = res?.data || res;
      return {
        order: (payload.order || payload) as OrderRecord,
        tracking_number: payload.tracking_number,
        shipment_id: payload.shipment_id,
        label_url: payload.label_url,
        is_duplicate_prevented: payload.is_duplicate_prevented,
        message: payload.message,
      };
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    const tracking_number = `AWB-${Math.floor(1000000000 + Math.random() * 9000000000)}`;
    const shipment_id = `SHP-ARX-${Math.floor(10000 + Math.random() * 90000)}`;

    order.tracking_number = tracking_number;
    order.shipment_id = shipment_id;
    order.fulfillment_status = "shipped";
    order.customer_status = "ON_SHIPMENT";
    order.carrier = "Aramex Express Air";
    order.carrier_status = "Shipment created at Dhaka (DAC) Hub";
    order.last_carrier_update = "Label generated, pickup dispatched.";

    // Sync child items to shipped (never delivered!)
    if (order.items) {
      order.items.forEach((item) => {
        if (item.fulfillment_status === "unfulfilled" || !item.fulfillment_status) {
          item.fulfillment_status = "shipped";
        }
      });
    }

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `ev_${Date.now()}`,
      order_id: order.id,
      event_type: "fulfillment_shipped",
      message: `Aramex shipment created with AWB tracking ${tracking_number}.`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);

    return {
      order,
      tracking_number,
      shipment_id,
      label_url: `/api/v1/orders/${id}/documents/shipping-label`,
      message: "Aramex shipment created successfully in development mode.",
    };
  }

  async refreshTracking(id: number | string): Promise<{
    order: OrderRecord;
    tracking: any;
  }> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/orders/${id}/tracking/refresh`);
      const payload = res?.data || res;
      return {
        order: (payload.order || payload) as OrderRecord,
        tracking: payload.tracking,
      };
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    return {
      order,
      tracking: {
        status: order.carrier_status || "In Transit",
        last_update: order.last_carrier_update || "En route to port of destination",
        timestamp: new Date().toISOString(),
      },
    };
  }

  async updateShippingQuote(
    id: number | string,
    data: {
      amount: number;
      quote_reference?: string;
      carrier?: string;
      valid_until?: string;
      notes?: string;
    }
  ): Promise<{
    order: OrderRecord;
    shipping_snapshot: any;
    message?: string;
  }> {
    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    order.shipping_cost = data.amount;
    order.shipping_cents = Math.round(data.amount * 100);
    order.total_amount = order.subtotal + data.amount;
    order.total_cents = Math.round(order.total_amount * 100);
    if (data.carrier) order.carrier = data.carrier;

    mockStore.saveOrder(order);

    return {
      order,
      shipping_snapshot: {
        cost: data.amount,
        carrier: data.carrier || order.carrier,
        quote_reference: data.quote_reference,
      },
      message: "Shipping quote updated successfully.",
    };
  }

  /**
   * Operations-internal carrier assignment (e.g. Aramex or UPS) for Door-to-Door orders
   * without altering customer-facing payable shipping charges.
   */
  async updateCarrier(
    id: number | string,
    data: {
      carrier: string;
      tracking_number?: string;
      notes?: string;
    }
  ): Promise<{
    order: OrderRecord;
    carrier?: string;
    tracking_number?: string | null;
    message?: string;
  }> {
    if (!isFrontendOnly()) {
      const res = await apiClient.patch<any>(`/admin/orders/${id}/carrier`, data);
      const payload = res?.data || res;
      return {
        order: (payload.order || payload) as OrderRecord,
        carrier: payload.carrier,
        tracking_number: payload.tracking_number,
        message: res?.message || payload?.message || "Carrier updated successfully.",
      };
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");
    order.carrier = data.carrier;
    if (data.tracking_number !== undefined) {
      order.tracking_number = data.tracking_number || undefined;
    }
    mockStore.saveOrder(order);

    return {
      order,
      carrier: order.carrier,
      tracking_number: order.tracking_number || null,
      message: `Delivery carrier updated to ${data.carrier}.`,
    };
  }

  async markOrderHandedOver(
    id: number | string,
    note?: string
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/orders/${id}/handover`, {
        note: note || "In-store handover completed.",
      });
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");
    if (order.order_source !== "pos") {
      throw new Error("The handover action is only available for Point of Sale (POS) orders.");
    }
    if (order.fulfillment_status === "handed_over" || order.status === "delivered") {
      throw new Error(`Order #${order.order_number} has already been handed over to the customer.`);
    }

    order.status = "delivered";
    order.fulfillment_status = "handed_over";
    order.customer_status = "DELIVERED";
    order.updated_at = new Date().toISOString();
    order.payment_details = {
      ...order.payment_details,
      handed_over_at: new Date().toISOString(),
      handed_over_by: "1",
      handed_over_by_name: "Store Administrator",
      handed_over_note: note || "In-store handover completed.",
    };

    if (order.items) {
      order.items = order.items.map((item) => ({
        ...item,
        fulfillment_status: "delivered",
        delivered_at: new Date().toISOString(),
      }));
    }

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `evt-${Date.now()}`,
      order_id: String(id),
      event_type: "pos_handed_over",
      message: `Order #${order.order_number} handed over to customer in-store by Admin Store Administrator.${note ? ` Note: ${note}` : ""}`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  async markOrderReturned(
    id: number | string,
    reason: string,
    confirmPhysicalReceipt: boolean,
    inventoryDisposition: "restock_sellable" | "quarantine_damaged" | "inspection_pending" = "restock_sellable"
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/orders/${id}/return`, {
        reason,
        confirm_physical_receipt: confirmPhysicalReceipt,
        inventory_disposition: inventoryDisposition,
      });
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    order.status = "returned";
    order.fulfillment_status = "returned";
    order.customer_status = "RETURNED";
    order.updated_at = new Date().toISOString();
    order.payment_details = {
      ...order.payment_details,
      delivered_return_confirmed: true,
      delivered_return_restored_at: new Date().toISOString(),
      inventory_restored: inventoryDisposition === "restock_sellable",
      inventory_restored_at: new Date().toISOString(),
      inventory_disposition: inventoryDisposition,
    };

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `evt-${Date.now()}`,
      order_id: String(id),
      event_type: "delivered_order_returned",
      message: `Delivered order marked as returned: ${reason}`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  async reopenCancelledOrder(
    id: number | string,
    reason?: string
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/orders/${id}/reopen`, {
        reason: reason || "Reopened by administrator",
      });
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    order.status = "pending";
    order.customer_status = "ORDER_PLACED";
    order.updated_at = new Date().toISOString();
    order.payment_details = {
      ...order.payment_details,
      inventory_restored: false,
      inventory_decremented: true,
      inventory_decremented_at: new Date().toISOString(),
    };

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `evt-${Date.now()}`,
      order_id: String(id),
      event_type: "order_reopened",
      message: `Cancelled order reopened to pending: ${reason || "Reopened by administrator"}`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  async recordRefund(
    id: number | string,
    data: {
      amount: number;
      refund_method: string;
      transaction_id?: string;
      refund_date?: string;
      reason: string;
      status?: string;
      admin_notes?: string;
      customer_notes?: string;
      proof?: File;
    }
  ): Promise<OrderRecord> {
    if (!isFrontendOnly()) {
      if (data.proof) {
        const formData = new FormData();
        formData.append("amount", String(data.amount));
        formData.append("refund_method", data.refund_method);
        if (data.transaction_id) formData.append("transaction_id", data.transaction_id);
        if (data.refund_date) formData.append("refund_date", data.refund_date);
        formData.append("reason", data.reason);
        if (data.status) formData.append("status", data.status);
        if (data.admin_notes) formData.append("admin_notes", data.admin_notes);
        if (data.customer_notes) formData.append("customer_notes", data.customer_notes);
        formData.append("proof", data.proof);

        const res = await apiClient.post<any>(`/admin/orders/${id}/refund`, formData);
        return (res?.data || res) as OrderRecord;
      }

      const res = await apiClient.post<any>(`/admin/orders/${id}/refund`, {
        amount: data.amount,
        refund_method: data.refund_method,
        transaction_id: data.transaction_id,
        refund_date: data.refund_date,
        reason: data.reason,
        status: data.status,
        admin_notes: data.admin_notes,
        customer_notes: data.customer_notes,
      });
      return (res?.data || res) as OrderRecord;
    }

    const order = mockStore.getOrderById(String(id));
    if (!order) throw new Error("Order not found");

    if (!order.refunds) order.refunds = [];
    const newRefund = {
      id: Date.now(),
      order_id: order.id,
      amount: data.amount,
      currency: order.currency || "USD",
      refund_method: data.refund_method,
      transaction_id: data.transaction_id,
      refund_date: data.refund_date || new Date().toISOString().slice(0, 10),
      reason: data.reason,
      status: data.status || "completed",
      customer_notes: data.customer_notes,
      admin_notes: data.admin_notes,
      proof_filename: data.proof ? data.proof.name : null,
      proof_url: data.proof ? URL.createObjectURL(data.proof) : null,
      created_at: new Date().toISOString(),
    };
    order.refunds.push(newRefund);

    const totalRefunded = order.refunds
      .filter((r) => r.status === "completed" || r.status === "manual_recorded")
      .reduce((sum, r) => sum + Number(r.amount), 0);
    order.total_refunded = totalRefunded;
    order.remaining_refundable = Math.max(0, Number(order.total_amount) - totalRefunded);

    if (totalRefunded >= Number(order.total_amount)) {
      order.payment_status = "refunded";
    }

    if (!order.status_events) order.status_events = [];
    order.status_events.push({
      id: `evt-${Date.now()}`,
      order_id: String(id),
      event_type: "order_refund_recorded",
      message: `Refund recorded: $${data.amount.toFixed(2)} via ${data.refund_method}`,
      created_at: new Date().toISOString(),
    });

    mockStore.saveOrder(order);
    return order;
  }

  getRefundProofUrl(orderId: number | string, refundId: number | string): string {
    const baseUrl = apiClient.getBaseUrl();
    const token = apiClient.getToken();
    return `${baseUrl}/admin/orders/${orderId}/refunds/${refundId}/proof${token ? `?token=${encodeURIComponent(token)}` : ""}`;
  }
}

export const adminOrderService = new AdminOrderService();
