import { Metadata } from "next";
import LegalPageContent from "@/components/legal/LegalPageContent";
import { generateStorefrontRouteMetadata } from "@/lib/seo";

export const metadata: Metadata = generateStorefrontRouteMetadata({
  title: "Privacy Policy",
  description: "Review our privacy policy, commercial data protection standards, and buyer confidentiality principles.",
  canonicalPath: "/privacy-policy",
});

export default function PrivacyPolicyPage() {
  return <LegalPageContent type="privacy_policy" initialTitle="Privacy Policy" />;
}
