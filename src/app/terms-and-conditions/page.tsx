import { Metadata } from "next";
import LegalPageContent from "@/components/legal/LegalPageContent";
import { generateStorefrontRouteMetadata } from "@/lib/seo";

export const metadata: Metadata = generateStorefrontRouteMetadata({
  title: "Terms & Conditions",
  description: "Review our export-grade commercial terms, quotation validity, inspection protocols, and payment requirements.",
  canonicalPath: "/terms-and-conditions",
});

export default function TermsAndConditionsPage() {
  return <LegalPageContent type="terms_conditions" initialTitle="Terms & Conditions" />;
}
