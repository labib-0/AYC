import { redirect } from "next/navigation";
import { ADMIN_BASE_PATH } from "@/config/site-urls";

export default function AdminLoginRedirect() {
  redirect(ADMIN_BASE_PATH);
}
