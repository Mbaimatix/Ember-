import type { Metadata } from "next";
import Backdrop from "@/components/Backdrop";
import AdminLogin from "@/components/admin/AdminLogin";
import AdminDashboard from "@/components/admin/AdminDashboard";
import { isAdmin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ember admin · Demo preview" };

export default async function AdminPage() {
  const authed = await isAdmin();
  return (
    <>
      <Backdrop variant="cedar" />
      {authed ? <AdminDashboard /> : <AdminLogin />}
    </>
  );
}
