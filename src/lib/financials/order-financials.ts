/**
 * Authoritative Order Financial Calculator
 * 
 * Matches production Laravel Order::calculateAuthoritativeTotal() policy:
 * - netMerchandise = max(0, round(subtotal - discount, 2))
 * - taxAmount = persisted tax snapshot, or round(netMerchandise * (tax_rate / 100), 2)
 * - shippingFee = explicitly submitted fee, otherwise existing confirmed order.shipping_cost
 * - totalPayable = max(0, round(netMerchandise + taxAmount + shippingFee, 2))
 * - balanceDue = max(0, round(totalPayable - actualVerifiedPaidAmount, 2))
 */

export interface OrderFinancialInputs {
  subtotal: number | string | null | undefined;
  discount_amount?: number | string | null | undefined;
  tax_rate?: number | string | null | undefined;
  tax_amount?: number | string | null | undefined;
  shipping_cost?: number | string | null | undefined;
  shipping_included_in_payable?: boolean | null | undefined;
}

export interface AuthoritativeTotals {
  subtotal: number;
  discount_amount: number;
  net_merchandise: number;
  tax_amount: number;
  shipping_cost: number;
  customer_collectible_total: number;
  total_amount: number;
  commercial_invoice_total: number;
}

export function calculateOrderAuthoritativeTotal(
  order: OrderFinancialInputs,
  overrideShippingFee?: number | string | null
): AuthoritativeTotals {
  const subtotal = Math.max(0, Number(order.subtotal || 0));
  const discount = Math.max(0, Number(order.discount_amount || 0));
  const netMerchandise = Math.max(0, Math.round((subtotal - discount) * 100) / 100);

  let taxAmount = 0;
  if (order.tax_amount !== undefined && order.tax_amount !== null && Number(order.tax_amount) > 0) {
    taxAmount = Math.max(0, Math.round(Number(order.tax_amount) * 100) / 100);
  } else if (order.tax_rate !== undefined && order.tax_rate !== null && order.tax_rate !== "") {
    const rate = Number(order.tax_rate);
    taxAmount = Math.max(0, Math.round((netMerchandise * (rate / 100)) * 100) / 100);
  } else if (order.tax_amount !== undefined && order.tax_amount !== null && order.tax_amount !== "") {
    taxAmount = Math.max(0, Math.round(Number(order.tax_amount) * 100) / 100);
  }

  let shipping = 0;
  if (overrideShippingFee !== undefined && overrideShippingFee !== null && overrideShippingFee !== "") {
    shipping = Math.max(0, Math.round(Number(overrideShippingFee) * 100) / 100);
  } else if (order.shipping_cost !== undefined && order.shipping_cost !== null && order.shipping_cost !== "") {
    shipping = Math.max(0, Math.round(Number(order.shipping_cost) * 100) / 100);
  }

  const includeShipping = Boolean(order.shipping_included_in_payable);
  const commercialInvoiceTotal = Math.max(0, Math.round((netMerchandise + taxAmount + shipping) * 100) / 100);
  const customerCollectibleTotal = includeShipping
    ? commercialInvoiceTotal
    : Math.max(0, Math.round((netMerchandise + taxAmount) * 100) / 100);

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discount_amount: Math.round(discount * 100) / 100,
    net_merchandise: netMerchandise,
    tax_amount: taxAmount,
    shipping_cost: shipping,
    customer_collectible_total: customerCollectibleTotal,
    total_amount: customerCollectibleTotal,
    commercial_invoice_total: commercialInvoiceTotal,
  };
}

export interface PaymentResolution {
  paid_amount: number;
  balance_due: number;
  payment_status: "paid" | "partial" | "pending";
}

export function resolvePaymentStatus(
  totalAmount: number,
  actualVerifiedPaidAmount: number
): PaymentResolution {
  const total = Math.max(0, Math.round(totalAmount * 100) / 100);
  const paid = Math.max(0, Math.round(actualVerifiedPaidAmount * 100) / 100);
  const balanceDue = Math.max(0, Math.round((total - paid) * 100) / 100);

  let status: "paid" | "partial" | "pending" = "pending";
  if (balanceDue <= 0.0001 && total > 0 && paid > 0) {
    status = "paid";
  } else if (paid > 0 && balanceDue > 0.0001) {
    status = "partial";
  } else {
    status = "pending";
  }

  return {
    paid_amount: paid,
    balance_due: balanceDue,
    payment_status: status,
  };
}
