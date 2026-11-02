/**
 * AYC Admin — Shared Button Styles Map
 * Standardizes visual hierarchy, padding, borders, radius, and interactive focus/hover states
 * across all admin pages and components.
 */

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold text-xs " +
  "transition-colors focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-primary focus-visible:ring-offset-2 " +
  "disabled:pointer-events-none disabled:opacity-50 cursor-pointer";

export const adminButtonStyles = {
  primary:
    `${base} min-h-10 px-4 bg-primary text-primary-foreground hover:opacity-90 shadow-xs`,
  secondary:
    `${base} min-h-9 px-3 border border-border bg-card text-foreground hover:bg-secondary`,
  destructive:
    `${base} min-h-9 px-3 border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10`,
  icon:
    `${base} h-9 w-9 p-0 border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-secondary`,
  segmented:
    `${base} min-h-9 px-3.5 text-foreground`,
};

