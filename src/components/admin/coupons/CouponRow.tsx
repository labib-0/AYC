import React from "react";
import { 
  Edit2, 
  Trash2, 
  CheckCircle2, 
  XCircle, 
  Tag,
  UserCheck,
  Percent,
  DollarSign,
  AlertCircle
} from "lucide-react";
import { CouponRecord } from "@/services/admin/coupon.service";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { formatCommissionRate } from "@/lib/coupon";

export interface CouponRowProps {
  coupon: CouponRecord;
  onEdit: (coupon: CouponRecord) => void;
  onToggleActive: (coupon: CouponRecord) => void;
  onDelete: (coupon: CouponRecord) => void;
}

export default function CouponRow({
  coupon,
  onEdit,
  onToggleActive,
  onDelete,
}: CouponRowProps) {
  const { can } = useAdminAuth();
  const isExpired = coupon.expires_at ? new Date(coupon.expires_at) < new Date() : false;
  const isPercentage = coupon.discount_type === "percentage";
  const commissionOwner = coupon.commission_owner || coupon.commissionOwner;

  return (
    <tr className="border-b border-border/60 hover:bg-secondary/20 transition-colors">
      {/* 1. Coupon Code */}
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-md bg-secondary text-foreground">
            <Tag size={13} />
          </div>
          <div>
            <span className="font-mono font-bold text-xs text-foreground tracking-wider px-2 py-0.5 rounded bg-secondary/80 border border-border/80">
              {coupon.code}
            </span>
            {coupon.expires_at && (
              <span className={`block text-[10px] mt-0.5 ${isExpired ? "text-red-500 font-medium" : "text-muted-foreground"}`}>
                {isExpired ? "Expired" : `Exp: ${new Date(coupon.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`}
              </span>
            )}
          </div>
        </div>
      </td>

      {/* 2. Customer Discount */}
      <td className="py-3 px-4 whitespace-nowrap">
        <div className="text-xs font-bold text-foreground">
          {isPercentage ? (
            <span className="text-emerald-600 dark:text-emerald-400">
              {coupon.discount_value}% OFF
            </span>
          ) : (
            <span className="text-emerald-600 dark:text-emerald-400">
              ${Number(coupon.discount_value).toFixed(2)} OFF
            </span>
          )}
          {isPercentage && coupon.max_discount && Number(coupon.max_discount) > 0 && (
            <span className="text-[10px] text-muted-foreground font-normal ml-1">
              (Cap: ${Number(coupon.max_discount).toFixed(2)})
            </span>
          )}
        </div>
        <div className="text-[10px] text-muted-foreground font-mono">
          Min. Order: ${Number(coupon.min_spend || 0).toFixed(2)}
        </div>
      </td>

      {/* 3. Manager Commission */}
      <td className="py-3 px-4 whitespace-nowrap">
        {coupon.manager_commission_type && coupon.manager_commission_value !== null && Number(coupon.manager_commission_value) > 0 ? (
          <div>
            <span className="text-xs font-bold font-mono text-emerald-600 dark:text-emerald-400">
              {coupon.manager_commission_type === "per_piece"
                ? `${formatCommissionRate(coupon.manager_commission_value)} / pc`
                : coupon.manager_commission_type === "percentage"
                ? `${coupon.manager_commission_value}% net`
                : `${formatCommissionRate(coupon.manager_commission_value)} flat`}
            </span>
            <span className="text-[10px] text-muted-foreground block">
              {coupon.manager_commission_type === "per_piece"
                ? "per piece"
                : coupon.manager_commission_type === "percentage"
                ? "legacy percentage"
                : "per qualifying order"}
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-secondary text-muted-foreground border border-border/60">
            Not configured
          </span>
        )}
      </td>

      {/* 4. Usage */}
      <td className="py-3 px-4 whitespace-nowrap text-xs font-mono text-muted-foreground">
        <span className="text-foreground font-semibold">{coupon.usage_count ?? 0}</span>
        <span> / {coupon.usage_limit ? coupon.usage_limit : "∞"}</span>
      </td>

      {/* 5. Commission Owner */}
      <td className="py-3 px-4 whitespace-nowrap">
        {commissionOwner ? (
          <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-primary/10 text-primary border border-primary/20 max-w-[170px] truncate" title={`${commissionOwner.name} (${commissionOwner.email})`}>
            <UserCheck size={11} className="shrink-0" />
            <span className="truncate">{commissionOwner.name}</span>
          </div>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-secondary text-muted-foreground border border-border/60">
            Unassigned
          </span>
        )}
      </td>

      {/* 6. Status */}
      <td className="py-3 px-4 whitespace-nowrap">
        {(can("coupon.activate") || can("coupon.deactivate") || can("coupon.edit")) ? (
          <button
            type="button"
            onClick={() => onToggleActive(coupon)}
            className="inline-flex items-center gap-1.5 cursor-pointer focus:outline-none"
            title={`Click to ${coupon.is_active ? "deactivate" : "activate"}`}
          >
            {coupon.is_active ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <CheckCircle2 size={11} />
                <span>Active</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <XCircle size={11} />
                <span>Inactive</span>
              </span>
            )}
          </button>
        ) : (
          <div className="inline-flex items-center gap-1.5">
            {coupon.is_active ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <CheckCircle2 size={11} />
                <span>Active</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <XCircle size={11} />
                <span>Inactive</span>
              </span>
            )}
          </div>
        )}
      </td>

      {/* 7. Actions */}
      <td className="w-24 py-3 px-4 whitespace-nowrap text-right">
        <div className="flex items-center justify-end gap-2">
          {can("coupon.edit") && (
            <button
              type="button"
              onClick={() => onEdit(coupon)}
              aria-label={`Edit coupon ${coupon.code}`}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-border bg-card hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              title="Edit coupon"
              data-testid={`btn-edit-coupon-${coupon.id}`}
            >
              <Edit2 size={15} />
            </button>
          )}

          {can("coupon.delete") && (
            <button
              type="button"
              onClick={() => onDelete(coupon)}
              aria-label={`Delete coupon ${coupon.code}`}
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-red-500/20 bg-card hover:bg-red-500/10 text-red-600 dark:text-red-400 transition-colors cursor-pointer"
              title="Delete coupon"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
