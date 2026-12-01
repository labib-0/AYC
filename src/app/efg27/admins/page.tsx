import { redirect } from "next/navigation";
import { adminRoute } from "@/config/site-urls";

export default function AdminsRedirectPage() {
  redirect(adminRoute("/administrators"));
}
