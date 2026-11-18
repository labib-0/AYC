import React from "react";
import { CommercialDocument } from "@/types/b2b";
import BUSINESS_PROFILE from "@/config/business-profile";
import DocumentHeader from "./DocumentHeader";
import BeneficiaryBankDetails from "./BeneficiaryBankDetails";

export interface CommercialInvoiceDocumentProps {
  doc: CommercialDocument;
}

export default function CommercialInvoiceDocument({ doc }: CommercialInvoiceDocumentProps) {
  const snapshot = doc.shipping_snapshot;

  // Dynamic defaults matrix compatibility guard (obsolete sections removed from visual render per audit)
  const _auditDefaults = {
    signatory_title: doc.document_defaults?.signatory_title,
    signatory_division: doc.document_defaults?.signatory_division,
    country_of_origin: doc.document_defaults?.default_country_of_origin,
    port_of_loading: doc.document_defaults?.default_port_of_loading,
    incoterm: doc.document_defaults?.default_incoterm,
    payment_terms: doc.document_defaults?.default_payment_terms,
  };
  void _auditDefaults;

  const subtotal = Number(doc.goods_value ?? doc.subtotal ?? 0);
  const discount = Number(doc.discount || (doc as any).coupon_discount || (doc as any).manual_discount || 0);
  const netMerchandise = Math.max(0, subtotal - discount);
  const taxAmount = Number((doc as any).tax_amount ?? (doc as any).tax ?? (doc.financials as any)?.tax_amount ?? (doc.financials as any)?.tax ?? 0);
  const taxRate = (doc as any).tax_rate ?? (doc.financials as any)?.tax_rate ?? null;
  const rawTaxLabel = (doc as any).tax_label ?? (doc.financials as any)?.tax_label ?? null;
  const taxLabel = (taxAmount > 0.0001 && (taxRate === null || Number(taxRate) <= 0.0001))
    ? "Tax"
    : (rawTaxLabel && !(taxAmount > 0.0001 && /^Tax\s*\(\s*0(\.0+)?%\s*\)$/i.test(rawTaxLabel)))
    ? rawTaxLabel
    : (taxRate !== null && Number(taxRate) > 0 ? `Tax (${Number(taxRate).toFixed(2)}%)` : "Tax");
  const shipping = Number(doc.shipping ?? doc.shipping_fee ?? 0);
  const otherCharges = Number(doc.other_charges ?? 0);
  const grandTotal = Number(doc.total_payable ?? doc.grandTotal ?? Math.max(0, netMerchandise + taxAmount + shipping + otherCharges));
  const paidAmount = Number((doc as any).paid_amount ?? (doc.payment_details as any)?.amount_paid ?? 0);
  const balanceDue = (doc as any).balance_due !== undefined && (doc as any).balance_due !== null
    ? Number((doc as any).balance_due)
    : (doc.payment_details as any)?.balance_due !== undefined
    ? Number((doc.payment_details as any)?.balance_due)
    : Math.max(0, grandTotal - paidAmount);

  return (
    <div className="space-y-6 text-xs font-sans">
      {/* Header */}
      <DocumentHeader
        badgeText={doc.title === "SALES INVOICE" || doc.docType === "INVOICE" ? "Sales Invoice" : (doc.title || "Commercial Invoice")}
        title={doc.title || (doc.docType === "INVOICE" ? "SALES INVOICE" : "COMMERCIAL INVOICE")}
        docNumber={doc.docNumber}
        date={doc.date}
        orderNumber={doc.orderNumber}
        validUntil={doc.validUntil}
        exporterProfile={doc.exporter}
        showInformationBar={false}
      />

      {/* Shipper, Buyer & Shipment Parameters Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-secondary/30 border border-border/70 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Exporter / Shipper
          </span>
          <span className="font-bold text-sm text-foreground block">
            {doc.exporter?.company_name || doc.exporter?.name || BUSINESS_PROFILE.name}
          </span>
          <p className="text-muted-foreground text-[11px] leading-relaxed">
            {doc.exporter?.tagline || doc.exporter?.business_type || BUSINESS_PROFILE.description}<br />
            {doc.exporter?.address || doc.exporter?.office_address || BUSINESS_PROFILE.address.formatted}<br />
            Email: {doc.exporter?.email || BUSINESS_PROFILE.contact.email} • WA/Tel: {doc.exporter?.whatsapp_display || doc.exporter?.phone || BUSINESS_PROFILE.contact.phone}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-secondary/30 border border-border/70 space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Buyer / Consignee
          </span>
          <span className="font-bold text-sm text-foreground block">
            {doc.companyName}
          </span>
          <p className="text-muted-foreground text-[11px] leading-relaxed">
            Attn: {doc.buyerName}<br />
            Address: {doc.buyerAddress}<br />
            Country: {doc.buyerCountry} • Email: {doc.buyerEmail}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-secondary/30 border border-border/70 space-y-1 sm:col-span-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
            Shipment & Delivery Terms
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] text-muted-foreground pt-1">
            <div><strong>Country of Origin:</strong><br />{doc.logistics?.country_of_origin || (doc as any).country_of_origin || doc.document_defaults?.country_of_origin || doc.document_defaults?.default_country_of_origin || "Bangladesh"}</div>
            <div><strong>Port of Loading:</strong><br />{doc.logistics?.port_of_loading || (doc as any).port_of_loading || doc.document_defaults?.port_of_loading || doc.document_defaults?.default_port_of_loading || "Hazrat Shahjalal Int'l Airport (DAC)"}</div>
            <div><strong>Final Destination:</strong><br />{doc.buyerCountry}</div>
            <div><strong>Incoterm / Terms:</strong><br />{doc.incoterm || doc.document_defaults?.incoterm || doc.document_defaults?.default_incoterm || "DAP (Delivered at Place)"}</div>
            <div><strong>Mode of Transport:</strong><br />{doc.logistics?.mode_of_shipment || "Air Cargo Express"}</div>
            <div><strong>Carrier:</strong><br />{snapshot?.carrier || "Aramex"}</div>
            <div><strong>AWB / Tracking:</strong><br /><span className="font-mono font-bold text-primary">{snapshot?.tracking_number || "Pending Dispatch"}</span></div>
            <div><strong>Payment Terms:</strong><br />{doc.paymentTerms || doc.document_defaults?.payment_terms || doc.document_defaults?.default_payment_terms || "100% T/T Advance"}</div>
          </div>
        </div>
      </div>

      {/* Goods Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border border-border">
          <thead>
            <tr className="border-b-2 border-foreground bg-secondary/60 uppercase text-[11px] font-bold tracking-wider text-foreground">
              <th className="py-2.5 px-3 border-r border-border">Marks &amp; Nos</th>
              <th className="py-2.5 px-3 border-r border-border">HS Code</th>
              <th className="py-2.5 px-3 border-r border-border">Description of Goods</th>
              <th className="py-2.5 px-3 text-right border-r border-border">Quantity</th>
              <th className="py-2.5 px-3 text-right border-r border-border">Unit Price ({doc.currency})</th>
              <th className="py-2.5 px-3 text-right">Amount ({doc.currency})</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {doc.items.map((item, idx) => (
              <tr key={idx} className="font-medium text-foreground">
                <td className="py-2.5 px-3 border-r border-border font-mono text-muted-foreground">
                  {item.marks_and_numbers || `AYN/${doc.orderNumber}/0${idx + 1}`}
                </td>
                <td className="py-2.5 px-3 border-r border-border font-mono font-bold text-primary">
                  {item.hs_code || "6105.10.00"}
                </td>
                <td className="py-2.5 px-3 border-r border-border">
                  <span className="font-bold block">{item.description}</span>
                  <span className="text-[10px] text-muted-foreground font-mono">SKU: {item.sku}</span>
                </td>
                <td className="py-2.5 px-3 text-right font-bold border-r border-border">
                  {item.quantity.toLocaleString()} pcs
                </td>
                <td className="py-2.5 px-3 text-right font-bold border-r border-border">
                  ${Number(item.unitPrice ?? (item as any).unit_price ?? 0).toFixed(2)}
                </td>
                <td className="py-2.5 px-3 text-right font-bold">
                  ${Number(item.total ?? (item as any).line_total ?? (item as any).amount ?? 0).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Financial Summary & Packaging Freight Summary */}
      <div className="flex flex-col sm:flex-row justify-between gap-6 pt-2">
        <div className="flex-1 space-y-3">
          <div className="p-3.5 rounded-2xl bg-secondary/20 border border-border/60 text-[11px] text-muted-foreground space-y-1">
            <span className="font-bold text-foreground block">Packaging &amp; Freight Summary:</span>
            <div>Total Cartons: <strong className="text-foreground">{snapshot?.carton_count || 1} Master Export Cartons</strong></div>
            <div>Gross Weight: <strong className="text-foreground">{snapshot?.gross_weight || 20} kg</strong> • Net Weight: <strong className="text-foreground">{snapshot?.net_weight || 18} kg</strong></div>
            <div>Total Volume: <strong className="text-foreground">{snapshot?.cbm || 0.072} CBM</strong></div>
          </div>
        </div>

        <div className="w-full sm:w-80 space-y-2 shrink-0 bg-secondary/20 p-4 rounded-2xl border border-border/70 text-xs">
          <div className="flex justify-between text-muted-foreground">
            <span>Goods Value (Subtotal):</span>
            <span className="font-bold text-foreground">${subtotal.toFixed(2)}</span>
          </div>

          {discount > 0 && (
            <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
              <span>Discounts:</span>
              <span className="font-bold">-${discount.toFixed(2)}</span>
            </div>
          )}

          <div className="flex justify-between font-semibold text-foreground pt-1 border-t border-border/40">
            <span>Net Merchandise Value:</span>
            <span className="font-bold">${netMerchandise.toFixed(2)}</span>
          </div>

          <div className="flex justify-between text-muted-foreground">
            <span>{taxLabel}:</span>
            <span className="font-bold text-foreground">${taxAmount.toFixed(2)}</span>
          </div>

          <div className="flex justify-between text-muted-foreground">
            <span>Shipping &amp; Freight:</span>
            <span className="font-bold text-foreground">
              {shipping === 0 ? "FREE" : `$${shipping.toFixed(2)}`}
            </span>
          </div>

          {otherCharges > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Other Charges:</span>
              <span className="font-bold text-foreground">${otherCharges.toFixed(2)}</span>
            </div>
          )}

          <div className="flex justify-between text-base font-black text-foreground pt-2.5 border-t-2 border-foreground">
            <span>TOTAL PAYABLE:</span>
            <span>${grandTotal.toFixed(2)} {doc.currency || "USD"}</span>
          </div>

          {paidAmount > 0 && (
            <div className="flex justify-between text-muted-foreground pt-1 border-t border-border/40 text-[11px]">
              <span>Amount Paid:</span>
              <span className="font-bold text-foreground">${paidAmount.toFixed(2)}</span>
            </div>
          )}

          {balanceDue > 0.0001 && (
            <div className="flex justify-between text-destructive font-medium text-[11px]">
              <span>Balance Due:</span>
              <span className="font-bold">${balanceDue.toFixed(2)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Side-by-Side: Payment Details & Beneficiary Bank Wire Instructions */}
      <div className="pt-2 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* Verified Payment Details Section */}
        <div className="p-4 rounded-2xl bg-secondary/30 border border-border/80 space-y-3">
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              Payment &amp; Settlement Details
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              {doc.payment_details?.payment_status || (doc.payment_status === "paid" ? "PAID" : doc.payment_status?.toUpperCase() || "PENDING")}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <div>
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Payment Method</span>
              <span className="font-bold text-foreground">{doc.payment_details?.payment_method || doc.paymentTerms || "Direct Bank Transfer (T/T)"}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Transaction ID</span>
              <span className="font-mono font-bold text-primary">{doc.payment_details?.transaction_id || "N/A"}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Payer / Remitter</span>
              <span className="font-bold text-foreground">{doc.payment_details?.payer_name || doc.companyName || doc.buyerName}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Bank Name</span>
              <span className="font-bold text-foreground">{doc.payment_details?.bank_name || doc.bankDetails?.bankName || (doc.bankDetails as any)?.bank_name || "Pubali Bank Limited"}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Payment Date</span>
              <span className="font-bold text-foreground">{doc.payment_details?.payment_date || doc.date}</span>
            </div>
            <div>
              <span className="text-muted-foreground block text-[10px] uppercase font-bold">Amount Paid</span>
              <span className="font-mono font-bold text-foreground text-xs">
                ${Number(doc.payment_details?.payment_amount ?? (doc.payment_details as any)?.amount_paid ?? doc.total_payable ?? doc.grandTotal).toFixed(2)} {doc.currency}
              </span>
            </div>
            {(doc.payment_details?.receipt_original_name || (doc.payment_details as any)?.receipt_reference) && (
              <div className="col-span-2">
                <span className="text-muted-foreground block text-[10px] uppercase font-bold">Receipt Reference</span>
                <span className="font-mono text-muted-foreground text-[10px] truncate block" title={doc.payment_details?.receipt_original_name || (doc.payment_details as any)?.receipt_reference}>
                  {doc.payment_details?.receipt_original_name || (doc.payment_details as any)?.receipt_reference}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Beneficiary Bank Wire Instructions */}
        <div className="p-4 rounded-2xl bg-secondary/30 border border-border/80">
          <BeneficiaryBankDetails bankDetails={doc.bankDetails} />
        </div>
      </div>
    </div>
  );
}
