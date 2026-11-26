"use client";

import React from "react";
import SearchableCountryCombobox, {
  SearchableCountryComboboxProps,
} from "@/components/common/SearchableCountryCombobox";

export type ProductCountryComboboxProps = Omit<
  SearchableCountryComboboxProps,
  "variant" | "testIdPrefix"
>;

/**
 * Customer storefront country combobox for ProductShippingEstimator.
 */
export default function ProductCountryCombobox({
  id = "pdp-shipping-country",
  placeholder = "Select destination country",
  searchPlaceholder = "Search country, ISO code (e.g. LB, UK, USA)...",
  ...rest
}: ProductCountryComboboxProps) {
  return (
    <SearchableCountryCombobox
      id={id}
      placeholder={placeholder}
      searchPlaceholder={searchPlaceholder}
      variant="storefront"
      testIdPrefix="pdp-shipping-country"
      {...rest}
    />
  );
}
