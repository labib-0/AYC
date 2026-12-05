import React from "react";
import { CommercialDocument } from "@/types/b2b";
import {
  buildOfferSheetData,
  getOfferSheetSpecificationRows,
  OfferSheetData,
} from "@/lib/offer-sheet";

export interface OfferSheetDocumentProps {
  doc: CommercialDocument;
}

export default function OfferSheetDocument({ doc }: OfferSheetDocumentProps) {
  const offerData: OfferSheetData = React.useMemo(() => buildOfferSheetData(doc), [doc]);

  return (
    <div className="space-y-6 text-xs font-sans print:space-y-0" id="offer-sheet-document">
      {offerData.products.map((product, index) => {
        const specs = getOfferSheetSpecificationRows(product);
        const unit = product.unit?.toLowerCase() === "pcs" ? "pc" : product.unit?.toLowerCase() || "pc";
        return (
          <section
            key={product.id || product.sku || index}
            data-offer-sheet-product={product.sku}
            className="space-y-3 rounded-xl border border-border/70 bg-card p-5 print:rounded-none print:border-0 print:p-0 print:break-after-page last:print:break-after-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-xl font-bold text-primary">OFFER SHEET</h2>
              <span className="text-xs font-bold uppercase text-foreground">{offerData.seller.name}</span>
            </div>
            <div>
              <h3 className="text-lg font-bold leading-snug break-words">{product.name}</h3>
              <p className="mt-1 break-words">
                <strong className="text-primary">{product.brand}</strong>
                <span className="ml-3">SKU: <strong>{product.sku}</strong></span>
              </p>
            </div>
            <dl className="grid grid-cols-3 gap-3 rounded bg-secondary/50 p-3 text-[11px]">
              {[
                ["Offer Reference", offerData.docNumber],
                ["Date of Issue", offerData.date],
                ["Validity", offerData.validUntil],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="font-bold uppercase text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-words font-semibold">{value}</dd>
                </div>
              ))}
            </dl>

            {product.images.length > 0 && (
              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase">PRODUCT GALLERY</h4>
                <div className="grid grid-cols-4 gap-2">
                  {product.images.map((image, imageIndex) => (
                    <div key={image} className="flex h-32 items-center justify-center bg-secondary/30 p-1 print:h-[38mm]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={image} alt={product.name + " sample #" + (imageIndex + 1)} className="max-h-full max-w-full object-contain" loading="lazy" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="mb-2 text-[11px] font-bold uppercase">SPECIFICATIONS</h4>
              <table className="w-full table-fixed border-collapse text-left">
                <tbody>
                  {specs.map(({ label, value }) => (
                    <tr key={label} className="border-b border-border/60 odd:bg-secondary/20">
                      <th className="w-[27%] px-3 py-1.5 align-top font-semibold break-words">{label}</th>
                      <td className="px-3 py-1.5 align-top break-words">{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="mb-2 text-[11px] font-bold uppercase">PRICING</h4>
              <table className="w-full table-fixed border-collapse text-left">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="w-[21%] px-2 py-2">Pricing Tier</th>
                    <th className="w-[35%] px-2 py-2">Minimum Quantity / Basis</th>
                    <th className="w-[20%] px-2 py-2 text-right">Unit Price (USD)</th>
                    <th className="w-[24%] px-2 py-2 text-right">Total at Min Order (USD)</th>
                  </tr>
                </thead>
                <tbody>
                  {product.pricingTiers.length ? product.pricingTiers.map((tier, tierIndex) => (
                    <tr key={tierIndex} className="border-b border-border/60">
                      <td className="px-2 py-2 align-top font-semibold break-words">{tier.tierName}</td>
                      <td className="px-2 py-2 align-top break-words">{tier.quantityBasis}</td>
                      <td className="px-2 py-2 align-top text-right">{"$"}{tier.unitPrice.toFixed(2)} / {unit}</td>
                      <td className="px-2 py-2 align-top text-right font-semibold">{tier.totalPrice !== null ? "$" + tier.totalPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}</td>
                    </tr>
                  )) : (
                    <tr><td colSpan={4} className="px-2 py-3">Price available upon direct request.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">Prices in USD. FOB Dhaka (Port / Airport); freight quoted separately.</p>
            <p className="border-t border-border/60 pt-2 text-[10px] text-muted-foreground">{offerData.docNumber} | {offerData.date} | Page {index + 1} of {offerData.products.length}</p>
          </section>
        );
      })}
    </div>
  );
}

